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
    @click.self="emit('close')"
  >
    <div class="tool-wheel-ring">
      <div v-if="hoveredLabel" class="tool-wheel-center">{{ hoveredLabel }}</div>
      <button
        v-for="item in positionedItems"
        :key="item.id"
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
