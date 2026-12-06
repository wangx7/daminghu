import type { SeasonKey, SkinId } from './skins';

export type TimePeriodKey = 'dawn' | 'morning' | 'noon' | 'afternoon' | 'sunset' | 'night';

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
  'afternoon',
  'sunset',
  'night',
] as const;

export const TIME_PERIOD_LABELS: Record<TimePeriodKey, string> = {
  dawn: '卯时 · 晨曦',
  morning: '辰巳 · 清晨',
  noon: '午时 · 碧波',
  afternoon: '申时 · 暖阳',
  sunset: '酉时 · 晚照',
  night: '亥子 · 夜色',
};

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
 * 按现实当地小时推算默认 6 大传统时辰档位
 */
export function detectCurrentTimePeriod(date: Date = new Date()): TimePeriodKey {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= 5.5 && h < 7.5) return 'dawn';
  if (h >= 7.5 && h < 11.0) return 'morning';
  if (h >= 11.0 && h < 14.5) return 'noon';
  if (h >= 14.5 && h < 17.5) return 'afternoon';
  if (h >= 17.5 && h < 19.5) return 'sunset';
  return 'night';
}
