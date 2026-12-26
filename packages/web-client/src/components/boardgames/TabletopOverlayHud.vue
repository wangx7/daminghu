<script lang="ts">
const recordedMatchKeys = new Set<string>();
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { BOARD_GAME_CATALOG, BOARD_GAME_MAP, type BoardGameKind } from '@daminghu/shared';
import { MJ_TILE_META, type DamingLakeGame, type TabletopHudSnapshot } from '@daminghu/engine-core';
import { useGameStore } from '../../stores/gameStore';
import { STORAGE_KEYS, readNumber, writeStorage } from '../../utils/storage';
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
const rulesOpen = ref(false);
const counterOpen = ref(false);

// 台球右侧竖向拉杆蓄力状态
const cuePulling = ref(false);
const cuePullStartY = ref(0);
const cuePullRatio = ref(0);
const cuePullCanceled = ref(false);

const yayiScore = ref<number>(Math.round(readNumber(STORAGE_KEYS.boardScore, 0) ?? 1000));

const snap = computed<TabletopHudSnapshot>(() =>
  props.hud ?? {
    stage: 'cube',
    selectedCubeGame: 'jungle',
    activeGame: null,
    cameraMode: 'scenic',
    turnText: '拨动万象晶核 · 选定玩法后开局',
    turnTone: 'normal',
    ruleHint: '拖动光环或点下方快捷图标，点击晶石直接开局',
    canUndo: false,
  },
);

watch(
  () => snap.value.settlement?.matchKey,
  (key) => {
    const s = snap.value.settlement;
    if (!key || !s) return;
    if (!snap.value.isSpectating && !recordedMatchKeys.has(key)) {
      recordedMatchKeys.add(key);
      yayiScore.value = Math.max(0, yayiScore.value + s.scoreDelta);
      writeStorage(STORAGE_KEYS.boardScore, String(yayiScore.value));
    }
  },
  { immediate: true },
);

const selectedMeta = computed(() => BOARD_GAME_MAP[snap.value.activeGame ?? snap.value.selectedCubeGame]);
function cleanLabel(value: string): string {
  return value.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]+/gu, '').replace(/\s{2,}/g, ' ').trim();
}

const JUNGLE_CHAIN = [
  { rank: 8, name: '象' },
  { rank: 7, name: '狮' },
  { rank: 6, name: '虎' },
  { rank: 5, name: '豹' },
  { rank: 4, name: '狼' },
  { rank: 3, name: '狗' },
  { rank: 2, name: '猫' },
  { rank: 1, name: '鼠' },
] as const;

const GAME_RULES: Record<BoardGameKind, { summary: string; controls: string }> = {
  jungle: {
    summary: '4×4 十六格盲翻暗棋：首翻定红蓝，象(8)>狮(7)>虎(6)>豹(5)>狼(4)>狗(3)>猫(2)>鼠(1)，特例鼠吃象、同级同归于尽。',
    controls: '点击背面「兽」纹牌翻面；点己方明牌后看绿点走步、红「吃」吃子、黄「兑」同归于尽。支持 Z 悔棋、H 支招。',
  },
  xiangqi: {
    summary: '标准 9×10 楚河汉界：马走日（蹩马腿）、象飞田（塞象眼）、炮隔山打子、将帅不对面，将死或困毙获胜。',
    controls: '点击己方棋子显示可行点与吃子环；淡金轨迹标记上一步走法。支持 Z 悔棋、H 支招、V 复位视角。',
  },
  gomoku: {
    summary: '15×15 榧木棋盘黑白手谈，先在横/竖/斜任一方向连成五子即金线绝杀胜出。',
    controls: '点击交叉点落子（防误触开时先显示十字定位预览，再点同位或按 Space 确认）。支持 Z 悔棋、H 支招。',
  },
  checkers: {
    summary: '121 孔六角星阵，支持 2/3/6 人同玩；率先将己方 10 颗玻璃珠全部跳入正对岸星角获胜。',
    controls: '点己方珠看绿环（单步）与金星环（多连跳），点目标孔预览抛物线后再确认。多人局可开启倍速。',
  },
  doudizhu: {
    summary: '经典 54 张 3 人局：叫分定地主（全不叫重发），支持单/对/三带/顺子/连对/飞机/炸弹/王炸，炸弹与春天翻倍。',
    controls: '点击或单指横划 3D 立牌多选，轻点桌面取消选择；顶部可展开公平记牌器。Space 快捷出牌。',
  },
  mahjong: {
    summary: '136 张国标麻将（万条筒+风箭），支持吃/碰/明暗杠/自摸与荣和胡牌，鸣牌优先级为 胡 > 碰杠 > 下家吃。',
    controls: '轻点或横划手牌抬起预览听牌与牌河同款熟张；按 V 或点「俯看牌桌」查看弃牌，点底部「打出」或按 Space 确认出牌。',
  },
  billiards: {
    summary: '中式八球：开球后首个合法落袋球定组（全色 1-7 / 花色 9-15），清完己方球后合法打进黑八制胜；犯规送对方自由球。',
    controls: '左键拖动瞄准（随杆时上下拖调俯仰），右键或俯瞰桌外拖动自由环视；右侧下拉蓄力松手击球，点「俯瞰/随杆」或按 V 切换视角。',
  },
};

