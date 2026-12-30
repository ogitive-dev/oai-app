import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type {
  AgeGroup,
  KidPrompt,
  InstanceSettings,
  SettingsPatch,
  MessageStatus,
  RequestStrength,
  Strength,
} from "@oai/shared"
import type { Locale } from "../i18n/index.ts"
import type { Theme } from "../theme/theme.ts"

/** What the app reads of `oai.profiles` (supabase/migrations). */
export type Profile = {
  id: string
  email: string
  display_name: string
  role: "admin" | "adult" | "kid"
  ui_locale: Locale
  /** null follows the system light/dark setting. */
  theme: Theme | null
  /** Set: the server answers with it, and the member gets no choice (V06). */
  fixed_strength: RequestStrength | null
  /** A kid's age group (#86); missing before its migration. */
  age_group?: AgeGroup | null
  /** A parent who reads the children's overview (V3, D-054); never a kid. */
  review_recipient: boolean
}

/** The counts of one child and one week (supabase/migrations: summaries). */
export type SummaryRow = {
  id: string
  profile_id: string
  period_start: string
  period_end: string
  questions: number
  flagged: number
  urgent: number
  unreviewed: number
  topics: Record<string, number>
  categories: Record<string, number>
  previous: {
    questions: number
    flagged: number
    topics: Record<string, number>
  }
}

export type FlaggedRow = {
  review_id: string
  message_id: string
  thread_id: string
  thread_title: string | null
  thread_hidden: boolean
  category: string
  urgent: boolean
  /** { "<ui_locale>": text } */
  reason: Record<string, string> | null
  message_at: string
}

/** An urgent flag this parent has not opened yet (V3-04). */
export type UnreadRow = FlaggedRow & { child_id: string }

export type PushSubscriptionRow = {
  endpoint: string
  p256dh: string
  auth: string
}

/** A member as the admin's "Family" screen reads them (P01). */
export type FamilyMember = {
  id: string
  display_name: string
  role: Profile["role"]
  monthly_plan: number
  monthly_usd_plan: number
  review_enabled: boolean
  fixed_strength: Strength | null
  /** Missing: the database is from before the age groups (#86). */
  age_group?: AgeGroup | null
  /** Groups with an edited text (#88); missing before its migration. */
  edited_age_groups?: string[]
  /** This month, without the review of the kids' messages. */
  credits: number
  review_credits: number
  tokens: { model: string; tokens_in: number; tokens_out: number }[]
}

export type KidSettings = Pick<
  FamilyMember,
  "review_enabled" | "monthly_plan" | "fixed_strength" | "age_group"
>

// Only what the client touches (docs/api-contract.md §10): it changes the theme
// of its profile and the title of a conversation, deletes conversations, and only
// reads their messages.
type Database = {
  oai: {
    Tables: {
      profiles: {
        Row: Profile
        Insert: never
        Update: { theme?: Theme | null }
        Relationships: []
      }
      threads: {
        Row: {
          id: string
          owner_id: string
          title: string | null
          updated_at: string
          deleted_at: string | null
        }
        Insert: never
        Update: { title?: string }
        Relationships: []
      }
      reviews: {
        Row: { message_id: string; category: string }
        Insert: never
        Update: never
        Relationships: []
      }
      push_subscriptions: {
        Row: PushSubscriptionRow
        Insert: PushSubscriptionRow
        Update: never
        Relationships: []
      }
      summaries: {
        Row: SummaryRow
        Insert: never
        Update: never
        Relationships: []
      }
      messages: {
        Row: {
          id: string
          thread_id: string
          role: "user" | "assistant"
          content: string
          image_path: string | null
          status: MessageStatus
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: [
          {
            foreignKeyName: "messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "threads"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: Record<never, never>
    Functions: {
      /** A kid's delete only hides the conversation (D-049). */
      hide_thread: { Args: { p_thread_id: string }; Returns: undefined }
      /** Admin only (P01). */
      family_overview: {
        Args: Record<string, never>
        Returns: FamilyMember[]
      }
      /** Also before sign-in (#91). */
      contact_name: { Args: Record<string, never>; Returns: string | null }
      /** Admin only (#91). */
      get_settings: {
        Args: Record<string, never>
        Returns: InstanceSettings
      }
      set_settings: {
        Args: { p_patch: SettingsPatch }
        Returns: InstanceSettings
      }
      get_kid_prompt: {
        Args: { p_profile_id: string }
        Returns: KidPrompt[]
      }
      set_kid_prompt: {
        Args: {
          p_profile_id: string
          p_age_group: AgeGroup
          p_style: string
          p_homework: string
        }
        Returns: undefined
      }
      reset_kid_prompt: {
        Args: { p_profile_id: string; p_age_group: AgeGroup }
        Returns: undefined
      }
      update_kid: {
        Args: {
          p_profile_id: string
          p_review_enabled: boolean
          p_monthly_plan: number
          p_fixed_strength: KidSettings["fixed_strength"]
          p_age_group?: KidSettings["age_group"]
        }
        Returns: undefined
      }
      /** The reviewed children a recipient can read about. */
      review_children: {
        Args: Record<string, never>
        Returns: { id: string; display_name: string }[]
      }
      unread_urgent: {
        Args: Record<string, never>
        Returns: UnreadRow[]
      }
      mark_thread_read: { Args: { p_thread_id: string }; Returns: undefined }
      flagged_messages: {
        Args: { p_child: string; p_start: string; p_end: string }
        Returns: FlaggedRow[]
      }
    }
  }
}

export type OaiClient = SupabaseClient<Database, "oai">

export interface SupabaseConfig {
  url: string
  anonKey: string
  schema: string
}

/**
 * The build variables, or null if one is missing or the
 * address is not usable: the app then still starts and says so.
 */
export function readSupabaseConfig(env: {
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_ANON_KEY?: string
  VITE_DB_SCHEMA?: string
}): SupabaseConfig | null {
  const url = env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, "")
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim()
  const schema = env.VITE_DB_SCHEMA?.trim()
  if (!url || !/^https?:\/\/[^/\s]/.test(url) || !anonKey || !schema) {
    return null
  }
  return { url, anonKey, schema }
}

export function createOaiClient(
  { url, anonKey, schema }: SupabaseConfig,
  /** Replaced by tests and by the mock. */
  customFetch?: typeof fetch
): OaiClient | null {
  try {
    return createClient<Database, "oai">(url, anonKey, {
      db: { schema: schema as "oai" },
      // D-011: the session stays until the account is turned off.
      auth: { persistSession: true, autoRefreshToken: true },
      global: customFetch ? { fetch: customFetch } : {},
    })
  } catch {
    // An address that passes the check above and still cannot be parsed.
    return null
  }
}
