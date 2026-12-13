/* Trojaflow v0.7 – network-first, offline fallback */
const CACHE='trojaflow-feedback-2-wishes';
const shell=['./','./index.html','./fordjupning.html','./engine.js','./overview.js','./details.js','./research.js','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png'];
const dataBase=self.location.hostname.endsWith('.github.io')
 ?'https://raw.githubusercontent.com/andyCDN/Troja/main/data/':self.location.origin+'/data/';
const sources=['season.json','feedback.json','underlying.json'].map(x=>dataBase+x);
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 await c.addAll(shell);
 await Promise.allSettled(sources.map(async u=>{const r=await fetch(u,{cache:'no-store'});if(r.ok)await c.put(u,r)}));
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('trojaflow-')&&key!==CACHE)await caches.delete(key);await self.clients.claim()})()));
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const url=new URL(event.request.url),clean=url.origin+url.pathname;
 const isData=sources.includes(clean),local=url.origin===self.location.origin&&url.pathname.startsWith(new URL(self.registration.scope).pathname);
 if(!isData&&!local)return;
 // A user-requested live refresh must never silently use the offline cache.
 if(isData&&url.searchParams.get('fresh')==='1')return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE),key=isData?clean:event.request;
  try{const response=await fetch(event.request);if(response.ok)await cache.put(key,response.clone());else{const old=await cache.match(key);if(old)return old}return response}
  catch(e){const old=await cache.match(key);if(old)return old;
   if(event.request.mode==='navigate'){const target=url.pathname.endsWith('fordjupning.html')?'./fordjupning.html':'./index.html';const page=await cache.match(target);if(page)return page}
   return new Response('Trojaflow: ingen sparad data',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})
  }
 })());
});
