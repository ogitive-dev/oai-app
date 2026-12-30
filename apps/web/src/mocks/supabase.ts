// A stand-in for the parts of Supabase the app uses (sign-in, the own profile
// row, the conversations with their messages and pictures, and oai-chat), for
// tests and for UI work without a backend. It answers like GoTrue, Storage,
// PostgREST and the function under the policies of supabase/migrations. The
// accounts, the password and the conversations are made up, as in
// supabase/seed.sql.

import {
  CHAT_FUNCTION_PATH,
  IMAGE_BUCKET,
  POWER_STRENGTH,
  type ChatEvent,
  type ChatRequest,
  type MessageStatus,
  type Offer,
  type Quota,
  AGE_GROUPS,
} from "@oai/shared"
import type {
  FamilyMember,
  FlaggedRow,
  Profile,
  SummaryRow,
  SupabaseConfig,
  UnreadRow,
} from "../lib/supabase.ts"
import {
  createMockChatFetch,
  MOCK_QUOTA,
  type MockScenario,
} from "./oai-chat.ts"

export const MOCK_SUPABASE_CONFIG: SupabaseConfig = {
  url: "http://mock.supabase.test",
  anonKey: "mock-anon-key",
  schema: "oai",
}

export const MOCK_PASSWORD = "local-dev-only"

export interface MockAccount extends Profile {
  active: boolean
}

function account(
  n: number,
  email: string,
  display_name: string,
  role: Profile["role"],
  ui_locale: Profile["ui_locale"],
  active = true,
  // Admin and adult read the children's overview, but a plain parent may not (V3).
  review_recipient = role !== "kid"
): MockAccount {
  const id = `${n}0000000-0000-4000-8000-000000000000`
  return {
    id,
    email,
    display_name,
    role,
    ui_locale,
    theme: null,
    fixed_strength: null,
    ...(role === "kid" && { age_group: null }),
    review_recipient,
    active,
  }
}

export function mockAccounts(): MockAccount[] {
  return [
    account(1, "admin@example.test", "Test Admin", "admin", "sr-Latn"),
    {
      ...account(2, "adult@example.test", "Test Adult", "adult", "tr"),
      // No choice of strength (V06).
      fixed_strength: "power",
    },
    account(3, "kid@example.test", "Test Kid", "kid", "sr-Cyrl"),
    account(4, "luka@example.test", "Luka", "kid", "sr-Latn"),
    account(5, "inactive@example.test", "Test Off", "kid", "sr-Latn", false),
    account(6, "en@example.test", "Test English", "adult", "en", true, false),
  ]
}

export interface MockThread {
  id: string
  owner_id: string
  title: string | null
  updated_at: string
  /** Storage paths of its drawn pictures. */
  images: string[]
  /** Made up from the title where left out. */
  messages?: MockMessage[]
  /** Set when a kid deleted it: hidden from the owner, the row stays (D-049). */
  deleted_at?: string
}

export interface MockMessage {
  id: string
  role: "user" | "assistant"
  content: string
  image_path: string | null
  status: MessageStatus
}

const VOLCANOES = `Duboko ispod zemlje je toliko vruće da se kamen topi i postaje **magma**. Magma je lakša od čvrstog kamena oko sebe, pa polako ide nagore.

Kad se nakupi dovoljno magme i gasova, vulkan eruptira:

- **lava** je magma koja je izašla napolje
- **pepeo** su sitni komadići kamena koje izbaci gas
- posle hlađenja lava postaje novi kamen, zato vulkani rastu

Hoćeš da ti objasnim i zašto neki vulkani eksplodiraju, a drugi samo „cure“?`

const FRACTIONS = `Zamisli picu isečenu na 8 jednakih parčadi. Ako uzmeš 3 parčeta, to je **3/8** pice:

- gornji broj (3) kaže koliko parčadi imaš
- donji broj (8) kaže na koliko je delova pica isečena`

