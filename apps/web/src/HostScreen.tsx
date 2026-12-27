/**
 * The TV. One 1920 x 1080 picture, scaled to fit whatever it's shown on: a TV's own browser, a laptop on a
 * cable, or a spare phone turned sideways and mirrored. It never takes a seat and never shows a live card.
 * Opened with vulgaracts.com/tv it makes its own room; the signed-in player runs the game from their phone, and this
 * screen moves things along by itself, so nobody needs the remote.
 *
 * Layout uses grid gaps and margins, not flex gaps: older TV browsers ignore those.
 */
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Connection, createRoom, myPid, roomInfo } from "./net";
import type { PlayerView } from "../../server/src/protocol";
import { Wordmark, Avatar } from "./ui";
import { SettingsPanel } from "./Lobby";
import { useSecondsLeft, useBuzzShake, ROUND_NAMES } from "./Turn";
import { Offer } from "./Final";
import { Qr } from "./Qr";
import { keepScreenOn, siteUrl } from "./native";
import { play, entrance, buzzSound, setSound, resumeSound, unlock } from "./sound";

const RULES = ["Say anything you like. Not a word that's on the card.", "Say exactly one word. Then act it out.", "No sound at all. Mime it."];
const INTRO_SECONDS = 6;
const SUMMARY_SECONDS = 8;
const WINNER_SECONDS = 12;
/** While nobody has joined yet. */
const EMPTY = [
  "Nobody yet. Even the TV is embarrassed.",
  "Last one in goes first.",
  "Your dignity has about four minutes left.",
  "Come on in. Leave your reputation at the door.",
  "It's only awkward if you make eye contact.",
];
type P = PlayerView["players"][number];

/* ---------- motion ----------
 * All CSS transforms, so weak TV sticks can manage it. Reactions carry the show (a hop for a right guess,
 * nerves in the last ten seconds); everything else is a slow sway. The clock never moves. If the device
 * can't keep up, the constant motion turns itself off and the reactions stay.
 */
let calm = false;
/** Watch the frame rate for a couple of seconds; true once this device has proved too slow. */
function useCalm(): boolean {
  const [c, setC] = useState(calm);
  useEffect(() => {
    if (calm) return;
    let n = 0, t0 = 0, id = 0;
    const step = (t: number) => {
      if (document.hidden) { n = 0; t0 = 0; }
      else if (!t0) t0 = t;
      else { n++; if (t - t0 > 2500) { if (n / ((t - t0) / 1000) < 24) { calm = true; setC(true); return; } n = 0; t0 = t; } }
      id = requestAnimationFrame(step);
    };
    const wait = setTimeout(() => { id = requestAnimationFrame(step); }, 1500); // loading a page is always slow
    return () => { clearTimeout(wait); cancelAnimationFrame(id); };
  }, []);
  return c;
}
/** Goes up by one each time `value` rises; used to replay a CSS animation. */
function useRises(value: number): number {
  const last = useRef(value), n = useRef(0);
  if (value > last.current) n.current++;
  last.current = value;
  return n.current;
}
const replay = (name: string, n: number) => (n ? ` ${name}-${n % 2 ? "a" : "b"}` : "");
/** Every character leans its own way, and always the same way. */
const TILT = [-6, 5, -4, 7, -7, 4, 6, -5, 5, -6, 7, -4, -5, 6, -7, 4];

const CONFETTI = Array.from({ length: 36 }, (_, i) => ({ left: (i * 37) % 100, delay: -((i * 53) % 40) / 10, dur: 3 + ((i * 29) % 20) / 10, size: 18 + ((i * 7) % 16), color: ["#F7E020", "#FFFDF5", "#1BA3D6", "#E3261D", "#121212"][i % 5] }));
const Confetti = () => <div class="t-confetti">{CONFETTI.map((c, i) => <i key={i} style={{ left: c.left + "%", width: c.size, height: c.size * 0.6, background: c.color, animationDelay: c.delay + "s", animationDuration: c.dur + "s" }} />)}</div>;

