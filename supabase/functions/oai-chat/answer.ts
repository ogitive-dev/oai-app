// The SSE side of oai-chat: streams one answer or draws one picture, saves it
// and what it cost, then names a conversation that has no title
// (docs/api-contract.md §5–9).
import {
  formatSseEvent,
  type ChatEvent,
  type ChatMode,
  type MessageStatus,
  type Quota,
  type StreamErrorCode,
  type Usage,
} from "../_shared/contract/index.ts"
import { INSTANCE } from "../_shared/config/instance.ts"
import {
  answeredInDollars,
  creditsFor,
  IMAGE_CREDITS,
  IMAGE_MODEL,
  type ModelId,
} from "../_shared/config/models.ts"
import {
  ProviderError,
  type ChatMessage,
  type ChatProvider,
  type TextProvider,
} from "../_shared/providers/types.ts"
import { estimatePromptTokens, estimateTokens } from "./prompt.ts"
import type { Route } from "../_shared/routing.ts"
import { computeQuota, computeUsdQuota, noQuota, usageSince } from "./quota.ts"
import type { ChatStore, Profile, Thread } from "./store.ts"
import { titleMessages, toTitle } from "./title.ts"

const MAX_ANSWER_TOKENS = 800
export const MAX_TITLE_TOKENS = 30
/** The server stops a worker at 150 s (D-020); both calls must end before it. */
const ANSWER_TIMEOUT_MS = 110_000
const TITLE_TIMEOUT_MS = 15_000
/** A comment sent while the model is silent, so that a lost client shows up. */
const PING_INTERVAL_MS = 5_000

export interface AnswerDeps {
  store: ChatStore
  /** 1min. */
  provider: ChatProvider
  /** Claude (ADR-005). */
  claude: TextProvider
  /** The writer of an openai-compatible provider of the instance, else null. */
  compatible: (provider: string) => TextProvider | null
  /** Never receives keys, tokens or message text. */
  log: (message: string) => void
  /** Keeps the worker alive until the answer is saved, even if the client left. */
  keepAlive: (work: Promise<unknown>) => void
  now?: () => Date
  answerTimeoutMs?: number
  titleTimeoutMs?: number
  pingIntervalMs?: number
}

/** Who writes a text, and with what. */
export interface TextCall {
  /** For error messages and logs: the provider's label. */
  source: string
  provider: TextProvider
  apiKey: string
  model: string
  maxTokens: number
  /** The 1min credits of a call with these tokens. */
  credits: (usage: Usage) => number
}

export function oneminCall(
  provider: TextProvider,
  apiKey: string,
  model: ModelId,
  maxTokens: number = MAX_ANSWER_TOKENS
): TextCall {
  return {
    source: "1min",
    provider,
    apiKey,
    model,
    maxTokens,
    credits: ({ tokens_in, tokens_out }) =>
      creditsFor(model, tokens_in, tokens_out),
  }
}

/** A provider paid in money, not in 1min credits: Claude and the compatible ones. */
export function usdCall(
  source: string,
  provider: TextProvider,
  apiKey: string,
  {
    model,
    maxTokens = MAX_ANSWER_TOKENS,
  }: { model: string; maxTokens?: number }
): TextCall {
  return {
    source,
    provider,
    apiKey,
    model,
    maxTokens,
    // Paid in dollars: the 1min quota stays untouched (ADR-005 §9).
    credits: () => 0,
  }
}

export function providerLabel(id: string): string {
  const providers: Record<string, { label: string }> = INSTANCE.providers
  return providers[id]?.label ?? id
}

/** The call of a route; null when its provider has no adapter. */
export function textCall(
  { provider, claude, compatible }: AnswerDeps,
  route: Route,
  apiKey: string,
  maxTokens = route.maxTokens
): TextCall | null {
  // The one place that knows which adapter a provider id stands for.
  if (route.provider === "onemin") {
    return oneminCall(provider, apiKey, route.model as ModelId, maxTokens)
  }
  const writer =
    route.provider === "claude" ? claude : compatible(route.provider)
  if (!writer) return null
  return usdCall(providerLabel(route.provider), writer, apiKey, {
    model: route.model,
    maxTokens,
  })
}

