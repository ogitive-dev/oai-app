import {
  formatSseEvent,
  HTTP_ERROR_STATUS,
  MAX_MESSAGE_LENGTH,
  STREAM_ERROR_CODES,
  type ChatEvent,
  type ChatRequest,
  type HttpErrorCode,
} from "@oai/shared"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  createMockChatFetch,
  MOCK_ANSWER,
  MOCK_IDS,
  MOCK_QUOTA,
  type MockScenario,
} from "../mocks/oai-chat.ts"
import { CHAT_TIMEOUT_MS, streamChat, type ChatClientConfig } from "./stream.ts"

const request: ChatRequest = {
  thread_id: null,
  mode: "write",
  strength: "normal",
  message: "Zašto je nebo plavo?",
}

const meta: ChatEvent = {
  event: "meta",
  data: {
    thread_id: MOCK_IDS.thread,
    user_message_id: MOCK_IDS.userMessage,
    message_id: MOCK_IDS.message,
  },
}

const done: ChatEvent = {
  event: "done",
  data: { usage: { tokens_in: 1, tokens_out: 1 }, quota: MOCK_QUOTA },
}

function client(fetch: typeof globalThis.fetch): ChatClientConfig {
  return { supabaseUrl: "http://supabase.test", anonKey: "anon", fetch }
}

const mock = (scenario?: MockScenario) =>
  client(createMockChatFetch({ scenario }))

/** A 200 answer made of exactly these packets. */
function packets(chunks: Uint8Array[], end: "close" | "error" = "close") {
  return client(async () => {
    let next = 0
    return new Response(
      new ReadableStream<Uint8Array>({
        pull(controller) {
          if (next < chunks.length) controller.enqueue(chunks[next++])
          else if (end === "close") controller.close()
          else controller.error(new TypeError("network error"))
        },
      })
    )
  })
}

const bytes = (text: string) => new TextEncoder().encode(text)

async function run(
  config: ChatClientConfig,
  body: ChatRequest = request,
  signal?: AbortSignal
) {
  const events: ChatEvent[] = []
  const outcome = await streamChat(config, body, {
    accessToken: "token",
    signal,
    onEvent: (event) => events.push(event),
  })
  return { outcome, events, names: events.map((event) => event.event) }
}

afterEach(() => {
  vi.useRealTimers()
})

