// The Web Push subscription of this device (V3-04). The browser asks for the
// permission only from a tap on "Uključi", never on its own.

import type { OaiClient } from "../lib/supabase.ts"
import { saveSubscription } from "./api.ts"

/**
 * "prompt": the card with its button; "install": iOS before the app is on the home
 * screen; "denied": turned off in the settings; "none": nothing to show.
 */
export type PushState = "prompt" | "install" | "denied" | "none"

export function isIos(): boolean {
  const { userAgent, maxTouchPoints } = navigator
  // An iPad asks for desktop pages as a Mac, but no Mac has a touch screen.
  return (
    /iPhone|iPad|iPod/.test(userAgent) ||
    (userAgent.includes("Macintosh") && maxTouchPoints > 1)
  )
}

/** The public VAPID key of the build; without it there is nothing to turn on. */
const publicKey = () => import.meta.env.VITE_OAI_VAPID_PUBLIC?.trim()

const supported = () =>
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window

/** Who the endpoint was last stored for, while the app is open. */
const stored = new WeakMap<OaiClient, string>()

async function owner(client: OaiClient, endpoint: string) {
  const { data } = await client.auth.getSession()
  return `${data.session?.user.id} ${endpoint}`
}

async function save(client: OaiClient, subscription: PushSubscription) {
  const { endpoint, keys } = subscription.toJSON()
  await saveSubscription(client, {
    endpoint: endpoint!,
    p256dh: keys!.p256dh,
    auth: keys!.auth,
  })
  stored.set(client, await owner(client, endpoint!))
}

/**
 * A device that is already subscribed is stored again, in case it was lost: once
 * for a member while the app is open, not on every visit of the card.
 */
export async function pushState(client: OaiClient): Promise<PushState> {
  if (!publicKey()) return "none"
  if (!supported()) return isIos() ? "install" : "none"
  if (Notification.permission === "denied") return "denied"
  if (Notification.permission !== "granted") return "prompt"
  const registration = await navigator.serviceWorker.getRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  if (!subscription) return "prompt"
  const key = await owner(client, subscription.toJSON().endpoint!)
  if (stored.get(client) !== key) await save(client, subscription)
  return "none"
}

export async function enablePush(client: OaiClient): Promise<PushState> {
  // First, while the tap still counts as the user's own action.
  const permission = await Notification.requestPermission()
  if (permission === "denied") return "denied"
  if (permission !== "granted") return "prompt"
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey(),
  })
  await save(client, subscription)
  return "none"
}
