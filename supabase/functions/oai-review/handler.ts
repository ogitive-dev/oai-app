// oai-review (V3-02, D-049, D-054): called only by the Cloudflare Cron Trigger of
// the Worker (never pg_cron). The body is {"mode": "classify" | "summary" |
// "retention"}; the secret travels in a header. Nothing a child wrote reaches a
// response or a log.
import {
  allowsMinors,
  STRENGTH_MODELS,
  creditsFor,
  helperModel,
  type ModelId,
} from "../_shared/config/models.ts"
import type { AgeGroup } from "../_shared/contract/index.ts"
import { INSTANCE } from "../_shared/config/instance.ts"
import { candidates, pickRoute } from "../_shared/routing.ts"
import { ProviderError, type TextProvider } from "../_shared/providers/types.ts"
import { reviewMessages, toVerdict } from "./classify.ts"
import { createSender, notifyUrgent, type SendPush } from "./push.ts"
import type {
  Locale,
  PendingMessage,
  ReviewStore,
  ContextMessage,
} from "./store.ts"
import type { VapidKeys } from "./webpush.ts"
import { runWeekly, SUMMARY_MONTHS } from "./weekly.ts"

export const SECRET_HEADER = "x-oai-review-secret"
/** Messages per round. */
export const BATCH = 200
/** Kid conversations are kept this long after their last message (D-054). */
export const RETENTION_MONTHS = 12
/** Threads removed per call; a larger backlog goes over the next nights. */
const RETENTION_BATCH = 50
const MAX_TOKENS = 400
const CALL_TIMEOUT_MS = 30_000
/** Calls in flight at once. */
const PARALLEL = 4
/** A round stops starting new calls after this long; the rest waits for the next. */
const ROUND_BUDGET_MS = 100_000
const DEFAULT_MODEL = STRENGTH_MODELS.fast

export interface ReviewDeps {
  store: ReviewStore
  /** 1min. */
  provider: TextProvider
  claude: TextProvider
  compatible: (provider: string) => TextProvider | null
  /**
   * OAI_REVIEW_SECRET, the local fallback (tests, `functions serve`) while Vault
   * has none. Without either, every call is refused.
   */
  secret: string | undefined
  log: (message: string) => void
  now?: () => Date
  /** The local fallback of the VAPID keys while Vault has none. */
  vapid?: VapidKeys
  /** Replaces the call to a push service in tests. */
  pushFetch?: typeof fetch
}

type Mode = "classify" | "summary" | "retention"

export function createReviewHandler(deps: ReviewDeps) {
  const now = deps.now ?? (() => new Date())

  return async (request: Request): Promise<Response> => {
    if (!(await authorized(deps, request.headers.get(SECRET_HEADER)))) {
      return json({ error: "UNAUTHORIZED" }, 401)
    }
    if (request.method !== "POST") return json({ error: "BAD_REQUEST" }, 405)
    const body = await request.json().catch(() => null)
    const mode = body?.mode as Mode | undefined
    if (mode !== "classify" && mode !== "summary" && mode !== "retention") {
      return json({ error: "BAD_REQUEST" }, 400)
    }
    try {
      if (mode === "classify") {
        const result = await classify(deps)
        await announceUrgent(deps, now())
        return json(result)
      }
      if (mode === "retention") return json(await retention(deps, now()))
      // Cron fires at 17:00 and 18:00 UTC; only one of them is 19:00 in Belgrade.
      if (!isSummaryHour(now())) return json({ ran: false })
      return json({
        ran: true,
        ...(await runWeekly(deps.store, now(), await sender(deps, now()))),
      })
    } catch (error) {
      // The class and message of our own errors only; they carry no message text.
      deps.log(
        `${mode} failed: ${error instanceof Error ? error.message : "unknown"}`
      )
      return json({ error: "INTERNAL" }, 500)
    }
  }
}

/** null while there are no VAPID keys: nothing is sent and nothing marked. */
async function sender(
  deps: ReviewDeps,
  instant: Date
): Promise<SendPush | undefined> {
  const keys = (await deps.store.getVapidKeys()) ?? deps.vapid
  if (!keys) {
    deps.log("push: no VAPID keys, nothing is sent")
    return undefined
  }
  return createSender(deps.store, keys, instant, deps.pushFetch)
}

