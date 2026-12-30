// Which adapter a provider id of config/instance.ts stands for.
import { INSTANCE } from "../config/instance.ts"
import { createClaudeProvider } from "./claude.ts"
import { createOneminProvider } from "./onemin.ts"
import {
  createOpenAICompatibleProvider,
  type CompatibleOptions,
} from "./openai-compatible.ts"
import type { TextProvider } from "./types.ts"

export function compatibleProvider(
  id: string,
  fetch?: typeof globalThis.fetch
): TextProvider | null {
  const entry = (
    INSTANCE.providers as Record<string, Partial<CompatibleOptions> & object>
  )[id] as (CompatibleOptions & { api?: string }) | undefined
  return entry?.api === "openai-compatible"
    ? createOpenAICompatibleProvider({ ...entry, fetch })
    : null
}

export interface Adapters {
  /** 1min. */
  provider: TextProvider
  claude: TextProvider
  /** The writer of an openai-compatible provider of the instance, else null. */
  compatible: (provider: string) => TextProvider | null
}

export function adapterFor(
  { provider, claude, compatible }: Adapters,
  id: string
): TextProvider | null {
  if (id === "onemin") return provider
  return id === "claude" ? claude : compatible(id)
}

/** The adapters of an Edge Function, from its environment. */
export function createAdapters(env: (name: string) => string | undefined) {
  return {
    provider: createOneminProvider({
      // Set only on the local stack, to reach a mock instead of 1min.
      baseUrl: env("ONEMIN_BASE_URL"),
    }),
    claude: createClaudeProvider({
      effort: INSTANCE.strengths.admin.power.effort,
      // Set only on the local stack, to reach a mock instead of Claude.
      baseUrl: env("CLAUDE_BASE_URL"),
    }),
    compatible: (id: string) => compatibleProvider(id),
  }
}
