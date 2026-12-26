<script setup lang="ts">
import { computed } from 'vue';
import { WEAPON_MAP, type PerfStats } from '@daminghu/shared';
import { useGameStore } from '../../stores/gameStore';
import HudIcon from '../HudIcon.vue';

const props = defineProps<{
  firstPersonMode: boolean;
  isDrivingCar: boolean;
  isFlyingHeli: boolean;
  isDev: boolean;
  perfVisible: boolean;
  perfStats: PerfStats | null;
}>();

const store = useGameStore();
const CH_RING_C = Number((2 * Math.PI * 18).toFixed(2));

const equippedWeapon = computed(() => (store.hud.weaponId ? WEAPON_MAP[store.hud.weaponId] : null));

const showHeliAvionics = computed(
  () =>
    props.firstPersonMode &&
    props.isFlyingHeli &&
    !store.hud.directorActive &&
    !equippedWeapon.value,
);

const compassCardinal = computed(() => {
  const deg = store.hud.headingDeg ?? 0;
  const dirs = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
  return dirs[Math.round(deg / 45) % 8];
});

const heliHorizonStyle = computed(() => {
  const pitchPx = Math.max(-24, Math.min(24, (store.hud.heliPitchDeg ?? 0) * 1.1));
  const rollDeg = Math.max(-22, Math.min(22, -(store.hud.heliRollDeg ?? 0) * 0.75));
  return {
    transform: `translate3d(0, ${pitchPx.toFixed(1)}px, 0) rotate(${rollDeg.toFixed(1)}deg)`,
  };
});

const heliReadyToLand = computed(
  () => props.isFlyingHeli && (store.hud.heliAgl ?? 99) < 8 && store.hud.speedKmh < 30,
);

const showCrosshair = computed(
  () =>
    !!equippedWeapon.value &&
    !store.homeOpen &&
    !store.garageOpen &&
    !store.divinationOpen &&
    !store.magicArenaOpen &&
    !store.chatOpen &&
    !store.activeQuiz &&
    !store.postcard &&
    !store.matchResult &&
    !store.hud.directorActive,
);
</script>

<template>
  <!-- 受击红边闪屏提示 -->
  <div v-if="store.playerHurtFlash" class="hurt-vignette" />

  <!-- 第一视角直升机轻量化航电 HUD（顶部罗盘 + 中央人工地平线） -->
  <div v-if="showHeliAvionics" class="fp-heli-avionics" aria-hidden="true">
    <div class="fp-compass-pill">
      <HudIcon name="compass" size="xs" />
      <span class="fp-compass-dir">{{ compassCardinal }}</span>
      <span class="fp-compass-deg">{{ String(store.hud.headingDeg ?? 0).padStart(3, '0') }}°</span>
      <span class="fp-compass-sep">·</span>
      <span class="fp-compass-agl" :class="{ land: heliReadyToLand }">
        AGL {{ store.hud.heliAgl ?? store.hud.altitude }}m
      </span>
    </div>
    <div class="fp-horizon-frame">
      <div class="fp-horizon-line" :style="heliHorizonStyle">
        <span class="fp-h-wing left" />
        <span class="fp-h-dot" />
        <span class="fp-h-wing right" />
      </div>
      <span class="fp-center-caret" />
    </div>
  </div>

  <!-- 第一视角跑车倒车提示 -->
  <div
    v-if="firstPersonMode && isDrivingCar && store.hud.carGear === 'R' && !store.hud.directorActive"
    class="fp-reverse-pill"
    aria-hidden="true"
  >
    倒车中<span class="fp-reverse-hotkey"> · 按住 Q 快速后视</span>
  </div>

  <!-- 屏幕中央动态准星 + 实时锁敌距离/血条 + 命中叉 + 伤害飘字 -->
  <div
    v-if="showCrosshair && equippedWeapon"
    class="aim-crosshair"
    :class="[
      equippedWeapon.id,
      {
        bloom: store.hud.weaponCooldownRatio > 0.15,
        locked: !!store.hud.aimTarget,
        'locked-enemy': store.hud.aimTarget?.kind === 'enemy',
        'locked-wildlife': store.hud.aimTarget?.kind === 'wildlife',
      },
    ]"
  >
    <span class="ch-tick ch-t" />
    <span class="ch-tick ch-b" />
    <span class="ch-tick ch-l" />
    <span class="ch-tick ch-r" />
    <span class="ch-dot" />
    <span v-if="equippedWeapon.id === 'lotus_mortar'" class="ch-arc" />
    <span v-if="store.hud.aimTarget" class="ch-lock-ring" />
    <svg v-if="store.hud.weaponCooldownRatio > 0.02" class="ch-cd-ring" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="18" class="ch-cd-track" />
      <circle
        cx="20"
        cy="20"
        r="18"
        class="ch-cd-fill"
        :stroke-dasharray="CH_RING_C"
        :stroke-dashoffset="(CH_RING_C * (1 - store.hud.weaponCooldownRatio)).toFixed(2)"
      />
    </svg>

    <div v-if="store.hud.aimTarget" class="aim-target-tag" :class="store.hud.aimTarget.kind">
      <span class="aim-target-name">{{ store.hud.aimTarget.name }} · {{ store.hud.aimTarget.distance }}m</span>
      <div v-if="store.hud.aimTarget.hpRatio !== undefined" class="aim-target-hp">
        <i :style="{ width: `${Math.round(Math.max(0, Math.min(1, store.hud.aimTarget.hpRatio)) * 100)}%` }" />
      </div>
    </div>

    <div
      v-if="store.hitFeedback"
      :key="store.hitFeedback.id"
      class="hit-marker"
      :class="{ kill: store.hitFeedback.eliminated }"
    >
      <i class="hm-a" />
      <i class="hm-b" />
      <span class="hit-dmg">
        {{ store.hitFeedback.kind === 'wildlife' ? '+1' : `-${store.hitFeedback.damage}` }}
      </span>
    </div>
  </div>

  <!-- 仅开发模式显示的帧率监测条 -->
  <div v-if="isDev && perfVisible && perfStats" class="perf-hud">
    <span>FPS {{ perfStats.fps }} ({{ perfStats.frameMs }}ms · P95 {{ perfStats.p95Ms }}ms)</span>
    <span>DC {{ perfStats.calls }} · Tris {{ (perfStats.triangles / 1000).toFixed(0) }}k · Trees {{ perfStats.visibleTrees }}</span>
    <span>Quality {{ perfStats.quality.toUpperCase() }} · Bloom {{ perfStats.bloomActive ? 'ON' : 'OFF' }}{{ perfStats.jsHeapMB !== null ? ` · Heap ${perfStats.jsHeapMB}MB` : '' }}</span>
  </div>
</template>

<style scoped>
.perf-hud {
  position: fixed;
  top: 96px;
  left: max(12px, env(safe-area-inset-left));
  z-index: 40;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 10px;
  border-radius: 8px;
  background: rgba(7, 15, 28, 0.88);
  border: 1px solid rgba(240, 204, 128, 0.42);
  color: #7dd3fc;
  font: 600 11px/1.35 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  pointer-events: none;
}
</style>
