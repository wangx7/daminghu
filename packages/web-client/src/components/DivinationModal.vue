<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { DamingLakeGame, DaoistAudioMode, DaoistVoiceClipId } from '@daminghu/engine-core';
import {
  DIVINATION_TOPICS,
  answerFollowUpQuestion,
  castBaZi,
  castCeZi,
  castLiuYao,
  castMeiHua,
  castXiaoLiuRen,
  classifyFortuneGreetingSlot,
  detectTopicFromQuestion,
  getFortuneNpcGreeting,
  getShichenIndex,
  textToDivinationNumbers,
  throwThreeCoins,
  type CoinThrow,
  type DivinationMethod,
  type DivinationResult,
  type DivinationTopic,
} from '@daminghu/shared/divination';
import { useGameStore } from '../stores/gameStore';
import { DIVINATION_TOPIC_ICON_MAP, type HudIconName } from '../utils/hudIcons';
import HudIcon from './HudIcon.vue';
import DivinationCastingCards from './divination/DivinationCastingCards.vue';
import DivinationJadeScroll from './divination/DivinationJadeScroll.vue';

const props = defineProps<{
  game: DamingLakeGame | null;
}>();

const store = useGameStore();

type DialogueStage =
  | 'greet'
  | 'topic'
  | 'cast_liuyao'
  | 'cast_meihua'
  | 'cast_xlr'
  | 'cast_cezi'
  | 'cast_bazi'
  | 'reading'
  | 'history';

const stage = ref<DialogueStage>('greet');
const method = ref<DivinationMethod>('liuyao');
const topic = ref<DivinationTopic>('overall');
const userQuestion = ref('');
const followUpInput = ref('');
const showFollowUpInput = ref(false);
const scrollCollapsed = ref(false);
const hasCastThisVisit = ref(false);
let keepFarewellVoice = false;
const result = ref<DivinationResult | null>(null);
const readingStep = ref(0);
const audioMode = ref<DaoistAudioMode>('neural_voice');
const lastClipId = ref<DaoistVoiceClipId>('greet_day');

// 铜钱六爻状态
const coinThrows = ref<CoinThrow[]>([]);
const coinSpinning = ref(false);
let coinSpinTimer: number | null = null;

// 梅花报数输入
const mhNum1 = ref('');
const mhNum2 = ref('');

// 随心测字输入
const ceziChar = ref('');

// 四柱八字输入（纯本地排盘）
const baziYear = ref(1998);
const baziMonth = ref(6);
const baziDay = ref(15);
const baziShichen = ref(7); // 午时
const baziGender = ref<'male' | 'female'>('male');

// 打字机逐字显示状态
const fullText = ref('');
const shownText = ref('');
const isTyping = ref(false);
let typingTimer: number | null = null;

const YAO_NAMES = ['初爻', '二爻', '三爻', '四爻', '五爻', '上爻'];
const QUICK_FOLLOWUPS = ['什么时候有转机？', '该主动还是等待？', '要注意什么忌讳？', '怎么化解开运？'];
const currentShichen = computed(() => getShichenIndex(new Date()).label);

const greeting = computed(() =>
  getFortuneNpcGreeting({
    season: store.hud.season,
    timeLabel: store.hud.timeLabel,
    timePeriod: store.hud.timePeriod,
  }),
);

function speak(text: string, clipId?: DaoistVoiceClipId) {
  if (typingTimer !== null) {
    window.clearInterval(typingTimer);
    typingTimer = null;
  }
  fullText.value = text;
  shownText.value = '';
  isTyping.value = true;
  if (clipId) {
    lastClipId.value = clipId;
    props.game?.playDaoistDialogueCue(clipId);
  }
  let idx = 0;
  typingTimer = window.setInterval(() => {
    idx += 1;
    shownText.value = fullText.value.slice(0, idx);
    if (idx >= fullText.value.length) {
      if (typingTimer !== null) {
        window.clearInterval(typingTimer);
        typingTimer = null;
      }
      isTyping.value = false;
    }
  }, 26);
}

const audioModeIcon = computed<HudIconName>(() => {
  if (audioMode.value === 'neural_voice') return 'volume-on';
  if (audioMode.value === 'guqin_only') return 'music';
  return 'volume-off';
});

