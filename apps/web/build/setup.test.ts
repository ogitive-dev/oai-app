// The setup script of a new instance (#75): no secret leaves it, a second run
// changes nothing, and a child needs the owner's yes.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  assertIgnored,
  childWarnings,
  plan,
  problems,
  psqlCommand,
  realSql,
  setup,
  TEMPLATE,
  // @ts-expect-error a plain script without types
} from "../../../scripts/setup/setup.mjs"

const SECRETS = [
  "SECRET-service-role",
  "SECRET-claude'key",
  "SECRET-password-admin",
  "SECRET-onemin-kid",
  "SECRET-password-kid",
  "SECRET-db-password",
]
const [SERVICE, CLAUDE, ADMIN_PASSWORD, ONEMIN, KID_PASSWORD, DB] = SECRETS

const member = (role: string, more = {}) => ({
  email: `${role}@example.test`,
  name: role,
  role,
  locale: "sr-Latn",
  age_group: "",
  monthly_plan: 100,
  onemin_key: "",
  password: "",
  review_recipient: false,
  ...more,
})

const values = (more = {}) => ({
  ...TEMPLATE,
  database: {
    url: `postgresql://postgres:${DB}@db.example.test:5432/postgres`,
  },
  service_role_key: SERVICE,
  claude_key: CLAUDE,
  children_confirmed: true,
  members: [
    member("admin", { password: ADMIN_PASSWORD, review_recipient: true }),
    member("kid", { password: KID_PASSWORD, onemin_key: ONEMIN }),
  ],
  ...more,
})

const EMPTY = { secrets: [], accounts: [], members: [], accepted: [] }

const FULL = {
  accepted: [],
  secrets: [
    "oai_claude",
    "oai_onemin_k1",
    "oai_review_secret",
    "oai_vapid_private",
    "oai_vapid_public",
  ],
  accounts: ["admin@example.test", "kid@example.test"],
  members: [
    { id: "a1", email: "admin@example.test", role: "admin", review: true },
    { id: "k1", email: "kid@example.test", role: "kid", review: false },
  ],
}

const fileWith = (content: object) => {
  const file = join(mkdtempSync(join(tmpdir(), "oai-setup-")), "values.json")
  writeFileSync(file, JSON.stringify(content))
  return file
}

/** Runs `run --apply` against a fake database that fails at `failOn`. */
async function apply(failOn?: string, status = 200) {
  const file = fileWith(values())
  const out: string[] = []
  const statements: string[] = []
  const sql = (statement: string) => {
    statements.push(statement)
    if (failOn && statement.includes(failOn)) {
      // As loud as a database can be: the whole statement and every secret.
      throw new Error(`ERROR in ${statement} ${SECRETS.join(" ")}`)
    }
    return statement.includes("json_build_object")
      ? JSON.stringify({ ...EMPTY, members: [] })
      : "public-key"
  }
  const fetch = async () =>
    Response.json({ msg: `refused ${ADMIN_PASSWORD}` }, { status })
  try {
    await setup(
      { command: "run", apply: true, file },
      {
        sql,
        fetch,
        supabaseUrl: "https://sb.test",
        log: (line: string) => out.push(line),
      }
    )
  } catch (error) {
    out.push((error as Error).message)
  }
  return { out: out.join("\n"), statements, file }
}

