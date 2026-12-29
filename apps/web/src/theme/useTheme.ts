import { useEffect, useSyncExternalStore } from "react"
import { applyTheme, type Theme } from "./theme.ts"

const DARK_QUERY = "(prefers-color-scheme: dark)"

function subscribe(onChange: () => void) {
  const media = window.matchMedia(DARK_QUERY)
  media.addEventListener("change", onChange)
  return () => media.removeEventListener("change", onChange)
}

/**
 * Puts the chosen theme on the page and returns the one in effect: the choice, or
 * light/dark of the system while there is none.
 */
export function useTheme(choice: Theme | null): Theme {
  const systemDark = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(DARK_QUERY).matches
  )
  const theme = choice ?? (systemDark ? "dark" : "light")

  useEffect(() => applyTheme(theme), [theme])

  return theme
}
