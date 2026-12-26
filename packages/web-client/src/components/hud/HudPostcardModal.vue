<script setup lang="ts">
import { useGameStore } from '../../stores/gameStore';
import HudIcon from '../HudIcon.vue';

const store = useGameStore();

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
    v-if="store.postcard"
    class="modal-backdrop"
    role="dialog"
    aria-modal="true"
    aria-label="大明湖宣纸游记明信片"
    @click.self="store.postcard = null"
  >
    <div class="guofeng-modal">
      <div class="modal-header">
        <h3>大明湖宣纸游记明信片</h3>
        <button type="button" class="close-btn" aria-label="关闭明信片" @click="store.postcard = null">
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
</template>
