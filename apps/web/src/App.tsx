import { useEffect, useState } from "preact/hooks";
import { Connection, createRoom, roomExists, roomInfo, myPid, savedName, saveName, savedAvatar, saveAvatar, seatIn, rememberRoom, forgetRoom, roomToReturnTo } from "./net";
import { keepScreenOn, tvForRoom, tvDone, canAirPlay, isIPhoneApp } from "./native";
import { HOST_AWAY_MS, blockedText, BLOCKED_MESSAGE } from "@vulgar-acts/engine";
import type { PlayerView } from "../../server/src/protocol";
import { Wordmark, Avatar, Panel, AVATAR_COUNT } from "./ui";
import { HostScreen, OpenTv } from "./HostScreen";
import { Lobby, PickPhase } from "./Lobby";
import { PickScreen, LockedScreen } from "./Pick";
import { TurnPhone, TurnEndPhone, RoundIntroPhone } from "./Turn";
import { FinalScreen } from "./Final";
import { Landing } from "./Landing";
import { Duo } from "./Duo";
import { Browse } from "./Browse";
import { Terms, Privacy } from "./Legal";
import { Account } from "./Account";
import { Store } from "./Store";
import { SavePage } from "./House";

/** Routes: "" landing · "#play" join or host · "#KXRT" play on this phone · "#KXRT/screen" host screen (TV/laptop) */
function route(): { kind: "landing" } | { kind: "play" } | { kind: "duo" } | { kind: "cards" } | { kind: "terms" } | { kind: "privacy" } | { kind: "account" } | { kind: "store" } | { kind: "save" } | { kind: "tv" } | { kind: "room"; code: string; screen: boolean } {
  const h = location.hash.replace("#", "");
  if (h.toLowerCase() === "play") return { kind: "play" };
  if (h.toLowerCase() === "tv") return { kind: "tv" };
  if (h.toLowerCase() === "duo") return { kind: "duo" };
  if (h.toLowerCase() === "cards") return { kind: "cards" };
  if (h.toLowerCase().startsWith("account")) return { kind: "account" };
  if (h.toLowerCase().startsWith("store")) return { kind: "store" };
  if (h.toLowerCase() === "save") return { kind: "save" }; // room codes have no vowels, so this can't clash
  if (h.toLowerCase() === "terms") return { kind: "terms" };
  if (h.toLowerCase() === "privacy") return { kind: "privacy" };
  const m = h.toUpperCase().match(/^([A-Z]{4})(\/SCREEN)?$/);
  if (m) return { kind: "room", code: m[1], screen: !!m[2] };
  return { kind: "landing" };
}

