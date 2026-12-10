<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { DamingLakeGame, DaoistAudioMode, DaoistVoiceClipId } from '@daminghu/engine-core';
import {
  DIVINATION_TOPICS,
  SHICHEN_OPTIONS,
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
  type FiveElement,
} from '@daminghu/shared';
import { useGameStore } from '../stores/gameStore';
import { DIVINATION_TOPIC_ICON_MAP, type HudIconName } from '../utils/hudIcons';
import HudIcon from './HudIcon.vue';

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
const CEZI_SAMPLES = ['安', '顺', '明', '财', '缘', '成'];

// 四柱八字输入（纯本地排盘）
const baziYear = ref(1998);
const baziMonth = ref(6);
const baziDay = ref(15);
const baziShichen = ref(7); // 午时
const baziGender = ref<'male' | 'female'>('male');
const FIVE_ELEMENTS: FiveElement[] = ['金', '木', '水', '火', '土'];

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
  if (!store.divinationOpen || e.isComposing) return;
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

function fortuneClass(fortune: DivinationResult['fortune']): string {
  if (fortune === '上上签' || fortune === '上吉') return 'seal-best';
  if (fortune === '中吉') return 'seal-good';
  if (fortune === '中平') return 'seal-mid';
  return 'seal-turn';
}

