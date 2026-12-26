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
          theme="voxel"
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
  width: 40px;
  height: 40px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  border: 2px solid #1e293b;
  background: #1b2a40;
  box-shadow:
    inset 0 2px 0 rgba(253, 230, 138, 0.32),
    inset 0 -3px 0 #0e1726,
    0 3px 0 #1e293b;
  color: var(--gold-bright, #f4c44e);
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}

.sky-fab-seal:hover .sky-fab-orb {
  transform: translateY(-1px);
  box-shadow:
    inset 0 2px 0 rgba(253, 230, 138, 0.45),
    inset 0 -3px 0 #0e1726,
    0 4px 0 #1e293b;
}

.sky-fab-seal:active .sky-fab-orb {
  transform: translateY(2px);
  box-shadow: 0 1px 0 #1e293b;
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

/* ===== 展开态：宣纸体素积木风悬浮天象浮条 ===== */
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
  gap: 8px;
  padding: 10px 14px 10px;
  border-radius: 10px;
  border: 2.5px solid #1e293b;
  background-color: #fffdf7;
  background-image:
    linear-gradient(rgba(30, 41, 59, 0.035) 1px, transparent 1px),
    linear-gradient(90deg, rgba(30, 41, 59, 0.035) 1px, transparent 1px);
  background-size: 16px 16px;
  color: #1e293b;
  box-shadow:
    inset 0 3px 0 #ffffff,
    inset 0 -4px 0 #e6dfd0,
    0 5px 0 #1e293b,
    0 12px 24px rgba(15, 23, 42, 0.2);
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
  width: 26px;
  height: 26px;
  border-radius: 7px;
  border: 2px solid #1e293b;
  background: #f4efe3;
  color: #1e293b;
  display: grid;
  place-items: center;
  cursor: pointer;
  box-shadow: inset 0 2px 0 #ffffff, 0 2px 0 #1e293b;
  transition: transform 0.12s ease, box-shadow 0.12s ease, background 0.12s ease;
}

.sky-glyph-btn:hover {
  background: #ffffff;
  transform: translateY(-1px);
  box-shadow: inset 0 2px 0 #ffffff, 0 3px 0 #1e293b;
}

.sky-glyph-btn.active {
  background: #f59e23;
  color: #ffffff;
  box-shadow: inset 0 2px 0 #ffd166, 0 2px 0 #1e293b;
}

.sky-glyph-btn.dismiss:hover {
  background: #e0483e;
  color: #ffffff;
  box-shadow: inset 0 2px 0 #ff8c82, 0 3px 0 #1e293b;
}

.sky-glyph-btn:active {
  transform: translateY(1px);
  box-shadow: 0 1px 0 #1e293b;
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
  transition: transform 0.13s cubic-bezier(0.22, 1, 0.36, 1);
}

.sky-seal:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
  border-radius: 10px;
}

.sky-seal:active {
  transform: scale(0.9);
}

.seal-ring {
  position: relative;
  width: 42px;
  height: 42px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  border: 2px solid #1e293b;
  background: #243b55;
  color: var(--gold-bright, #fde68a);
  box-shadow:
    inset 0 2px 0 rgba(255, 255, 255, 0.24),
    inset 0 -3px 0 rgba(15, 23, 42, 0.45),
    0 3px 0 #1e293b;
  transition: background 0.16s ease, box-shadow 0.12s ease, transform 0.12s ease;
}

.sky-seal:hover .seal-ring {
  transform: translateY(-2px);
  box-shadow:
    inset 0 2px 0 rgba(255, 255, 255, 0.34),
    inset 0 -3px 0 rgba(15, 23, 42, 0.45),
    0 5px 0 #1e293b;
}

.sky-seal:active .seal-ring {
  transform: translateY(2px);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.18), 0 1px 0 #1e293b;
}