/** A saved user message and everything needed to answer it. */
export interface Turn {
  mode: ChatMode
  profile: Profile
  /** The key of the drawing provider; unused when writing. */
  apiKey: string
  thread: Thread
  userMessageId: string
  question: string
  /** Names the conversation; null: the question does. */
  namer: TextCall | null
  /** Earlier cut-short answers of this message. */
  replaced: string[]
  /** Who writes the answer and what it is sent; drawing uses only the question. */
  writer: TextCall
  messages: ChatMessage[]
  /** The same without unanswered questions; absent if there are none. */
  ifRefused?: ChatMessage[]
}

type Send = (event: ChatEvent) => void

/**
 * "Power" is for the roles whose strengths include it (config/instance.ts: adults and admins);
 * oai.get_claude_key checks it too.
 */
export function mayUsePower({ role }: Profile): boolean {
  return "power" in INSTANCE.strengths[role]
}

export async function readQuota(
  { store, now = () => new Date() }: AnswerDeps,
  profile: Profile
): Promise<Quota> {
  const at = now()
  if (INSTANCE.quota === "off") return noQuota(at)
  const rows = await store.listUsageSince(profile.id, usageSince(at))
  if (INSTANCE.quota === "usd") {
    return computeUsdQuota(profile.monthlyUsdPlan, rows, at)
  }
  const usdPlan = mayUsePower(profile) ? profile.monthlyUsdPlan : undefined
  const quota = computeQuota(profile.monthlyPlan, rows, at, usdPlan)
  const models = rows.map((row) => row.model)
  if (!answeredInDollars(profile.role, models)) return quota
  // The plan that will refuse first is the one to show (#94).
  const dollars = computeUsdQuota(profile.monthlyUsdPlan, rows, at)
  return dollars.month_percent > quota.month_percent
    ? { ...quota, ...dollars }
    : quota
}

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache",
}

const REFUSALS = {
  MODEL_NOT_ALLOWED: "This strength is not allowed for this profile",
  LIMIT_REACHED: "The monthly plan is used up",
  MINORS_NOT_ALLOWED: "This provider may not get a child's text",
} as const satisfies Partial<Record<StreamErrorCode, string>>
export type Refusal = keyof typeof REFUSALS

/**
 * Whether the month's plan for a call of this provider is used up. Checked before
 * the call, so the last answer may go over it.
 */
export async function planUsedUp(
  { store, now = () => new Date() }: AnswerDeps,
  profile: Profile,
  provider: string,
  power: boolean
): Promise<boolean> {
  if (INSTANCE.quota === "off") return false
  const usd =
    power ||
    (INSTANCE.providers as Record<string, { quota: string }>)[provider]
      ?.quota === "usd"
  // With a 1min plan, 1min itself says when the credits are gone.
  if (INSTANCE.quota === "credits" && !usd) return false
  const at = now()
  const rows = await store.listUsageSince(profile.id, usageSince(at))
  return computeUsdQuota(profile.monthlyUsdPlan, rows, at).month_percent >= 100
}

/** The reply to a saved message that no model is asked about. */
export function refuseAnswer(
  threadId: string,
  userMessageId: string,
  code: Refusal
): Response {
  const meta: ChatEvent = {
    event: "meta",
    data: {
      thread_id: threadId,
      user_message_id: userMessageId,
      message_id: crypto.randomUUID(),
    },
  }
  const error: ChatEvent = {
    event: "error",
    data: { code, message: REFUSALS[code] },
  }
  return new Response(formatSseEvent(meta) + formatSseEvent(error), {
    headers: SSE_HEADERS,
  })
}

