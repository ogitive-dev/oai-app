// 1min.ai: text through its OpenAI-compatible chat completions API, pictures
// through its Feature API (RULES §1).
import { INSTANCE } from "../config/instance.ts"
import {
  createOpenAICompatibleProvider,
  errorCode,
  failed,
  networkDetail,
  replyDetail,
  USER_AGENT,
  type Classify,
} from "./openai-compatible.ts"
import { ProviderError, type ChatProvider } from "./types.ts"

export const ONEMIN_BASE_URL = "https://api.1min.ai/openai/v1"
export const ONEMIN_FEATURES_URL = "https://api.1min.ai/api/features"
/** Far above a 1024×1024 WebP; the bucket has the same limit (ADR-004). */
export const MAX_PICTURE_BYTES = 5 * 1024 * 1024
/** Required: Cloudflare in front of 1min blocks default user agents with 403. */
export const ONEMIN_USER_AGENT = USER_AGENT

interface Options {
  /** Only the local stack points this elsewhere, at a mock. */
  baseUrl?: string
  fetch?: typeof fetch
}

export function createOneminProvider(options: Options = {}): ChatProvider {
  const writer = createOpenAICompatibleProvider({
    label: "1min",
    baseUrl: options.baseUrl || ONEMIN_BASE_URL,
    maxTokensField: "max_completion_tokens",
    classify: classifyOnemin,
    reasoningEffort: INSTANCE.providers.onemin.reasoningEffort,
    fetch: options.fetch,
  })
  const featuresUrl = options.baseUrl
    ? `${options.baseUrl}/features`
    : ONEMIN_FEATURES_URL
  const send = options.fetch ?? fetch

  /** The picture is charged by now: every failure here is a billed one. */
  async function download(
    address: string,
    signal: AbortSignal
  ): Promise<Uint8Array> {
    const broken = (message: string, detail?: string) =>
      new ProviderError("UPSTREAM", message, { billed: true, detail })
    // Only the local mock is reached without TLS.
    if (!address.startsWith("https://") && !options.baseUrl) {
      throw broken("1min sent an unusable picture address")
    }
    // The address is signed: it never reaches a message or a log.
    try {
      const response = await send(address, {
        headers: { "User-Agent": ONEMIN_USER_AGENT },
        signal,
      })
      if (!response.ok || !response.body) {
        throw broken(
          `The picture download answered HTTP ${response.status}`,
          replyDetail(response)
        )
      }
      const parts: Uint8Array<ArrayBuffer>[] = []
      let size = 0
      // Leaving the loop early cancels the download.
      for await (const part of response.body) {
        size += part.byteLength
        if (size > MAX_PICTURE_BYTES) throw broken("The picture is too large")
        parts.push(part)
      }
      const bytes = new Uint8Array(await new Blob(parts).arrayBuffer())
      if (!isWebp(bytes)) {
        throw broken("The picture is not a WebP file", replyDetail(response))
      }
      return bytes
    } catch (error) {
      if (error instanceof ProviderError) throw error
      // Only the name: the text of a fetch error quotes the signed address.
      throw broken(
        "The picture could not be downloaded",
        error instanceof Error ? error.name : undefined
      )
    }
  }

  return {
    ...writer,

    async draw({ apiKey, model, prompt, signal }) {
      let response: Response
      try {
        response = await send(featuresUrl, {
          method: "POST",
          headers: {
            "API-KEY": apiKey,
            "Content-Type": "application/json",
            "User-Agent": ONEMIN_USER_AGENT,
          },
          // The price in config/models.ts is for this size and quality.
          body: JSON.stringify({
            type: "IMAGE_GENERATOR",
            model,
            promptObject: {
              prompt,
              n: 1,
              size: "1024x1024",
              quality: "low",
              output_format: "webp",
            },
          }),
          signal,
        })
      } catch (error) {
        throw failed(
          "1min",
          signal,
          "1min could not be reached",
          networkDetail(error, apiKey)
        )
      }
      const body = await response.json().catch(() => null)
      const record = body?.aiRecord
      const address = record?.temporaryUrl
      if (
        response.ok &&
        record?.status === "SUCCESS" &&
        typeof address === "string"
      ) {
        return download(address, signal)
      }
      throw featureError(response, body)
    },
  }
}

/** RULES §1: only these two 1min errors mean more than "try again". */
const classifyOnemin: Classify = (status, error) => {
  const word = errorCode(error)
  const limit =
    word === "insufficient_quota" && (status === 429 || status === null)
  const model = word === "model_not_found" && status === 404
  return {
    word,
    code: limit ? "LIMIT_REACHED" : model ? "MODEL_NOT_ALLOWED" : "UPSTREAM",
  }
}

/**
 * The Feature API documents no error bodies, so a code or a message is looked
 * for wherever one can be. A generation that failed answers 200 with the record
 * status FAILURE.
 */
function featureError(
  response: Response,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any
): ProviderError {
  const record = body?.aiRecord
  const errors = [body?.error, body, record?.aiRecordDetail?.resultObject]
  const outOfCredits = errors.some((error) =>
    [error?.code, error?.errorCode, error?.name, error?.message].some(
      (value) =>
        typeof value === "string" &&
        /insufficient[ _-]?(quota|credits?)/i.test(value)
    )
  )
  const failedRecord = /^FAIL/.test(String(record?.status))
  // An error status is free, except 524: the gateway gave up waiting while 1min
  // keeps generating. A 200 is free only if it says that nothing was made.
  const billed = response.ok
    ? !failedRecord && !outOfCredits
    : response.status === 524
  const code = errors.map(errorCode).find(Boolean)
  return new ProviderError(
    outOfCredits ? "LIMIT_REACHED" : "UPSTREAM",
    `1min made no picture: HTTP ${response.status}${failedRecord ? ", failed" : ""}${code ? ` (${code})` : ""}`,
    { billed, detail: replyDetail(response, body) }
  )
}

function isWebp(bytes: Uint8Array): boolean {
  const tag = (from: number) =>
    String.fromCharCode(...bytes.subarray(from, from + 4))
  return tag(0) === "RIFF" && tag(8) === "WEBP"
}
