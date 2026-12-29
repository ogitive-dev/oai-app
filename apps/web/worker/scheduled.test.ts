import { readFileSync } from "node:fs"
import { describe, expect, it, vi } from "vitest"
import { CRON_MODES, runScheduled } from "./scheduled.ts"

const env = {
  OAI_REVIEW_URL: "https://example.test/review",
  OAI_REVIEW_SECRET: "s3",
}

describe("review crons", () => {
  it("wrangler.jsonc lists exactly the crons that have a mode", () => {
    const text = readFileSync("wrangler.jsonc", "utf8")
    const crons = /"crons":\s*\[([^\]]*)\]/.exec(text)?.[1]
    expect(JSON.parse(`[${crons}]`).sort()).toEqual(
      Object.keys(CRON_MODES).sort()
    )
  })

  // Literal strings: Cloudflare rejects 0 as a weekday (1-7 or SUN, 1 = Sunday).
  it.each([
    ["*/15 * * * *", "classify"],
    ["0 17,18 * * SUN", "summary"],
    ["0 3 * * *", "retention"],
  ])("%s calls %s with the secret", async (cron, mode) => {
    const send = vi.fn(async () => new Response("{}"))
    await runScheduled(cron, env, send as unknown as typeof fetch)
    expect(send).toHaveBeenCalledWith(env.OAI_REVIEW_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-oai-review-secret": "s3",
      },
      body: JSON.stringify({ mode }),
    })
  })

  it("fails on an unknown cron, a missing setting and an HTTP error", async () => {
    const bad = vi.fn(async () => new Response("no", { status: 401 }))
    await expect(runScheduled("* * * * *", env, bad as never)).rejects.toThrow(
      "No review mode"
    )
    await expect(runScheduled("0 3 * * *", {}, bad as never)).rejects.toThrow(
      "must both be set"
    )
    await expect(runScheduled("0 3 * * *", env, bad as never)).rejects.toThrow(
      "HTTP 401"
    )
    expect(bad).toHaveBeenCalledTimes(1)
  })
})
