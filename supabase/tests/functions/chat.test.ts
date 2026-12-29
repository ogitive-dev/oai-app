import { systemPrompt } from "../../functions/oai-chat/prompt.ts"
import type { Profile } from "../../functions/oai-chat/store.ts"
import { describe, expect, it } from "vitest"
import { PERSONAS } from "../../functions/_shared/config/personas.ts"
import {
  ADULT,
  answer,
  DONE,
  KID,
  newMessage,
  NOW,
  setup,
  sse,
  textFrame,
  title,
  usageFrame,
} from "./fakes.ts"

describe("a new message", () => {
  it("streams the answer as meta, delta and done", async () => {
    const { chat, store } = setup([
      () =>
        sse([
          textFrame("Небо "),
          textFrame("је плаво."),
          usageFrame(77, 87),
          DONE,
        ]),
      title(),
    ])

    const events = await chat(newMessage("  Зашто је небо плаво?  "))

    const [thread] = store.threads
    const [question, reply] = store.messages
    expect(events).toEqual([
      {
        event: "meta",
        data: {
          thread_id: thread.id,
          user_message_id: question.id,
          message_id: reply.id,
        },
      },
      { event: "delta", data: { text: "Небо " } },
      { event: "delta", data: { text: "је плаво." } },
      {
        event: "done",
        data: {
          usage: { tokens_in: 77, tokens_out: 87 },
          quota: {
            day_percent: 0,
            day_over: false,
            month_percent: 0,
            month_warning: null,
            renews_on: "2026-12-01",
          },
        },
      },
    ])
    expect(thread.ownerId).toBe(KID.id)
    expect(question).toMatchObject({
      role: "user",
      content: "Зашто је небо плаво?",
      status: "complete",
    })
    expect(reply).toMatchObject({
      role: "assistant",
      content: "Небо је плаво.",
      status: "complete",
    })
  })

  it("saves one usage row with the credits of the formula", async () => {
    const { chat, store } = setup([answer(), title()])
    await chat(newMessage())

    const reply = store.messages[1]
    expect(store.usage[0]).toMatchObject({
      profileId: KID.id,
      messageId: reply.id,
      model: "gpt-5.4-mini",
      tokensIn: 77,
      tokensOut: 87,
      // 77 × 2.25 → 173, 87 × 13.5 → 1175 (the measured Usage Record).
      credits: 1348,
    })
  })

  it("calls 1min with the member's key and the required headers", async () => {
    const { chat, upstream, store } = setup([answer(), title()])
    await chat(newMessage())

    const [call] = upstream.calls
    expect(call.url).toBe("https://api.1min.ai/openai/v1/chat/completions")
    expect(call.headers.get("Authorization")).toBe("Bearer key-kid")
    expect(call.headers.get("User-Agent")).toMatch(/^OAI\//)
    expect(call.body).toMatchObject({
      stream: true,
      stream_options: { include_usage: true },
      max_completion_tokens: 800,
    })
    expect(call.body.messages).toEqual([
      // A kid without a group: the pack of 9-12 (#91).
      {
        role: "system",
        content: systemPrompt(
          { role: "kid", locale: "sr-Cyrl" } as Profile,
          null,
          store.settings.country
        ),
      },
      { role: "user", content: "Зашто је небо плаво?" },
    ])
  })

  it.each([
    ["fast", "gpt-6-luna"],
    ["normal", "gpt-5.4-mini"],
    ["smart", "gpt-5.4"],
  ])("maps an adult's strength %s to %s", async (strength, model) => {
    const { chat, upstream } = setup([answer(), title()])
    await chat({ ...newMessage(), strength }, ADULT.id)

    expect(upstream.calls[0].body.model).toBe(model)
    expect(upstream.calls[0].body.messages[0].content).toBe(PERSONAS.adult.tr)
  })

  it.each(["fast", "smart"])("keeps a kid on normal for %s", async (value) => {
    const { chat, upstream } = setup([answer(), title()])
    await chat({ ...newMessage(), strength: value })

    expect(upstream.calls[0].body.model).toBe("gpt-5.4-mini")
  })

  it("gives an admin the adult persona", async () => {
    const { chat, store, upstream } = setup([answer(), title()])
    store.profiles.set(ADULT.id, {
      ...ADULT,
      role: "admin",
      locale: "sr-Latn",
    })
    await chat(newMessage(), ADULT.id)

    expect(upstream.calls[0].body.messages[0].content).toBe(
      PERSONAS.adult["sr-Latn"]
    )
  })

  it("sends at most the 10 newest messages that have text", async () => {
    const { chat, store, upstream } = setup([answer()])
    const thread = store.addThread(KID.id, "Стари разговор о небу")
    for (let n = 1; n <= 12; n++) {
      store.addMessage(thread, n % 2 ? "user" : "assistant", `порука ${n}`)
    }
    // A drawn picture has no text.
    store.addMessage(thread, "assistant", "")

    await chat(newMessage("ново питање", thread))

    const sent = upstream.calls[0].body.messages.slice(1)
    expect(sent.map((m) => m.content)).toEqual([
      ...[4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => `порука ${n}`),
      "ново питање",
    ])
  })

  it("drops old messages beyond about 3000 tokens", async () => {
    const { chat, store, upstream } = setup([answer()])
    const thread = store.addThread(KID.id, "Дуг разговор о свемиру")
    store.addMessage(thread, "user", "a".repeat(7000))
    store.addMessage(thread, "assistant", "b".repeat(6500))
    store.addMessage(thread, "user", "кратко")
    store.addMessage(thread, "assistant", "c".repeat(3500))

    await chat(newMessage("ново питање", thread))

    const sent = upstream.calls[0].body.messages.slice(1)
    expect(sent.map((m) => m.content[0])).toEqual(["b", "к", "c", "н"])
  })

  it("reports the quota including this answer", async () => {
    const { chat, store } = setup([answer("Да.", 0, 28_000)])
    const thread = store.addThread(ADULT.id, "Plan za ovaj vikend")
    const spent = { profileId: ADULT.id, messageId: null, model: "gpt-5.4" }
    store.usage.push({
      ...spent,
      tokensIn: 0,
      tokensOut: 0,
      credits: 3_000_000,
      createdAt: "2026-11-10T10:00:00Z",
    })

    const events = await chat(newMessage("Pitanje", thread), ADULT.id)

    // 3 000 000 + 28 000 × 13.5 = 3 378 000 of 3 780 000. Today's guideline is
    // what was left this morning over the 2 remaining days: 390 000.
    expect(events.at(-1)).toMatchObject({
      event: "done",
      data: {
        quota: {
          month_percent: 89,
          month_warning: "near",
          day_percent: 96,
          day_over: false,
        },
      },
    })
    expect(store.usage.at(-1)?.createdAt).toBe(NOW.toISOString())
  })

  it("sends a comment while the model is silent", async () => {
    const { post, settled } = setup([], {
      pingIntervalMs: 5,
      titleTimeoutMs: 50,
      provider: {
        async *stream() {
          await new Promise((resolve) => setTimeout(resolve, 40))
          yield { type: "text", text: "Да." }
          yield { type: "usage", tokensIn: 1, tokensOut: 1 }
        },
        draw: () => Promise.reject(new Error("not drawing")),
      },
    })

    const wire = await (await post(newMessage())).text()
    await settled()

    expect(wire).toContain(": ping\n\n")
  })
})
