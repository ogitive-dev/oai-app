import { expect, test, type Page } from "@playwright/test"
import { DEV_VERSION } from "../build/version-json.ts"
import { MOCK_PASSWORD, mockAccounts } from "../src/mocks/supabase.ts"
import { ask, consoleErrors, openSidebar, signIn } from "./app.ts"
import { mockSupabase } from "./mock-supabase.ts"

test.beforeEach(async ({ page }) => {
  await mockSupabase(page)
  await page.goto("/")
})

test("the admin sees the family and changes a kid's plan", async ({
  page,
  isMobile,
}) => {
  const errors = consoleErrors(page)
  await signIn(page, "admin@example.test", MOCK_PASSWORD)
  await openSidebar(page, isMobile)
  await page.getByRole("button", { name: "Porodica" }).click()
  await expect(page.getByRole("heading", { name: "Porodica" })).toBeVisible()

  const luka = page.getByRole("group", { name: "Luka" })
  await expect(luka.getByText("50% plana")).toBeVisible()
  await luka.getByLabel("Mesečni plan (krediti)").fill("7560000")
  await luka.getByRole("button", { name: "Sačuvaj" }).click()
  await expect(page.getByText("Sačuvano")).toBeVisible()
  await expect(luka.getByText("25% plana")).toBeVisible()

  // Nothing wider than the screen, light or dark.
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true)
    await test.info().attach(`family-${colorScheme}`, {
      body: await page.screenshot(),
      contentType: "image/png",
    })
    await page.screenshot({
      path: test.info().outputPath(`family-${colorScheme}.png`),
    })
  }

  // Read again from the server.
  await openSidebar(page, isMobile)
  await page.getByRole("button", { name: "Novi razgovor" }).first().click()
  await openSidebar(page, isMobile)
  await page.getByRole("button", { name: "Porodica" }).click()
  await expect(luka.getByLabel("Mesečni plan (krediti)")).toHaveValue("7560000")
  expect(errors).toEqual([])
})

const PACK_TEXTS = {
  "sr-Latn": ["Paket", "9–12 godina", "13–17 godina", "Porodica"],
  "sr-Cyrl": ["Пакет", "9–12 година", "13–17 година", "Породица"],
  tr: ["Paket", "9–12 yaş", "13–17 yaş", "Aile"],
  en: ["Pack", "9–12 years", "13–17 years", "Family"],
} as const

for (const [locale, [label, current, teen, family]] of Object.entries(
  PACK_TEXTS
)) {
  test(`the age pack field fits, ${locale}`, async ({ page, isMobile }) => {
    const errors = consoleErrors(page)
    const accounts = mockAccounts()
    accounts.find((a) => a.role === "admin")!.ui_locale =
      locale as keyof typeof PACK_TEXTS
    await mockSupabase(page, accounts)
    await page.goto("/")
    await signIn(page, "admin@example.test", MOCK_PASSWORD)
    // The language of the profile comes after the sign-in form.
    if (isMobile) await page.locator('[data-slot="sidebar-trigger"]').click()
    await page.getByRole("button", { name: family }).click()

    const luka = page.getByRole("group", { name: "Luka" })
    const pack = luka.getByRole("combobox", { name: label })
    await expect(pack).toHaveText(current)
    const fits = async (name: string) => {
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme })
        expect(
          await luka.evaluate((card) =>
            [...card.querySelectorAll("*")].every(
              (el) =>
                el.getBoundingClientRect().right <=
                card.getBoundingClientRect().right + 1
            )
          )
        ).toBe(true)
        await luka.screenshot({
          path: test.info().outputPath(`pack-${name}-${colorScheme}.png`),
        })
      }
    }
    await fits("default")
    await pack.click()
    await page.getByRole("option", { name: teen }).click()
    await fits("teen")
    expect(errors).toEqual([])
  })
}