/** Scale the 1920 x 1080 stage to the window and centre it. */
function Stage({ children, burst = "" }: { children: ComponentChildren; burst?: string }) {
  const slow = useCalm();
  const fit = () => { const w = innerWidth, h = innerHeight, k = Math.min(w / 1920, h / 1080); return { k, x: (w - 1920 * k) / 2, y: (h - 1080 * k) / 2, tall: h > w * 1.1 }; };
  const [f, setF] = useState(fit);
  useEffect(() => { const r = () => setF(fit()); addEventListener("resize", r); return () => removeEventListener("resize", r); }, []);
  return (
    <div class={"t-back " + burst + (slow ? " calm" : "")} onClick={() => unlock()}>
      {burst && <div class="t-rays" />}
      <div class="t-stage" style={{ transform: `translate(${f.x}px, ${f.y}px) scale(${f.k})` }}>{children}</div>
      {f.tall && <div class="t-turn">Turn this screen sideways</div>}
    </div>
  );
}

/** vulgaracts.com/tv: make a room and show it. */
export function OpenTv() {
  const [err, setErr] = useState(false);
  const go = () => { setErr(false); createRoom(myPid(), true).then((c) => location.replace("#" + c + "/screen")).catch(() => setErr(true)); };
  useEffect(go, []);
  return <Stage><div class="t-center"><Wordmark /><div class="t-h2 t-white">{err ? "Can't reach the game" : "Opening a room…"}</div>{err && <button class="t-btn red" onClick={go}>Try again</button>}</div></Stage>;
}

/** A character that leans, sways, and hops when `hops` goes up. */
function Body({ n, size, hops = 0, i = 0 }: { n: number; size: number; hops?: number; i?: number }) {
  return (
    <span class={"t-body" + replay("hop", hops)} style={{ animationDelay: `${i * 0.06}s` }}>
      <span class="t-sway" style={{ "--tilt": `${TILT[n % TILT.length]}deg`, animationDelay: `${-n * 0.7}s` } as any}><Avatar n={n} size={size} /></span>
    </span>
  );
}

/** One character with a name tag. */
function Guy({ p, size, font = 26, tone = "", note, hops = 0, i = 0, pts = 0 }: { p: P; size: number; font?: number; tone?: string; note?: string; hops?: number; i?: number; pts?: number }) {
  const own = useRises(pts); // free-for-all: hop when it's your point
  return (
    <div class={"t-guy " + tone + (p.connected ? "" : " away")} style={{ animationDelay: `${i * 0.05}s` }}>
      <Body n={p.avatar} size={size} hops={hops + own} i={i} />
      <span class="t-name" style={{ fontSize: font }}>{p.name}{note ? ` ${note}` : ""}</span>
    </div>
  );
}

/** A row of characters, or two rows once there are too many to read across a room. */
function Crew({ people, width, big = 160, tone, note, hops, pts }: { people: P[]; width: number; big?: number; tone?: (p: P) => string; note?: (p: P) => string; hops?: number; pts?: (p: P) => number }) {
  const rows = people.length > 6 ? 2 : 1;
  const per = Math.max(1, Math.ceil(people.length / rows));
  const cell = Math.min(width / per, big * 1.45);
  const size = Math.min(rows === 2 ? big * 0.55 : big, cell - 14);
  return (
    <div class="t-crew" style={{ gridTemplateColumns: `repeat(${per}, ${Math.floor(cell)}px)` }}>
      {people.map((p, i) => <Guy key={p.id} i={i} hops={hops} pts={pts?.(p)} p={p} size={size} font={rows === 2 || per > 4 ? 24 : 28} tone={tone?.(p)} note={note?.(p)} />)}
    </div>
  );
}

/** One team's box. Everyone in it hops, and the score bumps, when it goes up. */
function TeamBox({ t, i, people, tone, note }: { t: { name: string; pts: number }; i: number; people: P[]; tone?: (p: P) => string; note?: (p: P) => string }) {
  const up = useRises(t.pts);
  return (
    <div class={"t-team " + (i ? "y" : "r")}>
      <div class="t-teamhead"><span>{t.name}</span><b class={"t-pts" + replay("bump", up)}>{t.pts}</b></div>
      <Crew people={people} width={810} tone={tone} note={note} hops={up} />
    </div>
  );
}

