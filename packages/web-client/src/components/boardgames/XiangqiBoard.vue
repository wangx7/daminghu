<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import {
  XIANGQI_COLS,
  XIANGQI_LABELS,
  XIANGQI_ROWS,
  applyXiangqiMove,
  createXiangqiState,
  getXiangqiLegalMoves,
  pickXiangqiAiMove,
  undoXiangqiMove,
  type XiangqiMove,
  type XiangqiState,
} from '@daminghu/engine-core';

const emit = defineEmits<{
  (e: 'banter', text: string): void;
}>();

const vsAi = ref(true);
const state = shallowRef<XiangqiState>(createXiangqiState());
const selected = ref<[number, number] | null>(null);
const aiThinking = ref(false);
let aiTimer: number | null = null;

const legalMap = computed(() => {
  const m = new Map<string, XiangqiMove>();
  if (!selected.value || aiThinking.value) return m;
  for (const mv of getXiangqiLegalMoves(state.value, selected.value[0], selected.value[1])) {
    m.set(`${mv.toR},${mv.toC}`, mv);
  }
  return m;
});

function clearAiTimer() {
  if (aiTimer !== null) {
    window.clearTimeout(aiTimer);
    aiTimer = null;
  }
  aiThinking.value = false;
}

function scheduleAiIfNeeded() {
  if (!vsAi.value || state.value.winner || state.value.turn !== 'black') return;
  aiThinking.value = true;
  aiTimer = window.setTimeout(() => {
    aiTimer = null;
    const mv = pickXiangqiAiMove(state.value);
    if (mv) {
      const next = applyXiangqiMove(state.value, mv.fromR, mv.fromC, mv.toR, mv.toC);
      if (next) state.value = next;
    }
    aiThinking.value = false;
  }, 420);
}

function onCellClick(r: number, c: number) {
  if (state.value.winner || aiThinking.value) return;
  if (vsAi.value && state.value.turn !== 'red') return;

  const key = `${r},${c}`;
  if (selected.value && legalMap.value.has(key)) {
    const next = applyXiangqiMove(state.value, selected.value[0], selected.value[1], r, c);
    selected.value = null;
    if (next) {
      state.value = next;
      if (next.winner) emit('banter', `♟️ ${next.winReason}`);
      else if (next.inCheck) emit('banter', '⚔️ 将军！');
      if (!next.winner) scheduleAiIfNeeded();
    }
    return;
  }

  const p = state.value.board[r][c];
  if (p && p.side === state.value.turn) {
    selected.value = [r, c];
  } else {
    selected.value = null;
  }
}

function handleUndo() {
  clearAiTimer();
  selected.value = null;
  state.value = undoXiangqiMove(state.value, vsAi.value ? 2 : 1);
}

function handleRestart() {
  clearAiTimer();
  selected.value = null;
  state.value = createXiangqiState();
}

function toggleMode() {
  vsAi.value = !vsAi.value;
  handleRestart();
}

onBeforeUnmount(clearAiTimer);
</script>

<template>
  <div class="bg-game-layout">
    <div class="bg-board-stage">
      <div class="xq-board-wrap">
        <!-- SVG 楚河汉界传统棋盘底线 -->
        <svg class="xq-svg-lines" viewBox="0 0 90 100" preserveAspectRatio="none">
          <!-- 10 条横线 -->
          <line v-for="r in 10" :key="`h${r}`" x1="5" :y1="5 + (r - 1) * 10" x2="85" :y2="5 + (r - 1) * 10" stroke="#7c4f2b" stroke-width="0.6" />
          <!-- 左右两条通天竖线 -->
          <line x1="5" y1="5" x2="5" y2="95" stroke="#7c4f2b" stroke-width="0.7" />
          <line x1="85" y1="5" x2="85" y2="95" stroke="#7c4f2b" stroke-width="0.7" />
          <!-- 中间 7 条竖线（楚河汉界断开） -->
          <template v-for="c in 7" :key="`v${c}`">
            <line :x1="5 + c * 10" y1="5" :x2="5 + c * 10" y2="45" stroke="#7c4f2b" stroke-width="0.55" />
            <line :x1="5 + c * 10" y1="55" :x2="5 + c * 10" y2="95" stroke="#7c4f2b" stroke-width="0.55" />
          </template>
          <!-- 上下九宫斜线 -->
          <line x1="35" y1="5" x2="55" y2="25" stroke="#7c4f2b" stroke-width="0.55" />
          <line x1="55" y1="5" x2="35" y2="25" stroke="#7c4f2b" stroke-width="0.55" />
          <line x1="35" y1="75" x2="55" y2="95" stroke="#7c4f2b" stroke-width="0.55" />
          <line x1="55" y1="75" x2="35" y2="95" stroke="#7c4f2b" stroke-width="0.55" />
          <text x="25" y="51.6" text-anchor="middle" fill="#7c4f2b" font-size="4.8" font-weight="800">楚 河</text>
          <text x="65" y="51.6" text-anchor="middle" fill="#7c4f2b" font-size="4.8" font-weight="800">汉 界</text>
        </svg>

        <div class="xq-grid">
          <template v-for="r in XIANGQI_ROWS" :key="r">
            <button
              v-for="c in XIANGQI_COLS"
              :key="`${r}-${c}`"
              type="button"
              class="xq-cell"
              :class="{
                selected: selected && selected[0] === r - 1 && selected[1] === c - 1,
                legal: legalMap.has(`${r - 1},${c - 1}`),
                last:
                  state.lastMove &&
                  ((state.lastMove.fromR === r - 1 && state.lastMove.fromC === c - 1) ||
                    (state.lastMove.toR === r - 1 && state.lastMove.toC === c - 1)),
              }"
              @click="onCellClick(r - 1, c - 1)"
            >
              <span
                v-if="state.board[r - 1][c - 1]"
                class="xq-piece"
                :class="state.board[r - 1][c - 1]!.side"
              >
                {{ XIANGQI_LABELS[state.board[r - 1][c - 1]!.side][state.board[r - 1][c - 1]!.type] }}
              </span>
              <span v-if="legalMap.has(`${r - 1},${c - 1}`)" class="legal-dot" />
            </button>
          </template>
        </div>
      </div>
    </div>

    <div class="bg-side-panel">
      <div class="bg-status-card">
        <div class="bg-turn-pill" :class="state.winner ? 'win' : state.inCheck ? 'danger' : state.turn">
          <template v-if="state.winner">🏆 {{ state.winReason }}</template>
          <template v-else-if="aiThinking">🤖 黑方 AI 运筹中…</template>
          <template v-else-if="state.inCheck">⚠️ 将军！请{{ state.turn === 'red' ? '红方' : '黑方' }}应将</template>
          <template v-else>{{ state.turn === 'red' ? '🔴 红方执先行' : '⚫ 黑方回合' }}</template>
        </div>
        <p class="bg-rule-mini">点击棋子高亮所有合法走法 · 严格遵守蹩马腿/塞象眼/将帅照面</p>
      </div>
      <div class="bg-ctrl-row">
        <button type="button" class="bg-btn" @click="toggleMode">{{ vsAi ? '🤖 人机对战' : '👥 同屏双人' }}</button>
        <button type="button" class="bg-btn" :disabled="state.history.length === 0" @click="handleUndo">悔棋</button>
        <button type="button" class="bg-btn primary" @click="handleRestart">新开一局</button>
      </div>
    </div>
  </div>
</template>
