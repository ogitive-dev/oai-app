// Accounts and rows in the LOCAL stack. Every test gets a member of its own, so
// the tests can run at the same time and leave nothing behind.

import { test as base } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { STACK_URL } from "../target.ts"

export interface Member {
  id: string
  email: string
  password: string
}

export interface MemberOptions {
  /** "kid" if left out: the one the app is built for. */
  role?: "admin" | "kid"
  /** Credits per month. */
  plan?: number
}

/** A request with the service key, which row level security does not stop. */
async function call<T>(
  path: string,
  method = "GET",
  body?: unknown
): Promise<T> {
  const key = process.env.E2E_SERVICE_KEY!
  const response = await fetch(STACK_URL + path, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "Accept-Profile": "oai",
      "Content-Profile": "oai",
      Prefer: "return=representation",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`${method} ${path}: ${response.status} ${text}`)
  }
  return (text ? JSON.parse(text) : null) as T
}

/** As `postgres`, the only one who may add a member and a key (D-012). */
function sql(statements: string) {
  execFileSync(
    "docker",
    // prettier-ignore
    ["exec", "-i", "supabase_db_oai-app", "psql", "-U", "postgres", "-d", "postgres", "-q", "-v", "ON_ERROR_STOP=1"],
    { input: statements, stdio: ["pipe", "ignore", "pipe"] }
  )
}

export const rows = <T = Record<string, unknown>>(query: string) =>
  call<T[]>(`/rest/v1/${query}`)

/** A conversation of `daysAgo`, with its messages in the given order. */
export async function seedThread(
  member: Member,
  title: string,
  daysAgo: number,
  texts: [question: string, answer: string]
) {
  const start = Date.now() - daysAgo * 86_400_000
  const at = (seconds: number) => new Date(start + seconds * 1000).toISOString()
  const [{ id }] = await call<{ id: string }[]>("/rest/v1/threads", "POST", {
    owner_id: member.id,
    title,
    created_at: at(0),
  })
  await call(
    "/rest/v1/messages",
    "POST",
    texts.map((content, index) => ({
      thread_id: id,
      role: index === 0 ? "user" : "assistant",
      content,
      created_at: at(index),
    }))
  )
  // The new messages have just moved it to today.
  await call(`/rest/v1/threads?id=eq.${id}`, "PATCH", { updated_at: at(1) })
  return id
}

/** Writes down spending of today. */
export const spend = (member: Member, credits: number) =>
  call("/rest/v1/usage", "POST", {
    profile_id: member.id,
    model: "gpt-5.4-mini",
    credits,
  })

/** The names of the drawn pictures of a conversation, in Storage. */
export async function pictures(ownerId: string, threadId: string) {
  const files = await call<{ name: string }[]>(
    "/storage/v1/object/list/oai-images",
    "POST",
    { prefix: `${ownerId}/${threadId}` }
  )
  return files.map((file) => file.name)
}

/** Deleting the rows leaves the files in Storage (ADR-004). */
async function removePictures(id: string) {
  for (const thread of await rows<{ id: string }>(
    `threads?owner_id=eq.${id}&select=id`
  )) {
    const folder = `${id}/${thread.id}`
    const names = await pictures(id, thread.id)
    if (names.length === 0) continue
    await call("/storage/v1/object/oai-images", "DELETE", {
      prefixes: names.map((name) => `${folder}/${name}`),
    })
  }
}

export const test = base.extend<{
  join: (options?: MemberOptions) => Promise<Member>
}>({
  // eslint-disable-next-line no-empty-pattern
  join: async ({}, use) => {
    const ids: string[] = []

    await use(async ({ role = "kid", plan = 3_780_000 } = {}) => {
      const email = `e2e-${randomUUID()}@example.test`
      const password = "local-dev-only"
      const { id } = await call<{ id: string }>(
        "/auth/v1/admin/users",
        "POST",
        { email, password, email_confirm: true }
      )
      ids.push(id)
      sql(
        `select oai.add_member('${email}', 'Luka', '${role}', 'fake-onemin-key-e2e', 'sr-Latn', ${plan});`
      )
      return { id, email, password }
    })

    // Their profile, conversations and usage go with them.
    for (const id of ids) {
      await removePictures(id)
      sql(
        `delete from vault.secrets where name = 'oai_onemin_${id}';
         delete from auth.users where id = '${id}';`
      )
    }
  },
})
