// Offline support. Every file the app needs is stored on the first visit, and
// a new version only takes over when the user accepts it, so the app is never
// left running half old and half new.

importScripts('sw-assets.js');

const { version, assets } = self.__DECODE;
const CACHE = `decode-${version}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(assets.map((url) => new Request(url, { cache: 'reload' }))))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith('decode-') && n !== CACHE).map((n) => caches.delete(n)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      if (request.mode === 'navigate') {
        const shell = await cache.match('index.html');
        if (shell) return shell;
      }
      const stored = await cache.match(request, { ignoreSearch: true });
      if (stored) return stored;
      try {
        return await fetch(request);
      } catch (err) {
        const shell = request.mode === 'navigate' ? await cache.match('index.html') : null;
        if (shell) return shell;
        throw err;
      }
    })()
  );
});
