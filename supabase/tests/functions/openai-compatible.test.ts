// The generic openai-compatible adapter (V4-02) against mocks of OpenRouter, OpenAI and
// Gemini, and oai-chat routing to such a provider through config alone. The reply shapes
// come from the providers' documentation, not from real calls.
import { afterEach, describe, expect, it } from "vitest"
import { INSTANCE } from "../../../config/instance.ts"
import { compatibleProvider } from "../../functions/_shared/providers/instance.ts"
import { createOpenAICompatibleProvider } from "../../functions/_shared/providers/openai-compatible.ts"
import type { CompletionChunk } from "../../functions/_shared/providers/types.ts"
import {
  ADULT,
  answer,
  DONE,
  frame,
  mockUpstream,
  newMessage,
  setup,
  sse,
  textFrame,
  title,
  usageFrame,
} from "./fakes.ts"

const KEY = "sk-test-secret"

const providers = {
  OpenRouter: {
    baseUrl: INSTANCE.providers.openrouter.baseUrl,
    maxTokensField: INSTANCE.providers.openrouter.maxTokensField,
  },
  OpenAI: {
    baseUrl: INSTANCE.providers.openai.baseUrl,
    maxTokensField: INSTANCE.providers.openai.maxTokensField,
  },
  // Not in the catalog: a provider is only these two settings.
  Gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    maxTokensField: "max_tokens",
  },
} as const
type Name = keyof typeof providers

async function run(name: Name, reply: () => Response) {
  const upstream = mockUpstream(reply)
  const provider = createOpenAICompatibleProvider({
    label: name,
    ...providers[name],
    fetch: upstream.fetch,
  })
  const chunks: CompletionChunk[] = []
  let error: unknown = null
  try {
    for await (const chunk of provider.stream({
      apiKey: KEY,
      model: "some/model",
      messages: [{ role: "user", content: "secret question" }],
      maxTokens: 800,
      signal: new AbortController().signal,
    })) {
      chunks.push(chunk)
    }
  } catch (caught) {
    error = caught
  }
  return { chunks, error, call: upstream.calls[0] }
}

const usage = { prompt_tokens: 12, completion_tokens: 34 }

/** How each provider ends a good stream. */
const streams: Record<Name, string[]> = {
  // Comment keep-alives, and usage on a chunk that still has a choice.
  OpenRouter: [
    ": OPENROUTER PROCESSING\n\n",
    textFrame("Hi"),
    frame({
      choices: [{ delta: { content: "" }, finish_reason: "stop" }],
      usage,
    }),
    DONE,
  ],
  OpenAI: [textFrame("Hi"), usageFrame(12, 34), DONE],
  // Usage together with the last piece of text.
  Gemini: [frame({ choices: [{ delta: { content: "Hi" } }], usage }), DONE],
}

const json = (status: number, body: unknown) => () =>
  Response.json(body, { status })
const raw = "raw provider text"

type Code = "UPSTREAM" | "LIMIT_REACHED" | "MODEL_NOT_ALLOWED"

const failures: Record<Name, [string, () => Response, Code][]> = {
  OpenRouter: [
    [
      "a bad key",
      json(401, {
        error: {
          code: 401,
          message: raw,
          metadata: { error_type: "authentication" },
        },
      }),
      "UPSTREAM",
    ],
    [
      "a rate limit",
      json(429, {
        error: {
          code: 429,
          message: raw,
          metadata: { error_type: "rate_limit_exceeded" },
        },
      }),
      "UPSTREAM",
    ],
    [
      "no credits",
      json(402, {
        error: {
          code: 402,
          message: raw,
          metadata: { error_type: "payment_required" },
        },
      }),
      "LIMIT_REACHED",
    ],
    [
      "a spend cap",
      json(403, {
        error: {
          code: 403,
          message: raw,
          metadata: { limit_source: "openrouter_key_limit" },
        },
      }),
      "LIMIT_REACHED",
    ],
    [
      "an unknown model",
      json(404, {
        error: {
          code: 404,
          message: raw,
          metadata: { error_type: "not_found" },
        },
      }),
      "MODEL_NOT_ALLOWED",
    ],
  ],
  OpenAI: [
    [
      "a bad key",
      json(401, { error: { code: "invalid_api_key", message: raw } }),
      "UPSTREAM",
    ],
    [
      "a rate limit",
      json(429, { error: { code: "rate_limit_exceeded", message: raw } }),
      "UPSTREAM",
    ],
    [
      "no quota",
      json(429, { error: { type: "insufficient_quota", message: raw } }),
      "LIMIT_REACHED",
    ],
    [
      "a spend limit",
      json(429, {
        error: { code: "project_spend_limit_exceeded", message: raw },
      }),
      "LIMIT_REACHED",
    ],
    [
      "an unknown model",
      json(404, { error: { code: "model_not_found", message: raw } }),
      "MODEL_NOT_ALLOWED",
    ],
  ],
  Gemini: [
    [
      "a bad key",
      json(401, { error: { code: "authentication", message: raw } }),
      "UPSTREAM",
    ],
    [
      "a rate limit, wrapped in an array",
      json(429, [
        { error: { code: 429, status: "RESOURCE_EXHAUSTED", message: raw } },
      ]),
      "UPSTREAM",
    ],
    [
      "an empty balance",
      json(402, { error: { code: "payment_required", message: raw } }),
      "LIMIT_REACHED",
    ],
    [
      "the daily quota",
      json(429, { error: { code: "quota_exceeded", message: raw } }),
      "LIMIT_REACHED",
    ],
    [
      "an unknown model",
      json(404, { error: { code: "model_not_found", message: raw } }),
      "MODEL_NOT_ALLOWED",
    ],
  ],
}

