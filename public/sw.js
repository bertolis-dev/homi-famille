// Garde les pages de HOMI pour pouvoir l'ouvrir sans réseau. Le réseau passe toujours en premier : pas de version périmée.
// VERSION est remplie à la publication : le fichier change, et les appareils savent qu'il y a du nouveau.
const NAME = 'homi-pages', VERSION = '';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(self.clients.matchAll({ includeUncontrolled: true }).then((l) => l.forEach((c) => c.postMessage({ version: VERSION })))); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || u.pathname.includes('/api/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(NAME);
    try { const r = await fetch(e.request, { cache: 'no-cache' }); if (r.ok) { if (u.search) await cache.delete(e.request, { ignoreSearch: true }); await cache.put(e.request, r.clone()); } return r; }
    catch (err) { const old = await cache.match(e.request, { ignoreSearch: true }); if (old) return old; throw err; }
  })());
});
