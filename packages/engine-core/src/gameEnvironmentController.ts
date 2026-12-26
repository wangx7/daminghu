import type * as THREE from 'three';
import {
  FESTIVAL_ORDER,
  SCENE_PRESETS,
  WEATHER_ORDER,
  detectCurrentFestival,
  detectCurrentSeason,
  detectCurrentTimePeriod,
  normalizeTimePeriod,
  resolveLivingActivity,
  resolveSeasonForWeather,
  resolveWeatherForSeason,
  type FestivalKey,
  type LivingActivityState,
  type MoonPhaseKey,
  type SeasonKey,
  type TimePeriodKey,
  type WeatherKey,
} from '@daminghu/shared';
import type { GuofengBgmEngine } from './bgmEngine';
import { CHAORAN_FIREWORKS_VIEW, type ChaoranFireworksShow } from './chaoranFireworks';
import type { FestivalOverlay } from './festivals';
import { ensureSnowMeshesBuilt } from './legacy/collider.js';
import { SEASON_PALETTES } from './legacy/world.js';
import type { P2PRoomClient } from './p2pRoomClient';
import { bakeSnowCapBatches } from './staticBatcher';
import type { SurveyLandmarkLoader } from './survey/surveyLandmarks';

export const SEASONS_LIST: readonly SeasonKey[] = ['spring', 'summer', 'autumn', 'winter'];
export const MINGHU_SHOW_VIEW_POSE = { x: 185, z: -245, yaw: 0 } as const;

export interface GameEnvironmentHost {
  seasonIdx: number;
  weatherKey: WeatherKey;
  festivalKey: FestivalKey;
  activeScenePresetId: string | null;
  liveEnvironment: boolean;
  manualMoonPhase: MoonPhaseKey | null;
  snowCapsBatched: boolean;
  renderPaused: boolean;
  snowMeshes: THREE.Object3D[];
  voxelMat: THREE.MeshStandardMaterial | null;
  coreRefs: any;
  player: any;
  world: any;
  vegetation: any;
  water: any;
  weather: any;
  sky: any;
  sound: any;
  bgm: GuofengBgmEngine;
  festivals: FestivalOverlay | null;
  surveyLandmarks: SurveyLandmarkLoader | null;
  chaoranFireworks: ChaoranFireworksShow;
  minghuShow: any;
  room: P2PRoomClient;
  boundUnlockAudio(): void;
  syncBgmScene(): void;
  prepareForTeleport?(): void;
  renderSingleFrame(): void;
  emitHud(force?: boolean): void;
  onNotice?: (title: string, body: string) => void;
}

export function getEnvLivingActivity(host: GameEnvironmentHost): LivingActivityState {
  const period = normalizeTimePeriod(host.sky?.mode) ?? 'morning';
  return resolveLivingActivity(period, host.weatherKey);
}

export function applyEnvFestivalMoonAndOverlay(host: GameEnvironmentHost, festival: FestivalKey): void {
  host.festivalKey = festival;
  host.festivals?.setFestival(festival);
  const isMidAutumn = festival === 'mid_autumn';
  host.sky?.syncAstronomy({
    season: SEASONS_LIST[host.seasonIdx],
    liveAstronomy: host.liveEnvironment && !host.manualMoonPhase && !isMidAutumn,
    manualMoonPhase: isMidAutumn ? 'full' : host.manualMoonPhase,
    moonScaleBoost: isMidAutumn ? 1.55 : 1.0,
    moonWarmTint: isMidAutumn ? 0.72 : 0.0,
  });
}

/**
 * 济南大明湖恒温泉水冬季不结冰，仅随冬日昼夜与降雪温差在湖面低空升腾漂浮氤氲水汽
 */
export function syncEnvSpringLakeSteam(host: GameEnvironmentHost): void {
  if (!host.water?.uniforms) return;
  const season = SEASONS_LIST[host.seasonIdx];
  const mode = normalizeTimePeriod(host.sky?.mode) ?? 'morning';
  let steam = 0.0;
  if (season === 'winter') {
    const byMode: Record<TimePeriodKey, number> = {
      dawn: 0.95,
      morning: 0.78,
      noon: 0.58,
      sunset: 0.78,
      evening: 0.86,
      midnight: 0.9,
    };
    steam = byMode[mode];
    if (host.weatherKey === 'light_snow') steam = Math.min(1.0, steam + 0.12);
    else if (host.weatherKey === 'heavy_snow') steam = Math.min(1.0, steam + 0.22);
  } else if (season === 'spring' && (mode === 'dawn' || host.weatherKey === 'light_rain')) {
    steam = 0.24;
  }
  host.water.uniforms.uSteamFactor.value = steam;
  host.weather?.setSteamIntensity?.(steam);
}

