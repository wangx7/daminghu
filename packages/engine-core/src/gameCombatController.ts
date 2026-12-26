import * as THREE from 'three';
import {
  FIREWORK_TOOLS,
  FIREWORK_TOOL_MAP,
  WEAPON_MAP,
  type AimTargetInfo,
  type EquippedFireworkId,
  type EquippedWeaponId,
  type WeaponId,
} from '@daminghu/shared';
import type { GuofengBgmEngine } from './bgmEngine';
import { computeBallisticAimDirection, selectBestAimTarget, type AimCandidate } from './combatBallistics';
import type { CombatSystem } from './combatSystem';
import type { GameInputController } from './gameInputController';
import { createFireworkToolMesh, type HandheldFireworksSystem } from './handheldFireworks';
import type { WorldCollider } from './legacy/collider.js';
import type { P2PRoomClient } from './p2pRoomClient';
import type { PlatformAdapter } from './platformAdapter';
import type { RemotePlayerManager } from './remotePlayerManager';

export interface GameCombatHost {
  readonly player: any;
  readonly camera: THREE.PerspectiveCamera;
  readonly collider: WorldCollider;
  readonly combat: CombatSystem;
  readonly handheldFireworks: HandheldFireworksSystem;
  readonly remotePlayers: RemotePlayerManager;
  readonly room: P2PRoomClient;
  readonly bgm: GuofengBgmEngine;
  readonly platform: PlatformAdapter;
  readonly inputController: GameInputController | null;
  readonly keys: Record<string, boolean>;
  readonly inputBlocked: boolean;
  readonly virtualFire: boolean;
  readonly localRideId: string | null;
  readonly elapsed: number;
  clearVirtualFire(): void;
  releasePointerLock(): void;
  unlockAudio(): void;
  addCameraShake(amount: number): void;
  emitHud(force?: boolean): void;
  onNotice?(title: string, body: string): void;
}

/**
 * 统一管理武器与随身烟花的切换、3D 准星射线锁敌、低抛弹道补偿开火与手持仙女棒/加特林连发。
 */
export class GameCombatController {
  public fireworkId: EquippedFireworkId = null;
  public fireworkCooldown = 0;
  public lastCombatWeaponId: WeaponId = 'spring_blaster';
  private sparklerBurnSec = 0;
  private fireworkCastSeq = 1;
  private fireworkTipAnchor: THREE.Object3D | null = null;
  private lastAimTargetId: string | null = null;
  private lastDriverFireTipAt = 0;

  private readonly tmpCamDir = new THREE.Vector3();
  private readonly tmpAimTarget = new THREE.Vector3();
  private readonly tmpAimDir = new THREE.Vector3();
  private readonly tmpMuzzle = new THREE.Vector3();
  private readonly tmpFwTip = new THREE.Vector3();

  syncArmedCameraState(host: Pick<GameCombatHost, 'combat' | 'player'>) {
    const isArmed = host.combat.weaponId !== null;
    const wasArmed = !!host.player.armed;
    host.player.armed = isArmed;
    // 刚拔枪（或从放烟花仰视切入对战）时自动将俯角/大仰角回正到平视水平线，方便即刻锁敌开火！
    if (isArmed && !wasArmed) {
      const pitch = host.player.camPitch ?? 0;
      if (pitch > 0.14 || pitch < -0.16) {
        host.player.camPitch = 0.04;
      }
    }
  }

  setWeapon(host: GameCombatHost, weaponId: EquippedWeaponId, silent = false) {
    if (weaponId !== null) {
      this.lastCombatWeaponId = weaponId;
    }
    host.combat.setWeapon(weaponId);
    if (weaponId !== null && this.fireworkId !== null) {
      this.setFireworkTool(host, null, true);
    }
    if (weaponId === null) {
      host.inputController?.clearMouseAutoFire();
      host.clearVirtualFire();
      this.lastAimTargetId = null;
      host.releasePointerLock();
    }
    this.syncArmedCameraState(host);
    if (!silent) {
      host.bgm.playUiClick();
    }
    host.emitHud(true);
  }

  equipPreferredWeapon(host: GameCombatHost): WeaponId {
    host.unlockAudio();
    if (this.fireworkId !== null) {
      this.setFireworkTool(host, null, true);
    }
    const target = host.combat.weaponId ?? this.lastCombatWeaponId ?? 'spring_blaster';
    this.setWeapon(host, target);
    return target;
  }