export function streamAnswer(
  deps: AnswerDeps,
  turn: Turn,
  requestSignal: AbortSignal
): Response {
  const encoder = new TextEncoder()
  const upstream = new AbortController()
  let open = true
  // "Stop" and a lost network look the same: the client is gone.
  const clientGone = () => {
    open = false
    upstream.abort("client")
  }

  // Registered before the stream starts, which runs the answer right away.
  requestSignal.addEventListener("abort", clientGone)
  if (requestSignal.aborted) clientGone()

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (text: string) => {
        if (!open) return
        try {
          controller.enqueue(encoder.encode(text))
        } catch {
          clientGone()
        }
      }
      const ping = setInterval(
        () => write(": ping\n\n"),
        deps.pingIntervalMs ?? PING_INTERVAL_MS
      )
      deps.keepAlive(
        answer(deps, turn, upstream, (event) => write(formatSseEvent(event)))
          .catch((error) => deps.log(`answer failed: ${String(error)}`))
          .finally(() => {
            clearInterval(ping)
            requestSignal.removeEventListener("abort", clientGone)
            open = false
            try {
              controller.close()
            } catch {
              // The client has already cancelled the stream.
            }
          })
      )
    },
    cancel: clientGone,
  })

  return new Response(body, { headers: SSE_HEADERS })
}

async function answer(
  deps: AnswerDeps,
  turn: Turn,
  upstream: AbortController,
  send: Send
): Promise<void> {
  const { store, log } = deps
  const { profile, thread, writer } = turn
  const messageId = crypto.randomUUID()
  send({
    event: "meta",
    data: {
      thread_id: thread.id,
      user_message_id: turn.userMessageId,
      message_id: messageId,
    },
  })
  // The client left before any model was asked: nothing was spent.
  if (upstream.signal.aborted) return
  if (turn.mode === "draw") {
    return drawPicture(deps, turn, messageId, upstream, send)
  }

  const startedAt = Date.now()
  const limit = deps.answerTimeoutMs ?? ANSWER_TIMEOUT_MS
  const ask = (messages: ChatMessage[]) =>
    complete(writer, {
      messages,
      // One limit for both attempts.
      timeoutMs: limit - (Date.now() - startedAt),
      abort: upstream,
      onText: (text) => send({ event: "delta", data: { text } }),
    })
  let call = await ask(turn.messages)
  // Once more without the unanswered questions; the new one goes as it was.
  if (
    turn.ifRefused &&
    call.failure?.refused &&
    !call.text &&
    !upstream.signal.aborted
  ) {
    log(`profile ${profile.id}: refused, asking again without unanswered ones`)
    call = await ask(turn.ifRefused)
  }
  const hasText = call.text.trim() !== ""
  const succeeded = call.completed && hasText
  const stopped = !call.completed && call.abortReason === "client"
  if (!succeeded && !stopped) {
    const why = call.failure
      ? describe(call.failure)
      : `empty answer, ${call.spent?.tokens_out ?? 0} output tokens`
    logFailure(deps, turn, writer.model, startedAt, why)
  }

  // Usage and message are saved independently: losing one must not lose both.
  let saved = true
  const attempt = async (write: Promise<unknown>) => {
    try {
      await write
      return true
    } catch (error) {
      log(String(error))
      saved = false
      return false
    }
  }
  if (call.spent) {
    await attempt(saveTextUsage(store, profile, messageId, writer, call.spent))
  }
  if (hasText) {
    // An answer whose cost was not saved stays retryable.
    const status: MessageStatus = !saved
      ? "error"
      : succeeded
        ? "complete"
        : stopped
          ? "stopped"
          : "error"
    const kept = await attempt(
      store.insertMessage({
        id: messageId,
        threadId: thread.id,
        role: "assistant",
        content: call.text,
        status,
      })
    )
    if (kept) await deleteReplaced(deps, turn)
  }

  if (!saved) return sendError(send, "The answer could not be saved")
  if (!succeeded) {
    return sendError(
      send,
      call.failure?.message ?? "The answer is empty",
      call.failure?.refused ? "CONTENT_REFUSED" : call.failure?.code
    )
  }
  await finish(deps, turn, call.spent!, call.text, send)
}

/**
 * One picture, without persona or history. An answer row is written only for a
 * picture that is stored; what 1min charged is written whatever happens after.
 */
