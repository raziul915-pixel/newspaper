/* =========================================================
   রবিরেখা (Robirekha) — Offline-Ready Service Worker (PWA)
   ========================================================= */

const CACHE_NAME = 'robirekha-v4';

const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css?v=4',
  './articles.js?v=4',
  './app.js?v=4',
  './manifest.json',
  './icons/favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './images/p1_hero.webp',
  './images/p1_hero-sm.webp',
  './images/p1_promo_left.webp',
  './images/p1_promo_left-sm.webp',
  './images/p1_promo_right.webp',
  './images/p1_promo_right-sm.webp',
  './images/p1_interview.webp',
  './images/p1_interview-sm.webp',
  './images/p2_national_lead.webp',
  './images/p2_national_lead-sm.webp',
  './images/p2_national_energy.webp',
  './images/p2_national_energy-sm.webp',
  './images/p3_intl_lead.webp',
  './images/p3_intl_lead-sm.webp',
  './images/p3_intl_winter.webp',
  './images/p3_intl_winter-sm.webp',
  './images/p4_cse_ai.webp',
  './images/p4_cse_ai-sm.webp',
  './images/p4_cse_bd.webp',
  './images/p4_cse_bd-sm.webp'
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

  // Cache-first for images & icons; network-first with cache fallback for HTML/CSS/JS
  const isMedia = /\.(webp|jpg|jpeg|png|svg)$/i.test(url.pathname);
  if (isMedia) {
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
