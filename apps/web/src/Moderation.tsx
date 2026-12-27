/** Reporting a card another player wrote, and the host's controls for removing or blocking someone. */
import { useState } from "preact/hooks";
import type { PlayerView } from "../../server/src/protocol";
import type { Connection } from "./net";
import { Panel } from "./ui";

const REASONS: [id: string, label: string][] = [["hate", "Hateful"], ["minor", "Sexual, about a minor"], ["person", "Targets a real person"], ["other", "Something else"]];

/** A quiet "Report" link that asks why, then pulls the card from the game for everyone. */
export function Report({ index, conn, text }: { index: number | null; conn: Connection; text?: string }) {
  const [open, setOpen] = useState(false);
  if (index === null) return null;
  if (!open) return <button type="button" class="reportlink" onClick={() => setOpen(true)} aria-label={text ? `Report ${text}` : "Report this card"}>Report</button>;
  return (
    <div class="reportbox">
      <b>What's wrong with it?</b>
      <div class="chips">{REASONS.map(([id, label]) => <button key={id} type="button" onClick={() => { conn.action("report", { index, reason: id }); setOpen(false); }}>{label}</button>)}</div>
      <p class="small">It comes out of the game for everyone and we review it. Nobody is told who reported it. <a href="#" onClick={(e) => { e.preventDefault(); setOpen(false); }}>Never mind</a></p>
    </div>
  );
}

/** Asks before removing. Blocking also keeps them from coming back to this room. */
export function RemoveBox({ view, conn, pid, onDone }: { view: PlayerView; conn: Connection; pid: string | null; onDone: () => void }) {
  const p = view.players.find((x) => x.id === pid);
  if (!p) return null;
  const go = (how: "remove" | "block") => { conn.action(how, { pid: p.id }); onDone(); };
  return (
    <div class="reportbox">
      <b>Remove {p.name}?</b>
      <div class="chips"><button type="button" onClick={() => go("remove")}>Remove</button><button type="button" onClick={() => go("block")}>Remove and block</button><button type="button" onClick={onDone}>Cancel</button></div>
      <p class="small">Blocking keeps them from rejoining this room.</p>
    </div>
  );
}

/** Host only: a card was reported, and whose it was. */
export function ReportedNotice({ view, conn }: { view: PlayerView; conn: Connection }) {
  const [seen, setSeen] = useState(0);
  const [ask, setAsk] = useState<string | null>(null);
  const n = view.reported.length;
  const who = view.players.find((p) => p.id === view.reported[n - 1]);
  if (n <= seen || !who) return null;
  return (
    <Panel title="A card was reported">
      <p class="sub">It was {who.id === view.me ? "yours" : `from ${who.name}`}, and it's out of the game.</p>
      {ask ? <RemoveBox view={view} conn={conn} pid={ask} onDone={() => { setAsk(null); setSeen(n); }} />
        : <div class="row">{who.id !== view.me && <button onClick={() => setAsk(who.id)}>Remove {who.name}…</button>}<button onClick={() => setSeen(n)}>OK</button></div>}
    </Panel>
  );
}