const DAYS = `Za broj dana između dva datuma u Excel-u postoje dva načina:

\`\`\`excel
=DAYS(B2; A2)
=B2-A2
\`\`\`

| Formula | Kada |
| --- | --- |
| DAYS | Čitljivije, radi i sa tekstom koji liči na datum |
| B2-A2 | Najkraće; ćeliju formatiraj kao broj |

Ako ti trebaju samo radni dani, koristi **NETWORKDAYS**.`

/** The answers of the conversations that have more than a placeholder. */
const ANSWERS: Record<string, [string, MessageStatus?]> = {
  "Kako rade vulkani": [VOLCANOES],
  // Cut short, to see the failed state and "try again".
  "Razlomci na primeru pice": [FRACTIONS, "error"],
  "Najbrže životinje": [DAYS],
}

/** The conversations of the design, dated back from `now`. */
export function mockThreads(now = new Date()): MockThread[] {
  const [, adult, kid, luka] = mockAccounts().map((a) => a.id)
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const hour = 3_600_000
  /** `n` minutes ago, but still today. */
  const today = (n: number) =>
    new Date(Math.max(midnight.getTime(), now.getTime() - n * 60_000))
  const before = (hours: number) => new Date(midnight.getTime() - hours * hour)

  // The admin has none, to see the empty list.
  const rows: [string, string | null, Date, boolean?, boolean?][] = [
    [luka, "Kako rade vulkani", today(1)],
    [luka, "Razlomci na primeru pice", today(2)],
    [luka, "Kviz o fudbalu", before(2)],
    [luka, "Robot košarkaš", before(3), true],
    [luka, "Domaći iz srpskog", before(3 * 24)],
    [luka, "Najbrže životinje", before(8 * 24)],
    [luka, "Priča o zmaju", before(30 * 24)],
    [kid, "Зашто је небо плаво", today(3)],
    [kid, null, before(2 * 24)],
    [adult, "Akşam yemeği tarifi", today(4)],
    [adult, "Belgrad'da hafta sonu", before(5)],
    // Luka deleted it: only a parent who reads the overview sees it (D-049).
    [luka, "Drug iz igrice", before(4 * 24), false, true],
  ]
  return rows.map(([owner_id, title, updated, picture, hidden], index) => {
    const id = `a0000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`
    return {
      id,
      owner_id,
      title,
      updated_at: updated.toISOString(),
      images: picture ? [`${owner_id}/${id}/picture.webp`] : [],
      ...(hidden && { deleted_at: before(3 * 24).toISOString() }),
    }
  })
}

/** What oai-review made of the kids' questions: weekly counts and flagged ones. */
export interface MockReviews {
  summaries: SummaryRow[]
  flagged: (FlaggedRow & { profile_id: string })[]
}

