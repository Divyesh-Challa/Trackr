// Trackr service worker: shows instant-alert pushes and opens the posting when one is tapped.
self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(data.title || "New posting on Trackr", {
      body: data.body || "",
      tag: data.tag,
      icon: "/app-icon/192",
      badge: "/app-icon/192",
      data: { url: data.url || "/discover" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/discover", self.location.origin);
  // Only ever open Trackr pages.
  const target = url.origin === self.location.origin ? url.href : self.location.origin + "/discover";
  event.waitUntil(self.clients.openWindow(target));
});
