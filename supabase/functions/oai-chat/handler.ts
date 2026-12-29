// The HTTP side of oai-chat (docs/api-contract.md): every check happens here,
// before anything is saved or spent.
import {
  DEFAULT_AGE_GROUP,
  HTTP_ERROR_STATUS,
  POWER_STRENGTH,
  type ChatError,
  type ChatRequest,
  REQUEST_STRENGTHS,
  type HttpErrorCode,
  type Offer,
  type QuotaResponse,
  type RequestStrength,
} from "../_shared/contract/index.ts"
import { INSTANCE } from "../_shared/config/instance.ts"
import {
  allowsMinors,
  chosenModel,
  helperModel,
  TITLE_MODEL,
} from "../_shared/config/models.ts"
import {
  candidates,
  memoKeys,
  pickRoute,
  type Route,
  type Task,
} from "../_shared/routing.ts"
import {
  MAX_TITLE_TOKENS,
  mayUsePower,
  planUsedUp,
  providerLabel,
  readQuota,
  refuseAnswer,
  streamAnswer,
  textCall,
  type AnswerDeps,
  type Refusal,
  type TextCall,
  type Turn,
} from "./answer.ts"
import { withCors } from "./cors.ts"
import { answeredOnly, recentHistory, systemPrompt } from "./prompt.ts"
import { parseChatRequest } from "./request.ts"
import type { Profile, PromptOverride, StoredMessage } from "./store.ts"

/**
 * Rows read for a thread: more than the history needs, because empty ones (drawn
 * pictures) are skipped.
 */
const RECENT_MESSAGES = 30

/** The key this member's calls of a provider use; each is read once. */
function keysOf({ store }: AnswerDeps, { id }: Profile) {
  return memoKeys((provider) =>
    provider === "onemin"
      ? store.getOneminKey(id)
      : provider === "claude"
        ? store.getClaudeKey(id)
        : store.getProviderKey(id, provider)
  )
}

/** The route of the config, or the admin's choice (#91) for a strength. */
function primaryRoute(
  { role }: Profile,
  task: Task,
  models: Partial<Record<string, string>>
): Route | undefined {
  const chosen = task === "power" ? undefined : chosenModel(models, task)
  return chosen
    ? { provider: "onemin", model: chosen }
    : (INSTANCE.strengths[role] as Record<string, Route>)[task]
}

/** What the member can be offered with the keys that exist (#92). */
async function readOffer(deps: AnswerDeps, profile: Profile): Promise<Offer> {
  // Without the settings what is accepted for minors is unknown: no offer at all.
  const settings = await deps.store.getSettings()
  const keyOf = keysOf(deps, profile)
  const child = (id: string) => allowsMinors(id, settings.accepted_for_minors)
  const allowed = profile.role === "kid" ? child : () => true
  const has = async (routes: Route[], may = allowed) =>
    Boolean((await pickRoute(routes, keyOf, may)).route)
  const strengths: RequestStrength[] = []
  for (const strength of REQUEST_STRENGTHS) {
    const power = strength === POWER_STRENGTH
    if (power && !mayUsePower(profile)) continue
    const primary = primaryRoute(profile, strength, settings.models)
    if (await has(candidates(primary, strength))) strengths.push(strength)
  }
  const offer: Offer = {
    strengths,
    draw: await has([INSTANCE.draw as Route]),
    quota: INSTANCE.quota,
  }
  if (profile.role === "admin") {
    // The models the admin may choose are 1min's (#91).
    offer.models = Boolean(await keyOf("onemin"))
    // The admin's keys pay for the review.
    offer.review = await has(candidates(INSTANCE.review, "review"), child)
  }
  return offer
}

