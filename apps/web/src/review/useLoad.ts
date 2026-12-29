import { useCallback, useEffect, useState } from "react"

type Loaded<T> =
  { status: "loading" } | { status: "error" } | { status: "ready"; data: T }

/** Runs `load` when `key` changes; `retry` runs it again after a failure. */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{
    key: string
    attempt: number
    result: Loaded<T>
  } | null>(null)

  useEffect(() => {
    let active = true
    load().then(
      (data) => {
        if (active)
          setState({ key, attempt, result: { status: "ready", data } })
      },
      () => {
        if (active) setState({ key, attempt, result: { status: "error" } })
      }
    )
    return () => {
      active = false
    }
    // `load` is made from `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  const current: Loaded<T> =
    state && state.key === key && state.attempt === attempt
      ? state.result
      : { status: "loading" }
  return { ...current, retry }
}
