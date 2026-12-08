self.addEventListener('install', (e) => e.waitUntil(caches.open(cacheName).then((c) => c.addAll(urls))));
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith('puremeta-') && k !== cacheName) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !urls.includes(u.pathname)) return;
  e.respondWith(
    caches.open(cacheName).then(async (c) => (await c.match(u.pathname)) || fetch(e.request)),
  );
});
