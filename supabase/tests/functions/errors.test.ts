// Everything that can go wrong once the user message is saved
// (docs/api-contract.md §6.2 and §7), against the mock upstream.
import { describe, expect, it } from "vitest"
import { estimatePromptTokens } from "../../functions/oai-chat/prompt.ts"
import type { ChatStore } from "../../functions/oai-chat/store.ts"
import {
  answer,
  DONE,
  frame,
  hanging,
  httpFailure,
  KID,
  newMessage,
  parseEvents,
  setup,
  sse,
  textFrame,
  title,
  usageFrame,
} from "./fakes.ts"

type Setup = ReturnType<typeof setup>

const question = "Зашто је небо плаво?"
/** 1min's prompt for it, as the function estimates it for a cut call. */
const estimatedInput = (test: Setup) =>
  estimatePromptTokens(
    test.upstream.calls[0].body.messages as Parameters<
      typeof estimatePromptTokens
    >[0]
  )

function expectOnlyTheQuestion(test: Setup) {
  expect(test.store.messages).toMatchObject([
    { role: "user", content: question, status: "complete" },
  ])
  expect(test.store.threads).toHaveLength(1)
}

describe("an error 1min answers with", () => {
  it.each([
    [429, "insufficient_quota", "LIMIT_REACHED"],
    [429, "rate_limit_exceeded", "UPSTREAM"],
    [404, "model_not_found", "MODEL_NOT_ALLOWED"],
    [404, "not_found", "UPSTREAM"],
    [401, "invalid_api_key", "UPSTREAM"],
    [400, "invalid_request_error", "UPSTREAM"],
    [400, "content_policy_violation", "CONTENT_REFUSED"],
    [500, "content_policy_violation", "UPSTREAM"],
    [403, "forbidden", "UPSTREAM"],
    [500, "server_error", "UPSTREAM"],
  ])("HTTP %i %s becomes %s and is free", async (status, code, expected) => {
    const test = setup([httpFailure(status, code)])

    const events = await test.chat(newMessage(question))

    expect(events.map((e) => e.event)).toEqual(["meta", "error"])
    expect(events[1].data).toEqual({
      code: expected,
      message: `1min answered HTTP ${status} (${code})`,
    })
    // No raw 1min text and no key, in the event or in the log.
    expect(JSON.stringify([events, test.logs])).not.toMatch(/raw 1min|key-kid/)
    expect(test.logs.join()).toContain(KID.id)
    expectOnlyTheQuestion(test)
    expect(test.store.usage).toEqual([])
    // No retry and no title.
    expect(test.upstream.calls).toHaveLength(1)
  })

  it("is UPSTREAM when the body is not JSON", async () => {
    const test = setup([() => new Response("<html>", { status: 502 })])
    const events = await test.chat(newMessage(question))
    expect(events[1].data).toMatchObject({ code: "UPSTREAM" })
    expect(test.store.usage).toEqual([])
  })

  it("is UPSTREAM when 1min cannot be reached", async () => {
    const test = setup([
      () => {
        throw new TypeError("connection refused")
      },
    ])
    const events = await test.chat(newMessage(question))
    expect(events[1].data).toMatchObject({ code: "UPSTREAM" })
    expectOnlyTheQuestion(test)
    expect(test.store.usage).toEqual([])
  })
})

describe("a broken stream", () => {
  const broken: [string, string[], string][] = [
    ["ends without [DONE]", [], "UPSTREAM"],
    ["has an unreadable frame", ["data: {oops\n\n"], "UPSTREAM"],
    ["carries an error", [frame({ error: { code: "x" } })], "UPSTREAM"],
    [
      "runs out of credits",
      [frame({ error: { code: "insufficient_quota" } })],
      "LIMIT_REACHED",
    ],
  ]

  it.each(broken)("that %s before any text is free", async (_, end, code) => {
    const test = setup([() => sse(end)])

    const events = await test.chat(newMessage(question))

    expect(events.map((e) => e.event)).toEqual(["meta", "error"])
    expect(events[1].data).toMatchObject({ code })
    expectOnlyTheQuestion(test)
    expect(test.store.usage).toEqual([])
  })

  it.each(broken)("that %s keeps the partial answer", async (_, end, code) => {
    const test = setup([() => sse([textFrame("Небо је "), ...end])])

    const events = await test.chat(newMessage(question))

    expect(events.map((e) => e.event)).toEqual(["meta", "delta", "error"])
    expect(events[2].data).toMatchObject({ code })
    expect(test.store.messages[1]).toMatchObject({
      role: "assistant",
      content: "Небо је ",
      status: "error",
    })
    // The cost is an estimate: a cut call brings no usage.
    expect(test.store.usage).toMatchObject([
      { tokensIn: estimatedInput(test), tokensOut: expect.any(Number) },
    ])
    expect(test.store.usage[0].tokensOut).toBeGreaterThan(0)
    expect(test.store.usage[0].credits).toBeGreaterThan(0)
    expect(test.upstream.calls).toHaveLength(1)
  })

  it("keeps 1min's own count when it arrived before the break", async () => {
    const test = setup([() => sse([textFrame("Небо"), usageFrame(77, 87)])])
    await test.chat(newMessage(question))
    expect(test.store.usage).toMatchObject([{ credits: 1348 }])
    expect(test.store.messages[1].status).toBe("error")
  })

  it("reports an empty answer but counts its cost", async () => {
    const test = setup([() => sse([usageFrame(77, 800), DONE])])
    const events = await test.chat(newMessage(question))
    expect(events[1]).toMatchObject({
      event: "error",
      data: { code: "UPSTREAM" },
    })
    expectOnlyTheQuestion(test)
    expect(test.store.usage).toMatchObject([{ tokensOut: 800 }])
  })
})

