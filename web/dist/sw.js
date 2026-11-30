/* BizYour service worker — PWA app shell for the React app (29 Nov 2026).
   Rules (learned from the classic worker's mistakes):
   - /api/* is NEVER cached and never intercepted (always live network).
   - Page navigations are NETWORK-FIRST: a new deploy must show promptly,
     never a stale shell. The cached shell is only a fallback when offline.
   - Hashed /assets/* files are immutable, so cache-first is safe for them.
   - Everything else same-origin (images, fonts) is stale-while-revalidate.
   - Cross-origin requests (Cashfree SDK, wa.me) are never touched.
   Activate deletes every other cache — including the retired classic
   worker's caches — and claims the clients, so returning users get the
   new app on their first visit after this ships. */
const CACHE = 'bizyour-v1';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icon-192.png', '/bizyour-mark-512.png', '/apple-touch-icon.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // API calls: network only, never cached, never intercepted.
  if (url.pathname.startsWith('/api/')) return;

  // Videos (home-page demo): never intercepted — the browser streams them
  // with Range requests, which the cache API can't store (206 responses).
  if (url.pathname.startsWith('/media/') || /\.(mp4|webm|mov)$/i.test(url.pathname)) return;

  // Navigations: network first, cached shell only when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put('/index.html', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Hashed build assets are immutable: cache-first.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        return res;
      }))
    );
    return;
  }

  // Other same-origin static files: stale-while-revalidate.
  event.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
