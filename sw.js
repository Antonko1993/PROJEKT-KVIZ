// Kvizona service worker: najprije mreža (uvijek najnovija verzija), a bez interneta spremljena kopija.
const CACHE = "kvizona-v21";
const CORE = ["./","index.html","style.css","app.js","scenes.js","categories.js","config.js","account.js","dogadjaj.html","dogadjaj.js","qr.js","privatnost.html","pitanja.json","manifest.json","icon-192.png","icon-512.png","zastave.png",
  "bg/vodotoranj.svg","bg/velebit.svg","bg/dvorac.svg","bg/bascanska.svg","bg/srebrni.svg","bg/arena.svg","bg/plitvice.svg","bg/dubrovnik.svg"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if(req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    // no-cache: uvijek provjeri ima li novija verzija (inače preglednik drži staru i do 10 minuta)
    fetch(req.mode === "navigate" ? req : new Request(req, {cache: "no-cache"})).then(res => {
      if(res.ok){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, {ignoreSearch:true}).then(r => r || caches.match("index.html")))
  );
});
