const CACHE_NAME = 'pingme-pwa-v9';
const ASSETS = [
  './',
  './index.html',
  './app.js',
  './pingme-ai.js',
  './admin-server.js',
  './supabase-sync.js',
  './manifest.json',
  './icon-192.svg',
  './icon-512.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.url.includes('supabase.co')) return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});

// Bersihkan badge dan notifikasi sistem yang menggantung saat aplikasi dibuka
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'CLEAR_BADGE_AND_NOTIFS') {
    event.waitUntil((async () => {
      try {
        if (self.registration && self.registration.getNotifications) {
          const notifs = await self.registration.getNotifications();
          notifs.forEach((n) => n.close());
        }
        if (self.navigator && self.navigator.clearAppBadge) {
          await self.navigator.clearAppBadge();
        } else if (self.navigator && self.navigator.setAppBadge) {
          await self.navigator.setAppBadge(0);
        }
      } catch (e) {}
    })());
  }
});

self.addEventListener('notificationclick', (event) => {
  const action = event.action || 'open';
  const notifData = event.notification.data || {};
  event.notification.close();

  event.waitUntil((async () => {
    try {
      if (self.navigator && self.navigator.clearAppBadge) {
        await self.navigator.clearAppBadge();
      }
    } catch (e) {}

    const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (allClients.length > 0) {
      const client = allClients[0];
      await client.focus();
      client.postMessage({ type: 'PINGME_NOTIF_ACTION', action, data: notifData });
    } else if (self.clients.openWindow) {
      await self.clients.openWindow('./index.html');
    }
  })());
});
