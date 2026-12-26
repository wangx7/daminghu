import {
  FESTIVAL_LABELS,
  MOON_PHASE_LABELS,
  SEASON_LABELS,
  TIME_PERIOD_LABELS,
  WEATHER_LABELS,
  detectCurrentTimePeriod,
  formatDurationHM,
  type AimTargetInfo,
  type BoatStyle,
  type EmoteId,
  type EquippedFireworkId,
  type FestivalKey,
  type GraphicsQuality,
  type HudSnapshot,
  type LandVehicleStyle,
  type MoonPhaseKey,
  type SeasonKey,
  type SkinId,
  type TimePeriodKey,
  type VehicleMode,
  type WeaponId,
  type WeatherKey,
} from '@daminghu/shared';
import type { HuxinMagicArena } from './boardgames/huxinMagicArena';
import type { CombatSystem } from './combatSystem';
import type { DingdangAudioEngine } from './dingdangAudio';
import type { GuofengBgmEngine } from './bgmEngine';
import { LANDMARKS } from './legacy/map_data.js';
import { SEASON_PALETTES } from './legacy/world.js';
import type { P2PRoomClient } from './p2pRoomClient';
import type { RemotePlayerManager } from './remotePlayerManager';
import type { PublicRideRegistry } from './rides/rideRegistry';

export interface ResolvedActionInfo {
  nearPrompt: string;
  actionLabel: string;
  actionCanAct: boolean;
  actionCanSpectate?: boolean;
}

export interface HudSnapshotContext {
  seasonKey: SeasonKey;
  weatherKey: WeatherKey;
  festivalKey: FestivalKey;
  activeScenePresetId: string | null;
  liveEnvironment: boolean;
  manualMoonPhase: MoonPhaseKey | null;
  skinId: SkinId;
  quality: GraphicsQuality;
  lastCombatWeaponId: WeaponId;
  fireworkId: EquippedFireworkId;
  localRideId: string | null;
  localRideSeatIndex: number;
  visitedIdsCache: string[];
  player: any;
  sky: any;
  director: { active?: boolean };
  minghuShow: { active?: boolean };
  chaoranFireworks: { active: boolean };
  room: P2PRoomClient;
  remotePlayers: RemotePlayerManager;
  rideRegistry: PublicRideRegistry;
  combat: CombatSystem;
  bgm: GuofengBgmEngine;
  dingdangAudio: DingdangAudioEngine;
  huxinArena: HuxinMagicArena;
  getVehicleMode(): VehicleMode;
  canInteractWithHuxinArena(): boolean;
  canInteractWithFortuneNpc(): boolean;
  resolveAimTarget(): AimTargetInfo | null;
}

