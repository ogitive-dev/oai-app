#!/usr/bin/env node
// Reads and changes the instance settings (#91) as the family admin, through the
// same rpc the app uses.
//
//   node scripts/settings.mjs get
//   node scripts/settings.mjs set patch.json     keys: contact_name, country, models,
//                                             accepted_for_minors
//
// OAI_SUPABASE_URL and OAI_SUPABASE_ANON_KEY say which instance, OAI_ADMIN_EMAIL
// who. The password comes from OAI_ADMIN_PASSWORD or is typed hidden; it is never
// an argument and never printed.
import { readFileSync } from "node:fs"
import { createInterface } from "node:readline"
import { Writable } from "node:stream"

const [command, file] = process.argv.slice(2)
const {
  OAI_SUPABASE_URL: url,
  OAI_SUPABASE_ANON_KEY: anon,
  OAI_ADMIN_EMAIL: email,
} = process.env

const fail = (message) => {
  console.error(message)
  process.exit(1)
}
if (!(command === "get" || (command === "set" && file))) {
  fail("Usage: node scripts/settings.mjs get | set <patch.json>")
}
if (!url || !anon || !email) {
  fail("Set OAI_SUPABASE_URL, OAI_SUPABASE_ANON_KEY and OAI_ADMIN_EMAIL.")
}
const patch = file ? JSON.parse(readFileSync(file, "utf8")) : undefined

function askPassword() {
  if (!process.stdin.isTTY) fail("Set OAI_ADMIN_PASSWORD or run in a terminal.")
  process.stdout.write("Password of the admin (hidden): ")
  // Readline echoes into a sink.
  const input = createInterface({
    input: process.stdin,
    output: new Writable({ write: (_, __, done) => done() }),
    terminal: true,
  })
  return new Promise((resolve) =>
    input.question("", (answer) => {
      input.close()
      process.stdout.write("\n")
      resolve(answer)
    })
  )
}

async function post(path, body, headers = {}) {
  const response = await fetch(`${url}${path}`, {
    method: "POST",
    headers: { apikey: anon, "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    fail(
      `HTTP ${response.status}: ${data?.message ?? data?.msg ?? data?.error_description ?? "request failed"}`
    )
  }
  return data
}

const session = await post("/auth/v1/token?grant_type=password", {
  email,
  password: process.env.OAI_ADMIN_PASSWORD ?? (await askPassword()),
})
const settings = await post(
  `/rest/v1/rpc/${command === "get" ? "get_settings" : "set_settings"}`,
  command === "get" ? {} : { p_patch: patch },
  {
    Authorization: `Bearer ${session.access_token}`,
    "Content-Profile": "oai",
  }
)
console.log(JSON.stringify(settings, null, 2))
