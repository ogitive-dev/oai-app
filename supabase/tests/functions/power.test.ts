// The "Power" strength (ADR-005; docs/api-contract.md §11): written answers of
// adults come from Claude, against the mock upstream.
import { describe, expect, it } from "vitest"
import { PERSONAS } from "../../functions/_shared/config/personas.ts"
import { estimatePromptTokens } from "../../functions/oai-chat/prompt.ts"
import {
  ADULT,
  answer,
  CLAUDE_REQUEST_ID,
  CLAUDE_STOP,
  claudeAnswer,
  claudeEvent,
  claudeFailure,
  claudeSse,
  claudeStart,
  claudeText,
  claudeUsage,
  download,
  drawn,
  KID,
  newDrawing,
  newPower,
  retry,
  setup,
  title,
} from "./fakes.ts"

type Setup = ReturnType<typeof setup>
type Reply = NonNullable<Parameters<typeof setup>[0]>[number]

const CLAUDE_URL = "https://api.anthropic.com/v1/messages"
const ONEMIN_URL = "https://api.1min.ai/openai/v1/chat/completions"
const question = "Gökyüzü neden mavi?"

const asAdult = (test: Setup, body: unknown = newPower(question)) =>
  test.chat(body, ADULT.id)

/** No key, no persona, no question and no text of either side. */
function expectCleanLog(test: Setup) {
  expect(test.logs.join()).not.toMatch(
    /key-claude|key-adult|raw text|secret thought|Gökyüzü/
  )
}