function formatTime(ts: number): string {
  if (!Number.isFinite(ts)) return '--/-- --:--';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '--/-- --:--';
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
</script>

<template>
  <div v-if="store.divinationOpen" class="rpg-dialogue-layer" role="dialog" aria-modal="true">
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
      <!-- 浮空卡片 1：铜钱六爻实时排盘 -->
      <div v-if="stage === 'cast_liuyao'" class="rpg-float-card">
        <div class="ritual-title">铜钱六爻 · 逐爻成卦</div>
        <div class="ritual-coins">
          <div
            v-for="(c, i) in (coinThrows[coinThrows.length - 1]?.coins ?? [1, 0, 1])"
            :key="i"
            class="coin-disc"
            :class="{ spinning: coinSpinning, yang: c === 1 }"
          >
            {{ c === 1 ? '背' : '字' }}
          </div>
        </div>
        <div class="yao-stack">
          <div
            v-for="idx in [5, 4, 3, 2, 1, 0]"
            :key="idx"
            class="yao-row"
            :class="{ moving: coinThrows[idx]?.isMoving }"
          >
            <span class="yao-name">{{ YAO_NAMES[idx] }}</span>
            <span class="yao-bar">
              <template v-if="coinThrows[idx]">
                <span v-if="coinThrows[idx].isYang" class="bar-yang" />
                <span v-else class="bar-yin"><i /><i /></span>
              </template>
              <span v-else class="bar-empty" />
            </span>
            <span class="yao-tag">
              {{ coinThrows[idx] ? `${coinThrows[idx].label}${coinThrows[idx].isMoving ? '·动' : ''}` : '—' }}
            </span>
          </div>
        </div>
      </div>

      <!-- 浮空卡片 2：梅花易数报数 -->
      <div v-if="stage === 'cast_meihua'" class="rpg-float-card compact">
        <div class="ritual-title ico-inline"><HudIcon name="lotus" size="xs" /> 梅花报数（选填）</div>
        <div class="mh-inputs">
          <input v-model="mhNum1" type="number" min="1" max="9999" placeholder="数一（如 18）" />
          <input v-model="mhNum2" type="number" min="1" max="9999" placeholder="数二（如 36）" />
        </div>
      </div>

      <!-- 浮空卡片 2B：随心测字米字格 -->
      <div v-if="stage === 'cast_cezi'" class="rpg-float-card">
        <div class="ritual-title ico-inline"><HudIcon name="brush" size="xs" /> 随心写一字 · 观形断象</div>
        <form class="cezi-form" @submit.prevent="runCeZi()">
          <input
            v-model="ceziChar"
            class="cezi-box-input"
            type="text"
            maxlength="2"
            placeholder="字"
          />
          <div class="cezi-side">
            <div class="cezi-samples">
              <button
                v-for="ch in CEZI_SAMPLES"
                :key="ch"
                type="button"
                class="qf-chip"
                @click="runCeZi(ch)"
              >
                {{ ch }}
              </button>
            </div>
            <div class="cezi-topic-mini">
              <button
                v-for="t in DIVINATION_TOPICS"
                :key="t.id"
                type="button"
                class="mini-pill"
                :class="{ active: topic === t.id }"
                @click="topic = t.id"
              >
                {{ t.label }}
              </button>
            </div>
          </div>
        </form>
      </div>

      <!-- 浮空卡片 2C：四柱八字生辰排盘 -->
      <div v-if="stage === 'cast_bazi'" class="rpg-float-card bazi-card">
        <div class="ritual-title ico-inline"><HudIcon name="scroll" size="xs" /> 四柱八字 · 纯本地干支排盘</div>
        <div class="bazi-grid">
          <label>
            <span>公历年</span>
            <input v-model.number="baziYear" type="number" min="1920" max="2030" />
          </label>
          <label>
            <span>月</span>
            <input v-model.number="baziMonth" type="number" min="1" max="12" />
          </label>
          <label>
            <span>日</span>
            <input v-model.number="baziDay" type="number" min="1" max="31" />
          </label>
        </div>
        <div class="bazi-row2">
          <select v-model.number="baziShichen" class="bazi-select">
            <option v-for="s in SHICHEN_OPTIONS" :key="s.index" :value="s.index">
              {{ s.label }}
            </option>
          </select>
          <div class="bazi-gender">
            <button type="button" :class="{ active: baziGender === 'male' }" @click="baziGender = 'male'">
              乾造·男
            </button>
            <button type="button" :class="{ active: baziGender === 'female' }" @click="baziGender = 'female'">
              坤造·女
            </button>
          </div>
        </div>
        <div class="bazi-privacy ico-inline"><HudIcon name="lock" size="xs" /> 仅在本地排盘计算，绝不上传任何信息</div>
      </div>

      <!-- 浮空玉简 3：玄墨鎏金古风玉简（支持一键收合为签条，彻底告别网页白底卡片） -->
      <template v-if="stage === 'reading' && result">
        <!-- 收合态：一枚精致鎏金签条，点击即展卷 -->
        <button v-if="scrollCollapsed" class="jade-tally-btn" @click="toggleJadeScroll">
          <span class="tally-seal">{{ result.fortune.slice(0, 2) }}</span>
          <span class="tally-title">{{ result.title }}</span>
          <span class="tally-act">展卷 ▾</span>
        </button>

        <!-- 展开态：玄墨鎏金古籍玉简 -->
        <div v-else class="jade-scroll">
          <div class="jade-scroll-rod" />
          <div class="jade-scroll-body">
            <div class="jade-head">
              <div class="jade-head-left">
                <div class="jade-meta">{{ result.methodLabel }} · {{ result.topicLabel }}</div>
                <div class="jade-title">{{ result.title }}</div>
                <div class="jade-sub">{{ result.subtitle }}</div>
              </div>
              <div class="jade-head-right">
                <span class="jade-stamp" :class="fortuneClass(result.fortune)">{{ result.fortune }}</span>
                <button class="jade-fold-btn" @click="toggleJadeScroll">收卷 ▴</button>
              </div>
            </div>

            <div v-if="result.question" class="jade-question">「{{ result.question }}」</div>

            <!-- 六爻/梅花卦画（玄墨鎏金爻线） -->
            <div v-if="result.primaryBits" class="jade-hex-row">
              <div class="hex-mini">
                <div class="hex-mini-label">本 · {{ result.primaryName }}</div>
                <div class="hex-lines">
                  <div
                    v-for="idx in [5, 4, 3, 2, 1, 0]"
                    :key="idx"
                    class="hex-line"
                    :class="{ moving: result.movingLines?.includes(idx + 1) }"
                  >
                    <span v-if="result.primaryBits[idx] === 1" class="bar-yang" />
                    <span v-else class="bar-yin"><i /><i /></span>
                    <span class="hex-mark">
                      {{ result.movingLines?.includes(idx + 1) ? (result.primaryBits[idx] === 1 ? '○' : '×') : '' }}
                    </span>
                  </div>
                </div>
              </div>

              <div v-if="result.mutualName" class="hex-mid">
                <span>互卦</span>
                <strong>{{ result.mutualName }}</strong>
              </div>

              <div v-if="result.changedBits && result.changedName" class="hex-mini">
                <div class="hex-mini-label">变 · {{ result.changedName }}</div>
                <div class="hex-lines">
                  <div v-for="idx in [5, 4, 3, 2, 1, 0]" :key="idx" class="hex-line">
                    <span v-if="result.changedBits[idx] === 1" class="bar-yang" />
                    <span v-else class="bar-yin"><i /><i /></span>
                    <span class="hex-mark" />
                  </div>
                </div>
              </div>
            </div>

            <!-- 小六壬三传（古风金线串联） -->
            <div v-else-if="result.palacePath" class="jade-xlr-row">
              <template v-for="(p, idx) in result.palacePath" :key="idx">
                <span class="xlr-node" :class="{ final: idx === 2 }">
                  <em>{{ ['初', '中', '末'][idx] }}</em>{{ p }}
                </span>
                <span v-if="idx < 2" class="xlr-link">─</span>
              </template>
            </div>

            <!-- 随心测字：玄墨金线米字格 -->
            <div v-else-if="result.ceziInfo" class="jade-cezi-row">
              <div class="jade-cezi-glyph">{{ result.ceziInfo.char }}</div>
              <div class="jade-cezi-text">
                <div>{{ result.ceziInfo.radicalNote }}</div>
                <div class="jade-cezi-sub">
                  五行属{{ result.ceziInfo.element }} · 象合「{{ result.ceziInfo.relatedHexagram }}」
                </div>
              </div>
            </div>

            <!-- 四柱八字：传统竖排古籍命盘（无白底方格！） -->
            <div v-else-if="result.baziInfo" class="jade-bazi-box">
              <div class="jade-pillars">
                <div class="jade-pillar">
                  <span class="p-label">年</span>
                  <strong class="p-vert">{{ result.baziInfo.yearPillar }}</strong>
                </div>
                <div class="jade-pillar">
                  <span class="p-label">月</span>
                  <strong class="p-vert">{{ result.baziInfo.monthPillar }}</strong>
                </div>
                <div class="jade-pillar is-day">
                  <span class="p-label">日主</span>
                  <strong class="p-vert">{{ result.baziInfo.dayPillar }}</strong>
                </div>
                <div class="jade-pillar">
                  <span class="p-label">时</span>
                  <strong class="p-vert">{{ result.baziInfo.hourPillar }}</strong>
                </div>
              </div>
              <div class="jade-wuxing-line">
                {{ FIVE_ELEMENTS.map((el) => `${el}${result?.baziInfo?.elementCounts?.[el] ?? 0}`).join(' · ') }}
                <span class="wx-sep">｜</span>
                身{{ result.baziInfo.strength }}
              </div>
            </div>

            <!-- 极简古籍注疏（取代红绿蓝网页小标签） -->
            <div class="jade-footnote">
              <span><em>宜</em> {{ result.yi.join('、') }}</span>
              <span><em>忌</em> {{ result.ji.join('、') }}</span>
              <span><em>吉方</em> {{ result.luckyDirection }}（喜{{ result.luckyElement }}）</span>
            </div>
          </div>
          <div class="jade-scroll-rod" />
        </div>
      </template>

      <!-- 浮空卡片 4：旧卦录（同样采用玄墨鎏金风格） -->
      <div v-if="stage === 'history'" class="jade-scroll history-scroll">
        <div class="jade-scroll-rod" />
        <div class="jade-scroll-body">
          <div class="jade-meta ico-inline"><HudIcon name="scroll" size="xs" /> 近日卦录（点选重温）</div>
          <div class="history-items">
            <button
              v-for="item in store.divinationHistory"
              :key="item.id"
              class="history-row"
              @click="reviewHistory(item)"
            >
              <span>[{{ item.methodLabel }}] <strong>{{ item.title }}</strong></span>
              <span class="history-right">{{ item.fortune }} · {{ formatTime(item.timestamp) }}</span>
            </button>
          </div>
        </div>
        <div class="jade-scroll-rod" />
      </div>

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

<style scoped>
.rpg-dialogue-layer {
  position: fixed;
  inset: 0;
  z-index: 65;
  pointer-events: none;
  font-family: 'WK', 'Kaiti SC', 'PingFang SC', serif;
  background: linear-gradient(
    to bottom,
    rgba(8, 12, 18, 0.38) 0%,
    rgba(8, 12, 18, 0) 16%,
    rgba(8, 12, 18, 0) 64%,
    rgba(8, 12, 18, 0.72) 100%
  );
}

.rpg-top-bar {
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

.rpg-top-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.rpg-scene-tag {
  display: inline-flex;
  align-items: center;
  min-height: 34px;
  padding: 5px 12px;
  border-radius: 8px;
  background: #172334;
  border: 2px solid #090d16;
  color: #fde68a;
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.04em;
  white-space: nowrap;
  box-shadow:
    inset 0 2px 0 rgba(253, 230, 138, 0.3),
    inset 0 -3px 0 #0d1522,
    0 3px 0 #090d16;
}

.rpg-voice-btn,
.rpg-leave-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 34px;
  padding: 5px 12px;
  border-radius: 8px;
  background: #1c2c42;
  border: 2px solid #090d16;
  color: #fef3c7;
  font-size: 12px;
  font-weight: 800;
  font-family: inherit;
  white-space: nowrap;
  cursor: pointer;
  box-shadow:
    inset 0 2px 0 rgba(253, 230, 138, 0.28),
    inset 0 -3px 0 #0e1726,
    0 3px 0 #090d16;
  transition: transform 0.12s ease, box-shadow 0.12s ease, background 0.12s ease;
}

.rpg-voice-btn:hover,
.rpg-leave-btn:hover {
  transform: translateY(-1px);
  box-shadow:
    inset 0 2px 0 rgba(253, 230, 138, 0.36),
    inset 0 -3px 0 #0e1726,
    0 4px 0 #090d16;
}

.rpg-voice-btn:active,
.rpg-leave-btn:active {
  transform: translateY(2px);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.14), 0 1px 0 #090d16;
}

