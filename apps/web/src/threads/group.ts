import type { Thread } from "./api.ts"

export type DateGroup = "today" | "yesterday" | "earlier"

/**
 * Splits a newest-first list by the local calendar day of the last message.
 * Empty groups are left out.
 */
export function groupByDate(threads: Thread[], now = new Date()) {
  // Built from the date parts, so a change to or from summer time does not move
  // midnight.
  const midnight = (daysAgo: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo)
  const today = midnight(0)
  const yesterday = midnight(1)

  const groups: Record<DateGroup, Thread[]> = {
    today: [],
    yesterday: [],
    earlier: [],
  }
  for (const thread of threads) {
    const group =
      thread.updatedAt >= today
        ? "today"
        : thread.updatedAt >= yesterday
          ? "yesterday"
          : "earlier"
    groups[group].push(thread)
  }

  return (["today", "yesterday", "earlier"] as const)
    .map((group) => ({ group, threads: groups[group] }))
    .filter(({ threads }) => threads.length > 0)
}
