import { describe, expect, it } from "vitest"
import type { Thread } from "./api.ts"
import { groupByDate } from "./group.ts"

const thread = (id: string, updatedAt: Date): Thread => ({
  id,
  title: id,
  updatedAt,
  hasImage: false,
})

describe("groupByDate", () => {
  // 1 March, so that "yesterday" is in another month.
  const now = new Date(2027, 2, 1, 0, 30)

  it("splits by the local calendar day, not by 24 hours", () => {
    const groups = groupByDate(
      [
        thread("just after midnight", new Date(2027, 2, 1, 0, 0)),
        thread("an hour ago", new Date(2027, 1, 28, 23, 30)),
        thread("start of yesterday", new Date(2027, 1, 28, 0, 0)),
        thread("two days ago", new Date(2027, 1, 27, 23, 59)),
      ],
      now
    )

    expect(
      groups.map(({ group, threads }) => [group, threads.map((t) => t.id)])
    ).toEqual([
      ["today", ["just after midnight"]],
      ["yesterday", ["an hour ago", "start of yesterday"]],
      ["earlier", ["two days ago"]],
    ])
  })

  it("leaves out empty groups", () => {
    const groups = groupByDate([thread("old", new Date(2026, 0, 1))], now)

    expect(groups.map(({ group }) => group)).toEqual(["earlier"])
    expect(groupByDate([], now)).toEqual([])
  })
})