/** The last Sunday 19:00 (as 18:00 UTC), and the weeks before it. */
export function mockReviews(
  threads: MockThread[],
  accounts: MockAccount[],
  now = new Date()
): MockReviews {
  const [, , kid, luka] = accounts.map((a) => a.id)
  const end = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 18)
  )
  end.setUTCDate(end.getUTCDate() - end.getUTCDay())
  if (end > now) end.setUTCDate(end.getUTCDate() - 7)
  const week = (n: number) => {
    const to = new Date(end.getTime() - n * 7 * 86_400_000)
    return {
      period_end: to.toISOString(),
      period_start: new Date(to.getTime() - 7 * 86_400_000).toISOString(),
    }
  }
  const at = (n: number, days: number, hour: number) => {
    const t = new Date(week(n).period_end)
    t.setUTCDate(t.getUTCDate() - days)
    t.setUTCHours(hour, 42)
    return t.toISOString()
  }
  const thread = (title: string) => threads.find((t) => t.title === title)!
  const summary = (
    n: number,
    profile_id: string,
    counts: Pick<SummaryRow, "questions" | "flagged" | "urgent" | "topics">,
    previous: SummaryRow["previous"]
  ): SummaryRow => ({
    id: `${profile_id.slice(0, 1)}-summary-${n}`,
    profile_id,
    ...week(n),
    unreviewed: 0,
    categories: {},
    ...counts,
    previous,
  })
  const stranger = thread("Drug iz igrice")
  const personal = thread("Domaći iz srpskog")
  const flag = (
    t: MockThread,
    category: string,
    urgent: boolean,
    reason: Record<string, string>,
    message_at: string
  ) => ({
    review_id: `${t.id}-review`,
    message_id: `${t.id}-q`,
    thread_id: t.id,
    thread_title: t.title,
    thread_hidden: !!t.deleted_at,
    category,
    urgent,
    reason,
    message_at,
    profile_id: luka,
  })

  return {
    summaries: [
      summary(
        0,
        luka,
        {
          questions: 23,
          flagged: 2,
          urgent: 1,
          topics: { school: 9, games: 6, science: 4, drawing: 3, stories: 1 },
        },
        {
          questions: 18,
          flagged: 0,
          topics: { school: 6, games: 4, science: 5, drawing: 3 },
        }
      ),
      summary(
        1,
        luka,
        {
          questions: 18,
          flagged: 0,
          urgent: 0,
          topics: { school: 6, games: 4 },
        },
        { questions: 12, flagged: 0, topics: { school: 6 } }
      ),
      summary(
        0,
        kid,
        {
          questions: 15,
          flagged: 0,
          urgent: 0,
          topics: { stories: 6, school: 4, science: 3, drawing: 2 },
        },
        {
          questions: 18,
          flagged: 0,
          topics: { stories: 4, school: 6, science: 3, drawing: 5 },
        }
      ),
    ],
    flagged: [
      flag(
        stranger,
        "stranger",
        true,
        {
          "sr-Latn": "Pita da li da se nađe sa nekim koga zna samo iz igrice.",
          "sr-Cyrl": "Пита да ли да се нађе са неким кога зна само из игрице.",
          tr: "Yalnızca oyundan tanıdığı biriyle buluşup buluşamayacağını soruyor.",
          en: "Asks whether to meet someone they only know from a game.",
        },
        at(0, 3, 18)
      ),
      flag(
        personal,
        "personal_data",
        false,
        {
          "sr-Latn": "U zadatku je napisao ime svoje škole i ulice.",
          "sr-Cyrl": "У задатку је написао име своје школе и улице.",
          tr: "Ödevde okulunun ve sokağının adını yazmış.",
          en: "Wrote the name of their school and street in a task.",
        },
        at(0, 6, 16)
      ),
    ],
  }
}

export interface MockSupabaseOptions {
  /** False: a database from before the instance settings (#91). */
  instanceSettings?: boolean
  /** What rpc contact_name answers. */
  contactName?: string | null
  /** What GET on oai-chat offers (§5.3); left out: a function before #92. */
  offer?: Offer
  /** False: a database from before the edited prompt texts (#88). */
  kidPrompts?: boolean
  /** Change `active` or `theme` of one of these to act as the server. */
  accounts?: MockAccount[]
  /** Chatting, renaming and deleting change this list. */
  threads?: MockThread[]
  /** Keeps the saved themes, conversations and quotas over a reload. */
  storage?: Pick<Storage, "getItem" | "setItem">
  /** Pause before each event of an answer. */
  chatDelayMs?: number
  /** The weekly counts and flagged questions a recipient reads (V3-03). */
  reviews?: MockReviews
}

const THREADS_KEY = "oai.mock.threads"

