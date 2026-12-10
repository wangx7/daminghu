import type {
  BoatStyle,
  BoardGameKind,
  ChatBubbleEvent,
  EmoteId,
  EquippedFireworkId,
  EquippedWeaponId,
  FireworkToolId,
  KillFeedItem,
  MatchResultSummary,
  NetEntitySnapshot,
  RoomSnapshot,
  SkinId,
  TeamId,
  VehicleMode,
  WeaponId,
  WorldRidesSyncState,
} from '@daminghu/shared';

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
    seats: import('@daminghu/shared').HuxinTableSeatOccupant[];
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

export interface HostEntity extends NetEntitySnapshot {
  isHost: boolean;
  respawnTimer: number;
  respawnAt: number;
  lastFireAt: number;
  lastSeenAt: number;
  lastChatAt: number;
  lastFireworkAt?: number;
  lastActionAt?: number;
  vehicleDamagedRatio: number;
  vehicleDamagedAt: number;
  botHomeX: number;
  botHomeZ: number;
  botPhase: number;
  botFireCd: number;
}

export interface HostProjectile {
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

export const SYNC_INTERVAL = 0.05; // 20Hz
export const SNAPSHOT_BACKPRESSURE_BYTES = 16384;
export const SIGNAL_TIMEOUT_MS = 15000;
export const P2P_CONNECT_TIMEOUT_MS = 22000;
export const MAX_SIGNAL_RECONNECT_ATTEMPTS = 6;
export const RECOVERABLE_PEER_ERRORS = new Set([
  'network',
  'server-error',
  'socket-error',
  'socket-closed',
  'disconnected',
]);
export const GUEST_INACTIVITY_TIMEOUT_MS = 25000;
export const CHAT_MIN_INTERVAL_MS = 800;
export const VEHICLE_REPAIR_COOLDOWN_MS = 15000;

export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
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

export type HostBallisticCollector = (
  shooterId: string,
  shooterTeam: TeamId,
  weapon: typeof import('@daminghu/shared').WEAPON_MAP[WeaponId],
) => void;
