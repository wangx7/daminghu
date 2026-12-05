<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { useGameStore } from '../stores/gameStore';
import type { HudIconName } from '../utils/hudIcons';
import HudIcon from './HudIcon.vue';

const props = defineProps<{
  game: DamingLakeGame | null;
}>();

const store = useGameStore();

const titleIcon = computed<HudIconName>(() => {
  const res = store.matchResult;
  if (!res) return 'trophy';
  if (res.mode === 'ffa') return 'trophy';
  if (res.winnerTeam === 'red' || res.winnerTeam === 'blue') return 'flag';
  return 'swords';
});

const titleText = computed(() => {
  const res = store.matchResult;
  if (!res) return '';
  if (res.mode === 'ffa') return `个人混战冠军 · ${res.mvpName}`;
  if (res.winnerTeam === 'red') return '超然红队 获胜！';
  if (res.winnerTeam === 'blue') return '历下蓝队 获胜！';
  return '势均力敌 · 平局！';
});

function playAgain() {
  store.setMatchResult(null);
  props.game?.startMultiplayerMatch();
}

function closeModal() {
  store.setMatchResult(null);
}

// 一局打完自动结束：倒计时后自动返回大明湖
const AUTO_CLOSE_SECONDS = 12;
const countdown = ref(AUTO_CLOSE_SECONDS);
let timer: ReturnType<typeof setInterval> | null = null;

function stopTimer() {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
}

watch(
  () => store.matchResult,
  (res) => {
    stopTimer();
    if (!res) return;
    countdown.value = AUTO_CLOSE_SECONDS;
    timer = setInterval(() => {
      countdown.value -= 1;
      if (countdown.value <= 0) {
        stopTimer();
        closeModal();
      }
    }, 1000);
  },
  { immediate: true },
);

onBeforeUnmount(stopTimer);

const tilt = ref({ x: 8, y: 0 });
function onMove(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement;
  const r = el.getBoundingClientRect();
  const px = (e.clientX - r.left) / Math.max(1, r.width) - 0.5;
  const py = (e.clientY - r.top) / Math.max(1, r.height) - 0.5;
  tilt.value = { x: 8 - py * 14, y: px * 18 };
}
function onLeave() {
  tilt.value = { x: 8, y: 0 };
}
</script>

<template>
  <div v-if="store.matchResult" class="modal-backdrop mr3d-stage" role="dialog" aria-modal="true" @click.self="closeModal">
    <div class="mr3d-scene" @pointermove="onMove" @pointerleave="onLeave">
      <div class="mr3d-trophy" aria-hidden="true">
        <div class="mr3d-cube">
          <span class="f f1"><HudIcon name="trophy" size="xl" /></span>
          <span class="f f2"><HudIcon name="trophy" size="xl" /></span>
          <span class="f f3"><HudIcon name="trophy" size="xl" /></span>
          <span class="f f4"><HudIcon name="trophy" size="xl" /></span>
          <span class="f f5"><HudIcon name="sparkle" size="lg" /></span>
          <span class="f f6"><HudIcon name="sparkle" size="lg" /></span>
        </div>
        <div class="mr3d-ring" />
        <div class="mr3d-ring r2" />
      </div>
    <div
      class="guofeng-modal match-result-modal mr3d-card"
      :style="{ transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)` }"
    >
      <div class="modal-header">
        <h3 class="ico-inline"><HudIcon :name="titleIcon" size="md" /> {{ titleText }}</h3>
        <button class="close-btn" @click="closeModal">
          <HudIcon name="close" size="sm" />
        </button>
      </div>

      <div v-if="store.matchResult.mode === 'team'" class="result-score-banner">
        <div class="team-score red">
          <span>超然红</span>
          <strong>{{ store.matchResult.redScore }}</strong>
        </div>
        <span class="skin-pill">MVP · {{ store.matchResult.mvpName }}</span>
        <div class="team-score blue">
          <strong>{{ store.matchResult.blueScore }}</strong>
          <span>历下蓝</span>
        </div>
      </div>

      <div class="result-rank-list">
        <div
          v-for="(row, idx) in store.matchResult.rankings"
          :key="row.id"
          class="mp-member-row"
          :class="row.team"
        >
          <div class="mp-member-left">
            <span class="guide-num">#{{ idx + 1 }}</span>
            <strong>{{ row.name }}</strong>
          </div>
          <div class="mp-member-right">
            <span>淘汰 {{ row.kills }}</span>
            <span class="coord-line">倒地 {{ row.deaths }}</span>
          </div>
        </div>
      </div>

      <div class="btn-wrap" style="justify-content: flex-end; margin-top: 14px">
        <button class="guofeng-btn" @click="closeModal">返回大明湖 · {{ countdown }}s</button>
        <button v-if="store.room.isHost" class="primary-btn" @click="playAgain">再来一局</button>
      </div>
    </div>
    </div>
  </div>
