<script setup lang="ts">
import { computed } from 'vue';
import type { MoonPhaseKey } from '@daminghu/shared';

const props = withDefaults(
  defineProps<{
    phase?: MoonPhaseKey | null;
    size?: number;
  }>(),
  {
    phase: 'full',
    size: 18,
  },
);

const effectivePhase = computed<MoonPhaseKey>(() => props.phase ?? 'full');

/**
 * 几何精确渲染 8 相月盈亏（北半球视角：上弦右亮、下弦左亮），
 * 半径 r = 8，圆心 (12, 12)。
 */
const litPath = computed<string | null>(() => {
  switch (effectivePhase.value) {
    case 'new':
      return null;
    case 'waxing_crescent':
      // 右半圆外弧 + 右凸内椭圆弧（rx=4.2）
      return 'M 12 4 A 8 8 0 0 1 12 20 A 4.2 8 0 0 0 12 4 Z';
    case 'first_quarter':
      // 右半圆
      return 'M 12 4 A 8 8 0 0 1 12 20 L 12 4 Z';
    case 'waxing_gibbous':
      // 右半圆外弧 + 左凸椭圆弧（rx=4.2）
      return 'M 12 4 A 8 8 0 0 1 12 20 A 4.2 8 0 0 1 12 4 Z';
    case 'full':
      return 'M 12 4 A 8 8 0 1 1 11.99 4 Z';
    case 'waning_gibbous':
      // 左半圆外弧 + 右凸椭圆弧
      return 'M 12 4 A 8 8 0 0 0 12 20 A 4.2 8 0 0 0 12 4 Z';
    case 'last_quarter':
      // 左半圆
      return 'M 12 4 A 8 8 0 0 0 12 20 L 12 4 Z';
    case 'waning_crescent':
      // 左半圆外弧 + 左凸内椭圆弧
      return 'M 12 4 A 8 8 0 0 0 12 20 A 4.2 8 0 0 1 12 4 Z';
    default:
      return null;
  }
});
</script>

<template>
  <svg
    class="moon-phase-svg"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <!-- 暗面月轮基底与细金外环 -->
    <circle
      cx="12"
      cy="12"
      r="8.2"
      fill="rgba(7, 15, 30, 0.72)"
      stroke="currentColor"
      stroke-width="1.35"
      stroke-opacity="0.65"
    />
    <!-- 亮面月华 -->
    <path v-if="litPath" :d="litPath" fill="currentColor" fill-opacity="0.92" />
    <!-- 新月星河点缀两颗极简星芒 -->
    <template v-if="effectivePhase === 'new'">
      <circle cx="9.2" cy="9.4" r="0.9" fill="currentColor" fill-opacity="0.85" />
      <circle cx="15.1" cy="13.8" r="0.7" fill="currentColor" fill-opacity="0.7" />
    </template>
  </svg>
</template>

<style scoped>
.moon-phase-svg {
  display: inline-block;
  flex-shrink: 0;
  vertical-align: middle;
}
</style>