const audioModeLabel = computed(() => {
  if (audioMode.value === 'neural_voice') return '真人配音';
  if (audioMode.value === 'guqin_only') return '古琴清磬';
  return '已静音';
});

function cycleAudioMode() {
  const order: DaoistAudioMode[] = ['neural_voice', 'guqin_only', 'muted'];
  const next = order[(order.indexOf(audioMode.value) + 1) % order.length];
  audioMode.value = next;
  props.game?.setDaoistAudioMode(next);
  if (next !== 'muted') {
    props.game?.playDaoistDialogueCue(lastClipId.value);
  }
}

function finishTypingOnly() {
  if (!isTyping.value) return;
  if (typingTimer !== null) {
    window.clearInterval(typingTimer);
    typingTimer = null;
  }
  shownText.value = fullText.value;
  isTyping.value = false;
}

function clearActiveTimers() {
  if (typingTimer !== null) {
    window.clearInterval(typingTimer);
    typingTimer = null;
  }
  if (coinSpinTimer !== null) {
    window.clearTimeout(coinSpinTimer);
    coinSpinTimer = null;
    coinSpinning.value = false;
  }
}

function finishTypingOrAdvance() {
  if (isTyping.value) {
    finishTypingOnly();
    return;
  }
  if (stage.value === 'reading' && result.value && readingStep.value < 2) {
    readingStep.value += 1;
    speakReadingBeat(result.value, readingStep.value);
  }
}

function closeImmediately() {
  clearActiveTimers();
  store.closeDivination();
}

function sayFarewell() {
  const clip: DaoistVoiceClipId = hasCastThisVisit.value ? 'farewell_cast' : 'farewell_walk';
  keepFarewellVoice = true;
  props.game?.playDivinationSfx('bell');
  props.game?.playDaoistDialogueCue(clip);
  closeImmediately();
}

function speakReadingBeat(res: DivinationResult, beat: number) {
  const qPrefix = res.question ? `就你所问「${res.question}」，` : '';
  if (beat === 0) {
    const clip: DaoistVoiceClipId =
      res.fortune === '上上签' || res.fortune === '上吉'
        ? 'result_good'
        : res.fortune === '下签转运'
          ? 'result_turn'
          : 'result_mid';
    speak(`${qPrefix}卦象已成！得「${res.title}」，乃${res.fortune}。卦辞云：“${res.poem}”——${res.summary}`, clip);
  } else if (beat === 1) {
    speak(`${res.analysis} 落到「${res.topicLabel}」上来看：${res.topicAdvice}`);
  } else {
    speak(`此卦喜${res.luckyElement}，吉方在${res.luckyDirection}。${res.remedyHint}。若还有疑惑，不妨继续向老夫追问。`);
  }
}

function openGreet() {
  stage.value = 'greet';
  result.value = null;
  userQuestion.value = '';
  followUpInput.value = '';
  showFollowUpInput.value = false;
  coinThrows.value = [];
  coinSpinning.value = false;
  const slot = classifyFortuneGreetingSlot({
    timePeriod: store.hud.timePeriod,
    timeLabel: store.hud.timeLabel,
  });
  const greetClip: DaoistVoiceClipId =
    slot === 'night' ? 'greet_night' : slot === 'dawn' ? 'greet_dawn' : 'greet_day';
  speak(greeting.value.line, greetClip);
}

function handleKeyDown(e: KeyboardEvent) {
  if (!store.divinationOpen || store.activeQuiz || e.defaultPrevented || e.isComposing) return;
  if (e.code === 'Escape') {
    e.preventDefault();
    store.closeDivination();
  } else if (e.code === 'Space' || e.code === 'Enter') {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
    e.preventDefault();
    finishTypingOrAdvance();
  }
}

watch(
  () => store.divinationOpen,
  (open) => {
    if (open) {
      hasCastThisVisit.value = false;
      keepFarewellVoice = false;
      audioMode.value = props.game?.getDaoistAudioMode() ?? 'neural_voice';
      openGreet();
      window.addEventListener('keydown', handleKeyDown);
    } else {
      window.removeEventListener('keydown', handleKeyDown);
      if (!keepFarewellVoice) {
        props.game?.stopDaoistVoice();
      }
      clearActiveTimers();
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeyDown);
  if (!keepFarewellVoice) {
    props.game?.stopDaoistVoice();
  }
  clearActiveTimers();
});

