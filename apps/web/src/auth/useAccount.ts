// Who is at the keyboard: the Supabase session, then the profile row, which only
// an active family member can read (D-011).

import { isAuthRetryableFetchError } from "@supabase/supabase-js"
import { useCallback, useEffect, useRef, useState } from "react"
import type { OaiClient, Profile } from "../lib/supabase.ts"
import { cacheTheme, type Theme } from "../theme/theme.ts"
import {
  recallMember,
  rememberMember,
  type KnownMember,
} from "./known-member.ts"

export type Account =
  | { status: "loading" }
  | { status: "signed-out" }
  /** `busy` while "check again" is running. */
  | { status: "no-access"; member: KnownMember | null; busy: boolean }
  /** The server could not be asked. */
  | { status: "error"; busy: boolean }
  | { status: "ready"; profile: Profile }

type Session =
  | { status: "loading" | "signed-out" | "offline" }
  | { status: "signed-in"; userId: string }

interface Loaded {
  userId: string
  attempt: number
  failed: boolean
  profile: Profile | null
}

export function useAccount(client: OaiClient | null) {
  const [session, setSession] = useState<Session>({ status: "loading" })
  const [sessionAttempt, setSessionAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [attempt, setAttempt] = useState(0)
  const themeWrites = useRef<PromiseLike<unknown>>(Promise.resolve())
  const userId = session.status === "signed-in" ? session.userId : null

  useEffect(() => {
    if (!client) return
    let active = true
    const toSession = (user: { id: string } | undefined): Session =>
      user ? { status: "signed-in", userId: user.id } : { status: "signed-out" }

    void client.auth.getSession().then(({ data, error }) => {
      if (!active) return
      // An expired session that cannot be refreshed offline is still there:
      // asking for the password would be wrong.
      setSession(
        !data.session && isAuthRetryableFetchError(error)
          ? { status: "offline" }
          : toSession(data.session?.user)
      )
    })
    const { data } = client.auth.onAuthStateChange((event, next) => {
      // The first state comes from getSession(), which also reports why.
      if (event === "INITIAL_SESSION") return
      // The next sign-in reads the profile again before showing anything.
      if (!next) setLoaded(null)
      setSession(toSession(next?.user))
    })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [client, sessionAttempt])

  useEffect(() => {
    if (!client || !userId) return
    let active = true

    void client
      .from("profiles")
      // Every column: naming one the database does not have yet fails the sign-in.
      .select("*")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return
        if (data) {
          rememberMember(data)
          cacheTheme(data.theme)
        }
        setLoaded({ userId, attempt, failed: !!error, profile: data })
      })

    return () => {
      active = false
    }
  }, [client, userId, attempt])

  /** "Check again" on the "no access" and error screens. */
  const retry = useCallback(() => {
    if (session.status === "offline") {
      setSession({ status: "loading" })
      setSessionAttempt((n) => n + 1)
    } else {
      setAttempt((n) => n + 1)
    }
  }, [session.status])

  const setTheme = useCallback(
    (theme: Theme) => {
      if (!client || !userId) return
      cacheTheme(theme)
      setLoaded((current) =>
        current?.profile
          ? { ...current, profile: { ...current.profile, theme } }
          : current
      )
      // One write at a time, so that the last tap wins. A failed write keeps the
      // choice until the profile is read again.
      themeWrites.current = themeWrites.current.then(() =>
        client.from("profiles").update({ theme }).eq("id", userId)
      )
    },
    [client, userId]
  )

  const account = ((): Account => {
    if (!client || session.status === "signed-out") {
      return { status: "signed-out" }
    }
    if (session.status === "offline") return { status: "error", busy: false }
    if (!userId || loaded?.userId !== userId) return { status: "loading" }

    const busy = loaded.attempt !== attempt
    if (loaded.failed) return { status: "error", busy }
    if (loaded.profile) return { status: "ready", profile: loaded.profile }
    return { status: "no-access", member: recallMember(userId), busy }
  })()

  /** The language of the member at the keyboard; null before sign-in (D-029). */
  const uiLocale =
    account.status === "ready"
      ? account.profile.ui_locale
      : account.status === "signed-out"
        ? null
        : (recallMember(userId)?.ui_locale ?? null)

  return { account, uiLocale, retry, setTheme }
}
