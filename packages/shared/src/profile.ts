export type AvatarPresetId =
  | 'initial'
  | 'lotus_tuan'
  | 'chaoran_gold'
  | 'spring_willow'
  | 'autumn_maple'
  | 'winter_snow'
  | 'koi_jade'
  | 'star_taiji';

export interface AvatarPresetConfig {
  id: AvatarPresetId;
  name: string;
  subtitle: string;
  gradient: string;
  ringColor: string;
}

export interface PlayerProfile {
  nickname: string;
  avatarPreset: AvatarPresetId;
  customAvatarDataUrl: string | null;
  title: string;
  bio: string;
}

export const AVATAR_PRESETS: readonly AvatarPresetConfig[] = [
  {
    id: 'initial',
    name: '印章首字',
    subtitle: '以昵称首字镌刻青金印章',
    gradient: 'radial-gradient(circle at 32% 28%, #38bdf8, #1d4ed8 65%, #0f172a)',
    ringColor: '#f0ca78',
  },
  {
    id: 'lotus_tuan',
    name: '荷风团团',
    subtitle: '碧叶粉荷与草帽盛夏之约',
    gradient: 'radial-gradient(circle at 30% 25%, #ff8fab, #d6336c 64%, #3a1026)',
    ringColor: '#ffd89b',
  },
  {
    id: 'chaoran_gold',
    name: '超然流金',
    subtitle: '七层飞檐映华灯的泉城地标',
    gradient: 'radial-gradient(circle at 32% 24%, #fbbf24, #b45309 62%, #291507)',
    ringColor: '#fde68a',
  },
  {
    id: 'spring_willow',
    name: '柳岸青鸾',
    subtitle: '春风吹拂嫩柳与桃花新枝',
    gradient: 'radial-gradient(circle at 30% 25%, #6ee7b7, #059669 64%, #063628)',
    ringColor: '#a7f3d0',
  },
  {
    id: 'autumn_maple',
    name: '汇波丹枫',
    subtitle: '晚照金枫染红历下秋水',
    gradient: 'radial-gradient(circle at 30% 25%, #fb923c, #c2410c 64%, #3b1207)',
    ringColor: '#fed7aa',
  },
  {
    id: 'winter_snow',
    name: '鹊华飞雪',
    subtitle: '琼枝玉树伴大明湖冬雪',
    gradient: 'radial-gradient(circle at 30% 25%, #bae6fd, #0284c7 62%, #0c2340)',
    ringColor: '#e0f2fe',
  },
  {
    id: 'koi_jade',
    name: '明湖锦鲤',
    subtitle: '清泉翠波跃锦鲤，鸿运当头',
    gradient: 'radial-gradient(circle at 30% 25%, #2dd4bf, #0f766e 64%, #072d2b)',
    ringColor: '#99f6e4',
  },
  {
    id: 'star_taiji',
    name: '星盘问卦',
    subtitle: '北极阁畔观天象、知吉凶',
    gradient: 'radial-gradient(circle at 30% 25%, #818cf8, #3730a3 64%, #111338)',
    ringColor: '#e9d5ff',
  },
] as const;

export const AVATAR_PRESET_MAP: Record<AvatarPresetId, AvatarPresetConfig> = AVATAR_PRESETS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<AvatarPresetId, AvatarPresetConfig>,
);

export const PLAYER_TITLE_PRESETS: readonly string[] = [
  '明湖游侠',
  '超然赏灯客',
  '荷塘听雨人',
  '鹊华剑仙',
  '湖心棋圣',
  '泉城书生',
  '烟火画师',
  '清风散人',
] as const;

export const RANDOM_NICKNAME_POOL: readonly string[] = [
  '明湖剑仙',
  '历下听风',
  '超然赏月',
  '鹊华小侠',
  '荷塘锦鲤',
  '泉城墨客',
  '汇波追光',
  '沧浪行舟',
  '秋柳词人',
  '雪韵团团',
  '叮铛车长',
  '湖心对弈客',
] as const;

export const MAX_NICKNAME_LENGTH = 12;
export const MAX_PROFILE_TITLE_LENGTH = 8;
export const MAX_PROFILE_BIO_LENGTH = 36;
export const MAX_CUSTOM_AVATAR_DATA_URL_LENGTH = 140_000;

const VALID_AVATAR_PRESET_SET = new Set<string>(AVATAR_PRESETS.map((item) => item.id));
const CUSTOM_AVATAR_DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function isValidAvatarPreset(value: unknown): value is AvatarPresetId {
  return typeof value === 'string' && VALID_AVATAR_PRESET_SET.has(value);
}

export function isValidCustomAvatarDataUrl(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_CUSTOM_AVATAR_DATA_URL_LENGTH &&
    CUSTOM_AVATAR_DATA_URL_RE.test(value)
  );
}

function sliceByCodePoints(value: string, maxLen: number): string {
  return Array.from(value).slice(0, maxLen).join('');
}

export function sanitizeNickname(raw: string): string {
  return sliceByCodePoints(raw.replace(/[\r\n\t\u0000-\u001f\u007f]+/g, ' ').trim(), MAX_NICKNAME_LENGTH);
}

export function sanitizeProfileTitle(raw: string): string {
  return sliceByCodePoints(raw.replace(/\s+/g, ' ').trim(), MAX_PROFILE_TITLE_LENGTH);
}

export function sanitizeProfileBio(raw: string): string {
  return sliceByCodePoints(raw.replace(/[\r\n]+/g, ' ').trim(), MAX_PROFILE_BIO_LENGTH);
}

export function pickRandomNickname(exclude?: string): string {
  const candidates = RANDOM_NICKNAME_POOL.filter((name) => name !== exclude);
  const pool = candidates.length > 0 ? candidates : RANDOM_NICKNAME_POOL;
  return pool[Math.floor(Math.random() * pool.length)] ?? '明湖团团';
}
