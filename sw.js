// Service worker: сайт відкривається без інтернету. Спершу мережа (щоб оновлення з’являлися одразу), без неї — збережена копія.
const CACHE = 'foodframe-6275288749c8';
const FILES = ['./', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('foodframe-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Чужі адреси та звернення до ШІ (POST) не кешуються.
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const page = e.request.mode === 'navigate';
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(page ? './' : e.request, copy))); }
    return res;
  }).catch(async () => (await caches.match(page ? './' : e.request, { cacheName: CACHE })) || Response.error()));
});
