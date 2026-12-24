// Le réseau d'abord : une nouvelle version arrive tout de suite. Le cache ne sert que si le réseau manque.
const CACHE = 'undercover-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r).then(x => { if (x.ok) { const c = x.clone(); e.waitUntil(caches.open(CACHE).then(k => k.put(r, c))); } return x; })
    .catch(async err => { const x = await caches.match(r, { ignoreSearch: true }); if (x) return x; throw err; }));
});
