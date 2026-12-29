// What the family changes without a change of the code (#91).
import { describe, expect, it } from "vitest"
import {
  CHOOSABLE_MODELS,
  creditsFor,
  HELPER_MODELS,
  STRENGTH_MODELS,
  TITLE_MODEL,
} from "../../functions/_shared/config/models.ts"
import sql from "../../migrations/20261227230000_settings.sql?raw"
import { COUNTRY } from "./country.ts"
import { ADULT, answer, KID, newMessage, setup, title } from "./fakes.ts"

it("the database accepts exactly the models of the config", () => {
  const list = sql.split("not in (\n")[1].split(")")[0]
  expect([...list.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([
    ...CHOOSABLE_MODELS,
  ])
})

describe("oai-chat with the admin's settings", () => {
  async function asked(
    prepare: (store: ReturnType<typeof setup>["store"]) => void,
    user = KID.id
  ) {
    const test = setup([answer(), title()])
    prepare(test.store)
    const events = await test.chat(newMessage(), user)
    expect(events.at(-1)!.event).toBe("done")
    const [reply, namer] = test.upstream.calls.map((call) => call.body)
    return { ...test, reply, namer }
  }
  const models = (body: unknown) => JSON.stringify(body)

  it.each([KID.id, ADULT.id])(
    "answers %s with the chosen model and bills its price",
    async (user) => {
      const { reply, store } = await asked((s) => {
        s.settings.models = { normal: "gpt-6.2-sol", smart: "gpt-5.4" }
      }, user)
      expect(models(reply)).toContain('"gpt-6.2-sol"')
      const usage = store.usage.find((row) => row.model === "gpt-6.2-sol")!
      expect(usage.credits).toBe(
        creditsFor("gpt-6.2-sol", usage.tokensIn, usage.tokensOut)
      )
    }
  )

  it("names the conversation with a chosen fast model only where tried", async () => {
    const tried = await asked((s) => {
      s.settings.models = { fast: HELPER_MODELS[1] }
    })
    expect(models(tried.namer)).toContain(`"${HELPER_MODELS[1]}"`)
    const untried = await asked((s) => {
      s.settings.models = { fast: "gpt-5.4-mini" }
    })
    expect(models(untried.namer)).toContain(`"${TITLE_MODEL}"`)
  })

  it("ignores a stored model that left the list", async () => {
    const { reply } = await asked((s) => {
      s.settings.models = { normal: "gpt-4o" }
    })
    expect(models(reply)).toContain(`"${STRENGTH_MODELS.normal}"`)
  })

  it("ends a kid's prompt with the country of the language", async () => {
    const { reply } = await asked((s) => {
      s.profiles.get(KID.id)!.ageGroup = "13-17"
      s.settings.country = COUNTRY
    })
    const [system] = reply.messages as { content: string }[]
    expect(system.content.endsWith(COUNTRY[KID.locale]!["13-17"]!)).toBe(true)
  })

  it("fails for a kid when the settings cannot be read", async () => {
    const test = setup()
    test.store.broken.add("getSettings")
    const response = await test.post(newMessage())
    expect(response.status).toBe(502)
    expect(test.upstream.calls).toHaveLength(0)
  })

  it("answers an adult with the config when they cannot be read", async () => {
    const { reply, logs } = await asked(
      (s) => s.broken.add("getSettings"),
      ADULT.id
    )
    expect(models(reply)).toContain(`"${STRENGTH_MODELS.normal}"`)
    expect(logs.join()).toContain("settings:")
  })
})
