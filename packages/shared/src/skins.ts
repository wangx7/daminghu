export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter';
export type SkinId = 'spring_willow' | 'summer_lotus' | 'autumn_maple' | 'winter_snow';
export type WeaponId = 'spring_blaster' | 'lotus_mortar' | 'quehua_bow';
export type EquippedWeaponId = WeaponId | null;
export type FireworkToolId = 'gatling' | 'sparkler' | 'mortar' | 'fountain';
export type EquippedFireworkId = FireworkToolId | null;
export type EmoteId = 'wave' | 'cheer' | 'clap' | 'meditate';
export type PlayerActionId = 'sit' | EmoteId;

export interface PlayerActionConfig {
  id: PlayerActionId;
  name: string;
  shortName: string;
  icon: string;
  toggleable: boolean;
  durationSec: number;
  description: string;
}

export const PLAYER_ACTIONS: readonly PlayerActionConfig[] = [
  {
    id: 'sit',
    name: '随处坐下',
    shortName: '坐下',
    icon: '🪑',
    toggleable: true,
    durationSec: 0,
    description: '在楼顶、亭台、桥面或草地席地而坐，支持边坐边聊天、挥仙女棒与放烟花。',
  },
  {
    id: 'wave',
    name: '挥手致意',
    shortName: '挥手',
    icon: '👋',
    toggleable: false,
    durationSec: 3.4,
    description: '向远道而来的湖畔好友热情挥手打招呼（联机全员可见）。',
  },
  {
    id: 'cheer',
    name: '欢呼雀跃',
    shortName: '欢呼',
    icon: '🎉',
    toggleable: false,
    durationSec: 3.6,
    description: '原地欢呼跳跃转圈，庆祝棋牌获胜或烟花绽放！',
  },
  {
    id: 'clap',
    name: '鼓掌喝彩',
    shortName: '鼓掌',
    icon: '👏',
    toggleable: false,
    durationSec: 3.6,
    description: '为明湖秀演出、超然楼烟花或好友精彩操作热烈鼓掌。',
  },
  {
    id: 'meditate',
    name: '静心打坐',
    shortName: '打坐',
    icon: '🧘',
    toggleable: true,
    durationSec: 0,
    description: '临湖盘腿静坐赏景听丝竹，移动或跳跃即可自然起身。',
  },
] as const;

export const PLAYER_ACTION_MAP: Record<PlayerActionId, PlayerActionConfig> = PLAYER_ACTIONS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<PlayerActionId, PlayerActionConfig>,
);

export interface FireworkToolConfig {
  id: FireworkToolId;
  name: string;
  shortName: string;
  icon: string;
  holdToFire: boolean;
  cooldownSec: number;
  description: string;
}

export const FIREWORK_TOOLS: readonly FireworkToolConfig[] = [
  {
    id: 'gatling',
    name: '炫彩加特林烟花',
    shortName: '加特林',
    icon: '🎆',
    holdToFire: true,
    cooldownSec: 0.12,
    description: '12管旋转炮身，按住连发彩虹曳光礼花，边划屏边扫射夜空！',
  },
  {
    id: 'sparkler',
    name: '星光仙女棒',
    shortName: '仙女棒',
    icon: '✨',
    holdToFire: false,
    cooldownSec: 0.4,
    description: '点亮举起持续燃烧 18 秒，走动挥舞在夜空拖出璀璨金星轨迹！',
  },
  {
    id: 'mortar',
    name: '锦冠高空礼花筒',
    shortName: '大礼花',
    icon: '🚀',
    holdToFire: false,
    cooldownSec: 0.85,
    description: '朝准星发射超然楼同款高空大礼花，任意楼顶都能绽放垂柳金瀑！',
  },
  {
    id: 'fountain',
    name: '地面火树银花喷泉',
    shortName: '喷泉花',
    icon: '⛲',
    holdToFire: false,
    cooldownSec: 1.0,
    description: '摆放在脚前屋顶或草地上，持续 12 秒喷射 9m 高金银彩虹瀑布！',
  },
] as const;

export const FIREWORK_TOOL_MAP: Record<FireworkToolId, FireworkToolConfig> = FIREWORK_TOOLS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<FireworkToolId, FireworkToolConfig>,
);

