// Draw mode (docs/api-contract.md §9, ADR-004) against the mock upstream: the
// Feature API, the download of the picture, the file, the message and the cost.
import { describe, expect, it, vi } from "vitest"
import { IMAGE_CREDITS, IMAGE_MODEL } from "../../../config/models.ts"
import {
  MAX_PICTURE_BYTES,
  ONEMIN_FEATURES_URL,
  ONEMIN_USER_AGENT,
} from "../../functions/_shared/providers/onemin.ts"
import type { ChatStore } from "../../functions/oai-chat/store.ts"
import {
  ADULT,
  download,
  drawn,
  hanging,
  KID,
  newDrawing,
  newMessage,
  NOW,
  parseEvents,
  PICTURE_URL,
  retry,
  setup,
  sse,
  title,
  WEBP,
} from "./fakes.ts"

type Setup = ReturnType<typeof setup>

const prompt = "лисица чита књигу"
const retryDrawing = (thread: string, message: string) => ({
  ...retry(thread, message),
  mode: "draw",
})

/** The picture is gone, the question stays and can be retried. */
function expectNoPicture(test: Setup) {
  expect(test.store.messages).toMatchObject([{ role: "user" }])
  expect(test.store.images.size).toBe(0)
}

const chargedOnce = (test: Setup) =>
  expect(test.store.usage).toMatchObject([
    {
      profileId: KID.id,
      model: IMAGE_MODEL,
      tokensIn: 0,
      tokensOut: 0,
      credits: IMAGE_CREDITS,
    },
  ])

