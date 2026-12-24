// BhoomiSetu service worker
// Bump CACHE_VERSION whenever the app shell files change, so returning
// users pick up the new version instead of a stale cached copy.
const CACHE_VERSION = 'bhoomisetu-v10';
// Every file the app needs to boot offline. The frontend is split into
// styles/ and per-feature script files, so they must all be pre-cached.
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  '/vendor/leaflet/leaflet.css',
  '/vendor/leaflet/leaflet.js',
  '/vendor/leaflet/images/marker-icon.png',
  '/vendor/leaflet/images/marker-icon-2x.png',
  '/vendor/leaflet/images/marker-shadow.png',
  '/vendor/leaflet/images/layers.png',
  '/vendor/leaflet/images/layers-2x.png',
  '/images/hero-farmland.jpg',
  '/styles/base.css',
  '/styles/sidebar.css',
  '/styles/public-header.css',
  '/styles/hero.css',
  '/styles/layout.css',
  '/styles/dashboard.css',
  '/styles/map.css',
  '/styles/risk-alerts.css',
  '/styles/tables.css',
  '/styles/forms.css',
  '/styles/timeline.css',
  '/styles/notifications.css',
  '/styles/offline.css',
  '/styles/print.css',
  '/config/constants.js',
  '/i18n/en.js',
  '/i18n/hi.js',
  '/i18n/pa.js',
  '/i18n/index.js',
  '/i18n/extra.js',
  '/hooks/useAppState.js',
  '/services/api.js',
  '/hooks/useAuth.js',
  '/hooks/useNotifications.js',
  '/services/demoData.service.js',
  '/utils/format.js',
  '/components/toast.js',
  '/app/router.js',
  '/pages/dashboard.js',
  '/pages/map.js',
  '/pages/calculator.js',
  '/pages/proposals.js',
  '/utils/html.js',
  '/pages/audit.js',
  '/components/charts.js',
  '/pages/reports.js',
  '/utils/risk.js',
  '/pages/precedents.js',
  '/components/aiPanel.js',
  '/components/assistantChat.js',
  '/components/relatedPrecedents.js',
  '/components/proposalsTable.js',
  '/pages/import.js',
  '/pages/detail.js',
  '/components/objections.js',
  '/components/compliance.js',
  '/components/documents.js',
  '/pages/newProposal.js',
  '/services/outbox.service.js',
  '/components/syncPanel.js',
  '/hooks/useOfflineStatus.js',
  '/utils/errorReporter.js',
  '/app/pwa.js',
  '/app/handlers.js',
  '/app/main.js',
  '/app/motion.js',
];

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
  const sameOrigin = url.origin === self.location.origin;
  // HTML, CSS and JS are all part of the app shell: network-first so a new
  // deploy is picked up immediately, cached copy only when offline.
  const isAppShellPage = sameOrigin && (url.pathname === '/' || url.pathname === '/index.html' || /\.(?:js|css)$/.test(url.pathname) && url.pathname !== '/sw.js');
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

  if (sameOrigin && url.pathname === '/api/proposals') {
    event.respondWith(
      fetch(req).then(res => {
        // Cache only a credential-free, public-safe response, never officer data.
        if(res.ok) event.waitUntil(fetch(req.url,{credentials:'omit'}).then(publicRes=>{
          if(publicRes.ok) return caches.open(CACHE_VERSION).then(cache=>cache.put(req.url,publicRes));
        }).catch(()=>{}));
        return res;
      }).catch(()=>caches.match(req.url))
    );
  }
});
