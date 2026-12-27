// Garde les pages de HOMI pour pouvoir l'ouvrir sans réseau, une version complète à la fois : jamais de mélange.
// VERSION et FILES sont remplies à la publication (scripts/pages.mjs) ; sur un ordinateur, tout vient du serveur local.
const VERSION = '', FILES = [];
const NAME = `homi-${VERSION || 'local'}`;
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil((async () => {
    const cache = await caches.open(NAME);
    await cache.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })));
    for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage({ version: VERSION });
  })());
});
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('homi-') && k !== NAME) await caches.delete(k);
  await self.clients.claim();
})()));
// Certains navigateurs refusent l'option de fraîcheur sur l'ouverture d'une page : on redemande alors simplement.
const ask = (r) => fetch(r, { cache: 'no-cache' }).catch(() => fetch(r));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || u.pathname.includes('/api/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(NAME), page = e.request.mode === 'navigate';
    if (u.searchParams.has('v')) { const mine = await cache.match(e.request); if (mine) return mine; }
    try { const r = await ask(e.request); if (r.ok && !VERSION) await cache.put(e.request, r.clone()); return r; }
    catch (err) { const old = await cache.match(page && VERSION ? './' : e.request, { ignoreSearch: page }); if (old) return old; throw err; }
  })());
});
// Rappels envoyés par le serveur, affichés même quand HOMI est fermé.
self.addEventListener('push', (e) => {
  let m = {}; try { m = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(m.title || 'HOMI', { body: m.body || '', tag: m.tag, icon: 'icone-192.png', lang: 'fr', data: { url: m.url } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(/^#\/[\w/-]*$/.test(e.notification.data?.url) ? e.notification.data.url : './', self.registration.scope).href;
  e.waitUntil((async () => {
    const [c] = await self.clients.matchAll({ type: 'window' });
    if (c) try { await c.focus(); await c.navigate(url); return; } catch {}
    await self.clients.openWindow(url);
  })());
});
