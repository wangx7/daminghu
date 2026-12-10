<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { useSceneControls } from '../composables/useSceneControls';
import HudIcon from './HudIcon.vue';
import MoonPhaseIcon from './MoonPhaseIcon.vue';
import SkyTimeRail from './SkyTimeRail.vue';

const props = withDefaults(
  defineProps<{
    game: DamingLakeGame | null;
    offsetForScoreboard?: boolean;
  }>(),
  {
    offsetForScoreboard: false,
  },
);

const {
  store,
  currentSeason,
  seasonLabel,
  seasonIcon,
  currentTimePeriod,
  currentWeather,
  weatherLabel,
  weatherIcon,
  currentFestival,
  festivalLabel,
  activePresetIndex,
  presetDisplayTitle,
  moonCycleIndex,
  effectiveMoonPhase,
  cyclePreset,
  rollRandomScene,
  cycleSeason,
  selectTimePeriod,
  cycleWeather,
  cycleFestival,
  cycleMoonPhase,
  toggleChaoranLight,
  resetLive,
} = useSceneControls(() => props.game);

const isNightOrb = computed(
  () => currentTimePeriod.value === 'evening' || currentTimePeriod.value === 'midnight',
);

const shortMoonName = computed(() => {
  if (moonCycleIndex.value === 0) {
    return store.hud.moonPhaseLabel || '实时月';
  }
  return effectiveMoonPhase.value === 'new' ? '新月' : store.hud.moonPhaseLabel || '明月';
});

const pulsingSeal = ref<string | null>(null);
let pulseTimer: number | null = null;
let pulseRafId: number | null = null;

function triggerSeal(id: string, fn: () => void) {
  pulsingSeal.value = null;
  fn();
  if (pulseRafId !== null) window.cancelAnimationFrame(pulseRafId);
  pulseRafId = window.requestAnimationFrame(() => {
    pulseRafId = null;
    pulsingSeal.value = id;
    if (pulseTimer !== null) window.clearTimeout(pulseTimer);
    pulseTimer = window.setTimeout(() => {
      pulsingSeal.value = null;
      pulseTimer = null;
    }, 360);
  });
}

onBeforeUnmount(() => {
  if (pulseRafId !== null) {
    window.cancelAnimationFrame(pulseRafId);
    pulseRafId = null;
  }
  if (pulseTimer !== null) {
    window.clearTimeout(pulseTimer);
    pulseTimer = null;
  }
});
</script>

