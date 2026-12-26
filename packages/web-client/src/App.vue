<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { WEAPON_CATALOG } from '@daminghu/shared';
import basisTranscoderJsUrl from 'three/addons/libs/basis/basis_transcoder.js?url';
import basisTranscoderWasmUrl from 'three/addons/libs/basis/basis_transcoder.wasm?url';
import { getP2PNetworkOptions } from './netConfig';
import { useGameStore } from './stores/gameStore';
import { readQuality } from './utils/storage';
import HomeOverlay from './components/HomeOverlay.vue';

const stageRef = ref<HTMLElement | null>(null);
const game = shallowRef<DamingLakeGame | null>(null);
const initState = ref<'loading' | 'ready' | 'error'>('loading');
const initError = ref('');
const loadPercent = ref(12);
const loadLabel = ref('正在铺展泉城画卷…');
const hasBootSplash = ref(typeof document !== 'undefined' && !!document.getElementById('boot-splash'));
const store = useGameStore();
const loadGameHud = () => import('./components/GameHud.vue');
const GameHud = defineAsyncComponent(loadGameHud);
let mountController: AbortController | null = null;

function updateBootSplash(percent: number, label: string) {
  const clamped = Math.max(0, Math.min(100, percent));
  loadPercent.value = clamped;
  loadLabel.value = label;
  if (!hasBootSplash.value) return;
  const line = document.getElementById('boot-progress-line');
  const text = document.getElementById('boot-progress-text');
  if (line) {
    line.style.transform = `scaleX(${(clamped / 100).toFixed(3)})`;
  }
  if (text) text.textContent = label;
}

function dismissBootSplash(immediate = false) {
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('holdSplash')) return;
  const splash = document.getElementById('boot-splash');
  if (!splash) {
    hasBootSplash.value = false;
    return;
  }
  if (immediate) {
    splash.remove();
    hasBootSplash.value = false;
    return;
  }
  window.setTimeout(() => {
    splash.classList.add('boot-fade-out');
    window.setTimeout(() => {
      splash.remove();
      hasBootSplash.value = false;
    }, 360);
  }, 260);
}

function clearRoomQueryParam() {
  try {
    const url = new URL(window.location.href);
    let changed = false;
    for (const key of ['room', 'ph', 'pp', 'pa', 'ps']) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (changed) {
      window.history.replaceState(null, '', url.toString());
    }
  } catch {
    // ignore
  }
}

function retryStartup() {
  window.location.reload();
}

function onHomeEnter(landmarkId?: string) {
  store.homeOpen = false;
  if (landmarkId) game.value?.teleportTo(landmarkId);
}

function onHomeFriends() {
  store.homeOpen = false;
  store.sceneBarOpen = false;
  store.garageTab = 'multiplayer';
  store.garageOpen = true;
}

function onHomeJoinInvite() {
  const code = store.pendingInviteCode;
  store.homeOpen = false;
  if (!code) return;
  game.value?.joinMultiplayerRoom(code, store.playerNickname);
  store.sceneBarOpen = false;
  store.garageTab = 'multiplayer';
  store.garageOpen = true;
}

function onHomeDismissInvite() {
  store.pendingInviteCode = '';
  clearRoomQueryParam();
  store.homeOpen = false;
}

