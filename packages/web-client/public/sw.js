const CACHE_NAME = 'daminghu-static-v13';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/LXGWWenKai-Daming.woff2',
  './icons/favicon.svg',
  './icons/favicon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

function isCacheableResponse(res) {
  return !!res && res.status === 200 && res.type === 'basic';
}

function offlineFallback() {
  return new Response('Offline', {
    status: 503,
    statusText: 'Service Unavailable',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 页面导航采用 Network-First，保证版本更新及时；离线时回退缓存
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (isCacheableResponse(res)) {
            const copy = res.clone();
            event.waitUntil(
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(request, copy))
                .catch(() => {}),
            );
          }
          return res;
        })
        .catch(() => caches.match('./index.html').then((hit) => hit || offlineFallback())),
    );
    return;
  }

  // 静态资源（JS/CSS/字体/图标）采用 Stale-While-Revalidate，跳过 206 Partial Content（如音频 Range 请求）
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((res) => {
          if (isCacheableResponse(res)) {
            const copy = res.clone();
            event.waitUntil(
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(request, copy))
                .catch(() => {}),
            );
          }
          return res;
        })
        .catch(() => cached || offlineFallback());
      return cached || networkFetch;
    }),
  );
});
