/**
 * The pick screen: your hand of six, tap to choose, or write your own.
 * Selections live on the phone until Lock in; the server only ever sees the
 * final picks, so nothing leaks while you dither.
 */
import { useEffect, useState } from "preact/hooks";
import type { PlayerView, Pick } from "../../server/src/protocol";
import type { Connection } from "./net";
import { Panel, deckClass, deckMark } from "./ui";
import { PlayerChips } from "./Lobby";
import { blockedText, BLOCKED_MESSAGE } from "@vulgar-acts/engine";

const CUSTOM_MAX = 40;
type Sel = { kind: "hand"; i: number } | { kind: "custom"; i: number };
const same = (a: Sel, b: Sel) => a.kind === b.kind && a.i === b.i;

export function PickScreen({ view, conn }: { view: PlayerView; conn: Connection }) {
  const need = view.settings.cardsPerPlayer;
  const [sel, setSel] = useState<Sel[]>([]);
  const [customs, setCustoms] = useState<string[]>([]);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState("");
  const [bad, setBad] = useState("");
  const me = view.players.find((p) => p.id === view.me);

  const toggle = (s: Sel) => {
    if (swapping) return;
    if (sel.some((x) => same(x, s))) return setSel(sel.filter((x) => !same(x, s)));
    if (sel.length >= need) return;
    setSel([...sel, s]);
  };
  const addCustom = () => {
    const t = draft.trim();
    if (!t) return;
    const why = blockedText(t);
    if (why) return setBad(BLOCKED_MESSAGE[why]);
    const i = customs.length;
    setCustoms([...customs, t]);
    if (sel.length < need) setSel([...sel, { kind: "custom", i }]);
    setDraft(""); setWriting(false);
  };
  const lock = () => {
    const picks: Pick[] = sel.map((s) => (s.kind === "hand" ? { hand: s.i } : { custom: customs[s.i] }));
    conn.action("lock", { picks });
  };
  // Selected cards stay put; everything else in the hand is replaced. Taps are ignored until the new
  // cards land, so a double tap can't burn two swaps or select a card that's on its way out.
  const [swapping, setSwapping] = useState(false);
  const left = view.mySwapsLeft;
  const kept = sel.flatMap((s) => (s.kind === "hand" ? [s.i] : []));
  const toSwap = view.myHand.length - kept.length;
  const redraw = () => { setSwapping(true); conn.action("redraw", { keep: kept }); };
  useEffect(() => { setSwapping(false); }, [left]);
  useEffect(() => { if (!swapping) return; const t = setTimeout(() => setSwapping(false), 3000); return () => clearTimeout(t); }, [swapping]);

  const isOn = (s: Sel) => sel.some((x) => same(x, s));

  return (
    <>
      <Panel>
        <h2>{me?.name}, pick {need} for the bowl</h2>
        {view.settings.decks.includes("afterdark") && <p class="pill18">After Dark is in this game · 18+</p>}
        <p class="sub">{sel.length} of {need} selected{sel.length === need ? " · lock in when you're happy" : ""}</p>
        <div class="hand">
          {view.myHand.map((c, i) => (
            <button key={"h" + i} type="button" class={"card" + (isOn({ kind: "hand", i }) ? " on" : "") + deckClass(c.deck)} aria-pressed={isOn({ kind: "hand", i })} onClick={() => toggle({ kind: "hand", i })}>
              <span class="ctext">{c.text}</span>
              <span class="cmark">{deckMark(c.deck)}</span>
            </button>
          ))}
          {customs.map((c, i) => (
            <button key={"c" + i} type="button" class={"card custom" + (isOn({ kind: "custom", i }) ? " on" : "")} aria-pressed={isOn({ kind: "custom", i })} onClick={() => toggle({ kind: "custom", i })}>
              <span class="ctext">{c}</span>
              <span class="cmark by">by {me?.name}</span>
            </button>
          ))}
          <button type="button" class="card custom new" onClick={() => setWriting(!writing)}>+ Write your own</button>
        </div>
        {writing && (
          <div class="writer">
            <label for="ctext">Your card: an inside joke, last weekend, someone in this room</label>
            <div class="row">
              <input id="ctext" value={draft} maxLength={CUSTOM_MAX} placeholder="Up to 40 characters" autocomplete="off"
                onInput={(e) => { setDraft((e.target as HTMLInputElement).value); setBad(""); }} onKeyDown={(e) => e.key === "Enter" && addCustom()} />
              <button type="button" class="yellow" onClick={addCustom} disabled={!draft.trim()}>Add</button>
            </div>
            {bad && <p class="err">{bad}</p>}
            <p class="small ink">{CUSTOM_MAX - draft.length} left</p>
          </div>
        )}
        <div class="row">
          <button type="button" onClick={redraw} disabled={swapping || left <= 0 || toSwap <= 0}>{left <= 0 ? "No swaps left" : kept.length ? `Swap the other ${toSwap}` : `Swap all ${toSwap}`}</button>
        </div>
        {left > 0 && <p class="small">Tap the cards you like to keep them, then swap the rest. {left} {left === 1 ? "swap" : "swaps"} left.</p>}
      </Panel>
      <button class="primary" disabled={swapping || sel.length !== need} onClick={lock}>Lock in</button>
      <p class="small">{view.players.filter((p) => p.locked).length} of {view.players.length} locked in</p>
    </>
  );
}

export function LockedScreen({ view }: { view: PlayerView }) {
  const locked = view.players.filter((p) => p.locked).length;
  return (
    <>
      <div class="alert">
        <p class="tag ink">Locked in</p>
        <h1>Waiting for the others</h1>
        <p class="sub">{locked} of {view.players.length} ready</p>
      </div>
      <Panel title="Who's ready"><PlayerChips view={view} showLock /></Panel>
    </>
  );
}
