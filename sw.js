/* =========================================================
   রবিরেখা (Robirekha) — Ultra-Fast Offline Service Worker (v10)
   Precaches ONLY the lean critical shell (~440 KB); caches inside
   page images & archived editions dynamically on-demand.
   ========================================================= */

const CACHE_NAME = 'robirekha-202701010240-5ec1b3';

const CORE_ASSETS = [
  './',
  './index.html',
  './fonts/fonts.css?v=202701010240-5ec1b3',
  './fonts/noto-serif-bengali-var-bengali.woff2',
  './fonts/noto-serif-bengali-var-latin.woff2',
  './fonts/hind-siliguri-500-bengali.woff2',
  './fonts/hind-siliguri-500-latin.woff2',
  './fonts/hind-siliguri-700-bengali.woff2',
  './fonts/hind-siliguri-700-latin.woff2',
  './styles.min.css?v=202701010240-5ec1b3',
  './articles.min.js?v=202701010240-5ec1b3',
  './app.min.js?v=202701010240-5ec1b3',
  './manifest.json',
  './icons/favicon.svg',
  './images/p1_hero-sm.webp'
];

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

  const isImmutable = /\.(webp|jpg|jpeg|png|svg|woff2)$/i.test(url.pathname);
  if (isImmutable) {
    event.respondWith(
      caches.match(req).then((cached) =>
        cached || fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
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
