<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import {
  MJ_TILE_META,
  applyMahjongDiscard,
  applyMahjongHumanClaim,
  applyMahjongSelfKong,
  applyMahjongZimo,
  computeVisibleCounts,
  createMahjongState,
  getDiscardTingHints,
  getMahjongTingList,
  getSelfTurnActions,
  pickMahjongAiDiscard,
  type MjClaimOption,
  type MjState,
} from '@daminghu/engine-core';

const emit = defineEmits<{
  (e: 'banter', text: string): void;
}>();

const state = shallowRef<MjState>(createMahjongState());
// 手机两步防手滑出牌：点第 1 下预选放大并展示听牌提示，点第 2 下或点「打出」真正出牌！
const selectedIdx = ref<number | null>(null);
let aiTimer: number | null = null;

const myHand = computed(() => state.value.hands[0]);
const isMyTurn = computed(() => state.value.phase === 'playing' && state.value.turn === 0);
const selfActions = computed(() => getSelfTurnActions(state.value, 0));

const discardTingMap = computed(() => (isMyTurn.value ? getDiscardTingHints(state.value, 0) : new Map()));
const currentTingList = computed(() => {
  if (selectedIdx.value !== null && isMyTurn.value) {
    const t = myHand.value[selectedIdx.value];
    if (t !== undefined && discardTingMap.value.has(t)) {
      return discardTingMap.value.get(t)!;
    }
  }
  if (myHand.value.length + state.value.melds[0].length * 3 === 13) {
    return getMahjongTingList(myHand.value, state.value.melds[0], computeVisibleCounts(state.value, 0));
  }
  return [];
});

function clearAiTimer() {
  if (aiTimer !== null) {
    window.clearTimeout(aiTimer);
    aiTimer = null;
  }
}

function stepAiTurns() {
  clearAiTimer();
  if (state.value.phase !== 'playing' || state.value.turn === 0) return;
  aiTimer = window.setTimeout(() => {
    aiTimer = null;
    const seat = state.value.turn;
    const selfAct = getSelfTurnActions(state.value, seat);
    if (selfAct.canZimo) {
      const won = applyMahjongZimo(state.value, seat);
      if (won) state.value = won;
      return;
    }
    if (selfAct.anKongTiles.length > 0) {
      const k = applyMahjongSelfKong(state.value, seat, selfAct.anKongTiles[0]);
      if (k) {
        state.value = k;
        stepAiTurns();
        return;
      }
    }
    const discardTile = pickMahjongAiDiscard(state.value, seat);
    const next = applyMahjongDiscard(state.value, seat, discardTile);
    if (next) state.value = next;
    stepAiTurns();
  }, 560);
}

function onTileClick(idx: number) {
  if (!isMyTurn.value) return;
  if (selectedIdx.value === idx) {
    commitDiscard(idx);
  } else {
    selectedIdx.value = idx;
  }
}

function commitDiscard(idx: number) {
  const tile = myHand.value[idx];
  if (tile === undefined) return;
  const next = applyMahjongDiscard(state.value, 0, tile);
  selectedIdx.value = null;
  if (!next) return;
  state.value = next;
  stepAiTurns();
}

function handleZimo() {
  const next = applyMahjongZimo(state.value, 0);
  if (!next) return;
  selectedIdx.value = null;
  state.value = next;
  emit('banter', `🀄 自摸胡牌！${next.fanResult?.totalFan ?? 1}番大胜！`);
}

function handleSelfKong(tile: number) {
  const next = applyMahjongSelfKong(state.value, 0, tile);
  if (!next) return;
  selectedIdx.value = null;
  state.value = next;
  emit('banter', `🀄 杠上开花预警！`);
}

function handleClaim(opt: MjClaimOption | null) {
  const next = applyMahjongHumanClaim(state.value, opt);
  selectedIdx.value = null;
  state.value = next;
  if (opt?.kind === 'hu') emit('banter', `🀄 胡啦！${next.fanResult?.totalFan ?? 1}番！`);
  else if (opt?.kind === 'pong') emit('banter', '🀄 碰！');
  else if (opt?.kind === 'kong') emit('banter', '🀄 杠！');
  else if (opt?.kind === 'chow') emit('banter', '🀄 吃！');
  stepAiTurns();
}

