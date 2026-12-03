<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import {
  GOMOKU_SIZE,
  applyGomokuMove,
  createGomokuState,
  pickGomokuAiMove,
  undoGomokuMove,
  type GomokuState,
} from '@daminghu/engine-core';

const emit = defineEmits<{
  (e: 'banter', text: string): void;
}>();

const vsAi = ref(true);
// 手机触屏默认启用「两步落点预选确认」，彻底杜绝 15×15 小屏手指粗点偏一格！
const confirmMode = ref(typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth <= 900));
const state = shallowRef<GomokuState>(createGomokuState(GOMOKU_SIZE));
const pendingPos = ref<[number, number] | null>(null);
const aiThinking = ref(false);
let aiTimer: number | null = null;

const winSet = computed(() => new Set(state.value.winLine.map(([r, c]) => `${r},${c}`)));

function clearAiTimer() {
  if (aiTimer !== null) {
    window.clearTimeout(aiTimer);
    aiTimer = null;
  }
  aiThinking.value = false;
}

function scheduleAiIfNeeded() {
  if (!vsAi.value || state.value.winner || state.value.turn !== 'white') return;
  aiThinking.value = true;
  aiTimer = window.setTimeout(() => {
    aiTimer = null;
    const mv = pickGomokuAiMove(state.value);
    if (mv) {
      const next = applyGomokuMove(state.value, mv[0], mv[1]);
      if (next) state.value = next;
    }
    aiThinking.value = false;
  }, 320);
}

function commitMove(r: number, c: number) {
  const next = applyGomokuMove(state.value, r, c);
  pendingPos.value = null;
  if (!next) return;
  state.value = next;
  if (next.winner === 'black') emit('banter', '⚫ 五子连珠！黑棋获胜！');
  else if (next.winner === 'white') emit('banter', '⚪ 五子连珠！白棋获胜！');
  else scheduleAiIfNeeded();
}

function onPointClick(r: number, c: number) {
  if (state.value.winner || aiThinking.value) return;
  if (vsAi.value && state.value.turn !== 'black') return;
  if (state.value.board[r][c] !== null) return;

  if (confirmMode.value) {
    if (pendingPos.value && pendingPos.value[0] === r && pendingPos.value[1] === c) {
      commitMove(r, c);
    } else {
      pendingPos.value = [r, c];
    }
  } else {
    commitMove(r, c);
  }
}

function confirmPending() {
  if (!pendingPos.value) return;
  commitMove(pendingPos.value[0], pendingPos.value[1]);
}

function handleUndo() {
  clearAiTimer();
  pendingPos.value = null;
  state.value = undoGomokuMove(state.value, vsAi.value ? 2 : 1);
}

function handleRestart() {
  clearAiTimer();
  pendingPos.value = null;
  state.value = createGomokuState(GOMOKU_SIZE);
}

function toggleMode() {
  vsAi.value = !vsAi.value;
  handleRestart();
}

onBeforeUnmount(clearAiTimer);

const STAR_PTS: Array<[number, number]> = [
  [3, 3], [3, 11], [7, 7], [11, 3], [11, 11],
];
</script>

<template>
  <div class="bg-game-layout">
    <div class="bg-board-stage">
      <div class="gomoku-board-wrap">
        <svg class="gomoku-svg" viewBox="0 0 150 150">
          <rect x="0" y="0" width="150" height="150" rx="4" fill="#d9b273" />
          <line v-for="i in 15" :key="`h${i}`" x1="5" :y1="5 + (i - 1) * 10" x2="145" :y2="5 + (i - 1) * 10" stroke="#6b4b24" stroke-width="0.65" />
          <line v-for="i in 15" :key="`v${i}`" :x1="5 + (i - 1) * 10" y1="5" :x2="5 + (i - 1) * 10" y2="145" stroke="#6b4b24" stroke-width="0.65" />
          <circle v-for="([sr, sc], idx) in STAR_PTS" :key="idx" :cx="5 + sc * 10" :cy="5 + sr * 10" r="1.4" fill="#5c3d1a" />
          <!-- 五连金线高亮 -->
          <line
            v-if="state.winLine.length >= 5"
            :x1="5 + state.winLine[0][1] * 10"
            :y1="5 + state.winLine[0][0] * 10"
            :x2="5 + state.winLine[state.winLine.length - 1][1] * 10"
            :y2="5 + state.winLine[state.winLine.length - 1][0] * 10"
            stroke="#fde047"
            stroke-width="2.4"
            stroke-linecap="round"
          />
        </svg>
        <div class="gomoku-grid">
          <template v-for="r in GOMOKU_SIZE" :key="r">
            <button
              v-for="c in GOMOKU_SIZE"
              :key="`${r}-${c}`"
              type="button"
              class="gomoku-cell"
              :class="{
                pending: pendingPos && pendingPos[0] === r - 1 && pendingPos[1] === c - 1,
                last: state.lastMove && state.lastMove[0] === r - 1 && state.lastMove[1] === c - 1,
                win: winSet.has(`${r - 1},${c - 1}`),
              }"
              @click="onPointClick(r - 1, c - 1)"
            >
              <span v-if="state.board[r - 1][c - 1]" class="gomoku-stone" :class="state.board[r - 1][c - 1]!" />
              <span v-else-if="pendingPos && pendingPos[0] === r - 1 && pendingPos[1] === c - 1" class="gomoku-ghost" />
            </button>
          </template>
        </div>
      </div>
    </div>

    <div class="bg-side-panel">
      <div class="bg-status-card">
        <div class="bg-turn-pill" :class="state.winner ? 'win' : state.turn">
          <template v-if="state.winner === 'black'">🏆 黑棋五连获胜！</template>
          <template v-else-if="state.winner === 'white'">🏆 白棋五连获胜！</template>
          <template v-else-if="state.winner === 'draw'">🤝 棋盘落满，平局！</template>
          <template v-else-if="aiThinking">🤖 白棋 AI 思考中…</template>
          <template v-else>{{ state.turn === 'black' ? '⚫ 黑棋回合（你）' : '⚪ 白棋回合' }}</template>
        </div>
        <button
          v-if="pendingPos"
          type="button"
          class="bg-confirm-drop-btn"
          @click="confirmPending"
        >
          ✅ 确认落子（可先点旁边微调）
        </button>
        <p v-else class="bg-rule-mini">
          {{ confirmMode ? '手机防误触已开启：先点选落点，再点同格或点确认按钮落子' : '点击任意交叉点直接落子，先连五子即胜' }}
        </p>
      </div>
      <div class="bg-ctrl-row">
        <button type="button" class="bg-btn" @click="confirmMode = !confirmMode">
          {{ confirmMode ? '🎯 防误触:开' : '⚡ 直接落子' }}
        </button>
        <button type="button" class="bg-btn" @click="toggleMode">{{ vsAi ? '🤖 人机' : '👥 双人' }}</button>
        <button type="button" class="bg-btn" :disabled="state.history.length === 0" @click="handleUndo">悔棋</button>
        <button type="button" class="bg-btn primary" @click="handleRestart">重开</button>
      </div>
    </div>
  </div>
</template>