describe.each(Object.keys(providers) as Name[])("%s", (name) => {
  it("streams the text and the usage", async () => {
    const { chunks, error, call } = await run(name, () => sse(streams[name]))

    expect(error).toBeNull()
    expect(chunks).toEqual([
      { type: "text", text: "Hi" },
      { type: "usage", tokensIn: 12, tokensOut: 34 },
    ])
    const { baseUrl, maxTokensField } = providers[name]
    expect(call.url).toBe(`${baseUrl}/chat/completions`)
    expect(call.headers.get("Authorization")).toBe(`Bearer ${KEY}`)
    expect(call.body).toMatchObject({
      model: "some/model",
      stream: true,
      stream_options: { include_usage: true },
      [maxTokensField]: 800,
    })
  })

  it.each(failures[name])("maps %s", async (_, reply, code) => {
    const { error } = await run(name, reply)

    expect(error).toMatchObject({ code })
    expect(String((error as Error).message)).toContain(`${name} answered HTTP`)
    expect(JSON.stringify(error) + String(error)).not.toMatch(
      /raw provider|sk-test|secret question/
    )
  })

  it.each([
    ["is cut before [DONE]", [textFrame("Hi")], "UPSTREAM"],
    [
      "carries an error",
      [textFrame("Hi"), frame({ error: { code: 502, message: raw } })],
      "UPSTREAM",
    ],
    [
      "runs out of money",
      [textFrame("Hi"), frame({ error: { code: 402, message: raw } })],
      "LIMIT_REACHED",
    ],
    ["is unreadable", [textFrame("Hi"), "data: {nonsense\n\n"], "UPSTREAM"],
  ])("fails when the stream %s", async (_, chunks, code) => {
    const result = await run(name, () => sse(chunks))

    expect(result.chunks).toEqual([{ type: "text", text: "Hi" }])
    expect(result.error).toMatchObject({ code })
    expect(String(result.error)).not.toContain(raw)
  })

  it("fails cleanly without a connection", async () => {
    const { error } = await run(name, () => {
      throw new TypeError(`no route to https://x.test with ${KEY}`)
    })

    expect(error).toMatchObject({ code: "UPSTREAM" })
    expect(JSON.stringify(error)).not.toContain(KEY)
  })
})

describe("a strength routed to a compatible provider by config", () => {
  const routes = INSTANCE.strengths.adult as unknown as Record<string, object>
  const before = routes.normal
  const route = () => {
    routes.normal = { provider: "openrouter", model: "some/model" }
  }
  afterEach(() => {
    routes.normal = before
  })

  it("is written by it, with its key and without 1min credits", async () => {
    route()
    const test = setup([answer("Merhaba", 12, 34), title()])
    test.store.providerKeys.set("openrouter", KEY)

    const events = await test.chat(newMessage(), ADULT.id)

    expect(events.at(-1)?.event).toBe("done")
    expect(test.upstream.calls[0].url).toBe(
      "https://openrouter.ai/api/v1/chat/completions"
    )
    expect(test.upstream.calls[0].headers.get("Authorization")).toBe(
      `Bearer ${KEY}`
    )
    expect(test.store.usage[0]).toMatchObject({
      model: "some/model",
      tokensIn: 12,
      tokensOut: 34,
      credits: 0,
    })
  })

  it("is refused before anything is saved while there is no key", async () => {
    route()
    const test = setup()
    // No fallback either (#92).
    test.store.claudeKey = null

    const response = await test.post(newMessage(), { user: ADULT.id })

    expect(response.status).toBe(502)
    expect(test.logs.join()).toContain("has no OpenRouter or Claude key")
    expect(test.store.messages).toEqual([])
    expect(test.upstream.calls).toEqual([])
  })

  it("has no adapter for 1min, Claude or an unknown id", () => {
    expect(compatibleProvider("onemin")).toBeNull()
    expect(compatibleProvider("claude")).toBeNull()
    expect(compatibleProvider("nobody")).toBeNull()
  })
})