async function drawPicture(
  deps: AnswerDeps,
  turn: Turn,
  messageId: string,
  upstream: AbortController,
  send: Send
): Promise<void> {
  const { store, provider, log } = deps
  const { profile, thread } = turn
  const timer = setTimeout(
    () => upstream.abort("timeout"),
    deps.answerTimeoutMs ?? ANSWER_TIMEOUT_MS
  )
  const startedAt = Date.now()
  let picture: Uint8Array | null = null
  let failure: ProviderError | null = null
  try {
    picture = await provider.draw({
      apiKey: turn.apiKey,
      model: IMAGE_MODEL,
      prompt: turn.question,
      signal: upstream.signal,
    })
  } catch (error) {
    failure = asProviderError(error)
  } finally {
    clearTimeout(timer)
  }
  const abortReason: unknown = upstream.signal.reason
  if (abortReason === "timeout" && failure) failure = timedOut("1min")
  if (failure) {
    logFailure(deps, turn, IMAGE_MODEL, startedAt, describe(failure))
  }

  // A call we cut off is charged in full, like one that produced a picture.
  if (picture || failure?.billed || upstream.signal.aborted) {
    try {
      await store.insertUsage({
        profileId: profile.id,
        messageId,
        model: IMAGE_MODEL,
        tokensIn: 0,
        tokensOut: 0,
        credits: IMAGE_CREDITS,
      })
    } catch (error) {
      log(String(error))
      // Nothing else is kept, so the message stays retryable.
      return sendError(send, "The picture could not be saved")
    }
  }
  if (!picture) return sendError(send, failure!.message, failure!.code)
  // The client left while 1min was drawing: no answer, it can be retried.
  if (abortReason === "client") return

  const path = `${profile.id}/${thread.id}/${messageId}.webp`
  try {
    await store.saveImage(path, picture)
    try {
      await store.insertMessage({
        id: messageId,
        threadId: thread.id,
        role: "assistant",
        content: "",
        status: "complete",
        imagePath: path,
      })
    } catch (error) {
      // No message points at the file.
      await store.deleteImage(path).catch((cause) => log(String(cause)))
      throw error
    }
  } catch (error) {
    log(String(error))
    return sendError(send, "The picture could not be saved")
  }
  await deleteReplaced(deps, turn)

  send({ event: "image", data: { path } })
  await finish(deps, turn, { tokens_in: 0, tokens_out: 0 }, "", send)
}

function sendError(
  send: Send,
  message: string,
  code: StreamErrorCode = "UPSTREAM"
): void {
  send({ event: "error", data: { code, message } })
}

/** Once a new answer is saved; a failure here only leaves the old one behind. */
async function deleteReplaced(
  { store, log }: AnswerDeps,
  { replaced }: Turn
): Promise<void> {
  if (replaced.length === 0) return
  await store.deleteMessages(replaced).catch((error) => log(String(error)))
}

/** `done`, once the answer and its usage are saved, and then the title. */
async function finish(
  deps: AnswerDeps,
  turn: Turn,
  usage: Usage,
  reply: string,
  send: Send
): Promise<void> {
  try {
    const quota = await readQuota(deps, turn.profile)
    send({ event: "done", data: { usage, quota } })
  } catch (error) {
    deps.log(String(error))
    return sendError(send, "The quota could not be read")
  }

  if (turn.thread.title === null) {
    await nameThread(deps, turn, reply)
  }
}

/**
 * Runs after `done` and before the connection closes. It never reports a
 * failure: if the call fails, the title stays empty and the next answer tries
 * again. A reply without a single word gives way to the start of the question.
 */
