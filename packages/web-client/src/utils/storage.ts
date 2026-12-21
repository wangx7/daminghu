/** 统一的 localStorage 访问层：存储被禁用（隐私模式 / 配额满）时静默降级，不影响本次会话。 */

import type { GraphicsQuality } from '@daminghu/shared';

export const STORAGE_KEYS = {
  unlocks: 'daminghu_unlocks_v1',
  divination: 'daminghu_divination_v1',
  prefs: 'daminghu_prefs_v1',
  nickname: 'daminghu_nickname_v1',
  profile: 'daminghu_profile_v1',
  boardScore: 'daminghu_board_score_v1',
  netConfig: 'daminghu_net_config_v1',
  bgmVolume: 'daminghu.bgmVol',
  aimSensitivity: 'daminghu.aimSensitivity',
  firstPerson: 'daminghu.firstPerson',
  landVehicleStyle: 'daminghu.landVehicleStyle',
  quality: 'daminghu.quality',
  lastLandmark: 'daminghu.lastLandmark',
} as const;

const VALID_QUALITIES: ReadonlySet<string> = new Set(['low', 'medium', 'high', 'ultra']);

export function readQuality(): GraphicsQuality | undefined {
  const raw = readStorage(STORAGE_KEYS.quality);
  return raw && VALID_QUALITIES.has(raw) ? (raw as GraphicsQuality) : undefined;
}

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    // 存储不可用或超出配额时静默降级并返回 false
    return false;
  }
}

// 返回值未经校验，调用方须自行验证结构。
export function readJson(key: string): any {
  const raw = readStorage(key);
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function writeJson(key: string, value: unknown): boolean {
  try {
    return writeStorage(key, JSON.stringify(value));
  } catch {
    return false;
  }
}

export function readSessionStorage(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeSessionStorage(key: string, value: string): boolean {
  try {
    sessionStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** 读取数字，缺失、非数字或超出 [min, max] 时返回 undefined。 */
export function readNumber(key: string, min = -Infinity, max = Infinity): number | undefined {
  const raw = readStorage(key);
  if (raw === null || raw.trim() === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
}
