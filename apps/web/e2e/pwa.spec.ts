import { expect, test, type Locator, type Page } from "@playwright/test"
import { MOCK_PASSWORD } from "../src/mocks/supabase.ts"
import { mockSupabase } from "./mock-supabase.ts"

test.describe("installed app", () => {
  // The other tests answer requests themselves, so the config blocks the worker.
  test.use({ serviceWorkers: "allow" })

  test("serves a manifest whose icons exist", async ({ page, request }) => {
    await page.goto("/")
    const href = await page.locator('link[rel="manifest"]').getAttribute("href")
    const manifest = await (await request.get(href!)).json()

    expect(manifest).toMatchObject({ display: "standalone", start_url: "/" })
    for (const { src } of manifest.icons) {
      const icon = await request.get(src)
      expect(icon.headers()["content-type"]).toBe("image/png")
    }
  })

  test("opens without a network, but never caches the build commit", async ({
    page,
    context,
  }) => {
    await page.goto("/")
    await page.evaluate(() => navigator.serviceWorker.ready)
    await expect
      .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
      .toBe(true)

    await context.setOffline(true)
    await page.goto("/t/some-thread")
    await expect(page.getByRole("img", { name: "OAI" })).toBeVisible()
    await expect(page.goto("/version.json")).rejects.toThrow()
  })
})

// An iPhone with a notch, held upright and sideways (CSS pixels).
const PHONES = [
  {
    name: "upright",
    size: { width: 375, height: 812 },
    insets: { top: 47, right: 0, bottom: 34, left: 0 },
  },
  {
    name: "sideways",
    size: { width: 812, height: 375 },
    insets: { top: 0, right: 47, bottom: 21, left: 47 },
  },
]

type Phone = (typeof PHONES)[number]

/** The element is clear of the notch, the corners and the home indicator. */
async function expectSafe(locator: Locator, { size, insets }: Phone) {
  // Polled: the sidebar slides in.
  await expect
    .poll(async () => {
      const box = (await locator.boundingBox())!
      return (
        box.x >= insets.left &&
        box.y >= insets.top &&
        box.x + box.width <= size.width - insets.right &&
        box.y + box.height <= size.height - insets.bottom
      )
    })
    .toBe(true)
}

async function emulate(page: Page, { size, insets }: Phone) {
  await page.setViewportSize(size)
  const session = await page.context().newCDPSession(page)
  await session.send("Emulation.setSafeAreaInsetsOverride", { insets })
}

for (const phone of PHONES) {
  test(`keeps clear of the safe areas, ${phone.name}`, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "phone sizes")
    await mockSupabase(page)
    await emulate(page, phone)
    await page.goto("/")

    // Login: the page may scroll sideways, its ends stay clear.
    const logo = page.getByRole("img", { name: "OAI" })
    await page.evaluate(() => scrollTo(0, 0))
    const logoBox = (await logo.boundingBox())!
    expect(logoBox.y).toBeGreaterThanOrEqual(phone.insets.top)
    const help = page.getByText("Obrati se osobi koja vodi aplikaciju.")
    await help.scrollIntoViewIfNeeded()
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await expectSafe(help, phone)

    await page.getByLabel("Email").fill("luka@example.test")
    await page.getByLabel("Lozinka", { exact: true }).fill(MOCK_PASSWORD)
    await page.getByRole("button", { name: "Uđi" }).click()
    await expect(
      page.getByRole("heading", { name: "Ćao, Luka!" })
    ).toBeVisible()

    // A sideways phone is wide enough for the fixed sidebar, which starts open.
    const open = page.getByRole("button", { name: "Razgovori" })
    const close = page.getByRole("button", { name: "Zatvori" })
    if (await open.isHidden()) {
      await expectSafe(close, phone)
      await close.click()
    }
    await expectSafe(open, phone)
    // The one in the header: the closed sidebar has a button of the same name.
    await expectSafe(page.getByLabel("Novi razgovor"), phone)

    await open.click()
    await expectSafe(close, phone)
    await expectSafe(page.getByRole("button", { name: "Promeni temu" }), phone)
    await expectSafe(page.getByText("luka@example.test"), phone)
  })
}