export function resolveHudActionInfo(ctx: HudSnapshotContext): ResolvedActionInfo {
  if (ctx.localRideId) {
    const ride = ctx.rideRegistry.get(ctx.localRideId);
    if (ride) {
      const occ = ctx.rideRegistry.getOccupantCount(ride.id);
      const seatLabel = ride.getSeatLabel?.(ctx.localRideSeatIndex);
      const detail = ride.getStatusDetail?.(ctx.localRideSeatIndex);
      const extras: string[] = [];
      if (detail) extras.push(detail);
      if (ride.supportsSeatSwitch) extras.push('Tab 换座');
      if (ride.supportsBell) extras.push('H 摇铃 · B 切车速');
      const extraStr = extras.length ? ` · ${extras.join(' · ')}` : '';
      return {
        nearPrompt: `正在乘坐「${ride.name}」${seatLabel ? `(${seatLabel})` : ''} [${occ}/${ride.seatCount}人]${extraStr} · 按 E 离开`,
        actionLabel: '下来',
        actionCanAct: true,
      };
    }
  }
  if (ctx.room.currentPassengerOf) {
    const isHeliHigh = ctx.room.currentPassengerVehicle === 'heli' && ctx.player.pos.y > 5.5;
    return {
      nearPrompt: isHeliHigh
        ? '正在搭乘直升机（可 360° 开火）· 按 E / G 或点「跳伞」高空空降！'
        : '正在同乘好友载具（可 360° 自由开火）· 按 E 或点「下车」离开',
      actionLabel: isHeliHigh ? '跳伞' : '下车',
      actionCanAct: true,
    };
  }
  if (ctx.player.sittingSeat) {
    const hint = ctx.player.getActionHint?.() || { type: 'seat_exit', canAct: true, label: '正在惬意赏景 · 按 E 或跳跃键起身' };
    return {
      nearPrompt: hint.label || '正在惬意赏景 · 按 E 或跳跃键起身',
      actionLabel: '起身',
      actionCanAct: true,
    };
  }
  if (ctx.room.active && !ctx.player.inCar && !ctx.player.inHeli && !ctx.player.inBoat) {
    const boardable = ctx.remotePlayers.findNearbyBoardableVehicle(
      ctx.player.pos.x,
      ctx.player.pos.y,
      ctx.player.pos.z,
      ctx.room.localTeam,
      ctx.room.currentRoomMode,
      ctx.room.inPlayingMatch,
    );
    if (boardable) {
      return {
        nearPrompt: boardable.promptLabel,
        actionLabel: boardable.actionLabel,
        actionCanAct: true,
      };
    }
  }
  if (ctx.canInteractWithHuxinArena()) {
    if (ctx.huxinArena.hasActiveTableGame) {
      return {
        nearPrompt: '🎲 桌上棋局进行中 · 按 E 入座同玩，或按 V 近景围观看棋聊天！',
        actionLabel: '入座同玩',
        actionCanAct: true,
        actionCanSpectate: true,
      };
    }
    return {
      nearPrompt: '🧊 按 E 键入座「湖心亭 · 星核魔方」（狮虎兽/象棋/五子棋/跳棋/斗地主/麻将/台球）',
      actionLabel: '入座魔方',
      actionCanAct: true,
    };
  }
  if (ctx.canInteractWithFortuneNpc()) {
    return {
      nearPrompt: '靠近青云道长 · 按 E 或点击此处对话问卦',
      actionLabel: '对话问卦',
      actionCanAct: true,
    };
  }
  if (!ctx.player.inCar && !ctx.player.inHeli && !ctx.player.parachuting) {
    const nearRide = ctx.rideRegistry.findNearestInteractable(
      ctx.player.pos.x,
      ctx.player.pos.y,
      ctx.player.pos.z,
    );
    if (nearRide && (!ctx.player.inBoat || nearRide.ride.kind === 'cruise')) {
      return {
        nearPrompt: nearRide.promptLabel,
        actionLabel: nearRide.actionLabel,
        actionCanAct: true,
      };
    }
  }
  const hint = ctx.player.getActionHint?.() || { type: null, canAct: false, label: '' };
  let actionLabel = '';
  if (hint.canAct) {
    switch (hint.type) {
      case 'bus':
        actionLabel = '下车';
        break;
      case 'cruise_enter':
        actionLabel = '登画舫';
        break;
      case 'cruise_exit':
        actionLabel = '下画舫';
        break;
      case 'ferris_enter':
        actionLabel = '坐摩天轮';
        break;
      case 'ferris_exit':
        actionLabel = '下摩天轮';
        break;
      case 'elevator_floor':
        actionLabel = hint.actionLabel || '乘电梯';
        break;
      case 'elevator_up':
        actionLabel = '登7楼';
        break;
      case 'elevator_down':
        actionLabel = '回1楼';
        break;
      case 'seat_enter':
        actionLabel = hint.seat?.type === 'lotus' ? '坐荷花' : '坐下';
        break;
      case 'seat_exit':
        actionLabel = '起身';
        break;
      case 'boat':
        actionLabel = ctx.player.inBoat ? '上岸' : '划船';
        break;
      default:
        actionLabel = '互动';
    }
  }
  return {
    nearPrompt: hint.label || '',
    actionLabel,
    actionCanAct: !!hint.canAct,
  };
}

