/* 432 Studio service worker — generated at build time from src/sw/sw.template.js (do not edit dist/sw.js).
 * Keeps the app itself on the device so the studio opens with no connection:
 *  - the app's files (this build's list, below) are stored when it installs;
 *  - pages: network first, then the stored copy when offline;
 *  - /assets/* (hashed, never change): stored copy first.
 * Sounds are not cached here: recorded sounds are kept in the app's own storage (IndexedDB) once fetched, and
 * “Download sounds for offline” fetches the rest. Supabase and every other site go straight to the network.
 * The newest version takes over at once; the previous version's files stay one more release, so a page that was
 * already open can still load its remaining parts offline.
 */
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const CACHE = `432-app-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keep = new Set([CACHE]);
    const prev = (await caches.keys()).filter((k) => k.startsWith('432-app-') && k !== CACHE);
    // keep the most recent previous version (by when we stored it), drop older ones
    const stamped = await Promise.all(prev.map(async (k) => [k, (await (await caches.open(k)).match('/__stamp'))?.headers.get('x-stamp') ?? '0']));
    stamped.sort((a, b) => Number(b[1]) - Number(a[1]));
    if (stamped[0]) keep.add(stamped[0][0]);
    await (await caches.open(CACHE)).put('/__stamp', new Response('', { headers: { 'x-stamp': String(Date.now()) } }));
    await Promise.all((await caches.keys()).filter((k) => k.startsWith('432-app-') && !keep.has(k)).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'version') e.ports[0]?.postMessage(VERSION); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase and others: untouched
  if (url.pathname.startsWith('/samples/')) return; // sounds live in the app's own storage
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        // a slow or captive network should not keep the studio from opening: fall back after 4 s
        const res = await Promise.race([fetch(req), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]);
        if (res.ok) (await caches.open(CACHE)).put('/index.html', res.clone());
        return res;
      } catch {
        return (await caches.match('/index.html')) ?? new Response('Offline', { status: 503, headers: { 'content-type': 'text/plain' } });
      }
    })());
    return;
  }
  e.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: url.pathname.startsWith('/assets/') });
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && (url.pathname.startsWith('/assets/') || PRECACHE.includes(url.pathname))) (await caches.open(CACHE)).put(req, res.clone());
    return res;
  })());
});
