import {
  SEASON_SKINS,
  WEAPON_CATALOG,
  detectDefaultSkinId,
  isValidAvatarPreset,
  isValidCustomAvatarDataUrl,
  sanitizeNickname,
  sanitizeProfileBio,
  sanitizeProfileTitle,
  type AvatarPresetId,
  type DivinationResult,
  type PlayerProfile,
  type QuizCategory,
  type SkinId,
  type WeaponId,
} from '@daminghu/shared';
import { STORAGE_KEYS, readJson, readStorage } from './storage';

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
  const clean: DivinationResult[] = [];
  for (const raw of parsed) {
    if (
      !raw ||
      typeof raw !== 'object' ||
      typeof raw.id !== 'string' ||
      typeof raw.method !== 'string' ||
      typeof raw.title !== 'string' ||
      typeof raw.fortune !== 'string' ||
      typeof raw.poem !== 'string' ||
      !Array.isArray(raw.yi) ||
      !Array.isArray(raw.ji)
    ) {
      continue;
    }
    const item: DivinationResult = {
      ...(raw as DivinationResult),
      timestamp: typeof raw.timestamp === 'number' && Number.isFinite(raw.timestamp) ? raw.timestamp : Date.now(),
      methodLabel: typeof raw.methodLabel === 'string' ? raw.methodLabel : '',
      topicLabel: typeof raw.topicLabel === 'string' ? raw.topicLabel : '',
      summary: typeof raw.summary === 'string' ? raw.summary : '',
      analysis: typeof raw.analysis === 'string' ? raw.analysis : '',
      topicAdvice: typeof raw.topicAdvice === 'string' ? raw.topicAdvice : '',
      yi: raw.yi.filter((v: unknown): v is string => typeof v === 'string'),
      ji: raw.ji.filter((v: unknown): v is string => typeof v === 'string'),
    };
    if (raw.movingLines !== undefined) {
      item.movingLines = Array.isArray(raw.movingLines)
        ? raw.movingLines.filter((n: unknown): n is number => typeof n === 'number' && Number.isFinite(n))
        : undefined;
    }
    if (raw.primaryBits !== undefined && !Array.isArray(raw.primaryBits)) delete item.primaryBits;
    if (raw.changedBits !== undefined && !Array.isArray(raw.changedBits)) delete item.changedBits;
    if (raw.palacePath !== undefined && !Array.isArray(raw.palacePath)) delete item.palacePath;
    if (raw.ceziInfo !== undefined && (!raw.ceziInfo || typeof raw.ceziInfo !== 'object')) {
      delete item.ceziInfo;
    }
    if (raw.baziInfo !== undefined) {
      const b = raw.baziInfo;
      if (!b || typeof b !== 'object' || !b.elementCounts || typeof b.elementCounts !== 'object') {
        delete item.baziInfo;
      }
    }
    clean.push(item);
    if (clean.length >= 12) break;
  }
  return clean;
}

export function loadPlayerProfile(): PlayerProfile {
  const parsed = readJson(STORAGE_KEYS.profile);
  const legacyNick = sanitizeNickname(readStorage(STORAGE_KEYS.nickname) || '');
  const profileNick =
    parsed && typeof parsed.nickname === 'string' ? sanitizeNickname(parsed.nickname) : '';
  const avatarPreset: AvatarPresetId =
    parsed && isValidAvatarPreset(parsed.avatarPreset) ? parsed.avatarPreset : 'initial';
  const customAvatarDataUrl =
    parsed && isValidCustomAvatarDataUrl(parsed.customAvatarDataUrl)
      ? parsed.customAvatarDataUrl
      : null;
  const title = parsed && typeof parsed.title === 'string' ? sanitizeProfileTitle(parsed.title) : '';
  const bio = parsed && typeof parsed.bio === 'string' ? sanitizeProfileBio(parsed.bio) : '';

  return {
    nickname: profileNick || legacyNick || `团团${Math.floor(100 + Math.random() * 900)}`,
    avatarPreset,
    customAvatarDataUrl,
    title,
    bio,
  };
}

export function loadGameUnlocks(defaultSkinId: SkinId = detectDefaultSkinId()): SavedGameUnlocks {
  const parsed = readJson(STORAGE_KEYS.unlocks);
  if (!parsed) {
    return { skins: [defaultSkinId], weapons: [], solved: 0, visitedIds: [] };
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
    : [defaultSkinId];
  if (!skins.includes(defaultSkinId)) skins.unshift(defaultSkinId);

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
          new Set<string>(
            parsed.visitedIds.filter(
              (value: unknown): value is string =>
                typeof value === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(value),
            ),
          ),
        ).slice(0, 40)
      : [],
  };
}