export interface RooftopViewpoint {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** 精选绝佳楼顶/高台观景烟花机位（任意时刻一键登顶，支持全图任意地方放烟花看风景） */
export const ROOFTOP_VIEWPOINTS: readonly RooftopViewpoint[] = [
  { id: 'roof_chaoran', name: '超然楼高台', subtitle: '43m 俯瞰全湖与小东湖', x: 519, y: 43.05, z: -69.5, yaw: -Math.PI / 2 },
  { id: 'chaoran_hall', name: '超然楼大厅', subtitle: '泉城揽胜木雕 · 七层展馆直达', x: 517.5, y: 11.05, z: -69.5, yaw: -Math.PI / 2 },
  { id: 'roof_beijige', name: '北极阁高台', subtitle: '北岸制高点望历下亭', x: 130, y: 12.1, z: -351, yaw: 0 },
  { id: 'roof_huibo', name: '汇波楼城头', subtitle: '汇波晚照与古城墙视角', x: 498, y: 16.5, z: -319, yaw: -0.4 },
  { id: 'roof_huxin', name: '湖心岛 · 湖心亭', subtitle: '星核魔方棋牌 + 二层 360° 观景露台', x: -242, y: 2.2, z: -56, yaw: Math.PI },
  { id: 'roof_huxin_top', name: '湖心亭二层露台', subtitle: '12m 湖心高台放烟花看全湖', x: -242, y: 12.1, z: -67.5, yaw: 0 },
  { id: 'roof_lixia', name: '历下亭岛', subtitle: '四面荷花三面柳经典视角', x: -22, y: 3.1, z: 1, yaw: Math.PI / 2 },
] as const;
export type BgmScene =
  | 'day'
  | 'battle'
  | 'ceremony'
  | 'board_cube'
  | 'board_jungle'
  | 'board_xiangqi'
  | 'board_gomoku'
  | 'board_checkers'
  | 'board_doudizhu'
  | 'board_mahjong'
  | 'board_billiards';

export const BGM_SCENE_LABELS: Record<BgmScene, string> = {
  day: '《大明湖》古筝竹笛',
  battle: '《历下剑影》堂鼓琵琶',
  ceremony: '《鹊桥明湖》盛典礼乐',
  board_cube: '《湖心星枢》编钟星韵',
  board_jungle: '《万兽灵踪》竹笛中阮',
  board_xiangqi: '《楚汉风云》洞箫琵琶',
  board_gomoku: '《竹院手谈》古琴清磬',
  board_checkers: '《六芒星跃》编钟扬琴',
  board_doudizhu: '《金殿欢歌》古筝竹笛',
  board_mahjong: '《雀阁茗香》曲笛中阮',
  board_billiards: '《星河开杆》琵琶喜笛',
};
export type GameMode = 'roam' | 'hunt' | 'practice_solo' | 'practice_team';
export type TeamId = 'none' | 'red' | 'blue';
export type BoatStyle = 'rowboat' | 'swan';
export type LandVehicleStyle = 'car' | 'moto';
export type VehicleMode =
  | 'foot'
  | 'swim'
  | 'boat'
  | 'car'
  | 'moto'
  | 'heli'
  | 'parachute'
  | 'bus'
  | 'ferris'
  | 'cruise'
  | 'carousel'
  | 'coaster'
  | 'slide'
  | 'pirate'
  | 'swing';

export interface SkinPalette {
  body: number;
  shade: number;
  scarf: number;
  scarfDark: number;
  accent: number;
  hatColor?: number;
  hatRibbon?: number;
  carPrimary: number;
  carStripe: number;
}

export interface SkinConfig {
  id: SkinId;
  name: string;
  season: SeasonKey;
  subtitle: string;
  tag: string;
  priceYuan: number; // 0 = 免费体验，>0 = 后续商业化皮肤定价（纯外观、零数值加成）
  palette: SkinPalette;
  previewGradient: string;
}

export const SEASON_SKINS: readonly SkinConfig[] = [
  {
    id: 'spring_willow',
    name: '春 · 柳岸踏青',
    season: 'spring',
    subtitle: '嫩柳新芽配桃花束带，轻盈漫步明湖春色',
    tag: '春季限定',
    priceYuan: 6,
    previewGradient: 'linear-gradient(135deg, #52b788, #f4a2b8)',
    palette: {
      body: 0xf7fbf3,
      shade: 0xd8ecd6,
      scarf: 0x40916c,
      scarfDark: 0x2d6a4f,
      accent: 0xff8fab,
      hatColor: 0x74c69d,
      hatRibbon: 0xff8fab,
      carPrimary: 0x40916c,
      carStripe: 0xfef9ef,
    },
  },
  {
    id: 'summer_lotus',
    name: '夏 · 荷风映日',
    season: 'summer',
    subtitle: '粉荷碧叶点缀草帽，尽享四面荷花三面柳',
    tag: '初始免费',
    priceYuan: 0,
    previewGradient: 'linear-gradient(135deg, #ff758f, #2ec4b6)',
    palette: {
      body: 0xfff8f2,
      shade: 0xf5e2d8,
      scarf: 0xff5d8f,
      scarfDark: 0xd6336c,
      accent: 0x2ec4b6,
      hatColor: 0xf4d35e,
      hatRibbon: 0xff5d8f,
      carPrimary: 0xff5d8f,
      carStripe: 0xfff8f2,
    },
  },
  {
    id: 'autumn_maple',
    name: '秋 · 汇波金枫',
    season: 'autumn',
    subtitle: '丹枫暖金披风，映照汇波晚照与古城秋意',
    tag: '金秋雅韵',
    priceYuan: 6,
    previewGradient: 'linear-gradient(135deg, #e76f51, #f4a261)',
    palette: {
      body: 0xfdf4e7,
      shade: 0xebd3b5,
      scarf: 0xd9532f,
      scarfDark: 0xa8381b,
      accent: 0xf4a261,
      hatColor: 0xe9c46a,
      hatRibbon: 0xc44524,
      carPrimary: 0xd9532f,
      carStripe: 0xf4d35e,
    },
  },
  {
    id: 'winter_snow',
    name: '冬 · 鹊华飞雪',
    season: 'winter',
    subtitle: '冰蓝雪白绒装，踏雪寻梅赏超然楼灯火',
    tag: '冬日华裳',
    priceYuan: 6,
    previewGradient: 'linear-gradient(135deg, #38bdf8, #e0f2fe)',
    palette: {
      body: 0xf0f8ff,
      shade: 0xcbe4f9,
      scarf: 0x2563eb,
      scarfDark: 0x1d4ed8,
      accent: 0x7dd3fc,
      hatColor: 0x3b82f6,
      hatRibbon: 0xf8fafc,
      carPrimary: 0x2563eb,
      carStripe: 0xe0f2fe,
    },
  },
] as const;

export const SKIN_MAP: Record<SkinId, SkinConfig> = SEASON_SKINS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<SkinId, SkinConfig>,
);