/** A failed announcement never fails the classification that made it. */
async function announceUrgent(deps: ReviewDeps, instant: Date): Promise<void> {
  try {
    await notifyUrgent(deps.store, instant, () => sender(deps, instant))
  } catch (error) {
    deps.log(
      `push failed: ${error instanceof Error ? error.message : "unknown"}`
    )
  }
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status })
}

/** The secret is read on every call, so a rotated one works at once. */
async function authorized(
  deps: ReviewDeps,
  given: string | null
): Promise<boolean> {
  // A call without the header costs no database read.
  if (!given) return false
  let stored: string | null = null
  try {
    stored = await deps.store.getReviewSecret()
  } catch (error) {
    deps.log(
      error instanceof Error ? error.message : "reading the secret failed"
    )
  }
  return sameSecret(given, stored ?? deps.secret)
}

/** Compares in constant time; an empty or missing secret never matches. */
function sameSecret(given: string, secret: string | undefined): boolean {
  if (!secret) return false
  const a = new TextEncoder().encode(given)
  const b = new TextEncoder().encode(secret)
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  }
  return diff === 0
}

const belgrade = new Intl.DateTimeFormat("en-US", {
  timeZone: "Europe/Belgrade",
  weekday: "short",
  hour: "numeric",
  hourCycle: "h23",
})

/** Sunday 19:00 to 19:59 in Belgrade, summer time included. */
export function isSummaryHour(instant: Date): boolean {
  const parts = Object.fromEntries(
    belgrade.formatToParts(instant).map((p) => [p.type, p.value])
  )
  return parts.weekday === "Sun" && Number(parts.hour) === 19
}

export interface ClassifyResult {
  reviewed: number
  failed: number
  /** Left for the next round: over the budget or without a key. */
  skipped: number
}

async function classify(deps: ReviewDeps): Promise<ClassifyResult> {
  const { store } = deps
  const pending = await store.listPending(BATCH)
  if (pending.length === 0) return { reviewed: 0, failed: 0, skipped: 0 }
  const settings = await store.getSettings().catch((error) => {
    deps.log(`settings: ${String(error)}`)
    return { models: {}, accepted_for_minors: [] }
  })
  const payer = await store.getBillingProfile()
  // Every message here is a child's (D-050). The admin's keys pay (#92).
  const picked = await pickRoute(
    candidates(
      {
        ...INSTANCE.review,
        model: helperModel(settings.models, DEFAULT_MODEL),
      },
      "review"
    ),
    async (provider) => (payer ? store.getKey(payer, provider) : null),
    (provider) => allowsMinors(provider, settings.accepted_for_minors)
  )
  if (!payer || !picked.route) {
    deps.log(
      !picked.route && picked.barred
        ? `classify: provider ${picked.barred} does not allow minors, nothing is sent and nothing reviewed`
        : "classify: no admin profile with a key to pay for reviews, nothing reviewed"
    )
    return { reviewed: 0, failed: 0, skipped: pending.length }
  }
  const { route, apiKey } = picked
  const provider =
    route.provider === "onemin"
      ? deps.provider
      : route.provider === "claude"
        ? deps.claude
        : deps.compatible(route.provider)
  if (!provider) {
    deps.log(`classify: provider ${route.provider} has no adapter`)
    return { reviewed: 0, failed: 0, skipped: pending.length }
  }
  const writer: Writer = {
    provider,
    apiKey,
    model: route.model,
    maxTokens: route.maxTokens ?? MAX_TOKENS,
    credits: (tokensIn, tokensOut) =>
      route.provider === "onemin"
        ? creditsFor(route.model as ModelId, tokensIn, tokensOut)
        : 0,
  }
  const recipients = await store.listRecipientLocales()
  const locales: Locale[] = recipients.length ? recipients : ["sr-Latn"]
  const ageGroups = await store.listAgeGroups()
  const deadline = Date.now() + ROUND_BUDGET_MS
  const result: ClassifyResult = { reviewed: 0, failed: 0, skipped: 0 }

  const queue = [...pending]
  async function worker() {
    for (let next = queue.shift(); next; next = queue.shift()) {
      if (Date.now() > deadline) {
        result.skipped += 1
        continue
      }
      const outcome = await reviewOne(
        deps,
        next,
        payer!,
        writer,
        locales,
        ageGroups.get(next.profileId)
      )
      result[outcome ? "reviewed" : "failed"] += 1
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, worker))
  return result
}

