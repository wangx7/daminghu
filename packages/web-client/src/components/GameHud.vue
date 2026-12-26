<script setup lang="ts">
import { computed, defineAsyncComponent, defineComponent, h, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  FIREWORK_TOOLS,
  PLAYER_ACTIONS,
  ROOFTOP_VIEWPOINTS,
  SEASON_SKINS,
  SKIN_MAP,
  WEAPON_CATALOG,
  WEAPON_MAP,
  detectDefaultSkinId,
  type EquippedFireworkId,
  type EquippedWeaponId,
  type GameMode,
  type PerfStats,
  type PlayerActionId,
  type SkinId,
} from '@daminghu/shared';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { useGameStore, type GarageTab } from '../stores/gameStore';
import { useMinimap } from '../composables/useMinimap';
import GameControls from './GameControls.vue';
import HudIcon from './HudIcon.vue';
import PlayerAvatar from './PlayerAvatar.vue';
import FloatingSceneBar from './FloatingSceneBar.vue';
import HudChatBar from './hud/HudChatBar.vue';
import HudCombatOverlay from './hud/HudCombatOverlay.vue';
import HudPlayModesTab from './hud/HudPlayModesTab.vue';
import HudPostcardModal from './hud/HudPostcardModal.vue';
import HudSettingsTabs from './hud/HudSettingsTabs.vue';
import {
  FIREWORK_ICON_MAP,
  PLAYER_ACTION_ICON_MAP,
  cleanUiText,
  formatContextPrompt,
  getVehicleIcon,
  type HudIconName,
} from '../utils/hudIcons';
import { STORAGE_KEYS, readNumber, readStorage, writeStorage } from '../utils/storage';

const AsyncLoadErrorFallback = defineComponent({
  name: 'AsyncLoadErrorFallback',
  setup() {
    return () =>
      h(
        'div',
        {
          style: 'padding:16px;text-align:center;font-size:13px;opacity:0.85;',
          role: 'status',
        },
        '当前离线或模块加载失败，请联网后重试。',
      );
  },
});

function defineResilientAsyncComponent<T extends Parameters<typeof defineAsyncComponent>[0]>(
  loader: T,
  onTerminalError?: () => void,
) {
  return defineAsyncComponent({
    loader: loader as () => Promise<any>,
    timeout: 12000,
    errorComponent: AsyncLoadErrorFallback,
    onError(_error, retry, fail, attempts) {
      if (attempts <= 2) {
        retry();
      } else {
        fail();
        onTerminalError?.();
      }
    },
  });
}

const props = defineProps<{
  game: DamingLakeGame | null;
}>();

const store = useGameStore();

const Showcase3D = defineResilientAsyncComponent(() => import('./Showcase3D.vue'));
const QuizModal = defineResilientAsyncComponent(
  () => import('./QuizModal.vue'),
  () => {
    store.activeQuiz = null;
    store.showNotice('离线提示', '答题模块加载失败，已自动返回游览。');
  },
);
const DivinationModal = defineResilientAsyncComponent(
  () => import('./DivinationModal.vue'),
  () => {
    store.closeDivination();
    store.showNotice('离线提示', '问卦模块加载失败，已自动返回游览。');
  },
);
const MultiplayerPanel = defineResilientAsyncComponent(() => import('./MultiplayerPanel.vue'));
const ProfilePanel = defineResilientAsyncComponent(() => import('./ProfilePanel.vue'));
const MatchResultModal = defineResilientAsyncComponent(
  () => import('./MatchResultModal.vue'),
  () => {
    store.setMatchResult(null);
    store.showNotice('离线提示', '结算面板加载失败，已自动返回游览。');
  },
);
const TabletopOverlayHud = defineResilientAsyncComponent(
  () => import('./boardgames/TabletopOverlayHud.vue'),
  () => {
    props.game?.leaveHuxinMagicArena();
    store.magicArenaOpen = false;
    store.showNotice('离线提示', '棋牌界面加载失败，已自动退回湖面。');
  },
);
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

const chatBarRef = ref<InstanceType<typeof HudChatBar> | null>(null);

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

function openChatComposer() {
  store.chatOpen = true;
}

function closeChatComposer() {
  if (chatBarRef.value) {
    chatBarRef.value.close();
  } else {
    store.chatOpen = false;
  }
}

