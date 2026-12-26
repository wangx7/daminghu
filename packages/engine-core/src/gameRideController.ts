import type * as THREE from 'three';
import type { GuofengBgmEngine } from './bgmEngine';
import type { DingdangAudioEngine } from './dingdangAudio';
import type { P2PRoomClient } from './p2pRoomClient';
import { createEmptySeatPose, type PublicRideRegistry } from './rides/rideRegistry';

export interface GameRideHost {
  readonly player: any;
  readonly world: { primeAround(x: number, z: number, radius: number): void };
  readonly living: { findNearbyBus(x: number, z: number, maxDist: number): { rideId: string } | null };
  readonly camera: THREE.PerspectiveCamera;
  readonly sky: { nightFactor: number };
  readonly sound: { playChime(): void };
  readonly bgm: GuofengBgmEngine;
  readonly dingdangAudio: DingdangAudioEngine;
  readonly director: { stopTour(): void };
  readonly room: P2PRoomClient;
  readonly rideRegistry: PublicRideRegistry;
  readonly simTime: number;
  unlockAudio(): void;
  emitHud(force?: boolean): void;
  onNotice?(title: string, body: string): void;
}

/**
 * 统一管理 11 项公共多人游乐/交通设施（摩天轮/过山车/旋转木马/海盗船/秋千/滑梯/画舫/叮铛车）的上下车、换座与视角控制。
 */
export class GameRideController {
  public localRideId: string | null = null;
  public localRideSeatIndex = -1;
  public autoSlideCooldown = 0;
  public leavingRidePending = false;
  public readonly tmpRidePose = createEmptySeatPose();

  clearLocalRideSilent(host: Pick<GameRideHost, 'room' | 'rideRegistry' | 'player'>) {
    this.leavingRidePending = false;
    if (this.localRideId) {
      const localKey = host.room.active ? host.room.currentPlayerId : 'local_solo';
      host.rideRegistry.removeRider(localKey);
      this.localRideId = null;
      this.localRideSeatIndex = -1;
      host.player.clearActiveRide();
    }
  }

  applyLocalRideState(host: GameRideHost, rideId: string | null, seatIndex: number) {
    this.leavingRidePending = false;
    if (!rideId || seatIndex < 0) {
      const prevId = this.localRideId;
      const prevSeat = this.localRideSeatIndex;
      this.localRideId = null;
      this.localRideSeatIndex = -1;
      host.player.clearActiveRide();
      if (prevId) {
        const ride = host.rideRegistry.get(prevId);
        if (ride) {
          const exit = ride.getExitPos(Math.max(0, prevSeat), {
            x: host.player.pos.x,
            y: host.player.pos.y,
            z: host.player.pos.z,
          });
          host.player.pos.set(exit.x, exit.y, exit.z);
          if (typeof exit.yaw === 'number') {
            host.player.yaw = exit.yaw;
            if (host.player.firstPerson) {
              host.player.camYaw = exit.yaw + Math.PI;
            }
          }
          host.player.swimming = !!exit.swimming;
          host.player.velX = host.player.velY = host.player.velZ = 0;
        }
      }
      host.emitHud();
      return;
    }
    const ride = host.rideRegistry.get(rideId);
    if (!ride) return;
    const isNewRide = this.localRideId !== rideId;
    this.localRideId = rideId;
    this.localRideSeatIndex = seatIndex;
    host.player.setActiveRide(ride.id, ride.kind, ride.name, seatIndex);
    if (ride.getSeatPose(seatIndex, this.tmpRidePose)) {
      host.player.applyRidePose(
        this.tmpRidePose,
        ride.getSpeed?.() ?? 0,
        host.simTime,
        0.016,
        host.camera,
        host.sky.nightFactor,
      );
      host.world.primeAround(this.tmpRidePose.x, this.tmpRidePose.z, 2);
    }
    if (isNewRide) {
      if (ride.kind === 'ferris') {
        // 摩天轮默认斜向全景机位，避开塔架立柱俯瞰整片大明湖
        host.player.camYaw = 0.62;
      }
      if (ride.kind === 'slide') {
        host.dingdangAudio.playSlideWhoosh();
      } else if (ride.kind === 'bus') {
        host.dingdangAudio.playTramBell(0.85, true);
        host.dingdangAudio.triggerDingdangJingle(0.9);
      } else {
        host.bgm.playUiClick();
      }
      const seatName = ride.getSeatLabel?.(seatIndex);
      host.onNotice?.(
        `已乘坐 · ${ride.name}`,
        seatName ? `当前座位：${seatName}${ride.supportsSeatSwitch ? '（按 Tab 可换座）' : ''}` : '祝你游玩愉快！',
      );
    }
    host.emitHud();
  }

