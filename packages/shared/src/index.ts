// The oai-chat API contract (docs/api-contract.md, ADR-003), imported by the web
// app and by the Edge Functions. The functions reach this folder through the
// symlink supabase/functions/_shared/contract and run it on Deno, so keep it free
// of dependencies and use relative imports with the .ts extension only.

export const CHAT_FUNCTION_PATH = "/functions/v1/oai-chat"

/** Longest message in UTF-16 code units (`string.length`), after trimming. */
export const MAX_MESSAGE_LENGTH = 4000

/** Private Storage bucket of the drawn pictures (ADR-004). */
export const IMAGE_BUCKET = "oai-images"

export const CHAT_MODES = ["write", "draw"] as const
export type ChatMode = (typeof CHAT_MODES)[number]

/** The 1min strengths, all that the web app's picker offers. */
export const STRENGTHS = ["fast", "normal", "smart"] as const
export type Strength = (typeof STRENGTHS)[number]

/** Written answers by Claude, for adult and admin profiles only (ADR-005). */
export const POWER_STRENGTH = "power"
/** Every strength a request may carry. */
export const REQUEST_STRENGTHS = [...STRENGTHS, POWER_STRENGTH] as const
export type RequestStrength = (typeof REQUEST_STRENGTHS)[number]

/**
 * `oai.profiles.age_group` of a kid: a range, never a date of birth; null keeps
 * the prompt from before the groups (#86).
 */
export const AGE_GROUPS = ["6-8", "9-12", "13-17"] as const
export type AgeGroup = (typeof AGE_GROUPS)[number]
/** The pack of a kid without one (#91). */
export const DEFAULT_AGE_GROUP: AgeGroup = "9-12"

/** The longest "how you write" or "homework" of the admin's own text (#88). */
export const KID_PROMPT_MAX_CHARS = 1000

/**
 * A row of `rpc get_kid_prompt`: the kid's age group and language; `style` and
 * `homework` are null while the text of the group is not edited.
 */
export interface KidPrompt {
  age_group: AgeGroup
  locale: "sr-Latn" | "sr-Cyrl" | "tr" | "en"
  style: string | null
  homework: string | null
}

// Instance settings (#91) ------------------------------------------------------

export const CONTACT_NAME_MAX_CHARS = 60

/** The longest paragraph about the country, per language and age band. */
export const COUNTRY_TEXT_MAX_CHARS = 1000

export type AgeBand = "6-12" | "13-17"

/** The last paragraph of a kid's prompt; a missing text adds no paragraph. */
export type CountryTexts = Partial<
  Record<KidPrompt["locale"], Partial<Record<AgeBand, string>>>
>

/**
 * The model the admin chose for a strength, one of `CHOOSABLE_MODELS`
 * (config/models.ts); a missing strength keeps the model of the config.
 */
export type ChosenModels = Partial<Record<Strength, string>>

/** `rpc get_settings` and the answer of `rpc set_settings`. */
export interface InstanceSettings {
  /** Who a member is told to ask; null: the text names nobody. */
  contact_name: string | null
  country: CountryTexts
  models: ChosenModels
  /** Providers the owner accepts for children (V4-10), by id. */
  accepted_for_minors: string[]
}

/** `p_patch` of `rpc set_settings`: a present key replaces the stored value. */
export type SettingsPatch = Partial<InstanceSettings>

/** `oai.messages.status`; `stopped` and `error` mark a cut-short answer. */
export const MESSAGE_STATUSES = ["complete", "stopped", "error"] as const
export type MessageStatus = (typeof MESSAGE_STATUSES)[number]

// Request (POST) ---------------------------------------------------------------

interface ChatRequestBase {
  mode: ChatMode
  /**
   * Ignored in draw mode. A kid profile always gets "normal", except that it is
   * refused "power". A profile with a fixed strength
   * (`oai.profiles.fixed_strength`) gets that one, whatever is sent.
   */
  strength: RequestStrength
}

export interface NewMessageRequest extends ChatRequestBase {
  /** null starts a new conversation. */
  thread_id: string | null
  message: string
  retry_message_id?: never
}