function handleRestart() {
  clearAiTimer();
  selectedIdx.value = null;
  state.value = createMahjongState();
}

function claimLabel(opt: MjClaimOption): string {
  if (opt.kind === 'hu') return '胡！';
  if (opt.kind === 'kong') return '杠';
  if (opt.kind === 'pong') return '碰';
  const t1 = MJ_TILE_META[opt.tiles[0]]?.fullName ?? '';
  const t2 = MJ_TILE_META[opt.tiles[1]]?.fullName ?? '';
  return `吃(${t1}${t2})`;
}

onBeforeUnmount(clearAiTimer);
</script>

<template>
  <div class="mj-shell">
    <!-- 顶部信息栏：余牌 + 3 位 AI 牌手状态 -->
    <div class="mj-top-bar">
      <div class="mj-rival" :class="{ active: state.turn === 3 && state.phase === 'playing' }">
        <span>西·上家</span>
        <b>{{ state.hands[3].length }}张</b>
      </div>
      <div class="mj-rival" :class="{ active: state.turn === 2 && state.phase === 'playing' }">
        <span>北·对家</span>
        <b>{{ state.hands[2].length }}张</b>
      </div>
      <div class="mj-wall-pill">牌墙余 <b>{{ state.wall.length }}</b> 张</div>
      <div class="mj-rival" :class="{ active: state.turn === 1 && state.phase === 'playing' }">
        <span>东·下家</span>
        <b>{{ state.hands[1].length }}张</b>
      </div>
    </div>

    <!-- 中央牌河与动态播报 / 胡牌结算面板 -->
    <div class="mj-table-center">
      <div v-if="state.phase === 'ended'" class="mj-win-card">
        <strong>
          <template v-if="state.winType === 'draw'">🤝 荒庄流局</template>
          <template v-else-if="state.winnerSeat === 0">🏆 恭喜胡牌！({{ state.winType === 'zimo' ? '自摸' : '点炮' }})</template>
          <template v-else>🀄 {{ (state.winnerSeat ?? 0) + 1 }}号位胡牌</template>
        </strong>
        <div v-if="state.fanResult" class="mj-fan-tags">
          <span v-for="(f, i) in state.fanResult.fans" :key="i" class="mj-fan-chip">
            {{ f.name }} +{{ f.score }}番
          </span>
          <span class="mj-fan-total">合计 {{ state.fanResult.totalFan }} 番</span>
        </div>
        <button type="button" class="bg-btn primary" @click="handleRestart">再来一局</button>
      </div>

      <template v-else>
        <div class="mj-note-line">{{ state.lastActionNote }}</div>
        <div class="mj-river-grid">
          <div v-for="s in [2, 3, 1, 0]" :key="s" class="mj-river-lane">
            <span class="mj-lane-tag">{{ s === 0 ? '你' : s === 1 ? '东' : s === 2 ? '北' : '西' }}</span>
            <div class="mj-river-tiles">
              <span
                v-for="(t, i) in state.discards[s].slice(-12)"
                :key="`${s}-${i}`"
                class="mj-mini-tile"
                :class="{
                  latest:
                    state.lastDiscard &&
                    state.lastDiscard.seat === s &&
                    i === state.discards[s].slice(-12).length - 1,
                }"
                :style="{ color: MJ_TILE_META[t].color }"
              >
                {{ MJ_TILE_META[t].topText }}{{ MJ_TILE_META[t].bottomText }}
              </span>
            </div>
          </div>
        </div>
      </template>

      <!-- 超大手机防误触 吃/碰/杠/胡 悬浮操作胶囊 -->
      <div v-if="state.phase === 'claiming' && state.pendingClaims.length > 0" class="mj-claim-bar">
        <span v-if="state.lastDiscard" class="mj-claim-tile-hint">
          刚打出「{{ MJ_TILE_META[state.lastDiscard.tile].fullName }}」
        </span>
        <button
          v-for="(opt, idx) in state.pendingClaims"
          :key="idx"
          type="button"
          class="mj-claim-btn"
          :class="opt.kind"
          @click="handleClaim(opt)"
        >
          {{ claimLabel(opt) }}
        </button>
        <button type="button" class="mj-claim-btn pass" @click="handleClaim(null)">过</button>
      </div>

      <!-- 自己回合的自摸 / 暗杠 / 加杠大按钮 -->
      <div
        v-else-if="isMyTurn && (selfActions.canZimo || selfActions.anKongTiles.length || selfActions.addKongTiles.length)"
        class="mj-claim-bar"
      >
        <button v-if="selfActions.canZimo" type="button" class="mj-claim-btn hu" @click="handleZimo">
          🀄 自摸胡！
        </button>
        <button
          v-for="kt in [...selfActions.anKongTiles, ...selfActions.addKongTiles]"
          :key="kt"
          type="button"
          class="mj-claim-btn kong"
          @click="handleSelfKong(kt)"
        >
          杠 {{ MJ_TILE_META[kt].fullName }}
        </button>
      </div>
    </div>

    <!-- 听牌余张实时提示条 + 两步确认打出键 -->
    <div class="mj-helper-bar">
      <div v-if="currentTingList.length > 0" class="mj-ting-strip">
        <b>🎯 听牌：</b>
        <span v-for="item in currentTingList.slice(0, 6)" :key="item.tile" class="mj-ting-chip">
          {{ MJ_TILE_META[item.tile].fullName }}<i>余{{ item.remain }}</i>
        </span>
      </div>
      <div v-else class="mj-ting-hint">
        {{ isMyTurn ? '单击牌面放大预览，再点同张或右侧「打出」防手滑' : '等待他家行牌…' }}
      </div>

      <div class="mj-helper-actions">
        <button
          v-if="isMyTurn && selectedIdx !== null"
          type="button"
          class="bg-btn primary"
          @click="commitDiscard(selectedIdx)"
        >
          打出「{{ MJ_TILE_META[myHand[selectedIdx]]?.fullName }}」
        </button>
        <button type="button" class="bg-btn" @click="handleRestart">重开</button>
      </div>
    </div>

    <!-- 底部：己方副露区 + 高清带数字角标麻将手牌 -->
    <div class="mj-bottom-dock">
      <div v-if="state.melds[0].length > 0" class="mj-melds-row">
        <div v-for="(m, mi) in state.melds[0]" :key="mi" class="mj-meld-group">
          <span
            v-for="(t, ti) in m.tiles"
            :key="ti"
            class="mj-tile meld"
            :style="{ color: MJ_TILE_META[t].color }"
          >
            <em>{{ MJ_TILE_META[t].topText }}</em>
            <small v-if="MJ_TILE_META[t].bottomText">{{ MJ_TILE_META[t].bottomText }}</small>
          </span>
        </div>
      </div>

      <div class="mj-hand-row">
        <button
          v-for="(t, idx) in myHand"
          :key="`${idx}-${t}`"
          type="button"
          class="mj-tile hand"
          :class="{
            selected: selectedIdx === idx,
            tingable: isMyTurn && discardTingMap.has(t),
          }"
          :style="{ color: MJ_TILE_META[t].color }"
          @click="onTileClick(idx)"
        >
          <span v-if="MJ_TILE_META[t].num > 0" class="mj-num-corner">{{ MJ_TILE_META[t].num }}</span>
          <span v-if="isMyTurn && discardTingMap.has(t)" class="mj-ting-dot">听</span>
          <em>{{ MJ_TILE_META[t].topText }}</em>
          <small v-if="MJ_TILE_META[t].bottomText">{{ MJ_TILE_META[t].bottomText }}</small>
        </button>
      </div>
    </div>
  </div>
</template>
