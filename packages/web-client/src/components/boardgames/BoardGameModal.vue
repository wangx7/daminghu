<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { BOARD_GAME_CATALOG, BOARD_GAME_MAP, type BoardGameKind } from '@daminghu/shared';
import type { DamingLakeGame } from '@daminghu/engine-core';
import JungleBoard from './JungleBoard.vue';
import XiangqiBoard from './XiangqiBoard.vue';
import GomokuBoard from './GomokuBoard.vue';
import CheckersBoard from './CheckersBoard.vue';
import DoudizhuTable from './DoudizhuTable.vue';
import MahjongTable from './MahjongTable.vue';
import '../../styles/boardgames.css';

const props = defineProps<{
  game: DamingLakeGame | null;
  playerName: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

type ModalStage = 'cube' | 'transforming' | 'playing';

const stage = ref<ModalStage>('cube');
const selectedGame = ref<BoardGameKind>('jungle');
const quickBanterDraft = ref('');
let transformTimer: number | null = null;

// 3D CSS 星核魔方旋转角度（支持手指/鼠标直接拖拽自由旋转，点选下方晶石时自动丝滑旋正对应面！）
const FACE_ANGLES: Record<BoardGameKind, { rx: number; ry: number }> = {
  jungle: { rx: -12, ry: 0 },
  xiangqi: { rx: -12, ry: -90 },
  gomoku: { rx: -12, ry: -180 },
  checkers: { rx: -12, ry: 90 },
  doudizhu: { rx: -90, ry: 0 },
  mahjong: { rx: 90, ry: 0 },
};

const cubeRx = ref(-14);
const cubeRy = ref(-24);
const isDraggingCube = ref(false);
let dragStartX = 0;
let dragStartY = 0;
let startRx = 0;
let startRy = 0;

const selectedMeta = computed(() => BOARD_GAME_MAP[selectedGame.value]);

const GAME_BANTER_CHIPS: Record<BoardGameKind, string[]> = {
  jungle: ['🦁 狮虎跳河！', '🐭 小鼠偷大象', '🔥 这步妙啊'],
  xiangqi: ['⚔️ 将军！', '♟️ 稳住别慌', '👏 好棋好棋'],
  gomoku: ['⚫ 四三绝杀！', '😂 差点漏堵', '✨ 再来一局'],
  checkers: ['⭐ 连跳起飞！', '🌈 霓虹星阵绝美', '🔥 别挡我路呀'],
  doudizhu: ['🚀 王炸预警！', '💣 炸弹翻倍', '😂 牌太顺了'],
  mahjong: ['🀄 听牌啦！', '✨ 碰！', '🎉 准备胡大番'],
};

function selectFace(kind: BoardGameKind) {
  selectedGame.value = kind;
  const target = FACE_ANGLES[kind];
  cubeRx.value = target.rx;
  cubeRy.value = target.ry;
}

function onCubePointerDown(e: PointerEvent) {
  e.preventDefault();
  isDraggingCube.value = true;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  startRx = cubeRx.value;
  startRy = cubeRy.value;
  (e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId);
}

function onCubePointerMove(e: PointerEvent) {
  if (!isDraggingCube.value) return;
  cubeRy.value = startRy + (e.clientX - dragStartX) * 0.65;
  cubeRx.value = Math.max(-95, Math.min(95, startRx - (e.clientY - dragStartY) * 0.65));
}

function onCubePointerUp() {
  isDraggingCube.value = false;
}

/** 点击启动：触发整座湖心岛 3D 流光扫过魔法变身 -> 1.35s 观礼过场 -> 打开半透明国风桌游台！ */
function launchTransformAndPlay(kind?: BoardGameKind) {
  if (kind) selectFace(kind);
  const chosen = selectedGame.value;
  props.game?.triggerIslandMagicTransform(chosen);
  stage.value = 'transforming';
  if (transformTimer !== null) window.clearTimeout(transformTimer);
  transformTimer = window.setTimeout(() => {
    transformTimer = null;
    stage.value = 'playing';
  }, 1350);
}

function openCubeSwitch() {
  if (transformTimer !== null) {
    window.clearTimeout(transformTimer);
    transformTimer = null;
  }
  stage.value = 'cube';
}

function restoreIslandOrigin() {
  props.game?.triggerIslandMagicTransform(null);
}

function sendBanter(text: string) {
  const clean = text.trim();
  if (!clean) return;
  props.game?.sendChatMessage(clean, props.playerName);
  quickBanterDraft.value = '';
}

function handleLeave() {
  if (transformTimer !== null) {
    window.clearTimeout(transformTimer);
    transformTimer = null;
  }
  props.game?.leaveHuxinMagicArena();
  emit('close');
}

onBeforeUnmount(() => {
  if (transformTimer !== null) window.clearTimeout(transformTimer);
});
</script>

<template>
  <!-- 阶段 2：全岛 3D 流光扫过魔法变身 1.35s 观礼过场（完全透出 3D 湖心岛流光震撼画面！） -->
  <div v-if="stage === 'transforming'" class="magic-sweep-overlay">
    <div class="magic-sweep-banner" :style="{ '--glow': selectedMeta.cssGlow }">
      <span class="sweep-badge">✨ 湖心岛流光变身中…</span>
      <h3>{{ selectedMeta.icon }} {{ selectedMeta.themeTitle }}</h3>
      <p>{{ selectedMeta.themeSubtitle }}</p>
    </div>
  </div>

  <!-- 阶段 1：3D 星核魔方选择面板 -->
  <div v-else-if="stage === 'cube'" class="bg-modal-backdrop" role="dialog" aria-modal="true" @click.self="handleLeave">
    <div class="cube-picker-card" :style="{ '--glow': selectedMeta.cssGlow }">
      <div class="cube-picker-header">
        <div>
          <span class="cube-eyebrow">湖心岛 · 湖心亭万象星核玉台</span>
          <h3>旋转星核魔方 · 唤醒全岛魔法变身</h3>
        </div>
        <button type="button" class="close-btn" aria-label="离开座位" @click="handleLeave">✕</button>
      </div>

      <!-- 真正支持手指划转的 3D 发光 6 面星核魔方 -->
      <div
        class="cube-stage"
        @pointerdown="onCubePointerDown"
        @pointermove="onCubePointerMove"
        @pointerup="onCubePointerUp"
        @pointercancel="onCubePointerUp"
      >
        <div
          class="magic-cube-3d"
          :class="{ dragging: isDraggingCube }"
          :style="{ transform: `rotateX(${cubeRx}deg) rotateY(${cubeRy}deg)` }"
        >
          <button
            v-for="(g, idx) in BOARD_GAME_CATALOG"
            :key="g.id"
            type="button"
            class="cube-face"
            :class="[`face-${idx}`, { active: selectedGame === g.id }]"
            :style="{ '--face-glow': g.cssGlow }"
            @click.stop="selectFace(g.id)"
          >
            <span class="cf-ico">{{ g.icon }}</span>
            <strong>{{ g.shortName }}</strong>
            <small>{{ g.minPlayers === g.maxPlayers ? `${g.maxPlayers}人` : `${g.minPlayers}~${g.maxPlayers}人` }}</small>
          </button>
        </div>
        <span class="cube-drag-tip">👆 手指滑动可自由转动魔方，或直接点选下方晶石</span>
      </div>

      <!-- 6 枚手机拇指友好发光晶石快捷选面 -->
      <div class="cube-chip-grid">
        <button
          v-for="g in BOARD_GAME_CATALOG"
          :key="g.id"
          type="button"
          class="cube-game-chip"
          :class="{ active: selectedGame === g.id }"
          :style="{ '--chip-glow': g.cssGlow }"
          @click="selectFace(g.id)"
        >
          <span>{{ g.icon }}</span>
          <b>{{ g.shortName }}</b>
        </button>
      </div>

      <!-- 选中玩法预览与流光变身启动按钮 -->
      <div class="cube-preview-bar">
        <div class="cube-preview-info">
          <strong>{{ selectedMeta.icon }} {{ selectedMeta.name }} · {{ selectedMeta.themeTitle }}</strong>
          <p>{{ selectedMeta.description }}</p>
        </div>
        <div class="cube-preview-actions">
          <button type="button" class="bg-btn" @click="restoreIslandOrigin">恢复原貌</button>
          <button type="button" class="cube-launch-btn" @click="launchTransformAndPlay()">
            ✨ 流光变身 · 开局
          </button>
        </div>
      </div>
    </div>
  </div>

  <!-- 阶段 3：半透明国风桌游台（四周透出魔法变身后的炫丽湖心岛！） -->
  <div v-else class="bg-modal-backdrop playing" role="dialog" aria-modal="true">
    <div class="bg-table-shell" :style="{ '--glow': selectedMeta.cssGlow }">
      <div class="bg-table-topbar">
        <div class="bg-table-title">
          <span class="bt-ico">{{ selectedMeta.icon }}</span>
          <div>
            <strong>{{ selectedMeta.name }}</strong>
            <small>湖心岛 · {{ selectedMeta.themeTitle }}</small>
          </div>
        </div>
        <div class="bg-table-top-actions">
          <button type="button" class="bg-top-chip" @click="openCubeSwitch">🧊 换魔方变身</button>
          <button type="button" class="bg-top-chip exit" @click="handleLeave">离座</button>
        </div>
      </div>

      <div class="bg-table-content">
        <JungleBoard v-if="selectedGame === 'jungle'" @banter="sendBanter" />
        <XiangqiBoard v-else-if="selectedGame === 'xiangqi'" @banter="sendBanter" />
        <GomokuBoard v-else-if="selectedGame === 'gomoku'" @banter="sendBanter" />
        <CheckersBoard v-else-if="selectedGame === 'checkers'" @banter="sendBanter" />
        <DoudizhuTable v-else-if="selectedGame === 'doudizhu'" @banter="sendBanter" />
        <MahjongTable v-else-if="selectedGame === 'mahjong'" @banter="sendBanter" />
      </div>

      <!-- 局内头顶 3D 冒泡快捷喊话栏 -->
      <div class="bg-banter-bar">
        <div class="bg-banter-chips">
          <button
            v-for="txt in GAME_BANTER_CHIPS[selectedGame]"
            :key="txt"
            type="button"
            class="bg-banter-chip"
            @click="sendBanter(txt)"
          >
            {{ txt }}
          </button>
        </div>
        <form class="bg-banter-form" @submit.prevent="sendBanter(quickBanterDraft)">
          <input
            v-model="quickBanterDraft"
            type="text"
            maxlength="30"
            placeholder="局内喊话（头顶冒泡）…"
            class="bg-banter-input"
          />
          <button type="submit" class="bg-banter-send">冒泡</button>
        </form>
      </div>
    </div>
  </div>
</template>
