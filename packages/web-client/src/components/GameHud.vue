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
import {
  bindMinimapResizeCallback,
  getMinimapTransform,
  invalidateMinimapCanvasSize,
  type DamingLakeGame,
} from '@daminghu/engine-core';
import { useGameStore, type GarageTab } from '../stores/gameStore';
import MobileControls from './MobileControls.vue';
import { STORAGE_KEYS, readNumber, writeStorage } from '../utils/storage';

const Showcase3D = defineAsyncComponent(() => import('./Showcase3D.vue'));
const QuizModal = defineAsyncComponent(() => import('./QuizModal.vue'));
const DivinationModal = defineAsyncComponent(() => import('./DivinationModal.vue'));
const MultiplayerPanel = defineAsyncComponent(() => import('./MultiplayerPanel.vue'));
const MatchResultModal = defineAsyncComponent(() => import('./MatchResultModal.vue'));
const TabletopOverlayHud = defineAsyncComponent(() => import('./boardgames/TabletopOverlayHud.vue'));

const props = defineProps<{
  game: DamingLakeGame | null;
}>();

const store = useGameStore();
const minimapCanvas = ref<HTMLCanvasElement | null>(null);
const fullMapCanvas = ref<HTMLCanvasElement | null>(null);
const hoveredMapLandmark = ref<{ id: string; name: string } | null>(null);
const bgmVol = ref(26);
bgmVol.value = readNumber(STORAGE_KEYS.bgmVolume, 0, 100) ?? bgmVol.value;
watch(() => [props.game, bgmVol.value] as const, ([game, vol]) => {
  game?.setBgmVolume(vol / 100);
}, { immediate: true });
const aimSensitivity = ref(100);
aimSensitivity.value = readNumber(STORAGE_KEYS.aimSensitivity, 40, 240) ?? aimSensitivity.value;
watch(() => [props.game, aimSensitivity.value] as const, ([game, percent]) => {
  game?.setAimSensitivity(percent / 100);
}, { immediate: true });
function saveAimSensitivity() {
  writeStorage(STORAGE_KEYS.aimSensitivity, String(aimSensitivity.value));
}
const chatDraft = ref('');
const chatInputRef = ref<HTMLInputElement | null>(null);
const keyboardOffsetPx = ref(0);
const portraitDismissed = ref(false);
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

function isActionActive(actionId: PlayerActionId): boolean {
  if (actionId === 'sit') return store.hud.sittingAnywhere;
  return store.hud.activeEmote === actionId;
}
const CHAT_QUICK_EMOJIS = ['🎆', '✨', '🌌', '❤️', '😂', '👏', '🔥', '🏮'];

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

function appendChatEmoji(emoji: string) {
  chatDraft.value = (chatDraft.value + emoji).slice(0, 36);
  chatInputRef.value?.focus({ preventScroll: true });
}