/* 点切方块涟漪 */
.sky-seal.pulsing .seal-ring::after {
  content: '';
  position: absolute;
  inset: -3px;
  border-radius: 11px;
  border: 2px solid #f59e23;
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

/* 各天象方块体素积木配色（与设置页天象玉印视觉统一） */
.sky-seal.aura-preset .seal-ring {
  background: #f59e23;
  color: #ffffff;
  box-shadow:
    inset 0 3px 0 #ffd166,
    inset 0 -3px 0 #c47310,
    0 3px 0 #1e293b;
}

.sky-seal.aura-preset.active .seal-ring {
  background: #ea580c;
  color: #ffffff;
  box-shadow:
    inset 0 3px 0 #fdba74,
    inset 0 -3px 0 #9a3412,
    0 3px 0 #1e293b;
}

.sky-seal.aura-season-spring .seal-ring {
  background: #1fb89b;
  color: #ffffff;
  box-shadow:
    inset 0 3px 0 #5eead4,
    inset 0 -3px 0 #148572,
    0 3px 0 #1e293b;
}

.sky-seal.aura-season-summer .seal-ring {
  background: #0ea5e9;
  color: #ffffff;
  box-shadow:
    inset 0 3px 0 #7dd3fc,
    inset 0 -3px 0 #0369a1,
    0 3px 0 #1e293b;
}

.sky-seal.aura-season-autumn .seal-ring {
  background: #ea580c;
  color: #ffffff;
  box-shadow:
    inset 0 3px 0 #fdba74,
    inset 0 -3px 0 #9a3412,
    0 3px 0 #1e293b;
}

.sky-seal.aura-season-winter .seal-ring {
  background: #3b82f6;
  color: #ffffff;
  box-shadow:
    inset 0 3px 0 #93c5fd,
    inset 0 -3px 0 #1d4ed8,
    0 3px 0 #1e293b;
}

.sky-seal.aura-weather-clear .seal-ring {
  background: #369cf5;
  color: #ffffff;
  box-shadow:
    inset 0 3px 0 #7ec4ff,
    inset 0 -3px 0 #1e6dc2,
    0 3px 0 #1e293b;
}

.sky-seal.aura-weather-light_rain .seal-ring,
.sky-seal.aura-weather-thunderstorm .seal-ring {
  background: #4f6ef7;
  color: #ffffff;
  box-shadow:
    inset 0 3px 0 #a5b4fc,
    inset 0 -3px 0 #3730a3,
    0 3px 0 #1e293b;
}

.sky-seal.aura-weather-light_snow .seal-ring,
.sky-seal.aura-weather-heavy_snow .seal-ring {
  background: #60a5fa;
  color: #ffffff;
  box-shadow:
    inset 0 3px 0 #bfdbfe,
    inset 0 -3px 0 #2563eb,
    0 3px 0 #1e293b;
}

.sky-seal.aura-festival .seal-ring {
  background: #64748b;
  color: #ffffff;
  box-shadow:
    inset 0 3px 0 #94a3b8,
    inset 0 -3px 0 #475569,
    0 3px 0 #1e293b;
}

.sky-seal.aura-festival.active .seal-ring {
  background: #e0483e;
  color: #ffffff;
  box-shadow:
    inset 0 3px 0 #ff8c82,
    inset 0 -3px 0 #a3261f,
    0 3px 0 #1e293b;
}

.sky-seal.aura-moon .seal-ring {
  background: #334155;
  color: #fde68a;
  box-shadow:
    inset 0 3px 0 #64748b,
    inset 0 -3px 0 #1e293b,
    0 3px 0 #1e293b;
}

.sky-seal.aura-moon.active .seal-ring {
  background: #4f46e5;
  color: #fde68a;
  box-shadow:
    inset 0 3px 0 #818cf8,
    inset 0 -3px 0 #312e81,
    0 3px 0 #1e293b;
}

.sky-seal.aura-lamp .seal-ring {
  background: #475569;
  color: #f8fafc;
  box-shadow:
    inset 0 3px 0 #94a3b8,
    inset 0 -3px 0 #334155,
    0 3px 0 #1e293b;
}

.sky-seal.aura-lamp.active .seal-ring {
  background: #f59e23;
  color: #ffffff;
  box-shadow:
    inset 0 3px 0 #fde047,
    inset 0 -3px 0 #b45309,
    0 3px 0 #1e293b;
}

.seal-name {
  max-width: 62px;
  font-size: 10.5px;
  font-weight: 800;
  color: #1e293b;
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