function chooseMethod(m: DivinationMethod) {
  method.value = m;
  if (m === 'cezi') {
    ceziChar.value = '';
    stage.value = 'cast_cezi';
    speak('一字见心，笔墨藏机。小友不必多言，只管随心写下一个汉字，老夫为你拆字观象。', 'method_cezi');
    return;
  }
  if (m === 'bazi') {
    stage.value = 'cast_bazi';
    speak('四柱八字乃先天命盘，观五行强弱与今年流年。小友只需报上生辰，纯本地推演绝不外传，老夫即刻为你排盘。', 'method_bazi');
    return;
  }
  stage.value = 'topic';
  const desc =
    m === 'liuyao'
      ? '三枚铜钱连掷六爻，最见本变玄机。'
      : m === 'meihua'
        ? '邵子梅花易数，以体用五行断终始。'
        : '掌上小六壬，三步掐指立见吉凶。';
  const clip: DaoistVoiceClipId =
    m === 'liuyao' ? 'method_liuyao' : m === 'meihua' ? 'method_meihua' : 'method_xlr';
  speak(`${desc}小友可直接点选所问方向，也可亲口写下心事报与老夫。`, clip);
}

function proceedToCast(selectedTopic: DivinationTopic, customQ?: string) {
  topic.value = selectedTopic;
  const q = customQ?.trim() || '';
  userQuestion.value = q;
  const meta = DIVINATION_TOPICS.find((x) => x.id === selectedTopic) ?? DIVINATION_TOPICS[0];
  const prefix = q ? `原是心系「${q}」一事（归于${meta.label}）。` : `问「${meta.label}」，甚好！`;

  if (method.value === 'liuyao') {
    coinThrows.value = [];
    stage.value = 'cast_liuyao';
    speak(`${prefix}来，手捧这三枚铜钱，静心默念，先掷初爻吧。`, 'cast_ready');
  } else if (method.value === 'meihua') {
    stage.value = 'cast_meihua';
    speak(
      q
        ? `${prefix}既已动念成字，可直接以你所写心念测字起卦，或自报两数、按${currentShichen.value}起卦。`
        : `${prefix}可在心中默想两个数报与老夫，或直接以当前${currentShichen.value}起卦。`,
      'cast_ready',
    );
  } else {
    stage.value = 'cast_xlr';
    speak(
      q
        ? `${prefix}老夫可依你所写心念起课，或按此时${currentShichen.value}掐指三步立断！`
        : `${prefix}且看老夫以今日月、日、${currentShichen.value}掐指三步，立断吉凶！`,
      'cast_ready',
    );
  }
}

function submitCustomQuestion() {
  const q = userQuestion.value.trim();
  if (!q) return;
  const inferred = detectTopicFromQuestion(q);
  proceedToCast(inferred, q);
}

function enterReading(res: DivinationResult, record = true) {
  result.value = res;
  readingStep.value = 0;
  hasCastThisVisit.value = true;
  showFollowUpInput.value = false;
  scrollCollapsed.value = false;
  followUpInput.value = '';
  stage.value = 'reading';
  if (record) store.recordDivination(res);
  props.game?.playDivinationSfx('bell');
  speakReadingBeat(res, 0);
}

function toggleFollowUpPanel() {
  showFollowUpInput.value = !showFollowUpInput.value;
  // 展开追问时自动收合玉简为签条，给手机横屏留出充裕空间
  if (showFollowUpInput.value) {
    scrollCollapsed.value = true;
  }
}

function toggleJadeScroll() {
  scrollCollapsed.value = !scrollCollapsed.value;
  if (!scrollCollapsed.value) {
    showFollowUpInput.value = false;
  }
}

