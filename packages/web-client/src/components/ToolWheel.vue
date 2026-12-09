<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { HudIconName } from '../utils/hudIcons';
import HudIcon from './HudIcon.vue';

export interface ToolWheelItem {
  id: string;
  label: string;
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
const RADIUS_PX = 110;
let touchDragPointerId: number | null = null;
let touchDragged = false;
let touchStart = { x: 0, y: 0 };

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
  return props.items.map((item, idx) => {
    const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
    const x = Math.round(Math.cos(angle) * RADIUS_PX);
    const y = Math.round(Math.sin(angle) * RADIUS_PX);
    return {
      ...item,
      style: { transform: `translate3d(${x}px, ${y}px, 0)` },
    };
  });
});

const hoveredLabel = computed(() => {
  if (!hoveredId.value) return '';
  return props.items.find((item) => item.id === hoveredId.value)?.label ?? '';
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
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp);
});

onBeforeUnmount(() => {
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
      <div v-if="hoveredLabel" class="tool-wheel-center">{{ hoveredLabel }}</div>
      <button
        v-for="item in positionedItems"
        :key="item.id"
        :data-tool-id="item.id"
        type="button"
        class="tool-wheel-item"
        :class="{ active: item.active, hovered: hoveredId === item.id }"
        :style="item.style"
        @pointerenter="hoveredId = item.id"
        @pointerleave="hoveredId = hoveredId === item.id ? null : hoveredId"
        @click="emit('select', item.id)"
      >
        <HudIcon :name="item.icon" size="lg" />
        <span>{{ item.label }}</span>
      </button>
    </div>
  </div>
</template>
