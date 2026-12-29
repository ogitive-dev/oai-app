#!/usr/bin/env node
// Sets up a new instance (#75): keys and secrets into Vault, sign-in accounts and
// members. The owner types the values into .env.setup.json (git ignores it); no
// value is printed or passed as a process argument.
//
//   node scripts/setup/setup.mjs check     what is installed and filled in
//   node scripts/setup/setup.mjs init      write an empty .env.setup.json
//   node scripts/setup/setup.mjs run       show what would be done, and where
//   node scripts/setup/setup.mjs run --apply [--replace-keys]
//   node scripts/setup/setup.mjs status    names of the secrets, and the members
import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

// Not new URL("../..", …): Vite would take that for an asset in the test.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..")
export const VALUES_FILE = ".env.setup.json"
const ROLES = ["admin", "adult", "kid"]
const LOCALES = ["sr-Latn", "sr-Cyrl", "tr", "en"]
const AGE_GROUPS = ["6-8", "9-12", "13-17"]

export const TEMPLATE = {
  _help:
    "Filled in by the owner, never by an agent. Leave unused values empty. database: one of url (the Postgres connection string of the project), ssh (host of a self-hosted server) or docker (local container).",
  database: { url: "", ssh: "", docker: "" },
  supabase_url: "",
  service_role_key: "",
  claude_key: "",
  provider_keys: {},
  review_secret: "",
  children_confirmed: false,
  members: [
    {
      email: "",
      name: "",
      role: "admin",
      locale: "sr-Latn",
      age_group: "",
      monthly_plan: 3780000,
      monthly_usd_plan: "",
      onemin_key: "",
      password: "",
      review_recipient: true,
    },
  ],
}

/** An SQL string literal. */
const quote = (value) => {
  if (String(value).includes("\0")) throw new Error("A value holds a NUL byte.")
  return `'${String(value).replaceAll("'", "''")}'`
}

/** `text` without any of the secrets, as typed or as written in SQL. */
export function redact(text, secrets) {
  let clean = String(text)
  for (const secret of secrets) {
    // A number typed without quotes must be hidden too, not crash the message.
    const value = String(secret ?? "")
    if (value.length < 4) continue
    for (const form of [value, value.replaceAll("'", "''")]) {
      clean = clean.replaceAll(form, "***")
    }
  }
  return clean
}

function secretsOf(values) {
  let password
  try {
    password = decodeURIComponent(new URL(values.database?.url).password)
  } catch {
    password = ""
  }
  return [
    values.service_role_key,
    values.claude_key,
    values.review_secret,
    values.database?.url,
    password,
    ...Object.values(values.provider_keys ?? {}),
    ...(values.members ?? []).flatMap((m) => [m.password, m.onemin_key]),
  ].filter(Boolean)
}

/** How psql is reached: command, arguments and environment, none with a secret. */
export function psqlCommand(database = {}) {
  const flags = ["-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=terse", "-qAt", "-1"]
  const inside = ["psql", "-U", "postgres", "-d", "postgres", ...flags]
  if (database.docker) {
    return {
      command: "docker",
      args: ["exec", "-i", database.docker, ...inside],
      target: `the container ${database.docker}`,
    }
  }
  if (database.ssh) {
    if (database.ssh.startsWith("-")) throw new Error("database.ssh is a host.")
    return {
      command: "ssh",
      args: [database.ssh, ["docker exec -i supabase-db", ...inside].join(" ")],
      target: `the database on ${database.ssh}`,
    }
  }
  if (database.url) {
    let url
    try {
      url = new URL(database.url)
    } catch {
      // The message of URL would repeat the string, password and all.
      throw new Error("database.url is not a connection string.")
    }
    return {
      command: "psql",
      args: flags,
      env: {
        PGHOST: url.hostname,
        PGPORT: url.port || "5432",
        PGUSER: decodeURIComponent(url.username),
        PGPASSWORD: decodeURIComponent(url.password),
        PGDATABASE: url.pathname.slice(1) || "postgres",
        PGSSLMODE: url.searchParams.get("sslmode") ?? "require",
      },
      target: `the database on ${url.hostname}`,
    }
  }
  throw new Error("Fill in database.url, database.ssh or database.docker.")
}