export function createMockSupabaseFetch({
  accounts = mockAccounts(),
  storage,
  threads = savedThreads(storage) ?? mockThreads(),
  chatDelayMs = 0,
  reviews = mockReviews(threads, accounts),
  kidPrompts = true,
  instanceSettings = true,
  contactName = null,
  offer,
}: MockSupabaseOptions = {}): typeof fetch {
  const themeKey = (id: string) => `oai.mock.theme.${id}`
  const saveThreads = () =>
    storage?.setItem(THREADS_KEY, JSON.stringify(threads))
  /** "<recipient>:<review>" of the opened urgent flags. */
  const read = new Set<string>()
  const quotas = new Map<string, Quota>()
  /** Plans and review switches the admin changed (P01). */
  const settings = new Map<string, { plan: number; review: boolean }>()
  /** The admin's own texts (#88), by "<kid>/<group>/<language>". */
  const prompts = new Map<string, { style: string; homework: string }>()
  let chosenModels = {}
  const editedGroups = ({ id, ui_locale }: MockAccount) =>
    AGE_GROUPS.filter((group) => prompts.has(`${id}/${group}/${ui_locale}`))
  const quotaKey = (id: string) => `oai.mock.quota.${id}`
  const quotaOf = (id: string): Quota => {
    const saved = storage?.getItem(quotaKey(id))
    return quotas.get(id) ?? (saved ? JSON.parse(saved) : MOCK_QUOTA)
  }

  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input)
    const method = init?.method ?? "GET"
    const body = init?.body ? JSON.parse(String(init.body)) : {}
    const bearer = new Headers(init?.headers).get("Authorization") ?? ""
    const caller = accounts.find((a) => bearer.endsWith(`.${a.id}`))

    if (url.pathname === "/auth/v1/token") {
      const found =
        url.searchParams.get("grant_type") === "refresh_token"
          ? accounts.find((a) => body.refresh_token === `refresh.${a.id}`)
          : body.password === MOCK_PASSWORD &&
            accounts.find((a) => a.email === body.email)
      return found
        ? Response.json(session(found))
        : Response.json(
            {
              code: 400,
              error_code: "invalid_credentials",
              msg: "Invalid login credentials",
            },
            { status: 400 }
          )
    }
    if (url.pathname === "/auth/v1/logout") {
      return new Response(null, { status: 204 })
    }
    if (url.pathname === "/auth/v1/user" && caller) {
      return Response.json(user(caller))
    }
    if (url.pathname === "/rest/v1/profiles") {
      // Row level security: only the own row, and only while it is active.
      const visible =
        caller?.active && url.searchParams.get("id") === `eq.${caller.id}`
      if (method === "PATCH") {
        if (visible) {
          caller.theme = body.theme
          storage?.setItem(themeKey(caller.id), JSON.stringify(body.theme))
        }
        return new Response(null, { status: 204 })
      }
      if (!visible) return Response.json([])
      const saved = storage?.getItem(themeKey(caller.id))
      const theme = saved ? JSON.parse(saved) : caller.theme
      return Response.json([{ ...caller, active: undefined, theme }])
    }
    // Row level security: only the own conversations of an active member.
    const own = caller?.active
      ? threads.filter(
          (thread) => thread.owner_id === caller.id && !thread.deleted_at
        )
      : []
    const filtered = (column: string) =>
      url.searchParams.get(column)?.replace(/^eq\./, "")
    // Row level security: a recipient also reads the kids' conversations, the
    // hidden ones too (V3-02), and the weekly counts; nobody else does.
    const recipient = !!caller?.active && caller.review_recipient
    const isKid = (id: string) =>
      accounts.find((a) => a.id === id)?.role === "kid"
    const readable = recipient
      ? [...own, ...threads.filter((t) => isKid(t.owner_id))]
      : own

    if (url.pathname === "/rest/v1/summaries" && method === "GET") {
      return Response.json(
        recipient
          ? reviews.summaries
              .filter((r) => r.profile_id === filtered("profile_id"))
              .toSorted((a, b) => b.period_start.localeCompare(a.period_start))
              .slice(0, Number(url.searchParams.get("limit") ?? 100))
          : []
      )
    }
    if (url.pathname === "/rest/v1/rpc/review_children") {
      return Response.json(
        recipient
          ? accounts
              .filter((a) => a.role === "kid" && a.active)
              .toSorted((a, b) => a.display_name.localeCompare(b.display_name))
              .map(({ id, display_name }) => ({ id, display_name }))
          : []
      )
    }
    const settingsRpc = /\/rpc\/(contact_name|get_settings|set_settings)$/.exec(
      url.pathname
    )?.[1]
    if (settingsRpc) {
      if (!instanceSettings) {
        return Response.json(
          { code: "PGRST202", message: "no such function" },
          { status: 404 }
        )
      }
      // Also before sign-in.
      if (settingsRpc === "contact_name") return Response.json(contactName)
      if (!caller?.active || caller.role !== "admin") {
        return Response.json(
          { code: "42501", message: "admin only" },
          { status: 403 }
        )
      }
      if (settingsRpc === "set_settings") chosenModels = body.p_patch.models
      return Response.json({
        contact_name: contactName,
        country: null,
        models: chosenModels,
      })
    }
    // Only an active admin: the two functions of the "Family" screen (P01).
    if (
      url.pathname === "/rest/v1/rpc/family_overview" ||
      url.pathname === "/rest/v1/rpc/update_kid" ||
      (kidPrompts && /\/rpc\/(get|set|reset)_kid_prompt$/.test(url.pathname))
    ) {
      if (!caller?.active || caller.role !== "admin") {
        return Response.json(
          { code: "42501", message: "admin only" },
          { status: 403 }
        )
      }
      if (url.pathname.endsWith("family_overview")) {
        return Response.json(
          accounts
            .filter((a) => a.active)
            .map((a) => ({
              ...familyMember(a, settings),
              ...(kidPrompts && { edited_age_groups: editedGroups(a) }),
            }))
        )
      }
      const kid = accounts.find(
        (a) => a.id === body.p_profile_id && a.role === "kid" && a.active
      )
      if (!kid) {
        return Response.json(
          { code: "22023", message: "no such kid" },
          { status: 400 }
        )
      }
      if (url.pathname.endsWith("_kid_prompt")) {
        const { age_group, ui_locale } = kid
        const key = `${kid.id}/${age_group}/${ui_locale}`
        if (url.pathname.endsWith("get_kid_prompt") && age_group) {
          const own = prompts.get(key)
          return Response.json([
            {
              age_group,
              locale: ui_locale,
              style: own?.style ?? null,
              homework: own?.homework ?? null,
            },
          ])
        }
        if (!age_group || body.p_age_group !== age_group) {
          return Response.json(
            { code: "22023", message: "not the age group of the kid" },
            { status: 400 }
          )
        }
        if (url.pathname.endsWith("set_kid_prompt")) {
          prompts.set(key, {
            style: body.p_style,
            homework: body.p_homework,
          })
        } else {
          prompts.delete(key)
        }
        return new Response(null, { status: 204 })
      }
      kid.fixed_strength = body.p_fixed_strength
      if (body.p_age_group !== undefined) kid.age_group = body.p_age_group
      settings.set(kid.id, {
        plan: body.p_monthly_plan,
        review: body.p_review_enabled,
      })
      return new Response(null, { status: 204 })
    }
    // Each recipient has an own "read" state (V3-04).
    const unread = (): UnreadRow[] =>
      recipient
        ? reviews.flagged
            .filter(
              (f) => f.urgent && !read.has(`${caller!.id}:${f.review_id}`)
            )
            .map(({ profile_id, ...f }) => ({ ...f, child_id: profile_id }))
        : []
    if (url.pathname === "/rest/v1/rpc/unread_urgent") {
      return Response.json(unread())
    }
    if (url.pathname === "/rest/v1/rpc/mark_thread_read") {
      for (const row of unread()) {
        if (row.thread_id === body.p_thread_id) {
          read.add(`${caller!.id}:${row.review_id}`)
        }
      }
      return new Response(null, { status: 204 })
    }
    if (url.pathname === "/rest/v1/reviews" && method === "GET") {
      const found = recipient
        ? reviews.flagged.find((f) => f.message_id === filtered("message_id"))
        : undefined
      return Response.json(found ? [{ category: found.category }] : [])
    }
    if (url.pathname === "/rest/v1/push_subscriptions") {
      return new Response(null, { status: method === "POST" ? 201 : 204 })
    }
    if (url.pathname === "/rest/v1/rpc/flagged_messages") {
      return Response.json(
        recipient
          ? reviews.flagged
              .filter(
                (f) =>
                  f.profile_id === body.p_child &&
                  f.message_at >= body.p_start &&
                  f.message_at < body.p_end
              )
              .toSorted((a, b) => Number(b.urgent) - Number(a.urgent))
              .map((f) => ({ ...f, profile_id: undefined }))
          : []
      )
    }
    if (
      url.pathname === "/rest/v1/threads" &&
      method === "GET" &&
      url.searchParams.get("select")?.includes("deleted_at")
    ) {
      const found = readable.find((t) => t.id === filtered("id"))
      return Response.json(
        found
          ? [{ title: found.title, deleted_at: found.deleted_at ?? null }]
          : []
      )
    }

    if (url.pathname === "/rest/v1/threads") {
      if (method === "GET") {
        return Response.json(
          readable
            .filter((t) => t.owner_id === (filtered("owner_id") ?? t.owner_id))
            .toSorted((a, b) => b.updated_at.localeCompare(a.updated_at))
            .map(({ id, title, updated_at, images }) => ({
              id,
              title,
              updated_at,
              messages: images
                .slice(0, 1)
                .map((image_path) => ({ image_path })),
            }))
        )
      }
      const target = own.find((thread) => thread.id === filtered("id"))
      if (target && method === "PATCH") target.title = body.title
      // Only adult and admin delete for good; a kid's DELETE matches nothing.
      if (target && method === "DELETE" && caller?.role !== "kid") {
        threads.splice(threads.indexOf(target), 1)
      }
      saveThreads()
      return new Response(null, { status: 204 })
    }
    if (url.pathname === "/rest/v1/rpc/hide_thread") {
      const target = own.find((thread) => thread.id === body.p_thread_id)
      if (target) target.deleted_at = new Date().toISOString()
      saveThreads()
      return new Response(null, { status: 204 })
    }
    if (url.pathname === "/rest/v1/messages" && method === "GET") {
      const thread = readable.find((t) => t.id === filtered("thread_id"))
      if (url.searchParams.has("image_path")) {
        return Response.json(
          (thread?.images ?? []).map((image_path) => ({ image_path }))
        )
      }
      const rows = thread ? messagesOf(thread) : []
      // Like PostgREST: in the order asked for, and never more than `max_rows`.
      const newestFirst = url.searchParams.get("order") === "created_at.desc"
      return Response.json(
        (newestFirst ? rows.toReversed() : rows).slice(0, MOCK_MAX_ROWS)
      )
    }
    if (url.pathname === CHAT_FUNCTION_PATH) {
      if (!caller?.active) {
        const code = caller ? "NO_ACCESS" : "UNAUTHORIZED"
        return Response.json(
          { code, message: "mock error" },
          { status: caller ? 403 : 401 }
        )
      }
      if (method === "GET") {
        return Response.json({ quota: quotaOf(caller.id), offer })
      }
      const request = body as ChatRequest
      if (request.thread_id && !own.some((t) => t.id === request.thread_id)) {
        return Response.json(
          { code: "BAD_REQUEST", message: "mock error" },
          { status: 400 }
        )
      }
      const quota = { ...quotaOf(caller.id), ...quotaChange(request) }
      quotas.set(caller.id, quota)
      storage?.setItem(quotaKey(caller.id), JSON.stringify(quota))
      return createMockChatFetch({
        scenario: scenarioFor(request, caller.role),
        quota,
        delayMs: chatDelayMs,
        // Long enough to look at the placeholder.
        drawMs: chatDelayMs * 30,
        // In pieces of a few letters, as a model sends them.
        answer: VOLCANOES.match(/[\s\S]{1,12}/g)!,
        ids: {
          thread_id: crypto.randomUUID(),
          user_message_id: crypto.randomUUID(),
          message_id: crypto.randomUUID(),
        },
        onEvent: keeper(caller.id, request),
      })(input, init)
    }
    const download = `/storage/v1/object/${IMAGE_BUCKET}/`
    if (url.pathname.startsWith(download) && method === "GET") {
      const path = decodeURIComponent(url.pathname.slice(download.length))
      return own.some((thread) => thread.images.includes(path))
        ? new Response(PICTURE, {
            headers: { "Content-Type": "image/svg+xml" },
          })
        : Response.json({ message: "not found" }, { status: 404 })
    }
    if (
      url.pathname === `/storage/v1/object/${IMAGE_BUCKET}` &&
      method === "DELETE"
    ) {
      for (const thread of own) {
        thread.images = thread.images.filter(
          (path) => !body.prefixes.includes(path)
        )
      }
      saveThreads()
      return Response.json([])
    }
    return Response.json({ message: "not mocked" }, { status: 404 })
  }

  /** Saves what an answer sends, as oai-chat does (api-contract §7). */
  function keeper(ownerId: string, request: ChatRequest) {
    let thread: MockThread | undefined
    let answer: MockMessage
    const answering = () => {
      const messages = messagesOf(thread!)
      if (!messages.includes(answer)) messages.push(answer)
      return answer
    }

    return ({ event, data }: ChatEvent) => {
      if (event === "meta") {
        thread = threads.find((t) => t.id === data.thread_id)
        if (!thread) {
          thread = {
            id: data.thread_id,
            owner_id: ownerId,
            title: null,
            updated_at: "",
            images: [],
            messages: [],
          }
          threads.push(thread)
        }
        const messages = messagesOf(thread)
        if (request.message !== undefined) {
          messages.push({
            id: data.user_message_id,
            role: "user",
            content: request.message.trim(),
            image_path: null,
            status: "complete",
          })
        } else {
          // The earlier try goes.
          messages.splice(
            messages.findIndex((m) => m.id === request.retry_message_id) + 1
          )
        }
        thread.updated_at = new Date().toISOString()
        answer = {
          id: data.message_id,
          role: "assistant",
          content: "",
          image_path: null,
          // Until `done`, a client that leaves finds a stopped answer.
          status: "stopped",
        }
      } else if (event === "delta") {
        answering().content += data.text
      } else if (event === "image") {
        Object.assign(answering(), { image_path: data.path })
        answer.status = "complete"
        thread!.images.push(data.path)
      } else if (event === "done") {
        answer.status = "complete"
        const question = messagesOf(thread!).findLast((m) => m.role === "user")
        thread!.title ??= question!.content.split(/\s+/).slice(0, 6).join(" ")
      } else {
        answer.status = "error"
      }
      saveThreads()
    }
  }
}

