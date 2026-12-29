// #92: an instance works with whichever providers it holds a key for. #71: the
// kind of quota comes from the instance.
import { afterEach, describe, expect, it } from "vitest"
import { INSTANCE } from "../../functions/_shared/config/instance.ts"
import { claudeMicroUsd } from "../../functions/_shared/config/models.ts"
import {
  ADULT,
  claudeAnswer,
  KID,
  newMessage,
  setup,
  title,
  answer,
} from "./fakes.ts"

// The fakes have no admin: the adult becomes one where a test needs it.

type Test = ReturnType<typeof setup>

const instance = INSTANCE as { quota: typeof INSTANCE.quota }

const admin = (test: Test) => {
  test.store.profiles.get(ADULT.id)!.role = "admin"
  return offerOf(test, ADULT.id)
}

const offerOf = async (test: Test, user: string) => {
  const response = await test.handler(
    new Request("http://localhost/functions/v1/oai-chat", {
      headers: { Authorization: `Bearer ${user}` },
    })
  )
  return (await response.json()).offer
}

const claudeOnly = (replies: Parameters<typeof setup>[0] = []) => {
  const test = setup(replies)
  test.store.keys.clear()
  return test
}

const only1min = (replies: Parameters<typeof setup>[0] = []) => {
  const test = setup(replies)
  test.store.claudeKey = null
  return test
}

afterEach(() => {
  instance.quota = "credits"
})

describe("what an instance offers", () => {
  it("is everything with both keys, as before", async () => {
    const test = setup()
    expect(await admin(test)).toEqual({
      strengths: ["fast", "normal", "smart", "power"],
      draw: true,
      review: true,
      models: true,
      quota: "credits",
    })
    expect((await offerOf(test, KID.id)).strengths).not.toContain("power")
  })

  it("has no drawing with Claude alone", async () => {
    const test = claudeOnly()
    for (const user of [KID.id, ADULT.id]) {
      expect(await offerOf(test, user)).toMatchObject({ draw: false })
    }
    expect(await admin(test)).toMatchObject({
      strengths: ["fast", "normal", "smart", "power"],
      review: true,
      models: false,
    })
  })

  it("has no Power with 1min alone", async () => {
    expect((await offerOf(only1min(), ADULT.id)).strengths).toEqual([
      "fast",
      "normal",
      "smart",
    ])
  })

  it("says that nothing may review the children's messages", async () => {
    const test = only1min()
    test.store.settings.accepted_for_minors = []
    expect(await admin(test)).toMatchObject({ review: false })
  })

  it("never carries a key", async () => {
    const test = setup()
    expect(JSON.stringify(await admin(test))).not.toContain("key-")
  })
})

describe("with Claude alone", () => {
  it.each([KID.id, ADULT.id])("answers and names for %s", async (user) => {
    const test = claudeOnly([claudeAnswer(), claudeAnswer("Nebo")])
    const events = await test.chat(newMessage(), user)

    expect(events.at(-1)!.event).toBe("done")
    expect(test.upstream.calls.map((c) => c.body.model)).toEqual([
      "claude-sonnet-5-6",
      "claude-haiku-5-5",
    ])
    expect(test.store.threads[0].title).toBe("Nebo")
    // Paid in dollars: tokens are recorded, never 1min credits.
    expect(test.store.usage.every((row) => row.credits === 0)).toBe(true)
  })

  it("refuses a drawing without a call", async () => {
    const test = claudeOnly()
    const events = await test.chat({ ...newMessage(), mode: "draw" }, ADULT.id)
    expect(events.at(-1)).toMatchObject({
      data: { code: "MODEL_NOT_ALLOWED" },
    })
    expect(test.upstream.calls).toEqual([])
  })
})

describe("with both keys", () => {
  it("never asks a fallback", async () => {
    const test = setup([answer(), title()])
    await test.chat(newMessage(), KID.id)
    expect(test.upstream.calls.some((c) => c.url.includes("anthropic"))).toBe(
      false
    )
  })
})

describe("the price of a month of tokens", () => {
  it("stays the normal one when the sum passes 100k", () => {
    // 0.1 USD per million input tokens, 0.5 per million output tokens.
    expect(claudeMicroUsd("claude-haiku-5-5", 2_000_000, 100_000)).toBe(250_000)
  })
})

describe("the kind of quota (#71)", () => {
  const spend = (test: Test, dollars: number) =>
    test.store.usage.push({
      profileId: ADULT.id,
      messageId: null,
      model: "claude-sonnet-5-6",
      tokensIn: 0,
      tokensOut: dollars * 100_000,
      credits: 0,
      createdAt: "2026-11-02T10:00:00.000Z",
    } as never)

  it("usd: every paid strength stops at the plan", async () => {
    instance.quota = "usd"
    const test = claudeOnly()
    spend(test, 20)
    const events = await test.chat(newMessage(), ADULT.id)
    expect(events.at(-1)).toMatchObject({ data: { code: "LIMIT_REACHED" } })
    expect(test.upstream.calls).toEqual([])
  })

  it("off: nothing is limited and nothing shows as spent", async () => {
    instance.quota = "off"
    const test = claudeOnly([claudeAnswer(), claudeAnswer("Nebo")])
    spend(test, 500)
    const events = await test.chat(newMessage(), ADULT.id)
    expect(events.at(-1)).toMatchObject({
      event: "done",
      data: { quota: { month_percent: 0, month_warning: null } },
    })
  })
})
