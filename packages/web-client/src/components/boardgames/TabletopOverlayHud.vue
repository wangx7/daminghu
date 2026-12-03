<script setup lang="ts">
import { computed, ref } from 'vue';
import { BOARD_GAME_CATALOG, BOARD_GAME_MAP, type BoardGameKind } from '@daminghu/shared';
import { MJ_TILE_META, type DamingLakeGame, type TabletopHudSnapshot } from '@daminghu/engine-core';
import '../../styles/boardgames.css';

const props = defineProps<{
  game: DamingLakeGame | null;
  hud: TabletopHudSnapshot | null;
  playerName: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const banterDraft = ref('');
const banterOpen = ref(false);

// 斗地主底部手牌单指横划多选状态
const draggingCards = ref(false);
let dragSelectTarget = true;
const dragVisited = new Set<number>();

const snap = computed<TabletopHudSnapshot>(() =>
  props.hud ?? {
    stage: 'cube',
    selectedCubeGame: 'jungle',
    activeGame: null,
    cameraMode: 'scenic',
    turnText: '✨ 旋转星核魔方 · 选定后全岛流光变身',
    turnTone: 'normal',
    ruleHint: '直接点击桌上 3D 魔方晶面或下方快捷图标开局',
    canUndo: false,
  },
);

const selectedMeta = computed(() => BOARD_GAME_MAP[snap.value.activeGame ?? snap.value.selectedCubeGame]);

const GAME_BANTER: Record<BoardGameKind, string[]> = {
  jungle: ['🦁 狮虎跳河！', '🐭 小鼠偷大象', '🔥 湖景配好棋'],
  xiangqi: ['⚔️ 将军！', '♟️ 稳住别慌', '👏 好棋好棋'],
  gomoku: ['⚫ 四三绝杀！', '😂 差点漏堵', '✨ 落日下棋真绝'],
  checkers: ['⭐ 连跳起飞！', '🌈 霓虹星阵绝美', '🔥 别挡我路呀'],
  doudizhu: ['🚀 王炸预警！', '💣 炸弹翻倍', '😂 牌太顺了'],
  mahjong: ['🀄 听牌啦！', '✨ 碰！', '🎉 准备胡大番'],
};

const activeBanterChips = computed(() => GAME_BANTER[snap.value.activeGame ?? snap.value.selectedCubeGame]);

function pickCubeGame(kind: BoardGameKind) {
  props.game?.selectMagicCubeGame(kind);
}

function launchGame(kind?: BoardGameKind) {
  props.game?.launchMagicArenaGame(kind ?? snap.value.selectedCubeGame);
}

function restoreOrigin() {
  props.game?.triggerIslandMagicTransform(null);
}

function openCube() {
  props.game?.openMagicCubeSelector();
}

function toggleCamera() {
  props.game?.toggleTabletopCameraMode();
}

function act(action: string, payload?: unknown) {
  props.game?.performTabletopAction(action, payload);
}

function sendBanter(text: string) {
  const clean = text.trim();
  if (!clean) return;
  props.game?.sendChatMessage(clean, props.playerName);
  banterDraft.value = '';
  banterOpen.value = false;
}

function leave() {
  props.game?.leaveHuxinMagicArena();
  emit('close');
}

// 斗地主底部卡条单指滑动连选
function onDdzCardDown(id: number, e: PointerEvent) {
  e.preventDefault();
  draggingCards.value = true;
  dragVisited.clear();
  const isSel = snap.value.ddz?.selectedIds.includes(id) ?? false;
  dragSelectTarget = !isSel;
  dragVisited.add(id);
  act('setCardSelected', { id, selected: dragSelectTarget });
}

function onDdzCardEnter(id: number) {
  if (!draggingCards.value || dragVisited.has(id)) return;
  dragVisited.add(id);
  act('setCardSelected', { id, selected: dragSelectTarget });
}

function onDdzPointerMove(e: PointerEvent) {
  if (!draggingCards.value) return;
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-card-id]') as HTMLElement | null;
  if (el?.dataset.cardId) {
    onDdzCardEnter(Number(el.dataset.cardId));
  }
}

function onDdzPointerUp() {
  draggingCards.value = false;
  dragVisited.clear();
}

function claimLabel(kind: string): string {
  return kind === 'hu' ? '胡' : kind === 'kong' ? '杠' : kind === 'pong' ? '碰' : '吃';
}
</script>

