/** Account: sign in with an emailed link, see what you own, sign out. No passwords anywhere. */
import { useEffect, useState } from "preact/hooks";
import { DECK_SUMMARIES } from "@vulgar-acts/decks";
import { Wordmark, Panel } from "./ui";
import { me, startSignIn, signOut, portal, submitCode, deleteAccount, roomToReturnTo, type Me } from "./net";
import { openExternal, shown } from "./native";
import { HouseManager } from "./House";

const ERRORS: Record<string, string> = {
  used: "That link was already used. Ask for a fresh one.",
  expired: "That link expired (they last 15 minutes). Ask for a fresh one.",
  bad: "That link didn't look right. Ask for a fresh one.",
};

const PENDING = "va_signin_pending";
function pendingEmail(): string {
  try { const x = JSON.parse(localStorage.getItem(PENDING) ?? ""); if (x.email && Date.now() - x.at < 15 * 60 * 1000) return x.email; } catch {}
  return "";
}
const setPending = (email: string) => { try { email ? localStorage.setItem(PENDING, JSON.stringify({ email, at: Date.now() })) : localStorage.removeItem(PENDING); } catch {} };

export function Account() {
  const [who, setWho] = useState<Me | null>(null);
  // Fetching the code means leaving for the mail app, and phones often reload the page behind your back. Pick up where you were.
  const [waiting] = useState(pendingEmail);
  const [email, setEmail] = useState(waiting);
  const [state, setState] = useState<"idle" | "busy" | "sent">(waiting ? "sent" : "idle");
  const [room, setRoom] = useState<string | null>(null);
  useEffect(() => { roomToReturnTo().then(setRoom); }, []);
  const [err, setErr] = useState(() => { const m = location.hash.match(/err=(\w+)/); return m ? ERRORS[m[1]] ?? ERRORS.bad : ""; });
  const [devLink, setDevLink] = useState("");
  const [code, setCode] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [delBusy, setDelBusy] = useState(false);
  // Someone sent here from the store or the save page goes straight back once they're in.
  const landed = (m: Me) => { setWho(m); if (m.signedIn) setPending(""); const to = sessionStorage.getItem("va_after_signin"); if (m.signedIn && to && (to === "store" || to === "save" || /^[A-Z]{4}$/.test(to))) { sessionStorage.removeItem("va_after_signin"); location.hash = to; } };
  useEffect(() => { me().then(landed); }, []);

  const go = async () => {
    const e = email.trim();
    if (!e.includes("@")) { setErr("Type the email you'll check right now."); return; }
    setErr(""); setState("busy");
    const r = await startSignIn(e);
    if (!r.ok) { setErr(r.error); setState("idle"); return; }
    if (r.devLink) { setDevLink(r.devLink); if (r.devCode) setCode(r.devCode); }
    setPending(e); setState("sent");
  };
  const enterCode = async () => {
    const c = code.replace(/\D/g, "");
    if (c.length !== 6) { setErr("Six digits."); return; }
    setCodeBusy(true); setErr("");
    const r = await submitCode(email.trim(), c);
    setCodeBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    landed(await me());
  };
  const nuke = async () => {
    setDelBusy(true);
    const ok = await deleteAccount();
    setDelBusy(false);
    if (!ok) { setErr("Couldn't delete just now. Try again, or email us."); return; }
    setConfirmDel(false); setWho({ signedIn: false }); setState("idle"); setEmail("");
  };
  const out = async () => { await signOut(); setWho({ signedIn: false }); setState("idle"); };
  const back = (e: Event) => { e.preventDefault(); location.hash = ""; };

  if (who === null) return <><div class="row between"><Wordmark small /><span class="pill">Account</span></div><p class="small">One sec…</p></>;

  if (!who.signedIn && who.offline) return (
    <>
      <div class="row between"><Wordmark small /><span class="pill">Account</span></div>
      <Panel title="Can't reach the server"><p class="sub">You haven't been signed out. This phone just couldn't connect.</p><button class="primary" onClick={() => { setWho(null); me().then(landed); }}>Try again</button></Panel>
    </>
  );

  if (who.signedIn) {
    const owned = shown(DECK_SUMMARIES).filter((d) => d.id === "starter" || who.decks.includes(d.id));
    const starter = DECK_SUMMARIES.find((d) => d.id === "starter")!;
    const passDate = who.passUntil ? new Date(who.passUntil).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : null;
    return (
      <>
        <div class="row between"><Wordmark small /><span class="pill">Account</span></div>
        <Panel title="You're in">
          <p class="sub">Signed in as <b>{who.email}</b>. Anything you buy follows this email to any phone, web or app.</p>
          {room && <button class="primary" onClick={() => { location.hash = room; }}>Back to room {room}</button>}
        </Panel>
        <Panel title="Your decks">
          {passDate && <p class="sub"><b>Vulgar Acts Pass</b> active until {passDate}. Every new deck released until then is yours to keep. <a href="#" onClick={async (e) => { e.preventDefault(); const r = await portal(); if (r.ok) openExternal(r.data.url); }}>Manage or cancel</a></p>}
          <div class="list">{owned.map((d) => <div key={d.id}><span>{d.title}</span><span class="small">{d.id === "starter" ? (who.starterFull ? `${d.count} cards · full` : `${starter.freeCount} of ${d.count} cards · free`) : `${d.count} cards`}</span></div>)}</div>
          {who.decks.length === 0 && !who.starterFull && <p class="small">Just the free Starter so far. <a href="#store">Browse the store</a>.</p>}
          <p class="small">Decks you own come with you into any room: host or join from this phone and the lobby unlocks them for everyone there.</p>
        </Panel>
        <HouseManager full={who.starterFull} />
        <div class="row"><button onClick={out}>Sign out</button><button class="yellow" onClick={() => { location.hash = "store"; }}>Store</button><button class="primary" onClick={() => { location.hash = "play"; }}>Play</button></div>
        <Panel title="Delete my account" cls="danger">
          {!confirmDel
            ? <><p class="sub">Removes your email, sign-ins, decks and saved cards for good, and cancels an active Pass. No refunds for what's been bought.</p><button onClick={() => setConfirmDel(true)}>Delete my account…</button></>
            : <><p class="sub"><b>Sure?</b> This can't be undone. {who.decks.length > 0 && <span>You'll lose {who.decks.length} deck{who.decks.length === 1 ? "" : "s"}{who.starterFull ? " and the full Starter" : ""}.</span>}</p>
              {err && <p class="err">{err}</p>}
              <div class="row"><button onClick={() => { setConfirmDel(false); setErr(""); }}>Keep it</button><button class="primary" disabled={delBusy} onClick={nuke}>{delBusy ? "Deleting…" : "Yes, delete everything"}</button></div></>}
        </Panel>
        <p class="small"><a href="#" onClick={back}>← Front page</a></p>
      </>
    );
  }

  if (state === "sent") return (
    <>
      <div class="row between"><Wordmark small /><span class="pill">Account</span></div>
      <Panel title="Check your email">
        <p class="sub">We sent a six-digit code to <b>{email.trim()}</b>. Type it here and you're in.</p>
        <input class="code" inputMode="numeric" autocomplete="one-time-code" placeholder="123456" maxLength={6} value={code} onInput={(e) => setCode((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === "Enter") enterCode(); }} />
        {err && <p class="err">{err}</p>}
        <button class="primary big" disabled={codeBusy || code.replace(/\D/g, "").length !== 6} onClick={enterCode}>{codeBusy ? "Checking…" : "Sign in"}</button>
        <p class="small">The email also has a link; tapping it works if your mail app opens it in this browser. The code is the sure thing. Both last 15 minutes.</p>
        {devLink && <p class="small">Dev build, no mail set up — the code is filled in for you.</p>}
        <p class="small">Nothing arrived? Check spam, or <a href="#" onClick={(e) => { e.preventDefault(); setPending(""); setState("idle"); setCode(""); }}>try a different email</a>.</p>
      </Panel>
      <p class="small"><a href="#" onClick={back}>← Front page</a></p>
    </>
  );

  return (
    <>
      <div class="row between"><Wordmark small /><span class="pill">Account</span></div>
      <Panel title="Sign in">
        <p class="sub">No password. Type your email and we'll send a six-digit code. You only need this to buy decks; playing is free and needs nothing.</p>
        <input type="email" inputMode="email" autocomplete="email" placeholder="you@example.com" value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === "Enter") go(); }} />
        {err && <p class="err">{err}</p>}
        <button class="primary big" disabled={state === "busy"} onClick={go}>{state === "busy" ? "Sending…" : "Email me a code"}</button>
        <p class="small">We keep your email and nothing else. <a href="#privacy">Privacy</a>.</p>
      </Panel>
      <p class="small"><a href="#" onClick={back}>← Front page</a></p>
    </>
  );
}
