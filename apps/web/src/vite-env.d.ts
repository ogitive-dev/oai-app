/// <reference types="vite/client" />

/** "v1.2712.4" (build/version-json.ts); empty when the build could not tell. */
declare const __APP_VERSION__: string

// Build variables; all of them are public.
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  readonly VITE_DB_SCHEMA?: string
  /** Public VAPID key of Web Push (V3-04); without it the card is not offered. */
  readonly VITE_OAI_VAPID_PUBLIC?: string
  /** "1" in development: sign in against src/mocks/supabase.ts. */
  readonly VITE_MOCK_API?: string
}
