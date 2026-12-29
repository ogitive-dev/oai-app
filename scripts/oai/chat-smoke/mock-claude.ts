// A stand-in for the Claude API on the LOCAL stack only, used like mock-onemin.ts
// and never deployed. It accepts only the request of ADR-005 §5 and replies with
// the events of the Messages API. The last user message picks the behaviour
// ("mock:limit", …).
const encoder = new TextEncoder()

const event = (type: string, data: Record<string, unknown> = {}) =>
  `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`
const delta = (delta: unknown, index = 1) =>
  event("content_block_delta", { index, delta })
const text = (text: string) => delta({ type: "text_delta", text })
/** The start of a reply: the model thinks before it writes. */
const opening = [
  event("message_start", {
    message: { usage: { input_tokens: 120, output_tokens: 1 } },
  }),
  event("content_block_start", {
    index: 0,
    content_block: { type: "thinking", thinking: "" },
  }),
  event("ping"),
  delta({ type: "thinking_delta", thinking: "mock thought" }, 0),
  event("content_block_stop", { index: 0 }),
  event("content_block_start", {
    index: 1,
    content_block: { type: "text", text: "" },
  }),
]
const closing = [
  event("content_block_stop", { index: 1 }),
  event("message_delta", {
    delta: { stop_reason: "end_turn" },
    usage: { output_tokens: 340 },
  }),
  event("message_stop"),
]
const headers = { "request-id": "req_011CMockRequest" }
const error = (status: number, type: string, message = "mock") =>
  Response.json(
    { type: "error", error: { type, message } },
    { status, headers }
  )

function stream(chunks: string[], pause: number): Response {
  let timer: number | undefined
  let next = 0
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      return new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          if (next < chunks.length) {
            controller.enqueue(encoder.encode(chunks[next++]))
          } else controller.close()
          resolve()
        }, pause)
      })
    },
    cancel: () => clearTimeout(timer),
  })
  return new Response(body, {
    headers: { ...headers, "Content-Type": "text/event-stream" },
  })
}

Deno.serve(async (request: Request) => {
  const { pathname } = new URL(request.url)
  if (
    request.method !== "POST" ||
    !pathname.endsWith("/messages") ||
    !request.headers.get("x-api-key")?.startsWith("fake-claude-")
  ) {
    return error(401, "authentication_error")
  }
  const body = await request.json()
  if (
    request.headers.get("anthropic-version") !== "2023-06-01" ||
    body.stream !== true ||
    !Number.isInteger(body.max_tokens) ||
    typeof body.system !== "string" ||
    body.messages[0]?.role !== "user" ||
    body.messages.some((m: { role: string }) => m.role === "system") ||
    typeof body.output_config?.effort !== "string" ||
    ["temperature", "top_p", "top_k", "thinking"].some((name) => name in body)
  ) {
    return error(400, "invalid_request_error")
  }
  const question: string = body.messages.at(-1).content
  if (question.startsWith("mock:limit")) {
    return error(
      400,
      "invalid_request_error",
      "You have reached your specified API usage limits."
    )
  }
  if (question.startsWith("mock:rate")) return error(429, "rate_limit_error")
  if (question.startsWith("mock:overloaded")) {
    return error(529, "overloaded_error")
  }
  if (question.startsWith("mock:key")) {
    return error(401, "authentication_error")
  }
  // Tells smoke.mjs what the function sent.
  if (question.startsWith("mock:echo")) {
    const sent = {
      model: body.model,
      persona: body.system,
      maxTokens: body.max_tokens,
      effort: body.output_config.effort,
    }
    return stream([...opening, text(JSON.stringify(sent)), ...closing], 10)
  }
  if (question.startsWith("mock:cut")) {
    return stream([...opening, text("Yarım cevap")], 10)
  }
  return stream(
    [
      ...opening,
      ..."Gökyüzü mavidir çünkü hava mavi ışığı dağıtır."
        .split(" ")
        .map((word) => text(`${word} `)),
      ...closing,
    ],
    250
  )
})
