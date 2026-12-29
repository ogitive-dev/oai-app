import { describe, expect, it } from "vitest"
import { INSTANCE } from "../../../config/instance.ts"

type Route = { provider: string; model: string }
const routes = (): Route[] => [
  ...Object.values(INSTANCE.strengths).flatMap((byStrength) =>
    Object.values(byStrength)
  ),
  INSTANCE.title,
  INSTANCE.draw,
]

describe("instance config", () => {
  it("prices every model it routes to, in that provider's table", () => {
    const prices: Record<string, Record<string, unknown>> = INSTANCE.prices
    for (const { provider, model } of routes()) {
      expect(INSTANCE.providers).toHaveProperty(provider)
      // The picture model is paid per picture, not per token.
      if (model !== INSTANCE.draw.model) {
        expect(prices[provider]).toHaveProperty(model)
      }
    }
  })

  it("gives only adults and admins the Power strength", () => {
    expect("power" in INSTANCE.strengths.kid).toBe(false)
    expect(INSTANCE.strengths.adult.power.provider).toBe("claude")
    expect(INSTANCE.strengths.admin.power).toEqual(
      INSTANCE.strengths.adult.power
    )
  })
})
