// Any provider with an OpenAI-compatible chat completions API: base URL, key and
// model. Writing only; a new provider is an entry in config/instance.ts. 1min uses
// it for its text and keeps its own error codes (onemin.ts).
import { INSTANCE } from "../config/instance.ts"
import {
  ProviderError,
  type CompletionChunk,
  type TextProvider,
} from "./types.ts"

/** Sent to every provider; 1min's Cloudflare blocks default user agents. */
export const USER_AGENT = `${INSTANCE.name}/0.1 (+https://${INSTANCE.domain})`

/** What a provider's error means: its machine word and the code the client gets. */
export interface ErrorKind {
  word: string | null
  code: "UPSTREAM" | "LIMIT_REACHED" | "MODEL_NOT_ALLOWED"
}

/** `status` is null for an error sent inside a stream that began with 200. */
export type Classify = (status: number | null, error: unknown) => ErrorKind

export interface CompatibleOptions {
  /** For error messages and logs. */
  label: string
  /** Without "/chat/completions". */
  baseUrl: string
  /** Providers disagree on the name of the output limit. */
  maxTokensField?: "max_tokens" | "max_completion_tokens"
  classify?: Classify
  /** reasoning_effort by model; other models are not sent the field. */
  reasoningEffort?: Partial<Record<string, string>>
  fetch?: typeof fetch
}

export function createOpenAICompatibleProvider({
  label: name,
  baseUrl,
  maxTokensField = "max_tokens",
  classify = classifyError,
  reasoningEffort = {},
  fetch: customFetch,
}: CompatibleOptions): TextProvider {
  const url = `${baseUrl}/chat/completions`
  const send = customFetch ?? fetch
  const userAgent = USER_AGENT

  return {
    async *stream({ apiKey, model, messages, maxTokens, signal }) {
      let response: Response
      try {
        response = await send(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            Accept: "text/event-stream",
            "User-Agent": userAgent,
          },
          body: JSON.stringify({
            model,
            messages,
            stream: true,
            stream_options: { include_usage: true },
            [maxTokensField]: maxTokens,
            // Left out of the JSON while undefined.
            reasoning_effort: reasoningEffort[model],
          }),
          signal,
        })
      } catch (error) {
        throw failed(
          name,
          signal,
          `${name} could not be reached`,
          networkDetail(error, apiKey)
        )
      }
      if (!response.ok) throw await httpError(name, response, classify)
      if (!response.body) throw failed(name, signal, `${name} sent no stream`)

      const reader = response.body.getReader()
      const cancel = () => void reader.cancel().catch(() => {})
      signal.addEventListener("abort", cancel)
      // stream: true keeps a character cut between two packets until it is whole.
      const decoder = new TextDecoder()
      let buffer = ""
      try {
        for (;;) {
          const { done, value } = await reader.read().catch(() => {
            throw failed(name, signal, `The ${name} stream broke`)
          })
          if (signal.aborted) throw failed(name, signal, "")
          buffer += decoder.decode(value, { stream: !done })
          const lines = buffer.split("\n")
          // The last piece is an unfinished line, unless the stream has ended.
          buffer = done ? "" : (lines.pop() ?? "")
          for (const line of lines) {
            if (!line.startsWith("data:")) continue
            const data = line.slice("data:".length).trim()
            if (data === "[DONE]") return
            yield* parseFrame(name, data, classify)
          }
          if (done) break
        }
        throw new ProviderError(
          "UPSTREAM",
          `${name} stream ended without [DONE]`,
          { detail: replyDetail(response) }
        )
      } finally {
        signal.removeEventListener("abort", cancel)
        cancel()
      }
    },
  }
}

/** Spend and credit codes, as OpenRouter, OpenAI and Gemini name them. */
const OUT_OF_MONEY =
  /^(insufficient_quota|credit_balance_exhausted|payment_required|quota_exceeded|\w+_(spend|usage)_limit_exceeded)$/

/**
 * The shapes the providers document: `error.code` as a word (OpenAI, Gemini) or
 * as the HTTP status with `metadata` (OpenRouter), 402 for an empty balance
 * (OpenRouter, DeepSeek) and 403 for OpenRouter's spend cap.
 */
export const classifyError: Classify = (status, error) => {
  const e = error as {
    code?: unknown
    type?: unknown
    status?: unknown
    metadata?: { error_type?: unknown; limit_source?: unknown }
  } | null
  const words = [e?.code, e?.metadata?.error_type, e?.type, e?.status]
    .map(word)
    .filter((w) => w !== null)
  // Inside a stream OpenRouter gives the status only as `error.code`.
  const http = status ?? (typeof e?.code === "number" ? e.code : null)
  const broke =
    http === 402 ||
    (http === 403 && word(e?.metadata?.limit_source) !== null) ||
    words.some((w) => OUT_OF_MONEY.test(w))
  const unknownModel =
    words.includes("model_not_found") ||
    (http === 404 && words.includes("not_found"))
  return {
    word: words[0] ?? null,
    code: broke
      ? "LIMIT_REACHED"
      : unknownModel
        ? "MODEL_NOT_ALLOWED"
        : "UPSTREAM",
  }
}

