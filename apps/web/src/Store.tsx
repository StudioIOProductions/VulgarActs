/** The deck store. Signed-in people buy; everyone else is sent to sign in first and comes straight back. */
import { useEffect, useState } from "preact/hooks";
import { DECK_SUMMARIES, UPCOMING } from "@vulgar-acts/decks";
import { Wordmark, Panel } from "./ui";
import { me, catalog, checkout, type Me, type Catalog } from "./net";
import { isNative, shown } from "./native";
import { unsavedCards } from "./House";

const LAUNCH = ["starter_full", "office", "pop", "patent", "foulballs"];
/** The collection goes on sale by itself once every deck in it has cards. */
const WAITING = UPCOMING.filter((u) => LAUNCH.includes(u.id));
const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const SAMPLES: Record<string, string> = {
  afterdark: "“Corn on the cob blowjob” · “Ghost sex” · “Potato-powered vibrator”",
  office: "“Per my last email, bitch!” · “Swivel chair jousting” · “Zoom call on the toilet”",
  pop: "“Breastfeeding a Labubu” · “Furby exorcism” · “Terminator using self-checkout”",
};

export function Store() {
  const [who, setWho] = useState<Me | null>(null);
  const [cat, setCat] = useState<Catalog | null>(null);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const done = (location.hash.match(/done=(\w+)/) ?? [])[1];
  useEffect(() => { me().then(setWho); catalog().then(setCat); }, []);
  useEffect(() => { if (done) { const t = setInterval(() => me().then(setWho), 2500); setTimeout(() => clearInterval(t), 30000); return () => clearInterval(t); } }, [done]);

  const signedIn = !!who && who.signedIn;
  const skus = signedIn ? (who as Extract<Me, { signedIn: true }>).skus : [];
  const owns = (sku: string) => skus.includes(sku) || (sku === "launch" && LAUNCH.every((k) => skus.includes(k)));
  // Expansions build on the main deck: without it, one checkout covers both.
  const hasMain = owns("starter_full");
  const needsMain = (sku: string) => sku !== "starter_full" && !hasMain;
  const passActive = skus.includes("pass");
  const passOpen = !!cat?.pass?.open;
  const toSignIn = () => { sessionStorage.setItem("va_after_signin", "store"); location.hash = "account"; };

  const buy = async (sku: string) => {
    if (!signedIn) return toSignIn();
    setBusy(sku); setNote("");
    const r = await checkout(sku);
    setBusy("");
    if (!r.ok) { setNote(r.status === 401 ? "Sign in first." : r.error); return; }
    location.href = r.data.url;
  };

  const Btn = ({ sku, label }: { sku: string; label: string }) => owns(sku)
    ? <button class="owned" disabled>Owned</button>
    : isNative()
      ? <button disabled title="Coming in the next update">Soon</button>
      : <button class="primary" disabled={busy === sku || (cat !== null && !cat.live)} onClick={() => buy(sku)}>{busy === sku ? "One sec…" : label}</button>;
  const price = (sku: string) => cat ? money(cat.prices[sku].cents) + (cat.prices[sku].recurring ? " / year" : "") : "…";

  return (
    <>
      <div class="row between"><Wordmark small /><span class="pill">Deck store</span></div>
      {done && <Panel><h3>{owns(done) ? "It's yours." : "Thanks — finishing up…"}</h3><p class="sub">{owns(done) ? "The deck is on your account and comes with you into any room." : "Payment went through. Your decks appear here within a few seconds."}</p>{owns("starter_full") && unsavedCards().length > 0 && <button class="primary" onClick={() => { location.hash = "save"; }}>Save tonight's custom cards</button>}</Panel>}
      {note && <p class="small"><b>{note}</b></p>}
      {cat && !cat.live && !isNative() && <p class="small">The store is in preview — nothing can be bought yet.</p>}
      {isNative() && <p class="small">Buying inside the app is coming in the next update. Decks you already own are all here.</p>}

      <Panel tone="paper" cls="offer">
        <img class="offerart" src="/img/everything.jpg" alt="" />
        <h2>Launch Collection</h2>
        <p class="sub"><b>Five decks, 500+ cards, yours forever</b> — the full Starter plus Office Party, Pop Culture Trash, Patent Rejected and Foul Balls. Save as many custom decks as you like.</p>
        <div class="row between"><span class="price">{price("launch")} <small>one time</small></span>{WAITING.length && !owns("launch") ? <button disabled>Coming soon</button> : <Btn sku="launch" label="Get the collection" />}</div>
        {!owns("launch") && <p class="small">{WAITING.length
          ? <>On sale when {WAITING.map((u) => u.title).join(" and ")} {WAITING.length > 1 ? "are" : "is"} ready. The other decks are below.</>
          : hasMain
          ? "You already own the main deck, so adding the other decks one at a time costs you less than the collection."
          : <><b>Buying together saves you $2.</b> If you want all five, get this first: what you pay for a single deck doesn't come off the price later.</>}</p>}
      </Panel>

      {passOpen && <Panel tone="dark" cls="offer">
        <img class="offerart" src="/img/pass.jpg" alt="" />
        <h2>Vulgar Acts Pass</h2>
        <p class="sub"><b>For the obsessed.</b> Every new deck the day it drops. Decks released while you're a member are yours to keep, even if you cancel.</p>
        <p class="sub">{money(cat!.pass.firstYear)} for your first year, then {money(cat!.prices.pass.cents)} a year.{!owns("launch") && <> The Pass adds to the Launch Collection, so your first payment covers both: <b>{money(cat!.prices.launch.cents + cat!.pass.firstYear)}</b>.</>}</p>
        <div class="row between"><span class="price">{money(cat!.pass.firstYear)} <small>first year</small></span>{passActive ? <button class="owned" disabled>Active</button> : <Btn sku="pass" label={owns("launch") ? "Get the Pass" : "Get both"} />}</div>
      </Panel>}

      <h3 class="or">Or start with the main deck</h3>
      {who !== null && !hasMain && <p class="small">Expansions need the main deck. Add one now and both go in the same checkout.</p>}
      {shown(DECK_SUMMARIES).map((d) => {
        const sku = d.id === "starter" ? "starter_full" : d.id;
        return (
          <div key={d.id} class={"deckrow"} style={{ borderColor: d.color }}>
            <img src={d.art} alt="" />
            <div class="info">
              <b>{d.id === "starter" ? "Main deck" : d.title}</b>
              <span class="small">{d.id === "starter" ? `${d.freeCount} cards free · unlock all ${d.count}` : `${d.count} cards`}{d.rating === "18+" ? " · 18+" : ""}</span>
              {d.id === "afterdark" && <span class="small">Sold on its own. Plays on the website; not in the phone app yet.</span>}
              {d.id === "starter" && <span class="small">Save your custom cards after every game.</span>}
              {SAMPLES[d.id] && <span class="small sample">{SAMPLES[d.id]}</span>}
              <div class="row between"><span class="price">{price(sku)}{!owns(sku) && needsMain(sku) && cat && <small> + {money(cat.prices.starter_full.cents)} main deck</small>}</span><Btn sku={sku} label={needsMain(sku) ? "Get both" : "Unlock"} /></div>
            </div>
          </div>
        );
      })}

      {UPCOMING.map((u) => (
        <div key={u.id} class="deckrow" style={{ borderColor: u.color }}>
          <img src={u.art} alt="" />
          <div class="info">
            <b>{u.title}</b>
            <span class="small">{u.blurb}</span>
            <div class="row between"><span class="price">{cat ? money(cat.prices[u.id].cents) : "…"}</span><button disabled>Coming soon</button></div>
          </div>
        </div>
      ))}

      <Panel title="How paying works">
        <ul class="plain">
          <li><b>Playing is free.</b> No account to join, host, or play the {DECK_SUMMARIES.find((d) => d.id === "starter")!.freeCount}-card Starter.</li>
          <li><b>The main deck comes first.</b> Expansions add to it, so you'll need it to buy them one at a time. The Launch Collection includes it.</li>
          <li><b>Keep your inside jokes.</b> Saving custom cards comes with the main deck and the Launch Collection.</li>
          <li><b>One buyer unlocks the room.</b> If anyone in the room owns a deck, the host can put it in the bowl.</li>
          <li><b>Buy once, play anywhere.</b> Decks are tied to your email, not your phone.</li>
          <li><b>No ads, no energy, no loot boxes.</b> Decks are the only thing for sale.</li>
        </ul>
        <p class="small">Card payments are handled by Stripe; we never see your card number. <a href="#terms">Terms</a> · <a href="#privacy">Privacy</a></p>
      </Panel>
      <p class="small"><a href="#" onClick={(e) => { e.preventDefault(); location.hash = ""; }}>← Front page</a> · <a href="#account">Account</a></p>
    </>
  );
}
