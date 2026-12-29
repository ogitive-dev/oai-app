// Guards of the four languages: the two Serbian scripts never mix, and no
// screen writes a text of its own instead of a key of src/i18n.

// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs"
import ts from "typescript"
import { describe, expect, it } from "vitest"
import { formatDay } from "../src/i18n/date.ts"
import { MESSAGES } from "../src/i18n/messages.ts"

type Locale = keyof typeof MESSAGES
type Key = keyof (typeof MESSAGES)["sr-Latn"]

const entries = (locale: Locale) =>
  Object.entries(MESSAGES[locale]) as [Key, string][]

const params = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()

describe("sr-Cyrl", () => {
  /** What stays Latin, and only in the text that needs it. */
  const LATIN: Partial<Record<Key, RegExp>> = {
    // An example of an address.
    "login.email.placeholder": /ime@primer\.com/,
    // The names printed on the keys.
    "chat.keyboard_hint": /Enter|Shift/g,
    // The names in the menu of Safari.
    "install.mac": /File → Add to Dock/,
    // The name of the strongest strength (V05) is the same in every language.
    "strength.power": /^Power$/,
    // The device and the app keep their names (docs/copy.md).
    "review.push.enable.ios": /iPhone|OAI/g,
  }

  const latin = (text: string) => /\p{Script=Latin}/u.test(text)

  it("has no Latin letters in any text", () => {
    const mixed = entries("sr-Cyrl").filter(([key, text]) =>
      latin(text.replace(/\{\w+\}/g, "").replace(LATIN[key] ?? "", ""))
    )
    expect(mixed).toEqual([])
  })

  it("has no Latin letters in any date", () => {
    for (let month = 1; month <= 12; month++) {
      const date = `2026-${String(month).padStart(2, "0")}-01`
      expect(latin(formatDay("sr-Cyrl", date))).toBe(false)
    }
  })
})

describe.each(["sr-Latn", "tr", "en"] as const)("%s", (locale) => {
  it("has no Cyrillic letters", () => {
    const mixed = entries(locale).filter(([, text]) =>
      /\p{Script=Cyrillic}/u.test(text)
    )
    expect(mixed).toEqual([])
  })
})

describe.each(["sr-Cyrl", "tr", "en"] as const)("%s", (locale) => {
  it("has every key, with a text", () => {
    expect(Object.keys(MESSAGES[locale]).sort()).toEqual(
      Object.keys(MESSAGES["sr-Latn"]).sort()
    )
    expect(entries(locale).filter(([, text]) => !text.trim())).toEqual([])
  })

  it("takes the same parameters as sr-Latn", () => {
    for (const [key, text] of entries(locale)) {
      expect([key, params(text)]).toEqual([
        key,
        params(MESSAGES["sr-Latn"][key]),
      ])
    }
  })
})

describe("en", () => {
  it("keeps the names that are the same in every language", () => {
    expect(MESSAGES.en["strength.power"]).toBe("Power")
    expect(MESSAGES.en["login.email.placeholder"]).not.toMatch(/primer|ornek/)
  })

  it("writes the date in English", () => {
    expect(formatDay("en", "2026-12-01")).toBe("1 December")
  })
})

describe("components", () => {
  /** Attributes (and props) that a person sees or hears. */
  const SPOKEN = new Set([
    "alt",
    "aria-description",
    "aria-label",
    "aria-roledescription",
    "aria-valuetext",
    "containerAriaLabel",
    "label",
    "mobileTitle",
    "placeholder",
    "title",
  ])
  /** The name of the app is the same in every language. */
  const NAMES = new Set(["OAI"])

  /** The literal texts of a component file, as "file:line text". */
  function literals(file: string, source: string) {
    const tree = ts.createSourceFile(
      file,
      source,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX
    )
    const found: string[] = []
    const report = (node: ts.Node, text: string) => {
      if (!/\p{L}/u.test(text) || NAMES.has(text.trim())) return
      const { line } = tree.getLineAndCharacterOfPosition(node.getStart())
      found.push(`${file}:${line + 1} ${text.trim()}`)
    }
    const visit = (node: ts.Node) => {
      if (ts.isJsxText(node)) {
        report(node, node.text)
      } else if (
        ts.isJsxExpression(node) &&
        node.expression &&
        ts.isStringLiteralLike(node.expression) &&
        !ts.isJsxAttribute(node.parent)
      ) {
        report(node, node.expression.text)
      } else if (
        ts.isJsxAttribute(node) &&
        SPOKEN.has(node.name.getText()) &&
        node.initializer
      ) {
        const value = ts.isJsxExpression(node.initializer)
          ? node.initializer.expression
          : node.initializer
        if (value && ts.isStringLiteralLike(value)) report(node, value.text)
      }
      ts.forEachChild(node, visit)
    }
    visit(tree)
    return found
  }

  it("finds a text that bypasses the keys", () => {
    const source = `<div title="Hint">Hello {"there"}<img alt={"A cat"} /></div>`
    expect(literals("a.tsx", source)).toHaveLength(4)
  })

  it("take every text from src/i18n", () => {
    const src = new URL("../src/", import.meta.url)
    const files = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
      .sort()
    expect(files.length).toBeGreaterThan(20)
    expect(
      files.flatMap((file) =>
        literals(file, readFileSync(new URL(file, src), "utf8"))
      )
    ).toEqual([])
  })
})