function selectFireworkTool(id: EquippedFireworkId) {
  props.game?.setFireworkTool(id);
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

// QQ 飞车车库左侧 3D 展台预览状态（可先 3D 预览再决定解锁/穿戴）
const previewSkinId = ref<SkinId>(store.hud.skinId);
const previewWeaponId = ref<EquippedWeaponId>(store.hud.weaponId);

const currentSkin = computed(() => SKIN_MAP[store.hud.skinId]);
const previewSkin = computed(() => SKIN_MAP[previewSkinId.value]);
const previewWeapon = computed(() => (previewWeaponId.value ? WEAPON_MAP[previewWeaponId.value] : null));
const equippedWeapon = computed(() => (store.hud.weaponId ? WEAPON_MAP[store.hud.weaponId] : null));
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

async function toggleFullscreenLandscape() {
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
        '当前浏览器（如 iOS Safari / 微信）不支持网页一键全屏，请横屏游玩或「添加到主屏幕」以获得纯全屏体验。',
      );
      return;
    }

    syncFullscreenState();
    const orientation = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
    if (orientation?.lock) {
      try {
        await orientation.lock('landscape');
      } catch {
        // 部分浏览器允许全屏但不允许脚本强制锁屏，忽略即可
      }
    }
  } catch {
    store.showNotice('全屏提示', '请将手机横向旋转，享受 1:1 大明湖横屏全视野！');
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

function redrawMaps() {
  if (minimapCanvas.value && props.game) {
    props.game.renderMinimap(minimapCanvas.value, false);
  }
  if (store.landmarksOpen && fullMapCanvas.value && props.game) {
    props.game.renderMinimap(fullMapCanvas.value, true, hoveredMapLandmark.value?.id ?? null);
  }
}

function handleViewportMapResize() {
  invalidateMinimapCanvasSize(minimapCanvas.value);
  invalidateMinimapCanvasSize(fullMapCanvas.value);
  redrawMaps();
}

function handleGlobalEsc(e: KeyboardEvent) {
  if (e.code === 'F3' && !e.isComposing) {
    e.preventDefault();
    perfVisible.value = !perfVisible.value;
    syncPerfPolling();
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
  window.addEventListener('resize', handleViewportMapResize, { passive: true });
  window.addEventListener('orientationchange', handleViewportMapResize, { passive: true });
  window.addEventListener('keydown', handleGlobalEsc);
  window.visualViewport?.addEventListener('resize', updateKeyboardOffset);
  window.visualViewport?.addEventListener('scroll', updateKeyboardOffset);
  if (minimapCanvas.value) {
    bindMinimapResizeCallback(minimapCanvas.value, redrawMaps);
  }
  redrawMaps();
  nextTick(() => redrawMaps());
  document.fonts?.ready?.then(() => redrawMaps()).catch(() => {});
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
  window.removeEventListener('resize', handleViewportMapResize);
  window.removeEventListener('orientationchange', handleViewportMapResize);
  window.removeEventListener('keydown', handleGlobalEsc);
  window.visualViewport?.removeEventListener('resize', updateKeyboardOffset);
  window.visualViewport?.removeEventListener('scroll', updateKeyboardOffset);
  if (minimapCanvas.value) bindMinimapResizeCallback(minimapCanvas.value, null);
  if (fullMapCanvas.value) bindMinimapResizeCallback(fullMapCanvas.value, null);
  stopDesktopFire();
  if (perfTimer !== null) window.clearInterval(perfTimer);
  if (guardianTimer !== null) window.clearInterval(guardianTimer);
});

// 监听整个 HUD 快照（已由引擎 15Hz 节流）及 game 实例就绪，确保首帧静止与重连/重建时小地图立即绘制
watch(
  () => [props.game, store.hud] as const,
  () => {
    redrawMaps();
  },
  { flush: 'post' },
);

watch(
  () => store.landmarksOpen,
  async (open) => {
    hoveredMapLandmark.value = null;
    if (!open) return;
    await nextTick();
    if (fullMapCanvas.value && props.game) {
      bindMinimapResizeCallback(fullMapCanvas.value, redrawMaps);
      invalidateMinimapCanvasSize(fullMapCanvas.value);
      props.game.renderMinimap(fullMapCanvas.value, true);
    }
  },
);

function resolveLandmarkAtMapEvent(ev: MouseEvent): { id: string; name: string } | null {
  const canvas = fullMapCanvas.value;
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const px = ev.clientX - rect.left;
  const py = ev.clientY - rect.top;
  const { scale, toWorldX, toWorldZ } = getMinimapTransform(rect.width, rect.height);
  const wx = toWorldX(px);
  const wz = toWorldZ(py);
  // 自适应触控与鼠标吸附半径（手机小屏保证至少 ~18px 舒适触控半径，不偏位不漏点）
  const maxDist = Math.min(115, Math.max(72, 18 / Math.max(scale, 0.05)));
  let best: { id: string; name: string } | null = null;
  let bestDist = maxDist;
  for (const lm of store.landmarks) {
    const d = Math.hypot(lm.x - wx, lm.z - wz);
    if (d < bestDist) {
      bestDist = d;
      best = { id: lm.id, name: lm.name };
    }
  }
  return best;
}

watch(
  () => hoveredMapLandmark.value?.id ?? null,
  () => {
    if (store.landmarksOpen && fullMapCanvas.value && props.game) {
      props.game.renderMinimap(fullMapCanvas.value, true, hoveredMapLandmark.value?.id ?? null);
    }
  },
);

function handleFullMapMove(ev: MouseEvent) {
  hoveredMapLandmark.value = resolveLandmarkAtMapEvent(ev);
}

function handleFullMapClick(ev: MouseEvent) {
  if (!props.game) return;
  const hit = resolveLandmarkAtMapEvent(ev);
  if (hit) {
    props.game.teleportTo(hit.id);
    store.landmarksOpen = false;
  }
}

function openGarage(tab: GarageTab = 'skins') {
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
    title: `解锁皮肤 · ${skin.name}`,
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
    store.showNotice('已收起武器', '空手轻松漫游大明湖');
    return;
  }
  if (store.unlockedWeapons.includes(id)) {
    props.game?.setWeapon(id);
    return;
  }
  const w = WEAPON_MAP[id];
  store.requestQuiz({
    title: `解锁免费武器 · ${w.name}`,
    subtitle: '答对 1 道趣味古诗/数学题即可立即上手（可打鸟抓鱼/对战）',
    requiredCount: 1,
    mandatory: false,
    onSuccess: () => {
      store.unlockWeapon(id);
      props.game?.setWeapon(id);
      store.showNotice('武器解锁', `已装备「${w.name}」，去湖畔试试打鸟抓鱼吧！`);
    },
  });
}

