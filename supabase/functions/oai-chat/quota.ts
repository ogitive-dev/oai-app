// The quota the client sees (docs/api-contract.md §5.2; D-016, D-030): shares of
// the plans only, counted in the family's time zone.
import { claudeMicroUsd } from "../_shared/config/models.ts"
import type { Quota, QuotaShares } from "../_shared/contract/index.ts"
import type { UsageRow } from "./store.ts"

const familyCalendar = new Intl.DateTimeFormat("en-US", {
  timeZone: "Europe/Belgrade",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

/** "YYYY-MM-DD" in Europe/Belgrade. */
function localDate(instant: Date): string {
  const parts = Object.fromEntries(
    familyCalendar.formatToParts(instant).map((p) => [p.type, p.value])
  )
  return `${parts.year}-${parts.month}-${parts.day}`
}

/**
 * A moment safely before the local month began (a day earlier than its UTC
 * start); computeQuota drops the rows of the previous month.
 */
export function usageSince(now: Date): string {
  const [year, month] = localDate(now).split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, 0)).toISOString()
}

/**
 * The 1min plan in credits and, when `usdPlan` is given, the plan of "Power" in
 * dollars. A Claude row has no credits and a 1min row costs no dollars, so
 * neither plan sees the other's spending.
 */
export function computeQuota(
  plan: number,
  rows: UsageRow[],
  now: Date,
  usdPlan?: number
): Quota {
  const today = localDate(now)
  const [year, month] = today.split("-").map(Number)
  const quota: Quota = {
    ...shares(plan, rows, today, (row) => row.credits),
    renews_on: new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10),
  }
  if (usdPlan !== undefined) {
    quota.power = shares(
      // Millionths of a dollar, like the cost of a call.
      Math.round(usdPlan * 1_000_000),
      rows,
      today,
      (row) => claudeMicroUsd(row.model, row.tokensIn, row.tokensOut)
    )
  }
  return quota
}

/** The month's spending and the daily guideline against one plan. */
function shares(
  plan: number,
  rows: UsageRow[],
  today: string,
  cost: (row: UsageRow) => number
): QuotaShares {
  const thisMonth = today.slice(0, "YYYY-MM".length)
  let spentMonth = 0
  let spentToday = 0
  for (const row of rows) {
    const date = localDate(new Date(row.createdAt))
    if (!date.startsWith(thisMonth)) continue
    spentMonth += cost(row)
    if (date === today) spentToday += cost(row)
  }

  const [year, month, day] = today.split("-").map(Number)
  // Day 0 of the next month is the last day of this one.
  const daysLeft = new Date(Date.UTC(year, month, 0)).getUTCDate() - day + 1
  const guideline = Math.max(0, plan - (spentMonth - spentToday)) / daysLeft

  return {
    day_percent:
      guideline === 0 ? 100 : Math.floor((spentToday * 100) / guideline),
    day_over: spentToday >= guideline,
    month_percent: Math.floor((spentMonth * 100) / plan),
    month_warning:
      spentMonth > plan
        ? "over"
        : // 80% without a rounding error of 0.8 * plan.
          spentMonth * 5 >= plan * 4
          ? "near"
          : null,
  }
}

/** The quota of an instance without limits (#71). */
export function noQuota(now: Date): Quota {
  return computeQuota(1, [], now)
}

/** The month of the USD plan: every call paid in dollars against `plan`. */
export function computeUsdQuota(
  plan: number,
  rows: UsageRow[],
  now: Date
): Quota {
  const { power, ...quota } = computeQuota(1, rows, now, plan)
  return { ...quota, ...power! }
}
