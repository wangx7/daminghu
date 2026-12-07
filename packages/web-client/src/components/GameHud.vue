<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  FESTIVAL_LABELS,
  FESTIVAL_ORDER,
  FIREWORK_TOOLS,
  FIREWORK_TOOL_MAP,
  PLAYER_ACTIONS,
  QUICK_CHAT_PHRASES,
  ROOFTOP_VIEWPOINTS,
  SCENE_PRESETS,
  SEASON_LABELS,
  SEASON_ORDER,
  SEASON_SKINS,
  SKIN_MAP,
  TIME_PERIOD_LABELS,
  TIME_PERIOD_ORDER,
  WEATHER_LABELS,
  WEATHER_ORDER,
  WEAPON_CATALOG,
  WEAPON_MAP,
  detectDefaultSkinId,
  type BgmScene,
  type EquippedFireworkId,
  type EquippedWeaponId,
  type GameMode,
  type GraphicsQuality,
  type MoonPhaseKey,
  type PerfStats,
  type PlayerActionId,
  type QuizCategory,
  type RoomMode,
  type SkinId,
} from '@daminghu/shared';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { useGameStore, type GarageTab } from '../stores/gameStore';
import { useMinimap } from '../composables/useMinimap';
import MobileControls from './MobileControls.vue';
import HudIcon from './HudIcon.vue';
import PlayerAvatar from './PlayerAvatar.vue';
import {
  FIREWORK_ICON_MAP,
  PLAYER_ACTION_ICON_MAP,
  cleanUiText,
  getVehicleIcon,
} from '../utils/hudIcons';
import { STORAGE_KEYS, readNumber, writeStorage } from '../utils/storage';

const Showcase3D = defineAsyncComponent(() => import('./Showcase3D.vue'));
const QuizModal = defineAsyncComponent(() => import('./QuizModal.vue'));
const DivinationModal = defineAsyncComponent(() => import('./DivinationModal.vue'));
const MultiplayerPanel = defineAsyncComponent(() => import('./MultiplayerPanel.vue'));
const ProfilePanel = defineAsyncComponent(() => import('./ProfilePanel.vue'));
const MatchResultModal = defineAsyncComponent(() => import('./MatchResultModal.vue'));
const TabletopOverlayHud = defineAsyncComponent(() => import('./boardgames/TabletopOverlayHud.vue'));

const props = defineProps<{
  game: DamingLakeGame | null;
}>();

const store = useGameStore();
const {
  minimapCanvas,
  fullMapCanvas,
  hoveredMapLandmark,
  handleFullMapMove,
  handleFullMapClick,
} = useMinimap(() => props.game, store);

const MOON_QUICK_OPTIONS: Array<{ key: MoonPhaseKey | null; label: string }> = [
  { key: null, label: '真实月相' },
  { key: 'waxing_crescent', label: '蛾眉月' },
  { key: 'first_quarter', label: '上弦月' },
  { key: 'full', label: '满月' },
  { key: 'new', label: '新月星河' },
];

const bgmVol = ref(26);
bgmVol.value = readNumber(STORAGE_KEYS.bgmVolume, 0, 100) ?? bgmVol.value;
watch(
  () => [props.game, bgmVol.value] as const,
  ([game, vol]) => {
    game?.setBgmVolume(vol / 100);
  },
  { immediate: true },
);

const aimSensitivity = ref(100);
aimSensitivity.value = readNumber(STORAGE_KEYS.aimSensitivity, 40, 240) ?? aimSensitivity.value;
watch(
  () => [props.game, aimSensitivity.value] as const,
  ([game, percent]) => {
    game?.setAimSensitivity(percent / 100);
  },
  { immediate: true },
);
function saveAimSensitivity() {
  writeStorage(STORAGE_KEYS.aimSensitivity, String(aimSensitivity.value));
}

const QUALITY_OPTIONS: ReadonlyArray<{
  id: GraphicsQuality;
  label: string;
  tag: string;
  desc: string;
}> = [
  { id: 'low', label: '流畅节能', tag: '省电稳帧', desc: '1.15x 渲染 · 基础阴影 · 低功耗长续航' },
  { id: 'medium', label: '均衡高清', tag: '主流手机', desc: '1.55x 渲染 · 1024 柔化阴影 · 细腻水波' },
  { id: 'high', label: '臻享超清', tag: '超清推荐', desc: '2.0x 超清 · 2048 软阴影 · 4x MSAA · 动态稳 60 帧' },
  { id: 'ultra', label: '极致原画', tag: '旗舰满血', desc: '2.5x 原画 · 全量植被光影 · 影院级夜景辉光' },
];

const chatDraft = ref('');
const chatInputRef = ref<HTMLInputElement | null>(null);
const keyboardOffsetPx = ref(0);
const equippedFirework = computed(() =>
  store.hud.fireworkId ? FIREWORK_TOOL_MAP[store.hud.fireworkId] : null,
);

function handlePlayerAction(actionId: PlayerActionId) {
  props.game?.triggerPlayerAction(actionId);
  store.garageOpen = false;
}

function handleFireworkSelect(toolId: EquippedFireworkId) {
  props.game?.setFireworkTool(toolId);
  store.garageOpen = false;
}

function handleRooftopTeleport(vpId: string) {
  props.game?.teleportToRooftop(vpId);
  store.garageOpen = false;
}

function isActionActive(actionId: PlayerActionId): boolean {
  if (actionId === 'sit') return store.hud.sittingAnywhere;
  return store.hud.activeEmote === actionId;
}

function updateKeyboardOffset() {
  if (typeof window === 'undefined' || !window.visualViewport) {
    keyboardOffsetPx.value = 0;
    return;
  }
  const vv = window.visualViewport;
  const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
  keyboardOffsetPx.value = inset > 40 ? inset : 0;
}

function openChatComposer() {
  store.chatOpen = true;
  updateKeyboardOffset();
  nextTick(() => {
    chatInputRef.value?.focus({ preventScroll: true });
  });
}

function closeChatComposer() {
  chatInputRef.value?.blur();
  store.chatOpen = false;
  keyboardOffsetPx.value = 0;
}

function toggleChatComposer() {
  if (store.chatOpen) closeChatComposer();
  else openChatComposer();
}

function submitChatMessage(overrideText?: string) {
  const raw = (overrideText ?? chatDraft.value).trim();
  if (!raw) {
    closeChatComposer();
    return;
  }
  props.game?.sendChatMessage(raw, store.playerNickname);
  chatDraft.value = '';
  closeChatComposer();
}

const perfVisible = ref(
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('perf') === '1',
);
const perfStats = ref<PerfStats | null>(null);
let perfTimer: number | null = null;

function syncPerfPolling() {
  if (perfTimer !== null) {
    window.clearInterval(perfTimer);
    perfTimer = null;
  }
  if (!perfVisible.value) {
    perfStats.value = null;
    return;
  }
  perfStats.value = props.game?.getPerfStats() ?? null;
  perfTimer = window.setInterval(() => {
    perfStats.value = props.game?.getPerfStats() ?? null;
  }, 250);
}

function togglePerfOverlay() {
  perfVisible.value = !perfVisible.value;
  syncPerfPolling();
}

// 左侧王者荣耀 3D 英雄展台预览状态
const defaultSeasonSkinId = detectDefaultSkinId();
const previewSkinId = ref<SkinId>(store.hud.skinId);
const previewWeaponId = ref<EquippedWeaponId>(store.hud.weaponId);

watch(
  () => store.hud.skinId,
  (id) => {
    if (!store.garageOpen) previewSkinId.value = id;
  },
);

const currentSkin = computed(() => SKIN_MAP[store.hud.skinId]);
const previewSkin = computed(() => SKIN_MAP[previewSkinId.value]);
const previewWeapon = computed(() => (previewWeaponId.value ? WEAPON_MAP[previewWeaponId.value] : null));
const equippedWeapon = computed(() => (store.hud.weaponId ? WEAPON_MAP[store.hud.weaponId] : null));
const hpPercent = computed(() =>
  Math.round(Math.max(0, Math.min(1, store.hud.hp / Math.max(1, store.hud.maxHp))) * 100),
);

const showCrosshair = computed(
  () =>
    !!equippedWeapon.value &&
    !store.garageOpen &&
    !store.landmarksOpen &&
    !store.activeQuiz &&
    !store.postcard &&
    !store.matchResult &&
    !store.hud.directorActive,
);

function startDesktopFire() {
  props.game?.setVirtualFire(true);
}
function stopDesktopFire() {
  props.game?.setVirtualFire(false);
}

const isOnlineRoom = computed(() => store.room.status === 'connected');
const isOnlinePlaying = computed(() => isOnlineRoom.value && store.room.phase === 'playing');
const onlineHumanCount = computed(() => store.room.members.filter((m) => !m.isBot).length);
const isFullscreen = ref(false);

function syncFullscreenState() {
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  isFullscreen.value = !!(document.fullscreenElement || doc.webkitFullscreenElement);
}

async function toggleFullscreen() {
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => Promise<void> | void;
  };
  const el = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };

  try {
    if (document.fullscreenElement || doc.webkitFullscreenElement) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      syncFullscreenState();
      return;
    }

    if (el.requestFullscreen) {
      await el.requestFullscreen();
    } else if (el.webkitRequestFullscreen) {
      await el.webkitRequestFullscreen();
    } else {
      store.showNotice(
        '全屏提示',
        'iPhone Safari 可点击底部分享按钮选择「添加到主屏幕」，即可享受无地址栏沉浸全屏！',
      );
      return;
    }

    syncFullscreenState();
  } catch {
    store.showNotice('全屏提示', '当前浏览器未能进入全屏，可继续在横屏或竖屏下游玩。');
  }
}

