// The app copies two documents of the design: the tokens into src/index.css and
// the texts into src/i18n. These tests keep the copies in step.

// @vitest-environment node
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { MESSAGES } from "../src/i18n/messages.ts"
import { THEMES } from "../src/theme/theme.ts"

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8")

describe("design tokens", () => {
  const tokens = JSON.parse(read("../../../docs/design-tokens.json"))
  const css = read("../src/index.css")

  /** The custom properties of one rule of index.css. */
  function declared(selector: string) {
    const body = css.split(`\n${selector} {\n`)[1].split("\n}")[0]
    return Object.fromEntries(
      [...body.matchAll(/(--[\w-]+): ([^;]+);/g)].map((m) => [m[1], m[2]])
    )
  }

  const colorThemes = THEMES.slice(2).map((id) => [
    `.t-${id}`,
    tokens.color_themes[id].tokens,
  ])

  /** Prettier drops the trailing zeros of the numbers. */
  const normalised = (values: Record<string, string>) =>
    Object.fromEntries(
      Object.entries(values).map(([name, value]) => [
        name,
        value.replace(/\d+\.\d+/g, (number) => String(Number(number))),
      ])
    )

  it.each([[":root", tokens.light], [".dark", tokens.dark], ...colorThemes])(
    "%s matches design-tokens.json",
    (selector, expected) => {
      expect(normalised(declared(selector))).toEqual(normalised(expected))
    }
  )
})

describe("UI texts", () => {
  /** key → [sr-Latn, sr-Cyrl, tr, en] from the tables of docs/copy.md. */
  const copy = new Map(
    read("../../../docs/copy.md")
      .split("\n")
      .map((line) => line.split("|").map((cell) => cell.trim()))
      .filter((cells) => cells[2]?.startsWith("`"))
      .map((cells) => [cells[2].slice(1, -1), cells.slice(3, 7)])
  )

  it.each(Object.keys(MESSAGES["sr-Latn"]))("%s matches copy.md", (key) => {
    expect(
      Object.values(MESSAGES).map(
        (messages) => messages[key as keyof typeof messages]
      )
    ).toEqual(copy.get(key))
  })
})
