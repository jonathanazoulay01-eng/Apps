// Longue Portée : garde le jeu sur l'appareil. Le code est toujours pris en ligne d'abord ; images et sons sont gardés.
// Changer V quand des fichiers de assets/, img/ ou snd/ changent.
const V = 'sniper-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('sniper-') && n !== V).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const keep = r => { if (r.ok && r.status === 200) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)).catch(() => { }); } return r; };
  const heavy = /\/(assets|img|snd|lib)\//.test(u.pathname);
  e.respondWith(heavy ? caches.match(e.request).then(m => m || fetch(e.request).then(keep)) : fetch(e.request).then(keep).catch(() => caches.match(e.request)));
});