describe("a drawing", () => {
  it("is stored, linked to its message and billed once", async () => {
    const test = setup([drawn(), download(), title()])

    const events = await test.chat(newDrawing(`  ${prompt}  `))

    const [thread] = test.store.threads
    const [question, reply] = test.store.messages
    const path = `${KID.id}/${thread.id}/${reply.id}.webp`
    expect(events).toEqual([
      {
        event: "meta",
        data: {
          thread_id: thread.id,
          user_message_id: question.id,
          message_id: reply.id,
        },
      },
      { event: "image", data: { path } },
      {
        event: "done",
        data: {
          usage: { tokens_in: 0, tokens_out: 0 },
          quota: {
            // 17 745 of the guideline of 1 890 000 a day.
            day_percent: 0,
            day_over: false,
            month_percent: 0,
            month_warning: null,
            renews_on: "2026-12-01",
          },
        },
      },
    ])
    expect(question).toMatchObject({ role: "user", content: prompt })
    expect(reply).toMatchObject({
      role: "assistant",
      content: "",
      imagePath: path,
      status: "complete",
    })
    expect(test.store.images).toEqual(new Map([[path, WEBP]]))
    // One usage row for the picture, a second one for the title.
    expect(test.store.usage).toMatchObject([
      {
        profileId: KID.id,
        messageId: reply.id,
        model: IMAGE_MODEL,
        tokensIn: 0,
        tokensOut: 0,
        credits: IMAGE_CREDITS,
        createdAt: NOW.toISOString(),
      },
      { messageId: null, model: "gpt-6-luna" },
    ])
    expect(thread.title).toBe("Зашто је небо плаво")
  })

  it("asks the Feature API for one small WebP, without persona", async () => {
    const test = setup([drawn(), download()])
    const thread = test.store.addThread(ADULT.id, "Bir tilki resmi")
    test.store.addMessage(thread, "user", "merhaba")
    test.store.addMessage(thread, "assistant", "merhaba!")

    await test.chat(
      { ...newDrawing("bir tilki", thread), strength: "smart" },
      ADULT.id
    )

    const [generate, fetchPicture] = test.upstream.calls
    expect(generate.url).toBe(ONEMIN_FEATURES_URL)
    expect(generate.headers.get("API-KEY")).toBe("key-adult")
    expect(generate.headers.get("User-Agent")).toBe(ONEMIN_USER_AGENT)
    expect(generate.body).toEqual({
      type: "IMAGE_GENERATOR",
      model: IMAGE_MODEL,
      promptObject: {
        prompt: "bir tilki",
        n: 1,
        size: "1024x1024",
        quality: "low",
        output_format: "webp",
      },
    })
    expect(fetchPicture.url).toBe(PICTURE_URL)
    // The member's key goes to 1min only, never to the file host.
    expect([...fetchPicture.headers.keys()]).toEqual(["user-agent"])
    // An existing title is kept: no third call.
    expect(test.upstream.calls).toHaveLength(2)
  })

  it("is left out of the history of the next written message", async () => {
    const test = setup([drawn(), download(), title(), title("Дa")])
    const [meta] = await test.chat(newDrawing())
    const { thread_id } = meta.data as { thread_id: string }

    await test.chat(newMessage("а сада?", thread_id))

    expect(
      test.upstream.calls[3].body.messages.slice(1).map((m) => m.content)
    ).toEqual([prompt, "а сада?"])
  })

  it("replaces a cut answer when the message is retried", async () => {
    const test = setup([drawn(), download()])
    const thread = test.store.addThread(KID.id, "Лисица и књига")
    const message = test.store.addMessage(thread, "user", prompt)
    test.store.addMessage(thread, "assistant", "пола", "stopped")

    const events = await test.chat(retryDrawing(thread, message))

    expect(events.at(-1)?.event).toBe("done")
    expect(test.upstream.calls[0].body).toMatchObject({
      promptObject: { prompt },
    })
    expect(test.store.messages.map((m) => m.content)).toEqual([prompt, ""])
    // Drawn now, so it is not paid twice.
    const again = await test.post(retryDrawing(thread, message))
    expect(again.status).toBe(400)
  })

  it("sends a comment while 1min is drawing", async () => {
    const slow = async () => {
      await new Promise((resolve) => setTimeout(resolve, 40))
      return drawn()()
    }
    const test = setup([slow, download(), title()], { pingIntervalMs: 5 })

    const wire = await (await test.post(newDrawing())).text()
    await test.settled()

    expect(wire).toContain(": ping\n\n")
  })

  it("keeps the connection alive for 100 s and still delivers", async () => {
    vi.useFakeTimers()
    try {
      const slow = async () => {
        await new Promise((resolve) => setTimeout(resolve, 100_000))
        return drawn()()
      }
      const test = setup([slow, download(), title()])

      const wire = (await test.post(newDrawing())).text()
      await vi.advanceTimersByTimeAsync(100_000)
      const text = await wire
      await test.settled()

      // One every 5 s: nothing on the way sees a silent connection.
      expect(text.match(/^: ping$/gm)!.length).toBeGreaterThanOrEqual(19)
      expect(parseEvents(text).map((e) => e.event)).toEqual([
        "meta",
        "image",
        "done",
      ])
      expect(test.logs).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe("a drawing 1min refuses", () => {
  const failed = (code: string) => () =>
    Response.json({
      aiRecord: {
        status: "FAILURE",
        aiRecordDetail: { resultObject: { code, message: "raw 1min text" } },
      },
    })
  const http = (status: number, body: unknown) => () =>
    Response.json(body, { status })

  it.each([
    [
      "429 insufficient_quota",
      http(429, { error: { code: "insufficient_quota" } }),
      "LIMIT_REACHED",
    ],
    [
      "an out-of-credits code",
      http(403, { errorCode: "INSUFFICIENT_CREDITS" }),
      "LIMIT_REACHED",
    ],
    [
      "an out-of-credits message",
      http(400, { message: "Insufficient credits in this team" }),
      "LIMIT_REACHED",
    ],
    [
      "a failed record about credits",
      failed("INSUFFICIENT_CREDITS"),
      "LIMIT_REACHED",
    ],
    [
      "a rate limit",
      http(429, { error: { code: "rate_limit_exceeded" } }),
      "UPSTREAM",
    ],
    [
      "a bad key",
      http(401, { error: { code: "invalid_api_key" } }),
      "UPSTREAM",
    ],
    [
      "a server error",
      () => new Response("<html>", { status: 502 }),
      "UPSTREAM",
    ],
    ["a failed record", failed("CONTENT_POLICY"), "UPSTREAM"],
    [
      "a model 1min no longer offers",
      http(400, { errorCode: "UNSUPPORTED_MODEL", message: "raw 1min text" }),
      "UPSTREAM",
    ],
    [
      "no connection",
      () => {
        throw new TypeError("connection refused")
      },
      "UPSTREAM",
    ],
  ])("with %s is %s and free", async (_, reply, code) => {
    const test = setup([reply])

    const events = await test.chat(newDrawing())

    expect(events.map((e) => e.event)).toEqual(["meta", "error"])
    expect(events[1].data).toMatchObject({ code })
    expect(JSON.stringify([events, test.logs])).not.toMatch(/raw 1min|key-kid/)
    expect(test.logs.join()).toContain(KID.id)
    expectNoPicture(test)
    expect(test.store.usage).toEqual([])
    // No retry, no download and no title.
    expect(test.upstream.calls).toHaveLength(1)
  })
})

describe("a model 1min does not support", () => {
  it("is named in the log by its error code, so the cause can be found", async () => {
    const test = setup([
      () =>
        Response.json(
          { errorCode: "UNSUPPORTED_MODEL", message: "raw 1min text" },
          { status: 400 }
        ),
    ])

    await test.chat(newDrawing())

    expect(test.logs.join()).toContain(`draw ${IMAGE_MODEL} failed`)
    expect(test.logs.join()).toContain("errorCode=UNSUPPORTED_MODEL")
    expect(test.logs.join()).not.toContain("raw 1min text")
  })
})

describe("a charged drawing that is lost", () => {
  async function lose(...replies: Parameters<typeof setup>[0] & object) {
    const test = setup(replies)
    const events = await test.chat(newDrawing())
    expect(events.map((e) => e.event)).toEqual(["meta", "error"])
    expect(events[1].data).toMatchObject({ code: "UPSTREAM" })
    // The signed address stays out of the event and the log.
    expect(JSON.stringify([events, test.logs])).not.toContain("secret")
    expectNoPicture(test)
    chargedOnce(test)
    return test
  }

  it("by a gateway timeout of the Feature API", async () => {
    await lose(() => new Response("timeout", { status: 524 }))
  })

  it("by a success without an address", async () => {
    await lose(drawn(null))
  })

  it("by a reply that cannot be read", async () => {
    await lose(() => new Response("<html>"))
  })

  it("by an address without TLS", async () => {
    const test = await lose(drawn("http://10.0.0.1/secret"))
    expect(test.upstream.calls).toHaveLength(1)
  })

  it.each([
    ["is expired", () => new Response("secret", { status: 403 })],
    [
      "cannot be reached",
      () => {
        throw new TypeError("secret")
      },
    ],
    ["is not a WebP", download(new TextEncoder().encode("<Error>secret"))],
    ["is too large", () => sse([WEBP, new Uint8Array(MAX_PICTURE_BYTES)])],
  ])("because the file %s", async (_, reply) => {
    await lose(drawn(), reply)
  })

  it("because 1min takes too long", async () => {
    const test = setup([hanging()], { answerTimeoutMs: 20 })

    const events = await test.chat(newDrawing())

    expect(events[1].data).toEqual({
      code: "UPSTREAM",
      message: "The 1min call timed out",
    })
    expectNoPicture(test)
    chargedOnce(test)
  })
})

describe("a client that leaves while 1min is drawing", () => {
  async function leave(...replies: Parameters<typeof setup>[0] & object) {
    const test = setup(replies)
    const response = await test.post(newDrawing())
    const reader = response.body!.getReader()
    const { value } = await reader.read()
    expect(parseEvents(new TextDecoder().decode(value))).toHaveLength(1)
    await new Promise((resolve) => setTimeout(resolve, 10))

    await reader.cancel()
    await test.settled()

    expectNoPicture(test)
    chargedOnce(test)
    expect(test.upstream.calls).toHaveLength(replies.length)
  }

  it("pays the full price and gets no answer", async () => {
    await leave(hanging())
  })

  it("also during the download", async () => {
    await leave(drawn(), hanging())
  })

  it("also when the picture is already there", async () => {
    // The download ignores the abort and finishes after the client has left.
    const late = async () => {
      await new Promise((resolve) => setTimeout(resolve, 40))
      return download()()
    }
    await leave(drawn(), late)
  })

  it("before 1min is called: nothing is spent", async () => {
    const test = setup()
    const response = await test.post(newDrawing(), {
      signal: AbortSignal.abort(),
    })
    await response.body?.cancel().catch(() => {})
    await test.settled()

    expect(test.upstream.calls).toEqual([])
    expect(test.store.usage).toEqual([])
  })
})

describe("a failure to save a drawing", () => {
  async function run(broken: keyof ChatStore) {
    const test = setup([drawn(), download()])
    const thread = test.store.addThread(KID.id)
    const message = test.store.addMessage(thread, "user", prompt)
    test.store.broken.add(broken)

    const events = await test.chat(retryDrawing(thread, message))

    expect(events.at(-1)).toMatchObject({
      event: "error",
      data: { code: "UPSTREAM" },
    })
    expect(events.filter((e) => e.event === "done")).toEqual([])
    return { test, events }
  }

  it.each(["saveImage", "insertMessage"] as const)(
    "by %s leaves no file and no message, but the cost",
    async (method) => {
      const { test } = await run(method)
      expectNoPicture(test)
      chargedOnce(test)
    }
  )

  it("of the cost keeps nothing, so it can be retried", async () => {
    const { test } = await run("insertUsage")
    expectNoPicture(test)
  })

  it("of the quota ends in an error after the picture is sent", async () => {
    const { test, events } = await run("listUsageSince")
    expect(events.map((e) => e.event)).toEqual(["meta", "image", "error"])
    expect(test.store.messages).toHaveLength(2)
    chargedOnce(test)
  })
})
