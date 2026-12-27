/**
 * Saved custom decks. After a game each phone quietly keeps that night's custom cards (localStorage),
 * so nothing is lost if the host starts another round while someone is still signing in.
 */
import { useEffect, useRef, useState } from "preact/hooks";
import type { PlayerView } from "../../server/src/protocol";
import type { Connection } from "./net";
import { Wordmark, Panel } from "./ui";
import { me, catalog, checkout, listHouse, createHouse, updateHouse, deleteHouse, type Me, type HouseDeck } from "./net";
import { isNative } from "./native";

const KEY = "va_unsaved";
const CARD_MAX = 40;
type Unsaved = { room: string; cards: string[]; seen: string[] };
const read = (): Unsaved => {
  try { const u = JSON.parse(localStorage.getItem(KEY) ?? ""); if (Array.isArray(u.cards) && Array.isArray(u.seen)) return u; } catch {}
  return { room: "", cards: [], seen: [] };
};
const write = (u: Unsaved) => { try { localStorage.setItem(KEY, JSON.stringify(u)); } catch {} };
export const unsavedCards = () => read().cards;

/** Remember a finished game's custom cards once; saving or clearing them must not bring them back on refresh. */
function remember(room: string, cards: string[]) {
  const u = read();
  const sig = room + "|" + cards.join("|");
  if (!cards.length || u.seen.includes(sig)) return;
  write({ room, cards: [...new Set([...u.cards, ...cards])].slice(0, 200), seen: [sig, ...u.seen].slice(0, 20) });
}

/** On the end screen: the prompt. */
export function SavePrompt({ room, cards }: { room: string; cards: string[] }) {
  const [n, setN] = useState(0);
  const had = useRef<string[]>([]);
  useEffect(() => {
    // A card reported while this screen is up mustn't stay behind to be saved.
    const pulled = had.current.filter((c) => !cards.includes(c));
    if (pulled.length) { const u = read(); write({ ...u, cards: u.cards.filter((c) => !pulled.includes(c)), seen: [room + "|" + cards.join("|"), ...u.seen] }); }
    else remember(room, cards);
    had.current = cards;
    setN(unsavedCards().length);
  }, [room, cards.join("|")]);
  if (!n) return null;
  return (
    <Panel cls="saveprompt">
      <h2>Save tonight's custom cards</h2>
      <p class="sub">Keep the inside jokes and play them again next time.</p>
      <button class="primary" onClick={() => { location.hash = "save"; }}>Save {n} {n === 1 ? "card" : "cards"}</button>
    </Panel>
  );
}

const Head = () => <div class="row between"><Wordmark small /><span class="pill">Custom cards</span></div>;