async function mountGame() {
  const stage = stageRef.value;
  if (!stage) return;
  mountController?.abort();
  const controller = new AbortController();
  mountController = controller;
  const { signal } = controller;
  game.value?.dispose();
  game.value = null;
  initState.value = 'loading';
  initError.value = '';
  updateBootSplash(12, '正在铺展泉城画卷…');

  try {
    const searchParams = new URLSearchParams(window.location.search);
    const rawLandmarksParam = searchParams.get('landmarks')?.trim();
    const surveyManifestFile =
      rawLandmarksParam && /^[a-zA-Z0-9_-]+$/.test(rawLandmarksParam)
        ? `landmarks.${rawLandmarksParam}.json`
        : undefined;

    const [{ DamingLakeGame: Game }] = await Promise.all([
      import('@daminghu/engine-core/game'),
      loadGameHud(),
    ]);
    if (signal.aborted) return;
    const instance = await Game.createAsync(
      stage,
      {
        onHudUpdate: (snapshot) => store.updateHud(snapshot),
        onNotice: (title, body) => store.showNotice(title, body),
        onKillFeed: (item) => store.pushKillFeed(item),
        onHitFeedback: (evt) => store.triggerHitFeedback(evt),
        onPlayerDamaged: () => store.triggerPlayerHurt(),
        onWeaponSlotHotkey: (slot) => {
          const w = WEAPON_CATALOG.find((item) => item.slot === slot);
          if (!w) return;
          if (store.unlockedWeapons.includes(w.id)) {
            game.value?.setWeapon(w.id);
            return;
          }
          store.requestQuiz({
            title: `解锁免费武器 · ${w.name}`,
            subtitle: '答对 1 道趣味古诗/数学题即可立即上手（快捷键 1/2/3 随时切换）',
            requiredCount: 1,
            mandatory: false,
            onSuccess: () => {
              store.unlockWeapon(w.id);
              game.value?.setWeapon(w.id);
              store.showNotice('武器解锁', `已装备「${w.name}」，可随时按 1/2/3 切换！`);
            },
          });
        },
        onRoomUpdate: (roomSnap) => {
          store.updateRoom(roomSnap);
          if (roomSnap.status === 'connected' && store.pendingInviteCode) {
            store.pendingInviteCode = '';
            clearRoomQueryParam();
          }
        },
        onChatBubble: (evt) => store.pushChatBubble(evt),
        onMatchEnd: (res) => store.setMatchResult(res),
        onOpenDivination: () => store.openDivination(),
        onCloseDivination: () => store.closeDivination(),
        onOpenMagicArena: () => {
          store.magicArenaOpen = true;
          store.tabletopHud = game.value?.getTabletopHudSnapshot() ?? null;
        },
        onCloseMagicArena: () => {
          store.magicArenaOpen = false;
        },
        onPostcardCaptured: (card) => {
          store.garageOpen = false;
          store.postcard = card;
        },
        onTabletopHudChange: (snap) => {
          store.tabletopHud = snap;
        },
      },
      {
        playerName: store.playerNickname,
        initialVisitedIds: store.visitedLandmarks,
        initialQuality: readQuality(),
        startHomeOrbit: store.homeOpen && !searchParams.has('nohome'),
        network: getP2PNetworkOptions(),
        surveyAssetBaseUrl: `${import.meta.env.BASE_URL}assets/survey/`,
        surveyManifestFile,
        streamSurveyLandmarks: !surveyManifestFile,
        surveyBasisTranscoder: { jsUrl: basisTranscoderJsUrl, wasmUrl: basisTranscoderWasmUrl },
        surveyOverlayOnStart: searchParams.has('satellite'),
      },
      (progress) => {
        if (!signal.aborted) updateBootSplash(progress.percent, progress.label);
      },
      signal,
    );
    if (signal.aborted) {
      instance.dispose();
      return;
    }
    store.landmarks = instance.getLandmarks();
    if (searchParams.has('nohome')) store.homeOpen = false;
    game.value = instance;
    // 开发期巡检钩子：供 tools/capture-xiayuan.mjs 等脚本按实景机位截图比对
    if (import.meta.env.DEV) (window as unknown as { __dmhGame?: unknown }).__dmhGame = instance;
    initState.value = 'ready';
    dismissBootSplash();

    // 识别分享链接或扫码 URL 中的 ?room=XXXXXX 参数，自动弹出快捷进房入口（限制最长 8 字符防撑破布局）
    const inviteCode = searchParams.get('room')?.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (inviteCode && inviteCode.length >= 4) {
      store.pendingInviteCode = inviteCode;
    }
  } catch (err) {
    if (signal.aborted) return;
    dismissBootSplash();
    initState.value = 'error';
    initError.value =
      err instanceof Error && err.message
        ? err.message
        : '当前浏览器未能启动 3D WebGL 渲染，请开启硬件加速或更换支持 WebGL 的浏览器后重试。';
  }
}

onMounted(() => {
  // Vue 挂载后立即撤下首屏静态底板，由透明 HomeOverlay 叠加在实时 3D 湖景上接管加载与入园过渡
  dismissBootSplash(true);
  mountGame();
});

watch(
  () => store.playerNickname,
  (name) => {
    game.value?.setPlayerName(name);
  },
);

// 打开首页/弹窗时拦截快捷键，打开菜单时暂停主场景渲染避免双 WebGL 争抢帧率
watch(
  () => ({
    hasGame: !!game.value,
    homeOpen: store.homeOpen,
    garageOpen: store.garageOpen,
    hasQuiz: !!store.activeQuiz,
    hasPostcard: !!store.postcard,
    hasResult: !!store.matchResult,
    divinationOpen: store.divinationOpen,
    magicArenaOpen: store.magicArenaOpen,
    chatOpen: store.chatOpen,
  }),
  (state) => {
    const tabletopBlocked =
      state.homeOpen ||
      state.garageOpen ||
      state.hasQuiz ||
      state.hasPostcard ||
      state.hasResult ||
      state.divinationOpen ||
      state.chatOpen;
    const anyModal = tabletopBlocked || state.magicArenaOpen;
    if (
      state.chatOpen &&
      (state.homeOpen ||
        state.garageOpen ||
        state.hasQuiz ||
        state.hasPostcard ||
        state.hasResult ||
        state.divinationOpen ||
        state.magicArenaOpen)
    ) {
      store.chatOpen = false;
    }
    const showcaseActive = state.garageOpen;
    game.value?.setInputBlocked(anyModal);
    game.value?.setTabletopBlocked(tabletopBlocked);
    game.value?.setRenderPaused(showcaseActive);
    game.value?.setDialogueCamera(state.divinationOpen);
    game.value?.setHomeOrbit(state.homeOpen);
  },
);

onBeforeUnmount(() => {
  mountController?.abort();
  if (import.meta.env.DEV) delete (window as Window & { __dmhGame?: unknown }).__dmhGame;
  game.value?.dispose();
  game.value = null;
});
</script>

<template>
  <div class="game-stage" :class="`quality-${store.quality}`">
    <div ref="stageRef" class="webgl-host" />
    <GameHud v-if="initState === 'ready'" :game="game" />
    <Transition name="dmh-fade">
      <HomeOverlay
        v-if="!hasBootSplash && (initState === 'loading' || (initState === 'ready' && store.homeOpen))"
        :loading="initState === 'loading'"
        :load-percent="loadPercent"
        :load-label="loadLabel"
        @retry="retryStartup"
        @enter="onHomeEnter"
        @friends="onHomeFriends"
        @join-invite="onHomeJoinInvite"
        @dismiss-invite="onHomeDismissInvite"
      />
    </Transition>
    <div
      v-if="initState === 'error'"
      class="modal-backdrop app-status-backdrop"
      role="alertdialog"
      aria-modal="true"
    >
      <div class="app-mini-loader app-status-card error">
        <h3 class="app-mini-name">画卷暂未能开启</h3>
        <p class="app-mini-error-msg">{{ initError }}</p>
        <button class="home-enter" @click="mountGame">重新开启</button>
      </div>
    </div>
  </div>
</template>