const matchTimerText = computed(() => {
  const sec = isOnlinePlaying.value ? store.room.timeRemainingSec : store.hud.scoreboard.timeRemainingSec;
  const s = Math.ceil(sec);
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
});

function clearRoomQueryParam() {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room');
      window.history.replaceState(null, '', url.toString());
    }
  } catch {
    // ignore
  }
}

function acceptPendingInvite() {
  const code = store.pendingInviteCode;
  if (!code) return;
  store.pendingInviteCode = '';
  clearRoomQueryParam();
  props.game?.joinMultiplayerRoom(code, store.playerNickname);
  openGarage('multiplayer');
}

function dismissPendingInvite() {
  store.pendingInviteCode = '';
  clearRoomQueryParam();
}

function sendPhrase(phrase: string) {
  submitChatMessage(phrase);
}

// 儿童护眼防沉迷计时器
let playSeconds = 0;
let guardianTimer: number | null = null;

function handleGlobalEsc(e: KeyboardEvent) {
  if (e.code === 'F3' && !e.isComposing) {
    e.preventDefault();
    togglePerfOverlay();
    return;
  }
  if (e.code === 'Enter' && !e.isComposing && !store.chatOpen) {
    const tag = (e.target as HTMLElement | null)?.tagName;
    const anyOtherModal =
      store.garageOpen ||
      store.landmarksOpen ||
      store.divinationOpen ||
      store.magicArenaOpen ||
      !!store.activeQuiz ||
      !!store.postcard ||
      !!store.matchResult;
    if (!anyOtherModal && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'BUTTON') {
      e.preventDefault();
      openChatComposer();
      return;
    }
  }
  if (e.code !== 'Escape' || e.isComposing) return;
  if (store.chatOpen) {
    closeChatComposer();
    return;
  }
  if (store.magicArenaOpen) {
    props.game?.leaveHuxinMagicArena();
    store.magicArenaOpen = false;
    return;
  }
  if (store.divinationOpen || store.activeQuiz) return;
  if (store.matchResult) {
    store.setMatchResult(null);
    return;
  }
  if (store.postcard) {
    store.postcard = null;
    return;
  }
  if (store.landmarksOpen) {
    store.landmarksOpen = false;
    return;
  }
  if (store.garageOpen) {
    store.garageOpen = false;
  }
}

onMounted(() => {
  document.addEventListener('fullscreenchange', syncFullscreenState);
  document.addEventListener('webkitfullscreenchange', syncFullscreenState);
  window.addEventListener('keydown', handleGlobalEsc);
  window.visualViewport?.addEventListener('resize', updateKeyboardOffset);
  window.visualViewport?.addEventListener('scroll', updateKeyboardOffset);
  syncPerfPolling();
  guardianTimer = window.setInterval(() => {
    if (document.hidden || !store.antiAddictionEnabled || store.activeQuiz) return;
    playSeconds++;
    if (playSeconds >= store.antiAddictionMinutes * 60) {
      playSeconds = 0;
      store.requestQuiz({
        title: '明湖书院 · 护眼防沉迷小测验',
        subtitle: `已畅游 ${store.antiAddictionMinutes} 分钟，活动一下眼睛并答对 2 题继续玩吧`,
        requiredCount: 2,
        mandatory: true,
        onSuccess: () => store.showNotice('护眼通关', '太棒啦！继续畅游大明湖吧～'),
      });
    }
  }, 1000);
});

onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', syncFullscreenState);
  document.removeEventListener('webkitfullscreenchange', syncFullscreenState);
  window.removeEventListener('keydown', handleGlobalEsc);
  window.visualViewport?.removeEventListener('resize', updateKeyboardOffset);
  window.visualViewport?.removeEventListener('scroll', updateKeyboardOffset);
  stopDesktopFire();
  if (perfTimer !== null) window.clearInterval(perfTimer);
  if (guardianTimer !== null) window.clearInterval(guardianTimer);
});

function openGarage(tab: GarageTab = 'modes') {
  previewSkinId.value = store.hud.skinId;
  previewWeaponId.value = store.hud.weaponId;
  store.garageTab = tab;
  store.garageOpen = true;
}

function handleSkinAction(id: SkinId) {
  previewSkinId.value = id;
  if (store.unlockedSkins.includes(id)) {
    props.game?.setSkin(id);
    return;
  }
  const skin = SKIN_MAP[id];
  store.requestQuiz({
    title: `解锁华服 · ${skin.name}`,
    subtitle: '答对 1 道趣味古诗/数学题即可免费穿戴',
    requiredCount: 1,
    mandatory: false,
    onSuccess: () => {
      store.unlockSkin(id);
      props.game?.setSkin(id);
    },
  });
}

function handleWeaponAction(id: EquippedWeaponId) {
  previewWeaponId.value = id;
  if (id === null) {
    props.game?.setWeapon(null);
    store.showNotice('已收起兵器', '空手轻松漫游大明湖');
    return;
  }
  if (store.unlockedWeapons.includes(id)) {
    props.game?.setWeapon(id);
    return;
  }
  const w = WEAPON_MAP[id];
  store.requestQuiz({
    title: `解锁免费兵器 · ${w.name}`,
    subtitle: '答对 1 道趣味古诗/数学题即可立即上手（支持对战与打鸟抓鱼）',
    requiredCount: 1,
    mandatory: false,
    onSuccess: () => {
      store.unlockWeapon(id);
      props.game?.setWeapon(id);
      store.showNotice('兵器解锁', `已装备「${w.name}」，随时畅享水战与捕猎！`);
    },
  });
}

/** 一键拔枪进入战斗态（放烟花、坐游乐设施、自由漫游时皆可零门槛秒切主武器） */
function quickDrawCombatWeapon() {
  if (!store.unlockedWeapons.includes('spring_blaster')) {
    store.unlockWeapon('spring_blaster');
  }
  const equipped = props.game?.equipPreferredWeapon() ?? 'spring_blaster';
  if (!store.unlockedWeapons.includes(equipped)) {
    store.unlockWeapon(equipped);
  }
  previewWeaponId.value = equipped;
}

function selectMode(mode: GameMode) {
  if (isOnlineRoom.value && mode !== 'roam') {
    props.game?.leaveMultiplayerRoom();
    store.showNotice('已切至单人挑战', '已自动退出联机房间并开启本地试炼');
  }
  if (mode !== 'roam' && !store.unlockedWeapons.includes('spring_blaster')) {
    store.unlockWeapon('spring_blaster');
  }
  props.game?.setGameMode(mode);
  store.garageOpen = false;
}

/** 局内左上角一键无缝切换单机模式（游乐场/烟花/漫游/对战来去自如，不弹窗阻断） */
function quickSelectSoloMode(mode: GameMode) {
  if (mode !== 'roam' && !store.unlockedWeapons.includes('spring_blaster')) {
    store.unlockWeapon('spring_blaster');
  }
  props.game?.setGameMode(mode);
}

/** 联机房主局内一键无缝切房间模式 */
function quickSelectOnlineMode(mode: RoomMode) {
  if (!store.room.isHost) return;
  if (mode !== 'coop_roam' && !store.unlockedWeapons.includes('spring_blaster')) {
    store.unlockWeapon('spring_blaster');
  }
  props.game?.updateRoomConfig({ mode });
  if (mode !== 'coop_roam' && store.room.phase !== 'playing') {
    props.game?.startMultiplayerMatch();
  }
}

function toggleGuestSparring() {
  if (store.hud.weaponId !== null) {
    props.game?.setWeapon(null);
  } else {
    quickDrawCombatWeapon();
  }
}

function triggerSampleQuiz() {
  store.requestQuiz({
    title: '明湖书院 · 状元趣味闯关',
    subtitle: '体验古诗与数学趣味出题',
    requiredCount: 1,
    mandatory: false,
    onSuccess: () => store.showNotice('状元闯关', '答对啦！大明湖小状元真厉害！'),
  });
}

function setQuizCategory(cat: QuizCategory) {
  store.quizCategory = cat;
}

function selectBgmScene(scene: BgmScene) {
  props.game?.setBgmScene(scene);
}

function selectQuality(level: GraphicsQuality) {
  props.game?.setQuality(level);
  writeStorage(STORAGE_KEYS.quality, level);
}

function onVolumeChange() {
  props.game?.setBgmVolume(bgmVol.value / 100);
  writeStorage(STORAGE_KEYS.bgmVolume, String(bgmVol.value));
}

function takePostcard() {
  if (!props.game) return;
  store.garageOpen = false;
  store.postcard = props.game.capturePostcardImage();
}

function downloadPostcard() {
  if (!store.postcard) return;
  const a = document.createElement('a');
  a.href = store.postcard.dataUrl;
  a.download = store.postcard.filename;
  a.click();
}
</script>

