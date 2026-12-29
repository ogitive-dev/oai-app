// The adapter of a provider that config/instance.ts declares as
// openai-compatible; null for any other id.
import { INSTANCE } from "../config/instance.ts"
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
