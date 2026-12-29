// A strength fixed on the profile (ADR-005; docs/api-contract.md §11.5): the
// server uses it for written answers, whatever the request asks.
import { describe, expect, it } from "vitest"
import {
  ADULT,
  answer,
  claudeAnswer,
  download,
  drawn,
  KID,
  newDrawing,
  newMessage,
  newPower,
  retry,
  setup,
  title,
} from "./fakes.ts"
import type { Profile } from "../../functions/oai-chat/store.ts"

const CLAUDE_URL = "https://api.anthropic.com/v1/messages"
const ONEMIN_URL = "https://api.1min.ai/openai/v1/chat/completions"

type Setup = ReturnType<typeof setup>

function fix(test: Setup, change: Partial<Profile>, id = ADULT.id) {
  Object.assign(test.store.profiles.get(id)!, change)
}

const ask = (test: Setup, strength: string, user = ADULT.id) =>
  test.chat({ ...newMessage(), strength }, user)

describe("an adult fixed on Power", () => {
  it.each(["fast", "normal", "smart", "power"])(
    "is answered by Claude when asking for %s",
    async (strength) => {
      const test = setup([claudeAnswer(), title()])
      fix(test, { fixedStrength: "power" })

      const events = await ask(test, strength)

      expect(events.at(-1)?.event).toBe("done")
      expect(test.upstream.calls[0].url).toBe(CLAUDE_URL)
      expect(test.upstream.calls[0].body.model).toBe("claude-opus-5-5")
      expect(test.store.usage[0]).toMatchObject({
        model: "claude-opus-5-5",
        credits: 0,
      })
    }
  )

  it("is answered by Claude on a retry too", async () => {
    const test = setup([claudeAnswer(), title()])
    fix(test, { fixedStrength: "power" })
    const thread = test.store.addThread(ADULT.id)
    const asked = test.store.addMessage(thread, "user", "?")

    await test.chat(retry(thread, asked), ADULT.id)

    expect(test.upstream.calls[0].url).toBe(CLAUDE_URL)
  })

  it("still draws with 1min", async () => {
    const test = setup([drawn(), download(), title()])
    fix(test, { fixedStrength: "power" })

    const events = await test.chat(newDrawing(), ADULT.id)

    expect(events.at(-1)?.event).toBe("done")
    expect(test.upstream.calls.map((c) => c.url)).not.toContain(CLAUDE_URL)
    expect(test.store.images.size).toBe(1)
  })

  it("does not fall back to 1min once the USD plan is used up", async () => {
    const test = setup()
    // 1,000,000 output tokens are the whole plan of 20 dollars.
    await test.store.insertUsage({
      profileId: ADULT.id,
      messageId: null,
      model: "claude-opus-5-5",
      tokensIn: 0,
      tokensOut: 1_000_000,
      credits: 0,
    })
    fix(test, { fixedStrength: "power" })

    const events = await ask(test, "fast")

    expect(events.at(-1)).toMatchObject({
      event: "error",
      data: { code: "LIMIT_REACHED" },
    })
    expect(test.upstream.calls).toEqual([])
  })

  it("does not fall back to 1min without a Claude key", async () => {
    const test = setup()
    test.store.claudeKey = null
    fix(test, { fixedStrength: "power" })

    const events = await test.chat(newMessage(), ADULT.id)

    expect(events.at(-1)).toMatchObject({
      data: { code: "MODEL_NOT_ALLOWED" },
    })
    expect(test.upstream.calls).toEqual([])
  })
})

describe("another fixed strength", () => {
  it("keeps a request for Power on 1min and reads no Claude key", async () => {
    const test = setup([answer(), title()])
    // Reading the Claude key would fail the request.
    test.store.broken.add("getClaudeKey")
    fix(test, { role: "admin", fixedStrength: "fast" })

    const events = await test.chat(newPower(), ADULT.id)

    expect(events.at(-1)?.event).toBe("done")
    expect(test.upstream.calls[0].url).toBe(ONEMIN_URL)
    expect(test.upstream.calls[0].body.model).toBe("gpt-6-luna")
  })
})

describe("without a fixed strength", () => {
  it.each([
    ["fast", ONEMIN_URL, "gpt-6-luna"],
    ["normal", ONEMIN_URL, "gpt-5.4-mini"],
    ["smart", ONEMIN_URL, "gpt-5.4"],
    ["power", CLAUDE_URL, "claude-opus-5-5"],
  ])("lets an admin choose %s", async (strength, url, model) => {
    const reply = url === CLAUDE_URL ? claudeAnswer() : answer()
    const test = setup([reply, title()])
    fix(test, { role: "admin" })

    await ask(test, strength)

    expect(test.upstream.calls[0].url).toBe(url)
    expect(test.upstream.calls[0].body.model).toBe(model)
  })
})

describe("a kid", () => {
  // The admin sets it on the "Family" screen (P01); "power" never counts.
  it.each([
    ["fast", "gpt-6-luna"],
    ["smart", "gpt-5.4"],
    ["power", "gpt-5.4-mini"],
  ] as const)("with %s fixed writes on %s", async (fixedStrength, model) => {
    const test = setup([answer(), title()])
    fix(test, { fixedStrength }, KID.id)

    await ask(test, "normal", KID.id)

    expect(test.upstream.calls[0].url).toBe(ONEMIN_URL)
    expect(test.upstream.calls[0].body.model).toBe(model)
  })

  it("is still refused Power", async () => {
    const test = setup()
    fix(test, { fixedStrength: "normal" }, KID.id)

    const events = await ask(test, "power", KID.id)

    expect(events.at(-1)).toMatchObject({
      event: "error",
      data: { code: "MODEL_NOT_ALLOWED" },
    })
    expect(test.upstream.calls).toEqual([])
  })
})
