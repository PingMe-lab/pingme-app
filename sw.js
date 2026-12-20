const CACHE_NAME = 'pingme-pwa-v10';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './app.js',
  './pingme-ai.js',
  './admin-server.js',
  './supabase-sync.js',
  './identity-lock.js',
  './receipt-sync.js',
  './manifest.json',
  './icon-192.svg',
  './icon-512.svg'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS_TO_CACHE))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = event.request.url || '';
  if (url.includes('supabase.co')) return;

  event.respondWith(
    fetch(event.request)
      .then(res => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request).then(cached => cached || caches.match('./index.html')))
  );
});

// Pembersih otomatis lencana ikon (App Badge) & notifikasi menggantung
self.addEventListener('message', event => {
  if (!event.data) return;
  if (event.data.type === 'CLEAR_BADGE_AND_NOTIFS') {
    if (self.navigator && self.navigator.clearAppBadge) {
      self.navigator.clearAppBadge().catch(() => {});
    }
    self.registration.getNotifications().then(list => {
      list.forEach(n => n.close());
    });
  }
});

// Sinkronisasi latar belakang saat Service Worker dibangunkan oleh OS
self.addEventListener('sync', event => {
  if (event.tag === 'pingme-bg-check') {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
        clients.forEach(c => c.postMessage({ type: 'FORCE_POLL_NOW' }));
      })
    );
  }
});

self.addEventListener('notificationclick', event => {
  const action = event.action;
  event.notification.close();

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if (action === 'accept' || action === 'reject') {
            client.postMessage({ type: 'CALL_ACTION_FROM_NOTIF', action });
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('./');
      }
    })
  );
});
