// The urgent flags this parent has not opened yet (V3-04): the counter in the
// drawer, the dot on a child's tab and the alert. Read again when the app comes
// back to the front and when a notification is tapped.

import { useCallback, useEffect, useState } from "react"
import type { OaiClient, UnreadRow } from "../lib/supabase.ts"
import { listUnread, markThreadRead } from "./api.ts"

export function useUnread(client: OaiClient, enabled: boolean) {
  const [rows, setRows] = useState<UnreadRow[]>([])

  const reload = useCallback(() => {
    if (!enabled) return
    // A failure keeps what is shown; the next return to the app asks again.
    listUnread(client).then(setRows, () => {})
  }, [client, enabled])

  useEffect(() => {
    reload()
    const visible = () => {
      if (document.visibilityState === "visible") reload()
    }
    document.addEventListener("visibilitychange", visible)
    return () => document.removeEventListener("visibilitychange", visible)
  }, [reload])

  const read = useCallback(
    (threadId: string) => {
      markThreadRead(client, threadId).then(
        () => setRows((all) => all.filter((r) => r.thread_id !== threadId)),
        () => {}
      )
    },
    [client]
  )

  return { rows, reload, read }
}
