// Keeps the app working without internet. Saved months live in the page's own storage,
// which a new version of this file never touches.
const VERSION = 'imara-e0473af';
const FILES = [
  './', 'index.html', 'styles.css', 'app.js', 'manifest.webmanifest',
  'lib/arabic.js', 'lib/model.js', 'lib/store.js', 'lib/link.js', 'lib/receipt.js',
  'fonts/vazir-400.woff2', 'fonts/vazir-500.woff2', 'fonts/vazir-600.woff2', 'fonts/kufi-700.woff2',
  'fonts/ruqaa-400.woff2',
  'icons/icon.svg', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('imara-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // Everything opens from the saved copy at once, even with no internet. A new version
  // arrives as a whole when this file changes (new cache name), and the page offers to switch.
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const key = req.mode === 'navigate' ? 'index.html' : req;
    const hit = await cache.match(key, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && req.mode !== 'navigate') cache.put(req, res.clone());
      return res;
    } catch {
      return (await cache.match('./')) || Response.error();
    }
  })());
});
