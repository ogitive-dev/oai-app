import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { fileURLToPath } from "node:url"
import { defineConfig } from "vite"
import { instanceCheck } from "./build/instance.ts"
import { pwa } from "./build/pwa.ts"
import { securityHeadersPlugin } from "./build/security-headers.ts"
import { versionJson } from "./build/version-json.ts"

export default defineConfig({
  plugins: [
    instanceCheck(),
    react(),
    tailwindcss(),
    versionJson(),
    pwa(),
    securityHeadersPlugin(),
  ],
  // Logos live in the repo root and are referenced from there by the docs.
  publicDir: "../../public",
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  // oai-chat allows only this origin in development.
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
})