  cycleWeapon(host: GameCombatHost, unlockedList?: readonly WeaponId[]): WeaponId {
    host.unlockAudio();
    const pool: readonly WeaponId[] =
      unlockedList && unlockedList.length > 0
        ? unlockedList
        : (['spring_blaster', 'lotus_mortar', 'quehua_bow'] as const);
    if (host.combat.weaponId === null) {
      const preferred = pool.includes(this.lastCombatWeaponId) ? this.lastCombatWeaponId : pool[0];
      this.setWeapon(host, preferred);
      return preferred;
    }
    const curIdx = pool.indexOf(host.combat.weaponId);
    const next = pool[(curIdx + 1) % pool.length];
    this.setWeapon(host, next);
    return next;
  }

  setFireworkTool(host: GameCombatHost, toolId: EquippedFireworkId, silent = false) {
    const prevTool = this.fireworkId;
    if (toolId !== null) {
      if (host.combat.weaponId !== null) {
        host.combat.setWeapon(null);
        this.syncArmedCameraState(host);
        host.releasePointerLock();
      }
      // 初次拿出烟花时自动温和抬高仰角，方便直接欣赏升空与绽放夜空
      if (prevTool === null && (host.player.camPitch ?? 0.14) > -0.24) {
        host.player.camPitch = toolId === 'fountain' ? -0.14 : -0.36;
      }
    } else if (prevTool !== null && (host.player.camPitch ?? 0) < -0.25) {
      host.player.camPitch = 0.08;
    }
    this.fireworkId = toolId;
    host.player.fireworkId = toolId;
    this.fireworkCooldown = 0;
    if (toolId === null) {
      host.inputController?.clearMouseAutoFire();
      host.clearVirtualFire();
      host.player.fireworkFiring = false;
      this.sparklerBurnSec = 0;
    }

    // 替换角色右手挂点 3D 烟花模型并缓存枪口/尖端节点（避免每帧 getObjectByName 遍历）
    this.fireworkTipAnchor = null;
    const holder = host.player.fireworkHolder;
    if (holder) {
      while (holder.children.length > 0) {
        holder.remove(holder.children[0]);
      }
      if (toolId) {
        const mesh = createFireworkToolMesh(toolId);
        holder.add(mesh);
        this.fireworkTipAnchor =
          (mesh.userData.tipAnchor as THREE.Object3D | undefined) ?? mesh.getObjectByName('tipAnchor') ?? null;
      }
    }

    if (toolId === 'sparkler') {
      this.sparklerBurnSec = 18.0;
    }

    if (!silent) {
      host.bgm.playUiClick();
      if (toolId) {
        const cfg = FIREWORK_TOOL_MAP[toolId];
        host.onNotice?.(`${cfg.icon} 已手持「${cfg.name}」`, cfg.description);
      } else {
        host.onNotice?.('随身烟花', '已收起手持烟花');
      }
    }
    host.emitHud(true);
  }

  cycleFireworkTool(host: GameCombatHost, allowStow = false) {
    host.unlockAudio();
    const ids = FIREWORK_TOOLS.map((t) => t.id);
    if (!this.fireworkId) {
      this.setFireworkTool(host, ids[0]);
      return;
    }
    const idx = ids.indexOf(this.fireworkId);
    if (allowStow && idx === ids.length - 1) {
      this.setFireworkTool(host, null);
      return;
    }
    this.setFireworkTool(host, ids[(idx + 1) % ids.length]);
  }