.rpg-voice-btn.muted {
  background: #1f2937;
  color: rgba(248, 250, 252, 0.68);
  box-shadow:
    inset 0 2px 0 rgba(255, 255, 255, 0.12),
    inset 0 -3px 0 #111827,
    0 3px 0 #090d16;
}

.rpg-leave-btn {
  background: #b91c1c;
  color: #fffdf7;
  box-shadow:
    inset 0 2px 0 #f87171,
    inset 0 -3px 0 #7f1d1d,
    0 3px 0 #090d16;
}

.rpg-leave-btn:hover {
  background: #dc2626;
}

/* 右侧统一交互轨：卡片在上、选项在下，永远留出左侧 3D 道长与底部对话框 */
.rpg-right-rail {
  position: absolute;
  top: 54px;
  right: max(18px, env(safe-area-inset-right));
  bottom: 148px;
  width: min(370px, 46vw);
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  align-items: flex-end;
  gap: 8px;
  overflow-y: auto;
  touch-action: pan-y;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  pointer-events: none;
}

.rpg-right-rail > :first-child {
  margin-top: auto;
}

.rpg-right-rail::-webkit-scrollbar {
  display: none;
}

.rpg-float-card {
  width: 100%;
  max-width: 310px;
  padding: 11px 13px;
  border-radius: 10px;
  background-color: #162233;
  background-image:
    linear-gradient(rgba(253, 230, 138, 0.045) 1px, transparent 1px),
    linear-gradient(90deg, rgba(253, 230, 138, 0.045) 1px, transparent 1px);
  background-size: 16px 16px;
  border: 2.5px solid #090d16;
  color: #fef3c7;
  box-shadow:
    inset 0 3px 0 rgba(253, 230, 138, 0.32),
    inset 0 -4px 0 #0c1420,
    0 5px 0 #090d16;
  pointer-events: auto;
}

