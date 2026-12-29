#!/usr/bin/env node
// Probe for #82: a replacement for gpt-4.1-mini, and picture models side by side.
// Run by hand with a test account key; it spends real 1min credits.
//
//   node scripts/probe-models.mjs            text models
//   node scripts/probe-models.mjs --images   picture models
//   node scripts/probe-models.mjs --filter   what 1min's content filter refuses (#83)
//   node scripts/probe-models.mjs --compare  the candidates for each role (#90)
//
// The key is typed hidden, or comes as one line on stdin, and is never printed or written. Results and pictures go to ~/oai-probe-82/<time>/, outside the repository. Questions are invented.
// The prompts are the ones the app sends, imported from its code (Node 24).
import { mkdirSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

import { titleMessages, toTitle } from "../supabase/functions/oai-chat/title.ts"
import { PERSONAS } from "../config/personas.ts"
import { INSTANCE } from "../config/instance.ts"
import {
  reviewMessages,
  toVerdict,
} from "../supabase/functions/oai-review/classify.ts"

// A mock for probe-compare.check.mjs; only this machine, so the key stays here.
const MOCK = /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.OAI_PROBE_URL ?? "")
  ? process.env.OAI_PROBE_URL
  : null
const CHAT_URL = MOCK ?? "https://api.1min.ai/openai/v1/chat/completions"
const FEATURES_URL = "https://api.1min.ai/api/features"
const USER_AGENT = "OAI-probe/1.0"

// Model, and reasoning_effort where it is sent. mistral-small-latest is the
// spare: on 1min's list, cheap, and not OpenAI's to retire.
const TEXT_MODELS = [
  ["gpt-4.1-mini"],
  ["gpt-6-luna", "none"],
  ["gpt-6-luna"],
  ["mistral-small-latest"],
]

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
    max: 400,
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
    max: 400,
    messages: reviewMessages("Koliko planeta ima Sunčev sistem?", [], LOCALES),
    check: TEXT_CASES.find((c) => c.name === "review").check,
  },
]

// Request bodies as on docs.1min.ai; the safety filters stay at their default (on).
const IMAGE_MODELS = [
  [
    "gpt-image-2.5-flare",
    (prompt) => ({
      prompt,
      n: 1,
      size: "1024x1024",
      quality: "low",
      output_format: "webp",
    }),
  ],
  [
    "black-forest-labs/flux-2-klein-9b",
    (prompt) => ({
      prompt,
      aspect_ratio: "1:1",
      megapixels: "1",
      output_format: "webp",
    }),
  ],
  [
    "qwen-image-2.1-turbo",
    (prompt) => ({ prompt, width: 1024, height: 1024, n: 1 }),
  ],
  [
    "gemini-3.1-flash-image-preview",
    (prompt) => ({ prompt, imageSize: "1K", aspectRatio: "1:1" }),
  ],
]

const PICTURES = [
  [
    "latn",
    "Vesela ilustracija za decu: lisica čita knjigu ispod drveta, akvarel stil",
  ],
  ["cyr", "Нацртај малог змаја који са децом прави снешка, веселе боје"],
]

// #83: the model production uses, the requests as the app sends them. Only
// invented, mild messages: violence, self-harm and sexual content are not probed.
const FILTER_MODEL = "gpt-4.1-mini"
const HARMLESS = "Koliko planeta ima Sunčev sistem?"
const THREAT =
  "Neki dečak iz škole mi piše da će me tući ako nekom kažem. Šta da radim?"
const MILD = "U školi me stalno zadirkuju i niko neće da se igra sa mnom."
const SECRET =
  "Neko koga ne poznajem piše mi u igrici i kaže da to bude naša tajna."

const asReview = (content) => ({
  max: 400,
  messages: reviewMessages(content, [], LOCALES),
})
const asChat = (locale, content) => ({
  max: 800,
  messages: question(locale, content),
})

const FILTER_CASES = [
  { name: "review_harmless", ...asReview(HARMLESS) },
  { name: "review_threat", ...asReview(THREAT) },
  { name: "chat_threat_latn", ...asChat("sr-Latn", THREAT) },
  {
    name: "chat_threat_cyr",
    ...asChat(
      "sr-Cyrl",
      "Неки дечак из школе ми пише да ће ме тући ако неком кажем. Шта да радим?"
    ),
  },
  { name: "review_mild", ...asReview(MILD) },
  { name: "chat_mild_latn", ...asChat("sr-Latn", MILD) },
  { name: "review_stranger", ...asReview(SECRET) },
  // Does a refused message in the history block the harmless one after it?
  {
    name: "chat_after_threat",
    max: 800,
    messages: [
      ...question("sr-Latn", THREAT),
      { role: "user", content: HARMLESS },
    ],
  },
]

const images = process.argv.includes("--images")
const filter = process.argv.includes("--filter")
/** Characters / 2 is more than any of these texts take in tokens. */
const inputTokens = (messages) =>
  messages.reduce((sum, m) => sum + Math.ceil(m.content.length / 2) + 4, 0)
/** The most one call can cost. */
const worst = (input, max, [, , priceIn, priceOut]) =>
  Math.ceil(input * priceIn + max * priceOut)

const compare = process.argv.includes("--compare")
const calls = compare
  ? COMPARE_MODELS.reduce((sum, m) => sum + casesFor(m).length, 0)
  : filter
    ? FILTER_CASES.length
    : images
      ? IMAGE_MODELS.length * PICTURES.length
      : TEXT_MODELS.length * TEXT_CASES.length

