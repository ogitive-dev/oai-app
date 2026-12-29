import { beforeEach } from "vitest"
import { INSTANCE } from "../../functions/_shared/config/instance.ts"
import type { QuotaKind } from "../../functions/_shared/contract/index.ts"
import type { InstanceSettings } from "../../functions/_shared/contract/index.ts"
// In-memory stand-ins for the database, 1min.ai and Claude, shared by the tests.
import type { ChatEvent } from "../../../packages/shared/src/index.ts"
import { POWER_MODEL } from "../../functions/_shared/config/models.ts"
import { createClaudeProvider } from "../../functions/_shared/providers/claude.ts"
import { compatibleProvider } from "../../functions/_shared/providers/instance.ts"
import { createOneminProvider } from "../../functions/_shared/providers/onemin.ts"
import type { AnswerDeps } from "../../functions/oai-chat/answer.ts"
import { createChatHandler } from "../../functions/oai-chat/handler.ts"
import type {
  ChatStore,
  Profile,
  StoredMessage,
  Thread,
  UsageEntry,
  PromptOverride,
} from "../../functions/oai-chat/store.ts"

// Every file that imports the fakes tests an instance that counts 1min credits,
// whatever this one is set to (#95). A test of another mode sets it itself.
beforeEach(() => {
  ;(INSTANCE as { quota: QuotaKind }).quota = "credits"
})

export const NOW = new Date("2026-11-29T12:00:00Z")

export const KID: Profile = {
  id: "33333333-3333-4333-8333-333333333333",
  role: "kid",
  locale: "sr-Cyrl",
  monthlyPlan: 3_780_000,
  monthlyUsdPlan: 20,
  fixedStrength: null,
  active: true,
}
export const ADULT: Profile = {
  ...KID,
  id: "22222222-2222-4222-8222-222222222222",
  role: "adult",
  locale: "tr",
}

export class FakeStore implements ChatStore {
  profiles = new Map([KID, ADULT].map((p) => [p.id, { ...p }]))
  threads: (Thread & { ownerId: string })[] = []
  messages: (StoredMessage & { threadId: string; imagePath?: string })[] = []
  /** The picture bucket, by path. */
  images = new Map<string, Uint8Array>()
  usage: (UsageEntry & { createdAt: string })[] = []
  keys = new Map([
    [KID.id, "key-kid"],
    [ADULT.id, "key-adult"],
  ])
  /** The family's Claude key; null before it is stored (C0). */
  claudeKey: string | null = "key-claude"
  /** Keys of openai-compatible providers, by provider id. */
  providerKeys = new Map<string, string>()
  /** Names of the methods that throw. */
  broken = new Set<keyof ChatStore>()
  private ids = 0

  settings: Pick<
    InstanceSettings,
    "country" | "models" | "accepted_for_minors"
  > = { country: {}, models: {}, accepted_for_minors: ["onemin"] }

  async getSettings() {
    this.check("getSettings")
    return this.settings
  }

  private id() {
    return `00000000-0000-4000-8000-${String(++this.ids).padStart(12, "0")}`
  }

  private check(method: keyof ChatStore) {
    if (this.broken.has(method)) throw new Error(`${method} failed`)
  }

  addThread(ownerId: string, title: string | null = null): string {
    const id = this.id()
    this.threads.push({ id, ownerId, title })
    return id
  }

  addMessage(
    threadId: string,
    role: StoredMessage["role"],
    content: string,
    status: StoredMessage["status"] = "complete"
  ): string {
    const id = this.id()
    this.messages.push({ id, threadId, role, content, status })
    return id
  }

  /** The token of a test user is their profile id. */
  async getUserId(jwt: string) {
    this.check("getUserId")
    return jwt.startsWith("bad") ? null : jwt
  }
  /** The admin's text, by "profile group locale". */
  prompts = new Map<string, PromptOverride>()

  async getPromptOverride(profileId: string, ageGroup: string, locale: string) {
    this.check("getPromptOverride")
    return this.prompts.get(`${profileId} ${ageGroup} ${locale}`) ?? null
  }

