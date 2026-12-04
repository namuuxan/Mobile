const CACHE = 'epool-mobile-v4';
const SHELL = ['/', '/style.css', '/app.js', '/catalog.js', '/booking-tools.js', '/app.webmanifest', '/assets/icon-192.png', '/assets/icon-512.png', '/assets/club.jpg', '/assets/standard.jpg', '/assets/vip.webp'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL))));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith('epool-mobile-') && key !== CACHE).map(key => caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !SHELL.includes(url.pathname)) return;
  event.respondWith(fetch(event.request).catch(() => caches.match(url.pathname)));
});
