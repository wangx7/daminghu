import type Peer from 'peerjs';
import type { DataConnection, PeerOptions } from 'peerjs';
import {
  DEFAULT_ROOM_CONFIG,
  WEAPON_MAP,
  type BoatStyle,
  type BoardGameKind,
  type ChatBubbleEvent,
  type ClientToHostMsg,
  type EmoteId,
  type EquippedFireworkId,
  type EquippedWeaponId,
  type FireworkToolId,
  type HostToClientMsg,
  type HuxinTableSeatOccupant,
  type KillFeedItem,
  type MatchResultSummary,
  type NetEntitySnapshot,
  type P2PNetworkOptions,
  type RoomConfig,
  type RoomConnectionStatus,
  type RoomMember,
  type RoomPhase,
  type RoomSnapshot,
  type SkinId,
  type TeamId,
  type VehicleMode,
  type WeaponId,
  type WorldRidesSyncState,
} from '@daminghu/shared';
import {
  computeSplashFalloff,
  resolveBallisticSegment,
  traceAuthoritativeBallistic,
  type BallisticTarget,
} from './combatBallistics';
import type { WorldCollider } from './legacy/collider.js';
import { sampleTerrain, WORLD } from './legacy/map_data.js';
import { createBrowserPlatformAdapter, type PlatformAdapter } from './platformAdapter';
import { computeVehicleSeatOffset } from './remotePlayerManager';
import { createEmptySeatPose, rideKindToVehicleMode, type PublicRideRegistry } from './rides/rideRegistry';

export interface LocalPlayerNetState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  vehicle: VehicleMode;
  boatStyle?: BoatStyle;
  skinId: SkinId;
  weaponId: EquippedWeaponId;
  lastWeaponId?: WeaponId;
  fireworkId?: EquippedFireworkId;
  sitting?: boolean;
  emote?: EmoteId | null;
}

export interface PassengerSyncInfo {
  driverId: string | null;
  seatIndex: number;
  driverVehicle: VehicleMode | null;
  autoParachute: boolean;
  ejectReason?: string;
}

export interface RideSyncInfo {
  rideId: string | null;
  seatIndex: number;
  reason?: string;
}

export interface P2PRoomCallbacks {
  onRoomUpdate?: (snapshot: RoomSnapshot) => void;
  onWorldSnapshot?: (entities: NetEntitySnapshot[], localPlayerId: string) => void;
  onWorldRidesSync?: (state: WorldRidesSyncState) => void;
  onRideSync?: (info: RideSyncInfo) => void;
  onRideEvent?: (evt: { rideId: string; action: 'launch' | 'bell'; actorName?: string }) => void;
  onProjectileFx?: (shooterId: string, x: number, y: number, z: number, yaw: number, weaponId: WeaponId, pitch?: number) => void;
  onLocalRespawn?: (x: number, z: number, yaw: number) => void;
  onPassengerSync?: (info: PassengerSyncInfo) => void;
  onForceExitVehicle?: (autoParachute: boolean, reason: string) => void;
  onKillFeed?: (item: KillFeedItem) => void;
  onChatBubble?: (event: ChatBubbleEvent) => void;
  onFireworkCast?: (
    casterId: string,
    tool: FireworkToolId,
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    seed: number,
  ) => void;
  onIslandThemeSync?: (theme: BoardGameKind | null, actorName?: string) => void;
  onTableStateSync?: (payload: {
    game: BoardGameKind | null;
    seats: HuxinTableSeatOccupant[];
    state: unknown;
    actorId?: string;
  }) => void;
  onTableLaunchFromGuest?: (game: BoardGameKind, actorName: string) => void;
  onTableMoveFromGuest?: (playerId: string, seat: number, move: unknown) => void;
  onMatchEnd?: (result: MatchResultSummary) => void;
  onNotice?: (title: string, body: string) => void;
  onLocalHit?: (damage: number, eliminated: boolean, kind: 'player' | 'vehicle') => void;
  onLocalDamaged?: (damage: number, remainingHp: number) => void;
}

/**
 * 3D 射线到目标点的精确命中判定（支持高空防空对射，不再受限于水平 dy <= 5.0）
 */
export function compute3DRayHit(
  originX: number,
  originY: number,
  originZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  maxRange: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  hitRadius: number,
): { hit: boolean; proj: number; perpDist: number } {
  const dx = targetX - originX;
  const dy = targetY - originY;
  const dz = targetZ - originZ;
  const proj = dx * dirX + dy * dirY + dz * dirZ;
  if (proj < 0 || proj > maxRange) {
    return { hit: false, proj, perpDist: Infinity };
  }
  const distSq = dx * dx + dy * dy + dz * dz;
  const perpSq = Math.max(0, distSq - proj * proj);
  return {
    hit: perpSq <= hitRadius * hitRadius,
    proj,
    perpDist: Math.sqrt(perpSq),
  };
}

function getVehicleMaxHp(v: VehicleMode): number {
  if (v === 'car') return 180;
  if (v === 'heli') return 140;
  if (v === 'boat') return 120;
  return 0;
}

function getVehicleMaxPassengers(v: VehicleMode): number {
  if (v === 'heli' || v === 'boat') return 3;
  if (v === 'car') return 1;
  return 0;
}

function getVehicleCnName(v: VehicleMode): string {
  if (v === 'car') return '敞篷跑车';
  if (v === 'heli') return '体素直升机';
  if (v === 'boat') return '四人游湖船';
  return '载具';
}

interface HostEntity extends NetEntitySnapshot {
  isHost: boolean;
  respawnTimer: number;
  respawnAt: number;
  lastFireAt: number;
  lastSeenAt: number;
  lastChatAt: number;
  vehicleDamagedRatio: number;
  vehicleDamagedAt: number;
  botHomeX: number;
  botHomeZ: number;
  botPhase: number;
  botFireCd: number;
}

interface HostProjectile {
  shooterId: string;
  weaponId: WeaponId;
  originX: number;
  originY: number;
  originZ: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PEER_PREFIX = 'daminghu-p2p-';
const SYNC_INTERVAL = 0.05; // 20Hz
const SNAPSHOT_BACKPRESSURE_BYTES = 16384;
const BOT_NAMES_RED = ['超然小侠', '明湖赤羽', '鹊华红枫', '历下炎阳', '泉城烈风'];
const BOT_NAMES_BLUE = ['荷风青岚', '汇波沧澜', '碧水游侠', '雪梅清影', '明湖青松'];
const BOT_SKINS: SkinId[] = ['spring_willow', 'summer_lotus', 'autumn_maple', 'winter_snow'];

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.miwifi.com:3478' },
  { urls: 'stun:stun.qq.com:3478' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.chat.bilibili.com:3478' },
  { urls: 'stun:openrelay.metered.ca:80' },
  // 公共免费 TURN 兜底（OpenRelay），显著提升手机 4G/5G 对称 NAT 穿透率；可通过 networkOptions.iceServers 覆盖为私有 TURN
  {
    urls: 'turn:openrelay.metered.ca:80',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turns:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

const SIGNAL_TIMEOUT_MS = 15000;
const P2P_CONNECT_TIMEOUT_MS = 22000;
const MAX_SIGNAL_RECONNECT_ATTEMPTS = 6;
const RECOVERABLE_PEER_ERRORS = new Set(['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected']);

function generateRoomCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return out;
}

const VALID_TEAMS = new Set<TeamId>(['red', 'blue', 'none']);
const VALID_VEHICLES = new Set<VehicleMode>([
  'foot',
  'car',
  'heli',
  'parachute',
  'boat',
  'bus',
  'ferris',
  'cruise',
  'swim',
  'carousel',
  'coaster',
  'slide',
  'pirate',
  'swing',
]);
const GUEST_INACTIVITY_TIMEOUT_MS = 25000;
const CHAT_MIN_INTERVAL_MS = 800;
const VEHICLE_REPAIR_COOLDOWN_MS = 15000;
const VALID_BOARD_GAMES = new Set<BoardGameKind>(['jungle', 'xiangqi', 'gomoku', 'checkers', 'doudizhu', 'mahjong']);

function getMaxSeatsForBoardGame(game: BoardGameKind | null): number {
  if (!game) return 6;
  if (game === 'jungle' || game === 'xiangqi' || game === 'gomoku') return 2;
  if (game === 'doudizhu') return 3;
  if (game === 'mahjong') return 4;
  return 6;
}

/**
 * 为指定接收方座位脱敏棋牌快照，杜绝跨网偷窥暗牌/盲牌：
 * - 狮虎兽（暗棋）：未翻开盲牌脱敏花色与阶位，仅保留占位
 * - 斗地主：对局未结束时隐藏非本人手牌具体点数，仅保留张数
 * - 麻将：对局未结束时隐藏非本人手牌与牌墙具体牌面，仅保留张数
 */
export function maskTableStateForSeat(game: BoardGameKind | null, rawState: unknown, recipientSeat: number): unknown {
  if (!game || !rawState || typeof rawState !== 'object') return rawState;
  const s = rawState as Record<string, any>;

  if (game === 'jungle' && Array.isArray(s.board) && !s.winner) {
    return {
      ...s,
      board: s.board.map((row: any[]) =>
        row.map((cell) =>
          cell && !cell.revealed ? { id: cell.id, side: 'red', rank: 1, revealed: false } : cell,
        ),
      ),
    };
  }

  if (game === 'doudizhu' && s.phase !== 'ended' && Array.isArray(s.hands)) {
    return {
      ...s,
      kitty:
        s.phase === 'bidding' && Array.isArray(s.kitty)
          ? s.kitty.map((_: unknown, idx: number) => ({ id: -200 - idx, rank: 3, suit: '♠', label: '?', isRed: false }))
          : s.kitty,
      hands: s.hands.map((hand: any[], seatIdx: number) =>
        seatIdx === recipientSeat
          ? hand
          : hand.map((_: unknown, i: number) => ({
              id: -1000 - seatIdx * 30 - i,
              rank: 3,
              suit: '♠',
              label: '?',
              isRed: false,
            })),
      ),
    };
  }

  if (game === 'mahjong' && s.phase !== 'ended' && Array.isArray(s.hands)) {
    return {
      ...s,
      wall: Array.isArray(s.wall) ? new Array(s.wall.length).fill(0) : [],
      pendingClaims: (s.claimSeat ?? 0) === recipientSeat ? s.pendingClaims : [],
      hands: s.hands.map((hand: number[], seatIdx: number) =>
        seatIdx === recipientSeat ? hand : new Array(hand.length).fill(0),
      ),
    };
  }

  return rawState;
}

function getSafeSpawnPoint(
  team: TeamId,
  slotIdx: number,
  collider?: WorldCollider | null,
  arenaCenter?: { x: number; z: number } | null,
  avoidPoints?: ReadonlyArray<{ x: number; z: number }>,
): { x: number; y: number; z: number; yaw: number } {
  let base: { x: number; z: number; yaw: number };
  if (arenaCenter && (Math.abs(arenaCenter.x) > 1 || Math.abs(arenaCenter.z) > 1)) {
    const teamOffsetZ = team === 'red' ? 18 : team === 'blue' ? -18 : 0;
    base = {
      x: Math.max(WORLD.MIN_X + 24, Math.min(WORLD.MAX_X - 24, arenaCenter.x)),
      z: Math.max(WORLD.MIN_Z + 24, Math.min(WORLD.MAX_Z - 24, arenaCenter.z + teamOffsetZ)),
      yaw: team === 'blue' ? 0 : Math.PI,
    };
  } else {
    // 大明湖正南门广场（红队）、南岸北广场（蓝队）与正南门内空旷广场（自由，避开南门牌坊 z=294！）
    base =
      team === 'red'
        ? { x: -217, z: 298, yaw: Math.PI }
        : team === 'blue'
          ? { x: -217, z: 248, yaw: 0 }
          : { x: -217, z: 264, yaw: Math.PI };
  }

  const isTooClose = (cx: number, cz: number) => {
    if (!avoidPoints) return false;
    for (let i = 0; i < avoidPoints.length; i++) {
      if (Math.hypot(cx - avoidPoints[i].x, cz - avoidPoints[i].z) < 2.1) return true;
    }
    return false;
  };

  const angle = (slotIdx / 8) * Math.PI * 2;
  const radius = 5 + (slotIdx % 3) * 4;
  for (let r = radius; r <= 42; r += 3) {
    for (let k = 0; k < 8; k++) {
      const a = angle + (k * Math.PI) / 4;
      const nx = base.x + Math.cos(a) * r;
      const nz = base.z + Math.sin(a) * r;
      if (nx <= WORLD.MIN_X + 12 || nx >= WORLD.MAX_X - 12 || nz <= WORLD.MIN_Z + 12 || nz >= WORLD.MAX_Z - 12) continue;
      if (isTooClose(nx, nz)) continue;
      const terr = sampleTerrain(nx, nz);
      if (!terr.isWater && (!collider || !collider.collidesBox(nx, terr.height + 0.05, nz, 0.55, 1.8))) {
        return { x: nx, y: Math.max(2, terr.height), z: nz, yaw: base.yaw };
      }
    }
  }
  const fallbackBase = { x: -217, z: team === 'blue' ? 248 : 264, yaw: base.yaw };
  const baseTerr = sampleTerrain(fallbackBase.x, fallbackBase.z);
  return { ...fallbackBase, y: Math.max(2, baseTerr?.height ?? 2) };
}

let peerCtorPromise: Promise<typeof Peer> | null = null;
function loadPeerCtor(): Promise<typeof Peer> {
  if (!peerCtorPromise) {
    peerCtorPromise = import('peerjs').then((m) => ((m as { default?: typeof Peer }).default ?? m) as typeof Peer);
  }
  return peerCtorPromise;
}

export class P2PRoomClient {
  private callbacks: P2PRoomCallbacks;
  private collider: WorldCollider | null;
  private platform: PlatformAdapter;
  private networkOptions: P2PNetworkOptions;
  private peer: Peer | null = null;
  private connectEpoch = 0;
  private hostConn: DataConnection | null = null;
  private guestConns = new Map<string, DataConnection>();

  private status: RoomConnectionStatus = 'disconnected';
  private roomCode = '';
  private isHost = false;
  private localPlayerId = '';
  private localPlayerName = '团团游侠';
  private phase: RoomPhase = 'idle';
  private config: RoomConfig = { ...DEFAULT_ROOM_CONFIG };
  private redScore = 0;
  private blueScore = 0;
  private timeRemainingSec = 180;
  private errorMessage = '';
  private statusHint = '';

  // Host 权威实体表 / Guest 镜像成员表
  private hostEntities = new Map<string, HostEntity>();
  private hostProjectiles: HostProjectile[] = [];
  private arenaCenter: { x: number; z: number } | null = null;
  private matchEndAt = 0;
  private guestMembers: RoomMember[] = [];
  private localHp = 100;
  private localAlive = true;
  private localVehicleHp = 0;
  private localVehicleMaxHp = 0;
  private localPassengerOf: string | null = null;
  private localSeatIndex = -1;
  private localPassengerVehicle: VehicleMode | null = null;
  private localRideId: string | null = null;
  private localRideSeatIndex = -1;
  private rideRegistry: PublicRideRegistry | null = null;
  private getWorldRidesState: (() => WorldRidesSyncState | undefined) | null = null;
  private tmpRidePose = createEmptySeatPose();
  private activeIslandTheme: BoardGameKind | null = null;
  private tableGame: BoardGameKind | null = null;
  private tableSeats: HuxinTableSeatOccupant[] = [];
  private tableRawState: unknown = null;

  private syncAcc = 0;
  private msgSeq = 1;
  private lastLocalPos: { x: number; y: number; z: number; at: number } | null = null;
  private joinTimer: number | null = null;
  private joinRetryTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private unbindVisibility: (() => void) | null = null;

  constructor(
    callbacks: P2PRoomCallbacks = {},
    collider?: WorldCollider | null,
    platform: PlatformAdapter = createBrowserPlatformAdapter(),
    networkOptions: P2PNetworkOptions = {},
  ) {
    this.callbacks = callbacks;
    this.collider = collider ?? null;
    this.platform = platform;
    this.networkOptions = networkOptions;
  }

  private buildPeerOptions(): PeerOptions {
    const opts: PeerOptions = {
      config: {
        iceServers: this.networkOptions.iceServers?.length
          ? (this.networkOptions.iceServers as RTCIceServer[])
          : DEFAULT_ICE_SERVERS,
      },
      debug: 0,
    };
    if (this.networkOptions.peerServer) {
      opts.host = this.networkOptions.peerServer.host;
      if (this.networkOptions.peerServer.port !== undefined) opts.port = this.networkOptions.peerServer.port;
      if (this.networkOptions.peerServer.path !== undefined) opts.path = this.networkOptions.peerServer.path;
      if (this.networkOptions.peerServer.secure !== undefined) opts.secure = this.networkOptions.peerServer.secure;
    }
    return opts;
  }

  get active(): boolean {
    return this.status === 'connected';
  }

  get isHostAuthority(): boolean {
    return this.status === 'connected' && this.isHost;
  }

  get currentRideId(): string | null {
    return this.localRideId;
  }

  get currentRideSeatIndex(): number {
    return this.localRideSeatIndex;
  }

  setRideHooks(
    registry: PublicRideRegistry | null,
    getWorldRidesState?: () => WorldRidesSyncState | undefined,
  ) {
    this.rideRegistry = registry;
    this.getWorldRidesState = getWorldRidesState ?? null;
  }

  get currentPlayerId(): string {
    return this.localPlayerId;
  }

  get inPlayingMatch(): boolean {
    return this.status === 'connected' && this.phase === 'playing';
  }

  get isCombatMatch(): boolean {
    return this.inPlayingMatch && this.config.mode !== 'coop_roam';
  }

  get currentHp(): number {
    return this.localHp;
  }

  get currentAlive(): boolean {
    return this.localAlive;
  }

  get currentVehicleHp(): number {
    return this.localVehicleHp;
  }

  get currentVehicleMaxHp(): number {
    return this.localVehicleMaxHp;
  }

  get currentPassengerOf(): string | null {
    return this.localPassengerOf;
  }

  get currentSeatIndex(): number {
    return this.localSeatIndex;
  }

  get currentPassengerVehicle(): VehicleMode | null {
    return this.localPassengerVehicle;
  }

  get currentRoomMode() {
    return this.config.mode;
  }

  get localTeam(): TeamId {
    if (this.isHost) return this.hostEntities.get(this.localPlayerId)?.team ?? 'none';
    return this.guestMembers.find((m) => m.id === this.localPlayerId)?.team ?? 'none';
  }

  setPlayerName(name: string) {
    const clean = name.trim().slice(0, 16);
    if (!clean) return;
    this.localPlayerName = clean;
    if (this.isHost) {
      const me = this.hostEntities.get(this.localPlayerId);
      if (me) {
        me.name = clean;
        this.broadcastRoomSync();
        this.emitRoom();
      }
    }
  }

  getSnapshot(): RoomSnapshot {
    const members: RoomMember[] = this.isHost
      ? Array.from(this.hostEntities.values()).map((e) => ({
          id: e.id,
          name: e.name,
          isHost: e.isHost,
          isBot: e.isBot,
          team: e.team,
          skinId: e.skinId,
          weaponId: e.weaponId,
          kills: e.kills,
          deaths: e.deaths,
          hp: Math.round(e.hp),
          maxHp: e.maxHp,
          alive: e.alive,
        }))
      : this.guestMembers;

    return {
      status: this.status,
      roomCode: this.roomCode,
      isHost: this.isHost,
      localPlayerId: this.localPlayerId,
      localPlayerName: this.localPlayerName,
      phase: this.phase,
      config: { ...this.config },
      members,
      redScore: this.redScore,
      blueScore: this.blueScore,
      timeRemainingSec: Math.max(0, this.timeRemainingSec),
      errorMessage: this.errorMessage,
      statusHint: this.statusHint,
    };
  }

  private emitRoom() {
    this.callbacks.onRoomUpdate?.(this.getSnapshot());
  }

  private setStatusHint(hint: string) {
    if (this.statusHint === hint) return;
    this.statusHint = hint;
    this.emitRoom();
  }

  private clearJoinTimer() {
    if (this.joinTimer !== null) {
      this.platform.clearTimeout(this.joinTimer);
      this.joinTimer = null;
    }
  }

  private clearJoinRetryTimer() {
    if (this.joinRetryTimer !== null) {
      this.platform.clearTimeout(this.joinRetryTimer);
      this.joinRetryTimer = null;
    }
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer !== null) {
      this.platform.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private bindVisibilityRecovery() {
    this.unbindVisibility?.();
    this.unbindVisibility = null;
    if (typeof this.platform.onVisibilityChange !== 'function') return;
    this.unbindVisibility = this.platform.onVisibilityChange((hidden) => {
      if (hidden) return;
      // 手机浏览器切去微信发链接再切回前台时，自动恢复 PeerJS 信令 WebSocket
      if (this.peer && !this.peer.destroyed && this.peer.disconnected && this.status === 'connected') {
        this.reconnectAttempts = 0;
        this.setStatusHint('切回前台，正在恢复联机信令...');
        try {
          this.peer.reconnect();
        } catch {
          this.scheduleSignalReconnect();
        }
      }
    });
  }

  private scheduleSignalReconnect() {
    if (!this.peer || this.peer.destroyed || this.status !== 'connected') return;
    if (this.reconnectTimer !== null) return;
    if (this.reconnectAttempts >= MAX_SIGNAL_RECONNECT_ATTEMPTS) {
      this.setStatusHint('信令暂时断开，切换网络或刷新页面可恢复邀请');
      return;
    }
    this.reconnectAttempts++;
    const delayMs = Math.min(8000, 1200 * this.reconnectAttempts);
    this.setStatusHint(`信令波动，正在自动重连（${this.reconnectAttempts}/${MAX_SIGNAL_RECONNECT_ATTEMPTS}）...`);
    this.reconnectTimer = this.platform.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.peer || this.peer.destroyed || this.status !== 'connected') return;
      if (!this.peer.disconnected) {
        this.reconnectAttempts = 0;
        this.setStatusHint('');
        return;
      }
      try {
        this.peer.reconnect();
      } catch {
        this.scheduleSignalReconnect();
      }
    }, delayMs);
  }

