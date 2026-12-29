import { expect, test, type Page } from "@playwright/test"
import { MOCK_PASSWORD, mockAccounts } from "../src/mocks/supabase.ts"
import { mockSupabase } from "./mock-supabase.ts"

const END = /zašto neki vulkani eksplodiraju/

function consoleErrors(page: Page) {
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))
  return errors
}

async function logIn(page: Page, email: string, accounts = mockAccounts()) {
  await mockSupabase(page, accounts)
  await page.goto("/")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Lozinka", { exact: true }).fill(MOCK_PASSWORD)
  await page.getByRole("button", { name: "Uđi" }).click()
}

/** Nothing may be wider than the screen. */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

test("asks a question, and the conversation stays", async ({
  page,
  isMobile,
}) => {
  const errors = consoleErrors(page)
  await logIn(page, "luka@example.test")
  await expect(page.getByRole("heading", { name: "Ćao, Luka!" })).toBeVisible()
  // Nothing in the header of an empty conversation.
  await expect(page.locator("header")).toHaveText("")
  // A child has no choice of strength.
  await expect(page.getByRole("combobox")).toHaveCount(0)

  const input = page.getByRole("textbox")
  await input.fill("Zašto pada kiša?")
  await input.press("Enter")
  await expect(page.getByText(END)).toBeVisible()
  await expect(page.getByRole("button", { name: "Kopiraj" })).toBeVisible()
  await expect(page.locator("header")).toHaveText("Zašto pada kiša?")
  // The whole row of the composer fits.
  for (const name of ["Slikaj ili priloži, uskoro", "Pošalji"]) {
    await expect(page.getByRole("button", { name })).toBeInViewport({
      ratio: 1,
    })
  }
  expect(await overflow(page)).toBe(0)

  await page.reload()
  if (isMobile) await page.getByRole("button", { name: "Razgovori" }).click()
  await page.getByRole("button", { name: "Zašto pada kiša?" }).click()
  await expect(page.getByText(END)).toBeVisible()
  expect(errors).toEqual([])
})

test("shows code and a table without widening the page", async ({
  page,
  isMobile,
}) => {
  const errors = consoleErrors(page)
  await logIn(page, "luka@example.test")
  await expect(page.getByRole("heading", { name: "Ćao, Luka!" })).toBeVisible()
  if (isMobile) await page.getByRole("button", { name: "Razgovori" }).click()
  await page.getByRole("button", { name: "Najbrže životinje" }).click()

  await expect(page.getByRole("table")).toBeVisible()
  await expect(page.locator("pre")).toContainText("=DAYS(B2; A2)")
  expect(await overflow(page)).toBe(0)
  expect(errors).toEqual([])
})

test("lets an adult choose the strength", async ({ page }) => {
  const errors = consoleErrors(page)
  await logIn(page, "admin@example.test")
  await expect(page.locator("header").getByRole("combobox")).toHaveCount(0)
  const picker = page.getByRole("combobox", { name: "Jačina: Normalno" })
  // As high as a mode button, and on its row.
  const mode = await page.getByRole("radio", { name: "Piši" }).boundingBox()
  const box = await picker.boundingBox()
  expect([box!.y, box!.height]).toEqual([mode!.y, mode!.height])
  for (const control of [picker, page.getByRole("button", { name: "Pošalji" })])
    await expect(control).toBeInViewport({ ratio: 1 })
  expect(await overflow(page)).toBe(0)
  await picker.click()
  await page.getByRole("option", { name: /^Brzo/ }).click()
  await expect(
    page.getByRole("combobox", { name: "Jačina: Brzo" })
  ).toBeVisible()

  await page.getByRole("textbox").fill("Zdravo")
  const request = page.waitForRequest(
    (r) => r.url().endsWith("/functions/v1/oai-chat") && r.method() === "POST"
  )
  await page.getByRole("button", { name: "Pošalji" }).click()
  expect((await request).postDataJSON()).toMatchObject({ strength: "fast" })
  await expect(page.getByText(END)).toBeVisible()
  expect(errors).toEqual([])
})

