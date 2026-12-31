const cacheName = 'scholar-trivia-5b56b37dee1e8401';
const page = new URL('./index.html', self.registration.scope).href;
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  await cache.addAll([page, './mark.svg', './app.webmanifest'].map(url => new Request(url, {cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for(const key of await caches.keys()) if(key.startsWith('scholar-trivia-') && key !== cacheName) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  if(e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const key = e.request.mode === 'navigate' ? page : e.request;
    return (await cache.match(key)) || fetch(e.request);
  })());
});