  boardPublicRide(host: GameRideHost, rideId: string, preferredSeat?: number) {
    host.unlockAudio();
    if (host.room.currentPassengerOf) host.room.requestLeaveVehicle(false);
    host.director.stopTour();
    if (host.room.active) {
      host.room.requestBoardRide(rideId, preferredSeat);
      return;
    }
    const res = host.rideRegistry.assignRider(
      'local_solo',
      rideId,
      host.player.pos.x,
      host.player.pos.y,
      host.player.pos.z,
      preferredSeat,
    );
    if (!res.ok) {
      host.onNotice?.('提示', res.reason);
      return;
    }
    this.applyLocalRideState(host, rideId, res.seatIndex);
  }

  switchRideSeat(host: GameRideHost) {
    host.unlockAudio();
    if (!this.localRideId) return;
    if (host.room.active) {
      host.room.requestSwitchRideSeat(this.localRideId);
      return;
    }
    const res = host.rideRegistry.switchSeat('local_solo');
    if (!res.ok) {
      host.onNotice?.('换座提示', res.reason);
      return;
    }
    this.localRideSeatIndex = res.seatIndex;
    host.player.activeRideSeatIndex = res.seatIndex;
    host.player.fpLookYaw = 0;
    host.player.fpLookPitch = 0;
    host.player._fpQuatInit = false;
    const ride = host.rideRegistry.get(res.rideId);
    const label = ride?.getSeatLabel?.(res.seatIndex) || `${res.seatIndex + 1}号座`;
    host.bgm.playUiClick();
    host.onNotice?.('已换座', `切换至「${label}」`);
    host.emitHud();
  }

  leavePublicRide(host: GameRideHost, celebrateSlide = false) {
    if (!this.localRideId) return;
    if (host.room.active && this.leavingRidePending) return;
    const prevRideId = this.localRideId;
    if (celebrateSlide) {
      host.sound.playChime();
      for (let k = 0; k < 14; k++) {
        host.player._spawnFx(
          host.player.pos.x,
          host.player.pos.y + 0.5,
          host.player.pos.z,
          k % 2 ? 0xffd166 : 0xff8fab,
          3.0,
          0.32,
        );
      }
    }
    if (prevRideId === 'slide_nw') {
      this.autoSlideCooldown = 1.6;
    }
    if (host.room.active) {
      this.leavingRidePending = true;
      host.room.requestLeaveRide();
      return;
    }
    host.rideRegistry.removeRider('local_solo');
    this.applyLocalRideState(host, null, -1);
    if (prevRideId === 'slide_nw' && celebrateSlide) {
      host.onNotice?.('彩虹滑滑梯', '稳稳滑落软垫，太好玩啦！');
    }
  }

  toggleRideCamera(host: GameRideHost) {
    if (!this.localRideId || host.player.activeRideKind !== 'coaster') return;
    const currentlyFp = !!host.player.isCoasterFirstPerson?.();
    const nextFp = !currentlyFp;
    host.player.rideFirstPerson = nextFp;
    // 仅覆盖本次过山车乘骑视角，保留玩家在「设置」中的全局 firstPerson 偏好
    host.player.coasterViewOverride = nextFp ? 'fp' : 'tp';
    host.player.fpLookYaw = 0;
    host.player.fpLookPitch = 0;
    host.player._fpQuatInit = false;
    host.bgm.playUiClick();
    host.onNotice?.(
      '过山车视角',
      nextFp ? '已切换至【刺激第一人称前排视角】（拖动鼠标可自由环顾！）' : '已切换至【360° 全景追尾视角】',
    );
    host.emitHud(true);
  }

  ringDingdangBell(host: GameRideHost) {
    host.unlockAudio();
    const targetRideId =
      this.localRideId && host.rideRegistry.get(this.localRideId)?.kind === 'bus'
        ? this.localRideId
        : host.living.findNearbyBus(host.player.pos.x, host.player.pos.z, 25)?.rideId;
    if (!targetRideId) return;
    if (host.room.active) {
      host.room.requestRideAction(targetRideId, 'bell');
    } else {
      host.rideRegistry.get(targetRideId)?.onRideAction?.('bell');
      host.dingdangAudio.playTramBell(0.95, true);
      host.dingdangAudio.triggerDingdangJingle(0.92);
    }
    host.onNotice?.('🔔 叮铛摇铃', '泉水叮铛，泉水叮铛响~');
  }

  launchRollerCoaster(host: GameRideHost) {
    host.unlockAudio();
    if (this.localRideId !== 'coaster_nw') return;
    if (host.room.active) {
      host.room.requestRideAction('coaster_nw', 'launch');
    } else {
      host.rideRegistry.get('coaster_nw')?.onRideAction?.('launch');
      host.dingdangAudio.playCoasterClack(true);
      host.onNotice?.('过山车发车！', '泉城飞龙全速出发，扶好坐稳！');
    }
  }

  toggleDingdangVoice(host: GameRideHost): boolean {
    host.unlockAudio();
    const enabled = host.dingdangAudio.toggleVoice();
    host.onNotice?.('泉水叮铛车播报', enabled ? '已开启「泉水叮铛，泉水叮铛响」近场唱词' : '已静音叮铛车唱词（保留铜铃）');
    host.emitHud();
    return enabled;
  }
}
