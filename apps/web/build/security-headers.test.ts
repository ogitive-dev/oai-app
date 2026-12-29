// @vitest-environment node
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import {
  inlineScriptHashes,
  parseHeadersFile,
  securityHeaders,
  toHeadersFile,
} from "./security-headers.ts"

const page = readFileSync(new URL("../index.html", import.meta.url), "utf8")

const directive = (supabaseUrl: string | undefined, name: string) =>
  securityHeaders(supabaseUrl, page)
    ["Content-Security-Policy"].split("; ")
    .find((part) => part.startsWith(`${name} `))

describe("security headers", () => {
  it("allow exactly the inline theme script of the page", () => {
    const [, code] = /<script>([\s\S]*?)<\/script>/.exec(page)!
    const hash = createHash("sha256").update(code).digest("base64")

    expect(directive(undefined, "script-src")).toBe(
      `script-src 'self' 'sha256-${hash}'`
    )
  })

  it("hash no script that has a source or sits in a comment", () => {
    expect(
      inlineScriptHashes(
        '<!-- <script>a()</script> --><script type="module" src="/a.js"></script>'
      )
    ).toEqual([])
  })

  it("let the app talk to its own server and to Supabase only", () => {
    expect(directive("https://supabase.example.com/", "connect-src")).toBe(
      "connect-src 'self' https://supabase.example.com"
    )
    for (const url of [undefined, "", "not an address", "data:text/plain,x"]) {
      expect(directive(url, "connect-src")).toBe("connect-src 'self'")
    }
  })

  it("load no picture and no page from a foreign server", () => {
    expect(directive(undefined, "img-src")).toBe("img-src 'self' blob:")
    expect(directive(undefined, "default-src")).toBe("default-src 'self'")
    expect(directive(undefined, "frame-ancestors")).toBe(
      "frame-ancestors 'none'"
    )
  })

  it("write the file Cloudflare reads, within its line limit", () => {
    const headers = securityHeaders("https://supabase.example.com", page)
    const file = toHeadersFile(headers)

    expect(file.startsWith("/*\n  Content-Security-Policy: ")).toBe(true)
    expect(parseHeadersFile(file)).toEqual(Object.entries(headers))
    for (const line of file.split("\n")) {
      expect(line.length).toBeLessThanOrEqual(2000)
    }
  })
})
