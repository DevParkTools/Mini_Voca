const PREFIX='Mini_Voca-';
const CACHE=PREFIX+'v1';
const DUE=PREFIX+'due';
const CORE=["./","css/style.css","js/app.js","js/data.js","manifest.json","img/icon192.png","img/barrel.webp","img/base.webp","img/boom.webp","img/heart.webp","img/heartoff.webp","img/hero.webp","img/nav_game.webp","img/nav_settings.webp","img/nav_stats.webp","img/nav_study.webp","img/nav_words.webp","img/pod0.webp","img/pod1.webp","img/pod2.webp","img/pod3.webp","img/pod4.webp","img/space.webp","img/star.webp","img/staroff.webp"];

self.addEventListener('install',e=>{
  e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()));
});

self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith(PREFIX)&&k!==CACHE&&k!==DUE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});

async function store(req,res){
  if(res.ok||res.type==='opaque'){
    const c=await caches.open(CACHE);
    await c.put(req,res.clone());
  }
  return res;
}

async function fresh(req){
  try{
    return await store(req,await fetch(req));
  }catch(err){
    const hit=await caches.match(req,{ignoreSearch:true});
    if(hit)return hit;
    throw err;
  }
}

async function cached(req){
  const hit=await caches.match(req);
  return hit||store(req,await fetch(req));
}

self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  const u=new URL(req.url);
  const own=u.origin===location.origin;
  if(!own&&!/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname))return;
  e.respondWith(!own||req.destination==='image'?cached(req):fresh(req));
});

self.addEventListener('message',e=>{
  const d=e.data;
  if(!d||d.type!=='due'||!Array.isArray(d.list))return;
  e.waitUntil(caches.open(DUE).then(c=>c.put('due.json',new Response(JSON.stringify(d.list)))));
});

self.addEventListener('periodicsync',e=>{
  if(e.tag!=='review')return;
  e.waitUntil((async()=>{
    const c=await caches.open(DUE);
    const r=await c.match('due.json');
    if(!r)return;
    const now=Date.now();
    const n=(await r.json()).filter(t=>t<=now).length;
    if(!n)return;
    await self.registration.showNotification('영단어 반복왕',{body:'오늘 복습할 단어가 '+n+'개 있어요',icon:'img/icon192.png',tag:'review'});
  })());
});

self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type:'window'}).then(l=>l.length?l[0].focus():self.clients.openWindow('./')));
});
