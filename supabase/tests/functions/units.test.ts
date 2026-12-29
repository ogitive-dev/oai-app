import { describe, expect, it } from "vitest"
import { creditsFor } from "../../../config/models.ts"
import markdown from "../../../config/personas.md?raw"
import { PERSONAS } from "../../functions/_shared/config/personas.ts"
import { createOneminProvider } from "../../functions/_shared/providers/onemin.ts"
import { estimateTokens } from "../../functions/oai-chat/prompt.ts"
import { computeQuota, usageSince } from "../../functions/oai-chat/quota.ts"
import { DONE, sse, textFrame, usageFrame } from "./fakes.ts"

describe("credits", () => {
  // Every pair measured in Phase 0 against 1min's Usage Records.
  it.each([
    // 1min's Usage Records, 2026-12-27 (#82).
    ["gpt-6-luna", 218, 188, 347],
    ["gpt-6-luna", 97, 30, 74],
    ["gpt-4.1-mini", 39, 11, 100],
    ["gpt-4.1-mini", 78, 132, 728],
    ["gpt-4.1-mini", 49, 234, 1182],
    ["gpt-5.4-mini", 77, 87, 1348],
    ["gpt-5.4-mini", 77, 98, 1496],
    ["gpt-5.4-mini", 48, 239, 3335],
    ["gpt-5.4", 77, 130, 6428],
    ["gpt-5.4", 48, 206, 9630],
  ] as const)("%s %i in %i out = %i", (model, tokensIn, tokensOut, credits) => {
    expect(creditsFor(model, tokensIn, tokensOut)).toBe(credits)
  })
})

