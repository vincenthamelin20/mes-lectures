// Une mise à jour installe ensemble la page et ses ressources versionnées.
const PREFIXE = 'mes-lectures-';
const CACHE = PREFIXE + 'v10';
const FICHIERS = ['./','index.html','style.css?v=10','plaud.js?v=10','sync.js?v=10','cercle.js?v=10','app.js?v=10','manifest.webmanifest','icons/traversee.webp','icons/cabinet.webp','icons/icon.svg','icons/icon-180.png','icons/icon-192.png','icons/icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS.map(f =>
    new Request(new URL(f,self.registration.scope),{cache:'reload'})
  ))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k=>k.startsWith(PREFIXE) && k!==CACHE)
    .map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req=e.request;
  if(req.method!=='GET'||!req.url.startsWith(self.registration.scope))return;
  const path=req.url.slice(self.registration.scope.length).split('?')[0];
  const accueil=path==='' || path==='index.html';
  e.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    if(!accueil && new URL(req.url).searchParams.has('v')){
      const local=await cache.match(req);
      if(local)return local;
    }
    try{
      const r=await fetch(req,{cache:'no-store'});
      if(r.ok || !accueil)return r;
    } catch {}
    return (await cache.match(req,{ignoreSearch:accueil})) || Response.error();
  })());
});
