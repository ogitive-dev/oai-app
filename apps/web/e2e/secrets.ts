// The smoke account of a deployed app is a secret, and
// Playwright writes a lot down: fill() and typing name the value in the step and
// in the call log, and a failure saves a snapshot of the page into test-results,
// with what is typed in the form and the email in the sidebar.

import type { Locator, Page } from "@playwright/test"

/** fill() without the value in a step or a call log. */
export const fillSecret = (field: Locator, secret: string) =>
  field.evaluate((input: HTMLInputElement, value) => {
    // React notices a value set like this, and not one assigned directly.
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )!.set!.call(input, value)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  }, secret)

/**
 * Runs `steps`. A failure leaves the page, so that no snapshot can show it, and
 * is passed on as a new error: without the snapshot of the failed assertion, and
 * with the `secrets` blotted out of its text.
 */
export async function keepingSecrets(
  page: Page,
  secrets: string[],
  steps: () => Promise<void>
) {
  try {
    await steps()
  } catch (error) {
    await page.goto("about:blank").catch(() => {})
    const blot = (text: string) =>
      secrets.reduce((rest, secret) => rest.replaceAll(secret, "***"), text)
    const { message, stack } = error as Error
    const clean = new Error(blot(message))
    clean.stack = blot(stack ?? message)
    throw clean
  }
}