  fireHandheldFirework(host: GameCombatHost) {
    if (!this.fireworkId) return;
    const cfg = FIREWORK_TOOL_MAP[this.fireworkId];
    if (this.fireworkCooldown > 0) return;
    host.unlockAudio();
    this.fireworkCooldown = cfg.cooldownSec;

    host.camera.getWorldDirection(this.tmpCamDir);
    let dx = this.tmpCamDir.x;
    let dy = this.tmpCamDir.y;
    let dz = this.tmpCamDir.z;
    if (this.fireworkId === 'gatling' || this.fireworkId === 'mortar') {
      dy = Math.max(0.2, dy + 0.12);
    }

    if (
      !host.player.inCar &&
      !host.player.inHeli &&
      !host.player.ridingBus &&
      !host.player.ridingCruise &&
      !host.localRideId
    ) {
      const aimYaw = Math.atan2(dx, dz);
      host.player.yaw = aimYaw;
      host.player.root.rotation.y = aimYaw;
      host.player.root.updateMatrixWorld(true);
    }

    let ox = host.player.pos.x;
    let oy = host.player.pos.y + 1.35;
    let oz = host.player.pos.z;
    const tipObj = this.fireworkTipAnchor;
    if (tipObj && host.player.fireworkHolder?.visible) {
      tipObj.getWorldPosition(this.tmpFwTip);
      ox = this.tmpFwTip.x;
      oy = this.tmpFwTip.y;
      oz = this.tmpFwTip.z;
    }

    if (this.fireworkId === 'fountain') {
      const fx = Math.sin(host.player.yaw);
      const fz = Math.cos(host.player.yaw);
      ox = host.player.pos.x + fx * 1.6;
      oy = host.player.pos.y;
      oz = host.player.pos.z + fz * 1.6;
      dx = 0;
      dy = 1;
      dz = 0;
    } else if (this.fireworkId === 'sparkler') {
      this.sparklerBurnSec = 18.0;
    }

    const seed = (this.fireworkCastSeq++ * 17 + ((host.elapsed * 100) | 0)) & 0xffff;
    host.handheldFireworks.cast(this.fireworkId, ox, oy, oz, dx, dy, dz, seed, true);
    if (host.room.active) {
      host.room.sendFireworkCast(this.fireworkId, ox, oy, oz, dx, dy, dz, seed);
    }
    if (this.fireworkId === 'gatling') {
      host.addCameraShake(0.032);
      host.platform.vibrate?.(6);
    } else if (this.fireworkId === 'mortar') {
      host.addCameraShake(0.09);
      host.platform.vibrate?.(14);
    }
  }

  resolveAimRaycast(host: GameCombatHost): { point: THREE.Vector3; target: AimTargetInfo | null } | null {
    if (host.combat.weaponId === null) return null;
    const weapon = WEAPON_MAP[host.combat.weaponId];
    host.camera.getWorldDirection(this.tmpCamDir);
    const camPos = host.camera.position;
    let aimDist = weapon.maxRange;
    const endX = camPos.x + this.tmpCamDir.x * aimDist;
    const endY = camPos.y + this.tmpCamDir.y * aimDist;
    const endZ = camPos.z + this.tmpCamDir.z * aimDist;

    const wallHit = host.collider.raycastSolid(camPos.x, camPos.y, camPos.z, endX, endY, endZ, 0.55);
    const minAimHitDist = camPos.distanceTo(host.player.pos) + 0.85;
    if (wallHit && wallHit.dist > minAimHitDist) {
      aimDist = Math.min(aimDist, wallHit.dist);
    }
    this.tmpAimTarget.copy(camPos).addScaledVector(this.tmpCamDir, aimDist);

    const candidates: AimCandidate[] = host.combat.getAimCandidates();
    if (host.room.active && (host.room.isCombatMatch || host.combat.weaponId !== null)) {
      const netCandidates = host.remotePlayers.getAimCandidates(
        host.room.localTeam,
        host.room.currentRoomMode,
        host.combat.weaponId !== null,
      );
      for (let i = 0; i < netCandidates.length; i++) {
        candidates.push(netCandidates[i]);
      }
    }

    const locked = selectBestAimTarget({
      rayOrigin: camPos,
      rayDir: this.tmpCamDir,
      maxRange: aimDist,
      candidates,
      mode: host.combat.mode,
      isMultiplayerCombat: host.room.isCombatMatch || (host.room.active && host.combat.weaponId !== null),
      isTouch: host.inputController?.getLastPointerType() === 'touch' || host.platform.isMobileViewport(),
      previousTargetId: this.lastAimTargetId,
      collider: host.collider,
    });
    this.lastAimTargetId = locked?.id ?? null;

    if (locked) {
      this.tmpAimTarget.set(locked.x, locked.y, locked.z);
      return {
        point: this.tmpAimTarget,
        target: {
          kind: locked.kind,
          name: locked.name,
          distance: Math.round(host.player.pos.distanceTo(this.tmpAimTarget)),
          hpRatio: locked.hpRatio,
        },
      };
    }
    return { point: this.tmpAimTarget, target: null };
  }