export function App() {
  const [r, setR] = useState(route());
  useEffect(() => {
    const f = () => setR(route());
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  if (r.kind === "landing") return <Landing />;
  if (r.kind === "play") return <div class="stage"><div class="phone"><Home /></div></div>;
  if (r.kind === "tv") return <OpenTv />;
  if (r.kind === "duo") return <div class="stage"><div class="phone"><Duo /></div></div>;
  if (r.kind === "cards") return <div class="stage"><div class="phone"><Browse /></div></div>;
  if (r.kind === "store") return <div class="stage"><div class="phone"><Store /></div></div>;
  if (r.kind === "save") return <div class="stage"><div class="phone"><SavePage /></div></div>;
  if (r.kind === "account") return <div class="stage"><div class="phone"><Account /></div></div>;
  if (r.kind === "terms") return <div class="stage"><div class="phone wide"><Terms /></div></div>;
  if (r.kind === "privacy") return <div class="stage"><div class="phone wide"><Privacy /></div></div>;
  if (r.screen) return <HostScreen key={r.code} code={r.code} />;
  return <div class="stage"><div class="phone"><Room key={r.code} code={r.code} /></div></div>;
}

/* ---------- home ---------- */

function Home() {
  const [join, setJoin] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => { roomToReturnTo().then(setLast); }, []);
  const go = async () => {
    const c = join.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(c)) return setErr("Codes are four letters.");
    setBusy(true);
    if (await roomExists(c)) location.hash = c; else setErr(`No room ${c}. Check the code with your host.`);
    setBusy(false);
  };
  const host = async (screen: boolean) => {
    setBusy(true);
    try { const c = await createRoom(myPid(), screen); location.hash = screen ? `${c}/screen` : c; }
    catch { setErr("Couldn't reach the server. Is it running?"); }
    setBusy(false);
  };
  return (
    <>
      <Wordmark />
      <p class="tag">Charades with a filthy mouth</p>
      {last && (
        <Panel title={`You're in room ${last}`}>
          <p class="sub">Your seat is saved.</p>
          <button class="primary" onClick={() => { location.hash = last; }}>Back to the game</button>
        </Panel>
      )}
      <Panel title="Join a room">
        <input class="code" id="join-code" value={join} maxLength={4} autocapitalize="characters" autocomplete="off" placeholder="ABCD"
          onInput={(e) => { setJoin((e.target as HTMLInputElement).value.toUpperCase()); setErr(""); }}
          onKeyDown={(e) => e.key === "Enter" && go()} />
        <button class="primary" onClick={go} disabled={busy}>Join</button>
      </Panel>
      <Panel title="Host a room">
        {canAirPlay() && <p class="sub">Host from here and you play too. Got a TV with AirPlay? Start the room, then turn on Screen Mirroring: the TV shows the game and your cards stay on this phone.</p>}
        {isIPhoneApp() ? <button class="yellow" onClick={() => host(false)} disabled={busy}>Host from this phone</button> : <>
          <p class="sub">Got a TV? Open <b>vulgaracts.com/tv</b> in its web browser. It shows the code, the clock and the scores, and you run the game from your phone. Sign in first so it knows you're the host.</p>
          <button class="yellow" onClick={() => host(true)} disabled={busy}>Use this screen as the TV</button>
          <p class="sub">No big screen? Host from your phone. You play too.</p>
          <button onClick={() => host(false)} disabled={busy}>Host from this phone</button>
        </>}
        {isIPhoneApp() && <p class="small ink">No AirPlay? Open <b>vulgaracts.com/tv</b> in the TV's web browser, then join its room from here.</p>}
      </Panel>
      {err && <div class="panel error">{err}</div>}
      <Panel title="Only two of you?">
        <p class="sub">One phone, no room needed. Same cards, same rounds.</p>
        <button onClick={() => { location.hash = "duo"; }}>Just the two of us</button>
      </Panel>
      <p class="small"><a href="#" onClick={(e) => { e.preventDefault(); location.hash = ""; }}>← Back to the front page</a></p>
    </>
  );
}

/* ---------- a player's phone ---------- */

function Room({ code }: { code: string }) {
  const [name, setName] = useState(savedName());
  const [avatar, setAvatar] = useState(savedAvatar());
  const [joined, setJoined] = useState(false);
  const [checked, setChecked] = useState(false);
  const [phase, setPhase] = useState<string | null>(null);
  const [taken, setTaken] = useState<Record<number, string>>({});
  // A refresh mid-game lands you straight back in your seat. Until you join, keep an eye on which characters are gone.
  useEffect(() => {
    if (joined) return;
    let off = false;
    const look = () => roomInfo(code).then((info) => {
      if (off) return;
      setPhase(info.phase ?? null);
      const mine = info.ok ? info.players?.find((p) => p.id === seatIn(code)) : undefined;
      if (mine && savedName()) { if (mine.avatar !== undefined) setAvatar(mine.avatar); setJoined(true); }
      else if (info.ok) {
        const t: Record<number, string> = {};
        for (const p of info.players ?? []) if (p.avatar !== undefined) t[p.avatar] = p.name;
        setTaken(t);
        setAvatar((a) => (t[a] ? Array.from({ length: AVATAR_COUNT }, (_, k) => k).find((k) => !t[k]) ?? a : a));
      }
      setChecked(true);
    });
    look();
    const id = setInterval(look, 2500);
    return () => { off = true; clearInterval(id); };
  }, [code, joined]);
  const [bad, setBad] = useState("");
  const submit = () => { if (!name.trim()) return; const why = blockedText(name); if (why) return setBad(BLOCKED_MESSAGE[why]); saveName(name.trim()); saveAvatar(avatar); setJoined(true); };
  if (!checked) return <><Wordmark /><Panel><p>Checking room {code}…</p></Panel></>;
  if (!joined) {
    return (
      <>
        <Wordmark />
        <Panel>
          <h2>Room {code}</h2>
          {phase && phase !== "lobby" && <p class="sub">This game is already going. You'll join as a guesser this round and get cards next game.</p>}
          <label for="name">Your name</label>
          <input id="name" value={name} maxLength={14} autocomplete="off" placeholder="Name"
            onInput={(e) => setName((e.target as HTMLInputElement).value)} onKeyDown={(e) => e.key === "Enter" && submit()} />
          {bad && <p class="err">{bad}</p>}
          <label>Pick a face</label>
          <div class="avatars">
            {Array.from({ length: AVATAR_COUNT }, (_, i) => (
              <button key={i} type="button" class="avbtn" disabled={!!taken[i]} title={taken[i] ? `${taken[i]} has this one` : undefined} aria-pressed={i === avatar} onClick={() => setAvatar(i)}><Avatar n={i} size={64} selected={i === avatar} />{taken[i] && <span class="avtaken">{taken[i]}</span>}</button>
            ))}
          </div>
          <button class="primary" disabled={!name.trim()} onClick={submit}>Join</button>
        </Panel>
        <p class="small"><a href="#" onClick={(e) => { e.preventDefault(); location.hash = "play"; }}>← Different room</a></p>
      </>
    );
  }
  return <Live code={code} name={name.trim()} avatar={avatar} />;
}

function Live({ code, name, avatar }: { code: string; name: string; avatar: number }) {
  const [conn] = useState(() => new Connection(code, seatIn(code), name, avatar));
  const [view, setView] = useState<PlayerView | null>(null);
  const [status, setStatus] = useState(conn.status);
  const [err, setErr] = useState("");
  const [out, setOut] = useState<"" | "removed" | "blocked">("");
  useEffect(() => { rememberRoom(code); return keepScreenOn(); }, [code]);
  const [tv, setTv] = useState({ pid: "", on: false });
  useEffect(() => { const t = tvForRoom(code, (on) => setTv({ pid: t.pid, on })); return t.stop; }, [code]);
  // The host's TV may move the game along by itself, like one opened at vulgaracts.com/tv.
  const runTv = tv.on && !!view?.isHost;
  useEffect(() => { if (runTv) conn.action("useTv", { tv: tv.pid }); }, [runTv, tv.pid]);
  useEffect(() => {
    const off = conn.on((m) => {
      if (m.t === "view") { setView(m.view); setStatus("open"); setErr(""); }
      if (m.t === "error") { if (m.code === "reconnecting") setStatus("reconnecting"); else if (m.code === "removed" || m.code === "blocked_from_room") { setOut(m.code === "removed" ? "removed" : "blocked"); forgetRoom(); tvDone(); conn.close(); } else setErr(friendly(m.code)); }
    });
    return () => { off(); conn.close(); };
  }, [conn]);

  if (out) return (
    <><Wordmark /><Panel title={`You're out of room ${code}`}>
      <p class="sub">The host removed you{out === "blocked" ? " and you can't rejoin this room" : ""}.</p>
      <div class="row">{out === "removed" && <button class="primary" onClick={() => location.reload()}>Rejoin</button>}<button onClick={() => { location.hash = "play"; }}>Leave</button></div>
    </Panel></>
  );
  if (!view) return <><Wordmark /><Panel><p>{status === "reconnecting" ? "Reconnecting…" : `Joining room ${code}…`}</p>{err && <p class="sub">{err}</p>}</Panel></>;
  return (
    <>
      <div class="row between"><Wordmark small /><span class={"pill" + (status === "open" ? "" : " warn")}>{status === "open" ? `Room ${code}` : "Reconnecting…"}</span></div>
      {view.phase === "lobby" && <Lobby view={view} conn={conn} tv={tv.on} />}
      {view.phase === "pick" && (view.myLocked ? <LockedScreen view={view} /> : <PickScreen view={view} conn={conn} />)}
      {view.phase === "pick" && view.isHost && <PickPhase view={view} conn={conn} />}
      {view.phase === "round" && <RoundIntroPhone view={view} conn={conn} />}
      {view.phase === "turn" && <TurnPhone view={view} conn={conn} />}
      {view.phase === "turnend" && <TurnEndPhone view={view} conn={conn} />}
      {view.phase === "final" && <FinalScreen view={view} conn={conn} />}
      {err && <div class="panel error" onClick={() => setErr("")}>{err}</div>}
      <HostGone view={view} conn={conn} />
      <LeaveLink conn={conn} />
    </>
  );
}

/** The host's phone has been gone a minute: anyone signed in can stand in until they're back. */
function HostGone({ view, conn }: { view: PlayerView; conn: Connection }) {
  const [, redraw] = useState(0);
  const gone = view.hostGoneSince;
  const left = gone === null ? 0 : gone + HOST_AWAY_MS - conn.now();
  useEffect(() => { if (gone === null || left <= 0) return; const t = setTimeout(() => redraw((x) => x + 1), left + 200); return () => clearTimeout(t); }, [gone]);
  if (gone === null || view.isHost || left > 0) return null;
  const name = view.hostName;
  return (
    <Panel title={name ? `${name} dropped out` : "The host left"}>
      {view.canHost
        ? <><p class="sub">You can run the game{name ? ` until ${name} is back` : ""}. Everyone keeps their cards and scores.</p><button class="primary" onClick={() => conn.action("takeHost")}>Take over as host</button></>
        : <p class="sub">Anyone signed in can take over as host. <a href="#account" onClick={() => sessionStorage.setItem("va_after_signin", view.code)}>Sign in</a> and you'll come straight back here.</p>}
    </Panel>
  );
}

function LeaveLink({ conn }: { conn: Connection }) {
  const [arm, setArm] = useState(false);
  if (!arm) return <p class="small"><a href="#" onClick={(e) => { e.preventDefault(); setArm(true); }}>Leave this room</a></p>;
  return (
    <div class="panel">
      <p>Leave the room? Your cards stay in the bowl.</p>
      <div class="row"><button class="primary" onClick={() => { conn.action("leave"); forgetRoom(); tvDone(); setTimeout(() => { location.hash = "play"; }, 150); }}>Leave</button><button onClick={() => setArm(false)}>Stay</button></div>
    </div>
  );
}

export function friendly(code: string): string {
  const m: Record<string, string> = {
    too_few_players: "Not enough players yet. Teams need 4, Free-for-All needs 3.",
    not_all_locked: "Someone hasn't locked in their cards yet.",
    host_only: "Only the host can do that.",
    ...BLOCKED_MESSAGE,
    bad_house_deck: "That deck can't be used here.",
    host_is_here: "The host is back.",
    sign_in_to_host: "Sign in first, then you can take over.",
    room_full: "This room is full (16 players).",
    deck_too_small: "Not enough cards in the selected decks for this many players.",
    deck_locked: "Nobody in the room owns that deck.",
    too_many_house_decks: "That's enough custom decks for one room.",
    join_first: "Join the room first.",
    no_swaps_left: "You've used all your swaps.",
    nothing_to_swap: "There are no spare cards left to swap in.",
  };
  return m[code] ?? code.replace(/_/g, " ");
}