export function failed(
  name: string,
  signal: AbortSignal,
  message: string,
  detail?: string
): ProviderError {
  return new ProviderError(
    "UPSTREAM",
    signal.aborted ? `The ${name} call was aborted` : message,
    { detail }
  )
}

/**
 * Why there was no reply at all. A rejected header can quote the key, so nothing
 * is quoted unless the key is plain, and addresses are left out.
 */
export function networkDetail(error: unknown, apiKey: string): string {
  if (!(error instanceof Error)) return ""
  const key = apiKey.trim()
  if (!/^[!-~]+$/.test(key)) {
    return `${error.name}: the stored key has characters that cannot be sent`
  }
  const text = error.message
    .replaceAll(key, "<key>")
    .replace(/https?:\/\/[^\s)"']+/g, "<url>")
  return `${error.name}: ${text.slice(0, 200)}`
}

/** A short machine word, safe to log: no spaces, so no sentence and no prompt. */
function token(value: unknown): string | null {
  return typeof value === "string" && /^[\w.+/-]{1,60}$/.test(value)
    ? value
    : null
}

/**
 * The shape of an unexpected reply: its type and ids from the headers, field
 * names and machine codes from the body. Never free text.
 */
export function replyDetail(
  response: Response,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body?: any
): string {
  const parts: string[] = []
  const add = (name: string, value: unknown) => {
    const safe = token(value)
    if (safe) parts.push(`${name}=${safe}`)
  }
  add("content-type", response.headers.get("Content-Type")?.split(";")[0])
  // Set by Cloudflare in front of 1min when it blocks a call.
  add("cf-mitigated", response.headers.get("cf-mitigated"))
  add("cf-ray", response.headers.get("cf-ray"))
  add("request-id", response.headers.get("x-request-id"))
  const record = body?.aiRecord
  add("record", record?.status)
  for (const error of [
    body?.error,
    body,
    record?.aiRecordDetail?.resultObject,
  ]) {
    for (const field of ["type", "code", "errorCode", "name"]) {
      add(field, error?.[field])
    }
  }
  for (const [name, object] of [
    ["fields", body],
    ["record-fields", record],
  ]) {
    if (typeof object !== "object" || object === null) continue
    const names = Object.keys(object).filter(token).slice(0, 10)
    add(name as string, names.join("/").slice(0, 60))
  }
  return parts.join(" ")
}

/** Errors arrive as an HTTP status before the stream starts. */
async function httpError(
  name: string,
  response: Response,
  classify: Classify
): Promise<ProviderError> {
  const body = await response.json().catch(() => null)
  // Gemini's compatibility layer can wrap the error object in an array.
  const reply = Array.isArray(body) ? body[0] : body
  const { word, code } = classify(response.status, reply?.error)
  return new ProviderError(
    code,
    `${name} answered HTTP ${response.status}${word ? ` (${word})` : ""}`,
    {
      detail: replyDetail(response, reply),
      // OpenAI's moderation, which 1min runs for every model (#83).
      refused:
        response.status === 400 &&
        errorCode(reply?.error) === "content_policy_violation",
    }
  )
}

/** The error's machine code, only if it looks like one: it ends up in logs. */
export function errorCode(error: unknown): string | null {
  const code = (error as { code?: unknown } | null | undefined)?.code
  return word(code)
}

/** A word of letters only, so that no provider text reaches a message. */
function word(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z_]{1,60}$/.test(value)
    ? value
    : null
}

function* parseFrame(
  name: string,
  data: string,
  classify: Classify
): Generator<CompletionChunk> {
  let frame
  try {
    frame = JSON.parse(data)
  } catch {
    throw new ProviderError("UPSTREAM", `${name} sent an unreadable frame`)
  }
  if (frame?.error) {
    const { word, code } = classify(null, frame.error)
    // Only "out of money" keeps its meaning mid-stream, as before.
    throw new ProviderError(
      code === "LIMIT_REACHED" ? code : "UPSTREAM",
      `${name} sent an error inside the stream${word ? ` (${word})` : ""}`
    )
  }
  const text = frame?.choices?.[0]?.delta?.content
  if (typeof text === "string" && text !== "") yield { type: "text", text }
  const tokensIn = frame?.usage?.prompt_tokens
  const tokensOut = frame?.usage?.completion_tokens
  if (Number.isInteger(tokensIn) && Number.isInteger(tokensOut)) {
    yield { type: "usage", tokensIn, tokensOut }
  }
}
