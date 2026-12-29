import { describe, expect, it } from "vitest"
import { toTitle } from "../../functions/oai-chat/title.ts"
import {
  ADULT,
  answer,
  frame,
  hanging,
  httpFailure,
  KID,
  newMessage,
  setup,
  sse,
  title,
} from "./fakes.ts"

const words = (text: string | null) => text?.split(" ").length ?? 0

describe("the title of a new conversation", () => {
  it("has 3 to 6 words after the first exchange", async () => {
    const test = setup([answer(), title("„Зашто је небо плаво“.")])

    await test.chat(newMessage())

    expect(test.store.threads[0].title).toBe("Зашто је небо плаво")
    expect(words(test.store.threads[0].title)).toBeGreaterThanOrEqual(3)
    expect(words(test.store.threads[0].title)).toBeLessThanOrEqual(6)
  })

  it("comes from gpt-6-luna with its own usage row", async () => {
    const test = setup([answer(), title()])
    await test.chat(newMessage("питање"))

    expect(test.upstream.calls[1].body).toMatchObject({
      model: "gpt-6-luna",
      max_completion_tokens: 30,
    })
    expect(test.upstream.calls[1].headers.get("Authorization")).toBe(
      "Bearer key-kid"
    )
    expect(test.upstream.calls[1].body.messages[1].content).toContain("питање")
    expect(test.store.usage[1]).toMatchObject({
      model: "gpt-6-luna",
      messageId: null,
      // 40 × 0.6 → 24, 10 × 3 → 30.
      credits: 27,
    })
  })

  it.each([
    [KID.id, "ћирилицом"],
    [ADULT.id, "Türkçe"],
  ])("is asked for in the profile's language", async (user, expected) => {
    const test = setup([answer(), title()])
    await test.chat(newMessage(), user)
    expect(test.upstream.calls[1].body.messages[0].content).toContain(expected)
  })

  it("is saved after done, before the stream closes", async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    const test = setup([
      answer(),
      async () => {
        await gate
        return title()()
      },
    ])
    const response = await test.post(newMessage())
    const reader = response.body!.getReader()
    let wire = ""
    while (!wire.includes("event: done")) {
      wire += new TextDecoder().decode((await reader.read()).value)
    }
    expect(test.store.threads[0].title).toBeNull()

    // The client may leave once it has `done`.
    await reader.cancel()
    release()
    await test.settled()

    expect(test.store.threads[0].title).toBe("Зашто је небо плаво")
  })

  it("is never replaced", async () => {
    const test = setup([answer()])
    const thread = test.store.addThread(KID.id, "Мој наслов")
    await test.chat(newMessage("још нешто", thread))
    expect(test.upstream.calls).toHaveLength(1)
    expect(test.store.threads[0].title).toBe("Мој наслов")
  })

  it.each([
    ["an HTTP error", httpFailure(429, "insufficient_quota"), 1],
    ["a broken stream", () => sse([frame({ error: {} })]), 1],
    ["a timeout", hanging(), 2],
  ])("stays empty after %s", async (_, reply, rows) => {
    const test = setup([answer(), reply], { titleTimeoutMs: 20 })

    const events = await test.chat(newMessage())

    expect(events.at(-1)?.event).toBe("done")
    expect(events.filter((e) => e.event === "error")).toEqual([])
    expect(test.store.threads[0].title).toBeNull()
    expect(test.store.usage).toHaveLength(rows)
  })

  it.each([
    ["one word", "Здраво", "Здраво"],
    ["two words", "Плаво небо", "Плаво небо"],
  ])("takes a reply of %s", async (_, reply, expected) => {
    const test = setup([answer(), title(reply)])

    await test.chat(newMessage())

    expect(test.store.threads[0].title).toBe(expected)
    expect(test.logs).toEqual([])
  })

  it.each([
    ["is empty", ""],
    ["has an empty first line", '""\nтајни наслов'],
    ["is only signs", "— ... !?"],
  ])("comes from the question when the reply %s", async (_, reply) => {
    const test = setup([answer(), title(reply)])

    await test.chat(
      newMessage("Зашто је небо плаво кад\nје ваздух провидан, реци ми?")
    )

    expect(test.store.threads[0].title).toBe("Зашто је небо плаво кад је")
    expect(test.store.usage).toHaveLength(2)
    expect(test.logs.join()).toContain("title from the question")
    expect(test.logs.join()).not.toMatch(/небо|тајни/)
  })

  it("is made after a later answer if it failed the first time", async () => {
    const test = setup([
      answer(),
      httpFailure(429, "rate_limit_exceeded"),
      answer(),
      title(),
    ])
    await test.chat(newMessage())
    await test.chat(newMessage("а зашто?", test.store.threads[0].id))
    expect(test.store.threads[0].title).toBe("Зашто је небо плаво")
  })

  it("does not fail the answer when it cannot be saved", async () => {
    const test = setup([answer(), title()])
    test.store.broken.add("setThreadTitle")
    const events = await test.chat(newMessage())
    expect(events.at(-1)?.event).toBe("done")
    expect(test.logs.join()).toContain("setThreadTitle")
  })
})

describe("toTitle", () => {
  it.each([
    ["Zašto je nebo plavo", "Zašto je nebo plavo"],
    ['**"Gökyüzü neden mavi?"**', "Gökyüzü neden mavi?"],
    ["Priča – o malom zmaju.\nObjašnjenje", "Priča o malom zmaju"],
    ["jedan dva tri četiri pet šest sedam", "jedan dva tri četiri pet šest"],
    ["Dve reči", "Dve reči"],
    ["Zdravo.", "Zdravo"],
    ["", null],
    ["— !?", null],
    [`https://x.test/${"a".repeat(200)}`, `https://x.test/${"a".repeat(65)}`],
  ])("reads %j as %j", (reply, expected) => {
    expect(toTitle(reply)).toBe(expected)
  })
})
