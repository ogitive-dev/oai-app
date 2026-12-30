// @vitest-environment node
// The checks at the end of infra/deploy-functions.sh, against a local fake
// server. ssh, git and sleep are stubs: nothing leaves this machine.
import { execFile } from "node:child_process"
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { createServer, type IncomingMessage, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const repo = path.resolve(import.meta.dirname, "../../..")
const APP = "https://app.test.invalid"

type Reply = { status: number; origin?: string }
type Behaviour = (request: IncomingMessage) => Reply

// What our functions answer when nothing stands in front of them.
const fn: Behaviour = ({ method, url, headers }) => {
  if (url?.endsWith("no-such-function")) return { status: 404 }
  const own = headers.origin === APP ? APP : undefined
  if (method === "OPTIONS") return { status: own ? 204 : 403, origin: own }
  return { status: 401, origin: own }
}
// A gateway that answers every preflight itself, whatever the name.
const gateway: Behaviour = (request) => {
  const { origin } = request.headers
  if (request.method === "OPTIONS") return { status: 200, origin }
  return { ...fn(request), origin }
}

let root: string
let server: Server
let behaviour: Behaviour = fn

beforeAll(async () => {
  root = mkdtempSync(path.join(tmpdir(), "deploy-verify-"))
  const file = (name: string, content: string, mode?: number) => {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    writeFileSync(path.join(root, name), content)
    if (mode) chmodSync(path.join(root, name), mode)
  }
  file(
    "config/instance.ts",
    `export const INSTANCE = { domain: "app.test.invalid", worker: "oai", supabaseUrl: "" }\n`
  )
  for (const name of [
    "oai-chat/index.ts",
    "oai-review/index.ts",
    "_shared/contract/index.ts",
    "_shared/config/models.ts",
  ])
    file(`supabase/functions/${name}`, "export {}\n")
  file("bin/ssh", "#!/bin/sh\ncat >/dev/null\n", 0o755)
  file("bin/git", "#!/bin/sh\n", 0o755)
  file("bin/sleep", "#!/bin/sh\n", 0o755)
  mkdirSync(path.join(root, "infra"))
  copyFileSync(
    path.join(repo, "infra/deploy-functions.sh"),
    path.join(root, "infra/deploy-functions.sh")
  )
  mkdirSync(path.join(root, "apps/web"), { recursive: true })
  symlinkSync(
    path.join(repo, "apps/web/build"),
    path.join(root, "apps/web/build")
  )

  server = createServer((request, response) => {
    const { status, origin } = behaviour(request)
    response.writeHead(
      status,
      origin ? { "Access-Control-Allow-Origin": origin } : {}
    )
    response.end()
  })
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done))
})

afterAll(() => {
  server.close()
  rmSync(root, { recursive: true, force: true })
})

function deploy(as: Behaviour): Promise<{ code: number; output: string }> {
  behaviour = as
  const { port } = server.address() as AddressInfo
  return new Promise((done) => {
    const child = execFile(
      "bash",
      [path.join(root, "infra/deploy-functions.sh")],
      {
        env: {
          ...process.env,
          PATH: `${path.join(root, "bin")}:${process.env.PATH}`,
          OAI_SUPABASE_URL: `http://127.0.0.1:${port}`,
          NO_PROXY: "127.0.0.1",
        },
      },
      (error, stdout, stderr) =>
        done({
          code: error ? Number(error.code) : 0,
          output: stdout + stderr,
        })
    )
    child.stdin?.end() // the ssh stub reads until the end of its input
  })
}

describe("deploy-functions.sh checks", { timeout: 30_000 }, () => {
  it("is all ok when the function answers CORS itself", async () => {
    const { code, output } = await deploy(fn)
    expect(output).not.toMatch(/FAIL|WARNING: the gateway/)
    expect(output).toContain("==> deploy: done")
    expect(code).toBe(0)
  })

  it("warns once when the gateway answers for every name", async () => {
    const { code, output } = await deploy(gateway)
    expect(output).not.toContain("FAIL")
    expect(output.match(/WARNING: the gateway/g)).toHaveLength(1)
    expect(output).toContain("==> deploy: done")
    expect(code).toBe(0)
  })

  it.each<[string, Behaviour]>([
    [
      "a foreign origin only the function allows",
      (request) =>
        request.url?.endsWith("no-such-function")
          ? { status: 404 }
          : gateway(request),
    ],
    [
      "no 401 without a token",
      (request) =>
        request.method === "OPTIONS"
          ? gateway(request)
          : { ...gateway(request), status: 200 },
    ],
    [
      "our own origin refused",
      (request) =>
        request.headers.origin === APP ? { status: 403 } : fn(request),
    ],
    [
      "our own origin refused by the gateway",
      (request) =>
        request.headers.origin === APP ? { status: 403 } : gateway(request),
    ],
  ])("fails on %s", async (_, as) => {
    const { code, output } = await deploy(as)
    expect(output).toContain("FAIL")
    expect(output).not.toContain("WARNING: the gateway")
    expect(output).not.toContain("==> deploy: done")
    expect(code).toBe(1)
  })
})