describe("streaming an answer", () => {
  it("posts the request by the contract", async () => {
    const fetch = vi.fn(createMockChatFetch())

    await run(client(fetch))

    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe("http://supabase.test/functions/v1/oai-chat")
    expect(init?.method).toBe("POST")
    expect(init?.headers).toEqual({
      Authorization: "Bearer token",
      apikey: "anon",
      "Content-Type": "application/json",
    })
    expect(JSON.parse(String(init?.body))).toEqual(request)
  })

  it("reports meta, the text and done", async () => {
    const { outcome, events, names } = await run(mock())

    expect(outcome).toEqual({ status: "done" })
    expect(names).toEqual(["meta", "delta", "delta", "delta", "done"])
    expect(events[0]).toEqual(meta)
    expect(
      events.map((e) => (e.event === "delta" ? e.data.text : "")).join("")
    ).toBe(MOCK_ANSWER.join(""))
    expect(events.at(-1)).toMatchObject({ data: { quota: MOCK_QUOTA } })
  })

  it("reports the picture in draw mode", async () => {
    const { outcome, names } = await run(mock(), { ...request, mode: "draw" })

    expect(outcome).toEqual({ status: "done" })
    expect(names).toEqual(["meta", "image", "done"])
  })

  it("keeps the thread and the user message on a retry", async () => {
    const { events } = await run(mock(), {
      thread_id: "thread",
      mode: "write",
      strength: "normal",
      retry_message_id: "message",
    })

    expect(events[0]).toMatchObject({
      data: { thread_id: "thread", user_message_id: "message" },
    })
  })

  it("joins events and letters cut between packets", async () => {
    const text = "Ћирилица, čćžšđ, ğışİ 🎨"
    const wire = bytes(
      ": ping\n\n" +
        formatSseEvent(meta) +
        'event: something_new\ndata: {"a":1}\n\n' +
        ": ping\n" +
        formatSseEvent({ event: "delta", data: { text } }) +
        formatSseEvent(done).replaceAll("\n", "\r\n")
    )
    const oneByteEach = Array.from(wire, (byte) => new Uint8Array([byte]))

    const { outcome, events, names } = await run(packets(oneByteEach))

    expect(outcome).toEqual({ status: "done" })
    expect(names).toEqual(["meta", "delta", "done"])
    expect(events[1]).toEqual({ event: "delta", data: { text } })
  })

  it("ignores everything after the final event", async () => {
    const late = formatSseEvent({ event: "delta", data: { text: "late" } })
    const wire =
      formatSseEvent(meta) + formatSseEvent(done) + late + "data: junk\n\n"

    const { names } = await run(packets([bytes(wire), bytes(late)]))

    expect(names).toEqual(["meta", "done"])
  })

  it("is done even if the connection breaks afterwards", async () => {
    const wire = bytes(formatSseEvent(meta) + formatSseEvent(done))

    const { outcome } = await run(packets([wire], "error"))

    expect(outcome).toEqual({ status: "done" })
  })

  it("reports done at once but resolves when the connection closes", async () => {
    let close = () => {}
    const config = client(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(
                bytes(formatSseEvent(meta) + formatSseEvent(done))
              )
              close = () => controller.close()
            },
          })
        )
    )
    let resolved = false
    const onEvent = vi.fn()

    const outcome = streamChat(config, request, {
      accessToken: "token",
      onEvent,
    }).finally(() => (resolved = true))

    await vi.waitFor(() => expect(onEvent).toHaveBeenCalledWith(done))
    expect(resolved).toBe(false)
    close()
    await expect(outcome).resolves.toEqual({ status: "done" })
  })

  it("passes on an error thrown by the listener and disconnects", async () => {
    const fetch = vi.fn(createMockChatFetch({ scenario: "hang" }))

    await expect(
      streamChat(client(fetch), request, {
        accessToken: "token",
        onEvent: () => {
          throw new Error("broken listener")
        },
      })
    ).rejects.toThrow("broken listener")
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true)
  })
})

