import { describe, expect, it } from "vitest"
import {
  answer,
  httpFailure,
  KID,
  newMessage,
  retry,
  setup,
  sse,
  textFrame,
} from "./fakes.ts"

function failedExchange(replies: Parameters<typeof setup>[0]) {
  const test = setup(replies)
  const thread = test.store.addThread(KID.id, "Питање о небу и боји")
  test.store.addMessage(thread, "user", "прво питање")
  test.store.addMessage(thread, "assistant", "први одговор")
  const message = test.store.addMessage(thread, "user", "друго питање")
  const cut = test.store.addMessage(thread, "assistant", "пола", "stopped")
  return { ...test, thread, message, cut }
}

const contents = (test: ReturnType<typeof failedExchange>) =>
  test.store.messages.map((m) => m.content)

describe("retry", () => {
  it("answers the saved message and replaces the cut answer", async () => {
    const test = failedExchange([answer("цео одговор")])

    const events = await test.chat(retry(test.thread, test.message))

    expect(events[0].data).toMatchObject({ user_message_id: test.message })
    expect(events.at(-1)?.event).toBe("done")
    expect(contents(test)).toEqual([
      "прво питање",
      "први одговор",
      "друго питање",
      "цео одговор",
    ])
    // The history ends with the retried message, without the old answer.
    expect(
      test.upstream.calls[0].body.messages.slice(1).map((m) => m.content)
    ).toEqual(["прво питање", "први одговор", "друго питање"])
  })

  it("keeps the old answer when the new try gives nothing", async () => {
    const test = failedExchange([httpFailure(500, "server_error")])
    await test.chat(retry(test.thread, test.message))
    expect(contents(test)).toContain("пола")
  })

  it("replaces it with a new partial answer", async () => {
    const test = failedExchange([() => sse([textFrame("друга пола")])])
    await test.chat(retry(test.thread, test.message))
    expect(contents(test).slice(2)).toEqual(["друго питање", "друга пола"])
  })

  it("answers a message that never got an answer", async () => {
    const test = setup([answer()])
    const thread = test.store.addThread(KID.id, "Питање о небу и боји")
    const message = test.store.addMessage(thread, "user", "питање")
    const events = await test.chat(retry(thread, message))
    expect(events.at(-1)?.event).toBe("done")
    expect(test.store.messages).toHaveLength(2)
  })

  it("refuses an answered message, so it is not paid twice", async () => {
    const test = failedExchange([answer()])
    await test.chat(retry(test.thread, test.message))

    const again = await test.post(retry(test.thread, test.message))

    expect(again.status).toBe(400)
    expect(test.upstream.calls).toHaveLength(1)
  })

  it("refuses anything but the last user message", async () => {
    const test = failedExchange([])
    for (const id of [test.store.messages[0].id, test.cut]) {
      const response = await test.post(retry(test.thread, id))
      expect(response.status).toBe(400)
    }
    expect(test.upstream.calls).toEqual([])
  })

  it("works after a failed first message of a new thread", async () => {
    const test = setup([httpFailure(500, "server_error"), answer()])
    const first = await test.chat(newMessage("питање"))
    const meta = first[0].data as {
      thread_id: string
      user_message_id: string
    }

    await test.chat(retry(meta.thread_id, meta.user_message_id))

    expect(test.store.messages.map((m) => m.role)).toEqual([
      "user",
      "assistant",
    ])
  })
})
