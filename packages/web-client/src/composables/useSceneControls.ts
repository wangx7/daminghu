import { computed } from 'vue';
import {
  FESTIVAL_LABELS,
  FESTIVAL_ORDER,
  MOON_PHASE_LABELS,
  SCENE_PRESETS,
  SEASON_LABELS,
  SEASON_ORDER,
  TIME_PERIOD_LABELS,
  TIME_PERIOD_ORDER,
  WEATHER_LABELS,
  WEATHER_ORDER,
  type FestivalKey,
  type MoonPhaseKey,
  type SeasonKey,
  type TimePeriodKey,
  type WeatherKey,
} from '@daminghu/shared';
import type { DamingLakeGame } from '@daminghu/engine-core';
import { useGameStore } from '../stores/gameStore';
import type { HudIconName } from '../utils/hudIcons';

export const MOON_CYCLE_OPTIONS: ReadonlyArray<{
  key: MoonPhaseKey | null;
  label: string;
}> = [
  { key: null, label: '真实月相' },
  { key: 'new', label: '新月星河' },
  { key: 'waxing_crescent', label: MOON_PHASE_LABELS.waxing_crescent },
  { key: 'first_quarter', label: MOON_PHASE_LABELS.first_quarter },
  { key: 'waxing_gibbous', label: MOON_PHASE_LABELS.waxing_gibbous },
  { key: 'full', label: MOON_PHASE_LABELS.full },
  { key: 'waning_gibbous', label: MOON_PHASE_LABELS.waning_gibbous },
  { key: 'last_quarter', label: MOON_PHASE_LABELS.last_quarter },
  { key: 'waning_crescent', label: MOON_PHASE_LABELS.waning_crescent },
];

export const TIME_SHORT_LABELS: Record<TimePeriodKey, string> = {
  dawn: '破晓',
  morning: '晴岚',
  noon: '碧波',
  sunset: '晚照',
  evening: '华灯',
  midnight: '星河',
};

const SEASON_ICON_MAP: Record<SeasonKey, HudIconName> = {
  spring: 'sprout',
  summer: 'lotus',
  autumn: 'maple',
  winter: 'snowflake',
};

const WEATHER_ICON_MAP: Record<WeatherKey, HudIconName> = {
  clear: 'sun',
  light_rain: 'cloud-rain',
  thunderstorm: 'cloud-storm',
  light_snow: 'snowflake',
  heavy_snow: 'snowflake',
};