describe("stopping", () => {
  it("stops in the middle of the answer", async () => {
    const stop = new AbortController()
    const names: string[] = []

    const outcome = await streamChat(mock(), request, {
      accessToken: "token",
      signal: stop.signal,
      onEvent: (event) => {
        names.push(event.event)
        if (event.event === "delta") stop.abort()
      },
    })

    expect(outcome).toEqual({ status: "stopped", saved: "yes" })
    expect(names).toEqual(["meta", "delta"])
  })

  it("stops while waiting for more text", async () => {
    const stop = new AbortController()
    const outcome = run(mock("hang"), request, stop.signal)

    await new Promise((resolve) => setTimeout(resolve, 10))
    stop.abort()

    expect((await outcome).outcome).toEqual({
      status: "stopped",
      saved: "yes",
    })
  })

  it("does not know if the message was saved when stopped before meta", async () => {
    const stop = new AbortController()
    const outcome = run(
      client(createMockChatFetch({ delayMs: 1000 })),
      request,
      stop.signal
    )

    stop.abort()

    expect((await outcome).outcome).toEqual({
      status: "stopped",
      saved: "unknown",
    })
  })

  it("sends nothing if stopped beforehand", async () => {
    const fetch = vi.fn(createMockChatFetch())

    const { outcome } = await run(client(fetch), request, AbortSignal.abort())

    expect(outcome).toEqual({ status: "stopped", saved: "no" })
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe("a cut connection", () => {
  it("is an interruption without a final event", async () => {
    const { outcome, names } = await run(mock("interrupted"))

    expect(outcome).toEqual({
      status: "failed",
      reason: "INTERRUPTED",
      saved: "yes",
    })
    expect(names).toEqual(["meta", "delta"])
  })

  it.each(["close", "error"] as const)(
    "does not know if the message was saved before meta (%s)",
    async (end) => {
      const half = bytes(formatSseEvent(meta).slice(0, 20))

      const { outcome, events } = await run(packets([half], end))

      expect(outcome).toEqual({
        status: "failed",
        reason: "INTERRUPTED",
        saved: "unknown",
      })
      expect(events).toEqual([])
    }
  )

  it("is an interruption if the final event is broken", async () => {
    const wire = formatSseEvent(meta) + "event: done\ndata: {oops\n\n"

    const { outcome, names } = await run(packets([bytes(wire)]))

    expect(outcome).toMatchObject({ reason: "INTERRUPTED" })
    expect(names).toEqual(["meta"])
  })

  it("is an interruption if the answer has no body", async () => {
    const { outcome } = await run(client(async () => new Response(null)))

    expect(outcome).toMatchObject({ reason: "INTERRUPTED", saved: "unknown" })
  })
})

describe("timeout", () => {
  async function runFor(config: ChatClientConfig) {
    vi.useFakeTimers()
    let settled = false
    const result = run(config).finally(() => (settled = true))

    await vi.advanceTimersByTimeAsync(CHAT_TIMEOUT_MS - 1)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    return (await result).outcome
  }

  it("gives up on an answer that stalls", async () => {
    await expect(runFor(mock("hang"))).resolves.toEqual({
      status: "failed",
      reason: "TIMEOUT",
      saved: "yes",
    })
  })

  it("gives up on a request without a response", async () => {
    const silent = client(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError"))
          )
        })
    )

    await expect(runFor(silent)).resolves.toEqual({
      status: "failed",
      reason: "TIMEOUT",
      saved: "unknown",
    })
  })

  it("takes a shorter limit from the config", async () => {
    const { outcome } = await run({ ...mock("hang"), timeoutMs: 10 })

    expect(outcome).toMatchObject({ reason: "TIMEOUT" })
  })

  it("leaves no timer behind", async () => {
    vi.useFakeTimers()

    await run(mock())

    expect(vi.getTimerCount()).toBe(0)
  })
})

describe("HTTP errors", () => {
  it.each(Object.keys(HTTP_ERROR_STATUS) as HttpErrorCode[])(
    "reports %s with nothing saved",
    async (code) => {
      const { outcome, events } = await run(mock({ httpError: code }))

      expect(outcome).toEqual({ status: "failed", reason: code, saved: "no" })
      expect(events).toEqual([])
    }
  )

  it("reads BAD_REQUEST from a 405 too", async () => {
    const config = client(async () =>
      Response.json({ code: "BAD_REQUEST", message: "" }, { status: 405 })
    )

    const { outcome } = await run(config)

    expect(outcome).toMatchObject({ reason: "BAD_REQUEST", saved: "no" })
  })

  it.each(["", "   ", "a".repeat(MAX_MESSAGE_LENGTH + 1)])(
    "gets BAD_REQUEST from the mock for a message of a wrong length",
    async (message) => {
      const { outcome } = await run(mock(), { ...request, message })

      expect(outcome).toMatchObject({ reason: "BAD_REQUEST" })
    }
  )

  it.each([
    ["offline", "INTERRUPTED"],
    ["gateway", "UPSTREAM"],
  ] as const)(
    "treats %s as %s with an unknown state",
    async (scenario, reason) => {
      const { outcome } = await run(mock(scenario))

      expect(outcome).toEqual({ status: "failed", reason, saved: "unknown" })
    }
  )

  it.each(['{"message":"no key"}', '{"code":"LIMIT_REACHED"}', "null"])(
    "treats a foreign error body %s as UPSTREAM",
    async (body) => {
      const config = client(async () => new Response(body, { status: 401 }))

      const { outcome } = await run(config)

      expect(outcome).toMatchObject({ reason: "UPSTREAM", saved: "unknown" })
    }
  )
})

describe("error events", () => {
  it.each(STREAM_ERROR_CODES)(
    "reports %s with the message saved",
    async (code) => {
      const { outcome, names } = await run(mock({ streamError: code }))

      expect(outcome).toEqual({ status: "failed", reason: code, saved: "yes" })
      expect(names).toEqual(["meta", "error"])
    }
  )
})

describe("the mock", () => {
  it("answers GET with the quota", async () => {
    const response = await createMockChatFetch()("/functions/v1/oai-chat")

    await expect(response.json()).resolves.toEqual({ quota: MOCK_QUOTA })
  })
})