  fireWeapon(host: GameCombatHost) {
    if (host.combat.weaponId === null) return;
    if ((host.room.isCombatMatch || host.room.active) && !host.room.currentAlive) return;
    const isDriver =
      !host.room.currentPassengerOf && (host.player.inCar || host.player.inHeli || host.player.inBoat);
    if (host.room.isCombatMatch && isDriver) {
      const now = host.platform.now();
      if (now - this.lastDriverFireTipAt > 2500) {
        this.lastDriverFireTipAt = now;
        host.onNotice?.('载具分工', '对战中主驾需专心驾驶，副驾/乘客可 360° 自由开火！');
      }
      return;
    }
    if (host.combat.cooldown > 0) return;
    host.unlockAudio();

    const weapon = WEAPON_MAP[host.combat.weaponId];
    const aimResult = this.resolveAimRaycast(host);
    if (!aimResult) return;

    const provisional = computeBallisticAimDirection({
      origin: { x: host.player.pos.x, y: host.player.pos.y + 1.45, z: host.player.pos.z },
      target: this.tmpAimTarget,
      projectileSpeed: weapon.projectileSpeed,
      gravity: 0,
    });
    const provisionalYaw = Math.atan2(provisional.x, provisional.z);
    this.tmpMuzzle.set(
      host.player.pos.x + Math.sin(provisionalYaw) * 0.55,
      host.player.pos.y + 1.42,
      host.player.pos.z + Math.cos(provisionalYaw) * 0.55,
    );
    const launchDir = computeBallisticAimDirection({
      origin: this.tmpMuzzle,
      target: this.tmpAimTarget,
      projectileSpeed: weapon.projectileSpeed,
      gravity: weapon.gravity,
    });
    this.tmpAimDir.set(launchDir.x, launchDir.y, launchDir.z).normalize();
    const fireYaw = Math.atan2(this.tmpAimDir.x, this.tmpAimDir.z);
    const firePitch = Math.asin(THREE.MathUtils.clamp(this.tmpAimDir.y, -0.92, 0.92));

    if (
      !host.player.inCar &&
      !host.player.inHeli &&
      !host.player.ridingBus &&
      !host.player.ridingCruise &&
      !host.localRideId
    ) {
      host.player.yaw = fireYaw;
      host.player.root.rotation.y = fireYaw;
    }

    const fired = host.combat.firePlayer(host.player.pos, fireYaw, firePitch, this.tmpAimDir);
    if (fired) {
      host.addCameraShake(weapon.id === 'lotus_mortar' ? 0.14 : weapon.id === 'quehua_bow' ? 0.08 : 0.04);
      host.platform.vibrate?.(weapon.id === 'lotus_mortar' ? 16 : 8);
      if (host.room.active && host.combat.weaponId) {
        host.room.sendFire(
          host.player.pos.x,
          host.player.pos.y,
          host.player.pos.z,
          fireYaw,
          host.combat.weaponId,
          firePitch,
        );
      }
    }
  }

  updateFiring(host: GameCombatHost, dt: number) {
    if (this.fireworkCooldown > 0) this.fireworkCooldown = Math.max(0, this.fireworkCooldown - dt);
    const holdingFire =
      !host.inputBlocked &&
      (host.keys['KeyJ'] || Boolean(host.inputController?.isMouseAutoFire()) || host.virtualFire);
    host.player.fireworkFiring = !!(this.fireworkId !== null && holdingFire);
    if (holdingFire) {
      if (this.fireworkId !== null) {
        if (FIREWORK_TOOL_MAP[this.fireworkId].holdToFire) {
          this.fireHandheldFirework(host);
        }
      } else if (host.combat.weaponId !== null) {
        this.fireWeapon(host);
      }
    }

    if (this.fireworkId === 'sparkler' && this.sparklerBurnSec > 0) {
      this.sparklerBurnSec = Math.max(0, this.sparklerBurnSec - dt);
      const tipObj = this.fireworkTipAnchor;
      if (tipObj && host.player.fireworkHolder?.visible) {
        tipObj.getWorldPosition(this.tmpFwTip);
        host.handheldFireworks.emitSparklerTrail(this.tmpFwTip.x, this.tmpFwTip.y, this.tmpFwTip.z, dt, true);
      }
    }
  }
}
