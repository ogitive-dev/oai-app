// The prompt of a kid with an age group (#86).
import { AGE_GROUPS } from "../../functions/_shared/contract/index.ts"
import { describe, expect, it } from "vitest"
import { PERSONAS } from "../../functions/_shared/config/personas.ts"
import { systemPrompt } from "../../functions/oai-chat/prompt.ts"
import { COUNTRY } from "./country.ts"
import { answer, KID, newMessage, setup, title } from "./fakes.ts"

const LOCALES = ["sr-Latn", "sr-Cyrl", "tr", "en"] as const

describe.each(LOCALES)("the system prompt in %s", (locale) => {
  it.each(AGE_GROUPS)("of a kid of %s has its four parts", (ageGroup) => {
    const band = ageGroup === "13-17" ? "13-17" : "6-12"

    expect(systemPrompt({ ...KID, locale, ageGroup }, null, COUNTRY)).toBe(
      [
        PERSONAS[`pack-${ageGroup}`][locale],
        PERSONAS[`safety-${band}`][locale],
        PERSONAS[`language-${band}`][locale],
        COUNTRY[locale]![band],
      ].join("\n\n")
    )
  })

  it("of a kid without a group is that of 9-12 (#91)", () => {
    for (const ageGroup of [undefined, null]) {
      expect(systemPrompt({ ...KID, locale, ageGroup }, null, COUNTRY)).toBe(
        systemPrompt({ ...KID, locale, ageGroup: "9-12" }, null, COUNTRY)
      )
    }
  })

  it("of a grown-up is as before", () => {
    for (const role of ["adult", "admin"] as const) {
      expect(systemPrompt({ ...KID, role, locale })).toBe(
        PERSONAS.adult[locale]
      )
    }
  })
})

it("sends the prompt of the group to the model", async () => {
  const test = setup([answer(), title()])
  test.store.profiles.get(KID.id)!.ageGroup = "13-17"

  await test.chat(newMessage())

  expect(test.upstream.calls[0].body.messages[0]).toEqual({
    role: "system",
    content: systemPrompt({ ...KID, ageGroup: "13-17" }),
  })
})