  // ===== 1. 房主建房 =====
  createRoom(hostName: string, localState: LocalPlayerNetState) {
    this.leaveRoom(false);
    this.localPlayerName = hostName.trim() || '大明湖房主';
    this.roomCode = generateRoomCode();
    this.isHost = true;
    this.status = 'creating';
    this.phase = 'lobby';
    this.errorMessage = '';
    this.statusHint = '正在连接信令服务器...';
    this.config = { ...DEFAULT_ROOM_CONFIG };
    this.redScore = 0;
    this.blueScore = 0;
    this.timeRemainingSec = this.config.matchDurationSec;
    this.localHp = 100;
    this.localAlive = true;
    this.reconnectAttempts = 0;
    this.emitRoom();

    const peerId = `${PEER_PREFIX}${this.roomCode}`;
    const epoch = ++this.connectEpoch;
    this.joinTimer = this.platform.setTimeout(() => {
      if (this.status === 'creating') {
        this.failConnection('连接信令服务器超时，请检查网络后重试');
      }
    }, SIGNAL_TIMEOUT_MS);

    void loadPeerCtor()
      .then((PeerCtor) => {
        if (this.connectEpoch !== epoch) return;
        const peer = new PeerCtor(peerId, this.buildPeerOptions());
        this.peer = peer;
        this.bindVisibilityRecovery();

        peer.on('open', (id) => {
          this.clearJoinTimer();
          this.clearReconnectTimer();
          this.reconnectAttempts = 0;
          this.statusHint = '';

          // 断线自动重连成功后再次触发 open，仅恢复信令，切勿清空现有房间成员
          if (this.status === 'connected') {
            this.emitRoom();
            return;
          }

          this.localPlayerId = id;
          this.status = 'connected';
          this.hostEntities.clear();
          this.hostEntities.set(id, {
            id,
            name: this.localPlayerName,
            isHost: true,
            isBot: false,
            team: 'red',
            x: localState.x,
            y: localState.y,
            z: localState.z,
            yaw: localState.yaw,
            vehicle: localState.vehicle,
            boatStyle: localState.boatStyle ?? 'rowboat',
            passengerOf: null,
            seatIndex: -1,
            rideId: null,
            rideSeatIndex: -1,
            vehicleHp: getVehicleMaxHp(localState.vehicle),
            vehicleMaxHp: getVehicleMaxHp(localState.vehicle),
            skinId: localState.skinId,
            weaponId: localState.weaponId,
            hp: 100,
            maxHp: 100,
            alive: true,
            kills: 0,
            deaths: 0,
            respawnTimer: 0,
            respawnAt: 0,
            lastFireAt: 0,
            lastSeenAt: this.platform.now(),
            lastChatAt: 0,
            vehicleDamagedRatio: 1,
            vehicleDamagedAt: 0,
            botHomeX: localState.x,
            botHomeZ: localState.z,
            botPhase: 0,
            botFireCd: 0,
          });
          this.emitRoom();
          this.callbacks.onNotice?.('联机房间已创建', `房间码 ${this.roomCode}，好友扫码或点链接即可直连！`);
        });

        peer.on('connection', (conn) => {
          this.setupHostGuestConnection(conn);
        });

        peer.on('disconnected', () => {
          if (this.peer !== peer || peer.destroyed) return;
          if (this.status === 'connected') {
            this.scheduleSignalReconnect();
          }
        });

        peer.on('error', (err) => {
          if (this.peer !== peer) return;
          // 房间已建好后遇到可恢复的网络/信令瞬断，保持现有对局并尝试自动重连信令
          if (this.status === 'connected' && RECOVERABLE_PEER_ERRORS.has(err.type)) {
            this.scheduleSignalReconnect();
            return;
          }
          this.clearJoinTimer();
          const msg =
            err.type === 'unavailable-id'
              ? '房间码冲突，请重新点击创建房间'
              : `无法连接 P2P 信令服务（${err.type || 'unknown'}），请稍后重试`;
          this.failConnection(msg);
        });
      })
      .catch(() => {
        if (this.connectEpoch !== epoch) return;
        this.failConnection('联机模块加载失败，请检查网络连接后重试');
      });
  }

  private setupHostGuestConnection(conn: DataConnection) {
    conn.on('data', (raw) => {
      const msg = raw as ClientToHostMsg;
      if (!msg || typeof msg !== 'object') return;
      this.handleClientMessage(conn, msg);
    });

    const onDisconnect = () => {
      const guestId = conn.peer;
      const entity = this.hostEntities.get(guestId);
      this.guestConns.delete(guestId);
      if (entity) {
        this.ejectPassengersOf(guestId, entity.vehicle === 'heli' && entity.y > 5.5, '司机已离开房间');
        this.rideRegistry?.removeRider(guestId);
        this.removePlayerFromTableSeats(guestId);
        this.hostEntities.delete(guestId);
        this.callbacks.onNotice?.('好友离开', `「${entity.name}」已退出房间`);
        this.broadcastRoomSync();
        this.emitRoom();
      }
    };

    conn.on('close', onDisconnect);
    conn.on('error', onDisconnect);
  }

  // ===== 2. 好友加入房间 =====
  joinRoom(rawCode: string, playerName: string, localState: LocalPlayerNetState) {
    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) {
      this.errorMessage = '请输入有效的 6 位房间码';
      this.status = 'error';
      this.emitRoom();
      return;
    }

    this.leaveRoom(false);
    this.localPlayerName = playerName.trim() || '明湖游侠';
    this.roomCode = code;
    this.isHost = false;
    this.status = 'joining';
    this.phase = 'lobby';
    this.errorMessage = '';
    this.statusHint = '正在连接信令服务器...';
    this.localHp = 100;
    this.localAlive = true;
    this.reconnectAttempts = 0;
    this.emitRoom();

    const epoch = ++this.connectEpoch;
    // 阶段 1：连接信令服务器超时
    this.joinTimer = this.platform.setTimeout(() => {
      if (this.status === 'joining') {
        this.failConnection('连接信令服务器超时，请检查网络或切换浏览器后重试');
      }
    }, SIGNAL_TIMEOUT_MS);