describe("a Power answer", () => {
  it("is streamed from Claude by the same events as a 1min answer", async () => {
    const test = setup([
      claudeAnswer("Gökyüzü mavidir."),
      title("Mavi gök yüzü"),
    ])

    const events = await asAdult(test)

    const [thread] = test.store.threads
    const [asked, reply] = test.store.messages
    expect(events).toEqual([
      {
        event: "meta",
        data: {
          thread_id: thread.id,
          user_message_id: asked.id,
          message_id: reply.id,
        },
      },
      { event: "delta", data: { text: "Gökyüzü mavidir." } },
      {
        event: "done",
        data: {
          usage: { tokens_in: 120, tokens_out: 340 },
          quota: {
            day_percent: 0,
            day_over: false,
            month_percent: 0,
            month_warning: null,
            renews_on: "2026-12-01",
            // (120 × $4 + 340 × $20) per million is under 1% of $20; the day
            // has $10 of it, two days being left.
            power: {
              day_percent: 0,
              day_over: false,
              month_percent: 0,
              month_warning: null,
            },
          },
        },
      },
    ])
    expect(reply).toMatchObject({
      role: "assistant",
      content: "Gökyüzü mavidir.",
      status: "complete",
    })
    expect(test.logs).toEqual([])
  })

  it("sends the persona, the model and its limits as the Messages API wants", async () => {
    const test = setup([claudeAnswer(), title()])

    await asAdult(test)

    const [call] = test.upstream.calls
    expect(call.url).toBe(CLAUDE_URL)
    expect(Object.fromEntries(call.headers)).toEqual({
      "x-api-key": "key-claude",
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    })
    expect(call.body).toEqual({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      stream: true,
      system: PERSONAS.adult.tr,
      messages: [{ role: "user", content: question }],
      output_config: { effort: "low" },
    })
  })

  it("sends the history without the answers it would open with", async () => {
    const test = setup([claudeAnswer(), title()])
    const thread = test.store.addThread(ADULT.id, "Eski sohbet")
    // 12 messages: the newest 10 start with an answer.
    for (let turn = 0; turn < 6; turn++) {
      test.store.addMessage(thread, "user", `soru ${turn}`)
      test.store.addMessage(thread, "assistant", `cevap ${turn}`)
    }

    await asAdult(test, newPower(question, thread))

    const { messages } = test.upstream.calls[0].body
    expect(messages[0]).toEqual({ role: "user", content: "soru 2" })
    expect(messages.at(-1)).toEqual({ role: "user", content: question })
    expect(messages).toHaveLength(9)
    // A named conversation gets no second call.
    expect(test.upstream.calls).toHaveLength(1)
  })

  it("costs no 1min credits, and 1min still names the conversation", async () => {
    const test = setup([claudeAnswer(), title("Mavi gök yüzü")])

    await asAdult(test)

    expect(test.store.usage).toEqual([
      expect.objectContaining({
        profileId: ADULT.id,
        messageId: test.store.messages[1].id,
        model: "claude-opus-5-5",
        tokensIn: 120,
        tokensOut: 340,
        credits: 0,
      }),
      expect.objectContaining({
        messageId: null,
        model: "gpt-6-luna",
        credits: 27,
      }),
    ])
    expect(test.upstream.calls[1].url).toBe(ONEMIN_URL)
    expect(test.upstream.calls[1].headers.get("authorization")).toBe(
      "Bearer key-adult"
    )
    expect(test.store.threads[0].title).toBe("Mavi gök yüzü")
  })

  it("counts cached input tokens and keeps only the last output count", async () => {
    const test = setup([
      () =>
        claudeSse([
          claudeStart(10, {
            cache_creation_input_tokens: 5,
            cache_read_input_tokens: 7,
          }),
          claudeText("Bir "),
          claudeUsage(50, null),
          claudeText("iki."),
          claudeUsage(90, "max_tokens"),
          CLAUDE_STOP,
        ]),
      title(),
    ])

    const events = await asAdult(test)

    expect(events.at(-1)).toMatchObject({
      event: "done",
      data: { usage: { tokens_in: 22, tokens_out: 90 } },
    })
    expect(test.store.messages[1]).toMatchObject({
      content: "Bir iki.",
      status: "complete",
    })
  })

  it("keeps a character cut between two packets", async () => {
    const bytes = new TextEncoder().encode(claudeText("ğ"))
    const cut = bytes.indexOf(0xc4) + 1
    const test = setup([
      () =>
        claudeSse([
          claudeStart(1),
          bytes.subarray(0, cut),
          bytes.subarray(cut),
          claudeUsage(2),
          CLAUDE_STOP,
        ]),
      title(),
    ])

    const events = await asAdult(test)

    expect(events[1]).toEqual({ event: "delta", data: { text: "ğ" } })
  })

  it("is for an admin too", async () => {
    const test = setup([claudeAnswer(), title()])
    test.store.profiles.get(ADULT.id)!.role = "admin"

    const events = await asAdult(test)

    expect(events.at(-1)?.event).toBe("done")
    expect(test.upstream.calls[0].url).toBe(CLAUDE_URL)
  })

  it("answers a retry without saving the question twice", async () => {
    const test = setup([claudeAnswer(), title()])
    const thread = test.store.addThread(ADULT.id)
    const asked = test.store.addMessage(thread, "user", question)
    test.store.addMessage(thread, "assistant", "yarım", "error")

    await asAdult(test, { ...retry(thread, asked), strength: "power" })

    expect(test.store.messages.map((m) => m.status)).toEqual([
      "complete",
      "complete",
    ])
  })

  it("leaves every other strength on 1min", async () => {
    const test = setup([title(), title()])
    await asAdult(test, { ...newPower(question), strength: "smart" })
    expect(test.upstream.calls[0].url).toBe(ONEMIN_URL)
    expect(test.upstream.calls[0].body.model).toBe("gpt-5.4")
  })

  it("draws with 1min, without a look at the Claude key", async () => {
    const test = setup([drawn(), download(), title()])
    test.store.broken.add("getClaudeKey")

    const events = await asAdult(test, {
      ...newDrawing("bir tilki"),
      strength: "power",
    })

    expect(events.map((e) => e.event)).toEqual(["meta", "image", "done"])
    expect(test.upstream.calls.map((c) => c.url)).not.toContain(CLAUDE_URL)
  })
})

