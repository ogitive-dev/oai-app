// A member answered in dollars sees the month against the dollar plan (#94);
// a member on 1min sees what they always did.
import { describe, expect, it } from "vitest"
import { INSTANCE } from "../../functions/_shared/config/instance.ts"
import { readQuota } from "../../functions/oai-chat/answer.ts"
import type { Profile } from "../../functions/oai-chat/store.ts"
import { ADULT, FakeStore, KID, NOW } from "./fakes.ts"

const instance = INSTANCE as { quota: "credits" | "usd" | "off" }

// $1.10 on Haiku: 11 million tokens in.
const HAIKU = { model: "claude-haiku-5-5", tokensIn: 11_000_000 }
const POWER = { model: "claude-opus-5-6", tokensIn: 250_000 }
const ONEMIN = { model: "gpt-5.4-mini", tokensIn: 1000, credits: 378_000 }

async function quotaOf(member: Profile, ...calls: object[]) {
  const store = new FakeStore()
  for (const call of calls) {
    store.usage.push({
      profileId: member.id,
      tokensOut: 0,
      credits: 0,
      createdAt: NOW.toISOString(),
      ...(call as { model: string; tokensIn: number }),
    } as (typeof store.usage)[number])
  }
  return readQuota({ store, now: () => NOW } as never, {
    ...member,
    monthlyUsdPlan: 1,
  })
}

describe("the share of a member answered in dollars", () => {
  it("is of the dollar plan for a child without a 1min key", async () => {
    expect(await quotaOf(KID, HAIKU)).toMatchObject({
      month_percent: 110,
      month_warning: "over",
      day_over: true,
    })
  })

  it("is of the dollar plan for such an adult, Power as before", async () => {
    const quota = await quotaOf(ADULT, HAIKU)
    expect(quota.month_percent).toBe(110)
    expect(quota.power?.month_percent).toBe(110)
  })

  it("stays the 1min share for a member on 1min, with Power beside it", async () => {
    const quota = await quotaOf(ADULT, ONEMIN, POWER)
    expect(quota.month_percent).toBe(10)
    expect(quota.power?.month_percent).toBe(100)
  })

  it("prices old Opus 5.5 rows beside new ones in the same month", async () => {
    const half = { tokensIn: 125_000 }
    const quota = await quotaOf(
      ADULT,
      { model: "claude-opus-5-5", ...half },
      { model: "claude-opus-5-6", ...half }
    )
    expect(quota.power?.month_percent).toBe(100)
  })

  it("keeps the 1min share for one who used Power before the model change", async () => {
    const old = { model: "claude-opus-5-5", tokensIn: 250_000 }
    expect((await quotaOf(ADULT, ONEMIN, old)).month_percent).toBe(10)
  })

  it("stays the 1min share when only Power was used", async () => {
    expect((await quotaOf(ADULT, POWER)).month_percent).toBe(0)
  })

  it("is unchanged when the instance counts in dollars", async () => {
    instance.quota = "usd"
    expect((await quotaOf(KID, HAIKU)).month_percent).toBe(110)
    expect((await quotaOf(ADULT, POWER)).month_percent).toBe(100)
  })

  it("is nothing when the instance has no limits", async () => {
    instance.quota = "off"
    expect((await quotaOf(KID, HAIKU)).month_percent).toBe(0)
  })
})