test("the version stands beside the icon", async ({ page, isMobile }) => {
  await signIn(page, "admin@example.test", MOCK_PASSWORD)
  await openSidebar(page, isMobile)
  const header = page.locator('[data-slot="sidebar-header"]')
  const icon = (await header.getByRole("img", { name: "OAI" }).boundingBox())!
  const version = header.getByText(DEV_VERSION, { exact: true })
  const text = (await version.boundingBox())!
  expect(text.x).toBeGreaterThan(icon.x + icon.width)
  expect(
    Math.abs(text.y + text.height / 2 - (icon.y + icon.height / 2))
  ).toBeLessThan(2)
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    await page.screenshot({
      path: test.info().outputPath(`version-${colorScheme}.png`),
      animations: "disabled",
    })
  }
})

/** One panel at a time, in both themes, for the owner and the overflow check. */
async function shot(page: Page, name: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true)
    await page.screenshot({
      path: test.info().outputPath(`${name}-${colorScheme}.png`),
      animations: "disabled",
    })
  }
  await page.emulateMedia({ colorScheme: "light" })
}

test("the admin edits a kid's text", async ({ page, isMobile }) => {
  const errors = consoleErrors(page)
  const accounts = mockAccounts()
  accounts.find((a) => a.display_name === "Luka")!.age_group = "9-12"
  await mockSupabase(page, accounts)
  await page.goto("/")
  await signIn(page, "admin@example.test", MOCK_PASSWORD)
  await openSidebar(page, isMobile)
  await page.getByRole("button", { name: "Porodica" }).click()
  const luka = page.getByRole("group", { name: "Luka" })
  const edit = luka.getByRole("button", { name: "Izmeni tekst" })
  await edit.scrollIntoViewIfNeeded()
  await shot(page, "01-entry")

  await edit.click()
  const panel = page.getByRole("dialog", { name: "Tekst za: Luka" })
  const style = panel.getByRole("textbox", { name: "Kako piše" })
  const save = panel.getByRole("button", { name: "Sačuvaj" })
  await expect(style).toHaveValue(/^Kratko: obično 3 do 6/)
  await expect(save).toBeDisabled()
  await shot(page, "02-original")
  await panel.getByText("Bezbednosna pravila").scrollIntoViewIfNeeded()
  await panel.getByText(/dodaju automatski/).scrollIntoViewIfNeeded()
  await shot(page, "04-safety")

  await style.fill("Kratko i veselo, uz primere iz fudbala.")
  await style.scrollIntoViewIfNeeded()
  await shot(page, "03-changed")
  await style.fill("")
  await shot(page, "07-empty")
  await style.fill("a".repeat(1001))
  await shot(page, "08-too-long")
  await style.fill("Kratko i veselo, uz primere iz fudbala.")

  // The keyboard of a phone takes the lower half: "Save" stays in sight.
  if (isMobile) {
    await page.setViewportSize({ width: 375, height: 420 })
    await style.focus()
    await expect(save).toBeInViewport({ ratio: 1 })
    await page.setViewportSize({ width: 375, height: 812 })
  }

  // The back button and a tap beside the panel ask first.
  const keep = page.getByRole("button", { name: "Nastavi uređivanje" })
  await page.goBack()
  await expect(page.getByRole("alertdialog")).toBeVisible()
  await shot(page, "09-discard")
  await keep.click()
  await expect(page.getByRole("alertdialog")).toHaveCount(0)
  if (!isMobile) {
    await page.mouse.click(20, 400)
    await keep.click()
  }
  await expect(style).toHaveValue("Kratko i veselo, uz primere iz fudbala.")

  await save.click()
  await expect(panel).toHaveCount(0)
  await expect(luka.getByText("Izmenjen", { exact: true })).toBeVisible()
  await expect(edit).toBeFocused()
  await edit.scrollIntoViewIfNeeded()
  await shot(page, "05-entry-edited")

  await edit.click()
  await expect(style).toHaveValue("Kratko i veselo, uz primere iz fudbala.")
  await shot(page, "05-saved")
  await panel.getByRole("button", { name: "Vrati početni tekst" }).click()
  await expect(page.getByRole("alertdialog")).toBeVisible()
  await shot(page, "10-restore")
  await page.getByRole("button", { name: "Odustani" }).last().click()
  await panel.getByRole("button", { name: "Odustani" }).click()
  await expect(panel).toHaveCount(0)

  await luka.getByRole("combobox", { name: "Paket" }).click()
  await page.getByRole("option", { name: "13–17 godina" }).click()
  await expect(luka.getByText(/ostaje uz paket 9.+12/)).toBeVisible()
  await luka.getByText("Prvo sačuvaj paket.").scrollIntoViewIfNeeded()
  await shot(page, "06-new-pack")
  expect(errors).toEqual([])
})

