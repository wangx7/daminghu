import type { BgmScene } from './skins';

export type BoardGameKind =
  | 'jungle'
  | 'xiangqi'
  | 'gomoku'
  | 'checkers'
  | 'doudizhu'
  | 'mahjong'
  | 'billiards';

export interface BoardGameMeta {
  id: BoardGameKind;
  name: string;
  shortName: string;
  icon: string;
  minPlayers: number;
  maxPlayers: number;
  category: 'board' | 'card' | 'sport';
  /** 3D 流光冲击波主色（Hex） */
  sweepColor: number;
  /** 3D 流光辅助光效色（Hex） */
  accentColor: number;
  /** CSS 发光主题色 */
  cssGlow: string;
  /** 全岛魔法变身场景主题名 */
  themeTitle: string;
  themeSubtitle: string;
  /** 专属背景音乐场景 ID */
  bgmScene: BgmScene;
  /** 专属配乐曲名 */
  bgmTitle: string;
  description: string;
  implemented: boolean;
}

export const BOARD_GAME_CATALOG: readonly BoardGameMeta[] = [
  {
    id: 'jungle',
    name: '狮虎兽（斗兽暗棋）',
    shortName: '狮虎兽',
    icon: '🦁',
    minPlayers: 2,
    maxPlayers: 2,
    category: 'board',
    sweepColor: 0x22c55e,
    accentColor: 0xfacc15,
    cssGlow: '#22c55e',
    themeTitle: '翡翠秘境 · 万兽灵域',
    themeSubtitle: '16枚祥云盲牌翻面 · 首翻定色 · 鼠克象 · 同级归尽',
    bgmScene: 'board_jungle',
    bgmTitle: '《万兽灵踪》',
    description: '经典 4×4 十六格翻面暗棋！16枚盲牌洗混扣置，首翻定红蓝，象狮虎豹狼狗猫鼠相克，鼠吃象、同级同归于尽！',
    implemented: true,
  },
  {
    id: 'xiangqi',
    name: '中国象棋',
    shortName: '象棋',
    icon: '♟️',
    minPlayers: 2,
    maxPlayers: 2,
    category: 'board',
    sweepColor: 0xef4444,
    accentColor: 0x38bdf8,
    cssGlow: '#f97316',
    themeTitle: '楚汉星河 · 烽火点将',
    themeSubtitle: '楚河汉界凌空浮现 · 红蓝星火列阵',
    bgmScene: 'board_xiangqi',
    bgmTitle: '《楚汉风云》',
    description: '标准 9×10 楚河汉界全规则（蹩马腿、塞象眼、炮隔山打子、将帅不见面、绝杀与自然限着判和）。',
    implemented: true,
  },
  {
    id: 'gomoku',
    name: '五子棋',
    shortName: '五子棋',
    icon: '⚫',
    minPlayers: 2,
    maxPlayers: 2,
    category: 'board',
    sweepColor: 0xf8fafc,
    accentColor: 0xfbbf24,
    cssGlow: '#e2e8f0',
    themeTitle: '星夜水墨 · 太极竹韵',
    themeSubtitle: '黑白星轨绕亭流转 · 落子清脆鸣玉',
    bgmScene: 'board_gomoku',
    bgmTitle: '《竹院手谈》',
    description: '15×15 标准竹木棋盘，支持手机触屏落点预选防点歪与智能支招，五子连珠金线绝杀！',
    implemented: true,
  },
  {
    id: 'checkers',
    name: '中国跳棋',
    shortName: '跳棋',
    icon: '⭐',
    minPlayers: 2,
    maxPlayers: 6,
    category: 'board',
    sweepColor: 0xa855f7,
    accentColor: 0x38bdf8,
    cssGlow: '#c084fc',
    themeTitle: '霓虹星阵 · 六芒天轨',
    themeSubtitle: '121孔六角星阵点亮 · 六色水晶绕岛公转',
    bgmScene: 'board_checkers',
    bgmTitle: '《六芒星跃》',
    description: '支持 2/3/6 人同玩，磁吸选孔、单步邻移或跨子连续多跳，逐跳音阶攀升并自动高亮完整抛物线！',
    implemented: true,
  },
  {
    id: 'doudizhu',
    name: '欢乐斗地主',
    shortName: '斗地主',
    icon: '🃏',
    minPlayers: 3,
    maxPlayers: 3,
    category: 'card',
    sweepColor: 0xf59e0b,
    accentColor: 0xf43f5e,
    cssGlow: '#fbbf24',
    themeTitle: '金殿狂欢 · 霓虹盛夜',
    themeSubtitle: '鎏金红宝石流光 · ♠♥♣♦ 全息环岛',
    bgmScene: 'board_doudizhu',
    bgmTitle: '《金殿欢歌》',
    description: '经典 54 张 3 人局（支持 AI 补位），轮庄叫分、全不叫重发、全牌型提示与 3D 立牌滑动连选！',
    implemented: true,
  },
  {
    id: 'mahjong',
    name: '大众国标麻将',
    shortName: '麻将',
    icon: '🀄',
    minPlayers: 4,
    maxPlayers: 4,
    category: 'card',
    sweepColor: 0x10b981,
    accentColor: 0xfde047,
    cssGlow: '#34d399',
    themeTitle: '翡翠玉竹 · 雀神雅阁',
    themeSubtitle: '東南西北中發白全息图腾凌空旋绕',
    bgmScene: 'board_mahjong',
    bgmTitle: '《雀阁茗香》',
    description: '136 张标准国标休闲麻将（万条筒+风箭），支持多人联机吃碰杠胡、3D 滑牌听牌提示与番型结算！',
    implemented: true,
  },
  {
    id: 'billiards',
    name: '3D 星河台球（中式八球）',
    shortName: '台球',
    icon: '🎱',
    minPlayers: 2,
    maxPlayers: 2,
    category: 'sport',
    sweepColor: 0x22d3ee,
    accentColor: 0xa3e635,
    cssGlow: '#22d3ee',
    themeTitle: '星河球厅 · 极光开杆',
    themeSubtitle: '翡翠绒台凌空展开 · 15 彩球霓虹列阵',
    bgmScene: 'board_billiards',
    bgmTitle: '《星河开杆》',
    description: '真 3D 物理台球：全尺寸实木球台与球杆跟随视角；左右拖动瞄准、滑杆调力度后击球，球球碰撞、库边反弹、六袋落球；单色/花色分组，清台后黑八制胜，支持人机对战。',
    implemented: true,
  },
] as const;

export const BOARD_GAME_MAP: Record<BoardGameKind, BoardGameMeta> = BOARD_GAME_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<BoardGameKind, BoardGameMeta>,
);

export interface TableSeatInfo {
  seatIndex: number;
  playerId: string | null;
  name: string;
  isAi: boolean;
  ready: boolean;
}

export interface IslandArenaStatus {
  seated: boolean;
  seatIndex: number;
  activeTheme: BoardGameKind | null;
  selectedGame: BoardGameKind | null;
  phase: 'idle' | 'picking' | 'transforming' | 'playing';
  seats: TableSeatInfo[];
}
