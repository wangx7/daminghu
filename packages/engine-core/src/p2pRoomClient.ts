import type Peer from 'peerjs';
import type { DataConnection, PeerOptions } from 'peerjs';
import {
  BOT_NAMES_BLUE,
  BOT_NAMES_RED,
  BOT_SKINS,
  DEFAULT_ROOM_CONFIG,
  PEER_PREFIX,
  SKIN_MAP,
  VALID_BOARD_GAMES,
  VALID_TEAMS,
  VALID_VEHICLES,
  WEAPON_MAP,
  buildMatchResultSummary,
  compute3DRayHit,
  generateRoomCode,
  getMaxSeatsForBoardGame,
  getVehicleCnName,
  getVehicleMaxHp,
  getVehicleMaxPassengers,
  maskTableStateForSeat,
  selectHostMigrationSuccessor,
  type BoardGameKind,
  type ChatBubbleEvent,
  type ClientToHostMsg,
  type EmoteId,
  type EquippedFireworkId,
  type EquippedWeaponId,
  type FireworkToolId,
  type HostMigrationPayload,
  type HostToClientMsg,
  type HuxinTableSeatOccupant,
  type NetEntitySnapshot,
  type P2PNetworkOptions,
  type RoomConfig,
  type RoomConnectStage,
  type RoomConnectionStatus,
  type RoomIcePath,
  type RoomMember,
  type RoomPhase,
  type RoomSnapshot,
  type SkinId,
  type TeamId,
  type VehicleMode,
  type WeaponId,
  type WorldRidesSyncState,
} from '@daminghu/shared';
import { traceAuthoritativeBallistic, type BallisticTarget } from './combatBallistics';
import type { WorldCollider } from './legacy/collider.js';
import { sampleTerrain, WORLD } from './legacy/map_data.js';
import { collectHostBallisticTargets, stepHostBots, stepHostProjectiles, type HostCombatContext } from './net/hostCombat';
import { getSafeSpawnPoint } from './net/hostSpawn';
import {
  decodeBinaryP2PFrame,
  encodeClientStateBinary,
  encodeWorldSnapshotBinary,
} from './net/p2pBinaryProtocol';
import {
  CHAT_MIN_INTERVAL_MS,
  DEFAULT_ICE_SERVERS,
  GUEST_INACTIVITY_TIMEOUT_MS,
  HOST_ICE_HANDSHAKE_TIMEOUT_MS,
  KEEPALIVE_INTERVAL_MS,
  MAX_CREATE_ATTEMPTS,
  MAX_GUEST_AUTO_REJOIN_ATTEMPTS,
  MAX_ICE_CONNECT_ATTEMPTS,
  MAX_JOIN_SIGNAL_ATTEMPTS,
  MAX_PEER_UNAVAILABLE_RETRIES,
  MAX_SIGNAL_RECONNECT_ATTEMPTS,
  NON_FATAL_CONNECTED_HOST_ERRORS,
  P2P_CONNECT_TIMEOUT_MS,
  RECOVERABLE_PEER_ERRORS,
  SIGNAL_TIMEOUT_MS,
  SNAPSHOT_BACKPRESSURE_BYTES,
  SYNC_INTERVAL,
  VEHICLE_REPAIR_COOLDOWN_MS,
  type HostEntity,
  type HostProjectile,
  type LocalPlayerNetState,
  type P2PRoomCallbacks,
  type PassengerSyncInfo,
  type RideSyncInfo,
} from './net/p2pTypes';
import { createBrowserPlatformAdapter, type PlatformAdapter } from './platformAdapter';
import { computeVehicleSeatOffset } from './remotePlayerManager';
import { createEmptySeatPose, rideKindToVehicleMode, type PublicRideRegistry } from './rides/rideRegistry';

export { compute3DRayHit, maskTableStateForSeat };
export type { LocalPlayerNetState, P2PRoomCallbacks, PassengerSyncInfo, RideSyncInfo };

const VALID_FIREWORK_TOOLS = new Set<FireworkToolId>(['gatling', 'sparkler', 'mortar', 'fountain']);
const VALID_EMOTES = new Set<EmoteId>(['wave', 'cheer', 'clap', 'meditate']);
const FIREWORK_CAST_MIN_INTERVAL_MS = 120;
const GUEST_ACTION_MIN_INTERVAL_MS = 60;
const PENDING_JOIN_TIMEOUT_MS = 8000;
const FAST_CHANNEL_LABEL = 'dmh_fast';
const MAX_MIGRATION_ID_RETRIES = 4;

function sanitizeSkinId(raw: unknown): SkinId {
  return typeof raw === 'string' && Object.prototype.hasOwnProperty.call(SKIN_MAP, raw)
    ? (raw as SkinId)
    : 'summer_lotus';
}

function sanitizeWeaponId(raw: unknown): EquippedWeaponId {
  return typeof raw === 'string' && Object.prototype.hasOwnProperty.call(WEAPON_MAP, raw)
    ? (raw as WeaponId)
    : null;
}

function sanitizeFireworkId(raw: unknown): EquippedFireworkId {
  return typeof raw === 'string' && VALID_FIREWORK_TOOLS.has(raw as FireworkToolId)
    ? (raw as FireworkToolId)
    : null;
}

function sanitizeEmoteId(raw: unknown): EmoteId | null {
  return typeof raw === 'string' && VALID_EMOTES.has(raw as EmoteId) ? (raw as EmoteId) : null;
}

let peerCtorPromise: Promise<typeof Peer> | null = null;
function loadPeerCtor(): Promise<typeof Peer> {
  if (!peerCtorPromise) {
    peerCtorPromise = import('peerjs')
      .then((m) => ((m as { default?: typeof Peer }).default ?? m) as typeof Peer)
      .catch((err) => {
        peerCtorPromise = null;
        throw err;
      });
  }
  return peerCtorPromise;
}

export class P2PRoomClient {
  private callbacks: P2PRoomCallbacks;
  private collider: WorldCollider | null;
  private platform: PlatformAdapter;
  private networkOptions: P2PNetworkOptions;
  private peerCtorLoader: () => Promise<typeof Peer>;
  private peer: Peer | null = null;
  private connectEpoch = 0;
  private hostConn: DataConnection | null = null;
  private fastHostConn: DataConnection | null = null;
  private guestConns = new Map<string, DataConnection>();
  private guestFastConns = new Map<string, DataConnection>();
  private pendingConns = new Map<DataConnection, ReturnType<PlatformAdapter['setTimeout']>>();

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
  private connectStage: RoomConnectStage = 'idle';
  private signalOnline = false;
  private rttMs: number | null = null;
  private icePath: RoomIcePath = 'unknown';
  private canRetry = false;
  private closedByHost = false;
  private guestAutoRejoinCount = 0;
  private hostMigratedCount = 0;
  private lastJoinLocalState: LocalPlayerNetState | null = null;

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
  private joinRetryTimer2: number | null = null;
  private retryDelayTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private keepaliveTimer: number | null = null;
  private lastHostPacketAt = 0;
  private reconnectAttempts = 0;
  private malformedPacketCounts = new WeakMap<DataConnection, number>();
  private unbindVisibility: (() => void) | null = null;
  private unbindOnline: (() => void) | null = null;

  constructor(
    callbacks: P2PRoomCallbacks = {},
    collider?: WorldCollider | null,
    platform: PlatformAdapter = createBrowserPlatformAdapter(),
    networkOptions: P2PNetworkOptions = {},
    peerCtorLoader: () => Promise<typeof Peer> = loadPeerCtor,
  ) {
    this.callbacks = callbacks;
    this.collider = collider ?? null;
    this.platform = platform;
    this.networkOptions = networkOptions;
    this.peerCtorLoader = peerCtorLoader;
  }

  setNetworkOptions(options: P2PNetworkOptions) {
    this.networkOptions = options ? { ...options } : {};
  }

  getNetworkOptions(): P2PNetworkOptions {
    return { ...this.networkOptions };
  }

  private getEffectiveIceServers(): RTCIceServer[] {
    return this.networkOptions.iceServers?.length
      ? (this.networkOptions.iceServers as RTCIceServer[])
      : DEFAULT_ICE_SERVERS;
  }

  private hasTurnServer(): boolean {
    return this.getEffectiveIceServers().some((server) => {
      const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
      return urls.some((u) => typeof u === 'string' && (u.startsWith('turn:') || u.startsWith('turns:')));
    });
  }

