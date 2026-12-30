import { expect, test, type Page } from "@playwright/test"
import { MOCK_PASSWORD } from "../src/mocks/supabase.ts"
import { mockSupabase } from "./mock-supabase.ts"

async function logIn(page: Page, email: string) {
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Lozinka", { exact: true }).fill(MOCK_PASSWORD)
  await page.getByRole("button", { name: "Uđi" }).click()
}

async function openSidebar(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("button", { name: "Razgovori" }).click()
}

test.beforeEach(async ({ page }) => {
  await mockSupabase(page)
  await page.goto("/")
})

test("a parent reads the week and the whole conversation, without a composer", async ({
  page,
  isMobile,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await logIn(page, "admin@example.test")
  await expect(
    page.getByRole("heading", { name: "Zdravo, Test Admin" })
  ).toBeVisible()
  await openSidebar(page, isMobile)
  // One urgent flag nobody has opened (V3-04).
  const badge = page.locator("[data-slot=sidebar-menu-badge]")
  await expect(badge).toHaveText("1")
  await page.getByRole("button", { name: "Pregled dece" }).click()

  await expect(
    page.getByRole("heading", { name: "Pregled dece" })
  ).toBeVisible()
  await expect(page.getByText("Traži tvoju pažnju")).toBeVisible()
  await expect(page.getByText("prošle nedelje: 18")).toBeVisible()
  await expect(
    page.getByText("Pregled radi AI i može da pogreši.")
  ).toBeVisible()

  // The hidden conversation of the urgent message opens, read only.
  await page
    .getByRole("button", { name: /Otvori razgovor:.*Nepoznata osoba/ })
    .click()
  await expect(page.getByText(/Dete je obrisalo ovaj razgovor/)).toBeVisible()
  await expect(page.getByText("Označeno: nepoznata osoba")).toBeVisible()
  await expect(
    page.getByText("Samo za čitanje. Ovde ne možeš da pišeš.")
  ).toBeVisible()
  await expect(page.getByRole("textbox")).toHaveCount(0)

  // The arrow in the header goes back to the week.
  await page
    .locator("header")
    .getByRole("button", { name: "Pregled dece" })
    .click()
  // Read: the alert, the dot and the counter are gone, the message stays listed.
  await expect(
    page.getByRole("button", { name: /Otvori razgovor:.*Nepoznata osoba/ })
  ).toBeVisible()
  await expect(page.getByText("Traži tvoju pažnju")).toHaveCount(0)
  await openSidebar(page, isMobile)
  await expect(
    page.getByRole("button", { name: "Pregled dece" }).first()
  ).toBeVisible()
  await expect(badge).toHaveCount(0)
  expect(errors).toEqual([])
})

for (const [email, greeting, chats, overview] of [
  ["luka@example.test", "Ćao, Luka!", "Razgovori", "Pregled dece"],
  ["en@example.test", "Hello, Test English", "Chats", "Kids overview"],
]) {
  test(`${email} has no overview`, async ({ page, isMobile }) => {
    await logIn(page, email)
    await expect(page.getByRole("heading", { name: greeting })).toBeVisible()
    if (isMobile) await page.getByRole("button", { name: chats }).click()
    await expect(page.getByText(email)).toBeVisible()
    await expect(page.getByRole("button", { name: overview })).toHaveCount(0)
  })
}
