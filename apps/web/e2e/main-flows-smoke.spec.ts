// The Prod smoke subset: one short question on "Brzo",
// no drawing, and the conversation it makes is deleted again. It needs an admin
// account with the language sr-Latn:
//
//   local stack    a new one for every run
//   E2E_BASE_URL   OAI_SMOKE_EMAIL and OAI_SMOKE_PASSWORD, never in a file
//
// Whatever touches the account goes inside keepingSecrets (secrets.ts).

import { expect } from "@playwright/test"
import {
  ask,
  closeSidebar,
  consoleErrors,
  deleteOpenThread,
  openSidebar,
  openThread,
  reloadWithThreads,
  row,
} from "./app.ts"
import { fillSecret, keepingSecrets } from "./secrets.ts"
import { test, type MemberOptions } from "./stack/fixtures.ts"
import { REMOTE_URL, STACK_URL } from "./target.ts"

const QUESTION = "Odgovori samo jednom rečju: zdravo."

// These keep the account too, and the command line must not turn them on.
if (REMOTE_URL) {
  test.use({ trace: "off", screenshot: "off", video: "off" })
}

async function smokeAccount(
  join: (options: MemberOptions) => Promise<{
    email: string
    password: string
  }>
) {
  if (!REMOTE_URL) return join({ role: "admin" })
  const { OAI_SMOKE_EMAIL: email, OAI_SMOKE_PASSWORD: password } = process.env
  if (!email || !password) {
    throw new Error("Set OAI_SMOKE_EMAIL and OAI_SMOKE_PASSWORD")
  }
  return { email, password }
}

test(
  "signs in, asks, reopens the conversation and deletes it",
  { tag: "@smoke" },
  async ({ page, isMobile, join }) => {
    test.skip(
      !STACK_URL && !REMOTE_URL,
      "needs the local Supabase or E2E_BASE_URL"
    )
    // A real model takes its time. An action gives up well before the test does,
    // so that its failure is still caught below.
    test.setTimeout(180_000)
    page.setDefaultTimeout(30_000)
    const errors = consoleErrors(page)
    const account = await smokeAccount(join)

    await keepingSecrets(page, [account.email, account.password], async () => {
      await page.goto("/")
      await fillSecret(page.getByLabel("Email"), account.email)
      await fillSecret(
        page.getByLabel("Lozinka", { exact: true }),
        account.password
      )
      await page.getByRole("button", { name: "Uđi" }).click()
      await expect(
        page.getByRole("heading", { name: /^(Zdravo|Ćao), / })
      ).toBeVisible({ timeout: 20_000 })

      // The quota is read without spending anything.
      await openSidebar(page, isMobile)
      await expect(
        page.getByRole("progressbar", { name: "Ovaj mesec" })
      ).toBeVisible({ timeout: 20_000 })
      await closeSidebar(page, isMobile)

      await page.getByRole("combobox", { name: /^Jačina:/ }).click()
      await page.getByRole("option", { name: /^Brzo/ }).click()
      const sent = page.waitForRequest(
        (r) =>
          r.url().endsWith("/functions/v1/oai-chat") && r.method() === "POST"
      )
      await ask(page, QUESTION)
      expect((await sent).postDataJSON()).toMatchObject({ strength: "fast" })
      // Only a complete answer can be copied.
      const copy = page.getByRole("button", { name: "Kopiraj" })
      await expect(copy).toBeVisible({ timeout: 60_000 })

      // The server names the conversation after its first answer.
      const header = page.locator("header")
      await expect(header).not.toHaveText("Novi razgovor", { timeout: 30_000 })
      const title = (await header.innerText()).trim()

      await reloadWithThreads(page)
      await openThread(page, isMobile, title)
      await expect(page.getByText(QUESTION, { exact: true })).toBeVisible()
      await expect(copy).toBeVisible()

      await openSidebar(page, isMobile)
      const before = await row(page, title).count()
      await closeSidebar(page, isMobile)
      await deleteOpenThread(page, isMobile)
      await expect(row(page, title)).toHaveCount(before - 1)

      await reloadWithThreads(page)
      await openSidebar(page, isMobile)
      await expect(row(page, title)).toHaveCount(before - 1)
      expect(errors).toEqual([])
    })
  }
)
