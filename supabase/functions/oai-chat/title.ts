// The name of a new conversation (PLAN 3.4): 3–6 words in the profile's language.
import type { ChatMessage } from "../_shared/providers/types.ts"
import type { Profile } from "./store.ts"

const MAX_WORDS = 6
/** A pasted address is one "word" of any length. */
const MAX_LENGTH = 80
/** Enough of each side to tell what the conversation is about. */
const SAMPLE_LENGTH = 500

const INSTRUCTIONS: Record<Profile["locale"], string> = {
  "sr-Latn":
    "Napiši naslov za razgovor koji sledi: od 3 do 6 reči, na srpskom jeziku, latinicom. Ne odgovaraj na pitanje. Vrati samo naslov, bez navodnika i bez tačke.",
  "sr-Cyrl":
    "Напиши наслов за разговор који следи: од 3 до 6 речи, на српском језику, ћирилицом. Не одговарај на питање. Врати само наслов, без наводника и без тачке.",
  en: "Write a title of 3 to 6 words for the conversation that follows, in the language of the user's question. Do not answer the question. Return only the title, without quotes and without a final period.",
  tr: "Aşağıdaki sohbet için 3 ila 6 kelimelik Türkçe bir başlık yaz. Soruyu cevaplama. Yalnızca başlığı yaz, tırnak ve nokta kullanma.",
}

export function titleMessages(
  locale: Profile["locale"],
  question: string,
  answer: string
): ChatMessage[] {
  return [
    { role: "system", content: INSTRUCTIONS[locale] },
    {
      role: "user",
      content: `${question.slice(0, SAMPLE_LENGTH)}\n---\n${answer.slice(0, SAMPLE_LENGTH)}`,
    },
  ]
}

/**
 * A text as a title: its first line without decoration, cut to six words. Used
 * on the model's reply and, when that has no words, on the question. null when
 * no word is left.
 */
export function toTitle(text: string): string | null {
  const line = text.trim().split("\n")[0]
  const title = line
    .replace(/["„“”«»*_#`]/g, "")
    .split(/\s+/)
    // A lone dash or similar is not a word.
    .filter((word) => /[\p{L}\p{N}]/u.test(word))
    .slice(0, MAX_WORDS)
    .join(" ")
  return (
    // By code points, so that no character is cut in half.
    Array.from(title)
      .slice(0, MAX_LENGTH)
      .join("")
      .replace(/[\s.,:;!–—-]+$/u, "") || null
  )
}
