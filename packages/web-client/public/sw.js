const CACHE_PREFIX = `daminghu-static:${self.registration.scope}:`;
const CACHE_NAME = CACHE_PREFIX + (/* build-version */ '1');
const MEDIA_CACHE_PREFIX = `daminghu-media:${self.registration.scope}:`;
const MEDIA_CACHE_NAME = MEDIA_CACHE_PREFIX + 'v1';
const MAX_MEDIA_ENTRIES = 120;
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

// Vite 的 JS、CSS 和 WASM 文件名带内容哈希；字体资源稳定不变，同样优先命中本地缓存。
const VERSIONED_ASSET = /^(?:assets\/[^/]+-[\w-]{8}\.(?:js|css|wasm)|assets\/LXGWWenKai-Daming\.woff2)$/;
// 大体积实景模型、语音与演出音频使用独立持久缓存，避免每次代码发版全量重下并限制总条数。
const MEDIA_ASSET = /^assets\/(?:survey\/|voice\/|minghushow_audio\.mp3$)/;
// 实景清单 JSON 需保持新鲜（Network-First），二进制模型/图片/音频优先走持久缓存（Cache-First）。
const CACHE_FIRST_MEDIA = /^assets\/(?:survey\/models\/.+\.glb(?:\.gz)?$|survey\/satellite\.jpg$|voice\/.+\.(?:mp3|ogg|wav)$|minghushow_audio\.mp3$)/;
const AUDIO_MEDIA_ASSET = /^assets\/(?:voice\/.+\.(?:mp3|ogg|wav)$|minghushow_audio\.mp3$)/;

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

async function buildRangeResponse(fullResponse, rangeHeader) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return fullResponse;
  const buf = await fullResponse.arrayBuffer();
  const total = buf.byteLength;
  if (total === 0) return fullResponse;
  let start = match[1] ? Number.parseInt(match[1], 10) : 0;
  let end = match[2] ? Number.parseInt(match[2], 10) : total - 1;
  if (!match[1] && match[2]) {
    const suffix = Number.parseInt(match[2], 10);
    start = Math.max(0, total - suffix);
    end = total - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || start > end) {
    return new Response(null, {
      status: 416,
      statusText: 'Range Not Satisfiable',
      headers: { 'Content-Range': `bytes */${total}` },
    });
  }
  end = Math.min(end, total - 1);
  const sliced = buf.slice(start, end + 1);
  const headers = new Headers(fullResponse.headers);
  headers.set('Content-Range', `bytes ${start}-${end}/${total}`);
  headers.set('Content-Length', String(sliced.byteLength));
  headers.set('Accept-Ranges', 'bytes');
  return new Response(sliced, {
    status: 206,
    statusText: 'Partial Content',
    headers,
  });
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
                (key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME) ||
                (key.startsWith(MEDIA_CACHE_PREFIX) && key !== MEDIA_CACHE_NAME),
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.cache === 'no-store') return;
  const url = new URL(request.url);
  if (url.origin !== SCOPE_URL.origin || !url.pathname.startsWith(SCOPE_URL.pathname)) return;

  const path = url.pathname.slice(SCOPE_URL.pathname.length);
  const isNavigation = request.mode === 'navigate';
  if (isNavigation && path !== '' && path !== 'index.html') return;
  if (!isNavigation && !/^(assets|icons)\//.test(path) && path !== 'manifest.webmanifest') return;

  // 支持演出与语音音频的 Range 分片缓存与离线 seek；其余非托管资源的 Range 请求直接透传。
  const rangeHeader = request.headers.get('Range');
  if (rangeHeader) {
    if (!AUDIO_MEDIA_ASSET.test(path)) return;
    let rangeCacheWrite;
    const rangeResponse = (async () => {
      const cache = await caches.open(MEDIA_CACHE_NAME).catch(() => null);
      const cached = await cache?.match(url.href).catch(() => undefined);
      if (cached) return buildRangeResponse(cached, rangeHeader);
      try {
        const fullReq = typeof Request !== 'undefined' ? new Request(url.href, { method: 'GET' }) : { ...request, headers: new Headers() };
        const fullRes = await fetch(fullReq);
        if (cache && fullRes.status === 200 && fullRes.type === 'basic') {
          rangeCacheWrite = cache
            .put(url.href, fullRes.clone())
            .then(() => trimCache(cache, MAX_MEDIA_ENTRIES))
            .catch(() => {});
        }
        return fullRes.status === 200 ? buildRangeResponse(fullRes, rangeHeader) : fullRes;
      } catch {
        return offlineFallback();
      }
    })();
    event.respondWith(rangeResponse);
    event.waitUntil(rangeResponse.then(() => rangeCacheWrite));
    return;
  }

  // 分享链接的查询参数不影响应用壳，始终缓存到同一个入口。
  const cacheKey = isNavigation ? INDEX_URL : request;
  const isMedia = !isNavigation && MEDIA_ASSET.test(path);
  const targetCacheName = isMedia ? MEDIA_CACHE_NAME : CACHE_NAME;
  const cacheFirst = !isNavigation && (VERSIONED_ASSET.test(path) || CACHE_FIRST_MEDIA.test(path));
  let cacheWrite;
  const response = (async () => {
    const cache = await caches.open(targetCacheName).catch(() => null);
    // 模块和字体会带 Origin，而安装时的同源请求可能不带。对导航壳及固定公开资源均忽略 Vary。
    const lookupHref = typeof cacheKey === 'string' ? cacheKey : url.href;
    const ignoreVary = CORE_ASSETS.includes(lookupHref) || CACHE_FIRST_MEDIA.test(path);
    const readCache = () => cache?.match(cacheKey, { ignoreVary }).catch(() => undefined);
    if (cacheFirst && request.cache !== 'reload') {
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
