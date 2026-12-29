// Values derived from config/instance.ts must follow it.

// @vitest-environment node
import { execFileSync } from "node:child_process"
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { describe, expect, it } from "vitest"
import { INSTANCE } from "../../../config/instance.ts"
import { VAPID_SUBJECT } from "../../../config/review-push.ts"
import { wranglerFor } from "./instance.ts"

const wrangler = readFileSync(
  new URL("../wrangler.jsonc", import.meta.url),
  "utf8"
)

describe("instance", () => {
  it("sends pushes in the name of the app's address", () => {
    expect(VAPID_SUBJECT).toBe(`https://${INSTANCE.domain}`)
  })

  it("is what wrangler deploys", () => {
    expect(wranglerFor(wrangler, INSTANCE)).toBe(wrangler)
  })

  it("replaces the Worker name and the route, and nothing else", () => {
    const moved = wranglerFor(wrangler, { domain: "a.test", worker: "w" })
    expect(moved).toContain('  "name": "w",')
    expect(moved).toContain('{ "pattern": "a.test", "custom_domain": true }')
    expect(wranglerFor(moved, INSTANCE)).toBe(wrangler)
  })

  it("switches to the free workers.dev address and back, repeatably", () => {
    const free = { domain: "w.family.workers.dev", worker: "w" }
    const moved = wranglerFor(wrangler, free)
    expect(moved).toContain('  "routes": [],')
    expect(moved).toContain('  "workers_dev": true,')
    expect(moved).toContain('  "preview_urls": true,')
    expect(moved).not.toContain("custom_domain")
    expect(moved).not.toContain("only from the custom domain")
    expect(wranglerFor(moved, free)).toBe(moved)

    const own = { domain: "a.test", worker: "w" }
    const back = wranglerFor(moved, own)
    expect(back).toBe(wranglerFor(wrangler, own))
    expect(back).toContain('  "workers_dev": false,')
    expect(wranglerFor(back, own)).toBe(back)
    expect(wranglerFor(moved, INSTANCE)).toBe(wrangler)
  })

  it.each([
    "other.family.workers.dev",
    "w.workers.dev",
    "preview-w.family.workers.dev",
    "a.w.family.workers.dev",
  ])('refuses the workers.dev address "%s" for the Worker "w"', (domain) => {
    expect(() => wranglerFor(wrangler, { domain, worker: "w" })).toThrow(
      '"w.<account>.workers.dev"'
    )
  })

  it.each(["", "https://a.test", "a", "a.test/x"])(
    'refuses the domain "%s"',
    (domain) => {
      expect(() => wranglerFor(wrangler, { domain, worker: "w" })).toThrow(
        "domain"
      )
    }
  )

  it.each([
    ["https://a.test", "is not a host name"],
    ["a.test/", "is not a host name"],
    ["other.family.workers.dev", "w.<account>.workers.dev"],
    ["w.workers.dev", "w.<account>.workers.dev"],
  ])(
    'stops a deploy to the domain "%s" before anything is staged',
    (domain, message) => {
      // A copy of the repo with only what the script reads before staging.
      const root = mkdtempSync(join(tmpdir(), "oai-deploy-"))
      for (const file of [
        "infra/deploy-functions.sh",
        "apps/web/build/instance.ts",
      ]) {
        mkdirSync(dirname(join(root, file)), { recursive: true })
        copyFileSync(join(__dirname, "../../..", file), join(root, file))
      }
      mkdirSync(join(root, "config"))
      writeFileSync(
        join(root, "config/instance.ts"),
        `export const INSTANCE = { domain: ${JSON.stringify(domain)}, worker: "w" }`
      )
      expect(() =>
        execFileSync(
          "bash",
          [join(root, "infra/deploy-functions.sh"), "--stage", root + "/out"],
          { stdio: "pipe" }
        )
      ).toThrow(message)
    }
  )
})
