<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import {
  applyDdzBid,
  applyDdzPlay,
  canBeatDoudizhu,
  classifyDoudizhuHand,
  createDdzState,
  findDoudizhuHints,
  pickDdzAiBid,
  pickDdzAiPlay,
  type DdzCard,
  type DdzState,
} from '@daminghu/engine-core';

const emit = defineEmits<{
  (e: 'banter', text: string): void;
}>();

const state = shallowRef<DdzState>(createDdzState());
const selectedIds = ref<Set<number>>(new Set());
const hintCursor = ref(0);
const draggingSelect = ref(false);
let dragTargetSelect = true;
const dragVisited = new Set<number>();
let aiTimer: number | null = null;

const myHand = computed(() => state.value.hands[0]);
const isMyBid = computed(() => state.value.phase === 'bidding' && state.value.bidTurn === 0);
const isMyPlay = computed(() => state.value.phase === 'playing' && state.value.turn === 0);
const prevToBeat = computed(() =>
  state.value.lastPlay && state.value.lastPlay.seat !== 0 ? state.value.lastPlay.pattern : null,
);

const selectedCards = computed<DdzCard[]>(() => myHand.value.filter((c) => selectedIds.value.has(c.id)));
const selectedPattern = computed(() => classifyDoudizhuHand(selectedCards.value));
const canPlaySelected = computed(() =>
  isMyPlay.value && !!selectedPattern.value && canBeatDoudizhu(selectedPattern.value, prevToBeat.value),
);

function clearAiTimer() {
  if (aiTimer !== null) {
    window.clearTimeout(aiTimer);
    aiTimer = null;
  }
}

function advanceAiIfNeeded() {
  clearAiTimer();
  if (state.value.phase === 'ended') return;
  if (state.value.phase === 'bidding' && state.value.bidTurn !== 0) {
    aiTimer = window.setTimeout(() => {
      aiTimer = null;
      const seat = state.value.bidTurn;
      const bid = pickDdzAiBid(state.value, seat);
      const next = applyDdzBid(state.value, seat, bid);
      if (next) state.value = next;
      advanceAiIfNeeded();
    }, 520);
  } else if (state.value.phase === 'playing' && state.value.turn !== 0) {
    aiTimer = window.setTimeout(() => {
      aiTimer = null;
      const seat = state.value.turn;
      const playIds = pickDdzAiPlay(state.value, seat);
      const next = applyDdzPlay(state.value, seat, playIds);
      if (next) state.value = next;
      advanceAiIfNeeded();
    }, 640);
  }
}

function handleBid(score: 0 | 1 | 2 | 3) {
  if (!isMyBid.value) return;
  const next = applyDdzBid(state.value, 0, score);
  if (!next) return;
  state.value = next;
  if (score === 3) emit('banter', '👑 三分抢地主！这把稳了！');
  advanceAiIfNeeded();
}

function onCardPointerDown(id: number, e: PointerEvent) {
  e.preventDefault();
  draggingSelect.value = true;
  dragVisited.clear();
  dragTargetSelect = !selectedIds.value.has(id);
  toggleCard(id, dragTargetSelect);
}

function onCardPointerEnter(id: number) {
  if (!draggingSelect.value) return;
  toggleCard(id, dragTargetSelect);
}

function onHandPointerMove(e: PointerEvent) {
  if (!draggingSelect.value) return;
  const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
  const cardEl = el?.closest?.('[data-card-id]') as HTMLElement | null;
  if (!cardEl) return;
  const cid = Number(cardEl.dataset.cardId);
  if (Number.isFinite(cid)) toggleCard(cid, dragTargetSelect);
}

function onPointerUpGlobal() {
  draggingSelect.value = false;
  dragVisited.clear();
}

function toggleCard(id: number, select: boolean) {
  if (dragVisited.has(id)) return;
  dragVisited.add(id);
  const next = new Set(selectedIds.value);
  if (select) next.add(id);
  else next.delete(id);
  selectedIds.value = next;
}