  private buildPeerOptions(forceRelay = false): PeerOptions {
    const rtcConfig: RTCConfiguration = {
      iceServers: this.getEffectiveIceServers(),
      iceCandidatePoolSize: 2,
      ...(forceRelay ? { iceTransportPolicy: 'relay' } : {}),
    };
    const opts: PeerOptions = {
      config: rtcConfig,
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
    if (this.status !== 'connected') return;
    if (this.isHost) {
      const me = this.hostEntities.get(this.localPlayerId);
      if (me) {
        me.name = clean;
        for (const seat of this.tableSeats) {
          if (seat.playerId === this.localPlayerId) seat.playerName = clean;
        }
        this.broadcastRoomSync();
        this.emitRoom();
      }
    } else {
      this.sendToHost({ type: 'update_name', name: clean });
      this.emitRoom();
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
      connectStage: this.connectStage,
      signalOnline: this.signalOnline,
      rttMs: this.rttMs,
      icePath: this.icePath,
      fastChannelActive: this.isHost
        ? Array.from(this.guestFastConns.values()).some((c) => c.open)
        : Boolean(this.fastHostConn?.open),
      hostMigratedCount: this.hostMigratedCount,
      canRetry: this.canRetry,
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
    if (this.joinRetryTimer2 !== null) {
      this.platform.clearTimeout(this.joinRetryTimer2);
      this.joinRetryTimer2 = null;
    }
  }

  private clearRetryDelayTimer() {
    if (this.retryDelayTimer !== null) {
      this.platform.clearTimeout(this.retryDelayTimer);
      this.retryDelayTimer = null;
    }
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer !== null) {
      this.platform.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private startKeepalive() {
    this.stopKeepalive();
    if (typeof this.platform.setInterval !== 'function') return;
    this.lastHostPacketAt = this.platform.now();
    this.keepaliveTimer = this.platform.setInterval(() => {
      if (this.status !== 'connected') {
        this.stopKeepalive();
        return;
      }
      if (!this.isHost && this.hostConn?.open) {
        const now = this.platform.now();
        // 客机看门狗：非后台态下超过 16s 未收到房主任何数据包（半开连接假死）则主动断开触发自动重连
        if (!this.platform.isHidden() && this.lastHostPacketAt > 0 && now - this.lastHostPacketAt > 16000) {
          try {
            this.hostConn.close();
          } catch {
            // ignore
          }
          return;
        }
        this.sendToHost({ type: 'ping', t: now });
      }
    }, KEEPALIVE_INTERVAL_MS);
  }

  private stopKeepalive() {
    if (this.keepaliveTimer !== null) {
      this.platform.clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  private refreshConnectedGuestsGrace() {
    if (!this.isHost || this.status !== 'connected') return;
    const now = this.platform.now();
    for (const [gid, conn] of this.guestConns.entries()) {
      if (!conn.open) continue;
      const ent = this.hostEntities.get(gid);
      if (ent) {
        ent.lastSeenAt = Math.max(ent.lastSeenAt, now - 5000);
      }
    }
  }

  private bindVisibilityRecovery() {
    this.unbindVisibility?.();
    this.unbindVisibility = null;
    this.unbindOnline?.();
    this.unbindOnline = null;

    const triggerForegroundRecovery = (reasonText: string) => {
      if (this.status !== 'connected') return;
      // 房主切去微信发链接再切回时，给已在线好友续期，避免后台暂停导致误踢
      this.refreshConnectedGuestsGrace();
      if (!this.isHost && this.hostConn?.open) {
        this.sendToHost({ type: 'ping', t: this.platform.now() });
      }
      if (this.peer && !this.peer.destroyed && this.peer.disconnected) {
        this.reconnectAttempts = 0;
        this.signalOnline = false;
        this.setStatusHint(reasonText);
        try {
          this.peer.reconnect();
        } catch {
          this.scheduleSignalReconnect();
        }
      }
    };

    if (typeof this.platform.onVisibilityChange === 'function') {
      this.unbindVisibility = this.platform.onVisibilityChange((hidden) => {
        if (hidden) return;
        triggerForegroundRecovery('切回前台，正在恢复联机信令...');
      });
    }
    if (typeof this.platform.addWindowEventListener === 'function') {
      this.unbindOnline = this.platform.addWindowEventListener('online', () => {
        triggerForegroundRecovery('网络已恢复，正在重连联机信令...');
      });
    }
  }

  private scheduleSignalReconnect(minDelayMs = 0) {
    if (!this.peer || this.peer.destroyed || this.status !== 'connected') return;
    if (this.reconnectTimer !== null) return;
    this.signalOnline = false;
    if (this.reconnectAttempts >= MAX_SIGNAL_RECONNECT_ATTEMPTS) {
      this.setStatusHint('信令暂时断开（已进房好友不受影响），可点「刷新信令」恢复邀请');
      return;
    }
    this.reconnectAttempts++;
    const delayMs = Math.max(minDelayMs, Math.min(10000, 1200 * this.reconnectAttempts));
    this.setStatusHint(`信令波动，正在自动重连（${this.reconnectAttempts}/${MAX_SIGNAL_RECONNECT_ATTEMPTS}）...`);
    this.reconnectTimer = this.platform.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.peer || this.peer.destroyed || this.status !== 'connected') return;
      if (!this.peer.disconnected) {
        this.reconnectAttempts = 0;
        this.signalOnline = true;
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

  /** 手动立即触发房主/客端信令重连（当自动重试上限达到或切网后使用） */
  reconnectSignaling() {
    if (!this.peer || this.peer.destroyed || this.status !== 'connected') return;
    this.clearReconnectTimer();
    this.reconnectAttempts = 0;
    if (!this.peer.disconnected) {
      this.signalOnline = true;
      this.setStatusHint('');
      return;
    }
    this.setStatusHint('正在手动刷新信令通道...');
    try {
      this.peer.reconnect();
    } catch {
      this.scheduleSignalReconnect();
    }
  }

  /** 取消正在进行的建房/进房连接过程，不触发错误态 */
  cancelConnection() {
    if (this.status === 'creating' || this.status === 'joining') {
      this.leaveRoom(false);
    }
  }

  private probeIcePath(conn: DataConnection) {
    const pc = (conn as unknown as { peerConnection?: RTCPeerConnection }).peerConnection;
    if (!pc || typeof pc.getStats !== 'function') return;
    void pc
      .getStats()
      .then((stats) => {
        if (this.hostConn !== conn || this.status !== 'connected') return;
        let selectedPair: { localCandidateId?: string; remoteCandidateId?: string; nominated?: boolean; state?: string } | null =
          null;
        const candidates = new Map<string, { candidateType?: string }>();
        stats.forEach((report) => {
          if (report.type === 'candidate-pair' && (report.state === 'succeeded' || report.nominated)) {
            if (!selectedPair || report.nominated) {
              selectedPair = report as typeof selectedPair;
            }
          } else if (report.type === 'local-candidate' || report.type === 'remote-candidate') {
            candidates.set(report.id, report as { candidateType?: string });
          }
        });
        if (!selectedPair) return;
        const pair = selectedPair as { localCandidateId?: string; remoteCandidateId?: string };
        const localCand = pair.localCandidateId ? candidates.get(pair.localCandidateId) : undefined;
        const remoteCand = pair.remoteCandidateId ? candidates.get(pair.remoteCandidateId) : undefined;
        const isRelay = localCand?.candidateType === 'relay' || remoteCand?.candidateType === 'relay';
        const nextPath: RoomIcePath = isRelay ? 'relay' : 'direct';
        if (this.icePath !== nextPath) {
          this.icePath = nextPath;
          this.emitRoom();
        }
      })
      .catch(() => {
        // 忽略部分浏览器不支持 getStats 细节
      });
  }

  // ===== 1. 房主建房 =====
  createRoom(hostName: string, localState: LocalPlayerNetState) {
    this.leaveRoom(false);
    this.localPlayerName = hostName.trim() || '大明湖房主';
    this.roomCode = generateRoomCode();
    this.isHost = true;
    this.status = 'creating';
    this.connectStage = 'signal';
    this.signalOnline = false;
    this.rttMs = null;
    this.icePath = 'unknown';
    this.canRetry = false;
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

    const epoch = ++this.connectEpoch;
    this.attemptCreateRoom(epoch, 1, 0, localState);
  }

  private attemptCreateRoom(
    epoch: number,
    attempt: number,
    idCollisionRetries: number,
    localState: LocalPlayerNetState,
    migrationPayload?: HostMigrationPayload,
  ) {
    if (this.connectEpoch !== epoch || this.status !== 'creating') return;
    this.clearJoinTimer();
    this.clearRetryDelayTimer();
    this.cleanupPeerOnly();

    const peerId = `${PEER_PREFIX}${this.roomCode}`;
    this.connectStage = migrationPayload ? 'reconnecting' : 'signal';
    this.setStatusHint(
      migrationPayload
        ? `原房主已离开，正在接管房间 ${this.roomCode}...`
        : attempt === 1
          ? '正在连接信令服务器...'
          : `信令连接波动，正在自动重试（第 ${attempt}/${MAX_CREATE_ATTEMPTS} 次）...`,
    );

    const scheduleCreateRetry = (reasonHint: string, delayMs: number) => {
      if (this.connectEpoch !== epoch || this.status !== 'creating') return;
      this.clearJoinTimer();
      this.cleanupPeerOnly();
      if (attempt < MAX_CREATE_ATTEMPTS) {
        this.setStatusHint(`${reasonHint}，即将自动重试（第 ${attempt + 1}/${MAX_CREATE_ATTEMPTS} 次）...`);
        this.retryDelayTimer = this.platform.setTimeout(() => {
          this.retryDelayTimer = null;
          this.attemptCreateRoom(epoch, attempt + 1, idCollisionRetries, localState, migrationPayload);
        }, delayMs);
      } else {
        this.failConnection(
          '多次连接 P2P 信令服务器均未响应（公共信令节点可能在海外波动），请点击「一键重试」，或在下方「网络诊断与自定义节点」检查网络。',
          true,
        );
      }
    };

    this.joinTimer = this.platform.setTimeout(() => {
      if (this.connectEpoch === epoch && this.status === 'creating') {
        scheduleCreateRetry('信令响应超时', 650);
      }
    }, SIGNAL_TIMEOUT_MS);

    void this.peerCtorLoader()
      .then((PeerCtor) => {
        if (this.connectEpoch !== epoch || this.status !== 'creating') return;
        const peer = new PeerCtor(peerId, this.buildPeerOptions(false));
        this.peer = peer;
        this.bindVisibilityRecovery();

        peer.on('open', (id) => {
          if (this.peer !== peer || this.connectEpoch !== epoch) return;
          this.clearJoinTimer();
          this.clearRetryDelayTimer();
          this.clearReconnectTimer();
          this.reconnectAttempts = 0;
          this.signalOnline = true;
          this.statusHint = '';

          // 断线自动重连成功后再次触发 open，仅恢复信令，切勿清空现有房间成员
          if (this.status === 'connected') {
            this.connectStage = 'connected';
            this.emitRoom();
            return;
          }

          this.localPlayerId = id;
          this.status = 'connected';
          this.connectStage = 'connected';
          this.canRetry = false;
          this.hostEntities.clear();
          const restoredHp = migrationPayload ? Math.max(1, Math.round(this.localHp)) : 100;
          this.hostEntities.set(id, {
            id,
            name: this.localPlayerName,
            isHost: true,
            isBot: false,
            team: this.config.mode === 'team' ? 'red' : 'none',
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
            hp: restoredHp,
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
          if (migrationPayload) {
            this.phase = migrationPayload.phase;
            this.config = { ...migrationPayload.config };
            this.redScore = migrationPayload.redScore;
            this.blueScore = migrationPayload.blueScore;
            this.timeRemainingSec = Math.max(0, migrationPayload.timeRemainingSec);
            this.matchEndAt =
              this.phase === 'playing' && this.config.mode !== 'coop_roam'
                ? this.platform.now() + this.timeRemainingSec * 1000
                : 0;
            this.activeIslandTheme = migrationPayload.activeIslandTheme;
            this.tableGame = migrationPayload.tableGame;
            this.tableSeats = migrationPayload.tableSeats
              .filter((s) => s.playerId === migrationPayload.nextHostId)
              .map((s) => ({ ...s, playerId: id }));
            this.tableRawState = migrationPayload.tableRawState ?? null;
            if (this.phase === 'playing' && this.config.fillBots) {
              if (this.config.mode === 'team') this.spawnTeamBots();
              else if (this.config.mode === 'ffa') this.spawnFfaBots();
            }
          }
          this.startKeepalive();
          this.emitRoom();
          if (migrationPayload) {
            if (this.tableGame) {
              this.broadcastTableState(id, true);
            }
            this.callbacks.onNotice?.('已接管房主', `房间 ${this.roomCode} 已无缝切换由你担任新房主，其余好友正在自动重连`);
          } else {
            this.callbacks.onNotice?.('联机房间已创建', `房间码 ${this.roomCode}，好友扫码或点链接即可直连！`);
          }
        });

        peer.on('connection', (conn) => {
          if (this.peer !== peer) return;
          const meta = conn as unknown as { label?: string; metadata?: { channel?: string } };
          if (meta.label === FAST_CHANNEL_LABEL || meta.metadata?.channel === 'fast') {
            this.setupHostFastConnection(conn);
          } else {
            this.setupHostGuestConnection(conn);
          }
        });

        peer.on('disconnected', () => {
          if (this.peer !== peer || peer.destroyed) return;
          this.signalOnline = false;
          if (this.status === 'connected') {
            this.scheduleSignalReconnect();
          } else if (this.status === 'creating') {
            scheduleCreateRetry('信令连接中断', 750);
          }
        });

        peer.on('error', (err) => {
          if (this.peer !== peer) return;
          // 房间已建好后遇到任何非致命信令/单路 WebRTC 异常，绝不解散现有房间！
          if (this.status === 'connected') {
            if (err.type === 'unavailable-id') {
              this.signalOnline = false;
              this.setStatusHint('原房间信令释放中，正在自动恢复邀请（已进房好友不受影响）...');
              this.scheduleSignalReconnect(2500);
              return;
            }
            if (RECOVERABLE_PEER_ERRORS.has(err.type)) {
              this.signalOnline = false;
              this.scheduleSignalReconnect();
              return;
            }
            if (NON_FATAL_CONNECTED_HOST_ERRORS.has(err.type)) {
              return;
            }
          }

          if (this.status === 'creating') {
            if (err.type === 'unavailable-id') {
              if (migrationPayload && idCollisionRetries < MAX_MIGRATION_ID_RETRIES) {
                // 房主迁移接管必须保留原房间码，等待旧房主 PeerID 在信令侧释放
                this.clearJoinTimer();
                this.cleanupPeerOnly();
                this.setStatusHint(`等待原房主释放房间 ${this.roomCode} 信令（${idCollisionRetries + 1}/${MAX_MIGRATION_ID_RETRIES}）...`);
                this.retryDelayTimer = this.platform.setTimeout(() => {
                  this.retryDelayTimer = null;
                  this.attemptCreateRoom(epoch, attempt, idCollisionRetries + 1, localState, migrationPayload);
                }, 600);
                return;
              }
              if (!migrationPayload && idCollisionRetries < 3) {
                this.clearJoinTimer();
                this.roomCode = generateRoomCode();
                this.setStatusHint('房间码恰好重号，正在自动更换新口令...');
                this.attemptCreateRoom(epoch, attempt, idCollisionRetries + 1, localState);
                return;
              }
            }
            if (RECOVERABLE_PEER_ERRORS.has(err.type)) {
              scheduleCreateRetry(`信令服务波动（${err.type}）`, 750 * attempt);
              return;
            }
          }

          this.clearJoinTimer();
          const msg =
            err.type === 'unavailable-id'
              ? '房间码冲突，请点击「一键重试」重新生成'
              : `无法连接 P2P 信令服务（${err.type || 'unknown'}），请检查网络或重试`;
          this.failConnection(msg, true);
        });
      })
      .catch(() => {
        if (this.connectEpoch !== epoch) return;
        this.failConnection('联机模块加载失败，请检查网络连接后重试', true);
      });
  }

  private clearPendingConn(conn: DataConnection) {
    const timer = this.pendingConns.get(conn);
    if (timer !== undefined) {
      this.platform.clearTimeout(timer);
      this.pendingConns.delete(conn);
    }
  }

  private resetPendingConnTimer(conn: DataConnection, timeoutMs: number) {
    this.clearPendingConn(conn);
    const deadline = this.platform.setTimeout(() => {
      this.pendingConns.delete(conn);
      if (this.guestConns.get(conn.peer) !== conn) {
        try {
          conn.close();
        } catch {
          // 忽略已关闭连接错误
        }
      }
    }, timeoutMs);
    this.pendingConns.set(conn, deadline);
  }

  private setupHostGuestConnection(conn: DataConnection) {
    // 防御恶意大量 Offer 耗尽浏览器 RTCPeerConnection 上限
    if (this.pendingConns.size >= 12) {
      try {
        conn.close();
      } catch {
        // ignore
      }
      return;
    }
    // 两阶段超时：
    // 1) PeerJS 在收到 Offer 时即触发 connection 事件（ICE 穿透尚未完成），先给足 28s 穿透窗口，避免误杀慢网/4G 好友！
    // 2) DataChannel 真正 open 后，缩短为 8s 等待客端发送 join 握手包。
    this.resetPendingConnTimer(conn, HOST_ICE_HANDSHAKE_TIMEOUT_MS);

    conn.on('open', () => {
      if (this.guestConns.get(conn.peer) !== conn && this.pendingConns.has(conn)) {
        this.resetPendingConnTimer(conn, PENDING_JOIN_TIMEOUT_MS);
      }
    });

    conn.on('data', (raw) => {
      const msg = raw as ClientToHostMsg;
      if (!msg || typeof msg !== 'object') return;
      try {
        this.handleClientMessage(conn, msg);
      } catch {
        const errs = (this.malformedPacketCounts.get(conn) ?? 0) + 1;
        this.malformedPacketCounts.set(conn, errs);
        if (errs >= 5) {
          try {
            conn.close();
          } catch {
            // ignore
          }
        }
      }
    });

    const onDisconnect = () => {
      this.clearPendingConn(conn);
      const guestId = conn.peer;
      // 防止旧连接迟到的 close/error 事件误踢已重连的新连接
      if (this.guestConns.get(guestId) !== conn) return;
      const entity = this.hostEntities.get(guestId);
      this.guestConns.delete(guestId);
      const fastConn = this.guestFastConns.get(guestId);
      if (fastConn) {
        this.guestFastConns.delete(guestId);
        try {
          fastConn.close();
        } catch {
          // ignore
        }
      }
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

  /**
   * 房主侧接收客机发起的非可靠无序二进制高速通道（专供 20Hz state / world_snapshot，杜绝丢包队头阻塞）。
   * 仅接受已在可靠控制通道完成认证的同 peer 客机。
   */
  private setupHostFastConnection(conn: DataConnection) {
    const guestId = conn.peer;
    if (!this.isHost || !this.guestConns.has(guestId)) {
      try {
        conn.close();
      } catch {
        // ignore
      }
      return;
    }
    const prev = this.guestFastConns.get(guestId);
    if (prev && prev !== conn) {
      try {
        prev.close();
      } catch {
        // ignore
      }
    }
    this.guestFastConns.set(guestId, conn);

    conn.on('open', () => {
      if (this.guestFastConns.get(guestId) === conn) {
        this.emitRoom();
      }
    });

    conn.on('data', (raw) => {
      const ctrlConn = this.guestConns.get(guestId);
      if (!ctrlConn || this.guestFastConns.get(guestId) !== conn) return;
      const decoded = decodeBinaryP2PFrame(raw);
      if (!decoded || decoded.type !== 'state') return;
      try {
        this.handleClientMessage(ctrlConn, decoded);
      } catch {
        // 丢弃异常高速位置帧，不干扰控制通道
      }
    });

    const onFastClose = () => {
      if (this.guestFastConns.get(guestId) === conn) {
        this.guestFastConns.delete(guestId);
        this.emitRoom();
      }
    };
    conn.on('close', onFastClose);
    conn.on('error', onFastClose);
  }

  private openFastChannelToHost(epoch: number) {
    if (this.isHost || !this.peer || this.peer.destroyed || !this.roomCode) return;
    if (this.fastHostConn) {
      try {
        this.fastHostConn.close();
      } catch {
        // ignore
      }
      this.fastHostConn = null;
    }
    if (typeof this.peer.connect !== 'function') return;
    try {
      const fastConn = this.peer.connect(`${PEER_PREFIX}${this.roomCode}`, {
        label: FAST_CHANNEL_LABEL,
        reliable: false,
        serialization: 'raw',
        metadata: { channel: 'fast' },
      });
      this.fastHostConn = fastConn;
      fastConn.on('open', () => {
        if (this.fastHostConn === fastConn && this.connectEpoch === epoch) {
          this.emitRoom();
        }
      });
      fastConn.on('data', (raw) => {
        if (this.fastHostConn !== fastConn || this.connectEpoch !== epoch) return;
        this.lastHostPacketAt = this.platform.now();
        const decoded = decodeBinaryP2PFrame(raw);
        if (!decoded || decoded.type !== 'world_snapshot') return;
        try {
          this.handleHostMessage(decoded);
        } catch {
          // 隔离异常二进制快照帧
        }
      });
      const onFastDrop = () => {
        if (this.fastHostConn === fastConn) {
          this.fastHostConn = null;
          this.emitRoom();
        }
      };
      fastConn.on('close', onFastDrop);
      fastConn.on('error', onFastDrop);
    } catch {
      // 回落到可靠 JSON 通道
      this.fastHostConn = null;
    }
  }

  private promoteToMigratedHost(payload: HostMigrationPayload) {
    const localState: LocalPlayerNetState = this.lastJoinLocalState ?? {
      x: 0,
      y: 2,
      z: 0,
      yaw: 0,
      vehicle: 'foot',
      skinId: 'summer_lotus',
      weaponId: null,
    };
    this.stopKeepalive();
    this.clearJoinTimer();
    this.clearJoinRetryTimer();
    this.clearRetryDelayTimer();
    this.clearReconnectTimer();
    this.cleanupPeerOnly();

    this.roomCode = payload.roomCode;
    this.isHost = true;
    this.closedByHost = false;
    this.status = 'creating';
    this.connectStage = 'reconnecting';
    this.signalOnline = false;
    this.rttMs = null;
    this.icePath = 'unknown';
    this.canRetry = false;
    this.errorMessage = '';
    this.statusHint = `原房主已离开，正在接管房间 ${this.roomCode}...`;
    this.phase = payload.phase;
    this.config = { ...payload.config };
    this.redScore = payload.redScore;
    this.blueScore = payload.blueScore;
    this.timeRemainingSec = Math.max(0, payload.timeRemainingSec);
    this.activeIslandTheme = payload.activeIslandTheme;
    this.tableGame = payload.tableGame;
    this.tableSeats = [...payload.tableSeats];
    this.tableRawState = payload.tableRawState ?? null;
    this.guestMembers = [];
    this.reconnectAttempts = 0;
    this.emitRoom();

    const epoch = ++this.connectEpoch;
    this.retryDelayTimer = this.platform.setTimeout(() => {
      this.retryDelayTimer = null;
      this.attemptCreateRoom(epoch, 1, 0, localState, payload);
    }, 350);
  }

  private followMigratedHost(payload: HostMigrationPayload) {
    const localState: LocalPlayerNetState = this.lastJoinLocalState ?? {
      x: 0,
      y: 2,
      z: 0,
      yaw: 0,
      vehicle: 'foot',
      skinId: 'summer_lotus',
      weaponId: null,
    };
    const preferRelay = this.icePath === 'relay' && this.hasTurnServer();
    this.stopKeepalive();
    this.clearJoinTimer();
    this.clearJoinRetryTimer();
    this.clearRetryDelayTimer();
    this.clearReconnectTimer();
    this.cleanupPeerOnly();

    this.roomCode = payload.roomCode;
    this.isHost = false;
    this.closedByHost = false;
    this.status = 'joining';
    this.connectStage = 'reconnecting';
    this.signalOnline = false;
    this.rttMs = null;
    this.guestAutoRejoinCount = 1;
    this.phase = payload.phase;
    this.config = { ...payload.config };
    this.redScore = payload.redScore;
    this.blueScore = payload.blueScore;
    this.timeRemainingSec = Math.max(0, payload.timeRemainingSec);
    this.statusHint = `原房主已离开，正在自动连入新房主（房间 ${this.roomCode}）...`;
    this.callbacks.onNotice?.('房主迁移中', '原房主已离开，正在无缝切换至新房主...');
    this.emitRoom();

    const epoch = ++this.connectEpoch;
    const jitter = Math.floor(Math.random() * 250);
    this.retryDelayTimer = this.platform.setTimeout(() => {
      this.retryDelayTimer = null;
      this.attemptJoinRoom(
        epoch,
        { signalAttempt: 1, peerUnavailableRetries: 0, iceAttempt: 1, forceRelay: preferRelay },
        payload.roomCode,
        localState,
      );
    }, 1100 + jitter);
  }

  // ===== 2. 好友加入房间 =====
  joinRoom(rawCode: string, playerName: string, localState: LocalPlayerNetState) {
    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) {
      this.errorMessage = '请输入有效的 6 位房间码';
      this.status = 'error';
      this.canRetry = false;
      this.emitRoom();
      return;
    }

    this.leaveRoom(false);
    this.localPlayerName = playerName.trim() || '明湖游侠';
    this.roomCode = code;
    this.isHost = false;
    this.status = 'joining';
    this.connectStage = 'signal';
    this.signalOnline = false;
    this.rttMs = null;
    this.icePath = 'unknown';
    this.canRetry = false;
    this.closedByHost = false;
    this.guestAutoRejoinCount = 0;
    this.lastJoinLocalState = { ...localState };
    this.phase = 'lobby';
    this.errorMessage = '';
    this.statusHint = '正在连接信令服务器...';
    this.localHp = 100;
    this.localAlive = true;
    this.reconnectAttempts = 0;
    this.emitRoom();

    const epoch = ++this.connectEpoch;
    this.attemptJoinRoom(
      epoch,
      { signalAttempt: 1, peerUnavailableRetries: 0, iceAttempt: 1, forceRelay: false },
      code,
      localState,
    );
  }

  private attemptJoinRoom(
    epoch: number,
    attemptState: {
      signalAttempt: number;
      peerUnavailableRetries: number;
      iceAttempt: number;
      forceRelay: boolean;
    },
    code: string,
    localState: LocalPlayerNetState,
  ) {
    if (this.connectEpoch !== epoch || this.status !== 'joining') return;
    this.clearJoinTimer();
    this.clearJoinRetryTimer();
    this.clearRetryDelayTimer();
    this.cleanupPeerOnly();

    this.connectStage = this.guestAutoRejoinCount > 0 ? 'reconnecting' : 'signal';
    if (attemptState.forceRelay) {
      this.setStatusHint(`正在切换中继穿透通道连接房间 ${code}...`);
    } else if (attemptState.signalAttempt > 1) {
      this.setStatusHint(
        `信令响应较慢，正在自动重试（第 ${attemptState.signalAttempt}/${MAX_JOIN_SIGNAL_ATTEMPTS} 次）...`,
      );
    } else if (this.guestAutoRejoinCount > 0) {
      this.setStatusHint(
        `连接波动，正在自动重连房间 ${code}（第 ${this.guestAutoRejoinCount}/${MAX_GUEST_AUTO_REJOIN_ATTEMPTS} 次）...`,
      );
    } else {
      this.setStatusHint('正在连接信令服务器...');
    }

    const scheduleSignalRetry = (reasonHint: string) => {
      if (this.connectEpoch !== epoch || this.status !== 'joining') return;
      this.clearJoinTimer();
      this.cleanupPeerOnly();
      if (attemptState.signalAttempt < MAX_JOIN_SIGNAL_ATTEMPTS) {
        const nextAttempt = attemptState.signalAttempt + 1;
        this.setStatusHint(`${reasonHint}，即将自动重试（第 ${nextAttempt}/${MAX_JOIN_SIGNAL_ATTEMPTS} 次）...`);
        this.retryDelayTimer = this.platform.setTimeout(() => {
          this.retryDelayTimer = null;
          this.attemptJoinRoom(
            epoch,
            { ...attemptState, signalAttempt: nextAttempt },
            code,
            localState,
          );
        }, 700 * attemptState.signalAttempt);
      } else {
        this.failConnection(
          '连接信令服务器超时，请点击「一键重试」或检查网络（微信内置浏览器建议改用 Safari / Chrome 打开）',
          true,
          code,
        );
      }
    };

    const handleIceFailure = (reasonMessage: string) => {
      if (this.connectEpoch !== epoch || this.status !== 'joining') return;
      this.clearJoinTimer();
      this.clearJoinRetryTimer();
      if (attemptState.iceAttempt < MAX_ICE_CONNECT_ATTEMPTS) {
        const nextForceRelay = !attemptState.forceRelay && this.hasTurnServer();
        this.setStatusHint(
          nextForceRelay
            ? '直连穿透受阻，正在切换 TURN 中继通道自动重试...'
            : `通道建立受阻，正在自动重试（第 ${attemptState.iceAttempt + 1}/${MAX_ICE_CONNECT_ATTEMPTS} 次）...`,
        );
        this.cleanupPeerOnly();
        this.retryDelayTimer = this.platform.setTimeout(() => {
          this.retryDelayTimer = null;
          this.attemptJoinRoom(
            epoch,
            {
              ...attemptState,
              iceAttempt: attemptState.iceAttempt + 1,
              forceRelay: nextForceRelay,
            },
            code,
            localState,
          );
        }, 900);
        return;
      }
      this.failConnection(reasonMessage, true, code);
    };

    // 阶段 1：连接信令服务器超时
    this.joinTimer = this.platform.setTimeout(() => {
      if (this.connectEpoch === epoch && this.status === 'joining' && this.connectStage === 'signal') {
        scheduleSignalRetry('信令连接超时');
      }
    }, SIGNAL_TIMEOUT_MS);

    void this.peerCtorLoader()
      .then((PeerCtor) => {
        if (this.connectEpoch !== epoch || this.status !== 'joining') return;
        const peer = new PeerCtor(this.buildPeerOptions(attemptState.forceRelay));
        this.peer = peer;
        this.bindVisibilityRecovery();

        const initiateHostConnect = () => {
          if (this.peer !== peer || this.connectEpoch !== epoch || this.status !== 'joining') return;
          this.clearJoinTimer();
          this.clearJoinRetryTimer();
          if (this.hostConn) {
            try {
              this.hostConn.close();
            } catch {
              // ignore
            }
            this.hostConn = null;
          }

          this.connectStage = 'ice';
          this.setStatusHint(
            attemptState.forceRelay
              ? '正在通过中继通道连接房主（兼容复杂 4G/5G NAT）...'
              : '正在建立 P2P 通道（ICE 穿透中）...',
          );

          // 阶段 2：P2P ICE 打洞 + 房主握手超时
          this.joinTimer = this.platform.setTimeout(() => {
            if (this.connectEpoch === epoch && this.status === 'joining') {
              handleIceFailure(
                '连接房主超时（房主可能已切后台掉线，或当前移动网络 NAT 限制较严；请确认房主页面在前台，或点击「一键重试」/ 切换至系统浏览器）',
              );
            }
          }, P2P_CONNECT_TIMEOUT_MS);

          // 使用 reliable: true + json 序列化，确保移动端 Safari/WebView 兼容且关键控制消息零丢包
          const conn = peer.connect(`${PEER_PREFIX}${code}`, {
            reliable: true,
            serialization: 'json',
          });
          this.hostConn = conn;

          const onIceState = (state: string) => {
            if (this.hostConn !== conn || this.connectEpoch !== epoch) return;
            if (this.status === 'joining') {
              if (state === 'checking') {
                this.setStatusHint(
                  attemptState.forceRelay
                    ? '正在通过中继节点穿透连接房主...'
                    : '正在尝试穿透网络连接房主...',
                );
              } else if (state === 'failed') {
                handleIceFailure(
                  'P2P 网络穿透失败（当前 4G/5G 或防火墙限制较严，请切换同一 Wi-Fi / 热点或使用 Safari / Chrome 重试）',
                );
              }
            } else if (this.status === 'connected') {
              if (state === 'connected' || state === 'completed') {
                this.probeIcePath(conn);
              } else if (state === 'failed') {
                // 已连通状态下 ICE 彻底断流时主动触发关闭与自动重连，避免半开僵死
                try {
                  conn.close();
                } catch {
                  // ignore
                }
              }
            }
          };

          // 同时监听 PeerJS 自身派发的 iceStateChanged（即使 peerConnection 延迟挂载也能收到）与原生事件
          conn.on('iceStateChanged', (state: RTCIceConnectionState) => onIceState(state));
          const pc = (conn as unknown as { peerConnection?: RTCPeerConnection }).peerConnection;
          if (pc) {
            pc.addEventListener('iceconnectionstatechange', () => onIceState(pc.iceConnectionState));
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
            if (this.hostConn !== conn || this.connectEpoch !== epoch) return;
            this.connectStage = 'handshake';
            this.setStatusHint('通道已打通，等待房主确认...');
            sendJoinPayload();
            // 若 2 秒 / 4.5 秒后仍未收到 welcome（极端首包竞态），连续补发 join
            this.clearJoinRetryTimer();
            this.joinRetryTimer = this.platform.setTimeout(() => {
              this.joinRetryTimer = null;
              if (this.status === 'joining' && this.hostConn === conn && conn.open) {
                sendJoinPayload();
              }
            }, 2000);
            this.joinRetryTimer2 = this.platform.setTimeout(() => {
              this.joinRetryTimer2 = null;
              if (this.status === 'joining' && this.hostConn === conn && conn.open) {
                sendJoinPayload();
              }
            }, 4500);
          });

          conn.on('data', (raw) => {
            this.lastHostPacketAt = this.platform.now();
            const msg = raw as HostToClientMsg;
            if (!msg || typeof msg !== 'object') return;
            try {
              this.handleHostMessage(msg);
            } catch {
              // 隔离异常房主消息，避免打断客户端渲染主循环
            }
          });

          conn.on('close', () => {
            if (this.hostConn !== conn || this.connectEpoch !== epoch) return;
            if (this.status === 'joining') {
              handleIceFailure('房主握手中断，请确认房主仍在房间内后重试');
            } else if (this.status === 'connected') {
              if (!this.closedByHost && this.guestAutoRejoinCount < MAX_GUEST_AUTO_REJOIN_ATTEMPTS) {
                const preferRelay = this.icePath === 'relay' && this.hasTurnServer();
                this.guestAutoRejoinCount++;
                this.stopKeepalive();
                this.status = 'joining';
                this.connectStage = 'reconnecting';
                this.rttMs = null;
                this.setStatusHint(
                  `网络波动断线，正在自动重连房间 ${code}（第 ${this.guestAutoRejoinCount}/${MAX_GUEST_AUTO_REJOIN_ATTEMPTS} 次）...`,
                );
                const latestState = this.lastJoinLocalState ?? localState;
                this.cleanupPeerOnly();
                const jitter = Math.floor(Math.random() * 300);
                this.retryDelayTimer = this.platform.setTimeout(() => {
                  this.retryDelayTimer = null;
                  this.attemptJoinRoom(
                    epoch,
                    { signalAttempt: 1, peerUnavailableRetries: 0, iceAttempt: 1, forceRelay: preferRelay },
                    code,
                    latestState,
                  );
                }, 900 + jitter);
                return;
              }
              this.callbacks.onNotice?.('房间已断开', '房主已关闭房间或网络连接中断');
              this.failConnection('与房主的连接已断开，如房主仍在房间可点击「一键重试」重新加入', true, code);
            }
          });

          conn.on('error', (err) => {
            if (this.hostConn !== conn || this.connectEpoch !== epoch) return;
            const errType = (err as { type?: string } | undefined)?.type;
            if (this.status === 'joining') {
              handleIceFailure(
                `与房主建立 P2P 连接失败${errType ? `（${errType}）` : ''}，请确认房间码正确或更换网络重试`,
              );
            }
          });
        };

        peer.on('open', (id) => {
          if (this.peer !== peer || this.connectEpoch !== epoch) return;
          this.signalOnline = true;
          // 仅在首次 joining 时发起对房主的 P2P 建连，避免重连信令时重复 connect
          if (this.status !== 'joining') {
            this.clearReconnectTimer();
            this.reconnectAttempts = 0;
            this.setStatusHint('');
            return;
          }

          this.localPlayerId = id;
          initiateHostConnect();
        });

        peer.on('disconnected', () => {
          if (this.peer !== peer || peer.destroyed) return;
          this.signalOnline = false;
          // 客端连上房主后，DataChannel 已独立于信令服务器，信令断开不影响对局
          if (this.status === 'connected') {
            this.scheduleSignalReconnect();
          } else if (this.status === 'joining' && this.connectStage === 'signal') {
            scheduleSignalRetry('信令连接中断');
          }
        });

        peer.on('error', (err) => {
          if (this.peer !== peer || this.connectEpoch !== epoch) return;
          if (this.status === 'connected') {
            if (RECOVERABLE_PEER_ERRORS.has(err.type)) {
              this.signalOnline = false;
              this.scheduleSignalReconnect();
            }
            return;
          }

          if (this.status === 'joining') {
            // 房主发完微信链接正在切回前台时，客端常短暂遇到 peer-unavailable；自动退避重试 3 次！
            if (err.type === 'peer-unavailable') {
              if (attemptState.peerUnavailableRetries < MAX_PEER_UNAVAILABLE_RETRIES) {
                attemptState.peerUnavailableRetries++;
                this.clearJoinTimer();
                this.clearJoinRetryTimer();
                const staleConn = this.hostConn;
                this.hostConn = null;
                try {
                  staleConn?.close();
                } catch {
                  // ignore
                }
                this.setStatusHint(
                  `暂未检测到房主 ${code}（房主可能正在切回前台），自动重试（第 ${attemptState.peerUnavailableRetries}/${MAX_PEER_UNAVAILABLE_RETRIES} 次）...`,
                );
                this.retryDelayTimer = this.platform.setTimeout(() => {
                  this.retryDelayTimer = null;
                  if (this.peer === peer && !peer.destroyed && !peer.disconnected) {
                    initiateHostConnect();
                  } else {
                    this.attemptJoinRoom(epoch, attemptState, code, localState);
                  }
                }, 1800);
                return;
              }
              // 原房主意外崩溃确认失联后，若本机为确定性选举的接班人则自动接管房主
              if (this.guestAutoRejoinCount > 0) {
                const successor = selectHostMigrationSuccessor(this.guestMembers);
                if (successor && successor.id === this.localPlayerId) {
                  this.hostMigratedCount++;
                  this.promoteToMigratedHost({
                    nextHostId: this.localPlayerId,
                    roomCode: code,
                    phase: this.phase,
                    config: { ...this.config },
                    redScore: this.redScore,
                    blueScore: this.blueScore,
                    timeRemainingSec: this.timeRemainingSec,
                    activeIslandTheme: this.activeIslandTheme,
                    tableGame: this.tableGame,
                    tableSeats: this.tableSeats,
                    tableRawState: this.tableRawState,
                  });
                  return;
                }
              }
            }
            if (RECOVERABLE_PEER_ERRORS.has(err.type)) {
              scheduleSignalRetry(`信令波动（${err.type}）`);
              return;
            }
            if (err.type === 'webrtc') {
              handleIceFailure('WebRTC 穿透受阻，请点击「一键重试」或切换网络/浏览器');
              return;
            }
          }

          this.clearJoinTimer();
          const msg =
            err.type === 'peer-unavailable'
              ? `未找到房间 ${code}，请确认房主页面仍在打开状态且房间码无误`
              : `连接 P2P 房间失败（${err.type || 'unknown'}），请检查网络或重试`;
          this.failConnection(msg, true, code);
        });
      })
      .catch(() => {
        if (this.connectEpoch !== epoch) return;
        this.failConnection('联机模块加载失败，请检查网络连接后重试', true, code);
      });
  }

  private failConnection(message: string, canRetry = true, preserveRoomCode?: string) {
    const wasPassenger = this.localPassengerOf !== null;
    const wasRidingPublic = this.localRideId !== null;
    this.clearJoinTimer();
    this.clearJoinRetryTimer();
    this.clearRetryDelayTimer();
    this.clearReconnectTimer();
    this.stopKeepalive();
    this.cleanupPeerOnly();
    if (this.localPlayerId) {
      this.rideRegistry?.removeRider(this.localPlayerId);
    }
    this.guestMembers = [];
    this.localHp = 100;
    this.localAlive = true;
    this.localVehicleHp = 0;
    this.localVehicleMaxHp = 0;
    this.localPassengerOf = null;
    this.localSeatIndex = -1;
    this.localPassengerVehicle = null;
    this.localRideId = null;
    this.localRideSeatIndex = -1;
    this.tableGame = null;
    this.tableSeats = [];
    this.tableRawState = null;
    this.status = 'error';
    this.connectStage = 'idle';
    this.signalOnline = false;
    this.rttMs = null;
    this.icePath = 'unknown';
    this.canRetry = canRetry;
    if (preserveRoomCode !== undefined) {
      this.roomCode = preserveRoomCode;
    }
    this.phase = 'idle';
    this.errorMessage = message;
    this.statusHint = '';
    if (wasPassenger) {
      this.callbacks.onPassengerSync?.({ driverId: null, seatIndex: -1, driverVehicle: null, autoParachute: false });
    }
    if (wasRidingPublic) {
      this.callbacks.onRideSync?.({ rideId: null, seatIndex: -1 });
    }
    this.callbacks.onWorldSnapshot?.([], this.localPlayerId);
    this.emitRoom();
  }

  private cleanupPeerOnly() {
    this.clearJoinRetryTimer();
    this.clearRetryDelayTimer();
    this.clearReconnectTimer();
    this.unbindVisibility?.();
    this.unbindVisibility = null;
    this.unbindOnline?.();
    this.unbindOnline = null;
    this.hostConn?.close();
    this.hostConn = null;
    this.fastHostConn?.close();
    this.fastHostConn = null;
    for (const [c, timer] of this.pendingConns.entries()) {
      this.platform.clearTimeout(timer);
      try {
        c.close();
      } catch {
        // 忽略已关闭连接错误
      }
    }
    this.pendingConns.clear();
    for (const c of this.guestConns.values()) c.close();
    this.guestConns.clear();
    for (const c of this.guestFastConns.values()) {
      try {
        c.close();
      } catch {
        // ignore
      }
    }
    this.guestFastConns.clear();
    this.peer?.destroy();
    this.peer = null;
  }

  leaveRoom(notifyGuests = true) {
    this.connectEpoch++;
    this.clearJoinTimer();
    this.stopKeepalive();
    if (this.isHost && notifyGuests) {
      const successor = selectHostMigrationSuccessor(this.getSnapshot().members);
      if (successor && this.guestConns.size > 0) {
        const basePayload: HostMigrationPayload = {
          nextHostId: successor.id,
          roomCode: this.roomCode,
          phase: this.phase,
          config: { ...this.config },
          redScore: this.redScore,
          blueScore: this.blueScore,
          timeRemainingSec: Math.max(0, this.timeRemainingSec),
          activeIslandTheme: this.activeIslandTheme,
          tableGame: this.tableGame,
          tableSeats: this.tableSeats.filter((s) => s.playerId !== this.localPlayerId),
        };
        for (const [guestId, conn] of this.guestConns.entries()) {
          if (!conn.open) continue;
          const payload =
            guestId === successor.id && this.tableRawState !== null
              ? { ...basePayload, tableRawState: this.tableRawState }
              : basePayload;
          conn.send({ type: 'host_migrate', payload });
        }
      } else {
        this.broadcastToGuests({ type: 'room_closed', reason: '房主已解散房间' });
      }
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
    this.connectStage = 'idle';
    this.signalOnline = false;
    this.rttMs = null;
    this.icePath = 'unknown';
    this.canRetry = false;
    this.closedByHost = false;
    this.guestAutoRejoinCount = 0;
    this.lastJoinLocalState = null;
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
      if (this.tableGame !== game) {
        // 切换玩法时立即清空旧棋盘数据，严防旧结构跨玩法同步导致客机崩溃
        this.tableRawState = null;
      }
      this.tableGame = game;
      this.activeIslandTheme = game;
      this.pruneExcessSeatsForGame(game);
      this.broadcastTableState(this.localPlayerId, true);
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
    // 房主自身已持有最新本地状态，不再同步重入房主 onTableStateSync，避免清空飞牌补间动画、双倍重建与台球假 AI
    this.broadcastTableState(this.localPlayerId, false);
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

  private broadcastTableState(actorId?: string, notifyHost = true) {
    // 1. 仅在座位变动或切局时通知房主本地引擎刷新真人座席列表
    if (notifyHost) {
      this.callbacks.onTableStateSync?.({
        game: this.tableGame,
        seats: [...this.tableSeats],
        state: this.tableRawState,
        actorId,
      });
    }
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

    // 登乘好友载具前先退出已占用的公共设施，防止留存幽灵占座
    if (passenger.rideId) {
      this.processLeaveRide(passengerId);
    }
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

    if (msg.type === 'update_name') {
      const ent = this.hostEntities.get(guestId);
      const nowMs = this.platform.now();
      if (ent && ent.lastControlAt !== undefined && nowMs - ent.lastControlAt < 350) return;
      const clean =
        typeof msg.name === 'string'
          ? msg.name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 12)
          : '';
      if (ent && clean && ent.name !== clean) {
        ent.lastControlAt = nowMs;
        ent.name = clean;
        for (const seat of this.tableSeats) {
          if (seat.playerId === guestId) seat.playerName = clean;
        }
        this.broadcastRoomSync();
        this.emitRoom();
      }
      return;
    }

    if (msg.type === 'join') {
      this.clearPendingConn(conn);
      // 幂等处理：若客户端因重发机制重复发送 join，直接重发 welcome 即可
      if (this.hostEntities.has(guestId)) {
        const prevConn = this.guestConns.get(guestId);
        this.guestConns.set(guestId, conn);
        if (prevConn && prevConn !== conn) {
          try {
            prevConn.close();
          } catch {
            // 忽略旧连接关闭错误
          }
        }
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
        skinId: sanitizeSkinId(msg.skinId),
        weaponId: sanitizeWeaponId(msg.weaponId),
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

    if (msg.type === 'ping') {
      if (conn.open && typeof msg.t === 'number' && Number.isFinite(msg.t)) {
        conn.send({ type: 'pong', t: msg.t } satisfies HostToClientMsg);
      }
      return;
    }

    if (msg.type === 'state') {
      if (entity.alive) {
        const prevX = entity.x;
        const prevY = entity.y;
        const prevZ = entity.z;
        if (Number.isFinite(msg.x)) entity.x = Math.max(WORLD.MIN_X, Math.min(WORLD.MAX_X, msg.x));
        if (Number.isFinite(msg.y)) entity.y = Math.max(-3, Math.min(200, msg.y));
        if (Number.isFinite(msg.z)) entity.z = Math.max(WORLD.MIN_Z, Math.min(WORLD.MAX_Z, msg.z));
        if (Number.isFinite(msg.yaw)) entity.yaw = msg.yaw;
        // 由房主按权威位移差分计算速度（并按载具上限钳位），禁止信任客端伪造 vx/vy/vz 偏移滞后补偿命中箱
        const dtSec = entity.lastStateAt !== undefined ? (nowMs - entity.lastStateAt) * 0.001 : 0;
        entity.lastStateAt = nowMs;
        if (dtSec > 0.008 && dtSec < 0.5) {
          const maxSpd = entity.vehicle === 'heli' ? 80 : entity.vehicle === 'car' || entity.vehicle === 'moto' ? 45 : 22;
          const rawVx = Math.max(-maxSpd, Math.min(maxSpd, (entity.x - prevX) / dtSec));
          const rawVy = Math.max(-35, Math.min(35, (entity.y - prevY) / dtSec));
          const rawVz = Math.max(-maxSpd, Math.min(maxSpd, (entity.z - prevZ) / dtSec));
          entity.vx = (entity.vx ?? 0) * 0.35 + rawVx * 0.65;
          entity.vy = (entity.vy ?? 0) * 0.35 + rawVy * 0.65;
          entity.vz = (entity.vz ?? 0) * 0.35 + rawVz * 0.65;
        } else {
          entity.vx = 0;
          entity.vy = 0;
          entity.vz = 0;
        }
      }
      if (entity.alive && !entity.passengerOf && !entity.rideId) {
        const nextVehicle = VALID_VEHICLES.has(msg.vehicle) ? msg.vehicle : entity.vehicle;
        const prevVehicle = entity.vehicle;
        const inForceExitWindow = entity.vehicleForceExitUntil !== undefined && nowMs < entity.vehicleForceExitUntil;
        // 拒绝载具刚被击毁后的在途 state 包把载具“原地复活”，并禁止客端通过 state 伪造公共设施枚举
        const isPublicRideEnum =
          nextVehicle === 'bus' ||
          nextVehicle === 'ferris' ||
          nextVehicle === 'cruise' ||
          nextVehicle === 'carousel' ||
          nextVehicle === 'coaster' ||
          nextVehicle === 'slide' ||
          nextVehicle === 'pirate' ||
          nextVehicle === 'swing';
        if (!isPublicRideEnum && !(inForceExitWindow && getVehicleMaxPassengers(nextVehicle) > 0)) {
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
        }
      }
      if (msg.boatStyle === 'rowboat' || msg.boatStyle === 'swan') {
        entity.boatStyle = msg.boatStyle;
      }
      entity.skinId = sanitizeSkinId(msg.skinId);
      entity.weaponId = sanitizeWeaponId(msg.weaponId);
      entity.fireworkId = sanitizeFireworkId(msg.fireworkId);
      entity.sitting = !!msg.sitting;
      entity.emote = sanitizeEmoteId(msg.emote);
    } else if (msg.type === 'fire') {
      if (entity.alive && Number.isFinite(msg.yaw)) {
        const safePitch = typeof msg.pitch === 'number' && Number.isFinite(msg.pitch) ? msg.pitch : 0;
        // 房主权威：在防作弊包络内采纳客端精确开火坐标；高速载具副驾按司机速度动态放宽包络，消除插值滞后误拒偏弹
        let maxOriginGap = 4.5;
        if (entity.passengerOf) {
          const drv = this.hostEntities.get(entity.passengerOf);
          const drvSpeed = drv ? Math.hypot(drv.vx ?? 0, drv.vz ?? 0) : 0;
          maxOriginGap = Math.min(12, 4.5 + drvSpeed * 0.22);
        }
        const hasValidPos =
          Number.isFinite(msg.x) &&
          Number.isFinite(msg.y) &&
          Number.isFinite(msg.z) &&
          Math.hypot(msg.x - entity.x, msg.y - entity.y, msg.z - entity.z) <= maxOriginGap;
        const fx = hasValidPos ? msg.x : entity.x;
        const fy = hasValidPos ? msg.y : entity.y;
        const fz = hasValidPos ? msg.z : entity.z;
        this.processAuthoritativeFire(guestId, fx, fy, fz, msg.yaw, msg.weaponId, safePitch);
      }
    } else if (msg.type === 'switch_team') {
      if (entity.lastControlAt !== undefined && nowMs - entity.lastControlAt < 350) return;
      if (this.phase !== 'playing' && VALID_TEAMS.has(msg.team)) {
        entity.lastControlAt = nowMs;
        entity.team = msg.team;
        this.broadcastRoomSync();
        this.emitRoom();
      }
    } else if (msg.type === 'chat') {
      if (typeof msg.text === 'string' && nowMs - entity.lastChatAt >= CHAT_MIN_INTERVAL_MS) {
        const cleanText = msg.text.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 36);
        if (cleanText) {
          entity.lastChatAt = nowMs;
          this.broadcastChat(guestId, entity.name, cleanText, entity.team);
        }
      }
    } else if (msg.type === 'firework_cast') {
      if (
        VALID_FIREWORK_TOOLS.has(msg.tool) &&
        Number.isFinite(msg.x) &&
        Number.isFinite(msg.y) &&
        Number.isFinite(msg.z) &&
        nowMs - (entity.lastFireworkAt ?? 0) >= FIREWORK_CAST_MIN_INTERVAL_MS
      ) {
        entity.lastFireworkAt = nowMs;
        const rawDx = Number.isFinite(msg.dx) ? msg.dx : 0;
        const rawDy = Number.isFinite(msg.dy) ? msg.dy : 1;
        const rawDz = Number.isFinite(msg.dz) ? msg.dz : 0;
        const dirLen = Math.hypot(rawDx, rawDy, rawDz);
        const dx = dirLen > 1e-4 ? rawDx / dirLen : 0;
        const dy = dirLen > 1e-4 ? rawDy / dirLen : 1;
        const dz = dirLen > 1e-4 ? rawDz / dirLen : 0;
        const payload: HostToClientMsg = {
          type: 'firework_cast_broadcast',
          casterId: guestId,
          tool: msg.tool,
          x: Math.max(WORLD.MIN_X, Math.min(WORLD.MAX_X, msg.x)),
          y: Math.max(-3, Math.min(200, msg.y)),
          z: Math.max(WORLD.MIN_Z, Math.min(WORLD.MAX_Z, msg.z)),
          dx,
          dy,
          dz,
          seed: Number.isFinite(msg.seed) ? Math.floor(msg.seed) : 0,
        };
        this.callbacks.onFireworkCast?.(guestId, payload.tool, payload.x, payload.y, payload.z, payload.dx, payload.dy, payload.dz, payload.seed);
        this.broadcastToGuests(payload);
      }
    } else if (msg.type === 'island_theme_request') {
      if (nowMs - (entity.lastActionAt ?? 0) < GUEST_ACTION_MIN_INTERVAL_MS) return;
      entity.lastActionAt = nowMs;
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
        if (entity.lastControlAt !== undefined && nowMs - entity.lastControlAt < 250) return;
        entity.lastControlAt = nowMs;
        this.processClaimTableSeat(guestId);
      } else if (msg.action === 'leave_seat') {
        this.removePlayerFromTableSeats(guestId);
      } else if (msg.action === 'launch_game' && msg.game && VALID_BOARD_GAMES.has(msg.game)) {
        if (nowMs - (entity.lastActionAt ?? 0) < GUEST_ACTION_MIN_INTERVAL_MS) return;
        // 已有正在进行的对局且已有其他真人入座时，禁止未入座的远端客机随意强行切局踢座
        const alreadySeated = this.tableSeats.some((s) => s.playerId === guestId);
        if (this.tableGame && this.tableRawState && !alreadySeated && this.tableSeats.length > 0) return;
        entity.lastActionAt = nowMs;
        if (!alreadySeated) {
          this.processClaimTableSeat(guestId);
        }
        if (this.tableGame !== msg.game) {
          this.tableRawState = null;
        }
        this.tableGame = msg.game;
        this.activeIslandTheme = msg.game;
        this.pruneExcessSeatsForGame(msg.game);
        this.broadcastTableState(guestId, true);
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
      if (entity.lastControlAt !== undefined && nowMs - entity.lastControlAt < 250) return;
      entity.lastControlAt = nowMs;
      if (typeof msg.driverId === 'string') this.processBoardVehicle(guestId, msg.driverId);
    } else if (msg.type === 'leave_vehicle') {
      this.processLeaveVehicle(guestId, !!msg.wantParachute);
    } else if (msg.type === 'board_ride') {
      if (entity.lastControlAt !== undefined && nowMs - entity.lastControlAt < 250) return;
      entity.lastControlAt = nowMs;
      if (typeof msg.rideId === 'string') this.processBoardRide(guestId, msg.rideId, msg.preferredSeat);
    } else if (msg.type === 'switch_ride_seat') {
      if (entity.lastControlAt !== undefined && nowMs - entity.lastControlAt < 250) return;
      entity.lastControlAt = nowMs;
      if (typeof msg.rideId === 'string') this.processSwitchRideSeat(guestId, msg.rideId);
    } else if (msg.type === 'leave_ride') {
      this.processLeaveRide(guestId);
    } else if (msg.type === 'ride_action') {
      if (nowMs - (entity.lastActionAt ?? 0) < 400) return;
      entity.lastActionAt = nowMs;
      if (typeof msg.rideId === 'string' && (msg.action === 'launch' || msg.action === 'bell')) {
        this.processRideAction(guestId, msg.rideId, msg.action);
      }
    }
  }

  private handleHostMessage(msg: HostToClientMsg) {
    if (msg.type === 'welcome') {
      if (!msg.config || typeof msg.config !== 'object' || !Array.isArray(msg.members)) return;
      const wasConnected = this.status === 'connected';
      this.clearJoinTimer();
      this.clearJoinRetryTimer();
      this.clearRetryDelayTimer();
      this.localPlayerId = msg.playerId;
      this.roomCode = msg.roomCode;
      this.phase = msg.phase;
      this.config = { ...msg.config };
      this.guestMembers = msg.members;
      this.status = 'connected';
      this.connectStage = 'connected';
      this.guestAutoRejoinCount = 0;
      this.canRetry = false;
      this.errorMessage = '';
      this.statusHint = '';
      this.startKeepalive();
      if (this.hostConn) {
        this.probeIcePath(this.hostConn);
        this.sendToHost({ type: 'ping', t: this.platform.now() });
        this.openFastChannelToHost(this.connectEpoch);
      }
      this.emitRoom();
      if (!wasConnected) {
        this.callbacks.onNotice?.('已加入联机房间', `成功连入房间 ${this.roomCode}！`);
      }
    } else if (msg.type === 'pong') {
      if (typeof msg.t === 'number' && Number.isFinite(msg.t)) {
        const nextRtt = Math.max(1, Math.min(9999, Math.round(this.platform.now() - msg.t)));
        const changed = this.rttMs === null || Math.abs(this.rttMs - nextRtt) >= 8;
        this.rttMs = nextRtt;
        if (changed) this.emitRoom();
      }
    } else if (msg.type === 'room_sync') {
      if (!msg.config || typeof msg.config !== 'object' || !Array.isArray(msg.members)) return;
      this.phase = msg.phase;
      this.config = { ...msg.config };
      this.guestMembers = msg.members;
      this.redScore = Number.isFinite(msg.redScore) ? msg.redScore : this.redScore;
      this.blueScore = Number.isFinite(msg.blueScore) ? msg.blueScore : this.blueScore;
      this.timeRemainingSec = Number.isFinite(msg.timeRemainingSec) ? msg.timeRemainingSec : this.timeRemainingSec;
      this.emitRoom();
    } else if (msg.type === 'world_snapshot') {
      if (!Array.isArray(msg.entities)) return;
      // 客机侧安全边界：限制单帧实体数量与坐标有限性，防止恶意房主发超长数组或 NaN 污染场景
      const safeEntities: NetEntitySnapshot[] = [];
      const limit = Math.min(msg.entities.length, 24);
      for (let i = 0; i < limit; i++) {
        const ent = msg.entities[i];
        if (
          !ent ||
          typeof ent !== 'object' ||
          typeof ent.id !== 'string' ||
          !Number.isFinite(ent.x) ||
          !Number.isFinite(ent.y) ||
          !Number.isFinite(ent.z) ||
          !Number.isFinite(ent.yaw)
        ) {
          continue;
        }
        safeEntities.push(ent);
      }
      if (msg.worldRides && Number.isFinite(msg.worldRides.simTime)) {
        this.callbacks.onWorldRidesSync?.(msg.worldRides);
      }
      if (this.rideRegistry) {
        const present = new Set<string>();
        for (const ent of safeEntities) {
          present.add(ent.id);
          this.rideRegistry.forceSyncRider(ent.id, ent.rideId ?? null, ent.rideSeatIndex ?? -1);
        }
        // 直接遍历注册表内所有已占座玩家 ID，确保先到的 room_sync 删成员后依然能清掉离房幽灵占座
        for (const riderId of this.rideRegistry.getAllRiderIds()) {
          if (!present.has(riderId)) {
            this.rideRegistry.removeRider(riderId);
          }
        }
      }
      const prevSec = Math.ceil(this.timeRemainingSec);
      const prevScore = this.redScore * 1000 + this.blueScore;
      this.redScore = Number.isFinite(msg.redScore) ? msg.redScore : this.redScore;
      this.blueScore = Number.isFinite(msg.blueScore) ? msg.blueScore : this.blueScore;
      this.timeRemainingSec = Number.isFinite(msg.timeRemainingSec) ? msg.timeRemainingSec : this.timeRemainingSec;
      const me = safeEntities.find((e) => e.id === this.localPlayerId);
      if (me) {
        if (Number.isFinite(me.hp) && me.hp < this.localHp && this.localAlive) {
          this.callbacks.onLocalDamaged?.(this.localHp - me.hp, me.hp);
        }
        if (Number.isFinite(me.hp)) this.localHp = me.hp;
        this.localAlive = !!me.alive;
        if (me.passengerOf) {
          const drv = safeEntities.find((e) => e.id === me.passengerOf);
          this.localVehicleHp = drv?.vehicleHp ?? 0;
          this.localVehicleMaxHp = drv?.vehicleMaxHp ?? 0;
        } else {
          this.localVehicleHp = me.vehicleHp;
          this.localVehicleMaxHp = me.vehicleMaxHp;
        }
      }
      this.callbacks.onWorldSnapshot?.(safeEntities, this.localPlayerId);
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
      if (
        msg.shooterId !== this.localPlayerId &&
        Number.isFinite(msg.x) &&
        Number.isFinite(msg.y) &&
        Number.isFinite(msg.z) &&
        Number.isFinite(msg.yaw) &&
        Object.prototype.hasOwnProperty.call(WEAPON_MAP, msg.weaponId)
      ) {
        this.callbacks.onProjectileFx?.(msg.shooterId, msg.x, msg.y, msg.z, msg.yaw, msg.weaponId, Number.isFinite(msg.pitch) ? msg.pitch! : 0);
      }
    } else if (msg.type === 'respawn') {
      if (msg.targetId === this.localPlayerId && Number.isFinite(msg.x) && Number.isFinite(msg.z) && Number.isFinite(msg.yaw)) {
        this.localHp = 100;
        this.localAlive = true;
        this.callbacks.onLocalRespawn?.(msg.x, msg.z, msg.yaw);
      }
    } else if (msg.type === 'kill_feed') {
      if (typeof msg.text !== 'string') return;
      this.callbacks.onKillFeed?.({
        id: 500000 + this.msgSeq++,
        text: msg.text.slice(0, 120),
        team: VALID_TEAMS.has(msg.team) ? msg.team : 'none',
        timestamp: Date.now(),
      });
    } else if (msg.type === 'chat_broadcast') {
      if (typeof msg.text !== 'string' || typeof msg.senderName !== 'string') return;
      this.callbacks.onChatBubble?.({
        id: this.msgSeq++,
        senderId: String(msg.senderId ?? ''),
        senderName: msg.senderName.slice(0, 16),
        text: msg.text.slice(0, 48),
        team: VALID_TEAMS.has(msg.team) ? msg.team : 'none',
        timestamp: Date.now(),
      });
    } else if (msg.type === 'firework_cast_broadcast') {
      if (
        msg.casterId !== this.localPlayerId &&
        VALID_FIREWORK_TOOLS.has(msg.tool) &&
        Number.isFinite(msg.x) &&
        Number.isFinite(msg.y) &&
        Number.isFinite(msg.z) &&
        Number.isFinite(msg.dx) &&
        Number.isFinite(msg.dy) &&
        Number.isFinite(msg.dz)
      ) {
        this.callbacks.onFireworkCast?.(msg.casterId, msg.tool, msg.x, msg.y, msg.z, msg.dx, msg.dy, msg.dz, Number.isFinite(msg.seed) ? msg.seed : 0);
      }
    } else if (msg.type === 'island_theme_sync') {
      this.activeIslandTheme = msg.theme ?? null;
      this.callbacks.onIslandThemeSync?.(msg.theme ?? null, msg.actorName);
    } else if (msg.type === 'table_state_sync') {
      this.tableGame = msg.game ?? null;
      this.tableSeats = Array.isArray(msg.seats) ? msg.seats : [];
      this.tableRawState = msg.state ?? null;
      this.callbacks.onTableStateSync?.({
        game: this.tableGame,
        seats: this.tableSeats,
        state: msg.state,
        actorId: msg.actorId,
      });
    } else if (msg.type === 'match_end') {
      this.phase = 'ended';
      this.emitRoom();
      this.callbacks.onMatchEnd?.(msg.result);
    } else if (msg.type === 'host_migrate') {
      const payload = msg.payload;
      if (!payload || typeof payload.nextHostId !== 'string' || typeof payload.roomCode !== 'string') return;
      this.closedByHost = true;
      this.hostMigratedCount++;
      if (payload.nextHostId === this.localPlayerId) {
        this.promoteToMigratedHost(payload);
      } else {
        this.followMigratedHost(payload);
      }
    } else if (msg.type === 'room_closed') {
      this.closedByHost = true;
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
    let maxOriginGap = 4.5;
    if (shooter.passengerOf) {
      const drv = this.hostEntities.get(shooter.passengerOf);
      const drvSpeed = drv ? Math.hypot(drv.vx ?? 0, drv.vz ?? 0) : 0;
      maxOriginGap = Math.min(12, 4.5 + drvSpeed * 0.22);
    }
    const hasCloseOrigin =
      Number.isFinite(_x) &&
      Number.isFinite(_y) &&
      Number.isFinite(_z) &&
      Math.hypot(_x - shooter.x, _y - shooter.y, _z - shooter.z) <= maxOriginGap;
    const x = hasCloseOrigin ? _x : shooter.x;
    const y = hasCloseOrigin ? _y : shooter.y;
    const z = hasCloseOrigin ? _z : shooter.z;
    const safePitch = Number.isFinite(pitch) ? pitch : 0;

    if (!Object.prototype.hasOwnProperty.call(WEAPON_MAP, weaponId)) return;
    const safeWeaponId = weaponId;
    const weapon = WEAPON_MAP[safeWeaponId];
    // 仅容忍少量网络计时误差，禁止跨武器切枪绕过上一把重型武器的剩余冷却
    const now = this.platform.now();
    const minCdMs = Math.max(0, weapon.cooldownSec * 1000 - 25);
    if (
      !shooter.isBot &&
      ((shooter.lastFireAt > 0 && now - shooter.lastFireAt < minCdMs) ||
        (shooter.nextFireAllowedAt !== undefined && now < shooter.nextFireAllowedAt - 25))
    ) {
      return;
    }
    shooter.lastFireAt = now;
    shooter.nextFireAllowedAt = now + weapon.cooldownSec * 1000;

    // 广播视觉弹道给其他玩家
    this.broadcastToGuests({ type: 'projectile_fx', shooterId, x, y, z, yaw, pitch: safePitch, weaponId: safeWeaponId });
    if (shooterId !== this.localPlayerId) {
      this.callbacks.onProjectileFx?.(shooterId, x, y, z, yaw, safeWeaponId, safePitch);
    }

    const isFormalCombat = this.phase === 'playing' && this.config.mode !== 'coop_roam';
    // 自由同游 / 游乐场 / 大厅准备期间，若双方均手持武器则支持随时自由切磋对战（空手赏景玩家 100% 免伤且不可白嫖开火）！
    if (!isFormalCombat && (shooter.isBot || shooter.weaponId === null)) return;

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

  private getHostCombatContext(): HostCombatContext {
    return {
      phase: this.phase,
      config: this.config,
      hostEntities: this.hostEntities,
      hostProjectiles: this.hostProjectiles,
      collider: this.collider,
      applyHit: (shooter, target, weaponId, baseDamage) =>
        this.applyAuthoritativeHitToTarget(shooter, target, weaponId, baseDamage),
      fireFromBot: (shooterId, x, y, z, yaw, weaponId, pitch) =>
        this.processAuthoritativeFire(shooterId, x, y, z, yaw, weaponId, pitch),
    };
  }

  private collectHostBallisticTargets(
    shooterId: string,
    shooterTeam: TeamId,
    weapon: (typeof WEAPON_MAP)[WeaponId],
  ): BallisticTarget[] {
    return collectHostBallisticTargets(this.getHostCombatContext(), shooterId, shooterTeam, weapon);
  }

  private updateHostProjectiles(dt: number) {
    stepHostProjectiles(this.getHostCombatContext(), dt);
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
        target.vehicleForceExitUntil = target.vehicleDamagedAt + 1200;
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

      // 淘汰时同步弹出车内乘客并通知司机下车，清除自身乘客状态，避免幽灵座位或死态载具回写复活！
      if (getVehicleMaxPassengers(target.vehicle) > 0) {
        const autoPara = target.vehicle === 'heli' && target.y > 5.5;
        this.ejectPassengersOf(target.id, autoPara, '司机已被淘汰');
        target.vehicle = 'foot';
        target.vehicleHp = 0;
        target.vehicleMaxHp = 0;
        if (target.id === this.localPlayerId) {
          this.callbacks.onForceExitVehicle?.(false, '已被淘汰，退出载具');
        } else if (!target.isBot) {
          const conn = this.guestConns.get(target.id);
          if (conn?.open) {
            conn.send({
              type: 'force_exit_vehicle',
              targetId: target.id,
              autoParachute: false,
              reason: '已被淘汰，退出载具',
            } satisfies HostToClientMsg);
          }
        }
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
    stepHostBots(this.getHostCombatContext(), dt);
  }

  private finishMatch() {
    if (this.phase !== 'playing') return;
    this.phase = 'ended';
    this.hostProjectiles = [];
    this.matchEndAt = 0;

    const result = buildMatchResultSummary({
      mode: this.config.mode,
      redScore: this.redScore,
      blueScore: this.blueScore,
      entities: Array.from(this.hostEntities.values()),
      fallbackMvpName: this.localPlayerName,
    });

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
        if (hostEntity.alive && !hostEntity.passengerOf && !hostEntity.rideId) {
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
      this.lastJoinLocalState = { ...localState };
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

        const statePayload: Extract<ClientToHostMsg, { type: 'state' }> = {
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
        };
        // 优先走非可靠无序二进制高速通道，未就绪时无感回落到可靠 JSON 控制通道
        if (this.fastHostConn?.open && !this.isConnBackpressured(this.fastHostConn)) {
          this.fastHostConn.send(encodeClientStateBinary(statePayload));
        } else if (this.hostConn?.open && !this.isConnBackpressured(this.hostConn)) {
          this.sendToHost(statePayload);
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
    const snapshotMsg: Extract<HostToClientMsg, { type: 'world_snapshot' }> = {
      type: 'world_snapshot',
      entities,
      redScore: this.redScore,
      blueScore: this.blueScore,
      timeRemainingSec: this.timeRemainingSec,
      ...(worldRides ? { worldRides } : {}),
    };
    let binaryFrame: ArrayBuffer | null = null;
    for (const [guestId, conn] of this.guestConns.entries()) {
      // 优先走非可靠二进制高速通道，彻底消除丢包队头阻塞；未就绪时无缝回落可靠 JSON 通道
      const fastConn = this.guestFastConns.get(guestId);
      if (fastConn?.open && !this.isConnBackpressured(fastConn)) {
        if (!binaryFrame) binaryFrame = encodeWorldSnapshotBinary(snapshotMsg);
        fastConn.send(binaryFrame);
      } else if (conn.open && !this.isConnBackpressured(conn)) {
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
