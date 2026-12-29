// What this E2E run talks to, decided by the environment:
//
//   E2E_BASE_URL set       a deployed app: only the smoke tests, nothing built
//   a local Supabase URL   (`docker-host.sh run` sets it) all tests, the flows
//                          against that stack included
//   otherwise              the tests that answer the requests themselves

export const REMOTE_URL = process.env.E2E_BASE_URL || null

const configured = process.env.VITE_SUPABASE_URL?.replace(/\/+$/, "") ?? ""

/** Only ever a stack on this machine: the tests create and delete accounts. */
export const STACK_URL =
  !REMOTE_URL && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(configured)
    ? configured
    : null

/** The server of the build. Without a stack it does not exist. */
export const SUPABASE_URL = STACK_URL ?? "http://supabase.e2e.test"
