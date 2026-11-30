<script setup lang="ts">
import { computed, ref } from 'vue';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { POETRY_CATALOG, POETRY_CATEGORY_LABELS, type PoetryShowMeta } from '@daminghu/shared';
import { useGameStore } from '../stores/gameStore';

const props = defineProps<{
  game: DamingLakeGame | null;
}>();

const store = useGameStore();
const activeCategory = ref<string>('all');

const categories = ['all', 'ci', 'shi', 'qu', 'fu'];

const filteredShows = computed(() => {
  if (activeCategory.value === 'all') return POETRY_CATALOG;
  return POETRY_CATALOG.filter((item) => item.category === activeCategory.value);
});

async function launchShow(show: PoetryShowMeta) {
  if (!show.playable || !props.game) return;
  store.garageOpen = false;
  await props.game.startPoetryShow(show.id);
}

function goToStele(show: PoetryShowMeta) {
  if (!props.game) return;
  store.garageOpen = false;
  props.game.teleportToPoetryStele(show.id);
}
</script>

<template>
  <div class="poetry-panel">
    <div class="poetry-intro">
      <div class="poetry-intro-title">📜 大明湖 · 诗词歌赋实景演艺</div>
      <div class="poetry-intro-sub">
        选一首名篇，大明湖即刻依诗布景开演；也可漫步至对应地标寻找 3D「诗韵石碑」按 E 现场赏演。
      </div>
    </div>

    <div class="poetry-cats">
      <button
        v-for="cat in categories"
        :key="cat"
        class="poetry-cat-pill"
        :class="{ active: activeCategory === cat }"
        @click="activeCategory = cat"
      >
        {{ POETRY_CATEGORY_LABELS[cat] }}
      </button>
    </div>

    <div class="poetry-list">
      <div
        v-for="show in filteredShows"
        :key="show.id"
        class="poetry-item"
        :class="{ upcoming: !show.playable }"
      >
        <div class="poetry-item-top">
          <div>
            <span class="poetry-badge">{{ show.categoryLabel }}</span>
            <strong class="poetry-name">{{ show.title }}</strong>
          </div>
          <span class="poetry-author">{{ show.dynasty }} · {{ show.author }}</span>
        </div>

        <div class="poetry-verse">「{{ show.highlightVerse }}」</div>
        <p class="poetry-desc">{{ show.synopsis }}</p>

        <div class="poetry-item-foot">
          <span class="poetry-loc">📍 {{ show.stele.landmarkName }} · {{ show.durationSec }}秒</span>
          <div class="poetry-btns">
            <button v-if="show.playable" class="poetry-btn ghost" @click="goToStele(show)">
              前往诗碑
            </button>
            <button
              v-if="show.playable"
              class="poetry-btn primary"
              @click="launchShow(show)"
            >
              ▶ 立即开演
            </button>
            <span v-else class="poetry-soon">敬请期待 · 筹排中</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.poetry-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.poetry-intro {
  padding: 10px 12px;
  border-radius: 10px;
  background: linear-gradient(135deg, rgba(233, 196, 106, 0.14), rgba(36, 59, 85, 0.28));
  border: 1px solid rgba(233, 196, 106, 0.35);
}

.poetry-intro-title {
  font-size: 14px;
  font-weight: 700;
  color: #fde68a;
}

.poetry-intro-sub {
  font-size: 12px;
  color: rgba(248, 240, 220, 0.8);
  margin-top: 3px;
  line-height: 1.45;
}

.poetry-cats {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.poetry-cat-pill {
  padding: 4px 11px;
  border-radius: 999px;
  border: 1px solid rgba(233, 196, 106, 0.35);
  background: rgba(16, 24, 36, 0.6);
  color: rgba(254, 243, 199, 0.82);
  font-size: 12px;
  cursor: pointer;
}

.poetry-cat-pill.active {
  background: #b91c1c;
  border-color: #fde68a;
  color: #fff;
  font-weight: 700;
}

.poetry-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 10px;
}

.poetry-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  border-radius: 12px;
  background: rgba(13, 20, 31, 0.78);
  border: 1px solid rgba(233, 196, 106, 0.42);
  color: #f8f0dc;
}

.poetry-item.upcoming {
  opacity: 0.72;
  border-style: dashed;
}

.poetry-item-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.poetry-badge {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 5px;
  background: rgba(185, 28, 28, 0.3);
  border: 1px solid rgba(248, 113, 113, 0.45);
  color: #fca5a5;
  font-size: 11px;
  margin-right: 6px;
}

.poetry-name {
  font-size: 14.5px;
  color: #fde68a;
}

.poetry-author {
  font-size: 11.5px;
  color: rgba(254, 243, 199, 0.7);
  flex: 0 0 auto;
}

.poetry-verse {
  font-size: 13px;
  color: #fef3c7;
  font-style: italic;
}

.poetry-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: rgba(248, 240, 220, 0.76);
  flex: 1;
}

.poetry-item-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px solid rgba(233, 196, 106, 0.18);
}

.poetry-loc {
  font-size: 11px;
  color: rgba(233, 196, 106, 0.85);
}

.poetry-btns {
  display: flex;
  gap: 6px;
}

.poetry-btn {
  padding: 5px 10px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
}

.poetry-btn.primary {
  border: 1px solid #fde68a;
  background: linear-gradient(135deg, #b91c1c, #991b1b);
  color: #fef9ef;
}

.poetry-btn.ghost {
  border: 1px solid rgba(233, 196, 106, 0.45);
  background: transparent;
  color: #fde68a;
}

.poetry-soon {
  font-size: 11.5px;
  color: rgba(248, 240, 220, 0.55);
}
</style>
