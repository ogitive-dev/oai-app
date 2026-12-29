// Claude, for the "Power" strength: the Messages API with a plain fetch
// (ADR-005 §5–6). It writes only.
import {
  ProviderError,
  type CompletionChunk,
  type TextProvider,
} from "./types.ts"

export const CLAUDE_BASE_URL = "https://api.anthropic.com/v1"
export const CLAUDE_API_VERSION = "2023-06-01"

interface Options {
  /** How much the model thinks; goes with the model (config/models.ts). */
  effort: string
  /** Only the local stack points this elsewhere, at a mock. */
  baseUrl?: string
  fetch?: typeof fetch
}

export function createClaudeProvider(options: Options): TextProvider {
  const url = `${options.baseUrl || CLAUDE_BASE_URL}/messages`
  const send = options.fetch ?? fetch

  return {
    async *stream({ apiKey, model, messages, maxTokens, signal }) {
      // The persona is a field of its own, and the history must not open with an
      // answer.
      const system = messages
        .filter((m) => m.role === "system")
        .map((m) => m.content)
        .join("\n\n")
      const turns = messages.filter((m) => m.role !== "system")
      const first = turns.findIndex((m) => m.role === "user")

      let response: Response
      try {
        response = await send(url, {
          method: "POST",
          headers: {
            "x-api-key": apiKey,
            "anthropic-version": CLAUDE_API_VERSION,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model,
            max_tokens: maxTokens,
            stream: true,
            system,
            messages: turns.slice(first),
            output_config: { effort: options.effort },
          }),
          signal,
        })
      } catch (error) {
        throw failed(
          signal,
          "Claude could not be reached",
          networkDetail(error, apiKey)
        )
      }
      if (!response.ok) throw await httpError(response)
      if (!response.body) throw failed(signal, "Claude sent no stream")

      const requestId = idOf(response)
      const reader = response.body.getReader()
      const cancel = () => void reader.cancel().catch(() => {})
      signal.addEventListener("abort", cancel)
      // stream: true keeps a character cut between two packets until it is whole.
      const decoder = new TextDecoder()
      const reply: Reply = { tokensIn: null, stopReason: null }
      let buffer = ""
      try {
        for (;;) {
          const { done, value } = await reader.read().catch(() => {
            throw failed(signal, "The Claude stream broke", requestId)
          })
          if (signal.aborted) throw failed(signal, "")
          buffer += decoder.decode(value, { stream: !done })
          const lines = buffer.split("\n")
          // The last piece is an unfinished line, unless the stream has ended.
          buffer = done ? "" : (lines.pop() ?? "")
          for (const line of lines) {
            // The `event:` lines repeat the `type` of their data.
            if (!line.startsWith("data:")) continue
            const event = parseData(line.slice("data:".length), requestId)
            if (event?.type === "message_stop") {
              if (reply.stopReason === "refusal") {
                throw new ProviderError(
                  "UPSTREAM",
                  "Claude refused to answer",
                  {
                    detail: requestId,
                  }
                )
              }
              return
            }
            yield* readEvent(event, reply, requestId)
          }
          if (done) break
        }
        throw new ProviderError(
          "UPSTREAM",
          "Claude stream ended without message_stop",
          { detail: requestId }
        )
      } finally {
        signal.removeEventListener("abort", cancel)
        cancel()
      }
    },
  }
}

/** What the events of one reply say about it as a whole. */
interface Reply {
  tokensIn: number | null
  stopReason: string | null
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseData(data: string, requestId: string): any {
  try {
    return JSON.parse(data)
  } catch {
    throw new ProviderError("UPSTREAM", "Claude sent an unreadable event", {
      detail: requestId,
    })
  }
}

/** Text and usage out of one event; thinking and unknown events are skipped. */
function* readEvent(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  event: any,
  reply: Reply,
  requestId: string
): Generator<CompletionChunk> {
  switch (event?.type) {
    case "message_start": {
      const usage = event.message?.usage
      if (Number.isInteger(usage?.input_tokens)) {
        reply.tokensIn =
          usage.input_tokens +
          (usage.cache_creation_input_tokens ?? 0) +
          (usage.cache_read_input_tokens ?? 0)
      }
      return
    }
    case "content_block_delta": {
      const { type, text } = event.delta ?? {}
      if (type === "text_delta" && typeof text === "string" && text !== "") {
        yield { type: "text", text }
      }
      return
    }
    case "message_delta": {
      reply.stopReason = event.delta?.stop_reason ?? reply.stopReason
      // Cumulative, thinking included: the last one replaces the earlier ones.
      const tokensOut = event.usage?.output_tokens
      if (reply.tokensIn !== null && Number.isInteger(tokensOut)) {
        yield { type: "usage", tokensIn: reply.tokensIn, tokensOut }
      }
      return
    }
    case "error": {
      const type = machineWord(event.error?.type)
      throw new ProviderError(
        type === "billing_error" ? "LIMIT_REACHED" : "UPSTREAM",
        `Claude sent an error inside the stream${type ? ` (${type})` : ""}`,
        { detail: requestId }
      )
    }
  }
}

/**
 * Errors arrive as an HTTP status before the stream starts. The text of the
 * error is only read to recognise a spent limit: it is never passed on.
 */
async function httpError(response: Response): Promise<ProviderError> {
  const body = await response.json().catch(() => null)
  const type = machineWord(body?.error?.type)
  const code = machineWord(body?.error?.details?.error_code)
  const text: unknown = body?.error?.message
  const spent =
    type === "billing_error" ||
    response.status === 402 ||
    (response.status === 429 && code === "enforced_spend_limit_reached") ||
    // A spend limit set in the Console, and used up credits (not yet seen: C0).
    (response.status === 400 &&
      typeof text === "string" &&
      (text.startsWith("You have reached your specified") ||
        text.includes("credit balance is too low")))
  return new ProviderError(
    spent
      ? "LIMIT_REACHED"
      : response.status === 404 && type === "not_found_error"
        ? "MODEL_NOT_ALLOWED"
        : "UPSTREAM",
    `Claude answered HTTP ${response.status}${type ? ` (${type})` : ""}`,
    {
      detail: [code && `error_code=${code}`, idOf(response)]
        .filter(Boolean)
        .join(" "),
    }
  )
}

function failed(
  signal: AbortSignal,
  message: string,
  detail?: string
): ProviderError {
  return new ProviderError(
    "UPSTREAM",
    signal.aborted ? "The Claude call was aborted" : message,
    { detail }
  )
}

/** Only the name of a fetch error: its text can quote a rejected key. */
function networkDetail(error: unknown, apiKey: string): string {
  if (!(error instanceof Error)) return ""
  return /^[!-~]+$/.test(apiKey)
    ? error.name
    : `${error.name}: the stored key has characters that cannot be sent`
}

/** An error type or code, only if it looks like one: it ends up in logs. */
function machineWord(value: unknown): string | null {
  return typeof value === "string" && /^[a-z_]{1,60}$/.test(value)
    ? value
    : null
}

/** What Anthropic support asks for, as it is written to the log. */
function idOf(response: Response): string {
  const id = response.headers.get("request-id")
  return id && /^req_\w{1,60}$/.test(id) ? `request-id=${id}` : ""
}