test("a kid's language is not the admin's", async ({ page, isMobile }) => {
  const accounts = mockAccounts()
  const kid = accounts.find((a) => a.display_name === "Luka")!
  Object.assign(kid, { age_group: "9-12", ui_locale: "tr" })
  await mockSupabase(page, accounts)
  await page.goto("/")
  await signIn(page, "admin@example.test", MOCK_PASSWORD)
  await openSidebar(page, isMobile)
  await page.getByRole("button", { name: "Porodica" }).click()
  await page
    .getByRole("group", { name: "Luka" })
    .getByRole("button", { name: "Izmeni tekst" })
    .click()
  const panel = page.getByRole("dialog")
  await expect(panel.getByText(/jeziku deteta \(turski\)/)).toBeVisible()
  await expect(
    panel.getByRole("textbox", { name: "Kako piše" })
  ).toHaveAttribute("lang", "tr")
  await expect(panel.getByText(/^Ti si program na računaru/)).toBeAttached()
  await shot(page, "11-other-language")
})

test('after a reload with the panel open, one "back" leaves the page', async ({
  page,
  isMobile,
}) => {
  const accounts = mockAccounts()
  accounts.find((a) => a.display_name === "Luka")!.age_group = "9-12"
  await mockSupabase(page, accounts)
  await page.goto("/")
  await signIn(page, "admin@example.test", MOCK_PASSWORD)
  await openSidebar(page, isMobile)
  await page.getByRole("button", { name: "Porodica" }).click()
  await page
    .getByRole("group", { name: "Luka" })
    .getByRole("button", { name: "Izmeni tekst" })
    .click()
  await expect(page.getByRole("dialog")).toBeVisible()

  await page.reload()
  await page.waitForFunction(() => window.history.state === null)
  await page.goBack()
  await expect(page).toHaveURL("about:blank")
})

const FOOTER = {
  "sr-Latn": ["Porodica", "Izmeni tekst"],
  "sr-Cyrl": ["Породица", "Измени текст"],
  tr: ["Aile", "Metni düzenle"],
  en: ["Family", "Edit text"],
} as const

for (const [locale, [family, edit]] of Object.entries(FOOTER)) {
  test(`the text panel's buttons sit in order, ${locale}`, async ({
    page,
    isMobile,
  }) => {
    const accounts = mockAccounts()
    accounts.find((a) => a.role === "admin")!.ui_locale =
      locale as keyof typeof FOOTER
    accounts.find((a) => a.display_name === "Luka")!.age_group = "9-12"
    await mockSupabase(page, accounts)
    await page.goto("/")
    await signIn(page, "admin@example.test", MOCK_PASSWORD)
    if (isMobile) await page.locator('[data-slot="sidebar-trigger"]').click()
    await page.getByRole("button", { name: family }).click()
    await page
      .getByRole("group", { name: "Luka" })
      .getByRole("button", { name: edit })
      .click()

    const footer = page.locator('[data-slot="sheet-footer"]')
    await expect(footer.getByRole("button")).toHaveCount(3)
    await shot(page, `footer-${locale}`)
    const [restore, cancel, save] = await footer
      .getByRole("button")
      .evaluateAll((buttons) =>
        buttons.map((button) => ({
          top: button.getBoundingClientRect().top,
          right: button.getBoundingClientRect().right,
          // False when the text does not fit the button.
          whole: button.scrollWidth <= button.clientWidth,
        }))
      )
    expect([restore, cancel, save].every((b) => b!.whole)).toBe(true)
    expect(save!.top).toBe(cancel!.top)
    expect(save!.right).toBeLessThanOrEqual(page.viewportSize()!.width)
    if (isMobile) expect(restore!.top).toBeLessThan(cancel!.top)
    else expect(restore!.top).toBe(cancel!.top)
  })
}