const activeRules = computed(() => GAME_RULES[snap.value.activeGame ?? snap.value.selectedCubeGame]);

function toggleBgm() {
  props.game?.toggleBgm();
}

const GAME_BANTER: Record<BoardGameKind, string[]> = {
  jungle: ['翻出兽王了', '灵鼠偷象', '同归于尽'],
  xiangqi: ['将军', '好棋', '稳住节奏'],
  gomoku: ['四三绝杀', '差点漏堵', '这手不错'],
  checkers: ['连续跳跃', '落点漂亮', '别挡我路'],
  doudizhu: ['王炸预警', '炸弹翻倍', '这把牌不错'],
  mahjong: ['听牌了', '碰', '准备胡牌'],
  billiards: ['漂亮一杆', '差一点进袋', '准备清台'],
};

const activeBanterChips = computed(() => GAME_BANTER[snap.value.activeGame ?? snap.value.selectedCubeGame]);

function stepCrystal(dir: 1 | -1) {
  const list = BOARD_GAME_CATALOG;
  const idx = list.findIndex((g) => g.id === snap.value.selectedCubeGame);
  const next = list[(idx + dir + list.length) % list.length];
  props.game?.selectMagicCubeGame(next.id);
}

function selectCrystal(kind: BoardGameKind) {
  if (snap.value.selectedCubeGame === kind) {
    launchGame(kind);
  } else {
    props.game?.selectMagicCubeGame(kind);
  }
}

function onPowerInput(e: Event) {
  const val = Number((e.target as HTMLInputElement).value);
  if (Number.isFinite(val)) act('setPower', val / 100);
}

// 台球右侧竖向拉杆交互：按住下拉蓄力（实时同步 3D 球杆后拉），松手即击球，拉回顶部取消！
let cuePullPointerId: number | null = null;
function onCuePullDown(e: PointerEvent) {
  if (!snap.value.billiards?.isMyShot || cuePullPointerId !== null) return;
  cuePullPointerId = e.pointerId;
  try {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  } catch {
    // 忽略指针捕获失败
  }
  cuePulling.value = true;
  cuePullStartY.value = e.clientY;
  cuePullRatio.value = 0;
  cuePullCanceled.value = true;
}

function onCuePullMove(e: PointerEvent) {
  if (!cuePulling.value || (cuePullPointerId !== null && e.pointerId !== cuePullPointerId)) return;
  const dy = Math.max(0, e.clientY - cuePullStartY.value);
  const ratio = Math.min(1, dy / 160);
  cuePullRatio.value = ratio;
  cuePullCanceled.value = ratio < 0.08;
  if (ratio >= 0.08) {
    // 略偏柔和的曲线，方便轻推与强开球
    const curved = Math.min(1, Math.max(0.1, 0.1 + Math.pow(ratio, 1.15) * 0.9));
    act('setPower', curved);
  }
}

function onCuePullUp(e?: PointerEvent) {
  if (e && cuePullPointerId !== null && e.pointerId !== cuePullPointerId) return;
  cuePullPointerId = null;
  if (!cuePulling.value) return;
  const shouldShoot = !cuePullCanceled.value && cuePullRatio.value >= 0.08;
  cuePulling.value = false;
  cuePullRatio.value = 0;
  cuePullCanceled.value = false;
  if (shouldShoot) {
    act('confirm');
  }
}

