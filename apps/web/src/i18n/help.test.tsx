// The contact of {help}: in Cyrillic sentences the name is Cyrillic too.

import { cleanup, renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it } from "vitest"
import {
  ContactContext,
  LocaleContext,
  useT,
  type Locale,
  type MessageKey,
} from "./index.ts"
import { MESSAGES } from "./messages.ts"

afterEach(cleanup)

function translator(locale: Locale, contact: string | null) {
  return renderHook(useT, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <LocaleContext value={locale}>
        <ContactContext value={contact}>{children}</ContactContext>
      </LocaleContext>
    ),
  }).result.current
}

describe("{help} in sr-Cyrl", () => {
  it.each([
    ["Petar", "Петар"],
    ["Ljiljana Njegoš", "Љиљана Његош"],
    ["Džana Đurić", "Џана Ђурић"],
    ["NJEGOŠ LJUBA DŽEMO", "ЊЕГОШ ЉУБА ЏЕМО"],
    ["Žarko Čolić-Ćuk", "Жарко Чолић-Ћук"],
    // Typed with combining marks.
    ["Mis\u030co", "Мишо"],
    ["Милица", "Милица"],
    // Foreign: left whole.
    ["Walter", "Walter"],
    ["Ayşe", "Ayşe"],
    ["Jürgen", "Jürgen"],
  ])("writes %s as %s", (name, written) => {
    expect(translator("sr-Cyrl", name)("login.help")).toContain(
      `За помоћ је ту: ${written}.`
    )
  })

  it.each([null, "", "Petar Ljubić"])(
    "mixes no scripts in any text that asks for help (%s)",
    (contact) => {
      const t = translator("sr-Cyrl", contact)
      const asking = Object.entries(MESSAGES["sr-Cyrl"]).filter(([, text]) =>
        text.includes("{help}")
      )
      expect(asking.length).toBeGreaterThan(3)
      for (const [key] of asking) {
        expect(t(key as MessageKey, { date: "1. јануара" })).not.toMatch(
          /\p{Script=Latin}/u
        )
      }
    }
  )

  it.each(["sr-Latn", "tr", "en"] as const)(
    "keeps the name in %s",
    (locale) => {
      expect(translator(locale, "Ljiljana")("login.help")).toContain("Ljiljana")
    }
  )
})