export function SavePage() {
  const [u, setU] = useState(read());
  const [off, setOff] = useState<string[]>([]);
  const [who, setWho] = useState<Me | null>(null);
  const [decks, setDecks] = useState<HouseDeck[]>([]);
  const [target, setTarget] = useState("new");
  const [name, setName] = useState("");
  const [price, setPrice] = useState("$4.99");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState<HouseDeck | null>(null);
  useEffect(() => {
    me().then(async (m) => { if (m.signedIn) { const d = await listHouse(); if (d) setDecks(d); } setWho(m); });
    catalog().then((c) => { if (c) setPrice(`$${(c.prices.starter_full.cents / 100).toFixed(2)}`); });
  }, []);
  const chosen = u.cards.filter((c) => !off.includes(c));
  const canSave = who?.signedIn && who.starterFull;
  const Back = () => <p class="small">{u.room && <><a href={"#" + u.room}>← Back to room {u.room}</a> · </>}<a href="#account">Account</a></p>;

  const save = async () => {
    setBusy(true); setErr("");
    const into = decks.find((d) => d.id === target);
    const r = into ? await updateHouse(into.id, into.name, [...into.cards, ...chosen]) : await createHouse(name, chosen);
    setBusy(false);
    if (!r.ok) return setErr(r.error === "needs_main" ? "Saving comes with the main deck." : r.error);
    const next = { ...u, cards: [] };
    write(next); setU(next); setSaved(r.data.deck);
  };
  const buy = async () => {
    setBusy(true); setErr("");
    const r = await checkout("starter_full");
    if (r.ok) { location.href = r.data.url; return; }
    setBusy(false); setErr(r.error);
  };

  if (saved) return (
    <><Head />
      <Panel title="Saved"><p class="sub"><b>{saved.name}</b> now has {saved.cards.length} {saved.cards.length === 1 ? "card" : "cards"}. Next time you're in a lobby on this phone, tap it to put it in play.</p>
        <p class="small">You can rename it or edit the cards on your <a href="#account">account page</a>.</p></Panel>
      <Back /></>
  );
  if (!u.cards.length) return (
    <><Head /><Panel title="Nothing to save yet"><p class="sub">When a game with custom cards ends, they'll be waiting here.</p></Panel><Back /></>
  );
  return (
    <>
      <Head />
      <Panel title="Save tonight's custom cards">
        <p class="sub">Untick anything that was only funny at the time.</p>
        <div class="ticks">
          {u.cards.map((c) => (
            <label key={c} class="tick"><input type="checkbox" checked={!off.includes(c)} onChange={() => setOff(off.includes(c) ? off.filter((x) => x !== c) : [...off, c])} /><span>{c}</span></label>
          ))}
        </div>
      </Panel>
      {who === null && <p class="small">One sec…</p>}
      {who && !canSave && (
        <Panel title="Comes with the main deck">
          <p class="sub">Saving custom cards is included with the full main deck, the Launch Collection and the Pass. Your cards will wait on this phone.</p>
          {isNative() ? <p class="small">Buying inside the app is coming in the next update.{!who.signedIn && " Already own it? Sign in."}</p>
            : who.signedIn && <><button class="primary" disabled={busy} onClick={buy}>{busy ? "One sec…" : `Get it · ${price}`}</button><p class="small">286 cards, one time. Or see the <a href="#store">Launch Collection and Pass</a>.</p></>}
          {!who.signedIn && <><button class="primary" onClick={() => { sessionStorage.setItem("va_after_signin", "save"); location.hash = "account"; }}>Sign in</button>{!isNative() && <p class="small">The main deck is {price}, one time. Sign in first so it's saved to you.</p>}</>}
          {err && <p class="err">{err}</p>}
        </Panel>
      )}
      {canSave && (
        <Panel title="Where to?">
          {decks.length > 0 && (
            <select value={target} onChange={(e) => setTarget((e.target as HTMLSelectElement).value)} aria-label="Which deck">
              <option value="new">A new deck</option>
              {decks.map((d) => <option key={d.id} value={d.id}>Add to {d.name}</option>)}
            </select>
          )}
          {target === "new" && <><label for="dname">Name this deck</label><input id="dname" value={name} maxLength={24} autocomplete="off" placeholder="Lake House Crew" onInput={(e) => setName((e.target as HTMLInputElement).value)} /></>}
          {err && <p class="err">{err}</p>}
          <button class="primary" disabled={busy || !chosen.length || (target === "new" && !name.trim())} onClick={save}>{busy ? "Saving…" : `Save ${chosen.length} ${chosen.length === 1 ? "card" : "cards"}`}</button>
        </Panel>
      )}
      <Back />
    </>
  );
}

/** Lobby: a signed-in player puts their saved decks in play for the room. */
export function MyHouseDecks({ view, conn }: { view: PlayerView; conn: Connection }) {
  const [decks, setDecks] = useState<HouseDeck[]>([]);
  useEffect(() => { listHouse().then((d) => d && setDecks(d)); }, []);
  if (!decks.length) return null;
  return (
    <Panel title="Your custom decks">
      <p class="sub">Tap one to put it in play for this room.</p>
      <div class="chips">
        {decks.map((d) => {
          const on = view.house.some((h) => h.id === d.id);
          return <button key={d.id} type="button" class={"housebtn" + (on ? " yellow" : "")} aria-pressed={on} onClick={() => conn.action(on ? "dropHouse" : "bringHouse", { ...d })}>{on ? "✓ " : "+ "}{d.name} · {d.cards.length}</button>;
        })}
      </div>
    </Panel>
  );
}

/** Account page: rename, edit and delete. */
export function HouseManager({ full }: { full: boolean }) {
  const [decks, setDecks] = useState<HouseDeck[] | null>(null);
  const [open, setOpen] = useState("");
  const [waiting] = useState(unsavedCards().length);
  useEffect(() => { listHouse().then((d) => setDecks(d ?? [])); }, []);
  if (!decks) return null;
  return (
    <Panel title="Your custom decks">
      {waiting > 0 && <p class="sub"><a href="#save"><b>{waiting} custom {waiting === 1 ? "card" : "cards"}</b> from your last game {waiting === 1 ? "is" : "are"} waiting to be saved</a>.</p>}
      {!decks.length && <p class="small">{full ? "Write your own cards during a game, then save them from the end screen." : <>Saving your own cards comes with the main deck. <a href="#store">See the store</a>.</>}</p>}
      {decks.map((d) => open === d.id
        ? <Editor key={d.id} deck={d} onDone={(n) => { setDecks(n ? decks.map((x) => (x.id === d.id ? n : x)) : decks.filter((x) => x.id !== d.id)); setOpen(""); }} onCancel={() => setOpen("")} />
        : <div key={d.id} class="row between houserow"><span><b>{d.name}</b> <span class="small">{d.cards.length} {d.cards.length === 1 ? "card" : "cards"}</span></span><button onClick={() => setOpen(d.id)}>Edit</button></div>)}
    </Panel>
  );
}

function Editor({ deck, onDone, onCancel }: { deck: HouseDeck; onDone: (d: HouseDeck | null) => void; onCancel: () => void }) {
  const [name, setName] = useState(deck.name);
  const [cards, setCards] = useState(deck.cards);
  const [draft, setDraft] = useState("");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const add = () => { const t = draft.trim(); if (t) { setCards([...cards, t]); setDraft(""); } };
  const save = async () => { setBusy(true); const r = await updateHouse(deck.id, name, cards); setBusy(false); if (r.ok) onDone(r.data.deck); else setErr(r.error); };
  const del = async () => { setBusy(true); const ok = await deleteHouse(deck.id); setBusy(false); if (ok) onDone(null); else setErr("Couldn't delete it just now."); };
  return (
    <div class="houseedit">
      <label>Deck name</label><input value={name} maxLength={24} onInput={(e) => setName((e.target as HTMLInputElement).value)} aria-label="Deck name" />
      <div class="chips">{cards.map((c, i) => <span key={c + i} class="chip">{c}<button class="x" aria-label={`Remove ${c}`} onClick={() => setCards(cards.filter((_, k) => k !== i))}>×</button></span>)}</div>
      <div class="row"><input value={draft} maxLength={CARD_MAX} placeholder="Add a card" aria-label="Add a card" onInput={(e) => setDraft((e.target as HTMLInputElement).value)} onKeyDown={(e) => e.key === "Enter" && add()} /><button disabled={!draft.trim()} onClick={add}>Add</button></div>
      {err && <p class="err">{err}</p>}
      <div class="row"><button class="primary" disabled={busy || !name.trim() || !cards.length} onClick={save}>Save changes</button><button onClick={onCancel}>Cancel</button></div>
      {sure ? <div class="row"><button disabled={busy} onClick={del}>Yes, delete this deck</button><button onClick={() => setSure(false)}>Keep it</button></div>
        : <p class="small"><a href="#" onClick={(e) => { e.preventDefault(); setSure(true); }}>Delete this deck</a></p>}
    </div>
  );
}
