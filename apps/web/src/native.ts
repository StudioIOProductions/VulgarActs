/** Native-shell glue. Every call is a no-op in a plain browser, so the web build never pays for it. */
import { Capacitor } from "@capacitor/core";

export const isNative = () => Capacitor.isNativePlatform();
export const platform = () => Capacitor.getPlatform() as "web" | "ios" | "android";

export async function initNative(): Promise<void> {
  if (!isNative()) return;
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