.ritual-title {
  font-size: 12.5px;
  font-weight: 700;
  color: #fde68a;
  margin-bottom: 7px;
  text-align: center;
}

.ritual-coins {
  display: flex;
  justify-content: center;
  gap: 10px;
  margin-bottom: 8px;
}

.coin-disc {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: radial-gradient(circle at 32% 30%, #fde68a, #d97706 78%);
  border: 2px solid #92400e;
  color: #451a03;
  font-weight: 700;
  font-size: 14px;
  display: grid;
  place-items: center;
  box-shadow: 0 4px 10px rgba(217, 119, 6, 0.42);
  transition: transform 0.22s ease;
}

.coin-disc.spinning {
  transform: rotateY(540deg) scale(1.1);
}

.yao-stack {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.yao-row {
  display: grid;
  grid-template-columns: 32px 1fr 46px;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: rgba(254, 243, 199, 0.82);
}

.yao-row.moving {
  color: #fca5a5;
  font-weight: 700;
}

.bar-yang {
  display: block;
  width: 100%;
  height: 6px;
  border-radius: 3px;
  background: #fde68a;
}

.bar-yang.dark {
  background: #1f2937;
}

.yao-row.moving .bar-yang,
.hex-line.moving .bar-yang {
  background: #ef4444;
}

.bar-yin {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 9px;
  width: 100%;
}

.bar-yin i {
  display: block;
  height: 6px;
  border-radius: 3px;
  background: #fde68a;
}

.bar-yin.dark i {
  background: #1f2937;
}

.yao-row.moving .bar-yin i,
.hex-line.moving .bar-yin i {
  background: #ef4444;
}

.bar-empty {
  display: block;
  width: 100%;
  height: 6px;
  border-radius: 3px;
  border: 1px dashed rgba(253, 230, 138, 0.35);
}

.mh-inputs {
  display: flex;
  gap: 8px;
}

.mh-inputs input {
  width: 50%;
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid rgba(245, 208, 118, 0.5);
  background: rgba(255, 251, 235, 0.94);
  color: #1f2937;
  font-size: 12.5px;
}

/* 玄墨鎏金签条（收合态） */
.jade-tally-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 13px 6px 8px;
  border-radius: 999px;
  background: linear-gradient(135deg, rgba(14, 21, 32, 0.88), rgba(26, 39, 56, 0.88));
  border: 1.5px solid rgba(233, 196, 106, 0.72);
  color: #fef3c7;
  font-family: inherit;
  font-size: 13px;
  cursor: pointer;
  backdrop-filter: blur(10px);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.45);
  pointer-events: auto;
}

.tally-seal {
  padding: 1px 6px;
  border-radius: 999px;
  background: #b91c1c;
  color: #fef9ef;
  font-size: 11px;
  font-weight: 700;
}

.tally-title {
  font-weight: 700;
  color: #fde68a;
}

.tally-act {
  font-size: 11px;
  color: rgba(254, 243, 199, 0.72);
}

/* 玄墨鎏金古风玉简（展开态，与 3D 夜景和底部对话框浑然一体） */
.jade-scroll {
  width: 100%;
  max-width: 344px;
  display: flex;
  flex-direction: column;
  pointer-events: auto;
  filter: drop-shadow(0 12px 28px rgba(0, 0, 0, 0.55));
}

.jade-scroll-rod {
  height: 5px;
  border-radius: 999px;
  background: linear-gradient(
    90deg,
    #5c3a1e 0%,
    #d4a853 16%,
    #f6d98e 50%,
    #d4a853 84%,
    #5c3a1e 100%
  );
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
}

.jade-scroll-body {
  margin: 0 6px;
  padding: 10px 13px;
  background-color: #152132;
  background-image:
    linear-gradient(rgba(253, 230, 138, 0.04) 1px, transparent 1px),
    linear-gradient(90deg, rgba(253, 230, 138, 0.04) 1px, transparent 1px);
  background-size: 16px 16px;
  border-left: 2px solid #090d16;
  border-right: 2px solid #090d16;
  box-shadow:
    inset 2px 0 0 rgba(233, 196, 106, 0.32),
    inset -2px 0 0 rgba(233, 196, 106, 0.32),
    0 4px 0 #090d16;
  color: #f8f0dc;
}

.jade-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid rgba(233, 196, 106, 0.22);
}

.jade-head-left {
  min-width: 0;
}

.jade-meta {
  font-size: 10.5px;
  color: rgba(233, 196, 106, 0.85);
  letter-spacing: 0.08em;
}

.jade-title {
  font-size: 16.5px;
  font-weight: 700;
  color: #fde68a;
  margin-top: 2px;
  letter-spacing: 0.04em;
}

.jade-sub {
  font-size: 11px;
  color: rgba(248, 240, 220, 0.68);
  margin-top: 1px;
}

