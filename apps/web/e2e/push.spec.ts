// The service worker of the built app shows a pushed notification (V3-04):
// public/push-sw.js inside the worker workbox makes.
import { expect, test } from "@playwright/test"

// The full browser: the headless shell shows no notifications.
test.use({ serviceWorkers: "allow", channel: "chromium" })

test("shows a pushed notification", async ({ page, context, isMobile }) => {
  // The push is delivered through DevTools; one viewport is enough.
  test.skip(isMobile)
  await context.grantPermissions(["notifications"])
  await page.goto("/")
  await page.evaluate(() => navigator.serviceWorker.ready)
  const devtools = await context.newCDPSession(page)
  let registrationId = ""
  devtools.on("ServiceWorker.workerRegistrationUpdated", (event) => {
    registrationId ||= event.registrations[0]?.registrationId ?? ""
  })
  await devtools.send("ServiceWorker.enable")
  await expect.poll(() => registrationId).not.toBe("")
  await devtools.send("ServiceWorker.deliverPushMessage", {
    origin: new URL(page.url()).origin,
    registrationId,
    data: JSON.stringify({
      title: "OAI · Luka",
      body: "Otvori OAI.",
      url: "/?review=summary",
      tag: "m1",
    }),
  })

  await expect
    .poll(() =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready
        const shown = await registration.getNotifications()
        return shown.map((n) => [n.title, n.body, n.tag, n.data.url])
      })
    )
    .toEqual([["OAI · Luka", "Otvori OAI.", "m1", "/?review=summary"]])
})
