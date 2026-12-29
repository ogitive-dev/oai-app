// Global setup of a run against the local stack: serves oai-chat with the mock
// of 1min that chat-smoke uses, as 1min would refuse the made-up keys. The mock
// is in supabase/functions only for the length of the run.

import { execFileSync, spawn } from "node:child_process"
import { once } from "node:events"
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { STACK_URL } from "../target.ts"
import { ROOT } from "./keys.ts"

export default async function serveFunctions() {
  const mockDir = join(ROOT, "supabase/functions/mock-onemin")
  /** The containers see the host's copy of the functions, not this checkout. */
  const sync = () =>
    execFileSync(join(ROOT, "scripts/oai/docker-host.sh"), ["sync"])
  const scratch = mkdtempSync(join(tmpdir(), "oai-e2e-"))

  mkdirSync(mockDir, { recursive: true })
  cpSync(
    join(ROOT, "scripts/oai/chat-smoke/mock-onemin.ts"),
    join(mockDir, "index.ts")
  )
  const envFile = join(scratch, "functions.env")
  writeFileSync(
    envFile,
    "ONEMIN_BASE_URL=http://supabase_kong_oai-app:8000/functions/v1/mock-onemin\n"
  )

  let serve: ReturnType<typeof spawn> | undefined
  let log = ""

  async function stop() {
    if (serve && serve.exitCode === null) {
      const exited = once(serve, "exit")
      serve.kill("SIGINT")
      await Promise.race([exited, sleep(10_000, null, { ref: false })])
    }
    rmSync(mockDir, { recursive: true, force: true })
    rmSync(scratch, { recursive: true, force: true })
    sync()
  }

  try {
    sync()
    serve = spawn(
      "supabase",
      ["functions", "serve", "--no-verify-jwt", "--env-file", envFile],
      { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] }
    )
    const keep = (data: Buffer) => (log = (log + data).slice(-6000))
    serve.stdout!.on("data", keep)
    serve.stderr!.on("data", keep)

    let announced = false
    for (let second = 0; second < 90; second++) {
      await sleep(1000)
      announced ||= log.includes("Serving functions")
      // 401: the function itself answers, and refuses a request without a user.
      const reply = announced
        ? await fetch(`${STACK_URL}/functions/v1/oai-chat`).catch(() => null)
        : null
      if (reply?.status === 401) return stop
    }
    throw new Error(`oai-chat did not start:\n${log}`)
  } catch (error) {
    await stop()
    throw error
  }
}
