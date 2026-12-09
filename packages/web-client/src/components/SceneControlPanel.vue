<script setup lang="ts">
import { computed, ref } from 'vue';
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

function triggerSeal(id: string, fn: () => void) {
  pulsingSeal.value = null;
  fn();
  requestAnimationFrame(() => {
    pulsingSeal.value = id;
    if (pulseTimer !== null) window.clearTimeout(pulseTimer);
    pulseTimer = window.setTimeout(() => {
      pulsingSeal.value = null;
      pulseTimer = null;
    }, 360);
  });
}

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
  margin-top: 16px;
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
  gap: 6px;
}

.env-astro-badge {
  font-size: 10.5px;
}

.env-live-entry {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 12px;
  min-height: 27px;
  border-radius: 999px;
  border: 1px solid #fff0be;
  background: linear-gradient(180deg, #ffe7a8 0%, #e4b452 55%, #bf8324 100%);
  color: #231503;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 3px 10px rgba(196, 138, 44, 0.32);
  transition: filter 0.14s ease, transform 0.1s ease;
}

.env-live-entry:hover {
  filter: brightness(1.06);
}

.env-live-entry:active {
  transform: scale(0.95);
}

.env-stage {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 13px 14px 12px;
  border-radius: 14px;
  border: 1px solid rgba(240, 202, 120, 0.24);
  background:
    radial-gradient(ellipse 80% 60% at 50% 0%, rgba(56, 189, 248, 0.11), transparent 70%),
    linear-gradient(180deg, rgba(12, 26, 48, 0.72), rgba(8, 17, 34, 0.84));
}

.env-poetic-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.env-caption {
  font-size: 12px;
  color: var(--text-muted);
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
  padding: 3px 10px;
  min-height: 26px;
  border-radius: 999px;
  border: 1px solid rgba(240, 202, 120, 0.34);
  background: rgba(12, 26, 50, 0.75);
  color: var(--text-main);
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 0.14s ease, background 0.14s ease, transform 0.1s ease;
}

.env-pill-btn:hover {
  border-color: var(--gold-bright);
}

.env-pill-btn.active {
  border-color: #fff0be;
  background: linear-gradient(180deg, #ffe7a8, #d89e3c);
  color: #231503;
  font-weight: 800;
}

.env-pill-btn:active {
  transform: scale(0.94);
}

.env-seal-row {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 6px;
  padding: 4px 0 2px;
}

.env-seal {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 4px 2px;
  border: none;
  background: transparent;
  color: var(--text-main);
  font-family: inherit;
  cursor: pointer;
  transition: transform 0.13s cubic-bezier(0.22, 1, 0.36, 1);
}

.env-seal:active {
  transform: scale(0.92);
}

.env-seal-ring {
  position: relative;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  border: 1.5px solid rgba(240, 202, 120, 0.44);
  background: radial-gradient(circle at 32% 26%, rgba(28, 52, 92, 0.85), rgba(8, 17, 34, 0.94));
  color: var(--gold-bright);
  box-shadow:
    inset 0 0 0 2.5px rgba(7, 15, 30, 0.68),
    0 6px 16px rgba(0, 0, 0, 0.38);
  transition: border-color 0.18s ease, background 0.22s ease, box-shadow 0.18s ease, transform 0.16s ease;
}

.env-seal:hover .env-seal-ring {
  border-color: #fff2c4;
  transform: translateY(-2px);
  box-shadow:
    inset 0 0 0 2.5px rgba(7, 15, 30, 0.5),
    0 8px 18px rgba(0, 0, 0, 0.45),
    0 0 14px rgba(240, 202, 120, 0.32);
}

.env-seal.pulsing .env-seal-ring::after {
  content: '';
  position: absolute;
  inset: -3px;
  border-radius: 50%;
  border: 1.5px solid #ffe9ad;
  pointer-events: none;
  animation: env-seal-ripple 0.36s ease-out forwards;
}

@keyframes env-seal-ripple {
  0% {
    opacity: 0.95;
    transform: scale(0.92);
  }
  100% {
    opacity: 0;
    transform: scale(1.36);
  }
}

.env-seal.aura-preset.active .env-seal-ring {
  border-color: var(--gold-bright);
  background: radial-gradient(circle at 32% 28%, rgba(235, 172, 62, 0.52), rgba(22, 32, 58, 0.92));
  box-shadow:
    inset 0 0 0 2.5px rgba(7, 15, 30, 0.52),
    0 0 14px rgba(240, 202, 120, 0.34);
}

.env-seal.aura-season-spring .env-seal-ring {
  border-color: rgba(110, 231, 183, 0.7);
  background: radial-gradient(circle at 32% 28%, rgba(34, 150, 108, 0.54), rgba(9, 24, 42, 0.92));
  color: #bbf7d0;
}

.env-seal.aura-season-summer .env-seal-ring {
  border-color: rgba(56, 189, 248, 0.7);
  background: radial-gradient(circle at 32% 28%, rgba(16, 140, 162, 0.56), rgba(9, 24, 44, 0.92));
  color: #bae6fd;
}

.env-seal.aura-season-autumn .env-seal-ring {
  border-color: rgba(251, 191, 36, 0.74);
  background: radial-gradient(circle at 32% 28%, rgba(196, 102, 28, 0.58), rgba(20, 24, 44, 0.92));
  color: #fde68a;
}

.env-seal.aura-season-winter .env-seal-ring {
  border-color: rgba(186, 230, 253, 0.74);
  background: radial-gradient(circle at 32% 28%, rgba(78, 122, 194, 0.58), rgba(10, 22, 46, 0.94));
  color: #e0f2fe;
}

.env-seal.aura-weather-light_rain .env-seal-ring,
.env-seal.aura-weather-thunderstorm .env-seal-ring {
  border-color: rgba(125, 211, 252, 0.74);
  background: radial-gradient(circle at 32% 28%, rgba(44, 96, 166, 0.6), rgba(10, 20, 40, 0.94));
  color: #bae6fd;
}

.env-seal.aura-weather-light_snow .env-seal-ring,
.env-seal.aura-weather-heavy_snow .env-seal-ring {
  border-color: rgba(224, 242, 254, 0.78);
  background: radial-gradient(circle at 32% 28%, rgba(126, 164, 216, 0.54), rgba(11, 22, 44, 0.94));
  color: #f0f9ff;
}

.env-seal.aura-festival.active .env-seal-ring {
  border-color: rgba(252, 165, 165, 0.78);
  background: radial-gradient(circle at 32% 28%, rgba(202, 44, 58, 0.6), rgba(22, 20, 44, 0.92));
  color: #fecaca;
}

.env-seal.aura-moon.active .env-seal-ring {
  border-color: var(--gold-bright);
  background: radial-gradient(circle at 32% 28%, rgba(68, 86, 162, 0.62), rgba(9, 18, 38, 0.94));
}

.env-seal.aura-lamp.active .env-seal-ring {
  border-color: #fff2be;
  background: radial-gradient(circle at 32% 28%, rgba(242, 178, 52, 0.68), rgba(26, 36, 62, 0.92));
  color: #fffbeb;
  box-shadow:
    inset 0 0 0 2.5px rgba(7, 15, 30, 0.45),
    0 0 16px rgba(253, 224, 71, 0.44);
}

.env-seal-val {
  font-size: 12px;
  font-weight: 800;
  color: #fff9eb;
  line-height: 1.2;
  white-space: nowrap;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.env-seal-sub {
  font-size: 10px;
  font-weight: 700;
  color: rgba(226, 232, 244, 0.55);
  line-height: 1;
}

.env-show-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(240, 202, 120, 0.14);
}

.env-show-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 32px;
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid rgba(240, 202, 120, 0.28);
  background: rgba(12, 26, 50, 0.72);
  color: var(--text-main);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 0.15s ease, background 0.15s ease, transform 0.1s ease;
}

.env-show-btn:hover {
  border-color: var(--gold);
  background: rgba(24, 48, 86, 0.9);
}

.env-show-btn.active {
  border-color: var(--gold-bright);
  background: linear-gradient(135deg, rgba(217, 152, 46, 0.36), rgba(30, 64, 118, 0.92));
  color: var(--gold-bright);
}

.env-show-btn:active {
  transform: scale(0.96);
}

@media (max-width: 760px) {
  .env-seal-row {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    row-gap: 10px;
  }

  .env-seal-ring {
    width: 44px;
    height: 44px;
  }

  .env-show-row {
    display: flex;
    flex-wrap: wrap;
  }

  .env-show-btn {
    flex: 1 1 110px;
  }
}
</style>
