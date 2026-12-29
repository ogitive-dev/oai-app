import { useCallback, useEffect, useState } from "react"
import type { OaiClient } from "../lib/supabase.ts"
import { deleteThread, listThreads, renameThread, type Thread } from "./api.ts"

interface Loaded {
  attempt: number
  failed: boolean
  /** The last list that arrived; null before the first one. */
  threads: Thread[] | null
}

/** `softDelete`: removing only hides the conversation (a kid, D-049). */
export function useThreads(client: OaiClient, softDelete = false) {
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Loaded>({
    attempt: -1,
    failed: false,
    threads: null,
  })

  useEffect(() => {
    let active = true

    listThreads(client).then(
      (threads) => {
        if (active) setLoaded({ attempt, failed: false, threads })
      },
      () => {
        // The list already on the screen stays.
        if (active) {
          setLoaded(({ threads }) => ({ attempt, failed: true, threads }))
        }
      }
    )

    return () => {
      active = false
    }
  }, [client, attempt])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])

  /** Shows a saved change at once, then reads the list again. */
  const apply = useCallback(
    (change: (threads: Thread[]) => Thread[]) => {
      setLoaded((current) => ({
        ...current,
        threads: current.threads && change(current.threads),
      }))
      reload()
    },
    [reload]
  )

  /** Rejects if the server did not save it. */
  const rename = useCallback(
    async (id: string, title: string) => {
      await renameThread(client, id, title)
      apply((threads) =>
        threads.map((thread) =>
          thread.id === id ? { ...thread, title } : thread
        )
      )
    },
    [client, apply]
  )

  /** Rejects if the server did not delete it. */
  const remove = useCallback(
    async (id: string) => {
      await deleteThread(client, id, softDelete)
      apply((threads) => threads.filter((thread) => thread.id !== id))
    },
    [client, apply, softDelete]
  )

  return {
    threads: loaded.threads,
    failed: loaded.failed,
    /** While the list is being read. */
    busy: loaded.attempt !== attempt,
    reload,
    rename,
    remove,
  }
}

export type Threads = ReturnType<typeof useThreads>
