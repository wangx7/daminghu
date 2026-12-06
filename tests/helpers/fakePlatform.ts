import type { PlatformAdapter } from '../../packages/engine-core/src/platformAdapter.ts';

export function createFakePlatform(startMs = 10000): { platform: PlatformAdapter; advanceMs: (ms: number) => void } {
  let nowMs = startMs;
  const platform: PlatformAdapter = {
    now: () => nowMs,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    getDevicePixelRatio: () => 1,
    isMobileViewport: () => false,
    isHidden: () => false,
    onVisibilityChange: () => () => {},
    createAudioContext: () => null,
    createAudioElement: () => null,
    createCanvasOrNull: () => null,
    getViewportSize: () => ({ width: 1280, height: 720 }),
    isCoarsePointer: () => false,
    addWindowEventListener: () => () => {},
    isPointerLocked: () => false,
    requestPointerLock: () => {},
    exitPointerLock: () => {},
    createCanvas: () => {
      throw new Error('not needed in headless test');
    },
  };
  return {
    platform,
    advanceMs: (ms: number) => {
      nowMs += ms;
    },
  };
}
