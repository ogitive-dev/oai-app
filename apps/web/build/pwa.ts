import { VitePWA, type ManifestOptions } from "vite-plugin-pwa"

// --background of :root (docs/design-tokens.json) as hex. The manifest has one
// colour for every theme; the running app sets its own theme-color (theme.ts).
const BACKGROUND = "#f5f5f5"

/** The PNG files come from public/oai-app-icon.svg (build/pwa-icons.ts). */
export const MANIFEST = {
  id: "/",
  name: "OAI",
  short_name: "OAI",
  lang: "sr-Latn",
  start_url: "/",
  scope: "/",
  display: "standalone",
  background_color: BACKGROUND,
  theme_color: BACKGROUND,
  icons: [
    { src: "/pwa-192.png", sizes: "192x192", type: "image/png" },
    { src: "/pwa-512.png", sizes: "512x512", type: "image/png" },
    {
      src: "/pwa-maskable-512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "maskable",
    },
  ],
} satisfies Partial<ManifestOptions>

/** Manifest and a service worker that keeps the app shell on the device. */
export function pwa() {
  return VitePWA({
    // A new build takes over by itself: nobody is asked to update.
    registerType: "autoUpdate",
    // A file of its own, so a Content-Security-Policy needs no hash for it.
    injectRegister: "script-defer",
    includeAssets: ["oai-app-icon.svg", "apple-touch-icon.png"],
    manifest: MANIFEST,
    workbox: {
      // The plugin sets these two only for its default way of registering.
      skipWaiting: true,
      clientsClaim: true,
      // Web Push of the children's overview (public/push-sw.js).
      importScripts: ["push-sw.js"],
      // The build commit must always come from the server (RELEASE CHECK).
      navigateFallbackDenylist: [/^\/version\.json$/],
    },
  })
}
