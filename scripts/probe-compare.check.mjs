// Self-check of `probe-models.mjs --compare` against a mock: no real call.
//   node scripts/probe-compare.check.mjs
import assert from "node:assert"
import { spawn } from "node:child_process"
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const KEY = "fake-probe-key-123"
let calls = []
const server = createServer((request, response) => {
  let body = ""
  request.on("data", (chunk) => (body += chunk))
  request.on("end", () => {
    const sent = JSON.parse(body)
    calls.push({ auth: request.headers.authorization, ...sent })
    response.setHeader("Content-Type", "application/json")
    // Echoes the key, to prove it is masked.
    response.end(
      JSON.stringify({
        choices: [{ message: { content: `ok ${KEY}` }, finish_reason: "stop" }],
        usage: {
          prompt_tokens: 100,
          completion_tokens: sent.max_completion_tokens,
          completion_tokens_details: { reasoning_tokens: 7 },
        },
      })
    )
  })
})
await new Promise((done) => server.listen(0, "127.0.0.1", done))

async function run(input, limit) {
  calls = []
  const home = mkdtempSync(join(tmpdir(), "probe-"))
  const child = spawn(
    process.execPath,
    [fileURLToPath(new URL("probe-models.mjs", import.meta.url)), "--compare"],
    {
      env: {
        ...process.env,
        HOME: home,
        OAI_PROBE_URL: `http://127.0.0.1:${server.address().port}`,
        ...(limit && { OAI_PROBE_LIMIT: String(limit) }),
      },
    }
  )
  let output = ""
  child.stdout.on("data", (d) => (output += d))
  child.stderr.on("data", (d) => (output += d))
  child.stdin.end(input)
  const code = await new Promise((done) => child.on("close", done))
  const folder = join(home, "oai-probe-90")
  let file = ""
  try {
    file = readFileSync(
      join(folder, readdirSync(folder)[0], "compare.json"),
      "utf8"
    )
  } catch {
    // Nothing was written.
  }
  rmSync(home, { recursive: true })
  return { code, output, file, results: file ? JSON.parse(file) : [] }
}

const none = await run("")
assert.equal(none.code, 1)
assert.equal(calls.length, 0, "no key, no call")

const all = await run(`${KEY}\n`)
assert.equal(all.code, 0, all.output)
assert.ok(!`${all.output}${all.file}`.includes(KEY), "the key is never shown")
assert.ok(calls.every((c) => c.auth === `Bearer ${KEY}`))
assert.ok(new Set(calls.map((c) => c.model)).size <= 12)
assert.equal(all.results[0].usage.completion_tokens_details.reasoning_tokens, 7)

// Every answer at its limit: the run must stop by itself under the limit.
const small = await run(`${KEY}\n`, 20_000)
assert.match(small.output, /Stopping before/)
const counted = (output) =>
  Number(
    (/(\d+) credits counted/.exec(output) ??
      /ceiling prices: (\d+)/.exec(output))[1]
  )
assert.ok(counted(small.output) <= 20_000)
assert.ok(calls.length > 0 && calls.length < all.results.length)
assert.ok(counted(all.output) <= 600_000, "the hard limit holds")

server.close()
console.log(
  `ok: ${all.results.length} calls of the full list, ${counted(all.output)} credits at most; ${calls.length} calls under a limit of 20000`
)
