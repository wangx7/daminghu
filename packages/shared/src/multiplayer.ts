import type {
  BoatStyle,
  EmoteId,
  EquippedFireworkId,
  EquippedWeaponId,
  FireworkToolId,
  SkinId,
  TeamId,
  VehicleMode,
  WeaponId,
} from './skins';
import type { BoardGameKind } from './boardgames';

export type RoomMode = 'coop_roam' | 'ffa' | 'team';
export type TeamSize = 1 | 2 | 3 | 4 | 5;
export type RoomPhase = 'idle' | 'lobby' | 'playing' | 'ended';
export type RoomConnectionStatus = 'disconnected' | 'creating' | 'joining' | 'connected' | 'error';

export interface SyncedBusState {
  id: number;
  dist: number;
  speed: number;
  braking: boolean;
}

export interface SyncedCoasterState {
  phase: 'boarding' | 'running';
  phaseTime: number;
  trackDist: number;
  speed: number;
}

export interface WorldRidesSyncState {
  simTime: number;
  buses?: SyncedBusState[];
  coaster?: SyncedCoasterState;
}

export interface RoomConfig {
  mode: RoomMode;
  teamSize: TeamSize;
  fillBots: boolean;
  matchDurationSec: number;
}

export interface RoomMember {
  id: string;
  name: string;
  isHost: boolean;
  isBot: boolean;
  team: TeamId;
  skinId: SkinId;
  weaponId: EquippedWeaponId;
  kills: number;
  deaths: number;
  hp: number;
  maxHp: number;
  alive: boolean;
}

export interface NetEntitySnapshot {
  id: string;
  name: string;
  isBot: boolean;
  team: TeamId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx?: number;
  vy?: number;
  vz?: number;
  vehicle: VehicleMode;
  boatStyle?: BoatStyle;
  passengerOf: string | null;
  seatIndex: number;
  rideId?: string | null;
  rideSeatIndex?: number;
  vehicleHp: number;
  vehicleMaxHp: number;
  skinId: SkinId;
  weaponId: EquippedWeaponId;
  fireworkId?: EquippedFireworkId;
  sitting?: boolean;
  emote?: EmoteId | null;
  hp: number;
  maxHp: number;
  alive: boolean;
  kills: number;
  deaths: number;
}

export type RoomConnectStage = 'idle' | 'signal' | 'ice' | 'handshake' | 'reconnecting' | 'connected';
export type RoomIcePath = 'unknown' | 'direct' | 'relay';

export interface RoomSnapshot {
  status: RoomConnectionStatus;
  roomCode: string;
  isHost: boolean;
  localPlayerId: string;
  localPlayerName: string;
  phase: RoomPhase;
  config: RoomConfig;
  members: RoomMember[];
  redScore: number;
  blueScore: number;
  timeRemainingSec: number;
  errorMessage: string;
  statusHint?: string;
  connectStage?: RoomConnectStage;
  signalOnline?: boolean;
  rttMs?: number | null;
  icePath?: RoomIcePath;
  fastChannelActive?: boolean;
  hostMigratedCount?: number;
  canRetry?: boolean;
}

export interface ChatBubbleEvent {
  id: number;
  senderId: string;
  senderName: string;
  text: string;
  team: TeamId;
  timestamp: number;
}

export interface MatchRankingEntry {
  id: string;
  name: string;
  isBot: boolean;
  team: TeamId;
  kills: number;
  deaths: number;
}

export interface MatchResultSummary {
  mode: RoomMode;
  winnerTeam: TeamId | 'draw';
  redScore: number;
  blueScore: number;
  mvpName: string;
  rankings: MatchRankingEntry[];
}

export const QUICK_CHAT_PHRASES: readonly string[] = [
  '🎆 一起来放加特林烟花！',
  '🌌 楼顶看大明湖夜景绝美！',
  '来超然楼集合！',
  '来西北游乐园坐过山车！',
  '一起坐泉水叮铛车！',
  '湖畔多人划船走起～',
  '一起飙敞篷跑车！',
  '漂亮！再来一局！',
];

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  mode: 'coop_roam',
  teamSize: 4,
  fillBots: true,
  matchDurationSec: 180,
};

export interface P2PIceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

/**
 * 精简为 4 组高可用 ICE 服务器（国内低延迟 STUN + Cloudflare 全球 STUN + 双厂商 TURN 中继兜底），
 * 避免过多无效服务器拖慢 ICE 收集，同时在对称 NAT / 4G/5G / 严格防火墙下保障 443/TCP/TLS 中继穿透。
 * 可通过 networkOptions.iceServers（环境变量或面板自定义）完全覆盖为私有 TURN。
 */
