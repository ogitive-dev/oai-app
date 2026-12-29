// The install banner (D-042). Real phones are checked by hand (S6): here the
// browser events and user agents are imitated.

import { expect, test, type Page } from "@playwright/test"
import { MOCK_PASSWORD } from "../src/mocks/supabase.ts"
import { mockSupabase } from "./mock-supabase.ts"

const WEBKIT = "AppleWebKit/605.1.15 (KHTML, like Gecko)"
const IPHONE = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) ${WEBKIT} Version/26.0 Mobile/15E148 Safari/604.1`
const MAC_SAFARI = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT} Version/26.0 Safari/605.1.15`

const banner = (page: Page, name = "Dodaj aplikaciju na telefon") =>
  page.getByRole("region", { name })

/** What Chrome sends when the app can be installed. */
async function offerInstall(page: Page) {
  // The app is loaded, and with it the listener of the event.
  await expect(
    page.getByRole("main").getByRole("img", { name: "OAI" })
  ).toBeVisible()
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true })
    window.dispatchEvent(
      Object.assign(event, { prompt: () => Promise.resolve() })
    )
  })
}

async function logIn(page: Page, email: string, greeting: string) {
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Lozinka", { exact: true }).fill(MOCK_PASSWORD)
  await page.getByRole("button", { name: "Uđi" }).click()
  await expect(page.getByRole("heading", { name: greeting })).toBeVisible()
}

/** Nothing sticks out of the screen. */
async function expectNoSidewaysScroll(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true)
}

test.beforeEach(async ({ page }) => {
  await mockSupabase(page)
})

test("offers the install above the login and over the chat", async ({
  page,
}) => {
  await page.goto("/")
  await offerInstall(page)

  const card = banner(page)
  await expect(card.getByRole("button", { name: "Instaliraj" })).toBeVisible()
  const form = page.getByRole("heading", { name: "Prijava" })
  expect((await card.boundingBox())!.y).toBeLessThan(
    (await form.boundingBox())!.y
  )
  // As wide as the form below it.
  const formCard = page.locator('[data-slot="card"]').last()
  expect((await card.boundingBox())!.width).toBe(
    (await formCard.boundingBox())!.width
  )
  await expectNoSidewaysScroll(page)

  await logIn(page, "luka@example.test", "Ćao, Luka!")
  await expect(banner(page)).toBeVisible()
  await expectNoSidewaysScroll(page)

  await banner(page).getByRole("button", { name: "Ne sada" }).click()
  await expect(banner(page)).toHaveCount(0)

  await page.reload()
  await offerInstall(page)
  await expect(page.getByRole("heading", { name: "Ćao, Luka!" })).toBeVisible()
  await expect(banner(page)).toHaveCount(0)
})

test("shows nothing in the installed app", async ({ page }) => {
  // Chromium cannot emulate the display mode, so the media query is answered.
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window)
    window.matchMedia = (query) =>
      real(query === "(display-mode: standalone)" ? "all" : query)
  })
  await page.goto("/")

  await offerInstall(page)
  await expect(banner(page)).toHaveCount(0)
  await logIn(page, "luka@example.test", "Ćao, Luka!")
  await expect(banner(page)).toHaveCount(0)
})

test.describe("on an iPhone", () => {
  test.use({ userAgent: IPHONE })

  test("shows the steps, in Cyrillic to a Cyrillic profile", async ({
    page,
  }) => {
    await page.goto("/")
    await expect(banner(page).getByRole("listitem")).toHaveCount(3)
    await expect(banner(page)).toContainText(
      "Prijavi se tek u aplikaciji sa ikonice."
    )
    await expectNoSidewaysScroll(page)

    await logIn(page, "kid@example.test", "Ћао, Test Kid!")
    const bar = banner(page, "Додај апликацију на телефон")
    await expect(bar.getByRole("listitem")).toHaveCount(3)
    await expect(bar.getByRole("button", { name: "Не сада" })).toBeVisible()
    expect(await bar.innerText()).not.toMatch(/\p{Script=Latin}/u)
    await expectNoSidewaysScroll(page)
  })
})

test.describe("on a Mac with Safari", () => {
  test.use({ userAgent: MAC_SAFARI, hasTouch: false })

  test("names the menu item", async ({ page }) => {
    await page.goto("/")
    await expect(banner(page)).toContainText("File → Add to Dock")

    await logIn(page, "kid@example.test", "Ћао, Test Kid!")
    const bar = banner(page, "Додај апликацију на телефон")
    // Only the names in the menu of Safari stay Latin.
    const text = await bar.innerText()
    expect(text).toContain("File → Add to Dock")
    expect(text.replace("File → Add to Dock", "")).not.toMatch(
      /\p{Script=Latin}/u
    )
  })
})