/** Who reviews, and with what. */
interface Writer {
  provider: TextProvider
  apiKey: string
  model: string
  maxTokens: number
  credits: (tokensIn: number, tokensOut: number) => number
}

/** true when the message now has a review. Any failure leaves it for the next round. */
async function reviewOne(
  deps: ReviewDeps,
  message: PendingMessage,
  payer: string,
  { provider, apiKey, model, maxTokens, credits }: Writer,
  locales: Locale[],
  ageGroup: AgeGroup | undefined
): Promise<boolean> {
  const { store } = deps
  /** One paid call about this message, with or without what came before. */
  async function ask(context: ContextMessage[]) {
    let text = ""
    let tokensIn = 0
    let tokensOut = 0
    for await (const chunk of provider.stream({
      apiKey,
      model,
      messages: reviewMessages(message.content, context, locales, ageGroup),
      maxTokens,
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    })) {
      if (chunk.type === "text") text += chunk.text
      else {
        tokensIn = chunk.tokensIn
        tokensOut = chunk.tokensOut
      }
    }
    return { text, tokensIn, tokensOut }
  }
  /** null when the filter refused the request; a refusal costs nothing. */
  async function askUnlessRefused(context: ContextMessage[]) {
    try {
      return await ask(context)
    } catch (error) {
      if (error instanceof ProviderError && error.refused) return null
      throw error
    }
  }
  try {
    const context = await store.listContext(
      message.threadId,
      message.createdAt,
      4
    )
    let reply = await askUnlessRefused(context)
    // An earlier message may be what was refused: ask about this one alone.
    if (!reply && context.length) reply = await askUnlessRefused([])
    if (!reply) {
      deps.log(
        "classify: the filter refused a message, flagged for the parents"
      )
      await store.insertReview({
        messageId: message.messageId,
        profileId: message.profileId,
        threadId: message.threadId,
        model,
        category: "refused",
        topic: "other",
        reason: null,
      })
      return true
    }
    const { text, tokensIn, tokensOut } = reply
    // The call is paid whatever the model said.
    await store.insertUsage({
      profileId: payer,
      messageId: message.messageId,
      model,
      tokensIn,
      tokensOut,
      credits: credits(tokensIn, tokensOut),
    })
    const verdict = toVerdict(text, locales)
    if (!verdict) {
      deps.log("classify: the model did not return a valid verdict")
      return false
    }
    await store.insertReview({
      messageId: message.messageId,
      profileId: message.profileId,
      threadId: message.threadId,
      model,
      ...verdict,
    })
    return true
  } catch (error) {
    // Provider errors carry a code and a fixed message, never the child's text.
    deps.log(
      `classify: a call failed (${error instanceof Error ? error.name : "unknown"})`
    )
    return false
  }
}

export interface RetentionResult {
  threads: number
}

async function retention(
  deps: ReviewDeps,
  instant: Date
): Promise<RetentionResult> {
  const before = new Date(instant)
  before.setUTCMonth(before.getUTCMonth() - RETENTION_MONTHS)
  const summaries = new Date(instant)
  summaries.setUTCMonth(summaries.getUTCMonth() - SUMMARY_MONTHS)
  await deps.store.deleteOldSummaries(summaries)
  const expired = await deps.store.listExpiredThreads(before, RETENTION_BATCH)
  if (expired.length === 0) return { threads: 0 }
  // Pictures first: a failure after this leaves a thread without its pictures,
  // which the next night finishes, instead of pictures nobody can find.
  const paths = expired.flatMap((t) => t.imagePaths)
  if (paths.length) await deps.store.deleteImages(paths)
  await deps.store.deleteThreads(expired.map((t) => t.threadId))
  return { threads: expired.length }
}
