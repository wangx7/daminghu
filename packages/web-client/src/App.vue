<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { WEAPON_CATALOG } from '@daminghu/shared';
import GameHud from './components/GameHud.vue';
import { getP2PNetworkOptions } from './netConfig';
import { useGameStore } from './stores/gameStore';

const stageRef = ref<HTMLElement | null>(null);
const game = shallowRef<DamingLakeGame | null>(null);
const initState = ref<'loading' | 'ready' | 'error'>('loading');
const initError = ref('');
const loadPercent = ref(12);
const loadLabel = ref('正在铺展泉城画卷…');
const hasBootSplash = ref(typeof document !== 'undefined' && !!document.getElementById('boot-splash'));
const store = useGameStore();
let mountSeq = 0;

function updateBootSplash(percent: number, label: string) {
  loadPercent.value = percent;
  loadLabel.value = label;
  const fill = document.getElementById('boot-progress-fill');
  const pct = document.getElementById('boot-progress-pct');
  const text = document.getElementById('boot-progress-text');
  if (fill) fill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  if (pct) pct.textContent = `${Math.round(percent)}%`;
  if (text) text.textContent = label;
}

function dismissBootSplash() {
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('holdSplash')) return;
  const splash = document.getElementById('boot-splash');
  if (!splash) {
    (window as unknown as { __stopBootSplashAnim?: () => void }).__stopBootSplashAnim?.();
    hasBootSplash.value = false;
    return;
  }
  splash.classList.add('boot-fade-out');
  window.setTimeout(() => {
    (window as unknown as { __stopBootSplashAnim?: () => void }).__stopBootSplashAnim?.();
    splash.remove();
    hasBootSplash.value = false;
  }, 540);
}

async function mountGame() {
  if (!stageRef.value) return;
  const seq = ++mountSeq;
  game.value?.dispose();
  game.value = null;
  initState.value = 'loading';
  initError.value = '';
  updateBootSplash(12, '正在铺展泉城画卷…');

  try {
    const { DamingLakeGame: Game } = await import('@daminghu/engine-core');
    const instance = await Game.createAsync(
      stageRef.value,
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
        onTabletopHudChange: (snap) => {
          store.tabletopHud = snap;
        },
      },
      {
        playerName: store.playerNickname,
        initialVisitedIds: store.visitedLandmarks,
        network: getP2PNetworkOptions(),
      },
      (progress) => {
        if (seq !== mountSeq) return;
        updateBootSplash(progress.percent, progress.label);
      },
    );
    if (seq !== mountSeq) {
      instance.dispose();
      return;
    }
    store.landmarks = instance.getLandmarks();
    game.value = instance;
    initState.value = 'ready';
    dismissBootSplash();

    // 识别分享链接或扫码 URL 中的 ?room=XXXXXX 参数，自动弹出快捷进房入口
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('room')?.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (inviteCode && inviteCode.length >= 4) {
      store.pendingInviteCode = inviteCode;
    }
  } catch (err) {
    if (seq !== mountSeq) return;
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
    garageTab: store.garageTab,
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
  mountSeq += 1;
  game.value?.dispose();
  game.value = null;
});
</script>

<template>
  <div class="game-stage" :class="`quality-${store.hud.quality}`">
    <div ref="stageRef" class="webgl-host" />
    <GameHud v-if="initState === 'ready'" :game="game" />
    <div v-else-if="initState === 'loading' && !hasBootSplash" class="modal-backdrop" role="status" aria-live="polite">
      <div class="quiz-card" style="max-width: 360px; text-align: center;">
        <h3>🪷 大明湖画卷载入中</h3>
        <p style="margin: 10px 0 14px; font-size: 13px; opacity: 0.85;">{{ loadLabel }}（{{ Math.round(loadPercent) }}%）</p>
        <div style="height: 6px; border-radius: 999px; background: rgba(255,255,255,0.14); overflow: hidden;">
          <div :style="{ width: `${loadPercent}%`, height: '100%', background: 'linear-gradient(90deg, #52b788, #f4c44e)', transition: 'width 0.25s ease' }" />
        </div>
      </div>
    </div>
    <div v-else-if="initState === 'error'" class="modal-backdrop" role="alertdialog" aria-modal="true">
      <div class="quiz-card" style="max-width: 440px; text-align: center;">
        <h3>3D 场景初始化失败</h3>
        <p style="margin: 12px 0 18px; line-height: 1.6; opacity: 0.9;">
          {{ initError }}
        </p>
        <button class="primary-btn" @click="mountGame">重新初始化</button>
      </div>
    </div>
  </div>
</template>