// The login is always sr-Latn; what follows is in the language of the profile.
for (const { email, locale, colorScheme, picker, description, write, draw } of [
  {
    email: "admin@example.test",
    locale: "sr-Latn",
    colorScheme: "light",
    picker: "Jačina: Normalno",
    description: "Najjači model, za teške zadatke",
    write: "Piši",
    draw: "Nacrtaj",
  },
  {
    email: "admin@example.test",
    locale: "tr",
    colorScheme: "dark",
    picker: "Güç: Dengeli",
    description: "En güçlü model, zor işler için",
    write: "Yaz",
    draw: "Çiz",
  },
  {
    email: "admin@example.test",
    locale: "sr-Cyrl",
    colorScheme: "dark",
    picker: "Јачина: Нормално",
    description: "Најјачи модел, за тешке задатке",
    write: "Пиши",
    draw: "Нацртај",
  },
] as const) {
  test(`offers Power for written answers in ${locale}`, async ({ page }) => {
    const errors = consoleErrors(page)
    const accounts = mockAccounts()
    accounts.find((a) => a.email === email)!.ui_locale = locale
    await page.emulateMedia({ colorScheme })
    await logIn(page, email, accounts)

    await page.getByRole("combobox", { name: picker }).click()
    await expect(page.getByRole("option")).toHaveCount(4)
    const power = page.getByRole("option").last()
    await expect(power).toHaveText(`Power${description}`)
    await expect(power).toBeInViewport({ ratio: 1 })
    expect(await overflow(page)).toBe(0)
    await power.click()
    const chosen = page.getByRole("combobox", { name: /: Power$/ })
    await expect(chosen).toBeInViewport({ ratio: 1 })
    expect(await overflow(page)).toBe(0)

    // A drawing has no strength, so no Power either.
    await page.getByRole("radio", { name: draw }).click()
    await expect(page.getByRole("combobox")).toHaveCount(0)
    await expect(page.getByText("Power")).toHaveCount(0)
    await page.getByRole("radio", { name: write }).click()
    await expect(chosen).toBeVisible()

    const input = page.getByRole("textbox")
    await input.fill("Zdravo")
    const request = page.waitForRequest(
      (r) => r.url().endsWith("/functions/v1/oai-chat") && r.method() === "POST"
    )
    await input.press("Enter")
    expect((await request).postDataJSON()).toMatchObject({
      mode: "write",
      strength: "power",
    })
    await expect(page.getByText(END)).toBeVisible()
    expect(errors).toEqual([])
  })
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`shows the whole UI in English, ${colorScheme}`, async ({
    page,
    isMobile,
  }) => {
    const errors = consoleErrors(page)
    await page.emulateMedia({ colorScheme })
    await mockSupabase(page)
    await page.goto("/")
    await page.getByLabel("Email").fill("en@example.test")
    await page.getByLabel("Lozinka", { exact: true }).fill(MOCK_PASSWORD)
    await page.getByRole("button", { name: "Uđi" }).click()

    await expect(
      page.getByRole("heading", { name: "Hello, Test English" })
    ).toBeVisible()
    await expect(page.getByText("What shall we do today?")).toBeVisible()
    await expect(page.getByRole("radio", { name: "Write" })).toBeVisible()
    await expect(page.getByRole("radio", { name: "Draw" })).toBeVisible()
    await expect(page.getByRole("button", { name: "Send" })).toBeInViewport({
      ratio: 1,
    })
    expect(await overflow(page)).toBe(0)

    if (isMobile) await page.getByRole("button", { name: "Chats" }).click()
    await expect(page.getByText("No chats yet")).toBeVisible()
    // Nothing in Serbian or Turkish is left on the screen.
    const text = await page.locator("body").innerText()
    expect(text).not.toMatch(/Razgovori|Piši|Pošalji|Sohbet|Gönder|Размишљам/)
    expect(errors).toEqual([])
  })

  test(`gives a fixed strength no choice, ${colorScheme}`, async ({ page }) => {
    const errors = consoleErrors(page)
    const accounts = mockAccounts()
    accounts.find((a) => a.email === "adult@example.test")!.ui_locale =
      "sr-Latn"
    await page.emulateMedia({ colorScheme })
    await logIn(page, "adult@example.test", accounts)
    const input = page.getByRole("textbox")
    const send = page.getByRole("button", { name: "Pošalji" })
    const request = () =>
      page.waitForRequest(
        (r) =>
          r.url().endsWith("/functions/v1/oai-chat") && r.method() === "POST"
      )

    await expect(page.getByRole("radio", { name: "Piši" })).toBeVisible()
    await expect(page.getByRole("combobox")).toHaveCount(0)
    // With room to spare, every mode keeps its name on a phone too.
    await expect(page.getByRole("radio", { name: "Nacrtaj" })).toContainText(
      "Nacrtaj"
    )
    await expect(send).toBeInViewport({ ratio: 1 })
    expect(await overflow(page)).toBe(0)

    await input.fill("Zdravo")
    const written = request()
    await send.click()
    expect((await written).postDataJSON()).toMatchObject({ mode: "write" })
    await expect(page.getByText(END)).toBeVisible()

    await page.getByRole("radio", { name: "Nacrtaj" }).click()
    await expect(page.getByRole("combobox")).toHaveCount(0)
    await input.fill("Mačka astronaut")
    const drawn = request()
    await send.click()
    expect((await drawn).postDataJSON()).toMatchObject({ mode: "draw" })
    await expect(
      page.getByRole("img", { name: "Mačka astronaut" })
    ).toBeVisible()
    expect(await overflow(page)).toBe(0)
    expect(errors).toEqual([])
  })
}