function handleHint() {
  if (!isMyPlay.value) return;
  const hints = findDoudizhuHints(myHand.value, prevToBeat.value);
  if (hints.length === 0) {
    handlePass();
    return;
  }
  const pick = hints[hintCursor.value % hints.length];
  hintCursor.value++;
  selectedIds.value = new Set(pick.map((c) => c.id));
}

function handlePlay() {
  if (!canPlaySelected.value) return;
  const ids = Array.from(selectedIds.value);
  const pat = selectedPattern.value;
  const next = applyDdzPlay(state.value, 0, ids);
  if (!next) return;
  selectedIds.value = new Set();
  hintCursor.value = 0;
  state.value = next;
  if (pat?.type === 'rocket') emit('banter', '🚀 王炸！！');
  else if (pat?.type === 'bomb') emit('banter', '💣 炸弹翻倍！');
  if (next.phase === 'ended') {
    const iWon = next.winnerRole === (next.landlord === 0 ? 'landlord' : 'farmers');
    emit('banter', iWon ? `🎉 斗地主大胜（${next.multiplier}倍）！` : '😂 下把赢回来！');
  } else {
    advanceAiIfNeeded();
  }
}

function handlePass() {
  if (!isMyPlay.value || !prevToBeat.value) return;
  const next = applyDdzPlay(state.value, 0, []);
  if (!next) return;
  selectedIds.value = new Set();
  hintCursor.value = 0;
  state.value = next;
  advanceAiIfNeeded();
}

function handleRestart() {
  clearAiTimer();
  selectedIds.value = new Set();
  hintCursor.value = 0;
  state.value = createDdzState();
  advanceAiIfNeeded();
}

onBeforeUnmount(clearAiTimer);
</script>

