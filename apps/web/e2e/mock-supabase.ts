import type { Page } from "@playwright/test"
import { createMockSupabaseFetch, mockAccounts } from "../src/mocks/supabase.ts"
import { SUPABASE_URL } from "./target.ts"

/** Answers the requests of the build to its Supabase server in its place. */
export async function mockSupabase(
  page: Page,
  accounts = mockAccounts(),
  options: Parameters<typeof createMockSupabaseFetch>[0] = {}
) {
  const server = createMockSupabaseFetch({ ...options, accounts })

  await page.route(`${SUPABASE_URL}/**`, async (route) => {
    const request = route.request()
    const cors = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "*",
    }
    if (request.method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: cors })
    }
    const response = await server(request.url(), {
      method: request.method(),
      headers: request.headers(),
      body: request.postData(),
    })
    await route.fulfill({
      status: response.status,
      headers: { ...Object.fromEntries(response.headers), ...cors },
      body: await response.text(),
    })
  })
}
