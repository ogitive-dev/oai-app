// Web Push of the children's overview (V3-04), loaded into the service worker by
// workbox (apps/web/build/pwa.ts). The server sends { title, body, url, tag }.
/* global self, clients */

self.addEventListener("push", (event) => {
  const push = event.data?.json() ?? {}
  event.waitUntil(
    self.registration.showNotification(push.title ?? "OAI", {
      body: push.body,
      tag: push.tag,
      icon: "/pwa-192.png",
      data: { url: push.url ?? "/" },
    })
  )
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const url = event.notification.data?.url ?? "/"
  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(([open]) => {
        if (!open) return clients.openWindow(url)
        // The running app switches screens itself, without a reload.
        open.postMessage({ type: "oai-open", url })
        return open.focus()
      })
  )
})
