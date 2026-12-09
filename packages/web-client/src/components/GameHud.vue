<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  FIREWORK_TOOLS,
  FIREWORK_TOOL_MAP,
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
import MobileControls from './MobileControls.vue';
import HudIcon from './HudIcon.vue';
import PlayerAvatar from './PlayerAvatar.vue';
import ToolWheel, { type ToolWheelItem } from './ToolWheel.vue';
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
  fullMapCanvas,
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
const hpPercent = computed(() =>
  Math.round(Math.max(0, Math.min(1, store.hud.hp / Math.max(1, store.hud.maxHp))) * 100),
);

const lastDamageAt = ref(0);
const nowMs = ref(Date.now());
watch(
  () => store.hud.hp,
  (hp, prev) => {
    if (prev !== undefined && hp < prev) {
      lastDamageAt.value = Date.now();
      nowMs.value = lastDamageAt.value;
    }
  },
);

const isOnlineRoom = computed(() => store.room.status === 'connected');
const isOnlinePlaying = computed(() => isOnlineRoom.value && store.room.phase === 'playing');
const isInCombatMode = computed(
  () =>
    isOnlinePlaying.value ||
    store.hud.scoreboard.mode === 'practice_solo' ||
    store.hud.scoreboard.mode === 'practice_team',
);
const hpVisible = computed(
  () =>
    store.hud.hp < store.hud.maxHp &&
    (nowMs.value - lastDamageAt.value < 5000 || store.hud.hp <= 35 || isInCombatMode.value),
);

