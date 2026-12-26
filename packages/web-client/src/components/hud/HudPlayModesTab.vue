<script setup lang="ts">
import type { GameMode } from '@daminghu/shared';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { useGameStore } from '../../stores/gameStore';
import HudIcon from '../HudIcon.vue';

defineProps<{
  game: DamingLakeGame | null;
  isOnlineRoom: boolean;
  isConnectingRoom: boolean;
  onlineHumanCount: number;
}>();

const emit = defineEmits<{
  (e: 'select-mode', mode: GameMode): void;
  (e: 'take-postcard'): void;
}>();

const store = useGameStore();
</script>

<template>
  <div class="lobby-play-stage">
    <div class="lobby-modes-grid">
      <button
        type="button"
        class="menu-row lobby-poster mode-roam"
        :class="{ active: store.hud.scoreboard.mode === 'roam' && !isOnlineRoom }"
        @click="emit('select-mode', 'roam')"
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
        @click="emit('select-mode', 'practice_team')"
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
        @click="emit('select-mode', 'practice_solo')"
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
        @click="emit('select-mode', 'hunt')"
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
      <button type="button" class="menu-row quick-candy-card" @click="emit('take-postcard')">
        <span class="quick-candy-ico q-photo"><HudIcon name="camera" size="md" /></span>
        <strong>拍照</strong>
      </button>
    </div>
  </div>
</template>
