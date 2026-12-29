import { describe, expect, it } from "vitest"
import { resolveCommit, resolveVersion } from "./version-json.ts"

const noGit = () => {
  throw new Error("not a git checkout")
}

describe("resolveCommit", () => {
  it("prefers the git short sha", () => {
    expect(
      resolveCommit({ WORKERS_CI_COMMIT_SHA: "ffffffffff" }, () => "abc1234")
    ).toBe("abc1234")
  })

  it("falls back to the Workers Builds sha", () => {
    expect(
      resolveCommit({ WORKERS_CI_COMMIT_SHA: "0123456789abcdef" }, noGit)
    ).toBe("0123456")
  })

  it("reports unknown when no sha is available", () => {
    expect(resolveCommit({}, noGit)).toBe("unknown")
  })
})

describe("resolveVersion", () => {
  const at = (iso: string) => String(Date.parse(iso) / 1000)
  // 23:30 UTC on 26 December is already the 27th in Belgrade.
  const log = [
    at("2026-12-27T10:00:00Z"),
    at("2026-12-26T23:30:00Z"),
    at("2026-12-26T22:30:00Z"),
  ]
  const repo =
    ({ shallow = false, fetches = false } = {}) =>
    (args: string[]) => {
      if (args[0] === "show") return log[0]
      if (args[0] === "rev-parse") return String(shallow)
      if (args[0] === "fetch") {
        if (!fetches) throw new Error("no access")
        shallow = false
        return ""
      }
      return log.join("\n")
    }

  it("counts the commits of the day in Belgrade", () => {
    expect(resolveVersion(repo())).toBe("v1.2712.2")
  })

  it("fetches the history of a shallow clone", () => {
    expect(resolveVersion(repo({ shallow: true, fetches: true }))).toBe(
      "v1.2712.2"
    )
  })

  it("gives no number when the clone stays shallow", () => {
    expect(resolveVersion(repo({ shallow: true }))).toBe("v1.2712")
  })

  it("gives no version without git", () => {
    expect(resolveVersion(noGit)).toBeUndefined()
  })
})