const showCrosshair = computed(
  () =>
    !!equippedWeapon.value &&
    !store.homeOpen &&
    !store.toolWheelOpen &&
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
const isMobileLayout = ref(false);
let mobileLayoutMql: MediaQueryList | null = null;

function syncMobileLayout() {
  if (typeof window === 'undefined' || !window.matchMedia) {
    isMobileLayout.value = false;
    return;
  }
  isMobileLayout.value = window.matchMedia('(pointer: coarse), (max-width: 960px)').matches;
}

const formattedNearPrompt = computed(() =>
  formatContextPrompt(store.hud.nearPrompt, isMobileLayout.value),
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
    !store.toolWheelOpen &&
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

  if (
    e.code === 'KeyQ' &&
    !e.repeat &&
    !e.isComposing &&
    !store.homeOpen &&
    !store.toolWheelOpen &&
    !store.chatOpen &&
    !anyOtherModal &&
    tag !== 'INPUT' &&
    tag !== 'TEXTAREA'
  ) {
    e.preventDefault();
    document.exitPointerLock?.();
    store.toolWheelOpen = true;
    return;
  }

  if (e.code === 'Enter' && !e.isComposing && !store.chatOpen && !store.homeOpen && !store.toolWheelOpen) {
    if (!anyOtherModal && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'BUTTON') {
      e.preventDefault();
      openChatComposer();
      return;
    }
  }
  if (e.code !== 'Escape' || e.isComposing) return;
  if (store.toolWheelOpen) {
    store.toolWheelOpen = false;
    return;
  }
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

onMounted(() => {
  syncMobileLayout();
  if (typeof window !== 'undefined' && window.matchMedia) {
    mobileLayoutMql = window.matchMedia('(pointer: coarse), (max-width: 960px)');
    mobileLayoutMql.addEventListener?.('change', syncMobileLayout);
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
    nowMs.value = Date.now();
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
  mobileLayoutMql?.removeEventListener?.('change', syncMobileLayout);
  mobileLayoutMql = null;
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
      { id: 'modes', label: '玩法', icon: 'lotus' },
      { id: 'multiplayer', label: '同游', icon: 'globe' },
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

const toolItems = computed<ToolWheelItem[]>(() => [
  {
    id: 'car',
    label: store.hud.vehicle === 'car' ? '下跑车' : '开车',
    hint: store.hud.vehicle === 'car' ? '收起跑车恢复步行' : '召唤敞篷跑车疾驰游湖',
    accent: 'car',
    icon: 'car',
    active: store.hud.vehicle === 'car',
  },
  {
    id: 'heli',
    label:
      store.hud.vehicle === 'heli'
        ? '下飞机'
        : store.hud.vehicle === 'parachute'
          ? '召飞机'
          : '开飞机',
    hint:
      store.hud.vehicle === 'heli'
        ? '高空跳伞或降落收机'
        : '召唤直升机俯瞰全湖',
    accent: 'heli',
    icon: 'heli',
    active: store.hud.vehicle === 'heli' || store.hud.vehicle === 'parachute',
  },
  equippedWeapon.value
    ? {
        id: 'weapon',
        label: '收兵器',
        hint: '收起兵器空手漫游',
        accent: 'weapon',
        icon: 'stow',
        active: true,
      }
    : {
        id: 'weapon',
        label: '兵器',
        hint: '拔出兵器参与水战打鸟',
        accent: 'weapon',
        icon: 'swords',
      },
  equippedFirework.value
    ? {
        id: 'firework',
        label: '收烟花',
        hint: '收起手持烟花',
        accent: 'firework',
        icon: 'stow',
        active: true,
      }
    : {
        id: 'firework',
        label: '烟花',
        hint: '手持烟花点亮明湖夜空',
        accent: 'firework',
        icon: 'firework',
      },
  {
    id: 'scene',
    label: store.sceneBarOpen ? '关观天' : '观天',
    hint: store.sceneBarOpen ? '收起天象景致条' : '实时切换昼夜四季天气',
    accent: 'scene',
    icon: 'sun',
    active: store.sceneBarOpen,
  },
  {
    id: 'photo',
    label: '拍照',
    hint: '定格此刻宣纸游记明信片',
    accent: 'photo',
    icon: 'camera',
  },
  {
    id: 'actions',
    label: '动作',
    hint: '坐下赏景、挥手与烟花动作',
    accent: 'actions',
    icon: 'emote',
  },
]);

function onToolSelect(id: string) {
  store.toolWheelOpen = false;
  switch (id) {
    case 'car':
      props.game?.toggleCar();
      break;
    case 'heli':
      props.game?.toggleHeli();
      break;
    case 'weapon':
      if (equippedWeapon.value) handleWeaponAction(null);
      else quickDrawCombatWeapon();
      break;
    case 'firework':
      if (equippedFirework.value) props.game?.setFireworkTool(null);
      else props.game?.cycleFireworkTool(false);
      break;
    case 'scene':
      store.sceneBarOpen = !store.sceneBarOpen;
      break;
    case 'photo':
      takePostcard();
      break;
    case 'actions':
      openGarage('actions');
      break;
  }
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
        :inert="store.garageOpen || store.divinationOpen || store.magicArenaOpen"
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
          <em>·</em>
          <span>血 {{ store.hud.hp }}</span>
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

      <!-- 右上角：简洁体素风玩法大厅入口（移除了格格不入的左上角头像；桌面端附带工具轮盘入口，联机时附带聊天按钮） -->
      <div v-if="!store.garageOpen" class="hud-corner interactive">
        <button
          v-if="isOnlineRoom"
          type="button"
          class="mp-chat-toggle hud-voxel-chip fade-when-idle"
          :class="{ active: store.chatOpen }"
          aria-label="发送头顶气泡文字"
          title="聊天打字（Enter，文字从角色头顶冒出）"
          @click="toggleChatComposer"
        >
          <HudIcon name="chat" size="sm" />
          <span class="hud-chip-text">聊天</span>
        </button>
        <button
          type="button"
          @keydown.space.prevent
          class="hud-tool-entry hud-voxel-chip fade-when-idle"
          :class="{ active: store.toolWheelOpen }"
          aria-label="打开随身工具轮盘"
          title="打开随身工具轮盘（按住 Q）：开车、开飞机、兵器、烟花、观天、拍照"
          @click="store.toolWheelOpen = !store.toolWheelOpen"
        >
          <span class="hud-voxel-ico ico-tool"><HudIcon name="sparkle" size="xs" /></span>
          <span class="hud-chip-text">工具</span>
        </button>
        <button
          type="button"
          ref="menuEntry"
          @keydown.space.prevent
          class="menu-seal hud-lobby-entry garage-entry-btn interactive fade-when-idle"
          :class="{ online: isOnlineRoom }"
          aria-label="打开玩法菜单"
          :title="`${store.playerNickname} · 点击打开玩法大厅（Esc）`"
          @click="openGarage(isOnlineRoom ? 'multiplayer' : 'modes')"
        >
          <span class="hud-voxel-ico ico-lobby"><HudIcon :name="isOnlineRoom ? 'globe' : 'lotus'" size="xs" /></span>
          <span class="hud-chip-text">{{ isOnlineRoom ? '同游' : '玩法' }}</span>
          <span v-if="isOnlineRoom" class="online-dot" />
        </button>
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
      <div class="context-prompt-group">
        <button
          type="button"
          class="context-prompt"
          :class="{ clickable: store.hud.actionCanAct }"
          @click="store.hud.actionCanAct && game?.triggerEAction()"
        >
          <HudIcon v-if="store.hud.actionCanAct" name="sparkle" size="xs" />
          <span>{{ formattedNearPrompt }}</span>
        </button>
        <button
          v-if="store.hud.actionCanSpectate"
          type="button"
          class="context-prompt clickable context-prompt-secondary"
          @click="game?.enterHuxinSpectator()"
        >
          <HudIcon name="eye" size="xs" />
          <span>围观</span>
        </button>
      </div>
    </div>

      <!-- 情境血条（受伤/低血/对局且未满血时显示） -->
      <div v-if="hpVisible" class="hud-hp" :class="{ low: store.hud.hp <= 35 }">
        <div class="hud-hp-track">
          <i :style="{ width: `${hpPercent}%` }" />
        </div>
        <span class="hud-hp-num">{{ store.hud.hp }}</span>
      </div>

      <!-- 桌面端武器快捷键提示 -->
      <div v-if="equippedWeapon" class="hud-weapon-hint fade-when-idle">
        {{ equippedWeapon.name }} · 1 2 3 切换 · 0 收起
      </div>
      <div v-else-if="equippedFirework" class="hud-weapon-hint fade-when-idle">
        {{ equippedFirework.shortName }} · B 换款
      </div>

      <!-- 手机端 / 触控设备控制 -->
      <MobileControls :game="game" @open-tools="store.toolWheelOpen = true" />

      <!-- 随身工具轮盘（按住 Q / 手机右下工具键或长按唤出） -->
      <ToolWheel
        v-if="store.toolWheelOpen"
        :items="toolItems"
        @select="onToolSelect"
        @close="store.toolWheelOpen = false"
      />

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
              <!-- 行囊分组：桌面端左列 3D 预览，移动端隐藏 -->
              <div v-if="activeSection === 'bag'" class="menu-bag-layout">
                <div class="menu-bag-stage">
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
                        <span>单人与 AI 过招</span>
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
                        <span>趣捕明湖飞禽锦鲤</span>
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
                        <span class="poster-ico"><HudIcon name="globe" size="lg" /></span>
                        <span v-if="isOnlineRoom" class="poster-badge">联机中</span>
                      </div>
                      <div class="poster-copy">
                        <strong>好友同游</strong>
                        <span>扫码建房共游</span>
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
                      :class="{ active: store.hud.vehicle === 'car' }"
                      @click="game?.toggleCar(); store.garageOpen = false"
                    >
                      <span class="quick-candy-ico q-car"><HudIcon name="car" size="md" /></span>
                      <strong>跑车</strong>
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
                      <strong>双端操控</strong>
                    </div>
                    <ul class="guide-list">
                      <li><b>手机端</b>：左半屏滑动走位，右侧轻点跳跃/爬升，直升机支持下降与跳伞；点右侧工具钮或长按右下区域唤出轮盘（支持滑动选定）。</li>
                      <li><b>电脑端</b>：<kbd>W A S D</kbd> 移动，<kbd>Space</kbd> 跳跃/爬升，<kbd>C</kbd> 下降，按住 <kbd>Q</kbd> 打开工具轮盘，<kbd>1/2/3</kbd> 切兵器，<kbd>0</kbd> 收起，<kbd>B</kbd> 切烟花/船型，<kbd>X</kbd> 坐下，<kbd>H</kbd> 喂鱼/摇铃，<kbd>P</kbd> 拍明信片，<kbd>T/K/M/L/V</kbd> 调景演艺，<kbd>Esc</kbd> 开关菜单。</li>
                    </ul>
                  </div>

                  <div class="guide-card guide-accent-amber">
                    <div class="guide-head">
                      <span class="guide-num">02</span>
                      <strong>玩法切换</strong>
                    </div>
                    <ul class="guide-list">
                      <li>右上角「玩法」按钮打开大厅，在「玩法」中可随时切换漫游、练习、团战、打鸟或同游。</li>
                      <li>在随身「工具」轮盘（按 <kbd>Q</kbd> 或点右下工具键）中可一键开车、开飞机、切兵器、放烟花与调景。</li>
                    </ul>
                  </div>

                  <div class="guide-card guide-accent-coral">
                    <div class="guide-head">
                      <span class="guide-num">03</span>
                      <strong>载具与乘骑</strong>
                    </div>
                    <ul class="guide-list">
                      <li><b>跑车 &amp; 直升机</b>：可通过大厅快捷积木或键盘 <kbd>R</kbd> / <kbd>G</kbd> 召唤，副驾支持环顾射击。</li>
                      <li><b>叮铛车 / 画舫 / 游乐园</b>：靠近按 <kbd>E</kbd>（或 <kbd>F</kbd> 乘叮铛车），支持 <kbd>Tab</kbd> 换座与视角切换。</li>
                    </ul>
                  </div>

                  <div class="guide-card guide-accent-blue">
                    <div class="guide-head">
                      <span class="guide-num">04</span>
                      <strong>联机同游</strong>
                    </div>
                    <ul class="guide-list">
                      <li>在「玩法 · 同游」中开房或输入口令进房，房主可随时切换同游、混战或团战。</li>
                      <li>同游下空手免伤安心赏景，持枪可自由切磋。</li>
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
