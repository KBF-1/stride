// App shell: network first. Standard-map tiles, styles, fonts and icons: cached as you view them (and via "Save this area offline").
const CACHE = 'footpath-v20', TILES = 'footpath-tiles-v1', MAX_TILES = 6000;
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'maplibre-gl.js', 'maplibre-gl.css', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-1024.png', 'config.js', 'odpt.js', 'trains.js', 'ls8h.js', 'names.js', 'names-en.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== TILES).map(k => caches.delete(k)))));
  self.clients.claim();
});
let puts = 0;
async function trim() {
  const c = await caches.open(TILES), keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await c.delete(keys[i]);
}
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.hostname === 'tiles.openfreemap.org') {
    // cache first for map data (tiles are versioned), refresh in the background
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(e.request);
      const net = fetch(e.request).then(r => { if (r.ok) { c.put(e.request, r.clone()); if (++puts % 200 === 0) trim(); } return r; });
      return hit || net;
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
