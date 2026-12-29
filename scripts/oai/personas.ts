// Turns config/personas.md into config/personas.ts, the module oai-chat imports:
// the Edge Runtime cannot read a Markdown file. Run it as `pnpm personas` after
// every change of the prompts; a unit test fails while the two differ.
import { readFileSync, writeFileSync } from "node:fs"

const config = new URL("../../config/", import.meta.url)
const markdown = readFileSync(new URL("personas.md", config), "utf8")

const prompts: Record<string, Record<string, string>> = {}
for (const section of markdown.split(/^## /m).slice(1)) {
  const [heading, ...body] = section.split("\n")
  const [role, locale] = heading.trim().split(/\s+/)
  const text = body.join("\n").trim()
  if (!role || !locale || !text) {
    throw new Error(`personas.md: empty or malformed section "## ${heading}"`)
  }
  ;(prompts[role] ??= {})[locale] = text
}

const ROLES = [
  "adult",
  // The parts of a kid's prompt with an age group (#86).
  "pack-6-8",
  "pack-9-12",
  "pack-13-17",
  "safety-6-12",
  "safety-13-17",
  "language-6-12",
  "language-13-17",
  // Said before the safety rules when the parent's own text is above them (#88).
  "priority",
]
for (const role of ROLES) {
  for (const locale of ["sr-Latn", "sr-Cyrl", "tr", "en"]) {
    if (!prompts[role]?.[locale]) {
      throw new Error(`personas.md: missing section "## ${role} ${locale}"`)
    }
  }
}

// The parts of each pack, for the admin's edit (#88): "**Label.** text" is one
// paragraph, and the label stays when the text is replaced.
const packs: Record<string, Record<string, Record<string, string>>> = {}
for (const [role, byLocale] of Object.entries(prompts)) {
  if (!role.startsWith("pack-")) continue
  for (const [locale, text] of Object.entries(byLocale)) {
    const [intro, ...labelled] = text.split("\n\n")
    const parts = labelled.map((p) => /^(\*\*[^*]+\*\*) ([\s\S]+)$/.exec(p))
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new Error(`personas.md: "## ${role} ${locale}" is not three parts`)
    }
    ;(packs[role.slice("pack-".length)] ??= {})[locale] = {
      intro: intro!,
      styleLabel: parts[0][1]!,
      style: parts[0][2]!,
      homeworkLabel: parts[1][1]!,
      homework: parts[1][2]!,
    }
  }
}

writeFileSync(
  new URL("personas.ts", config),
  `// Generated from personas.md by \`pnpm personas\`. Do not edit.
export const PERSONAS = ${JSON.stringify(prompts, null, 2)} as const
export const PACKS = ${JSON.stringify(packs, null, 2)} as const
`
)

// The review prompt of oai-review (V3-02): review-prompt.md has one "## name"
// section per prompt, and its text up to the first section is only a note.
const review = readFileSync(new URL("review-prompt.md", config), "utf8")
const sections: Record<string, string> = {}
for (const section of review.split(/^## /m).slice(1)) {
  const [heading, ...body] = section.split("\n")
  const text = body.join("\n").trim()
  if (!heading.trim() || !text) {
    throw new Error(`review-prompt.md: empty or malformed section "## ${heading}"`)
  }
  sections[heading.trim()] = text
}
for (const name of ["classify", "age"]) {
  if (!sections[name]) throw new Error(`review-prompt.md: missing section "## ${name}"`)
}

writeFileSync(
  new URL("review-prompt.ts", config),
  `// Generated from review-prompt.md by \`pnpm personas\`. Do not edit.
export const REVIEW_PROMPT = ${JSON.stringify(sections, null, 2)} as const
`
)
