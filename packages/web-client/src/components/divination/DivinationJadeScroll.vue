<script setup lang="ts">
import type { DivinationResult, FiveElement } from '@daminghu/shared/divination';
import HudIcon from '../HudIcon.vue';

const FIVE_ELEMENTS: FiveElement[] = ['金', '木', '水', '火', '土'];

defineProps<{
  stage: string;
  result: DivinationResult | null;
  scrollCollapsed: boolean;
  history: DivinationResult[];
}>();

const emit = defineEmits<{
  (e: 'toggle-scroll'): void;
  (e: 'review-history', item: DivinationResult): void;
}>();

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
  <!-- 浮空玉简 3：玄墨鎏金古风玉简（支持一键收合为签条） -->
  <template v-if="stage === 'reading' && result">
    <!-- 收合态：一枚精致鎏金签条，点击即展卷 -->
    <button v-if="scrollCollapsed" class="jade-tally-btn" @click="emit('toggle-scroll')">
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
            <button class="jade-fold-btn" @click="emit('toggle-scroll')">收卷 ▴</button>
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

        <!-- 四柱八字：传统竖排古籍命盘 -->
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

        <!-- 极简古籍注疏 -->
        <div class="jade-footnote">
          <span><em>宜</em> {{ result.yi.join('、') }}</span>
          <span><em>忌</em> {{ result.ji.join('、') }}</span>
          <span><em>吉方</em> {{ result.luckyDirection }}（喜{{ result.luckyElement }}）</span>
        </div>
      </div>
      <div class="jade-scroll-rod" />
    </div>
  </template>

  <!-- 浮空卡片 4：旧卦录 -->
  <div v-if="stage === 'history'" class="jade-scroll history-scroll">
    <div class="jade-scroll-rod" />
    <div class="jade-scroll-body">
      <div class="jade-meta ico-inline"><HudIcon name="scroll" size="xs" /> 近日卦录（点选重温）</div>
      <div class="history-items">
        <button
          v-for="item in history"
          :key="item.id"
          class="history-row"
          @click="emit('review-history', item)"
        >
          <span>[{{ item.methodLabel }}] <strong>{{ item.title }}</strong></span>
          <span class="history-right">{{ item.fortune }} · {{ formatTime(item.timestamp) }}</span>
        </button>
      </div>
    </div>
    <div class="jade-scroll-rod" />
  </div>
</template>