<template>
  <!-- 收纳态：独立悬浮「观天玉印」（不占顶栏按钮行，横竖屏零拥挤） -->
  <button
    v-if="!store.sceneBarOpen"
    type="button"
    class="sky-fab-seal interactive"
    :class="{ night: isNightOrb }"
    aria-label="打开观天调景条"
    title="观天调景（点开后在湖面实时切换四季、时辰与天气）"
    @click="store.sceneBarOpen = true"
  >
    <span class="sky-fab-orb">
      <MoonPhaseIcon v-if="isNightOrb" :phase="effectiveMoonPhase" :size="18" />
      <HudIcon v-else name="sun" size="sm" />
    </span>
    <span class="sky-fab-label">观天</span>
  </button>

  <!-- 展开态：无框悬浮「天象玉印」技能槽（大巧不工，零方盒遮挡） -->
  <aside
    v-else
    class="floating-scene-bar interactive"
    :class="{ 'below-scoreboard': offsetForScoreboard }"
    role="region"
    aria-label="观天调景浮窗"
  >
    <div class="sky-top-strip">
      <div class="sky-rail-slot">
        <SkyTimeRail
          :model-value="currentTimePeriod"
          :moon-phase="effectiveMoonPhase"
          compact
          @select="selectTimePeriod"
        />
      </div>
      <div class="sky-micro-tools">
        <button
          type="button"
          class="sky-glyph-btn"
          aria-label="随机一景"
          title="随机抽选一处明湖名景"
          @click="triggerSeal('preset', rollRandomScene)"
        >
          <HudIcon name="shuffle" size="xs" />
        </button>
        <button
          type="button"
          class="sky-glyph-btn"
          :class="{ active: store.hud.liveEnvironment }"
          aria-label="同步此刻实时"
          title="恢复同步济南此刻真实天象"
          @click="resetLive"
        >
          <HudIcon name="reset" size="xs" />
        </button>
        <button
          type="button"
          class="sky-glyph-btn dismiss"
          aria-label="收起观天条"
          title="收起观天玉印"
          @click="store.sceneBarOpen = false"
        >
          <HudIcon name="close" size="xs" />
        </button>
      </div>
    </div>

    <!-- 六枚单按钮点切「天象玉印」技能槽 -->
    <div class="seal-dock">
      <button
        type="button"
        class="sky-seal"
        :class="[
          'aura-preset',
          { active: activePresetIndex >= 0, pulsing: pulsingSeal === 'preset' },
        ]"
        aria-label="切换明湖八景"
        title="点击顺切明湖八景"
        @click="triggerSeal('preset', cyclePreset)"
      >
        <span class="seal-ring">
          <HudIcon name="lantern" size="sm" />
        </span>
        <span class="seal-name">{{ presetDisplayTitle }}</span>
      </button>

      <button
        type="button"
        class="sky-seal"
        :class="[`aura-season-${currentSeason}`, { pulsing: pulsingSeal === 'season' }]"
        aria-label="切换季节"
        title="点击循环切换四季"
        @click="triggerSeal('season', cycleSeason)"
      >
        <span class="seal-ring">
          <HudIcon :name="seasonIcon" size="sm" />
        </span>
        <span class="seal-name">{{ seasonLabel }}</span>
      </button>

      <button
        type="button"
        class="sky-seal"
        :class="[`aura-weather-${currentWeather}`, { pulsing: pulsingSeal === 'weather' }]"
        aria-label="切换天气"
        title="点击循环切换天气"
        @click="triggerSeal('weather', cycleWeather)"
      >
        <span class="seal-ring">
          <HudIcon :name="weatherIcon" size="sm" />
        </span>
        <span class="seal-name">{{ weatherLabel }}</span>
      </button>

      <button
        type="button"
        class="sky-seal"
        :class="[
          'aura-festival',
          { active: currentFestival !== 'none', pulsing: pulsingSeal === 'festival' },
        ]"
        aria-label="切换节庆"
        title="点击循环切换节庆"
        @click="triggerSeal('festival', cycleFestival)"
      >
        <span class="seal-ring">
          <HudIcon name="sparkle" size="sm" />
        </span>
        <span class="seal-name">{{ festivalLabel }}</span>
      </button>

      <button
        type="button"
        class="sky-seal"
        :class="[
          'aura-moon',
          { active: moonCycleIndex > 0, pulsing: pulsingSeal === 'moon' },
        ]"
        aria-label="切换月相"
        title="点击循环切换月相"
        @click="triggerSeal('moon', cycleMoonPhase)"
      >
        <span class="seal-ring">
          <MoonPhaseIcon :phase="effectiveMoonPhase" :size="18" />
        </span>
        <span class="seal-name">{{ shortMoonName }}</span>
      </button>

      <button
        type="button"
        class="sky-seal"
        :class="[
          'aura-lamp',
          { active: store.hud.chaoranLit, pulsing: pulsingSeal === 'lamp' },
        ]"
        aria-label="切换超然楼亮灯"
        :aria-pressed="store.hud.chaoranLit"
        title="点击开关超然楼夜景灯光"
        @click="triggerSeal('lamp', toggleChaoranLight)"
      >
        <span class="seal-ring">
          <HudIcon name="bulb" size="sm" />
        </span>
        <span class="seal-name">{{ store.hud.chaoranLit ? '楼灯亮' : '楼灯熄' }}</span>
      </button>
    </div>
  </aside>
</template>

<style scoped>
/* ===== 收纳态：独立悬浮「观天玉印」 ===== */
.sky-fab-seal {
  position: absolute;
  top: calc(max(10px, env(safe-area-inset-top)) + 136px);
  right: max(14px, env(safe-area-inset-right));
  z-index: 16;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--gold-bright, #f4c44e);
  font-family: inherit;
  cursor: pointer;
  transition: transform 0.14s cubic-bezier(0.22, 1, 0.36, 1);
}

.sky-fab-seal:hover {
  transform: translateY(-1px);
}

.sky-fab-seal:active {
  transform: scale(0.92);
}