/** Along the bottom during play: both teams and their people, or everyone's points in a free-for-all. */
function Teams({ view, tone, note }: { view: PlayerView; tone?: (p: P) => string; note?: (p: P) => string }) {
  if (!view.teams) {
    const ranked = [...view.players].sort((a, b) => (view.pts[b.id] ?? 0) - (view.pts[a.id] ?? 0));
    return <div class="t-teams one"><div class="t-team paper"><Crew people={ranked} width={1740} big={190} pts={(p) => view.pts[p.id] ?? 0} tone={tone} note={(p) => note?.(p) ?? String(view.pts[p.id] ?? 0)} /></div></div>;
  }
  return (
    <div class="t-teams">
      {view.teams.map((t, i) => (
        <TeamBox key={i} t={t} i={i} people={t.members.flatMap((id) => view.players.filter((p) => p.id === id))} tone={tone} note={note} />
      ))}
    </div>
  );
}

export function HostScreen({ code }: { code: string }) {
  const [conn] = useState(() => new Connection(code, myPid(), "", 0, true));
  const [view, setView] = useState<PlayerView | null>(null);
  const [status, setStatus] = useState(conn.status);
  const [sound, setSoundState] = useState(false); // most browsers need a press each time the page opens
  useEffect(() => resumeSound(() => setSoundState(true)), []);
  useEffect(() => keepScreenOn(), []);
  useEffect(() => {
    const off = conn.on((m) => {
      if (m.t === "view") { setView(m.view); setStatus("open"); }
      if (m.t === "error" && m.code === "reconnecting") setStatus("reconnecting");
      if (m.t === "buzz") buzzSound();
    });
    // Left on overnight, the room is gone: start a fresh one instead of reconnecting forever.
    roomInfo(code).then((r) => { if (r.gone) location.replace("#tv"); });
    return () => { off(); conn.close(); };
  }, [conn]);
  useSoundCues(view);
  const toggleSound = () => { const on = !sound; setSound(on, () => play("tada")); setSoundState(on); };
  if (!view) return <Stage><div class="t-center"><Wordmark /><div class="t-h2 t-white">{status === "reconnecting" ? "Reconnecting…" : "Opening the room…"}</div></div></Stage>;

  const top = (label: string) => (
    <div class="t-top">
      <Wordmark />
      <div class="t-pills">
        <button class="t-pill" onClick={toggleSound} aria-pressed={sound}>{sound ? "Sound on" : "Turn on sound"}</button>
        <span class={"t-pill" + (status === "open" ? "" : " warn")}>{status === "open" ? label : "Reconnecting…"}</span>
      </div>
    </div>
  );
  const p = { view, conn, top };
  switch (view.phase) {
    case "lobby": return <LobbyTV {...p} code={code} />;
    case "pick": return <PickTV {...p} />;
    case "round": return <RoundTV key={view.round} {...p} />;
    case "turn": return <TurnTV {...p} />;
    case "turnend": return <TurnEndTV {...p} />;
    default: return <FinalTV {...p} />;
  }
}

type Props = { view: PlayerView; conn: Connection; top: (label: string) => ComponentChildren };