describe("a kid asking for Power", () => {
  it("is refused before any key is read or any call is made", async () => {
    const test = setup()
    test.store.broken.add("getOneminKey").add("getClaudeKey")

    const events = await test.chat(newPower(question), KID.id)

    expect(events.map((e) => e.event)).toEqual(["meta", "error"])
    expect(events[1].data).toMatchObject({ code: "MODEL_NOT_ALLOWED" })
    expect(events[0].data).toMatchObject({
      thread_id: test.store.threads[0].id,
      user_message_id: test.store.messages[0].id,
    })
    expect(test.store.messages).toMatchObject([
      { role: "user", content: question, status: "complete" },
    ])
    expect(test.store.usage).toEqual([])
    expect(test.upstream.calls).toEqual([])
    expect(test.store.threads[0].title).toBeNull()
    expect(test.logs).toEqual([`profile ${KID.id}: power refused for role kid`])
  })

  it("is refused on a retry too, and the old answer stays", async () => {
    const test = setup()
    const thread = test.store.addThread(KID.id)
    const asked = test.store.addMessage(thread, "user", question)
    test.store.addMessage(thread, "assistant", "pola", "stopped")

    const events = await test.chat(
      { ...retry(thread, asked), strength: "power" },
      KID.id
    )

    expect(events[1].data).toMatchObject({ code: "MODEL_NOT_ALLOWED" })
    expect(test.store.messages).toHaveLength(2)
    expect(test.upstream.calls).toEqual([])
  })

  it("draws as always", async () => {
    const test = setup([drawn(), download(), title()])
    const events = await test.chat(
      { ...newDrawing(), strength: "power" },
      KID.id
    )
    expect(events.at(-1)?.event).toBe("done")
  })
})

describe("a missing key", () => {
  it("(Claude) hides Power: refused without a call", async () => {
    const test = setup()
    test.store.claudeKey = null

    const events = await asAdult(test)

    expect(events.at(-1)).toMatchObject({
      data: { code: "MODEL_NOT_ALLOWED" },
    })
    expect(test.upstream.calls).toEqual([])
  })

  it("(1min) leaves Power working, named by Claude (#92)", async () => {
    const test = setup([claudeAnswer(), claudeAnswer("Mavi gök")])
    test.store.keys.delete(ADULT.id)

    const events = await asAdult(test)

    expect(events.at(-1)!.event).toBe("done")
    expect(test.upstream.calls.map((c) => c.url)).toEqual([
      CLAUDE_URL,
      CLAUDE_URL,
    ])
    expect(test.upstream.calls[1].body.model).toBe("claude-haiku-5-5")
    expect(test.store.threads[0].title).toBe("Mavi gök")
  })

  it("is not asked for by the other strengths", async () => {
    const test = setup([title(), title()])
    test.store.claudeKey = null
    const events = await asAdult(test, {
      ...newPower(question),
      strength: "normal",
    })
    expect(events.at(-1)?.event).toBe("done")
  })
})

/** Asks once and expects an error event, a free call and a kept question. */
async function expectFreeFailure(reply: Reply, code: string) {
  const test = setup([reply])

  const events = await asAdult(test)

  expect(events.map((e) => e.event)).toEqual(["meta", "error"])
  expect(events[1].data).toMatchObject({ code })
  expect(JSON.stringify(events)).not.toMatch(/key-claude|raw text|Gökyüzü/)
  expect(test.store.messages).toMatchObject([
    { role: "user", content: question, status: "complete" },
  ])
  expect(test.store.usage).toEqual([])
  // No retry, no fallback to another model and no title.
  expect(test.upstream.calls).toHaveLength(1)
  expectCleanLog(test)
  expect(test.logs).toHaveLength(1)
  expect(test.logs[0]).toContain(
    `profile ${ADULT.id}: write claude-opus-5-5 failed`
  )
  return { test, events }
}