function onTabletopKeyDown(e: KeyboardEvent) {
  if (e.code !== 'Escape' || e.isComposing) return;
  if (rulesOpen.value || banterOpen.value || counterOpen.value) {
    rulesOpen.value = false;
    banterOpen.value = false;
    counterOpen.value = false;
    e.preventDefault();
  }
}

onMounted(() => {
  window.addEventListener('keydown', onTabletopKeyDown, true);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onTabletopKeyDown, true);
});

watch(
  () => snap.value.activeGame,
  () => {
    rulesOpen.value = false;
    banterOpen.value = false;
    counterOpen.value = false;
  },
);

function launchGame(kind?: BoardGameKind) {
  rulesOpen.value = false;
  banterOpen.value = false;
  counterOpen.value = false;
  props.game?.launchMagicArenaGame(kind ?? snap.value.selectedCubeGame);
}

function restoreOrigin() {
  props.game?.triggerIslandMagicTransform(null);
}

function openCube() {
  rulesOpen.value = false;
  banterOpen.value = false;
  counterOpen.value = false;
  props.game?.openMagicCubeSelector();
}

function useCameraControl() {
  props.game?.useTabletopCameraControl();
}

function toggleSettlement() {
  props.game?.toggleTabletopSettlement();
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
  rulesOpen.value = false;
  banterOpen.value = false;
  counterOpen.value = false;
  props.game?.leaveHuxinMagicArena();
  emit('close');
}

function claimLabel(kind: string, tiles: number[], discard: number): string {
  if (kind === 'chow') {
    const names = [...tiles, discard].sort((a, b) => a - b).map((tile) => MJ_TILE_META[tile].fullName);
    return `吃 ${names.join(' ')}`;
  }
  return kind === 'hu' ? '胡' : kind === 'kong' ? '杠' : kind === 'pong' ? '碰' : '吃';
}
</script>