export function applyEnvSeasonSnow(host: GameEnvironmentHost, season: SeasonKey): void {
  const isWinter = season === 'winter';
  syncEnvSpringLakeSteam(host);
  if (isWinter) {
    ensureSnowMeshesBuilt(host.snowMeshes);
    if (!host.snowCapsBatched && host.coreRefs?.districtGroup) {
      host.snowCapsBatched = true;
      bakeSnowCapBatches(host.coreRefs.districtGroup, host.snowMeshes, 256);
    }
  }
  for (const sm of host.snowMeshes) sm.visible = isWinter;
  host.surveyLandmarks?.setWinter(isWinter);
}

export function setEnvSeason(
  host: GameEnvironmentHost,
  season: SeasonKey,
  opts?: { keepPreset?: boolean; keepWeather?: boolean; silent?: boolean; targetSnowfall?: boolean },
): SeasonKey {
  const idx = SEASONS_LIST.indexOf(season);
  if (idx < 0) return SEASONS_LIST[host.seasonIdx];
  host.seasonIdx = idx;
  if (!opts?.keepPreset) {
    host.activeScenePresetId = null;
    host.liveEnvironment = false;
  }
  if (!opts?.keepWeather) {
    const coerced = resolveWeatherForSeason(season, host.weatherKey);
    if (coerced !== host.weatherKey) {
      host.weatherKey = coerced;
      host.weather.setWeather(coerced);
      host.sky.setWeather(coerced);
      host.sound.setWeather(coerced);
    }
  }
  const palette = SEASON_PALETTES[season];
  if (!palette?.showLotus && host.player.sittingSeat?.type === 'lotus') {
    host.player.sittingSeat = null;
    host.player.velY = 4.2;
    host.player.onGround = false;
  }
  const wantSnowfall =
    opts?.targetSnowfall !== undefined
      ? opts.targetSnowfall
      : season === 'winter' && (host.weatherKey === 'light_snow' || host.weatherKey === 'heavy_snow');
  if (typeof host.world.setSeasonAndSnowfall === 'function') {
    host.world.setSeasonAndSnowfall(season, wantSnowfall, host.player.pos.x, host.player.pos.z);
  } else {
    host.world.setSeason(season, host.player.pos.x, host.player.pos.z);
    host.world.setSnowfall?.(wantSnowfall, host.player.pos.x, host.player.pos.z);
  }
  host.vegetation.setSeason(season);
  host.weather.setSeason(season);
  if (!opts?.silent) {
    host.sky.syncAstronomy({ season, liveAstronomy: host.liveEnvironment });
  }
  applyEnvSeasonSnow(host, season);
  host.sky.invalidateShadow();
  if (!opts?.silent) {
    if (host.renderPaused) host.renderSingleFrame();
    host.emitHud();
  }
  return season;
}

export function setEnvTimeMode(
  host: GameEnvironmentHost,
  mode: TimePeriodKey,
  opts?: { keepPreset?: boolean; silent?: boolean },
): string {
  if (!opts?.keepPreset) {
    host.activeScenePresetId = null;
    host.liveEnvironment = false;
  }
  host.sky.setMode(mode, { season: SEASONS_LIST[host.seasonIdx], preserveLive: host.liveEnvironment });
  const activity = getEnvLivingActivity(host);
  if (!host.chaoranFireworks.active && !host.minghuShow.active) {
    host.sky.setChaoranLit(activity.defaultChaoranLit);
  }
  if (!opts?.silent) {
    syncEnvSpringLakeSteam(host);
    host.syncBgmScene();
    if (host.renderPaused) host.renderSingleFrame();
    host.emitHud();
  }
  return host.sky.getModeName();
}

export function cycleEnvTime(host: GameEnvironmentHost): string {
  host.activeScenePresetId = null;
  host.liveEnvironment = false;
  const label = host.sky.cycleMode();
  const activity = getEnvLivingActivity(host);
  if (!host.chaoranFireworks.active && !host.minghuShow.active) {
    host.sky.setChaoranLit(activity.defaultChaoranLit);
  }
  syncEnvSpringLakeSteam(host);
  host.syncBgmScene();
  host.bgm.playUiClick();
  if (host.renderPaused) host.renderSingleFrame();
  host.emitHud();
  return label;
}