.jade-head-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  flex: 0 0 auto;
}

.jade-stamp {
  padding: 1px 7px;
  border-radius: 4px;
  border: 1.5px solid currentColor;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  transform: rotate(-3deg);
}

.seal-best {
  color: #f87171;
  background: rgba(185, 28, 28, 0.22);
}
.seal-good {
  color: #fbbf24;
  background: rgba(180, 83, 9, 0.2);
}
.seal-mid {
  color: #93c5fd;
  background: rgba(30, 64, 175, 0.2);
}
.seal-turn {
  color: #cbd5e1;
  background: rgba(71, 85, 105, 0.24);
}

.jade-fold-btn {
  min-height: 30px;
  padding: 5px 10px;
  border: 1px solid rgba(233, 196, 106, 0.28);
  border-radius: 6px;
  background: rgba(254, 243, 199, 0.06);
  color: rgba(254, 243, 199, 0.78);
  font-size: 11.5px;
  font-family: inherit;
  cursor: pointer;
}

.jade-fold-btn:hover {
  color: #fde68a;
}

.jade-question {
  margin-top: 5px;
  font-size: 11.5px;
  color: rgba(254, 243, 199, 0.78);
  font-style: italic;
}

.jade-hex-row {
  display: flex;
  align-items: center;
  justify-content: space-around;
  gap: 8px;
  margin: 8px 0;
  padding: 7px 6px;
  border-top: 1px dashed rgba(233, 196, 106, 0.22);
  border-bottom: 1px dashed rgba(233, 196, 106, 0.22);
}

.hex-mini {
  width: 96px;
}

.hex-mini-label {
  text-align: center;
  font-size: 10.5px;
  font-weight: 700;
  color: #fde68a;
  margin-bottom: 4px;
}

.hex-lines {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.hex-line {
  display: grid;
  grid-template-columns: 1fr 11px;
  align-items: center;
  gap: 3px;
}

.hex-mark {
  font-size: 10px;
  color: #f87171;
  font-weight: 700;
}

.hex-mid {
  display: flex;
  flex-direction: column;
  align-items: center;
  font-size: 10px;
  color: rgba(233, 196, 106, 0.75);
}

.hex-mid strong {
  font-size: 12px;
  color: #fef3c7;
}

/* 小六壬古风金线串联 */
.jade-xlr-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 9px 0;
  padding: 6px 0;
  border-top: 1px dashed rgba(233, 196, 106, 0.22);
  border-bottom: 1px dashed rgba(233, 196, 106, 0.22);
}

.xlr-node {
  font-size: 13.5px;
  color: rgba(254, 243, 199, 0.82);
}

.xlr-node em {
  font-style: normal;
  font-size: 10.5px;
  color: rgba(233, 196, 106, 0.72);
  margin-right: 3px;
}

.xlr-node.final {
  color: #fde68a;
  font-weight: 700;
  border-bottom: 1.5px solid #ef4444;
  padding-bottom: 1px;
}

.xlr-link {
  color: rgba(233, 196, 106, 0.45);
}

/* 随心测字：玄墨金线米字格 */
.jade-cezi-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 8px 0;
  padding: 6px 0;
  border-top: 1px dashed rgba(233, 196, 106, 0.22);
  border-bottom: 1px dashed rgba(233, 196, 106, 0.22);
}

.jade-cezi-glyph {
  width: 50px;
  height: 50px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  font-size: 29px;
  font-weight: 700;
  color: #fde68a;
  border: 1.5px solid rgba(233, 196, 106, 0.7);
  background:
    linear-gradient(to right, transparent 49%, rgba(233, 196, 106, 0.2) 50%, transparent 51%),
    linear-gradient(to bottom, transparent 49%, rgba(233, 196, 106, 0.2) 50%, transparent 51%),
    rgba(255, 248, 220, 0.04);
}

.jade-cezi-text {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  line-height: 1.5;
  color: #f8f0dc;
}

.jade-cezi-sub {
  margin-top: 2px;
  font-size: 11px;
  color: rgba(233, 196, 106, 0.85);
}

/* 四柱八字：传统竖排古籍命盘（细金竖线分隔，零网页方格） */
.jade-bazi-box {
  margin: 8px 0 6px;
  padding: 7px 0 6px;
  border-top: 1px dashed rgba(233, 196, 106, 0.24);
  border-bottom: 1px dashed rgba(233, 196, 106, 0.24);
}

.jade-pillars {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  align-items: center;
}

.jade-pillar {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  border-right: 1px solid rgba(233, 196, 106, 0.22);
  padding: 2px 4px;
}

.jade-pillar:last-child {
  border-right: none;
}

.p-label {
  font-size: 10px;
  color: rgba(233, 196, 106, 0.72);
  letter-spacing: 0.08em;
}

.p-vert {
  writing-mode: vertical-rl;
  text-orientation: upright;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: 0.14em;
  color: #fef3c7;
  line-height: 1.1;
}

.jade-pillar.is-day .p-label {
  color: #fca5a5;
  font-weight: 700;
}

.jade-pillar.is-day .p-vert {
  color: #fde68a;
  text-shadow: 0 0 10px rgba(239, 68, 68, 0.55);
}

.jade-wuxing-line {
  margin-top: 6px;
  text-align: center;
  font-size: 11px;
  color: rgba(254, 243, 199, 0.76);
  letter-spacing: 0.04em;
}