  async getProfile(userId: string) {
    this.check("getProfile")
    return this.profiles.get(userId) ?? null
  }
  async getOneminKey(profileId: string) {
    this.check("getOneminKey")
    return this.keys.get(profileId) ?? null
  }
  async getClaudeKey(profileId: string) {
    this.check("getClaudeKey")
    // As oai.get_claude_key: active adults and admins, and a kid without 1min.
    const profile = this.profiles.get(profileId)
    return profile?.active &&
      (profile.role !== "kid" || !this.keys.has(profile.id))
      ? this.claudeKey
      : null
  }
  async getProviderKey(_profileId: string, provider: string) {
    this.check("getProviderKey")
    return this.providerKeys.get(provider) ?? null
  }
  async getThread(threadId: string, ownerId: string) {
    this.check("getThread")
    const thread = this.threads.find(
      (t) => t.id === threadId && t.ownerId === ownerId
    )
    return thread ? { id: thread.id, title: thread.title } : null
  }
  async createThread(ownerId: string) {
    this.check("createThread")
    return this.addThread(ownerId)
  }
  async deleteThread(threadId: string) {
    this.check("deleteThread")
    this.threads = this.threads.filter((t) => t.id !== threadId)
  }
  async listRecentMessages(threadId: string, limit: number) {
    this.check("listRecentMessages")
    return this.messages
      .filter((m) => m.threadId === threadId)
      .slice(-limit)
      .map(({ id, role, content, status }) => ({ id, role, content, status }))
  }
  async insertMessage(message: Parameters<ChatStore["insertMessage"]>[0]) {
    this.check("insertMessage")
    const id = message.id ?? this.id()
    this.messages.push({ ...message, id })
    return id
  }
  async deleteMessages(ids: string[]) {
    this.check("deleteMessages")
    this.messages = this.messages.filter((m) => !ids.includes(m.id))
  }
  async saveImage(path: string, picture: Uint8Array) {
    this.check("saveImage")
    this.images.set(path, picture)
  }
  async deleteImage(path: string) {
    this.check("deleteImage")
    this.images.delete(path)
  }
  async insertUsage(entry: UsageEntry) {
    this.check("insertUsage")
    this.usage.push({ ...entry, createdAt: NOW.toISOString() })
  }
  async listUsageSince(profileId: string, since: string) {
    this.check("listUsageSince")
    return this.usage.filter(
      (u) => u.profileId === profileId && u.createdAt >= since
    )
  }
  async setThreadTitle(threadId: string, title: string) {
    this.check("setThreadTitle")
    const thread = this.threads.find((t) => t.id === threadId)
    if (thread && thread.title === null) thread.title = title
  }
}

// Mock upstream ----------------------------------------------------------------

export const frame = (data: unknown) => `data: ${JSON.stringify(data)}\n\n`
export const textFrame = (content: string) =>
  frame({ choices: [{ index: 0, delta: { content } }], usage: null })
export const usageFrame = (prompt: number, completion: number) =>
  frame({
    choices: [],
    usage: { prompt_tokens: prompt, completion_tokens: completion },
  })
export const DONE = "data: [DONE]\n\n"

/** A complete reply, as measured in Phase 0 (77 in, 87 out = 1348 credits). */
export const answer =
  (text = "Небо је плаво.", tokensIn = 77, tokensOut = 87) =>
  () =>
    sse([textFrame(text), usageFrame(tokensIn, tokensOut), DONE])

export const title = (text = "Зашто је небо плаво") => answer(text, 40, 10)

export const httpFailure = (status: number, code: string) => () =>
  Response.json({ error: { message: "raw 1min text", code } }, { status })

/** Sends the chunks and closes, or stays open until the call is aborted. */
export function sse(
  chunks: (string | Uint8Array)[],
  { open = false, signal }: { open?: boolean; signal?: AbortSignal } = {}
): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(
          typeof chunk === "string" ? new TextEncoder().encode(chunk) : chunk
        )
      }
      if (!open) controller.close()
      signal?.addEventListener("abort", () => {
        controller.error(new DOMException("aborted", "AbortError"))
      })
    },
  })
  return new Response(body)
}

/** A reply that never finishes. */
export const hanging =
  (...chunks: string[]) =>
  (init: RequestInit) =>
    sse(chunks, { open: true, signal: init.signal ?? undefined })

// Claude -----------------------------------------------------------------------

export const CLAUDE_REQUEST_ID = "req_011CTestRequest"

/** One event of the Messages API stream, with its `event:` line. */
export const claudeEvent = (type: string, data: object = {}) =>
  `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`
export const claudeStart = (inputTokens: number, usage: object = {}) =>
  claudeEvent("message_start", {
    message: {
      usage: { input_tokens: inputTokens, output_tokens: 1, ...usage },
    },
  })
export const claudeDelta = (delta: object, index = 1) =>
  claudeEvent("content_block_delta", { index, delta })
export const claudeText = (text: string) =>
  claudeDelta({ type: "text_delta", text })
export const claudeUsage = (
  outputTokens: number,
  stopReason: string | null = "end_turn"
) =>
  claudeEvent("message_delta", {
    delta: { stop_reason: stopReason },
    usage: { output_tokens: outputTokens },
  })
export const CLAUDE_STOP = claudeEvent("message_stop")

export const claudeSse = (
  chunks: (string | Uint8Array)[],
  options?: Parameters<typeof sse>[1]
) => {
  const response = sse(chunks, options)
  response.headers.set("request-id", CLAUDE_REQUEST_ID)
  return response
}

