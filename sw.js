// TradingFortress servis çalışanı: alarm bildirimleri + çevrimdışı açılış
const C='tf-v5',CORE=['./','./app/','./icons/icon-192.png','./icons/icon-512.png','./manifest.webmanifest'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(CORE)).catch(()=>{}));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
// Sayfa ve kendi dosyalarımız: önce ağ (her zaman en güncel sürüm), ağ yoksa önbellek. Borsa verilerine dokunulmaz.
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==location.origin)return;
 const html=r.mode==='navigate'||/\.html?$|\/$/.test(u.pathname);e.respondWith(fetch(html?new Request(r,{cache:'no-cache'}):r).then(res=>{if(res.ok){const cp=res.clone();caches.open(C).then(c=>c.put(r,cp)).catch(()=>{})}return res}).catch(()=>caches.match(r).then(m=>m||caches.match('./'))))});
// Site kapalıyken gelen alarm bildirimi (TradingFortress alarm sunucusundan)
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{}}catch(_){d={b:e.data?e.data.text():''}}
 if(d.d){e.waitUntil(self.registration.showNotification(d.t||'TradingFortress',{body:d.b||'',icon:'./icons/icon-192.png',badge:'./icons/favicon-32.png',tag:'tfduy-'+d.d,data:{u:d.u||'/duyuru/'}}));return}
 const t=d.t||'TradingFortress',o={body:d.b||'',icon:'./icons/icon-192.png',badge:'./icons/favicon-32.png',tag:d.id?'tfal-'+d.id:'tf'+Date.now(),renotify:true,requireInteraction:true,vibrate:[200,100,200],data:{k:d.k||''}};
 e.waitUntil(Promise.all([self.registration.showNotification(t,o),self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>cs.forEach(c=>{try{if(d.id&&d.id!=='test')c.postMessage({tfFired:{id:d.id,t:Date.now()}})}catch(_){}}))]))});
self.addEventListener('notificationclick',e=>{e.notification.close();const du=e.notification.data&&e.notification.data.u;if(du){let L=new URL('/duyuru/',location.origin);try{const x=new URL(du,location.origin);if(x.origin===location.origin)L=x}catch(_){}e.waitUntil(self.clients.openWindow(L.href));return}const k=e.notification.data&&e.notification.data.k,url=k?'./app/?k='+encodeURIComponent(k):'./app/';e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{for(const c of cs){if('focus'in c)return c.focus()}return self.clients.openWindow(url)}))});