.wx-sep {
  color: rgba(233, 196, 106, 0.45);
  margin: 0 3px;
}

/* 极简古籍注疏（无红绿蓝网页圆角小标签） */
.jade-footnote {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin-top: 6px;
  font-size: 11px;
  line-height: 1.45;
  color: rgba(248, 240, 220, 0.84);
}

.jade-footnote em {
  font-style: normal;
  color: #e9c46a;
  font-weight: 700;
  margin-right: 2px;
}

.history-scroll {
  max-height: 36vh;
}

.history-scroll .jade-scroll-body {
  max-height: 33vh;
  overflow-y: auto;
}

.history-items {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 6px;
}

.history-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid rgba(233, 196, 106, 0.25);
  background: rgba(255, 248, 220, 0.05);
  color: #fef3c7;
  font-size: 11.5px;
  font-family: inherit;
  cursor: pointer;
  text-align: left;
}

.history-row:hover {
  background: rgba(233, 196, 106, 0.14);
}

.history-right {
  font-size: 10.5px;
  color: rgba(233, 196, 106, 0.8);
  flex: 0 0 auto;
}

/* RPG 对话选项与自由输入条 */
.rpg-choices {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  pointer-events: auto;
}

.rpg-ask-bar {
  width: 100%;
  display: flex;
  gap: 6px;
  padding: 5px;
  border-radius: 9px;
  background: #162233;
  border: 2px solid #090d16;
  box-shadow:
    inset 0 2px 0 rgba(253, 230, 138, 0.24),
    inset 0 -3px 0 #0c1420,
    0 3px 0 #090d16;
}

.rpg-ask-bar input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: #fef9ef;
  font-size: 13px;
  padding: 4px 10px;
  font-family: inherit;
}

.rpg-ask-bar input::placeholder {
  color: rgba(254, 243, 199, 0.55);
}

.rpg-ask-bar button {
  flex: 0 0 auto;
  padding: 5px 12px;
  border-radius: 7px;
  border: 2px solid #090d16;
  background: #c0392b;
  color: #fef9ef;
  font-size: 12.5px;
  font-weight: 800;
  font-family: inherit;
  cursor: pointer;
  box-shadow:
    inset 0 2px 0 #f87171,
    inset 0 -2px 0 #8a2016,
    0 2px 0 #090d16;
}

.rpg-ask-bar button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.topic-grid,
.greet-grid,
.reading-btn-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
  width: 100%;
}

/* 随心测字卡片与米字格 */
.cezi-form {
  display: flex;
  align-items: center;
  gap: 10px;
}

.cezi-box-input {
  width: 64px;
  height: 64px;
  flex: 0 0 auto;
  text-align: center;
  font-size: 34px;
  font-weight: 700;
  font-family: inherit;
  color: #1f2937;
  background:
    linear-gradient(to right, transparent 49%, rgba(185, 28, 28, 0.22) 50%, transparent 51%),
    linear-gradient(to bottom, transparent 49%, rgba(185, 28, 28, 0.22) 50%, transparent 51%),
    #fbf4e4;
  border: 2px solid #b91c1c;
  border-radius: 8px;
  outline: none;
}

.cezi-side {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cezi-samples,
.cezi-topic-mini {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.mini-pill {
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  background: rgba(255, 255, 255, 0.08);
  color: rgba(254, 243, 199, 0.8);
  font-size: 10.5px;
  font-family: inherit;
  cursor: pointer;
}

.mini-pill.active {
  background: #b91c1c;
  border-color: #fde68a;
  color: #fff;
}

.scroll-cezi-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 8px 0;
  padding: 7px 9px;
  border-radius: 8px;
  background: rgba(140, 90, 43, 0.09);
}

.cezi-stamp-grid {
  width: 52px;
  height: 52px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  font-size: 30px;
  font-weight: 700;
  color: #7f1d1d;
  border: 1.5px solid #b91c1c;
  border-radius: 6px;
  background:
    linear-gradient(to right, transparent 49%, rgba(185, 28, 28, 0.18) 50%, transparent 51%),
    linear-gradient(to bottom, transparent 49%, rgba(185, 28, 28, 0.18) 50%, transparent 51%),
    #fffdf7;
}

.cezi-detail {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  line-height: 1.45;
  color: #3b2b1e;
}

.cezi-meta {
  margin-top: 3px;
  font-size: 11px;
  color: #7c4a1e;
}

/* 四柱八字卡片与命盘挂轴 */
.bazi-card {
  max-width: 330px;
}

.bazi-grid {
  display: grid;
  grid-template-columns: 1.4fr 1fr 1fr;
  gap: 6px;
  margin-bottom: 7px;
}

.bazi-grid label {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 10.5px;
  color: rgba(254, 243, 199, 0.8);
}

.bazi-grid input,
.bazi-select {
  width: 100%;
  padding: 5px 7px;
  border-radius: 7px;
  border: 1px solid rgba(245, 208, 118, 0.48);
  background: rgba(255, 251, 235, 0.94);
  color: #1f2937;
  font-size: 12.5px;
  font-family: inherit;
}

.bazi-row2 {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 6px;
  align-items: center;
}

.bazi-gender {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
}

.bazi-gender button {
  padding: 5px 4px;
  border-radius: 7px;
  border: 1px solid rgba(245, 208, 118, 0.45);
  background: rgba(255, 255, 255, 0.08);
  color: #fef3c7;
  font-size: 11px;
  font-family: inherit;
  cursor: pointer;
}

.bazi-gender button.active {
  background: #b91c1c;
  border-color: #fde68a;
  font-weight: 700;
}

.bazi-privacy {
  margin-top: 6px;
  font-size: 10.5px;
  color: rgba(254, 243, 199, 0.65);
  text-align: center;
}

.scroll-bazi-box {
  margin: 8px 0;
  padding: 7px 8px;
  border-radius: 8px;
  background: rgba(140, 90, 43, 0.09);
}

.bazi-pillars {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  margin-bottom: 6px;
}

.pillar-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 4px 2px;
  border-radius: 6px;
  background: rgba(255, 253, 247, 0.85);
  border: 1px solid rgba(140, 90, 43, 0.28);
}