async function nameThread(
  deps: AnswerDeps,
  turn: Turn,
  reply: string
): Promise<void> {
  const { store, log } = deps
  const { namer } = turn
  // Nobody may be asked: the question itself names the conversation.
  if (!namer) {
    log("title from the question: no provider may name it")
    const title = toTitle(turn.question.replace(/\s+/g, " "))
    if (title) {
      await store
        .setThreadTitle(turn.thread.id, title)
        .catch((error) => log(String(error)))
    }
    return
  }
  const call = await complete(namer, {
    messages: titleMessages(turn.profile.locale, turn.question, reply),
    timeoutMs: deps.titleTimeoutMs ?? TITLE_TIMEOUT_MS,
    // Its own: the client may close the connection once it has `done`.
    abort: new AbortController(),
  })
  try {
    if (call.spent) {
      await saveTextUsage(store, turn.profile, null, namer, call.spent)
    }
    if (!call.completed) {
      log(`no title: ${describe(call.failure!)}`)
      return
    }
    let title = toTitle(call.text)
    if (!title) {
      // Never the text itself: the log holds no word of a child.
      log("title from the question: the reply has no words")
      title = toTitle(turn.question.replace(/\s+/g, " "))
    }
    if (title) await store.setThreadTitle(turn.thread.id, title)
  } catch (error) {
    log(String(error))
  }
}

interface Completion {
  text: string
  /** The whole reply arrived. */
  completed: boolean
  /** The provider's count, or an estimate for a cut call; null if free. */
  spent: Usage | null
  failure: ProviderError | null
  abortReason: unknown
}

/** One provider call that never throws. */
async function complete(
  { source, provider, apiKey, model, maxTokens }: TextCall,
  options: {
    messages: ChatMessage[]
    timeoutMs: number
    abort: AbortController
    onText?: (text: string) => void
  }
): Promise<Completion> {
  const { messages, abort } = options
  const timer = setTimeout(() => abort.abort("timeout"), options.timeoutMs)
  let text = ""
  let usage: Usage | null = null
  let completed = false
  let failure: ProviderError | null = null
  try {
    const chunks = provider.stream({
      apiKey,
      model,
      messages,
      maxTokens,
      signal: abort.signal,
    })
    for await (const chunk of chunks) {
      if (chunk.type === "usage") {
        usage = { tokens_in: chunk.tokensIn, tokens_out: chunk.tokensOut }
      } else {
        text += chunk.text
        options.onText?.(chunk.text)
      }
    }
    completed = true
  } catch (error) {
    failure = asProviderError(error)
  } finally {
    clearTimeout(timer)
  }
  const abortReason: unknown = abort.signal.reason
  if (abortReason === "timeout" && failure) failure = timedOut(source)
  // An error the provider answered with before any text is free. A call we cut
  // off, or one that produced something, is not.
  const billed =
    completed || usage !== null || text !== "" || abort.signal.aborted
  const spent = billed
    ? (usage ?? {
        tokens_in: estimatePromptTokens(messages),
        tokens_out: estimateTokens(text),
      })
    : null
  return { text, completed, spent, failure, abortReason }
}

function asProviderError(error: unknown): ProviderError {
  return error instanceof ProviderError
    ? error
    : new ProviderError("UPSTREAM", "The provider call failed", {
        // A bug of ours: its name says where to look.
        detail: error instanceof Error ? error.name : "",
      })
}

/** One line per failed answer; no key and no text of the question. */
function logFailure(
  { log }: AnswerDeps,
  { profile, mode }: Turn,
  model: string,
  startedAt: number,
  why: string
): void {
  const ms = Date.now() - startedAt
  log(`profile ${profile.id}: ${mode} ${model} failed after ${ms} ms: ${why}`)
}

function describe({ code, message, detail }: ProviderError): string {
  return `${code}: ${message}${detail ? ` [${detail}]` : ""}`
}

function timedOut(source: string): ProviderError {
  return new ProviderError("UPSTREAM", `The ${source} call timed out`)
}

function saveTextUsage(
  store: ChatStore,
  profile: Profile,
  messageId: string | null,
  { model, credits }: TextCall,
  usage: Usage
): Promise<void> {
  return store.insertUsage({
    profileId: profile.id,
    messageId,
    model,
    tokensIn: usage.tokens_in,
    tokensOut: usage.tokens_out,
    credits: credits(usage),
  })
}
