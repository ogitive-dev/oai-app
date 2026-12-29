// The security headers of the app. The build writes
// them to dist/_headers, which Cloudflare applies to the static assets, and
// `vite preview` (so every E2E run) serves the same file.

import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import type { Plugin } from "vite"

const sha256 = (text: string) => createHash("sha256").update(text)

/** CSP sources for the scripts written into the page itself (the theme one). */
export function inlineScriptHashes(html: string): string[] {
  const page = html.replace(/<!--[\s\S]*?-->/g, "").replace(/\r\n?/g, "\n")
  return [...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attributes]) => !/\ssrc\s*=/i.test(attributes))
    .map(([, , code]) => `'sha256-${sha256(code).digest("base64")}'`)
}

/** The only other server the app talks to; none if the build has no usable one. */
function serverOrigin(url: string | undefined): string[] {
  try {
    const { protocol, origin } = new URL(url?.trim() ?? "")
    return /^https?:$/.test(protocol) ? [origin] : []
  } catch {
    return []
  }
}

export function securityHeaders(
  supabaseUrl: string | undefined,
  html: string
): Record<string, string> {
  const policy = {
    "default-src": ["'self'"],
    "script-src": ["'self'", ...inlineScriptHashes(html)],
    // Sonner and Radix add <style> elements while the app runs.
    "style-src": ["'self'", "'unsafe-inline'"],
    // blob: is a drawn picture, downloaded with the session (ADR-004).
    "img-src": ["'self'", "blob:"],
    "connect-src": ["'self'", ...serverOrigin(supabaseUrl)],
    "object-src": ["'none'"],
    "base-uri": ["'none'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  }
  return {
    "Content-Security-Policy": Object.entries(policy)
      .map(([name, sources]) => [name, ...sources].join(" "))
      .join("; "),
    "Strict-Transport-Security": "max-age=31536000",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    // Voice and photo (later) will have to open the microphone and the camera.
    "Permissions-Policy":
      "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin",
  }
}

/** The `_headers` format of Cloudflare static assets: one rule for every path. */
export function toHeadersFile(headers: Record<string, string>): string {
  const lines = Object.entries(headers).map(([n, value]) => `  ${n}: ${value}`)
  return ["/*", ...lines, ""].join("\n")
}

export function parseHeadersFile(file: string): [string, string][] {
  return [...file.matchAll(/^ {2}([^:\n]+): (.+)$/gm)].map(
    ([, name, value]) => [name, value]
  )
}

export function securityHeadersPlugin(): Plugin {
  let supabaseUrl: string | undefined
  let headersPath = ""

  return {
    name: "oai-security-headers",
    // After every plugin that writes into index.html.
    enforce: "post",
    configResolved(config) {
      supabaseUrl = config.env.VITE_SUPABASE_URL
      headersPath = resolve(config.root, config.build.outDir, "_headers")
    },
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        const page = bundle["index.html"]
        if (page?.type !== "asset") {
          this.error("index.html is missing: no security headers")
        }
        const html = String(page.source)
        const file = toHeadersFile(securityHeaders(supabaseUrl, html))
        this.emitFile({ type: "asset", fileName: "_headers", source: file })
        // An installed app keeps index.html with the headers it was fetched
        // with. This mark makes new headers a new page for the service worker.
        const mark = sha256(file).digest("hex").slice(0, 12)
        page.source = html.replace(
          "</head>",
          `<meta name="oai-headers" content="${mark}" />\n  </head>`
        )
      },
    },
    configurePreviewServer(server) {
      const headers = parseHeadersFile(readFileSync(headersPath, "utf8"))
      server.middlewares.use((_, response, next) => {
        for (const [name, value] of headers) response.setHeader(name, value)
        next()
      })
    },
  }
}
