import {
  CHAT_MODES,
  HTTP_ERROR_STATUS,
  STREAM_ERROR_CODES,
  type HttpErrorCode,
} from "@oai/shared"
import { describe, expect, it } from "vitest"
import copy from "../../../../docs/copy.md?raw"
import { failureView } from "./errors.ts"
import type { ChatFailureReason } from "./stream.ts"
import { openFailure } from "./useChat.ts"

const reasons: ChatFailureReason[] = [
  ...new Set([
    ...(Object.keys(HTTP_ERROR_STATUS) as HttpErrorCode[]),
    ...STREAM_ERROR_CODES,
    "INTERRUPTED" as const,
    "TIMEOUT" as const,
  ]),
]

const write = { mode: "write", kid: false } as const

const connectionError = {
  type: "error",
  titleKey: "chat.error.title",
  bodyKey: "chat.error.body",
  retryKey: "chat.retry",
  keepInComposer: false,
}

describe("failureView", () => {
  it("sends an unauthorized user to sign in", () => {
    expect(failureView("UNAUTHORIZED", write)).toEqual({ type: "sign-in" })
  })

  it.each([
    [true, "kid"],
    [false, "adult"],
  ])("picks the texts by profile (kid: %s)", (kid, profile) => {
    expect(failureView("NO_ACCESS", { mode: "write", kid })).toEqual({
      type: "no-access",
      titleKey: "noaccess.title",
      bodyKey: `noaccess.body.${profile}`,
    })
    expect(failureView("LIMIT_REACHED", { mode: "draw", kid })).toEqual({
      type: "limit",
      titleKey: "limit.title",
      bodyKey: `limit.body.${profile}`,
    })
  })

  const serverError = { ...connectionError, titleKey: null }
  const noPicture = { ...serverError, bodyKey: "draw.error" }

  it.each([
    [true, "kid"],
    [false, "adult"],
  ])("says a refused question by profile, without a retry", (kid, profile) => {
    expect(failureView("CONTENT_REFUSED", { mode: "write", kid })).toEqual({
      ...serverError,
      bodyKey: `chat.refused.${profile}`,
      retryKey: null,
    })
  })

  // What a build from before a new code does with it, #85 included.
  it("shows a code it does not know as any server error", () => {
    const later = "A_LATER_CODE" as ChatFailureReason
    expect(failureView(later, write)).toEqual(failureView("UPSTREAM", write))
  })

  it("keeps a rejected message in the composer without a retry", () => {
    expect(failureView("BAD_REQUEST", write)).toEqual({
      ...serverError,
      retryKey: null,
      keepInComposer: true,
    })
  })

  it.each(["INTERRUPTED", "TIMEOUT"] as const)(
    "blames the connection after %s",
    (reason) => {
      expect(failureView(reason, write)).toEqual(connectionError)
    }
  )

  it.each([
    "UPSTREAM",
    "MODEL_NOT_ALLOWED",
    "NEW_CODE" as ChatFailureReason,
  ] as const)("does not blame the connection after %s", (reason) => {
    expect(failureView(reason, write)).toEqual(serverError)
  })

  it.each(["UPSTREAM", "MODEL_NOT_ALLOWED", "INTERRUPTED", "TIMEOUT"] as const)(
    "says the picture failed after %s in draw mode",
    (reason) => {
      expect(failureView(reason, { mode: "draw", kid: true })).toEqual(
        noPicture
      )
    }
  )

  it("does not blame the connection for a question found unanswered", () => {
    const failure = openFailure(
      {
        messages: [
          {
            id: "q",
            role: "user",
            text: "Pitanje",
            imagePath: null,
            status: "complete",
          },
        ],
        loadFailed: false,
        busy: false,
        checking: false,
        stopped: false,
        failure: null,
      },
      "write"
    )

    expect(failureView(failure!.reason, write)).toEqual(serverError)
  })

  it("uses only keys that docs/copy.md has", () => {
    const known = new Set(
      Array.from(
        copy.matchAll(/^\|[^|\n]*\|\s*`([a-z0-9_.]+)`\s*\|/gm),
        (match) => match[1]
      )
    )
    const used = reasons.flatMap((reason) =>
      CHAT_MODES.flatMap((mode) =>
        [true, false].flatMap((kid) =>
          Object.entries(failureView(reason, { mode, kid }))
            .filter(([field, value]) => field.endsWith("Key") && value)
            .map(([, value]) => value as string)
        )
      )
    )

    expect(used.length).toBeGreaterThan(0)
    expect(used.filter((key) => !known.has(key))).toEqual([])
  })
})
