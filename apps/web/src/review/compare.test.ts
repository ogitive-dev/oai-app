import { describe, expect, it } from "vitest"
import { delta, signed, topicRows } from "./compare.ts"

describe("delta", () => {
  it.each([
    [9, 6, { kind: "diff", value: 3 }],
    [4, 5, { kind: "diff", value: -1 }],
    [3, 3, { kind: "same" }],
    [2, 0, { kind: "new" }],
    [0, 0, { kind: "same" }],
  ])("%i against %i", (now, before, expected) => {
    expect(delta(now, before)).toEqual(expected)
  })
})

describe("topicRows", () => {
  it("lists the topics asked about, most first, each against the week before", () => {
    expect(
      topicRows(
        { school: 9, games: 6, science: 4, drawing: 3, stories: 1 },
        { school: 6, games: 4, science: 5, drawing: 3 }
      )
    ).toEqual([
      { topic: "school", count: 9, delta: { kind: "diff", value: 3 } },
      { topic: "games", count: 6, delta: { kind: "diff", value: 2 } },
      { topic: "science", count: 4, delta: { kind: "diff", value: -1 } },
      { topic: "drawing", count: 3, delta: { kind: "same" } },
      { topic: "stories", count: 1, delta: { kind: "new" } },
    ])
  })

  it("leaves out an unknown topic and one not asked about", () => {
    expect(topicRows({ tech: 0, hacking: 5 }, { tech: 2 })).toEqual([])
  })
})

describe("signed", () => {
  it("writes a plus and a real minus", () => {
    expect(signed(3)).toBe("+3")
    expect(signed(-1)).toBe("−1")
  })
})
