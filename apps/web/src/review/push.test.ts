import { afterEach, describe, expect, it, vi } from "vitest"
import type { OaiClient } from "../lib/supabase.ts"
import { enablePush, pushState } from "./push.ts"
import { reviewView } from "./target.ts"

const subscription = {
  toJSON: () => ({
    endpoint: "https://push.test/a",
    keys: { p256dh: "p", auth: "a" },
  }),
}

function browser(permission: NotificationPermission, subscribed: boolean) {
  const subscribe = vi.fn(async () => subscription)
  const registration = {
    pushManager: {
      getSubscription: async () => (subscribed ? subscription : null),
      subscribe,
    },
  }
  const requestPermission = vi.fn(async () => permission)
  vi.stubGlobal("navigator", {
    userAgent: "Android",
    maxTouchPoints: 5,
    serviceWorker: {
      getRegistration: async () => registration,
      ready: Promise.resolve(registration),
    },
  })
  vi.stubGlobal("window", { PushManager: {}, Notification: {} })
  vi.stubGlobal("Notification", { permission, requestPermission })
  return { subscribe, requestPermission }
}

const saved: unknown[] = []
let member = "admin"
const client = {
  auth: {
    getSession: async () => ({ data: { session: { user: { id: member } } } }),
  },
  from: () => ({
    delete: () => ({ eq: async () => ({ error: null }) }),
    insert: async (row: unknown) => {
      saved.push(row)
      return { error: null }
    },
  }),
} as unknown as OaiClient

afterEach(() => {
  saved.length = 0
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe("push of this device", () => {
  it("offers nothing without a public key", async () => {
    vi.stubEnv("VITE_OAI_VAPID_PUBLIC", "")
    browser("default", false)
    expect(await pushState(client)).toBe("none")
  })

  it("never asks for the permission on its own", async () => {
    vi.stubEnv("VITE_OAI_VAPID_PUBLIC", "key")
    const { requestPermission } = browser("default", false)
    expect(await pushState(client)).toBe("prompt")
    expect(requestPermission).not.toHaveBeenCalled()
  })

  it("says so when the permission is denied", async () => {
    vi.stubEnv("VITE_OAI_VAPID_PUBLIC", "key")
    browser("denied", false)
    expect(await pushState(client)).toBe("denied")
  })

  it("subscribes and stores the device on a tap", async () => {
    vi.stubEnv("VITE_OAI_VAPID_PUBLIC", "key")
    const { subscribe } = browser("granted", false)
    expect(await enablePush(client)).toBe("none")
    expect(subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: "key",
    })
    expect(saved).toEqual([
      { endpoint: "https://push.test/a", p256dh: "p", auth: "a" },
    ])
  })

  it("stores a subscribed device once per member, and shows no card", async () => {
    vi.stubEnv("VITE_OAI_VAPID_PUBLIC", "key")
    browser("granted", true)
    member = "first"
    expect(await pushState(client)).toBe("none")
    expect(await pushState(client)).toBe("none")
    expect(saved).toHaveLength(1)

    member = "second"
    await pushState(client)
    member = "first"
    await pushState(client)
    expect(saved).toHaveLength(3)
  })
})

describe("address of a notification", () => {
  it("reads both kinds and nothing else", () => {
    expect(reviewView("/?review=summary")).toEqual({ kind: "summary" })
    expect(reviewView("/?review=thread&thread=t&message=m")).toEqual({
      kind: "thread",
      target: { threadId: "t", messageId: "m" },
    })
    expect(reviewView("/?review=thread&thread=t")).toBeNull()
    expect(reviewView("https://ai.example/t/1")).toBeNull()
  })
})