export function useSceneControls(getGame: () => DamingLakeGame | null) {
  const store = useGameStore();

  const currentSeason = computed<SeasonKey>(() => store.hud.season);
  const seasonIndex = computed(() => Math.max(0, SEASON_ORDER.indexOf(currentSeason.value)));
  const seasonLabel = computed(() => SEASON_LABELS[currentSeason.value]);
  const seasonIcon = computed<HudIconName>(() => SEASON_ICON_MAP[currentSeason.value]);

  const currentTimePeriod = computed<TimePeriodKey>(() => {
    const raw = store.hud.timePeriod;
    return raw && raw in TIME_PERIOD_LABELS ? (raw as TimePeriodKey) : 'noon';
  });
  const timeIndex = computed(() => Math.max(0, TIME_PERIOD_ORDER.indexOf(currentTimePeriod.value)));
  const timeLabel = computed(() => TIME_PERIOD_LABELS[currentTimePeriod.value]);
  const timeShortLabel = computed(() => TIME_SHORT_LABELS[currentTimePeriod.value]);

  const currentWeather = computed<WeatherKey>(() => store.hud.weather || 'clear');
  const weatherIndex = computed(() => Math.max(0, WEATHER_ORDER.indexOf(currentWeather.value)));
  const weatherLabel = computed(() => WEATHER_LABELS[currentWeather.value]);
  const weatherIcon = computed<HudIconName>(() => {
    if (
      currentWeather.value === 'clear' &&
      (currentTimePeriod.value === 'evening' || currentTimePeriod.value === 'midnight')
    ) {
      return 'moon';
    }
    return WEATHER_ICON_MAP[currentWeather.value];
  });

  const currentFestival = computed<FestivalKey>(() => store.hud.festival || 'none');
  const festivalIndex = computed(() => Math.max(0, FESTIVAL_ORDER.indexOf(currentFestival.value)));
  const festivalLabel = computed(() => FESTIVAL_LABELS[currentFestival.value]);

  const activePresetIndex = computed(() =>
    SCENE_PRESETS.findIndex((preset) => preset.id === store.hud.scenePresetId),
  );
  const activePreset = computed(() =>
    activePresetIndex.value >= 0 ? SCENE_PRESETS[activePresetIndex.value] : null,
  );
  const presetDisplayTitle = computed(() => {
    if (activePreset.value) return activePreset.value.name;
    return store.hud.liveEnvironment ? '此刻实景' : '自由调景';
  });

  const moonCycleIndex = computed(() => {
    const manual = store.hud.manualMoonPhase ?? null;
    const idx = MOON_CYCLE_OPTIONS.findIndex((m) => m.key === manual);
    return idx >= 0 ? idx : 0;
  });
  const moonLabel = computed(() => {
    const opt = MOON_CYCLE_OPTIONS[moonCycleIndex.value];
    if (opt.key === null) {
      return store.hud.moonPhaseLabel ? `实景·${store.hud.moonPhaseLabel}` : '真实月相';
    }
    return opt.label;
  });
  const effectiveMoonPhase = computed<MoonPhaseKey>(
    () => store.hud.manualMoonPhase ?? store.hud.moonPhaseKey ?? 'full',
  );

  const astroSummary = computed(
    () =>
      `${store.hud.solarTerm || '明湖'} · 昼${store.hud.dayLengthLabel || '12时'} · ${store.hud.moonPhaseLabel || '明月'}`,
  );

  const sceneCaption = computed(() => {
    if (activePreset.value) return `${activePreset.value.name}：${activePreset.value.subtitle}`;
    if (store.hud.liveEnvironment) return `已同步济南实时天象 · ${astroSummary.value}`;
    const festSuffix = currentFestival.value !== 'none' ? ` · ${festivalLabel.value}` : '';
    return `${seasonLabel.value} · ${timeLabel.value} · ${weatherLabel.value}${festSuffix}`;
  });

  function cyclePreset() {
    const nextIdx = (activePresetIndex.value + 1) % SCENE_PRESETS.length;
    getGame()?.applyScenePreset(SCENE_PRESETS[nextIdx].id);
  }

  function rollRandomScene() {
    const candidates = SCENE_PRESETS.filter((p) => p.id !== store.hud.scenePresetId);
    const pool = candidates.length > 0 ? candidates : SCENE_PRESETS;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    getGame()?.applyScenePreset(picked.id);
  }

  function cycleSeason() {
    getGame()?.cycleSeason();
  }

  function cycleTime() {
    getGame()?.cycleTime();
  }

  function selectTimePeriod(tp: TimePeriodKey) {
    if (tp === currentTimePeriod.value) return;
    getGame()?.setTimeMode(tp);
  }

  function cycleWeather() {
    getGame()?.cycleWeather();
  }

  function cycleFestival() {
    getGame()?.cycleFestival();
  }

  function cycleMoonPhase() {
    const nextIdx = (moonCycleIndex.value + 1) % MOON_CYCLE_OPTIONS.length;
    getGame()?.setMoonPhase(MOON_CYCLE_OPTIONS[nextIdx].key);
  }

  function toggleChaoranLight() {
    getGame()?.toggleChaoranLight();
  }

  function resetLive() {
    getGame()?.resetToLiveEnvironment();
  }

  return {
    store,
    currentSeason,
    seasonIndex,
    seasonLabel,
    seasonIcon,
    seasonTotal: SEASON_ORDER.length,
    currentTimePeriod,
    timeIndex,
    timeLabel,
    timeShortLabel,
    timeTotal: TIME_PERIOD_ORDER.length,
    currentWeather,
    weatherIndex,
    weatherLabel,
    weatherIcon,
    weatherTotal: WEATHER_ORDER.length,
    currentFestival,
    festivalIndex,
    festivalLabel,
    festivalTotal: FESTIVAL_ORDER.length,
    activePresetIndex,
    activePreset,
    presetDisplayTitle,
    presetTotal: SCENE_PRESETS.length,
    moonCycleIndex,
    moonLabel,
    effectiveMoonPhase,
    moonTotal: MOON_CYCLE_OPTIONS.length,
    astroSummary,
    sceneCaption,
    cyclePreset,
    rollRandomScene,
    cycleSeason,
    cycleTime,
    selectTimePeriod,
    cycleWeather,
    cycleFestival,
    cycleMoonPhase,
    toggleChaoranLight,
    resetLive,
  };
}
