import { expect, test } from "@playwright/test"

// Both tests are safe against a deployed app: part of the smoke subset.

test(
  "shows the logo without console errors",
  { tag: "@smoke" },
  async ({ page }) => {
    const errors: string[] = []
    page.on("console", (message) => {
      // The contact of the sign-in screen is optional: a database from before
      // #91 has no such function, and the browser logs the failed request.
      if (message.location().url.includes("/rpc/contact_name")) return
      if (message.type() === "error") errors.push(message.text())
    })
    page.on("pageerror", (error) => errors.push(error.message))

    await page.goto("/")

    const logo = page.getByRole("img", { name: "OAI" })
    await expect(logo).toBeVisible()
    // A broken image is "visible" too, so check that it really decoded.
    await expect(logo).toHaveJSProperty("complete", true)
    await expect(logo).not.toHaveJSProperty("naturalWidth", 0)
    expect(errors).toEqual([])
  }
)

test(
  "serves the build commit in version.json",
  { tag: "@smoke" },
  async ({ request }) => {
    const response = await request.get("/version.json")

    expect(response.ok()).toBe(true)
    expect(await response.json()).toEqual({
      commit: expect.stringMatching(/^[0-9a-f]{7,}$/),
      // No number from a shallow clone (#89).
      version: expect.stringMatching(/^v1\.\d{4}(\.\d+)?$/),
    })
  }
)
