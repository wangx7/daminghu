<script setup lang="ts">
import { computed, ref } from 'vue';
import { TIME_PERIOD_ORDER, type MoonPhaseKey, type TimePeriodKey } from '@daminghu/shared';
import { TIME_SHORT_LABELS } from '../composables/useSceneControls';
import HudIcon from './HudIcon.vue';
import MoonPhaseIcon from './MoonPhaseIcon.vue';

const props = withDefaults(
  defineProps<{
    modelValue: TimePeriodKey;
    moonPhase?: MoonPhaseKey;
    compact?: boolean;
    theme?: 'dark' | 'voxel';
  }>(),
  {
    moonPhase: 'full',
    compact: false,
    theme: 'dark',
  },
);

const emit = defineEmits<{
  (e: 'select', period: TimePeriodKey): void;
}>();

const railRef = ref<HTMLElement | null>(null);
const dragging = ref(false);

const activeIndex = computed(() => Math.max(0, TIME_PERIOD_ORDER.indexOf(props.modelValue)));
const isNightStop = computed(
  () => props.modelValue === 'evening' || props.modelValue === 'midnight',
);

const orbLeftPercent = computed(() => {
  const count = TIME_PERIOD_ORDER.length;
  return ((activeIndex.value + 0.5) / count) * 100;
});

function pickPeriodFromClientX(clientX: number) {
  const el = railRef.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0) return;
  const ratio = Math.max(0, Math.min(0.9999, (clientX - rect.left) / rect.width));
  const idx = Math.floor(ratio * TIME_PERIOD_ORDER.length);
  const period = TIME_PERIOD_ORDER[idx];
  if (period && period !== props.modelValue) {
    emit('select', period);
  }
}

function handlePointerDown(e: PointerEvent) {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  dragging.value = true;
  try {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  } catch {
    // 忽略指针捕获失败
  }
  pickPeriodFromClientX(e.clientX);
}

function handlePointerMove(e: PointerEvent) {
  if (!dragging.value) return;
  pickPeriodFromClientX(e.clientX);
}

function handlePointerEnd(e: PointerEvent) {
  if (!dragging.value) return;
  dragging.value = false;
  try {
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
  } catch {
    // 忽略释放失败
  }
}

function handleKeyDown(e: KeyboardEvent) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
  e.preventDefault();
  const maxIdx = TIME_PERIOD_ORDER.length - 1;
  let nextIdx = activeIndex.value;
  if (e.key === 'ArrowLeft') nextIdx = Math.max(0, nextIdx - 1);
  else if (e.key === 'ArrowRight') nextIdx = Math.min(maxIdx, nextIdx + 1);
  else if (e.key === 'Home') nextIdx = 0;
  else if (e.key === 'End') nextIdx = maxIdx;
  const nextPeriod = TIME_PERIOD_ORDER[nextIdx];
  if (nextPeriod && nextPeriod !== props.modelValue) {
    emit('select', nextPeriod);
  }
}
</script>