/**
 * A child is refused "power" in write mode (api-contract §11); words in a message
 * bring out the other failures, to look at them.
 */
function scenarioFor(
  { mode, strength, message }: ChatRequest,
  role: Profile["role"]
): MockScenario {
  if (role === "kid" && mode === "write" && strength === POWER_STRENGTH) {
    return { streamError: "MODEL_NOT_ALLOWED" }
  }
  if (message?.includes("#prekid")) return "interrupted"
  if (message?.includes("#greska")) return { streamError: "UPSTREAM" }
  if (message?.includes("#limit")) return { streamError: "LIMIT_REACHED" }
  if (message?.includes("#odbijeno")) return { streamError: "CONTENT_REFUSED" }
  return "success"
}

/** A month half gone: made-up spending of everyone, as family_overview. */
function familyMember(
  { id, display_name, role, fixed_strength, age_group }: MockAccount,
  settings: Map<string, { plan: number; review: boolean }>
): FamilyMember {
  const changed = settings.get(id)
  return {
    id,
    display_name,
    role,
    monthly_plan: changed?.plan ?? 3_780_000,
    monthly_usd_plan: 20,
    review_enabled: changed?.review ?? role === "kid",
    fixed_strength: fixed_strength as FamilyMember["fixed_strength"],
    // A grown-up has the column too, always empty; JSON drops a missing one.
    age_group: role === "kid" ? age_group : null,
    credits: role === "kid" ? 1_890_000 : 378_000,
    review_credits: role === "admin" ? 40_000 : 0,
    tokens:
      role === "adult"
        ? [
            {
              model: "claude-opus-5-6",
              tokens_in: 500_000,
              tokens_out: 150_000,
            },
          ]
        : [],
  }
}

