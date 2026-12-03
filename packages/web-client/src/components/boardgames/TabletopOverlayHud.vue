<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { BOARD_GAME_CATALOG, BOARD_GAME_MAP, type BoardGameKind } from '@daminghu/shared';
import { MJ_TILE_META, type DamingLakeGame, type TabletopHudSnapshot } from '@daminghu/engine-core';
import { useGameStore } from '../../stores/gameStore';
import '../../styles/boardgames.css';

const props = defineProps<{
  game: DamingLakeGame | null;
  hud: TabletopHudSnapshot | null;
  playerName: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const store = useGameStore();
const banterDraft = ref('');
const banterOpen = ref(false);
const settlementCollapsed = ref(false);

const SCORE_STORAGE_KEY = 'daminghu_board_score_v1';
const yayiScore = ref<number>((() => {
  try {
    const raw = Number(localStorage.getItem(SCORE_STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= 0) return Math.round(raw);
  } catch {
    // ignore storage errors
  }
  return 1000;
})());
const recordedMatchKeys = new Set<string>();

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

watch(
  () => snap.value.settlement?.matchKey,
  (key) => {
    const s = snap.value.settlement;
    if (!key || !s) {
      settlementCollapsed.value = false;
      return;
    }
    settlementCollapsed.value = false;
    if (!snap.value.isSpectating && !recordedMatchKeys.has(key)) {
      recordedMatchKeys.add(key);
      yayiScore.value = Math.max(0, yayiScore.value + s.scoreDelta);
      try {
        localStorage.setItem(SCORE_STORAGE_KEY, String(yayiScore.value));
      } catch {
        // ignore storage errors
      }
    }
  },
  { immediate: true },
);

const selectedMeta = computed(() => BOARD_GAME_MAP[snap.value.activeGame ?? snap.value.selectedCubeGame]);

function toggleBgm() {
  props.game?.toggleBgm();
}

const GAME_BANTER: Record<BoardGameKind, string[]> = {
  jungle: ['🎲 翻出兽王啦！', '🐭 灵鼠偷大象！', '💥 硬碰同归于尽'],
  xiangqi: ['⚔️ 将军！', '♟️ 稳住别慌', '👏 好棋好棋'],
  gomoku: ['⚫ 四三绝杀！', '😂 差点漏堵', '✨ 落日下棋真绝'],
  checkers: ['⭐ 连跳起飞！', '🌈 六席星阵绝美', '🔥 别挡我路呀'],
  doudizhu: ['🚀 王炸预警！', '💣 炸弹翻倍', '😂 这把牌太顺了'],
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

function claimSeatFromSpectating() {
  props.game?.enterHuxinMagicArena(false);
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

function claimLabel(kind: string): string {
  return kind === 'hu' ? '胡' : kind === 'kong' ? '杠' : kind === 'pong' ? '碰' : '吃';
}
</script>

<template>
  <!-- 纯透视 3D 桌面悬浮层：全屏中间与手牌架区域 100% pointer-events: none 直通 3D WebGL 棋桌与立牌架！ -->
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
            <strong>
              {{
                snap.stage === 'cube'
                  ? '湖心亭 · 3D 星核魔方'
                  : snap.stage === 'spectating'
                    ? `👀 围观 · ${selectedMeta.name}`
                    : selectedMeta.name
              }}
            </strong>
            <small :class="snap.turnTone">{{ snap.turnText }}</small>
          </div>
        </div>
        <div class="tt-top-actions">
          <button
            type="button"
            class="tt-chip tt-bgm-chip"
            :title="snap.bgmTitle ? `当前配乐 ${snap.bgmTitle}（点击开关）` : '开关国风配乐'"
            @click="toggleBgm"
          >
            {{ store.hud.bgmEnabled ? '🎵' : '🔇' }}<span v-if="snap.bgmTitle" class="tt-bgm-name">{{ snap.bgmTitle }}</span>
          </button>
          <button
            v-if="snap.stage === 'playing' || snap.stage === 'spectating'"
            type="button"
            class="tt-chip"
            @click="toggleCamera"
          >
            {{ snap.cameraMode === 'scenic' ? '🔭 俯瞰' : '🌅 赏景' }}
          </button>
          <button v-if="snap.stage === 'spectating'" type="button" class="tt-chip primary" @click="claimSeatFromSpectating">
            🪑 入座
          </button>
          <button v-if="snap.stage === 'playing'" type="button" class="tt-chip" @click="openCube">🧊 魔方</button>
          <button type="button" class="tt-chip" title="快捷头顶喊话" @click="banterOpen = !banterOpen">💬</button>
          <button type="button" class="tt-chip exit" @click="leave">
            {{ snap.stage === 'spectating' ? '退观' : '离座' }}
          </button>
        </div>
      </div>

      <!-- 斗地主/麻将顶部对手剩余张数小胶囊 -->
      <div v-if="(snap.stage === 'playing' || snap.stage === 'spectating') && snap.ddz" class="tt-sub-stats">
        <span v-for="r in snap.ddz.rivals" :key="r.seat" class="tt-stat-pill" :class="{ active: r.active }">
          {{ r.isLandlord ? '👑' : '🌾' }} {{ r.name }} <b>{{ r.count }}张</b>
        </span>
        <span v-if="!snap.isSpectating" class="tt-stat-pill gold">{{ snap.ddz.myRoleLabel }} · 倍×{{ snap.ddz.multiplier }}</span>
      </div>
      <div v-else-if="(snap.stage === 'playing' || snap.stage === 'spectating') && snap.mj" class="tt-sub-stats">
        <span v-for="r in snap.mj.rivals" :key="r.seat" class="tt-stat-pill" :class="{ active: r.active }">
          {{ r.name }} <b>{{ r.count }}</b>
        </span>
        <span class="tt-stat-pill emerald">牌墙 <b>{{ snap.mj.wallCount }}</b></span>
      </div>

      <!-- 折叠式快捷冒泡喊话条（在座与围观玩家发送均从各自 3D 角色头顶冒出气泡！） -->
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

    <!-- ===== 国风可折叠悬浮战报卡（不铺黑底，收起即可 100% 复盘 3D 终局棋盘！） ===== -->
    <div
      v-if="snap.stage === 'playing' && snap.settlement && !settlementCollapsed"
      class="tt-settlement-wrap"
    >
      <div class="tt-settlement-card" :class="snap.settlement.outcome">
        <div class="tt-settlement-head">
          <div class="tt-seal" :class="snap.settlement.outcome">{{ snap.settlement.stamp }}</div>
          <div class="tt-settlement-titles">
            <h4>{{ snap.settlement.title }}</h4>
            <p>{{ snap.settlement.subtitle }}</p>
          </div>
          <div class="tt-score-box" :class="{ up: snap.settlement.scoreDelta >= 0, down: snap.settlement.scoreDelta < 0 }">
            <small>雅弈分</small>
            <strong>{{ yayiScore }}</strong>
            <span>{{ snap.settlement.scoreDelta >= 0 ? `+${snap.settlement.scoreDelta}` : snap.settlement.scoreDelta }}</span>
          </div>
        </div>

        <div v-if="snap.settlement.badges.length > 0" class="tt-settlement-badges">
          <span v-for="b in snap.settlement.badges" :key="b" class="tt-badge-chip">{{ b }}</span>
        </div>

        <div class="tt-settlement-stats">
          <div
            v-for="st in snap.settlement.stats"
            :key="st.label"
            class="tt-stat-cell"
            :class="{ highlight: st.highlight }"
          >
            <small>{{ st.label }}</small>
            <b>{{ st.value }}</b>
          </div>
        </div>

        <div class="tt-settlement-actions">
          <button type="button" class="tt-chip" @click="settlementCollapsed = true">👀 收起看盘</button>
          <button type="button" class="tt-chip" @click="openCube">🧊 换游戏</button>
          <button type="button" class="tt-launch-btn compact" @click="act('restart')">🔄 再来一局</button>
        </div>
      </div>
    </div>

    <!-- ===== 底部按阶段极简操作圆章（零 2D 手牌条！100% 直接点击/横划近景 3D 红木立牌架！） ===== -->
    <!-- 1. 选魔方阶段 -->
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

    <!-- 1B. 自由围观阶段 -->
    <div v-else-if="snap.stage === 'spectating'" class="tt-bottom-dock passthrough">
      <div class="tt-action-strip">
        <span class="tt-inline-tip">👀 自由拖动环视棋桌 · 点右上 💬 可发头顶冒泡弹幕</span>
        <button type="button" class="tt-chip primary" @click="banterOpen = !banterOpen">💬 头顶冒泡聊天</button>
      </div>
    </div>

    <!-- 2. 斗地主纯 3D 立牌架操作圆章（零 2D 底部手牌条！直接点击或横划桌上红木架 3D 扑克！） -->
    <div v-else-if="snap.stage === 'playing' && snap.ddz" class="tt-bottom-dock passthrough">
      <div v-if="snap.ddz.phase === 'ended'" class="tt-action-strip">
        <span class="tt-win-pill">{{ snap.ddz.winnerText }}</span>
        <button v-if="snap.settlement && settlementCollapsed" type="button" class="tt-chip" @click="settlementCollapsed = false">
          📜 战报
        </button>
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
        <button v-if="snap.ddz.selectedCount > 0" type="button" class="tt-chip" @click="act('clearSelection')">重选</button>
        <button type="button" class="tt-chip" @click="act('hint')">💡 提示</button>
        <button type="button" class="tt-launch-btn compact" :disabled="!snap.ddz.canPlaySelected" @click="act('play')">
          {{
            snap.ddz.selectedPatternLabel
              ? `出牌 · ${snap.ddz.selectedPatternLabel}`
              : snap.ddz.selectedCount > 0
                ? `已选 ${snap.ddz.selectedCount} 张（牌型不合）`
                : '出牌（直点/横划3D牌）'
          }}
        </button>
      </div>
      <div v-else class="tt-action-strip">
        <span class="tt-claim-label">{{ snap.ruleHint }}</span>
        <button type="button" class="tt-chip mini" @click="act('restart')">重开</button>
      </div>
    </div>

    <!-- 3. 麻将纯 3D 红木牌尺操作圆章（零 2D 底部手牌条！直接轻点或横划红木牌尺上的 3D 象牙麻将牌！） -->
    <div v-else-if="snap.stage === 'playing' && snap.mj" class="tt-bottom-dock passthrough">
      <div v-if="snap.mj.phase === 'ended'" class="tt-action-strip">
        <span class="tt-win-pill">{{ snap.mj.winnerText }}</span>
        <span v-for="f in snap.mj.fanBreakdown" :key="f.name" class="tt-chip mini">{{ f.name }} +{{ f.score }}番</span>
        <button v-if="snap.settlement && settlementCollapsed" type="button" class="tt-chip" @click="settlementCollapsed = false">
          📜 战报
        </button>
        <button type="button" class="tt-launch-btn compact" @click="act('restart')">再来一局</button>
      </div>
      <div v-else-if="snap.mj.phase === 'claiming' && snap.mj.isMyClaim && snap.mj.claimTile !== null" class="tt-action-strip claim">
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
      <div v-else-if="snap.mj.phase === 'claiming'" class="tt-action-strip">
        <span class="tt-claim-label">{{ snap.turnText }}</span>
      </div>
      <div v-else class="tt-action-strip">
        <div v-if="snap.mj.currentTingList.length > 0" class="tt-ting-inline">
          ✨ 听：
          <span v-for="h in snap.mj.currentTingList.slice(0, 5)" :key="h.tile" class="tt-ting-tag">
            {{ MJ_TILE_META[h.tile].fullName }}<i>余{{ h.remain }}</i>
          </span>
        </div>
        <span v-else class="tt-inline-tip">{{ snap.ruleHint }}</span>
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
        <button v-if="snap.canHint" type="button" class="tt-chip" @click="act('hint')">💡 支招</button>
        <button
          v-if="snap.mj.isMyTurn && snap.mj.selectedIdx !== null"
          type="button"
          class="tt-launch-btn compact"
          @click="act('discardSelected')"
        >
          打出该 3D 牌
        </button>
        <button type="button" class="tt-chip mini" @click="act('restart')">重开</button>
      </div>
    </div>

    <!-- 4. 棋类对局（狮虎兽4×4暗棋 / 象棋 / 五子棋 / 跳棋）：单行极简胶囊 -->
    <div v-else-if="snap.stage === 'playing'" class="tt-bottom-dock passthrough">
      <button v-if="snap.confirmLabel" type="button" class="tt-confirm-btn" @click="act('confirm')">
        {{ snap.confirmLabel }}
      </button>
      <div class="tt-board-ctrl-bar">
        <template v-if="snap.activeGame === 'checkers'">
          <button type="button" class="tt-chip" :class="{ active: snap.checkersPlayerCount === 2 }" @click="act('setPlayers', 2)">2人</button>
          <button type="button" class="tt-chip" :class="{ active: snap.checkersPlayerCount === 3 }" @click="act('setPlayers', 3)">3人</button>
          <button type="button" class="tt-chip" :class="{ active: snap.checkersPlayerCount === 6 }" @click="act('setPlayers', 6)">6人</button>
        </template>
        <button v-if="snap.activeGame === 'gomoku'" type="button" class="tt-chip" :class="{ active: snap.gomokuConfirmMode }" @click="act('toggleConfirm')">
          🎯 防误触:{{ snap.gomokuConfirmMode ? '开' : '关' }}
        </button>
        <button v-if="snap.vsAi !== undefined && (snap.humanPlayerCount ?? 1) <= 1" type="button" class="tt-chip" @click="act('toggleAi')">
          {{ snap.vsAi ? '🤖 人机' : '👥 同屏' }}
        </button>
        <button v-if="snap.canHint" type="button" class="tt-chip" @click="act('hint')">💡 支招</button>
        <button v-if="snap.canUndo" type="button" class="tt-chip" @click="act('undo')">悔棋</button>
        <button v-if="snap.settlement && settlementCollapsed" type="button" class="tt-chip" @click="settlementCollapsed = false">
          📜 战报
        </button>
        <button type="button" class="tt-chip primary" @click="act('restart')">重开</button>
        <span class="tt-inline-tip">{{ snap.ruleHint }}</span>
      </div>
    </div>
  </div>
</template>