export function createChatHandler(deps: AnswerDeps) {
  return withCors(async (request) => {
    if (request.method !== "GET" && request.method !== "POST") {
      return httpError("BAD_REQUEST", "Only GET and POST are allowed", 405)
    }
    try {
      // The server runs functions without JWT verification (D-020).
      const jwt = /^Bearer\s+(\S+)$/i.exec(
        request.headers.get("Authorization") ?? ""
      )?.[1]
      const userId = jwt ? await deps.store.getUserId(jwt) : null
      if (!userId) {
        return httpError("UNAUTHORIZED", "Missing or invalid access token")
      }
      const profile = await deps.store.getProfile(userId)
      if (!profile?.active) {
        return httpError("NO_ACCESS", "No active profile")
      }

      if (request.method === "GET") {
        const body: QuotaResponse = {
          quota: await readQuota(deps, profile),
          offer: await readOffer(deps, profile).catch((error) => {
            deps.log(`offer: ${String(error)}`)
            return undefined
          }),
        }
        return Response.json(body)
      }

      const body = parseChatRequest(await request.json().catch(() => null))
      if (!body) return httpError("BAD_REQUEST", "Invalid request body")
      const turn = await prepareTurn(deps, profile, body)
      if (turn instanceof Response) return turn
      return streamAnswer(deps, turn, request.signal)
    } catch (error) {
      deps.log(`request failed: ${String(error)}`)
      return httpError("UPSTREAM", "The request could not be prepared")
    }
  })
}

/**
 * Checks ownership and the keys, then saves the user message. Returns a response
 * instead of a turn for an error found while nothing has been saved, and for a
 * "Power" answer the profile may not have or can no longer pay for.
 */