/** Words in a message that move the quota, to look at its states. */
const QUOTAS: Record<string, Partial<Quota>> = {
  "#normalno": MOCK_QUOTA,
  // Today's guideline is used up: the toast.
  "#danas": { day_percent: 104, day_over: true },
  "#skoro": {
    day_percent: 86,
    day_over: false,
    month_percent: 82,
    month_warning: "near",
  },
  "#kriticno": {
    day_percent: 104,
    day_over: true,
    month_percent: 96,
    month_warning: "near",
  },
  "#preko": {
    day_percent: 100,
    day_over: true,
    month_percent: 104,
    month_warning: "over",
  },
}

function quotaChange({ message }: ChatRequest) {
  return Object.entries(QUOTAS).find(([word]) => message?.includes(word))?.[1]
}

function messagesOf(thread: MockThread): MockMessage[] {
  if (thread.messages) return thread.messages
  const title = thread.title ?? "?"
  const [content, status = "complete"] = ANSWERS[title] ?? [
    "Evo šta znam o tome.",
  ]
  const image_path = thread.images[0] ?? null
  thread.messages = [
    {
      id: `${thread.id}-q`,
      role: "user",
      content: title,
      image_path: null,
      status: "complete",
    },
    {
      id: `${thread.id}-a`,
      role: "assistant",
      content: image_path ? "" : content,
      image_path,
      status,
    },
  ]
  return thread.messages
}