<template>
  <div class="sky-thread-root" :class="{ compact, dragging, 'theme-voxel': theme === 'voxel' }">
    <div
      ref="railRef"
      class="sky-thread-hit"
      role="slider"
      aria-label="时辰天轨"
      :aria-valuemin="0"
      :aria-valuemax="TIME_PERIOD_ORDER.length - 1"
      :aria-valuenow="activeIndex"
      :aria-valuetext="TIME_SHORT_LABELS[modelValue]"
      tabindex="0"
      @keydown="handleKeyDown"
      @pointerdown="handlePointerDown"
      @pointermove="handlePointerMove"
      @pointerup="handlePointerEnd"
      @pointercancel="handlePointerEnd"
      @lostpointercapture="handlePointerEnd"
    >
      <div class="sky-thread-line" aria-hidden="true" />
      <div class="sky-thread-nodes" aria-hidden="true">
        <span
          v-for="(tp, idx) in TIME_PERIOD_ORDER"
          :key="tp"
          class="sky-node"
          :class="{ active: idx === activeIndex }"
        />
      </div>
      <div
        class="sky-pearl"
        :class="{ night: isNightStop }"
        :style="{ left: `${orbLeftPercent}%` }"
        aria-hidden="true"
      >
        <MoonPhaseIcon v-if="isNightStop" :phase="moonPhase" :size="compact ? 13 : 15" />
        <HudIcon v-else name="sun" :size="compact ? 'xs' : 'sm'" />
      </div>
    </div>

    <div class="sky-thread-labels">
      <button
        v-for="tp in TIME_PERIOD_ORDER"
        :key="tp"
        type="button"
        class="sky-stop-btn"
        :class="{ active: tp === modelValue }"
        @click="emit('select', tp)"
      >
        {{ TIME_SHORT_LABELS[tp] }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.sky-thread-root {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.sky-thread-hit {
  position: relative;
  height: 24px;
  display: flex;
  align-items: center;
  cursor: grab;
  touch-action: none;
}

.sky-thread-hit:focus-visible {
  outline: 2px solid var(--gold-bright, #f4c44e);
  outline-offset: 2px;
  border-radius: 6px;
}

.sky-thread-root.compact .sky-thread-hit {
  height: 20px;
}

.sky-thread-root.dragging .sky-thread-hit {
  cursor: grabbing;
}

.sky-thread-line {
  width: 100%;
  height: 2.5px;
  border-radius: 999px;
  background: linear-gradient(
    90deg,
    rgba(244, 152, 108, 0.85) 0%,
    rgba(125, 206, 245, 0.85) 26%,
    rgba(96, 178, 250, 0.9) 46%,
    rgba(245, 140, 74, 0.9) 66%,
    rgba(240, 202, 120, 0.72) 84%,
    rgba(148, 179, 242, 0.55) 100%
  );
  box-shadow: 0 0 10px rgba(240, 202, 120, 0.28);
}

.sky-thread-nodes {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  align-items: center;
  justify-items: center;
  pointer-events: none;
}

.sky-node {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: rgba(255, 248, 232, 0.75);
  box-shadow: 0 0 6px rgba(255, 240, 195, 0.5);
  transition: opacity 0.16s ease;
}

.sky-node.active {
  opacity: 0;
}

.sky-pearl {
  position: absolute;
  top: 50%;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  transform: translate(-50%, -50%);
  display: grid;
  place-items: center;
  background: radial-gradient(circle at 34% 30%, #fff9df, #f0bc52 68%, #b77218);
  border: 1.5px solid #fff5d6;
  color: #291602;
  box-shadow:
    0 0 14px rgba(255, 214, 107, 0.85),
    0 2px 6px rgba(0, 0, 0, 0.5);
  pointer-events: none;
  transition: left 0.22s cubic-bezier(0.22, 1, 0.36, 1), background 0.2s ease, box-shadow 0.2s ease;
}

.sky-thread-root.compact .sky-pearl {
  width: 20px;
  height: 20px;
}

.sky-pearl.night {
  background: radial-gradient(circle at 35% 30%, #1d3563, #0b1832 78%);
  border-color: var(--gold-bright, #f4c44e);
  color: var(--gold-bright, #f4c44e);
  box-shadow:
    0 0 12px rgba(240, 202, 120, 0.55),
    0 2px 6px rgba(0, 0, 0, 0.6);
}

.sky-thread-labels {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 2px;
}

.sky-stop-btn {
  padding: 1px 0;
  border: none;
  background: transparent;
  color: rgba(235, 240, 250, 0.7);
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  text-align: center;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.85);
  cursor: pointer;
  white-space: nowrap;
  transition: color 0.14s ease, transform 0.12s ease;
}

.sky-thread-root.compact .sky-stop-btn {
  font-size: 10px;
}

.sky-stop-btn:hover {
  color: #fff;
}

.sky-stop-btn.active {
  color: var(--gold-bright, #f4c44e);
  font-weight: 800;
  text-shadow:
    0 0 8px rgba(240, 202, 120, 0.65),
    0 1px 4px rgba(0, 0, 0, 0.9);
}

/* ===== 体素积木亮色主题（用于全屏大厅设置页） ===== */
.sky-thread-root.theme-voxel {
  gap: 6px;
}

.sky-thread-root.theme-voxel .sky-thread-hit {
  height: 30px;
}

.sky-thread-root.theme-voxel .sky-thread-line {
  height: 9px;
  border-radius: 5px;
  border: 2px solid #1e293b;
  background: linear-gradient(
    90deg,
    #ff9f68 0%,
    #63d2ff 26%,
    #369cf5 46%,
    #ff844b 66%,
    #845ef7 84%,
    #334155 100%
  );
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.35), 0 2px 0 #1e293b;
}

.sky-thread-root.theme-voxel .sky-node {
  width: 7px;
  height: 7px;
  border-radius: 2px;
  background: #fffdf7;
  border: 1.5px solid #1e293b;
  box-shadow: none;
}

.sky-thread-root.theme-voxel .sky-pearl {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  background: #ffe047;
  border: 2px solid #1e293b;
  color: #1e293b;
  box-shadow: inset 0 2px 0 #fff5a8, inset 0 -2px 0 #d4a800, 0 3px 0 #1e293b;
}

.sky-thread-root.theme-voxel .sky-pearl.night {
  background: #334155;
  border-color: #1e293b;
  color: #ffe047;
  box-shadow: inset 0 2px 0 #64748b, inset 0 -2px 0 #0f172a, 0 3px 0 #1e293b;
}

.sky-thread-root.theme-voxel .sky-thread-labels {
  gap: 4px;
}

.sky-thread-root.theme-voxel .sky-stop-btn {
  padding: 3px 2px;
  border-radius: 5px;
  border: 1.5px solid transparent;
  color: #475569;
  font-size: 11.5px;
  font-weight: 800;
  text-shadow: none;
}

.sky-thread-root.theme-voxel .sky-stop-btn:hover {
  color: #1e293b;
  background: rgba(30, 41, 59, 0.06);
}

.sky-thread-root.theme-voxel .sky-stop-btn.active {
  color: #ffe047;
  background: #1e293b;
  border-color: #1e293b;
  font-weight: 900;
  text-shadow: none;
  box-shadow: 0 2px 0 rgba(30, 41, 59, 0.22);
}
</style>
