import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  bindMinimapResizeCallback,
  getMinimapTransform,
  invalidateMinimapCanvasSize,
  type DamingLakeGame,
} from '@daminghu/engine-core';
import type { useGameStore } from '../stores/gameStore';

type GameStore = ReturnType<typeof useGameStore>;

export function useMinimap(
  getGame: () => DamingLakeGame | null,
  store: GameStore,
) {
  const fullMapCanvas = ref<HTMLCanvasElement | null>(null);
  const hudMiniCanvas = ref<HTMLCanvasElement | null>(null);
  const hoveredMapLandmark = ref<{ id: string; name: string } | null>(null);
  let lastMiniDrawAt = 0;
  let lastMiniKey = '';
  let resizeRafId: number | null = null;
  let miniThrottleTimer: number | null = null;

  function redrawFullMap() {
    if (fullMapCanvas.value) {
      getGame()?.renderMinimap(
        fullMapCanvas.value,
        true,
        hoveredMapLandmark.value?.id ?? null,
      );
    }
  }

  function redrawHudMiniMap(force = false) {
    const canvas = hudMiniCanvas.value;
    if (
      !canvas ||
      store.homeOpen ||
      store.garageOpen ||
      store.divinationOpen ||
      store.magicArenaOpen
    ) {
      return;
    }
    const hud = store.hud;
    const yawQ = Math.round((hud.yaw ?? 0) * 10);
    const key = `${hud.x},${hud.z},${yawQ},${hud.visitedIds.length},${hud.targets.length}`;
    if (!force && key === lastMiniKey) return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const minIntervalMs = 155; // ~6.5Hz 节流，移动/驾车时大幅减轻主线程 2D Canvas 重绘压力
    if (!force && now - lastMiniDrawAt < minIntervalMs) {
      if (miniThrottleTimer === null && typeof window !== 'undefined') {
        miniThrottleTimer = window.setTimeout(() => {
          miniThrottleTimer = null;
          redrawHudMiniMap(false);
        }, Math.max(16, minIntervalMs - (now - lastMiniDrawAt)));
      }
      return;
    }
    if (miniThrottleTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(miniThrottleTimer);
      miniThrottleTimer = null;
    }
    lastMiniDrawAt = now;
    lastMiniKey = key;
    getGame()?.renderMinimap(canvas, false);
  }

  function redrawAllMaps(force = false) {
    redrawFullMap();
    redrawHudMiniMap(force);
  }

  function flushViewportMapResize() {
    invalidateMinimapCanvasSize(fullMapCanvas.value);
    invalidateMinimapCanvasSize(hudMiniCanvas.value);
    redrawAllMaps(true);
  }

  function handleViewportMapResize() {
    if (typeof window === 'undefined') {
      flushViewportMapResize();
      return;
    }
    if (resizeRafId !== null) window.cancelAnimationFrame(resizeRafId);
    resizeRafId = window.requestAnimationFrame(() => {
      resizeRafId = null;
      flushViewportMapResize();
    });
  }

  function resolveLandmarkAtMapEvent(
    event: MouseEvent,
  ): { id: string; name: string } | null {
    const canvas = fullMapCanvas.value;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    const { scale, toWorldX, toWorldZ } = getMinimapTransform(rect.width, rect.height);
    const worldX = toWorldX(px);
    const worldZ = toWorldZ(py);
    const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)')?.matches;
    const hitPx = isTouch ? 26 : 18;
    const maxDistance = Math.min(130, Math.max(78, hitPx / Math.max(scale, 0.05)));

    let best: { id: string; name: string } | null = null;
    let bestDistance = maxDistance;
    for (const landmark of store.landmarks) {
      const distance = Math.hypot(landmark.x - worldX, landmark.z - worldZ);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = { id: landmark.id, name: landmark.name };
      }
    }
    return best;
  }

  function handleFullMapMove(event: MouseEvent) {
    const hit = resolveLandmarkAtMapEvent(event);
    if (hit?.id !== hoveredMapLandmark.value?.id) hoveredMapLandmark.value = hit;
  }

  function handleFullMapClick(event: MouseEvent) {
    const game = getGame();
    if (!game) return;
    const hit = resolveLandmarkAtMapEvent(event);
    if (!hit) return;
    game.teleportTo(hit.id);
    store.setLastLandmark(hit.id);
    store.garageOpen = false;
  }

  watch(
    () => [
      getGame(),
      store.hud,
      store.homeOpen,
      store.garageOpen,
      store.divinationOpen,
      store.magicArenaOpen,
    ] as const,
    (_next, prev) => {
      const visibilityChanged =
        !prev ||
        prev[2] !== store.homeOpen ||
        prev[3] !== store.garageOpen ||
        prev[4] !== store.divinationOpen ||
        prev[5] !== store.magicArenaOpen;
      redrawAllMaps(visibilityChanged);
    },
    { flush: 'post' },
  );

  watch(
    () => hoveredMapLandmark.value?.id ?? null,
    redrawFullMap,
    { flush: 'post' },
  );

  watch(
    fullMapCanvas,
    (canvas, previous) => {
      if (previous) bindMinimapResizeCallback(previous, null);
      hoveredMapLandmark.value = null;
      if (canvas) {
        bindMinimapResizeCallback(canvas, redrawFullMap);
        redrawFullMap();
      }
    },
    { flush: 'post' },
  );

  watch(
    hudMiniCanvas,
    (canvas, previous) => {
      if (previous) bindMinimapResizeCallback(previous, null);
      if (canvas) {
        bindMinimapResizeCallback(canvas, () => redrawHudMiniMap(true));
        redrawHudMiniMap(true);
      }
    },
    { flush: 'post' },
  );

  onMounted(() => {
    window.addEventListener('resize', handleViewportMapResize, { passive: true });
    window.addEventListener('orientationchange', handleViewportMapResize, {
      passive: true,
    });
    redrawAllMaps(true);
    void nextTick(() => redrawAllMaps(true));
    void document.fonts?.ready?.then(() => redrawAllMaps(true));
  });

  onBeforeUnmount(() => {
    window.removeEventListener('resize', handleViewportMapResize);
    window.removeEventListener('orientationchange', handleViewportMapResize);
    if (resizeRafId !== null) window.cancelAnimationFrame(resizeRafId);
    if (miniThrottleTimer !== null) window.clearTimeout(miniThrottleTimer);
    if (fullMapCanvas.value) bindMinimapResizeCallback(fullMapCanvas.value, null);
    if (hudMiniCanvas.value) bindMinimapResizeCallback(hudMiniCanvas.value, null);
  });

  return {
    fullMapCanvas,
    hudMiniCanvas,
    hoveredMapLandmark,
    handleFullMapClick,
    handleFullMapMove,
  };
}