/** Every problem of the file at once, without repeating a value. */
export function problems(values) {
  const found = []
  const members = values.members ?? []
  if (!values.service_role_key) found.push("service_role_key is empty")
  const text = (value, field) => {
    if (value && typeof value !== "string") {
      found.push(`${field} must be text, in quotes`)
    }
  }
  for (const field of ["service_role_key", "claude_key", "review_secret"]) {
    text(values[field], field)
  }
  for (const [id, key] of Object.entries(values.provider_keys ?? {})) {
    text(key, `provider_keys.${id}`)
  }
  members.forEach((member, index) => {
    const at = `members[${index}]`
    if (!member.email?.includes("@")) found.push(`${at}.email is missing`)
    if (!member.name) found.push(`${at}.name is missing`)
    if (!ROLES.includes(member.role)) found.push(`${at}.role: ${ROLES}`)
    if (!LOCALES.includes(member.locale)) found.push(`${at}.locale: ${LOCALES}`)
    if (member.age_group && !AGE_GROUPS.includes(member.age_group)) {
      found.push(`${at}.age_group: ${AGE_GROUPS}`)
    }
    const usd = member.monthly_usd_plan
    // The column is numeric(10, 2).
    if (usd && !(Number(usd) >= 0.01 && Number(usd) <= 99_999_999.99)) {
      found.push(`${at}.monthly_usd_plan: from 0.01 to 99999999.99, or empty`)
    }
    text(member.password, `${at}.password`)
    text(member.onemin_key, `${at}.onemin_key`)
    if (member.role === "kid" && member.review_recipient) {
      found.push(`${at}: a kid cannot receive the review`)
    }
  })
  if (
    members.some((m) => m.role === "kid") &&
    values.children_confirmed !== true
  ) {
    found.push(
      "a child profile needs the owner's yes: children_confirmed must be true (playbook, step 4)"
    )
  }
  return found
}

const STATE_SQL = `select json_build_object(
  'secrets', (select coalesce(json_agg(name order by name), '[]') from vault.secrets where name like 'oai\\_%'),
  'accounts', (select coalesce(json_agg(lower(email)), '[]') from auth.users),
  'members', (select coalesce(json_agg(json_build_object('id', id, 'email', lower(email), 'name', display_name, 'role', role, 'review', review_recipient, 'usd', monthly_usd_plan) order by display_name), '[]') from oai.profiles),
  'accepted', (select coalesce((select accepted_for_minors from oai.settings), '[]'))
);`