</template>

<style scoped>
.mr3d-stage {
  background: radial-gradient(ellipse at 50% 38%, rgba(14, 40, 80, 0.78), rgba(2, 6, 18, 0.92) 70%);
}

.mr3d-scene {
  position: relative;
  perspective: 1100px;
  padding-top: 92px;
  max-width: min(560px, 94vw);
  width: 100%;
  transform-style: preserve-3d;
}

.mr3d-card {
  transform-style: preserve-3d;
  transition: transform 0.18s ease-out;
  background: linear-gradient(160deg, rgba(8, 16, 36, 0.94), rgba(14, 30, 58, 0.94));
  border: 1.5px solid rgba(34, 211, 238, 0.7);
  box-shadow:
    0 0 0 1px rgba(250, 204, 21, 0.25),
    0 28px 60px rgba(0, 0, 0, 0.6),
    0 0 36px rgba(34, 211, 238, 0.35);
  color: #e2e8f0;
  max-height: calc(100dvh - 130px);
  overflow-y: auto;
}

.mr3d-trophy {
  position: absolute;
  left: 50%;
  top: 0;
  width: 84px;
  height: 84px;
  margin-left: -42px;
  transform-style: preserve-3d;
  perspective: 600px;
  z-index: 2;
  pointer-events: none;
}

.mr3d-cube {
  position: absolute;
  inset: 14px;
  transform-style: preserve-3d;
  animation: mr3d-spin 6s linear infinite;
}

.mr3d-cube .f {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: #fef08a;
  background: linear-gradient(135deg, rgba(250, 204, 21, 0.4), rgba(34, 211, 238, 0.28));
  border: 1.5px solid rgba(253, 230, 138, 0.85);
  box-shadow: inset 0 0 16px rgba(250, 204, 21, 0.4);
}

.mr3d-cube .f1 { transform: translateZ(28px); }
.mr3d-cube .f2 { transform: rotateY(180deg) translateZ(28px); }
.mr3d-cube .f3 { transform: rotateY(90deg) translateZ(28px); }
.mr3d-cube .f4 { transform: rotateY(-90deg) translateZ(28px); }
.mr3d-cube .f5 { transform: rotateX(90deg) translateZ(28px); }
.mr3d-cube .f6 { transform: rotateX(-90deg) translateZ(28px); }

.mr3d-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 2px solid rgba(34, 211, 238, 0.75);
  box-shadow: 0 0 14px rgba(34, 211, 238, 0.6);
  transform: rotateX(72deg);
  animation: mr3d-ring 4s linear infinite;
}

.mr3d-ring.r2 {
  border-color: rgba(250, 204, 21, 0.75);
  box-shadow: 0 0 14px rgba(250, 204, 21, 0.5);
  transform: rotateX(72deg) rotateZ(60deg) scale(1.18);
  animation-duration: 6s;
  animation-direction: reverse;
}

@keyframes mr3d-spin {
  from { transform: rotateX(-18deg) rotateY(0deg); }
  to { transform: rotateX(-18deg) rotateY(360deg); }
}

@keyframes mr3d-ring {
  from { transform: rotateX(72deg) rotateZ(0deg); }
  to { transform: rotateX(72deg) rotateZ(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .mr3d-cube,
  .mr3d-ring {
    animation: none;
  }
}
</style>
