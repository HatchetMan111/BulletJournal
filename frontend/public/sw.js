/* BulletJournal Life-OS – schlanker Service Worker für PWA-Offline-Shell.
   API-Aufrufe und Login werden nie gecacht (immer live). */
const CACHE = 'bj-shell-v3';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/login' || url.pathname === '/logout') return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res.ok && !res.redirected) {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put('/index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(cached => {
      if (cached) return cached;
      return fetch(req).then(res => {
        const ct = res.headers.get('content-type') || '';
        const isAsset = url.pathname.startsWith('/assets/') && /javascript|css/.test(ct);
        const isImage = /\.(png|svg|ico)$/.test(url.pathname) && /image\//.test(ct);
        const cacheable = res.ok && !res.redirected &&
          (isAsset || isImage || (url.pathname === '/manifest.json' && ct.includes('json')));
        if (cacheable) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
