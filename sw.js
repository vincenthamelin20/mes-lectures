// Permet d'ouvrir le site sans connexion. Réseau d'abord, copie locale en secours.
const PREFIXE = 'mes-lectures-';
const CACHE = PREFIXE + 'v4';
const FICHIERS = ['./', 'index.html', 'style.css', 'plaud.js', 'sync.js', 'app.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // Les autres sites GitHub Pages du même compte partagent cet espace : ne toucher qu'à nos copies.
  e.waitUntil(caches.keys()
    .then((cles) => Promise.all(cles.filter((c) => c.startsWith(PREFIXE) && c !== CACHE).map((c) => caches.delete(c))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok && !new URL(e.request.url).search) { const copie = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copie))); }
    return r;
  }).catch(async () => (await (await caches.open(CACHE)).match(e.request, { ignoreSearch: true })) || Response.error()));
});
