/** Reporting a card a player wrote, and the host's controls for removing or blocking someone. */
import { useState } from "preact/hooks";
import type { PlayerView } from "../../server/src/protocol";
import type { Connection } from "./net";

/** One quiet link at the foot of the end screen. */
export function ReportCard({ view, conn }: { view: PlayerView; conn: Connection }) {
  const [open, setOpen] = useState(false);
  if (!view.reportable.length) return null;
  if (!open) return <p class="small"><a href="#" onClick={(e) => { e.preventDefault(); setOpen(true); }}>Report a card</a></p>;
  return (
    <div class="reportbox">
      <b>Which card?</b>
      <div class="chips">{view.reportable.map((c) => <button key={c.index} type="button" onClick={() => { conn.action("report", { index: c.index }); setOpen(false); }}>{c.text}</button>)}</div>
      <p class="small">It disappears for everyone here and we take a look. <a href="#" onClick={(e) => { e.preventDefault(); setOpen(false); }}>Never mind</a></p>
    </div>
  );
}

/** Asks before removing. Blocking also keeps them from coming back to this room. */
export function RemoveBox({ view, conn, pid, onDone }: { view: PlayerView; conn: Connection; pid: string | null; onDone: () => void }) {
  const p = view.players.find((x) => x.id === pid);
  if (!p) return null;
  const go = (how: "remove" | "block" | "makeHost") => { conn.action(how, { pid: p.id }); onDone(); };
  return (
    <div class="reportbox">
      <b>{p.name}</b>
      <div class="chips"><button type="button" onClick={() => go("makeHost")}>Make host</button><button type="button" onClick={() => go("remove")}>Remove</button><button type="button" onClick={() => go("block")}>Remove and block</button><button type="button" onClick={onDone}>Cancel</button></div>
      <p class="small">Blocking keeps them from rejoining this room.</p>
    </div>
  );
}