<template>
  <!-- 纯透视 3D 桌面悬浮层：中间 100% pointer-events: none 直通 3D 棋桌、魔方与大明湖全景！ -->
  <div class="tt-hud-root" :style="{ '--glow': selectedMeta.cssGlow }">
    <!-- ===== 顶部极简状态与镜头胶囊（绝不遮挡湖景与桌面！） ===== -->
    <div v-if="snap.stage === 'transforming'" class="tt-sweep-top">
      <div class="magic-sweep-banner">
        <span class="sweep-badge">✨ 湖心岛 3D 流光变身中…</span>
        <h3>{{ selectedMeta.icon }} {{ selectedMeta.themeTitle }}</h3>
        <p>{{ selectedMeta.themeSubtitle }}</p>
      </div>
    </div>

    <div v-else class="tt-top-wrap">
      <div class="tt-top-bar">
        <div class="tt-title-pill">
          <span class="tt-ico">{{ selectedMeta.icon }}</span>
          <div class="tt-title-meta">
            <strong>{{ snap.stage === 'cube' ? '湖心亭 · 3D 星核魔方' : selectedMeta.name }}</strong>
            <small :class="snap.turnTone">{{ snap.turnText }}</small>
          </div>
        </div>
        <div class="tt-top-actions">
          <button v-if="snap.stage === 'playing'" type="button" class="tt-chip" @click="toggleCamera">
            {{ snap.cameraMode === 'scenic' ? '🔭 俯瞰' : '🌅 赏景' }}
          </button>
          <button v-if="snap.stage === 'playing'" type="button" class="tt-chip" @click="openCube">🧊 魔方</button>
          <button type="button" class="tt-chip" title="快捷头顶喊话" @click="banterOpen = !banterOpen">💬</button>
          <button type="button" class="tt-chip exit" @click="leave">离座</button>
        </div>
      </div>

      <!-- 斗地主/麻将顶部对手剩余张数小胶囊 -->
      <div v-if="snap.stage === 'playing' && snap.ddz" class="tt-sub-stats">
        <span v-for="r in snap.ddz.rivals" :key="r.seat" class="tt-stat-pill" :class="{ active: r.active }">
          {{ r.isLandlord ? '👑' : '🌾' }} {{ r.name }} <b>{{ r.count }}张</b>
        </span>
        <span class="tt-stat-pill gold">{{ snap.ddz.myRoleLabel }} · 倍×{{ snap.ddz.multiplier }}</span>
      </div>
      <div v-else-if="snap.stage === 'playing' && snap.mj" class="tt-sub-stats">
        <span v-for="r in snap.mj.rivals" :key="r.seat" class="tt-stat-pill" :class="{ active: r.active }">
          {{ r.name }} <b>{{ r.count }}</b>
        </span>
        <span class="tt-stat-pill emerald">牌墙 <b>{{ snap.mj.wallCount }}</b></span>
      </div>

      <!-- 折叠式快捷冒泡喊话条（点顶部 💬 展开，平时零占位） -->
      <div v-if="banterOpen" class="tt-banter-pop">
        <div class="tt-banter-chips">
          <button v-for="t in activeBanterChips" :key="t" type="button" class="tt-chip mini" @click="sendBanter(t)">
            {{ t }}
          </button>
        </div>
        <form class="tt-banter-form" @submit.prevent="sendBanter(banterDraft)">
          <input v-model="banterDraft" type="text" maxlength="30" placeholder="发一句话飘在角色头顶…" class="tt-banter-input" />
          <button type="submit" class="tt-chip primary">冒泡</button>
        </form>
      </div>
    </div>

    <!-- ===== 底部按阶段自适应极简操控条（零大窗遮挡，75%~85% 画面留给 3D 桌游与大明湖！） ===== -->
    <!-- 1. 选魔方阶段：桌上正悬浮真实 3D 发光魔方，底部仅放轻透选面条 + 流光开局键 -->
    <div v-if="snap.stage === 'cube'" class="tt-bottom-dock cube">
      <div class="tt-drag-hint">👆 按住滑动可 360° 自由转动 3D 星核魔方，点击晶面或下方图标直接开局</div>
      <div class="tt-cube-chips">
        <button
          v-for="g in BOARD_GAME_CATALOG"
          :key="g.id"
          type="button"
          class="tt-game-chip"
          :class="{ active: snap.selectedCubeGame === g.id }"
          :style="{ '--chip-glow': g.cssGlow }"
          @click="pickCubeGame(g.id)"
        >
          <span>{{ g.icon }}</span>
          <b>{{ g.shortName }}</b>
        </button>
      </div>
      <div class="tt-cube-launch-row">
        <div class="tt-cube-desc">
          <strong>{{ selectedMeta.themeTitle }}</strong>
          <span>{{ selectedMeta.themeSubtitle }}</span>
        </div>
        <div class="tt-cube-btns">
          <button type="button" class="tt-chip" @click="restoreOrigin">原貌</button>
          <button type="button" class="tt-launch-btn" @click="launchGame()">✨ 流光变身 · 落桌开局</button>
        </div>
      </div>
    </div>

    <!-- 2. 斗地主底部手牌交互条（上方 70% 全透出 3D 绿绒牌桌、AI 扇牌、飞出 3D 扑克与大明湖！） -->
    <div
      v-else-if="snap.stage === 'playing' && snap.ddz"
      class="tt-bottom-dock cards"
      @pointermove="onDdzPointerMove"
      @pointerup="onDdzPointerUp"
      @pointercancel="onDdzPointerUp"
    >
      <div v-if="snap.ddz.phase === 'ended'" class="tt-action-strip">
        <span class="tt-win-pill">{{ snap.ddz.winnerText }}</span>
        <button type="button" class="tt-launch-btn compact" @click="act('restart')">再来一局</button>
      </div>
      <div v-else-if="snap.ddz.isMyBid" class="tt-action-strip">
        <button type="button" class="tt-chip" @click="act('bid', 0)">不叫</button>
        <button type="button" class="tt-chip" :disabled="snap.ddz.highestBid >= 1" @click="act('bid', 1)">1分</button>
        <button type="button" class="tt-chip" :disabled="snap.ddz.highestBid >= 2" @click="act('bid', 2)">2分</button>
        <button type="button" class="tt-launch-btn compact" @click="act('bid', 3)">👑 3分抢地主</button>
      </div>
      <div v-else-if="snap.ddz.isMyPlay" class="tt-action-strip">
        <button v-if="snap.ddz.canPass" type="button" class="tt-chip" @click="act('pass')">不要</button>
        <button type="button" class="tt-chip" @click="act('hint')">💡 提示</button>
        <button type="button" class="tt-launch-btn compact" :disabled="!snap.ddz.canPlaySelected" @click="act('play')">
          {{ snap.ddz.selectedPatternLabel ? `出牌 · ${snap.ddz.selectedPatternLabel}` : '出牌' }}
        </button>
      </div>

      <div class="tt-ddz-hand">
        <button
          v-for="c in snap.ddz.hand"
          :key="c.id"
          type="button"
          class="tt-poker-card"
          :data-card-id="c.id"
          :class="{
            selected: snap.ddz.selectedIds.includes(c.id),
            red: c.isRed,
            joker: c.suit === 'joker',
          }"
          @pointerdown="onDdzCardDown(c.id, $event)"
          @pointerenter="onDdzCardEnter(c.id)"
        >
          <span>{{ c.label }}</span>
          <small>{{ c.suit === 'joker' ? '★' : c.suit }}</small>
        </button>
      </div>
    </div>

    <!-- 3. 麻将底部手牌 + 吃碰杠胡悬浮条（上方 70% 全透出 3D 翡翠自动麻将机、四面牌墙与 3D 牌河！） -->
    <div v-else-if="snap.stage === 'playing' && snap.mj" class="tt-bottom-dock mahjong">
      <div v-if="snap.mj.phase === 'ended'" class="tt-action-strip">
        <span class="tt-win-pill">{{ snap.mj.winnerText }}</span>
        <span v-for="f in snap.mj.fanBreakdown" :key="f.name" class="tt-chip mini">{{ f.name }} +{{ f.score }}番</span>
        <button type="button" class="tt-launch-btn compact" @click="act('restart')">再来一局</button>
      </div>
      <div v-else-if="snap.mj.phase === 'claiming' && snap.mj.claimTile !== null" class="tt-action-strip claim">
        <span class="tt-claim-label">{{ snap.mj.claimFromName }} 打出 {{ MJ_TILE_META[snap.mj.claimTile].fullName }}</span>
        <button
          v-for="(opt, idx) in snap.mj.claimOptions"
          :key="idx"
          type="button"
          class="tt-mj-btn"
          :class="opt.kind"
          @click="act('claim', opt)"
        >
          {{ claimLabel(opt.kind) }}
        </button>
        <button type="button" class="tt-mj-btn pass" @click="act('claim', null)">过</button>
      </div>
      <div v-else class="tt-action-strip">
        <div v-if="snap.mj.currentTingList.length > 0" class="tt-ting-inline">
          ✨ 听：
          <span v-for="h in snap.mj.currentTingList.slice(0, 5)" :key="h.tile" class="tt-ting-tag">
            {{ MJ_TILE_META[h.tile].fullName }}<i>余{{ h.remain }}</i>
          </span>
        </div>
        <button v-if="snap.mj.canZimo" type="button" class="tt-mj-btn hu" @click="act('zimo')">🎉 自摸胡</button>
        <button
          v-for="t in snap.mj.anKongTiles"
          :key="`ak-${t}`"
          type="button"
          class="tt-mj-btn kong"
          @click="act('selfKong', t)"
        >
          暗杠 {{ MJ_TILE_META[t].fullName }}
        </button>
        <button
          v-for="t in snap.mj.addKongTiles"
          :key="`bk-${t}`"
          type="button"
          class="tt-mj-btn kong"
          @click="act('selfKong', t)"
        >
          加杠 {{ MJ_TILE_META[t].fullName }}
        </button>
        <button
          v-if="snap.mj.isMyTurn && snap.mj.selectedIdx !== null"
          type="button"
          class="tt-launch-btn compact"
          @click="act('discardSelected')"
        >
          打出
        </button>
        <button type="button" class="tt-chip" @click="act('restart')">重开</button>
      </div>

      <div class="tt-mj-hand">
        <button
          v-for="(tile, idx) in snap.mj.hand"
          :key="`${tile}-${idx}`"
          type="button"
          class="tt-mj-tile"
          :class="{ selected: snap.mj.selectedIdx === idx }"
          :style="{ color: MJ_TILE_META[tile].color }"
          @click="act('tapTile', idx)"
        >
          <span v-if="MJ_TILE_META[tile].num > 0" class="tt-mj-num">{{ MJ_TILE_META[tile].num }}</span>
          <span v-if="snap.mj.discardTingTileSet.includes(tile)" class="tt-mj-ting-dot">听</span>
          <em>{{ MJ_TILE_META[tile].topText }}</em>
          <small v-if="MJ_TILE_META[tile].bottomText">{{ MJ_TILE_META[tile].bottomText }}</small>
        </button>
      </div>
    </div>

    <!-- 4. 棋类对局（狮虎兽/象棋/五子棋/跳棋）：仅保留单行极简底部胶囊，85% 画面纯粹展现 3D 棋桌与夕阳大明湖！ -->
    <div v-else-if="snap.stage === 'playing'" class="tt-bottom-dock board">
      <button v-if="snap.confirmLabel" type="button" class="tt-confirm-btn" @click="act('confirm')">
        {{ snap.confirmLabel }}
      </button>
      <div class="tt-board-ctrl-bar">
        <template v-if="snap.activeGame === 'checkers'">
          <button type="button" class="tt-chip" :class="{ active: snap.checkersPlayerCount === 2 }" @click="act('setMode', 2)">2人</button>
          <button type="button" class="tt-chip" :class="{ active: snap.checkersPlayerCount === 3 }" @click="act('setMode', 3)">3人</button>
          <button type="button" class="tt-chip" :class="{ active: snap.checkersPlayerCount === 6 }" @click="act('setMode', 6)">6人</button>
        </template>
        <button v-if="snap.activeGame === 'gomoku'" type="button" class="tt-chip" :class="{ active: snap.gomokuConfirmMode }" @click="act('toggleConfirm')">
          🎯 防误触:{{ snap.gomokuConfirmMode ? '开' : '关' }}
        </button>
        <button v-if="snap.vsAi !== undefined" type="button" class="tt-chip" @click="act('toggleAi')">
          {{ snap.vsAi ? '🤖 人机' : '👥 同屏' }}
        </button>
        <button type="button" class="tt-chip" :disabled="!snap.canUndo" @click="act('undo')">悔棋</button>
        <button type="button" class="tt-chip primary" @click="act('restart')">重开</button>
        <span class="tt-inline-tip">{{ snap.ruleHint }}</span>
      </div>
    </div>
  </div>
</template>
