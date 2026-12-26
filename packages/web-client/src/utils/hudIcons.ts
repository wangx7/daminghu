import type {
  DivinationTopic,
  FireworkToolId,
  PlayerActionId,
  VehicleMode,
} from '@daminghu/shared';

export type HudIconName =
  | 'heli'
  | 'car'
  | 'moto'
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
  | 'qq-left'
  | 'qq-right'
  | 'qq-drift'
  | 'qq-nitro'
  | 'qq-brake'
  | 'qq-reset'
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
    case 'moto':
      return 'moto';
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
    .replace(/(?:\p{Extended_Pictographic}|[\u2600-\u27BF]|\uFE0F|\u200D)+/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** 移动端触控提示文案：把桌面端「按 E 键」等键盘提示转换为触控友好文案 */
export function formatContextPrompt(value: string | null | undefined, isMobileLayout: boolean): string {
  const text = cleanUiText(value);
  if (!text || !isMobileLayout) return text;
  return text
    .replace(/（可按\s*P\s*拍明信片）\s*·\s*按\s*E\s*或\s*跳跃键\s*起身/g, ' · 点击此处、推摇杆或跳跃起身')
    .replace(/按\s*E\s*键?或点(?:击此处|右侧)?/g, '点击')
    .replace(/按\s*E\s*键?/g, '点击')
    .replace(/\s*·\s*空格跃上荷叶\/上岸\s*·\s*G\s*召直升机/g, '')
    .replace(/，或按\s*V\s*近景围观看棋聊天！?/g, '')
    .trim();
}
