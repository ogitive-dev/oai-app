// Strength → model and the price of every model: 1min models in 1min credits per
// token (D-015, D-016), the Claude model
// of "Power" in US dollars (ADR-005). The values live in config/instance.ts (ADR-006); this
// file derives the names the code has always used, and the cost functions. The Edge Functions
// import it through the symlink supabase/functions/_shared/config.
import { INSTANCE } from "./instance.ts"

export const MODEL_PRICES = INSTANCE.prices.onemin

export type ModelId = keyof typeof MODEL_PRICES

/** The 1min models of the strengths a kid has; adults and admins get the same ones. */
export const STRENGTH_MODELS = {
  fast: INSTANCE.strengths.adult.fast.model,
  normal: INSTANCE.strengths.adult.normal.model,
  smart: INSTANCE.strengths.adult.smart.model,
} as const satisfies Record<string, ModelId>

/**
 * The models the admin may choose for a strength (#91): those rated 4.5 or more
 * in docs/reference/1min-models.md. The migration of the settings repeats the
 * list, and a test keeps the two the same.
 */
export const CHOOSABLE_MODELS = [
  "gpt-6-luna",
  "gpt-5.4-mini",
  "gpt-5.6-luna",
  "gpt-6.1-terra",
  "gpt-6.2-sol",
  "gpt-5.4",
] as const satisfies readonly ModelId[]

/**
 * Those also tried on the title and the review of the children's messages: these
 * follow "fast" only to one of them, and otherwise stay as configured.
 */
export const HELPER_MODELS: readonly ModelId[] = ["gpt-6-luna", "gpt-5.6-luna"]

/** USD per million tokens. A replaced model stays: old usage rows name it. */
export const CLAUDE_PRICES_USD = INSTANCE.prices.claude

export type ClaudeModelId = keyof typeof CLAUDE_PRICES_USD

/**
 * The model of "Power" (ADR-005); ticket C0 confirms it and its price. Thinking
 * counts toward `maxTokens`; some models refuse `effort`.
 */
export const POWER_MODEL = {
  id: INSTANCE.strengths.adult.power.model,
  maxTokens: INSTANCE.strengths.adult.power.maxTokens,
  effort: INSTANCE.strengths.adult.power.effort,
} as const satisfies { id: ClaudeModelId; maxTokens: number; effort: string }

/**
 * What one call paid in dollars cost, in millionths of a dollar, the unit of the
 * prices: Claude and any other provider but 1min. 0 for a model without a price.
 */
export function claudeMicroUsd(
  model: string,
  tokensIn: number,
  tokensOut: number
): number {
  const prices: Partial<Record<string, { input: number; output: number }>> =
    Object.assign(
      {},
      ...Object.entries(INSTANCE.prices).map(([id, list]) =>
        id === "onemin" ? {} : list
      )
    )
  const price = prices[model]
  return price ? tokensIn * price.input + tokensOut * price.output : 0
}

/**
 * Whether the usage shows that a member is answered by a provider paid in
 * dollars (#94): a paid call other than "Power", the only one a member on 1min
 * pays dollars for. No key is read for this.
 */
export function answeredInDollars(
  role: keyof typeof INSTANCE.strengths,
  models: string[]
): boolean {
  const { power } = INSTANCE.strengths[role] as Partial<
    Record<string, { model: string }>
  >
  return models.some(
    (model) => model !== power?.model && claudeMicroUsd(model, 1, 1) > 0
  )
}

/** Names new conversations (D-015). */
export const TITLE_MODEL: ModelId = INSTANCE.title.model

/** Draws the pictures of "Nacrtaj" mode (D-018). */
export const IMAGE_MODEL = INSTANCE.draw.model

/** What 1min reserves for one picture: low quality, 1024×1024 (RULES §2, measured 2026-12-25, #80). */
export const IMAGE_CREDITS = INSTANCE.draw.credits

/**
 * What 1min charges for one call: input and output are rounded to whole credits
 * separately, which matches every measured Usage Record.
 */
export function creditsFor(
  model: ModelId,
  tokensIn: number,
  tokensOut: number
): number {
  const price = MODEL_PRICES[model]
  return (
    Math.round(tokensIn * price.input) + Math.round(tokensOut * price.output)
  )
}

/**
 * Whether a child's text may be sent to this provider (D-050): its terms allow
 * it, or the owner of the instance accepted it. An unknown one may not; the type
 * refuses a provider of the instance without the field.
 */
export function allowsMinors(
  provider: string,
  accepted: readonly string[] = []
): boolean {
  const providers: Record<string, { allowsMinors: boolean }> =
    INSTANCE.providers
  return (
    providers[provider]?.allowsMinors === true || accepted.includes(provider)
  )
}

/** The admin's choice for a strength, if it is still on the list. */
export function chosenModel(
  models: Partial<Record<string, string>>,
  strength: string
): ModelId | undefined {
  return CHOOSABLE_MODELS.find((model) => model === models[strength])
}

/** The model of the title or the review: it follows "fast" only where tried. */
export function helperModel(
  models: Partial<Record<string, string>>,
  configured: ModelId
): ModelId {
  return HELPER_MODELS.find((model) => model === models.fast) ?? configured
}
