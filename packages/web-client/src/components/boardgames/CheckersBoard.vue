<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import {
  CHECKERS_CORNER_META,
  CHECKERS_HOLES,
  applyCheckersMove,
  createCheckersState,
  getCheckersLegalMoves,
  pickCheckersAiMove,
  undoCheckersMove,
  type CheckersMove,
  type CheckersState,
} from '@daminghu/engine-core';

const emit = defineEmits<{
  (e: 'banter', text: string): void;
}>();

const playerCount = ref<2 | 3 | 6>(2);
const state = shallowRef<CheckersState>(createCheckersState(2));
const selectedId = ref<number | null>(null);
const pendingTargetId = ref<number | null>(null);
const aiThinking = ref(false);
let aiTimer: number | null = null;

const activeCorner = computed(() => state.value.activeCorners[state.value.turnIdx]);
const isHumanTurn = computed(() => activeCorner.value === 0 && state.value.winnerCorner === null);

const legalMap = computed(() => {
  const m = new Map<number, CheckersMove>();
  if (selectedId.value === null || aiThinking.value) return m;
  for (const mv of getCheckersLegalMoves(state.value, selectedId.value)) {
    m.set(mv.toId, mv);
  }
  return m;
});

const previewPathPoints = computed(() => {
  const mv =
    pendingTargetId.value !== null
      ? legalMap.value.get(pendingTargetId.value)
      : state.value.lastMove;
  if (!mv || mv.path.length < 2) return '';
  return mv.path
    .map((id) => {
      const h = CHECKERS_HOLES[id];
      return `${(h.px * 10 + 90).toFixed(1)},${(h.py * 10 + 90).toFixed(1)}`;
    })
    .join(' ');
});

function clearAiTimer() {
  if (aiTimer !== null) {
    window.clearTimeout(aiTimer);
    aiTimer = null;
  }
  aiThinking.value = false;
}

function stepAiTurn() {
  if (state.value.winnerCorner !== null || state.value.activeCorners[state.value.turnIdx] === 0) {
    aiThinking.value = false;
    return;
  }
  aiThinking.value = true;
  aiTimer = window.setTimeout(() => {
    aiTimer = null;
    const mv = pickCheckersAiMove(state.value);
    if (mv) {
      const next = applyCheckersMove(state.value, mv.fromId, mv.toId);
      if (next) state.value = next;
    }
    stepAiTurn();
  }, 360);
}

function commitMove(toId: number) {
  if (selectedId.value === null) return;
  const mv = legalMap.value.get(toId);
  const next = applyCheckersMove(state.value, selectedId.value, toId);
  selectedId.value = null;
  pendingTargetId.value = null;
  if (!next) return;
  state.value = next;
  if (mv && mv.path.length >= 4) emit('banter', `⭐ ${mv.path.length - 1} 连跳太丝滑啦！`);
  if (next.winnerCorner !== null) {
    emit('banter', `🏆 ${CHECKERS_CORNER_META[next.winnerCorner].name} 赢得中国跳棋！`);
  } else {
    stepAiTurn();
  }
}

function onHoleClick(id: number) {
  if (!isHumanTurn.value || aiThinking.value) return;
  const occ = state.value.occupants[id];
  if (occ === 0) {
    selectedId.value = id;
    pendingTargetId.value = null;
    return;
  }
  if (selectedId.value !== null && legalMap.value.has(id)) {
    if (pendingTargetId.value === id) {
      commitMove(id);
    } else {
      pendingTargetId.value = id;
    }
  }
}

function setMode(cnt: 2 | 3 | 6) {
  clearAiTimer();
  playerCount.value = cnt;
  selectedId.value = null;
  pendingTargetId.value = null;
  state.value = createCheckersState(cnt);
}

function handleUndo() {
  clearAiTimer();
  selectedId.value = null;
  pendingTargetId.value = null;
  state.value = undoCheckersMove(state.value, playerCount.value);
}

onBeforeUnmount(clearAiTimer);
</script>

