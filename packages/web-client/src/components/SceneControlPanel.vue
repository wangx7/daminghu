<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { useSceneControls } from '../composables/useSceneControls';
import HudIcon from './HudIcon.vue';
import MoonPhaseIcon from './MoonPhaseIcon.vue';
import SkyTimeRail from './SkyTimeRail.vue';

const props = defineProps<{
  game: DamingLakeGame | null;
}>();

const emit = defineEmits<{
  (e: 'close-garage'): void;
  (e: 'open-floating-bar'): void;
}>();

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
  astroSummary,
  sceneCaption,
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

function toggleFireworksShow() {
  props.game?.toggleChaoranFireworks();
  emit('close-garage');
}

function toggleMinghuShow() {
  props.game?.toggleMinghuShow();
  emit('close-garage');
}

function toggleDirectorMode() {
  props.game?.toggleDirector();
  emit('close-garage');
}
</script>

<template>
  <section class="env-section" aria-label="天象景致与场景设置">
    <div class="env-section-head">
      <div class="section-label" style="margin-bottom: 0">
        <HudIcon name="lantern" size="xs" />
        <span>天象玉印 · 四时景致</span>
      </div>
      <div class="env-head-actions">
        <span class="hok-tag cyan env-astro-badge">{{ astroSummary }}</span>
        <button
          type="button"
          class="env-live-entry"
          title="关闭大厅，在 3D 湖面上方直接悬浮观天变景"
          @click="emit('open-floating-bar')"
        >
          <HudIcon name="eye" size="xs" />
          <span>湖面实时调景</span>
        </button>
      </div>
    </div>

    <div class="env-stage">
      <div class="env-poetic-row">
        <span class="env-caption">{{ sceneCaption }}</span>
        <div class="env-quick-glyphs">
          <button
            type="button"
            class="env-pill-btn"
            title="随机抽选一处明湖名景"
            @click="triggerSeal('preset', rollRandomScene)"
          >
            <HudIcon name="shuffle" size="xs" />
            <span>随机</span>
          </button>
          <button
            type="button"
            class="env-pill-btn"
            :class="{ active: store.hud.liveEnvironment }"
            title="恢复同步济南此刻真实天象"
            @click="resetLive"
          >
            <HudIcon name="reset" size="xs" />
            <span>实时</span>
          </button>
        </div>
      </div>

      <!-- 细线天穹星轨 -->
      <SkyTimeRail
        :model-value="currentTimePeriod"
        :moon-phase="effectiveMoonPhase"
        theme="voxel"
        @select="selectTimePeriod"
      />

      <!-- 六枚圆形天象玉印（大巧不工，点一下顺切下一景） -->
      <div class="env-seal-row">
        <button
          type="button"
          class="env-seal"
          :class="[
            'aura-preset',
            { active: activePresetIndex >= 0, pulsing: pulsingSeal === 'preset' },
          ]"
          aria-label="切换明湖八景"
          title="点击顺切明湖八景"
          @click="triggerSeal('preset', cyclePreset)"
        >
          <span class="env-seal-ring">
            <HudIcon name="lantern" size="md" />
          </span>
          <strong class="env-seal-val">{{ presetDisplayTitle }}</strong>
          <span class="env-seal-sub">八景</span>
        </button>

        <button
          type="button"
          class="env-seal"
          :class="[`aura-season-${currentSeason}`, { pulsing: pulsingSeal === 'season' }]"
          aria-label="切换季节"
          title="点击循环切换四季"
          @click="triggerSeal('season', cycleSeason)"
        >
          <span class="env-seal-ring">
            <HudIcon :name="seasonIcon" size="md" />
          </span>
          <strong class="env-seal-val">{{ seasonLabel }}</strong>
          <span class="env-seal-sub">四季</span>
        </button>

        <button
          type="button"
          class="env-seal"
          :class="[`aura-weather-${currentWeather}`, { pulsing: pulsingSeal === 'weather' }]"
          aria-label="切换天气"
          title="点击循环切换天气"
          @click="triggerSeal('weather', cycleWeather)"
        >
          <span class="env-seal-ring">
            <HudIcon :name="weatherIcon" size="md" />
          </span>
          <strong class="env-seal-val">{{ weatherLabel }}</strong>
          <span class="env-seal-sub">天气</span>
        </button>

        <button
          type="button"
          class="env-seal"
          :class="[
            'aura-festival',
            { active: currentFestival !== 'none', pulsing: pulsingSeal === 'festival' },
          ]"
          aria-label="切换节庆"
          title="点击循环切换节庆"
          @click="triggerSeal('festival', cycleFestival)"
        >
          <span class="env-seal-ring">
            <HudIcon name="sparkle" size="md" />
          </span>
          <strong class="env-seal-val">{{ festivalLabel }}</strong>
          <span class="env-seal-sub">节庆</span>
        </button>

        <button
          type="button"
          class="env-seal"
          :class="[
            'aura-moon',
            { active: moonCycleIndex > 0, pulsing: pulsingSeal === 'moon' },
          ]"
          aria-label="切换月相"
          title="点击循环切换月相"
          @click="triggerSeal('moon', cycleMoonPhase)"
        >
          <span class="env-seal-ring">
            <MoonPhaseIcon :phase="effectiveMoonPhase" :size="20" />
          </span>
          <strong class="env-seal-val">{{ shortMoonName }}</strong>
          <span class="env-seal-sub">月相</span>
        </button>

        <button
          type="button"
          class="env-seal"
          :class="[
            'aura-lamp',
            { active: store.hud.chaoranLit, pulsing: pulsingSeal === 'lamp' },
          ]"
          aria-label="切换超然楼亮灯"
          :aria-pressed="store.hud.chaoranLit"
          title="点击开关超然楼夜景灯光"
          @click="triggerSeal('lamp', toggleChaoranLight)"
        >
          <span class="env-seal-ring">
            <HudIcon name="bulb" size="md" />
          </span>
          <strong class="env-seal-val">{{ store.hud.chaoranLit ? '楼灯亮' : '楼灯熄' }}</strong>
          <span class="env-seal-sub">超然楼</span>
        </button>
      </div>

      <!-- 底部三枚演艺大秀快捷令牌 -->
      <div class="env-show-row">
        <button
          type="button"
          class="env-show-btn"
          :class="{ active: store.hud.chaoranFireworksActive }"
          @click="toggleFireworksShow"
        >
          <HudIcon name="firework" size="xs" />
          <span>超然楼烟花秀</span>
        </button>
        <button
          type="button"
          class="env-show-btn"
          :class="{ active: store.hud.minghuShowActive }"
          @click="toggleMinghuShow"
        >
          <HudIcon name="waves" size="xs" />
          <span>明湖秀水幕</span>
        </button>
        <button
          type="button"
          class="env-show-btn"
          :class="{ active: store.hud.directorActive }"
          @click="toggleDirectorMode"
        >
          <HudIcon name="film" size="xs" />
          <span>全景巡游运镜</span>
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.env-section {
  margin-top: 18px;
}