/** What is missing, as steps that carry their value but never print it. */
export function plan(values, state, { replaceKeys = false } = {}) {
  const has = (name) => state.secrets.includes(name)
  const steps = []
  const sql = (label, statement) => steps.push({ label, sql: statement })
  const key = (name, label, statement) => {
    if (!has(name)) sql(`store ${label}`, statement)
    else if (replaceKeys) sql(`replace ${label}`, statement)
  }
  if (values.claude_key) {
    key(
      "oai_claude",
      "the Claude key",
      `select oai.set_claude_key(${quote(values.claude_key)});`
    )
  }
  for (const [provider, value] of Object.entries(values.provider_keys ?? {})) {
    if (!value) continue
    key(
      `oai_provider_${provider}`,
      `the ${provider} key`,
      `select oai.set_provider_key(${quote(provider)}, ${quote(value)});`
    )
  }
  // Never replaced: the Cloudflare Worker holds the same secret.
  if (!has("oai_review_secret")) {
    steps.push({ label: "create the review secret", review: true })
  }
  // Never replaced: new keys would cut off every device.
  if (!has("oai_vapid_public") && !has("oai_vapid_private")) {
    steps.push({ label: "create the keys of the notifications", vapid: true })
  }
  for (const member of values.members ?? []) {
    const email = member.email.trim().toLowerCase()
    const existing = state.members.find((m) => m.email === email)
    if (!state.accounts.includes(email)) {
      // Supabase refuses a shorter one, halfway through the writes.
      if (String(member.password ?? "").length < 6) {
        throw new Error(
          `The new account ${email} needs a password of at least 6 characters.`
        )
      }
      steps.push({ label: `create the account ${email}`, account: member })
    }
    if (!existing) {
      sql(
        `add ${member.name} (${member.role})`,
        `select oai.add_member(p_email => ${quote(email)}, p_display_name => ${quote(member.name)}, p_role => ${quote(member.role)}, p_onemin_key => ${member.onemin_key ? quote(member.onemin_key) : "null"}, p_ui_locale => ${quote(member.locale)}, p_monthly_plan => ${Number(member.monthly_plan) || 3780000}, p_age_group => ${member.age_group ? quote(member.age_group) : "null"});`
      )
    } else if (member.onemin_key) {
      key(
        `oai_onemin_${existing.id}`,
        `the 1min key of ${member.name}`,
        `select oai.set_onemin_key(${quote(email)}, ${quote(member.onemin_key)});`
      )
    }
    // Empty keeps the database's own default, 20 USD.
    const usd = Number(member.monthly_usd_plan)
    if (usd && usd !== Number(existing?.usd ?? 20)) {
      sql(
        `set the dollar plan of ${member.name} to ${usd}`,
        `update oai.profiles set monthly_usd_plan = ${usd} where lower(email) = ${quote(email)};`
      )
    }
    if (member.review_recipient && !existing?.review) {
      sql(
        `send the review to ${member.name}`,
        `update oai.profiles set review_recipient = true where lower(email) = ${quote(email)};`
      )
    }
  }
  return steps
}

/**
 * What the owner should know about a child before `--apply` (#95). Only reads
 * what is accepted for minors; accepting is the owner's own step.
 * `rules` come from config/: who allows minors, and who answers a kid there.
 */
export function childWarnings(values, state, { allowsMinors, kidProviders }) {
  const stored = (name) => state.secrets.includes(name)
  const claude = Boolean(values.claude_key) || stored("oai_claude")
  const may = (provider) => allowsMinors(provider, state.accepted)
  const warnings = []
  for (const member of values.members ?? []) {
    if (member.role !== "kid") continue
    const email = member.email.trim().toLowerCase()
    const existing = state.members.find((m) => m.email === email)
    const onemin =
      Boolean(member.onemin_key) || stored(`oai_onemin_${existing?.id}`)
    if (onemin && claude) {
      warnings.push(
        `${member.name} has a 1min key, so Claude is switched off for them.`
      )
    }
    // Claude answers a kid only without a 1min key (oai.get_claude_key).
    const others = kidProviders.filter(
      (id) => id !== "onemin" && id !== "claude"
    )
    const served =
      (onemin && may("onemin")) ||
      (!onemin && claude && may("claude")) ||
      others.some(
        (id) =>
          (values.provider_keys?.[id] || stored(`oai_provider_${id}`)) &&
          may(id)
      )
    if (!served) {
      warnings.push(
        `${member.name} will get no AI: no provider with a key may get a child's text.`
      )
    }
  }
  return warnings
}

async function childRules() {
  const { INSTANCE } = await import("../../config/instance.ts")
  const { allowsMinors } = await import("../../config/models.ts")
  return {
    allowsMinors,
    kidProviders: Object.values(INSTANCE.strengths.kid).map((r) => r.provider),
  }
}

function vapidSql() {
  return execFileSync(
    process.execPath,
    [join(ROOT, "scripts/oai/vapid-sql.mjs")],
    { encoding: "utf8" }
  )
}

