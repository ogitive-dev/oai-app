import { expect, test, type Page } from "@playwright/test"
import { MOCK_PASSWORD } from "../src/mocks/supabase.ts"
import { mockSupabase } from "./mock-supabase.ts"

async function logIn(page: Page, email: string, password = MOCK_PASSWORD) {
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Lozinka", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Uđi" }).click()
}

function consoleErrors(page: Page) {
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))
  return errors
}

test.beforeEach(async ({ page }) => {
  await mockSupabase(page)
  await page.goto("/")
})

test("signs in, switches the theme and keeps both over a reload", async ({
  page,
  isMobile,
}) => {
  const errors = consoleErrors(page)
  await logIn(page, "luka@example.test")
  await expect(page.getByRole("heading", { name: "Ćao, Luka!" })).toBeVisible()

  const openSidebar = page.getByRole("button", { name: "Razgovori" })
  if (isMobile) await openSidebar.click()
  else await expect(openSidebar).toBeHidden()

  const toggle = page.getByRole("button", { name: "Promeni temu" })
  await toggle.click()
  await toggle.click()
  await expect(page.getByRole("status")).toHaveText("Tema: Tamno plava")
  await expect(page.locator("html")).toHaveClass("dark t-plava")

  await page.reload()
  await expect(page.getByRole("heading", { name: "Ćao, Luka!" })).toBeVisible()
  await expect(page.locator("html")).toHaveClass("dark t-plava")
  expect(errors).toEqual([])
})

test("closes and reopens the sidebar", async ({ page }) => {
  await logIn(page, "luka@example.test")
  await expect(page.getByRole("heading", { name: "Ćao, Luka!" })).toBeVisible()
  const openSidebar = page.getByRole("button", { name: "Razgovori" })
  const close = page.getByRole("button", { name: "Zatvori" })
  // A desktop starts with the sidebar open, a phone with it closed.
  if (await openSidebar.isHidden()) {
    await close.click()
    await expect(openSidebar).toBeVisible()
  }

  await openSidebar.click()
  await expect(page.getByText("luka@example.test")).toBeInViewport()
  await close.click()
  await expect(page.getByText("luka@example.test")).not.toBeInViewport()
})

test("rejects a wrong password", async ({ page }) => {
  await logIn(page, "luka@example.test", "wrong")

  await expect(page.getByRole("alert")).toContainText(
    "Email ili lozinka nisu tačni."
  )
})

test("shows no access to an inactive profile", async ({ page }) => {
  await logIn(page, "inactive@example.test")

  await expect(
    page.getByRole("heading", { name: "Nemaš pristup" })
  ).toBeVisible()
  await page.getByRole("button", { name: "Odjavi se" }).click()
  await expect(page.getByRole("heading", { name: "Prijava" })).toBeVisible()
})

test.describe("before the app has loaded", () => {
  test("the cached theme is already applied", async ({ page }) => {
    await page.evaluate(() => localStorage.setItem("oai.theme", "bordo"))
    await page.route("**/assets/*.js", (route) => route.abort())
    await page.reload()

    await expect(page.locator("html")).toHaveClass("dark t-bordo")
  })
})
