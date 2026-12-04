import {
  SEASON_SKINS,
  WEAPON_CATALOG,
  type DivinationResult,
  type QuizCategory,
  type SkinId,
  type WeaponId,
} from '@daminghu/shared';
import { STORAGE_KEYS, readJson } from './storage';

export interface SavedGamePreferences {
  quizCategory: QuizCategory;
  antiAddictionEnabled: boolean;
  antiAddictionMinutes: number;
}

export interface SavedGameUnlocks {
  skins: SkinId[];
  weapons: WeaponId[];
  solved: number;
  visitedIds: string[];
}

const VALID_SKIN_IDS = new Set<string>(SEASON_SKINS.map((skin) => skin.id));
const VALID_WEAPON_IDS = new Set<string>(WEAPON_CATALOG.map((weapon) => weapon.id));
const VALID_QUIZ_CATEGORIES = new Set<string>(['mixed', 'poetry', 'math']);

export function loadGamePreferences(): SavedGamePreferences {
  const parsed = readJson(STORAGE_KEYS.prefs);
  return {
    quizCategory:
      parsed && VALID_QUIZ_CATEGORIES.has(parsed.quizCategory)
        ? (parsed.quizCategory as QuizCategory)
        : 'mixed',
    antiAddictionEnabled:
      parsed && typeof parsed.antiAddictionEnabled === 'boolean'
        ? parsed.antiAddictionEnabled
        : true,
    antiAddictionMinutes:
      parsed &&
      typeof parsed.antiAddictionMinutes === 'number' &&
      [10, 15, 20, 30].includes(parsed.antiAddictionMinutes)
        ? parsed.antiAddictionMinutes
        : 15,
  };
}

export function loadDivinationHistory(): DivinationResult[] {
  const parsed = readJson(STORAGE_KEYS.divination);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter(
      (item): item is DivinationResult =>
        !!item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.method === 'string' &&
        typeof item.title === 'string' &&
        typeof item.fortune === 'string' &&
        typeof item.poem === 'string' &&
        Array.isArray(item.yi) &&
        Array.isArray(item.ji),
    )
    .slice(0, 12);
}

export function loadGameUnlocks(): SavedGameUnlocks {
  const parsed = readJson(STORAGE_KEYS.unlocks);
  if (!parsed) {
    return { skins: ['summer_lotus'], weapons: [], solved: 0, visitedIds: [] };
  }

  const skins: SkinId[] = Array.isArray(parsed.skins)
    ? Array.from(
        new Set(
          parsed.skins.filter(
            (value: unknown): value is SkinId =>
              typeof value === 'string' && VALID_SKIN_IDS.has(value),
          ),
        ),
      )
    : ['summer_lotus'];
  if (!skins.includes('summer_lotus')) skins.unshift('summer_lotus');

  return {
    skins,
    weapons: Array.isArray(parsed.weapons)
      ? Array.from(
          new Set(
            parsed.weapons.filter(
              (value: unknown): value is WeaponId =>
                typeof value === 'string' && VALID_WEAPON_IDS.has(value),
            ),
          ),
        )
      : [],
    solved:
      typeof parsed.solved === 'number' &&
      Number.isFinite(parsed.solved) &&
      parsed.solved >= 0
        ? Math.floor(parsed.solved)
        : 0,
    visitedIds: Array.isArray(parsed.visitedIds)
      ? Array.from(
          new Set(
            parsed.visitedIds.filter(
              (value: unknown): value is string => typeof value === 'string',
            ),
          ),
        )
      : [],
  };
}
