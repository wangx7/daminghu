<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  FIREWORK_TOOLS,
  PLAYER_ACTIONS,
  QUICK_CHAT_PHRASES,
  ROOFTOP_VIEWPOINTS,
  SEASON_SKINS,
  SKIN_MAP,
  WEAPON_CATALOG,
  WEAPON_MAP,
  detectDefaultSkinId,
  type BgmScene,
  type EquippedFireworkId,
  type EquippedWeaponId,
  type GameMode,
  type GraphicsQuality,
  type PerfStats,
  type PlayerActionId,
  type QuizCategory,
  type SkinId,
} from '@daminghu/shared';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { useGameStore, type GarageTab } from '../stores/gameStore';
import { useMinimap } from '../composables/useMinimap';
import GameControls from './GameControls.vue';
import HudIcon from './HudIcon.vue';
import PlayerAvatar from './PlayerAvatar.vue';
import SceneControlPanel from './SceneControlPanel.vue';
import FloatingSceneBar from './FloatingSceneBar.vue';
import {
  FIREWORK_ICON_MAP,
  PLAYER_ACTION_ICON_MAP,
  cleanUiText,
  formatContextPrompt,
  getVehicleIcon,
  type HudIconName,
} from '../utils/hudIcons';
import { STORAGE_KEYS, readNumber, readStorage, writeStorage } from '../utils/storage';

function defineResilientAsyncComponent<T extends Parameters<typeof defineAsyncComponent>[0]>(loader: T) {
  return defineAsyncComponent({
    loader: loader as () => Promise<any>,
    onError(_error, retry, fail, attempts) {
      if (attempts <= 2) {
        retry();
      } else {
        fail();
      }
    },
  });
}

const Showcase3D = defineResilientAsyncComponent(() => import('./Showcase3D.vue'));
const QuizModal = defineResilientAsyncComponent(() => import('./QuizModal.vue'));
const DivinationModal = defineResilientAsyncComponent(() => import('./DivinationModal.vue'));
const MultiplayerPanel = defineResilientAsyncComponent(() => import('./MultiplayerPanel.vue'));
const ProfilePanel = defineResilientAsyncComponent(() => import('./ProfilePanel.vue'));
const MatchResultModal = defineResilientAsyncComponent(() => import('./MatchResultModal.vue'));
const TabletopOverlayHud = defineResilientAsyncComponent(() => import('./boardgames/TabletopOverlayHud.vue'));

const props = defineProps<{
  game: DamingLakeGame | null;
}>();

const store = useGameStore();
const {
  fullMapCanvas,
  hudMiniCanvas,
  hoveredMapLandmark,
  handleFullMapMove,
  handleFullMapClick,
} = useMinimap(() => props.game, store);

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
  stars: number;
}> = [
  { id: 'low', label: '省电', stars: 1 },
  { id: 'medium', label: '均衡', stars: 2 },
  { id: 'high', label: '超清', stars: 3 },
  { id: 'ultra', label: '原画', stars: 4 },
];

const chatDraft = ref('');
const chatInputRef = ref<HTMLInputElement | null>(null);
const keyboardOffsetPx = ref(0);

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

const firstPersonMode = computed(() => !!store.hud.firstPerson);
const isDrivingCar = computed(
  () => (store.hud.vehicle === 'car' || store.hud.vehicle === 'moto') && !store.hud.isPassenger && !store.hud.activeRideId,
);
const isFlyingHeli = computed(
  () => store.hud.vehicle === 'heli' && !store.hud.isPassenger && !store.hud.activeRideId,
);
const showHeliAvionics = computed(
  () =>
    firstPersonMode.value &&
    isFlyingHeli.value &&
    !store.hud.directorActive &&
    !equippedWeapon.value,
);
const compassCardinal = computed(() => {
  const deg = store.hud.headingDeg ?? 0;
  const dirs = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
  return dirs[Math.round(deg / 45) % 8];
});
const heliHorizonStyle = computed(() => {
  const pitchPx = Math.max(-24, Math.min(24, (store.hud.heliPitchDeg ?? 0) * 1.1));
  const rollDeg = Math.max(-22, Math.min(22, -(store.hud.heliRollDeg ?? 0) * 0.75));
  return {
    transform: `translate3d(0, ${pitchPx.toFixed(1)}px, 0) rotate(${rollDeg.toFixed(1)}deg)`,
  };
});
const heliReadyToLand = computed(
  () => isFlyingHeli.value && (store.hud.heliAgl ?? 99) < 8 && store.hud.speedKmh < 30,
);
let firstPersonHydrated = false;
watch(
  () => props.game,
  (game) => {
    if (!game) return;
    const saved = readStorage(STORAGE_KEYS.firstPerson);
    if (saved === '1' && !game.isFirstPerson()) {
      game.toggleFirstPerson(true, { silent: true });
    }
    const savedLandStyle = readStorage(STORAGE_KEYS.landVehicleStyle);
    if (savedLandStyle === 'moto' || savedLandStyle === 'car') {
      game.setLandVehicleStyle(savedLandStyle, { silent: true });
    }
    firstPersonHydrated = true;
  },
  { immediate: true },
);
watch(firstPersonMode, (next) => {
  if (!firstPersonHydrated || !props.game) return;
  writeStorage(STORAGE_KEYS.firstPerson, next ? '1' : '0');
});
watch(
  () => store.hud.landVehicleStyle,
  (next) => {
    if (!firstPersonHydrated || !next) return;
    writeStorage(STORAGE_KEYS.landVehicleStyle, next);
  },
);

