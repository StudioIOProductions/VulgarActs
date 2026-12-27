import "@fontsource/anton";
import "@fontsource/rubik/400.css";
import "@fontsource/rubik/500.css";
import "@fontsource/rubik/700.css";
import { render } from "preact";
import { initNative, isNative } from "./native";
import { roomToReturnTo } from "./net";
import { App } from "./App";

// vulgaracts.com/tv is the address to type on a TV.
if (/^\/tv\/?$/i.test(location.pathname)) history.replaceState(null, "", "/" + (location.hash || "#tv"));

const start = () => render(<App />, document.getElementById("app")!);
// In the apps, load the saved sign-in before drawing anything, and reopen on the game you were in.
if (isNative()) initNative().catch(() => {}).then(async () => {
  start();
  if (!location.hash) { const code = await roomToReturnTo(); if (code && !location.hash) location.hash = code; }
});
else start();
