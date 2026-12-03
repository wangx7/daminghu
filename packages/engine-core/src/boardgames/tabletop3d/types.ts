import type * as THREE from 'three';
import type { BoardGameKind } from '@daminghu/shared';
import type { DdzCard } from '../engines/doudizhuEngine';
import type { MjClaimOption, MjTingEntry } from '../engines/mahjongEngine';

export type ArenaViewStage = 'idle' | 'cube' | 'transforming' | 'playing';
export type TabletopCameraMode = 'scenic' | 'topdown';

export interface DdzHudBridge {
  phase: 'bidding' | 'playing' | 'ended';
  isMyBid: boolean;
  isMyPlay: boolean;
  canPass: boolean;
  canPlaySelected: boolean;
  selectedPatternLabel: string;
  myRoleLabel: string;
  highestBid: number;
  multiplier: number;
  hand: DdzCard[];
  selectedIds: number[];
  rivals: Array<{ seat: number; name: string; count: number; isLandlord: boolean; active: boolean }>;
  winnerText: string;
}

export interface MjHudBridge {
  phase: 'playing' | 'claiming' | 'ended';
  isMyTurn: boolean;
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

/**
 * 极简悬浮 HUD 状态快照（由 3D 桌面游戏直接驱动，Vue 层仅渲染顶部状态胶囊与必要手牌/确认条，绝无 2D 大弹窗遮挡！）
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
  vsAi?: boolean;
  confirmLabel?: string | null;
  checkersPlayerCount?: 2 | 3 | 6;
  gomokuConfirmMode?: boolean;
  ddz?: DdzHudBridge | null;
  mj?: MjHudBridge | null;
}

export interface TabletopCallbacks {
  onHudChange: () => void;
  onBanter: (text: string) => void;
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
  /** 通用操作（悔棋、重开、确认落子/跳跃、切换人机、斗地主/麻将快捷指令） */
  performAction(action: string, payload?: unknown): void;
  /** 清理计时器并释放专属 3D 网格（保留共享缓存材质与几何体） */
  dispose(): void;
}
