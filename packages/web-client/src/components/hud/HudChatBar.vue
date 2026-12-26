<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { QUICK_CHAT_PHRASES } from '@daminghu/shared';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { useGameStore } from '../../stores/gameStore';
import { cleanUiText } from '../../utils/hudIcons';
import HudIcon from '../HudIcon.vue';

const props = defineProps<{
  game: DamingLakeGame | null;
}>();

const store = useGameStore();
const chatDraft = ref('');
const chatInputRef = ref<HTMLInputElement | null>(null);
const keyboardOffsetPx = ref(0);

function updateKeyboardOffset() {
  if (typeof window === 'undefined' || !window.visualViewport) {
    keyboardOffsetPx.value = 0;
    return;
  }
  const vv = window.visualViewport;
  const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
  keyboardOffsetPx.value = inset > 40 ? inset : 0;
}

function closeChatComposer() {
  chatInputRef.value?.blur();
  store.chatOpen = false;
  keyboardOffsetPx.value = 0;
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

watch(
  () => store.chatOpen,
  (open) => {
    if (open) {
      updateKeyboardOffset();
      nextTick(() => {
        chatInputRef.value?.focus({ preventScroll: true });
      });
    } else {
      chatInputRef.value?.blur();
      keyboardOffsetPx.value = 0;
    }
  },
);

onMounted(() => {
  window.visualViewport?.addEventListener('resize', updateKeyboardOffset);
  window.visualViewport?.addEventListener('scroll', updateKeyboardOffset);
});

onBeforeUnmount(() => {
  window.visualViewport?.removeEventListener('resize', updateKeyboardOffset);
  window.visualViewport?.removeEventListener('scroll', updateKeyboardOffset);
});

defineExpose({
  close: closeChatComposer,
});
</script>

<template>
  <div
    v-if="store.chatOpen"
    class="chat-composer-shell interactive"
    :style="keyboardOffsetPx > 0 ? { bottom: `${keyboardOffsetPx + 8}px` } : undefined"
  >
    <div class="chat-quick-strip">
      <button
        v-for="p in QUICK_CHAT_PHRASES"
        :key="p"
        type="button"
        class="chat-phrase-chip"
        @click="submitChatMessage(cleanUiText(p))"
      >
        {{ cleanUiText(p) }}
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
        placeholder="发送局内信号或头顶气泡文字"
        @keydown.esc.stop="(e) => { if (!e.isComposing) { e.preventDefault(); closeChatComposer(); } }"
      />
      <button type="submit" class="chat-send-btn">发送</button>
      <button type="button" class="chat-close-btn" aria-label="关闭聊天框" @click="closeChatComposer">
        <HudIcon name="close" size="sm" />
      </button>
    </form>
  </div>
</template>
