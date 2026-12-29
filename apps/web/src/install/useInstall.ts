// What the browser says about installing. The listeners are added when the app
// is loaded: `beforeinstallprompt` can come before the first screen.

import { useSyncExternalStore } from "react"
import { installVariant } from "./variant.ts"

/** Chrome and Edge; not part of the DOM types. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<unknown>
}

const STANDALONE = "(display-mode: standalone)"

let deferred: BeforeInstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()

function changed() {
  listeners.forEach((listener) => listener())
}

window.addEventListener("beforeinstallprompt", (event) => {
  // Our own button replaces the bar of the browser.
  event.preventDefault()
  deferred = event as BeforeInstallPromptEvent
  // Offered again, so it was removed meanwhile.
  installed = false
  changed()
})

window.addEventListener("appinstalled", () => {
  deferred = null
  installed = true
  changed()
})

function subscribe(listener: () => void) {
  listeners.add(listener)
  // A desktop browser can move the open page into the installed window.
  const standalone = window.matchMedia(STANDALONE)
  standalone.addEventListener("change", listener)
  return () => {
    listeners.delete(listener)
    standalone.removeEventListener("change", listener)
  }
}

function currentVariant() {
  return installVariant({
    standalone:
      window.matchMedia(STANDALONE).matches ||
      // Safari on iOS.
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
    installed,
    canPrompt: deferred !== null,
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
  })
}

/** Opens the install dialog of the browser. */
function install() {
  const event = deferred
  if (!event) return
  // An event opens one dialog only.
  deferred = null
  changed()
  event.prompt().catch(() => {
    // Nothing to do: the menu of the browser still installs the app.
  })
}

export function useInstall() {
  const variant = useSyncExternalStore(subscribe, currentVariant)
  return { variant, install }
}
