<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useGameStore } from '../stores/gameStore';
import HudIcon from './HudIcon.vue';

const props = withDefaults(
  defineProps<{
    loading?: boolean;
    loadPercent?: number;
    loadLabel?: string;
  }>(),
  {
    loading: false,
    loadPercent: 100,
    loadLabel: '',
  },
);

const emit = defineEmits<{
  (e: 'enter', landmarkId?: string): void;
  (e: 'friends'): void;
  (e: 'retry'): void;
  (e: 'join-invite'): void;
  (e: 'dismiss-invite'): void;
}>();

const delayed = ref(false);
watch(() => props.loading, (loading, _, onCleanup) => {
  delayed.value = false;
  if (!loading) return;
  const timer = window.setTimeout(() => { delayed.value = true; }, 8000);
  onCleanup(() => window.clearTimeout(timer));
}, { immediate: true });

const store = useGameStore();
const savedLandmarkId = computed(() => store.lastLandmarkId);
const lastLandmarkName = computed(() => {
  if (!savedLandmarkId.value) return '';
  return store.landmarks.find((lm) => lm.id === savedLandmarkId.value)?.name ?? '';
});

const loadScale = computed(() => {
  const ratio = Math.max(0.06, Math.min(1, props.loadPercent / 100));
  return ratio.toFixed(3);
});

function triggerPrimary() {
  if (props.loading) return;
  if (store.pendingInviteCode) emit('join-invite');
  else emit('enter', savedLandmarkId.value || undefined);
}

function onKeyDown(e: KeyboardEvent) {
  if (props.loading) return;
  if (e.defaultPrevented || e.repeat || e.code !== 'Enter' || e.isComposing || store.activeQuiz || store.divinationOpen) return;
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
  e.preventDefault();
  triggerPrimary();
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
});
</script>

<template>
  <div class="home-overlay interactive" :class="{ 'is-loading': props.loading }" role="dialog" aria-label="大明湖首页">
    <div class="home-col">
      <div class="home-controls">
        <Transition name="home-swap" mode="out-in">
          <div v-if="props.loading" key="loading" class="home-load" role="status" aria-live="polite">
            <div class="home-load-line">
              <i :style="{ transform: `scaleX(${loadScale})` }" />
            </div>
            <p v-if="props.loadLabel" class="home-load-text">{{ props.loadLabel }}</p>
            <template v-if="delayed">
              <p class="home-load-text">加载较慢，可继续等待或重新加载。</p>
              <button type="button" class="home-friends" @click="emit('retry')">重新加载</button>
            </template>
          </div>

          <div v-else key="actions" class="home-actions">
            <template v-if="store.pendingInviteCode">
              <p class="home-meta home-invite-meta">
                <HudIcon name="globe" size="xs" />
                <span>收到好友同游邀请 · 房间 {{ store.pendingInviteCode }}</span>
              </p>
              <button type="button" class="home-enter" @click="emit('join-invite')">
                <HudIcon name="globe" size="sm" />
                <span>加入房间 {{ store.pendingInviteCode }}</span>
              </button>
              <button type="button" class="home-friends secondary" @click="emit('dismiss-invite')">
                <HudIcon name="lotus" size="xs" />
                <span>暂不加入 · 独自入园</span>
              </button>
            </template>

            <template v-else>
              <button type="button" class="home-enter" @click="emit('enter', savedLandmarkId || undefined)">
                <HudIcon name="lotus" size="sm" />
                <span>入 园 畅 游</span>
              </button>
              <button type="button" class="home-friends" @click="emit('friends')">
                <HudIcon name="globe" size="sm" />
                <span>好友联机同游</span>
              </button>
              <p v-if="lastLandmarkName" class="home-meta">
                <HudIcon name="compass" size="xs" />
                <span>上次在 · {{ lastLandmarkName }}</span>
              </p>
            </template>
          </div>
        </Transition>
      </div>
    </div>
  </div>
</template>
