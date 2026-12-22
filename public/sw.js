// Garde les pages de HOMI pour pouvoir l'ouvrir sans réseau. Le réseau passe toujours en premier : pas de version périmée.
const NAME = 'homi-pages';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || u.pathname.includes('/api/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(NAME);
    try { const r = await fetch(e.request); if (r.ok) await cache.put(e.request, r.clone()); return r; }
    catch (err) { const old = await cache.match(e.request, { ignoreSearch: true }); if (old) return old; throw err; }
  })());
});
