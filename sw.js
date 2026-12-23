// sw.js — Offline support (a "service worker": a small script the browser runs between the app and the network).
//
// After your first visit everything the app needs is kept on the headset, so it opens faster and works without Wi-Fi.
//  - index.html: always asked from the network first (so updates show up right away); the saved copy is used offline.
//  - js/*.js?v=N and three.js from the CDN: their addresses change whenever they change (the ?v= number, the three@
//    version), so a saved copy is always correct and is used straight away without waiting for the network.
const CACHE = 'openstudio';
const CDN = ['cdn.jsdelivr.net'];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function fromNetworkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await Promise.race([
      fetch(req),
      new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 4000)),
    ]);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}
async function fromCacheFirst(req, url) {
  const cache = await caches.open(CACHE),
    hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    await cache.put(req, res.clone());
    // an app file with a new ?v= replaces the old copies of the same file
    if (url.origin === location.origin)
      for (const k of await cache.keys()) {
        const u = new URL(k.url);
        if (u.pathname === url.pathname && u.search !== url.search) cache.delete(k);
      }
  }
  return res;
}
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url),
    same = url.origin === location.origin;
  if (!same && !CDN.includes(url.hostname)) return; // anything else (multiplayer signalling, etc.) goes straight to the network
  if (same && (url.pathname.endsWith('/') || url.pathname.endsWith('.html'))) {
    e.respondWith(fromNetworkFirst(req));
    return;
  }
  if (!same || url.searchParams.has('v')) {
    e.respondWith(fromCacheFirst(req, url));
    return;
  }
  e.respondWith(fromNetworkFirst(req));
});
