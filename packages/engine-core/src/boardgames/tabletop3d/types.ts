import type * as THREE from 'three';
import type { BgmScene, BoardGameKind } from '@daminghu/shared';
import type { BoardSfxKind } from '../../bgmEngine';
import type { DdzCard } from '../engines/doudizhuEngine';
import type { MjClaimOption, MjTingEntry } from '../engines/mahjongEngine';

export type ArenaViewStage = 'idle' | 'cube' | 'transforming' | 'playing' | 'spectating';
export type TabletopCameraMode = 'scenic' | 'topdown';

export interface TabletopMultiplayerContext {
  enabled: boolean;
  isHost: boolean;
  /** 本地玩家执掌的逻辑座位号（0..N-1）；观战者为 -1 */
  mySeat: number;
  /** 已被真人入座占用的逻辑座位号列表（其余席位自动由国风 AI 茶友补齐） */
  humanSeats: number[];
  seatNames?: Record<number, string>;
  onPushState?: (serializedState: unknown) => void;
  onSendAction?: (move: unknown) => void;
}

export interface TabletopSettlementStat {
  label: string;
  value: string;
  highlight?: boolean;
}

export interface TabletopSettlementSummary {
  /** 单局唯一结算键（防止重复记分） */
  matchKey: string;
  outcome: 'win' | 'lose' | 'draw';
  /** 国风朱砂印章短词：如 大胜 / 绝杀 / 连珠 / 自摸 / 春天 / 言和 / 惜败 */
  stamp: string;
  title: string;
  subtitle: string;
  /** 雅弈积分增减 */
  scoreDelta: number;
  /** 番种/倍数/特技高亮勋章 */
  badges: string[];
  /** 核心对局指标 */
  stats: TabletopSettlementStat[];
}

export interface JungleHudBridge {
  mySide: 'red' | 'blue' | null;
  redAlive: number;
  blueAlive: number;
  darkCount: number;
  deadRed: number[];
  deadBlue: number[];
}

export interface XiangqiHudBridge {
  redCount: number;
  blackCount: number;
  quietMoves: number;
  inCheck: boolean;
}

export interface CheckersHudBridge {
  progress: Array<{ corner: number; name: string; color: string; inGoal: number }>;
  aiFast: boolean;
}

export interface DdzHudBridge {
  phase: 'bidding' | 'playing' | 'ended';
  isMyBid: boolean;
  isMyPlay: boolean;
  canPass: boolean;
  canBeatAny: boolean;
  canPlaySelected: boolean;
  selectedCount: number;
  selectedPatternLabel: string;
  myRoleLabel: string;
  highestBid: number;
  multiplier: number;
  hand: DdzCard[];
  selectedIds: number[];
  rivals: Array<{ seat: number; name: string; count: number; isLandlord: boolean; active: boolean; lastAction?: string }>;
  remainingKeyCards?: Array<{ label: string; count: number }>;
  winnerText: string;
}

export interface MjHudBridge {
  phase: 'playing' | 'claiming' | 'ended';
  isMyTurn: boolean;
  isMyClaim: boolean;
  wallCount: number;
  hand: number[];
  selectedIdx: number | null;
  meldsCount: number;
  canZimo: boolean;
  anKongTiles: number[];
  addKongTiles: number[];
  discardTingTileSet: number[];
  currentTingList: MjTingEntry[];
  claimOptions: MjClaimOption[];
  claimTile: number | null;
  claimFromName: string;
  rivals: Array<{ seat: number; name: string; count: number; active: boolean }>;
  winnerText: string;
  fanBreakdown: Array<{ name: string; score: number }>;
  totalFan: number;
}

export interface BilliardsHudBridge {
  power: number;
  isMyShot: boolean;
  rolling: boolean;
  myGroupLabel: string;
  oppGroupLabel: string;
  myLeft: number;
  oppLeft: number;
  message: string;
  illegalAim?: boolean;
  ballInHand?: boolean;
}

/**
 * 极简悬浮 HUD 状态快照（由 3D 桌面游戏直接驱动，Vue 层仅渲染顶部状态胶囊与必要操作/可折叠结算卡，绝无全屏死板遮挡！）
 */