// 铜钱六爻：逐爻掷
function throwOneYao() {
  if (coinSpinning.value || coinThrows.value.length >= 6) return;
  coinSpinning.value = true;
  props.game?.playDivinationSfx('coin');
  if (coinSpinTimer !== null) window.clearTimeout(coinSpinTimer);
  coinSpinTimer = window.setTimeout(() => {
    coinSpinTimer = null;
    if (!store.divinationOpen) {
      coinSpinning.value = false;
      return;
    }
    const t = throwThreeCoins();
    coinThrows.value = [...coinThrows.value, t];
    const step = coinThrows.value.length;
    coinSpinning.value = false;

    if (step === 6) {
      const res = castLiuYao(topic.value, coinThrows.value, Math.random, userQuestion.value);
      enterReading(res);
      return;
    }

    if (t.isMoving) {
      speak(`${YAO_NAMES[step - 1]}得「${t.label}」——咦，动爻发动，此事必有转机！继续掷第 ${step + 1} 爻。`, 'yao_moving');
    } else if (step === 3) {
      speak(`三爻成内卦（${t.label}），心意初显！再掷三爻定外卦。`, 'yao_inner');
    } else {
      speak(`${YAO_NAMES[step - 1]}得「${t.label}」，气机渐明，请掷第 ${step + 1} 爻。`, 'yao_normal');
    }
  }, 240);
}

// 铜钱六爻：保留已掷出的爻，补齐剩余爻直接成卦
function castLiuYaoRemaining() {
  if (coinSpinning.value) return;
  props.game?.playDivinationSfx('coin');
  const filled: CoinThrow[] = [...coinThrows.value];
  while (filled.length < 6) {
    filled.push(throwThreeCoins());
  }
  coinThrows.value = filled;
  const res = castLiuYao(topic.value, filled, Math.random, userQuestion.value);
  enterReading(res);
}

// 梅花易数
function castMeiHuaByText() {
  props.game?.playDivinationSfx('wood');
  const [n1, n2] = textToDivinationNumbers(userQuestion.value);
  const res = castMeiHua(topic.value, n1, n2, new Date(), userQuestion.value);
  enterReading(res);
}

function castMeiHuaByTime() {
  props.game?.playDivinationSfx('wood');
  const res = castMeiHua(topic.value, undefined, undefined, new Date(), userQuestion.value);
  enterReading(res);
}

function castMeiHuaRandom() {
  props.game?.playDivinationSfx('wood');
  const n1 = Math.floor(Math.random() * 88) + 1;
  const n2 = Math.floor(Math.random() * 88) + 1;
  mhNum1.value = String(n1);
  mhNum2.value = String(n2);
  const res = castMeiHua(topic.value, n1, n2, new Date(), userQuestion.value);
  enterReading(res);
}

function castMeiHuaCustom() {
  props.game?.playDivinationSfx('wood');
  const n1 = Number.parseInt(mhNum1.value, 10);
  const n2 = Number.parseInt(mhNum2.value, 10);
  const res = castMeiHua(
    topic.value,
    Number.isFinite(n1) && n1 > 0 ? n1 : undefined,
    Number.isFinite(n2) && n2 > 0 ? n2 : undefined,
    new Date(),
    userQuestion.value,
  );
  enterReading(res);
}

// 小六壬
function castXiaoLiuRenNow() {
  props.game?.playDivinationSfx('wood');
  const res = castXiaoLiuRen(topic.value, undefined, undefined, undefined, new Date(), userQuestion.value);
  enterReading(res);
}

function castXiaoLiuRenByText() {
  props.game?.playDivinationSfx('wood');
  const [n1, n2, n3] = textToDivinationNumbers(userQuestion.value);
  const res = castXiaoLiuRen(topic.value, n1, n2, n3, new Date(), userQuestion.value);
  enterReading(res);
}

function castXiaoLiuRenRandom() {
  props.game?.playDivinationSfx('wood');
  const n1 = Math.floor(Math.random() * 12) + 1;
  const n2 = Math.floor(Math.random() * 30) + 1;
  const n3 = Math.floor(Math.random() * 12) + 1;
  const res = castXiaoLiuRen(topic.value, n1, n2, n3, new Date(), userQuestion.value);
  enterReading(res);
}

