const CACHE='music-atlas-v0341-recovery';
const FILES=['./index.html','./style.css?v=0.3.4.1','./app.js?v=0.3.4.1','./core.js?v=0.3.4.1','./evolution.js?v=0.3.4.1','./atlas.js?v=0.3.4.1','./images.js?v=0.3.4.1','./tracklists.js?v=0.3.4.1','./demo-history.json','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(url=>new Request(url,{cache:'reload'}))))));
self.addEventListener('message',e=>{if(e.data?.type==='SKIP_WAITING')self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('music-atlas-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;const url=new URL(e.request.url);if(e.request.mode==='navigate'){e.respondWith(caches.open(CACHE).then(c=>c.match('./index.html')).then(r=>r||fetch(e.request)));return;}e.respondWith(caches.open(CACHE).then(async c=>{const r=await c.match(e.request);return r||fetch(e.request)}));});
