// BhoomiSetu service worker
// Bump CACHE_VERSION whenever the app shell files change, so returning
// users pick up the new version instead of a stale cached copy.
const CACHE_VERSION = 'bhoomisetu-v7';
const APP_SHELL = ['/', '/index.html', '/manifest.json', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-first, cache-fallback for the app shell itself (index.html/'/')
// - this is the page most likely to change between deploys, so it should
// always try the live server first and only fall back to the cached copy
// when there's genuinely no connection. Cache-first is kept only for
// manifest.json/icon.svg, which almost never change.
// Network-first with a cache fallback for GET /api/proposals too, so the
// Dashboard and National Map can still render the last-synced data offline.
// Every other request (auth checks, writes, document downloads) always
// goes straight to the network - caching those would risk showing a stale
// session or letting a write silently "succeed" against a cache.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const isAppShellPage = url.origin === self.location.origin && (url.pathname === '/' || url.pathname === '/index.html');
  const isStaticAsset = url.origin === self.location.origin && (url.pathname === '/manifest.json' || url.pathname === '/icon.svg');

  if (isAppShellPage) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  if (isStaticAsset) {
    event.respondWith(caches.match(req).then((cached) => cached || fetch(req)));
    return;
  }

  if (url.pathname === '/api/proposals') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req))
    );
  }
});