const firstPersonMode = computed(() => !!store.hud.firstPerson);
const isDrivingCar = computed(
  () => (store.hud.vehicle === 'car' || store.hud.vehicle === 'moto') && !store.hud.isPassenger && !store.hud.activeRideId,
);
const isFlyingHeli = computed(
  () => store.hud.vehicle === 'heli' && !store.hud.isPassenger && !store.hud.activeRideId,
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

const isDev = import.meta.env.DEV;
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

const isOnlineRoom = computed(() => store.room.status === 'connected');
const isConnectingRoom = computed(() => store.room.status === 'creating' || store.room.status === 'joining');
const onlineHumanCount = computed(() => store.room.members.filter((m) => !m.isBot).length);
const isOnlinePlaying = computed(() => isOnlineRoom.value && store.room.phase === 'playing');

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
    const isMenuEntryFocused = e.target === menuEntry.value;
    if (!anyOtherModal && tag !== 'INPUT' && tag !== 'TEXTAREA' && (tag !== 'BUTTON' || isMenuEntryFocused)) {
      e.preventDefault();
      openChatComposer();
      return;
    }
  }
  if (e.code !== 'Escape' || e.isComposing) return;
  // 按视觉堆叠从顶层到底层消费 Escape，防止上层弹窗（如强制答题/算卦）存在时误关闭底层棋牌
  if (store.activeQuiz || store.divinationOpen) return;
  if (store.matchResult) {
    e.preventDefault();
    const isLocalPractice = store.matchResult.rankings[0]?.id === 'local_practice';
    store.setMatchResult(null);
    if (isLocalPractice && store.hud.scoreboard.mode !== 'roam') {
      props.game?.setGameMode('roam');
    }
    return;
  }
  if (store.postcard) {
    e.preventDefault();
    store.postcard = null;
    return;
  }
  if (store.chatOpen) {
    e.preventDefault();
    e.stopImmediatePropagation();
    closeChatComposer();
    return;
  }
  if (store.garageOpen) {
    e.preventDefault();
    store.garageOpen = false;
    return;
  }
  if (store.magicArenaOpen) {
    e.preventDefault();
    props.game?.leaveHuxinMagicArena();
    store.magicArenaOpen = false;
    return;
  }
  if (store.sceneBarOpen) {
    e.preventDefault();
    store.sceneBarOpen = false;
    return;
  }
  if (!store.homeOpen) {
    e.preventDefault();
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
  for (const evt of IDLE_EVENTS) {
    window.addEventListener(evt, resetIdle, { passive: true });
  }
  resetIdle();
  syncPerfPolling();
  guardianTimer = window.setInterval(() => {
    if (
      document.hidden ||
      store.homeOpen ||
      !store.antiAddictionEnabled ||
      store.activeQuiz ||
      store.magicArenaOpen ||
      store.divinationOpen ||
      store.matchResult
    ) {
      return;
    }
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
  store.chatOpen = false;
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

function takePostcard() {
  if (!props.game) return;
  store.garageOpen = false;
  store.postcard = props.game.capturePostcardImage();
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
      <HudCombatOverlay
        :first-person-mode="firstPersonMode"
        :is-driving-car="isDrivingCar"
        :is-flying-heli="isFlyingHeli"
        :is-dev="isDev"
        :perf-visible="perfVisible"
        :perf-stats="perfStats"
      />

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
            @keydown.enter.prevent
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
    <HudChatBar ref="chatBarRef" :game="game" />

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
                <HudPlayModesTab
                  :game="game"
                  :is-online-room="isOnlineRoom"
                  :is-connecting-room="isConnectingRoom"
                  :online-human-count="onlineHumanCount"
                  @select-mode="selectMode"
                  @take-postcard="takePostcard"
                />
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

              <!-- 设置分组：画面与景致 / 守护 / 指南 -->
              <HudSettingsTabs
                v-else-if="store.garageTab === 'scene' || store.garageTab === 'guardian' || store.garageTab === 'guide'"
                :game="game"
                :first-person-mode="firstPersonMode"
                :is-dev="isDev"
                :perf-visible="perfVisible"
                :is-fullscreen="isFullscreen"
                v-model:bgm-vol="bgmVol"
                @toggle-first-person="toggleFirstPersonMode"
                @toggle-perf="togglePerfOverlay"
                @toggle-fullscreen="toggleFullscreen"
                @open-floating-bar="openFloatingSceneBar"
              />
            </div>
          </div>
        </div>
      </Transition>
    </template>

    <!-- 中心提示 Toast -->
    <div v-if="store.notice && !store.homeOpen" class="notice-toast" role="status" aria-live="polite">
      <strong>{{ cleanUiText(store.notice.title) }}</strong>
      <span>{{ cleanUiText(store.notice.body) }}<em v-if="store.notice.count && store.notice.count > 1"> (+{{ store.notice.count - 1 }})</em></span>
    </div>

    <!-- 宣纸明信片预览与下载弹窗 -->
    <HudPostcardModal />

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
</style>
