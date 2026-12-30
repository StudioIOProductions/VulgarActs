import type { PlayerView, Settings } from "../../server/src/protocol";
import type { Connection } from "./net";
import { Avatar, Seg, Panel, DeckTile, Gate18 } from "./ui";
import { DECK_SUMMARIES } from "@vulgar-acts/decks";
import { shown, canAirPlay, isNative } from "./native";
import { useEffect, useState } from "preact/hooks";
import { me as whoAmI } from "./net";
import { MyHouseDecks } from "./House";
import { RemoveBox } from "./Moderation";

const minFor = (mode: Settings["mode"]) => (mode === "ffa" ? 3 : 4);

export function PlayerChips({ view, showLock = false, conn }: { view: PlayerView; showLock?: boolean; conn?: Connection }) {
  const canRemove = !!conn && view.isHost;
  const [ask, setAsk] = useState<string | null>(null);
  return (
    <><div class="chips">
      {view.players.map((p) => (
        <span key={p.id} class={"chip av" + (p.connected ? "" : " off") + (showLock && p.locked ? " ok" : "") + (p.lateJoiner ? " late" : "")}>
          <Avatar n={p.avatar} size={22} />{p.name}{p.id === view.me ? " (you)" : ""}{p.connected ? "" : " · away"}{p.lateJoiner ? " · late" : ""}{showLock ? (p.locked ? " ✓" : " …") : ""}
          {canRemove && p.id !== view.me && <button class="x" aria-label={`Remove ${p.name}`} onClick={() => setAsk(p.id)}>×</button>}
        </span>
      ))}
    </div>
    {canRemove && <RemoveBox view={view} conn={conn!} pid={ask} onDone={() => setAsk(null)} />}</>
  );
}

