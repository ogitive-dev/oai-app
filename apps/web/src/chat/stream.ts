// The oai-chat client (docs/api-contract.md): one POST, one SSE answer. It never
// retries, because every POST is a new, paid call.

import {
  CHAT_FUNCTION_PATH,
  HTTP_ERROR_STATUS,
  type ChatErrorCode,
  type ChatEvent,
  type ChatEventName,
  type ChatRequest,
  type HttpErrorCode,
} from "@oai/shared"

/** The function cuts the model off after ~110 s and reports it; this is the net. */
export const CHAT_TIMEOUT_MS = 130_000

export interface ChatClientConfig {
  /** Supabase base URL without a trailing slash. */
  supabaseUrl: string
  anonKey: string
  /** Replaced by tests and by the mock. */
  fetch?: typeof fetch
  timeoutMs?: number
}

export interface StreamChatOptions {
  accessToken: string
  /** Aborting it is the "stop" button. */
  signal?: AbortSignal
  /** Every contract event as it arrives; the answer is finished at `done`. */
  onEvent: (event: ChatEvent) => void
}

/** A contract error code, or what only the client can notice. */
export type ChatFailureReason = ChatErrorCode | "INTERRUPTED" | "TIMEOUT"

/**
 * Whether the user message is in the database. "unknown" means: reload the
 * messages before sending anything again (api-contract §4.2).
 */
export type MessageSaved = "yes" | "no" | "unknown"

export type ChatOutcome =
  | { status: "done" }
  | { status: "stopped"; saved: MessageSaved }
  | { status: "failed"; reason: ChatFailureReason; saved: MessageSaved }

/**
 * Sends one message and reports the answer through `onEvent`. Resolves once the
 * connection is closed, which after `done` can take a moment longer (the server
 * writes the title): that is when the list of conversations is worth reloading.
 */
export async function streamChat(
  config: ChatClientConfig,
  request: ChatRequest,
  { accessToken, signal, onEvent }: StreamChatOptions
): Promise<ChatOutcome> {
  if (signal?.aborted) return { status: "stopped", saved: "no" }

  // AbortSignal.any() and .timeout() are missing on older iPads.
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal?.addEventListener("abort", abort)
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    abort()
  }, config.timeoutMs ?? CHAT_TIMEOUT_MS)

  /** The outcome of a request that ended without a final event. */
  const cutShort = (
    reason: ChatFailureReason,
    saved: MessageSaved
  ): ChatOutcome => {
    if (signal?.aborted) return { status: "stopped", saved }
    return { status: "failed", reason: timedOut ? "TIMEOUT" : reason, saved }
  }

  try {
    const send = config.fetch ?? fetch
    let response: Response
    try {
      response = await send(config.supabaseUrl + CHAT_FUNCTION_PATH, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          apikey: config.anonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(request),
        signal: controller.signal,
      })
    } catch {
      // No reply at all: the connection, not the server's answer.
      return cutShort("INTERRUPTED", "unknown")
    }

    if (!response.ok) {
      const code = await readErrorCode(response)
      // Without the contract's JSON (a gateway error) nothing is certain.
      return code
        ? { status: "failed", reason: code, saved: "no" }
        : cutShort("UPSTREAM", "unknown")
    }
    if (!response.body) return cutShort("INTERRUPTED", "unknown")

    const reader = response.body.getReader()
    // `stream: true` keeps a letter that is cut between two packets.
    const decoder = new TextDecoder()
    const parse = createSseParser()
    let saved: MessageSaved = "unknown"
    let final: ChatOutcome | undefined

    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>
      try {
        chunk = await reader.read()
      } catch {
        break
      }
      if (chunk.done) break

      for (const event of parse(
        decoder.decode(chunk.value, { stream: true })
      )) {
        // Nothing follows the final event, and nothing is shown after "stop".
        if (final || controller.signal.aborted) break
        if (event.event === "meta") saved = "yes"
        if (event.event === "done") final = { status: "done" }
        if (event.event === "error") {
          final = { status: "failed", reason: event.data.code, saved: "yes" }
        }
        onEvent(event)
      }
    }

    return final ?? cutShort("INTERRUPTED", saved)
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener("abort", abort)
    // Closes the connection if `onEvent` threw.
    abort()
  }
}

const EVENT_NAMES: Record<ChatEventName, true> = {
  meta: true,
  delta: true,
  image: true,
  done: true,
  error: true,
}

/**
 * Returns a function that takes the next piece of text and returns the events it
 * completed. Comments, unknown events and broken data are skipped.
 */
function createSseParser(): (text: string) => ChatEvent[] {
  let buffer = ""
  let name = ""
  let data = ""

  return (text) => {
    const lines = (buffer + text).split("\n")
    buffer = lines.pop() ?? ""
    const events: ChatEvent[] = []

    for (const line of lines.map((line) => line.replace(/\r$/, ""))) {
      if (line.startsWith("event:")) name = line.slice("event:".length).trim()
      // The contract sends exactly one data line per event.
      else if (line.startsWith("data:")) data = line.slice("data:".length)
      else if (line === "") {
        if (Object.hasOwn(EVENT_NAMES, name)) {
          try {
            events.push({ event: name, data: JSON.parse(data) } as ChatEvent)
          } catch {
            // A broken final event leaves the stream interrupted.
          }
        }
        name = ""
        data = ""
      }
    }
    return events
  }
}

async function readErrorCode(response: Response) {
  try {
    const body = (await response.json()) as { code?: unknown } | null
    const code = body?.code
    return typeof code === "string" && Object.hasOwn(HTTP_ERROR_STATUS, code)
      ? (code as HttpErrorCode)
      : null
  } catch {
    return null
  }
}
