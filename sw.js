/* =========================================================
   রবিরেখা (Robirekha) — Ultra-Fast Offline Service Worker (v11)
   Cache-first for content-hashed static bundles & media (0ms repeat load);
   Network-first for HTML & JSON freshness with offline fallback.
   ========================================================= */

const CACHE_NAME = 'robirekha-202701011356-4b15f6';
const MAX_CACHE_ITEMS = 64;

const CORE_ASSETS = [
  './',
  './index.html',
  './fonts/fonts.css?v=202701011356-4b15f6',
  './fonts/noto-serif-bengali-var-bengali.woff2',
  './fonts/noto-serif-bengali-var-latin.woff2',
  './fonts/hind-siliguri-500-bengali.woff2',
  './fonts/hind-siliguri-500-latin.woff2',
  './fonts/hind-siliguri-700-bengali.woff2',
  './fonts/hind-siliguri-700-latin.woff2',
  './styles.min.css?v=202701011356-4b15f6',
  './articles.min.js?v=202701011356-4b15f6',
  './app.min.js?v=202701011356-4b15f6',
  './manifest.json',
  './icons/favicon.svg',
  './images/p1_hero-sm.webp?v=202701011356-4b15f6'
];

async function trimCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_CACHE_ITEMS) return;
  await Promise.all(keys.slice(0, keys.length - MAX_CACHE_ITEMS).map((k) => cache.delete(k)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isImmutableMedia = /\.(webp|jpg|jpeg|png|svg|woff2)$/i.test(url.pathname);
  const isVersionedBundle = /\.(css|js)$/i.test(url.pathname) && url.searchParams.has('v');

  if (isImmutableMedia || isVersionedBundle) {
    event.respondWith(
      caches.match(req).then((cached) =>
        cached || fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy).then(() => trimCache(c)));
          }
          return res;
        })
      )
    );
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});
