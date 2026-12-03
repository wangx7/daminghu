<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import {
  JUNGLE_COLS,
  JUNGLE_NAMES,
  JUNGLE_ROWS,
  applyJungleMove,
  createJungleState,
  getJungleDenOwner,
  getJungleLegalMoves,
  getJungleTrapOwner,
  isJungleRiver,
  pickJungleAiMove,
  undoJungleMove,
  type JungleMove,
  type JungleState,
} from '@daminghu/engine-core';

const emit = defineEmits<{
  (e: 'banter', text: string): void;
}>();

const vsAi = ref(true);
const state = shallowRef<JungleState>(createJungleState());
const selected = ref<[number, number] | null>(null);
const aiThinking = ref(false);
let aiTimer: number | null = null;

const legalMoves = computed<JungleMove[]>(() => {
  if (!selected.value || aiThinking.value) return [];
  return getJungleLegalMoves(state.value, selected.value[0], selected.value[1]);
});

const legalTargetMap = computed(() => {
  const m = new Map<string, JungleMove>();
  for (const mv of legalMoves.value) m.set(`${mv.toR},${mv.toC}`, mv);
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
  if (!vsAi.value || state.value.winner || state.value.turn !== 'blue') return;
  aiThinking.value = true;
  aiTimer = window.setTimeout(() => {
    aiTimer = null;
    const mv = pickJungleAiMove(state.value);
    if (mv) {
      const next = applyJungleMove(state.value, mv.fromR, mv.fromC, mv.toR, mv.toC);
      if (next) state.value = next;
    }
    aiThinking.value = false;
  }, 420);
}

function onCellClick(r: number, c: number) {
  if (state.value.winner || aiThinking.value) return;
  if (vsAi.value && state.value.turn !== 'red') return;

  const key = `${r},${c}`;
  if (selected.value && legalTargetMap.value.has(key)) {
    const mv = legalTargetMap.value.get(key)!;
    const next = applyJungleMove(state.value, selected.value[0], selected.value[1], r, c);
    selected.value = null;
    if (next) {
      state.value = next;
      if (mv.isJump) emit('banter', '🦁 狮虎跃河突袭！');
      else if (mv.captured?.rank === 8) emit('banter', '🐭 小鼠吃大象啦！');
      if (next.winner) emit('banter', `🏆 ${next.winReason}`);
      else scheduleAiIfNeeded();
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
  state.value = undoJungleMove(state.value, vsAi.value ? 2 : 1);
}

function handleRestart() {
  clearAiTimer();
  selected.value = null;
  state.value = createJungleState();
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
      <div class="jungle-grid">
        <template v-for="r in JUNGLE_ROWS" :key="r">
          <button
            v-for="c in JUNGLE_COLS"
            :key="`${r}-${c}`"
            type="button"
            class="jungle-cell"
            :class="{
              river: isJungleRiver(r - 1, c - 1),
              trap: getJungleTrapOwner(r - 1, c - 1) !== null,
              den: getJungleDenOwner(r - 1, c - 1) !== null,
              selected: selected && selected[0] === r - 1 && selected[1] === c - 1,
              legal: legalTargetMap.has(`${r - 1},${c - 1}`),
              jump: legalTargetMap.get(`${r - 1},${c - 1}`)?.isJump,
              last:
                state.lastMove &&
                ((state.lastMove.fromR === r - 1 && state.lastMove.fromC === c - 1) ||
                  (state.lastMove.toR === r - 1 && state.lastMove.toC === c - 1)),
            }"
            @click="onCellClick(r - 1, c - 1)"
          >
            <span v-if="getJungleDenOwner(r - 1, c - 1)" class="cell-tag">穴</span>
            <span v-else-if="getJungleTrapOwner(r - 1, c - 1)" class="cell-tag">陷</span>
            <span v-else-if="isJungleRiver(r - 1, c - 1)" class="cell-tag river-tag">河</span>

            <div
              v-if="state.board[r - 1][c - 1]"
              class="jungle-piece"
              :class="state.board[r - 1][c - 1]!.side"
            >
              <span class="jp-ico">{{ JUNGLE_NAMES[state.board[r - 1][c - 1]!.rank].icon }}</span>
              <span class="jp-txt">{{ JUNGLE_NAMES[state.board[r - 1][c - 1]!.rank].name }}</span>
            </div>
            <span v-if="legalTargetMap.has(`${r - 1},${c - 1}`)" class="legal-dot" />
          </button>
        </template>
      </div>
    </div>

    <div class="bg-side-panel">
      <div class="bg-status-card">
        <div class="bg-turn-pill" :class="state.winner ? 'win' : state.turn">
          <template v-if="state.winner">🏆 {{ state.winReason }}</template>
          <template v-else-if="aiThinking">🤖 蓝方 AI 思考中…</template>
          <template v-else>{{ state.turn === 'red' ? '🔴 红方回合（你）' : '🔵 蓝方回合' }}</template>
        </div>
        <p class="bg-rule-mini">象>狮>虎>豹>狼>狗>猫>鼠>象 · 鼠可下水 · 狮虎跳河 · 踩陷阱战力归零</p>
      </div>
      <div class="bg-ctrl-row">
        <button type="button" class="bg-btn" @click="toggleMode">{{ vsAi ? '🤖 人机对战' : '👥 同屏双人' }}</button>
        <button type="button" class="bg-btn" :disabled="state.history.length === 0" @click="handleUndo">悔棋</button>
        <button type="button" class="bg-btn primary" @click="handleRestart">重新开局</button>
      </div>
    </div>
  </div>
</template>
