import { expect, test } from "@playwright/test"
import { MOCK_PASSWORD, mockAccounts } from "../src/mocks/supabase.ts"
import { consoleErrors, openSidebar, signIn } from "./app.ts"
import { mockSupabase } from "./mock-supabase.ts"

const STATES = {
  nobody: { strengths: [], draw: false, review: false, quota: "off" },
  one: { strengths: ["fast"], draw: false, quota: "usd" },
} as const

for (const [name, offer] of Object.entries(STATES)) {
  test(`an instance that offers little fits, ${name}`, async ({
    page,
    isMobile,
  }) => {
    const errors = consoleErrors(page)
    await mockSupabase(page, mockAccounts(), {
      offer: { ...offer, strengths: [...offer.strengths] },
    })
    await page.goto("/")
    await signIn(page, "admin@example.test", MOCK_PASSWORD)
    await expect(page.getByRole("radio", { name: "Piši" })).toBeVisible()
    await expect(page.getByRole("radio", { name: "Nacrtaj" })).toHaveCount(0)

    const look = async (screen: string) => {
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme })
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth
          )
        ).toBe(true)
        await page.screenshot({
          path: test.info().outputPath(`${screen}-${colorScheme}.png`),
          animations: "disabled",
        })
      }
    }
    await look("chat")
    if (name === "nobody") {
      await expect(
        page.getByText("Još nijedan AI servis nije povezan.")
      ).toBeVisible()
      await openSidebar(page, isMobile)
      await page.getByRole("button", { name: "Pregled dece" }).click()
      await expect(
        page.getByText("Dečje poruke se sada ne pregledaju")
      ).toBeVisible()
      await look("review")
    }
    expect(errors).toEqual([])
  })
}
