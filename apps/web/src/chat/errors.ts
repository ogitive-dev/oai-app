// What the user gets to see for each failure (docs/api-contract.md §6), as keys
// of docs/copy.md. The technical `message` of an error is never shown.

import type { ChatMode } from "@oai/shared"
import type { ChatFailureReason } from "./stream.ts"

export type ChatCopyKey =
  | "chat.error.title"
  | "chat.error.body"
  | "chat.retry"
  | "chat.nominors.title"
  | "chat.nominors.body"
  | "chat.refused.kid"
  | "chat.refused.adult"
  | "draw.error"
  | "limit.title"
  | "limit.body.kid"
  | "limit.body.adult"
  | "noaccess.title"
  | "noaccess.body.kid"
  | "noaccess.body.adult"

export type FailureView =
  /** Refresh the session, and show the login if that fails too. */
  | { type: "sign-in" }
  /** The "no access" screen. */
  | { type: "no-access"; titleKey: ChatCopyKey; bodyKey: ChatCopyKey }
  /**
   * Locks the composer, without an empty answer bubble. The body takes
   * `{date}` = `renews_on` of the last known quota.
   */
  | { type: "limit"; titleKey: ChatCopyKey; bodyKey: ChatCopyKey }
  /** An error inside the conversation. */
  | {
      type: "error"
      titleKey: ChatCopyKey | null
      bodyKey: ChatCopyKey
      /** null: sending the same request again cannot help. */
      retryKey: ChatCopyKey | null
      keepInComposer: boolean
    }

export function failureView(
  reason: ChatFailureReason,
  { mode, kid }: { mode: ChatMode; kid: boolean }
): FailureView {
  const profile = kid ? "kid" : "adult"
  const connectionError = {
    type: "error",
    titleKey: "chat.error.title",
    bodyKey: "chat.error.body",
    retryKey: "chat.retry",
    keepInComposer: false,
  } as const satisfies FailureView
  // The server replied, so the connection works: it is never blamed. A drawing
  // has one text for whatever went wrong with it.
  const serverError = {
    ...connectionError,
    titleKey: null,
    bodyKey: mode === "draw" ? "draw.error" : "chat.error.body",
  } as const satisfies FailureView

  switch (reason) {
    case "UNAUTHORIZED":
      return { type: "sign-in" }
    case "NO_ACCESS":
      return {
        type: "no-access",
        titleKey: "noaccess.title",
        bodyKey: `noaccess.body.${profile}`,
      }
    case "LIMIT_REACHED":
      return {
        type: "limit",
        titleKey: "limit.title",
        bodyKey: `limit.body.${profile}`,
      }
    case "BAD_REQUEST":
      return { ...serverError, retryKey: null, keepInComposer: true }
    case "INTERRUPTED":
    case "TIMEOUT":
      return mode === "draw" ? serverError : connectionError
    // Not a failure of the connection: the owner has to switch it on.
    case "MINORS_NOT_ALLOWED":
      return {
        ...serverError,
        titleKey: "chat.nominors.title",
        bodyKey: "chat.nominors.body",
        retryKey: null,
      }
    // The same question would be refused again.
    case "CONTENT_REFUSED":
      return {
        ...serverError,
        bodyKey: `chat.refused.${profile}`,
        retryKey: null,
      }
    // UPSTREAM, MODEL_NOT_ALLOWED and a code the server added after this build.
    default:
      return serverError
  }
}
