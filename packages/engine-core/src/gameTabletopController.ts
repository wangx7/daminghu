import type * as THREE from 'three';
import { BOARD_GAME_MAP, type BoardGameKind } from '@daminghu/shared';
import type { GuofengBgmEngine } from './bgmEngine';
import { HUXIN_ARENA_CENTER, type HuxinMagicArena } from './boardgames/huxinMagicArena';
import type { TabletopHudSnapshot } from './boardgames/tabletop3d/types';
import type { GameInputController } from './gameInputController';
import type { P2PRoomClient } from './p2pRoomClient';

export interface GameTabletopHost {
  readonly player: any;
  readonly world: { primeAround(x: number, z: number, radius: number): void };
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly director: { active?: boolean; stopTour(): void };
  readonly huxinArena: HuxinMagicArena;
  readonly inputController: GameInputController | null;
  readonly room: P2PRoomClient;
  readonly bgm: GuofengBgmEngine;
  readonly hasActiveWeapon: boolean;
  readonly hasActiveFirework: boolean;
  unlockAudio(): void;
  prepareForTeleport(): void;
  stowWeapon(): void;
  stowFirework(): void;
  emitHud(force?: boolean): void;
  onOpenMagicArena?(): void;
  onIslandThemeChanged?(theme: BoardGameKind | null): void;
  onNotice?(title: string, body: string): void;
}

/**
 * 统一管理湖心亭星核玉台 3D 棋牌的入座、围观、离座、魔方选局、流光变身与联机同步桥接。
 */
export class GameTabletopController {
  public arenaSweepCamTimer = 0;

  enterHuxinMagicArena(host: GameTabletopHost, autoTeleport = false) {
    if (host.room.isCombatMatch) {
      host.onNotice?.('对战公平', '联机对战进行中不可进入湖心亭棋牌！');
      return;
    }
    host.unlockAudio();
    host.prepareForTeleport();
    if (host.hasActiveWeapon) {
      host.stowWeapon();
    }
    if (host.hasActiveFirework) {
      host.stowFirework();
    }
    if (autoTeleport) {
      host.player._clearVehicles?.();
      host.player.swimming = false;
      host.world.primeAround(HUXIN_ARENA_CENTER.x, HUXIN_ARENA_CENTER.z, 2);
    }
    const seatIdx = 0;
    const seat = host.huxinArena.getSeatPose(seatIdx);
    host.player.velX = 0;
    host.player.velY = 0;
    host.player.velZ = 0;
    host.player.pos.set(seat.x, seat.y, seat.z);
    host.player.yaw = seat.yaw;
    host.player.camYaw = seat.yaw + Math.PI;
    host.player.camPitch = 0.16;
    host.player.sittingSeat = {
      id: `huxin_arena_seat_${seatIdx}`,
      type: 'rooftop',
      label: '湖心亭星核雅座',
      x: seat.x,
      y: seat.y,
      z: seat.z,
      yaw: seat.yaw,
    };
    host.player.sitGraceTimer = 0.4;
    if (host.player.root) host.player.root.visible = true;
    host.huxinArena.enterTableSession(host.camera.position);
    if (host.room.active) {
      host.room.claimTableSeat();
    } else {
      host.huxinArena.setMultiplayerContext(null);
    }
    if (host.player.tuanMesh) {
      host.player.tuanMesh.visible = !host.huxinArena.shouldHideLocalAvatarBody();
    }
    host.bgm.playUiClick();
    host.onOpenMagicArena?.();
    host.emitHud(true);
  }

  enterHuxinSpectator(host: GameTabletopHost) {
    if (!host.huxinArena.hasActiveTableGame) {
      this.enterHuxinMagicArena(host, false);
      return;
    }
    host.unlockAudio();
    host.director.stopTour();
    if (host.player.root) host.player.root.visible = true;
    if (host.player.tuanMesh) host.player.tuanMesh.visible = true;
    host.huxinArena.enterSpectatorSession(host.camera.position);
    host.bgm.playUiClick();
    host.onOpenMagicArena?.();
    host.emitHud(true);
  }

