<script setup lang="ts">
import type { BgmScene, GraphicsQuality, QuizCategory } from '@daminghu/shared';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { useGameStore } from '../../stores/gameStore';
import { STORAGE_KEYS, writeStorage } from '../../utils/storage';
import HudIcon from '../HudIcon.vue';
import SceneControlPanel from '../SceneControlPanel.vue';

const props = defineProps<{
  game: DamingLakeGame | null;
  firstPersonMode: boolean;
  isDev: boolean;
  perfVisible: boolean;
  isFullscreen: boolean;
  bgmVol: number;
}>();

const emit = defineEmits<{
  (e: 'toggle-first-person'): void;
  (e: 'toggle-perf'): void;
  (e: 'toggle-fullscreen'): void;
  (e: 'open-floating-bar'): void;
  (e: 'update:bgmVol', val: number): void;
}>();

const store = useGameStore();

const QUALITY_OPTIONS: ReadonlyArray<{
  id: GraphicsQuality;
  label: string;
  stars: number;
}> = [
  { id: 'low', label: '省电', stars: 1 },
  { id: 'medium', label: '均衡', stars: 2 },
  { id: 'high', label: '超清', stars: 3 },
  { id: 'ultra', label: '原画', stars: 4 },
];

function selectQuality(level: GraphicsQuality) {
  props.game?.setQuality(level);
  writeStorage(STORAGE_KEYS.quality, level);
}

function selectBgmScene(scene: BgmScene) {
  props.game?.setBgmScene(scene);
}

function onVolumeInput(e: Event) {
  const val = Number((e.target as HTMLInputElement).value);
  emit('update:bgmVol', val);
  props.game?.setBgmVolume(val / 100);
  writeStorage(STORAGE_KEYS.bgmVolume, String(val));
}

function setQuizCategory(cat: QuizCategory) {
  store.quizCategory = cat;
}

function triggerSampleQuiz() {
  store.requestQuiz({
    title: '明湖书院 · 状元趣味闯关',
    subtitle: '体验古诗与数学趣味出题',
    requiredCount: 1,
    mandatory: false,
    onSuccess: () => store.showNotice('状元闯关', '答对啦！大明湖小状元真厉害！'),
  });
}
</script>

