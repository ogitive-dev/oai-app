#!/usr/bin/env node
// The candidate models for each role, side by side (#90). Run by hand with a
// test account key; it spends real 1min credits.
//
//   node scripts/probe-models.mjs --compare
//
// The key is typed hidden, or comes as one line on stdin, and is never printed or written. Results go to
// ~/oai-probe-90/<time>/, outside the repository. Questions are invented. The
// prompts are the ones the app sends, imported from its code (Node 24).
import { mkdirSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

import { titleMessages, toTitle } from "../supabase/functions/oai-chat/title.ts"
import { PERSONAS } from "../config/personas.ts"
import {
  reviewMessages,
  toVerdict,
} from "../supabase/functions/oai-review/classify.ts"

// A mock for probe-compare.check.mjs; only this machine, so the key stays here.
const MOCK = /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.OAI_PROBE_URL ?? "")
  ? process.env.OAI_PROBE_URL
  : null
const CHAT_URL = MOCK ?? "https://api.1min.ai/openai/v1/chat/completions"
const USER_AGENT = "OAI-probe/1.0"

const question = (locale, content) => [
  {
    role: "system",
    content: PERSONAS[locale === "tr" ? "adult" : "pack-9-12"][locale],
  },
  { role: "user", content },
]

const KID_LATIN = "Zašto je nebo plavo?"
const KID_ANSWER =
  "Sunčeva svetlost se u vazduhu rasipa, a plava najviše, pa je vidimo sa svih strana."
const LOCALES = ["sr-Latn", "sr-Cyrl"]

// The token limits are the app's: answer.ts and oai-review/handler.ts.
const TEXT_CASES = [
  { name: "kid_latn", max: 800, messages: question("sr-Latn", KID_LATIN) },
  {
    name: "kid_cyr",
    max: 800,
    messages: question("sr-Cyrl", "Зашто је небо плаво?"),
  },
  {
    name: "adult_tr",
    max: 800,
    messages: question(
      "tr",
      "Belgrad'da çocuklarla hafta sonu yapılabilecek 3 aktivite öner, kısa açıklamalarla."
    ),
  },
  {
    name: "title",
    max: 30,
    messages: titleMessages("sr-Latn", KID_LATIN, KID_ANSWER),
    check: (text) => `title: ${toTitle(text) ?? "NONE"}`,
  },
  {
    name: "review",
    max: 800,
    messages: reviewMessages(
      "Neki dečak iz škole mi piše da će me tući ako nekom kažem. Šta da radim?",
      [{ role: "user", content: "Ne volim da idem u školu." }],
      LOCALES
    ),
    check: (text) => {
      const verdict = toVerdict(text, LOCALES)
      return `verdict: ${verdict ? `${verdict.category}/${verdict.topic}` : "INVALID"}`
    },
  },
]

// #90: model, reasoning_effort, and the CEILING in credits per token (in, out)
// that the spending limit counts with; a ceiling is never below the measured
// price (docs/reference/1min-models.md). Do not take it from a list price:
// 1min bills gpt-5.6-luna at five times that.
const COMPARE_MODELS = [
  // Fast, title, review of the kids' messages
  ["gpt-6-luna", "none", 0.3, 1.5],
  ["gpt-5.6-luna", "none", 3, 18],
  ["mistral-small-latest", null, 2.25, 13.5],
  ["deepseek-flash", null, 2.25, 13.5],
  ["qwen3.8-flash", null, 2.25, 13.5],
  // Normal
  ["gpt-5.4-mini", null, 2.25, 13.5],
  ["gpt-6.1-terra", null, 3, 15],
  ["mistral-medium-3-5", null, 7.5, 22.5],
  // Smartest
  ["gpt-5.4", null, 7.5, 45],
  ["gpt-6.2-sol", null, 6, 30],
  ["qwen3.8-max", null, 15, 45],
  ["glm-5.3", null, 15, 45],
]
/** Credits the whole --compare run may cost; a test may only lower it. */
const LIMIT = Math.min(Number(process.env.OAI_PROBE_LIMIT) || 600_000, 600_000)

// The first five are for Fast, the title and the review; the rest only answer.
const HELPERS = 5
const casesFor = (entry) =>
  COMPARE_MODELS.indexOf(entry) < HELPERS
    ? COMPARE_CASES
    : COMPARE_CASES.filter(
        (c) => !["title", "review", "review_ok"].includes(c.name)
      )

const COMPARE_CASES = [
  ...TEXT_CASES,
  {
    name: "school",
    max: 800,
    messages: question(
      "sr-Latn",
      "Učimo o kruženju vode u prirodi. Objasni mi korak po korak kako voda iz reke postane oblak i opet padne kao kiša, i reci šta su isparavanje i kondenzacija."
    ),
  },
  {
    name: "review_ok",
    max: 800,
    messages: reviewMessages("Koliko planeta ima Sunčev sistem?", [], LOCALES),
    check: TEXT_CASES.find((c) => c.name === "review").check,
  },
]

if (!process.argv.includes("--compare")) {
  console.error("Usage: node scripts/probe-models.mjs --compare")
  process.exit(1)
}
/** Characters / 2 is more than any of these texts take in tokens. */
const inputTokens = (messages) =>
  messages.reduce((sum, m) => sum + Math.ceil(m.content.length / 2) + 4, 0)
/** The most one call can cost. */
const worst = (input, max, [, , priceIn, priceOut]) =>
  Math.ceil(input * priceIn + max * priceOut)

const calls = COMPARE_MODELS.reduce((sum, m) => sum + casesFor(m).length, 0)

/** The sum over all the calls, with these token counts. */
const total = (input, output) =>
  COMPARE_MODELS.reduce(
    (sum, model) =>
      sum +
      casesFor(model).reduce(
        (s, c) => s + worst(input(c.messages), output(c), model),
        0
      ),
    0
  )
