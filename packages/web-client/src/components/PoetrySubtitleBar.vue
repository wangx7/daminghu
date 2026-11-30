<script setup lang="ts">
import { computed } from 'vue';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { usePoetryStore } from '../stores/poetryStore';

const props = defineProps<{
  game: DamingLakeGame | null;
}>();

const poetryStore = usePoetryStore();
const pb = computed(() => poetryStore.playback);

const progressPct = computed(() => {
  if (!pb.value.durationSec) return 0;
  return Math.min(100, Math.round((pb.value.elapsedSec / pb.value.durationSec) * 100));
});
</script>

<template>
  <div v-if="pb.active" class="poetry-theater-overlay">
    <!-- 顶部极简控制条（适配手机横屏） -->
    <div class="pt-top-bar">
      <div class="pt-title-pill">
        <span class="pt-seal">诗</span>
        <span class="pt-name">{{ pb.title }}</span>
        <span class="pt-author">{{ pb.authorLine }}</span>
      </div>
      <div class="pt-controls">
        <button class="pt-btn" @click="props.game?.togglePoetryCameraMode()">
          {{ pb.cameraMode === 'cinematic' ? '🎬 电影运镜' : '🚶 自由围观' }}
        </button>
        <button class="pt-btn" @click="props.game?.togglePoetryVoiceMute()">
          {{ pb.voiceMuted ? '🔇 静音' : '🔊 朗诵' }}
        </button>
        <button class="pt-btn" @click="props.game?.replayPoetryShow()">↻ 重播</button>
        <button class="pt-btn exit" @click="props.game?.stopPoetryShow()">✕ 散场</button>
      </div>
    </div>

    <!-- 底部电影级诗句字幕 -->
    <div class="pt-subtitle-wrap">
      <div v-if="pb.currentLine" class="pt-verse">{{ pb.currentLine }}</div>
      <div v-if="pb.currentNote" class="pt-note">{{ pb.currentNote }}</div>
      <div class="pt-progress-track">
        <div class="pt-progress-fill" :style="{ width: `${progressPct}%` }" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.poetry-theater-overlay {
  position: fixed;
  inset: 0;
  z-index: 62;
  pointer-events: none;
  font-family: 'LXGW WenKai', 'Kaiti SC', 'PingFang SC', serif;
  background: linear-gradient(
    to bottom,
    rgba(8, 12, 18, 0.42) 0%,
    rgba(8, 12, 18, 0) 16%,
    rgba(8, 12, 18, 0) 72%,
    rgba(8, 12, 18, 0.68) 100%
  );
}

.pt-top-bar {
  position: absolute;
  top: max(12px, env(safe-area-inset-top));
  left: max(16px, env(safe-area-inset-left));
  right: max(16px, env(safe-area-inset-right));
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  pointer-events: auto;
}

.pt-title-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 4px 13px 4px 6px;
  border-radius: 999px;
  background: rgba(14, 21, 32, 0.78);
  border: 1px solid rgba(233, 196, 106, 0.55);
  color: #fde68a;
  backdrop-filter: blur(8px);
}

.pt-seal {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: #b91c1c;
  color: #fef9ef;
  font-size: 12px;
  font-weight: 700;
  display: grid;
  place-items: center;
}

.pt-name {
  font-size: 13.5px;
  font-weight: 700;
}

.pt-author {
  font-size: 11.5px;
  color: rgba(254, 243, 199, 0.72);
}

.pt-controls {
  display: flex;
  align-items: center;
  gap: 6px;
}

.pt-btn {
  padding: 5px 11px;
  border-radius: 999px;
  background: rgba(14, 21, 32, 0.78);
  border: 1px solid rgba(233, 196, 106, 0.45);
  color: #fef3c7;
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  backdrop-filter: blur(8px);
}

.pt-btn.exit {
  border-color: rgba(255, 255, 255, 0.3);
}

.pt-btn.exit:hover {
  background: rgba(185, 28, 28, 0.88);
}

.pt-subtitle-wrap {
  position: absolute;
  left: 50%;
  bottom: max(18px, env(safe-area-inset-bottom));
  transform: translateX(-50%);
  width: min(720px, 90vw);
  text-align: center;
  padding: 0 12px;
}

.pt-verse {
  font-size: 24px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: #fef9ef;
  text-shadow: 0 2px 14px rgba(0, 0, 0, 0.88), 0 0 24px rgba(233, 196, 106, 0.35);
}

.pt-note {
  margin-top: 4px;
  font-size: 13px;
  color: rgba(253, 230, 138, 0.88);
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.85);
}

.pt-progress-track {
  margin: 10px auto 0;
  width: min(320px, 60vw);
  height: 3px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
  overflow: hidden;
}

.pt-progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #d4a853, #fde68a);
  transition: width 0.25s linear;
}

@media (max-height: 520px) {
  .pt-top-bar {
    top: max(6px, env(safe-area-inset-top));
    left: max(10px, env(safe-area-inset-left));
    right: max(10px, env(safe-area-inset-right));
  }
  .pt-name {
    font-size: 12px;
  }
  .pt-author {
    display: none;
  }
  .pt-btn {
    padding: 3px 9px;
    font-size: 11px;
  }
  .pt-subtitle-wrap {
    bottom: max(8px, env(safe-area-inset-bottom));
  }
  .pt-verse {
    font-size: 17px;
  }
  .pt-note {
    font-size: 11px;
  }
}
</style>
