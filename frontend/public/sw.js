// Service worker de la web app : affiche les notifications Web Push envoyées par le serveur.
// Seule la dernière sortie/rentrée reste affichée ; l'alerte et les rappels ont leur propre `tag`.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    (async () => {
      // Le `tag` suffit en principe ; on ferme aussi les précédentes nous-mêmes, au cas où le
      // navigateur ne les remplace pas (et pour les anciens tags par chat, « move-nara »).
      try {
        const shown = await self.registration.getNotifications();
        shown.filter((n) => n.tag === data.tag || (data.type === 'move' && n.data?.type === 'move')).forEach((n) => n.close());
      } catch (e) {
        // au pire, les anciennes notifs restent affichées
      }
      await self.registration.showNotification(data.title || 'Paws Peace', {
        body: data.body,
        tag: data.tag,
        renotify: true,
        icon: '/icon-192.png',
        badge: '/badge-96.png',
        data,
      });
      // app ouverte : lui dire de rafraîchir l'état des chats
      const windows = await self.clients.matchAll({ type: 'window' });
      windows.forEach((w) => w.postMessage({ type: 'push', data }));
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (windows.length) return windows[0].focus();
      return self.clients.openWindow('/');
    })()
  );
});
