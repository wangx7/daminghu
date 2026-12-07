import {
  computeJinanAstronomy,
  gregorianToLunar,
  type JinanAstronomySnapshot,
  type MoonPhaseKey,
} from './astronomy';
import type { SeasonKey, SkinId } from './skins';

/**
 * 6 大精华时相（锚定济南真实日出日落，底层连续对应 12 时辰）：
 * - dawn: 卯时破晓（日出）
 * - morning: 辰巳晴岚（上午）
 * - noon: 午未碧波（中午）
 * - sunset: 申酉晚照（夕阳晚霞）
 * - evening: 戌亥华灯（晚上人出来的时候：超然楼亮灯、夜市热闹）
 * - midnight: 子丑星河（晚上睡觉的时候：超然楼熄灯、人迹归静、繁星月华）
 */
export type TimePeriodKey = 'dawn' | 'morning' | 'noon' | 'sunset' | 'evening' | 'midnight';

export type WeatherKey = 'clear' | 'light_rain' | 'thunderstorm' | 'light_snow' | 'heavy_snow';

export type FestivalKey =
  | 'none'
  | 'spring_festival'
  | 'new_year'
  | 'dragon_boat'
  | 'mid_autumn'
  | 'national_day';

export const SEASON_ORDER: readonly SeasonKey[] = ['spring', 'summer', 'autumn', 'winter'] as const;

export const SEASON_LABELS: Record<SeasonKey, string> = {
  spring: '春风柳絮',
  summer: '荷风盛夏',
  autumn: '秋水红枫',
  winter: '大明雪韵',
};

export const SEASON_SKIN_MAP: Record<SeasonKey, SkinId> = {
  spring: 'spring_willow',
  summer: 'summer_lotus',
  autumn: 'autumn_maple',
  winter: 'winter_snow',
};

export const TIME_PERIOD_ORDER: readonly TimePeriodKey[] = [
  'dawn',
  'morning',
  'noon',
  'sunset',
  'evening',
  'midnight',
] as const;

export const TIME_PERIOD_LABELS: Record<TimePeriodKey, string> = {
  dawn: '卯时 · 破晓',
  morning: '辰巳 · 晴岚',
  noon: '午未 · 碧波',
  sunset: '申酉 · 晚照',
  evening: '戌亥 · 华灯',
  midnight: '子丑 · 星河',
};

export const WEATHER_ORDER: readonly WeatherKey[] = [
  'clear',
  'light_rain',
  'thunderstorm',
  'light_snow',
  'heavy_snow',
] as const;

export const WEATHER_LABELS: Record<WeatherKey, string> = {
  clear: '晴朗',
  light_rain: '烟雨小雨',
  thunderstorm: '雷雨交加',
  light_snow: '微雪飘零',
  heavy_snow: '鹅毛大雪',
};

export const FESTIVAL_ORDER: readonly FestivalKey[] = [
  'none',
  'spring_festival',
  'new_year',
  'dragon_boat',
  'mid_autumn',
  'national_day',
] as const;

export const FESTIVAL_LABELS: Record<FestivalKey, string> = {
  none: '日常明湖',
  spring_festival: '春节灯会',
  new_year: '元旦迎新',
  dragon_boat: '端午龙舟',
  mid_autumn: '中秋赏月',
  national_day: '国庆华章',
};

export interface ScenePreset {
  id: string;
  name: string;
  subtitle: string;
  season: SeasonKey;
  timePeriod: TimePeriodKey;
  weather: WeatherKey;
  festival: FestivalKey;
  moonPhase?: MoonPhaseKey;
  chaoranLit: boolean;
}

/**
 * 大明湖八景 · 一键精华预设（基于济南实景提炼的 8 张封面级构图）
 */
