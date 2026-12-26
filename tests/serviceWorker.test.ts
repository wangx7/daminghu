import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync('packages/web-client/public/sw.js', 'utf8');
const scope = 'https://example.test/daminghu/';
const staticCacheName = `daminghu-static:${scope}:1`;
const mediaCacheName = `daminghu-media:${scope}:v1`;

type WorkerRequest = Pick<Request, 'url' | 'method' | 'mode' | 'headers' | 'cache'>;
type WorkerEvent = {
  request?: WorkerRequest;
  respondWith?: (response: Promise<Response>) => void;
  waitUntil: (work: Promise<unknown>) => void;
};

function startWorker(extraCacheKeys: string[] = []) {
  const handlers = new Map<string, (event: WorkerEvent) => void>();
  const buckets = new Map<string, Map<string, Response>>();
  const networkRequests: string[] = [];
  const deletedCaches: string[] = [];
  const matchOptions: Array<CacheQueryOptions | undefined> = [];
  let online = true;
  let status = 200;
  let body = 'first';
  let skipWaitingCalled = false;
  const keyFor = (value: WorkerRequest | string) => (typeof value === 'string' ? value : value.url);
  const bucketFor = (name: string) => {
    let b = buckets.get(name);
    if (!b) {
      b = new Map();
      buckets.set(name, b);
    }
    return b;
  };

  runInNewContext(source, {
    URL,
    Response,
    Headers,
    self: {
      registration: { scope },
      skipWaiting: async () => {
        skipWaitingCalled = true;
      },
      clients: { claim: async () => {} },
      addEventListener: (type: string, handler: (event: WorkerEvent) => void) => handlers.set(type, handler),
    },
    caches: {
      keys: async () => [
        'another-app',
        'daminghu-static-v12',
        'daminghu-static-v14',
        `daminghu-static:${scope}:0`,
        staticCacheName,
        mediaCacheName,
        ...extraCacheKeys,
      ],
      delete: async (key: string) => {
        deletedCaches.push(key);
        buckets.delete(key);
        return true;
      },
      open: async (name: string) => {
        assert.ok(name === staticCacheName || name === mediaCacheName, `Unexpected cache bucket: ${name}`);
        const entries = bucketFor(name);
        return {
          addAll: async (urls: string[]) => {
            for (const u of urls) {
              const res = new Response(`precached:${u}`);
              Object.defineProperty(res, 'type', { value: 'basic' });
              entries.set(u, res);
            }
          },
          keys: async () => Array.from(entries.keys()),
          delete: async (key: WorkerRequest | string) => entries.delete(keyFor(key)),
          match: async (key: WorkerRequest | string, opts?: CacheQueryOptions) => {
            matchOptions.push(opts);
            return entries.get(keyFor(key))?.clone();
          },
          put: async (key: WorkerRequest | string, res: Response) => entries.set(keyFor(key), res),
        };
      },
    },
    fetch: async (request: WorkerRequest) => {
      networkRequests.push(request.url);
      if (!online) throw new TypeError('offline');
      const res = new Response(body, { status });
      Object.defineProperty(res, 'type', { value: 'basic' });
      return res;
    },
  });

  async function dispatch(type: string, path = '', opts: Partial<WorkerRequest> = {}) {
    const pending: Promise<unknown>[] = [];
    let response: Promise<Response> | undefined;
    handlers.get(type)!({
      request: {
        url: new URL(path, scope).href,
        method: 'GET',
        mode: 'same-origin',
        headers: new Headers(),
        cache: 'default',
        ...opts,
      },
      respondWith: (value) => {
        response = value;
      },
      waitUntil: (work) => pending.push(work),
    });
    await Promise.all(pending);
    return response;
  }

  return {
    dispatch,
    networkRequests,
    deletedCaches,
    matchOptions,
    staticEntries: () => bucketFor(staticCacheName),
    mediaEntries: () => bucketFor(mediaCacheName),
    wasSkipWaitingCalled: () => skipWaitingCalled,
    setBody: (value: string) => {
      body = value;
    },
    setStatus: (value: number) => {
      status = value;
    },
    goOffline: () => {
      online = false;
    },
  };
}

