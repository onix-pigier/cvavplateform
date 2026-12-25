// Service worker des alertes « Messages » (docs/DEPLOIEMENT_SECURITE.md). Il ne met rien en cache.
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    await self.registration.showNotification("Nouveau message reçu", {
      body: "Un visiteur a écrit depuis le site du CV-AV.",
      icon: "/assets/public/icone.png",
      lang: "fr",
      tag: "messages-contact",
      renotify: true,
    });
    const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    // Tous les onglets du panel mettent leur compteur à jour ; un seul sonne.
    pages.filter((page) => new URL(page.url).pathname.startsWith("/admin")).forEach((page, index) => page.postMessage({ type: "nouveau-message", sound: index === 0 }));
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = pages.find((page) => new URL(page.url).pathname === "/admin/messages");
    await (open ? open.focus() : self.clients.openWindow("/admin/messages"));
  })());
});
