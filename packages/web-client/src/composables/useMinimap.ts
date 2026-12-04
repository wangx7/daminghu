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

  function redrawMaps() {
    const game = getGame();
    if (!game) return;
    if (minimapCanvas.value) game.renderMinimap(minimapCanvas.value, false);
    if (store.landmarksOpen && fullMapCanvas.value) {
      game.renderMinimap(
        fullMapCanvas.value,
        true,
        hoveredMapLandmark.value?.id ?? null,
      );
    }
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
    hoveredMapLandmark.value = resolveLandmarkAtMapEvent(event);
  }

  function handleFullMapClick(event: MouseEvent) {
    const game = getGame();
    if (!game) return;
    const hit = resolveLandmarkAtMapEvent(event);
    if (!hit) return;
    game.teleportTo(hit.id);
    store.landmarksOpen = false;
  }

  watch(
    () => [getGame(), store.hud] as const,
    redrawMaps,
    { flush: 'post' },
  );

  watch(
    () => hoveredMapLandmark.value?.id ?? null,
    redrawMaps,
  );

  watch(
    () => store.landmarksOpen,
    async (open) => {
      hoveredMapLandmark.value = null;
      const canvas = fullMapCanvas.value;
      if (!open) {
        if (canvas) bindMinimapResizeCallback(canvas, null);
        return;
      }
      await nextTick();
      if (!fullMapCanvas.value) return;
      bindMinimapResizeCallback(fullMapCanvas.value, redrawMaps);
      invalidateMinimapCanvasSize(fullMapCanvas.value);
      redrawMaps();
    },
    { flush: 'sync' },
  );

  onMounted(() => {
    window.addEventListener('resize', handleViewportMapResize, { passive: true });
    window.addEventListener('orientationchange', handleViewportMapResize, {
      passive: true,
    });
    if (minimapCanvas.value) {
      bindMinimapResizeCallback(minimapCanvas.value, redrawMaps);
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