    void loadPeerCtor()
      .then((PeerCtor) => {
        if (this.connectEpoch !== epoch) return;
        const peer = new PeerCtor(this.buildPeerOptions());
        this.peer = peer;
        this.bindVisibilityRecovery();

        peer.on('open', (id) => {
          if (this.peer !== peer) return;
          // 仅在首次 joining 时发起对房主的 P2P 建连，避免重连信令时重复 connect
          if (this.status !== 'joining') {
            this.clearReconnectTimer();
            this.reconnectAttempts = 0;
            this.setStatusHint('');
            return;
          }

          this.localPlayerId = id;
          this.clearJoinTimer();
          this.setStatusHint('正在建立 P2P 通道（ICE 穿透中）...');

          // 阶段 2：P2P ICE 打洞 + 房主握手超时（拆分后给予更充裕的手机跨网穿透时间）
          this.joinTimer = this.platform.setTimeout(() => {
            if (this.status === 'joining') {
              this.failConnection(
                '连接房主超时（房主可能已切后台掉线，或当前移动网络 NAT 限制较严；建议房主保持页面在前台或使用系统浏览器重试）',
              );
            }
          }, P2P_CONNECT_TIMEOUT_MS);

          // 使用 reliable: true + json 序列化，确保移动端 Safari/WebView 兼容且关键控制消息零丢包
          const conn = peer.connect(`${PEER_PREFIX}${code}`, {
            reliable: true,
            serialization: 'json',
          });
          this.hostConn = conn;

          // 监听底层 ICE 状态，便于移动端精准提示穿透进度与失败原因
          const pc = (conn as unknown as { peerConnection?: RTCPeerConnection }).peerConnection;
          if (pc) {
            pc.addEventListener('iceconnectionstatechange', () => {
              if (this.hostConn !== conn || this.status !== 'joining') return;
              if (pc.iceConnectionState === 'checking') {
                this.setStatusHint('正在尝试穿透网络连接房主...');
              } else if (pc.iceConnectionState === 'failed') {
                this.failConnection('P2P 网络穿透失败（当前 4G/5G 或防火墙限制较严，请切换同一 Wi-Fi / 热点或更换浏览器重试）');
              }
            });
          }

          const sendJoinPayload = () => {
            this.sendToHost({
              type: 'join',
              name: this.localPlayerName,
              skinId: localState.skinId,
              weaponId: localState.weaponId,
            });
          };

          conn.on('open', () => {
            if (this.hostConn !== conn) return;
            this.setStatusHint('通道已打通，等待房主确认...');
            sendJoinPayload();
            // 若 2.5 秒后仍未收到 welcome（极端情况下首包竞态），补发一次 join
            this.clearJoinRetryTimer();
            this.joinRetryTimer = this.platform.setTimeout(() => {
              this.joinRetryTimer = null;
              if (this.status === 'joining' && this.hostConn === conn && conn.open) {
                sendJoinPayload();
              }
            }, 2500);
          });

          conn.on('data', (raw) => {
            const msg = raw as HostToClientMsg;
            if (!msg || typeof msg !== 'object') return;
            this.handleHostMessage(msg);
          });

          conn.on('close', () => {
            if (this.hostConn !== conn) return;
            if (this.status === 'joining') {
              this.failConnection('房主已退出或握手中断，请确认房间码后重试');
            } else if (this.status === 'connected') {
              this.callbacks.onNotice?.('房间已断开', '房主已关闭房间或网络连接中断');
              this.leaveRoom(false);
            }
          });

          conn.on('error', (err) => {
            if (this.hostConn !== conn) return;
            const errType = (err as { type?: string } | undefined)?.type;
            this.failConnection(
              `与房主建立 P2P 连接失败${errType ? `（${errType}）` : ''}，请确认房间码正确或更换网络重试`,
            );
          });
        });

        peer.on('disconnected', () => {
          if (this.peer !== peer || peer.destroyed) return;
          // 客端连上房主后，DataChannel 已独立于信令服务器，信令断开不影响对局
          if (this.status === 'connected') {
            this.scheduleSignalReconnect();
          }
        });

        peer.on('error', (err) => {
          if (this.peer !== peer) return;
          if (this.status === 'connected' && RECOVERABLE_PEER_ERRORS.has(err.type)) {
            this.scheduleSignalReconnect();
            return;
          }
          this.clearJoinTimer();
          const msg =
            err.type === 'peer-unavailable'
              ? `未找到房间 ${code}，请确认房主页面仍在打开状态且未切后台`
              : `连接 P2P 房间失败（${err.type || 'unknown'}），请检查网络或重试`;
          this.failConnection(msg);
        });
      })
      .catch(() => {
        if (this.connectEpoch !== epoch) return;
        this.failConnection('联机模块加载失败，请检查网络连接后重试');
      });
  }

  private failConnection(message: string) {
    this.clearJoinTimer();
    this.clearJoinRetryTimer();
    this.clearReconnectTimer();
    this.cleanupPeerOnly();
    this.status = 'error';
    this.phase = 'idle';
    this.errorMessage = message;
    this.statusHint = '';
    this.emitRoom();
  }

  private cleanupPeerOnly() {
    this.clearJoinRetryTimer();
    this.clearReconnectTimer();
    this.unbindVisibility?.();
    this.unbindVisibility = null;
    this.hostConn?.close();
    this.hostConn = null;
    for (const c of this.guestConns.values()) c.close();
    this.guestConns.clear();
    this.peer?.destroy();
    this.peer = null;
  }

  leaveRoom(notifyGuests = true) {
    this.connectEpoch++;
    this.clearJoinTimer();
    if (this.isHost && notifyGuests) {
      this.broadcastToGuests({ type: 'room_closed', reason: '房主已解散房间' });
    }
    const wasPassenger = this.localPassengerOf !== null;
    const wasRidingPublic = this.localRideId !== null;
    this.cleanupPeerOnly();
    for (const id of this.hostEntities.keys()) {
      this.rideRegistry?.removeRider(id);
    }
    if (this.localPlayerId) {
      this.rideRegistry?.removeRider(this.localPlayerId);
    }
    this.hostEntities.clear();
    this.hostProjectiles = [];
    this.arenaCenter = null;
    this.matchEndAt = 0;
    this.guestMembers = [];
    this.status = 'disconnected';
    this.phase = 'idle';
    this.roomCode = '';
    this.isHost = false;
    this.errorMessage = '';
    this.statusHint = '';
    this.reconnectAttempts = 0;
    this.lastLocalPos = null;
    this.localHp = 100;
    this.localAlive = true;
    this.localVehicleHp = 0;
    this.localVehicleMaxHp = 0;
    this.localPassengerOf = null;
    this.localSeatIndex = -1;
    this.localPassengerVehicle = null;
    this.localRideId = null;
    this.localRideSeatIndex = -1;
    this.activeIslandTheme = null;
    this.tableGame = null;
    this.tableSeats = [];
    this.tableRawState = null;
    // 仅在确实处于乘客状态时才通知引擎离座，避免建房/进房误清除正在驾驶的载具
    if (wasPassenger) {
      this.callbacks.onPassengerSync?.({ driverId: null, seatIndex: -1, driverVehicle: null, autoParachute: false });
    }
    if (wasRidingPublic) {
      this.callbacks.onRideSync?.({ rideId: null, seatIndex: -1 });
    }
    this.callbacks.onWorldSnapshot?.([], this.localPlayerId);
    this.emitRoom();
  }

  // ===== 3. 房间配置与开局 =====
  updateConfig(patch: Partial<RoomConfig>) {
    if (!this.isHost || this.status !== 'connected') return;
    const prevMode = this.config.mode;
    this.config = { ...this.config, ...patch };
    if (this.phase === 'playing' && patch.mode !== undefined && patch.mode !== prevMode) {
      // 进行中实时切换玩法模式：从自由同游切入对战自动初始化计时与AI，切回自由同游自动清理AI并全员满血继续同游！
      if (patch.mode === 'coop_roam') {
        for (const [id, e] of this.hostEntities.entries()) {
          if (e.isBot) this.hostEntities.delete(id);
          else {
            e.team = 'none';
            e.hp = 100;
            e.alive = true;
            e.respawnTimer = 0;
            e.respawnAt = 0;
          }
        }
        this.hostProjectiles = [];
        this.timeRemainingSec = 0;
        this.matchEndAt = 0;
        this.localHp = 100;
        this.localAlive = true;
        this.broadcastRoomSync();
        this.broadcastWorldSnapshot();
        this.emitRoom();
        this.callbacks.onNotice?.('已切回自由同游', '随时可赏景游玩，双方同时拔枪亦可原地自由切磋！');
        return;
      }
      this.startMatch();
      return;
    }
    if (this.config.mode === 'team') {
      this.rebalanceHumanTeams();
    } else {
      for (const e of this.hostEntities.values()) {
        if (!e.isBot) e.team = 'none';
      }
    }
    this.broadcastRoomSync();
    this.emitRoom();
  }

  switchTeam(team: TeamId) {
    if (this.status !== 'connected' || this.phase === 'playing' || !VALID_TEAMS.has(team)) return;
    if (this.isHost) {
      const me = this.hostEntities.get(this.localPlayerId);
      if (me) {
        me.team = team;
        this.broadcastRoomSync();
        this.emitRoom();
      }
    } else {
      this.sendToHost({ type: 'switch_team', team });
    }
  }

  startMatch() {
    if (!this.isHost || this.status !== 'connected') return;
    // 先移除旧 AI
    for (const [id, e] of this.hostEntities.entries()) {
      if (e.isBot) this.hostEntities.delete(id);
    }

    this.phase = 'playing';
    this.hostProjectiles = [];
    this.redScore = 0;
    this.blueScore = 0;
    this.timeRemainingSec = this.config.mode === 'coop_roam' ? 0 : this.config.matchDurationSec;
    this.matchEndAt =
      this.config.mode === 'coop_roam' ? 0 : this.platform.now() + this.config.matchDurationSec * 1000;

    // 以房主当前所在区域（如西北游乐园、超然楼、历下亭等）作为本局主战场，不再强制拉回南门！
    const hostMe = this.hostEntities.get(this.localPlayerId);
    if (hostMe && (Math.abs(hostMe.x) > 1 || Math.abs(hostMe.z) > 1)) {
      this.arenaCenter = { x: hostMe.x, z: hostMe.z };
    } else {
      this.arenaCenter = null;
    }

    if (this.config.mode === 'team') {
      this.rebalanceHumanTeams();
      if (this.config.fillBots) this.spawnTeamBots();
    } else if (this.config.mode === 'ffa') {
      for (const e of this.hostEntities.values()) e.team = 'none';
      if (this.config.fillBots) this.spawnFfaBots();
    } else {
      for (const e of this.hostEntities.values()) e.team = 'none';
    }

    // 重置血量、战绩并就近分发安全出生点（保留游乐场等同区域畅玩体验）
    let idx = 0;
    const placedPoints: Array<{ x: number; z: number }> = [];
    for (const e of this.hostEntities.values()) {
      const wasPassenger = e.passengerOf !== null;
      e.hp = 100;
      e.maxHp = 100;
      e.alive = true;
      e.kills = 0;
      e.deaths = 0;
      e.respawnTimer = 0;
      e.respawnAt = 0;
      e.vehicleDamagedRatio = 1;
      e.vehicleDamagedAt = 0;
      if (this.config.mode !== 'coop_roam') {
        if (wasPassenger) {
          e.passengerOf = null;
          e.seatIndex = -1;
          this.emitPassengerSync(e.id, null, -1, null, false);
        }
        if (e.rideId) {
          this.rideRegistry?.removeRider(e.id);
          e.rideId = null;
          e.rideSeatIndex = -1;
          this.emitRideSync(e.id, null, -1);
        }
        e.vehicle = 'foot';
        e.vehicleHp = 0;
        e.vehicleMaxHp = 0;
        const sp = getSafeSpawnPoint(e.team, idx++, this.collider, this.arenaCenter, placedPoints);
        placedPoints.push({ x: sp.x, z: sp.z });
        e.x = sp.x;
        e.z = sp.z;
        e.y = sp.y;
        e.yaw = sp.yaw;
        e.botHomeX = sp.x;
        e.botHomeZ = sp.z;
        if (e.id === this.localPlayerId) {
          this.localVehicleHp = 0;
          this.localVehicleMaxHp = 0;
          this.callbacks.onLocalRespawn?.(sp.x, sp.z, sp.yaw);
        } else if (!e.isBot) {
          const conn = this.guestConns.get(e.id);
          if (conn?.open) {
            conn.send({ type: 'respawn', targetId: e.id, x: sp.x, z: sp.z, yaw: sp.yaw } satisfies HostToClientMsg);
          }
        }
      }
    }

    this.localHp = 100;
    this.localAlive = true;
    this.broadcastRoomSync();
    this.broadcastWorldSnapshot();
    this.emitRoom();

    const modeTitle =
      this.config.mode === 'coop_roam'
        ? '自由同游已开始'
        : this.config.mode === 'ffa'
          ? '个人混战开始！'
          : `${this.config.teamSize}v${this.config.teamSize} 红蓝对抗开始！`;
    this.callbacks.onNotice?.(modeTitle, '祝各位大明湖游侠玩得开心！');
  }

  private rebalanceHumanTeams() {
    let redCount = 0;
    let blueCount = 0;
    for (const e of this.hostEntities.values()) {
      if (e.isBot) continue;
      if (e.team === 'red') redCount++;
      else if (e.team === 'blue') blueCount++;
    }
    for (const e of this.hostEntities.values()) {
      if (e.isBot) continue;
      if (e.team !== 'red' && e.team !== 'blue') {
        if (redCount <= blueCount) {
          e.team = 'red';
          redCount++;
        } else {
          e.team = 'blue';
          blueCount++;
        }
      }
    }
  }

  private spawnTeamBots() {
    let redCount = 0;
    let blueCount = 0;
    for (const e of this.hostEntities.values()) {
      if (e.team === 'red') redCount++;
      else if (e.team === 'blue') blueCount++;
    }
    const targetPerTeam = this.config.teamSize;
    let botIdx = 0;
    while (redCount < targetPerTeam) {
      this.addBot('red', BOT_NAMES_RED[redCount % BOT_NAMES_RED.length], botIdx++);
      redCount++;
    }
    while (blueCount < targetPerTeam) {
      this.addBot('blue', BOT_NAMES_BLUE[blueCount % BOT_NAMES_BLUE.length], botIdx++);
      blueCount++;
    }
  }

  private spawnFfaBots() {
    const targetTotal = Math.max(4, Math.min(8, this.config.teamSize * 2));
    let count = this.hostEntities.size;
    let botIdx = 0;
    while (count < targetTotal) {
      const name = (botIdx % 2 === 0 ? BOT_NAMES_RED : BOT_NAMES_BLUE)[botIdx % 5];
      this.addBot('none', name, botIdx++);
      count++;
    }
  }

  private addBot(team: TeamId, name: string, idx: number) {
    const id = `bot_${team}_${idx}_${Date.now()}`;
    const sp = getSafeSpawnPoint(team, idx + 2, this.collider, this.arenaCenter);
    this.hostEntities.set(id, {
      id,
      name: `${name}[AI]`,
      isHost: false,
      isBot: true,
      team,
      x: sp.x,
      y: sp.y,
      z: sp.z,
      yaw: sp.yaw,
      vehicle: 'foot',
      boatStyle: 'rowboat',
      passengerOf: null,
      seatIndex: -1,
      rideId: null,
      rideSeatIndex: -1,
      vehicleHp: 0,
      vehicleMaxHp: 0,
      skinId: BOT_SKINS[idx % BOT_SKINS.length],
      weaponId: idx % 3 === 0 ? 'lotus_mortar' : idx % 3 === 1 ? 'quehua_bow' : 'spring_blaster',
      hp: 100,
      maxHp: 100,
      alive: true,
      kills: 0,
      deaths: 0,
      respawnTimer: 0,
      respawnAt: 0,
      lastFireAt: 0,
      lastSeenAt: this.platform.now(),
      lastChatAt: 0,
      vehicleDamagedRatio: 1,
      vehicleDamagedAt: 0,
      botHomeX: sp.x,
      botHomeZ: sp.z,
      botPhase: idx * 1.1,
      botFireCd: 1.4 + Math.random() * 1.2,
    });
  }

  // ===== 4. 开火与快捷气泡聊天 =====
  sendFire(x: number, y: number, z: number, yaw: number, weaponId: WeaponId, pitch = 0) {
    if (this.status !== 'connected' || !this.localAlive) return;
    if (this.isHost) {
      this.processAuthoritativeFire(this.localPlayerId, x, y, z, yaw, weaponId, pitch);
    } else {
      this.sendToHost({ type: 'fire', x, y, z, yaw, pitch, weaponId });
    }
  }

  sendQuickChat(text: string) {
    if (this.status !== 'connected' || !text.trim()) return;
    const clean = text.trim().slice(0, 36);
    if (this.isHost) {
      const me = this.hostEntities.get(this.localPlayerId);
      const team = me?.team ?? 'none';
      this.broadcastChat(this.localPlayerId, this.localPlayerName, clean, team);
    } else {
      this.sendToHost({ type: 'chat', text: clean });
    }
  }

  sendFireworkCast(
    tool: FireworkToolId,
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    seed: number,
  ) {
    if (this.status !== 'connected') return;
    const fx = Number(x.toFixed(2));
    const fy = Number(y.toFixed(2));
    const fz = Number(z.toFixed(2));
    const fdx = Number(dx.toFixed(3));
    const fdy = Number(dy.toFixed(3));
    const fdz = Number(dz.toFixed(3));
    if (this.isHost) {
      this.broadcastToGuests({
        type: 'firework_cast_broadcast',
        casterId: this.localPlayerId,
        tool,
        x: fx,
        y: fy,
        z: fz,
        dx: fdx,
        dy: fdy,
        dz: fdz,
        seed,
      });
    } else {
      this.sendToHost({
        type: 'firework_cast',
        tool,
        x: fx,
        y: fy,
        z: fz,
        dx: fdx,
        dy: fdy,
        dz: fdz,
        seed,
      });
    }
  }

  requestIslandTheme(theme: BoardGameKind | null) {
    if (this.status !== 'connected') return;
    if (this.isHost) {
      this.activeIslandTheme = theme;
      this.broadcastToGuests({
        type: 'island_theme_sync',
        theme,
        actorName: this.localPlayerName,
      });
    } else {
      this.sendToHost({ type: 'island_theme_request', theme });
    }
  }

  /** 请求认领湖心亭棋牌桌空闲真人座位（若满席则自动进入自由围观席） */
  claimTableSeat() {
    if (this.status !== 'connected') return;
    if (this.isHost) {
      this.processClaimTableSeat(this.localPlayerId);
    } else {
      this.sendToHost({ type: 'table_action', action: 'claim_seat' });
    }
  }

  /** 离座让出湖心亭棋牌座位（若有对局进行中，空位自动由国风 AI 茶友无缝接管！） */
  leaveTableSeat() {
    if (this.status !== 'connected') return;
    if (this.isHost) {
      this.removePlayerFromTableSeats(this.localPlayerId);
    } else {
      this.sendToHost({ type: 'table_action', action: 'leave_seat' });
    }
  }

  /** 请求在联机棋牌桌上开启指定桌游 */
  requestTableLaunch(game: BoardGameKind) {
    if (this.status !== 'connected') return;
    if (this.isHost) {
      this.tableGame = game;
      this.activeIslandTheme = game;
      this.pruneExcessSeatsForGame(game);
      this.broadcastTableState(this.localPlayerId);
    } else {
      this.sendToHost({ type: 'table_action', action: 'launch_game', game });
    }
  }

  /** 房主权威推送最新桌面棋牌状态（按每位接收者座位自动脱敏暗牌后定向广播给全房间含围观好友！） */
  pushHostTableState(rawState: unknown, gameOverride?: BoardGameKind | null) {
    if (this.status !== 'connected' || !this.isHost) return;
    if (gameOverride !== undefined) {
      this.tableGame = gameOverride;
    }
    this.tableRawState = rawState;
    this.broadcastTableState(this.localPlayerId);
  }

  /** 客机向房主提交一步棋牌动作 */
  sendTableGameMove(move: unknown) {
    if (this.status !== 'connected' || this.isHost) return;
    this.sendToHost({ type: 'table_action', action: 'game_move', move });
  }

  private pruneExcessSeatsForGame(game: BoardGameKind | null) {
    const maxS = getMaxSeatsForBoardGame(game);
    this.tableSeats = this.tableSeats.filter((s) => s.seat >= 0 && s.seat < maxS);
  }

  private processClaimTableSeat(playerId: string) {
    const ent = this.hostEntities.get(playerId);
    if (!ent) return;
    const existing = this.tableSeats.find((s) => s.playerId === playerId);
    if (existing) {
      existing.playerName = ent.name;
      existing.skinId = ent.skinId;
      this.broadcastTableState(playerId);
      return;
    }
    const maxS = getMaxSeatsForBoardGame(this.tableGame);
    const taken = new Set(this.tableSeats.map((s) => s.seat));
    let assigned = -1;
    for (let i = 0; i < maxS; i++) {
      if (!taken.has(i)) {
        assigned = i;
        break;
      }
    }
    if (assigned >= 0) {
      this.tableSeats.push({
        seat: assigned,
        playerId,
        playerName: ent.name,
        skinId: ent.skinId,
      });
    }
    this.broadcastTableState(playerId);
  }

  private removePlayerFromTableSeats(playerId: string) {
    const before = this.tableSeats.length;
    this.tableSeats = this.tableSeats.filter((s) => s.playerId !== playerId);
    if (this.tableSeats.length === 0 && before > 0) {
      this.tableGame = null;
      this.tableRawState = null;
    }
    if (this.tableSeats.length !== before) {
      this.broadcastTableState(playerId);
    }
  }

  private sendMaskedTableStateToGuest(guestId: string, conn: DataConnection, actorId?: string) {
    if (!conn.open) return;
    const occ = this.tableSeats.find((s) => s.playerId === guestId);
    const recipientSeat = occ ? occ.seat : -1;
    conn.send({
      type: 'table_state_sync',
      game: this.tableGame,
      seats: this.tableSeats,
      state: maskTableStateForSeat(this.tableGame, this.tableRawState, recipientSeat),
      actorId,
    } satisfies HostToClientMsg);
  }

  private broadcastTableState(actorId?: string) {
    // 1. 通知房主本地引擎刷新真人座席列表
    this.callbacks.onTableStateSync?.({
      game: this.tableGame,
      seats: [...this.tableSeats],
      state: this.tableRawState,
      actorId,
    });
    // 2. 按各客机真实座位脱敏私密暗牌后逐一定向推送（未入座围观玩家收到全暗牌脱敏态，可实时在桌上看到 3D 走子/出牌！）
    for (const [gid, conn] of this.guestConns.entries()) {
      this.sendMaskedTableStateToGuest(gid, conn, actorId);
    }
  }

  requestBoardVehicle(driverId: string) {
    if (this.status !== 'connected' || !this.localAlive) return;
    if (this.isHost) {
      this.processBoardVehicle(this.localPlayerId, driverId);
    } else {
      this.sendToHost({ type: 'board_vehicle', driverId });
    }
  }

  requestLeaveVehicle(wantParachute = false) {
    if (this.status !== 'connected' || !this.localPassengerOf) return;
    if (this.isHost) {
      this.processLeaveVehicle(this.localPlayerId, wantParachute);
    } else {
      this.sendToHost({ type: 'leave_vehicle', wantParachute });
    }
  }

  requestBoardRide(rideId: string, preferredSeat?: number) {
    if (this.status !== 'connected' || !this.localAlive) return;
    if (this.isHost) {
      this.processBoardRide(this.localPlayerId, rideId, preferredSeat);
    } else {
      this.sendToHost({ type: 'board_ride', rideId, preferredSeat });
    }
  }

  requestSwitchRideSeat(rideId: string) {
    if (this.status !== 'connected' || !this.localAlive) return;
    if (this.isHost) {
      this.processSwitchRideSeat(this.localPlayerId, rideId);
    } else {
      this.sendToHost({ type: 'switch_ride_seat', rideId });
    }
  }

  requestLeaveRide() {
    if (this.status !== 'connected' || !this.localRideId) return;
    if (this.isHost) {
      this.processLeaveRide(this.localPlayerId);
    } else {
      this.sendToHost({ type: 'leave_ride' });
    }
  }

  requestRideAction(rideId: string, action: 'launch' | 'bell') {
    if (this.status !== 'connected' || !this.localAlive) return;
    if (this.isHost) {
      this.processRideAction(this.localPlayerId, rideId, action);
    } else {
      this.sendToHost({ type: 'ride_action', rideId, action });
    }
  }

  private emitRideSync(targetId: string, rideId: string | null, seatIndex: number, reason?: string) {
    if (targetId === this.localPlayerId) {
      this.localRideId = rideId;
      this.localRideSeatIndex = seatIndex;
      this.callbacks.onRideSync?.({ rideId, seatIndex, reason });
      if (reason) this.callbacks.onNotice?.('同乘提示', reason);
    } else {
      const conn = this.guestConns.get(targetId);
      if (conn?.open) {
        conn.send({
          type: 'ride_sync',
          targetId,
          rideId,
          seatIndex,
          reason,
        } satisfies HostToClientMsg);
      }
    }
  }

  private processBoardRide(playerId: string, rideId: string, preferredSeat?: number) {
    if (!this.rideRegistry) return;
    const entity = this.hostEntities.get(playerId);
    if (!entity || !entity.alive) return;
    const ride = this.rideRegistry.get(rideId);
    if (!ride) return;

    // 校验玩家确实在设施合理邻近范围内（叮铛车允许一键呼车，故放宽）
    if (ride.kind !== 'bus') {
      const anchor = ride.getInteractAnchor(entity.x, entity.y, entity.z);
      if (!anchor || anchor.dist > Math.max(28, ride.interactRadius + 10)) {
        return;
      }
    }

    if (entity.passengerOf) {
      this.processLeaveVehicle(playerId, false);
    }
    if (getVehicleMaxPassengers(entity.vehicle) > 0) {
      this.ejectPassengersOf(playerId, entity.vehicle === 'heli' && entity.y > 5.5, '司机已下车');
      entity.vehicleHp = 0;
      entity.vehicleMaxHp = 0;
    }

    const res = this.rideRegistry.assignRider(playerId, rideId, entity.x, entity.y, entity.z, preferredSeat);
    if (!res.ok) {
      this.emitRideSync(playerId, entity.rideId ?? null, entity.rideSeatIndex ?? -1, res.reason);
      return;
    }
    entity.rideId = rideId;
    entity.rideSeatIndex = res.seatIndex;
    entity.vehicle = rideKindToVehicleMode(ride.kind);
    if (ride.getSeatPose(res.seatIndex, this.tmpRidePose)) {
      entity.x = this.tmpRidePose.x;
      entity.y = this.tmpRidePose.y;
      entity.z = this.tmpRidePose.z;
      entity.yaw = this.tmpRidePose.yaw;
    }
    this.emitRideSync(playerId, rideId, res.seatIndex);
    this.broadcastWorldSnapshot();
  }

  private processSwitchRideSeat(playerId: string, rideId: string) {
    if (!this.rideRegistry) return;
    const entity = this.hostEntities.get(playerId);
    if (!entity || !entity.alive || entity.rideId !== rideId) return;
    const res = this.rideRegistry.switchSeat(playerId);
    if (!res.ok) {
      this.emitRideSync(playerId, entity.rideId, entity.rideSeatIndex ?? -1, res.reason);
      return;
    }
    entity.rideSeatIndex = res.seatIndex;
    this.emitRideSync(playerId, res.rideId, res.seatIndex);
    this.broadcastWorldSnapshot();
  }

  private processLeaveRide(playerId: string, reason?: string) {
    const entity = this.hostEntities.get(playerId);
    if (!entity || !entity.rideId) return;
    const prevRideId = entity.rideId;
    const prevSeat = entity.rideSeatIndex ?? -1;
    const ride = this.rideRegistry?.get(prevRideId);
    this.rideRegistry?.removeRider(playerId);
    entity.rideId = null;
    entity.rideSeatIndex = -1;
    entity.vehicle = 'foot';
    if (ride && prevSeat >= 0) {
      const exit = ride.getExitPos(prevSeat, { x: entity.x, y: entity.y, z: entity.z });
      entity.x = exit.x;
      entity.y = exit.y;
      entity.z = exit.z;
      if (typeof exit.yaw === 'number') entity.yaw = exit.yaw;
    }
    this.emitRideSync(playerId, null, -1, reason);
    this.broadcastWorldSnapshot();
  }

  private processRideAction(playerId: string, rideId: string, action: 'launch' | 'bell') {
    if (!this.rideRegistry) return;
    const entity = this.hostEntities.get(playerId);
    const ride = this.rideRegistry.get(rideId);
    if (!entity || !ride) return;
    ride.onRideAction?.(action);
    this.callbacks.onRideEvent?.({ rideId, action, actorName: entity.name });
    this.broadcastToGuests({ type: 'ride_event', rideId, action, actorName: entity.name });
    this.broadcastWorldSnapshot();
  }

  private emitPassengerSync(
    targetId: string,
    driverId: string | null,
    seatIndex: number,
    driverVehicle: VehicleMode | null,
    autoParachute: boolean,
    ejectReason?: string,
  ) {
    if (targetId === this.localPlayerId) {
      this.localPassengerOf = driverId;
      this.localSeatIndex = seatIndex;
      this.localPassengerVehicle = driverVehicle;
      this.callbacks.onPassengerSync?.({ driverId, seatIndex, driverVehicle, autoParachute, ejectReason });
      if (ejectReason) this.callbacks.onNotice?.('载具提示', ejectReason);
    } else {
      const conn = this.guestConns.get(targetId);
      if (conn?.open) {
        conn.send({
          type: 'passenger_sync',
          targetId,
          driverId,
          seatIndex,
          driverVehicle,
          autoParachute,
          ejectReason,
        } satisfies HostToClientMsg);
      }
    }
  }

  private processBoardVehicle(passengerId: string, driverId: string) {
    const passenger = this.hostEntities.get(passengerId);
    const driver = this.hostEntities.get(driverId);
    if (!passenger || !driver || !passenger.alive || !driver.alive) return;
    if (passengerId === driverId) return;
    // 校验物理邻近距离（<= 16m）并禁止正在驾驶载具者瞬移上他人车
    if (getVehicleMaxPassengers(passenger.vehicle) > 0) return;
    if (Math.hypot(passenger.x - driver.x, passenger.y - driver.y, passenger.z - driver.z) > 16) return;

    const maxSeats = getVehicleMaxPassengers(driver.vehicle);
    if (maxSeats <= 0) return;

    // 对战权限：团队战仅允许上队友车；个人混战禁止上对手车；自由同游/大厅不限
    if (this.phase === 'playing') {
      if (this.config.mode === 'ffa') return;
      if (this.config.mode === 'team' && passenger.team !== driver.team) return;
    }

    // 寻找空座位
    const occupied = new Set<number>();
    for (const e of this.hostEntities.values()) {
      if (e.passengerOf === driverId && e.seatIndex >= 0) occupied.add(e.seatIndex);
    }
    let freeSeat = -1;
    for (let s = 0; s < maxSeats; s++) {
      if (!occupied.has(s)) {
        freeSeat = s;
        break;
      }
    }
    if (freeSeat < 0) return;

    passenger.passengerOf = driverId;
    passenger.seatIndex = freeSeat;
    passenger.vehicle = 'foot';
    this.emitPassengerSync(passengerId, driverId, freeSeat, driver.vehicle, false);
    this.broadcastWorldSnapshot();
  }

  private processLeaveVehicle(passengerId: string, wantParachute = false) {
    const passenger = this.hostEntities.get(passengerId);
    if (!passenger || !passenger.passengerOf) return;
    const driver = this.hostEntities.get(passenger.passengerOf);
    const autoParachute = !!(driver && driver.vehicle === 'heli' && (driver.y > 5.5 || wantParachute));
    passenger.passengerOf = null;
    passenger.seatIndex = -1;
    this.emitPassengerSync(passengerId, null, -1, null, autoParachute);
    this.broadcastWorldSnapshot();
  }

  private ejectPassengersOf(driverId: string, autoParachute: boolean, reason?: string) {
    for (const e of this.hostEntities.values()) {
      if (e.passengerOf === driverId) {
        e.passengerOf = null;
        e.seatIndex = -1;
        this.emitPassengerSync(e.id, null, -1, null, autoParachute, reason);
      }
    }
  }

  private broadcastChat(senderId: string, senderName: string, text: string, team: TeamId) {
    const evt: ChatBubbleEvent = {
      id: this.msgSeq++,
      senderId,
      senderName,
      text,
      team,
      timestamp: Date.now(),
    };
    this.callbacks.onChatBubble?.(evt);
    this.broadcastToGuests({ type: 'chat_broadcast', senderId, senderName, text, team });
  }

  // ===== 5. 消息处理 =====
  private handleClientMessage(conn: DataConnection, msg: ClientToHostMsg) {
    const guestId = conn.peer;

    if (msg.type === 'join') {
      // 幂等处理：若客户端因重发机制重复发送 join，直接重发 welcome 即可
      if (this.hostEntities.has(guestId)) {
        this.guestConns.set(guestId, conn);
        const snap = this.getSnapshot();
        conn.send({
          type: 'welcome',
          playerId: guestId,
          roomCode: this.roomCode,
          phase: this.phase,
          config: this.config,
          members: snap.members,
        } satisfies HostToClientMsg);
        return;
      }
      if (this.guestConns.size >= 9) {
        conn.send({ type: 'room_closed', reason: '房间人数已满（上限 10 人）' } satisfies HostToClientMsg);
        conn.close();
        return;
      }
      this.guestConns.set(guestId, conn);

      // 如果正在对局且有 AI 占坑，优先替换掉一名 AI
      let assignedTeam: TeamId = 'none';
      if (this.config.mode === 'team') {
        let redH = 0;
        let blueH = 0;
        for (const e of this.hostEntities.values()) {
          if (e.isBot) continue;
          if (e.team === 'red') redH++;
          else if (e.team === 'blue') blueH++;
        }
        assignedTeam = redH <= blueH ? 'red' : 'blue';
        for (const [bid, be] of this.hostEntities.entries()) {
          if (be.isBot && be.team === assignedTeam) {
            this.hostEntities.delete(bid);
            break;
          }
        }
      }

      const sp = getSafeSpawnPoint(assignedTeam, this.hostEntities.size, this.collider);
      const rawName = typeof msg.name === 'string' ? msg.name.trim().slice(0, 16) : '';
      const memberName = rawName || `游侠${this.hostEntities.size}`;
      const nowMs = this.platform.now();
      this.hostEntities.set(guestId, {
        id: guestId,
        name: memberName,
        isHost: false,
        isBot: false,
        team: assignedTeam,
        x: sp.x,
        y: sp.y,
        z: sp.z,
        yaw: sp.yaw,
        vehicle: 'foot',
        boatStyle: 'rowboat',
        passengerOf: null,
        seatIndex: -1,
        rideId: null,
        rideSeatIndex: -1,
        vehicleHp: 0,
        vehicleMaxHp: 0,
        skinId: msg.skinId,
        weaponId: msg.weaponId,
        hp: 100,
        maxHp: 100,
        alive: true,
        kills: 0,
        deaths: 0,
        respawnTimer: 0,
        respawnAt: 0,
        lastFireAt: 0,
        lastSeenAt: nowMs,
        lastChatAt: 0,
        vehicleDamagedRatio: 1,
        vehicleDamagedAt: 0,
        botHomeX: sp.x,
        botHomeZ: sp.z,
        botPhase: 0,
        botFireCd: 0,
      });

      const snap = this.getSnapshot();
      conn.send({
        type: 'welcome',
        playerId: guestId,
        roomCode: this.roomCode,
        phase: this.phase,
        config: this.config,
        members: snap.members,
      } satisfies HostToClientMsg);

      if (this.activeIslandTheme !== null) {
        conn.send({
          type: 'island_theme_sync',
          theme: this.activeIslandTheme,
        } satisfies HostToClientMsg);
      }
      if (this.tableGame !== null || this.tableSeats.length > 0) {
        this.sendMaskedTableStateToGuest(guestId, conn);
      }

      this.callbacks.onNotice?.('好友加入房间', `「${memberName}」已进入大明湖房间！`);
      this.broadcastRoomSync();
      this.emitRoom();
      return;
    }

    const entity = this.hostEntities.get(guestId);
    if (!entity) return;
    const nowMs = this.platform.now();
    entity.lastSeenAt = nowMs;

    if (msg.type === 'state') {
      if (entity.alive) {
        if (Number.isFinite(msg.x)) entity.x = Math.max(WORLD.MIN_X, Math.min(WORLD.MAX_X, msg.x));
        if (Number.isFinite(msg.y)) entity.y = Math.max(-3, Math.min(200, msg.y));
        if (Number.isFinite(msg.z)) entity.z = Math.max(WORLD.MIN_Z, Math.min(WORLD.MAX_Z, msg.z));
        if (Number.isFinite(msg.yaw)) entity.yaw = msg.yaw;
        entity.vx = typeof msg.vx === 'number' && Number.isFinite(msg.vx) ? Math.max(-100, Math.min(100, msg.vx)) : 0;
        entity.vy = typeof msg.vy === 'number' && Number.isFinite(msg.vy) ? Math.max(-60, Math.min(60, msg.vy)) : 0;
        entity.vz = typeof msg.vz === 'number' && Number.isFinite(msg.vz) ? Math.max(-100, Math.min(100, msg.vz)) : 0;
      }
      const nextVehicle = VALID_VEHICLES.has(msg.vehicle) ? msg.vehicle : entity.vehicle;
      const prevVehicle = entity.vehicle;
      entity.vehicle = nextVehicle;
      if (prevVehicle !== nextVehicle) {
        // 防止通过反复开关载具瞬间回满车血：若上一次载具受损未满 15 秒，再上车沿用受损血量比例！
        if (entity.vehicleMaxHp > 0 && entity.vehicleHp < entity.vehicleMaxHp) {
          entity.vehicleDamagedRatio = Math.max(0.15, entity.vehicleHp / entity.vehicleMaxHp);
          entity.vehicleDamagedAt = nowMs;
        }
        const newMax = getVehicleMaxHp(nextVehicle);
        entity.vehicleMaxHp = newMax;
        const stillCooling = this.phase === 'playing' && nowMs - entity.vehicleDamagedAt < VEHICLE_REPAIR_COOLDOWN_MS;
        entity.vehicleHp = newMax > 0 ? Math.round(newMax * (stillCooling ? entity.vehicleDamagedRatio : 1)) : 0;
        if (getVehicleMaxPassengers(prevVehicle) > 0 && getVehicleMaxPassengers(nextVehicle) === 0) {
          this.ejectPassengersOf(guestId, prevVehicle === 'heli' && entity.y > 5.5, '司机已离开载具');
        }
      }
      if (msg.boatStyle === 'rowboat' || msg.boatStyle === 'swan') {
        entity.boatStyle = msg.boatStyle;
      }
      entity.skinId = msg.skinId;
      entity.weaponId = msg.weaponId;
      entity.fireworkId = msg.fireworkId ?? null;
      entity.sitting = !!msg.sitting;
      entity.emote = msg.emote ?? null;
    } else if (msg.type === 'fire') {
      if (entity.alive && Number.isFinite(msg.yaw)) {
        const safePitch = typeof msg.pitch === 'number' && Number.isFinite(msg.pitch) ? msg.pitch : 0;
        // 房主权威：在 4.5m 防作弊包络内采纳客端当前帧精确开火坐标，彻底消除横移/跑射时的 20Hz 快照延迟偏弹！
        const hasValidPos =
          Number.isFinite(msg.x) &&
          Number.isFinite(msg.y) &&
          Number.isFinite(msg.z) &&
          Math.hypot(msg.x - entity.x, msg.y - entity.y, msg.z - entity.z) <= 4.5;
        const fx = hasValidPos ? msg.x : entity.x;
        const fy = hasValidPos ? msg.y : entity.y;
        const fz = hasValidPos ? msg.z : entity.z;
        this.processAuthoritativeFire(guestId, fx, fy, fz, msg.yaw, msg.weaponId, safePitch);
      }
    } else if (msg.type === 'switch_team') {
      if (this.phase !== 'playing' && VALID_TEAMS.has(msg.team)) {
        entity.team = msg.team;
        this.broadcastRoomSync();
        this.emitRoom();
      }
    } else if (msg.type === 'chat') {
      if (typeof msg.text === 'string' && nowMs - entity.lastChatAt >= CHAT_MIN_INTERVAL_MS) {
        const cleanText = msg.text.trim().slice(0, 36);
        if (cleanText) {
          entity.lastChatAt = nowMs;
          this.broadcastChat(guestId, entity.name, cleanText, entity.team);
        }
      }
    } else if (msg.type === 'firework_cast') {
      if (
        (msg.tool === 'gatling' || msg.tool === 'sparkler' || msg.tool === 'mortar' || msg.tool === 'fountain') &&
        Number.isFinite(msg.x) &&
        Number.isFinite(msg.y) &&
        Number.isFinite(msg.z)
      ) {
        const payload: HostToClientMsg = {
          type: 'firework_cast_broadcast',
          casterId: guestId,
          tool: msg.tool,
          x: msg.x,
          y: msg.y,
          z: msg.z,
          dx: Number.isFinite(msg.dx) ? msg.dx : 0,
          dy: Number.isFinite(msg.dy) ? msg.dy : 1,
          dz: Number.isFinite(msg.dz) ? msg.dz : 0,
          seed: Number.isFinite(msg.seed) ? msg.seed : 0,
        };
        this.callbacks.onFireworkCast?.(guestId, payload.tool, payload.x, payload.y, payload.z, payload.dx, payload.dy, payload.dz, payload.seed);
        this.broadcastToGuests(payload);
      }
    } else if (msg.type === 'island_theme_request') {
      const nextTheme: BoardGameKind | null = msg.theme && VALID_BOARD_GAMES.has(msg.theme) ? msg.theme : null;
      this.activeIslandTheme = nextTheme;
      this.callbacks.onIslandThemeSync?.(nextTheme, entity.name);
      this.broadcastToGuests({
        type: 'island_theme_sync',
        theme: nextTheme,
        actorName: entity.name,
      });
    } else if (msg.type === 'table_action') {
      if (msg.action === 'claim_seat') {
        this.processClaimTableSeat(guestId);
      } else if (msg.action === 'leave_seat') {
        this.removePlayerFromTableSeats(guestId);
      } else if (msg.action === 'launch_game' && msg.game && VALID_BOARD_GAMES.has(msg.game)) {
        // 确保发起人已入座
        if (!this.tableSeats.some((s) => s.playerId === guestId)) {
          this.processClaimTableSeat(guestId);
        }
        this.tableGame = msg.game;
        this.activeIslandTheme = msg.game;
        this.pruneExcessSeatsForGame(msg.game);
        this.broadcastToGuests({
          type: 'island_theme_sync',
          theme: msg.game,
          actorName: entity.name,
        });
        this.callbacks.onTableLaunchFromGuest?.(msg.game, entity.name);
      } else if (msg.action === 'game_move') {
        const occ = this.tableSeats.find((s) => s.playerId === guestId);
        if (occ) {
          this.callbacks.onTableMoveFromGuest?.(guestId, occ.seat, msg.move);
        }
      }
    } else if (msg.type === 'board_vehicle') {
      if (typeof msg.driverId === 'string') this.processBoardVehicle(guestId, msg.driverId);
    } else if (msg.type === 'leave_vehicle') {
      this.processLeaveVehicle(guestId, !!msg.wantParachute);
    } else if (msg.type === 'board_ride') {
      if (typeof msg.rideId === 'string') this.processBoardRide(guestId, msg.rideId, msg.preferredSeat);
    } else if (msg.type === 'switch_ride_seat') {
      if (typeof msg.rideId === 'string') this.processSwitchRideSeat(guestId, msg.rideId);
    } else if (msg.type === 'leave_ride') {
      this.processLeaveRide(guestId);
    } else if (msg.type === 'ride_action') {
      if (typeof msg.rideId === 'string' && (msg.action === 'launch' || msg.action === 'bell')) {
        this.processRideAction(guestId, msg.rideId, msg.action);
      }
    }
  }

  private handleHostMessage(msg: HostToClientMsg) {
    if (msg.type === 'welcome') {
      const wasConnected = this.status === 'connected';
      this.clearJoinTimer();
      this.clearJoinRetryTimer();
      this.localPlayerId = msg.playerId;
      this.roomCode = msg.roomCode;
      this.phase = msg.phase;
      this.config = { ...msg.config };
      this.guestMembers = msg.members;
      this.status = 'connected';
      this.errorMessage = '';
      this.statusHint = '';
      this.emitRoom();
      if (!wasConnected) {
        this.callbacks.onNotice?.('已加入联机房间', `成功连入房间 ${this.roomCode}！`);
      }
    } else if (msg.type === 'room_sync') {
      this.phase = msg.phase;
      this.config = { ...msg.config };
      this.guestMembers = msg.members;
      this.redScore = msg.redScore;
      this.blueScore = msg.blueScore;
      this.timeRemainingSec = msg.timeRemainingSec;
      this.emitRoom();
    } else if (msg.type === 'world_snapshot') {
      if (msg.worldRides) {
        this.callbacks.onWorldRidesSync?.(msg.worldRides);
      }
      if (this.rideRegistry) {
        const present = new Set<string>();
        for (const ent of msg.entities) {
          present.add(ent.id);
          this.rideRegistry.forceSyncRider(ent.id, ent.rideId ?? null, ent.rideSeatIndex ?? -1);
        }
        // 清理已离房玩家在本地设施座位表中的残留占用
        for (const ride of this.rideRegistry.getAll()) {
          for (const seatIdx of this.rideRegistry.getOccupiedSeats(ride.id)) {
            const poseCheck = this.guestMembers.find((m) => this.rideRegistry?.getRiderAssignment(m.id)?.rideId === ride.id && this.rideRegistry?.getRiderAssignment(m.id)?.seatIndex === seatIdx);
            if (poseCheck && !present.has(poseCheck.id)) {
              this.rideRegistry.removeRider(poseCheck.id);
            }
          }
        }
      }
      const prevSec = Math.ceil(this.timeRemainingSec);
      const prevScore = this.redScore * 1000 + this.blueScore;
      this.redScore = msg.redScore;
      this.blueScore = msg.blueScore;
      this.timeRemainingSec = msg.timeRemainingSec;
      const me = msg.entities.find((e) => e.id === this.localPlayerId);
      if (me) {
        if (me.hp < this.localHp && this.phase === 'playing') {
          this.callbacks.onLocalDamaged?.(this.localHp - me.hp, me.hp);
        }
        this.localHp = me.hp;
        this.localAlive = me.alive;
        if (me.passengerOf) {
          const drv = msg.entities.find((e) => e.id === me.passengerOf);
          this.localVehicleHp = drv?.vehicleHp ?? 0;
          this.localVehicleMaxHp = drv?.vehicleMaxHp ?? 0;
        } else {
          this.localVehicleHp = me.vehicleHp;
          this.localVehicleMaxHp = me.vehicleMaxHp;
        }
      }
      this.callbacks.onWorldSnapshot?.(msg.entities, this.localPlayerId);
      if (Math.ceil(this.timeRemainingSec) !== prevSec || this.redScore * 1000 + this.blueScore !== prevScore) {
        this.emitRoom();
      }
    } else if (msg.type === 'ride_sync') {
      if (msg.targetId === this.localPlayerId) {
        this.localRideId = msg.rideId;
        this.localRideSeatIndex = msg.seatIndex;
        this.rideRegistry?.forceSyncRider(this.localPlayerId, msg.rideId, msg.seatIndex);
        this.callbacks.onRideSync?.({ rideId: msg.rideId, seatIndex: msg.seatIndex, reason: msg.reason });
        if (msg.reason) this.callbacks.onNotice?.('同乘提示', msg.reason);
      }
    } else if (msg.type === 'ride_event') {
      this.rideRegistry?.get(msg.rideId)?.onRideAction?.(msg.action);
      this.callbacks.onRideEvent?.({ rideId: msg.rideId, action: msg.action, actorName: msg.actorName });
    } else if (msg.type === 'passenger_sync') {
      if (msg.targetId === this.localPlayerId) {
        this.localPassengerOf = msg.driverId;
        this.localSeatIndex = msg.seatIndex;
        this.localPassengerVehicle = msg.driverVehicle;
        this.callbacks.onPassengerSync?.({
          driverId: msg.driverId,
          seatIndex: msg.seatIndex,
          driverVehicle: msg.driverVehicle,
          autoParachute: msg.autoParachute,
          ejectReason: msg.ejectReason,
        });
        if (msg.ejectReason) this.callbacks.onNotice?.('载具提示', msg.ejectReason);
      }
    } else if (msg.type === 'force_exit_vehicle') {
      if (msg.targetId === this.localPlayerId) {
        this.localVehicleHp = 0;
        this.localVehicleMaxHp = 0;
        this.callbacks.onForceExitVehicle?.(msg.autoParachute, msg.reason);
      }
    } else if (msg.type === 'hit_confirm') {
      this.callbacks.onLocalHit?.(msg.damage, msg.eliminated, msg.kind);
    } else if (msg.type === 'projectile_fx') {
      if (msg.shooterId !== this.localPlayerId) {
        this.callbacks.onProjectileFx?.(msg.shooterId, msg.x, msg.y, msg.z, msg.yaw, msg.weaponId, msg.pitch ?? 0);
      }
    } else if (msg.type === 'respawn') {
      if (msg.targetId === this.localPlayerId) {
        this.localHp = 100;
        this.localAlive = true;
        this.callbacks.onLocalRespawn?.(msg.x, msg.z, msg.yaw);
      }
    } else if (msg.type === 'kill_feed') {
      this.callbacks.onKillFeed?.({
        id: 500000 + this.msgSeq++,
        text: msg.text,
        team: msg.team,
        timestamp: Date.now(),
      });
    } else if (msg.type === 'chat_broadcast') {
      this.callbacks.onChatBubble?.({
        id: this.msgSeq++,
        senderId: msg.senderId,
        senderName: msg.senderName,
        text: msg.text,
        team: msg.team,
        timestamp: Date.now(),
      });
    } else if (msg.type === 'firework_cast_broadcast') {
      if (msg.casterId !== this.localPlayerId) {
        this.callbacks.onFireworkCast?.(msg.casterId, msg.tool, msg.x, msg.y, msg.z, msg.dx, msg.dy, msg.dz, msg.seed);
      }
    } else if (msg.type === 'island_theme_sync') {
      this.callbacks.onIslandThemeSync?.(msg.theme ?? null, msg.actorName);
    } else if (msg.type === 'table_state_sync') {
      this.callbacks.onTableStateSync?.({
        game: msg.game ?? null,
        seats: Array.isArray(msg.seats) ? msg.seats : [],
        state: msg.state,
        actorId: msg.actorId,
      });
    } else if (msg.type === 'match_end') {
      this.phase = 'ended';
    this.hostProjectiles = [];
    this.matchEndAt = 0;
      this.emitRoom();
      this.callbacks.onMatchEnd?.(msg.result);
    } else if (msg.type === 'room_closed') {
      this.callbacks.onNotice?.('房间已关闭', msg.reason);
      this.leaveRoom(false);
    }
  }

  // ===== 6. Host 权威命中与 AI 驱动 =====
  private processAuthoritativeFire(
    shooterId: string,
    _x: number,
    _y: number,
    _z: number,
    yaw: number,
    weaponId: WeaponId,
    pitch = 0,
  ) {
    const shooter = this.hostEntities.get(shooterId);
    if (!shooter || !shooter.alive || !Number.isFinite(yaw)) return;
    // 房主权威校验：对战模式下主驾司机不可开火，仅副驾/乘客可自由开火！
    if (
      this.phase === 'playing' &&
      this.config.mode !== 'coop_roam' &&
      !shooter.passengerOf &&
      getVehicleMaxPassengers(shooter.vehicle) > 0
    ) {
      return;
    }
    const hasCloseOrigin =
      Number.isFinite(_x) &&
      Number.isFinite(_y) &&
      Number.isFinite(_z) &&
      Math.hypot(_x - shooter.x, _y - shooter.y, _z - shooter.z) <= 4.5;
    const x = hasCloseOrigin ? _x : shooter.x;
    const y = hasCloseOrigin ? _y : shooter.y;
    const z = hasCloseOrigin ? _z : shooter.z;
    const safePitch = Number.isFinite(pitch) ? pitch : 0;

    if (!Object.prototype.hasOwnProperty.call(WEAPON_MAP, weaponId)) return;
    const safeWeaponId = weaponId;
    const weapon = WEAPON_MAP[safeWeaponId];
    // 仅容忍少量网络计时误差，禁止把固定冷却整体缩短 20%。
    const now = this.platform.now();
    const minCdMs = Math.max(0, weapon.cooldownSec * 1000 - 25);
    if (!shooter.isBot && shooter.lastFireAt > 0 && now - shooter.lastFireAt < minCdMs) {
      return;
    }
    shooter.lastFireAt = now;

    // 广播视觉弹道给其他玩家
    this.broadcastToGuests({ type: 'projectile_fx', shooterId, x, y, z, yaw, pitch: safePitch, weaponId: safeWeaponId });
    if (shooterId !== this.localPlayerId) {
      this.callbacks.onProjectileFx?.(shooterId, x, y, z, yaw, safeWeaponId, safePitch);
    }

    const isFormalCombat = this.phase === 'playing' && this.config.mode !== 'coop_roam';
    // 自由同游 / 游乐场 / 大厅准备期间，若双方均手持武器则支持随时自由切磋对战（空手赏景玩家 100% 免伤保护）！
    if (!isFormalCombat && shooter.isBot) return;

    const clampedPitch = Math.max(-1.15, Math.min(1.15, safePitch));
    const cosP = Math.cos(clampedPitch);
    const fx = Math.sin(yaw) * cosP;
    const fy = Math.sin(clampedPitch);
    const fz = Math.cos(yaw) * cosP;

    // 与本地 CombatSystem 保持一致的胸前近距安全起点（0.55m，杜绝贴脸穿模漏判）、全身胶囊与溅射衰减
    const originX = x + Math.sin(yaw) * 0.55;
    const originY = y + 1.42;
    const originZ = z + Math.cos(yaw) * 0.55;

    // 飞行时间明显的抛物线溅射武器（荷花水炮）按房主时钟逐帧推进，使移动靶预判与落点时机和本地练习场一致
    if (weapon.gravity > 0 && weapon.splashRadius > 0) {
      this.hostProjectiles.push({
        shooterId,
        weaponId: safeWeaponId,
        originX,
        originY,
        originZ,
        x: originX,
        y: originY,
        z: originZ,
        vx: fx * weapon.projectileSpeed,
        vy: fy * weapon.projectileSpeed,
        vz: fz * weapon.projectileSpeed,
        life: 3.2,
      });
      return;
    }

    const targets = this.collectHostBallisticTargets(shooterId, shooter.team, weapon);
    const trace = traceAuthoritativeBallistic({
      originX,
      originY,
      originZ,
      dirX: fx,
      dirY: fy,
      dirZ: fz,
      weapon,
      targets,
      collider: this.collider,
      getGroundHeight: (gx, gz) => sampleTerrain(gx, gz)?.height ?? 1.2,
    });

    if (weapon.splashRadius > 0) {
      for (const sh of trace.splashHits) {
        const target = this.hostEntities.get(sh.targetId);
        if (target?.alive) {
          this.applyAuthoritativeHitToTarget(shooter, target, safeWeaponId, sh.damage);
        }
      }
    } else if (trace.directTargetId) {
      const target = this.hostEntities.get(trace.directTargetId);
      if (target?.alive) {
        this.applyAuthoritativeHitToTarget(shooter, target, safeWeaponId, weapon.damage);
      }
    }
  }

  private collectHostBallisticTargets(
    shooterId: string,
    shooterTeam: TeamId,
    weapon: (typeof WEAPON_MAP)[WeaponId],
  ): BallisticTarget[] {
    const isFormalCombat = this.phase === 'playing' && this.config.mode !== 'coop_roam';
    const shooter = this.hostEntities.get(shooterId);
    const lagCompSec = shooter && !shooter.isHost && !shooter.isBot ? 0.048 : 0;
    const baseHitRadius = Math.max(1.55, 1.38 + weapon.projectileRadius);
    const targets: BallisticTarget[] = [];
    for (const target of this.hostEntities.values()) {
      if (target.id === shooterId || !target.alive) continue;
      if (!isFormalCombat && target.weaponId === null) continue;
      if (isFormalCombat && this.config.mode === 'team' && target.team === shooterTeam) continue;
      const vx = target.vx ?? 0;
      const vy = target.vy ?? 0;
      const vz = target.vz ?? 0;
      const speed = Math.hypot(vx, vz);
      const tx = target.x - vx * lagCompSec;
      const ty = target.y - vy * lagCompSec;
      const tz = target.z - vz * lagCompSec;
      const motionPad = lagCompSec > 0 ? Math.min(0.55, speed * 0.045) : 0;
      targets.push({
        id: target.id,
        x: tx,
        y: ty + 1.25,
        z: tz,
        capsuleBottomY: ty + 0.3,
        capsuleTopY: ty + (target.vehicle === 'heli' ? 2.85 : 2.35),
        hitRadius: (target.vehicle === 'heli' ? 4.2 : baseHitRadius) + motionPad,
        splashX: tx,
        splashY: ty,
        splashZ: tz,
      });
    }
    return targets;
  }

  private updateHostProjectiles(dt: number) {
    if (this.hostProjectiles.length === 0) return;
    for (let i = this.hostProjectiles.length - 1; i >= 0; i--) {
      const p = this.hostProjectiles[i];
      const shooter = this.hostEntities.get(p.shooterId);
      const weapon = WEAPON_MAP[p.weaponId] || WEAPON_MAP.lotus_mortar;
      p.life -= dt;

      const prevX = p.x;
      const prevY = p.y;
      const prevZ = p.z;
      p.vy -= weapon.gravity * dt;
      const nextX = prevX + p.vx * dt;
      const nextY = prevY + p.vy * dt;
      const nextZ = prevZ + p.vz * dt;
      const groundY = Math.max(0.4, sampleTerrain(nextX, nextZ)?.height ?? 1.2);

      const targets = shooter ? this.collectHostBallisticTargets(p.shooterId, shooter.team, weapon) : [];
      const seg = resolveBallisticSegment(prevX, prevY, prevZ, nextX, nextY, nextZ, targets, this.collider, groundY);
      const outOfRange = Math.hypot(nextX - p.originX, nextY - p.originY, nextZ - p.originZ) > weapon.maxRange;

      if (seg.hitType !== 'none' || outOfRange || p.life <= 0) {
        if (shooter) {
          if (weapon.splashRadius > 0) {
            for (const tgt of targets) {
              const tx = tgt.splashX ?? tgt.x;
              const ty = tgt.splashY ?? tgt.y;
              const tz = tgt.splashZ ?? tgt.z;
              const dist = Math.hypot(tx - seg.impactX, ty - seg.impactY, tz - seg.impactZ);
              if (tgt.id === seg.targetId || dist <= weapon.splashRadius) {
                if (tgt.id !== seg.targetId && this.collider && dist > 0.8) {
                  const wallBlocked = this.collider.raycastSolid(
                    seg.impactX,
                    seg.impactY + 0.35,
                    seg.impactZ,
                    tx,
                    ty + 1.1,
                    tz,
                    0.5,
                  );
                  if (wallBlocked) continue;
                }
                const falloff = tgt.id === seg.targetId ? 1 : computeSplashFalloff(dist, weapon.splashRadius);
                const entity = this.hostEntities.get(tgt.id);
                if (entity?.alive) {
                  this.applyAuthoritativeHitToTarget(shooter, entity, p.weaponId, Math.round(weapon.damage * falloff));
                }
              }
            }
          } else if (seg.targetId) {
            const entity = this.hostEntities.get(seg.targetId);
            if (entity?.alive) {
              this.applyAuthoritativeHitToTarget(shooter, entity, p.weaponId, weapon.damage);
            }
          }
        }
        this.hostProjectiles.splice(i, 1);
      } else {
        p.x = nextX;
        p.y = nextY;
        p.z = nextZ;
      }
    }
  }

  private applyAuthoritativeHitToTarget(shooter: HostEntity, target: HostEntity, weaponId: WeaponId, baseDamage: number) {
    const weapon = WEAPON_MAP[weaponId] || WEAPON_MAP.spring_blaster;
    // 对战中击中载具司机时优先扣减载具耐久（鹊华长弓对直升机 1.5 倍防空伤害！）
    if (target.vehicleMaxHp > 0 && target.vehicleHp > 0 && getVehicleMaxPassengers(target.vehicle) > 0) {
      const antiAir = weaponId === 'quehua_bow' && target.vehicle === 'heli' ? 1.5 : 1.0;
      const vDmg = Math.round(baseDamage * antiAir);
      target.vehicleHp = Math.max(0, target.vehicleHp - vDmg);
      const destroyed = target.vehicleHp <= 0;
      this.notifyShooterHit(shooter.id, vDmg, destroyed, 'vehicle');
      if (target.id === this.localPlayerId) this.localVehicleHp = target.vehicleHp;
      if (destroyed) {
        const vName = getVehicleCnName(target.vehicle);
        const autoPara = target.vehicle === 'heli' && target.y > 5.5;
        const feedText = `🔥 ${shooter.name} 用 ${weapon.name} 击毁了 ${target.name} 的${vName}！`;
        this.callbacks.onKillFeed?.({ id: 500000 + this.msgSeq++, text: feedText, team: shooter.team, timestamp: Date.now() });
        this.broadcastToGuests({ type: 'kill_feed', text: feedText, team: shooter.team });
        target.vehicleDamagedRatio = 0.25;
        target.vehicleDamagedAt = this.platform.now();
        this.ejectPassengersOf(target.id, autoPara, `${vName}被击毁，已安全弹出！`);
        target.vehicle = autoPara ? 'parachute' : 'foot';
        target.vehicleMaxHp = 0;
        const driverReason = `${vName}被击毁，${autoPara ? '已自动张开降落伞迫降！' : '已安全跳车！'}`;
        if (target.id === this.localPlayerId) {
          this.localVehicleHp = 0;
          this.localVehicleMaxHp = 0;
          this.callbacks.onForceExitVehicle?.(autoPara, driverReason);
        } else if (!target.isBot) {
          const conn = this.guestConns.get(target.id);
          if (conn?.open) {
            conn.send({
              type: 'force_exit_vehicle',
              targetId: target.id,
              autoParachute: autoPara,
              reason: driverReason,
            } satisfies HostToClientMsg);
          }
        }
        // 载具爆破附带轻微震荡扣血（不直接秒杀）
        if (target.hp > 25) {
          target.hp -= 20;
          if (target.id === this.localPlayerId) this.localHp = target.hp;
        }
      }
    } else {
      this.applyDamage(shooter, target, baseDamage, weapon.name);
    }
  }

  private notifyShooterHit(shooterId: string, damage: number, eliminated: boolean, kind: 'player' | 'vehicle') {
    if (shooterId === this.localPlayerId) {
      this.callbacks.onLocalHit?.(damage, eliminated, kind);
    } else {
      const conn = this.guestConns.get(shooterId);
      if (conn?.open) {
        conn.send({ type: 'hit_confirm', damage, eliminated, kind } satisfies HostToClientMsg);
      }
    }
  }

  private applyDamage(shooter: HostEntity, target: HostEntity, damage: number, weaponName: string) {
    target.hp = Math.max(0, target.hp - damage);
    const eliminated = target.hp <= 0;
    this.notifyShooterHit(shooter.id, damage, eliminated, 'player');
    if (target.id === this.localPlayerId) {
      this.localHp = target.hp;
      this.callbacks.onLocalDamaged?.(damage, target.hp);
    }

    if (eliminated) {
      const isFormalCombat = this.phase === 'playing' && this.config.mode !== 'coop_roam';
      target.alive = false;
      if (isFormalCombat) {
        target.deaths++;
        shooter.kills++;
      }
      const respawnSec = isFormalCombat ? 3.0 : 2.2;
      target.respawnTimer = respawnSec;
      target.respawnAt = this.platform.now() + respawnSec * 1000;

      // 淘汰时同步弹出车内乘客并清除自身乘客状态，避免幽灵座位卡死！
      if (getVehicleMaxPassengers(target.vehicle) > 0) {
        this.ejectPassengersOf(target.id, target.vehicle === 'heli' && target.y > 5.5, '司机已被淘汰');
        target.vehicle = 'foot';
        target.vehicleHp = 0;
        target.vehicleMaxHp = 0;
      }
      if (target.passengerOf) {
        target.passengerOf = null;
        target.seatIndex = -1;
        this.emitPassengerSync(target.id, null, -1, null, false);
      }
      if (target.rideId) {
        this.rideRegistry?.removeRider(target.id);
        target.rideId = null;
        target.rideSeatIndex = -1;
        this.emitRideSync(target.id, null, -1);
      }

      if (target.id === this.localPlayerId) {
        this.localAlive = false;
        this.localVehicleHp = 0;
        this.localVehicleMaxHp = 0;
        this.callbacks.onNotice?.(
          isFormalCombat ? '已被淘汰' : '切磋落败',
          `被「${shooter.name}」的${weaponName}命中，${respawnSec} 秒后原地重整旗鼓`,
        );
      }

      if (isFormalCombat) {
        if (this.config.mode === 'team') {
          if (shooter.team === 'red') this.redScore++;
          else if (shooter.team === 'blue') this.blueScore++;
        } else {
          this.redScore = Math.max(this.redScore, shooter.kills);
        }
      }

      const text = isFormalCombat
        ? `${shooter.name} [${weaponName}] 淘汰了 ${target.name}`
        : `⚡ 自由切磋：${shooter.name} [${weaponName}] 击败了 ${target.name}`;
      this.callbacks.onKillFeed?.({
        id: 500000 + this.msgSeq++,
        text,
        team: shooter.team,
        timestamp: Date.now(),
      });
      this.broadcastToGuests({ type: 'kill_feed', text, team: shooter.team });
      this.broadcastRoomSync();
      this.emitRoom();

      if (isFormalCombat) {
        // 提前达到目标分结束对局
        const scoreTarget = this.config.mode === 'team' ? Math.max(5, this.config.teamSize * 5) : 15;
        if (this.config.mode === 'team' && (this.redScore >= scoreTarget || this.blueScore >= scoreTarget)) {
          this.finishMatch();
        } else if (this.config.mode === 'ffa' && shooter.kills >= scoreTarget) {
          this.finishMatch();
        }
      }
    }
  }

  private updateHostBots(dt: number) {
    if (this.phase !== 'playing' || this.config.mode === 'coop_roam') return;

    const all = Array.from(this.hostEntities.values());
    for (const bot of all) {
      if (!bot.isBot || !bot.alive) continue;
      bot.botPhase += dt;

      // 寻找最近敌对目标
      let nearest: HostEntity | null = null;
      let bestDist = Infinity;
      for (const cand of all) {
        if (cand.id === bot.id || !cand.alive) continue;
        if (this.config.mode === 'team' && cand.team === bot.team) continue;
        const d = Math.hypot(cand.x - bot.x, cand.z - bot.z);
        if (d < bestDist) {
          bestDist = d;
          nearest = cand;
        }
      }

      const canBotStand = (cx: number, cz: number) => {
        const terr = sampleTerrain(cx, cz);
        if (terr?.isWater) return false;
        const gy = Math.max(1.2, terr.height);
        if (this.collider && this.collider.collidesBox(cx, gy + 0.05, cz, 0.52, 1.75)) return false;
        for (const other of all) {
          if (other.id === bot.id || !other.alive) continue;
          if (Math.abs(other.y - gy) < 2.35 && Math.hypot(cx - other.x, cz - other.z) < 1.95) return false;
        }
        return true;
      };

      if (nearest && bestDist < 85) {
        const dx = nearest.x - bot.x;
        const dz = nearest.z - bot.z;
        bot.yaw = Math.atan2(dx, dz);
        if (bestDist > 16) {
          const stepX = Math.sin(bot.yaw) * 6.2 * dt;
          const stepZ = Math.cos(bot.yaw) * 6.2 * dt;
          if (canBotStand(bot.x + stepX, bot.z)) bot.x += stepX;
          if (canBotStand(bot.x, bot.z + stepZ)) bot.z += stepZ;
        }
        bot.botFireCd -= dt;
        if (bot.botFireCd <= 0 && bestDist < 55) {
          const blocked = this.collider?.raycastSolid(
            bot.x,
            bot.y + 1.35,
            bot.z,
            nearest.x,
            nearest.y + 1.35,
            nearest.z,
            0.7,
          );
          if (!blocked) {
            bot.botFireCd = 1.6 + Math.random() * 1.1;
            const spreadYaw = bot.yaw + (Math.random() - 0.5) * 0.22;
            const aimPitch = Math.atan2(nearest.y - bot.y, Math.max(1, bestDist));
            this.processAuthoritativeFire(bot.id, bot.x, bot.y, bot.z, spreadYaw, bot.weaponId || 'spring_blaster', aimPitch);
          }
        }
      } else {
        const tx = bot.botHomeX + Math.cos(bot.botPhase * 0.7) * 9;
        const tz = bot.botHomeZ + Math.sin(bot.botPhase * 0.7) * 9;
        const stepX = (tx - bot.x) * Math.min(1, dt * 3);
        const stepZ = (tz - bot.z) * Math.min(1, dt * 3);
        bot.yaw = Math.atan2(tx - bot.x, tz - bot.z);
        if (canBotStand(bot.x + stepX, bot.z)) bot.x += stepX;
        if (canBotStand(bot.x, bot.z + stepZ)) bot.z += stepZ;
      }
      bot.y = Math.max(1.2, sampleTerrain(bot.x, bot.z)?.height ?? 2);
    }
  }

  private finishMatch() {
    if (this.phase !== 'playing') return;
    this.phase = 'ended';
    this.hostProjectiles = [];
    this.matchEndAt = 0;

    const rankings = Array.from(this.hostEntities.values())
      .map((e) => ({
        id: e.id,
        name: e.name,
        isBot: e.isBot,
        team: e.team,
        kills: e.kills,
        deaths: e.deaths,
      }))
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);

    let winnerTeam: TeamId | 'draw' = 'draw';
    if (this.config.mode === 'team') {
      winnerTeam = this.redScore > this.blueScore ? 'red' : this.blueScore > this.redScore ? 'blue' : 'draw';
    } else if (rankings.length > 0) {
      winnerTeam = 'none';
    }

    const result: MatchResultSummary = {
      mode: this.config.mode,
      winnerTeam,
      redScore: this.redScore,
      blueScore: this.blueScore,
      mvpName: rankings[0]?.name || this.localPlayerName,
      rankings,
    };

    this.broadcastRoomSync();
    this.broadcastToGuests({ type: 'match_end', result });
    this.emitRoom();
    this.callbacks.onMatchEnd?.(result);
  }

  // ===== 7. 每帧驱动 =====
  update(dt: number, localState: LocalPlayerNetState) {
    if (this.status !== 'connected') return;

    if (this.isHost) {
      const hostEntity = this.hostEntities.get(this.localPlayerId);
      if (hostEntity) {
        if (hostEntity.alive) {
          const invDt = dt > 0.001 ? 1 / dt : 0;
          const rawVx = (localState.x - hostEntity.x) * invDt;
          const rawVy = (localState.y - hostEntity.y) * invDt;
          const rawVz = (localState.z - hostEntity.z) * invDt;
          // 传送/复活瞬移时速度归零，避免远端外推飞出
          const speedSq = rawVx * rawVx + rawVy * rawVy + rawVz * rawVz;
          if (speedSq < 90 * 90) {
            hostEntity.vx = (hostEntity.vx ?? 0) * 0.35 + rawVx * 0.65;
            hostEntity.vy = (hostEntity.vy ?? 0) * 0.35 + rawVy * 0.65;
            hostEntity.vz = (hostEntity.vz ?? 0) * 0.35 + rawVz * 0.65;
          } else {
            hostEntity.vx = 0;
            hostEntity.vy = 0;
            hostEntity.vz = 0;
          }
          hostEntity.x = localState.x;
          hostEntity.y = localState.y;
          hostEntity.z = localState.z;
          hostEntity.yaw = localState.yaw;
        }
        const prevVehicle = hostEntity.vehicle;
        hostEntity.vehicle = localState.vehicle;
        if (prevVehicle !== localState.vehicle) {
          const nowMs = this.platform.now();
          if (hostEntity.vehicleMaxHp > 0 && hostEntity.vehicleHp < hostEntity.vehicleMaxHp) {
            hostEntity.vehicleDamagedRatio = Math.max(0.15, hostEntity.vehicleHp / hostEntity.vehicleMaxHp);
            hostEntity.vehicleDamagedAt = nowMs;
          }
          const newMax = getVehicleMaxHp(localState.vehicle);
          hostEntity.vehicleMaxHp = newMax;
          const stillCooling = this.phase === 'playing' && nowMs - hostEntity.vehicleDamagedAt < VEHICLE_REPAIR_COOLDOWN_MS;
          hostEntity.vehicleHp = newMax > 0 ? Math.round(newMax * (stillCooling ? hostEntity.vehicleDamagedRatio : 1)) : 0;
          this.localVehicleMaxHp = newMax;
          this.localVehicleHp = hostEntity.vehicleHp;
          if (getVehicleMaxPassengers(prevVehicle) > 0 && getVehicleMaxPassengers(localState.vehicle) === 0) {
            this.ejectPassengersOf(this.localPlayerId, prevVehicle === 'heli' && hostEntity.y > 5.5, '房主已离开载具');
          }
        } else if (hostEntity.passengerOf) {
          const drv = this.hostEntities.get(hostEntity.passengerOf);
          this.localVehicleHp = drv?.vehicleHp ?? 0;
          this.localVehicleMaxHp = drv?.vehicleMaxHp ?? 0;
        }
        hostEntity.boatStyle = localState.boatStyle ?? 'rowboat';
        hostEntity.skinId = localState.skinId;
        hostEntity.weaponId = localState.weaponId;
        hostEntity.fireworkId = localState.fireworkId ?? null;
        hostEntity.sitting = !!localState.sitting;
        hostEntity.emote = localState.emote ?? null;
      }

      // 房主权威对齐所有同乘乘客与公共设施乘客坐标，确保高速行车/过山车时命中判定与第三视角不滞后
      for (const e of this.hostEntities.values()) {
        if (e.rideId && (e.rideSeatIndex ?? -1) >= 0 && e.alive && this.rideRegistry) {
          const ride = this.rideRegistry.get(e.rideId);
          if (ride && ride.isSeatFinished?.(e.rideSeatIndex!)) {
            this.processLeaveRide(e.id);
            continue;
          }
          if (ride && ride.deterministicRemoteSnap !== false && ride.getSeatPose(e.rideSeatIndex!, this.tmpRidePose)) {
            e.x = this.tmpRidePose.x;
            e.y = this.tmpRidePose.y;
            e.z = this.tmpRidePose.z;
            e.yaw = this.tmpRidePose.yaw;
            e.vx = 0;
            e.vy = 0;
            e.vz = 0;
            continue;
          }
        }
        if (!e.passengerOf || e.seatIndex < 0 || !e.alive) continue;
        const drv = this.hostEntities.get(e.passengerOf);
        if (!drv || !drv.alive) continue;
        const { lx, ly, lz } = computeVehicleSeatOffset(drv.vehicle, e.seatIndex);
        const sin = Math.sin(drv.yaw);
        const cos = Math.cos(drv.yaw);
        e.x = drv.x + lx * cos + lz * sin;
        e.y = drv.y + ly;
        e.z = drv.z - lx * sin + lz * cos;
        e.vx = drv.vx ?? 0;
        e.vy = drv.vy ?? 0;
        e.vz = drv.vz ?? 0;
      }

      const now = this.platform.now();
      const isFormalCombat = this.phase === 'playing' && this.config.mode !== 'coop_roam';
      if (isFormalCombat) {
        const prevSec = Math.ceil(this.timeRemainingSec);
        if (this.matchEndAt > 0) {
          this.timeRemainingSec = Math.max(0, (this.matchEndAt - now) / 1000);
        } else {
          this.timeRemainingSec = Math.max(0, this.timeRemainingSec - dt);
        }
        if (this.timeRemainingSec <= 0) {
          this.finishMatch();
        } else if (Math.ceil(this.timeRemainingSec) !== prevSec) {
          this.emitRoom();
        }
        this.updateHostBots(dt);
      }

      // 抛物线弹道与复活计时在正式对战与自由同游切磋中均全天候生效
      this.updateHostProjectiles(dt);
      let slot = 0;
      const alivePoints: Array<{ x: number; z: number }> = [];
      for (const a of this.hostEntities.values()) {
        if (a.alive) alivePoints.push({ x: a.x, z: a.z });
      }
      for (const e of this.hostEntities.values()) {
        slot++;
        if (!e.alive) {
          e.respawnTimer = e.respawnAt > 0 ? Math.max(0, (e.respawnAt - now) / 1000) : Math.max(0, e.respawnTimer - dt);
          if (e.respawnTimer <= 0) {
            const center = isFormalCombat ? this.arenaCenter : { x: e.x, z: e.z };
            const sp = getSafeSpawnPoint(e.team, slot, this.collider, center, alivePoints);
            alivePoints.push({ x: sp.x, z: sp.z });
            e.hp = 100;
            e.alive = true;
            e.respawnAt = 0;
            e.x = sp.x;
            e.y = sp.y;
            e.z = sp.z;
            e.yaw = sp.yaw;
            if (e.id === this.localPlayerId) {
              this.localHp = 100;
              this.localAlive = true;
              this.callbacks.onLocalRespawn?.(sp.x, sp.z, sp.yaw);
            } else if (!e.isBot) {
              const conn = this.guestConns.get(e.id);
              if (conn?.open) {
                conn.send({ type: 'respawn', targetId: e.id, x: sp.x, z: sp.z, yaw: sp.yaw } satisfies HostToClientMsg);
              }
            }
          }
        }
      }

      this.syncAcc += dt;
      if (this.syncAcc >= SYNC_INTERVAL) {
        this.syncAcc = 0;
        // 清理超过 25s 无心跳的幽灵离线客端
        const nowCheck = this.platform.now();
        for (const [gid, ent] of Array.from(this.hostEntities.entries())) {
          if (ent.isHost || ent.isBot) continue;
          if (ent.lastSeenAt > 0 && nowCheck - ent.lastSeenAt > GUEST_INACTIVITY_TIMEOUT_MS) {
            const staleConn = this.guestConns.get(gid);
            this.guestConns.delete(gid);
            this.ejectPassengersOf(gid, ent.vehicle === 'heli' && ent.y > 5.5, '司机已断线');
            this.rideRegistry?.removeRider(gid);
            this.removePlayerFromTableSeats(gid);
            this.hostEntities.delete(gid);
            try {
              staleConn?.close();
            } catch {
              // ignore
            }
            this.callbacks.onNotice?.('好友掉线', `「${ent.name}」长时间无响应已自动移出房间`);
            this.broadcastRoomSync();
            this.emitRoom();
          }
        }
        this.broadcastWorldSnapshot();
      }
    } else {
      this.syncAcc += dt;
      if (this.syncAcc >= SYNC_INTERVAL) {
        this.syncAcc = 0;
        const now = this.platform.now();
        let vx = 0;
        let vy = 0;
        let vz = 0;
        if (this.lastLocalPos) {
          const elapsedSec = (now - this.lastLocalPos.at) / 1000;
          if (elapsedSec > 0.01 && elapsedSec < 0.5) {
            const rawVx = (localState.x - this.lastLocalPos.x) / elapsedSec;
            const rawVy = (localState.y - this.lastLocalPos.y) / elapsedSec;
            const rawVz = (localState.z - this.lastLocalPos.z) / elapsedSec;
            if (rawVx * rawVx + rawVy * rawVy + rawVz * rawVz < 90 * 90) {
              vx = rawVx;
              vy = rawVy;
              vz = rawVz;
            }
          }
        }
        this.lastLocalPos = { x: localState.x, y: localState.y, z: localState.z, at: now };

        if (this.hostConn?.open && !this.isConnBackpressured(this.hostConn)) {
          this.sendToHost({
            type: 'state',
            x: Number(localState.x.toFixed(2)),
            y: Number(localState.y.toFixed(2)),
            z: Number(localState.z.toFixed(2)),
            yaw: Number(localState.yaw.toFixed(3)),
            vx: Number(vx.toFixed(2)),
            vy: Number(vy.toFixed(2)),
            vz: Number(vz.toFixed(2)),
            vehicle: localState.vehicle,
            boatStyle: localState.boatStyle ?? 'rowboat',
            skinId: localState.skinId,
            weaponId: localState.weaponId,
            fireworkId: localState.fireworkId ?? null,
            sitting: !!localState.sitting,
            emote: localState.emote ?? null,
          });
        }
      }
    }
  }

  private isConnBackpressured(conn: DataConnection): boolean {
    const dc = (conn as unknown as { dataChannel?: RTCDataChannel }).dataChannel;
    return typeof dc?.bufferedAmount === 'number' && dc.bufferedAmount > SNAPSHOT_BACKPRESSURE_BYTES;
  }

  private broadcastWorldSnapshot() {
    const entities: NetEntitySnapshot[] = Array.from(this.hostEntities.values()).map((e) => ({
      id: e.id,
      name: e.name,
      isBot: e.isBot,
      team: e.team,
      x: Number(e.x.toFixed(2)),
      y: Number(e.y.toFixed(2)),
      z: Number(e.z.toFixed(2)),
      yaw: Number(e.yaw.toFixed(3)),
      vx: Number((e.vx ?? 0).toFixed(2)),
      vy: Number((e.vy ?? 0).toFixed(2)),
      vz: Number((e.vz ?? 0).toFixed(2)),
      vehicle: e.vehicle,
      boatStyle: e.boatStyle ?? 'rowboat',
      passengerOf: e.passengerOf,
      seatIndex: e.seatIndex,
      rideId: e.rideId ?? null,
      rideSeatIndex: e.rideSeatIndex ?? -1,
      vehicleHp: Math.round(e.vehicleHp),
      vehicleMaxHp: e.vehicleMaxHp,
      skinId: e.skinId,
      weaponId: e.weaponId,
      fireworkId: e.fireworkId ?? null,
      sitting: !!e.sitting,
      emote: e.emote ?? null,
      hp: Math.round(e.hp),
      maxHp: e.maxHp,
      alive: e.alive,
      kills: e.kills,
      deaths: e.deaths,
    }));

    const worldRides = this.getWorldRidesState?.();
    this.callbacks.onWorldSnapshot?.(entities, this.localPlayerId);
    const snapshotMsg: HostToClientMsg = {
      type: 'world_snapshot',
      entities,
      redScore: this.redScore,
      blueScore: this.blueScore,
      timeRemainingSec: this.timeRemainingSec,
      ...(worldRides ? { worldRides } : {}),
    };
    for (const conn of this.guestConns.values()) {
      // 弱网拥塞时跳过旧位置快照，避免 DataChannel 队头阻塞雪崩
      if (conn.open && !this.isConnBackpressured(conn)) {
        conn.send(snapshotMsg);
      }
    }
  }

  private broadcastRoomSync() {
    const snap = this.getSnapshot();
    this.broadcastToGuests({
      type: 'room_sync',
      phase: snap.phase,
      config: snap.config,
      members: snap.members,
      redScore: snap.redScore,
      blueScore: snap.blueScore,
      timeRemainingSec: snap.timeRemainingSec,
    });
  }

  private broadcastToGuests(msg: HostToClientMsg) {
    for (const conn of this.guestConns.values()) {
      if (conn.open) conn.send(msg);
    }
  }

  private sendToHost(msg: ClientToHostMsg) {
    if (this.hostConn?.open) {
      this.hostConn.send(msg);
    }
  }

  dispose() {
    this.leaveRoom(true);
  }
}
