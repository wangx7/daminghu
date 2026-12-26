<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { pickQuizQuestion, type QuizQuestion } from '@daminghu/shared';
import { useGameStore } from '../stores/gameStore';
import HudIcon from './HudIcon.vue';

const emit = defineEmits<{
  (e: 'unlocked'): void;
}>();

const store = useGameStore();
const recentIds = ref<string[]>([]);
function drawNextQuestion(): QuizQuestion {
  const q = pickQuizQuestion(store.quizCategory, recentIds.value);
  recentIds.value = [...recentIds.value.slice(-5), q.id];
  return q;
}
const question = ref<QuizQuestion>(drawNextQuestion());
const selectedIdx = ref<number | null>(null);
const solvedCount = ref(0);

const quiz = computed(() => store.activeQuiz);
const isCorrect = computed(() => selectedIdx.value !== null && selectedIdx.value === question.value.answerIndex);
const isWrong = computed(() => selectedIdx.value !== null && selectedIdx.value !== question.value.answerIndex);

watch(
  () => store.activeQuiz,
  (next) => {
    if (next) {
      solvedCount.value = 0;
      selectedIdx.value = null;
      question.value = drawNextQuestion();
    }
  },
);

function choose(idx: number) {
  if (selectedIdx.value !== null) return;
  selectedIdx.value = idx;
  if (idx === question.value.answerIndex) {
    solvedCount.value++;
    store.totalQuizSolved++;
    store.persistUnlocks();
  }
}

function nextStep() {
  if (!quiz.value) return;
  if (isCorrect.value && solvedCount.value >= quiz.value.requiredCount) {
    const cb = quiz.value.onSuccess;
    store.activeQuiz = null;
    cb();
    emit('unlocked');
    return;
  }
  selectedIdx.value = null;
  question.value = drawNextQuestion();
}

function closeIfAllowed() {
  if (quiz.value?.mandatory) return;
  store.activeQuiz = null;
}

function onKeyDown(e: KeyboardEvent) {
  if (!quiz.value || e.isComposing || e.code !== 'Escape') return;
  if (quiz.value.mandatory) return;
  e.preventDefault();
  closeIfAllowed();
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
});
</script>

<template>
  <div v-if="quiz" class="modal-backdrop quiz-backdrop" role="dialog" aria-modal="true" :aria-label="quiz.title" @click.self="closeIfAllowed">
    <div class="quiz-card">
      <div class="quiz-top">
        <span class="quiz-seal">书院</span>
        <div class="quiz-title-box">
          <h3>{{ quiz.title }}</h3>
          <span>{{ quiz.subtitle }}（进度 {{ solvedCount }}/{{ quiz.requiredCount }}）</span>
        </div>
        <button v-if="!quiz.mandatory" type="button" class="close-btn" aria-label="关闭答题" @click="closeIfAllowed">
          <HudIcon name="close" size="sm" />
        </button>
      </div>

      <div class="quiz-badge-row">
        <span class="skin-pill">{{ question.badge }}</span>
        <span class="quiz-hint ico-inline"><HudIcon name="bulb" size="xs" /> {{ question.hint }}</span>
      </div>

      <div class="quiz-prompt">{{ question.prompt }}</div>

      <div class="quiz-options">
        <button
          v-for="(opt, idx) in question.options"
          :key="idx"
          class="quiz-opt-btn"
          :class="{
            correct: selectedIdx !== null && idx === question.answerIndex,
            wrong: selectedIdx === idx && idx !== question.answerIndex,
          }"
          @click="choose(idx)"
        >
          <span class="opt-letter">{{ ['A', 'B', 'C', 'D'][idx] }}</span>
          <span>{{ opt }}</span>
        </button>
      </div>

      <div v-if="selectedIdx !== null" class="quiz-feedback" :class="{ ok: isCorrect, err: isWrong }">
        <div>
          <strong class="ico-inline">
            <HudIcon :name="isCorrect ? 'sparkle' : 'lotus'" size="sm" />
            <span>{{ isCorrect ? '答对啦！太棒了！' : '差一点点，再接再厉！' }}</span>
          </strong>
          <p>{{ question.explanation }}</p>
        </div>
        <button class="primary-btn" @click="nextStep">
          {{ isCorrect && solvedCount >= quiz.requiredCount ? '完成领奖' : '下一题' }}
        </button>
      </div>
    </div>
  </div>
</template>