export function realSql(command, secrets) {
  return (statement) => {
    try {
      return execFileSync(command.command, command.args, {
        input: statement,
        encoding: "utf8",
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, ...command.env },
      }).trim()
    } catch (error) {
      // psql may quote the statement it failed on.
      const literals = [...statement.matchAll(/'((?:[^']|'')+)'/g)]
      const text = redact(error.stderr || error.message, [
        ...secrets,
        ...literals.map((match) => match[1]).filter((v) => v.length > 12),
      ])
      throw new Error(`The database refused: ${text.trim()}`)
    }
  }
}

async function createAccount(deps, url, serviceKey, member) {
  const response = await deps.fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: member.email.trim().toLowerCase(),
      password: member.password,
      email_confirm: true,
    }),
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new Error(
      `The account ${member.email} was refused: HTTP ${response.status} ${data?.msg ?? data?.message ?? ""}`
    )
  }
}

const showState = (log, state) => {
  log(`Secrets in Vault: ${state.secrets.join(", ") || "none"}`)
  log("Members:")
  for (const m of state.members) {
    log(`  ${m.name} (${m.role})${m.review ? ", receives the review" : ""}`)
  }
}

/**
 * `run` and `status` on a filled file. `deps` are the outside world, so that the
 * test can stand in for it.
 */
export async function setup({ command, apply, replaceKeys, file }, deps) {
  const values = JSON.parse(readFileSync(file, "utf8"))
  const url = (values.supabase_url || deps.supabaseUrl).replace(/\/$/, "")
  const psql = psqlCommand(values.database)
  const sql = deps.sql ?? realSql(psql, secretsOf(values))
  try {
    if (command === "status") {
      showState(deps.log, JSON.parse(sql(STATE_SQL)))
      return
    }
    const wrong = problems(values)
    if (wrong.length) throw new Error(`${VALUES_FILE}:\n  ${wrong.join("\n  ")}`)
    if (/example\.com|^$/.test(url)) {
      throw new Error("Set supabaseUrl in config/instance.ts.")
    }
    const state = JSON.parse(sql(STATE_SQL))
    const steps = plan(values, state, { replaceKeys })
    deps.log(`Target: ${url} and ${psql.target}`)
    for (const step of steps) deps.log(`  - ${step.label}`)
    if (!steps.length) deps.log("Nothing to do.")
    for (const warning of childWarnings(values, state, await childRules())) {
      deps.log(`WARNING: ${warning}`)
    }
    if (!apply) {
      deps.log("Nothing was changed. After the owner's yes: run --apply")
      return
    }
    for (const step of steps) {
      deps.log(step.label)
      if (step.review) {
        // Kept in the file first: Cloudflare needs the same value.
        values.review_secret ||= randomBytes(32).toString("base64url")
        writeFileSync(file, `${JSON.stringify(values, null, 2)}\n`)
        chmodSync(file, 0o600)
        sql(
          `select vault.create_secret(${quote(values.review_secret)}, 'oai_review_secret');`
        )
      } else if (step.vapid) {
        sql(vapidSql())
      } else if (step.account) {
        await createAccount(deps, url, values.service_role_key, step.account)
      } else {
        sql(step.sql)
      }
    }
    showState(deps.log, JSON.parse(sql(STATE_SQL)))
    const publicKey = sql(
      "select decrypted_secret from vault.decrypted_secrets where name = 'oai_vapid_public';"
    )
    deps.log(`VITE_OAI_VAPID_PUBLIC (public): ${publicKey}`)
    deps.log(
      values.review_secret
        ? `OAI_REVIEW_SECRET for Cloudflare: the field review_secret in ${VALUES_FILE}`
        : "OAI_REVIEW_SECRET: the review secret was already stored; it is the value Cloudflare already has."
    )
  } catch (error) {
    throw new Error(redact(error.message, secretsOf(values)))
  }
}