describe("an error Claude answers with", () => {
  const spendLimit = { error_code: "enforced_spend_limit_reached" }

  it.each([
    [401, "authentication_error", "UPSTREAM"],
    [402, "billing_error", "LIMIT_REACHED"],
    [429, "rate_limit_error", "UPSTREAM"],
    [404, "not_found_error", "MODEL_NOT_ALLOWED"],
    [404, "invalid_request_error", "UPSTREAM"],
    [400, "invalid_request_error", "UPSTREAM"],
    [403, "permission_error", "UPSTREAM"],
    [500, "api_error", "UPSTREAM"],
    [529, "overloaded_error", "UPSTREAM"],
  ])("HTTP %i %s becomes %s and is free", async (status, type, code) => {
    const { test, events } = await expectFreeFailure(
      claudeFailure(status, type),
      code
    )
    expect(events[1].data).toMatchObject({
      message: `Claude answered HTTP ${status} (${type})`,
    })
    expect(test.logs[0]).toContain(
      `${code}: Claude answered HTTP ${status} (${type}) [request-id=${CLAUDE_REQUEST_ID}]`
    )
  })

  it.each([
    ["a spend-limit 429", 429, "rate_limit_error", spendLimit, "x"],
    [
      "a Console spend limit",
      400,
      "invalid_request_error",
      undefined,
      "You have reached your specified API usage limits.",
    ],
    [
      "used up credits",
      400,
      "invalid_request_error",
      undefined,
      "Your credit balance is too low to access the Anthropic API.",
    ],
  ])("%s becomes LIMIT_REACHED", async (_, status, type, details, text) => {
    const { test, events } = await expectFreeFailure(
      claudeFailure(status, type, details, text),
      "LIMIT_REACHED"
    )
    expect(JSON.stringify([events, test.logs])).not.toContain(text + '"')
    expect(test.logs[0]).not.toMatch(/usage limits|credit balance/)
  })

  it("logs the error code of a spend limit", async () => {
    const { test } = await expectFreeFailure(
      claudeFailure(429, "rate_limit_error", spendLimit),
      "LIMIT_REACHED"
    )
    expect(test.logs[0]).toContain(
      `[error_code=enforced_spend_limit_reached request-id=${CLAUDE_REQUEST_ID}]`
    )
  })

  it("never logs a type or a code that is free text", async () => {
    const { test } = await expectFreeFailure(
      claudeFailure(400, "Gökyüzü neden", { error_code: "sk-ant-api03-x" }),
      "UPSTREAM"
    )
    expect(test.logs[0]).not.toContain("sk-ant")
  })

  it("is UPSTREAM when the body is not JSON", async () => {
    await expectFreeFailure(
      () => new Response("<html>", { status: 502 }),
      "UPSTREAM"
    )
  })

  it("is UPSTREAM when Claude cannot be reached", async () => {
    const { test } = await expectFreeFailure(() => {
      throw new TypeError("bad header key-claude")
    }, "UPSTREAM")
    expect(test.logs[0]).toContain("Claude could not be reached [TypeError]")
  })

  it("says when the stored key cannot be sent", async () => {
    const test = setup([
      () => {
        throw new TypeError("invalid header value: key\nclaude")
      },
    ])
    test.store.claudeKey = "key\nclaude"
    await asAdult(test)
    expect(test.logs[0]).toContain("characters that cannot be sent")
    expect(test.logs[0]).not.toContain("claude\n")
  })
})

describe("a broken Claude stream", () => {
  const overloaded = claudeEvent("error", {
    error: { type: "overloaded_error", message: "raw text" },
  })
  const broken: [string, string[], string][] = [
    ["ends without message_stop", [], "UPSTREAM"],
    ["has an unreadable event", ["data: {oops\n\n"], "UPSTREAM"],
    ["is overloaded", [overloaded], "UPSTREAM"],
    [
      "runs out of credits",
      [
        claudeEvent("error", {
          error: { type: "billing_error", message: "raw text" },
        }),
      ],
      "LIMIT_REACHED",
    ],
  ]

  it.each(broken)("that %s before any text is free", async (_, end, code) => {
    await expectFreeFailure(() => claudeSse([claudeStart(120), ...end]), code)
  })

  it.each(broken)("that %s keeps the partial answer", async (_, end, code) => {
    const test = setup([
      () => claudeSse([claudeStart(120), claudeText("Gök "), ...end]),
    ])

    const events = await asAdult(test)

    expect(events.map((e) => e.event)).toEqual(["meta", "delta", "error"])
    expect(events[2].data).toMatchObject({ code })
    expect(test.store.messages[1]).toMatchObject({
      content: "Gök ",
      status: "error",
    })
    // The cost is an estimate: the call never said what it used.
    expect(test.store.usage).toMatchObject([
      { model: "claude-opus-5-5", credits: 0 },
    ])
    expect(test.store.usage[0].tokensIn).toBeGreaterThan(0)
    expect(test.store.usage[0].tokensOut).toBeGreaterThan(0)
    expect(test.logs[0]).toContain(CLAUDE_REQUEST_ID)
    expectCleanLog(test)
  })

  it("is UPSTREAM when the connection drops", async () => {
    const test = setup([
      () => {
        let sent = false
        return new Response(
          new ReadableStream({
            pull(controller) {
              if (sent) return controller.error(new TypeError("reset"))
              sent = true
              controller.enqueue(
                new TextEncoder().encode(claudeStart(1) + claudeText("Gök "))
              )
            },
          })
        )
      },
    ])
    const events = await asAdult(test)
    expect(events.at(-1)?.data).toEqual({
      code: "UPSTREAM",
      message: "The Claude stream broke",
    })
    expect(test.store.messages[1]).toMatchObject({ status: "error" })
  })

  it.each([
    ["after text", [claudeText("Hayır.")], 2],
    ["without text", [], 1],
  ])("a refusal %s is UPSTREAM, billed as counted", async (_, text, kept) => {
    const test = setup([
      () =>
        claudeSse([
          claudeStart(120),
          ...text,
          claudeUsage(15, "refusal"),
          CLAUDE_STOP,
        ]),
    ])

    const events = await asAdult(test)

    expect(events.at(-1)?.data).toEqual({
      code: "UPSTREAM",
      message: "Claude refused to answer",
    })
    expect(test.store.messages).toHaveLength(kept)
    expect(test.store.usage).toMatchObject([{ tokensIn: 120, tokensOut: 15 }])
    expect(test.upstream.calls).toHaveLength(1)
  })

  it("that spends every token on thinking is an empty answer", async () => {
    const test = setup([
      () =>
        claudeSse([
          claudeStart(120),
          claudeUsage(4000, "max_tokens"),
          CLAUDE_STOP,
        ]),
    ])
    const events = await asAdult(test)
    expect(events[1].data).toMatchObject({ code: "UPSTREAM" })
    expect(test.store.usage).toMatchObject([{ tokensOut: 4000 }])
    expect(test.logs[0]).toContain("empty answer, 4000 output tokens")
  })
})