export const DEFAULT_ICE_SERVERS: readonly P2PIceServerConfig[] = [
  {
    urls: ['stun:stun.miwifi.com:3478', 'stun:stun.qq.com:3478', 'stun:stun.chat.bilibili.com:3478'],
  },
  {
    urls: 'stun:stun.cloudflare.com:3478',
  },
  {
    urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'],
    username: 'peerjs',
    credential: 'peerjsp',
  },
  {
    urls: [
      'turn:openrelay.metered.ca:443?transport=tcp',
      'turns:openrelay.metered.ca:443?transport=tcp',
      'turn:openrelay.metered.ca:80',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

export interface P2PNetworkOptions {
  peerServer?: {
    host: string;
    port?: number;
    path?: string;
    secure?: boolean;
  };
  iceServers?: P2PIceServerConfig[];
}

export interface HuxinTableSeatOccupant {
  seat: number;
  playerId: string;
  playerName: string;
  skinId: SkinId;
}

export interface HostMigrationPayload {
  nextHostId: string;
  roomCode: string;
  phase: RoomPhase;
  config: RoomConfig;
  redScore: number;
  blueScore: number;
  timeRemainingSec: number;
  activeIslandTheme: BoardGameKind | null;
  tableGame: BoardGameKind | null;
  tableSeats: HuxinTableSeatOccupant[];
  tableRawState?: unknown;
}
export type ClientToHostMsg =
  | {
      type: 'join';
      name: string;
      skinId: SkinId;
      weaponId: EquippedWeaponId;
      fireworkId?: EquippedFireworkId;
      sitting?: boolean;
    }
  | {
      type: 'state';
      x: number;
      y: number;
      z: number;
      yaw: number;
      vx?: number;
      vy?: number;
      vz?: number;
      vehicle: VehicleMode;
      boatStyle?: BoatStyle;
      skinId: SkinId;
      weaponId: EquippedWeaponId;
      fireworkId?: EquippedFireworkId;
      sitting?: boolean;
      emote?: EmoteId | null;
    }
  | {
      type: 'fire';
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch?: number;
      weaponId: WeaponId;
    }
  | {
      type: 'switch_team';
      team: TeamId;
    }
  | {
      type: 'update_name';
      name: string;
    }
  | {
      type: 'chat';
      text: string;
    }
  | {
      type: 'board_vehicle';
      driverId: string;
    }
  | {
      type: 'leave_vehicle';
      wantParachute?: boolean;
    }
  | {
      type: 'board_ride';
      rideId: string;
      preferredSeat?: number;
    }
  | {
      type: 'switch_ride_seat';
      rideId: string;
    }
  | {
      type: 'leave_ride';
    }
  | {
      type: 'ride_action';
      rideId: string;
      action: 'launch' | 'bell';
    }
  | {
      type: 'firework_cast';
      tool: FireworkToolId;
      x: number;
      y: number;
      z: number;
      dx: number;
      dy: number;
      dz: number;
      seed: number;
    }
  | {
      type: 'island_theme_request';
      theme: BoardGameKind | null;
    }
  | {
      type: 'ping';
      t: number;
    }
  | {
      type: 'table_action';
      action: 'claim_seat' | 'leave_seat' | 'launch_game' | 'game_move';
      game?: BoardGameKind;
      move?: unknown;
    };

export type HostToClientMsg =
  | {
      type: 'welcome';
      playerId: string;
      roomCode: string;
      phase: RoomPhase;
      config: RoomConfig;
      members: RoomMember[];
    }
  | {
      type: 'room_sync';
      phase: RoomPhase;
      config: RoomConfig;
      members: RoomMember[];
      redScore: number;
      blueScore: number;
      timeRemainingSec: number;
    }
  | {
      type: 'world_snapshot';
      entities: NetEntitySnapshot[];
      redScore: number;
      blueScore: number;
      timeRemainingSec: number;
      worldRides?: WorldRidesSyncState;
    }
  | {
      type: 'projectile_fx';
      shooterId: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch?: number;
      weaponId: WeaponId;
    }
  | {
      type: 'respawn';
      targetId: string;
      x: number;
      z: number;
      yaw: number;
    }
  | {
      type: 'kill_feed';
      text: string;
      team: TeamId;
    }
  | {
      type: 'chat_broadcast';
      senderId: string;
      senderName: string;
      text: string;
      team: TeamId;
    }
  | {
      type: 'match_end';
      result: MatchResultSummary;
    }
  | {
      type: 'room_closed';
      reason: string;
    }
  | {
      type: 'host_migrate';
      payload: HostMigrationPayload;
    }
  | {
      type: 'passenger_sync';
      targetId: string;
      driverId: string | null;
      seatIndex: number;
      driverVehicle: VehicleMode | null;
      autoParachute: boolean;
      ejectReason?: string;
    }
  | {
      type: 'force_exit_vehicle';
      targetId: string;
      autoParachute: boolean;
      reason: string;
    }
  | {
      type: 'hit_confirm';
      damage: number;
      eliminated: boolean;
      kind: 'player' | 'vehicle';
    }
  | {
      type: 'ride_sync';
      targetId: string;
      rideId: string | null;
      seatIndex: number;
      reason?: string;
    }
  | {
      type: 'ride_event';
      rideId: string;
      action: 'launch' | 'bell';
      actorName?: string;
    }
  | {
      type: 'firework_cast_broadcast';
      casterId: string;
      tool: FireworkToolId;
      x: number;
      y: number;
      z: number;
      dx: number;
      dy: number;
      dz: number;
      seed: number;
    }
  | {
      type: 'island_theme_sync';
      theme: BoardGameKind | null;
      actorName?: string;
    }
  | {
      type: 'pong';
      t: number;
    }
  | {
      type: 'table_state_sync';
      game: BoardGameKind | null;
      seats: HuxinTableSeatOccupant[];
      state: unknown;
      actorId?: string;
    };
