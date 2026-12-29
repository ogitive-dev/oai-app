import { defineConfig, devices } from "@playwright/test"
import { DEV_VERSION } from "./build/version-json.ts"
import { loadStackKeys } from "./e2e/stack/keys.ts"
import { REMOTE_URL, STACK_URL, SUPABASE_URL } from "./e2e/target.ts"

// A second checkout can run its E2E at the same time on another port.
const port = process.env.E2E_PORT || "4173"
const baseURL = REMOTE_URL ?? `http://localhost:${port}`

if (STACK_URL) loadStackKeys()
// The account of a deployed app is a secret. Its smoke test keeps it to itself
// (e2e/secrets.ts); this and preserveOutput cover what that cannot catch, such
// as a test that runs out of time: no snapshot of the page, nothing left behind.
if (REMOTE_URL) process.env.PLAYWRIGHT_NO_COPY_PROMPT = "1"

const mobile = {
  name: "mobile",
  use: { ...devices["Pixel 7"], viewport: { width: 375, height: 812 } },
}
const desktop = {
  name: "desktop",
  use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
}

export default defineConfig({
  testDir: "./e2e",
  // A deployed app gets the smoke tests only, whatever the command line says.
  testMatch: REMOTE_URL ? "**/*smoke.spec.ts" : "**/*.spec.ts",
  forbidOnly: !!process.env.CI,
  reporter: "list",
  preserveOutput: REMOTE_URL ? "never" : "always",
  // The local stack gets a mock of 1min and a running oai-chat.
  globalSetup: STACK_URL ? "./e2e/stack/serve-functions.ts" : undefined,
  // A service worker would answer around page.route (e2e/mock-supabase.ts);
  // pwa.spec.ts allows it for its own tests.
  use: {
    baseURL,
    // A trace of a deployed app would keep the password of its account.
    trace: REMOTE_URL ? "off" : "retain-on-failure",
    serviceWorkers: "block",
  },
  // A deployed app pays for every question, so it is asked once.
  projects: REMOTE_URL ? [mobile] : [mobile, desktop],
  webServer: REMOTE_URL
    ? undefined
    : {
        // Always build first and never reuse a server: no stale bundle gets
        // tested.
        command: `pnpm build && pnpm preview --port ${port}`,
        url: baseURL,
        reuseExistingServer: false,
        // Without a stack the server does not exist: the tests answer its
        // requests themselves (e2e/mock-supabase.ts).
        env: {
          VITE_SUPABASE_URL: SUPABASE_URL,
          VITE_SUPABASE_ANON_KEY: STACK_URL
            ? process.env.E2E_ANON_KEY!
            : "e2e-anon-key",
          VITE_DB_SCHEMA: "oai",
          OAI_APP_VERSION: DEV_VERSION,
        },
      },
})
