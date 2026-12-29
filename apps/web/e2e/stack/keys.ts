import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"

/** The root of the repository. */
export const ROOT = fileURLToPath(new URL("../../../../", import.meta.url))

/**
 * Puts the keys of the running local stack into E2E_ANON_KEY and
 * E2E_SERVICE_KEY. The workers inherit them, so the CLI is asked once.
 */
export function loadStackKeys() {
  if (process.env.E2E_SERVICE_KEY) return

  let status = ""
  try {
    status = execFileSync("supabase", ["status", "-o", "env"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
  } catch {
    // Reported below.
  }
  const read = (name: string) =>
    status.match(new RegExp(`^${name}="(.*)"$`, "m"))?.[1]
  const anon = read("ANON_KEY")
  const service = read("SERVICE_ROLE_KEY")
  if (!anon || !service) {
    throw new Error(
      "The local Supabase is not running. Start it first: scripts/oai/docker-host.sh run -- sh -c 'supabase stop && supabase start && supabase db reset'"
    )
  }
  process.env.E2E_ANON_KEY = anon
  process.env.E2E_SERVICE_KEY = service
}
