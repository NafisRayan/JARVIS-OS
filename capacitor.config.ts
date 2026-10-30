import type { CapacitorConfig } from "@capacitor/cli";

/**
 * JARVIS wraps the deployed web app — no local webDir build needed.
 * Set server.url to your production URL (e.g. https://your-app.vercel.app)
 * before running `npx cap add android` / `npx cap sync`.
 * For local testing against your dev machine:
 *   android: http://10.0.2.2:3000/  (device) or your LAN IP
 */
const config: CapacitorConfig = {
  appId: "com.jarvis.assistant",
  appName: "JARVIS",
  webDir: "public",
  server: {
    url: process.env.CAP_SERVER_URL ?? "https://YOUR-DEPLOYED-APP.vercel.app",
    cleartext: true,
    androidScheme: "https",
  },
  android: {
    allowMixedContent: true,
  },
};

export default config;
