const CACHE_PREFIX = `daminghu-static:${self.registration.scope}:`;
const CACHE_NAME = CACHE_PREFIX + (/* build-version */ '1');
const MEDIA_CACHE_NAME = `daminghu-media:${self.registration.scope}:v1`;
const MAX_MEDIA_ENTRIES = 80;
const BUILD_ASSETS = /* build-assets */ [];
const SCOPE_URL = new URL(self.registration.scope);
const INDEX_URL = new URL('index.html', SCOPE_URL).href;
const CORE_ASSETS = [
  ...BUILD_ASSETS,
  'index.html',
  'manifest.webmanifest',
  'assets/LXGWWenKai-Daming.woff2',
  'icons/favicon.svg',
  'icons/favicon-32.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
].map((path) => new URL(path, SCOPE_URL).href);

// Vite 的 JS、CSS 和 WASM 文件名带内容哈希。
const VERSIONED_ASSET = /^assets\/[^/]+-[\w-]{8}\.(?:js|css|wasm)$/;
// 大体积实景模型、语音与演出音频使用独立持久缓存，避免每次代码发版全量重下并限制总条数。
const MEDIA_ASSET = /^assets\/(?:survey\/|voice\/|minghushow_audio\.mp3$)/;

function offlineFallback() {
  return new Response('Offline', {
    status: 503,
    statusText: 'Service Unavailable',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

async function trimCache(cache, maxEntries) {
  if (!cache || typeof cache.keys !== 'function' || typeof cache.delete !== 'function') return;
  const keys = await cache.keys().catch(() => []);
  if (keys.length <= maxEntries) return;
  const excess = keys.length - maxEntries;
  await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key).catch(() => false)));
}

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING' && typeof self.skipWaiting === 'function') {
    self.skipWaiting();
  }
});

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => (typeof self.skipWaiting === 'function' ? self.skipWaiting() : undefined)),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                /^daminghu-static-v\d+$/.test(key) ||
                (key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME),
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('Range') || request.cache === 'no-store') return;
  const url = new URL(request.url);
  if (url.origin !== SCOPE_URL.origin || !url.pathname.startsWith(SCOPE_URL.pathname)) return;

  const path = url.pathname.slice(SCOPE_URL.pathname.length);
  const isNavigation = request.mode === 'navigate';
  if (isNavigation && path !== '' && path !== 'index.html') return;
  if (!isNavigation && !/^(assets|icons)\//.test(path) && path !== 'manifest.webmanifest') return;

  // 分享链接的查询参数不影响应用壳，始终缓存到同一个入口。
  const cacheKey = isNavigation ? INDEX_URL : request;
  const isMedia = !isNavigation && MEDIA_ASSET.test(path);
  const targetCacheName = isMedia ? MEDIA_CACHE_NAME : CACHE_NAME;
  let cacheWrite;
  const response = (async () => {
    const cache = await caches.open(targetCacheName).catch(() => null);
    // 模块和字体会带 Origin，而安装时的同源请求可能不带。对导航壳及固定公开资源均忽略 Vary。
    const lookupHref = typeof cacheKey === 'string' ? cacheKey : url.href;
    const ignoreVary = CORE_ASSETS.includes(lookupHref);
    const readCache = () => cache?.match(cacheKey, { ignoreVary }).catch(() => undefined);
    if (!isNavigation && VERSIONED_ASSET.test(path) && request.cache !== 'reload') {
      const cached = await readCache();
      if (cached) return cached;
    }
    try {
      const res = await fetch(request);
      if (res.status >= 500) {
        const cached = await readCache();
        if (cached) return cached;
      }
      if (cache && res.status === 200 && res.type === 'basic') {
        cacheWrite = cache
          .put(cacheKey, res.clone())
          .then(() => (isMedia ? trimCache(cache, MAX_MEDIA_ENTRIES) : undefined))
          .catch(() => {});
      }
      return res;
    } catch {
      return (await readCache()) ?? offlineFallback();
    }
  })();

  event.respondWith(response);
  event.waitUntil(response.then(() => cacheWrite));
});
