/**
 * Vulgar Acts game server: a Cloudflare Worker with one Durable Object per room.
 *
 *   POST /api/rooms            -> { code }   mint a room; body { host: pid }
 *   GET  /api/rooms/:code      -> { ok, phase, players }  does it exist?
 *   WS   /ws/:code             -> the room's socket; first message must be { t: "join" }
 *   /api/auth/*, /api/me       -> accounts, see auth.ts
 *   /api/house                 -> saved custom decks, see house.ts
 *   /api/store/*, /api/stripe/webhook -> the store, see store.ts
 *
 * The Room object owns the GameState, applies engine actions, runs the clock
 * with an alarm, and pushes each player's own view after every change.
 */
import * as E from "@vulgar-acts/engine";
import type { GameState } from "@vulgar-acts/engine";
import { BEAT, type ClientMsg, type ServerMsg, type ActionName } from "./protocol";
import { ALL_CARDS, ALL_GROUPS, DECK_SUMMARIES, STARTER_FREE, themesOf } from "@vulgar-acts/decks";
import { handleAuth, currentAccount, accountAccess } from "./auth";
import { handleStore } from "./store";
import { handleHouse } from "./house";
import { fileReport } from "./reports";
import type { Access } from "@vulgar-acts/engine";

export interface Env { ROOMS: DurableObjectNamespace; DB: D1Database; ASSETS?: Fetcher; POSTHOG_KEY?: string; POSTHOG_HOST?: string; RESEND_KEY?: string; MAIL_FROM?: string; REPORT_TO?: string; ADMIN_KEY?: string; STRIPE_SECRET_KEY?: string; STRIPE_WEBHOOK_SECRET?: string; STRIPE_API?: string; PASS_ON_SALE?: string }

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });

const NATIVE_ORIGINS = new Set(["capacitor://localhost", "https://localhost", "http://localhost"]);
const cors = (req: Request, res: Response): Response => {
  const o = req.headers.get("origin");
  if (!o || !NATIVE_ORIGINS.has(o)) return res;
  const h = new Headers(res.headers);
  h.set("access-control-allow-origin", o); h.set("access-control-allow-credentials", "true"); h.set("vary", "origin");
  h.set("access-control-allow-headers", "content-type, authorization"); h.set("access-control-allow-methods", "GET,POST,DELETE,OPTIONS");
  return new Response(res.body, { status: res.status, headers: h });
};

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === "OPTIONS") return cors(req, new Response(null, { status: 204 }));
    const res = await route(req, env);
    return cors(req, res);
  },
};

async function route(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    // One address only. Sign-ins and seats belong to an exact address, so www or http would look signed out.
    // (cf-ray is only there in production; local dev pretends to be the live domain.)
    if (req.headers.has("cf-ray") && (url.hostname === "www.vulgaracts.com" || (url.hostname === "vulgaracts.com" && url.protocol === "http:")) && (req.method === "GET" || req.method === "HEAD") && !req.headers.has("upgrade")) {
      return new Response(null, { status: 301, headers: { location: `https://vulgaracts.com${url.pathname}${url.search}` } });
    }
    if (req.method === "OPTIONS") return new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST", "access-control-allow-headers": "content-type" } });
    if (url.pathname === "/health") return json({ ok: true });
    if (url.pathname === "/api/decks") return json(DECK_SUMMARIES);

    if (url.pathname.startsWith("/api/auth/") || url.pathname === "/api/me" || url.pathname.startsWith("/api/admin/")) {
      const r = await handleAuth(req, env, url);
      if (r) return r;
    }
    if (url.pathname.startsWith("/api/store/") || url.pathname === "/api/stripe/webhook") {
      const r = await handleStore(req, env, url);
      if (r) return r;
    }

    if (url.pathname === "/api/house" || url.pathname.startsWith("/api/house/")) {
      const r = await handleHouse(req, env, url);
      if (r) return r;
    }

    if (url.pathname === "/api/rooms" && req.method === "POST") {
      const body = (await req.json().catch(() => ({}))) as { host?: string; tv?: boolean };
      if (!body.host) return json({ error: "host required" }, 400);
      // Mint until we find a code whose room is empty (collisions are rare but cheap to avoid).
      for (let i = 0; i < 5; i++) {
        const code = E.makeRoomCode();
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        const res = await stub.fetch("https://room/init", { method: "POST", body: JSON.stringify({ code, host: body.host, tv: !!body.tv }) });
        if (res.ok) return json({ code });
      }
      return json({ error: "could not mint a code" }, 503);
    }

    let m = url.pathname.match(/^\/api\/rooms\/([A-Za-z]{4})$/);
    if (m) return env.ROOMS.get(env.ROOMS.idFromName(m[1].toUpperCase())).fetch("https://room/info");

    m = url.pathname.match(/^\/ws\/([A-Za-z]{4})$/);
    if (m) {
      if (req.headers.get("upgrade") !== "websocket") return json({ error: "expected websocket" }, 426);
      // A signed-in phone brings its decks into the room. Resolved here (the room object has no cookie access).
      let brings: Access = { decks: [], starterFull: false };
      let acctId = "";
      try { const acct = env.DB ? await currentAccount(req, env) : null; if (acct) { acctId = acct.id; const a = await accountAccess(acct.id, env); brings = { decks: a.decks, starterFull: a.starterFull }; } } catch {}
      const fwd = new Request(req, { headers: new Headers(req.headers) });
      fwd.headers.set("x-va-brings", JSON.stringify(brings));
      fwd.headers.set("x-va-acct", acctId); // always overwritten, so a client can't claim one
      return env.ROOMS.get(env.ROOMS.idFromName(m[1].toUpperCase())).fetch(fwd);
    }
    if (env.ASSETS) return env.ASSETS.fetch(req);
    return new Response("Vulgar Acts server", { status: 200 });
}

