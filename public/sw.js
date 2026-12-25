const cachePrefix = 'tenbin-';
const cacheName = cachePrefix + '__BUILD_ID__';
const assets = /* PRECACHE */ [];
const home = new URL('./', self.registration.scope).href;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll([home, './manifest.webmanifest', './manifest-dark.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', ...assets])));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(cachePrefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const {request} = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/') ||
      url.searchParams.get('mode') === 'demo') return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      try {
        const response = await fetch(request);
        if (!response.ok) return await cache.match(home) || response;
        return response;
      } catch {
        return await cache.match(home) || Response.error();
      }
    })());
  } else if (assets.some(asset => new URL(asset, home).href === url.href)) {
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match(request) || fetch(request)));
  }
});