export interface TabletopHudSnapshot {
  stage: ArenaViewStage;
  selectedCubeGame: BoardGameKind;
  activeGame: BoardGameKind | null;
  cameraMode: TabletopCameraMode;
  turnText: string;
  turnTone: 'normal' | 'win' | 'danger' | 'thinking';
  ruleHint: string;
  canUndo: boolean;
  canHint?: boolean;
  vsAi?: boolean;
  confirmLabel?: string | null;
  checkersPlayerCount?: 2 | 3 | 6;
  gomokuConfirmMode?: boolean;
  isSpectating?: boolean;
  isMultiplayer?: boolean;
  mySeat?: number;
  humanPlayerCount?: number;
  bgmScene?: BgmScene;
  bgmTitle?: string;
  loadingProgress?: number;
  loadingLabel?: string;
  loadingError?: string | null;
  settlement?: TabletopSettlementSummary | null;
  settlementHidden?: boolean;
  jungle?: JungleHudBridge | null;
  xiangqi?: XiangqiHudBridge | null;
  checkers?: CheckersHudBridge | null;
  ddz?: DdzHudBridge | null;
  mj?: MjHudBridge | null;
  billiards?: BilliardsHudBridge | null;
}

export interface TabletopCallbacks {
  onHudChange: () => void;
  onBanter: (text: string) => void;
  onPlaySfx?: (kind: BoardSfxKind, stepIndex?: number) => void;
}

/**
 * 所有 6 款真 3D 桌面棋牌的统一模块接口（全部直接渲染在湖心亭 3D 玉台上，支持 Raycaster 直接点击/触控 3D 棋子！）
 */
export interface ITabletop3DGame {
  readonly kind: BoardGameKind;
  readonly root: THREE.Group;
  /** 返回所有可被 Raycaster 命中的 3D 交互 Mesh（棋子、格子、牌面、空位） */
  getInteractiveObjects(): THREE.Object3D[];
  /** 处理来自 Three.js Raycaster 的 3D 桌面点击/触控 */
  handleRaycastHit(hitObject: THREE.Object3D, hitPointLocal?: THREE.Vector3): void;
  /** 每帧更新 3D 棋子抛物线落子/连跳动画、微光呼吸、AI 茶友待机动画 */
  update(dt: number, elapsed: number): void;
  /** 获取供极简 HUD 渲染的状态快照 */
  getHudData(): Partial<TabletopHudSnapshot>;
  /** 通用操作（悔棋、支招、重开、确认落子/跳跃、切换人机、斗地主/麻将快捷指令） */
  performAction(action: string, payload?: unknown): void;
  /** 可选：前景 3D 手牌/麻将横划选牌开始（若命中手牌则返回 true，接管本轮拖拽不转镜头） */
  beginDragSelect?(ndcX: number, ndcY: number, camera: THREE.Camera): boolean;
  /** 可选：前景 3D 手牌/麻将横划选牌更新 */
  updateDragSelect?(ndcX: number, ndcY: number, camera: THREE.Camera): void;
  /** 可选：前景 3D 手牌/麻将横划选牌结束 */
  endDragSelect?(): void;
  /** 可选：取消当前 3D 横划选牌（用于双指捏合缩放、失焦或触控中断，避免误出牌/误选牌） */
  cancelDragSelect?(): void;
  /** 可选：游戏自定义镜头（boardMount 局部坐标下的机位 pos 与注视点 look）；返回 null 则沿用通用桌面镜头。每帧由竞技场调用，可借此记录当前镜头模式。 */
  getCameraRig?(mode: TabletopCameraMode, isPortrait: boolean, spectating: boolean): { pos: THREE.Vector3; look: THREE.Vector3 } | null;
  /** 可选：联机同桌上下文与状态同步钩子（传 null 恢复单机模式） */
  setMultiplayerContext?(ctx: TabletopMultiplayerContext | null): void;
  exportState?(): unknown;
  importState?(snapshot: unknown): void;
  applyRemoteMove?(fromSeat: number, move: unknown): void;
  /** 清理计时器并释放专属 3D 网格（保留共享缓存材质与几何体） */
  dispose(): void;
}