describe("the upstream time limit", () => {
  it("cuts the call and keeps the partial answer", async () => {
    const test = setup([hanging(textFrame("Небо је "))], {
      answerTimeoutMs: 20,
    })

    const events = await test.chat(newMessage(question))

    expect(events.at(-1)).toEqual({
      event: "error",
      data: { code: "UPSTREAM", message: "The 1min call timed out" },
    })
    expect(test.store.messages[1]).toMatchObject({ status: "error" })
    expect(test.store.usage).toHaveLength(1)
  })

  it("counts a call that produced nothing in time", async () => {
    const test = setup([hanging()], { answerTimeoutMs: 20 })
    const events = await test.chat(newMessage(question))
    expect(events.map((e) => e.event)).toEqual(["meta", "error"])
    expectOnlyTheQuestion(test)
    expect(test.store.usage).toMatchObject([
      { tokensIn: estimatedInput(test), tokensOut: 0 },
    ])
  })
})

describe("a client that leaves", () => {
  /** Reads until the wire contains `until`. */
  async function readUntil(response: Response, until: string) {
    const reader = response.body!.getReader()
    let wire = ""
    while (!wire.includes(until)) {
      const { value, done } = await reader.read()
      if (done) break
      wire += new TextDecoder().decode(value)
    }
    return { reader, wire }
  }

  it("by cancelling the stream: the partial answer is stopped", async () => {
    const test = setup([hanging(textFrame("Небо је "))])
    const response = await test.post(newMessage(question))
    const { reader } = await readUntil(response, "event: delta")

    await reader.cancel()
    await test.settled()

    expect(test.store.messages[1]).toMatchObject({
      content: "Небо је ",
      status: "stopped",
    })
    expect(test.store.usage).toMatchObject([{ tokensIn: estimatedInput(test) }])
    // The upstream call is over and no title is asked for.
    expect(test.upstream.calls).toHaveLength(1)
  })

  it("by aborting the request: the same", async () => {
    const test = setup([hanging(textFrame("Небо је "))])
    const abort = new AbortController()
    const response = await test.post(newMessage(question), {
      signal: abort.signal,
    })
    const { reader } = await readUntil(response, "event: delta")

    abort.abort()
    await test.settled()

    expect(test.store.messages[1]).toMatchObject({ status: "stopped" })
    expect(test.store.usage).toHaveLength(1)
    await reader.cancel()
  })

  it("before any text: only the cost is saved", async () => {
    const test = setup([hanging()])
    const response = await test.post(newMessage(question))
    const { reader, wire } = await readUntil(response, "event: meta")
    expect(parseEvents(wire)).toHaveLength(1)
    await new Promise((resolve) => setTimeout(resolve, 10))

    await reader.cancel()
    await test.settled()

    expectOnlyTheQuestion(test)
    expect(test.store.usage).toMatchObject([{ tokensOut: 0 }])
  })

  it("before 1min is called: nothing is spent", async () => {
    const test = setup()
    const response = await test.post(newMessage(question), {
      signal: AbortSignal.abort(),
    })
    await response.body?.cancel().catch(() => {})
    await test.settled()

    expect(test.upstream.calls).toEqual([])
    expectOnlyTheQuestion(test)
    expect(test.store.usage).toEqual([])
  })
})

describe("a failure to save", () => {
  async function run(...broken: (keyof ChatStore)[]) {
    const test = setup([answer()])
    const thread = test.store.addThread(KID.id)
    const insert = test.store.insertMessage.bind(test.store)
    // The user message must get through; the answer must not.
    test.store.insertMessage = async (message) => {
      if (message.role === "assistant" && broken.includes("insertMessage")) {
        throw new Error("insertMessage failed")
      }
      return insert(message)
    }
    for (const method of broken) {
      if (method !== "insertMessage") test.store.broken.add(method)
    }
    const events = await test.chat(newMessage(question, thread))
    expect(events.at(-1)).toMatchObject({
      event: "error",
      data: { code: "UPSTREAM" },
    })
    expect(events.filter((e) => e.event === "done")).toEqual([])
    return test
  }

  it("of the answer still records its cost", async () => {
    const test = await run("insertMessage")
    expect(test.store.usage).toHaveLength(1)
  })

  it("of the cost keeps the answer retryable", async () => {
    const test = await run("insertUsage")
    expect(test.store.messages[1]).toMatchObject({ status: "error" })
  })

  it("of the quota ends in an error after both are saved", async () => {
    const test = await run("listUsageSince")
    expect(test.store.messages[1]).toMatchObject({ status: "complete" })
    expect(test.store.usage).toHaveLength(1)
  })

  it("ends with exactly one final event", async () => {
    const test = setup([answer(), title()])
    const events = await test.chat(newMessage(question))
    expect(
      events.filter((e) => e.event === "done" || e.event === "error")
    ).toHaveLength(1)
  })
})