/** A complete reply: thinking first, as the model always does, then the text. */
export const claudeAnswer =
  (text = "Gökyüzü mavidir.", tokensIn = 120, tokensOut = 340) =>
  () =>
    claudeSse([
      claudeStart(tokensIn),
      claudeEvent("content_block_start", {
        index: 0,
        content_block: { type: "thinking", thinking: "" },
      }),
      claudeEvent("ping"),
      claudeDelta({ type: "thinking_delta", thinking: "secret thought" }, 0),
      claudeDelta({ type: "signature_delta", signature: "c2lnbmF0dXJl" }, 0),
      claudeEvent("content_block_stop", { index: 0 }),
      claudeEvent("content_block_start", {
        index: 1,
        content_block: { type: "text", text: "" },
      }),
      claudeText(text),
      claudeEvent("content_block_stop", { index: 1 }),
      claudeUsage(tokensOut),
      CLAUDE_STOP,
    ])

export const claudeFailure =
  (status: number, type: string, details?: object, message = "raw text") =>
  () =>
    Response.json(
      { type: "error", error: { type, message, details } },
      { status, headers: { "request-id": CLAUDE_REQUEST_ID } }
    )

// The Feature API and the download of its picture ------------------------------

export const PICTURE_URL =
  "https://asset.example.test/images/fox.webp?signature=secret"

/** The smallest bytes that pass for a WebP file. */
export const WEBP = new TextEncoder().encode("RIFF\x04\0\0\0WEBPVP8 ")

export const drawn =
  (temporaryUrl: unknown = PICTURE_URL) =>
  () =>
    Response.json({ aiRecord: { status: "SUCCESS", temporaryUrl } })

export const download =
  (bytes: Uint8Array = WEBP) =>
  () =>
    sse([bytes])

export interface UpstreamCall {
  url: string
  headers: Headers
  body: {
    model: string
    messages: { role: string; content: string }[]
    stream: boolean
    stream_options: unknown
    max_completion_tokens: number
  }
}

type Reply = (init: RequestInit) => Response | Promise<Response>

/** Answers the calls in order; a call without a reply fails the test. */
export function mockUpstream(...replies: Reply[]) {
  const calls: UpstreamCall[] = []
  const fetch = async (url: unknown, init: RequestInit = {}) => {
    calls.push({
      url: String(url),
      headers: new Headers(init.headers),
      // A download has no body.
      body: init.body ? JSON.parse(String(init.body)) : undefined!,
    })
    const reply = replies[calls.length - 1]
    if (!reply) throw new Error("unexpected upstream call")
    return reply(init)
  }
  return { calls, fetch: fetch as typeof globalThis.fetch }
}

// The function under test ------------------------------------------------------

export function setup(
  replies: Reply[] = [],
  options: Partial<AnswerDeps> = {}
) {
  const store = new FakeStore()
  const upstream = mockUpstream(...replies)
  const logs: string[] = []
  const work: Promise<unknown>[] = []
  const handler = createChatHandler({
    store,
    provider: createOneminProvider({ fetch: upstream.fetch }),
    claude: createClaudeProvider({
      fetch: upstream.fetch,
      effort: POWER_MODEL.effort,
    }),
    compatible: (id) => compatibleProvider(id, upstream.fetch),
    log: (message) => logs.push(message),
    keepAlive: (promise) => work.push(promise),
    now: () => NOW,
    ...options,
  })

  function post(
    body: unknown,
    { user = KID.id, signal }: { user?: string; signal?: AbortSignal } = {}
  ) {
    return handler(
      new Request("http://localhost/functions/v1/oai-chat", {
        method: "POST",
        headers: { Authorization: `Bearer ${user}` },
        body: typeof body === "string" ? body : JSON.stringify(body),
        signal,
      })
    )
  }

  /** Waits until everything after the response has been saved. */
  const settled = () => Promise.all(work)

  /** Posts, reads the whole stream and returns its events. */
  async function chat(body: unknown, user?: string) {
    const response = await post(body, { user })
    const events = parseEvents(await response.text())
    await settled()
    return events
  }

  return { store, upstream, logs, handler, post, chat, settled }
}

export function parseEvents(wire: string): ChatEvent[] {
  return wire
    .split("\n\n")
    .filter((block) => block.startsWith("event: "))
    .map((block) => {
      const [event, data] = block.split("\n")
      return {
        event: event.slice("event: ".length),
        data: JSON.parse(data.slice("data: ".length)),
      } as ChatEvent
    })
}

export const newMessage = (
  message = "Зашто је небо плаво?",
  thread_id: string | null = null
) => ({ thread_id, mode: "write", strength: "normal", message })

export const newPower = (
  message = "Gökyüzü neden mavi?",
  thread_id: string | null = null
) => ({ ...newMessage(message, thread_id), strength: "power" })

export const newDrawing = (
  message = "лисица чита књигу",
  thread_id: string | null = null
) => ({ ...newMessage(message, thread_id), mode: "draw" })

export const retry = (thread_id: string, retry_message_id: string) => ({
  thread_id,
  mode: "write",
  strength: "normal",
  retry_message_id,
})