function LobbyTV({ view, conn, top, code }: Props & { code: string }) {
  const [settings, setSettings] = useState(false);
  const min = view.settings.mode === "ffa" ? 3 : 4;
  const n = view.players.length;
  const url = siteUrl();
  const [joke] = useState(() => EMPTY[Math.floor(Math.random() * EMPTY.length)]);
  return (
    <Stage>
      {top(n ? `${n} in the room` : "Waiting for players")}
      <div class="t-join">
        <div class="t-qr"><Qr text={`${url}#${code}`} size={520} /></div>
        <div class="t-codebox"><div class="t-h2 t-white">Scan it, or go to {url.replace(/^https?:\/\//, "").replace(/\/$/, "")}</div><div class="t-code">{code}</div></div>
      </div>
      <div class="t-lobbyrow">
        {n ? <Crew people={view.players} width={1110} big={150} note={(p) => (p.name === view.hostName ? "★" : "")} /> : <div class="t-h3 t-white">{joke}</div>}
        <div class="t-actions">
          <button class="t-btn" onClick={() => setSettings(true)}>Settings</button>
          <button class="t-btn red" disabled={n < min} onClick={() => conn.action("deal")}>{n < min ? `Need ${min - n} more` : "Deal the cards"}</button>
        </div>
      </div>
      {settings && <div class="t-modal"><div class="t-modalbox tv"><SettingsPanel view={view} conn={conn} /><button class="primary" onClick={() => setSettings(false)}>Done</button></div></div>}
    </Stage>
  );
}

function PickTV({ view, conn, top }: Props) {
  const done = view.players.filter((p) => p.locked).length, all = view.players.length;
  const tone = (p: P) => (p.locked ? "ok" : "wait");
  return (
    <Stage>
      {top("Building the bowl")}
      <div class="t-main t-split">
        <div><div class="t-h1">Pick {view.settings.cardsPerPlayer} cards</div><div class="t-h3 t-mute">On your phone. Or write your own about someone in this room.</div></div>
        <div class="t-lock"><div class="t-big">{done}/{all}</div>
          <button class="t-btn red" disabled={done < all} onClick={() => conn.action("start")}>{done < all ? "Locked in" : "Start the game"}</button></div>
      </div>
      <Teams view={view} tone={tone} note={(p) => (p.locked ? "✓" : "…")} />
    </Stage>
  );
}

function RoundTV({ view, conn, top }: Props) {
  const left = useCountdown(INTRO_SECONDS, view.round);
  useEffect(() => { if (left === 0 && view.isHost) conn.action("announce"); }, [left]);
  return (
    <Stage burst="cyan">
      {top(`${view.poolSize} cards in the bowl`)}
      <div class="t-center">
        <div class="t-tag">Round {view.round + 1} of {view.settings.rounds}</div>
        <div class="t-shout">{ROUND_NAMES[view.round]}</div>
        <div class="t-rule">{RULES[view.round]}</div>
        <div class="t-count">{Math.max(0, left)}</div>
      </div>
    </Stage>
  );
}

function TurnTV({ view, conn, top }: Props) {
  const t = view.turn!;
  const giver = view.players.find((p) => p.id === t.giver);
  const secs = useSecondsLeft(view, conn);
  useBuzzShake(conn, ".t-face"); // the giver flinches; the clock stays still
  const lastTick = useRef(-1);
  useEffect(() => { if (t.status === "live" && secs <= 10 && secs > 0 && secs !== lastTick.current) { lastTick.current = secs; play(secs <= 3 ? "tock" : "tick"); } }, [secs, t.status]);
  const gone = giver && !giver.connected;
  const guess = t.team !== null && view.teams ? `${view.teams[t.team].name}, guess!` : "Everyone, guess!";
  return (
    <Stage>
      {top(`Round ${view.round + 1} · ${ROUND_NAMES[view.round]}`)}
      <div class="t-main t-turnbox">
        <div class={"t-face" + (t.status === "live" && secs <= 10 ? " nerves" : "")}><Body n={giver?.avatar ?? 0} size={310} /></div>
        <div class="t-who">
          <div class="t-h3 t-mute">{t.status === "ready" ? "Up next" : t.status === "paused" ? (t.pausedBy === "away" ? "Clock stopped" : "Paused") : "Giving clues"}</div>
          <div class="t-giver" style={{ fontSize: (giver?.name.length ?? 0) > 9 ? 100 : 150 }}>{giver?.name}</div>
          {gone ? <div class="t-chip ink">Phone dropped out. {t.status === "ready" ? "Waiting…" : "No time is lost."}</div>
            : <div class={"t-chip " + (t.team === null ? "ink" : t.team ? "y" : "r")}>{t.status === "ready" ? "Tap Ready on your phone" : guess}</div>}
          {t.status !== "ready" && <div class="t-stats">Got {t.gotCount} · {view.poolSize} left · {t.skipsLeft} skip{t.skipsLeft === 1 ? "" : "s"}</div>}
        </div>
        <div class={"t-clock" + (t.status === "paused" ? " dim" : "") + (t.status === "live" && secs <= 10 ? " hot" : "")}>{t.status === "ready" ? view.settings.timerSec : secs}</div>
      </div>
      <Teams view={view} tone={(p) => (p.id === t.giver ? "up" + (t.status === "live" && secs <= 10 ? " nerves" : "") : "")} />
    </Stage>
  );
}

function TurnEndTV({ view, conn, top }: Props) {
  const t = view.turn!;
  const giver = view.players.find((p) => p.id === t.giver);
  const over = view.poolSize === 0;
  const left = useCountdown(SUMMARY_SECONDS, t.giver + t.gotCount);
  // Only the hand-off to the next giver runs itself; the end of a round waits for someone to press the button.
  useEffect(() => { if (left === 0 && !over && view.isHost) conn.action("continue"); }, [left]);
  const last = view.round + 1 >= view.settings.rounds;
  return (
    <Stage>
      {top(`Round ${view.round + 1} · ${ROUND_NAMES[view.round]}`)}
      <div class="t-main t-sum">
        <div class="t-sumhead"><Body n={giver?.avatar ?? 0} size={170} />
          <div><div class="t-h3 t-mute">{t.why === "empty" ? "Bowl empty!" : t.why === "buzzed" ? "Buzzed out!" : "Time!"}</div><div class="t-h1">{giver?.name} got {t.gotCount}</div>{t.bonus > 0 && <div class="t-h3">+{t.bonus} giver bonus</div>}</div>
          <button class="t-btn red" onClick={() => conn.action("continue")}>{over ? (last ? "Final scores" : "Next round") : `Next${left > 0 ? ` (${left})` : ""}`}</button>
        </div>
        <div class="t-got">{t.got.slice(0, 9).map((c, i) => <span key={i} style={{ animationDelay: `${i * 0.035}s` }}>{c.text}</span>)}{t.got.length > 9 && <span>+{t.got.length - 9} more</span>}{!t.got.length && <span>Nothing this time. Brutal.</span>}</div>
      </div>
      <Teams view={view} />
    </Stage>
  );
}

function FinalTV({ view, conn, top }: Props) {
  const a = view.awards!;
  const left = useCountdown(WINNER_SECONDS, 0);
  const again = <button class="t-btn" onClick={() => conn.action("playAgain")}>Play again</button>;
  const name = (id: string) => view.players.find((p) => p.id === id)?.name ?? "";
  const best = Math.max(0, ...Object.values(view.pts));
  const wt = view.teams ? view.teams.findIndex((t) => t.name === a.winner) : -1;
  const winners = view.teams ? view.players.filter((p) => view.teams![wt]?.members.includes(p.id)) : view.players.filter((p) => p.locked && view.pts[p.id] === best);
  const burst = wt === 0 ? "red" : wt === 1 ? "yellow" : "cyan";

  if (a.tie && view.teams) return (
    <Stage burst="cyan">{top("Game over")}
      <div class="t-center"><div class="t-shout">It's a tie!</div><div class="t-rule">Sudden death: one card, no sound, each team's best giver. First to get it wins.</div>
        <div class="t-actions">{view.teams.map((t, i) => <button key={i} class={"t-btn " + (i ? "yellow" : "red")} onClick={() => conn.action("suddenDeath", { team: i })}>{t.name} got it</button>)}</div></div>
      <Teams view={view} />
    </Stage>
  );
  const headline = !view.teams && winners.length > 1 ? "It's a draw!" : `${a.winner} win${view.teams && /s$/i.test(a.winner) ? "" : "s"}!`;
  if (left > 0) return (
    <Stage burst={burst}><Confetti />{top("Game over")}
      <div class="t-shout" style={{ fontSize: headline.length > 16 ? 160 : 240 }}>{headline}</div>
      <div class="t-winners"><Crew people={winners} width={1700} big={winners.length > 4 ? 250 : 340} /></div>
      <div class="t-winrow">
        <div class="t-score">{view.teams ? `${view.teams[wt].pts} to ${view.teams[1 - wt].pts}` : `${best} points`}</div>
        {view.teams && <div class={"t-losers " + (wt ? "r" : "y")}><span>{view.teams[1 - wt].name}</span><Crew people={view.players.filter((p) => view.teams![1 - wt].members.includes(p.id)).slice(0, 6)} width={560} big={80} /></div>}
      </div>
    </Stage>
  );
  return (
    <Stage>{top("Game over")}
      <div class="t-recap">
        <div class="t-main"><div class="t-h2">{headline}</div>
          <div class="t-list">
            {a.bestGiver && <div><span>Best clue giver</span><b>{name(a.bestGiver.id)} · {a.bestGiver.count}</b></div>}
            {a.mostSkipped && a.mostSkipped.skips > 0 && <div><span>Most skipped card</span><b>{a.mostSkipped.text}</b></div>}
            {a.hardestCustom && <div><span>Hardest inside joke</span><b>{a.hardestCustom.text}</b></div>}
          </div>
          {!view.access.starterFull && <Offer view={view} tv customs={a.customs.length} />}
          <div class="t-actions">{again}</div>
        </div>
        {a.customs.length > 0 && <div class="t-main"><div class="t-h2">Who wrote what</div>
          <div class="t-list">{a.customs.slice(0, 10).map((c, i) => <div key={i}><span>{c.text}</span><b><Avatar n={view.players.find((p) => p.id === c.by)?.avatar ?? 0} size={48} /> {name(c.by)}</b></div>)}</div>
          <div class="t-h3 t-mute">{a.customs.length > 10 ? `+${a.customs.length - 10} more. ` : ""}Save tonight's custom cards from your phone.</div></div>}
      </div>
    </Stage>
  );
}

/** Counts down once a second and restarts when `key` changes. */
function useCountdown(from: number, key: unknown): number {
  const [left, setLeft] = useState(from);
  useEffect(() => { setLeft(from); const id = setInterval(() => setLeft((x) => (x > 0 ? x - 1 : 0)), 1000); return () => clearInterval(id); }, [key]);
  return left;
}

/** Turn what just changed in the room into a sound. The clock's ticks are in TurnTV. */
function useSoundCues(view: PlayerView | null) {
  const prev = useRef<PlayerView | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = view;
    if (!view || !p) return;
    const t = view.turn, was = p.turn;
    if (view.phase === "lobby" && p.phase === "lobby") {
      const fresh = view.players.find((x) => !p.players.some((y) => y.id === x.id));
      if (fresh) entrance(fresh.avatar);
    }
    if (view.phase === "pick" && p.phase !== "pick") play("gossip");
    if (view.phase === "pick" && view.players.every((x) => x.locked) && !p.players.every((x) => x.locked)) play("rimshot");
    if (view.phase === "round" && (p.phase !== "round" || p.round !== view.round)) play("slam");
    if (view.phase === "turn" && t) {
      if (t.status === "ready" && was?.status !== "ready") play("whistleUp");
      if (was && p.phase === "turn" && t.giver === was.giver) {
        if (t.gotCount > was.gotCount) play("ding", t.gotCount);
        else if (t.skips > was.skips) play("whistleDown");
        if (t.status === "paused" && was.status === "live" && t.pausedBy === "away") play("scratch");
      }
    }
    if (view.phase === "turnend" && p.phase === "turn" && t) play(t.gotCount === 0 ? "womp" : t.why === "empty" ? "tada" : "timesUp");
    if (view.phase === "final" && (p.phase !== "final" || (p.awards?.tie && !view.awards?.tie))) play(view.awards?.tie ? "dunDunDun" : "winner");
  }, [view]);
}
