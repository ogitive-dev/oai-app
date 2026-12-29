// A stand-in for 1min.ai on the LOCAL stack only. smoke.mjs copies it into
// supabase/functions for the length of its run and removes it again; it is never
// deployed. It accepts only requests shaped as measured in Phase 0
// and replies in the same shapes. The last user message,
// or the prompt of a picture, picks the behaviour ("mock:limit", …).
const SELF = "http://supabase_kong_oai-app:8000/functions/v1/mock-onemin"
/** A 1×1 WebP. */
const PICTURE = Uint8Array.from(
  atob("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=="),
  (c) => c.charCodeAt(0)
)
const failedOnce = new Set<string>()
const encoder = new TextEncoder()

const frame = (data: Record<string, unknown>) =>
  `data: ${JSON.stringify({ id: "chatcmpl-mock", created: 0, object: "chat.completion.chunk", ...data })}\n\n`
const delta = (delta: unknown, finish_reason: string | null = null) =>
  frame({ choices: [{ index: 0, delta, finish_reason }] })
const text = (content: string) => delta({ content })
/** The first and the last frames of a complete 1min reply. */
const opening = delta({ role: "assistant", content: "" })
const closing = (prompt_tokens: number, completion_tokens: number) => [
  delta({}, "stop"),
  frame({ choices: [], usage: { prompt_tokens, completion_tokens } }),
  "data: [DONE]\n\n",
]
const error = (status: number, code: string) =>
  Response.json({ error: { message: "mock", code } }, { status })
/** What Cloudflare in front of 1min answers when it blocks a call. */
const blocked = () =>
  new Response("<!DOCTYPE html><title>Just a moment...</title>", {
    status: 403,
    headers: { "Content-Type": "text/html", "cf-mitigated": "challenge" },
  })
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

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
    headers: { "Content-Type": "text/event-stream" },
  })
}

/** The Feature API and the file it points to. */
async function features(request: Request): Promise<Response> {
  if (
    !request.headers.get("api-key")?.startsWith("fake-onemin-") ||
    !request.headers.get("user-agent")?.startsWith("OAI/")
  ) {
    return error(401, "invalid_api_key")
  }
  const { type, model, promptObject } = await request.json()
  if (
    request.method !== "POST" ||
    !request.headers.get("content-type")?.startsWith("application/json") ||
    type !== "IMAGE_GENERATOR" ||
    model !== "gpt-image-2.5-flare" ||
    promptObject.n !== 1 ||
    promptObject.size !== "1024x1024" ||
    promptObject.quality !== "low" ||
    promptObject.output_format !== "webp"
  ) {
    return error(400, "invalid_request_error")
  }
  const prompt: string = promptObject.prompt
  if (prompt.startsWith("mock:limit")) return error(429, "insufficient_quota")
  if (prompt.startsWith("mock:blocked")) return blocked()
  if (prompt.startsWith("mock:failed")) {
    return Response.json({ aiRecord: { status: "FAILURE" } })
  }
  // A success the parser does not understand.
  if (prompt.startsWith("mock:shape")) {
    return Response.json({ aiRecord: { status: "SUCCESS", resultUrl: "x" } })
  }
  if (prompt.startsWith("mock:slow")) await sleep(30_000)
  // Longer than a real drawing, shorter than the 110 s limit.
  if (prompt.startsWith("mock:long")) await sleep(45_000)
  const file = prompt.startsWith("mock:expired") ? "expired" : "image.webp"
  return Response.json({
    aiRecord: {
      uuid: "mock-record",
      model,
      type,
      status: "SUCCESS",
      // Signed, as the real one is.
      temporaryUrl: `${SELF}/${file}?X-Amz-Expires=1149&X-Amz-Signature=mock`,
      aiRecordDetail: { resultObject: ["images/mock.webp"] },
    },
  })
}

Deno.serve(async (request: Request) => {
  const { pathname } = new URL(request.url)
  if (pathname.endsWith("/features")) return features(request)
  if (pathname.endsWith("/image.webp")) {
    return new Response(PICTURE, { headers: { "Content-Type": "image/webp" } })
  }
  if (pathname.endsWith("/expired")) return error(403, "expired")
  if (
    !pathname.endsWith("/chat/completions") ||
    !request.headers.get("authorization")?.startsWith("Bearer fake-onemin-") ||
    !request.headers.get("user-agent")?.startsWith("OAI/")
  ) {
    return error(401, "invalid_api_key")
  }
  const body = await request.json()
  if (
    body.stream !== true ||
    body.stream_options?.include_usage !== true ||
    !Number.isInteger(body.max_completion_tokens)
  ) {
    return error(400, "invalid_request_error")
  }
  if (body.max_completion_tokens === 30) {
    return stream(
      [opening, text("Зашто је небо плаво"), ...closing(40, 10)],
      10
    )
  }
  const system: string = body.messages[0].content
  const question: string = body.messages.at(-1).content
  if (question.startsWith("mock:limit")) {
    return error(429, "insufficient_quota")
  }
  if (question.startsWith("mock:model")) return error(404, "model_not_found")
  if (question.startsWith("mock:key")) return error(401, "invalid_api_key")
  if (question.startsWith("mock:blocked")) return blocked()
  // Refused while it is anywhere among the questions sent, as a history can be.
  const asked = body.messages.filter((m: { role: string }) => m.role === "user")
  if (
    question.startsWith("mock:policy") ||
    asked.some((m: { content: string }) =>
      m.content.startsWith("mock:policy-kept")
    )
  ) {
    return error(400, "content_policy_violation")
  }
  // Tells smoke.mjs what the function sent.
  if (question.startsWith("mock:echo")) {
    const sent = {
      model: body.model,
      persona: system,
      maxTokens: body.max_completion_tokens,
    }
    return stream([opening, text(JSON.stringify(sent)), ...closing(77, 87)], 10)
  }
  if (question.startsWith("mock:once-cut") && !failedOnce.has(question)) {
    failedOnce.add(question)
    return stream([opening, text("Пола одговора")], 10)
  }
  // Says nothing for a minute, as a model that is still thinking.
  if (question.startsWith("mock:silent")) return stream([text("касно")], 60_000)
  if (question.startsWith("mock:slow")) {
    return stream(
      Array.from({ length: 60 }, (_, i) => text(`реч${i} `)),
      1000
    )
  }
  return stream(
    [
      opening,
      ..."Небо је плаво јер ваздух расипа плаву светлост."
        .split(" ")
        .map((word) => text(`${word} `)),
      ...closing(77, 87),
    ],
    250
  )
})
