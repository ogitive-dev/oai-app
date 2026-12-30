// A child's text goes only to a provider whose terms allow minors, or which the
// owner of the instance accepted (D-050, V4-10).
import { describe, expect, it } from "vitest"
import { INSTANCE } from "../../functions/_shared/config/instance.ts"
import { allowsMinors } from "../../functions/_shared/config/models.ts"
import {
  ADULT,
  answer,
  claudeAnswer,
  newMessage,
  setup,
  title,
} from "./fakes.ts"

/** An instance that accepts nothing: 1min's terms then decide. */
function barred(replies: Parameters<typeof setup>[0] = []) {
  const test = setup(replies)
  test.store.settings.accepted_for_minors = []
  return test
}

describe("minors", () => {
  it("allows what the terms allow and what the owner accepted", () => {
    expect(allowsMinors("claude")).toBe(true)
    expect(allowsMinors("onemin")).toBe(false)
    expect(allowsMinors("onemin", ["onemin"])).toBe(true)
    expect(allowsMinors("nobody")).toBe(false)
  })

  it("routes a kid only to providers of the catalog", () => {
    for (const { provider } of Object.values(INSTANCE.strengths.kid)) {
      expect(INSTANCE.providers).toHaveProperty(provider)
    }
  })

  it.each([
    ["write", newMessage()],
    ["draw", { ...newMessage(), mode: "draw" }],
  ])("refuses a kid before any call: %s", async (_, body) => {
    const test = barred()
    const events = await test.chat(body)
    expect(events.map((e) => e.event)).toEqual(["meta", "error"])
    expect(events[1].data).toMatchObject({ code: "MINORS_NOT_ALLOWED" })
    expect(test.upstream.calls).toHaveLength(0)
    expect(test.store.usage).toHaveLength(0)
    expect(test.logs.join()).toContain("does not allow minors")
  })

  it("still answers an adult", async () => {
    const test = barred([answer(), title()])
    const events = await test.chat(newMessage(), ADULT.id)
    expect(events.at(-1)!.event).toBe("done")
  })

  it("names a kid's conversation with a provider that may get it", async () => {
    const route = INSTANCE.strengths.kid.normal as {
      provider: string
      model: string
    }
    const before = { ...route }
    Object.assign(route, {
      provider: "claude",
      model: "claude-opus-5-5",
      maxTokens: 800,
    })
    try {
      const test = barred([claudeAnswer(), claudeAnswer("Nebo")])
      // The store hands a kid with a 1min key no Claude key.
      test.store.getKey = async (_, provider) => `key-${provider}`
      await test.chat(newMessage())
      expect(
        test.upstream.calls.every((c) => c.url.includes("anthropic"))
      ).toBe(true)
      expect(test.store.threads[0].title).toBe("Nebo")
    } finally {
      Object.assign(route, before)
    }
  })
})