// 随心测字
function runCeZi(pickedChar?: string) {
  const target = (pickedChar ?? ceziChar.value).trim();
  if (!target) return;
  ceziChar.value = target[0];
  props.game?.playDivinationSfx('wood');
  const res = castCeZi(target, topic.value, new Date(), userQuestion.value);
  enterReading(res);
}

// 四柱八字排盘
function runBaZi() {
  props.game?.playDivinationSfx('wood');
  const res = castBaZi({
    year: Number(baziYear.value) || 1998,
    month: Number(baziMonth.value) || 6,
    day: Number(baziDay.value) || 15,
    shichenIndex: Number(baziShichen.value) || 7,
    gender: baziGender.value,
  });
  enterReading(res);
}

// 解卦后追问交流
function askFollowUp(rawText?: string) {
  if (!result.value) return;
  const q = (rawText ?? followUpInput.value).trim();
  if (!q) return;
  followUpInput.value = '';
  readingStep.value = 2;
  props.game?.playDivinationSfx('wood');
  const reply = answerFollowUpQuestion(result.value, q);
  speak(reply, 'followup');
}

function openHistory() {
  stage.value = 'history';
  speak('这是小友近日在老夫摊前求得的卦录，点选任意一卦，老夫再为你重温一遍。', 'history');
}

function reviewHistory(item: DivinationResult) {
  enterReading(item, false);
}
</script>

