// Which provider answers a task with the keys that exist (#92). The route of
// config/instance.ts comes first, then the fallback of every other provider, so
// an instance works with whichever providers it holds a key for.
import { INSTANCE } from "./config/instance.ts"

export type Task = "fast" | "normal" | "smart" | "power" | "title" | "review"

export interface Route {
  provider: string
  model: string
  maxTokens?: number
}

export function candidates(primary: Route | undefined, task: Task): Route[] {
  const fallbacks = Object.entries(
    INSTANCE.fallbacks as Record<
      string,
      Partial<Record<Task, Omit<Route, "provider">>>
    >
  ).flatMap(([provider, tasks]) => {
    const route = tasks[task]
    return route && provider !== primary?.provider
      ? [{ provider, ...route }]
      : []
  })
  return primary ? [primary, ...fallbacks] : fallbacks
}

export type Picked =
  | { route: Route; apiKey: string }
  /** Nobody: `barred` names a provider that may not get the text, if that is why. */
  | { route?: undefined; barred: string | null }

/** The first route that may get the text and has a key. */
export async function pickRoute(
  routes: Route[],
  keyOf: (provider: string) => Promise<string | null>,
  allowed: (provider: string) => boolean = () => true
): Promise<Picked> {
  let barred: string | null = null
  for (const route of routes) {
    // Decided before the key is read.
    if (!allowed(route.provider)) {
      barred ??= route.provider
      continue
    }
    const apiKey = await keyOf(route.provider)
    if (apiKey) return { route, apiKey }
  }
  return { barred }
}

/** Each key is read once. */
export function memoKeys(
  read: (provider: string) => Promise<string | null>
): (provider: string) => Promise<string | null> {
  const keys = new Map<string, Promise<string | null>>()
  return (provider) => {
    let key = keys.get(provider)
    if (!key) keys.set(provider, (key = read(provider)))
    return key
  }
}