  leaveHuxinMagicArena(host: GameTabletopHost) {
    if (host.player.root) host.player.root.visible = true;
    if (host.player.tuanMesh) host.player.tuanMesh.visible = !host.player.firstPerson;
    host.huxinArena.cancelPointerCardDrag();
    host.renderer.domElement.style.cursor = '';
    host.inputController?.resetTabletopGesture();
    if (host.room.active) {
      host.room.leaveTableSeat();
    }
    host.huxinArena.leaveTableSession(host.room.active);
    if (host.player.sittingSeat?.id?.startsWith?.('huxin_arena_seat_')) {
      host.player.sittingSeat = null;
      host.player.velY = 3.2;
      host.player.onGround = false;
    }
    this.arenaSweepCamTimer = 0;
    if (host.camera && host.player.firstPerson && !host.director?.active) {
      host.player.updateCamera(host.camera, 0.016);
    }
    host.emitHud(true);
  }

  selectMagicCubeGame(host: GameTabletopHost, kind: BoardGameKind) {
    host.unlockAudio();
    host.bgm.playUiClick();
    host.huxinArena.selectCubeGame(kind);
  }

  launchMagicArenaGame(host: GameTabletopHost, kind: BoardGameKind) {
    host.unlockAudio();
    if (host.room.active && !host.room.isHostAuthority) {
      host.huxinArena.selectCubeGame(kind);
      host.room.requestTableLaunch(kind);
      return;
    }
    host.huxinArena.launchGameOnTable(kind);
    host.onIslandThemeChanged?.(kind);
    if (host.room.active) {
      host.room.requestTableLaunch(kind);
      host.room.requestIslandTheme(kind);
    }
    const meta = BOARD_GAME_MAP[kind];
    host.onNotice?.(`✨ 湖心岛流光变身 · ${meta.themeTitle}`, meta.themeSubtitle);
  }

  openMagicCubeSelector(host: GameTabletopHost) {
    host.unlockAudio();
    host.bgm.playUiClick();
    host.huxinArena.openCubeSelector();
    if (host.room.active && host.room.isHostAuthority) {
      host.room.pushHostTableState(null, null);
    }
  }

  useTabletopCameraControl(host: GameTabletopHost) {
    host.unlockAudio();
    host.bgm.playUiClick();
    host.huxinArena.useTabletopCameraControl();
  }

  toggleTabletopSettlement(host: GameTabletopHost) {
    host.unlockAudio();
    host.bgm.playUiClick();
    host.huxinArena.toggleSettlementPlaque();
  }

  performTabletopAction(host: GameTabletopHost, action: string, payload?: unknown) {
    host.unlockAudio();
    host.bgm.playUiClick();
    host.huxinArena.performGameAction(action, payload);
  }

  getTabletopHudSnapshot(host: Pick<GameTabletopHost, 'huxinArena'>): TabletopHudSnapshot {
    return host.huxinArena.getHudSnapshot();
  }

  triggerIslandMagicTransform(host: GameTabletopHost, theme: BoardGameKind | null) {
    host.unlockAudio();
    host.huxinArena.triggerTransform(theme, true);
    if (host.huxinArena.stage === 'idle') {
      this.arenaSweepCamTimer = 1.45;
    }
    host.onIslandThemeChanged?.(theme);
    if (host.room.active) {
      host.room.requestIslandTheme(theme);
    }
    if (theme) {
      const meta = BOARD_GAME_MAP[theme];
      host.onNotice?.(`✨ 湖心岛流光变身 · ${meta.themeTitle}`, meta.themeSubtitle);
    } else {
      host.onNotice?.('湖心岛', '星辉回扫，湖心岛恢复静谧湖心亭原景');
    }
  }

  getActiveIslandTheme(host: Pick<GameTabletopHost, 'huxinArena'>): BoardGameKind | null {
    return host.huxinArena.activeTheme;
  }
}
