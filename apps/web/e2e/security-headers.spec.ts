import { expect, test, type Page } from "@playwright/test"
import { MOCK_PASSWORD } from "../src/mocks/supabase.ts"
import { mockSupabase } from "./mock-supabase.ts"
import { SUPABASE_URL } from "./target.ts"

/** What the browser refused because of the Content-Security-Policy. */
async function watchViolations(page: Page) {
  const violations: string[] = []
  await page.exposeFunction("reportViolation", (text: string) =>
    violations.push(text)
  )
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      void (
        window as unknown as { reportViolation: (t: string) => void }
      ).reportViolation(`${event.effectiveDirective} ${event.blockedURI}`)
    })
  })
  return violations
}

test("serves the security headers on every path", async ({ request }) => {
  for (const path of ["/", "/t/some-thread", "/sw.js"]) {
    const headers = (await request.get(path)).headers()
    expect(headers["content-security-policy"]).toContain(
      `connect-src 'self' ${SUPABASE_URL}`
    )
    expect(headers["x-content-type-options"]).toBe("nosniff")
    expect(headers["strict-transport-security"]).toBe("max-age=31536000")
    expect(headers["referrer-policy"]).toBe("no-referrer")
  }
})

test("blocks nothing the app needs", async ({ page, isMobile }) => {
  const violations = await watchViolations(page)
  await mockSupabase(page)
  await page.goto("/")
  // Marks the page, so that new headers reach an installed app.
  await expect(page.locator('meta[name="oai-headers"]')).toHaveAttribute(
    "content",
    /^[0-9a-f]{12}$/
  )
  // The inline script of the page runs before the first paint.
  await page.evaluate(() => localStorage.setItem("oai.theme", "dark"))
  await page.reload()
  await expect(page.locator("html")).toHaveClass(/dark/)

  await page.getByLabel("Email").fill("admin@example.test")
  await page.getByLabel("Lozinka", { exact: true }).fill(MOCK_PASSWORD)
  await page.getByRole("button", { name: "Uđi" }).click()

  // A select and a streamed answer.
  await page.getByRole("combobox", { name: "Jačina: Normalno" }).click()
  await page.getByRole("option", { name: /^Brzo/ }).click()
  await page.getByRole("textbox").fill("Zašto pada kiša?")
  await page.getByRole("button", { name: "Pošalji" }).click()
  await expect(page.getByRole("button", { name: "Kopiraj" })).toBeVisible()

  // A picture, shown and offered for download from a blob: address.
  await page.getByRole("radio", { name: "Nacrtaj" }).click()
  await page.getByRole("textbox").fill("Planeta")
  await page.getByRole("button", { name: "Pošalji" }).click()
  const picture = page.getByRole("img", { name: "Planeta" })
  await expect(picture).toHaveJSProperty("complete", true)
  await expect(picture).not.toHaveJSProperty("naturalWidth", 0)

  // A menu and a dialog, which lock the page with their own styles.
  if (isMobile) await page.getByRole("button", { name: "Razgovori" }).click()
  await page.getByRole("button", { name: "Još opcija" }).first().click()
  await page.getByRole("menuitem", { name: "Preimenuj" }).click()
  await expect(page.getByRole("dialog", { name: /Preimenuj/ })).toBeVisible()

  expect(violations).toEqual([])
})

test("refuses foreign scripts, pictures and requests", async ({ page }) => {
  const violations = await watchViolations(page)
  await page.goto("/")

  const injected = await page.evaluate(async () => {
    const script = document.createElement("script")
    script.textContent = "window.injected = true"
    document.head.append(script)
    new Image().src = "https://evil.example/pixel.png"
    await fetch("https://evil.example/steal").catch(() => {})
    return "injected" in window
  })

  expect(injected).toBe(false)
  await expect
    .poll(() => violations.map((v) => v.split(" ")[0]).sort())
    .toEqual(["connect-src", "img-src", "script-src-elem"])
})
