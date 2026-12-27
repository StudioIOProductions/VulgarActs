/**
 * Phone <-> room server connection. One per page. Reconnects on drop and
 * re-joins with the same seat, so a refresh or a Wi-Fi blip keeps your place.
 */
import { appToken, setAppToken } from "./native";
import type { ClientMsg, ServerMsg, ActionName, PlayerView } from "../../server/src/protocol";

const ls = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch {} },
};

/** A stable id for this device, so reconnects land in the same seat. */
export function myPid(): string {
  let pid = ls.get("va_pid");
  if (!pid) { pid = "p" + Math.random().toString(36).slice(2, 10); ls.set("va_pid", pid); }
  return pid;
}
/** The seat to use in a room: normally this device's own id, or one recovered from another browser. */
export function seatIn(code: string): string {
  try { const x = JSON.parse(ls.get("va_seat") ?? ""); if (x.code === code && x.pid) return x.pid; } catch {}
  return myPid();
}
const saveSeat = (code: string, pid: string) => ls.set("va_seat", JSON.stringify({ code, pid }));

/** The room this phone is in, so a closed tab or app, or a trip to the sign-in page, can find its way back. */
const ROOM_TTL = 6 * 60 * 60 * 1000;
export const rememberRoom = (code: string) => ls.set("va_room", JSON.stringify({ code, at: Date.now() }));
export const forgetRoom = () => { try { localStorage.removeItem("va_room"); } catch {} };
export function lastRoom(): string | null {
  try { const x = JSON.parse(ls.get("va_room") ?? ""); if (/^[A-Z]{4}$/.test(x.code) && Date.now() - x.at < ROOM_TTL) return x.code; } catch {}
  return null;
}
/** The remembered room, if it's still going and this phone still has its seat there. */
export async function roomToReturnTo(): Promise<string | null> {
  const code = lastRoom();
  if (!code) return null;
  const info = await roomInfo(code);
  return info.ok && info.players?.some((p) => p.id === seatIn(code)) ? code : null;
}

export const savedName = () => ls.get("va_name") ?? "";
export const saveName = (n: string) => ls.set("va_name", n);
export const savedAvatar = () => Number(ls.get("va_avatar") ?? 0) || 0;
export const saveAvatar = (a: number) => ls.set("va_avatar", String(a));

const base = () => {
  const env = (import.meta as any).env?.VITE_SERVER_URL as string | undefined;
  if (env) return env.replace(/\/$/, "");
  return ""; // same origin; vite proxies /api and /ws in dev
};
const wsBase = () => {
  const b = base();
  if (b) return b.replace(/^http/, "ws");
  const l = location;
  return (l.protocol === "https:" ? "wss://" : "ws://") + l.host;
};

/** Every server call. Browsers sign in with a cookie; the apps send the token they keep in app storage. */
function api(path: string, init: RequestInit = {}): Promise<Response> {
  const tok = appToken();
  return fetch(base() + path, { ...init, credentials: "include", headers: { ...(init.headers as Record<string, string>), ...(tok ? { authorization: "Bearer " + tok } : {}) } });
}