<template>
  <div class="ddz-shell" @pointerup="onPointerUpGlobal" @pointercancel="onPointerUpGlobal">
    <!-- 顶部：两位 AI 牌手 + 3 张底牌 + 倍率 -->
    <div class="ddz-top-bar">
      <div class="ddz-rival" :class="{ active: state.turn === 2 && state.phase === 'playing' }">
        <span>{{ state.landlord === 2 ? '👑 地主·左家' : '🌾 农民·左家' }}</span>
        <b>剩 {{ state.hands[2].length }} 张</b>
        <em v-if="state.lastTableActions[2]">{{ state.lastTableActions[2] }}</em>
      </div>

      <div class="ddz-kitty-box">
        <div class="ddz-kitty-cards">
          <span
            v-for="kc in state.kitty"
            :key="kc.id"
            class="ddz-mini-card"
            :class="{ hidden: state.phase === 'bidding', red: kc.isRed }"
          >
            {{ state.phase === 'bidding' ? '🂠' : `${kc.suit === 'joker' ? '' : kc.suit}${kc.label}` }}
          </span>
        </div>
        <span class="ddz-mult-tag">{{ state.multiplier }} 倍</span>
      </div>

      <div class="ddz-rival" :class="{ active: state.turn === 1 && state.phase === 'playing' }">
        <span>{{ state.landlord === 1 ? '👑 地主·右家' : '🌾 农民·右家' }}</span>
        <b>剩 {{ state.hands[1].length }} 张</b>
        <em v-if="state.lastTableActions[1]">{{ state.lastTableActions[1] }}</em>
      </div>
    </div>

    <!-- 中央牌桌：当前桌面出牌展示 / 结算卡片 -->
    <div class="ddz-center-desk">
      <div v-if="state.phase === 'ended'" class="ddz-result-banner">
        <strong>
          {{ state.winnerRole === (state.landlord === 0 ? 'landlord' : 'farmers') ? '🏆 恭喜获胜！' : '💪 惜败一局' }}
        </strong>
        <span>
          {{ state.winnerRole === 'landlord' ? '地主胜' : '农民胜' }}
          · 倍率 ×{{ state.multiplier }}
          <template v-if="state.bombCount"> · 炸弹×{{ state.bombCount }}</template>
          <template v-if="state.isSpring"> · 🌸春天！</template>
        </span>
        <button type="button" class="bg-btn primary" @click="handleRestart">再来一局</button>
      </div>

      <template v-else-if="state.lastPlay">
        <div class="ddz-play-label">
          {{ state.lastPlay.seat === 0 ? '你' : state.lastPlay.seat === 1 ? '右家' : '左家' }} 出牌：{{ state.lastPlay.pattern.label }}
        </div>
        <div class="ddz-played-row">
          <div
            v-for="c in state.lastPlay.pattern.cards"
            :key="c.id"
            class="ddz-card desk"
            :class="{ red: c.isRed, joker: c.suit === 'joker' }"
          >
            <span class="dc-rank">{{ c.label }}</span>
            <span v-if="c.suit !== 'joker'" class="dc-suit">{{ c.suit }}</span>
          </div>
        </div>
      </template>

      <div v-else class="ddz-wait-hint">
        <template v-if="state.phase === 'bidding'">
          {{ isMyBid ? '👑 请选择叫分抢地主（1~3分）' : '等待其他牌手叫分…' }}
        </template>
        <template v-else>
          {{ isMyPlay ? '✨ 轮到你自由首出（手指可左右划选连牌）' : '其他牌手思考出牌中…' }}
        </template>
      </div>
    </div>

    <!-- 动作大按钮条（适配手机拇指单手点击） -->
    <div class="ddz-action-row">
      <template v-if="isMyBid">
        <button type="button" class="bg-btn" @click="handleBid(0)">不叫</button>
        <button type="button" class="bg-btn" :disabled="state.bidHighest >= 1" @click="handleBid(1)">1 分</button>
        <button type="button" class="bg-btn" :disabled="state.bidHighest >= 2" @click="handleBid(2)">2 分</button>
        <button type="button" class="bg-btn primary" @click="handleBid(3)">3 分抢地主</button>
      </template>
      <template v-else-if="isMyPlay">
        <button v-if="prevToBeat" type="button" class="bg-btn" @click="handlePass">不出</button>
        <button type="button" class="bg-btn" @click="selectedIds = new Set()">重选</button>
        <button type="button" class="bg-btn" @click="handleHint">💡 提示</button>
        <button type="button" class="bg-btn primary" :disabled="!canPlaySelected" @click="handlePlay">
          出牌{{ selectedPattern ? ` · ${selectedPattern.label}` : '' }}
        </button>
      </template>
      <template v-else-if="state.phase !== 'ended'">
        <span class="ddz-role-badge">
          {{ state.landlord === 0 ? '👑 你是地主' : state.landlord >= 0 ? '🌾 你是农民' : '叫分中' }}
        </span>
        <button type="button" class="bg-btn" @click="handleRestart">重新发牌</button>
      </template>
    </div>

    <!-- 底部己方手牌（支持单指左右滑动批量划选，手机竖屏自动折行大牌面不挤！） -->
    <div
      class="ddz-hand-wrap"
      :class="{ compact: myHand.length > 14 }"
      @pointermove="onHandPointerMove"
    >
      <button
        v-for="c in myHand"
        :key="c.id"
        type="button"
        class="ddz-card hand"
        :data-card-id="c.id"
        :class="{ red: c.isRed, joker: c.suit === 'joker', selected: selectedIds.has(c.id) }"
        @pointerdown="(e) => onCardPointerDown(c.id, e)"
        @pointerenter="onCardPointerEnter(c.id)"
      >
        <span class="dc-rank">{{ c.label }}</span>
        <span v-if="c.suit !== 'joker'" class="dc-suit">{{ c.suit }}</span>
      </button>
    </div>
  </div>
</template>