/** Answers an already saved user message again, without saving it twice. */
export interface RetryRequest extends ChatRequestBase {
  thread_id: string
  /** The last user message of the thread, if it has no complete answer. */
  retry_message_id: string
  message?: never
}

export type ChatRequest = NewMessageRequest | RetryRequest

// Quota ------------------------------------------------------------------------

export type MonthWarning = "near" | "over"

/**
 * Shares of one plan only: the client never receives credits or dollars (D-016).
 */
export interface QuotaShares {
  /** Today's spending as a whole percent of today's guideline; can exceed 100. */
  day_percent: number
  /** This month's spending as a whole percent of the plan; can exceed 100. */
  month_percent: number
  /** True once today's guideline is used up. */
  day_over: boolean
  /** "near" from 80% of the monthly plan, "over" above 100%. */
  month_warning: MonthWarning | null
}

/** The shares of the 1min plan, and for "Power" those of the USD plan. */
export interface Quota extends QuotaShares {
  /** First day of the next month, "YYYY-MM-DD"; both plans renew then. */
  renews_on: string
  /**
   * Only for adult and admin profiles. From a month_percent of 100 "power"
   * answers LIMIT_REACHED, while the other strengths keep working.
   */
  power?: QuotaShares
}

/** How the instance limits a member's month (#71). */
export type QuotaKind = "credits" | "usd" | "off"

/**
 * What the instance can do for this member with the keys it holds (#92). No key
 * or part of one is ever here. The app shows only what is offered.
 */
export interface Offer {
  /** Strengths with a provider; "power" only for who may use it. */
  strengths: RequestStrength[]
  draw: boolean
  /**
   * Admin only: false while no provider may review the children's messages, so
   * nothing is reviewed.
   */
  review?: boolean
  /** Admin only: false without a 1min key, so there are no models to choose. */
  models?: boolean
  quota: QuotaKind
}

/** Body of `GET` on the function. */
export interface QuotaResponse {
  quota: Quota
  /** Absent from a function older than #92: offer everything, as before. */
  offer?: Offer
}

/** Tokens of one answer; both are 0 for a drawn picture. */
export interface Usage {
  tokens_in: number
  tokens_out: number
}

// Errors -----------------------------------------------------------------------

/** Errors answered with an HTTP status: nothing was saved or spent. */
export const HTTP_ERROR_STATUS = {
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  NO_ACCESS: 403,
  UPSTREAM: 502,
} as const
export type HttpErrorCode = keyof typeof HTTP_ERROR_STATUS

/** Errors sent as an `error` event: the user message is already saved. */
export const STREAM_ERROR_CODES = [
  "LIMIT_REACHED",
  "MODEL_NOT_ALLOWED",
  // A kid, and a provider that may not get a child's text (D-050).
  "MINORS_NOT_ALLOWED",
  "UPSTREAM",
  // The provider's content filter would not take the question (#85).
  "CONTENT_REFUSED",
] as const
export type StreamErrorCode = (typeof STREAM_ERROR_CODES)[number]

export type ChatErrorCode = HttpErrorCode | StreamErrorCode

export interface ChatError<Code extends ChatErrorCode = ChatErrorCode> {
  code: Code
  /** Technical text for logs, never shown to the user and never a secret. */
  message: string
}

// SSE events -------------------------------------------------------------------

export interface ChatEventData {
  /** Always first. */
  meta: {
    thread_id: string
    user_message_id: string
    /** Reserved id of the answer; no row exists if nothing was produced. */
    message_id: string
  }
  /** Write mode only, zero or more. */
  delta: { text: string }
  /** Draw mode only: path in IMAGE_BUCKET, before `done`. */
  image: { path: string }
  /** Final: the answer and its usage are saved. */
  done: { usage: Usage; quota: Quota }
  /** Final. */
  error: ChatError<StreamErrorCode>
}

export type ChatEventName = keyof ChatEventData

/** One event, narrowed by `event`. */
export type ChatEvent = {
  [Name in ChatEventName]: { event: Name; data: ChatEventData[Name] }
}[ChatEventName]

/** The wire form of an event, for the function and for mocks of it. */
export function formatSseEvent({ event, data }: ChatEvent): string {
  // JSON.stringify escapes line breaks, so the data always fits on one line.
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
}