<template>
  <div v-if="store.divinationOpen" class="rpg-dialogue-layer" role="dialog" aria-modal="true" aria-label="青云道长问卦">
    <!-- 顶部体素积木条（含仙风道骨语音开关 + 离开） -->
    <div class="rpg-top-bar">
      <span class="rpg-scene-tag ico-inline">
        <HudIcon name="taiji" size="sm" />
        <span>青云道长<span class="rpg-scene-sub"> · 卜算问卦</span></span>
      </span>
      <div class="rpg-top-right">
        <button class="rpg-voice-btn ico-inline" :class="{ muted: audioMode === 'muted' }" @click="cycleAudioMode">
          <HudIcon :name="audioModeIcon" size="xs" />
          <span>{{ audioModeLabel }}</span>
        </button>
        <button class="rpg-leave-btn" @click="store.closeDivination()">离开<span class="rpg-esc-hint"> (ESC)</span></button>
      </div>
    </div>

    <!-- 右侧主交互列（自动适配 PC 与移动端横屏，绝不与底部对话框重叠） -->
    <div class="rpg-right-rail">
      <!-- 浮空起卦卡片（铜钱六爻 / 梅花易数 / 随心测字 / 四柱八字） -->
      <DivinationCastingCards
        :stage="stage"
        :coin-throws="coinThrows"
        :coin-spinning="coinSpinning"
        v-model:mh-num1="mhNum1"
        v-model:mh-num2="mhNum2"
        v-model:cezi-char="ceziChar"
        v-model:topic="topic"
        v-model:bazi-year="baziYear"
        v-model:bazi-month="baziMonth"
        v-model:bazi-day="baziDay"
        v-model:bazi-shichen="baziShichen"
        v-model:bazi-gender="baziGender"
        @run-cezi="runCeZi"
      />

      <!-- 浮空玉简与旧卦录 -->
      <DivinationJadeScroll
        :stage="stage"
        :result="result"
        :scroll-collapsed="scrollCollapsed"
        :history="store.divinationHistory"
        @toggle-scroll="toggleJadeScroll"
        @review-history="reviewHistory"
      />

      <!-- RPG 对话选项区 -->
      <div class="rpg-choices">
        <template v-if="stage === 'greet'">
          <div class="greet-grid">
            <button class="rpg-choice-btn compact-choice" @click="chooseMethod('liuyao')">
              <span class="choice-dot"><HudIcon name="coin" size="xs" /></span> 铜钱六爻
            </button>
            <button class="rpg-choice-btn compact-choice" @click="chooseMethod('meihua')">
              <span class="choice-dot"><HudIcon name="lotus" size="xs" /></span> 梅花易数
            </button>
            <button class="rpg-choice-btn compact-choice" @click="chooseMethod('xiaoliuren')">
              <span class="choice-dot"><HudIcon name="palm" size="xs" /></span> 小六壬
            </button>
            <button class="rpg-choice-btn compact-choice" @click="chooseMethod('cezi')">
              <span class="choice-dot"><HudIcon name="brush" size="xs" /></span> 随心测字
            </button>
            <button class="rpg-choice-btn compact-choice" @click="chooseMethod('bazi')">
              <span class="choice-dot"><HudIcon name="scroll" size="xs" /></span> 四柱八字
            </button>
            <button v-if="store.divinationHistory.length" class="rpg-choice-btn subtle compact-choice" @click="openHistory">
              <span class="choice-dot">◇</span> 卦录 ({{ store.divinationHistory.length }})
            </button>
            <button class="rpg-choice-btn subtle compact-choice" @click="sayFarewell">
              <span class="choice-dot">◇</span> 告辞
            </button>
          </div>
        </template>

        <template v-else-if="stage === 'topic'">
          <!-- 自由输入心事交流条 -->
          <form class="rpg-ask-bar" @submit.prevent="submitCustomQuestion">
            <input
              v-model="userQuestion"
              type="text"
              maxlength="40"
              placeholder="输入想问的心事（如：最近换工作好吗？）"
            />
            <button type="submit" :disabled="!userQuestion.trim()">呈上</button>
          </form>
          <div class="topic-grid">
            <button
              v-for="t in DIVINATION_TOPICS"
              :key="t.id"
              class="rpg-choice-btn compact-choice"
              @click="proceedToCast(t.id, userQuestion)"
            >
              <span class="choice-dot"><HudIcon :name="DIVINATION_TOPIC_ICON_MAP[t.id]" size="xs" /></span> 问{{ t.label }}
            </button>
            <button class="rpg-choice-btn subtle compact-choice" @click="openGreet">
              <span class="choice-dot">◇</span> 换种古法
            </button>
          </div>
        </template>

        <template v-else-if="stage === 'cast_liuyao'">
          <button class="rpg-choice-btn highlight" :disabled="coinSpinning" @click="throwOneYao">
            <span class="choice-dot"><HudIcon name="coin" size="xs" /></span> 亲手掷第 {{ Math.min(6, coinThrows.length + 1) }} 爻（{{ coinThrows.length }}/6）
          </button>
          <button class="rpg-choice-btn" :disabled="coinSpinning" @click="castLiuYaoRemaining">
            <span class="choice-dot">◆</span> 一气掷完剩余 {{ 6 - coinThrows.length }} 爻
          </button>
          <button class="rpg-choice-btn subtle" @click="openGreet">
            <span class="choice-dot">◇</span> 返回重选
          </button>
        </template>

        <template v-else-if="stage === 'cast_meihua'">
          <button v-if="userQuestion.trim()" class="rpg-choice-btn highlight" @click="castMeiHuaByText">
            <span class="choice-dot"><HudIcon name="brush" size="xs" /></span> 以所写心念「测字起卦」
          </button>
          <button class="rpg-choice-btn" :class="{ highlight: !userQuestion.trim() }" @click="castMeiHuaByTime">
            <span class="choice-dot"><HudIcon name="lotus" size="xs" /></span> 按当前「{{ currentShichen }}」直接起卦
          </button>
          <button class="rpg-choice-btn" @click="castMeiHuaRandom">
            <span class="choice-dot">◆</span> 随口报两数起卦
          </button>
          <button v-if="mhNum1 || mhNum2" class="rpg-choice-btn" @click="castMeiHuaCustom">
            <span class="choice-dot">◆</span> 按我填的两数起卦
          </button>
          <button class="rpg-choice-btn subtle" @click="openGreet">
            <span class="choice-dot">◇</span> 返回重选
          </button>
        </template>

        <template v-else-if="stage === 'cast_xlr'">
          <button v-if="userQuestion.trim()" class="rpg-choice-btn highlight" @click="castXiaoLiuRenByText">
            <span class="choice-dot"><HudIcon name="brush" size="xs" /></span> 依所写心念起课
          </button>
          <button class="rpg-choice-btn" :class="{ highlight: !userQuestion.trim() }" @click="castXiaoLiuRenNow">
            <span class="choice-dot"><HudIcon name="palm" size="xs" /></span> 按此时辰掐指一算
          </button>
          <button class="rpg-choice-btn" @click="castXiaoLiuRenRandom">
            <span class="choice-dot">◆</span> 随缘起一课
          </button>
          <button class="rpg-choice-btn subtle" @click="openGreet">
            <span class="choice-dot">◇</span> 返回重选
          </button>
        </template>

        <template v-else-if="stage === 'cast_cezi'">
          <div class="reading-btn-row">
            <button class="rpg-choice-btn highlight compact-choice" :disabled="!ceziChar.trim()" @click="runCeZi()">
              <span class="choice-dot"><HudIcon name="brush" size="xs" /></span> 请道长拆字断象
            </button>
            <button class="rpg-choice-btn subtle compact-choice" @click="openGreet">
              <span class="choice-dot">◇</span> 返回重选
            </button>
          </div>
        </template>

        <template v-else-if="stage === 'cast_bazi'">
          <div class="reading-btn-row">
            <button class="rpg-choice-btn highlight compact-choice" @click="runBaZi">
              <span class="choice-dot"><HudIcon name="scroll" size="xs" /></span> 请道长排盘批流年
            </button>
            <button class="rpg-choice-btn subtle compact-choice" @click="openGreet">
              <span class="choice-dot">◇</span> 返回重选
            </button>
          </div>
        </template>

        <template v-else-if="stage === 'reading' && result">
          <!-- 追问输入条（展开时可自由打字交流 + 快捷追问） -->
          <div v-if="showFollowUpInput" class="followup-box">
            <form class="rpg-ask-bar" @submit.prevent="askFollowUp()">
              <input
                v-model="followUpInput"
                type="text"
                maxlength="40"
                placeholder="向道长追问（如：何时应期？该主动吗？）"
              />
              <button type="submit" :disabled="!followUpInput.trim()">追问</button>
            </form>
            <div class="quick-followups">
              <button
                v-for="qf in QUICK_FOLLOWUPS"
                :key="qf"
                class="qf-chip"
                @click="askFollowUp(qf)"
              >
                {{ qf }}
              </button>
            </div>
          </div>

          <div class="reading-btn-row">
            <button
              v-if="readingStep < 2"
              class="rpg-choice-btn highlight compact-choice"
              @click="isTyping ? finishTypingOnly() : finishTypingOrAdvance()"
            >
              <span class="choice-dot"><HudIcon name="chevron-right" size="xs" /></span> {{ isTyping ? '听完这句' : '继续听解' }}
            </button>
            <button
              class="rpg-choice-btn compact-choice"
              :class="{ highlight: readingStep >= 2 && !showFollowUpInput }"
              @click="toggleFollowUpPanel"
            >
              <span class="choice-dot"><HudIcon name="chat" size="xs" /></span> {{ showFollowUpInput ? '收起追问' : '向道长追问' }}
            </button>
            <button class="rpg-choice-btn compact-choice" @click="openGreet">
              <span class="choice-dot">◆</span> 再算一卦
            </button>
            <button class="rpg-choice-btn subtle compact-choice" @click="sayFarewell">
              <span class="choice-dot">◇</span> 告辞
            </button>
          </div>
        </template>

        <template v-else-if="stage === 'history'">
          <button class="rpg-choice-btn" @click="openGreet">
            <span class="choice-dot">◆</span> 返回与道长对话
          </button>
          <button class="rpg-choice-btn subtle" @click="sayFarewell">
            <span class="choice-dot">◇</span> 告辞离开
          </button>
        </template>
      </div>
    </div>

    <!-- 底部经典 RPG 水墨对话框 -->
    <div class="rpg-dialog-box" @click="finishTypingOrAdvance">
      <div class="rpg-speaker-plate">
        <span class="speaker-seal">易</span>
        <span class="speaker-name">青云道长</span>
        <span class="speaker-role">卜算术士</span>
      </div>
      <div class="rpg-dialog-text">
        {{ shownText }}<span v-if="isTyping" class="typing-caret">▍</span>
      </div>
      <div v-if="stage === 'reading' && readingStep < 2 && !isTyping" class="rpg-next-hint">
        点击对话框或按空格继续 ▼
      </div>
    </div>
  </div>
</template>

<style src="./divination/divination-modal.css"></style>
