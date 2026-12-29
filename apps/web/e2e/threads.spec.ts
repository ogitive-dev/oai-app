import { expect, test, type Page } from "@playwright/test"
import { MOCK_PASSWORD } from "../src/mocks/supabase.ts"
import { mockSupabase } from "./mock-supabase.ts"

/** The sidebar is a sheet on a phone and always open on a desktop. */
async function openSidebar(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("button", { name: "Razgovori" }).click()
}

const row = (page: Page, title: string) =>
  page.getByRole("listitem").filter({ hasText: title })

/** The menu shows on the open conversation, and on a desktop under the mouse. */
async function pick(
  page: Page,
  isMobile: boolean,
  title: string,
  item: string
) {
  if (isMobile) {
    await page.getByRole("button", { name: title, exact: true }).click()
    await openSidebar(page, isMobile)
  } else {
    await row(page, title).hover()
  }
  await row(page, title).getByRole("button", { name: "Još opcija" }).click()
  await page.getByRole("menuitem", { name: item }).click()
}

test("renames and deletes a conversation, and both stay", async ({
  page,
  isMobile,
}) => {
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))
  await mockSupabase(page)
  await page.goto("/")
  await page.getByLabel("Email").fill("luka@example.test")
  await page.getByLabel("Lozinka", { exact: true }).fill(MOCK_PASSWORD)
  await page.getByRole("button", { name: "Uđi" }).click()
  await expect(page.getByRole("heading", { name: "Ćao, Luka!" })).toBeVisible()
  await openSidebar(page, isMobile)

  await pick(page, isMobile, "Kako rade vulkani", "Preimenuj")
  const input = page.getByRole("textbox", { name: "Preimenuj razgovor" })
  // Focused and selected, so typing replaces the old title.
  await expect(input).toBeFocused()
  await page.keyboard.type("Vulkani za domaći")
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("dialog", { name: "Preimenuj razgovor" })
  ).toBeHidden()
  await expect(row(page, "Vulkani za domaći")).toBeVisible()

  await pick(page, isMobile, "Kviz o fudbalu", "Obriši")
  const dialog = page.getByRole("alertdialog")
  await expect(dialog).toContainText("„Kviz o fudbalu“ će nestati zauvek.")
  await dialog.getByRole("button", { name: "Obriši" }).click()
  await expect(dialog).toBeHidden()
  await expect(row(page, "Kviz o fudbalu")).toHaveCount(0)
  // The sidebar still takes taps after a modal.
  await row(page, "Priča o zmaju").getByRole("button").first().click()
  await expect(page.locator("header")).toHaveText("Priča o zmaju")

  await page.reload()
  await openSidebar(page, isMobile)
  await expect(row(page, "Vulkani za domaći")).toBeVisible()
  await expect(row(page, "Kviz o fudbalu")).toHaveCount(0)
  expect(errors).toEqual([])
})
