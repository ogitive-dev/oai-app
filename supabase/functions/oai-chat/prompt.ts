// What is sent to the model: the persona and the recent history (RULES §2).
import { PACKS, PERSONAS } from "../_shared/config/personas.ts"
import {
  DEFAULT_AGE_GROUP,
  type CountryTexts,
} from "../_shared/contract/index.ts"
import type { ChatMessage } from "../_shared/providers/types.ts"
import type { Profile, PromptOverride, StoredMessage } from "./store.ts"

export const MAX_HISTORY_MESSAGES = 10
export const MAX_HISTORY_TOKENS = 3000

/**
 * A rough count, calibrated on measurements (Cyrillic takes more
 * tokens per letter). It trims the history and prices a cut call, which gets no
 * `usage` from 1min.
 */
export function estimateTokens(text: string): number {
  const cyrillic = text.match(/\p{Script=Cyrillic}/gu)?.length ?? 0
  return Math.ceil(cyrillic / 2.4 + (text.length - cyrillic) / 3.5)
}

export function estimatePromptTokens(messages: ChatMessage[]): number {
  // A few tokens per message for its role and separators.
  return messages.reduce((sum, m) => sum + estimateTokens(m.content) + 4, 0)
}

/**
 * A kid gets the age group, its safety rules, the language and the country
 * (#86); without a group, DEFAULT_AGE_GROUP. Everyone else gets the adult text.
 * The admin's own words replace only "how you write" and "homework" (#88); the
 * safety rules then go last, after a sentence that they come first.
 */
export function systemPrompt(
  { role, locale, ageGroup }: Profile,
  own?: PromptOverride | null,
  country: CountryTexts = {}
): string {
  if (role !== "kid") return PERSONAS.adult[locale]
  ageGroup ??= DEFAULT_AGE_GROUP
  const band = ageGroup === "13-17" ? "13-17" : "6-12"
  if (own) {
    const pack = PACKS[ageGroup][locale]
    return [
      pack.intro,
      `${pack.styleLabel} ${own.style}`,
      `${pack.homeworkLabel} ${own.homework}`,
      PERSONAS[`language-${band}`][locale],
      country[locale]?.[band],
      PERSONAS.priority[locale],
      PERSONAS[`safety-${band}`][locale],
    ]
      .filter(Boolean)
      .join("\n\n")
  }
  return [
    PERSONAS[`pack-${ageGroup}`][locale],
    PERSONAS[`safety-${band}`][locale],
    PERSONAS[`language-${band}`][locale],
    country[locale]?.[band],
  ]
    .filter(Boolean)
    .join("\n\n")
}

/**
 * The newest messages with text, within both limits. The last one, the question
 * being answered, always goes.
 */
export function recentHistory(messages: StoredMessage[]): ChatMessage[] {
  const history: ChatMessage[] = []
  let tokens = 0
  for (const { role, content } of messages.toReversed()) {
    if (content.trim() === "") continue
    tokens += estimateTokens(content)
    if (history.length > 0 && tokens > MAX_HISTORY_TOKENS) break
    history.unshift({ role, content })
    if (history.length === MAX_HISTORY_MESSAGES) break
  }
  return history
}

/**
 * Without the earlier questions that got no answer. One of them may be what the
 * provider's filter refuses, and it would then fail every later question (#87).
 */
export function answeredOnly(messages: StoredMessage[]): StoredMessage[] {
  return messages.filter(
    (m, i) => m.role !== "user" || messages[i + 1]?.role !== "user"
  )
}
