import type { CapacitorConfig } from "@capacitor/cli";

/**
 * The native apps are the web build in a shell. The app files ship inside the binary (instant start,
 * no blank screen on bad wifi) but every API/WS call goes to the live server. The origin stays the default
 * localhost: iOS can't use https for it, and on Android the live hostname would make the shell swallow the API
 * calls. Sign-in is kept as a token in the phone's own app storage (see net.ts), not a cookie.
 */
const config: CapacitorConfig = {
  appId: "la.studioio.vulgaracts",
  appName: "Vulgar Acts",
  webDir: "dist",
  ios: { contentInset: "automatic", backgroundColor: "#1BA3D6" },
  android: { backgroundColor: "#1BA3D6", allowMixedContent: false },
  plugins: {
    StatusBar: { style: "DARK", backgroundColor: "#1BA3D6", overlaysWebView: false },
  },
};

export default config;