function selectMode(mode: GameMode) {
  if (isOnlineRoom.value && mode !== 'roam') {
    props.game?.leaveMultiplayerRoom();
    store.showNotice('已退出联机房间', '正在进入单机挑战模式');
  }
  if (mode !== 'roam' && store.unlockedWeapons.length === 0) {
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

    <!-- 屏幕中央动态准星 + 实时锁敌变红/目标距离 + 命中叉 (Hitmarker) + 伤害飘字 -->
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

    <!-- 左上角：极简不挡视野的团团徽章胶囊 -->
    <div class="hud-tl interactive" @click="openGarage('skins')">
      <div class="avatar-seal">{{ store.playerNickname.slice(0, 1) || '团' }}</div>
      <div class="player-meta">
        <div class="player-name-row">
          <span>{{ store.playerNickname }}</span>
          <span class="skin-pill">{{ currentSkin.name }}</span>
        </div>
        <div class="coord-line">
          {{ store.hud.seasonLabel }} · 印章 {{ store.hud.visitedIds.length }}/{{ store.hud.totalLandmarks }}
        </div>
      </div>
    </div>

    <!-- F3 / ?perf=1 轻量无毛玻璃性能监测条 -->
    <div v-if="perfVisible && perfStats" class="perf-hud">
      <span>FPS {{ perfStats.fps }} ({{ perfStats.frameMs }}ms · P95 {{ perfStats.p95Ms }}ms)</span>
      <span>DC {{ perfStats.calls }} · Tris {{ (perfStats.triangles / 1000).toFixed(0) }}k · Trees {{ perfStats.visibleTrees }}</span>
      <span>Geo {{ perfStats.geometries }} · Tex {{ perfStats.textures }} · Bloom {{ perfStats.bloomActive ? 'ON' : 'OFF' }}{{ perfStats.jsHeapMB !== null ? ` · Heap ${perfStats.jsHeapMB}MB` : '' }}</span>
    </div>

    <!-- 顶部中央：自由漫游时留空；联机对战 / 打鸟抓鱼 / AI 演练时显示轻量化计分条与聊天气泡 -->
    <div class="hud-tc">
      <div v-if="isOnlinePlaying && store.room.config.mode === 'team'" class="scoreboard-bar">
        <div class="team-score red">
          <span>超然红</span>
          <strong>{{ store.room.redScore }}</strong>
        </div>
        <div class="match-timer">{{ matchTimerText }}</div>
        <div class="team-score blue">
          <strong>{{ store.room.blueScore }}</strong>
          <span>历下蓝</span>
        </div>
      </div>

      <div v-else-if="isOnlinePlaying && store.room.config.mode === 'ffa'" class="hunt-bar">
        <span>⚔️ 个人混战</span>
        <span>⏱ {{ matchTimerText }}</span>
        <span>❤️ {{ store.hud.hp }}</span>
      </div>

      <div v-else-if="store.hud.scoreboard.mode === 'hunt'" class="hunt-bar">
        <span>🕊️ 惊鸟 {{ store.hud.scoreboard.birdsCaught }}</span>
        <span>🐟 锦鲤 {{ store.hud.scoreboard.fishCaught }}</span>
      </div>

      <div
        v-else-if="store.hud.scoreboard.mode === 'practice_solo' || store.hud.scoreboard.mode === 'practice_team'"
        class="scoreboard-bar"
      >
        <div class="team-score red">
          <span>超然红</span>
          <strong>{{ store.hud.scoreboard.redScore }}</strong>
        </div>
        <div class="match-timer">{{ matchTimerText }}</div>
        <div class="team-score blue">
          <strong>{{ store.hud.scoreboard.blueScore }}</strong>
          <span>历下蓝</span>
        </div>
        <div class="hp-pill" :class="{ low: store.hud.hp <= 35 }">❤️ {{ store.hud.hp }}</div>
      </div>

      <!-- URL 邀请扫码进房横幅 -->
      <div v-if="store.pendingInviteCode && !isOnlineRoom" class="invite-banner interactive">
        <span>好友邀你进房 <b>{{ store.pendingInviteCode }}</b></span>
        <button class="primary-btn" @click="acceptPendingInvite">一键加入</button>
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
      <strong>{{ store.notice.title }}</strong>
      <span>{{ store.notice.body }}</span>
    </div>

    <!-- 右上角：紧凑小地图 + 唯一统一「玩法」入口（联机中附带快捷聊天键） -->
    <div class="hud-tr">
      <div class="minimap-card interactive" title="点击展开大明湖景点导览与传送" @click="store.landmarksOpen = true">
        <canvas ref="minimapCanvas" class="minimap-canvas" width="352" height="150" />
      </div>
      <div class="tr-btn-row">
        <button
          class="mp-chat-toggle mobile-fs-btn"
          :aria-label="isFullscreen ? '退出全屏' : '全屏横屏'"
          :title="isFullscreen ? '退出全屏' : '全屏横屏'"
          @click="toggleFullscreenLandscape"
        >
          <svg class="m-ico" viewBox="0 0 24 24">
            <path v-if="!isFullscreen" d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
            <path v-else d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
          </svg>
        </button>
        <button
          class="mp-chat-toggle"
          :class="{ active: store.chatOpen }"
          aria-label="发送头顶气泡文字"
          title="聊天打字（Enter，文字从角色头顶冒出）"
          @click="toggleChatComposer"
        >
          💬
        </button>
        <button
          class="garage-entry-btn"
          :class="{ online: isOnlineRoom }"
          @click="openGarage(isOnlineRoom ? 'multiplayer' : 'modes')"
        >
          <span v-if="isOnlineRoom" class="online-dot" />
          <span>{{ isOnlineRoom ? `玩法 · ${onlineHumanCount}人` : '玩法' }}</span>
        </button>
      </div>
    </div>

    <!-- 自由打字头顶冒泡聊天条（单机 & 联机通用；移动端监听 visualViewport 精准紧贴软键盘上方） -->
    <div
      v-if="store.chatOpen"
      class="chat-composer-shell interactive"
      :style="keyboardOffsetPx > 0 ? { bottom: `${keyboardOffsetPx + 8}px` } : undefined"
    >
      <div class="chat-quick-strip">
        <button
          v-for="em in CHAT_QUICK_EMOJIS"
          :key="em"
          type="button"
          class="chat-emoji-btn"
          @click="appendChatEmoji(em)"
        >
          {{ em }}
        </button>
        <button
          v-for="p in QUICK_CHAT_PHRASES"
          :key="p"
          type="button"
          class="chat-phrase-chip"
          @click="sendPhrase(p)"
        >
          {{ p }}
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
          placeholder="说点什么… 文字会从你头顶冒出来 ✨"
          @keydown.esc.stop.prevent="closeChatComposer"
        />
        <button type="submit" class="chat-send-btn">发送</button>
        <button type="button" class="chat-close-btn" aria-label="关闭聊天框" @click="closeChatComposer">✕</button>
      </form>
    </div>

    <!-- 左下角（手机端自动移至左上角下方避开摇杆）：乘坐载具/同乘时显示速度、海拔、氮气与载具耐久 -->
    <div v-if="store.hud.vehicle !== 'foot' || store.hud.isPassenger" class="hud-bl">
      <div class="vehicle-badge">
        <span class="speed-num">{{ store.hud.speedKmh }}</span>
        <div class="vehicle-meta">
          <span>{{ store.hud.isPassenger ? '副驾/舱位' : `${store.hud.altitude}m` }} · KM/H</span>
          <div v-if="store.hud.vehicle === 'car'" class="nitro-mini-bar">
            <i :style="{ width: `${Math.round(Math.max(0, Math.min(1, store.hud.nitroRatio)) * 100)}%` }" />
          </div>
          <div v-if="isOnlinePlaying && store.room.config.mode !== 'coop_roam' && store.hud.vehicleMaxHp > 0" class="vehicle-hp-bar">
            <i :style="{ width: `${Math.round(Math.max(0, Math.min(1, store.hud.vehicleHp / store.hud.vehicleMaxHp)) * 100)}%` }" />
          </div>
        </div>
      </div>
    </div>

    <!-- 底部中央：乘骑专属快捷条（换座/第一人称/发车/叮铛摇铃/切船型）+ 靠近互动提示 -->
    <div v-if="store.hud.activeRideId || store.hud.vehicle === 'boat'" class="ride-control-bar interactive">
      <template v-if="store.hud.activeRideId">
        <span class="ride-badge">
          {{ store.hud.statusText }}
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
          🔔 摇铃
        </button>
        <button v-if="store.hud.canRingDingdangBell" class="ride-chip" @click="game?.toggleDingdangVoice()">
          {{ store.hud.dingdangVoiceEnabled ? '🔊 唱词开' : '🔇 唱词关' }}
        </button>
        <button class="ride-chip exit" @click="game?.leavePublicRide()">下来</button>
      </template>
      <template v-else-if="store.hud.vehicle === 'boat' && !store.hud.isPassenger">
        <span class="ride-badge">
          {{ store.hud.statusText }}
          <em> {{ store.hud.activeRideOccupants || 1 }}/{{ store.hud.activeRideCapacity || 4 }}人</em>
        </span>
        <button class="ride-chip accent" @click="game?.toggleBoatStyle()">
          {{ store.hud.boatStyle === 'swan' ? '🛶 换古典木船' : '🦢 换天鹅脚踏船' }}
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
        {{ store.hud.nearPrompt }}
      </button>
    </div>

    <!-- 右下角：桌面端跳跃；仅当装备战斗武器或拿出随身烟花后才临时浮现快捷条与开火/燃放键，平时零常驻干扰 -->
    <div class="hud-br">
      <div v-if="equippedWeapon" class="armed-pill interactive">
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
        <button class="unequip-btn" @click="handleWeaponAction(null)">收起</button>
      </div>
      <div v-else-if="equippedFirework" class="armed-pill interactive">
        <button
          class="unequip-btn"
          title="切换烟花款式 (B)"
          @click="game?.cycleFireworkTool(false)"
        >
          {{ equippedFirework.icon }}{{ equippedFirework.shortName }} · 换款
        </button>
        <button
          v-if="!store.hud.isNightView"
          class="unequip-btn night-shortcut"
          @click="game?.switchToNightView()"
        >
          🌙夜景
        </button>
        <button class="unequip-btn" @click="game?.setFireworkTool(null)">收起</button>
      </div>
      <div class="action-cluster desktop-only-actions">
        <button class="circle-btn jump" @click="game?.triggerJump()">跳跃</button>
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

    <!-- 手机端 / 触控设备专属多点触控系统（摇杆 / 跑车双区驾驶 / 飞机爬升下降跳伞 / 划船互动） -->
    <MobileControls :game="game" />

    <!-- ===== 统一「玩法」大厅（左 3D 展台常显 + 右配置） ===== -->
    <div v-if="store.garageOpen" class="modal-backdrop" role="dialog" aria-modal="true" @click.self="store.garageOpen = false">
      <div class="qq-garage">
        <!-- 左侧：3D 旋转展示台（全端全标签常显） -->
        <div class="garage-left">
          <div class="garage-brand">
            <span class="brand-tag">大明湖 · 3D 试衣与军械台</span>
            <template v-if="store.garageTab === 'weapons'">
              <h3>{{ previewWeapon ? previewWeapon.name : '空手悠闲漫游' }}</h3>
              <p>{{ previewWeapon ? `${previewWeapon.role} · 皮肤：${previewSkin.name}` : `当前穿戴：${previewSkin.name} · 无对战模式` }}</p>
            </template>
            <template v-else>
              <h3>{{ previewSkin.name }}</h3>
              <p>{{ previewWeapon ? `手持：${previewWeapon.name}（${previewWeapon.role}）` : '当前状态：空手悠闲漫游' }}</p>
            </template>
          </div>

          <Showcase3D
            :skin-id="previewSkinId"
            :weapon-id="previewWeaponId"
          />

          <div class="garage-left-footer">
            <span class="skin-pill">🕊️ 惊鸟 {{ store.hud.scoreboard.birdsCaught }}</span>
            <span class="skin-pill">🐟 锦鲤 {{ store.hud.scoreboard.fishCaught }}</span>
            <span class="skin-pill">📖 已答题 {{ store.totalQuizSolved }}</span>
          </div>
        </div>

        <!-- 右侧：功能标签与配置列表 -->
        <div class="garage-right">
          <div class="garage-tabs-bar">
            <div class="garage-tabs">
              <button :class="{ active: store.garageTab === 'modes' }" @click="store.garageTab = 'modes'">玩法载具</button>
              <button :class="{ active: store.garageTab === 'actions' }" @click="store.garageTab = 'actions'">动作道具</button>
              <button :class="{ active: store.garageTab === 'multiplayer' }" @click="store.garageTab = 'multiplayer'">联机开黑</button>
              <button :class="{ active: store.garageTab === 'skins' }" @click="store.garageTab = 'skins'">皮肤库</button>
              <button :class="{ active: store.garageTab === 'weapons' }" @click="store.garageTab = 'weapons'">武器库</button>
              <button :class="{ active: store.garageTab === 'scene' }" @click="store.garageTab = 'scene'">景致丝竹</button>
              <button :class="{ active: store.garageTab === 'guardian' }" @click="store.garageTab = 'guardian'">出题护眼</button>
              <button :class="{ active: store.garageTab === 'guide' }" @click="store.garageTab = 'guide'">游玩教程</button>
            </div>
            <button class="close-btn" @click="store.garageOpen = false">✕</button>
          </div>

          <!-- Tab 1: 皮肤库 -->
          <div v-if="store.garageTab === 'skins'" class="garage-body">
            <div class="card-grid">
              <div
                v-for="skin in SEASON_SKINS"
                :key="skin.id"
                class="item-card"
                :class="{ equipped: previewSkinId === skin.id }"
                @click="previewSkinId = skin.id"
              >
                <div class="skin-swatch" :style="{ background: skin.previewGradient }">
                  <span>{{ skin.tag }}</span>
                  <span>{{ store.unlockedSkins.includes(skin.id) ? '已拥有' : '答题解锁' }}</span>
                </div>
                <strong>{{ skin.name }}</strong>
                <span class="card-desc">{{ skin.subtitle }}</span>
                <button class="primary-btn" @click.stop="handleSkinAction(skin.id)">
                  {{
                    store.hud.skinId === skin.id
                      ? '已穿戴'
                      : store.unlockedSkins.includes(skin.id)
                        ? '立即穿戴'
                        : '📖 答题免费解锁'
                  }}
                </button>
              </div>
            </div>
          </div>

          <!-- Tab 2: 武器库 -->
          <div v-else-if="store.garageTab === 'weapons'" class="garage-body">
            <label class="stat-row">
              <span>持枪转向灵敏度</span>
              <input v-model.number="aimSensitivity" type="range" min="40" max="240" step="5" @change="saveAimSensitivity" />
              <span>{{ aimSensitivity }}%</span>
            </label>
            <div class="card-grid">
              <div
                class="item-card"
                :class="{ equipped: previewWeaponId === null }"
                @click="previewWeaponId = null"
              >
                <div class="weapon-head">
                  <strong>空手漫游</strong>
                  <span class="skin-pill">默认无对战</span>
                </div>
                <span class="card-desc">收起武器，纯享大明湖 1:1 实景风光、喂鱼划船与宣纸留影。</span>
                <button class="guofeng-btn" @click.stop="handleWeaponAction(null)">
                  {{ store.hud.weaponId === null ? '当前状态' : '收起武器' }}
                </button>
              </div>

              <div
                v-for="w in WEAPON_CATALOG"
                :key="w.id"
                class="item-card"
                :class="{ equipped: previewWeaponId === w.id }"
                @click="previewWeaponId = w.id"
              >
                <div class="weapon-head">
                  <strong>{{ w.name }}</strong>
                  <span class="skin-pill">{{ w.role }}</span>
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
                  {{
                    store.hud.weaponId === w.id
                      ? '已上手'
                      : store.unlockedWeapons.includes(w.id)
                        ? '立即上手'
                        : '📖 答题免费解锁'
                  }}
                </button>
              </div>
            </div>
          </div>

          <!-- Tab 2.5: 动作道具（趣味姿态动作 + 随身烟花） -->
          <div v-else-if="store.garageTab === 'actions'" class="garage-body">
            <div class="section-label">🎭 姿态与社交动作（联机好友同步可见）</div>
            <div class="card-grid">
              <div
                v-for="act in PLAYER_ACTIONS"
                :key="act.id"
                class="item-card"
                :class="{ equipped: isActionActive(act.id) }"
              >
                <div class="weapon-head">
                  <strong>{{ act.icon }} {{ act.name }}</strong>
                  <span class="skin-pill">{{ act.toggleable ? '可切换' : '动作' }}</span>
                </div>
                <span class="card-desc">{{ act.description }}</span>
                <button class="guofeng-btn" :class="{ active: isActionActive(act.id) }" @click="handlePlayerAction(act.id)">
                  {{
                    act.id === 'sit'
                      ? store.hud.sittingAnywhere
                        ? '起身'
                        : '原地坐下'
                      : isActionActive(act.id)
                        ? '取消动作'
                        : `做「${act.shortName}」`
                  }}
                </button>
              </div>
            </div>

            <div class="section-label" style="margin-top: 16px">🎆 随身烟花道具（自由燃放 · 零伤害纯观赏）</div>
            <div class="btn-wrap" style="margin-bottom: 10px">
              <button v-if="!store.hud.isNightView" class="guofeng-btn" @click="game?.switchToNightView(); store.garageOpen = false">
                🌙 一键切至夜景赏烟花
              </button>
              <button v-if="store.hud.fireworkId" class="guofeng-btn" @click="handleFireworkSelect(null)">
                收起当前烟花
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
                  <strong>{{ fw.icon }} {{ fw.name }}</strong>
                  <span class="skin-pill">{{ fw.holdToFire ? '长按连发' : '单次燃放' }}</span>
                </div>
                <span class="card-desc">{{ fw.description }}</span>
                <button class="primary-btn" @click="handleFireworkSelect(fw.id)">
                  {{ store.hud.fireworkId === fw.id ? '已手持（点击返回燃放）' : `拿出${fw.shortName}` }}
                </button>
              </div>
            </div>
          </div>

          <!-- Tab 3: 玩法与载具 -->
          <div v-else-if="store.garageTab === 'modes'" class="garage-body">
            <div class="section-label">玩法模式</div>
            <div class="card-grid">
              <div class="item-card" :class="{ equipped: store.hud.scoreboard.mode === 'roam' }">
                <strong>自由漫游（默认）</strong>
                <span class="card-desc">无对战、空手赏景、{{ store.hud.totalLandmarks }} 景点印章打卡。</span>
                <button class="guofeng-btn" @click="selectMode('roam')">切换自由漫游</button>
              </div>
              <div class="item-card" :class="{ equipped: store.hud.scoreboard.mode === 'hunt' }">
                <strong>🕊️ 打鸟抓鱼趣味挑战</strong>
                <span class="card-desc">拿起武器在湖畔惊飞白鹭翠鸟、用水炮捕获大明湖锦鲤！</span>
                <button class="primary-btn" @click="selectMode('hunt')">开始打鸟抓鱼</button>
              </div>
              <div class="item-card" :class="{ equipped: store.hud.scoreboard.mode === 'practice_solo' }">
                <strong>单排试炼（AI 靶场）</strong>
                <span class="card-desc">6 名移动游侠靶练习枪法，随时切换「联机开黑」体验好友实战。</span>
                <button class="guofeng-btn" @click="selectMode('practice_solo')">进入单排试炼</button>
              </div>
              <div class="item-card" :class="{ equipped: store.hud.scoreboard.mode === 'practice_team' }">
                <strong>红蓝对抗练习（4v4）</strong>
                <span class="card-desc">超然红 vs 历下蓝 AI 阵营对抗演练。</span>
                <button class="guofeng-btn" @click="selectMode('practice_team')">进入红蓝练习</button>
              </div>
            </div>

            <div class="section-label" style="margin-top: 14px">快捷载具与留影</div>
            <div class="btn-wrap">
              <button class="guofeng-btn" :class="{ active: store.hud.vehicle === 'car' }" @click="game?.toggleCar(); store.garageOpen = false">
                敞篷跑车 (R)
              </button>
              <button class="guofeng-btn" :class="{ active: store.hud.vehicle === 'heli' }" @click="game?.toggleHeli(); store.garageOpen = false">
                直升机 / 跳伞 (G)
              </button>
              <button class="guofeng-btn" :class="{ active: store.hud.vehicle === 'bus' }" @click="game?.toggleBus(); store.garageOpen = false">
                🚃 泉水叮铛车 (F)
              </button>
              <button class="guofeng-btn" @click="game?.toggleBoatStyle()">
                {{ store.hud.boatStyle === 'swan' ? '🦢 当前：天鹅脚踏船(4人)' : '🛶 当前：古风小木船(4人)' }}
              </button>
              <button class="guofeng-btn" @click="game?.teleportTo('ferris'); store.garageOpen = false">
                🎡 去西北游乐园
              </button>
              <button class="guofeng-btn" @click="game?.enterHuxinMagicArena(true); store.garageOpen = false">
                🧊 湖心岛 · 魔方棋牌 (6大桌游)
              </button>
              <button class="guofeng-btn" @click="game?.feedFish(); store.garageOpen = false">湖畔喂鱼 (H)</button>
              <button class="primary-btn" @click="takePostcard">📷 拍宣纸明信片</button>
            </div>
          </div>

          <!-- Tab 3.5: WebRTC P2P 多人联机大厅 -->
          <div v-else-if="store.garageTab === 'multiplayer'" class="garage-body">
            <MultiplayerPanel :game="game" />
          </div>

          <!-- Tab 4: 景致与梦幻西游风丝竹 BGM -->
          <div v-else-if="store.garageTab === 'scene'" class="garage-body">
            <div class="section-label">大明湖景致与演出</div>
            <div class="btn-wrap">
              <button class="guofeng-btn" @click="game?.cycleSeason()">四季：{{ store.hud.seasonLabel }}</button>
              <button class="guofeng-btn" @click="game?.cycleTime()">时辰：{{ store.hud.timeLabel }}</button>
              <button class="guofeng-btn" :class="{ active: store.hud.chaoranLit }" @click="game?.toggleChaoranLight()">
                超然楼亮灯
              </button>
              <button class="guofeng-btn" :class="{ active: store.hud.minghuShowActive }" @click="game?.toggleMinghuShow(); store.garageOpen = false">
                明湖秀水幕烟花
              </button>
              <button class="guofeng-btn" :class="{ active: store.hud.chaoranFireworksActive }" @click="game?.toggleChaoranFireworks(); store.garageOpen = false">
                🎆 超然楼盛大烟花秀
              </button>
              <button class="guofeng-btn" :class="{ active: store.hud.directorActive }" @click="game?.toggleDirector(); store.garageOpen = false">
                导演巡游
              </button>
            </div>

            <div class="section-label" style="margin-top: 16px">画面品质（低配手机推荐流畅/均衡）</div>
            <div class="btn-wrap">
              <button class="guofeng-btn" :class="{ active: store.hud.quality === 'low' }" @click="selectQuality('low')">
                流畅省电
              </button>
              <button class="guofeng-btn" :class="{ active: store.hud.quality === 'medium' }" @click="selectQuality('medium')">
                均衡推荐
              </button>
              <button class="guofeng-btn" :class="{ active: store.hud.quality === 'high' }" @click="selectQuality('high')">
                极致光影
              </button>
            </div>

            <div class="section-label" style="margin-top: 16px">丝竹国风背景音乐（梦幻西游同款五声音阶）</div>
            <div class="btn-wrap">
              <button class="guofeng-btn" :class="{ active: store.hud.bgmEnabled }" @click="game?.toggleBgm()">
                BGM：{{ store.hud.bgmEnabled ? '开启' : '关闭' }}
              </button>
              <button class="guofeng-btn" :class="{ active: store.hud.sfxEnabled }" @click="game?.toggleSfx()">
                音效：{{ store.hud.sfxEnabled ? '开启' : '关闭' }}
              </button>
            </div>
            <label class="stat-row" style="margin: 12px 0">
              <span>音乐音量</span>
              <input v-model.number="bgmVol" type="range" min="0" max="100" @input="onVolumeChange" />
              <span>{{ bgmVol }}%</span>
            </label>
            <div class="btn-wrap">
              <button class="guofeng-btn" :class="{ active: store.hud.bgmScene === 'day' }" @click="selectBgmScene('day')">白昼古筝竹笛</button>
              <button class="guofeng-btn" :class="{ active: store.hud.bgmScene === 'night' }" @click="selectBgmScene('night')">夜色古琴箫声</button>
              <button class="guofeng-btn" :class="{ active: store.hud.bgmScene === 'battle' }" @click="selectBgmScene('battle')">对战堂鼓琵琶</button>
              <button class="guofeng-btn" :class="{ active: store.hud.bgmScene === 'ceremony' }" @click="selectBgmScene('ceremony')">婚礼结义喜乐</button>
            </div>
          </div>

          <!-- Tab 5: 明湖书院出题与儿童防沉迷护眼 -->
          <div v-else-if="store.garageTab === 'guardian'" class="garage-body">
            <div class="section-label">题库类型（用于解锁装备 & 护眼防沉迷）</div>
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

            <div class="section-label" style="margin-top: 16px">儿童防沉迷护眼定时出题</div>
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

            <div class="section-label" style="margin-top: 16px">趣味互动与体验</div>
            <div class="btn-wrap">
              <button class="primary-btn" @click="triggerSampleQuiz">📖 立即来一道状元题</button>
              <button class="guofeng-btn" @click="store.unlockAllForDemo()">家长一键解锁全部体验</button>
            </div>
          </div>

          <!-- Tab 6: 新手教程与功能总览 -->
          <div v-else-if="store.garageTab === 'guide'" class="garage-body">
            <div class="guide-grid">
              <div class="guide-card">
                <div class="guide-head">
                  <span class="guide-num">01</span>
                  <strong>基础移动与视角</strong>
                </div>
                <ul class="guide-list">
                  <li><b>移动</b>：电脑端 <kbd>W A S D</kbd> + <kbd>Space</kbd> 三段跳；手机端使用左下角 360° 虚拟摇杆与右下角跳跃键。</li>
                  <li><b>视角</b>：单指/鼠标拖动旋转视角，手机双指捏合或鼠标滚轮缩放远近。</li>
                  <li><b>快速传送</b>：点击右上角<b>导览小地图</b>，一键飞往 {{ store.hud.totalLandmarks }} 处大明湖实景地标并集齐印章。</li>
                </ul>
              </div>

              <div class="guide-card">
                <div class="guide-head">
                  <span class="guide-num">02</span>
                  <strong>水陆空全载具漫游（已适配手机触控）</strong>
                </div>
                <ul class="guide-list">
                  <li><b>敞篷跑车</b>：按 <kbd>R</kbd> 或点「跑车」上车；手机端自动切换左右转向 + 前进/加速/漂移/后退/复位专属驾驶按键！</li>
                  <li><b>体素直升机 & 跳伞</b>：按 <kbd>G</kbd> 或点「飞机」起飞，按住「爬升/下降」调高度，高空点「跳伞」开伞空降！</li>
                  <li><b>四人游湖船 / 双层画舫 / 泉水叮铛车</b>：靠近码头、画舫或「泉水叮铛车」时按 <kbd>E</kbd>/<kbd>F</kbd> 多人同乘！支持 <kbd>Tab</kbd> 换座、叮铛车按 <kbd>H</kbd> 摇铃，游湖船支持切换古风木船与白天鹅脚踏船！</li>
                  <li><b>西北欢乐游乐园</b>：支持多人同玩大摩天轮（同舱 4 座）、起伏旋转木马（12 座）、泉城飞龙过山车（12 座，按 <kbd>V</kbd> 切第一人称）、彩虹三滑道滑滑梯、明湖海盗船、秋千与弹跳蹦床！</li>
                </ul>
              </div>

              <div class="guide-card">
                <div class="guide-head">
                  <span class="guide-num">03</span>
                  <strong>3D 车库 · 四季皮肤与免费武器</strong>
                </div>
                <ul class="guide-list">
                  <li><b>四季皮肤</b>：春/夏/秋/冬 4 套主题装扮（同步跑车涂装），左侧 3D 展台可 360° 试穿。</li>
                  <li><b>3 把免费武器</b>：泉水连发枪（均衡）、荷花水炮（范围溅射）、鹊华长弓（远射高伤）。</li>
                  <li><b>开火与切枪</b>：默认空手；装备武器后<b>按下左键即刻开火/按住连发</b>（移动鼠标或右键拖拽瞄准，按 <kbd>Esc</kbd> 释放指针，也支持长按 <kbd>J</kbd>），按 <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> 秒切武器，按 <kbd>0</kbd> 收枪。</li>
                </ul>
                <div class="btn-wrap" style="margin-top: 4px">
                  <button class="guofeng-btn" @click="store.garageTab = 'skins'">去试穿皮肤</button>
                  <button class="guofeng-btn" @click="store.garageTab = 'weapons'">去挑武器</button>
                </div>
              </div>

              <div class="guide-card">
                <div class="guide-head">
                  <span class="guide-num">04</span>
                  <strong>打鸟抓鱼 · 对战练习 · 明湖书院</strong>
                </div>
                <ul class="guide-list">
                  <li><b>打鸟抓鱼</b>：持武器在湖畔射击盘旋白鹭/翠鸟与水中大锦鲤，触发水花特效并累计战绩。</li>
                  <li><b>对战练习</b>：支持单排 AI 靶场、4v4 红蓝对抗演练，以及「联机开黑」WebRTC P2P 扫码联机对战。</li>
                  <li><b>古诗/数学出题</b>：答对 1 题免费解锁皮肤与武器，并可开启定时护眼防沉迷测验。</li>
                </ul>
                <div class="btn-wrap" style="margin-top: 4px">
                  <button class="primary-btn" @click="selectMode('hunt')">试试打鸟抓鱼</button>
                  <button class="guofeng-btn" @click="triggerSampleQuiz">来一道状元题</button>
                </div>
              </div>

              <div class="guide-card">
                <div class="guide-head">
                  <span class="guide-num">05</span>
                  <strong>四季景致 · 明湖秀 · 丝竹配乐</strong>
                </div>
                <ul class="guide-list">
                  <li><b>四季与时辰</b>：<kbd>Q</kbd> 切换春夏秋冬（含冬日冰湖积雪），<kbd>T</kbd> 切换清晨/正午/晚照/夜景。</li>
                  <li><b>标志演出</b>：<kbd>L</kbd> 点亮超然楼，<kbd>M</kbd> 观赏明湖秀水幕烟花，<kbd>H</kbd> 湖畔喂鱼，<kbd>V</kbd> 导演运镜巡游。</li>
                  <li><b>宣纸明信片 & BGM</b>：一键生成带诗词朱砂印章的高清明信片；内置梦幻西游风五声音阶动态配乐。</li>
                </ul>
                <div class="btn-wrap" style="margin-top: 4px">
                  <button class="guofeng-btn" @click="store.garageTab = 'scene'">切换景致与丝竹</button>
                  <button class="guofeng-btn" @click="takePostcard">拍一张明信片</button>
                </div>
              </div>

              <div class="guide-card">
                <div class="guide-head">
                  <span class="guide-num">06</span>
                  <strong>多人载具同乘 · 副驾射击 · 高空空降</strong>
                </div>
                <ul class="guide-list">
                  <li><b>一键搭顺风车</b>：在「自由同游」或「团队对抗」中靠近好友/队友的跑车、直升机或小木船，按 <kbd>E</kbd> 或点手机端绿色互动键（上副驾 / 登飞机 / 同乘船）即可同乘！</li>
                  <li><b>跑车双座（车神 + 移动炮台）</b>：主驾专心漂移加速，副驾可 <b>360° 探身开火</b>（对战时跑车耐久 180 HP，打爆熄火弹出）。</li>
                  <li><b>直升机 4 座（空运 + 伞兵空降）</b>：机长负责飞行盘旋，最多 3 名乘客可空中舱门压制，并随时按 <kbd>G</kbd>/<kbd>E</kbd> 或点「跳伞」<b>一键高空开伞空降偷袭</b>！</li>
                  <li><b>防空与安全迫降</b>：<b>鹊华长弓</b>对空中直升机造成 <b>1.5 倍防空伤害</b>；直升机（140 HP）被击毁时全员<b>自动张开彩色降落伞迫降</b>，绝不直接摔死！</li>
                  <li><b>双人小木船（湖面水战）</b>：一人划桨穿梭荷花荡，一人坐船头赏景或打荷花水炮；自由同游模式下全部载具免疫伤害，纯享兜风！</li>
                </ul>
                <div class="btn-wrap" style="margin-top: 4px">
                  <button class="primary-btn" @click="store.garageTab = 'multiplayer'">去联机大厅开黑</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 大明湖景点导览与快速传送弹窗（点击右上小地图打开） -->
    <div v-if="store.landmarksOpen" class="modal-backdrop" role="dialog" aria-modal="true" @click.self="store.landmarksOpen = false">
      <div class="guofeng-modal map-guide-modal">
        <div class="modal-header map-guide-header">
          <div class="map-guide-title-group">
            <h3>大明湖景点导览</h3>
            <span class="skin-pill">已集印章 {{ store.hud.visitedIds.length }}/{{ store.hud.totalLandmarks }}</span>
          </div>
          <button class="close-btn" aria-label="关闭导览图" @click="store.landmarksOpen = false">✕</button>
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
              <span><i class="lg-swatch visited" />点击地图或下方景点直达</span>
            </div>
          </div>
          <div class="rooftop-strip">
            <span class="rooftop-label">🌌 一键登顶赏景放烟花：</span>
            <button
              v-for="vp in ROOFTOP_VIEWPOINTS"
              :key="vp.id"
              class="rooftop-chip"
              :title="vp.subtitle"
              @click="game?.teleportToRooftop(vp.id); store.landmarksOpen = false"
            >
              {{ vp.name }}
            </button>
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
              {{ store.hud.visitedIds.includes(lm.id) ? '★ ' : '' }}{{ lm.name }}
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
          <button class="close-btn" @click="store.postcard = null">✕</button>
        </div>
        <img :src="store.postcard.dataUrl" alt="大明湖明信片" class="postcard-img" />
        <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 12px">
          <button class="guofeng-btn" @click="store.postcard = null">关闭</button>
          <button class="primary-btn" @click="downloadPostcard">保存高清 PNG</button>
        </div>
      </div>
    </div>

    <!-- 明湖书院趣味出题弹窗（按需懒加载：解锁皮肤/武器 & 防沉迷） -->
    <QuizModal v-if="store.activeQuiz" />
    <DivinationModal v-if="store.divinationOpen" :game="game" />
    <TabletopOverlayHud
      v-if="store.magicArenaOpen"
      :game="game"
      :hud="store.tabletopHud"
      :player-name="store.playerNickname"
      @close="store.magicArenaOpen = false"
    />

    <!-- 多人联机对局结算弹窗（按需懒加载） -->
    <MatchResultModal v-if="store.matchResult" :game="game" />

    <!-- 手机竖屏横屏引导蒙层（支持安卓一键全屏锁横屏，亦可跳过继续竖屏浏览） -->
    <div v-if="!portraitDismissed" class="portrait-lock-overlay interactive">
      <svg class="rotate-phone-ico" viewBox="0 0 24 24">
        <rect x="5" y="2" width="14" height="20" rx="2.5" />
        <path d="M12 18h.01" />
      </svg>
      <div class="portrait-lock-title">请将手机横屏游玩</div>
      <div class="portrait-lock-sub">横屏畅享 1:1 真实大明湖全景漫游与全载具操控</div>
      <button class="primary-btn portrait-lock-btn" @click="toggleFullscreenLandscape">
        一键全屏横屏（安卓支持）
      </button>
      <button class="guofeng-btn" style="margin-top: 2px; font-size: 12px;" @click="portraitDismissed = true">
        仍要竖屏浏览
      </button>
    </div>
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
  top: 66px;
  left: 12px;
  z-index: 40;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 9px;
  border-radius: 6px;
  background: rgba(8, 14, 18, 0.84);
  border: 1px solid rgba(217, 180, 104, 0.35);
  color: #d8f3dc;
  font: 600 11px/1.35 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  pointer-events: none;
}
</style>
