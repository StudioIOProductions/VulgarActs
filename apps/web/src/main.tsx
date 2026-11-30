import "@fontsource/anton";
import { initNative } from "./native";
initNative();
import "@fontsource/rubik/400.css";
import "@fontsource/rubik/500.css";
import "@fontsource/rubik/700.css";
import { render } from "preact";
import { App } from "./App";
render(<App />, document.getElementById("app")!);