function toggleFirstPersonMode() {
  props.game?.toggleFirstPerson();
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

const isDev = import.meta.env.DEV;
const CH_RING_C = Number((2 * Math.PI * 18).toFixed(2));
const perfVisible = ref(
  isDev && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('perf') === '1',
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

const equippedWeapon = computed(() => (store.hud.weaponId ? WEAPON_MAP[store.hud.weaponId] : null));

const isOnlineRoom = computed(() => store.room.status === 'connected');
const isConnectingRoom = computed(() => store.room.status === 'creating' || store.room.status === 'joining');
const onlineHumanCount = computed(() => store.room.members.filter((m) => !m.isBot).length);
const isOnlinePlaying = computed(() => isOnlineRoom.value && store.room.phase === 'playing');

const showCrosshair = computed(
  () =>
    !!equippedWeapon.value &&
    !store.homeOpen &&
    !store.garageOpen &&
    !store.divinationOpen &&
    !store.magicArenaOpen &&
    !store.chatOpen &&
    !store.activeQuiz &&
    !store.postcard &&
    !store.matchResult &&
    !store.hud.directorActive,
);

const isFullscreen = ref(false);

const showContextBanner = computed(() => {
  if (!store.hud.nearPrompt || !store.hud.actionCanAct) return false;
  if (store.hud.activeRideId || store.hud.isPassenger || store.hud.sittingAnywhere) return false;
  if (store.hud.vehicle === 'swim') return false;
  if (store.hud.vehicle === 'boat' && store.hud.actionLabel === '上岸') return false;
  return true;
});

const formattedNearPrompt = computed(() =>
  formatContextPrompt(store.hud.nearPrompt, true),
);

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

function sendPhrase(phrase: string) {
  submitChatMessage(phrase);
}

// 儿童护眼防沉迷计时器与 3s 无操作淡出
let playSeconds = 0;
let guardianTimer: number | null = null;
const idle = ref(false);
let idleTimer: number | null = null;

const isHudIdle = computed(
  () =>
    idle.value &&
    !store.homeOpen &&
    !store.garageOpen &&
    !store.chatOpen &&
    !store.sceneBarOpen &&
    !store.divinationOpen &&
    !store.magicArenaOpen &&
    !store.activeQuiz &&
    !store.postcard &&
    !store.matchResult,
);

function resetIdle() {
  idle.value = false;
  if (idleTimer !== null) window.clearTimeout(idleTimer);
  idleTimer = window.setTimeout(() => {
    idle.value = true;
  }, 3000);
}

const IDLE_EVENTS = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

const menuPanel = ref<HTMLElement | null>(null);
const menuEntry = ref<HTMLButtonElement | null>(null);
watch(() => store.garageOpen, (open) => {
  if (open) {
    menuPanel.value?.querySelector<HTMLElement>('.menu-player-pill')?.focus({ preventScroll: true });
  } else if (!store.activeQuiz && !store.magicArenaOpen && !store.postcard && !store.divinationOpen) {
    menuEntry.value?.focus({ preventScroll: true });
  }
}, { flush: 'post' });

function cycleMenuFocus(e: KeyboardEvent) {
  const panel = menuPanel.value;
  if (!panel || e.defaultPrevented) return;
  const controls = [...panel.querySelectorAll<HTMLElement>(
    'button, input, textarea, select, a[href], [tabindex]',
  )].filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length);
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (first && document.activeElement === (e.shiftKey ? first : last)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  }
}

function handleGlobalEsc(e: KeyboardEvent) {
  if (e.defaultPrevented || (e.repeat && (e.code === 'Enter' || e.code === 'Escape'))) return;
  if (isDev && e.code === 'F3' && !e.isComposing) {
    e.preventDefault();
    togglePerfOverlay();
    return;
  }
  const tag = (e.target as HTMLElement | null)?.tagName;
  const anyOtherModal =
    store.garageOpen ||
    store.divinationOpen ||
    store.magicArenaOpen ||
    !!store.activeQuiz ||
    !!store.postcard ||
    !!store.matchResult;

  if (e.code === 'Enter' && !e.isComposing && !store.chatOpen && !store.homeOpen) {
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
    const isLocalPractice = store.matchResult.rankings[0]?.id === 'local_practice';
    store.setMatchResult(null);
    if (isLocalPractice && store.hud.scoreboard.mode !== 'roam') {
      props.game?.setGameMode('roam');
    }
    return;
  }
  if (store.postcard) {
    store.postcard = null;
    return;
  }
  if (store.garageOpen) {
    store.garageOpen = false;
    return;
  }
  if (store.sceneBarOpen) {
    store.sceneBarOpen = false;
    return;
  }
  if (!store.homeOpen) {
    openGarage(isOnlineRoom.value ? 'multiplayer' : 'modes');
  }
}

const isWideDesktop = ref(typeof window !== 'undefined' ? window.innerWidth >= 961 : true);
let desktopMediaQuery: MediaQueryList | null = null;
function syncWideDesktop() {
  isWideDesktop.value = desktopMediaQuery ? desktopMediaQuery.matches : window.innerWidth >= 961;
}

onMounted(() => {
  if (typeof window.matchMedia === 'function') {
    desktopMediaQuery = window.matchMedia('(min-width: 961px)');
    syncWideDesktop();
    desktopMediaQuery.addEventListener?.('change', syncWideDesktop);
  }
  document.addEventListener('fullscreenchange', syncFullscreenState);
  document.addEventListener('webkitfullscreenchange', syncFullscreenState);
  window.addEventListener('keydown', handleGlobalEsc);
  window.visualViewport?.addEventListener('resize', updateKeyboardOffset);
  window.visualViewport?.addEventListener('scroll', updateKeyboardOffset);
  for (const evt of IDLE_EVENTS) {
    window.addEventListener(evt, resetIdle, { passive: true });
  }
  resetIdle();
  syncPerfPolling();
  guardianTimer = window.setInterval(() => {
    if (document.hidden || store.homeOpen || !store.antiAddictionEnabled || store.activeQuiz) return;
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
  desktopMediaQuery?.removeEventListener?.('change', syncWideDesktop);
  desktopMediaQuery = null;
  document.removeEventListener('fullscreenchange', syncFullscreenState);
  document.removeEventListener('webkitfullscreenchange', syncFullscreenState);
  window.removeEventListener('keydown', handleGlobalEsc);
  window.visualViewport?.removeEventListener('resize', updateKeyboardOffset);
  window.visualViewport?.removeEventListener('scroll', updateKeyboardOffset);
  for (const evt of IDLE_EVENTS) {
    window.removeEventListener(evt, resetIdle);
  }
  if (idleTimer !== null) window.clearTimeout(idleTimer);
  props.game?.setVirtualFire(false);
  if (perfTimer !== null) window.clearInterval(perfTimer);
  if (guardianTimer !== null) window.clearInterval(guardianTimer);
});

type MenuSectionId = 'play' | 'map' | 'bag' | 'settings';
const MENU_SECTIONS: ReadonlyArray<{
  id: MenuSectionId;
  label: string;
  icon: HudIconName;
  tabs: ReadonlyArray<{ id: GarageTab; label: string; icon: HudIconName }>;
}> = [
  {
    id: 'play',
    label: '玩法',
    icon: 'swords',
    tabs: [
      { id: 'modes', label: '玩法总览', icon: 'lotus' },
      { id: 'multiplayer', label: '好友联机', icon: 'globe' },
    ],
  },
  {
    id: 'map',
    label: '舆图',
    icon: 'compass',
    tabs: [{ id: 'map', label: '舆图', icon: 'compass' }],
  },
  {
    id: 'bag',
    label: '行囊',
    icon: 'user',
    tabs: [
      { id: 'profile', label: '名帖', icon: 'user' },
      { id: 'skins', label: '华服', icon: 'crown' },
      { id: 'weapons', label: '兵器', icon: 'bow' },
      { id: 'actions', label: '烟花与动作', icon: 'firework' },
    ],
  },
  {
    id: 'settings',
    label: '设置',
    icon: 'sliders',
    tabs: [
      { id: 'scene', label: '画面与景致', icon: 'sun' },
      { id: 'guide', label: '指南', icon: 'scroll' },
      { id: 'guardian', label: '守护', icon: 'cap' },
    ],
  },
];

const currentSection = computed(
  () => MENU_SECTIONS.find((s) => s.tabs.some((t) => t.id === store.garageTab)) ?? MENU_SECTIONS[0],
);
const activeSection = computed(() => currentSection.value.id);

function openSection(id: MenuSectionId) {
  const sec = MENU_SECTIONS.find((s) => s.id === id);
  if (sec) store.garageTab = sec.tabs[0].id;
}

function openGarage(tab: GarageTab = 'modes') {
  previewSkinId.value = store.hud.skinId;
  previewWeaponId.value = store.hud.weaponId;
  store.sceneBarOpen = false;
  store.garageTab = tab;
  store.garageOpen = true;
}

function openFloatingSceneBar() {
  store.garageOpen = false;
  store.sceneBarOpen = true;
}

const hasTopScoreboard = computed(
  () =>
    (isOnlinePlaying.value &&
      (store.room.config.mode === 'team' || store.room.config.mode === 'ffa')) ||
    store.hud.scoreboard.mode !== 'roam',
);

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
      'hud-idle': isHudIdle,
    }"
  >
    <template v-if="!store.homeOpen">
      <div
        v-show="!store.divinationOpen && !store.magicArenaOpen"
        class="hud-play-layer"
        :inert="
          store.garageOpen ||
          store.divinationOpen ||
          store.magicArenaOpen ||
          !!store.activeQuiz ||
          !!store.postcard ||
          !!store.matchResult
        "
      >
      <!-- 受击红边闪屏提示 -->
      <div v-if="store.playerHurtFlash" class="hurt-vignette" />

      <!-- 第一视角直升机轻量化航电 HUD（顶部罗盘 + 中央人工地平线） -->
      <div v-if="showHeliAvionics" class="fp-heli-avionics" aria-hidden="true">
        <div class="fp-compass-pill">
          <HudIcon name="compass" size="xs" />
          <span class="fp-compass-dir">{{ compassCardinal }}</span>
          <span class="fp-compass-deg">{{ String(store.hud.headingDeg ?? 0).padStart(3, '0') }}°</span>
          <span class="fp-compass-sep">·</span>
          <span class="fp-compass-agl" :class="{ land: heliReadyToLand }">
            AGL {{ store.hud.heliAgl ?? store.hud.altitude }}m
          </span>
        </div>
        <div class="fp-horizon-frame">
          <div class="fp-horizon-line" :style="heliHorizonStyle">
            <span class="fp-h-wing left" />
            <span class="fp-h-dot" />
            <span class="fp-h-wing right" />
          </div>
          <span class="fp-center-caret" />
        </div>
      </div>

      <!-- 第一视角跑车倒车提示 -->
      <div
        v-if="firstPersonMode && isDrivingCar && store.hud.carGear === 'R' && !store.hud.directorActive"
        class="fp-reverse-pill"
        aria-hidden="true"
      >
        倒车中<span class="fp-reverse-hotkey"> · 按住 Q 快速后视</span>
      </div>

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
        <svg v-if="store.hud.weaponCooldownRatio > 0.02" class="ch-cd-ring" viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="18" class="ch-cd-track" />
          <circle
            cx="20"
            cy="20"
            r="18"
            class="ch-cd-fill"
            :stroke-dasharray="CH_RING_C"
            :stroke-dashoffset="(CH_RING_C * (1 - store.hud.weaponCooldownRatio)).toFixed(2)"
          />
        </svg>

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

      <!-- 仅开发模式显示的帧率监测条 -->
      <div v-if="isDev && perfVisible && perfStats" class="perf-hud">
        <span>FPS {{ perfStats.fps }} ({{ perfStats.frameMs }}ms · P95 {{ perfStats.p95Ms }}ms)</span>
        <span>DC {{ perfStats.calls }} · Tris {{ (perfStats.triangles / 1000).toFixed(0) }}k · Trees {{ perfStats.visibleTrees }}</span>
        <span>Quality {{ perfStats.quality.toUpperCase() }} · Bloom {{ perfStats.bloomActive ? 'ON' : 'OFF' }}{{ perfStats.jsHeapMB !== null ? ` · Heap ${perfStats.jsHeapMB}MB` : '' }}</span>
      </div>

      <!-- 顶部中央：情境对局行与击败/聊天气泡行 -->
      <div class="hud-tc">
        <div v-if="isOnlinePlaying && store.room.config.mode === 'team'" class="match-line">
          <b>红 {{ store.room.redScore }}</b>
          <em>:</em>
          <b>{{ store.room.blueScore }} 蓝</b>
          <em>·</em>
          <span>{{ matchTimerText }}</span>
        </div>

        <div v-else-if="isOnlinePlaying && store.room.config.mode === 'ffa'" class="match-line">
          <span>混战</span>
          <em>·</em>
          <span>{{ matchTimerText }}</span>
        </div>

        <div v-else-if="store.hud.scoreboard.mode === 'hunt'" class="match-line">
          <span class="ico-inline"><HudIcon name="bird" size="xs" /> {{ store.hud.scoreboard.birdsCaught }}</span>
          <em>·</em>
          <span class="ico-inline"><HudIcon name="fish" size="xs" /> {{ store.hud.scoreboard.fishCaught }}</span>
        </div>

        <div
          v-else-if="store.hud.scoreboard.mode === 'practice_solo' || store.hud.scoreboard.mode === 'practice_team'"
          class="match-line"
        >
          <b>红 {{ store.hud.scoreboard.redScore }}</b>
          <em>:</em>
          <b>{{ store.hud.scoreboard.blueScore }} 蓝</b>
          <em>·</em>
          <span>{{ matchTimerText }}</span>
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

      <!-- 左上角：玩家名片（头像 + 昵称），点击进入行囊界面 -->
      <div v-if="!store.garageOpen" class="hud-tl interactive">
        <button
          type="button"
          class="hud-profile-card fade-when-idle"
          aria-label="打开行囊界面"
          :title="`${store.playerNickname} · 点击进入行囊`"
          @keydown.space.prevent
          @click="openGarage('profile')"
        >
          <PlayerAvatar
            :nickname="store.playerNickname"
            :preset="store.playerAvatarPreset"
            :custom-data-url="store.playerCustomAvatar"
            size="md"
          />
          <strong class="hud-profile-name">{{ store.playerNickname }}</strong>
        </button>
      </div>

      <!-- 右上角：纯粹实时缩略舆图（点击进入舆图）+ 玩法按钮（联机时附带聊天） -->
      <div v-if="!store.garageOpen" class="hud-corner hud-tr-stack interactive">
        <button
          type="button"
          class="hud-minimap-card fade-when-idle"
          aria-label="打开舆图界面"
          :title="`打开大明湖舆图 · 已集印章 ${store.hud.visitedIds.length}/${store.hud.totalLandmarks}`"
          @keydown.space.prevent
          @click="openGarage('map')"
        >
          <span class="hud-minimap-frame">
            <canvas
              ref="hudMiniCanvas"
              class="hud-minimap-canvas"
              width="240"
              height="101"
              aria-hidden="true"
            />
          </span>
        </button>

        <div class="hud-quick-bar fade-when-idle" role="toolbar" aria-label="快捷入口">
          <button
            v-if="isOnlineRoom"
            type="button"
            @keydown.space.prevent
            class="hud-quick-pill mp-chat-toggle interactive"
            :class="{ active: store.chatOpen }"
            aria-label="发送头顶气泡文字"
            title="聊天打字（Enter，文字从角色头顶冒出）"
            @click="toggleChatComposer"
          >
            <span class="hud-quick-ico ico-chat"><HudIcon name="chat" size="xs" /></span>
            <span class="hud-quick-label">聊天</span>
          </button>

          <button
            type="button"
            @keydown.space.prevent
            class="hud-quick-pill mp-quick-entry interactive"
            :class="{ online: isOnlineRoom, connecting: isConnectingRoom }"
            aria-label="打开好友联机大厅"
            :title="isOnlineRoom ? `已连入房间 ${store.room.roomCode}（${onlineHumanCount}人）· 点击管理房间` : '与好友联机同游（建房 / 扫码进房）'"
            @click="openGarage('multiplayer')"
          >
            <span class="hud-quick-ico ico-mp"><HudIcon name="globe" size="xs" /></span>
            <span class="hud-quick-label">
              {{ isOnlineRoom ? `同游 ${onlineHumanCount}人` : isConnectingRoom ? '连接中…' : '联机' }}
            </span>
            <span v-if="isOnlineRoom" class="online-dot" />
          </button>

          <button
            type="button"
            ref="menuEntry"
            @keydown.space.prevent
            class="hud-quick-pill menu-seal hud-lobby-entry garage-entry-btn interactive"
            :class="{ online: isOnlineRoom }"
            aria-label="打开玩法菜单"
            :title="`${store.playerNickname} · 打开玩法大厅（Esc）`"
            @click="openGarage('modes')"
          >
            <span class="hud-quick-ico ico-lobby"><HudIcon name="lotus" size="xs" /></span>
            <span class="hud-quick-label">玩法</span>
          </button>
        </div>
      </div>

      <!-- 局内悬浮观天条（仅按需展开） -->
      <FloatingSceneBar v-if="store.sceneBarOpen" :game="game" :offset-for-scoreboard="hasTopScoreboard" />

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

    <!-- 底部中央：乘骑状态胶囊（主要操作键已收归右下操作区，此处仅保留乘骑信息与叮铛车唱词开关） -->
    <div v-if="store.hud.activeRideId || (store.hud.vehicle === 'boat' && !store.hud.isPassenger)" class="ride-control-bar interactive">
      <template v-if="store.hud.activeRideId">
        <span class="ride-badge">
          <HudIcon :name="getVehicleIcon(store.hud.vehicle, store.hud.boatStyle)" size="sm" />
          <span>{{ cleanUiText(store.hud.statusText) }}</span>
          <b v-if="store.hud.activeRideSeatLabel"> · {{ store.hud.activeRideSeatLabel }}</b>
          <em v-if="store.hud.activeRideCapacity"> {{ store.hud.activeRideOccupants }}/{{ store.hud.activeRideCapacity }}人</em>
        </span>
        <button
          v-if="store.hud.canRingDingdangBell"
          type="button"
          class="ride-chip"
          :title="store.hud.dingdangVoiceEnabled ? '关闭叮铛车唱词' : '开启叮铛车唱词'"
          @click="game?.toggleDingdangVoice()"
        >
          <HudIcon :name="store.hud.dingdangVoiceEnabled ? 'volume-on' : 'volume-off'" size="xs" />
          <span>{{ store.hud.dingdangVoiceEnabled ? '唱词开' : '唱词关' }}</span>
        </button>
      </template>
      <template v-else>
        <span class="ride-badge">
          <HudIcon :name="store.hud.boatStyle === 'swan' ? 'swan' : 'boat'" size="sm" />
          <span>{{ cleanUiText(store.hud.statusText) }}</span>
          <em> {{ store.hud.activeRideOccupants || 1 }}/{{ store.hud.activeRideCapacity || 4 }}人</em>
        </span>
      </template>
    </div>

    <div v-if="showContextBanner" class="hud-bc">
      <div class="context-prompt-group">
        <button
          type="button"
          class="context-prompt clickable"
          @click="game?.triggerEAction()"
        >
          <HudIcon name="sparkle" size="xs" />
          <span>{{ formattedNearPrompt }}</span>
        </button>
      </div>
    </div>

      <!-- 三端统一控制层（左下摇杆 + 右下情境操作键） -->
      <GameControls :game="game" />

      </div>

      <!-- ===== 全屏活力体素风游戏大厅（4 分组：玩法 / 舆图 / 行囊 / 设置） ===== -->
      <Transition name="dmh-fade">
        <div
          v-if="store.garageOpen"
          ref="menuPanel"
          class="menu-backdrop interactive"
          aria-label="游戏大厅"
          @keydown.tab="cycleMenuFocus"
          role="dialog"
          aria-modal="true"
          @click.self="store.garageOpen = false"
        >
          <div class="menu-sheet" :class="{ 'is-play-home': store.garageTab === 'modes' }">
            <header class="menu-head">
              <button
                type="button"
                class="menu-player-pill"
                aria-label="查看个人名帖"
                @click="openGarage('profile')"
              >
                <PlayerAvatar
                  :nickname="store.playerNickname"
                  :preset="store.playerAvatarPreset"
                  :custom-data-url="store.playerCustomAvatar"
                  size="md"
                />
                <span class="menu-player-meta">
                  <strong>{{ store.playerNickname }}</strong>
                  <em>印章 {{ store.hud.visitedIds.length }}/{{ store.hud.totalLandmarks }}</em>
                </span>
              </button>

              <nav class="menu-tabs" role="tablist">
                <button
                  v-for="s in MENU_SECTIONS"
                  :key="s.id"
                  type="button"
                  role="tab"
                  :aria-selected="activeSection === s.id"
                  :class="{ active: activeSection === s.id }"
                  @click="openSection(s.id)"
                >
                  <HudIcon :name="s.icon" size="sm" />
                  <span>{{ s.label }}</span>
                </button>
              </nav>

              <button type="button" class="menu-close" aria-label="关闭菜单" @click="store.garageOpen = false">
                <span class="menu-close-label">回湖</span>
                <HudIcon name="close" size="sm" />
              </button>
            </header>

            <nav
              v-if="currentSection.tabs.length > 1 && store.garageTab !== 'modes'"
              class="menu-subtabs"
            >
              <button
                v-for="t in currentSection.tabs"
                :key="t.id"
                type="button"
                :class="{ active: store.garageTab === t.id }"
                @click="store.garageTab = t.id"
              >
                <HudIcon :name="t.icon" size="xs" />
                <span>{{ t.label }}</span>
              </button>
            </nav>

            <div class="menu-body">
              <!-- 行囊分组：仅在桌面宽屏挂载 3D 预览，避免移动端隐藏状态下仍持续占用第二套 WebGL 上下文 -->
              <div v-if="activeSection === 'bag'" class="menu-bag-layout">
                <div v-if="isWideDesktop" class="menu-bag-stage">
                  <Showcase3D
                    :skin-id="previewSkinId"
                    :weapon-id="previewWeaponId"
                  />
                </div>
                <div class="menu-bag-content">
                  <template v-if="store.garageTab === 'profile'">
                    <ProfilePanel />
                    <p class="menu-profile-stats">
                      惊鸟 {{ store.hud.scoreboard.birdsCaught }} · 锦鲤 {{ store.hud.scoreboard.fishCaught }} · 状元题 {{ store.totalQuizSolved }}
                    </p>
                  </template>

                  <template v-else-if="store.garageTab === 'weapons'">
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
                  </template>

                  <template v-else-if="store.garageTab === 'skins'">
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
                  </template>

                  <template v-else-if="store.garageTab === 'actions'">
                    <div class="section-label">
                      <HudIcon name="firework" size="xs" />
                      <span>随身烟花</span>
                    </div>
                    <div class="btn-wrap" style="margin-bottom: 10px">
                      <button v-if="!store.hud.isNightView" class="primary-btn" @click="game?.switchToNightView(); store.garageOpen = false">
                        <HudIcon name="moon" size="sm" />
                        <span>切至星夜赏烟花</span>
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
                          <span>{{ store.hud.fireworkId === fw.id ? '已手持' : `装备${fw.shortName}` }}</span>
                        </button>
                      </div>
                    </div>

                    <div class="section-label" style="margin-top: 16px">
                      <HudIcon name="lantern" size="xs" />
                      <span>登高观景</span>
                    </div>
                    <div class="menu-list compact">
                      <button
                        v-for="vp in ROOFTOP_VIEWPOINTS"
                        :key="vp.id"
                        type="button"
                        class="menu-row"
                        @click="handleRooftopTeleport(vp.id)"
                      >
                        <strong>{{ vp.name }}</strong>
                        <span>{{ vp.subtitle }}</span>
                      </button>
                    </div>

                    <div class="section-label" style="margin-top: 16px">
                      <HudIcon name="emote" size="xs" />
                      <span>社交动作</span>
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
                      <button
                        class="guofeng-btn"
                        @click="game?.feedFish(); store.garageOpen = false"
                      >
                        <HudIcon name="fish" size="sm" />
                        <span>投喂锦鲤</span>
                      </button>
                    </div>
                  </template>
                </div>
              </div>

              <!-- 玩法分组：全屏活力体素风 Bento 海报墙 + 底部彩绘快捷载具条 -->
              <template v-else-if="store.garageTab === 'modes'">
                <div class="lobby-play-stage">
                  <div class="lobby-modes-grid">
                    <button
                      type="button"
                      class="menu-row lobby-poster mode-roam"
                      :class="{ active: store.hud.scoreboard.mode === 'roam' && !isOnlineRoom }"
                      @click="selectMode('roam')"
                    >
                      <span class="poster-wm" aria-hidden="true"><HudIcon name="lotus" size="xl" /></span>
                      <div class="poster-top">
                        <span class="poster-ico"><HudIcon name="lotus" size="xl" /></span>
                        <span v-if="store.hud.scoreboard.mode === 'roam' && !isOnlineRoom" class="poster-badge">游览中</span>
                      </div>
                      <div class="poster-copy">
                        <strong>大明湖漫游</strong>
                        <span>赏景 · 泛舟 · 登楼 · 放烟花</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      class="menu-row lobby-poster mode-coop"
                      :class="{ active: isOnlineRoom }"
                      @click="store.garageTab = 'multiplayer'"
                    >
                      <span class="poster-wm" aria-hidden="true"><HudIcon name="globe" size="xl" /></span>
                      <div class="poster-top">
                        <span class="poster-ico"><HudIcon name="globe" size="xl" /></span>
                        <span class="poster-badge">
                          {{ isOnlineRoom ? `联机中 · ${onlineHumanCount}人` : isConnectingRoom ? '连接中…' : '好友开房' }}
                        </span>
                      </div>
                      <div class="poster-copy">
                        <strong>好友联机同游</strong>
                        <span>扫码建房 · 同乘 · 烟花 · 棋牌 · 对抗</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      class="menu-row lobby-poster mode-team"
                      :class="{ active: store.hud.scoreboard.mode === 'practice_team' }"
                      @click="selectMode('practice_team')"
                    >
                      <span class="poster-wm" aria-hidden="true"><HudIcon name="flag" size="xl" /></span>
                      <div class="poster-top">
                        <span class="poster-ico"><HudIcon name="flag" size="lg" /></span>
                        <span v-if="store.hud.scoreboard.mode === 'practice_team'" class="poster-badge">进行中</span>
                      </div>
                      <div class="poster-copy">
                        <strong>红蓝团战</strong>
                        <span>4v4 阵营对决</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      class="menu-row lobby-poster mode-practice"
                      :class="{ active: store.hud.scoreboard.mode === 'practice_solo' }"
                      @click="selectMode('practice_solo')"
                    >
                      <span class="poster-wm" aria-hidden="true"><HudIcon name="swords" size="xl" /></span>
                      <div class="poster-top">
                        <span class="poster-ico"><HudIcon name="swords" size="lg" /></span>
                        <span v-if="store.hud.scoreboard.mode === 'practice_solo'" class="poster-badge">进行中</span>
                      </div>
                      <div class="poster-copy">
                        <strong>水战练习</strong>
                        <span>单人 AI 过招</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      class="menu-row lobby-poster mode-hunt"
                      :class="{ active: store.hud.scoreboard.mode === 'hunt' }"
                      @click="selectMode('hunt')"
                    >
                      <span class="poster-wm" aria-hidden="true"><HudIcon name="bird" size="xl" /></span>
                      <div class="poster-top">
                        <span class="poster-ico"><HudIcon name="bird" size="lg" /></span>
                        <span v-if="store.hud.scoreboard.mode === 'hunt'" class="poster-badge">进行中</span>
                      </div>
                      <div class="poster-copy">
                        <strong>惊鸟抓鱼</strong>
                        <span>趣捕飞禽锦鲤</span>
                      </div>
                    </button>
                  </div>

                  <div class="lobby-quick-grid">
                    <button
                      type="button"
                      class="menu-row quick-candy-card"
                      @click="game?.teleportTo('ferris'); store.garageOpen = false"
                    >
                      <span class="quick-candy-ico q-park"><HudIcon name="ferris" size="md" /></span>
                      <strong>游乐园</strong>
                    </button>
                    <button
                      type="button"
                      class="menu-row quick-candy-card"
                      @click="game?.enterHuxinMagicArena(true); store.garageOpen = false"
                    >
                      <span class="quick-candy-ico q-board"><HudIcon name="cube" size="md" /></span>
                      <strong>湖心亭魔方棋牌</strong>
                    </button>
                    <button
                      type="button"
                      class="menu-row quick-candy-card"
                      :class="{ active: store.hud.vehicle === 'car' || store.hud.vehicle === 'moto' }"
                      @click="game?.toggleCar(); store.garageOpen = false"
                    >
                      <span class="quick-candy-ico q-car"><HudIcon :name="store.hud.landVehicleStyle === 'moto' ? 'moto' : 'car'" size="md" /></span>
                      <strong>跑车 / 摩托</strong>
                    </button>
                    <button
                      type="button"
                      class="menu-row quick-candy-card"
                      :class="{ active: store.hud.vehicle === 'heli' }"
                      @click="game?.toggleHeli(); store.garageOpen = false"
                    >
                      <span class="quick-candy-ico q-heli"><HudIcon name="heli" size="md" /></span>
                      <strong>直升机</strong>
                    </button>
                    <button
                      type="button"
                      class="menu-row quick-candy-card"
                      :class="{ active: store.hud.vehicle === 'bus' }"
                      @click="game?.toggleBus(); store.garageOpen = false"
                    >
                      <span class="quick-candy-ico q-tram"><HudIcon name="tram" size="md" /></span>
                      <strong>叮铛车</strong>
                    </button>
                    <button type="button" class="menu-row quick-candy-card" @click="takePostcard">
                      <span class="quick-candy-ico q-photo"><HudIcon name="camera" size="md" /></span>
                      <strong>拍照</strong>
                    </button>
                  </div>
                </div>
              </template>

              <template v-else-if="store.garageTab === 'multiplayer'">
                <MultiplayerPanel :game="game" />
              </template>

              <!-- 舆图分组 -->
              <template v-else-if="store.garageTab === 'map'">
                <div class="menu-map-stage">
                  <div class="menu-map-head">
                    <span class="ico-inline"><HudIcon name="compass" size="sm" /> 点击地图或名录瞬移直达</span>
                    <span class="hok-tag gold">已集印章 {{ store.hud.visitedIds.length }}/{{ store.hud.totalLandmarks }}</span>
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
                        <span><i class="lg-swatch visited" />点击瞬移直达</span>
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
                        @click="game?.teleportTo(lm.id); store.setLastLandmark(lm.id); store.garageOpen = false"
                      >
                        <HudIcon v-if="store.hud.visitedIds.includes(lm.id)" name="star" size="xs" />
                        <span>{{ lm.name }}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </template>

              <!-- 设置：画面与景致 -->
              <template v-else-if="store.garageTab === 'scene'">
                <div class="menu-tab-container">
                  <div class="section-label">
                    <HudIcon name="sparkle" size="xs" />
                    <span>画面品质</span>
                  </div>
                  <div class="hok-quality-grid quality-compact">
                    <button
                      v-for="q in QUALITY_OPTIONS"
                      :key="q.id"
                      class="hok-quality-card quality-tile"
                      :class="{ active: store.hud.quality === q.id }"
                      @click="selectQuality(q.id)"
                    >
                      <span class="quality-stars" aria-hidden="true">
                        <HudIcon v-for="n in q.stars" :key="n" name="star" size="xs" />
                      </span>
                      <strong>{{ q.label }}</strong>
                    </button>
                  </div>

                  <div class="btn-wrap" style="margin-top: 12px">
                    <button
                      class="guofeng-btn"
                      :class="{ active: firstPersonMode }"
                      aria-label="切换第一视角"
                      title="切换第一视角或第三视角（快捷键 V）"
                      @click="toggleFirstPersonMode"
                    >
                      <HudIcon name="eye" size="sm" />
                      <span>视角模式：{{ firstPersonMode ? '第一视角' : '第三视角' }}</span>
                    </button>
                    <button v-if="isDev" class="guofeng-btn" :class="{ active: perfVisible }" @click="togglePerfOverlay">
                      <HudIcon name="chart" size="sm" />
                      <span>帧率监测：{{ perfVisible ? '显示中' : '已隐藏' }}</span>
                    </button>
                    <button class="guofeng-btn" @click="toggleFullscreen">
                      <HudIcon name="monitor" size="sm" />
                      <span>{{ isFullscreen ? '退出全屏' : '进入全屏' }}</span>
                    </button>
                  </div>

                  <SceneControlPanel
                    :game="game"
                    @close-garage="store.garageOpen = false"
                    @open-floating-bar="openFloatingSceneBar"
                  />

                  <div class="section-label" style="margin-top: 18px">
                    <HudIcon name="music" size="xs" />
                    <span>配乐与音效</span>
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
              </template>

              <!-- 设置：守护 -->
              <template v-else-if="store.garageTab === 'guardian'">
                <div class="menu-tab-container guardian-grid">
                  <div class="voxel-panel-card">
                    <div class="section-label">
                      <HudIcon name="book" size="xs" />
                      <span>题库类型（答题免费解锁华服与兵器）</span>
                    </div>
                    <div class="btn-wrap">
                      <button class="guofeng-btn" :class="{ active: store.quizCategory === 'mixed' }" @click="setQuizCategory('mixed')">
                        古诗 + 数学混合
                      </button>
                      <button class="guofeng-btn" :class="{ active: store.quizCategory === 'poetry' }" @click="setQuizCategory('poetry')">
                        仅古诗
                      </button>
                      <button class="guofeng-btn" :class="{ active: store.quizCategory === 'math' }" @click="setQuizCategory('math')">
                        仅数学口算
                      </button>
                    </div>
                  </div>

                  <div class="voxel-panel-card">
                    <div class="section-label">
                      <HudIcon name="timer" size="xs" />
                      <span>护眼定时提醒</span>
                    </div>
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
                  </div>

                  <div class="voxel-panel-card">
                    <div class="section-label">
                      <HudIcon name="sparkle" size="xs" />
                      <span>快速体验</span>
                    </div>
                    <div class="btn-wrap">
                      <button class="primary-btn" @click="triggerSampleQuiz">
                        <HudIcon name="book" size="sm" />
                        <span>挑战一道状元题</span>
                      </button>
                      <button class="guofeng-btn" @click="store.unlockAllForDemo()">
                        <HudIcon name="sparkle" size="sm" />
                        <span>一键解锁全部</span>
                      </button>
                    </div>
                  </div>
                </div>
              </template>

              <!-- 设置：指南 -->
              <div v-else-if="store.garageTab === 'guide'" class="menu-tab-container">
                <div class="guide-grid">
                  <div class="guide-card guide-accent-teal">
                    <div class="guide-head">
                      <span class="guide-num">01</span>
                      <strong>三端统一操控</strong>
                    </div>
                    <ul class="guide-list">
                      <li><b>统一界面</b>：桌面、手机横屏与竖屏保持一致——左下角为方向摇杆，右下角随状态自动切换「1 主键 + 最多 3 辅键」操作按钮，拖动空白画面可旋转视角。</li>
                      <li><b>键鼠双模</b>：电脑端除直接点按/拖拽摇杆外，还支持全套快捷键；鼠标在任意右侧按钮上稍作停留，即可浮现对应快捷键提示。</li>
                    </ul>
                  </div>

                  <div class="guide-card guide-accent-amber">
                    <div class="guide-head">
                      <span class="guide-num">02</span>
                      <strong>步行与互动快捷键</strong>
                    </div>
                    <ul class="guide-list">
                      <li><b>移动轻功</b>：<kbd>W A S D</kbd> 或方向键行走，<kbd>Space</kbd> 三段轻功跳跃/水中上岸，<kbd>Shift</kbd> 加速奔跑/划船疾划。</li>
                      <li><b>景区交互</b>：<kbd>E</kbd> 与道长问卦、入座魔方棋牌、坐荷花、登楼电梯、登船及乘坐游乐设施；<kbd>V</kbd> 近景围观棋局或切换过山车视角。</li>
                      <li><b>休闲趣味</b>：<kbd>V</kbd> 切换第一/第三视角（亦可在「设置」中开关），<kbd>X</kbd> 随处坐下赏景，<kbd>H</kbd> 投喂锦鲤，<kbd>P</kbd> 定格宣纸明信片，<kbd>Esc</kbd> 打开/关闭「玩法」大厅。</li>
                    </ul>
                  </div>

                  <div class="guide-card guide-accent-coral">
                    <div class="guide-head">
                      <span class="guide-num">03</span>
                      <strong>载具与乘骑操作</strong>
                    </div>
                    <ul class="guide-list">
                      <li><b>跑车 &amp; 摩托</b>：大厅快捷积木或按 <kbd>R</kbd> 召唤/下车，<kbd>B</kbd> 一键切换敞篷跑车与窄体压弯摩托；摇杆或 <kbd>W A S D</kbd> 前进转向（松手自动动能回收停稳），<kbd>Shift</kbd> 氮气、<kbd>Space</kbd> 漂移压弯、<kbd>X</kbd> 复位。</li>
                      <li><b>直升机 &amp; 跳伞</b>：大厅或按 <kbd>G</kbd> 召唤/跳伞（也可双击 <kbd>Space</kbd>），<kbd>Space</kbd> 爬升，<kbd>C</kbd> 下降落地；跳伞中随时点「呼机」或按 <kbd>G</kbd> 再拉升。</li>
                      <li><b>游船 &amp; 乘骑</b>：水中点「召船」或按 <kbd>E</kbd> 泛舟，<kbd>B</kbd> 切换木船/天鹅船；按 <kbd>F</kbd> 乘叮铛车（<kbd>H</kbd> 摇铃、<kbd>B</kbd> 切车速），乘骑设施支持 <kbd>Tab</kbd> 换座、<kbd>V</kbd> 切视角。</li>
                    </ul>
                  </div>

                  <div class="guide-card guide-accent-blue">
                    <div class="guide-head">
                      <span class="guide-num">04</span>
                      <strong>兵器、烟花、景致与同游</strong>
                    </div>
                    <ul class="guide-list">
                      <li><b>兵器与烟花</b>：在「行囊」装备或按 <kbd>1 / 2 / 3</kbd> 切兵器、<kbd>0</kbd> 一键收起；左键或 <kbd>J</kbd> 开火/燃放（长按右键区按钮可边划屏边瞄准），<kbd>B</kbd> 切换烟花款式。</li>
                      <li><b>天象与联机</b>：<kbd>T</kbd> 切昼夜、<kbd>L</kbd> 超然楼亮灯、<kbd>K</kbd> 礼花、<kbd>M</kbd> 明湖秀；在「玩法 · 同游」建房/进房，按 <kbd>Enter</kbd> 发送头顶气泡聊天，空手享免伤保护。</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Transition>
    </template>

    <!-- 中心提示 Toast -->
    <div v-if="store.notice && !store.homeOpen" class="notice-toast">
      <strong>{{ cleanUiText(store.notice.title) }}</strong>
      <span>{{ cleanUiText(store.notice.body) }}<em v-if="store.notice.count && store.notice.count > 1"> (+{{ store.notice.count - 1 }})</em></span>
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
.hud-play-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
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