describe("a Power call that is cut", () => {
  const open: Reply = (init) =>
    claudeSse([claudeStart(120), claudeText("Gök ")], {
      open: true,
      signal: init.signal ?? undefined,
    })

  it("by the time limit keeps the partial answer", async () => {
    const test = setup([open], { answerTimeoutMs: 20 })

    const events = await asAdult(test)

    expect(events.at(-1)).toEqual({
      event: "error",
      data: { code: "UPSTREAM", message: "The Claude call timed out" },
    })
    expect(test.store.messages[1]).toMatchObject({ status: "error" })
    expect(test.store.usage).toMatchObject([
      { model: "claude-opus-5-5", credits: 0 },
    ])
  })

  it("by a client that leaves saves it as stopped", async () => {
    const test = setup([open])
    const response = await test.post(newPower(question), { user: ADULT.id })
    const reader = response.body!.getReader()
    let wire = ""
    while (!wire.includes("event: delta")) {
      wire += new TextDecoder().decode((await reader.read()).value)
    }

    await reader.cancel()
    await test.settled()

    expect(test.store.messages[1]).toMatchObject({
      content: "Gök ",
      status: "stopped",
    })
    const sent = [
      { role: "system", content: PERSONAS.adult.tr },
      { role: "user", content: question },
    ] as const
    expect(test.store.usage).toMatchObject([
      { tokensIn: estimatePromptTokens([...sent]), credits: 0 },
    ])
    expect(test.upstream.calls).toHaveLength(1)
  })
})