test('service worker reuses versioned assets, isolates media cache, and falls back on 5xx or offline', async () => {
  const worker = startWorker();
  const asset = 'assets/index-eN4_4AB0.js';
  const manifest = 'assets/survey/landmarks.json';
  const request = (path: string) => worker.dispatch('fetch', path);

  assert.equal(await (await request(asset))?.text(), 'first');
  assert.equal(await (await request(manifest))?.text(), 'first');
  assert.ok(worker.staticEntries().has(scope + asset), 'versioned JS stays in static cache');
  assert.ok(worker.mediaEntries().has(scope + manifest), 'survey manifest goes into persistent media cache');

  worker.setBody('updated');
  assert.equal(await (await request(asset))?.text(), 'first');
  assert.equal(await (await request(manifest))?.text(), 'updated');
  assert.deepEqual(worker.networkRequests, [scope + asset, scope + manifest, scope + manifest]);

  // 服务端 503 时优先返回已有缓存而不是透传错误页
  worker.setStatus(503);
  worker.setBody('bad gateway');
  assert.equal(await (await request(manifest))?.text(), 'updated');

  worker.goOffline();
  assert.equal(await (await request(manifest))?.text(), 'updated');
  assert.equal((await request('assets/uncached.js'))?.status, 503);
});

test('service worker installs core shell, shares offline shell across invite URLs with ignoreVary, and preserves media cache on activate', async () => {
  const worker = startWorker();
  const nav = { mode: 'navigate' } as const;

  await worker.dispatch('install');
  assert.equal(worker.wasSkipWaitingCalled(), true);
  assert.ok(worker.staticEntries().has(scope + 'index.html'));

  await worker.dispatch('activate');
  assert.deepEqual(worker.deletedCaches, [
    'daminghu-static-v12',
    'daminghu-static-v14',
    `daminghu-static:${scope}:0`,
  ]);
  assert.equal(await worker.dispatch('fetch', '../other/assets/index-eN4_4AB0.js'), undefined);
  assert.equal(
    await worker.dispatch('fetch', 'assets/audio.mp3', {
      headers: new Headers({ Range: 'bytes=0-255' }),
    }),
    undefined,
  );
  assert.deepEqual(worker.networkRequests, []);

  await worker.dispatch('fetch', '?room=FIRST', nav);
  assert.ok(worker.staticEntries().has(scope + 'index.html'));
  worker.matchOptions.length = 0;
  worker.goOffline();
  assert.equal(await (await worker.dispatch('fetch', '?room=SECOND', nav))?.text(), 'first');
  assert.equal(worker.matchOptions[0]?.ignoreVary, true, 'invite URL navigation must match cached index.html with ignoreVary');
});

test('service worker serves font & immutable GLB cache-first, handles 206 audio Range offline, and prunes stale media cache buckets', async () => {
  const staleMediaCache = `daminghu-media:${scope}:v0`;
  const worker = startWorker([staleMediaCache]);

  await worker.dispatch('activate');
  assert.ok(
    worker.deletedCaches.includes(staleMediaCache),
    'activate should clean up older versioned media cache buckets',
  );
  assert.equal(worker.deletedCaches.includes(mediaCacheName), false);

  // 字体与 .glb.gz 二进制模型均走 Cache-First（在线改动远端内容也不会重新发网络请求）
  const font = 'assets/LXGWWenKai-Daming.woff2';
  const model = 'assets/survey/models/chaoran.glb.gz';
  worker.setBody('v1-binary');
  assert.equal(await (await worker.dispatch('fetch', font))?.text(), 'v1-binary');
  assert.equal(await (await worker.dispatch('fetch', model))?.text(), 'v1-binary');

  worker.setBody('v2-should-not-refetch');
  assert.equal(await (await worker.dispatch('fetch', font))?.text(), 'v1-binary');
  assert.equal(await (await worker.dispatch('fetch', model))?.text(), 'v1-binary');
  assert.deepEqual(worker.networkRequests, [scope + font, scope + model]);

  // 演出音频 Range 分片返回 206 Partial Content 并缓存完整音频，离线后仍可 206 seek
  worker.setBody('0123456789abcdef');
  const audioPath = 'assets/minghushow_audio.mp3';
  const r1 = await worker.dispatch('fetch', audioPath, {
    headers: new Headers({ Range: 'bytes=0-3' }),
  });
  assert.equal(r1?.status, 206);
  assert.equal(r1?.headers.get('Content-Range'), 'bytes 0-3/16');
  assert.equal(await r1?.text(), '0123');
  assert.ok(worker.mediaEntries().has(scope + audioPath), 'full audio payload should be cached in media bucket');

  worker.goOffline();
  const r2 = await worker.dispatch('fetch', audioPath, {
    headers: new Headers({ Range: 'bytes=4-7' }),
  });
  assert.equal(r2?.status, 206);
  assert.equal(r2?.headers.get('Content-Range'), 'bytes 4-7/16');
  assert.equal(await r2?.text(), '4567');
});
