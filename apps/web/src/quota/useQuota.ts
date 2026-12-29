// The quota of the signed-in member: read when the app opens or comes back,
// updated by every `done`, and the block after LIMIT_REACHED
// (docs/api-contract.md §5.2).

import type { Offer, Quota } from "@oai/shared"
import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import type { ChatClientConfig, ChatFailureReason } from "../chat/stream.ts"
import { useT } from "../i18n/index.ts"
import type { OaiClient } from "../lib/supabase.ts"
import { fetchQuota } from "./api.ts"
import { nextRenewal } from "./renewal.ts"

/** A cut-short answer is still being written down when its connection closes. */
export const CUT_SHORT_DELAY_MS = 2000

export interface QuotaState {
  /** null until the server has told it. */
  quota: Quota | null
  /** The day it works again, while the plan is used up. */
  blockedUntil: string | null
  /** What the instance can do (§5.3); absent: everything, as before #92. */
  offer?: Offer
}

export function useQuota(client: OaiClient, config: ChatClientConfig) {
  const t = useT()
  const [state, setState] = useState<QuotaState>({
    quota: null,
    blockedUntil: null,
  })
  const known = useRef<Quota | null>(null)
  /** Raised by every newer answer, so an older one cannot overwrite it. */
  const latest = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const apply = useCallback(
    (quota: Quota) => {
      const before = known.current
      known.current = quota
      setState(({ blockedUntil, offer }) => ({
        offer,
        quota,
        // A new month has begun.
        blockedUntil:
          blockedUntil && quota.renews_on > blockedUntil ? null : blockedUntil,
      }))
      // Only when it happens: not when the app opens on a used-up day.
      if (before && !before.day_over && quota.day_over) {
        toast.info(t("quota.daily_toast"), {
          id: "quota-daily",
          // Two plain sentences, not a heading.
          classNames: { title: "font-normal!" },
        })
      }
    },
    [t]
  )

  const refresh = useCallback(async () => {
    const request = ++latest.current
    const { data } = await client.auth.getSession()
    if (!data.session) return
    const read = await fetchQuota(config, data.session.access_token)
    if (!read || latest.current !== request) return
    setState((current) => ({ ...current, offer: read.offer }))
    apply(read.quota)
  }, [client, config, apply])

  useEffect(() => {
    void refresh()
    // An installed app stays open for days, while the day and the month go on.
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh()
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      document.removeEventListener("visibilitychange", onVisible)
      clearTimeout(timer.current)
      // Nothing of one member stays on the screen of the next.
      toast.dismiss("quota-daily")
    }
  }, [refresh])

  /** The quota of a `done` event. */
  function receive(quota: Quota) {
    latest.current++
    clearTimeout(timer.current)
    apply(quota)
  }

  /** An answer ended without `done`; null means the user stopped it. */
  function unfinished(reason: ChatFailureReason | null) {
    // Only the error tells that the plan is used up; it is kept until the app
    // is opened again or the month changes.
    if (reason === "LIMIT_REACHED") {
      const blockedUntil = known.current?.renews_on ?? nextRenewal(new Date())
      setState((current) => ({ ...current, blockedUntil }))
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void refresh(), CUT_SHORT_DELAY_MS)
  }

  return { ...state, receive, unfinished }
}