describe("the two plans", () => {
  /** A month's spending of one provider, saved earlier in the month. */
  function spend(test: Setup, model: string, tokensOut: number, credits = 0) {
    test.store.usage.push({
      profileId: ADULT.id,
      messageId: null,
      model,
      tokensIn: 0,
      tokensOut,
      credits,
      createdAt: "2026-11-02T10:00:00.000Z",
    })
  }
  /** At $20 per million output tokens: $20 is 1,000,000 of them. */
  const spendDollars = (test: Setup, dollars: number) =>
    spend(test, "claude-opus-5-5", dollars * 50_000)
  const spendCredits = (test: Setup, credits: number) =>
    spend(test, "gpt-5.4-mini", 1, credits)

  /** The quota of the `done` event of one answer in a named conversation. */
  async function quotaAfter(test: Setup, strength: "normal" | "power") {
    const thread = test.store.addThread(ADULT.id, "Eski sohbet")
    const events = await asAdult(test, {
      ...newPower(question, thread),
      strength,
    })
    const last = events.at(-1)!
    if (last.event !== "done") throw new Error(`no done: ${last.event}`)
    return last.data.quota
  }

  it("a Power answer spends dollars and leaves the 1min percent", async () => {
    // $0.50 for the answer: 25,000 output tokens.
    const test = setup([claudeAnswer("Mavi.", 0, 25_000)])
    spendCredits(test, 378_000)

    const quota = await quotaAfter(test, "power")

    expect(quota).toMatchObject({
      month_percent: 10,
      day_percent: 0,
      // $0.50 of $20, and of the $10 a day of the last two days.
      power: { month_percent: 2, day_percent: 5 },
    })
  })

  it("a 1min answer spends credits and leaves the USD percent", async () => {
    // 100,000 output tokens of gpt-5.4-mini are 1,350,000 credits.
    const test = setup([answer("Mavi.", 0, 100_000)])
    spendDollars(test, 5)

    const quota = await quotaAfter(test, "normal")

    expect(quota).toMatchObject({
      month_percent: 35,
      power: { month_percent: 25, day_percent: 0 },
    })
  })

  it.each([20, 25])(
    "$%i of $20 refuses Power as a used up plan, without a call",
    async (dollars) => {
      const test = setup()
      spendDollars(test, dollars)
      test.store.broken.add("getOneminKey").add("getClaudeKey")

      const events = await asAdult(test)

      expect(events.map((e) => e.event)).toEqual(["meta", "error"])
      expect(events[1].data).toEqual({
        code: "LIMIT_REACHED",
        message: "The monthly plan is used up",
      })
      expect(test.store.messages).toMatchObject([
        { role: "user", content: question, status: "complete" },
      ])
      expect(test.store.usage).toHaveLength(1)
      expect(test.upstream.calls).toEqual([])
      expect(test.logs).toEqual([
        `profile ${ADULT.id}: power refused, the USD plan is used up`,
      ])
    }
  )

  it("refuses a retry too, and the old answer stays", async () => {
    const test = setup()
    spendDollars(test, 20)
    const thread = test.store.addThread(ADULT.id)
    const asked = test.store.addMessage(thread, "user", question)
    test.store.addMessage(thread, "assistant", "yarım", "error")

    const events = await asAdult(test, {
      ...retry(thread, asked),
      strength: "power",
    })

    expect(events[1].data).toMatchObject({ code: "LIMIT_REACHED" })
    expect(test.store.messages).toHaveLength(2)
  })

  it("keeps the other strengths and the pictures working", async () => {
    const test = setup([answer("Mavi."), drawn(), download()])
    spendDollars(test, 20)

    const written = await quotaAfter(test, "normal")
    const thread = test.store.addThread(ADULT.id, "Resim")
    const picture = await asAdult(test, newDrawing("bir tilki", thread))

    expect(written.power).toMatchObject({ month_percent: 100, day_over: true })
    expect(picture.at(-1)?.event).toBe("done")
  })

  it("answers on Power while some of the USD plan is left", async () => {
    const test = setup([claudeAnswer()])
    spendDollars(test, 19.99)

    await expect(quotaAfter(test, "power")).resolves.toBeDefined()
    expect(test.upstream.calls[0].url).toBe(CLAUDE_URL)
  })

  it("answers on Power when only the 1min plan is used up", async () => {
    const test = setup([claudeAnswer()])
    spendCredits(test, ADULT.monthlyPlan * 2)

    const quota = await quotaAfter(test, "power")

    expect(quota).toMatchObject({
      month_percent: 200,
      power: { month_percent: 0 },
    })
  })

  it("counts the plan of the profile, and only this month", async () => {
    const test = setup([claudeAnswer()])
    test.store.profiles.get(ADULT.id)!.monthlyUsdPlan = 5
    spendDollars(test, 4)
    // October, in Europe/Belgrade too.
    spendDollars(test, 100)
    test.store.usage[1].createdAt = "2026-10-31T12:00:00.000Z"

    const quota = await quotaAfter(test, "power")

    expect(quota.power).toMatchObject({
      month_percent: 80,
      month_warning: "near",
    })
  })

  it("is HTTP 502 when the spending cannot be read, saving nothing", async () => {
    const test = setup()
    test.store.broken.add("listUsageSince")

    const response = await test.post(newPower(question), { user: ADULT.id })

    expect(response.status).toBe(502)
    expect(test.store.messages).toEqual([])
    expect(test.upstream.calls).toEqual([])
  })

  it("shows a kid no USD shares", async () => {
    const test = setup()
    const response = await test.handler(
      new Request("http://localhost/functions/v1/oai-chat", {
        headers: { Authorization: `Bearer ${KID.id}` },
      })
    )

    const { quota } = await response.json()
    expect(quota).not.toHaveProperty("power")
  })
})
