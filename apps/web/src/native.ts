/** Native-shell glue. Every call is a no-op in a plain browser, so the web build never pays for it. */
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export const isNative = () => Capacitor.isNativePlatform();
export const platform = () => Capacitor.getPlatform() as "web" | "ios" | "android";

/** The first app version ships without After Dark: it stays on the website until this list is emptied. */
const NOT_IN_APP = ["afterdark"];
export const shown = <T extends { id: string }>(decks: T[]): T[] => (isNative() ? decks.filter((d) => !NOT_IN_APP.includes(d.id)) : decks);

/** The apps' sign-in, kept in the phone's own app storage: it survives restarts, updates and iOS clearing web data. */
let token = "";
export const appToken = () => token;
export async function setAppToken(t: string): Promise<void> {
  if (!isNative()) return;
  token = t;
  const { Preferences } = await import("@capacitor/preferences");
  if (t) await Preferences.set({ key: "va_token", value: t }); else await Preferences.remove({ key: "va_token" });
}

/** Address to put in links and QR codes; inside the apps `location` is only a local shell. */
export const siteUrl = () => (isNative() ? "https://vulgaracts.com/" : location.origin + "/");

/** Keep the screen on while a room is open. A phone that sleeps mid-game drops out of the room. */
export function keepScreenOn(): () => void {
  let off = false;
  if (isNative()) {
    const p = import("@capacitor-community/keep-awake");
    p.then(({ KeepAwake }) => { if (!off) return KeepAwake.keepAwake(); }).catch(() => {});
    return () => { off = true; p.then(({ KeepAwake }) => KeepAwake.allowSleep()).catch(() => {}); };
  }
  type Lock = { released: boolean; release(): Promise<void> };
  const wl = (navigator as unknown as { wakeLock?: { request(k: "screen"): Promise<Lock> } }).wakeLock;
  let lock: Lock | null = null, asking = false;
  // Browsers drop the lock whenever the page is hidden, and some refuse it until there's been a tap.
  const ask = async () => {
    if (off || asking || !wl || document.hidden || (lock && !lock.released)) return;
    asking = true;
    try { lock = await wl.request("screen"); if (off) lock.release(); } catch {}
    asking = false;
  };
  ask();
  document.addEventListener("visibilitychange", ask); document.addEventListener("click", ask);
  return () => { off = true; document.removeEventListener("visibilitychange", ask); document.removeEventListener("click", ask); lock?.release().catch(() => {}); };
}

export async function initNative(): Promise<void> {
  if (!isNative()) return;
  try { const { Preferences } = await import("@capacitor/preferences"); token = (await Preferences.get({ key: "va_token" })).value ?? ""; } catch {}
  document.documentElement.classList.add("native", platform());
  const { App } = await import("@capacitor/app");
  const { StatusBar, Style } = await import("@capacitor/status-bar");
  try { await StatusBar.setStyle({ style: Style.Dark }); if (platform() === "android") await StatusBar.setBackgroundColor({ color: "#1BA3D6" }); } catch {}
  // Android back button: walk the hash history like a browser; at the front page, background the app.
  App.addListener("backButton", () => { if (location.hash && location.hash !== "#") history.back(); else App.minimizeApp(); });
}

/** A short buzz on the phone; used for Buzz! and when the clock runs out. */
export async function haptic(kind: "buzz" | "tick" | "win" = "buzz"): Promise<void> {
  if (!isNative()) { try { navigator.vibrate?.(kind === "buzz" ? [60, 40, 60] : kind === "tick" ? 20 : [40, 30, 40, 30, 80]); } catch {} return; }
  try {
    const { Haptics, ImpactStyle, NotificationType } = await import("@capacitor/haptics");
    if (kind === "buzz") await Haptics.impact({ style: ImpactStyle.Heavy });
    else if (kind === "tick") await Haptics.impact({ style: ImpactStyle.Light });
    else await Haptics.notification({ type: NotificationType.Success });
  } catch {}
}

/** Open a link outside the app (Terms, the web store, Stripe's portal) in the system browser. */
export async function openExternal(url: string): Promise<void> {
  if (!isNative()) { location.href = url; return; }
  const { Browser } = await import("@capacitor/browser");
  await Browser.open({ url, presentationStyle: "popover" });
}

/* ---------- the TV, over AirPlay (iPhone app only; TvScreen.swift) ---------- */

interface TvPlugin {
  show(o: { code: string; pid: string }): Promise<{ on: boolean }>;
  hide(): Promise<void>;
  addListener(e: "change", f: (x: { on: boolean }) => void): Promise<PluginListenerHandle>;
}
const Tv = registerPlugin<TvPlugin>("TvScreen");
export const canAirPlay = () => platform() === "ios" && Capacitor.isPluginAvailable("TvScreen");
/** A phone, not an iPad: too small to be the TV itself, and its app only stands upright. */
export const isIPhoneApp = () => platform() === "ios" && Math.min(screen.width, screen.height) < 700;

let tvRoom = "", tvPid = "", tvOn = false;
const tvWatchers = new Set<(on: boolean) => void>();
/** While in a room, any TV this phone is mirrored to shows the game instead of this phone. Returns the TV's id. */
export function tvForRoom(code: string, onChange: (on: boolean) => void): { pid: string; stop: () => void } {
  if (!canAirPlay()) return { pid: "", stop: () => {} };
  if (!tvPid) Tv.addListener("change", (x) => { tvOn = x.on; tvWatchers.forEach((f) => f(tvOn)); });
  if (tvRoom !== code) { tvRoom = code; tvPid = "tv" + Math.random().toString(36).slice(2, 10).padEnd(8, "0"); }
  tvWatchers.add(onChange);
  Tv.show({ code, pid: tvPid }).then((r) => { tvOn = r.on; onChange(tvOn); }).catch(() => {});
  // Kept up when this page changes (say, to sign in), so the TV never flashes the phone's screen mid-party.
  return { pid: tvPid, stop: () => { tvWatchers.delete(onChange); } };
}
/** Left the room: the TV goes back to mirroring the phone. */
export function tvDone() { if (tvRoom) { tvRoom = ""; Tv.hide().catch(() => {}); } }
