<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { HudIconName } from '../utils/hudIcons';
import HudIcon from './HudIcon.vue';

export interface ToolWheelItem {
  id: string;
  label: string;
  hint?: string;
  accent?: 'car' | 'heli' | 'weapon' | 'firework' | 'scene' | 'photo' | 'actions';
  icon: HudIconName;
  active?: boolean;
}

const props = defineProps<{
  items: ToolWheelItem[];
}>();

const emit = defineEmits<{
  (e: 'select', id: string): void;
  (e: 'close'): void;
}>();

const hoveredId = ref<string | null>(null);
const viewportMin = ref(
  typeof window !== 'undefined' ? Math.min(window.innerWidth, window.innerHeight) : 720,
);
let touchDragPointerId: number | null = null;
let touchDragged = false;
let touchStart = { x: 0, y: 0 };

function syncViewport() {
  if (typeof window === 'undefined') return;
  viewportMin.value = Math.min(window.innerWidth, window.innerHeight);
}

const radiusPx = computed(() => {
  const count = props.items.length;
  const base = count >= 7 ? 124 : 112;
  if (viewportMin.value < 380) return Math.round(base * 0.84);
  if (viewportMin.value < 480) return Math.round(base * 0.92);
  return base;
});

function hitTestWheelItem(clientX: number, clientY: number): string | null {
  const el = document.elementFromPoint(clientX, clientY);
  const btn = el?.closest<HTMLElement>('.tool-wheel-item[data-tool-id]');
  return btn?.dataset.toolId ?? null;
}

function onBackdropPointerDown(e: PointerEvent) {
  if (e.pointerType !== 'touch') return;
  touchDragPointerId = e.pointerId;
  touchDragged = false;
  touchStart = { x: e.clientX, y: e.clientY };
  const hit = hitTestWheelItem(e.clientX, e.clientY);
  if (hit) hoveredId.value = hit;
}

function onBackdropPointerMove(e: PointerEvent) {
  if (e.pointerId !== touchDragPointerId) return;
  if (!touchDragged && Math.hypot(e.clientX - touchStart.x, e.clientY - touchStart.y) > 10) {
    touchDragged = true;
  }
  hoveredId.value = hitTestWheelItem(e.clientX, e.clientY);
}

function onBackdropPointerUp(e: PointerEvent) {
  if (e.pointerId !== touchDragPointerId) return;
  const wasDrag = touchDragged;
  const targetId = hoveredId.value;
  touchDragPointerId = null;
  touchDragged = false;
  if (wasDrag) {
    if (targetId) emit('select', targetId);
    else emit('close');
  }
}

const positionedItems = computed(() => {
  const count = Math.max(1, props.items.length);
  const r = radiusPx.value;
  return props.items.map((item, idx) => {
    const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
    const x = Math.round(Math.cos(angle) * r);
    const y = Math.round(Math.sin(angle) * r);
    return {
      ...item,
      style: { transform: `translate3d(${x}px, ${y}px, 0)` },
    };
  });
});

const hoveredItem = computed(() => {
  if (!hoveredId.value) return null;
  return props.items.find((item) => item.id === hoveredId.value) ?? null;
});

function onKeyDown(e: KeyboardEvent) {
  if (e.code === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    emit('close');
    return;
  }
  if (e.code === 'KeyQ') {
    e.preventDefault();
  }
}

function onKeyUp(e: KeyboardEvent) {
  if (e.code !== 'KeyQ') return;
  e.preventDefault();
  if (hoveredId.value) emit('select', hoveredId.value);
  else emit('close');
}

onMounted(() => {
  syncViewport();
  window.addEventListener('resize', syncViewport, { passive: true });
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', syncViewport);
  window.removeEventListener('keydown', onKeyDown, true);
  window.removeEventListener('keyup', onKeyUp);
});
</script>

<template>
  <div
    class="tool-wheel-backdrop interactive"
    role="dialog"
    aria-label="随身工具轮盘"
    @pointerdown="onBackdropPointerDown"
    @pointermove="onBackdropPointerMove"
    @pointerup="onBackdropPointerUp"
    @pointercancel="touchDragPointerId = null; touchDragged = false"
    @click.self="emit('close')"
  >
    <div class="tool-wheel-ring">
      <div class="tool-wheel-center">
        <strong>{{ hoveredItem ? hoveredItem.label : '随身轮盘' }}</strong>
        <span>{{ hoveredItem?.hint || '点选载具或工具' }}</span>
      </div>
      <button
        v-for="item in positionedItems"
        :key="item.id"
        :data-tool-id="item.id"
        type="button"
        class="tool-wheel-item"
        :class="[
          item.accent ? `accent-${item.accent}` : '',
          { active: item.active, hovered: hoveredId === item.id },
        ]"
        :style="item.style"
        :title="item.hint ? `${item.label}：${item.hint}` : item.label"
        @pointerenter="hoveredId = item.id"
        @pointerleave="hoveredId = hoveredId === item.id ? null : hoveredId"
        @focus="hoveredId = item.id"
        @blur="hoveredId = hoveredId === item.id ? null : hoveredId"
        @click="emit('select', item.id)"
      >
        <span class="tool-wheel-ico">
          <HudIcon :name="item.icon" size="md" />
        </span>
        <span class="tool-wheel-label">{{ item.label }}</span>
      </button>
    </div>
  </div>
</template>
