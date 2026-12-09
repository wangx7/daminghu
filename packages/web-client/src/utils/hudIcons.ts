import type {
  DivinationTopic,
  FireworkToolId,
  PlayerActionId,
  VehicleMode,
} from '@daminghu/shared';

export type HudIconName =
  | 'heli'
  | 'car'
  | 'tram'
  | 'boat'
  | 'swan'
  | 'swords'
  | 'flag'
  | 'bow'
  | 'crosshair'
  | 'bolt'
  | 'swap'
  | 'stow'
  | 'exit-ride'
  | 'arrow-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'drift'
  | 'reset'
  | 'firework'
  | 'sparkle'
  | 'rocket'
  | 'fountain'
  | 'seat'
  | 'wave-hand'
  | 'cheer'
  | 'clap'
  | 'meditate'
  | 'emote'
  | 'bird'
  | 'fish'
  | 'lotus'
  | 'ferris'
  | 'cube'
  | 'camera'
  | 'lantern'
  | 'moon'
  | 'sun'
  | 'waves'
  | 'film'
  | 'compass'
  | 'emblem'
  | 'fullscreen-enter'
  | 'fullscreen-exit'
  | 'chat'
  | 'close'
  | 'check'
  | 'star'
  | 'bell'
  | 'volume-on'
  | 'volume-off'
  | 'music'
  | 'crown'
  | 'globe'
  | 'sliders'
  | 'book'
  | 'scroll'
  | 'cap'
  | 'chart'
  | 'monitor'
  | 'timer'
  | 'heart'
  | 'link'
  | 'copy'
  | 'alert'
  | 'flame'
  | 'shield'
  | 'trophy'
  | 'bulb'
  | 'taiji'
  | 'coin'
  | 'brush'
  | 'palm'
  | 'lock'
  | 'user'
  | 'upload'
  | 'shuffle'
  | 'cloud-rain'
  | 'cloud-storm'
  | 'snowflake'
  | 'sprout'
  | 'maple'
  | 'eye';

export const FIREWORK_ICON_MAP: Record<FireworkToolId, HudIconName> = {
  gatling: 'firework',
  sparkler: 'sparkle',
  mortar: 'rocket',
  fountain: 'fountain',
};

export const PLAYER_ACTION_ICON_MAP: Record<PlayerActionId, HudIconName> = {
  sit: 'seat',
  wave: 'wave-hand',
  cheer: 'cheer',
  clap: 'clap',
  meditate: 'meditate',
};

export const DIVINATION_TOPIC_ICON_MAP: Record<DivinationTopic, HudIconName> = {
  overall: 'taiji',
  study: 'scroll',
  career: 'coin',
  love: 'lotus',
  travel: 'compass',
};

export function getVehicleIcon(vehicle: VehicleMode, boatStyle?: 'rowboat' | 'swan'): HudIconName {
  switch (vehicle) {
    case 'heli':
    case 'parachute':
      return 'heli';
    case 'car':
      return 'car';
    case 'bus':
      return 'tram';
    case 'boat':
      return boatStyle === 'swan' ? 'swan' : 'boat';
    case 'cruise':
      return 'boat';
    case 'ferris':
    case 'carousel':
    case 'coaster':
    case 'slide':
    case 'pirate':
    case 'swing':
      return 'ferris';
    case 'swim':
      return 'waves';
    default:
      return 'compass';
  }
}

/** 清理引擎或配置字符串中夹杂的 Emoji / 杂项符号，确保与矢量线性图标体系视觉统一 */
export function cleanUiText(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/[\p{Extended_Pictographic}\u2600-\u27BF\uFE0F\u200D]+/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
