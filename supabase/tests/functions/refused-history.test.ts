// A question the provider's filter refuses must not fail the ones after it (#87).
import { describe, expect, it } from "vitest"
import {
  answer,
  httpFailure,
  newMessage,
  retry,
  setup,
  title,
} from "./fakes.ts"

const BAD = "одбијено питање"
const GOOD = "Зашто је небо плаво?"

const refused = httpFailure(400, "content_policy_violation")

type Setup = ReturnType<typeof setup>

/** The user's words in each call to the provider. */
const sent = (test: Setup) =>
  test.upstream.calls.map((call) =>
    (call.body.messages as { role: string; content: string }[])
      .filter((m) => m.role === "user")
      .map((m) => m.content)
  )

/** A conversation whose first question was refused. */
async function afterRefusal(
  replies: Parameters<typeof setup>[0],
  options = {}
) {
  const test = setup([refused, ...replies!], options)
  const events = await test.chat(newMessage(BAD))
  expect(events.map((e) => e.event)).toEqual(["meta", "error"])
  expect(events[1].data).toMatchObject({ code: "CONTENT_REFUSED" })
  // Nothing earlier to leave out: asked once.
  expect(test.upstream.calls).toHaveLength(1)
  return { test, thread: test.store.threads[0] }
}

describe("a question after a refused one", () => {
  it("is asked again without it, as written, and billed once", async () => {
    const { test, thread } = await afterRefusal([refused, answer(), title()])

    const events = await test.chat(newMessage(GOOD, thread.id))

    expect(events.map((e) => e.event)).toEqual(["meta", "delta", "done"])
    expect(sent(test).slice(1, 3)).toEqual([[BAD, GOOD], [GOOD]])
    // The refused message stays, for the conversation and the parents.
    expect(test.store.messages.map((m) => m.content)).toContain(BAD)
    // One row for the answer, one for the title.
    expect(test.store.usage.filter((u) => u.messageId)).toHaveLength(1)
    expect(test.store.usage).toHaveLength(2)
    // The title is named from the question that was answered.
    expect(JSON.stringify(test.upstream.calls[3].body)).not.toContain(BAD)
    expect(test.logs.join()).not.toContain(BAD)
    expect(test.logs.join()).not.toContain(GOOD)
  })

  it("is CONTENT_REFUSED when the second attempt is refused too", async () => {
    const { test, thread } = await afterRefusal([refused, refused])

    const events = await test.chat(newMessage(GOOD, thread.id))

    expect(events[1].data).toMatchObject({ code: "CONTENT_REFUSED" })
    expect(test.upstream.calls).toHaveLength(3)
    expect(test.store.usage).toEqual([])
  })

  it("keeps the history when the first attempt is answered", async () => {
    const { test, thread } = await afterRefusal([answer(), title()])

    await test.chat(newMessage(GOOD, thread.id))

    expect(sent(test)[1]).toEqual([BAD, GOOD])
    expect(test.upstream.calls).toHaveLength(3)
  })

  it("does not ask again after another error", async () => {
    const { test, thread } = await afterRefusal([
      httpFailure(500, "server_error"),
    ])

    const events = await test.chat(newMessage(GOOD, thread.id))

    expect(events[1].data).toMatchObject({ code: "UPSTREAM" })
    expect(test.upstream.calls).toHaveLength(2)
  })

  it("is asked again on a retry too", async () => {
    const { test, thread } = await afterRefusal([
      httpFailure(500, "server_error"),
      refused,
      answer(),
      title(),
    ])
    const failed = await test.chat(newMessage(GOOD, thread.id))
    const meta = failed[0].data as { user_message_id: string }

    const events = await test.chat(retry(thread.id, meta.user_message_id))

    expect(events.at(-1)!.event).toBe("done")
    expect(sent(test)[3]).toEqual([GOOD])
  })

  it("stops with the client during the second attempt", async () => {
    const stop = new AbortController()
    const { test, thread } = await afterRefusal([
      refused,
      (init) => {
        stop.abort()
        expect(init.signal!.aborted).toBe(true)
        throw new DOMException("aborted", "AbortError")
      },
    ])

    const response = await test.post(newMessage(GOOD, thread.id), {
      signal: stop.signal,
    })
    await response.text()
    await test.settled()

    expect(test.upstream.calls).toHaveLength(3)
    // A call we cut off is charged, by estimate, once.
    expect(test.store.usage).toHaveLength(1)
  })

  it("has one time limit for both attempts", async () => {
    const slow = (ms: number, reply: () => Response) => async () => {
      await new Promise((resolve) => setTimeout(resolve, ms))
      return reply()
    }
    const { test, thread } = await afterRefusal(
      [
        slow(60, refused),
        (init) =>
          new Promise((_, reject) =>
            init.signal!.addEventListener("abort", () => reject(new Error("x")))
          ),
      ],
      { answerTimeoutMs: 100 }
    )
    const started = Date.now()

    const events = await test.chat(newMessage(GOOD, thread.id))

    expect(events[1].data).toMatchObject({ code: "UPSTREAM" })
    expect(Date.now() - started).toBeLessThan(150)
  })
})
