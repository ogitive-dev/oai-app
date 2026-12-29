// Validates the body of a POST (docs/api-contract.md §4).
import {
  CHAT_MODES,
  MAX_MESSAGE_LENGTH,
  REQUEST_STRENGTHS,
  type ChatRequest,
} from "../_shared/contract/index.ts"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value)
}

/**
 * The request with a trimmed message and lower-case ids, as the database returns
 * them; null for anything but the two shapes of the contract.
 */
export function parseChatRequest(body: unknown): ChatRequest | null {
  if (typeof body !== "object" || body === null) return null
  const { thread_id, message, retry_message_id, ...rest } = body as Record<
    string,
    unknown
  >
  const mode = CHAT_MODES.find((value) => value === rest.mode)
  const strength = REQUEST_STRENGTHS.find((value) => value === rest.strength)
  if (!mode || !strength) return null

  if (retry_message_id !== undefined) {
    if (message !== undefined) return null
    if (!isUuid(thread_id) || !isUuid(retry_message_id)) return null
    return {
      mode,
      strength,
      thread_id: thread_id.toLowerCase(),
      retry_message_id: retry_message_id.toLowerCase(),
    }
  }

  if (thread_id !== null && !isUuid(thread_id)) return null
  if (typeof message !== "string") return null
  const text = message.trim()
  if (text === "" || text.length > MAX_MESSAGE_LENGTH) return null
  return {
    mode,
    strength,
    thread_id: thread_id?.toLowerCase() ?? null,
    message: text,
  }
}