.env-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.env-head-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.env-astro-badge {
  font-size: 11px;
}

.env-live-entry {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 13px;
  min-height: 30px;
  border-radius: 7px;
  border: 2px solid #1e293b;
  background: #ffe047;
  color: #1e293b;
  font-family: inherit;
  font-size: 12px;
  font-weight: 900;
  cursor: pointer;
  box-shadow: inset 0 2px 0 #fff5a8, inset 0 -2px 0 #d4a800, 0 3px 0 #1e293b;
  transition: transform 0.12s ease, box-shadow 0.12s ease, filter 0.12s ease;
}

.env-live-entry:hover {
  transform: translateY(-1px);
  filter: brightness(1.04);
  box-shadow: inset 0 2px 0 #fff5a8, inset 0 -2px 0 #d4a800, 0 4px 0 #1e293b;
}

.env-live-entry:active {
  transform: translateY(2px);
  box-shadow: 0 1px 0 #1e293b;
}

.env-stage {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
  border-radius: 10px;
  border: 2.5px solid #1e293b;
  background-color: #fffdf7;
  background-image:
    linear-gradient(rgba(30, 41, 59, 0.035) 1px, transparent 1px),
    linear-gradient(90deg, rgba(30, 41, 59, 0.035) 1px, transparent 1px),
    linear-gradient(180deg, #eff8ff 0%, #fffdf7 55%);
  background-size: 16px 16px, 16px 16px, 100% 100%;
  box-shadow: inset 0 3px 0 #ffffff, inset 0 -4px 0 #e6dfd0, 0 5px 0 #1e293b;
}

.env-poetic-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.env-caption {
  font-size: 12.5px;
  font-weight: 700;
  color: #334155;
  flex: 1 1 200px;
}

.env-quick-glyphs {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.env-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 11px;
  min-height: 28px;
  border-radius: 6px;
  border: 2px solid #1e293b;
  background: #f4efe3;
  color: #1e293b;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 800;
  cursor: pointer;
  box-shadow: inset 0 2px 0 #ffffff, 0 2px 0 #1e293b;
  transition: transform 0.12s ease, box-shadow 0.12s ease, background 0.12s ease;
}

.env-pill-btn:hover {
  background: #ffffff;
  transform: translateY(-1px);
  box-shadow: inset 0 2px 0 #ffffff, 0 3px 0 #1e293b;
}

.env-pill-btn.active {
  background: #1fb89b;
  color: #ffffff;
  box-shadow: inset 0 2px 0 #52e0c4, inset 0 -2px 0 #148572, 0 2px 0 #1e293b;
}

.env-pill-btn:active {
  transform: translateY(1px);
  box-shadow: 0 1px 0 #1e293b;
}

.env-seal-row {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 10px;
  padding: 4px 0 2px;
}

.env-seal {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 8px 4px;
  border-radius: 8px;
  border: 2px solid #1e293b;
  background: #fffdf7;
  box-shadow: inset 0 2px 0 #ffffff, inset 0 -3px 0 #e6dfd0, 0 4px 0 #1e293b;
  color: #1e293b;
  font-family: inherit;
  cursor: pointer;
  transition: transform 0.12s ease, box-shadow 0.12s ease, background 0.12s ease;
}

.env-seal:hover {
  background: #ffffff;
  transform: translateY(-2px);
  box-shadow: inset 0 2px 0 #ffffff, inset 0 -3px 0 #e6dfd0, 0 6px 0 #1e293b;
}

.env-seal:active {
  transform: translateY(2px);
  box-shadow: 0 1px 0 #1e293b;
}

.env-seal-ring {
  position: relative;
  width: 44px;
  height: 44px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  border: 2px solid #1e293b;
  background: #369cf5;
  color: #ffffff;
  box-shadow: inset 0 3px 0 rgba(255, 255, 255, 0.36), inset 0 -3px 0 rgba(15, 23, 42, 0.22), 0 2px 0 #1e293b;
  transition: transform 0.14s ease, filter 0.14s ease;
}

.env-seal:hover .env-seal-ring {
  filter: brightness(1.05);
}

.env-seal.pulsing .env-seal-ring::after {
  content: '';
  position: absolute;
  inset: -4px;
  border-radius: 10px;
  border: 2.5px solid #ffe047;
  pointer-events: none;
  animation: env-seal-ripple 0.34s ease-out forwards;
}

@keyframes env-seal-ripple {
  0% {
    opacity: 0.95;
    transform: scale(0.92);
  }
  100% {
    opacity: 0;
    transform: scale(1.26);
  }
}

.env-seal.aura-preset .env-seal-ring {
  background: #f59e23;
  color: #ffffff;
}

.env-seal.aura-preset.active {
  background: #fff9db;
}

.env-seal.aura-season-spring .env-seal-ring {
  background: #3cc45d;
  color: #ffffff;
}

.env-seal.aura-season-summer .env-seal-ring {
  background: #1fb89b;
  color: #ffffff;
}

.env-seal.aura-season-autumn .env-seal-ring {
  background: #f76707;
  color: #ffffff;
}

.env-seal.aura-season-winter .env-seal-ring {
  background: #369cf5;
  color: #ffffff;
}

.env-seal.aura-weather-clear .env-seal-ring {
  background: #22a7f0;
  color: #ffffff;
}

.env-seal.aura-weather-light_rain .env-seal-ring,
.env-seal.aura-weather-thunderstorm .env-seal-ring {
  background: #4263eb;
  color: #ffffff;
}

.env-seal.aura-weather-light_snow .env-seal-ring,
.env-seal.aura-weather-heavy_snow .env-seal-ring {
  background: #74c0fc;
  color: #1e293b;
}

.env-seal.aura-festival .env-seal-ring {
  background: #94a3b8;
  color: #ffffff;
}

.env-seal.aura-festival.active .env-seal-ring {
  background: #eb4d4b;
  color: #ffffff;
}

.env-seal.aura-festival.active {
  background: #fff1f1;
}

.env-seal.aura-moon .env-seal-ring {
  background: #475569;
  color: #ffe047;
}

.env-seal.aura-moon.active .env-seal-ring {
  background: #845ef7;
  color: #ffe047;
}

.env-seal.aura-moon.active {
  background: #f3f0ff;
}

.env-seal.aura-lamp .env-seal-ring {
  background: #64748b;
  color: #ffffff;
}

.env-seal.aura-lamp.active .env-seal-ring {
  background: #ffe047;
  color: #1e293b;
}

.env-seal.aura-lamp.active {
  background: #fff9db;
}

.env-seal-val {
  font-size: 12px;
  font-weight: 900;
  color: #1e293b;
  line-height: 1.2;
  white-space: nowrap;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.env-seal-sub {
  font-size: 10px;
  font-weight: 800;
  color: #64748b;
  line-height: 1;
}

.env-show-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  padding-top: 10px;
  border-top: 2px dashed rgba(30, 41, 59, 0.16);
}

.env-show-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 36px;
  padding: 6px 12px;
  border-radius: 7px;
  border: 2px solid #1e293b;
  background: #f4efe3;
  color: #1e293b;
  font-family: inherit;
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: inset 0 2px 0 #ffffff, inset 0 -2px 0 #dfd7c6, 0 3px 0 #1e293b;
  transition: transform 0.12s ease, box-shadow 0.12s ease, background 0.12s ease;
}

.env-show-btn:hover {
  background: #ffffff;
  transform: translateY(-1px);
  box-shadow: inset 0 2px 0 #ffffff, inset 0 -2px 0 #dfd7c6, 0 4px 0 #1e293b;
}

.env-show-btn.active {
  background: #845ef7;
  color: #ffffff;
  box-shadow: inset 0 2px 0 #b197fc, inset 0 -2px 0 #5f3dc4, 0 3px 0 #1e293b;
}

.env-show-btn:active {
  transform: translateY(2px);
  box-shadow: 0 1px 0 #1e293b;
}

@media (max-width: 760px) {
  .env-seal-row {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }

  .env-seal-ring {
    width: 40px;
    height: 40px;
  }

  .env-show-row {
    display: flex;
    flex-wrap: wrap;
  }

  .env-show-btn {
    flex: 1 1 120px;
  }
}
</style>