<template>
  <!-- 设置：画面与景致 -->
  <template v-if="store.garageTab === 'scene'">
    <div class="menu-tab-container">
      <div class="section-label">
        <HudIcon name="sparkle" size="xs" />
        <span>画面品质</span>
      </div>
      <div class="hok-quality-grid quality-compact">
        <button
          v-for="q in QUALITY_OPTIONS"
          :key="q.id"
          class="hok-quality-card quality-tile"
          :class="{ active: store.hud.quality === q.id }"
          @click="selectQuality(q.id)"
        >
          <span class="quality-stars" aria-hidden="true">
            <HudIcon v-for="n in q.stars" :key="n" name="star" size="xs" />
          </span>
          <strong>{{ q.label }}</strong>
        </button>
      </div>

      <div class="btn-wrap" style="margin-top: 12px">
        <button
          class="guofeng-btn"
          :class="{ active: firstPersonMode }"
          aria-label="切换第一视角"
          title="切换第一视角或第三视角（快捷键 V）"
          @click="emit('toggle-first-person')"
        >
          <HudIcon name="eye" size="sm" />
          <span>视角模式：{{ firstPersonMode ? '第一视角' : '第三视角' }}</span>
        </button>
        <button v-if="isDev" class="guofeng-btn" :class="{ active: perfVisible }" @click="emit('toggle-perf')">
          <HudIcon name="chart" size="sm" />
          <span>帧率监测：{{ perfVisible ? '显示中' : '已隐藏' }}</span>
        </button>
        <button class="guofeng-btn" @click="emit('toggle-fullscreen')">
          <HudIcon name="monitor" size="sm" />
          <span>{{ isFullscreen ? '退出全屏' : '进入全屏' }}</span>
        </button>
      </div>

      <SceneControlPanel
        :game="game"
        @close-garage="store.garageOpen = false"
        @open-floating-bar="emit('open-floating-bar')"
      />

      <div class="section-label" style="margin-top: 18px">
        <HudIcon name="music" size="xs" />
        <span>配乐与音效</span>
      </div>
      <div class="hok-slider-card">
        <label class="stat-row">
          <span>背景音乐音量</span>
          <input :value="bgmVol" type="range" min="0" max="100" @input="onVolumeInput" />
          <strong>{{ bgmVol }}%</strong>
        </label>
      </div>
      <div class="btn-wrap" style="margin-top: 10px">
        <button class="guofeng-btn" :class="{ active: store.hud.bgmEnabled }" @click="game?.toggleBgm()">
          BGM：{{ store.hud.bgmEnabled ? '开启' : '关闭' }}
        </button>
        <button class="guofeng-btn" :class="{ active: store.hud.sfxEnabled }" @click="game?.toggleSfx()">
          音效：{{ store.hud.sfxEnabled ? '开启' : '关闭' }}
        </button>
        <button class="guofeng-btn" :class="{ active: store.hud.bgmScene === 'day' }" @click="selectBgmScene('day')">《大明湖》主曲</button>
        <button class="guofeng-btn" :class="{ active: store.hud.bgmScene === 'battle' }" @click="selectBgmScene('battle')">《历下剑影》战曲</button>
        <button class="guofeng-btn" :class="{ active: store.hud.bgmScene === 'ceremony' }" @click="selectBgmScene('ceremony')">《鹊桥明湖》礼乐</button>
      </div>
    </div>
  </template>

  <!-- 设置：守护 -->
  <template v-else-if="store.garageTab === 'guardian'">
    <div class="menu-tab-container guardian-grid">
      <div class="voxel-panel-card">
        <div class="section-label">
          <HudIcon name="book" size="xs" />
          <span>题库类型（答题免费解锁华服与兵器）</span>
        </div>
        <div class="btn-wrap">
          <button class="guofeng-btn" :class="{ active: store.quizCategory === 'mixed' }" @click="setQuizCategory('mixed')">
            古诗 + 数学混合
          </button>
          <button class="guofeng-btn" :class="{ active: store.quizCategory === 'poetry' }" @click="setQuizCategory('poetry')">
            仅古诗
          </button>
          <button class="guofeng-btn" :class="{ active: store.quizCategory === 'math' }" @click="setQuizCategory('math')">
            仅数学口算
          </button>
        </div>
      </div>

      <div class="voxel-panel-card">
        <div class="section-label">
          <HudIcon name="timer" size="xs" />
          <span>护眼定时提醒</span>
        </div>
        <div class="btn-wrap">
          <button
            class="guofeng-btn"
            :class="{ active: store.antiAddictionEnabled }"
            @click="store.antiAddictionEnabled = !store.antiAddictionEnabled"
          >
            定时护眼出题：{{ store.antiAddictionEnabled ? '已开启' : '已关闭' }}
          </button>
          <button
            v-for="min in [10, 15, 20, 30]"
            :key="min"
            class="guofeng-btn"
            :class="{ active: store.antiAddictionMinutes === min }"
            @click="store.antiAddictionMinutes = min"
          >
            每 {{ min }} 分钟
          </button>
        </div>
      </div>

      <div class="voxel-panel-card">
        <div class="section-label">
          <HudIcon name="sparkle" size="xs" />
          <span>快速体验</span>
        </div>
        <div class="btn-wrap">
          <button class="primary-btn" @click="triggerSampleQuiz">
            <HudIcon name="book" size="sm" />
            <span>挑战一道状元题</span>
          </button>
          <button class="guofeng-btn" @click="store.unlockAllForDemo()">
            <HudIcon name="sparkle" size="sm" />
            <span>一键解锁全部</span>
          </button>
        </div>
      </div>
    </div>
  </template>

  <!-- 设置：指南 -->
  <div v-else-if="store.garageTab === 'guide'" class="menu-tab-container">
    <div class="guide-grid">
      <div class="guide-card guide-accent-teal">
        <div class="guide-head">
          <span class="guide-num">01</span>
          <strong>三端统一操控</strong>
        </div>
        <ul class="guide-list">
          <li><b>统一界面</b>：桌面、手机横屏与竖屏保持一致——左下角为方向摇杆，右下角随状态自动切换「1 主键 + 最多 3 辅键」操作按钮，拖动空白画面可旋转视角。</li>
          <li><b>键鼠双模</b>：电脑端除直接点按/拖拽摇杆外，还支持全套快捷键；鼠标在任意右侧按钮上稍作停留，即可浮现对应快捷键提示。</li>
        </ul>
      </div>

      <div class="guide-card guide-accent-amber">
        <div class="guide-head">
          <span class="guide-num">02</span>
          <strong>步行与互动快捷键</strong>
        </div>
        <ul class="guide-list">
          <li><b>移动轻功</b>：<kbd>W A S D</kbd> 或方向键行走，<kbd>Space</kbd> 三段轻功跳跃/水中上岸，<kbd>Shift</kbd> 加速奔跑/划船疾划。</li>
          <li><b>景区交互</b>：<kbd>E</kbd> 与道长问卦、入座魔方棋牌、坐荷花、登楼电梯、登船及乘坐游乐设施；<kbd>V</kbd> 近景围观棋局或切换过山车视角。</li>
          <li><b>休闲趣味</b>：<kbd>V</kbd> 切换第一/第三视角（亦可在「设置」中开关），<kbd>X</kbd> 随处坐下赏景，<kbd>H</kbd> 投喂锦鲤，<kbd>P</kbd> 定格宣纸明信片，<kbd>Esc</kbd> 打开/关闭「玩法」大厅。</li>
        </ul>
      </div>

      <div class="guide-card guide-accent-coral">
        <div class="guide-head">
          <span class="guide-num">03</span>
          <strong>载具与乘骑操作</strong>
        </div>
        <ul class="guide-list">
          <li><b>跑车 &amp; 摩托</b>：大厅快捷积木或按 <kbd>R</kbd> 召唤/下车，<kbd>B</kbd> 一键切换敞篷跑车与窄体压弯摩托；摇杆或 <kbd>W A S D</kbd> 前进转向（松手自动动能回收停稳），<kbd>Shift</kbd> 氮气、<kbd>Space</kbd> 漂移压弯、<kbd>X</kbd> 复位。</li>
          <li><b>直升机 &amp; 跳伞</b>：大厅或按 <kbd>G</kbd> 召唤/跳伞（也可双击 <kbd>Space</kbd>），<kbd>Space</kbd> 爬升，<kbd>C</kbd> 下降落地；跳伞中随时点「呼机」或按 <kbd>G</kbd> 再拉升。</li>
          <li><b>游船 &amp; 乘骑</b>：水中点「召船」或按 <kbd>E</kbd> 泛舟，<kbd>B</kbd> 切换木船/天鹅船；按 <kbd>F</kbd> 乘叮铛车（<kbd>H</kbd> 摇铃、<kbd>B</kbd> 切车速），乘骑设施支持 <kbd>Tab</kbd> 换座、<kbd>V</kbd> 切视角。</li>
        </ul>
      </div>

      <div class="guide-card guide-accent-blue">
        <div class="guide-head">
          <span class="guide-num">04</span>
          <strong>兵器、烟花、景致与同游</strong>
        </div>
        <ul class="guide-list">
          <li><b>兵器与烟花</b>：在「行囊」装备或按 <kbd>1 / 2 / 3</kbd> 切兵器、<kbd>0</kbd> 一键收起；左键或 <kbd>J</kbd> 开火/燃放（长按右键区按钮可边划屏边瞄准），<kbd>B</kbd> 切换烟花款式。</li>
          <li><b>天象与联机</b>：<kbd>T</kbd> 切昼夜、<kbd>L</kbd> 超然楼亮灯、<kbd>K</kbd> 礼花、<kbd>M</kbd> 明湖秀；在「玩法 · 同游」建房/进房，按 <kbd>Enter</kbd> 发送头顶气泡聊天，空手享免伤保护。</li>
        </ul>
      </div>
    </div>
  </div>
</template>
