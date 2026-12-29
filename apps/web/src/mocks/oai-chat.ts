// A stand-in for the oai-chat Edge Function (docs/api-contract.md): a `fetch`
// that answers by the contract, for tests and for UI work without a backend.

import { nextRenewal } from "../quota/renewal.ts"
import {
  formatSseEvent,
  HTTP_ERROR_STATUS,
  MAX_MESSAGE_LENGTH,
  type ChatEvent,
  type ChatEventData,
  type ChatRequest,
  type HttpErrorCode,
  type Quota,
  type StreamErrorCode,
} from "@oai/shared"

export type MockScenario =
  | "success"
  /** The request never reaches the server. */
  | "offline"
  /** An error page of a proxy instead of the contract's JSON. */
  | "gateway"
  /** The connection closes in the middle of the answer. */
  | "interrupted"
  /** The answer starts and then nothing more arrives. */
  | "hang"
  | { httpError: HttpErrorCode }
  | { streamError: StreamErrorCode }

export interface MockOptions {
  scenario?: MockScenario
  /** Pause before each event, to watch the UI stream. */
  delayMs?: number
  /** Extra pause before `image`, the time a drawing takes. */
  drawMs?: number
  /** The quota of `GET` and `done`. */
  quota?: Quota
  /** The pieces of a written answer. */
  answer?: string[]
  /** The ids of `meta`; the saved question of a retry keeps its own. */
  ids?: ChatEventData["meta"]
  /** Every event as it is sent, for a mock that also keeps the messages. */
  onEvent?: (event: ChatEvent) => void
}

export const MOCK_IDS = {
  thread: "00000000-0000-4000-8000-000000000001",
  userMessage: "00000000-0000-4000-8000-000000000002",
  message: "00000000-0000-4000-8000-000000000003",
} as const

export const MOCK_ANSWER = [
  "Nebo je plavo jer se ",
  "sunčeva svetlost rasipa u vazduhu. ",
  "Плава боја се расипа највише.",
]

export const MOCK_QUOTA: Quota = {
  day_percent: 36,
  month_percent: 52,
  day_over: false,
  month_warning: null,
  renews_on: nextRenewal(new Date()),
}

export function createMockChatFetch({
  scenario = "success",
  delayMs = 0,
  drawMs = 0,
  quota = MOCK_QUOTA,
  answer = MOCK_ANSWER,
  ids = {
    thread_id: MOCK_IDS.thread,
    user_message_id: MOCK_IDS.userMessage,
    message_id: MOCK_IDS.message,
  },
  onEvent,
}: MockOptions = {}): typeof fetch {
  return async (_input, init) => {
    const signal = init?.signal
    signal?.throwIfAborted()

    if (scenario === "offline") throw new TypeError("Failed to fetch")
    if (scenario === "gateway") {
      return new Response("<h1>504 Gateway Timeout</h1>", { status: 504 })
    }
    if (typeof scenario === "object" && "httpError" in scenario) {
      return httpError(scenario.httpError)
    }
    if (init?.method !== "POST") {
      return Response.json({ quota })
    }

    const request = JSON.parse(String(init.body)) as ChatRequest
    if (request.message !== undefined) {
      const length = request.message.trim().length
      if (length === 0 || length > MAX_MESSAGE_LENGTH) {
        return httpError("BAD_REQUEST")
      }
    }

    const events = eventsFor(request, scenario, answer, ids, quota)
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        signal?.addEventListener("abort", () =>
          controller.error(new DOMException("Aborted", "AbortError"))
        )
        const encoder = new TextEncoder()
        // Not awaited: the response is there before the first event.
        void (async () => {
          for (const event of events) {
            const pause = delayMs + (event.event === "image" ? drawMs : 0)
            if (pause) await new Promise((r) => setTimeout(r, pause))
            if (signal?.aborted) return
            onEvent?.(event)
            controller.enqueue(encoder.encode(formatSseEvent(event)))
          }
          if (scenario !== "hang") controller.close()
        })()
      },
    })
    return new Response(body, {
      headers: { "Content-Type": "text/event-stream" },
    })
  }
}

function httpError(code: HttpErrorCode) {
  return Response.json(
    { code, message: "mock error" },
    { status: HTTP_ERROR_STATUS[code] }
  )
}

function eventsFor(
  request: ChatRequest,
  scenario: MockScenario,
  answer: string[],
  ids: ChatEventData["meta"],
  quota: Quota
): ChatEvent[] {
  const meta: ChatEvent = {
    event: "meta",
    data: {
      thread_id: request.thread_id ?? ids.thread_id,
      user_message_id: request.retry_message_id ?? ids.user_message_id,
      message_id: ids.message_id,
    },
  }
  if (typeof scenario === "object" && "streamError" in scenario) {
    return [
      meta,
      {
        event: "error",
        data: { code: scenario.streamError, message: "mock error" },
      },
    ]
  }

  const draw = request.mode === "draw"
  const content: ChatEvent[] = draw
    ? [
        {
          event: "image",
          data: { path: `mock-user/${meta.data.thread_id}/mock.webp` },
        },
      ]
    : answer.map((text) => ({ event: "delta", data: { text } }))

  // A drawing has no partial result: it breaks off right after `meta`.
  if (scenario === "interrupted" || scenario === "hang") {
    return [meta, ...(draw ? [] : content.slice(0, 1))]
  }
  return [
    meta,
    ...content,
    {
      event: "done",
      data: {
        usage: draw
          ? { tokens_in: 0, tokens_out: 0 }
          : { tokens_in: 412, tokens_out: 96 },
        quota,
      },
    },
  ]
}
