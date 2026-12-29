// The model providers behind oai-chat. A provider with an OpenAI-compatible API is
// only an entry in config/instance.ts (openai-compatible.ts); any other is one new
// file that implements TextProvider, or all of ChatProvider (PLAN 3.5, ADR-005).
import type { StreamErrorCode } from "../contract/index.ts"

export interface ChatMessage {
  role: "system" | "user" | "assistant"
  content: string
}

export interface CompletionRequest {
  apiKey: string
  model: string
  messages: ChatMessage[]
  maxTokens: number
  signal: AbortSignal
}

export type CompletionChunk =
  | { type: "text"; text: string }
  | { type: "usage"; tokensIn: number; tokensOut: number }

export interface PictureRequest {
  apiKey: string
  model: string
  prompt: string
  signal: AbortSignal
}

export interface TextProvider {
  /**
   * One paid call, never retried. Yields the answer as it arrives and returns
   * only once it is complete; otherwise (an abort included) it throws.
   */
  stream(request: CompletionRequest): AsyncIterable<CompletionChunk>
}

export interface ImageProvider {
  /**
   * One paid call, never retried. Returns a square picture as WebP bytes;
   * otherwise (an abort included) it throws.
   */
  draw(request: PictureRequest): Promise<Uint8Array>
}

/** A provider that both writes and draws, as 1min does. */
export type ChatProvider = TextProvider & ImageProvider

export class ProviderError extends Error {
  readonly code: StreamErrorCode
  /** The call was charged although it failed. */
  readonly billed: boolean
  /** For the log only: what the reply looked like, never what it said. */
  readonly detail: string
  /** The provider's content filter refused the request itself. */
  readonly refused: boolean

  /** `message` reaches the client: no secrets and no raw provider text. */
  constructor(
    code: StreamErrorCode,
    message: string,
    { billed = false, detail = "", refused = false } = {}
  ) {
    super(message)
    this.name = "ProviderError"
    this.code = code
    this.billed = billed
    this.detail = detail
    this.refused = refused
  }
}
