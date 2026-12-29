// What oai-chat reads and writes. It runs as service_role, which bypasses row
// level security, so every caller has to check ownership itself.
import type {
  AgeGroup,
  InstanceSettings,
  MessageStatus,
  RequestStrength,
} from "../_shared/contract/index.ts"

export interface Profile {
  id: string
  role: "admin" | "adult" | "kid"
  /** A kid's only; absent or null keeps the prompt from before the groups. */
  ageGroup?: AgeGroup | null
  locale: "sr-Latn" | "sr-Cyrl" | "tr" | "en"
  /** Credits per month (D-017). */
  monthlyPlan: number
  /** Dollars per month for "Power" (ADR-005). */
  monthlyUsdPlan: number
  /** Written answers use it whatever the request asks; null: the member chooses. */
  fixedStrength: RequestStrength | null
  active: boolean
}

/** The admin's text of a kid's prompt (#88). */
export interface PromptOverride {
  style: string
  homework: string
}

export interface Thread {
  id: string
  title: string | null
}

export interface StoredMessage {
  id: string
  role: "user" | "assistant"
  content: string
  status: MessageStatus
}

export interface NewMessage extends Omit<StoredMessage, "id"> {
  id?: string
  threadId: string
  /** Path of a drawn picture in IMAGE_BUCKET. */
  imagePath?: string
}

export interface UsageEntry {
  profileId: string
  messageId: string | null
  model: string
  tokensIn: number
  tokensOut: number
  credits: number
}

export interface UsageRow {
  model: string
  tokensIn: number
  tokensOut: number
  /** 1min credits; 0 for a Claude call. */
  credits: number
  createdAt: string
}

/** Every method throws when the service behind it fails. */
export interface ChatStore {
  /** null when the token is not a valid session of a user. */
  getUserId(jwt: string): Promise<string | null>
  getProfile(userId: string): Promise<Profile | null>
  /** What the family changed (#91); empty while there is no row. */
  getSettings(): Promise<
    Pick<InstanceSettings, "country" | "models" | "accepted_for_minors">
  >
  /** null while the text of the age group is not edited. */
  getPromptOverride(
    profileId: string,
    ageGroup: AgeGroup,
    locale: Profile["locale"]
  ): Promise<PromptOverride | null>
  /** null when there is no key for an active profile. */
  getOneminKey(profileId: string): Promise<string | null>
  /**
   * The family's Claude key. null while none is stored, and for any profile
   * that may not use "Power": the database decides that too (ADR-005).
   */
  getClaudeKey(profileId: string): Promise<string | null>
  /** The key of an openai-compatible provider; null while none is stored. */
  getProviderKey(profileId: string, provider: string): Promise<string | null>
  /** null when the thread does not exist or belongs to someone else. */
  getThread(threadId: string, ownerId: string): Promise<Thread | null>
  createThread(ownerId: string): Promise<string>
  deleteThread(threadId: string): Promise<void>
  /** The newest `limit` messages, oldest first. */
  listRecentMessages(threadId: string, limit: number): Promise<StoredMessage[]>
  /** Returns the id of the new message. */
  insertMessage(message: NewMessage): Promise<string>
  deleteMessages(ids: string[]): Promise<void>
  /** Writes a new WebP file to IMAGE_BUCKET. */
  saveImage(path: string, picture: Uint8Array): Promise<void>
  deleteImage(path: string): Promise<void>
  insertUsage(entry: UsageEntry): Promise<void>
  listUsageSince(profileId: string, since: string): Promise<UsageRow[]>
  /** Never overwrites an existing title. */
  setThreadTitle(threadId: string, title: string): Promise<void>
}
