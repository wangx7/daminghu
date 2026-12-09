import type { ChunkWorld } from './legacy/world.js';

type Terrain = ReturnType<typeof ChunkWorld.generateTerrain>;

// 不支持 Worker、脚本加载失败或等待过久时，调用方按原路径同步构建。
export function prepareTerrain(season: string, signal?: AbortSignal): Promise<Terrain | undefined> {
  return new Promise((resolve) => {
    if (signal?.aborted || typeof Worker === 'undefined') return resolve(undefined);
    let worker: Worker | undefined;
    const fallback = () => finish(undefined);
    const timer = setTimeout(fallback, 3000);
    function finish(data: Terrain | undefined) {
      clearTimeout(timer);
      signal?.removeEventListener('abort', fallback);
      worker?.terminate();
      resolve(data);
    }
    try {
      worker = new Worker(new URL('./legacy/terrain.worker.js', import.meta.url), { type: 'module' });
      signal?.addEventListener('abort', fallback, { once: true });
      worker.onerror = (event) => {
        event.preventDefault();
        fallback();
      };
      worker.onmessageerror = fallback;
      worker.onmessage = (event: MessageEvent<Terrain>) => finish(event.data);
      worker.postMessage(season);
    } catch {
      fallback();
    }
  });
}
