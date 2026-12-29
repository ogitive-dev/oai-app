import { execFileSync } from "node:child_process"
import type { Plugin } from "vite"

function gitShortSha(): string {
  return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim()
}

/** Short commit sha of the build, matched by RELEASE CHECK. */
export function resolveCommit(
  env: Record<string, string | undefined> = process.env,
  readGit: () => string = gitShortSha
): string {
  try {
    return readGit()
  } catch {
    // Cloudflare Workers Builds exposes the sha even without git metadata.
    return env.WORKERS_CI_COMMIT_SHA?.slice(0, 7) || "unknown"
  }
}

const MAJOR = "v1"
/** Outside a build, and where a test sets nothing else. */
export const DEV_VERSION = `${MAJOR}.0101.1`

type Git = (args: string[]) => string

function git(args: string[]): string {
  return execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 60_000,
    maxBuffer: 64 * 1024 * 1024,
    // A fetch without credentials must fail, not wait for them.
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  }).trim()
}

/** DDMM and the whole date of a commit time, as the calendar in Belgrade says. */
function belgradeDay(seconds: string) {
  const [day, month, year] = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Belgrade",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })
    .format(new Date(Number(seconds) * 1000))
    .split("/")
  return { short: `${day}${month}`, full: `${year}-${month}-${day}` }
}

/**
 * "v1.2712.4": the day of the HEAD commit and how many commits of that day it
 * reaches, merges too (#89). The same commit always gives the same version.
 * A shallow clone would count too few, so without the history there is no
 * number; without git there is no version.
 */
export function resolveVersion(run: Git = git): string | undefined {
  try {
    const day = belgradeDay(run(["show", "-s", "--format=%ct", "HEAD"]))
    const isShallow = () =>
      run(["rev-parse", "--is-shallow-repository"]) === "true"
    if (isShallow()) {
      try {
        run(["fetch", "--quiet", "--unshallow"])
      } catch {
        // The build has no way to the history; the check below says so.
      }
      if (isShallow()) return `${MAJOR}.${day.short}`
    }
    // --since would read the zone of the machine; Cloudflare builds in UTC.
    const count = run(["log", "--format=%ct", "HEAD"])
      .split("\n")
      .filter((time) => belgradeDay(time).full === day.full).length
    return `${MAJOR}.${day.short}.${count}`
  } catch {
    return undefined
  }
}

/**
 * Gives the app its version (`__APP_VERSION__`) and emits /version.json into the
 * production build. Outside a build the version is fixed, and E2E fixes it with
 * OAI_APP_VERSION, so no test depends on the day.
 */
export function versionJson(): Plugin {
  let version: string | undefined
  return {
    name: "oai-version-json",
    config(_, { command }) {
      version =
        command === "build"
          ? process.env.OAI_APP_VERSION || resolveVersion()
          : DEV_VERSION
      return { define: { __APP_VERSION__: JSON.stringify(version ?? "") } }
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: `${JSON.stringify({ commit: resolveCommit(), version })}\n`,
      })
    },
  }
}