export async function createRoom(host: string, tv = false): Promise<string> {
  const r = await api("/api/rooms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ host, tv }) });
  if (!r.ok) throw new Error("could not create room");
  return ((await r.json()) as { code: string }).code;
}

export interface RoomInfo { ok: boolean; /** The server answered and there is no such room (not just a bad connection). */ gone?: boolean; phase?: string; players?: { id: string; name: string; avatar?: number }[] }
export async function roomInfo(code: string): Promise<RoomInfo> {
  try { const r = await api(`/api/rooms/${code}`); return r.ok ? ((await r.json()) as RoomInfo) : { ok: false, gone: r.status === 404 }; } catch { return { ok: false }; }
}
export async function roomExists(code: string): Promise<boolean> { return (await roomInfo(code)).ok; }

type Listener = (m: ServerMsg) => void;

const BEAT = '{"t":"beat"}'; // must match the server's string exactly
const BEAT_EVERY = 4000, QUIET = 9000;

export class Connection {
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private closed = false;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private beat: ReturnType<typeof setInterval>;
  private heard = 0; // last time anything arrived (or we started dialling)
  view: PlayerView | null = null;
  /** Server clock offset so timers agree across phones. */
  skew = 0;
  status: "connecting" | "open" | "reconnecting" | "closed" = "connecting";

  constructor(public code: string, public pid: string, public name: string, public avatar = 0, public watch = false) {
    this.open();
    this.beat = setInterval(this.pulse, BEAT_EVERY);
    document.addEventListener("visibilitychange", this.onVisible);
    addEventListener("pageshow", this.wake);
    addEventListener("online", this.wake);
  }

  /** A phone that sleeps or loses signal is often left holding a socket that looks open but is dead. Keep checking. */
  private pulse = () => {
    if (document.hidden && !this.watch) return;
    if (Date.now() - this.heard > QUIET) return this.redial();
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(BEAT);
  };
  /** Say so on the way out (the server then holds this player's turn), and be back the instant the screen is. */
  private onVisible = () => {
    if (!document.hidden) return this.wake();
    if (!this.watch) this.raw({ t: "away" });
  };
  private wake = () => {
    if (this.closed || document.hidden) return;
    if (this.ws?.readyState !== WebSocket.OPEN) { if (this.ws?.readyState !== WebSocket.CONNECTING || Date.now() - this.heard > 2500) this.redial(); return; }
    // (Someone the host removed isn't quietly put back.)
    if (this.watch || !this.view || this.view.players.some((p) => p.id === this.pid)) this.hello(); else this.ws.send(BEAT);
    // Looks open: prove it, quickly.
    const asked = Date.now();
    setTimeout(() => { if (!this.closed && this.heard < asked) this.redial(); }, 2000);
  };
  private hello() {
    if (this.watch) this.raw({ t: "watch", pid: this.pid }); else this.raw({ t: "join", pid: this.pid, name: this.name, avatar: this.avatar });
    this.raw({ t: "ping" });
    this.ws?.send(BEAT);
  }
  private redial() {
    if (this.closed) return;
    const old = this.ws; this.ws = null; // its late events are ignored below
    try { old?.close(); } catch {}
    this.lost(); this.open();
  }
  private lost() {
    if (this.status === "reconnecting") return;
    this.status = "reconnecting";
    this.listeners.forEach((l) => l({ t: "error", code: "reconnecting" }));
  }

  private open() {
    clearTimeout(this.timer);
    this.heard = Date.now();
    const tok = appToken();
    const ws = tok ? new WebSocket(`${wsBase()}/ws/${this.code}`, ["va", "va." + tok]) : new WebSocket(`${wsBase()}/ws/${this.code}`);
    this.ws = ws;
    ws.onopen = () => { if (this.ws !== ws) return; this.status = "open"; this.retry = 0; this.hello(); };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      this.heard = Date.now();
      const m = JSON.parse(ev.data) as ServerMsg;
      if (m.t === "beat") return;
      if (m.t === "view") {
        this.view = m.view; this.skew = m.now - Date.now(); this.status = "open";
        // The server may hand back a seat this person left in another browser. Keep it.
        // Keep asking for the character we actually got, so a reconnect never swaps it mid-game.
        const mine = m.view.players.find((p) => p.id === m.view.me);
        if (!this.watch && mine) this.avatar = mine.avatar;
        if (!this.watch && m.view.me !== this.pid) { this.pid = m.view.me; saveSeat(this.code, this.pid); }
      }
      if (m.t === "pong") this.skew = m.now - Date.now();
      this.listeners.forEach((l) => l(m));
    };
    ws.onclose = () => {
      if (this.closed || this.ws !== ws) return;
      this.lost();
      this.timer = setTimeout(() => this.open(), Math.min(3000, 300 * 2 ** this.retry++));
    };
    ws.onerror = () => ws.close();
  }

  on(l: Listener) { this.listeners.add(l); return () => this.listeners.delete(l); }
  private raw(m: ClientMsg) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  action(name: ActionName, args?: Record<string, unknown>) { this.raw({ t: "action", name, args }); }
  now() { return Date.now() + this.skew; }
  close() {
    this.closed = true; this.status = "closed";
    clearInterval(this.beat); clearTimeout(this.timer);
    document.removeEventListener("visibilitychange", this.onVisible);
    removeEventListener("pageshow", this.wake); removeEventListener("online", this.wake);
    this.ws?.close();
  }
}

