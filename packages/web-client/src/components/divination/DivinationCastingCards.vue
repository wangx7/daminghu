<script setup lang="ts">
import {
  DIVINATION_TOPICS,
  SHICHEN_OPTIONS,
  type CoinThrow,
  type DivinationTopic,
} from '@daminghu/shared/divination';
import HudIcon from '../HudIcon.vue';

const YAO_NAMES = ['初爻', '二爻', '三爻', '四爻', '五爻', '上爻'];
const CEZI_SAMPLES = ['安', '顺', '明', '财', '缘', '成'];

defineProps<{
  stage: string;
  coinThrows: CoinThrow[];
  coinSpinning: boolean;
  mhNum1: string;
  mhNum2: string;
  ceziChar: string;
  topic: DivinationTopic;
  baziYear: number;
  baziMonth: number;
  baziDay: number;
  baziShichen: number;
  baziGender: 'male' | 'female';
}>();

const emit = defineEmits<{
  (e: 'update:mhNum1', val: string): void;
  (e: 'update:mhNum2', val: string): void;
  (e: 'update:ceziChar', val: string): void;
  (e: 'update:topic', val: DivinationTopic): void;
  (e: 'update:baziYear', val: number): void;
  (e: 'update:baziMonth', val: number): void;
  (e: 'update:baziDay', val: number): void;
  (e: 'update:baziShichen', val: number): void;
  (e: 'update:baziGender', val: 'male' | 'female'): void;
  (e: 'run-cezi', pickedChar?: string): void;
}>();
</script>

<template>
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
      <input
        :value="mhNum1"
        type="number"
        min="1"
        max="9999"
        placeholder="数一（如 18）"
        @input="emit('update:mhNum1', ($event.target as HTMLInputElement).value)"
      />
      <input
        :value="mhNum2"
        type="number"
        min="1"
        max="9999"
        placeholder="数二（如 36）"
        @input="emit('update:mhNum2', ($event.target as HTMLInputElement).value)"
      />
    </div>
  </div>

  <!-- 浮空卡片 2B：随心测字米字格 -->
  <div v-if="stage === 'cast_cezi'" class="rpg-float-card">
    <div class="ritual-title ico-inline"><HudIcon name="brush" size="xs" /> 随心写一字 · 观形断象</div>
    <form class="cezi-form" @submit.prevent="emit('run-cezi')">
      <input
        :value="ceziChar"
        class="cezi-box-input"
        type="text"
        maxlength="2"
        placeholder="字"
        @input="emit('update:ceziChar', ($event.target as HTMLInputElement).value)"
      />
      <div class="cezi-side">
        <div class="cezi-samples">
          <button
            v-for="ch in CEZI_SAMPLES"
            :key="ch"
            type="button"
            class="qf-chip"
            @click="emit('run-cezi', ch)"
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
            @click="emit('update:topic', t.id)"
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
        <input
          :value="baziYear"
          type="number"
          min="1920"
          max="2030"
          @input="emit('update:baziYear', Number(($event.target as HTMLInputElement).value))"
        />
      </label>
      <label>
        <span>月</span>
        <input
          :value="baziMonth"
          type="number"
          min="1"
          max="12"
          @input="emit('update:baziMonth', Number(($event.target as HTMLInputElement).value))"
        />
      </label>
      <label>
        <span>日</span>
        <input
          :value="baziDay"
          type="number"
          min="1"
          max="31"
          @input="emit('update:baziDay', Number(($event.target as HTMLInputElement).value))"
        />
      </label>
    </div>
    <div class="bazi-row2">
      <select
        :value="baziShichen"
        class="bazi-select"
        @change="emit('update:baziShichen', Number(($event.target as HTMLSelectElement).value))"
      >
        <option v-for="s in SHICHEN_OPTIONS" :key="s.index" :value="s.index">
          {{ s.label }}
        </option>
      </select>
      <div class="bazi-gender">
        <button type="button" :class="{ active: baziGender === 'male' }" @click="emit('update:baziGender', 'male')">
          乾造·男
        </button>
        <button type="button" :class="{ active: baziGender === 'female' }" @click="emit('update:baziGender', 'female')">
          坤造·女
        </button>
      </div>
    </div>
    <div class="bazi-privacy ico-inline"><HudIcon name="lock" size="xs" /> 仅在本地排盘计算，绝不上传任何信息</div>
  </div>
</template>