for (const email of ["adult@example.test", "luka@example.test"]) {
  test(`${email} has no Family entry`, async ({ page, isMobile }) => {
    await signIn(page, email, MOCK_PASSWORD)
    // The adult's app is in Turkish, so not by the name of the button.
    if (isMobile) await page.locator('[data-slot="sidebar-trigger"]').click()
    await expect(page.getByText(email)).toBeVisible()
    await expect(
      page.getByRole("button", { name: /Porodica|Aile/ })
    ).toHaveCount(0)
  })
}

for (const [locale, texts] of Object.entries({
  "sr-Latn": ["Porodica", "Modeli", "Brzo"],
  tr: ["Aile", "Modeller", "Hızlı"],
})) {
  test(`the models card and the contact, ${locale}`, async ({
    page,
    isMobile,
  }) => {
    const [family, title, fast] = texts as [string, string, string]
    const errors = consoleErrors(page)
    const accounts = mockAccounts()
    accounts.find((a) => a.role === "admin")!.ui_locale = locale as "tr"
    await mockSupabase(page, accounts, { contactName: "Test Admin" })
    await page.goto("/")
    // Before sign-in the language is the default one.
    await expect(
      page.getByText("Nemaš nalog? Za pomoć je tu: Test Admin.")
    ).toBeVisible()
    await signIn(page, "admin@example.test", MOCK_PASSWORD)
    if (isMobile) await page.locator('[data-slot="sidebar-trigger"]').click()
    await page.getByRole("button", { name: family }).click()

    const card = page.getByRole("group", { name: title })
    await card.getByRole("combobox", { name: fast }).click()
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme })
      await page.screenshot({
        path: test.info().outputPath(`models-list-${colorScheme}.png`),
        animations: "disabled",
      })
    }
    await page.getByRole("option", { name: /gpt-6\.1-terra/ }).click()
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme })
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth
        )
      ).toBe(true)
      await card.screenshot({
        path: test.info().outputPath(`models-${colorScheme}.png`),
        animations: "disabled",
      })
    }
    expect(errors).toEqual([])
  })
}

// The web is published before the database and the functions of #91.
test("works on a database from before the instance settings", async ({
  page,
  isMobile,
}) => {
  await mockSupabase(page, mockAccounts(), { instanceSettings: false })
  await page.reload()
  const help = "Nemaš nalog? Obrati se osobi koja vodi aplikaciju."
  await expect(page.getByText(help)).toBeVisible()

  // A kid, then a grown-up; both read sr-Latn.
  for (const email of ["luka@example.test", "admin@example.test"]) {
    await signIn(page, email, MOCK_PASSWORD)
    await expect(page.getByRole("button", { name: "Pošalji" })).toBeVisible()
    await ask(page, "Zašto pada kiša?")
    await expect(page.getByRole("button", { name: "Kopiraj" })).toBeVisible()
    if (email.startsWith("admin")) break
    await page.evaluate(() => localStorage.clear())
    await page.reload()
  }

  await openSidebar(page, isMobile)
  await page.getByRole("button", { name: "Porodica" }).click()
  await expect(page.getByRole("group", { name: "Luka" })).toBeVisible()
  await expect(page.getByRole("group", { name: "Modeli" })).toHaveCount(0)
})