/* ---------- accounts ---------- */

export type Me = { signedIn: false; offline?: boolean } | { signedIn: true; email: string; decks: string[]; starterFull: boolean; skus: string[]; passUntil: string | null };

/** A bad connection is not the same as being signed out: try a few times, then say which it was. */
export async function me(): Promise<Me> {
  for (let i = 0; i < 3; i++) {
    try { const r = await api("/api/me"); if (r.ok) return r.json(); } catch {}
    await new Promise((ok) => setTimeout(ok, 500 * (i + 1)));
  }
  return { signedIn: false, offline: true };
}
export async function startSignIn(email: string): Promise<{ ok: true; devLink?: string; devCode?: string; cooldown?: boolean } | { ok: false; error: string }> {
  try {
    const r = await api("/api/auth/start", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
    const j = await r.json();
    return r.ok ? { ok: true, ...j } : { ok: false, error: j.error ?? "Something went wrong." };
  } catch { return { ok: false, error: "No connection." }; }
}
export async function submitCode(email: string, code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const r = await api("/api/auth/code", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, code }) });
    const j = await r.json();
    if (r.ok && j.token) await setAppToken(j.token);
    return r.ok ? { ok: true } : { ok: false, error: j.error ?? "Something went wrong." };
  } catch { return { ok: false, error: "No connection." }; }
}
export async function deleteAccount(): Promise<boolean> {
  try { const r = await api("/api/me", { method: "DELETE" }); if (r.ok) await setAppToken(""); return r.ok; } catch { return false; }
}
export async function signOut(): Promise<void> {
  try { await api("/api/auth/logout", { method: "POST" }); } catch {}
  await setAppToken("");
}

/* ---------- store ---------- */

export type Catalog = { prices: Record<string, { cents: number; recurring: "year" | null }>; founders: { limit: number; left: number; sku: string }; pass: { open: boolean; firstYear: number }; live: boolean };
export async function catalog(): Promise<Catalog | null> {
  try { const r = await api("/api/store/catalog"); return r.ok ? r.json() : null; } catch { return null; }
}
async function postJson<T>(path: string, body?: unknown): Promise<{ ok: true; data: T } | { ok: false; error: string; status: number }> {
  try {
    const r = await api(path, { method: "POST", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, data: j as T } : { ok: false, error: (j as { error?: string }).error ?? "Something went wrong.", status: r.status };
  } catch { return { ok: false, error: "No connection.", status: 0 }; }
}
export const checkout = (sku: string) => postJson<{ url: string }>("/api/store/checkout", { sku });
export const portal = () => postJson<{ url: string }>("/api/store/portal");
export const claimFounders = () => postJson<{ ok: true; already?: boolean }>("/api/store/founders");

/* ---------- saved custom decks ---------- */

export type HouseDeck = { id: string; name: string; cards: string[] };
/** Null when signed out or offline. */
export async function listHouse(): Promise<HouseDeck[] | null> {
  try { const r = await api("/api/house"); return r.ok ? (await r.json()).decks : null; } catch { return null; }
}
export const createHouse = (name: string, cards: string[]) => postJson<{ deck: HouseDeck }>("/api/house", { name, cards });
export const updateHouse = (id: string, name: string, cards: string[]) => postJson<{ deck: HouseDeck }>("/api/house/" + id, { name, cards });
export async function deleteHouse(id: string): Promise<boolean> {
  try { return (await api("/api/house/" + id, { method: "DELETE" })).ok; } catch { return false; }
}
