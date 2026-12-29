// What the flows do in the app, in the words of the sr-Latn texts.

import type { Page } from "@playwright/test"

export function consoleErrors(page: Page) {
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))
  return errors
}

export async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Lozinka", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Uđi" }).click()
}

export async function ask(page: Page, text: string) {
  const input = page.getByRole("textbox")
  await input.fill(text)
  await input.press("Enter")
}

/** The sidebar is a sheet on a phone and always open on a desktop. */
export async function openSidebar(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("button", { name: "Razgovori" }).click()
}

export async function closeSidebar(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("button", { name: "Zatvori" }).click()
}

export const row = (page: Page, title: string) =>
  page.getByRole("listitem").filter({ hasText: title })

/** Opens a conversation from the sidebar, which closes on a phone. */
export async function openThread(page: Page, isMobile: boolean, title: string) {
  await openSidebar(page, isMobile)
  // The newest one, should two carry the same name.
  await row(page, title).first().getByRole("button").first().click()
}

/** Starts a new conversation with the button in the header. */
export const newThread = (page: Page) =>
  page.locator("header").getByRole("button", { name: "Novi razgovor" }).click()

/** Deletes the open conversation through its menu and the dialog. */
export async function deleteOpenThread(page: Page, isMobile: boolean) {
  await openSidebar(page, isMobile)
  const open = page
    .getByRole("listitem")
    .filter({ has: page.locator('[aria-current="page"]') })
  // On a desktop the menu of a row shows under the mouse too.
  await open.hover()
  await open.getByRole("button", { name: "Još opcija" }).click()
  await page.getByRole("menuitem", { name: "Obriši" }).click()
  const dialog = page.getByRole("alertdialog")
  await dialog.getByRole("button", { name: "Obriši" }).click()
  await dialog.waitFor({ state: "hidden" })
}

/** Reloads, and waits until the list of conversations has arrived. */
export async function reloadWithThreads(page: Page) {
  await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes("/rest/v1/threads?") &&
        response.request().method() === "GET"
    ),
    page.reload(),
  ])
}