/** The cards this room may deal: everything in its decks, minus the Starter's paid cards unless someone unlocked them. */
function dealable(g: GameState) {
  const access = E.roomAccess(g);
  const free = new Set(STARTER_FREE);
  return [...E.houseCards(g).map((c) => ({ ...c, themes: themesOf(c.text) })), ...ALL_CARDS.filter((c) => c.deck !== "starter" || access.starterFull || free.has(c.id))];
}

/** An empty room is wiped after this long with no one connected. The privacy page quotes it. */
const IDLE_WIPE_MS = 6 * 60 * 60 * 1000;

/** During a live turn, a giver whose phone has gone quiet this long is treated as dropped. Phones beat every 4 s. */
const QUIET_MS = 11 * 1000;
const WATCH_EVERY_MS = 4 * 1000;

interface Attachment { pid: string | null; brings?: Access; acct?: string; away?: boolean }

export class Room {
  private game: GameState | null = null;

  constructor(private ctx: DurableObjectState, private env: Env) {
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(BEAT, BEAT));
    ctx.blockConcurrencyWhile(async () => {
      this.game = (await ctx.storage.get<GameState>("game")) ?? null;
    });
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/init") {
      if (this.game && this.game.phase !== "final" && Object.values(this.game.players).some((p) => p.connected)) {
        return json({ error: "taken" }, 409);
      }
      const { code, host, tv } = (await req.json()) as { code: string; host: string; tv?: boolean };
      this.game = E.createGame(code, host);
      if (tv) this.game.screen = host;
      await this.save();
      this.track("room_created");
      return json({ ok: true, code });
    }
    if (url.pathname === "/info") {
      if (!this.game) return json({ ok: false }, 404);
      return json({ ok: true, code: this.game.code, phase: this.game.phase, players: E.playerList(this.game).map((p) => ({ id: p.id, name: p.name, avatar: p.avatar })) });
    }
    if (req.headers.get("upgrade") === "websocket") {
      if (!this.game) return json({ error: "no such room" }, 404);
      const pair = new WebSocketPair();
      const [client, server] = [pair[0], pair[1]];
      this.ctx.acceptWebSocket(server);
      let brings: Access | undefined;
      try { brings = JSON.parse(req.headers.get("x-va-brings") ?? "") as Access; } catch {}
      server.serializeAttachment({ pid: null, brings, acct: req.headers.get("x-va-acct") || undefined } satisfies Attachment);
      // The apps send their sign-in as a subprotocol (sockets can't carry headers); the reply must name one.
      const proto = (req.headers.get("sec-websocket-protocol") ?? "").split(",").some((p) => p.trim() === "va");
      return new Response(null, { status: 101, webSocket: client, ...(proto ? { headers: { "sec-websocket-protocol": "va" } } : {}) });
    }
    return json({ error: "not found" }, 404);
  }

  /* ---------- sockets ---------- */

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    let msg: ClientMsg;
    try { msg = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw)); } catch { return this.send(ws, { t: "error", code: "bad_json" }); }
    if (!this.game) return this.send(ws, { t: "error", code: "no_room" });
    const att = ws.deserializeAttachment() as Attachment;

    if (msg.t === "ping") return this.send(ws, { t: "pong", now: Date.now() });

    if (msg.t === "join") {
      const pid = E.seatFor(this.game, msg.pid, msg.name, att.acct);
      try {
        this.game = E.join(this.game, pid, msg.name, this.ctxNow(), msg.avatar ?? 0, att.brings, att.acct);
      } catch (e) { return this.sendErr(ws, e); }
      ws.serializeAttachment({ ...att, pid, away: false } satisfies Attachment);
      await this.commit();
      return;
    }

    if (msg.t === "away") {
      if (!att.pid || att.away) return;
      ws.serializeAttachment({ ...att, away: true } satisfies Attachment);
      if (!this.present(att.pid)) { this.game = E.setConnected(this.game, att.pid, false, Date.now()); await this.commit(); }
      return;
    }

    if (msg.t === "watch") {
      ws.serializeAttachment({ pid: msg.pid, brings: att.brings } satisfies Attachment);
      this.send(ws, { t: "view", view: E.viewFor(this.game, msg.pid), now: Date.now() });
      return;
    }

    if (msg.t === "action") {
      if (!att.pid) return this.send(ws, { t: "error", code: "join_first" });
      if (!this.game.players[att.pid] && !E.runsGame(this.game, att.pid)) return this.send(ws, { t: "error", code: "removed" });
      try {
        const before = this.game;
        this.game = this.apply(this.game, att.pid, msg.name, msg.args ?? {});
        if (msg.name === "buzz" && this.game !== before) this.broadcastRaw({ t: "buzz", by: att.pid, at: Date.now() });
        this.trackTransition(before, this.game, msg.name);
        if (msg.name === "report" && this.game !== before) this.logReport(before, Number(msg.args?.index));
        if (msg.name === "remove" || msg.name === "block") this.showOut(String(msg.args?.pid ?? ""), msg.name === "block");
      } catch (e) { return this.sendErr(ws, e); }
      await this.commit();
    }
  }

  async webSocketClose(ws: WebSocket) {
    const att = ws.deserializeAttachment() as Attachment;
    if (att.pid && this.game) {
      // Only mark disconnected if no other socket for this pid remains (same player on two tabs).
      if (!this.present(att.pid, ws)) { 
        // A dead connection is often noticed late. Count from the last sign of life, so the giver gets that time back.
        const last = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0, now = Date.now();
        let at = last && now - last > WATCH_EVERY_MS + 1500 ? last : now;
        const t = this.game.turn;
        if (t?.status === "live") at = Math.max(at, t.endsAt - this.game.settings.timerSec * 1000);
        this.game = E.setConnected(this.game, att.pid, false, at); await this.commit(); return;
      }
    }
    await this.scheduleAlarm(); // a spectator leaving can also be the last one out
  }
  async webSocketError(ws: WebSocket) { return this.webSocketClose(ws); }

  private logReport(g: GameState, index: number) {
    const c = g.bowl[index];
    const author = c.custom ? c.by : (g.house ?? []).find((h) => E.houseKey(h.id) === c.deck)?.by;
    const p = author ? g.players[author] : undefined;
    this.ctx.waitUntil(fileReport(this.env, { text: c.text, authorName: p?.name ?? null, authorAccount: p?.acct ?? null }).catch((e) => console.error("[report]", e)));
  }

  /** Tell a removed player's phone, and stop sending it the game. */
  private showOut(pid: string, blocked: boolean) {
    if (!this.game || this.game.players[pid]) return;
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment;
      if (a.pid !== pid || E.runsGame(this.game, pid)) continue;
      this.send(ws, { t: "error", code: blocked ? "blocked_from_room" : "removed" });
      ws.serializeAttachment({ ...a, pid: null } satisfies Attachment);
    }
  }

  /** Is this player on a phone that's awake? */
  private present(pid: string, except?: WebSocket): boolean {
    return this.ctx.getWebSockets().some((o) => { if (o === except) return false; const a = o.deserializeAttachment() as Attachment; return a.pid === pid && !a.away; });
  }

  /** A phone that lost signal doesn't say goodbye. If the giver's has gone quiet mid-turn, stop the clock at the last we heard. */
  private noticeQuietGiver() {
    const t = this.game?.turn;
    if (!this.game || this.game.phase !== "turn" || t?.status !== "live" || !this.game.players[t.giver]?.connected) return;
    let last = 0;
    for (const ws of this.ctx.getWebSockets()) {
      if ((ws.deserializeAttachment() as Attachment).pid !== t.giver) continue;
      const at = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime();
      if (!at) return; // an older page that doesn't beat: can't tell, so leave it alone
      last = Math.max(last, at);
    }
    if (last && Date.now() - last > QUIET_MS) this.game = E.setConnected(this.game, t.giver, false, Math.max(last, t.endsAt - this.game.settings.timerSec * 1000));
  }

  /* ---------- clock ---------- */

  async alarm() {
    if (!this.game) return;
    // Nobody connected for a long while: forget the room entirely (names, avatars, custom cards).
    if (this.ctx.getWebSockets().length === 0) {
      const idleSince = (await this.ctx.storage.get<number>("idleSince")) ?? 0;
      if (idleSince && Date.now() - idleSince >= IDLE_WIPE_MS) { this.game = null; await this.ctx.storage.deleteAll(); return; }
    }
    const was = this.game;
    this.noticeQuietGiver();
    if (was !== this.game) return this.commit();
    const next = E.tick(this.game, this.ctxNow());
    if (next !== this.game) { this.trackTransition(this.game, next, "tick"); this.game = next; await this.commit(); }
    else await this.scheduleAlarm();
  }

  private async scheduleAlarm() {
    const t = this.game?.turn;
    if (this.game?.phase === "turn" && t) {
      if (t.status === "live") return this.ctx.storage.setAlarm(Math.min(t.endsAt + 50, Date.now() + WATCH_EVERY_MS));
      if (t.status === "paused" && t.pausedBy === "giver") return this.ctx.storage.setAlarm(t.pausedAt + E.GIVER_PAUSE_MS + 50);
    }
    // No turn clock to run. If the room is empty, come back later and wipe it; otherwise forget the idle mark.
    if (this.ctx.getWebSockets().length === 0) {
      if (!(await this.ctx.storage.get<number>("idleSince"))) await this.ctx.storage.put("idleSince", Date.now());
      return this.ctx.storage.setAlarm(Date.now() + IDLE_WIPE_MS + 1000);
    }
    await this.ctx.storage.delete("idleSince");
    await this.ctx.storage.deleteAlarm();
  }

  /* ---------- actions ---------- */

  private apply(g: GameState, pid: string, name: ActionName, a: Record<string, any>): GameState {
    const c = this.ctxNow();
    const host = () => { if (!E.runsGame(g, pid)) throw new E.RuleError("host_only"); };
    switch (name) {
      case "settings": host(); return E.updateSettings(g, a.patch ?? {});
      case "takeHost": return E.takeHost(g, pid, c);
      case "deal": host(); return E.deal(g, dealable(g), ALL_GROUPS, c);
      case "redraw": return E.redrawHand(g, pid, a.keep ?? []);
      case "lock": return E.lockPicks(g, pid, a.picks ?? []);
      case "start": host(); if (!a.force && !E.allLocked(g)) throw new E.RuleError("not_all_locked"); return E.startGame(g, c);
      case "announce": host(); return E.announceTurn(g, c.now);
      case "skipGiver": host(); return E.skipGiver(g);
      case "startTurn": return E.startTurn(g, pid, c);
      case "gotIt": return E.gotIt(g, pid, c, a.guesser);
      case "skip": return E.skip(g, pid, c);
      case "buzz": return E.buzz(g, pid, c);
      case "pause": return E.pause(g, pid, c);
      case "resume": return E.resume(g, pid, c);
      case "endTurn": host(); return E.endTurn(g, "forced", c);
      case "continue": host(); return E.continueGame(g, c);
      case "playAgain": host(); return E.playAgain(g);
      case "remove": host(); return E.removePlayer(g, a.pid);
      case "makeHost": host(); return E.makeHost(g, a.pid);
      case "useTv": host(); return E.useTv(g, String(a.tv ?? ""));
      case "block": host(); return E.blockPlayer(g, a.pid);
      case "report": return E.reportCard(g, pid, Number(a.index));
      case "renameTeam": host(); return E.renameTeam(g, a.team, a.name);
      case "moveTeam": host(); return E.movePlayerToTeam(g, a.pid, a.team);
      case "shuffleTeams": host(); return E.shuffleTeams(g, c);
      case "suddenDeath": host(); return E.declareSuddenDeath(g, a.team);
      case "bringHouse": return E.bringHouse(g, pid, a);
      case "dropHouse": return E.dropHouse(g, pid, String(a.id));
      case "leave": return E.removePlayer(g, pid);
      default: throw new E.RuleError("unknown_action", String(name));
    }
  }

  /* ---------- analytics (optional; no-op without POSTHOG_KEY) ---------- */

  private track(event: string, props: Record<string, unknown> = {}) {
    const key = this.env.POSTHOG_KEY;
    if (!key || !this.game) return;
    const host = this.env.POSTHOG_HOST ?? "https://us.i.posthog.com";
    const body = JSON.stringify({ api_key: key, event, distinct_id: "room:" + this.ctx.id.toString(), properties: { mode: this.game.settings.mode, rounds: this.game.settings.rounds, timer: this.game.settings.timerSec, decks: this.game.settings.decks.map((d) => (E.isHouse(d) ? "house" : d)), players: Object.keys(this.game.players).length, ...props } });
    this.ctx.waitUntil(fetch(host + "/i/v0/e/", { method: "POST", headers: { "content-type": "application/json" }, body }).catch(() => {}));
  }

  private trackTransition(before: GameState, after: GameState, action: string) {
    if (before.phase !== "round" && after.phase === "round" && before.phase === "pick") this.track("game_started", { game_number: after.gameNo ?? 1, full_deck: E.roomAccess(after).starterFull, bowl: after.bowl.length });
    if (action === "settings" && JSON.stringify(before.settings.decks) !== JSON.stringify(after.settings.decks)) this.track("decks_changed");
    if (before.phase === "turn" && after.phase === "turnend" && after.turn) {
      const t = after.turn;
      this.track("turn_ended", { why: t.why, got: t.got.length, skips: t.skips, buzzes: t.buzzes, round: after.round + 1,
        skipped_cards: after.bowl.filter((c, i) => !c.custom && !E.isHouse(c.deck) && c.skips > 0 && !t.got.includes(i)).map((c) => c.text).slice(0, 20) });
    }
    if (before.phase !== "final" && after.phase === "final") {
      const r = E.recap(after);
      this.track("game_finished", { game_number: r.game, main_dealt: r.dealt, main_repeats: r.repeats, full_deck: E.roomAccess(after).starterFull, custom_cards: after.bowl.filter((c) => c.custom).length, skipped: after.bowl.filter((c) => !c.custom && !E.isHouse(c.deck) && c.skips > 0).map((c) => ({ text: c.text, skips: c.skips, deck: c.deck })) });
    }
  }

  /* ---------- plumbing ---------- */

  private ctxNow() { return { now: Date.now(), random: Math.random }; }
  private async save() { if (this.game) await this.ctx.storage.put("game", this.game); }
  private async commit() { await this.save(); await this.scheduleAlarm(); this.broadcast(); }

  private send(ws: WebSocket, m: ServerMsg) { try { ws.send(JSON.stringify(m)); } catch {} }
  private sendErr(ws: WebSocket, e: unknown) {
    const code = e instanceof E.RuleError ? e.code : "internal";
    this.send(ws, { t: "error", code, message: e instanceof Error ? e.message : String(e) });
  }
  private broadcastRaw(m: ServerMsg) { for (const ws of this.ctx.getWebSockets()) this.send(ws, m); }
  private broadcast() {
    if (!this.game) return;
    const now = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment;
      if (!att.pid) continue;
      this.send(ws, { t: "view", view: E.viewFor(this.game, att.pid), now });
    }
  }
}