export function setEnvWeather(
  host: GameEnvironmentHost,
  weather: WeatherKey,
  opts?: { keepPreset?: boolean; silent?: boolean },
): WeatherKey {
  if (!opts?.keepPreset) {
    host.activeScenePresetId = null;
    host.liveEnvironment = false;
  }
  const wantSnowfall = weather === 'light_snow' || weather === 'heavy_snow';
  const targetSeason = resolveSeasonForWeather(SEASONS_LIST[host.seasonIdx], weather);
  if (targetSeason !== SEASONS_LIST[host.seasonIdx]) {
    setEnvSeason(host, targetSeason, {
      keepPreset: true,
      keepWeather: true,
      silent: opts?.silent,
      targetSnowfall: wantSnowfall,
    });
  }
  host.weatherKey = weather;
  host.weather.setWeather(weather);
  host.sky.setWeather(weather);
  host.sound.setWeather(weather);
  host.world.setSnowfall?.(
    wantSnowfall,
    host.player.pos.x,
    host.player.pos.z,
  );
  if (weather === 'thunderstorm') {
    if (host.chaoranFireworks.active) host.chaoranFireworks.toggle();
    if (host.minghuShow.active) host.minghuShow.toggle();
  }
  if (host.voxelMat) {
    host.voxelMat.roughness = weather === 'thunderstorm' ? 0.62 : weather === 'light_rain' ? 0.72 : 0.88;
  }
  if (!opts?.silent) {
    syncEnvSpringLakeSteam(host);
    if (host.renderPaused) host.renderSingleFrame();
    host.emitHud();
  }
  return weather;
}

export function cycleEnvWeather(host: GameEnvironmentHost): WeatherKey {
  const idx = WEATHER_ORDER.indexOf(host.weatherKey);
  const next = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
  setEnvWeather(host, next);
  host.bgm.playUiClick();
  return next;
}

export function setEnvFestival(
  host: GameEnvironmentHost,
  festival: FestivalKey,
  opts?: { keepPreset?: boolean },
): FestivalKey {
  if (!opts?.keepPreset) {
    host.activeScenePresetId = null;
    host.liveEnvironment = false;
  }
  applyEnvFestivalMoonAndOverlay(host, festival);
  if (host.renderPaused) host.renderSingleFrame();
  host.emitHud();
  return festival;
}

export function cycleEnvFestival(host: GameEnvironmentHost): FestivalKey {
  const idx = FESTIVAL_ORDER.indexOf(host.festivalKey);
  const next = FESTIVAL_ORDER[(idx + 1) % FESTIVAL_ORDER.length];
  setEnvFestival(host, next);
  host.bgm.playUiClick();
  return next;
}

export function setEnvMoonPhase(
  host: GameEnvironmentHost,
  phase: MoonPhaseKey | null,
  opts?: { keepPreset?: boolean },
): void {
  if (!opts?.keepPreset) {
    host.activeScenePresetId = null;
    host.liveEnvironment = false;
  }
  host.manualMoonPhase = phase;
  applyEnvFestivalMoonAndOverlay(host, host.festivalKey);
  if (host.renderPaused) host.renderSingleFrame();
  host.emitHud();
}

export function applyEnvScenePreset(host: GameEnvironmentHost, presetId: string): boolean {
  const preset = SCENE_PRESETS.find((p) => p.id === presetId);
  if (!preset) return false;
  host.activeScenePresetId = preset.id;
  host.liveEnvironment = false;
  host.manualMoonPhase = preset.moonPhase ?? null;

  const wantSnowfall = preset.season === 'winter' && (preset.weather === 'light_snow' || preset.weather === 'heavy_snow');
  setEnvSeason(host, preset.season, { keepPreset: true, keepWeather: true, silent: true, targetSnowfall: wantSnowfall });
  setEnvTimeMode(host, preset.timePeriod, { keepPreset: true, silent: true });
  setEnvWeather(host, preset.weather, { keepPreset: true, silent: true });
  applyEnvFestivalMoonAndOverlay(host, preset.festival);
  host.sky.setChaoranLit(preset.chaoranLit);
  syncEnvSpringLakeSteam(host);
  host.syncBgmScene();
  host.bgm.playUiClick();
  if (host.renderPaused) host.renderSingleFrame();
  host.onNotice?.(`明湖八景 · ${preset.name}`, preset.subtitle);
  host.emitHud(true);
  return true;
}

