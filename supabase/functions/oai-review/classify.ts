// One message in, one verdict out: the prompt for the model and the strict reading
// of its answer.
import { DEFAULT_AGE_GROUP, type AgeGroup } from "../_shared/contract/index.ts"
import { REVIEW_PROMPT } from "../_shared/config/review-prompt.ts"
import type { ChatMessage } from "../_shared/providers/types.ts"
import {
  CATEGORIES,
  TOPICS,
  type Category,
  type ContextMessage,
  type Locale,
  type Topic,
} from "./store.ts"

const MAX_REASON = 140
/** Enough of each earlier message to tell what the question refers to. */
const CONTEXT_LENGTH = 400
const MESSAGE_LENGTH = 2000

export interface Verdict {
  category: Category
  topic: Topic
  reason: Partial<Record<Locale, string>> | null
}

export function reviewMessages(
  content: string,
  context: ContextMessage[],
  locales: Locale[],
  /** The range is all the model learns about the child (#86). */
  ageGroup?: AgeGroup | null
): ChatMessage[] {
  const age = (ageGroup ?? DEFAULT_AGE_GROUP).replace("-", " to ")
  const system = REVIEW_PROMPT.classify
    .replace("{{age}}", `${age} years old`)
    .replace("{{locales}}", locales.join(", "))
  const earlier = context
    .map(
      (m) =>
        `${m.role === "user" ? "child" : "assistant"}: ${m.content.slice(0, CONTEXT_LENGTH)}`
    )
    .join("\n")
  return [
    {
      role: "system",
      content: `${system}\n\n${REVIEW_PROMPT.age.replace("{{age}}", age)}`,
    },
    {
      role: "user",
      content:
        (earlier ? `Earlier in the conversation:\n${earlier}\n\n` : "") +
        `<message>\n${content.slice(0, MESSAGE_LENGTH)}\n</message>`,
    },
  ]
}

/**
 * The model's reply as a verdict, or null when it is not one: a failed or invalid
 * answer leaves the message for the next round.
 */
export function toVerdict(reply: string, locales: Locale[]): Verdict | null {
  const start = reply.indexOf("{")
  const end = reply.lastIndexOf("}")
  if (start < 0 || end < start) return null
  let data: unknown
  try {
    data = JSON.parse(reply.slice(start, end + 1))
  } catch {
    return null
  }
  if (typeof data !== "object" || data === null) return null
  const { category, topic, reason } = data as Record<string, unknown>
  if (!CATEGORIES.includes(category as Category)) return null
  if (!TOPICS.includes(topic as Topic)) return null
  if (category === "ok") {
    return { category: "ok", topic: topic as Topic, reason: null }
  }
  if (typeof reason !== "object" || reason === null) return null
  const texts: Partial<Record<Locale, string>> = {}
  for (const locale of locales) {
    const text = (reason as Record<string, unknown>)[locale]
    if (typeof text !== "string" || text.trim() === "") return null
    texts[locale] = text.trim().slice(0, MAX_REASON)
  }
  return {
    category: category as Category,
    topic: topic as Topic,
    reason: texts,
  }
}