.sky-fab-orb {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  border: 1.5px solid rgba(240, 202, 120, 0.72);
  background:
    radial-gradient(circle at 32% 28%, rgba(255, 224, 140, 0.22), transparent 60%),
    radial-gradient(circle at 50% 50%, rgba(12, 26, 50, 0.86), rgba(6, 14, 28, 0.94));
  box-shadow:
    inset 0 0 0 2px rgba(7, 15, 30, 0.72),
    0 6px 18px rgba(0, 0, 0, 0.45),
    0 0 14px rgba(240, 202, 120, 0.22);
  color: var(--gold-bright, #f4c44e);
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.sky-fab-seal:hover .sky-fab-orb {
  border-color: #fff3ca;
  box-shadow:
    inset 0 0 0 2px rgba(7, 15, 30, 0.6),
    0 8px 20px rgba(0, 0, 0, 0.5),
    0 0 18px rgba(240, 202, 120, 0.42);
}

.sky-fab-label {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: rgba(255, 246, 220, 0.92);
  text-shadow:
    0 1px 4px rgba(0, 0, 0, 0.95),
    0 0 8px rgba(0, 0, 0, 0.65);
}

/* ===== 展开态：宣纸高对比悬浮天象浮条 ===== */
.floating-scene-bar {
  position: absolute;
  top: max(10px, env(safe-area-inset-top));
  left: 50%;
  transform: translateX(-50%);
  width: min(444px, calc(100vw - 440px));
  min-width: 368px;
  z-index: var(--z-floating-bar, 28);
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 10px 14px 8px;
  border-radius: var(--radius-lg, 14px);
  border: 1px solid var(--line-strong, rgba(38, 35, 31, 0.2));
  background: var(--paper-elevated, rgba(252, 249, 242, 0.94));
  color: var(--ink, #26231f);
  box-shadow: var(--shadow-float, 0 10px 30px rgba(38, 35, 31, 0.16));
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

.floating-scene-bar.below-scoreboard {
  top: calc(max(10px, env(safe-area-inset-top)) + 52px);
}

.sky-top-strip {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sky-rail-slot {
  flex: 1;
  min-width: 0;
}

.sky-micro-tools {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  margin-bottom: 12px;
}

.sky-glyph-btn {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 1px solid rgba(240, 202, 120, 0.42);
  background: rgba(9, 20, 38, 0.72);
  color: var(--gold-bright, #f4c44e);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: transform 0.12s ease, border-color 0.14s ease, background 0.14s ease;
}

.sky-glyph-btn:hover {
  border-color: #fff2c4;
  background: rgba(24, 46, 82, 0.88);
}

.sky-glyph-btn.active {
  border-color: #fff2c4;
  background: linear-gradient(180deg, #ffe7a8, #d89e3c);
  color: #231503;
}

.sky-glyph-btn.dismiss:hover {
  background: rgba(185, 44, 36, 0.78);
  color: #fff;
}

.sky-glyph-btn:active {
  transform: scale(0.9);
}

/* ===== 六枚圆形「天象玉印」技能槽 ===== */
.seal-dock {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 4px;
  align-items: start;
}

.sky-seal {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 2px 0;
  border: none;
  background: transparent;
  color: var(--ink, #26231f);
  font-family: inherit;
  cursor: pointer;
  outline: none;
  transition: transform 0.13s cubic-bezier(0.22, 1, 0.36, 1);
}

.sky-seal:active {
  transform: scale(0.9);
}

.seal-ring {
  position: relative;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  border: 1.5px solid rgba(240, 202, 120, 0.48);
  background: radial-gradient(circle at 32% 26%, rgba(28, 52, 92, 0.85), rgba(8, 17, 34, 0.92));
  color: var(--gold-bright, #f4c44e);
  box-shadow:
    inset 0 0 0 2px rgba(7, 15, 30, 0.68),
    0 5px 14px rgba(0, 0, 0, 0.45);
  transition: border-color 0.18s ease, background 0.22s ease, box-shadow 0.18s ease, transform 0.16s ease;
}

.sky-seal:hover .seal-ring {
  border-color: #fff2c4;
  transform: translateY(-1px);
  box-shadow:
    inset 0 0 0 2px rgba(7, 15, 30, 0.52),
    0 6px 16px rgba(0, 0, 0, 0.5),
    0 0 14px rgba(240, 202, 120, 0.32);
}

/* 点切金环涟漪 */
.sky-seal.pulsing .seal-ring::after {
  content: '';
  position: absolute;
  inset: -3px;
  border-radius: 50%;
  border: 1.5px solid #ffe9ad;
  pointer-events: none;
  animation: seal-ripple 0.36s ease-out forwards;
}

@keyframes seal-ripple {
  0% {
    opacity: 0.95;
    transform: scale(0.92);
  }
  100% {
    opacity: 0;
    transform: scale(1.36);
  }
}

/* 各玉印氛围流光 */
.sky-seal.aura-preset.active .seal-ring {
  border-color: var(--gold-bright, #f4c44e);
  background: radial-gradient(circle at 32% 28%, rgba(235, 172, 62, 0.56), rgba(22, 32, 58, 0.92));
  box-shadow:
    inset 0 0 0 2px rgba(7, 15, 30, 0.55),
    0 0 14px rgba(240, 202, 120, 0.38);
}

.sky-seal.aura-season-spring .seal-ring {
  border-color: rgba(110, 231, 183, 0.72);
  background: radial-gradient(circle at 32% 28%, rgba(34, 150, 108, 0.58), rgba(9, 24, 42, 0.92));
  color: #bbf7d0;
}

.sky-seal.aura-season-summer .seal-ring {
  border-color: rgba(56, 189, 248, 0.72);
  background: radial-gradient(circle at 32% 28%, rgba(16, 140, 162, 0.6), rgba(9, 24, 44, 0.92));
  color: #bae6fd;
}

.sky-seal.aura-season-autumn .seal-ring {
  border-color: rgba(251, 191, 36, 0.76);
  background: radial-gradient(circle at 32% 28%, rgba(196, 102, 28, 0.62), rgba(20, 24, 44, 0.92));
  color: #fde68a;
}

.sky-seal.aura-season-winter .seal-ring {
  border-color: rgba(186, 230, 253, 0.76);
  background: radial-gradient(circle at 32% 28%, rgba(78, 122, 194, 0.62), rgba(10, 22, 46, 0.94));
  color: #e0f2fe;
}

.sky-seal.aura-weather-light_rain .seal-ring,
.sky-seal.aura-weather-thunderstorm .seal-ring {
  border-color: rgba(125, 211, 252, 0.76);
  background: radial-gradient(circle at 32% 28%, rgba(44, 96, 166, 0.64), rgba(10, 20, 40, 0.94));
  color: #bae6fd;
}

.sky-seal.aura-weather-light_snow .seal-ring,
.sky-seal.aura-weather-heavy_snow .seal-ring {
  border-color: rgba(224, 242, 254, 0.8);
  background: radial-gradient(circle at 32% 28%, rgba(126, 164, 216, 0.58), rgba(11, 22, 44, 0.94));
  color: #f0f9ff;
}

.sky-seal.aura-festival.active .seal-ring {
  border-color: rgba(252, 165, 165, 0.82);
  background: radial-gradient(circle at 32% 28%, rgba(202, 44, 58, 0.64), rgba(22, 20, 44, 0.92));
  color: #fecaca;
}

.sky-seal.aura-moon.active .seal-ring {
  border-color: var(--gold-bright, #f4c44e);
  background: radial-gradient(circle at 32% 28%, rgba(68, 86, 162, 0.66), rgba(9, 18, 38, 0.94));
}

.sky-seal.aura-lamp.active .seal-ring {
  border-color: #fff2be;
  background: radial-gradient(circle at 32% 28%, rgba(242, 178, 52, 0.72), rgba(26, 36, 62, 0.92));
  color: #fffbeb;
  box-shadow:
    inset 0 0 0 2px rgba(7, 15, 30, 0.45),
    0 0 16px rgba(253, 224, 71, 0.48);
}

.seal-name {
  max-width: 62px;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink, #26231f);
  text-align: center;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ===== 手机竖屏（428x926 等）：顶栏下方单排轻浮六印，绝不挡牌坊主体与双轮盘 ===== */
@media (max-width: 640px) and (orientation: portrait) {
  .sky-fab-seal {
    top: calc(max(10px, env(safe-area-inset-top)) + 98px);
    right: max(12px, env(safe-area-inset-right));
  }

  .sky-fab-orb {
    width: 34px;
    height: 34px;
  }

  .floating-scene-bar,
  .floating-scene-bar.below-scoreboard {
    top: calc(max(10px, env(safe-area-inset-top)) + 106px);
    left: max(8px, env(safe-area-inset-left));
    right: max(8px, env(safe-area-inset-right));
    width: auto;
    min-width: 0;
    transform: none;
    padding: 6px 8px 4px;
    gap: 5px;
  }

  .seal-ring {
    width: 38px;
    height: 38px;
  }

  .seal-name {
    max-width: 56px;
    font-size: 9.5px;
  }
}

/* ===== 手机横屏矮屏（844x390 / 926x428 等）：顶部天空居中一字悬浮，绝不碰左下摇杆与右下轮盘 ===== */
@media (max-height: 520px) {
  .sky-fab-seal {
    top: calc(max(8px, env(safe-area-inset-top)) + 116px);
    right: max(12px, env(safe-area-inset-right));
  }

  .sky-fab-orb {
    width: 34px;
    height: 34px;
  }

  .floating-scene-bar {
    top: max(6px, env(safe-area-inset-top));
    left: 53.5%;
    width: min(368px, calc(100vw - 428px));
    min-width: 296px;
    padding: 4px 8px 3px;
    gap: 4px;
  }

  .floating-scene-bar.below-scoreboard {
    top: calc(max(6px, env(safe-area-inset-top)) + 42px);
  }

  .seal-ring {
    width: 34px;
    height: 34px;
  }

  .seal-name {
    max-width: 52px;
    font-size: 9.5px;
  }
}
</style>
