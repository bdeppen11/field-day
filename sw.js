// kwero service worker: lets kwero open from the home screen and shows a friendly page when there's no connection.
// Only page loads are handled (network first, the offline page as a fallback); code and data always come fresh from the network,
// so updates arrive right away and nothing from iNaturalist or Supabase is stored here.
const CACHE = "kwero-offline-v1";
const KEEP = ["/offline.html", "/favicon.svg", "/icon-192.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(KEEP)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => caches.match("/offline.html")));
});