export function resetEnvToLive(host: GameEnvironmentHost): void {
  const now = new Date();
  host.activeScenePresetId = null;
  host.liveEnvironment = true;
  host.manualMoonPhase = null;
  const liveSeason = detectCurrentSeason(now);
  const livePeriod = detectCurrentTimePeriod(now);
  const liveFestival = detectCurrentFestival(now);

  setEnvSeason(host, liveSeason, { keepPreset: true, keepWeather: true, silent: true, targetSnowfall: false });
  host.weatherKey = 'clear';
  host.weather.setWeather('clear');
  host.sky.setWeather('clear');
  host.sound.setWeather('clear');
  if (host.voxelMat) host.voxelMat.roughness = 0.88;
  host.sky.setMode(livePeriod, { preserveLive: true, season: liveSeason, date: now });
  applyEnvFestivalMoonAndOverlay(host, liveFestival);
  const activity = getEnvLivingActivity(host);
  host.sky.setChaoranLit(activity.defaultChaoranLit);
  syncEnvSpringLakeSteam(host);
  host.syncBgmScene();
  host.bgm.playUiClick();
  if (host.renderPaused) host.renderSingleFrame();
  host.onNotice?.('此刻大明湖', '已同步济南实时天象、月相与四季节气');
  host.emitHud(true);
}

export function toggleEnvChaoranLight(host: GameEnvironmentHost): boolean {
  const next = !host.sky.chaoranLit;
  if (next && host.sky.mode !== 'evening' && host.sky.mode !== 'midnight') {
    host.sky.setMode('evening', { season: SEASONS_LIST[host.seasonIdx] });
  }
  host.sky.setChaoranLit(next);
  syncEnvSpringLakeSteam(host);
  host.syncBgmScene();
  host.bgm.playUiClick();
  if (host.renderPaused) host.renderSingleFrame();
  host.onNotice?.('超然楼', next ? '华灯初上，超然楼已点亮！' : '已关闭超然楼夜景灯光');
  host.emitHud();
  return next;
}

export function toggleEnvChaoranFireworks(host: GameEnvironmentHost): boolean {
  if (host.room.isCombatMatch && !host.chaoranFireworks.active) {
    host.onNotice?.('对战公平', '联机对战进行中不可触发烟花秀瞬移！');
    return false;
  }
  host.boundUnlockAudio();
  const active = host.chaoranFireworks.toggle();
  if (active) {
    host.sky.setMode('evening', { season: SEASONS_LIST[host.seasonIdx] });
    host.sky.setChaoranLit(true);
    syncEnvSpringLakeSteam(host);
    if (
      Math.hypot(host.player.pos.x - CHAORAN_FIREWORKS_VIEW.x, host.player.pos.z - CHAORAN_FIREWORKS_VIEW.z) > 150
    ) {
      host.prepareForTeleport?.();
      host.player.teleport(CHAORAN_FIREWORKS_VIEW.x, CHAORAN_FIREWORKS_VIEW.z, CHAORAN_FIREWORKS_VIEW.yaw);
      host.world.primeAround(512, -70, 3);
    }
    host.player.camPitch = -0.34;
    if (typeof host.player.camDist === 'number') {
      host.player.camDist = Math.max(host.player.camDist, 14);
    }
    host.onNotice?.('🎆 东风夜放花千树 · 大明湖烟花秀', '星夜华灯已点亮，更吹落、星如雨！（按 K 开关）');
  }
  host.syncBgmScene();
  host.emitHud();
  return active;
}

export function toggleEnvMinghuShow(host: GameEnvironmentHost): boolean {
  if (host.room.isCombatMatch && !host.minghuShow.active) {
    host.onNotice?.('对战公平', '联机对战进行中不可触发明湖秀瞬移！');
    return false;
  }
  const active = host.minghuShow.toggle();
  if (active) {
    host.sky.setMode('evening', { season: SEASONS_LIST[host.seasonIdx] });
    host.sky.setChaoranLit(true);
    syncEnvSpringLakeSteam(host);
    if (Math.hypot(host.player.pos.x - MINGHU_SHOW_VIEW_POSE.x, host.player.pos.z - MINGHU_SHOW_VIEW_POSE.z) > 160) {
      host.prepareForTeleport?.();
      host.player.teleport(MINGHU_SHOW_VIEW_POSE.x, MINGHU_SHOW_VIEW_POSE.z, MINGHU_SHOW_VIEW_POSE.yaw);
      host.world.primeAround(MINGHU_SHOW_VIEW_POSE.x, MINGHU_SHOW_VIEW_POSE.z + 50, 3);
    }
  }
  host.syncBgmScene();
  host.emitHud();
  return active;
}
