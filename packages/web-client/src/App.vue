<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { WEAPON_CATALOG } from '@daminghu/shared';
import basisTranscoderJsUrl from 'three/addons/libs/basis/basis_transcoder.js?url';
import basisTranscoderWasmUrl from 'three/addons/libs/basis/basis_transcoder.wasm?url';
import { getP2PNetworkOptions } from './netConfig';
import { useGameStore } from './stores/gameStore';
import { readQuality } from './utils/storage';

const stageRef = ref<HTMLElement | null>(null);
const game = shallowRef<DamingLakeGame | null>(null);
const initState = ref<'loading' | 'ready' | 'error'>('loading');
const initError = ref('');
const loadPercent = ref(12);
const loadLabel = ref('正在铺展泉城画卷…');
const hasBootSplash = ref(typeof document !== 'undefined' && !!document.getElementById('boot-splash'));
const logoUrl = `${import.meta.env.BASE_URL}icons/favicon.svg`;
const RING_CIRCUMFERENCE = 2 * Math.PI * 48;
const store = useGameStore();
const loadGameHud = () => import('./components/GameHud.vue');
const GameHud = defineAsyncComponent(loadGameHud);
let mountController: AbortController | null = null;

function updateBootSplash(percent: number, label: string) {
  const clamped = Math.max(0, Math.min(100, percent));
  loadPercent.value = clamped;
  loadLabel.value = label;
  const ring = document.getElementById('boot-progress-ring');
  const pct = document.getElementById('boot-progress-pct');
  const text = document.getElementById('boot-progress-text');
  if (ring) {
    ring.style.strokeDashoffset = (RING_CIRCUMFERENCE * (1 - clamped / 100)).toFixed(2);
  }
  if (pct) pct.textContent = `${Math.round(clamped)}%`;
  if (text) text.textContent = label;
}

function dismissBootSplash() {
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('holdSplash')) return;
  const splash = document.getElementById('boot-splash');
  if (!splash) {
    hasBootSplash.value = false;
    return;
  }
  // 等进度环顺滑闭合到 100% 且 HUD 挂载完成后再淡出，确保退场丝滑无掉帧
  window.setTimeout(() => {
    splash.classList.add('boot-fade-out');
    window.setTimeout(() => {
      splash.remove();
      hasBootSplash.value = false;
    }, 360);
  }, 260);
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
      import('@daminghu/engine-core'),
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
        onRoomUpdate: (roomSnap) => store.updateRoom(roomSnap),
        onChatBubble: (evt) => store.pushChatBubble(evt),
        onMatchEnd: (res) => store.setMatchResult(res),
        onOpenDivination: () => store.openDivination(),
        onOpenMagicArena: () => {
          store.magicArenaOpen = true;
          store.tabletopHud = game.value?.getTabletopHudSnapshot() ?? null;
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
    game.value = instance;
    // 开发期巡检钩子：供 tools/capture-xiayuan.mjs 等脚本按实景机位截图比对
    if (import.meta.env.DEV) (window as unknown as { __dmhGame?: unknown }).__dmhGame = instance;
    initState.value = 'ready';
    dismissBootSplash();

    // 识别分享链接或扫码 URL 中的 ?room=XXXXXX 参数，自动弹出快捷进房入口
    const inviteCode = searchParams.get('room')?.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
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
  mountGame();
});

watch(
  () => store.playerNickname,
  (name) => {
    game.value?.setPlayerName(name);
  },
);

// 打开弹窗/车库时拦截快捷键，打开 3D 展台时暂停主场景渲染避免双 WebGL 争抢帧率
watch(
  () => ({
    garageOpen: store.garageOpen,
    landmarksOpen: store.landmarksOpen,
    hasQuiz: !!store.activeQuiz,
    hasPostcard: !!store.postcard,
    hasResult: !!store.matchResult,
    divinationOpen: store.divinationOpen,
    magicArenaOpen: store.magicArenaOpen,
    chatOpen: store.chatOpen,
  }),
  (state) => {
    const anyModal =
      state.garageOpen ||
      state.landmarksOpen ||
      state.hasQuiz ||
      state.hasPostcard ||
      state.hasResult ||
      state.divinationOpen ||
      state.magicArenaOpen ||
      state.chatOpen;
    // 玩法大厅全标签均挂载左侧 3D 展台，打开车库即暂停主场景渲染避免双 WebGL 争抢帧率
    const showcaseActive = state.garageOpen;
    game.value?.setInputBlocked(anyModal);
    game.value?.setRenderPaused(showcaseActive);
    game.value?.setDialogueCamera(state.divinationOpen);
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
  <div class="game-stage" :class="`quality-${store.hud.quality}`">
    <div ref="stageRef" class="webgl-host" />
    <GameHud v-if="initState === 'ready'" :game="game" />
    <div
      v-else-if="initState === 'loading' && !hasBootSplash"
      class="modal-backdrop app-status-backdrop"
      role="status"
      aria-live="polite"
    >
      <div class="app-mini-loader">
        <div class="app-mini-ring-wrap">
          <svg class="app-mini-ring-svg" viewBox="0 0 104 104" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="appMiniRingGrad" x1="104" y1="52" x2="0" y2="52" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#0ec698" />
                <stop offset="55%" stop-color="#1ec6ba" />
                <stop offset="100%" stop-color="#30a4f5" />
              </linearGradient>
            </defs>
            <circle cx="52" cy="52" r="48" stroke="#eceff3" stroke-width="2.8" />
            <circle
              class="app-mini-ring-progress"
              cx="52"
              cy="52"
              r="48"
              stroke="url(#appMiniRingGrad)"
              stroke-width="3"
              stroke-linecap="round"
              :stroke-dasharray="RING_CIRCUMFERENCE.toFixed(2)"
              :stroke-dashoffset="(RING_CIRCUMFERENCE * (1 - loadPercent / 100)).toFixed(2)"
            />
          </svg>
          <div class="app-mini-logo-disc">
            <img class="app-mini-logo" :src="logoUrl" alt="大明湖" />
          </div>
        </div>
        <h3 class="app-mini-name">大明湖</h3>
        <div class="app-mini-status">
          <span class="app-mini-text">{{ loadLabel }}</span>
          <span class="app-mini-pct">{{ Math.round(loadPercent) }}%</span>
        </div>
      </div>
    </div>
    <div
      v-else-if="initState === 'error'"
      class="modal-backdrop app-status-backdrop"
      role="alertdialog"
      aria-modal="true"
    >
      <div class="app-mini-loader app-status-card error">
        <div class="app-mini-logo-disc">
          <img class="app-mini-logo" :src="logoUrl" alt="大明湖" />
        </div>
        <h3 class="app-mini-name">画卷暂未能开启</h3>
        <p class="app-mini-error-msg">{{ initError }}</p>
        <button class="primary-btn" @click="mountGame">重新初始化</button>
      </div>
    </div>
  </div>
</template>