.pillar-col span {
  font-size: 10px;
  color: #7c4a1e;
}

.pillar-col strong {
  font-size: 16px;
  color: #1f2937;
  letter-spacing: 0.06em;
}

.pillar-col.day-master {
  border-color: #b91c1c;
  background: rgba(185, 28, 28, 0.08);
}

.pillar-col.day-master strong {
  color: #b91c1c;
}

.bazi-elements {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px;
}

.el-chip {
  padding: 1px 6px;
  border-radius: 5px;
  background: rgba(36, 59, 85, 0.1);
  color: #1e3a5f;
  font-size: 10.5px;
  font-weight: 700;
}

.el-chip.strength {
  background: rgba(180, 83, 9, 0.14);
  color: #92400e;
}

.followup-box {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.quick-followups {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 5px;
}

.qf-chip {
  padding: 4px 9px;
  border-radius: 7px;
  background: #1b2a40;
  border: 2px solid #090d16;
  color: #fde68a;
  font-size: 11.5px;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
  box-shadow:
    inset 0 2px 0 rgba(253, 230, 138, 0.24),
    0 2px 0 #090d16;
}

.rpg-choice-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 8px 14px;
  border-radius: 8px;
  background: #1b2a40;
  border: 2px solid #090d16;
  color: #fef9ef;
  font-size: 13.5px;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
  box-shadow:
    inset 0 2px 0 rgba(253, 230, 138, 0.3),
    inset 0 -3px 0 #0f1826,
    0 3px 0 #090d16;
  transition: transform 0.12s ease, background 0.12s ease, box-shadow 0.12s ease;
}

.rpg-choice-btn.compact-choice {
  padding: 6px 12px;
  font-size: 12.5px;
}

.rpg-choice-btn:hover:not(:disabled) {
  transform: translateY(-2px);
  background: #243b55;
  box-shadow:
    inset 0 2px 0 rgba(253, 230, 138, 0.42),
    inset 0 -3px 0 #132133,
    0 5px 0 #090d16;
}

.rpg-choice-btn:active:not(:disabled) {
  transform: translateY(2px);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.15), 0 1px 0 #090d16;
}

.rpg-choice-btn.highlight {
  background: #c0392b;
  border-color: #090d16;
  font-weight: 800;
  box-shadow:
    inset 0 3px 0 #f87171,
    inset 0 -3px 0 #8a2016,
    0 3px 0 #090d16;
}

.rpg-choice-btn.highlight:hover:not(:disabled) {
  background: #d64032;
}

.rpg-choice-btn.subtle {
  background: #182231;
  color: rgba(248, 250, 252, 0.88);
  font-size: 12.5px;
  box-shadow:
    inset 0 2px 0 rgba(255, 255, 255, 0.14),
    inset 0 -3px 0 #0d141f,
    0 3px 0 #090d16;
}

.rpg-choice-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.choice-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #fde68a;
  font-size: 11.5px;
}

/* 底部经典 RPG 体素水墨对话框 */
.rpg-dialog-box {
  position: absolute;
  left: 50%;
  bottom: max(14px, env(safe-area-inset-bottom));
  transform: translateX(-50%);
  width: min(860px, calc(100vw - 28px - env(safe-area-inset-left) - env(safe-area-inset-right)));
  min-height: 108px;
  padding: 22px 24px 16px;
  border-radius: 10px;
  background-color: #141f2e;
  background-image:
    linear-gradient(rgba(253, 230, 138, 0.04) 1px, transparent 1px),
    linear-gradient(90deg, rgba(253, 230, 138, 0.04) 1px, transparent 1px);
  background-size: 16px 16px;
  border: 2.5px solid #090d16;
  box-shadow:
    inset 0 3px 0 rgba(253, 230, 138, 0.34),
    inset 0 -5px 0 #0b121c,
    0 5px 0 #090d16;
  color: #faf5e8;
  cursor: pointer;
  pointer-events: auto;
}

.rpg-speaker-plate {
  position: absolute;
  top: -17px;
  left: 16px;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 3px 12px 3px 6px;
  border-radius: 7px;
  background: #243b55;
  border: 2px solid #090d16;
  box-shadow:
    inset 0 2px 0 rgba(253, 230, 138, 0.45),
    inset 0 -2px 0 #142436,
    0 3px 0 #090d16;
}