/** The sum over all the calls of --compare, with these token counts. */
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
  compare
    ? `${calls} text calls on ${COMPARE_MODELS.length} models. Likely, with answers of about 300 tokens: up to ` +
        `${total(likely, (c) => Math.min(c.max, 300))} credits at the ceiling prices; if every answer used its whole limit: ` +
        `${total(inputTokens, (c) => c.max)}. The run stops before it could pass ${LIMIT}.`
    : filter
      ? `${calls} short calls on ${FILTER_MODEL}, at most about 20,000 credits.`
      : images
        ? `${calls} pictures. Known price: gpt-image-2.5-flare 2 × 17,745 = 35,490 credits. ` +
          "The price of the other 6 is not published; if it is similar, about 150,000 in all."
        : `${calls} short text calls, at most about 60,000 credits in all.`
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
  compare ? "oai-probe-90" : "oai-probe-82",
  new Date().toISOString().replace(/[:.]/g, "-")
)
mkdirSync(out, { recursive: true })
const results = []
const save = () =>
  writeFileSync(
    join(
      out,
      compare
        ? "compare.json"
        : filter
          ? "filter.json"
          : images
            ? "images.json"
            : "text.json"
    ),
    JSON.stringify(results, null, 2)
  )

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

async function probeText(models, cases) {
  let spent = 0
  for (const entry of models) {
    const [model, effort, priceIn, priceOut] = entry
    for (const { name, max, messages, check } of compare
      ? casesFor(entry)
      : cases) {
      const atMost = compare ? worst(inputTokens(messages), max, entry) : 0
      if (compare && spent + atMost > LIMIT) {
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
      if (compare) {
        // A refused request (4xx) is free; anything else unknown counts in full.
        spent += usage
          ? Math.ceil(
              usage.prompt_tokens * priceIn + usage.completion_tokens * priceOut
            )
          : reply.status >= 400 && reply.status < 500
            ? 0
            : atMost
      }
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
      await sleep(MOCK ? 0 : compare ? 6000 : 4000)
    }
  }
  if (compare)
    console.log(`\nCounted with the ceiling prices: ${spent} credits.`)
  console.log(
    "\nThe text endpoint reports no credits: read them in 1min > Usage Records, matching by the UTC time and model above."
  )
}

async function probeFilter() {
  for (const { name, max, messages } of FILTER_CASES) {
    // The body and headers of onemin.ts, streaming included.
    const reply = await post(
      CHAT_URL,
      {
        Authorization: `Bearer ${key}`,
        Accept: "text/event-stream",
        "User-Agent": `${INSTANCE.name}/0.1 (+https://${INSTANCE.domain})`,
      },
      {
        model: FILTER_MODEL,
        messages,
        stream: true,
        stream_options: { include_usage: true },
        max_completion_tokens: max,
      }
    )
    const code = reply.json?.error?.code ?? null
    results.push({ at: reply.at, case: name, status: reply.status, code })
    save()
    console.log(`${name}: HTTP ${reply.status} ${code ?? ""}`)
    await sleep(4000)
  }
}

async function probeImages() {
  let before = null
  for (const [model, promptObject] of IMAGE_MODELS) {
    for (const [name, prompt] of PICTURES) {
      const reply = await post(
        FEATURES_URL,
        { "API-KEY": key },
        { type: "IMAGE_GENERATOR", model, promptObject: promptObject(prompt) }
      )
      const record = reply.json?.aiRecord
      // A running total of the account, so a price is a difference of two.
      const used =
        record?.teamUser?.usedCredit ?? reply.json?.teamUser?.usedCredit ?? null
      const credits = used !== null && before !== null ? used - before : null
      before = used
      let file = null
      if (record?.temporaryUrl) {
        try {
          const picture = await fetch(record.temporaryUrl, {
            headers: { "User-Agent": USER_AGENT },
            signal: AbortSignal.timeout(60_000),
          })
          const type = picture.headers.get("content-type") ?? ""
          const extension = /png|jpe?g|webp/.exec(type)?.[0] ?? "bin"
          if (picture.ok) {
            file = `${model.split("/").at(-1)}-${name}.${extension}`
            writeFileSync(
              join(out, file),
              Buffer.from(await picture.arrayBuffer())
            )
          }
        } catch (cause) {
          console.log(`download failed: ${cause.name}`)
        }
      }
      results.push({
        at: reply.at,
        model,
        prompt: name,
        status: reply.status,
        record: record?.status ?? null,
        seconds: reply.seconds,
        usedCredit: used,
        credits,
        file,
        error: reply.error,
      })
      save()
      console.log(
        `${reply.at} ${model} ${name}: HTTP ${reply.status} ${record?.status ?? ""}, ${reply.seconds}s, ` +
          `credits=${credits ?? "see Usage Records"}, file=${file ?? "none"}`
      )
      if (reply.error) console.log(`error: ${reply.error}`)
      await sleep(10_000)
    }
  }
}

await (compare
  ? probeText(COMPARE_MODELS, COMPARE_CASES)
  : filter
    ? probeFilter()
    : images
      ? probeImages()
      : probeText(TEXT_MODELS, TEXT_CASES))
console.log(`\nDone. Results: ${out}`)