<template>
  <!-- 纯透视 3D 桌面悬浮层：全屏中间与手牌架区域 100% pointer-events: none 直通 3D WebGL 棋桌与立牌架！ -->
  <div class="tt-hud-root" :style="{ '--glow': selectedMeta.cssGlow }">
    <!-- ===== 顶部极简状态与镜头胶囊（绝不遮挡湖景与桌面！） ===== -->
    <div v-if="snap.stage === 'transforming'" class="tt-sweep-top">
      <div class="magic-sweep-banner">
        <span class="sweep-badge">{{ snap.loadingLabel || '正在准备牌桌' }}</span>
        <h3>{{ cleanLabel(selectedMeta.themeTitle) }}</h3>
        <div class="tt-load-track" role="progressbar" aria-label="游戏加载进度" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="snap.loadingProgress ?? 0">
          <i :style="{ width: `${snap.loadingProgress ?? 0}%` }" />
        </div>
        <p>{{ Math.round(snap.loadingProgress ?? 0) }}%</p>
      </div>
    </div>

    <div v-else class="tt-top-wrap">
      <div class="tt-top-bar">
        <div class="tt-title-pill">
          <div class="tt-title-meta">
            <strong>
              {{
                snap.stage === 'cube'
                  ? '湖心亭 · 万象晶核'
                  : snap.stage === 'spectating'
                    ? `围观 · ${selectedMeta.name}`
                    : selectedMeta.name
              }}
            </strong>
            <small :class="snap.turnTone">{{ cleanLabel(snap.turnText) }}</small>
          </div>
        </div>
        <div class="tt-score-pill" title="湖心岛雅弈积分">
          积分 <b>{{ yayiScore }}</b>
        </div>
        <div v-if="snap.stage === 'playing' || snap.stage === 'spectating'" class="tt-self-badge" :title="playerName">
          <b>{{ snap.stage === 'spectating' ? '围观' : playerName || '你' }}</b>
        </div>
        <div class="tt-top-actions">
          <button
            type="button"
            class="tt-chip tt-bgm-chip"
            :title="snap.bgmTitle ? `当前配乐 ${snap.bgmTitle}（点击开关）` : '开关国风配乐'"
            @click="toggleBgm"
          >
            {{ store.hud.bgmEnabled ? '音乐' : '静音' }}<span v-if="snap.bgmTitle" class="tt-bgm-name">{{ cleanLabel(snap.bgmTitle) }}</span>
          </button>
          <button
            v-if="snap.stage === 'playing' || snap.stage === 'spectating'"
            type="button"
            class="tt-chip"
            :class="{ active: (snap.activeGame === 'billiards' || snap.activeGame === 'mahjong') && snap.cameraMode === 'topdown' }"
            :title="snap.activeGame === 'billiards' ? '切换随杆视角 / 俯瞰全景（V）' : snap.activeGame === 'mahjong' ? '切换俯看牌桌 / 常规视角（V）' : '拖动桌面空白处旋转，滚轮或双指捏合缩放，按 V 复位'"
            @click="useCameraControl"
          >
            {{ snap.activeGame === 'billiards' ? (snap.cameraMode === 'scenic' ? '俯瞰' : '随杆') : snap.activeGame === 'mahjong' ? (snap.cameraMode === 'scenic' ? '俯看牌桌' : '常规视角') : '复位视角' }}
          </button>
          <button v-if="snap.stage === 'spectating'" type="button" class="tt-chip primary" @click="claimSeatFromSpectating">
            入座
          </button>
          <button v-if="snap.stage === 'playing'" type="button" class="tt-chip" @click="openCube">选局</button>
          <button type="button" class="tt-chip" :class="{ active: rulesOpen }" title="玩法规则与快捷键" @click="rulesOpen = !rulesOpen">规则</button>
          <button type="button" class="tt-chip" :class="{ active: banterOpen }" title="快捷头顶喊话" @click="banterOpen = !banterOpen">聊天</button>
          <button type="button" class="tt-chip exit" @click="leave">
            {{ snap.stage === 'spectating' ? '退观' : '离座' }}
          </button>
        </div>
      </div>

      <!-- ===== 各游戏实时战术副状态栏（手机端同样清晰可见！） ===== -->
      <!-- 狮虎兽：实时食物链记牌条 + 红蓝存活 & 暗牌计数 -->
      <div v-if="(snap.stage === 'playing' || snap.stage === 'spectating') && snap.jungle" class="tt-sub-stats">
        <span class="tt-stat-pill" :class="{ gold: snap.jungle.mySide === 'red' }"><i class="tt-color-dot red" />红方 <b>{{ snap.jungle.redAlive }}</b></span>
        <span class="tt-stat-pill" :class="{ gold: snap.jungle.mySide === 'blue' }"><i class="tt-color-dot blue" />蓝方 <b>{{ snap.jungle.blueAlive }}</b></span>
        <span class="tt-stat-pill">暗牌 <b>{{ snap.jungle.darkCount }}</b></span>
        <span class="tt-chain-pill" title="食物链大小（红/蓝点表示双方该兽存活，鼠克象、同级同归于尽）">
          <span v-for="b in JUNGLE_CHAIN" :key="b.rank" class="tt-chain-item">
            <i>{{ b.name }}</i>
            <span class="tt-dot red" :class="{ dead: snap.jungle.deadRed.includes(b.rank) }" />
            <span class="tt-dot blue" :class="{ dead: snap.jungle.deadBlue.includes(b.rank) }" />
          </span>
        </span>
      </div>

      <!-- 象棋：红黑子力对比与无吃子步数 -->
      <div v-else-if="(snap.stage === 'playing' || snap.stage === 'spectating') && snap.xiangqi" class="tt-sub-stats">
        <span class="tt-stat-pill"><i class="tt-color-dot red" />红方 <b>{{ snap.xiangqi.redCount }}子</b></span>
        <span class="tt-stat-pill"><i class="tt-color-dot black" />黑方 <b>{{ snap.xiangqi.blackCount }}子</b></span>
        <span v-if="snap.xiangqi.inCheck" class="tt-stat-pill danger">将军</span>
        <span v-else-if="snap.xiangqi.quietMoves >= 10" class="tt-stat-pill">无吃子 {{ snap.xiangqi.quietMoves }}步</span>
      </div>

      <!-- 跳棋：各色阵营归营进度 -->
      <div v-else-if="(snap.stage === 'playing' || snap.stage === 'spectating') && snap.checkers" class="tt-sub-stats">
        <span v-for="p in snap.checkers.progress" :key="p.corner" class="tt-stat-pill">
          <span class="tt-color-dot" :style="{ background: p.color }" />
          {{ p.name.split('·')[1] || p.name }} <b>{{ p.inGoal }}/10</b>
        </span>
      </div>

      <!-- 斗地主：对手余张 + 报单/报双红警 + 公平记牌器 -->
      <div v-else-if="(snap.stage === 'playing' || snap.stage === 'spectating') && snap.ddz" class="tt-sub-stats">
        <span
          v-for="r in snap.ddz.rivals"
          :key="r.seat"
          class="tt-stat-pill"
          :class="{ active: r.active, danger: r.count > 0 && r.count <= 2 }"
        >
          {{ r.isLandlord ? '地主' : '农民' }} {{ r.name }} <b>{{ r.count }}张</b>
          <em v-if="r.count === 1" class="tt-warn-tag">报单</em>
          <em v-else-if="r.count === 2" class="tt-warn-tag">报双</em>
        </span>
        <span v-if="!snap.isSpectating" class="tt-stat-pill gold">{{ cleanLabel(snap.ddz.myRoleLabel) }} · 倍×{{ snap.ddz.multiplier }}</span>
        <button
          v-if="!snap.isSpectating && snap.ddz.remainingKeyCards?.length"
          type="button"
          class="tt-stat-btn"
          :class="{ active: counterOpen }"
          @click="counterOpen = !counterOpen"
        >
          记牌
        </button>
      </div>

      <!-- 麻将：对手余张 + 牌墙 -->
      <div v-else-if="(snap.stage === 'playing' || snap.stage === 'spectating') && snap.mj" class="tt-sub-stats">
        <span v-for="r in snap.mj.rivals" :key="r.seat" class="tt-stat-pill" :class="{ active: r.active }">
          {{ r.name }} <b>{{ r.count }}</b>
        </span>
        <span class="tt-stat-pill emerald">牌墙 <b>{{ snap.mj.wallCount }}</b></span>
      </div>

      <!-- 台球：分组余球 + 违规瞄准警示 + 自由球提示 -->
      <div v-else-if="(snap.stage === 'playing' || snap.stage === 'spectating') && snap.billiards" class="tt-sub-stats">
        <span class="tt-stat-pill gold">我 · {{ snap.billiards.myGroupLabel }} <b>余{{ snap.billiards.myLeft }}</b></span>
        <span class="tt-stat-pill">对手 · {{ snap.billiards.oppGroupLabel }} <b>余{{ snap.billiards.oppLeft }}</b></span>
        <span v-if="snap.billiards.illegalAim" class="tt-stat-pill danger">非己方目标球</span>
        <span v-else-if="snap.billiards.ballInHand" class="tt-stat-pill emerald">自由球</span>
      </div>

      <!-- 斗地主折叠记牌器（公平统计：不含己方手牌与已明牌打出） -->
      <div v-if="counterOpen && snap.ddz?.remainingKeyCards?.length" class="tt-counter-pop">
        <span class="tt-counter-title">外余大牌</span>
        <span v-for="kc in snap.ddz.remainingKeyCards" :key="kc.label" class="tt-counter-cell" :class="{ zero: kc.count === 0 }">
          {{ kc.label }}<b>×{{ kc.count }}</b>
        </span>
      </div>

      <!-- 玩法规则速查卡 -->
      <div v-if="rulesOpen" class="tt-rules-pop">
        <div class="tt-rules-head">
          <strong>{{ selectedMeta.name }} · 规则</strong>
          <button type="button" class="tt-chip mini" @click="rulesOpen = false">收起</button>
        </div>
        <p>{{ activeRules.summary }}</p>
        <small>操作：{{ activeRules.controls }}</small>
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
          <button type="submit" class="tt-chip primary">发送</button>
        </form>
      </div>
    </div>

    <!-- ===== 台球右侧独立竖向拉杆蓄力槽（下拉蓄力同步 3D 球杆、松手击球、滑回顶部取消！） ===== -->
    <div
      v-if="snap.stage === 'playing' && snap.activeGame === 'billiards' && snap.billiards?.isMyShot && !snap.billiards.rolling && !snap.settlement"
      class="tt-cue-rail"
      title="按住往下拉蓄力，松手击球，拉回顶部取消"
      @pointerdown.stop.prevent="onCuePullDown"
      @pointermove.stop.prevent="onCuePullMove"
      @pointerup.stop.prevent="onCuePullUp"
      @pointercancel.stop.prevent="onCuePullUp"
      @lostpointercapture.stop.prevent="onCuePullUp"
    >
      <div class="tt-cue-rail-label">{{ cuePulling ? (cuePullCanceled ? '取消' : `${Math.round(snap.billiards.power * 100)}%`) : '拉杆' }}</div>
      <div class="tt-cue-rail-track">
        <div class="tt-cue-rail-fill" :style="{ height: `${Math.round((cuePulling ? cuePullRatio : snap.billiards.power) * 100)}%` }" />
        <div class="tt-cue-rail-knob" :style="{ top: `${Math.round((cuePulling ? cuePullRatio : snap.billiards.power) * 84)}%` }" />
      </div>
      <div class="tt-cue-rail-sub">{{ cuePulling ? '松手击球' : '下拉发力' }}</div>
    </div>

    <!-- ===== 底部按阶段极简操作圆章（零 2D 手牌条！100% 直接点击/横划近景 3D 红木立牌架！） ===== -->
    <!-- 1. 选局水晶阶段：3D 晶石光环 + 7 玩法一键直达点阵 + 开局按钮 -->
    <div v-if="snap.stage === 'cube'" class="tt-bottom-dock cube crystal">
      <div v-if="snap.loadingError" class="tt-load-error">{{ snap.loadingError }}</div>
      <div class="tt-drag-hint">拖动水晶或直接选择玩法</div>
      <div class="tt-cube-quick-row">
        <button
          v-for="g in BOARD_GAME_CATALOG"
          :key="g.id"
          type="button"
          class="tt-quick-dot"
          :class="{ active: snap.selectedCubeGame === g.id }"
          :style="{ '--chip-glow': g.cssGlow }"
          @click="selectCrystal(g.id)"
        >
          <b>{{ g.shortName }}</b>
        </button>
      </div>
      <div class="tt-cube-launch-row">
        <button type="button" class="tt-crystal-arrow" aria-label="上一个玩法" @click="stepCrystal(-1)">‹</button>
        <div class="tt-cube-desc">
          <strong>{{ selectedMeta.name }}</strong>
          <span>{{ selectedMeta.themeSubtitle }}</span>
        </div>
        <button type="button" class="tt-crystal-arrow" aria-label="下一个玩法" @click="stepCrystal(1)">›</button>
      </div>
      <div class="tt-cube-btns">
        <button type="button" class="tt-chip" @click="restoreOrigin">原貌</button>
        <button type="button" class="tt-launch-btn" @click="launchGame()">开局</button>
      </div>
    </div>

    <!-- 1B. 自由围观阶段 -->
    <div v-else-if="snap.stage === 'spectating'" class="tt-bottom-dock passthrough">
      <div class="tt-action-strip">
        <span class="tt-inline-tip">拖动环视牌桌，聊天内容会显示在角色上方</span>
        <button v-if="snap.settlement" type="button" class="tt-chip" @click="toggleSettlement">
          {{ snap.settlementHidden ? '显示战报' : '查看终局' }}
        </button>
        <button type="button" class="tt-chip primary" @click="banterOpen = !banterOpen">聊天</button>
      </div>
    </div>

    <!-- 1C. 全 7 款游戏统一结算复盘操作条（取消 6 秒强制踢出，自由再来一局 / 看终局 / 换玩法！） -->
    <div v-else-if="snap.stage === 'playing' && snap.settlement" class="tt-bottom-dock passthrough">
      <div class="tt-action-strip settlement">
        <span class="tt-win-pill">{{ cleanLabel(snap.settlement.title) }}</span>
        <button type="button" class="tt-launch-btn compact" @click="act('restart')">再来一局</button>
        <button type="button" class="tt-chip" @click="toggleSettlement">
          {{ snap.settlementHidden ? '显示战报' : '查看终局' }}
        </button>
        <button type="button" class="tt-chip" @click="openCube">换玩法</button>
      </div>
    </div>

    <!-- 2. 斗地主纯 3D 立牌架操作圆章 -->
    <div v-else-if="snap.stage === 'playing' && snap.ddz" class="tt-bottom-dock passthrough">
      <div v-if="snap.ddz.isMyBid" class="tt-action-strip">
        <button type="button" class="tt-chip" @click="act('bid', 0)">不叫</button>
        <button type="button" class="tt-chip" :disabled="snap.ddz.highestBid >= 1" @click="act('bid', 1)">1分</button>
        <button type="button" class="tt-chip" :disabled="snap.ddz.highestBid >= 2" @click="act('bid', 2)">2分</button>
        <button type="button" class="tt-launch-btn compact" @click="act('bid', 3)">3分抢地主</button>
      </div>
      <div v-else-if="snap.ddz.isMyPlay" class="tt-action-strip">
        <button
          v-if="snap.ddz.canPass"
          type="button"
          class="tt-chip"
          :class="{ primary: !snap.ddz.canBeatAny }"
          @click="act('pass')"
        >
          {{ snap.ddz.canBeatAny ? '不要' : '不要（要不起）' }}
        </button>
        <button v-if="snap.ddz.selectedCount > 0" type="button" class="tt-chip" @click="act('clearSelection')">重选</button>
        <button v-if="snap.ddz.canBeatAny" type="button" class="tt-chip" @click="act('hint')">提示</button>
        <button
          v-if="snap.ddz.canBeatAny"
          type="button"
          class="tt-launch-btn compact"
          :disabled="!snap.ddz.canPlaySelected"
          @click="act('play')"
        >
          {{
            snap.ddz.selectedPatternLabel && !snap.ddz.canPlaySelected
              ? '压不过上家'
              : snap.ddz.selectedPatternLabel
                ? `出牌 · ${snap.ddz.selectedPatternLabel}`
                : snap.ddz.selectedCount > 0
                  ? `已选 ${snap.ddz.selectedCount} 张（牌型不合）`
                  : '请选择手牌'
          }}
        </button>
      </div>
      <div v-else class="tt-action-strip">
        <span class="tt-claim-label">{{ cleanLabel(snap.ruleHint) }}</span>
        <button type="button" class="tt-chip" @click="act('restart')">重开</button>
      </div>
    </div>

    <!-- 3. 麻将纯 3D 红木牌尺操作圆章 -->
    <div v-else-if="snap.stage === 'playing' && snap.mj" class="tt-bottom-dock passthrough">
      <div v-if="snap.mj.phase === 'claiming' && snap.mj.isMyClaim && snap.mj.claimTile !== null" class="tt-action-strip claim">
        <span class="tt-claim-label">{{ snap.mj.claimFromName }} 打出 {{ MJ_TILE_META[snap.mj.claimTile].fullName }}</span>
        <button
          v-for="(opt, idx) in snap.mj.claimOptions"
          :key="idx"
          type="button"
          class="tt-mj-btn"
          :class="opt.kind"
          @click="act('claim', opt)"
        >
          {{ claimLabel(opt.kind, opt.tiles, snap.mj.claimTile) }}
        </button>
        <button type="button" class="tt-mj-btn pass" @click="act('claim', null)">过</button>
      </div>
      <div v-else-if="snap.mj.phase === 'claiming'" class="tt-action-strip">
        <span class="tt-claim-label">{{ snap.turnText }}</span>
      </div>
      <div v-else class="tt-action-strip">
        <div v-if="snap.mj.currentTingList.length > 0" class="tt-ting-inline">
          听牌
          <span v-for="h in snap.mj.currentTingList.slice(0, 5)" :key="h.tile" class="tt-ting-tag">
            {{ MJ_TILE_META[h.tile].fullName }}<i>余{{ h.remain }}</i>
          </span>
        </div>
        <span v-else-if="snap.mj.claimTile !== null" class="tt-claim-label">{{ snap.mj.claimFromName }} 打出 {{ MJ_TILE_META[snap.mj.claimTile].fullName }}</span>
        <span v-else class="tt-inline-tip">{{ cleanLabel(snap.ruleHint) }}</span>
        <button v-if="snap.mj.canZimo" type="button" class="tt-mj-btn hu" @click="act('zimo')">自摸</button>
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
        <button v-if="snap.canHint" type="button" class="tt-chip" @click="act('hint')">支招</button>
        <button
          v-if="snap.mj.isMyTurn && snap.mj.selectedIdx !== null"
          type="button"
          class="tt-launch-btn compact"
          @click="act('discardSelected')"
        >
          打出{{ MJ_TILE_META[snap.mj.hand[snap.mj.selectedIdx]].fullName }}
        </button>
        <button type="button" class="tt-chip" @click="act('restart')">重开</button>
      </div>
    </div>

    <!-- 4. 棋类与台球对局：单行极简胶囊 -->
    <div v-else-if="snap.stage === 'playing'" class="tt-bottom-dock passthrough">
      <button v-if="snap.confirmLabel" type="button" class="tt-confirm-btn" @click="act('confirm')">
        {{ cleanLabel(snap.confirmLabel) }}
      </button>
      <div class="tt-board-ctrl-bar">
        <template v-if="snap.activeGame === 'checkers' && (!snap.isMultiplayer || snap.mySeat === 0)">
          <button type="button" class="tt-chip" :class="{ active: snap.checkersPlayerCount === 2 }" @click="act('setPlayers', 2)">2人</button>
          <button type="button" class="tt-chip" :class="{ active: snap.checkersPlayerCount === 3 }" @click="act('setPlayers', 3)">3人</button>
          <button type="button" class="tt-chip" :class="{ active: snap.checkersPlayerCount === 6 }" @click="act('setPlayers', 6)">6人</button>
          <button
            v-if="snap.checkers"
            type="button"
            class="tt-chip"
            :class="{ active: snap.checkers.aiFast }"
            title="加快 AI 连跳回合节奏"
            @click="act('toggleAiFast')"
          >
            {{ snap.checkers.aiFast ? '倍速' : '常速' }}
          </button>
        </template>
        <button v-if="snap.activeGame === 'gomoku'" type="button" class="tt-chip" :class="{ active: snap.gomokuConfirmMode }" @click="act('toggleConfirm')">
          防误触{{ snap.gomokuConfirmMode ? '开' : '关' }}
        </button>
        <button v-if="snap.vsAi !== undefined && !snap.isMultiplayer" type="button" class="tt-chip" @click="act('toggleAi')">
          {{ snap.vsAi ? '人机' : '同屏' }}
        </button>
        <button
          v-if="snap.activeGame === 'billiards'"
          type="button"
          class="tt-chip"
          :class="{ active: snap.cameraMode === 'topdown' }"
          title="切换随杆视角 / 俯瞰全景（快捷键 V）"
          @click="useCameraControl"
        >
          {{ snap.cameraMode === 'scenic' ? '俯瞰全景' : '随杆视角' }}
        </button>
        <template v-if="snap.activeGame === 'billiards' && snap.billiards && snap.billiards.isMyShot">
          <button
            v-if="snap.billiards.ballInHand"
            type="button"
            class="tt-chip primary"
            title="点击后可在绿绒台面任意合法空位重摆母球"
            @click="act('togglePlaceCue')"
          >
            摆自由球
          </button>
          <button type="button" class="tt-chip" title="左微调瞄准（←）" @click="act('aimNudge', -1)">◀</button>
          <input
            type="range"
            min="10"
            max="100"
            step="1"
            class="tt-power-range"
            :value="Math.round(snap.billiards.power * 100)"
            @input="onPowerInput"
          />
          <span class="tt-inline-tip" style="display:inline">{{ Math.round(snap.billiards.power * 100) }}%</span>
          <button type="button" class="tt-chip" title="右微调瞄准（→）" @click="act('aimNudge', 1)">▶</button>
        </template>
        <button v-if="snap.canHint" type="button" class="tt-chip" @click="act('hint')">支招</button>
        <button v-if="snap.canUndo" type="button" class="tt-chip" @click="act('undo')">悔棋</button>
        <button type="button" class="tt-chip" @click="act('restart')">重开</button>
        <span class="tt-inline-tip">{{ cleanLabel(snap.ruleHint) }}</span>
      </div>
    </div>
  </div>
</template>