.speaker-seal {
  width: 21px;
  height: 21px;
  border-radius: 5px;
  background: #c0392b;
  border: 1.5px solid #090d16;
  color: #fef9ef;
  font-size: 11.5px;
  font-weight: 800;
  display: grid;
  place-items: center;
  box-shadow: inset 0 1px 0 #f87171;
}

.speaker-name {
  font-size: 14.5px;
  font-weight: 700;
  color: #fde68a;
}

.speaker-role {
  font-size: 11px;
  color: rgba(254, 243, 199, 0.72);
}

.rpg-dialog-text {
  font-size: 16px;
  line-height: 1.68;
  letter-spacing: 0.02em;
  color: #fdf8ec;
  min-height: 48px;
}

.typing-caret {
  color: #fde68a;
  animation: blink 0.7s steps(2, start) infinite;
}

.rpg-next-hint {
  text-align: right;
  font-size: 11.5px;
  color: #fde68a;
  margin-top: 2px;
  opacity: 0.85;
}

@keyframes blink {
  to {
    visibility: hidden;
  }
}

/* 移动端横屏专属适配（短屏高 <= 520px，如 iPhone/Android 横屏） */
@media (max-height: 520px) {
  .rpg-esc-hint {
    display: none;
  }
  .rpg-top-bar {
    top: max(6px, env(safe-area-inset-top));
    left: max(12px, env(safe-area-inset-left));
    right: max(12px, env(safe-area-inset-right));
  }
  .rpg-scene-tag,
  .rpg-voice-btn,
  .rpg-leave-btn {
    min-height: 28px;
    padding: 4px 10px;
    font-size: 11.5px;
  }
  .rpg-right-rail {
    top: 38px;
    right: max(12px, env(safe-area-inset-right));
    bottom: 86px;
    width: min(390px, 54vw);
    gap: 5px;
    pointer-events: auto;
  }
  .rpg-choices {
    flex-direction: row;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 5px;
  }
  .rpg-float-card {
    padding: 6px 9px;
  }
  .ritual-title {
    font-size: 11.5px;
    margin-bottom: 4px;
  }
  .yao-stack {
    gap: 2px;
  }
  .yao-row {
    font-size: 10px;
    line-height: 1.25;
  }
  .reading-btn-row {
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 4px;
  }
  .reading-btn-row .rpg-choice-btn.compact-choice {
    padding: 4px 7px;
    font-size: 11px;
    white-space: nowrap;
  }
  .jade-scroll-body {
    padding: 7px 10px;
  }
  .jade-title {
    font-size: 14px;
  }
  .jade-bazi-box {
    margin: 5px 0 4px;
    padding: 4px 0;
  }
  .p-vert {
    font-size: 15px;
  }
  .jade-cezi-glyph {
    width: 40px;
    height: 40px;
    font-size: 24px;
  }
  .jade-hex-row {
    margin: 4px 0;
    padding: 4px;
  }
  .jade-footnote {
    font-size: 10.5px;
    gap: 2px 8px;
  }
  .coin-disc {
    width: 24px;
    height: 24px;
    font-size: 11px;
  }
  .ritual-coins {
    gap: 7px;
    margin-bottom: 4px;
  }
  .rpg-choice-btn {
    padding: 5px 10px;
    font-size: 11.5px;
  }
  .rpg-choice-btn.compact-choice {
    padding: 4px 9px;
    font-size: 11.5px;
  }
  .rpg-ask-bar {
    padding: 3px 4px;
  }
  .rpg-ask-bar input,
  .bazi-grid input,
  .bazi-select {
    font-size: 16px;
    padding: 3px 8px;
  }
  .rpg-ask-bar button {
    min-height: 28px;
    padding: 4px 10px;
    font-size: 11.5px;
  }
  .rpg-dialog-box {
    bottom: max(6px, env(safe-area-inset-bottom));
    min-height: 70px;
    padding: 15px 16px 10px;
    border-radius: 12px;
  }
  .rpg-speaker-plate {
    top: -13px;
    left: 14px;
    padding: 2px 10px 2px 5px;
  }
  .speaker-seal {
    width: 18px;
    height: 18px;
    font-size: 10px;
  }
  .speaker-name {
    font-size: 12.5px;
  }
  .speaker-role {
    font-size: 10px;
  }
  .rpg-dialog-text {
    font-size: 13px;
    line-height: 1.48;
    min-height: 36px;
  }
}

/* 窄竖屏兜底：顶栏单行清爽对齐，隐藏副标题与桌面端 ESC 提示 */
@media (max-width: 640px) and (min-height: 521px) {
  .rpg-top-bar {
    top: max(10px, env(safe-area-inset-top));
    left: max(12px, env(safe-area-inset-left));
    right: max(12px, env(safe-area-inset-right));
    gap: 6px;
  }
  .rpg-top-right {
    gap: 6px;
  }
  .rpg-scene-sub,
  .rpg-esc-hint {
    display: none;
  }
  .rpg-scene-tag,
  .rpg-voice-btn,
  .rpg-leave-btn {
    min-height: 36px;
    padding: 5px 11px;
    font-size: 12.5px;
  }
  .rpg-right-rail {
    top: 56px;
    width: calc(100vw - 24px);
    right: 12px;
    bottom: 136px;
  }
  .rpg-dialog-text {
    font-size: 14.5px;
  }
}
</style>
