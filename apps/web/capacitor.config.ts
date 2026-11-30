import type { CapacitorConfig } from "@capacitor/cli";

/**
 * The native apps are the web build in a shell. The app files ship inside the binary (instant start,
 * no blank screen on bad wifi) but every API/WS call goes to the live server, and the WebView's origin is
 * set to vulgaracts.com so the sign-in cookie is first-party in both the app and the browser.
 */
const config: CapacitorConfig = {
  appId: "la.studioio.vulgaracts",
  appName: "Vulgar Acts",
  webDir: "dist",
  server: {
    hostname: "vulgaracts.com",
    androidScheme: "https",
    iosScheme: "https",
  },
  ios: { contentInset: "automatic", backgroundColor: "#1BA3D6" },
  android: { backgroundColor: "#1BA3D6", allowMixedContent: false },
  plugins: {
    StatusBar: { style: "DARK", backgroundColor: "#1BA3D6", overlaysWebView: false },
  },
};

export default config;
