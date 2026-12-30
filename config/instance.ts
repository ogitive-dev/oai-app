// The one file that describes an OAI instance (ADR-006, D-047): its name and domain, the
// providers it uses, which provider and model answers each strength for each role, what the
// models cost and how the monthly quota is counted. config/models.ts and the Edge Functions
// read it; a family sets up its own instance by editing this file (D-048). The functions import
// it through the symlink supabase/functions/_shared/config, so keep it free of imports.

export const INSTANCE = {
  name: "OAI",
  // Where this instance lives. After changing `domain` or `worker` run
  // `pnpm instance`, which writes them into apps/web/wrangler.jsonc.
  domain: "ai.example.com",
  /** The Cloudflare Worker, as named in the dashboard. */
  worker: "oai-app",
  /** The Supabase the functions are deployed to (infra/deploy-functions.sh). */
  supabaseUrl: "https://supabase.example.com",

  /**
   * The catalog of providers this instance may use. `quota` says how a call is paid for:
   * "credits" (1min, per token) or "usd" (per token, the plan of V04). An entry with
   * `api: "openai-compatible"` needs no code of its own: its base URL and the name of its
   * output limit are all oai-chat reads. None of them is used until a strength routes to it.
   */
  // `allowsMinors` (D-050, V4-10): may a child's text be sent there. Terms read
  // 2026-12-27; where they are not clear it is false.
  providers: {
    // Those under 18 are not permitted to use the service (its API is not named):
    // https://1min.ai/terms
    onemin: {
      allowsMinors: false,
      label: "1min",
      quota: "credits",
      // Sent as reasoning_effort with these models. gpt-6-luna thinks by default,
      // and thinking would use up the 30 tokens of a title (#82).
      reasoningEffort: { "gpt-6-luna": "none", "gpt-5.6-luna": "none" },
    },
    // Allowed with safeguards: https://support.claude.com/en/articles/9307344
    claude: { label: "Claude", quota: "usd", allowsMinors: true },
    // 18+ for the account, and end users are under each model provider's terms:
    // https://openrouter.ai/terms
    openrouter: {
      allowsMinors: false,
      label: "OpenRouter",
      quota: "usd",
      api: "openai-compatible",
      baseUrl: "https://openrouter.ai/api/v1",
      maxTokensField: "max_tokens",
    },
    // Minors need parental consent, and under 13 zero data retention first:
    // https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance
    openai: {
      allowsMinors: false,
      label: "OpenAI",
      quota: "usd",
      api: "openai-compatible",
      baseUrl: "https://api.openai.com/v1",
      maxTokensField: "max_completion_tokens",
    },
    // "Primarily intended for adults" (2.1):
    // https://cdn.deepseek.com/policies/en-US/deepseek-terms-of-use.html
    deepseek: {
      allowsMinors: false,
      label: "DeepSeek",
      quota: "usd",
      api: "openai-compatible",
      baseUrl: "https://api.deepseek.com",
      maxTokensField: "max_tokens",
    },
  },

  /**
   * Price per million tokens of every model, in the unit of its provider's quota. A replaced
   * model stays: old usage rows name it. 1min models are measured in docs/reference/1min-models.md
   * (D-015, D-016), the Claude model in ADR-005.
   */
  prices: {
    onemin: {
      "gpt-4.1-mini": { input: 1.2, output: 4.8 },
      // Measured from two calls in 1min's Usage Records, 2026-12-27 (#82).
      "gpt-6-luna": { input: 0.3, output: 1.5 },
      "gpt-5.4-mini": { input: 2.25, output: 13.5 },
      "gpt-5.4": { input: 7.5, output: 45 },
      // Choosable by the admin (#91), measured 2026-12-27 (docs/reference/1min-models.md).
      "gpt-5.6-luna": { input: 3, output: 18 },
      "gpt-6.1-terra": { input: 3, output: 15 },
      "gpt-6.2-sol": { input: 6, output: 30 },
    },
    claude: {
      "claude-opus-5-6": { input: 4, output: 20 },
      // Not called any more; old usage rows are priced with it.
      "claude-opus-5-5": { input: 4, output: 20 },
      // https://platform.claude.com/docs/en/about-claude/pricing (2026-12-27);
      // shortcut: Haiku costs more for a prompt over 100k tokens, and no call of
      // OAI gets near it (an answer: a message of 4000 characters and 3000
      // tokens of history; a review: one cut message with its context), so there
      // is one price per model and monthly sums of tokens can be priced. When a
      // limit grows past that, price the long prompt per call, on the server.
      "claude-sonnet-5-6": { input: 2, output: 10 },
      "claude-haiku-5-5": { input: 0.1, output: 0.5 },
    },
  },

  /**
   * Who answers each strength, by role (ADR-005). A role without "power" may not use it; a
   * kid is held to fast, normal and smart.
   */
  strengths: {
    kid: {
      fast: { provider: "onemin", model: "gpt-6-luna" },
      normal: { provider: "onemin", model: "gpt-5.4-mini" },
      smart: { provider: "onemin", model: "gpt-5.4" },
    },
    adult: {
      fast: { provider: "onemin", model: "gpt-6-luna" },
      normal: { provider: "onemin", model: "gpt-5.4-mini" },
      smart: { provider: "onemin", model: "gpt-5.4" },
      // Thinking counts toward `maxTokens`; some models refuse `effort`.
      power: {
        provider: "claude",
        model: "claude-opus-5-6",
        maxTokens: 4000,
        effort: "low",
      },
    },
    admin: {
      fast: { provider: "onemin", model: "gpt-6-luna" },
      normal: { provider: "onemin", model: "gpt-5.4-mini" },
      smart: { provider: "onemin", model: "gpt-5.4" },
      power: {
        provider: "claude",
        model: "claude-opus-5-6",
        maxTokens: 4000,
        effort: "low",
      },
    },
  },

  /** Names new conversations (D-015). */
  title: { provider: "onemin", model: "gpt-6-luna" },

  /** Classifies the children's messages for the parents. */
  review: { provider: "onemin", model: "gpt-6-luna" },

  /**
   * Used where the provider of a route above has no key (#92): the first one here
   * that has a key. Thinking counts toward `maxTokens`.
   */
  fallbacks: {
    claude: {
      fast: { model: "claude-haiku-5-5", maxTokens: 4000 },
      normal: { model: "claude-sonnet-5-6", maxTokens: 4000 },
      smart: { model: "claude-opus-5-6", maxTokens: 4000 },
      title: { model: "claude-haiku-5-5", maxTokens: 1000 },
      review: { model: "claude-haiku-5-5", maxTokens: 2000 },
    },
  },

  /**
   * How a member's month is limited (#71): "credits" (the 1min plan, plus the USD
   * plan of paid calls), "usd" (every paid call against `monthly_usd_plan`) or
   * "off".
   */
  quota: "credits" as "credits" | "usd" | "off",

  /** Draws the pictures of "Nacrtaj" mode (D-018); `credits` is one low-quality 1024×1024 picture. */
  draw: { provider: "onemin", model: "gpt-image-2.5-flare", credits: 17_745 },
} as const