async function prepareTurn(
  deps: AnswerDeps,
  profile: Profile,
  body: ChatRequest
): Promise<Turn | Response> {
  const { store, log } = deps
  let thread = null
  let messages: StoredMessage[] = []
  if (body.thread_id !== null) {
    thread = await store.getThread(body.thread_id, profile.id)
    if (!thread) return httpError("BAD_REQUEST", "Unknown thread")
    messages = await store.listRecentMessages(thread.id, RECENT_MESSAGES)
  }

  // Answers of an earlier try, deleted once a new one is saved.
  let replaced: string[] = []
  if (body.retry_message_id !== undefined) {
    const index = messages.findLastIndex((m) => m.role === "user")
    const answers = messages.slice(index + 1)
    if (
      messages[index]?.id !== body.retry_message_id ||
      answers.some((m) => m.status === "complete")
    ) {
      return httpError("BAD_REQUEST", "This message cannot be retried")
    }
    replaced = answers.map((m) => m.id)
    messages = messages.slice(0, index + 1)
  }

  // A kid never chooses: "normal" unless the admin fixed another strength (P01),
  // and asking for "Power" is refused. For everyone else a fixed strength wins
  // over the request (ADR-005).
  const wanted =
    profile.role === "kid"
      ? body.strength
      : (profile.fixedStrength ?? body.strength)
  // "Power" writes only: a drawing ignores the strength (ADR-005).
  const power = body.mode === "write" && wanted === POWER_STRENGTH
  // Decided before any key is read.
  let refusal: Refusal | null =
    power && !mayUsePower(profile) ? "MODEL_NOT_ALLOWED" : null
  // "Power" is never a kid's, whatever the column says.
  const chosen = profile.role === "kid" ? profile.fixedStrength : wanted
  const strength = !chosen || chosen === POWER_STRENGTH ? "normal" : chosen
  // Read on every message, so a change applies to the next one. Before the
  // migration, or when it cannot be read, the config alone decides.
  const settings = await store.getSettings().catch((error) => {
    log(`settings: ${String(error)}`)
    // A kid's answer depends on what the owner accepted: that is a failure, not
    // "not switched on".
    if (profile.role === "kid") throw error
    return { country: {}, models: {}, accepted_for_minors: [] }
  })
  const keyOf = keysOf(deps, profile)
  const allowed = (id: string) =>
    profile.role !== "kid" || allowsMinors(id, settings.accepted_for_minors)
  const task: Task = power ? POWER_STRENGTH : strength
  // Who writes: the admin's choice, else the instance config, else whoever has a
  // key (#92). Drawing has its own route, whatever the strength.
  const routes =
    body.mode === "draw"
      ? [INSTANCE.draw as Route]
      : candidates(primaryRoute(profile, task, settings.models), task)
  let writer: TextCall | null = null
  let apiKey = ""
  let barred: string | null = null
  // The plan of "Power" is checked before any key is read.
  if (!refusal && power && (await planUsedUp(deps, profile, "claude", true))) {
    refusal = "LIMIT_REACHED"
  }
  if (!refusal) {
    const picked = await pickRoute(routes, keyOf, allowed)
    if (!picked.route) {
      barred = picked.barred
      // A strength or a drawing nobody provides is not offered; without anyone to
      // write at all, the setup is broken.
      if (barred) refusal = "MINORS_NOT_ALLOWED"
      else if (power || body.mode === "draw") refusal = "MODEL_NOT_ALLOWED"
      else {
        const names = routes.map(({ provider }) => providerLabel(provider))
        log(`profile ${profile.id} has no ${names.join(" or ")} key`)
        return httpError("UPSTREAM", "The request could not be prepared")
      }
    } else if (
      !power &&
      (await planUsedUp(deps, profile, picked.route.provider, false))
    ) {
      refusal = "LIMIT_REACHED"
    } else {
      apiKey = picked.apiKey
      writer = textCall(deps, picked.route, apiKey)
      if (!writer) {
        log(`provider ${picked.route.provider} has no adapter`)
        return httpError("UPSTREAM", "The request could not be prepared")
      }
    }
  }
  // Only a conversation without a title is named.
  let namer: TextCall | null = null
  if (!refusal && !thread?.title) {
    const title = await pickRoute(
      candidates(
        {
          ...INSTANCE.title,
          model: helperModel(settings.models, TITLE_MODEL),
        },
        "title"
      ),
      keyOf,
      allowed
    )
    if (title.route) {
      namer = textCall(
        deps,
        title.route,
        title.apiKey,
        title.route.maxTokens ?? MAX_TITLE_TOKENS
      )
    }
  }

  const threadId = thread?.id ?? (await store.createThread(profile.id))
  if (body.message !== undefined) {
    try {
      const saved = {
        role: "user",
        content: body.message,
        status: "complete",
      } as const
      const id = await store.insertMessage({ threadId, ...saved })
      messages.push({ id, ...saved })
    } catch (error) {
      // Leave no empty conversation behind.
      if (!thread) {
        await store.deleteThread(threadId).catch((cause) => log(String(cause)))
      }
      throw error
    }
  }

  const question = messages[messages.length - 1]
  if (refusal) {
    const why = barred
      ? `provider ${barred} does not allow minors`
      : refusal === "LIMIT_REACHED"
        ? `${power ? "power " : ""}refused, the USD plan is used up`
        : power && !mayUsePower(profile)
          ? `power refused for role ${profile.role}`
          : `refused, no provider for ${body.mode === "draw" ? "drawing" : task}`
    log(`profile ${profile.id}: ${why}`)
    return refuseAnswer(threadId, question.id, refusal)
  }
  // Without it the kid still gets an answer, with the text of the group.
  let own: PromptOverride | null = null
  if (profile.role === "kid") {
    try {
      own = await store.getPromptOverride(
        profile.id,
        profile.ageGroup ?? DEFAULT_AGE_GROUP,
        profile.locale
      )
    } catch {
      // Not the error itself: the parent's text never reaches the log.
      log(`profile ${profile.id}: the edited prompt could not be read`)
    }
  }
  const prompt = (history: StoredMessage[]) => [
    {
      role: "system" as const,
      content: systemPrompt(profile, own, settings.country),
    },
    ...recentHistory(history),
  ]
  const asked = prompt(messages)
  const shorter = prompt(answeredOnly(messages))
  return {
    mode: body.mode,
    profile,
    apiKey,
    thread: { id: threadId, title: thread?.title ?? null },
    userMessageId: question.id,
    question: question.content,
    namer,
    replaced,
    writer: writer!,
    messages: asked,
    ifRefused:
      JSON.stringify(shorter) === JSON.stringify(asked) ? undefined : shorter,
  }
}

function httpError(
  code: HttpErrorCode,
  message: string,
  status: number = HTTP_ERROR_STATUS[code]
): Response {
  const error: ChatError<HttpErrorCode> = { code, message }
  return Response.json(error, { status })
}
