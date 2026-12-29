// CORS (docs/api-contract.md §2): only the app and the dev server may read the
// function from a browser.
import { INSTANCE } from "../../functions/_shared/config/instance.ts"
import { describe, expect, it, vi } from "vitest"
import { answer, KID, newMessage, setup, title } from "./fakes.ts"

const APP = `https://${INSTANCE.domain}`
const DEV = "http://localhost:5173"
const FOREIGN = [
  "https://evil.example",
  `http://${INSTANCE.domain}`,
  `${APP}.evil.example`,
  `https://branch-${INSTANCE.worker}.example.workers.dev`,
  "http://localhost:4173",
  "http://127.0.0.1:5173",
  "null",
]

const request = (method: string, headers: Record<string, string> = {}) =>
  new Request("http://localhost/functions/v1/oai-chat", { method, headers })

const preflight = (origin?: string) =>
  setup().handler(
    request("OPTIONS", {
      ...(origin === undefined ? {} : { Origin: origin }),
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "authorization,apikey,content-type",
    })
  )

const allowOrigin = (response: Response) =>
  response.headers.get("Access-Control-Allow-Origin")

describe("preflight", () => {
  it.each([APP, DEV])("allows %s", async (origin) => {
    const response = await preflight(origin)

    expect(response.status).toBe(204)
    expect(Object.fromEntries(response.headers)).toEqual({
      "access-control-allow-origin": origin,
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers":
        "authorization, apikey, content-type, x-client-info",
      "access-control-max-age": "86400",
      vary: "Origin",
    })
  })

  it.each([...FOREIGN, undefined])("refuses %s", async (origin) => {
    const response = await preflight(origin)

    expect(response.status).toBe(403)
    expect(Object.fromEntries(response.headers)).toEqual({ vary: "Origin" })
  })
})

describe("responses", () => {
  const authorized = { Authorization: `Bearer ${KID.id}` }

  it.each([
    ["the quota", "GET", authorized, 200],
    ["a refused token", "GET", {}, 401],
    ["a refused method", "PUT", authorized, 405],
    ["a bad body", "POST", authorized, 400],
  ])(
    "let the app read %s",
    async (_, method, headers: Record<string, string>, status) => {
      for (const [origin, expected] of [
        [APP, APP],
        [FOREIGN[0], null],
      ] as const) {
        const response = await setup().handler(
          request(method, { ...headers, Origin: origin })
        )

        expect(response.status).toBe(status)
        expect(allowOrigin(response)).toBe(expected)
        expect(response.headers.get("Vary")).toBe("Origin")
      }
    }
  )

  it("let the app read a failure to prepare the request", async () => {
    const test = setup()
    test.store.broken.add("getProfile")
    const response = await test.handler(
      request("GET", { ...authorized, Origin: APP })
    )

    expect(response.status).toBe(502)
    expect(allowOrigin(response)).toBe(APP)
  })

  it.each([
    [APP, APP],
    [DEV, DEV],
    [FOREIGN[0], null],
  ])("mark the stream for %s", async (origin, expected) => {
    const test = setup([answer(), title()])
    const response = await test.handler(
      new Request("http://localhost/functions/v1/oai-chat", {
        method: "POST",
        headers: { ...authorized, Origin: origin },
        body: JSON.stringify(newMessage()),
      })
    )

    expect(response.headers.get("Content-Type")).toBe("text/event-stream")
    expect(allowOrigin(response)).toBe(expected)
    expect(await response.text()).toContain("event: done")
    await test.settled()
  })

  it("add no allowed origin to a call that sends none", async () => {
    const response = await setup().handler(request("GET", authorized))

    expect(allowOrigin(response)).toBeNull()
  })
})

it("allows exactly a workers.dev address, none of its previews", async () => {
  vi.resetModules()
  vi.doMock("../../functions/_shared/config/instance.ts", () => ({
    INSTANCE: { domain: "oai.family.workers.dev" },
  }))
  const { withCors } = await import("../../functions/oai-chat/cors.ts")
  const handler = withCors(async () => new Response())
  const status = async (origin: string) =>
    (await handler(request("OPTIONS", { Origin: origin }))).status

  expect(await status("https://oai.family.workers.dev")).toBe(204)
  expect(await status("https://branch-oai.family.workers.dev")).toBe(403)
  expect(await status("https://oai.other.workers.dev")).toBe(403)
  vi.doUnmock("../../functions/_shared/config/instance.ts")
})
