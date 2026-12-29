import { createContext, useCallback, useContext } from "react"
import { MESSAGES, type MessageKey } from "./messages.ts"

export type { MessageKey }
export type Locale = keyof typeof MESSAGES

/** Before sign-in the profile, and so its language, is unknown (D-029). */
export const DEFAULT_LOCALE: Locale = "sr-Latn"

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && Object.hasOwn(MESSAGES, value)
}

export function translate(
  locale: Locale,
  key: MessageKey,
  params: Record<string, string> = {}
): string {
  return MESSAGES[locale][key].replace(
    /\{(\w+)\}/g,
    (placeholder, name: string) => params[name] ?? placeholder
  )
}

export const LocaleContext = createContext<Locale>(DEFAULT_LOCALE)

/** Who a member is told to ask (rpc contact_name); null names nobody. */
export const ContactContext = createContext<string | null>(null)

/** Serbian Latin to Cyrillic; a digraph is one letter. */
const CYRILLIC: Record<string, string> = {
  a: "а", b: "б", c: "ц", č: "ч", ć: "ћ", d: "д", dž: "џ", đ: "ђ",
  e: "е", f: "ф", g: "г", h: "х", i: "и", j: "ј", k: "к", l: "л",
  lj: "љ", m: "м", n: "н", nj: "њ", o: "о", p: "п", r: "р", s: "с",
  š: "ш", t: "т", u: "у", v: "в", z: "з", ž: "ж",
} // prettier-ignore

/**
 * A name for a Cyrillic sentence. One with a Latin letter Serbian does not have
 * is foreign and stays whole, never half and half.
 */
function cyrillicName(name: string): string {
  const letters = name.normalize("NFC")
  const foreign = [...letters.toLowerCase()].some(
    (c) => /\p{Script=Latin}/u.test(c) && !CYRILLIC[c]
  )
  if (foreign) return name
  return letters.replace(/dž|lj|nj|\p{Script=Latin}/giu, (letter) => {
    const cyrillic = CYRILLIC[letter.toLowerCase()]!
    return letter[0] === letter[0]!.toLowerCase()
      ? cyrillic
      : cyrillic.toUpperCase()
  })
}

/** The translator for the language of the surrounding `LocaleContext`. */
export function useT() {
  const locale = useContext(LocaleContext)
  const contact = useContext(ContactContext)
  return useCallback(
    (key: MessageKey, params?: Record<string, string>) => {
      // "{help}" of any text: who to ask.
      const help = contact
        ? translate(locale, "help.name", {
            name: locale === "sr-Cyrl" ? cyrillicName(contact) : contact,
          })
        : translate(locale, "help.nobody")
      return translate(locale, key, { help, ...params })
    },
    [locale, contact]
  )
}

/** The language of the surrounding `LocaleContext`, for dates and plurals. */
export function useLocale(): Locale {
  return useContext(LocaleContext)
}
