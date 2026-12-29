// HTTP errors: nothing is saved and nothing is asked of 1min.
import { describe, expect, it } from "vitest"
import { ADULT, answer, KID, newMessage, retry, setup, title } from "./fakes.ts"

type Setup = ReturnType<typeof setup>

async function expectRefused(
  test: Setup,
  response: Response,
  status: number,
  code: string
) {
  expect(response.status).toBe(status)
  const body = await response.json()
  expect(body).toEqual({ code, message: expect.any(String) })
  expect(test.upstream.calls).toEqual([])
  expect(test.store.usage).toEqual([])
}

const request = (init: RequestInit) =>
  new Request("http://localhost/functions/v1/oai-chat", init)

describe("access", () => {
  it.each([
    ["no header", {}],
    ["another scheme", { Authorization: `Basic ${KID.id}` }],
    ["a token Auth rejects", { Authorization: "Bearer bad-token" }],
  ])("answers 401 with %s", async (_, headers: Record<string, string>) => {
    const test = setup()
    for (const method of ["GET", "POST"]) {
      const response = await test.handler(request({ method, headers }))
      await expectRefused(test, response, 401, "UNAUTHORIZED")
    }
    expect(test.store.threads).toEqual([])
  })

  it("answers 403 without a profile", async () => {
    const test = setup()
    const response = await test.post(newMessage(), {
      user: "99999999-9999-4999-8999-999999999999",
    })
    await expectRefused(test, response, 403, "NO_ACCESS")
  })

  it("answers 403 for a deactivated profile", async () => {
    const test = setup()
    test.store.profiles.set(KID.id, { ...KID, active: false })
    const response = await test.post(newMessage())
    await expectRefused(test, response, 403, "NO_ACCESS")
    expect(test.store.threads).toEqual([])
  })

  it("checks the token before the body", async () => {
    const test = setup()
    const response = await test.post("not json", { user: "bad" })
    await expectRefused(test, response, 401, "UNAUTHORIZED")
  })

  it.each(["PUT", "DELETE"])("answers 405 to %s", async (method) => {
    const test = setup()
    const response = await test.handler(request({ method }))
    await expectRefused(test, response, 405, "BAD_REQUEST")
  })
})

describe("GET", () => {
  it("returns the quota and spends nothing", async () => {
    const test = setup()
    const response = await test.handler(
      request({ headers: { Authorization: `Bearer ${KID.id}` } })
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      offer: {
        strengths: ["fast", "normal", "smart"],
        draw: true,
        quota: "credits",
      },
      quota: {
        day_percent: 0,
        day_over: false,
        month_percent: 0,
        month_warning: null,
        renews_on: "2026-12-01",
      },
    })
    expect(test.upstream.calls).toEqual([])
  })
})

describe("the request body", () => {
  const id = "11111111-0000-4000-8000-000000000001"
  const base = { thread_id: null, mode: "write", strength: "normal" }

  it.each<[string, unknown]>([
    ["is not JSON", "{"],
    ["is not an object", "5"],
    ["has no message", base],
    ["has an empty message", { ...base, message: "  \n " }],
    ["has a message that is too long", { ...base, message: "a".repeat(4001) }],
    ["has a message that is no text", { ...base, message: 5 }],
    ["has an unknown mode", { ...base, mode: "voice", message: "x" }],
    ["has an unknown strength", { ...base, strength: "max", message: "x" }],
    ["has no thread_id", { mode: "write", strength: "fast", message: "x" }],
    ["has a bad thread_id", { ...base, thread_id: "1", message: "x" }],
    [
      "has both message and retry",
      { ...base, thread_id: id, message: "x", retry_message_id: id },
    ],
    ["retries without a thread", { ...base, retry_message_id: id }],
  ])("is refused when it %s", async (_, body) => {
    const test = setup()
    await expectRefused(test, await test.post(body), 400, "BAD_REQUEST")
    expect(test.store.threads).toEqual([])
  })

  it("accepts a message of exactly 4000 characters after trimming", async () => {
    const test = setup([answer(), title()])
    const events = await test.chat(newMessage(` ${"a".repeat(4000)} `))
    expect(events.at(-1)?.event).toBe("done")
  })

  it.each([
    ["an unknown thread", "11111111-0000-4000-8000-000000000009"],
    ["someone else's thread", null],
  ])("is refused for %s", async (_, unknown) => {
    const test = setup()
    const foreign = test.store.addThread(ADULT.id)
    const response = await test.post(newMessage("x", unknown ?? foreign))
    await expectRefused(test, response, 400, "BAD_REQUEST")
    expect(test.store.messages).toEqual([])
  })
})

describe("a failure before the message is saved", () => {
  it.each([
    "getUserId",
    "getProfile",
    "getThread",
    "listRecentMessages",
    "getOneminKey",
    "createThread",
    "insertMessage",
  ] as const)("answers 502 when %s fails", async (method) => {
    const test = setup()
    const thread = ["getThread", "listRecentMessages"].includes(method)
      ? test.store.addThread(KID.id)
      : null
    test.store.broken.add(method)

    const response = await test.post(newMessage("x", thread))

    await expectRefused(test, response, 502, "UPSTREAM")
    expect(test.store.messages).toEqual([])
    // A new thread without its message is removed again.
    expect(test.store.threads).toHaveLength(thread ? 1 : 0)
    expect(test.logs.join()).toContain(method)
  })

  it("answers 502 when the member has no key", async () => {
    const test = setup()
    test.store.keys.clear()
    test.store.claudeKey = null
    const response = await test.post(newMessage())
    await expectRefused(test, response, 502, "UPSTREAM")
    expect(test.store.threads).toEqual([])
  })

  it("keeps an existing thread when saving the message fails", async () => {
    const test = setup()
    const thread = test.store.addThread(KID.id)
    test.store.broken.add("insertMessage")
    await test.post(newMessage("x", thread))
    expect(test.store.threads).toHaveLength(1)
  })

  it("answers 502 when the quota cannot be read", async () => {
    const test = setup()
    test.store.broken.add("listUsageSince")
    const response = await test.handler(
      request({ headers: { Authorization: `Bearer ${KID.id}` } })
    )
    await expectRefused(test, response, 502, "UPSTREAM")
  })

  it("refuses a retry of someone else's thread", async () => {
    const test = setup()
    const thread = test.store.addThread(ADULT.id)
    const message = test.store.addMessage(thread, "user", "x")
    const response = await test.post(retry(thread, message))
    await expectRefused(test, response, 400, "BAD_REQUEST")
  })
})
