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
  const minimapCanvas = ref<HTMLCanvasElement | null>(null);
  const fullMapCanvas = ref<HTMLCanvasElement | null>(null);
  const hoveredMapLandmark = ref<{ id: string; name: string } | null>(null);

  function redrawMinimap() {
    if (minimapCanvas.value) getGame()?.renderMinimap(minimapCanvas.value, false);
  }

  function redrawFullMap() {
    if (fullMapCanvas.value) {
      getGame()?.renderMinimap(
        fullMapCanvas.value,
        true,
        hoveredMapLandmark.value?.id ?? null,
      );
    }
  }

  function redrawMaps() {
    redrawMinimap();
    redrawFullMap();
  }

  function handleViewportMapResize() {
    invalidateMinimapCanvasSize(minimapCanvas.value);
    invalidateMinimapCanvasSize(fullMapCanvas.value);
    redrawMaps();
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
    const maxDistance = Math.min(115, Math.max(72, 18 / Math.max(scale, 0.05)));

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
    () => [getGame(), store.hud] as const,
    redrawMaps,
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

  onMounted(() => {
    window.addEventListener('resize', handleViewportMapResize, { passive: true });
    window.addEventListener('orientationchange', handleViewportMapResize, {
      passive: true,
    });
    if (minimapCanvas.value) {
      bindMinimapResizeCallback(minimapCanvas.value, redrawMinimap);
    }
    redrawMaps();
    void nextTick(redrawMaps);
    void document.fonts?.ready?.then(redrawMaps);
  });

  onBeforeUnmount(() => {
    window.removeEventListener('resize', handleViewportMapResize);
    window.removeEventListener('orientationchange', handleViewportMapResize);
    if (minimapCanvas.value) bindMinimapResizeCallback(minimapCanvas.value, null);
    if (fullMapCanvas.value) bindMinimapResizeCallback(fullMapCanvas.value, null);
  });

  return {
    fullMapCanvas,
    hoveredMapLandmark,
    minimapCanvas,
    handleFullMapClick,
    handleFullMapMove,
  };
}
