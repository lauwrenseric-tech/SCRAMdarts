/*
 * Offline support. Every file is stored on first visit and served from there.
 * After changing any file, raise VERSION so phones pick up the new copy
 * (it takes effect the next time the app is opened).
 */
const VERSION = 7;
const CACHE = 'scram-v' + VERSION;
const FILES = [
  './', 'index.html', 'style.css', 'rules.js', 'store.js', 'board.js', 'calls.js', 'calls.bin', 'fx.js', 'caller.js', 'app.js', 'ranchers.ttf',
  'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('scram-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(request, { ignoreSearch: true });
      if (hit) return hit;
      try {
        return await fetch(request);
      } catch (error) {
        if (request.mode === 'navigate') return cache.match('index.html');
        throw error;
      }
    })
  );
});