<template>
  <div class="bg-game-layout">
    <div class="bg-board-stage">
      <svg class="checkers-svg" viewBox="0 0 180 180">
        <defs>
          <radialGradient id="ckBg" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#1e293b" />
            <stop offset="100%" stop-color="#0f172a" />
          </radialGradient>
        </defs>
        <circle cx="90" cy="90" r="87" fill="url(#ckBg)" stroke="rgba(192,132,252,0.5)" stroke-width="1.4" />
        <!-- 连跳路径发光轨迹线 -->
        <polyline
          v-if="previewPathPoints"
          :points="previewPathPoints"
          fill="none"
          stroke="#fde047"
          stroke-width="1.8"
          stroke-dasharray="3 2"
          stroke-linecap="round"
        />
        <!-- 121 孔星形棋位 -->
        <g v-for="h in CHECKERS_HOLES" :key="h.id" class="ck-hole-hit" @click="onHoleClick(h.id)">
          <!-- 放大隐形触控热区，手机端更好点 -->
          <circle :cx="h.px * 10 + 90" :cy="h.py * 10 + 90" r="5.1" fill="transparent" />
          <!-- 棋孔底槽 -->
          <circle
            :cx="h.px * 10 + 90"
            :cy="h.py * 10 + 90"
            r="3.2"
            :fill="h.corner >= 0 ? `${CHECKERS_CORNER_META[h.corner].color}26` : 'rgba(255,255,255,0.08)'"
            :stroke="
              pendingTargetId === h.id
                ? '#fde047'
                : legalMap.has(h.id)
                  ? '#4ade80'
                  : h.corner >= 0
                    ? CHECKERS_CORNER_META[h.corner].color
                    : 'rgba(148,163,184,0.35)'
            "
            :stroke-width="pendingTargetId === h.id ? 1.7 : legalMap.has(h.id) ? 1.2 : 0.6"
          />
          <!-- 玻璃弹珠棋子 -->
          <circle
            v-if="state.occupants[h.id] !== null"
            :cx="h.px * 10 + 90"
            :cy="h.py * 10 + 90"
            :r="selectedId === h.id ? 4.2 : 3.6"
            :fill="CHECKERS_CORNER_META[state.occupants[h.id]!].color"
            :stroke="selectedId === h.id ? '#ffffff' : CHECKERS_CORNER_META[state.occupants[h.id]!].stroke"
            :stroke-width="selectedId === h.id ? 1.5 : 0.7"
          />
          <!-- 可达落点绿光点 -->
          <circle
            v-else-if="legalMap.has(h.id)"
            :cx="h.px * 10 + 90"
            :cy="h.py * 10 + 90"
            :r="pendingTargetId === h.id ? 2.4 : 1.6"
            :fill="pendingTargetId === h.id ? '#fde047' : '#4ade80'"
          />
        </g>
      </svg>
    </div>

    <div class="bg-side-panel">
      <div class="bg-status-card">
        <div class="bg-turn-pill" :class="state.winnerCorner !== null ? 'win' : 'red'">
          <template v-if="state.winnerCorner !== null">
            🏆 {{ CHECKERS_CORNER_META[state.winnerCorner].name }} 获胜！
          </template>
          <template v-else-if="aiThinking">
            🤖 {{ CHECKERS_CORNER_META[activeCorner].name }} AI 弹跳中…
          </template>
          <template v-else>
            🔴 你的回合（将 10 颗红珠跳进正北绿角）
          </template>
        </div>
        <button
          v-if="pendingTargetId !== null"
          type="button"
          class="bg-confirm-drop-btn"
          @click="commitMove(pendingTargetId)"
        >
          ⭐ 确认跳跃（{{ (legalMap.get(pendingTargetId)?.path.length ?? 2) - 1 }} 步连跳）
        </button>
        <p v-else class="bg-rule-mini">先点红珠查看全部单步/连跳绿点，点目标孔预览轨迹，再点确认！</p>
      </div>

      <div class="bg-ctrl-row">
        <button type="button" class="bg-btn" :class="{ active: playerCount === 2 }" @click="setMode(2)">2人</button>
        <button type="button" class="bg-btn" :class="{ active: playerCount === 3 }" @click="setMode(3)">3人</button>
        <button type="button" class="bg-btn" :class="{ active: playerCount === 6 }" @click="setMode(6)">6人</button>
        <button type="button" class="bg-btn" :disabled="state.history.length === 0" @click="handleUndo">悔棋</button>
        <button type="button" class="bg-btn primary" @click="setMode(playerCount)">重开</button>
      </div>
    </div>
  </div>
</template>