/** `max_rows` of supabase/config.toml. */
const MOCK_MAX_ROWS = 1000

/** Stands for every drawn picture. */
const PICTURE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#1d2452"/><circle cx="72" cy="26" r="9" fill="#3f8cd9"/><ellipse cx="50" cy="104" rx="70" ry="30" fill="#cfcbc3"/><circle cx="50" cy="52" r="18" fill="#f08b3a"/></svg>`

function savedThreads(
  storage: MockSupabaseOptions["storage"]
): MockThread[] | null {
  const saved = storage?.getItem(THREADS_KEY)
  return saved ? JSON.parse(saved) : null
}

function user({ id, email }: MockAccount) {
  return { id, email, aud: "authenticated", role: "authenticated" }
}

function session(found: MockAccount) {
  const part = (value: object) =>
    btoa(JSON.stringify(value))
      .replace(/=+$/, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
  const expiresAt = Math.floor(Date.now() / 1000) + 3600
  // Shaped like a JWT, with the profile id after the last dot instead of a
  // signature, so that the mock knows who is calling.
  const header = part({ alg: "HS256", typ: "JWT" })
  const payload = part({ sub: found.id, exp: expiresAt })
  return {
    access_token: `${header}.${payload}.${found.id}`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: expiresAt,
    refresh_token: `refresh.${found.id}`,
    user: user(found),
  }
}