/** Git must neither track the values file nor be able to add it by accident. */
export function assertIgnored(root, git = execFileSync) {
  const quiet = { cwd: root, stdio: "ignore" }
  const succeeds = (args) => {
    try {
      git("git", args, quiet)
      return true
    } catch {
      return false
    }
  }
  if (succeeds(["ls-files", "--error-unmatch", VALUES_FILE])) {
    throw new Error(
      `${VALUES_FILE} is tracked by git: remove it from git and change every key in it.`
    )
  }
  if (!succeeds(["check-ignore", "-q", VALUES_FILE])) {
    throw new Error(`${VALUES_FILE} is not in .gitignore.`)
  }
}

async function checkEnvironment(log) {
  const { INSTANCE } = await import("../../config/instance.ts")
  const { wranglerFor } = await import("../../apps/web/build/instance.ts")
  let failed = 0
  const report = (ok, label) => {
    log(`${ok ? "ok  " : "FAIL"} ${label}`)
    if (!ok) failed += 1
  }
  const version = (command) => {
    try {
      return execFileSync(command, ["--version"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim()
    } catch {
      return ""
    }
  }
  const [major, minor] = process.versions.node.split(".").map(Number)
  report(
    major >= 24 || (major === 22 && minor >= 18),
    `Node ${process.versions.node}`
  )
  report(version("pnpm") !== "", "pnpm")
  const supabase = version("supabase")
  report(
    supabase === "" || supabase.startsWith("2.95."),
    supabase
      ? `Supabase CLI ${supabase} (2.95.x)`
      : "Supabase CLI not installed: use pnpm dlx supabase@2.95.4"
  )
  log(
    version("psql")
      ? "ok   psql"
      : "note psql is missing: needed for database.url"
  )
  const wrangler = readFileSync(join(ROOT, "apps/web/wrangler.jsonc"), "utf8")
  let agrees = false
  let problem
  try {
    agrees = wranglerFor(wrangler, INSTANCE) === wrangler
  } catch (error) {
    problem = error.message
  }
  for (const [name, value] of [
    ["domain", INSTANCE.domain],
    ["supabaseUrl", INSTANCE.supabaseUrl],
  ]) {
    // A refused address is reported once, below, with the reason.
    if (name === "domain" && problem) continue
    report(
      Boolean(value) && !value.includes("example.com"),
      `config/instance.ts ${name}: ${value}`
    )
  }
  report(
    agrees,
    problem ?? "apps/web/wrangler.jsonc agrees (else: pnpm instance)"
  )
  return failed
}

async function main([command, ...flags]) {
  const file = join(ROOT, VALUES_FILE)
  if (command === "check") {
    process.exitCode = (await checkEnvironment(console.log)) ? 1 : 0
    return
  }
  if (!["init", "run", "status"].includes(command)) {
    throw new Error(
      "Usage: node scripts/setup/setup.mjs check|init|run [--apply] [--replace-keys]|status"
    )
  }
  assertIgnored(ROOT)
  if (command === "init") {
    if (existsSync(file)) throw new Error(`${VALUES_FILE} is already there.`)
    writeFileSync(file, `${JSON.stringify(TEMPLATE, null, 2)}\n`, {
      mode: 0o600,
    })
    console.log(`Wrote ${VALUES_FILE}. The owner fills it in.`)
    return
  }
  if (!existsSync(file)) throw new Error("Run init first.")
  const { INSTANCE } = await import("../../config/instance.ts")
  await setup(
    {
      command,
      apply: flags.includes("--apply"),
      replaceKeys: flags.includes("--replace-keys"),
      file,
    },
    { supabaseUrl: INSTANCE.supabaseUrl, fetch, log: console.log }
  )
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main(process.argv.slice(2)).catch((error) => {
    // A broken file: the message of JSON.parse would quote what it read.
    console.error(
      error instanceof SyntaxError
        ? `${VALUES_FILE} is not valid JSON.`
        : error.message
    )
    process.exitCode = 1
  })
}