/**
 * 构建 HUD 同步快照，并在静止无移动目标场景下前置标量脏检查，跳过小地图数组拼接与 Vue 推送。
 */
export function buildHudSnapshotIfChanged(
  ctx: HudSnapshotContext,
  lastHudKey: string,
  force: boolean,
): { hudKey: string; snapshot: HudSnapshot } | null {
  const seasonKey = ctx.seasonKey;
  const palette = SEASON_PALETTES[seasonKey];
  const rx = Math.round(ctx.player.pos.x);
  const ry = Math.round(ctx.player.pos.y);
  const rz = Math.round(ctx.player.pos.z);
  const yawQ = Math.round(ctx.player.yaw * 20);
  const speedKmh = Math.round((ctx.player.speed || 0) * 3.6);
  const altitude = Math.max(0, ry);
  const nitroQ = Math.round(ctx.player.nitro ?? 75);
  const carSpd = ctx.player.carSpeed ?? 0;
  const carGear: 'D' | 'R' | 'N' = carSpd > 0.35 ? 'D' : carSpd < -0.35 ? 'R' : 'N';
  const carDrifting = !!ctx.player.drifting;
  const carBoosting = !!(ctx.player.inCar && ((ctx.player.nitroTimer ?? 0) > 0 || (ctx.player.miniBoostTimer ?? 0) > 0));
  const heliPitchDeg = ctx.player.inHeli ? Math.round(((ctx.player.heliPitch ?? 0) * 180) / Math.PI) : 0;
  const heliRollDeg = ctx.player.inHeli ? Math.round(((ctx.player.heliRoll ?? 0) * 180) / Math.PI) : 0;
  const heliAgl = ctx.player.inHeli ? Math.max(0, Math.round(ctx.player.heliAgl ?? altitude)) : altitude;
  const heliHoverBrake = !!(ctx.player.inHeli && ctx.player.heliHoverBraking);
  const rawHeadingRad = ctx.player.firstPerson ? (ctx.player.camYaw ?? 0) + Math.PI : (ctx.player.yaw ?? 0);
  const headingDeg = ((Math.round(((-rawHeadingRad * 180) / Math.PI)) % 360) + 360) % 360;
  const vehicle = ctx.getVehicleMode();
  const activeRide = ctx.localRideId ? ctx.rideRegistry.get(ctx.localRideId) : undefined;
  const isPersonalBoat = !activeRide && vehicle === 'boat' && !ctx.room.currentPassengerOf;
  const activeRideOccupants = activeRide
    ? ctx.rideRegistry.getOccupantCount(activeRide.id)
    : isPersonalBoat
      ? 1 + (ctx.room.active ? ctx.remotePlayers.getPassengerCountFor(ctx.room.currentPlayerId) : 0)
      : 0;
  const activeRideCapacity = activeRide ? activeRide.seatCount : isPersonalBoat ? 4 : 0;
  const activeRideSeatLabel =
    activeRide && ctx.localRideSeatIndex >= 0 ? activeRide.getSeatLabel?.(ctx.localRideSeatIndex) ?? '' : '';
  const canLaunchCoaster =
    !!activeRide?.supportsLaunch &&
    (activeRide.canLaunchNow ? activeRide.canLaunchNow() : activeRide.id === 'coaster_nw');
  const boatStyle: BoatStyle = ctx.player.boatStyle === 'swan' ? 'swan' : 'rowboat';
  const landVehicleStyle: LandVehicleStyle = ctx.player.landVehicleStyle === 'moto' ? 'moto' : 'car';
  const statusText = ctx.room.currentPassengerOf
    ? '🤝 同乘好友载具中'
    : ctx.player.getStatusText?.() || '🐾 漫步中';
  const useRoomHp =
    ctx.room.isCombatMatch ||
    (ctx.room.active && (ctx.combat.weaponId !== null || ctx.room.currentHp < 100 || !ctx.room.currentAlive));
  const hp = useRoomHp ? Math.round(ctx.room.currentHp) : Math.round(ctx.combat.playerHp);
  const cdQ = Math.round(ctx.combat.getCooldownRatio() * 50);

  const combatTargets = ctx.combat.getMinimapTargets();
  const remoteDots = ctx.remotePlayers.getMinimapDots();
  const hasMovingTargets =
    combatTargets.length > 0 ||
    remoteDots.length > 0 ||
    ctx.combat.mode === 'practice_solo' ||
    ctx.combat.mode === 'practice_team' ||
    ctx.room.inPlayingMatch ||
    !!activeRide;

  const actionInfo = resolveHudActionInfo(ctx);
  const aimTarget = !ctx.director.active && ctx.combat.weaponId !== null ? ctx.resolveAimTarget() : null;

  const coasterFp = !!ctx.player.isCoasterFirstPerson?.();
  // 静止且无移动目标/对局计时时跳过小地图数组合并、快照构造与 Vue 推送（15Hz -> 0Hz）
  const hudKey = `${rx},${ry},${rz},${yawQ},${speedKmh},${nitroQ},${carGear},${carDrifting ? 1 : 0},${carBoosting ? 1 : 0},${heliPitchDeg},${heliRollDeg},${heliAgl},${heliHoverBrake ? 1 : 0},${headingDeg},${vehicle},${boatStyle},${landVehicleStyle},${ctx.localRideId ?? ''},${ctx.localRideSeatIndex},${activeRideOccupants},${canLaunchCoaster ? 1 : 0},${coasterFp ? 1 : 0},${ctx.player.firstPerson ? 1 : 0},${ctx.dingdangAudio.isVoiceEnabled() ? 1 : 0},${ctx.bgm.bgmEnabled ? 1 : 0},${ctx.bgm.sfxEnabled ? 1 : 0},${ctx.bgm.scene},${hp},${cdQ},${statusText},${actionInfo.nearPrompt},${actionInfo.actionCanAct ? 1 : 0},${actionInfo.actionCanSpectate ? 1 : 0},${aimTarget ? `${aimTarget.name}:${aimTarget.distance}:${Math.round((aimTarget.hpRatio ?? 0) * 20)}` : ''},${seasonKey},${ctx.sky.mode},${ctx.weatherKey},${ctx.festivalKey},${ctx.activeScenePresetId ?? ''},${ctx.liveEnvironment ? 1 : 0},${ctx.manualMoonPhase ?? 'auto'},${ctx.sky.chaoranLit ? 1 : 0},${ctx.minghuShow.active ? 1 : 0},${ctx.chaoranFireworks.active ? 1 : 0},${ctx.director.active ? 1 : 0},${ctx.combat.weaponId ?? ''},${ctx.fireworkId ?? ''},${ctx.player.sittingSeat ? 1 : 0},${ctx.player.activeEmote ?? ''},${ctx.skinId},${ctx.quality},${ctx.visitedIdsCache.length},${ctx.combat.scoreboard.birdsCaught},${ctx.combat.scoreboard.fishCaught},${ctx.combat.scoreboard.playerKills}`;
  if (!force && !hasMovingTargets && hudKey === lastHudKey) {
    return null;
  }

  const mergedTargets =
    combatTargets.length === 0
      ? remoteDots
      : remoteDots.length === 0
        ? combatTargets
        : [...combatTargets, ...remoteDots];

  return {
    hudKey,
    snapshot: {
      x: rx,
      y: ry,
      z: rz,
      yaw: ctx.player.yaw,
      speedKmh,
      altitude,
      nitroRatio: (ctx.player.nitro ?? 75) / 100,
      carGear,
      carDrifting,
      carBoosting,
      heliPitchDeg,
      heliRollDeg,
      heliAgl,
      heliHoverBrake,
      headingDeg,
      vehicle,
      boatStyle,
      landVehicleStyle,
      isPassenger: !!ctx.room.currentPassengerOf,
      passengerVehicle: ctx.room.currentPassengerVehicle,
      activeRideId: ctx.localRideId,
      activeRideName: activeRide?.name ?? '',
      activeRideSeatLabel,
      activeRideOccupants,
      activeRideCapacity,
      canSwitchRideSeat: !!activeRide?.supportsSeatSwitch,
      canToggleRideCamera: !!activeRide?.supportsFirstPerson,
      rideFirstPerson: coasterFp,
      firstPerson: !!ctx.player.firstPerson,
      canRingDingdangBell: !!activeRide?.supportsBell,
      canLaunchCoaster,
      dingdangVoiceEnabled: ctx.dingdangAudio.isVoiceEnabled(),
      vehicleHp: ctx.room.currentVehicleHp,
      vehicleMaxHp: ctx.room.currentVehicleMaxHp,
      statusText,
      nearPrompt: actionInfo.nearPrompt,
      actionLabel: actionInfo.actionLabel,
      actionCanAct: actionInfo.actionCanAct,
      actionCanSpectate: !!actionInfo.actionCanSpectate,
      hp,
      maxHp: ctx.combat.playerMaxHp,
      skinId: ctx.skinId,
      weaponId: ctx.combat.weaponId,
      lastWeaponId: ctx.lastCombatWeaponId,
      fireworkId: ctx.fireworkId,
      sittingAnywhere: !!ctx.player.sittingSeat,
      activeEmote: (ctx.player.activeEmote as EmoteId | null) ?? null,
      isNightView:
        ctx.sky.mode === 'evening' ||
        ctx.sky.mode === 'midnight' ||
        (ctx.sky.nightFactor ?? 0) > 0.45,
      weaponCooldownRatio: ctx.combat.getCooldownRatio(),
      aimTarget,
      season: seasonKey,
      seasonLabel: palette?.name || SEASON_LABELS[seasonKey],
      timePeriod: ctx.sky.mode as TimePeriodKey,
      timeLabel: ctx.sky.getModeName?.() || TIME_PERIOD_LABELS[detectCurrentTimePeriod()],
      weather: ctx.weatherKey,
      weatherLabel: WEATHER_LABELS[ctx.weatherKey],
      festival: ctx.festivalKey,
      festivalLabel: FESTIVAL_LABELS[ctx.festivalKey],
      scenePresetId: ctx.activeScenePresetId,
      liveEnvironment: ctx.liveEnvironment,
      manualMoonPhase: ctx.festivalKey === 'mid_autumn' ? 'full' : ctx.manualMoonPhase,
      moonPhaseKey:
        ctx.festivalKey === 'mid_autumn' ? 'full' : (ctx.manualMoonPhase ?? ctx.sky.astronomy?.moonPhaseKey),
      moonPhaseLabel:
        ctx.festivalKey === 'mid_autumn'
          ? '满月'
          : ctx.manualMoonPhase
            ? MOON_PHASE_LABELS[ctx.manualMoonPhase]
            : ctx.sky.astronomy?.moonPhaseLabel,
      solarTerm: ctx.sky.astronomy?.solarTerm,
      dayLengthLabel: ctx.sky.astronomy ? formatDurationHM(ctx.sky.astronomy.dayLengthHours) : undefined,
      chaoranLit: !!ctx.sky.chaoranLit,
      minghuShowActive: !!ctx.minghuShow.active,
      chaoranFireworksActive: ctx.chaoranFireworks.active,
      directorActive: !!ctx.director.active,
      bgmScene: ctx.bgm.scene,
      bgmEnabled: ctx.bgm.bgmEnabled,
      sfxEnabled: ctx.bgm.sfxEnabled,
      quality: ctx.quality,
      visitedIds: ctx.visitedIdsCache,
      totalLandmarks: LANDMARKS.length,
      scoreboard: { ...ctx.combat.scoreboard },
      targets: mergedTargets,
    },
  };
}