<template>
  <div
    class="hud-layer"
    :class="{
      'in-dialogue': store.divinationOpen,
      'in-tabletop': store.magicArenaOpen,
    }"
  >
    <!-- 受击红边闪屏提示 -->
    <div v-if="store.playerHurtFlash" class="hurt-vignette" />

    <!-- 屏幕中央动态准星 + 实时锁敌距离/血条 + 命中叉 + 伤害飘字 -->
    <div
      v-if="showCrosshair && equippedWeapon"
      class="aim-crosshair"
      :class="[
        equippedWeapon.id,
        {
          bloom: store.hud.weaponCooldownRatio > 0.15,
          locked: !!store.hud.aimTarget,
          'locked-enemy': store.hud.aimTarget?.kind === 'enemy',
          'locked-wildlife': store.hud.aimTarget?.kind === 'wildlife',
        },
      ]"
    >
      <span class="ch-tick ch-t" />
      <span class="ch-tick ch-b" />
      <span class="ch-tick ch-l" />
      <span class="ch-tick ch-r" />
      <span class="ch-dot" />
      <span v-if="equippedWeapon.id === 'lotus_mortar'" class="ch-arc" />
      <span v-if="store.hud.aimTarget" class="ch-lock-ring" />

      <div v-if="store.hud.aimTarget" class="aim-target-tag" :class="store.hud.aimTarget.kind">
        <span class="aim-target-name">{{ store.hud.aimTarget.name }} · {{ store.hud.aimTarget.distance }}m</span>
        <div v-if="store.hud.aimTarget.hpRatio !== undefined" class="aim-target-hp">
          <i :style="{ width: `${Math.round(Math.max(0, Math.min(1, store.hud.aimTarget.hpRatio)) * 100)}%` }" />
        </div>
      </div>

      <div
        v-if="store.hitFeedback"
        :key="store.hitFeedback.id"
        class="hit-marker"
        :class="{ kill: store.hitFeedback.eliminated }"
      >
        <i class="hm-a" />
        <i class="hm-b" />
        <span class="hit-dmg">
          {{ store.hitFeedback.kind === 'wildlife' ? '+1' : `-${store.hitFeedback.damage}` }}
        </span>
      </div>
    </div>

    <!-- 左上角：王者荣耀召唤师铭牌 + 生命条 + 一键多玩法秒切条 -->
    <div class="hud-tl-stack">
      <div class="hud-tl interactive" title="点击编辑个人名帖与头像" @click="openGarage('profile')">
        <PlayerAvatar
          :nickname="store.playerNickname"
          :preset="store.playerAvatarPreset"
          :custom-data-url="store.playerCustomAvatar"
          size="md"
        />
        <div class="player-meta">
          <div class="player-name-row">
            <span class="player-nick">{{ store.playerNickname }}</span>
            <span class="skin-pill">{{ store.playerTitle || (equippedWeapon ? equippedWeapon.name.slice(0, 4) : currentSkin.name) }}</span>
          </div>
          <div class="tl-hp-row">
            <div class="tl-hp-track" :class="{ low: store.hud.hp <= 35 }">
              <i :style="{ width: `${hpPercent}%` }" />
            </div>
            <span class="coord-line">
              {{ store.hud.hp }}HP · 印章 {{ store.hud.visitedIds.length }}/{{ store.hud.totalLandmarks }}
            </span>
          </div>
        </div>
      </div>

      <!-- 局内全地形一键切模式（游乐场/湖畔/屋顶放烟花皆可直接秒切对战或漫游） -->
      <div v-if="!isOnlineRoom" class="hud-mode-strip interactive" role="toolbar" aria-label="快捷玩法切换">
        <button
          class="mode-quick-chip"
          :class="{ active: store.hud.scoreboard.mode === 'roam' }"
          @click="quickSelectSoloMode('roam')"
        >
          <HudIcon name="compass" size="xs" />
          <span>漫游</span>
        </button>
        <button
          class="mode-quick-chip"
          :class="{ active: store.hud.scoreboard.mode === 'practice_solo' }"
          @click="quickSelectSoloMode('practice_solo')"
        >
          <HudIcon name="swords" size="xs" />
          <span>单排</span>
        </button>
        <button
          class="mode-quick-chip"
          :class="{ active: store.hud.scoreboard.mode === 'practice_team' }"
          @click="quickSelectSoloMode('practice_team')"
        >
          <HudIcon name="flag" size="xs" />
          <span>4v4</span>
        </button>
        <button
          class="mode-quick-chip"
          :class="{ active: store.hud.scoreboard.mode === 'hunt' }"
          @click="quickSelectSoloMode('hunt')"
        >
          <HudIcon name="bird" size="xs" />
          <span>捕猎</span>
        </button>
      </div>

      <div v-else class="hud-mode-strip interactive" role="toolbar" aria-label="联机快捷切换">
        <template v-if="store.room.isHost">
          <button
            class="mode-quick-chip"
            :class="{ active: store.room.config.mode === 'coop_roam' }"
            @click="quickSelectOnlineMode('coop_roam')"
          >
            <HudIcon name="lotus" size="xs" />
            <span>同游</span>
          </button>
          <button
            class="mode-quick-chip"
            :class="{ active: store.room.config.mode === 'ffa' }"
            @click="quickSelectOnlineMode('ffa')"
          >
            <HudIcon name="swords" size="xs" />
            <span>混战</span>
          </button>
          <button
            class="mode-quick-chip"
            :class="{ active: store.room.config.mode === 'team' }"
            @click="quickSelectOnlineMode('team')"
          >
            <HudIcon name="flag" size="xs" />
            <span>团战</span>
          </button>
        </template>
        <template v-else>
          <button class="mode-quick-chip active" @click="openGarage('multiplayer')">
            <HudIcon name="globe" size="xs" />
            <span>房 {{ store.room.roomCode }}</span>
          </button>
          <button class="mode-quick-chip" :class="{ active: !!equippedWeapon }" @click="toggleGuestSparring">
            <HudIcon :name="equippedWeapon ? 'stow' : 'swords'" size="xs" />
            <span>{{ equippedWeapon ? '收枪' : '拔枪切磋' }}</span>
          </button>
        </template>
      </div>
    </div>

    <!-- F3 / 画质页可开关的轻量帧率监测条 -->
    <div v-if="perfVisible && perfStats" class="perf-hud">
      <span>FPS {{ perfStats.fps }} ({{ perfStats.frameMs }}ms · P95 {{ perfStats.p95Ms }}ms)</span>
      <span>DC {{ perfStats.calls }} · Tris {{ (perfStats.triangles / 1000).toFixed(0) }}k · Trees {{ perfStats.visibleTrees }}</span>
      <span>Quality {{ perfStats.quality.toUpperCase() }} · Bloom {{ perfStats.bloomActive ? 'ON' : 'OFF' }}{{ perfStats.jsHeapMB !== null ? ` · Heap ${perfStats.jsHeapMB}MB` : '' }}</span>
    </div>

    <!-- 顶部中央：王者荣耀鎏金对局顶栏与击败播报 -->
    <div class="hud-tc">
      <div v-if="isOnlinePlaying && store.room.config.mode === 'team'" class="scoreboard-bar">
        <div class="team-score red">
          <span>超然红</span>
          <strong>{{ store.room.redScore }}</strong>
        </div>
        <div class="match-timer">
          <HudIcon name="swords" size="xs" />
          <span>{{ matchTimerText }}</span>
        </div>
        <div class="team-score blue">
          <strong>{{ store.room.blueScore }}</strong>
          <span>历下蓝</span>
        </div>
      </div>

      <div v-else-if="isOnlinePlaying && store.room.config.mode === 'ffa'" class="hunt-bar">
        <span class="ico-inline"><HudIcon name="swords" size="xs" /> 个人混战</span>
        <span class="ico-inline"><HudIcon name="timer" size="xs" /> {{ matchTimerText }}</span>
        <span class="ico-inline"><HudIcon name="heart" size="xs" /> {{ store.hud.hp }}</span>
      </div>

      <div v-else-if="store.hud.scoreboard.mode === 'hunt'" class="hunt-bar">
        <span class="ico-inline"><HudIcon name="bird" size="xs" /> 惊鸟 {{ store.hud.scoreboard.birdsCaught }}</span>
        <span class="ico-inline"><HudIcon name="fish" size="xs" /> 锦鲤 {{ store.hud.scoreboard.fishCaught }}</span>
      </div>

      <div
        v-else-if="store.hud.scoreboard.mode === 'practice_solo' || store.hud.scoreboard.mode === 'practice_team'"
        class="scoreboard-bar"
      >
        <div class="team-score red">
          <span>超然红</span>
          <strong>{{ store.hud.scoreboard.redScore }}</strong>
        </div>
        <div class="match-timer">
          <HudIcon name="swords" size="xs" />
          <span>{{ matchTimerText }}</span>
        </div>
        <div class="team-score blue">
          <strong>{{ store.hud.scoreboard.blueScore }}</strong>
          <span>历下蓝</span>
        </div>
      </div>

      <!-- URL 邀请扫码进房横幅 -->
      <div v-if="store.pendingInviteCode && !isOnlineRoom" class="invite-banner interactive">
        <span>好友邀你开黑 <b>{{ store.pendingInviteCode }}</b></span>
        <button class="primary-btn" @click="acceptPendingInvite">立即进房</button>
        <button class="unequip-btn" @click="dismissPendingInvite">忽略</button>
      </div>

      <div v-if="store.killFeed.length" class="kill-feed">
        <div v-for="item in store.killFeed" :key="item.id" class="kill-item" :class="item.team">
          {{ item.text }}
        </div>
      </div>

      <div v-if="store.chatBubbles.length" class="kill-feed">
        <div v-for="c in store.chatBubbles" :key="c.id" class="chat-feed-item">
          <b>{{ c.senderName }}：</b>{{ c.text }}
        </div>
      </div>
    </div>

    <!-- 中心提示 Toast -->
    <div v-if="store.notice" class="notice-toast">
      <strong>{{ cleanUiText(store.notice.title) }}</strong>
      <span>{{ cleanUiText(store.notice.body) }}</span>
    </div>

    <!-- 右上角：王者荣耀鎏金切角雷达小地图 + 快捷工具 + 万象玩法大厅 -->
    <div class="hud-tr">
      <div class="minimap-card interactive" title="点击展开大明湖全景舆图与地标传送" @click="store.landmarksOpen = true">
        <canvas ref="minimapCanvas" class="minimap-canvas" width="352" height="150" />
        <span class="minimap-caption">明湖舆图</span>
      </div>
      <div class="tr-btn-row">
        <button
          class="mp-chat-toggle mobile-fs-btn"
          :aria-label="isFullscreen ? '退出全屏' : '进入全屏'"
          :title="isFullscreen ? '退出全屏' : '进入全屏'"
          @click="toggleFullscreen"
        >
          <HudIcon :name="isFullscreen ? 'fullscreen-exit' : 'fullscreen-enter'" />
        </button>
        <button
          class="mp-chat-toggle"
          :class="{ active: store.chatOpen }"
          aria-label="发送头顶气泡文字"
          title="聊天打字（Enter，文字从角色头顶冒出）"
          @click="toggleChatComposer"
        >
          <HudIcon name="chat" />
        </button>
        <button
          class="garage-entry-btn"
          :class="{ online: isOnlineRoom }"
          @click="openGarage(isOnlineRoom ? 'multiplayer' : 'modes')"
        >
          <span v-if="isOnlineRoom" class="online-dot" />
          <HudIcon :name="isOnlineRoom ? 'globe' : 'emblem'" size="sm" />
          <span>{{ isOnlineRoom ? `开黑 · ${onlineHumanCount}人` : '万象玩法' }}</span>
        </button>
      </div>
    </div>

    <!-- 自由打字头顶冒泡聊天条 -->
    <div
      v-if="store.chatOpen"
      class="chat-composer-shell interactive"
      :style="keyboardOffsetPx > 0 ? { bottom: `${keyboardOffsetPx + 8}px` } : undefined"
    >
      <div class="chat-quick-strip">
        <button
          v-for="p in QUICK_CHAT_PHRASES"
          :key="p"
          type="button"
          class="chat-phrase-chip"
          @click="sendPhrase(cleanUiText(p))"
        >
          {{ cleanUiText(p) }}
        </button>
      </div>
      <form class="chat-input-row" @submit.prevent="submitChatMessage()">
        <input
          ref="chatInputRef"
          v-model="chatDraft"
          type="text"
          class="chat-text-input"
          maxlength="36"
          enterkeyhint="send"
          autocomplete="off"
          placeholder="发送局内信号或头顶气泡文字"
          @keydown.esc.stop.prevent="closeChatComposer"
        />
        <button type="submit" class="chat-send-btn">发送</button>
        <button type="button" class="chat-close-btn" aria-label="关闭聊天框" @click="closeChatComposer">
          <HudIcon name="close" size="sm" />
        </button>
      </form>
    </div>

    <!-- 载具仪表（手机端自动贴左上角下方避开方向轮盘） -->
    <div v-if="store.hud.vehicle !== 'foot' || store.hud.isPassenger" class="hud-bl">
      <div class="vehicle-badge">
        <HudIcon :name="getVehicleIcon(store.hud.vehicle, store.hud.boatStyle)" size="md" class="vehicle-badge-ico" />
        <span class="speed-num">{{ store.hud.speedKmh }}</span>
        <div class="vehicle-meta">
          <span>{{ store.hud.isPassenger ? '同乘席位' : `${store.hud.altitude}m` }} · KM/H</span>
          <div v-if="store.hud.vehicle === 'car'" class="nitro-mini-bar">
            <i :style="{ width: `${Math.round(Math.max(0, Math.min(1, store.hud.nitroRatio)) * 100)}%` }" />
          </div>
          <div v-if="isOnlinePlaying && store.room.config.mode !== 'coop_roam' && store.hud.vehicleMaxHp > 0" class="vehicle-hp-bar">
            <i :style="{ width: `${Math.round(Math.max(0, Math.min(1, store.hud.vehicleHp / store.hud.vehicleMaxHp)) * 100)}%` }" />
          </div>
        </div>
      </div>
    </div>

    <!-- 底部中央：乘骑专属控制条（游乐场设施/叮铛车/画舫/游船） -->
    <div v-if="store.hud.activeRideId || store.hud.vehicle === 'boat'" class="ride-control-bar interactive">
      <template v-if="store.hud.activeRideId">
        <span class="ride-badge">
          <HudIcon :name="getVehicleIcon(store.hud.vehicle, store.hud.boatStyle)" size="sm" />
          <span>{{ cleanUiText(store.hud.statusText) }}</span>
          <b v-if="store.hud.activeRideSeatLabel"> · {{ store.hud.activeRideSeatLabel }}</b>
          <em v-if="store.hud.activeRideCapacity"> {{ store.hud.activeRideOccupants }}/{{ store.hud.activeRideCapacity }}人</em>
        </span>
        <button v-if="store.hud.canSwitchRideSeat" class="ride-chip" @click="game?.switchRideSeat()">换座</button>
        <button v-if="store.hud.canToggleRideCamera" class="ride-chip" @click="game?.toggleRideCamera()">
          {{ store.hud.rideFirstPerson ? '全景视角' : '第一人称' }}
        </button>
        <button v-if="store.hud.canLaunchCoaster" class="ride-chip accent" @click="game?.launchRollerCoaster()">
          立即发车
        </button>
        <button v-if="store.hud.canRingDingdangBell" class="ride-chip accent" @click="game?.ringDingdangBell()">
          <HudIcon name="bell" size="xs" />
          <span>摇铃</span>
        </button>
        <button v-if="store.hud.canRingDingdangBell" class="ride-chip" @click="game?.toggleDingdangVoice()">
          <HudIcon :name="store.hud.dingdangVoiceEnabled ? 'volume-on' : 'volume-off'" size="xs" />
          <span>{{ store.hud.dingdangVoiceEnabled ? '唱词开' : '唱词关' }}</span>
        </button>
        <button class="ride-chip exit" @click="game?.leavePublicRide()">下来</button>
      </template>
      <template v-else-if="store.hud.vehicle === 'boat' && !store.hud.isPassenger">
        <span class="ride-badge">
          <HudIcon :name="store.hud.boatStyle === 'swan' ? 'swan' : 'boat'" size="sm" />
          <span>{{ cleanUiText(store.hud.statusText) }}</span>
          <em> {{ store.hud.activeRideOccupants || 1 }}/{{ store.hud.activeRideCapacity || 4 }}人</em>
        </span>
        <button class="ride-chip accent" @click="game?.toggleBoatStyle()">
          <HudIcon :name="store.hud.boatStyle === 'swan' ? 'boat' : 'swan'" size="xs" />
          <span>{{ store.hud.boatStyle === 'swan' ? '换古典木船' : '换天鹅脚踏船' }}</span>
        </button>
      </template>
    </div>

    <div v-if="store.hud.nearPrompt" class="hud-bc" :class="{ 'desktop-only-hint': !store.hud.actionCanAct }">
      <button
        type="button"
        class="context-prompt"
        :class="{ clickable: store.hud.actionCanAct }"
        @click="store.hud.actionCanAct && game?.triggerEAction()"
      >
        <HudIcon v-if="store.hud.actionCanAct" name="sparkle" size="xs" />
        <span>{{ cleanUiText(store.hud.nearPrompt) }}</span>
      </button>
    </div>

    <!-- 右下角桌面端技能与武器快捷切换栏（移动端隐藏并交由 MobileControls 王者轮盘接管） -->
    <div class="hud-br desktop-only-actions">
      <div class="armed-pill interactive">
        <template v-if="equippedWeapon">
          <div class="quick-weapon-slots">
            <button
              v-for="w in WEAPON_CATALOG"
              :key="w.id"
              class="slot-chip"
              :class="{ active: store.hud.weaponId === w.id, locked: !store.unlockedWeapons.includes(w.id) }"
              :title="`${w.name}（快捷键 ${w.slot}）`"
              @click="handleWeaponAction(w.id)"
            >
              <b>{{ w.slot }}</b>
              <span>{{ w.name.slice(0, 2) }}</span>
            </button>
          </div>
          <button class="unequip-btn" title="切换随身烟花 (B)" @click="game?.cycleFireworkTool(false)">
            <HudIcon name="firework" size="xs" />
            <span>烟花</span>
          </button>
          <button class="unequip-btn" @click="handleWeaponAction(null)">收枪</button>
        </template>
        <template v-else-if="equippedFirework">
          <button class="unequip-btn combat-switch" @click="quickDrawCombatWeapon">
            <HudIcon name="swords" size="xs" />
            <span>切战拔枪</span>
          </button>
          <button class="unequip-btn" title="切换烟花款式 (B)" @click="game?.cycleFireworkTool(false)">
            <HudIcon :name="FIREWORK_ICON_MAP[equippedFirework.id]" size="xs" />
            <span>{{ equippedFirework.shortName }} · 换款</span>
          </button>
          <button
            v-if="!store.hud.isNightView"
            class="unequip-btn night-shortcut"
            @click="game?.switchToNightView()"
          >
            <HudIcon name="moon" size="xs" />
            <span>夜景</span>
          </button>
          <button class="unequip-btn" @click="game?.setFireworkTool(null)">收起</button>
        </template>
        <template v-else>
          <button class="unequip-btn combat-switch" @click="quickDrawCombatWeapon">
            <HudIcon name="swords" size="xs" />
            <span>拔枪备战</span>
          </button>
          <button class="unequip-btn" @click="game?.cycleFireworkTool(false)">
            <HudIcon name="firework" size="xs" />
            <span>随身烟花</span>
          </button>
        </template>
      </div>
      <div class="action-cluster">
        <button class="circle-btn jump" @click="game?.triggerJump()">轻功</button>
        <button
          v-if="equippedFirework"
          class="circle-btn fire fw-fire"
          @pointerdown="startDesktopFire"
          @pointerup="stopDesktopFire"
          @pointerleave="stopDesktopFire"
          @pointercancel="stopDesktopFire"
        >
          <span>{{ equippedFirework.holdToFire ? '连发' : '燃放' }}</span>
        </button>
        <button
          v-else-if="equippedWeapon"
          class="circle-btn fire"
          :class="{ cooling: store.hud.weaponCooldownRatio > 0.02 }"
          :style="{ '--cd-deg': `${Math.round(store.hud.weaponCooldownRatio * 360)}deg` }"
          @pointerdown="startDesktopFire"
          @pointerup="stopDesktopFire"
          @pointerleave="stopDesktopFire"
          @pointercancel="stopDesktopFire"
        >
          <span>开火</span>
        </button>
      </div>
    </div>

    <!-- 手机端 / 触控设备专属王者荣耀双轮盘系统 -->
    <MobileControls :game="game" />

    <!-- ===== 王者荣耀「万象天工」玩法与备战大厅 ===== -->
    <div v-if="store.garageOpen" class="modal-backdrop" role="dialog" aria-modal="true" @click.self="store.garageOpen = false">
      <div class="qq-garage">
        <!-- 左侧：王者荣耀 3D 英雄星盘舞台 -->
        <div class="garage-left">
          <div class="garage-brand">
            <span class="brand-tag"><HudIcon name="emblem" size="xs" /> 万象天工 · 英雄备战台</span>
            <template v-if="store.garageTab === 'profile'">
              <h3>{{ store.playerNickname }}</h3>
              <p>{{ store.playerTitle ? `江湖称号：${store.playerTitle} · 华服：${previewSkin.name}` : `当前华服：${previewSkin.name}` }}</p>
            </template>
            <template v-else-if="store.garageTab === 'weapons'">
              <h3>{{ previewWeapon ? previewWeapon.name : '空手漫游姿态' }}</h3>
              <p>{{ previewWeapon ? `${previewWeapon.role} · 华服：${previewSkin.name}` : `穿戴：${previewSkin.name} · 闲庭信步` }}</p>
            </template>
            <template v-else>
              <h3>{{ previewSkin.name }}</h3>
              <p>{{ previewWeapon ? `执掌：${previewWeapon.name}（${previewWeapon.role}）` : equippedFirework ? `手持：${equippedFirework.name}` : '当前姿态：空手漫游（可一键拔枪）' }}</p>
            </template>
          </div>

          <Showcase3D
            :skin-id="previewSkinId"
            :weapon-id="previewWeaponId"
          />

          <div class="garage-stage-actions">
            <button
              class="guofeng-btn"
              :class="{ active: !!equippedWeapon }"
              @click="quickDrawCombatWeapon(); store.garageOpen = false"
            >
              <HudIcon name="swords" size="sm" />
              <span>拔枪迎战</span>
            </button>
            <button
              class="guofeng-btn"
              :class="{ active: !!equippedFirework }"
              @click="game?.cycleFireworkTool(false); store.garageOpen = false"
            >
              <HudIcon name="firework" size="sm" />
              <span>放烟花</span>
            </button>
          </div>

          <div class="garage-left-footer">
            <span class="skin-pill"><HudIcon name="bird" size="xs" /> 惊鸟 {{ store.hud.scoreboard.birdsCaught }}</span>
            <span class="skin-pill"><HudIcon name="fish" size="xs" /> 锦鲤 {{ store.hud.scoreboard.fishCaught }}</span>
            <span class="skin-pill"><HudIcon name="book" size="xs" /> 状元题 {{ store.totalQuizSolved }}</span>
          </div>
        </div>

        <!-- 右侧：王者荣耀鎏金导航栏与功能面板 -->
        <div class="garage-right">
          <div class="garage-tabs-bar">
            <div class="garage-tabs" role="tablist">
              <button :class="{ active: store.garageTab === 'profile' }" @click="store.garageTab = 'profile'">
                <HudIcon name="user" size="sm" />
                <span>个人名帖</span>
              </button>
              <button :class="{ active: store.garageTab === 'modes' }" @click="store.garageTab = 'modes'">
                <HudIcon name="swords" size="sm" />
                <span>万象玩法</span>
              </button>
              <button :class="{ active: store.garageTab === 'multiplayer' }" @click="store.garageTab = 'multiplayer'">
                <HudIcon name="globe" size="sm" />
                <span>组队开黑</span>
              </button>
              <button :class="{ active: store.garageTab === 'weapons' }" @click="store.garageTab = 'weapons'">
                <HudIcon name="bow" size="sm" />
                <span>兵器备战</span>
              </button>
              <button :class="{ active: store.garageTab === 'skins' }" @click="store.garageTab = 'skins'">
                <HudIcon name="crown" size="sm" />
                <span>英雄华服</span>
              </button>
              <button :class="{ active: store.garageTab === 'actions' }" @click="store.garageTab = 'actions'">
                <HudIcon name="firework" size="sm" />
                <span>烟花动作</span>
              </button>
              <button :class="{ active: store.garageTab === 'scene' }" @click="store.garageTab = 'scene'">
                <HudIcon name="sliders" size="sm" />
                <span>画质设置</span>
              </button>
              <button
                :class="{ active: store.garageTab === 'guide' || store.garageTab === 'guardian' }"
                @click="store.garageTab = 'guide'"
              >
                <HudIcon name="book" size="sm" />
                <span>书院攻略</span>
              </button>
            </div>
            <button class="close-btn" aria-label="关闭大厅" @click="store.garageOpen = false">
              <HudIcon name="close" size="sm" />
            </button>
          </div>

          <!-- Tab 0: 个人名帖（昵称 / 称号 / 头像定制） -->
          <div v-if="store.garageTab === 'profile'" class="garage-body">
            <ProfilePanel />
          </div>

          <!-- Tab 1: 万象玩法（王者荣耀风格海报卡片 + 跨场景秒传） -->
          <div v-else-if="store.garageTab === 'modes'" class="garage-body">
            <div class="section-label">核心竞技与探索模式（全地图/游乐场内皆可就地开战，自动收烟花切主武器）</div>
            <div class="hok-mode-grid">
              <div
                class="hok-mode-card crimson"
                :class="{ equipped: store.hud.scoreboard.mode === 'practice_team' }"
                @click="selectMode('practice_team')"
              >
                <div class="hok-mode-top">
                  <span class="hok-mode-kicker">4V4 TEAM BATTLE</span>
                  <span class="hok-tag gold">热门对抗</span>
                </div>
                <strong class="ico-inline"><HudIcon name="flag" size="md" /> 4v4 阵营团战</strong>
                <span class="card-desc">超然红 vs 历下蓝阵营激战，支持边坐摩天轮/过山车边开火，全胶囊体精准受击判定。</span>
                <button class="primary-btn" @click.stop="selectMode('practice_team')">立即开团</button>
              </div>

              <div
                class="hok-mode-card sapphire"
                :class="{ equipped: store.hud.scoreboard.mode === 'practice_solo' }"
                @click="selectMode('practice_solo')"
              >
                <div class="hok-mode-top">
                  <span class="hok-mode-kicker">SOLO ARENA</span>
                  <span class="hok-tag cyan">身法试炼</span>
                </div>
                <strong class="ico-inline"><HudIcon name="swords" size="md" /> 单排觉醒试炼</strong>
                <span class="card-desc">在你当前所在位置（含西北游乐园、湖畔长廊）即时召唤 6 名游侠 AI 实战切磋。</span>
                <button class="primary-btn" @click.stop="selectMode('practice_solo')">开启试炼</button>
              </div>

              <div
                class="hok-mode-card emerald"
                :class="{ equipped: store.hud.scoreboard.mode === 'hunt' }"
                @click="selectMode('hunt')"
              >
                <div class="hok-mode-top">
                  <span class="hok-mode-kicker">LAKE HUNTING</span>
                  <span class="hok-tag jade">休闲趣味</span>
                </div>
                <strong class="ico-inline"><HudIcon name="bird" size="md" /> 湖畔打鸟抓鱼</strong>
                <span class="card-desc">自动装备趁手水系兵器，在荷塘柳岸惊飞白鹭翠鸟、捕捉大明湖红锦鲤。</span>
                <button class="primary-btn" @click.stop="selectMode('hunt')">前往捕猎</button>
              </div>

              <div
                class="hok-mode-card gold"
                :class="{ equipped: store.hud.scoreboard.mode === 'roam' }"
                @click="selectMode('roam')"
              >
                <div class="hok-mode-top">
                  <span class="hok-mode-kicker">OPEN WORLD</span>
                  <span class="hok-tag gold">1:1 实景</span>
                </div>
                <strong class="ico-inline"><HudIcon name="lotus" size="md" /> 自由漫游赏景</strong>
                <span class="card-desc">25 处泉城名胜打卡、游乐园畅玩、屋顶烟花与青云道长问卦，右下角可随时一键拔枪。</span>
                <button class="guofeng-btn active" @click.stop="selectMode('roam')">切换漫游</button>
              </div>
            </div>

            <div class="section-label" style="margin-top: 16px">特色场景传送与水陆空载具</div>
            <div class="hok-quick-grid">
              <button class="hok-quick-tile" @click="game?.teleportTo('ferris'); store.garageOpen = false">
                <span class="qt-ico"><HudIcon name="ferris" size="lg" /></span>
                <div>
                  <strong>西北欢乐游乐园</strong>
                  <small>摩天轮·过山车·海盗船·可对战</small>
                </div>
              </button>
              <button class="hok-quick-tile" @click="game?.enterHuxinMagicArena(true); store.garageOpen = false">
                <span class="qt-ico"><HudIcon name="cube" size="lg" /></span>
                <div>
                  <strong>湖心亭魔方棋牌</strong>
                  <small>象棋·五子棋·麻将·斗地主·台球</small>
                </div>
              </button>
              <button class="hok-quick-tile" :class="{ active: store.hud.vehicle === 'car' }" @click="game?.toggleCar(); store.garageOpen = false">
                <span class="qt-ico"><HudIcon name="car" size="lg" /></span>
                <div>
                  <strong>召唤敞篷跑车</strong>
                  <small>氮气漂移 · 副驾 360° 开火</small>
                </div>
              </button>
              <button class="hok-quick-tile" :class="{ active: store.hud.vehicle === 'heli' }" @click="game?.toggleHeli(); store.garageOpen = false">
                <span class="qt-ico"><HudIcon name="heli" size="lg" /></span>
                <div>
                  <strong>直升机与高空跳伞</strong>
                  <small>4 座空降 · 俯瞰整片大明湖</small>
                </div>
              </button>
              <button class="hok-quick-tile" :class="{ active: store.hud.vehicle === 'bus' }" @click="game?.toggleBus(); store.garageOpen = false">
                <span class="qt-ico"><HudIcon name="tram" size="lg" /></span>
                <div>
                  <strong>泉水叮铛观光车</strong>
                  <small>环湖有轨电车 · 摇铃听曲</small>
                </div>
              </button>
              <button class="hok-quick-tile" @click="takePostcard">
                <span class="qt-ico"><HudIcon name="camera" size="lg" /></span>
                <div>
                  <strong>宣纸诗词明信片</strong>
                  <small>一键生成高清国风留影</small>
                </div>
              </button>
            </div>
          </div>

          <!-- Tab 2: 组队开黑 -->
          <div v-else-if="store.garageTab === 'multiplayer'" class="garage-body">
            <MultiplayerPanel :game="game" />
          </div>

          <!-- Tab 3: 兵器备战 -->
          <div v-else-if="store.garageTab === 'weapons'" class="garage-body">
            <div class="hok-slider-card">
              <label class="stat-row">
                <span class="ico-inline"><HudIcon name="crosshair" size="sm" /> 准星转向灵敏度</span>
                <input v-model.number="aimSensitivity" type="range" min="40" max="240" step="5" @change="saveAimSensitivity" />
                <strong>{{ aimSensitivity }}%</strong>
              </label>
            </div>

            <div class="card-grid" style="margin-top: 12px">
              <div
                v-for="w in WEAPON_CATALOG"
                :key="w.id"
                class="item-card"
                :class="{ equipped: previewWeaponId === w.id }"
                @click="previewWeaponId = w.id"
              >
                <div class="weapon-head">
                  <strong>{{ w.name }}</strong>
                  <span class="hok-tag gold">{{ w.role }}</span>
                </div>
                <span class="card-desc">{{ w.description }}</span>
                <div class="stat-row">
                  <span>伤害</span>
                  <div class="stat-bar"><i :style="{ width: `${Math.min(100, w.damage * 2)}%` }" /></div>
                  <span>{{ w.damage }}</span>
                </div>
                <div class="stat-row">
                  <span>射速</span>
                  <div class="stat-bar"><i :style="{ width: `${Math.min(100, (1 / w.cooldownSec) * 20)}%` }" /></div>
                  <span>{{ (1 / w.cooldownSec).toFixed(1) }}/s</span>
                </div>
                <div class="stat-row">
                  <span>射程</span>
                  <div class="stat-bar"><i :style="{ width: `${Math.min(100, (w.maxRange / 220) * 100)}%` }" /></div>
                  <span>{{ w.maxRange }}m</span>
                </div>
                <button class="primary-btn" @click.stop="handleWeaponAction(w.id)">
                  <HudIcon v-if="store.hud.weaponId === w.id" name="check" size="xs" />
                  <HudIcon v-else-if="!store.unlockedWeapons.includes(w.id)" name="book" size="xs" />
                  <span>
                    {{
                      store.hud.weaponId === w.id
                        ? '当前装备中'
                        : store.unlockedWeapons.includes(w.id)
                          ? '立即装备'
                          : '答题免费解锁'
                    }}
                  </span>
                </button>
              </div>

              <div
                class="item-card"
                :class="{ equipped: previewWeaponId === null }"
                @click="previewWeaponId = null"
              >
                <div class="weapon-head">
                  <strong class="ico-inline"><HudIcon name="lotus" size="sm" /> 空手漫游姿态</strong>
                  <span class="skin-pill">和平赏景</span>
                </div>
                <span class="card-desc">收起兵器，联机自由同游下空手享受 100% 免伤保护，专心赏景、划船与拍照。</span>
                <button class="guofeng-btn" @click.stop="handleWeaponAction(null)">
                  <HudIcon v-if="store.hud.weaponId === null" name="check" size="xs" />
                  <span>{{ store.hud.weaponId === null ? '当前空手' : '收起兵器' }}</span>
                </button>
              </div>
            </div>
          </div>

          <!-- Tab 4: 英雄华服 -->
          <div v-else-if="store.garageTab === 'skins'" class="garage-body">
            <div class="card-grid">
              <div
                v-for="skin in SEASON_SKINS"
                :key="skin.id"
                class="item-card"
                :class="{ equipped: previewSkinId === skin.id }"
                @click="previewSkinId = skin.id"
              >
                <div class="skin-swatch" :style="{ background: skin.previewGradient }">
                  <span class="swatch-badge">{{ skin.id === defaultSeasonSkinId ? '当季免费' : skin.tag }}</span>
                  <span class="swatch-status">{{ store.unlockedSkins.includes(skin.id) ? '已拥有' : '免费解锁' }}</span>
                </div>
                <strong>{{ skin.name }}</strong>
                <span class="card-desc">{{ skin.subtitle }}</span>
                <button class="primary-btn" @click.stop="handleSkinAction(skin.id)">
                  <HudIcon v-if="store.hud.skinId === skin.id" name="check" size="xs" />
                  <HudIcon v-else-if="!store.unlockedSkins.includes(skin.id)" name="book" size="xs" />
                  <span>
                    {{
                      store.hud.skinId === skin.id
                        ? '穿戴中'
                        : store.unlockedSkins.includes(skin.id)
                          ? '立即穿戴'
                          : '答题免费解锁'
                    }}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <!-- Tab 5: 烟花动作 + 高台观景机位 -->
          <div v-else-if="store.garageTab === 'actions'" class="garage-body">
            <div class="section-label">
              <HudIcon name="firework" size="xs" />
              <span>随身烟花礼炮（持烟花时点轮盘「切战」可 0 延迟秒换主武器迎战）</span>
            </div>
            <div class="btn-wrap" style="margin-bottom: 10px">
              <button v-if="!store.hud.isNightView" class="primary-btn" @click="game?.switchToNightView(); store.garageOpen = false">
                <HudIcon name="moon" size="sm" />
                <span>一键切至星夜赏烟花</span>
              </button>
              <button v-if="store.hud.fireworkId" class="guofeng-btn" @click="handleFireworkSelect(null)">
                <HudIcon name="stow" size="sm" />
                <span>收起手持烟花</span>
              </button>
            </div>
            <div class="card-grid">
              <div
                v-for="fw in FIREWORK_TOOLS"
                :key="fw.id"
                class="item-card"
                :class="{ equipped: store.hud.fireworkId === fw.id }"
              >
                <div class="weapon-head">
                  <strong class="ico-inline"><HudIcon :name="FIREWORK_ICON_MAP[fw.id]" size="sm" /> {{ fw.name }}</strong>
                  <span class="hok-tag gold">{{ fw.holdToFire ? '长按连发' : '礼花绽放' }}</span>
                </div>
                <span class="card-desc">{{ fw.description }}</span>
                <button class="primary-btn" @click="handleFireworkSelect(fw.id)">
                  <HudIcon v-if="store.hud.fireworkId === fw.id" name="check" size="xs" />
                  <span>{{ store.hud.fireworkId === fw.id ? '已手持（返回燃放）' : `装备${fw.shortName}` }}</span>
                </button>
              </div>
            </div>

            <div class="section-label" style="margin-top: 16px">
              <HudIcon name="lantern" size="xs" />
              <span>登高放烟花绝佳机位（一键登顶俯瞰全湖）</span>
            </div>
            <div class="hok-quick-grid">
              <button
                v-for="vp in ROOFTOP_VIEWPOINTS"
                :key="vp.id"
                class="hok-quick-tile"
                @click="handleRooftopTeleport(vp.id)"
              >
                <span class="qt-ico"><HudIcon name="lantern" size="lg" /></span>
                <div>
                  <strong>{{ vp.name }}</strong>
                  <small>{{ vp.subtitle }}</small>
                </div>
              </button>
            </div>

            <div class="section-label" style="margin-top: 16px">
              <HudIcon name="emote" size="xs" />
              <span>局内社交动作（联机全员实时同步）</span>
            </div>
            <div class="btn-wrap">
              <button
                v-for="act in PLAYER_ACTIONS"
                :key="act.id"
                class="guofeng-btn"
                :class="{ active: isActionActive(act.id) }"
                @click="handlePlayerAction(act.id)"
              >
                <HudIcon :name="PLAYER_ACTION_ICON_MAP[act.id]" size="sm" />
                <span>{{ act.name }}</span>
              </button>
            </div>
          </div>

          <!-- Tab 6: 画质与景致音频设置（含 iPhone 12 Pro Max 专属 4 档画质调节） -->
          <div v-else-if="store.garageTab === 'scene'" class="garage-body">
            <div class="section-label">
              <HudIcon name="sparkle" size="xs" />
              <span>画面品质与帧率平衡（已针对 iPhone 12 Pro Max 超视网膜屏深度调优）</span>
            </div>
            <div class="hok-quality-grid">
              <button
                v-for="q in QUALITY_OPTIONS"
                :key="q.id"
                class="hok-quality-card"
                :class="{ active: store.hud.quality === q.id }"
                @click="selectQuality(q.id)"
              >
                <div class="weapon-head">
                  <strong>{{ q.label }}</strong>
                  <span class="hok-tag" :class="q.id === 'high' ? 'gold' : 'cyan'">{{ q.tag }}</span>
                </div>
                <span class="card-desc">{{ q.desc }}</span>
              </button>
            </div>

            <div class="btn-wrap" style="margin-top: 10px">
              <button class="guofeng-btn" :class="{ active: perfVisible }" @click="togglePerfOverlay">
                <HudIcon name="chart" size="sm" />
                <span>局内帧率监测 (FPS)：{{ perfVisible ? '显示中' : '已隐藏' }}</span>
              </button>
              <button class="guofeng-btn" @click="toggleFullscreen">
                <HudIcon name="monitor" size="sm" />
                <span>{{ isFullscreen ? '退出全屏模式' : '进入沉浸全屏' }}</span>
              </button>
            </div>

            <div class="section-label" style="margin-top: 16px">
              <HudIcon name="lantern" size="xs" />
              <span>明湖八景 · 一键赏精华</span>
            </div>
            <div class="btn-wrap" style="margin-bottom: 10px">
              <button
                class="guofeng-btn"
                :class="{ active: store.hud.liveEnvironment }"
                @click="game?.resetToLiveEnvironment()"
              >
                <HudIcon name="sun" size="sm" />
                <span>此刻大明湖（实时）</span>
              </button>
              <span class="hok-tag cyan" style="align-self: center">
                {{ store.hud.solarTerm || '明湖' }} · 昼{{ store.hud.dayLengthLabel || '12时' }} · {{ store.hud.moonPhaseLabel || '明月' }}
              </span>
            </div>
            <div class="hok-quality-grid" style="margin-bottom: 12px">
              <button
                v-for="preset in SCENE_PRESETS"
                :key="preset.id"
                class="hok-quality-card"
                :class="{ active: store.hud.scenePresetId === preset.id }"
                @click="game?.applyScenePreset(preset.id)"
              >
                <div class="weapon-head">
                  <strong>{{ preset.name }}</strong>
                  <span class="hok-tag" :class="store.hud.scenePresetId === preset.id ? 'gold' : 'cyan'">
                    {{ TIME_PERIOD_LABELS[preset.timePeriod].split(' · ')[1] }}
                  </span>
                </div>
                <span class="card-desc">{{ preset.subtitle }}</span>
              </button>
            </div>

            <div class="section-label" style="margin-top: 14px">
              <HudIcon name="lotus" size="xs" />
              <span>自由调景台与大明湖灯光秀</span>
            </div>
            <div class="btn-wrap">
              <button
                v-for="s in SEASON_ORDER"
                :key="s"
                class="guofeng-btn"
                :class="{ active: store.hud.season === s }"
                @click="game?.setSeason(s)"
              >
                <span>{{ SEASON_LABELS[s] }}</span>
              </button>
            </div>
            <div class="btn-wrap" style="margin-top: 8px">
              <button
                v-for="tp in TIME_PERIOD_ORDER"
                :key="tp"
                class="guofeng-btn"
                :class="{ active: store.hud.timePeriod === tp }"
                @click="game?.setTimeMode(tp)"
              >
                <span>{{ TIME_PERIOD_LABELS[tp] }}</span>
              </button>
            </div>
            <div class="btn-wrap" style="margin-top: 8px">
              <button
                v-for="w in WEATHER_ORDER"
                :key="w"
                class="guofeng-btn"
                :class="{ active: (store.hud.weather || 'clear') === w }"
                @click="game?.setWeather(w)"
              >
                <span>{{ WEATHER_LABELS[w] }}</span>
              </button>
            </div>
            <div class="btn-wrap" style="margin-top: 8px">
              <button
                v-for="f in FESTIVAL_ORDER"
                :key="f"
                class="guofeng-btn"
                :class="{ active: (store.hud.festival || 'none') === f }"
                @click="game?.setFestival(f)"
              >
                <span>{{ FESTIVAL_LABELS[f] }}</span>
              </button>
            </div>
            <div class="btn-wrap" style="margin-top: 8px">
              <button
                v-for="m in MOON_QUICK_OPTIONS"
                :key="m.label"
                class="guofeng-btn"
                :class="{ active: m.key === null ? !store.hud.manualMoonPhase : store.hud.manualMoonPhase === m.key }"
                @click="game?.setMoonPhase(m.key)"
              >
                <span>{{ m.label }}</span>
              </button>
            </div>
            <div class="btn-wrap" style="margin-top: 10px">
              <button class="guofeng-btn" :class="{ active: store.hud.chaoranLit }" @click="game?.toggleChaoranLight()">
                <HudIcon name="lantern" size="sm" />
                <span>超然楼亮灯</span>
              </button>
              <button class="guofeng-btn" :class="{ active: store.hud.chaoranFireworksActive }" @click="game?.toggleChaoranFireworks(); store.garageOpen = false">
                <HudIcon name="firework" size="sm" />
                <span>超然楼无人机烟花秀</span>
              </button>
              <button class="guofeng-btn" :class="{ active: store.hud.minghuShowActive }" @click="game?.toggleMinghuShow(); store.garageOpen = false">
                <HudIcon name="waves" size="sm" />
                <span>明湖秀水幕大秀</span>
              </button>
              <button class="guofeng-btn" :class="{ active: store.hud.directorActive }" @click="game?.toggleDirector(); store.garageOpen = false">
                <HudIcon name="film" size="sm" />
                <span>全景巡游运镜</span>
              </button>
            </div>

            <div class="section-label" style="margin-top: 16px">
              <HudIcon name="music" size="xs" />
              <span>国风丝竹配乐与音效</span>
            </div>
            <div class="hok-slider-card">
              <label class="stat-row">
                <span>背景音乐音量</span>
                <input v-model.number="bgmVol" type="range" min="0" max="100" @input="onVolumeChange" />
                <strong>{{ bgmVol }}%</strong>
              </label>
            </div>
            <div class="btn-wrap" style="margin-top: 10px">
              <button class="guofeng-btn" :class="{ active: store.hud.bgmEnabled }" @click="game?.toggleBgm()">
                BGM：{{ store.hud.bgmEnabled ? '开启' : '关闭' }}
              </button>
              <button class="guofeng-btn" :class="{ active: store.hud.sfxEnabled }" @click="game?.toggleSfx()">
                音效：{{ store.hud.sfxEnabled ? '开启' : '关闭' }}
              </button>
              <button class="guofeng-btn" :class="{ active: store.hud.bgmScene === 'day' }" @click="selectBgmScene('day')">《大明湖》主曲</button>
              <button class="guofeng-btn" :class="{ active: store.hud.bgmScene === 'battle' }" @click="selectBgmScene('battle')">《历下剑影》战曲</button>
              <button class="guofeng-btn" :class="{ active: store.hud.bgmScene === 'ceremony' }" @click="selectBgmScene('ceremony')">《鹊桥明湖》礼乐</button>
            </div>
          </div>

          <!-- Tab 7: 书院护眼 & 新手攻略合集 -->
          <div v-else-if="store.garageTab === 'guardian' || store.garageTab === 'guide'" class="garage-body">
            <div class="hok-seg-bar" style="margin-bottom: 14px">
              <button class="hok-seg-btn" :class="{ active: store.garageTab === 'guide' }" @click="store.garageTab = 'guide'">
                <HudIcon name="scroll" size="sm" />
                <span>操控与玩法秘籍</span>
              </button>
              <button class="hok-seg-btn" :class="{ active: store.garageTab === 'guardian' }" @click="store.garageTab = 'guardian'">
                <HudIcon name="cap" size="sm" />
                <span>明湖书院 · 护眼防沉迷</span>
              </button>
            </div>

            <template v-if="store.garageTab === 'guardian'">
              <div class="section-label">题库类型（答题免费解锁全部华服与兵器）</div>
              <div class="btn-wrap">
                <button class="guofeng-btn" :class="{ active: store.quizCategory === 'mixed' }" @click="setQuizCategory('mixed')">
                  古诗 + 数学混合
                </button>
                <button class="guofeng-btn" :class="{ active: store.quizCategory === 'poetry' }" @click="setQuizCategory('poetry')">
                  仅大明湖 / 小学古诗
                </button>
                <button class="guofeng-btn" :class="{ active: store.quizCategory === 'math' }" @click="setQuizCategory('math')">
                  仅趣味数学口算
                </button>
              </div>

              <div class="section-label" style="margin-top: 16px">儿童防沉迷护眼定时提醒</div>
              <div class="btn-wrap">
                <button
                  class="guofeng-btn"
                  :class="{ active: store.antiAddictionEnabled }"
                  @click="store.antiAddictionEnabled = !store.antiAddictionEnabled"
                >
                  定时护眼出题：{{ store.antiAddictionEnabled ? '已开启' : '已关闭' }}
                </button>
                <button
                  v-for="min in [10, 15, 20, 30]"
                  :key="min"
                  class="guofeng-btn"
                  :class="{ active: store.antiAddictionMinutes === min }"
                  @click="store.antiAddictionMinutes = min"
                >
                  每 {{ min }} 分钟
                </button>
              </div>

              <div class="section-label" style="margin-top: 16px">快速体验</div>
              <div class="btn-wrap">
                <button class="primary-btn" @click="triggerSampleQuiz">
                  <HudIcon name="book" size="sm" />
                  <span>立即挑战一道状元题</span>
                </button>
                <button class="guofeng-btn active" @click="store.unlockAllForDemo()">
                  <HudIcon name="sparkle" size="sm" />
                  <span>一键解锁全部皮肤与兵器</span>
                </button>
              </div>
            </template>

            <div v-else class="guide-grid">
              <div class="guide-card">
                <div class="guide-head">
                  <span class="guide-num">01</span>
                  <strong>王者双轮盘与键鼠操控</strong>
                </div>
                <ul class="guide-list">
                  <li><b>手机端</b>：左下角灵动星轨摇杆走位，右下角<b>普攻大圆盘按住拖动即可边瞄准边连发</b>；扇形三技能键支持<b>一键拔枪、切枪、烟花秒切战斗、场景互动</b>。</li>
                  <li><b>电脑端</b>：<kbd>W A S D</kbd> 移动，<kbd>Space</kbd> 三段轻功跳，装备武器后<b>左键开火</b>，<kbd>1/2/3</kbd> 秒切兵器，<kbd>0</kbd> 收枪，<kbd>B</kbd> 切烟花，<kbd>P</kbd> 拍明信片。</li>
                </ul>
              </div>

              <div class="guide-card">
                <div class="guide-head">
                  <span class="guide-num">02</span>
                  <strong>多玩法无缝切换（游乐场/烟花/对战）</strong>
                </div>
                <ul class="guide-list">
                  <li><b>全图随地开战</b>：左上角常驻<b>漫游 / 单排 / 4v4 / 捕猎</b>快捷条，在西北游乐园坐摩天轮或过山车时也能拔枪射击！</li>
                  <li><b>烟花秒切对战</b>：手持烟花时点右下角<b>「切战」</b>或切换任意对战模式，自动收起烟花并切回趁手主武器。</li>
                </ul>
              </div>

              <div class="guide-card">
                <div class="guide-head">
                  <span class="guide-num">03</span>
                  <strong>水陆空全载具与多人同乘</strong>
                </div>
                <ul class="guide-list">
                  <li><b>敞篷跑车 & 直升机</b>：主驾漂移/飞行，副驾与舱门乘客可 <b>360° 探身射击</b>；跑车驾驶席支持「迎战」一键拔枪下车！</li>
                  <li><b>叮铛车 / 画舫 / 游乐园</b>：支持多人同乘换座、过山车第一人称视角与彩虹滑梯。</li>
                </ul>
              </div>

              <div class="guide-card">
                <div class="guide-head">
                  <span class="guide-num">04</span>
                  <strong>联机开黑与自由同游切磋</strong>
                </div>
                <ul class="guide-list">
                  <li><b>组队开黑</b>：支持 6 位口令或面对面扫码直连，房主可在不解散房间的情况下实时切换<b>红蓝团战 / 混战 / 自由同游</b>。</li>
                  <li><b>友好切磋</b>：自由同游下双方同时持枪即可互相切磋练习枪法，收枪空手则 100% 免疫伤害安心赏景！</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 大明湖全景舆图与快速传送弹窗 -->
    <div v-if="store.landmarksOpen" class="modal-backdrop" role="dialog" aria-modal="true" @click.self="store.landmarksOpen = false">
      <div class="guofeng-modal map-guide-modal">
        <div class="modal-header map-guide-header">
          <div class="map-guide-title-group">
            <h3 class="ico-inline"><HudIcon name="compass" size="md" /> 大明湖 1:1 全景舆图</h3>
            <span class="hok-tag gold">已集印章 {{ store.hud.visitedIds.length }}/{{ store.hud.totalLandmarks }}</span>
          </div>
          <button class="close-btn" aria-label="关闭导览图" @click="store.landmarksOpen = false">
            <HudIcon name="close" size="sm" />
          </button>
        </div>
        <div class="map-guide-body">
          <div class="full-map-wrap">
            <canvas
              ref="fullMapCanvas"
              class="full-map-canvas"
              :class="{ 'hovering-target': !!hoveredMapLandmark }"
              width="780"
              height="333"
              :title="hoveredMapLandmark ? `点击传送至：${hoveredMapLandmark.name}` : '点击地图上的景点即可直接传送'"
              @mousemove="handleFullMapMove"
              @mouseleave="hoveredMapLandmark = null"
              @click="handleFullMapClick"
            />
            <div class="full-map-legend">
              <span><i class="lg-swatch island" />湖心洲岛</span>
              <span><i class="lg-swatch bridge" />跨水古桥</span>
              <span><i class="lg-swatch visited" />点击地图或右侧名录瞬移直达</span>
            </div>
          </div>
          <div class="landmark-grid">
            <button
              v-for="lm in store.landmarks"
              :key="lm.id"
              class="landmark-chip"
              :class="{ visited: store.hud.visitedIds.includes(lm.id), hovered: hoveredMapLandmark?.id === lm.id }"
              @mouseenter="hoveredMapLandmark = { id: lm.id, name: lm.name }"
              @mouseleave="hoveredMapLandmark = null"
              @click="game?.teleportTo(lm.id); store.landmarksOpen = false"
            >
              <HudIcon v-if="store.hud.visitedIds.includes(lm.id)" name="star" size="xs" />
              <span>{{ lm.name }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 宣纸明信片预览与下载弹窗 -->
    <div v-if="store.postcard" class="modal-backdrop" role="dialog" aria-modal="true" @click.self="store.postcard = null">
      <div class="guofeng-modal">
        <div class="modal-header">
          <h3>大明湖宣纸游记明信片</h3>
          <button class="close-btn" @click="store.postcard = null">
            <HudIcon name="close" size="sm" />
          </button>
        </div>
        <img :src="store.postcard.dataUrl" alt="大明湖明信片" class="postcard-img" />
        <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 12px">
          <button class="guofeng-btn" @click="store.postcard = null">关闭</button>
          <button class="primary-btn" @click="downloadPostcard">保存高清 PNG</button>
        </div>
      </div>
    </div>

    <!-- 明湖书院趣味出题 / 青云道长问卦 / 湖心亭桌游 / 对局结算 -->
    <QuizModal v-if="store.activeQuiz" />
    <DivinationModal v-if="store.divinationOpen" :game="game" />
    <TabletopOverlayHud
      v-if="store.magicArenaOpen"
      :game="game"
      :hud="store.tabletopHud"
      :player-name="store.playerNickname"
      @close="store.magicArenaOpen = false"
    />
    <MatchResultModal v-if="store.matchResult" :game="game" />
  </div>
</template>

<style scoped>
.hud-layer.in-dialogue > :not(.rpg-dialogue-layer):not(.notice-toast):not(.modal-backdrop),
.hud-layer.in-tabletop > :not(.tt-hud-root):not(.notice-toast):not(.modal-backdrop) {
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.25s ease;
}
.perf-hud {
  position: fixed;
  top: 96px;
  left: max(12px, env(safe-area-inset-left));
  z-index: 40;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 10px;
  border-radius: 8px;
  background: rgba(7, 15, 28, 0.88);
  border: 1px solid rgba(240, 204, 128, 0.42);
  color: #7dd3fc;
  font: 600 11px/1.35 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  pointer-events: none;
}
</style>