describe("personas", () => {
  it("personas.ts matches personas.md (run `pnpm personas`)", () => {
    const sections = markdown
      .split(/^## /m)
      .slice(1)
      .map((section) => {
        const [heading, ...body] = section.split("\n")
        return [heading.trim(), body.join("\n").trim()]
      })
    const generated = Object.entries(PERSONAS).flatMap(([role, prompts]) =>
      Object.entries(prompts).map(([locale, text]) => [
        `${role} ${locale}`,
        text,
      ])
    )
    // The adult persona, seven parts of the age groups and the priority
    // sentence, in four languages.
    expect(sections).toHaveLength(36)
    expect(Object.fromEntries(generated)).toEqual(Object.fromEntries(sections))
  })
})

describe("estimateTokens", () => {
  it("is close to what 1min counted in Phase 0", () => {
    // gpt-4.1-mini counted 132 tokens for a Cyrillic answer of 347 characters,
    // and 234 for a Turkish one of 815: 2.6 and 3.5 characters a token.
    expect(estimateTokens("Зашто је небо плаво?")).toBe(8)
    expect(estimateTokens("a".repeat(350))).toBe(100)
    expect(estimateTokens("")).toBe(0)
  })
})

describe("the quota", () => {
  const plan = 3000
  const at = (iso: string) => new Date(iso)
  const row = (credits: number, createdAt: string) => ({
    model: "gpt-5.4-mini",
    tokensIn: 0,
    tokensOut: 0,
    credits,
    createdAt,
  })
  // At 4 and 20 dollars per million: $1 in and $2 out.
  const claudeRow = (createdAt: string) => ({
    model: "claude-opus-5-5",
    tokensIn: 250_000,
    tokensOut: 100_000,
    credits: 0,
    createdAt,
  })
  // 11 days are left, counting 20 November.
  const now = at("2026-11-20T12:00:00Z")

  it("spreads what is left over the remaining days", () => {
    const rows = [
      row(800, "2026-11-02T10:00:00Z"),
      row(150, "2026-11-20T08:00:00Z"),
    ]
    // Guideline: (3000 − 800) / 11 = 200.
    expect(computeQuota(plan, rows, now)).toEqual({
      day_percent: 75,
      day_over: false,
      month_percent: 31,
      month_warning: null,
      renews_on: "2026-12-01",
    })
  })

  it("marks the day and the month as used up", () => {
    const rows = [row(3001, "2026-11-20T08:00:00Z")]
    expect(computeQuota(plan, rows, now)).toMatchObject({
      day_percent: 1100,
      day_over: true,
      month_percent: 100,
      month_warning: "over",
    })
  })

  it.each([
    [2399, null],
    [2400, "near"],
    [3000, "near"],
    [3001, "over"],
  ])("warns for %i of 3000: %s", (credits, warning) => {
    const rows = [row(credits, "2026-11-01T10:00:00Z")]
    expect(computeQuota(plan, rows, now).month_warning).toBe(warning)
  })

  it("shows 100% of the day once nothing is left", () => {
    const rows = [row(3000, "2026-11-01T10:00:00Z")]
    expect(computeQuota(plan, rows, now)).toMatchObject({
      day_percent: 100,
      day_over: true,
    })
  })

  it("counts days and months in Europe/Belgrade", () => {
    // 23:30 UTC on 31 October is already 1 November in Belgrade.
    const rows = [
      row(300, "2026-10-31T23:30:00Z"),
      row(900, "2026-10-31T22:30:00Z"),
    ]
    const quota = computeQuota(plan, rows, at("2026-11-01T10:00:00Z"))
    // Only the first row is November's, and it was spent today: 300 of 3000/30.
    expect(quota).toMatchObject({ month_percent: 10, day_percent: 300 })
    expect(usageSince(at("2026-10-31T23:30:00Z"))).toBe(
      "2026-10-31T00:00:00.000Z"
    )
  })

  it("counts the USD plan and its day apart from the credits", () => {
    const rows = [
      row(800, "2026-11-02T10:00:00Z"),
      claudeRow("2026-11-02T10:00:00Z"),
      claudeRow("2026-11-20T08:00:00Z"),
    ]
    // Credits: 800 of 3000. Dollars: 6 of 20, 3 of them today, where the
    // guideline is (20 − 3) / 11.
    expect(computeQuota(plan, rows, now, 20)).toEqual({
      day_percent: 0,
      day_over: false,
      month_percent: 26,
      month_warning: null,
      renews_on: "2026-12-01",
      power: {
        day_percent: 194,
        day_over: true,
        month_percent: 30,
        month_warning: null,
      },
    })
  })

  it.each([
    [3.75, 80, "near"],
    [3, 100, "near"],
    [2.99, 100, "over"],
    // 3 / 3.01 is not yet the whole plan.
    [3.01, 99, "near"],
  ])("warns for $3 of a $%d plan: %i%% %s", (usdPlan, percent, warning) => {
    const rows = [claudeRow("2026-11-01T10:00:00Z")]
    expect(computeQuota(plan, rows, now, usdPlan).power).toMatchObject({
      month_percent: percent,
      month_warning: warning,
    })
  })

  it("has no USD shares without a USD plan", () => {
    expect(computeQuota(plan, [], now)).not.toHaveProperty("power")
  })

  it("renews in January after December", () => {
    expect(computeQuota(plan, [], at("2026-12-31T23:30:00Z")).renews_on).toBe(
      "2027-02-01"
    )
    expect(computeQuota(plan, [], at("2026-12-31T12:00:00Z")).renews_on).toBe(
      "2027-01-01"
    )
  })
})

describe("the 1min provider", () => {
  it("joins characters and lines cut between packets", async () => {
    const wire = new TextEncoder().encode(
      `: comment\r\n${textFrame("Ћирилица ş")}${usageFrame(1, 2)}${DONE}`
    )
    // One byte at a time.
    const provider = createOneminProvider({
      fetch: async () => sse([...wire].map((byte) => Uint8Array.of(byte))),
    })
    const chunks = []
    for await (const chunk of provider.stream({
      apiKey: "k",
      model: "gpt-4.1-mini",
      messages: [],
      maxTokens: 1,
      signal: new AbortController().signal,
    })) {
      chunks.push(chunk)
    }
    expect(chunks).toEqual([
      { type: "text", text: "Ћирилица ş" },
      { type: "usage", tokensIn: 1, tokensOut: 2 },
    ])
  })

  it.each([
    ["gpt-6-luna", "none"],
    ["gpt-5.4-mini", undefined],
    ["gpt-5.4", undefined],
    ["gpt-4.1-mini", undefined],
  ])("sends %s with reasoning_effort %s", async (model, effort) => {
    let body: Record<string, unknown> = {}
    const provider = createOneminProvider({
      fetch: async (_input, init) => {
        body = JSON.parse(String(init?.body))
        return sse([DONE])
      },
    })
    for await (const chunk of provider.stream({
      apiKey: "k",
      model,
      messages: [],
      maxTokens: 1,
      signal: new AbortController().signal,
    })) {
      void chunk
    }
    expect(body.reasoning_effort).toBe(effort)
    expect("reasoning_effort" in body).toBe(effort !== undefined)
  })

  it.each([
    [400, "content_policy_violation", true],
    [400, "invalid_request", false],
    [401, "content_policy_violation", false],
    [429, "rate_limit_exceeded", false],
    [500, "content_policy_violation", false],
  ])("HTTP %i %s is a refusal: %s", async (status, code, refused) => {
    const provider = createOneminProvider({
      fetch: async () => Response.json({ error: { code } }, { status }),
    })
    const call = async () => {
      for await (const chunk of provider.stream({
        apiKey: "k",
        model: "gpt-4.1-mini",
        messages: [],
        maxTokens: 1,
        signal: new AbortController().signal,
      })) {
        void chunk
      }
    }
    await expect(call()).rejects.toMatchObject({ refused })
  })

  it("can be pointed at another base URL", async () => {
    let url = ""
    const provider = createOneminProvider({
      baseUrl: "http://mock/v1",
      fetch: async (input) => {
        url = String(input)
        return sse([DONE])
      },
    })
    for await (const chunk of provider.stream({
      apiKey: "k",
      model: "gpt-4.1-mini",
      messages: [],
      maxTokens: 1,
      signal: new AbortController().signal,
    })) {
      void chunk
    }
    expect(url).toBe("http://mock/v1/chat/completions")
  })
})