/** Host-only settings panel. Used on the host's phone and on the host screen. */
export function SettingsPanel({ view, conn }: { view: PlayerView; conn: Connection }) {
  const st = view.settings;
  const set = (patch: Partial<Settings>) => conn.action("settings", { patch });
  const [gate, setGate] = useState<string[] | null>(null);
  const [lockedNote, setLockedNote] = useState("");
  const setDecks = (v: string[]) => {
    const adding = v.filter((id) => !st.decks.includes(id));
    const adult = adding.filter((id) => DECK_SUMMARIES.find((d) => d.id === id)?.rating === "18+");
    if (adult.length) setGate(v); else set({ decks: v });
  };
  return (
    <Panel title="Settings">
      <label>Mode</label>
      <Seg id="mode" value={st.mode} options={[{ v: "teams", label: "Two teams" }, { v: "ffa", label: "Free-for-all" }]} onChange={(v) => set({ mode: v })} />
      <label>Rounds</label>
      <Seg id="rounds" value={st.rounds} options={[{ v: 2, label: "2" }, { v: 3, label: "3" }]} onChange={(v) => set({ rounds: v as 2 | 3 })} />
      <label>Turn timer</label>
      <Seg id="timer" value={st.timerSec} options={[30, 45, 60, 90].map((v) => ({ v, label: `${v} s` }))} onChange={(v) => set({ timerSec: v })} />
      <label>Cards each puts in the bowl</label>
      <Seg id="per" value={st.cardsPerPlayer} options={[3, 4, 5].map((v) => ({ v, label: String(v) }))} onChange={(v) => set({ cardsPerPlayer: v })} />
      <label>Decks in play</label>
      <div class="deckgrid" id="decks">
        {gate && <Gate18 text="Every card in it is explicit. Confirm everyone in the room is an adult and that nobody will be ambushed." yes="Everyone's 18+" onNo={() => setGate(null)} onYes={() => { set({ decks: gate }); setGate(null); }} />}
        {shown(DECK_SUMMARIES).map((d) => {
          const on = st.decks.includes(d.id);
          const locked = !view.access.decks.includes(d.id);
          return <DeckTile key={d.id} d={d} on={on} locked={locked} starterFull={view.access.starterFull}
            onToggle={() => { const next = on ? st.decks.filter((x) => x !== d.id) : [...st.decks, d.id]; setDecks(next.length ? next : [d.id]); }}
            onLocked={() => setLockedNote(d.title)} />;
        })}
        {view.house.map((h) => {
          const id = "house:" + h.id;
          const on = st.decks.includes(id);
          return (
            <button key={id} type="button" class={"decktile house" + (on ? " on" : "")} aria-pressed={on} onClick={() => { const next = on ? st.decks.filter((x) => x !== id) : [...st.decks, id]; setDecks(next.length ? next : [id]); }}>
              <span class="dt"><b>{h.name}</b><span>{h.count} custom {h.count === 1 ? "card" : "cards"} · {view.players.find((p) => p.id === h.by)?.name}</span></span>
              <span class="dcheck">{on ? "✓ In play" : "Off"}</span>
            </button>
          );
        })}
      </div>
      {lockedNote && <p class="small ink"><b>{lockedNote}</b> is locked. Anyone in the room who owns it can bring it: they tap <b>Sign in</b> in the lobby on their phone. Or get it in the <b>store</b> at vulgaracts.com/#store. <a href="#" onClick={(e) => { e.preventDefault(); setLockedNote(""); }}>OK</a></p>}
      {!view.access.starterFull && <p class="small ink">Starter: the free {DECK_SUMMARIES.find((d) => d.id === "starter")!.freeCount} cards are in play. The full deck unlocks when anyone here owns it.</p>}
      {st.decks.includes("afterdark") && <p class="small ink">After Dark is in play: every phone will show the 18+ mark before cards are dealt.</p>}
      <label>When someone buzzes a card word</label>
      <Seg id="buzz" value={st.buzzPenalty} options={[{ v: "card", label: "Lose the card" }, { v: "point", label: "Lose a point" }, { v: "none", label: "Nothing" }]} onChange={(v) => set({ buzzPenalty: v })} />
    </Panel>
  );
}

/** Signed-out phones get a way to bring their decks without losing the room: sign in, come straight back. */
function SignInHint({ code }: { code: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => { whoAmI().then((m) => setShow(!m.signedIn && !m.offline)); }, []);
  if (!show) return null;
  return <p class="small">Own any decks? <a href="#account" onClick={() => sessionStorage.setItem("va_after_signin", code)}>Sign in to bring them</a>. You'll come straight back here.</p>;
}

export function Lobby({ view, conn, tv = false }: { view: PlayerView; conn: Connection; tv?: boolean }) {
  const me = view.players.find((p) => p.id === view.me);
  const min = minFor(view.settings.mode);
  const enough = view.players.length >= min;
  return (
    <>
      <div class="alert">
        {me && <Avatar n={me.avatar} size={84} />}
        <p class="tag ink">{me ? `You're in, ${me.name}` : "Lobby"}</p>
        <h1>{view.isHost ? "You're the host" : "Waiting for the host"}</h1>
        <p class="sub">{view.players.length} in the room{!view.isHost && view.hostName ? ` · ${view.hostName} is hosting` : ""}</p>
      </div>
      {canAirPlay() && view.isHost && (tv
        ? <Panel title="You're on the TV"><p class="sub">Everyone sees the game up there. Your cards stay on this phone.</p></Panel>
        : <Panel title="Play it on your TV"><p class="sub">Swipe down from the top right corner of this phone, tap <b>Screen Mirroring</b> and pick your TV. It shows the game, not your cards.</p></Panel>)}
      <Panel title="Who's here"><PlayerChips view={view} conn={conn} /></Panel>
      <MyHouseDecks view={view} conn={conn} />
      <SignInHint code={view.code} />
      {view.isHost && (
        <>
          <Panel title="Share the code"><div class="code">{view.code}</div><p class="sub">{isNative() ? "Friends go to vulgaracts.com and type the code. They don't need the app." : "Friends open this same address and type the code."}</p></Panel>
          <SettingsPanel view={view} conn={conn} />
          <button class="primary" disabled={!enough} onClick={() => conn.action("deal")}>Deal the cards</button>
          <p class="small">{enough ? `Bowl will hold ${view.players.length * view.settings.cardsPerPlayer} cards.` : `Need ${min}+ players (${view.players.length} so far).`}</p>
        </>
      )}
    </>
  );
}

/** Host controls during the pick phase: teams and the start buttons. The hand itself is in Pick.tsx. */
export function PickPhase({ view, conn }: { view: PlayerView; conn: Connection }) {
  const locked = view.players.filter((p) => p.locked).length;
  return (
    <>
      {view.teams && <TeamsPanel view={view} conn={conn} />}
      <Panel title="Host controls">
        <p class="sub">{locked} of {view.players.length} locked in.</p>
        <button class="primary" disabled={locked < view.players.length} onClick={() => conn.action("start")}>Start the game</button>
        {locked < view.players.length && locked >= minFor(view.settings.mode) && (
          <button onClick={() => conn.action("start", { force: true })}>Start with who's ready</button>
        )}
      </Panel>
    </>
  );
}

export function TeamsPanel({ view, conn }: { view: PlayerView; conn: Connection }) {
  if (!view.teams) return null;
  const canEdit = view.isHost && view.phase === "pick";
  return (
    <Panel title="Teams">
      <div class="teams">
        {view.teams.map((t, ti) => (
          <div key={ti} class={"team t" + ti}>
            {canEdit ? (
              <input class="teamname" value={t.name} maxLength={20} onChange={(e) => conn.action("renameTeam", { team: ti, name: (e.target as HTMLInputElement).value })} />
            ) : <h3>{t.name}</h3>}
            {t.members.map((id) => {
              const p = view.players.find((x) => x.id === id);
              if (!p) return null;
              return (
                <div key={id} class="member">
                  <Avatar n={p.avatar} size={22} /><span class="mname">{p.name}</span>
                  {canEdit && <button class="tiny" onClick={() => conn.action("moveTeam", { pid: id, team: 1 - ti })} aria-label={`Move ${p.name} to the other team`}>{ti === 0 ? "→" : "←"}</button>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {canEdit && <button onClick={() => conn.action("shuffleTeams")}>Shuffle teams</button>}
    </Panel>
  );
}
