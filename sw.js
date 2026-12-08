const CACHE='uma-pwa-v73-obstacle-archive-correction';
const ASSETS=['./','./index.html','./app.js?v=92','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png'];
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(CACHE);await cache.addAll(ASSETS);await self.skipWaiting();})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.filter(key=>key.startsWith('uma-pwa-')&&key!==CACHE).map(key=>caches.delete(key)));await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET')return;
 const url=new URL(request.url);
 const isPage=request.mode==='navigate'||url.pathname.endsWith('/index.html')||url.pathname.endsWith('/uma-yosou-ai/');
 if(isPage){
  event.respondWith((async()=>{try{const fresh=await fetch(request,{cache:'no-store'});const cache=await caches.open(CACHE);cache.put(request,fresh.clone());return fresh;}catch(error){return (await caches.match(request))||(await caches.match('./index.html'));}})());
 }else{
  event.respondWith((async()=>{const cached=await caches.match(request);if(cached)return cached;const fresh=await fetch(request);const cache=await caches.open(CACHE);cache.put(request,fresh.clone());return fresh;})());
 }
});