describe("setup", () => {
  it.each([undefined, "set_claude_key", "add_member", "review_secret"])(
    "prints no secret when %s fails or nothing does",
    async (failOn) => {
      const { out, file } = await apply(failOn)
      const generated = JSON.parse(readFileSync(file, "utf8")).review_secret
      for (const secret of [...SECRETS, generated].filter(Boolean)) {
        expect(out).not.toContain(secret)
      }
      expect(out).toContain("Target: https://sb.test")
    }
  )

  it("prints no password when the sign-in server refuses", async () => {
    const { out } = await apply(undefined, 422)
    expect(out).toContain("HTTP 422")
    expect(out).not.toContain("SECRET")
  })

  it("keeps the review secret for Cloudflare in the file", async () => {
    const { statements, file } = await apply()
    const kept = JSON.parse(readFileSync(file, "utf8")).review_secret
    expect(kept).toHaveLength(43)
    expect(statements.join()).toContain(kept)
  })

  it("hides the statement that psql quotes back", () => {
    const failing = {
      command: process.execPath,
      args: ["-e", "process.stdin.pipe(process.stderr); process.exitCode = 1"],
    }
    const run = realSql(failing, [])
    expect(() => run("select 'an-unlisted-private-key';")).toThrow("***")
    expect(() => run("select 'an-unlisted-private-key';")).not.toThrow(
      "private-key"
    )
  })

  it.each([
    { url: `postgresql://postgres:${DB}@db.example.test/postgres` },
    { ssh: "supabase" },
    { docker: "supabase_db_x" },
  ])("puts no secret into the arguments of %o", (database) => {
    expect(JSON.stringify(psqlCommand(database).args)).not.toContain("SECRET")
  })

  it("does everything once, and nothing the second time", () => {
    const labels = plan(values(), EMPTY).map((s: { label: string }) => s.label)
    expect(labels).toEqual([
      "store the Claude key",
      "create the review secret",
      "create the keys of the notifications",
      "create the account admin@example.test",
      "add admin (admin)",
      "send the review to admin",
      "create the account kid@example.test",
      "add kid (kid)",
    ])
    expect(plan(values(), FULL)).toEqual([])
  })

  it("replaces a key only when asked, never the other secrets", () => {
    const steps = plan(values(), FULL, { replaceKeys: true })
    expect(steps.map((s: { label: string }) => s.label)).toEqual([
      "replace the Claude key",
      "replace the 1min key of kid",
    ])
  })

  it("adds a member without a 1min key", () => {
    const steps = plan(values({ members: [member("adult")] }), {
      ...FULL,
      accounts: ["adult@example.test"],
    })
    expect(steps[0].sql).toContain("p_onemin_key => null")
  })

  it("writes a dollar plan only when it differs", () => {
    const withPlan = (monthly_usd_plan: number | string) =>
      values({ members: [member("adult", { monthly_usd_plan })] })
    const stored = (usd: number) => ({
      ...FULL,
      accounts: ["adult@example.test"],
      members: [{ id: "d1", email: "adult@example.test", usd }],
    })
    const labels = (steps: { label: string }[]) => steps.map((s) => s.label)

    expect(labels(plan(withPlan(5), stored(20)))).toEqual([
      "set the dollar plan of adult to 5",
    ])
    expect(plan(withPlan(5), stored(20))[0].sql).toContain(
      "set monthly_usd_plan = 5"
    )
    expect(plan(withPlan(5), stored(5))).toEqual([])
    expect(plan(withPlan(""), stored(7))).toEqual([])
    expect(plan(withPlan(20), stored(20))).toEqual([])
    // A new member has the database's 20 until the file says otherwise.
    const added = plan(withPlan(""), {
      ...stored(20),
      members: [],
    })
    expect(labels(added)).toEqual(["add adult (adult)"])
    expect(problems(withPlan(-1))).toEqual([
      expect.stringContaining("monthly_usd_plan"),
    ])
  })

  it.each([
    // onemin key, Claude key, accepted, expected warnings
    [true, true, [], ["Claude is switched off", "will get no AI"]],
    [true, true, ["onemin"], ["Claude is switched off"]],
    [true, false, [], ["will get no AI"]],
    [false, true, [], []],
    [false, false, ["onemin"], ["will get no AI"]],
  ])(
    "warns about a child (1min %s, Claude %s, accepted %o)",
    (onemin, claude, accepted, expected) => {
      const file = values({
        claude_key: claude ? CLAUDE : "",
        members: [member("kid", { onemin_key: onemin ? ONEMIN : "" })],
      })
      const warnings = childWarnings(
        file,
        { ...EMPTY, accepted },
        {
          allowsMinors: (id: string, ok: string[]) =>
            id === "claude" || ok.includes(id),
          kidProviders: ["onemin"],
        }
      )
      expect(warnings).toEqual(
        expected.map((text) => expect.stringContaining(text))
      )
      expect(warnings.join()).not.toContain("SECRET")
    }
  )

  it("prints the warning with the plan, before anything is written", async () => {
    const out: string[] = []
    const statements: string[] = []
    await setup(
      { command: "run", file: fileWith(values()) },
      {
        supabaseUrl: "https://sb.test",
        log: (line: string) => out.push(line),
        sql: (statement: string) => {
          statements.push(statement)
          return JSON.stringify(EMPTY)
        },
      }
    )
    expect(out.join("\n")).toContain("WARNING: kid has a 1min key")
    expect(statements).toHaveLength(1)
  })

  it("refuses a short password before anything is written", async () => {
    const file = values({ members: [member("admin", { password: "Ab1x!" })] })
    expect(() => plan(file, EMPTY)).toThrow("at least 6 characters")
    expect(() => plan(file, EMPTY)).not.toThrow("Ab1x!")
    // An account that exists keeps the password it has.
    expect(() => plan(file, FULL)).not.toThrow()
    const statements: string[] = []
    await expect(
      setup(
        { command: "run", apply: true, file: fileWith(file) },
        {
          supabaseUrl: "https://sb.test",
          log: () => {},
          sql: (statement: string) => {
            statements.push(statement)
            return JSON.stringify(EMPTY)
          },
        }
      )
    ).rejects.toThrow("at least 6 characters")
    expect(statements).toHaveLength(1)
  })

  it.each([
    ["", "already stored"],
    ["a-secret-typed-before", "the field review_secret"],
  ])(
    'says where the review secret is when the field holds "%s"',
    async (review_secret, expected) => {
      const out: string[] = []
      await setup(
        {
          command: "run",
          apply: true,
          file: fileWith(values({ review_secret, members: [] })),
        },
        {
          supabaseUrl: "https://sb.test",
          log: (line: string) => out.push(line),
          sql: () => JSON.stringify({ ...FULL, members: [] }),
        }
      )
      expect(out.join()).toContain(expected)
    }
  )

  it.each(["Infinity", "1e999", 1e9, 0.001, -1])(
    "refuses the dollar plan %s before anything is written",
    (monthly_usd_plan) => {
      const file = values({ members: [member("adult", { monthly_usd_plan })] })
      expect(problems(file)).toEqual([
        expect.stringContaining("monthly_usd_plan"),
      ])
    }
  )

  it("refuses a key or a password typed as a number, without repeating it", async () => {
    const statements: string[] = []
    const file = values({
      claude_key: 918273645,
      provider_keys: { openrouter: 564738291 },
      members: [member("admin", { password: 1234567, onemin_key: 7654321 })],
    })
    const failure = await setup(
      { command: "run", apply: true, file: fileWith(file) },
      {
        supabaseUrl: "https://sb.test",
        log: () => {},
        sql: (statement: string) => {
          statements.push(statement)
          return JSON.stringify(EMPTY)
        },
      }
    ).then(
      () => "",
      (error: Error) => error.message
    )
    for (const field of [
      "claude_key",
      "openrouter",
      "password",
      "onemin_key",
    ]) {
      expect(failure).toContain(field)
    }
    expect(failure).not.toMatch(/918273645|564738291|1234567|7654321/)
    expect(statements).toEqual([])
  })

  it("needs the owner's yes for a child", () => {
    expect(problems(values())).toEqual([])
    expect(problems(values({ children_confirmed: false }))).toEqual([
      expect.stringContaining("children_confirmed"),
    ])
  })

  it("never writes who is accepted for children", async () => {
    const { statements } = await apply()
    // The state query reads it; nothing writes it.
    expect(statements.join()).not.toMatch(
      /(update|insert into)\s+oai\.settings|set_settings/i
    )
    expect(
      statements.filter((s) => !s.includes("json_build_object")).join()
    ).not.toContain("accepted_for_minors")
  })

  it("refuses a values file that git tracks or would add", () => {
    const git = (failing: string) => (_: string, args: string[]) => {
      if (args[0] === failing) throw new Error("exit 1")
    }
    expect(() => assertIgnored(".", git("none"))).toThrow("tracked")
    expect(() => assertIgnored(".", git("check-ignore"))).toThrow("tracked")
    expect(() => assertIgnored(".", git("ls-files"))).not.toThrow()
  })
})