export const SCENE_PRESETS: readonly ScenePreset[] = [
  {
    id: 'spring_mist',
    name: '柳岸春烟',
    subtitle: '鹅黄垂柳 · 镜面春水 · 江南烟雨',
    season: 'spring',
    timePeriod: 'dawn',
    weather: 'light_rain',
    festival: 'none',
    chaoranLit: false,
  },
  {
    id: 'summer_dragon_boat',
    name: '明湖端午',
    subtitle: '满塘碧荷 · 晴空龙舟 · 鼓声破浪',
    season: 'summer',
    timePeriod: 'morning',
    weather: 'clear',
    festival: 'dragon_boat',
    chaoranLit: false,
  },
  {
    id: 'summer_storm',
    name: '骤雨惊雷',
    subtitle: '黑云压湖 · 电闪雷鸣 · 荷浪翻涌',
    season: 'summer',
    timePeriod: 'noon',
    weather: 'thunderstorm',
    festival: 'none',
    chaoranLit: false,
  },
  {
    id: 'autumn_sunset',
    name: '汇波晚照',
    subtitle: '银杏铺金 · 火烧晚霞 · 万道碎金',
    season: 'autumn',
    timePeriod: 'sunset',
    weather: 'clear',
    festival: 'none',
    chaoranLit: false,
  },
  {
    id: 'mid_autumn_moon',
    name: '明湖秋月',
    subtitle: '超级满月 · 荷灯漂水 · 超然华灯',
    season: 'autumn',
    timePeriod: 'evening',
    weather: 'clear',
    festival: 'mid_autumn',
    moonPhase: 'full',
    chaoranLit: true,
  },
  {
    id: 'winter_clear_snow',
    name: '雪后初晴',
    subtitle: '白雪红墙 · 不冻泉湖 · 晨雾氤氲',
    season: 'winter',
    timePeriod: 'dawn',
    weather: 'clear',
    festival: 'none',
    chaoranLit: false,
  },
  {
    id: 'winter_snow_night',
    name: '雪夜超然',
    subtitle: '鹅毛大雪 · 新春红灯 · 泉雾映金楼',
    season: 'winter',
    timePeriod: 'evening',
    weather: 'heavy_snow',
    festival: 'spring_festival',
    moonPhase: 'waxing_gibbous',
    chaoranLit: true,
  },
  {
    id: 'midnight_starlight',
    name: '枕水星河',
    subtitle: '夜阑归寝 · 繁星垂湖 · 静谧泉城',
    season: 'autumn',
    timePeriod: 'midnight',
    weather: 'clear',
    festival: 'none',
    moonPhase: 'new',
    chaoranLit: false,
  },
] as const;

export interface LivingActivityState {
  /** 行人活跃比例 0..1 */
  pedestrianRatio: number;
  /** 泉水叮铛车是否正常运行（深夜归寝停运） */
  busActive: boolean;
  /** 观光车巡航速度倍率 */
  busSpeedScale: number;
  /** 环湖路灯/亭台灯带亮度比例 0..1 */
  lampIntensity: number;
  /** 此时段超然楼是否应默认亮灯 */
  defaultChaoranLit: boolean;
  /** 是否处于夜间视觉状态 */
  isNight: boolean;
}

/**
 * 兼容旧档位名（afternoon -> noon, night -> evening）
 */
export function normalizeTimePeriod(raw: string | null | undefined): TimePeriodKey | null {
  if (!raw) return null;
  if (raw === 'afternoon') return 'noon';
  if (raw === 'night') return 'evening';
  if ((TIME_PERIOD_ORDER as readonly string[]).includes(raw)) {
    return raw as TimePeriodKey;
  }
  return null;
}

/**
 * 按现实月份（北半球气象四季：3-5月春、6-8月夏、9-11月秋、12-2月冬）推算默认季节
 */
export function detectCurrentSeason(date: Date = new Date()): SeasonKey {
  const month = date.getMonth() + 1;
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  if (month >= 9 && month <= 11) return 'autumn';
  return 'winter';
}

export function getSkinForSeason(season: SeasonKey): SkinId {
  return SEASON_SKIN_MAP[season];
}

export function detectDefaultSkinId(date: Date = new Date()): SkinId {
  return getSkinForSeason(detectCurrentSeason(date));
}

/**
 * 锚定济南实测经纬度（36.67°N, 117.02°E）当日真实日出日落，推算当前 6 大精华时相：
 * 夏至昼长夜短（04:53 日出 / 19:34 日落），冬至昼短夜长（07:23 日出 / 17:01 日落）。
 */
export function detectCurrentTimePeriod(
  date: Date = new Date(),
  astro?: JinanAstronomySnapshot,
): TimePeriodKey {
  const snap = astro ?? computeJinanAstronomy(date);
  const h = snap.localHour;
  const { sunriseHour, solarNoonHour, sunsetHour, chaoranLightOffHour } = snap;

  const dawnStart = sunriseHour - 0.5;
  const dawnEnd = sunriseHour + 1.0;
  const morningEnd = solarNoonHour - 1.5;
  const sunsetStart = sunsetHour - 1.2;
  const eveningStart = sunsetHour + 0.35;

  if (h >= dawnStart && h < dawnEnd) return 'dawn';
  if (h >= dawnEnd && h < morningEnd) return 'morning';
  if (h >= morningEnd && h < sunsetStart) return 'noon';
  if (h >= sunsetStart && h < eveningStart) return 'sunset';
  if (h >= eveningStart && h < chaoranLightOffHour) return 'evening';
  return 'midnight';
}

/**
 * 返回手动切换至某季节时的代表性节气日期（春清明、夏夏至、秋霜降、冬冬至），
 * 让切季即刻呈现济南真实的昼长夜短与正午太阳高度角差异。
 */
export function getRepresentativeDateForSeason(season: SeasonKey, year = new Date().getFullYear()): Date {
  switch (season) {
    case 'spring':
      return new Date(year, 3, 10, 12, 0, 0); // 4月10日 清明后
    case 'summer':
      return new Date(year, 5, 22, 12, 0, 0); // 6月22日 夏至（昼长夜短）
    case 'autumn':
      return new Date(year, 9, 15, 12, 0, 0); // 10月15日 秋高气爽
    case 'winter':
      return new Date(year, 11, 22, 12, 0, 0); // 12月22日 冬至（昼短夜长）
  }
}

