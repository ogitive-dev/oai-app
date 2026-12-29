// The seven themes of D-035. "light" is :root, every other one is .dark, and the
// colour themes add .t-<id> on top (src/index.css). index.html repeats the class
// logic so that the first paint already has the cached theme.

import { readStored, writeStored } from "../lib/storage.ts"

/** In the order the switch rotates through them. */
export const THEMES = [
  "light",
  "dark",
  "plava",
  "zelena",
  "braon",
  "bordo",
  "ljubicasta",
] as const
export type Theme = (typeof THEMES)[number]

export const THEME_STORAGE_KEY = "oai.theme"

export function isTheme(value: unknown): value is Theme {
  return (THEMES as readonly unknown[]).includes(value)
}

export function nextTheme(theme: Theme): Theme {
  return THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]
}

/** null: no choice yet, follow the system. */
export function readCachedTheme(): Theme | null {
  const value = readStored(THEME_STORAGE_KEY)
  return isTheme(value) ? value : null
}

export function cacheTheme(theme: Theme | null) {
  writeStored(THEME_STORAGE_KEY, theme)
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement
  root.classList.toggle("dark", theme !== "light")
  for (const id of THEMES.slice(2)) {
    root.classList.toggle(`t-${id}`, id === theme)
  }

  // The browser chrome follows the background of the active theme.
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (!meta) {
    meta = document.createElement("meta")
    meta.name = "theme-color"
    document.head.append(meta)
  }
  meta.content = getComputedStyle(root).getPropertyValue("--background").trim()
}