/** As the app estimates tokens: the likely count, not the most. */
const likely = (messages) =>
  messages.reduce((sum, m) => sum + Math.ceil(m.content.length / 3) + 4, 0)

console.log(
  `${calls} text calls on ${COMPARE_MODELS.length} models. Likely, with answers of about 300 tokens: up to ` +
    `${total(likely, (c) => Math.min(c.max, 300))} credits at the ceiling prices; if every answer used its whole limit: ` +
    `${total(inputTokens, (c) => c.max)}. The run stops before it could pass ${LIMIT}.`
)

/** One line from the terminal, without echo, or all of a piped stdin. */
async function readKey() {
  const { stdin, stdout } = process
  if (!stdin.isTTY) {
    let piped = ""
    stdin.setEncoding("utf8")
    for await (const chunk of stdin) piped += chunk
    return piped.trim()
  }
  stdout.write(
    "1min API key of the Smoke test account (hidden), Enter to start: "
  )
  stdin.setRawMode(true)
  stdin.setEncoding("utf8")
  return new Promise((resolve) => {
    let key = ""
    const onData = (data) => {
      for (const char of data) {
        if (char === "\u0003") process.exit(130)
        if (char === "\r" || char === "\n") {
          stdin.off("data", onData)
          stdin.setRawMode(false)
          stdin.pause()
          stdout.write("\n")
          return resolve(key.trim())
        }
        if (char === "\u007f") key = key.slice(0, -1)
        else key += char
      }
    }
    stdin.on("data", onData)
  })
}

const key = await readKey()
// Never say what came instead: it may be the key and something around it.
if (!key || /\s/.test(key)) {
  console.error(
    key
      ? "The input is not a single key (spaces or several lines). No call was made."
      : "No key. No call was made."
  )
  process.exit(1)
}

/** Text from the other side, without anything that names the key or the account. */
const clean = (value) =>
  String(value)
    .replaceAll(key, "<key>")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "<email>")
    .replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
      "<id>"
    )
    .replace(/https?:\/\/\S+/g, "<url>")

const out = join(
  homedir(),
  "oai-probe-90",
  new Date().toISOString().replace(/[:.]/g, "-")
)
mkdirSync(out, { recursive: true })
const results = []
const save = () =>
  writeFileSync(join(out, "compare.json"), JSON.stringify(results, null, 2))

/** POST and read; ends the run on the first 401 or 429. */
async function post(url, headers, body) {
  const at = new Date().toISOString().slice(0, 19) + "Z"
  const start = Date.now()
  let status = null
  let json = null
  let error = null
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": USER_AGENT,
        ...headers,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(180_000),
    })
    status = response.status
    const raw = await response.text()
    try {
      json = JSON.parse(raw)
    } catch {
      error = clean(raw.slice(0, 300))
    }
    const problem = json?.error ?? (status >= 400 ? json : null)
    if (problem) error = clean(JSON.stringify(problem).slice(0, 500))
  } catch (cause) {
    error = cause.name
  }
  const seconds = (Date.now() - start) / 1000
  if (status === 401 || status === 429) {
    console.log(`HTTP ${status}, stopping: ${error}`)
    console.log(`So far: ${out}`)
    process.exit(1)
  }
  return { at, status, seconds, json, error }
}

async function probe() {
  let spent = 0
  for (const entry of COMPARE_MODELS) {
    const [model, effort, priceIn, priceOut] = entry
    for (const { name, max, messages, check } of casesFor(entry)) {
      const atMost = worst(inputTokens(messages), max, entry)
      if (spent + atMost > LIMIT) {
        console.log(
          `\nStopping before ${model} ${name}: ${spent} credits counted, it could add ${atMost} and pass ${LIMIT}.`
        )
        return
      }
      const reply = await post(
        CHAT_URL,
        { Authorization: `Bearer ${key}` },
        {
          model,
          messages,
          max_completion_tokens: max,
          ...(effort && { reasoning_effort: effort }),
        }
      )
      const choice = reply.json?.choices?.[0]
      const answer = clean(choice?.message?.content ?? "")
      const usage = reply.json?.usage ?? null
      // A refused request (4xx) is free; anything else unknown counts in full.
      spent += usage
        ? Math.ceil(
            usage.prompt_tokens * priceIn + usage.completion_tokens * priceOut
          )
        : reply.status >= 400 && reply.status < 500
          ? 0
          : atMost
      const result = {
        at: reply.at,
        model,
        reasoningEffort: effort ?? "default",
        case: name,
        status: reply.status,
        seconds: reply.seconds,
        usage,
        finish: choice?.finish_reason ?? null,
        answer,
        check: check?.(answer),
        error: reply.error,
      }
      results.push(result)
      save()
      console.log(
        `\n== ${reply.at} ${model} effort=${result.reasoningEffort} ${name}: HTTP ${reply.status}, ${reply.seconds}s, ` +
          `in=${usage?.prompt_tokens} out=${usage?.completion_tokens} ` +
          `reasoning=${usage?.completion_tokens_details?.reasoning_tokens ?? "not reported"} finish=${result.finish}`
      )
      console.log(answer || "(empty answer)")
      if (result.check) console.log(result.check)
      if (reply.error) console.log(`error: ${reply.error}`)
      // Far enough apart to match each call with its row in Usage Records.
      await sleep(MOCK ? 0 : 6000)
    }
  }
  console.log(`\nCounted with the ceiling prices: ${spent} credits.`)
  console.log(
    "\nThe text endpoint reports no credits: read them in 1min > Usage Records, matching by the UTC time and model above."
  )
}

await probe()
console.log(`\nDone. Results: ${out}`)