/**
 * 返回手动选择某精华时相时，对应该日期真实日出日落的代表性时刻（北京时间小时）
 */
export function getRepresentativeHourForPeriod(
  period: TimePeriodKey,
  date: Date = new Date(),
): number {
  const snap = computeJinanAstronomy(date, 12);
  switch (period) {
    case 'dawn':
      return snap.sunriseHour + 0.18;
    case 'morning':
      return snap.sunriseHour + (snap.solarNoonHour - snap.sunriseHour) * 0.45;
    case 'noon':
      return snap.solarNoonHour;
    case 'sunset':
      return snap.sunsetHour - 0.25;
    case 'evening':
      return Math.min(21.2, Math.max(snap.sunsetHour + 1.15, 19.6));
    case 'midnight':
      return 1.25;
  }
}

/**
 * 根据公历与精确农历自动检测大明湖 5 大传统/国民节庆
 */
export function detectCurrentFestival(date: Date = new Date()): FestivalKey {
  const gm = date.getMonth() + 1;
  const gd = date.getDate();

  // 元旦（12月31日 ~ 1月2日）
  if ((gm === 12 && gd === 31) || (gm === 1 && gd <= 2)) {
    return 'new_year';
  }
  // 国庆黄金周（10月1日 ~ 10月7日）
  if (gm === 10 && gd >= 1 && gd <= 7) {
    return 'national_day';
  }

  const lunar = gregorianToLunar(date);
  if (!lunar.isLeap) {
    // 春节与迎春花灯会（腊月廿八 ~ 正月十五元宵）
    if ((lunar.month === 12 && lunar.day >= 28) || (lunar.month === 1 && lunar.day <= 15)) {
      return 'spring_festival';
    }
    // 端午龙舟（五月初四 ~ 初六）
    if (lunar.month === 5 && lunar.day >= 4 && lunar.day <= 6) {
      return 'dragon_boat';
    }
    // 中秋赏月（八月十四 ~ 十六）
    if (lunar.month === 8 && lunar.day >= 14 && lunar.day <= 16) {
      return 'mid_autumn';
    }
  }

  return 'none';
}

/**
 * 实事求是气候防穿帮联动：根据所选天气校正季节（例如选鹅毛大雪自动归冬季、选雷雨归盛夏）
 */
export function resolveSeasonForWeather(currentSeason: SeasonKey, weather: WeatherKey): SeasonKey {
  if (weather === 'light_snow' || weather === 'heavy_snow') {
    return 'winter';
  }
  if (weather === 'thunderstorm' && currentSeason === 'winter') {
    return 'summer';
  }
  if (weather === 'light_rain' && currentSeason === 'winter') {
    return 'spring';
  }
  return currentSeason;
}

/**
 * 切换季节时，如果当前天气与目标季节冲突（例如从冬雪切到盛夏），自动平滑归位到合理天气
 */
export function resolveWeatherForSeason(targetSeason: SeasonKey, currentWeather: WeatherKey): WeatherKey {
  if (targetSeason !== 'winter' && (currentWeather === 'light_snow' || currentWeather === 'heavy_snow')) {
    return 'clear';
  }
  if (targetSeason === 'winter' && (currentWeather === 'light_rain' || currentWeather === 'thunderstorm')) {
    return currentWeather === 'thunderstorm' ? 'heavy_snow' : 'light_snow';
  }
  return currentWeather;
}

/**
 * 计算当前时相与天气下的活体生态参数（行人作息、叮铛车运营、景观灯光、超然楼默认亮熄灯）
 */
export function resolveLivingActivity(
  period: TimePeriodKey,
  weather: WeatherKey = 'clear',
): LivingActivityState {
  const basePed: Record<TimePeriodKey, number> = {
    dawn: 0.38,
    morning: 0.78,
    noon: 1.0,
    sunset: 0.88,
    evening: 0.85,
    midnight: 0.04,
  };
  const weatherPedScale: Record<WeatherKey, number> = {
    clear: 1.0,
    light_rain: 0.45,
    thunderstorm: 0.0,
    light_snow: 0.58,
    heavy_snow: 0.24,
  };
  const baseLamp: Record<TimePeriodKey, number> = {
    dawn: 0.24,
    morning: 0.0,
    noon: 0.0,
    sunset: 0.48,
    evening: 1.0,
    midnight: 0.22,
  };

  const isMidnight = period === 'midnight';
  const busActive = !isMidnight && weather !== 'thunderstorm';
  const busSpeedScale = weather === 'heavy_snow' ? 0.65 : weather === 'light_rain' ? 0.85 : 1.0;

  return {
    pedestrianRatio: Math.max(0, Math.min(1, basePed[period] * weatherPedScale[weather])),
    busActive,
    busSpeedScale,
    lampIntensity: baseLamp[period],
    defaultChaoranLit: period === 'evening',
    isNight: period === 'evening' || period === 'midnight',
  };
}
