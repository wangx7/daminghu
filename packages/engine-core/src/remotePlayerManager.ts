import * as THREE from 'three';
import {
  SKIN_MAP,
  WEAPON_MAP,
  type BoatStyle,
  type EmoteId,
  type EquippedFireworkId,
  type EquippedWeaponId,
  type MinimapTargetDot,
  type NetEntitySnapshot,
  type SkinId,
  type TeamId,
  type VehicleMode,
  type WeaponId,
} from '@daminghu/shared';
import {
  segmentCapsuleIntersectT,
  selectBestAimTarget,
  type AimCandidate,
  type BallisticTarget,
} from './combatBallistics';
import { buildWeaponMesh } from './combatSystem';
import { createFireworkToolMesh } from './handheldFireworks';
import type { WorldCollider } from './legacy/collider.js';
import { sampleTerrain } from './legacy/map_data.js';
import { createBrowserPlatformAdapter, type PlatformAdapter } from './platformAdapter';
import { createEmptySeatPose, type PublicRideRegistry } from './rides/rideRegistry';
import { buildSeasonalTuanMesh } from './skinRenderer';
import { disposeObject3D } from './threeDispose';

export interface LocalDriverPose {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vehicle: VehicleMode;
}

export interface BoardableVehicleHint {
  driverId: string;
  driverName: string;
  vehicle: VehicleMode;
  actionLabel: string;
  promptLabel: string;
}

export function computeVehicleSeatOffset(vehicle: VehicleMode, seatIndex: number): { lx: number; ly: number; lz: number } {
  if (vehicle === 'car') {
    return { lx: 0.72, ly: 0.75, lz: -0.05 };
  }
  if (vehicle === 'moto') {
    return { lx: 0, ly: 0.92, lz: -0.78 };
  }
  if (vehicle === 'heli') {
    if (seatIndex === 0) return { lx: -1.05, ly: 1.05, lz: 0.25 };
    if (seatIndex === 1) return { lx: 1.05, ly: 1.05, lz: 0.25 };
    return { lx: 0, ly: 1.05, lz: -1.15 };
  }
  if (vehicle === 'boat') {
    if (seatIndex === 0) return { lx: 0, ly: 0.48, lz: 1.25 };
    if (seatIndex === 1) return { lx: -0.72, ly: 0.48, lz: 0.15 };
    return { lx: 0.72, ly: 0.48, lz: 0.15 };
  }
  return { lx: 0, ly: 0, lz: 0 };
}

export function computeSeatWorldPos(
  driverX: number,
  driverY: number,
  driverZ: number,
  driverYaw: number,
  vehicle: VehicleMode,
  seatIndex: number,
): { x: number; y: number; z: number } {
  const { lx, ly, lz } = computeVehicleSeatOffset(vehicle, seatIndex);
  const sin = Math.sin(driverYaw);
  const cos = Math.cos(driverYaw);
  return {
    x: driverX + lx * cos + lz * sin,
    y: driverY + ly,
    z: driverZ - lx * sin + lz * cos,
  };
}

export interface MotionSample {
  t: number; // 本地接收时间戳 (ms)
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vy: number;
  vz: number;
}

export interface SampledMotionPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  teleported: boolean;
}

const TELEPORT_DIST_SQ = 900; // > 30m 视为传送/复活瞬移
const MAX_SAMPLE_BUFFER = 8;
const DEFAULT_MAX_EXTRAPOLATION_MS = 180;

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function cubicHermite(p0: number, v0: number, p1: number, v1: number, dtSec: number, u: number): number {
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  // 限制切线长度防止低帧率/突停时样条过冲
  const seg = p1 - p0;
  const maxSlope = Math.max(Math.abs(seg) * 1.8, 0.25);
  const m0 = Math.max(-maxSlope, Math.min(maxSlope, v0 * dtSec));
  const m1 = Math.max(-maxSlope, Math.min(maxSlope, v1 * dtSec));
  return h00 * p0 + h10 * m0 + h01 * p1 + h11 * m1;
}

/**
 * 自适应快照插值 + 速度惯性外推（Dead Reckoning）：
 * - renderTimeMs 落在历史快照区间内时使用 Cubic Hermite 样条插值，消除“走一下停一下”的卡顿感；
 * - 弱网偶发延迟超过最新快照时，利用速度向量做带阻尼衰减的短时外推（默认上限 180ms）。
 */
export function sampleMotionBuffer(
  samples: readonly MotionSample[],
  renderTimeMs: number,
  maxExtrapolationMs = DEFAULT_MAX_EXTRAPOLATION_MS,
): SampledMotionPose | null {
  const len = samples.length;
  if (len === 0) return null;
  if (len === 1) {
    const s = samples[0];
    return { x: s.x, y: s.y, z: s.z, yaw: s.yaw, teleported: false };
  }

  const first = samples[0];
  if (renderTimeMs <= first.t) {
    return { x: first.x, y: first.y, z: first.z, yaw: first.yaw, teleported: false };
  }

  const latest = samples[len - 1];
  if (renderTimeMs >= latest.t) {
    const rawExtraMs = Math.max(0, renderTimeMs - latest.t);
    const clampedMs = Math.min(maxExtrapolationMs, rawExtraMs);
    const extraSec = clampedMs / 1000;
    const maxSec = Math.max(0.001, maxExtrapolationMs / 1000);
    // 平滑减速外推积分：越接近外推上限越趋近匀速减缓，避免超调回弹
    const effectiveSec = extraSec * (1 - 0.35 * (extraSec / maxSec));
    return {
      x: latest.x + latest.vx * effectiveSec,
      y: latest.y + latest.vy * effectiveSec,
      z: latest.z + latest.vz * effectiveSec,
      yaw: latest.yaw,
      teleported: false,
    };
  }

  // 在缓冲中找到包裹 renderTimeMs 的相邻两帧 [s0, s1]
  for (let i = len - 2; i >= 0; i--) {
    const s0 = samples[i];
    const s1 = samples[i + 1];
    if (renderTimeMs >= s0.t && renderTimeMs <= s1.t) {
      const dx = s1.x - s0.x;
      const dy = s1.y - s0.y;
      const dz = s1.z - s0.z;
      if (dx * dx + dy * dy + dz * dz > TELEPORT_DIST_SQ) {
        return { x: s1.x, y: s1.y, z: s1.z, yaw: s1.yaw, teleported: true };
      }
      const spanMs = Math.max(1, s1.t - s0.t);
      const u = Math.max(0, Math.min(1, (renderTimeMs - s0.t) / spanMs));
      const dtSec = spanMs / 1000;
      return {
        x: cubicHermite(s0.x, s0.vx, s1.x, s1.vx, dtSec, u),
        y: cubicHermite(s0.y, s0.vy, s1.y, s1.vy, dtSec, u),
        z: cubicHermite(s0.z, s0.vz, s1.z, s1.vz, dtSec, u),
        yaw: lerpAngle(s0.yaw, s1.yaw, u),
        teleported: false,
      };
    }
  }

  return { x: latest.x, y: latest.y, z: latest.z, yaw: latest.yaw, teleported: false };
}

interface RemoteAvatar {
  id: string;
  root: THREE.Group;
  avatarHolder: THREE.Group;
  weaponHolder: THREE.Group;
  fireworkHolder: THREE.Group;
  carShell: THREE.Group;
  motoShell: THREE.Group;
  heliShell: THREE.Group;
  heliRotor: THREE.Group;
  boatShell: THREE.Group;
  swanBoatShell: THREE.Group;
  parachuteShell: THREE.Group;
  labelSprite: THREE.Sprite;
  labelCanvas: HTMLCanvasElement;
  labelCtx: CanvasRenderingContext2D | null;
  labelTex: THREE.CanvasTexture;

  skinId: SkinId;
  weaponId: EquippedWeaponId;
  fireworkId: EquippedFireworkId;
  sitting: boolean;
  emote: EmoteId | null;
  team: TeamId;
  name: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  vehicle: VehicleMode;
  boatStyle: BoatStyle;
  passengerOf: string | null;
  seatIndex: number;
  rideId: string | null;
  rideSeatIndex: number;
  vehicleHp: number;
  vehicleMaxHp: number;
  chatText: string;
  chatExpireAt: number;

  targetPos: THREE.Vector3;
  targetYaw: number;
  samples: MotionSample[];
  avgIntervalMs: number;
  jitterMs: number;
  interpDelayMs: number;
  labelDirty: boolean;
}

interface RemoteProjectile {
  shooterId: string;
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  gravity: number;
  life: number;
}

function buildMiniCarShell(primaryHex: number): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.72, 4.1),
    new THREE.MeshStandardMaterial({ color: primaryHex, roughness: 0.45 }),
  );
  body.position.y = 0.56;
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 0.48, 0.14),
    new THREE.MeshStandardMaterial({
      color: 0x90e0ef,
      transparent: true,
      opacity: 0.34,
      roughness: 0.14,
      metalness: 0.15,
      depthWrite: false,
    }),
  );
  glass.position.set(0, 1.08, 0.85);
  g.add(body, glass);

  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  for (const [wx, wz] of [
    [-1.12, 1.25],
    [1.12, 1.25],
    [-1.12, -1.25],
    [1.12, -1.25],
  ]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, 0.36, wz);
    g.add(w);
  }
  g.visible = false;
  return g;
}

function buildMiniMotoShell(primaryHex: number): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 0.56, 1.9),
    new THREE.MeshStandardMaterial({ color: primaryHex, roughness: 0.45 }),
  );
  body.position.set(0, 0.78, 0.04);
  const bar = new THREE.Mesh(
    new THREE.BoxGeometry(1.02, 0.1, 0.1),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 }),
  );
  bar.position.set(0, 1.32, 0.66);
  const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.26, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  for (const wz of [0.95, -0.92]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(0, 0.4, wz);
    g.add(w);
  }
  g.add(body, bar);
  g.visible = false;
  return g;
}

function buildMiniHeliShell(): { group: THREE.Group; rotor: THREE.Group } {
  const g = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.5 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 });

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.45, 3.2), redMat);
  cabin.position.y = 1.3;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 3.2), whiteMat);
  tail.position.set(0, 1.5, -2.8);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.1, 0.7), redMat);
  fin.position.set(0, 2.2, -4.1);
  g.add(cabin, tail, fin);

  const rotor = new THREE.Group();
  rotor.position.set(0, 2.75, 0);
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.08, 0.25), darkMat);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.08, 5.2), darkMat);
  rotor.add(b1, b2);
  g.add(rotor);

  g.visible = false;
  return { group: g, rotor };
}

function buildMiniBoatShell(): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.65, 4.8),
    new THREE.MeshStandardMaterial({ color: 0x4da89b, roughness: 0.7 }),
  );
  hull.position.y = 0.2;
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 0.16, 4.1),
    new THREE.MeshStandardMaterial({ color: 0xa86b38, roughness: 0.8 }),
  );
  deck.position.y = 0.52;
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.6 });
  const rimL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 4.6), trimMat);
  rimL.position.set(-1.14, 0.58, 0);
  const rimR = rimL.clone();
  rimR.position.x = 1.14;
  g.add(hull, deck, rimL, rimR);
  g.visible = false;
  return g;
}

function buildMiniSwanBoatShell(): THREE.Group {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfaf7f2, roughness: 0.5 });
  const pinkMat = new THREE.MeshStandardMaterial({ color: 0xff8fab, roughness: 0.55 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xffb703, roughness: 0.45 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.72, 4.7), whiteMat);
  hull.position.y = 0.26;
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.85, 0.55), whiteMat);
  neck.position.set(0, 1.38, 2.25);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.55, 0.85), whiteMat);
  head.position.set(0, 2.28, 2.45);
  const beak = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.45), goldMat);
  beak.position.set(0, 2.2, 2.98);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.18, 2.8), pinkMat);
  canopy.position.set(0, 2.55, -0.2);
  g.add(hull, neck, head, beak, canopy);
  g.visible = false;
  return g;
}

function buildMiniParachuteShell(): THREE.Group {
  const g = new THREE.Group();
  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.55, 2.1),
    new THREE.MeshStandardMaterial({ color: 0xff4d6d, roughness: 0.7 }),
  );
  canopy.position.y = 3.4;
  g.add(canopy);
  g.visible = false;
  return g;
}

export class RemotePlayerManager {
  private scene: THREE.Scene;
  private collider: WorldCollider | null;
  private platform: PlatformAdapter;
  private avatars = new Map<string, RemoteAvatar>();
  private projectiles: RemoteProjectile[] = [];
  private projGeoCache = new Map<string, THREE.BufferGeometry>();
  private projMatCache = new Map<string, THREE.MeshBasicMaterial>();
  private tmpRidePose = createEmptySeatPose();

  constructor(scene: THREE.Scene, collider?: WorldCollider | null, platform: PlatformAdapter = createBrowserPlatformAdapter()) {
    this.scene = scene;
    this.collider = collider ?? null;
    this.platform = platform;
  }

  private createAvatar(snap: NetEntitySnapshot): RemoteAvatar {
    const root = new THREE.Group();
    root.position.set(snap.x, snap.y, snap.z);
    root.rotation.y = snap.yaw;

    const avatarHolder = new THREE.Group();
    const safeSkinId: SkinId =
      typeof snap.skinId === 'string' && Object.prototype.hasOwnProperty.call(SKIN_MAP, snap.skinId)
        ? snap.skinId
        : 'summer_lotus';
    const skin = SKIN_MAP[safeSkinId];
    const tuanMesh = buildSeasonalTuanMesh(skin);
    tuanMesh.position.y = 0.12;
    avatarHolder.add(tuanMesh);
    root.add(avatarHolder);

    const weaponHolder = new THREE.Group();
    const safeWeaponId: EquippedWeaponId =
      typeof snap.weaponId === 'string' && Object.prototype.hasOwnProperty.call(WEAPON_MAP, snap.weaponId)
        ? snap.weaponId
        : null;
    if (safeWeaponId) {
      weaponHolder.add(buildWeaponMesh(WEAPON_MAP[safeWeaponId]));
    }
    root.add(weaponHolder);

    const fireworkHolder = new THREE.Group();
    fireworkHolder.position.set(0.74, 0.94, 0.36);
    if (snap.fireworkId) {
      fireworkHolder.add(createFireworkToolMesh(snap.fireworkId));
    }
    root.add(fireworkHolder);

    const carShell = buildMiniCarShell(skin.palette.carPrimary);
    const motoShell = buildMiniMotoShell(skin.palette.carPrimary);
    const heli = buildMiniHeliShell();
    const boatShell = buildMiniBoatShell();
    const swanBoatShell = buildMiniSwanBoatShell();
    const parachuteShell = buildMiniParachuteShell();
    root.add(carShell, motoShell, heli.group, boatShell, swanBoatShell, parachuteShell);

    const labelCanvas = this.platform.createCanvas(420, 128);
    const labelCtx = labelCanvas.getContext('2d');
    const labelTex = new THREE.CanvasTexture(labelCanvas);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    labelTex.needsUpdate = true;
    const spriteMat = new THREE.SpriteMaterial({
      map: labelTex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const labelSprite = new THREE.Sprite(spriteMat);
    labelSprite.scale.set(5.4, 1.65, 1);
    labelSprite.position.set(0, 3.65, 0);
    labelSprite.renderOrder = 20;
    root.add(labelSprite);

    this.scene.add(root);

    const now = this.platform.now();
    const avatar: RemoteAvatar = {
      id: snap.id,
      root,
      avatarHolder,
      weaponHolder,
      fireworkHolder,
      carShell,
      motoShell,
      heliShell: heli.group,
      heliRotor: heli.rotor,
      boatShell,
      swanBoatShell,
      parachuteShell,
      labelSprite,
      labelCanvas,
      labelCtx,
      labelTex,
      skinId: snap.skinId,
      weaponId: snap.weaponId,
      fireworkId: snap.fireworkId ?? null,
      sitting: !!snap.sitting,
      emote: snap.emote ?? null,
      team: snap.team,
      name: snap.name,
      hp: snap.hp,
      maxHp: snap.maxHp,
      alive: snap.alive,
      vehicle: snap.vehicle,
      boatStyle: snap.boatStyle ?? 'rowboat',
      passengerOf: snap.passengerOf,
      seatIndex: snap.seatIndex,
      rideId: snap.rideId ?? null,
      rideSeatIndex: snap.rideSeatIndex ?? -1,
      vehicleHp: snap.vehicleHp,
      vehicleMaxHp: snap.vehicleMaxHp,
      chatText: '',
      chatExpireAt: 0,
      targetPos: new THREE.Vector3(snap.x, snap.y, snap.z),
      targetYaw: snap.yaw,
      samples: [
        {
          t: now,
          x: snap.x,
          y: snap.y,
          z: snap.z,
          yaw: snap.yaw,
          vx: snap.vx ?? 0,
          vy: snap.vy ?? 0,
          vz: snap.vz ?? 0,
        },
      ],
      avgIntervalMs: 55,
      jitterMs: 12,
      interpDelayMs: 80,
      labelDirty: true,
    };
    this.redrawLabel(avatar);
    return avatar;
  }

  private redrawLabel(a: RemoteAvatar) {
    const ctx = a.labelCtx;
    if (!ctx) return;
    const w = a.labelCanvas.width;
    const h = a.labelCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const drawRoundRect = (x: number, y: number, rw: number, rh: number, r: number) => {
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, rw, rh, r);
        return;
      }
      const rr = Math.min(r, rw * 0.5, rh * 0.5);
      ctx.moveTo(x + rr, y);
      ctx.lineTo(x + rw - rr, y);
      ctx.quadraticCurveTo(x + rw, y, x + rw, y + rr);
      ctx.lineTo(x + rw, y + rh - rr);
      ctx.quadraticCurveTo(x + rw, y + rh, x + rw - rr, y + rh);
      ctx.lineTo(x + rr, y + rh);
      ctx.quadraticCurveTo(x, y + rh, x, y + rh - rr);
      ctx.lineTo(x, y + rr);
      ctx.quadraticCurveTo(x, y, x + rr, y);
      ctx.closePath();
    };

    // 头顶冒泡聊天气泡（在名牌上方，带朝下对话小三角）
    if (a.chatText) {
      ctx.font = 'bold 21px "PingFang SC", "Microsoft YaHei", sans-serif';
      const tw = Math.min(w - 20, Math.max(106, ctx.measureText(a.chatText).width + 32));
      const bx = (w - tw) / 2;
      ctx.fillStyle = 'rgba(255, 250, 238, 0.96)';
      ctx.strokeStyle = '#d4a24c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      drawRoundRect(bx, 6, tw, 40, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 250, 238, 0.96)';
      ctx.beginPath();
      ctx.moveTo(w / 2 - 7, 45);
      ctx.lineTo(w / 2 + 7, 45);
      ctx.lineTo(w / 2, 54);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#251a10';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(a.chatText, w / 2, 26, tw - 20);
    }

    // 阵营色名牌胶囊
    const badgeColor =
      a.team === 'red' ? 'rgba(220, 38, 38, 0.88)' : a.team === 'blue' ? 'rgba(37, 99, 235, 0.88)' : 'rgba(15, 23, 42, 0.82)';
    const borderColor = a.team === 'red' ? '#fca5a5' : a.team === 'blue' ? '#93c5fd' : '#e5c17b';
    const tag = a.team === 'red' ? '红 · ' : a.team === 'blue' ? '蓝 · ' : '';
    const displayName = `${tag}${a.name}`;

    ctx.font = 'bold 21px "PingFang SC", "Microsoft YaHei", sans-serif';
    const nw = Math.min(w - 28, Math.max(120, ctx.measureText(displayName).width + 28));
    const nx = (w - nw) / 2;
    ctx.fillStyle = badgeColor;
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    drawRoundRect(nx, 58, nw, 34, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(displayName, w / 2, 75, nw - 16);

    // 血条（与本地主角 / 对战 AI 保持一致的高对比三段色圆角血条）
    const barW = 148;
    const barH = 14;
    const barX = (w - barW) / 2;
    const barY = 99;
    const ratio = Math.max(0, Math.min(1, a.hp / Math.max(1, a.maxHp)));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    drawRoundRect(barX, barY, barW, barH, 6);
    ctx.fill();
    ctx.stroke();

    const innerW = (barW - 4) * ratio;
    if (innerW > 0.5) {
      ctx.fillStyle = ratio > 0.5 ? '#22c55e' : ratio > 0.25 ? '#f59e0b' : '#ef4444';
      ctx.beginPath();
      drawRoundRect(barX + 2, barY + 2, Math.max(4, innerW), barH - 4, 4);
      ctx.fill();
    }

    a.labelTex.needsUpdate = true;
    a.labelDirty = false;
  }

  syncEntities(entities: NetEntitySnapshot[], localPlayerId: string) {
    const now = this.platform.now();
    const activeIds = new Set<string>();
    for (const snap of entities) {
      if (snap.id === localPlayerId) continue;
      activeIds.add(snap.id);

      let a = this.avatars.get(snap.id);
      const isNew = !a;
      if (!a) {
        a = this.createAvatar(snap);
        this.avatars.set(snap.id, a);
      }

      const prevPassengerOf = a.passengerOf;
      const prevRideId = a.rideId;
      const prevAlive = a.alive;
      a.targetPos.set(snap.x, snap.y, snap.z);
      a.targetYaw = snap.yaw;

      if (!isNew) {
        // 乘客下车、离开公共设施或刚复活时，重置历史插值缓冲并瞬移到位，避免穿墙滑动或拉高 jitter
        const justExitedSeat =
          (prevPassengerOf !== null && snap.passengerOf === null) ||
          (prevRideId !== null && !(snap.rideId ?? null)) ||
          (!prevAlive && snap.alive);
        if (justExitedSeat) {
          a.samples = [
            {
              t: now,
              x: snap.x,
              y: snap.y,
              z: snap.z,
              yaw: snap.yaw,
              vx: snap.vx ?? 0,
              vy: snap.vy ?? 0,
              vz: snap.vz ?? 0,
            },
          ];
          a.root.position.set(snap.x, snap.y, snap.z);
          a.root.rotation.y = snap.yaw;
        } else {
        const prev = a.samples[a.samples.length - 1];
        const rawDtMs = prev ? now - prev.t : 55;
        // 同一毫秒内重复到达的包直接覆盖最新样本
        if (prev && rawDtMs <= 1) {
          prev.x = snap.x;
          prev.y = snap.y;
          prev.z = snap.z;
          prev.yaw = snap.yaw;
          if (typeof snap.vx === 'number') prev.vx = snap.vx;
          if (typeof snap.vy === 'number') prev.vy = snap.vy;
          if (typeof snap.vz === 'number') prev.vz = snap.vz;
        } else {
          const clampedDtMs = Math.max(16, Math.min(250, rawDtMs));
          const dev = Math.abs(clampedDtMs - a.avgIntervalMs);
          a.avgIntervalMs = a.avgIntervalMs * 0.85 + clampedDtMs * 0.15;
          a.jitterMs = a.jitterMs * 0.85 + dev * 0.15;

          const dx = prev ? snap.x - prev.x : 0;
          const dy = prev ? snap.y - prev.y : 0;
          const dz = prev ? snap.z - prev.z : 0;
          const distSq = dx * dx + dy * dy + dz * dz;

          if (distSq > TELEPORT_DIST_SQ) {
            // 传送/复活大跳变：重置历史缓冲，立即瞬移到位
            a.samples = [
              {
                t: now,
                x: snap.x,
                y: snap.y,
                z: snap.z,
                yaw: snap.yaw,
                vx: 0,
                vy: 0,
                vz: 0,
              },
            ];
            a.root.position.set(snap.x, snap.y, snap.z);
            a.root.rotation.y = snap.yaw;
          } else {
            const dtSec = Math.max(0.016, rawDtMs / 1000);
            const hasExplicitVel =
              typeof snap.vx === 'number' &&
              typeof snap.vy === 'number' &&
              typeof snap.vz === 'number' &&
              (snap.vx !== 0 || snap.vy !== 0 || snap.vz !== 0 || distSq < 0.0004);
            const vx = hasExplicitVel ? snap.vx! : dx / dtSec;
            const vy = hasExplicitVel ? snap.vy! : dy / dtSec;
            const vz = hasExplicitVel ? snap.vz! : dz / dtSec;

            a.samples.push({
              t: now,
              x: snap.x,
              y: snap.y,
              z: snap.z,
              yaw: snap.yaw,
              vx,
              vy,
              vz,
            });
            if (a.samples.length > MAX_SAMPLE_BUFFER) {
              a.samples.splice(0, a.samples.length - MAX_SAMPLE_BUFFER);
            }
          }
        }
        }
      }
      a.alive = snap.alive;
      a.root.visible = snap.alive;
      a.vehicle = snap.vehicle;
      a.boatStyle = snap.boatStyle ?? 'rowboat';
      a.passengerOf = snap.passengerOf;
      a.seatIndex = snap.seatIndex;
      a.rideId = snap.rideId ?? null;
      a.rideSeatIndex = snap.rideSeatIndex ?? -1;
      a.vehicleHp = snap.vehicleHp;
      a.vehicleMaxHp = snap.vehicleMaxHp;

      const nextSkinId: SkinId =
        typeof snap.skinId === 'string' && Object.prototype.hasOwnProperty.call(SKIN_MAP, snap.skinId)
          ? snap.skinId
          : 'summer_lotus';
      if (a.skinId !== nextSkinId) {
        a.skinId = nextSkinId;
        while (a.avatarHolder.children.length > 0) {
          const child = a.avatarHolder.children[0];
          a.avatarHolder.remove(child);
          disposeObject3D(child);
        }
        const skin = SKIN_MAP[nextSkinId];
        const tuanMesh = buildSeasonalTuanMesh(skin);
        tuanMesh.position.y = 0.12;
        a.avatarHolder.add(tuanMesh);
      }

      const nextWeaponId: EquippedWeaponId =
        typeof snap.weaponId === 'string' && Object.prototype.hasOwnProperty.call(WEAPON_MAP, snap.weaponId)
          ? snap.weaponId
          : null;
      if (a.weaponId !== nextWeaponId) {
        a.weaponId = nextWeaponId;
        while (a.weaponHolder.children.length > 0) {
          const child = a.weaponHolder.children[0];
          a.weaponHolder.remove(child);
          disposeObject3D(child);
        }
        if (nextWeaponId) {
          a.weaponHolder.add(buildWeaponMesh(WEAPON_MAP[nextWeaponId]));
        }
      }

      const nextFw = snap.fireworkId ?? null;
      if (a.fireworkId !== nextFw) {
        a.fireworkId = nextFw;
        while (a.fireworkHolder.children.length > 0) {
          const child = a.fireworkHolder.children[0];
          a.fireworkHolder.remove(child);
        }
        if (nextFw) {
          a.fireworkHolder.add(createFireworkToolMesh(nextFw));
        }
      }
      a.sitting = !!snap.sitting;
      a.emote = snap.emote ?? null;
      a.fireworkHolder.visible = !!a.fireworkId && snap.vehicle !== 'heli' && snap.vehicle !== 'car' && snap.vehicle !== 'moto';
      a.fireworkHolder.position.y = a.sitting ? 0.72 : snap.vehicle === 'boat' ? 1.15 : 0.94;

      if (a.hp !== snap.hp || a.name !== snap.name || a.team !== snap.team) {
        a.hp = snap.hp;
        a.maxHp = snap.maxHp;
        a.name = snap.name;
        a.team = snap.team;
        a.labelDirty = true;
      }

      a.carShell.visible = snap.vehicle === 'car';
      a.motoShell.visible = snap.vehicle === 'moto';
      a.heliShell.visible = snap.vehicle === 'heli';
      a.boatShell.visible = snap.vehicle === 'boat' && a.boatStyle !== 'swan';
      a.swanBoatShell.visible = snap.vehicle === 'boat' && a.boatStyle === 'swan';
      a.parachuteShell.visible = snap.vehicle === 'parachute';
      a.avatarHolder.position.y =
        snap.vehicle === 'heli'
          ? 1.0
          : snap.vehicle === 'moto'
            ? 0.88
            : snap.vehicle === 'car'
              ? 0.72
              : snap.vehicle === 'boat'
                ? 0.35
                : 0;
    }

    // 清理离开房间的玩家模型（同步置零离屏 Canvas 助 iOS 立即回收显存）
    for (const [id, avatar] of this.avatars.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(avatar.root);
        disposeObject3D(avatar.root, { disposeTextures: true });
        avatar.labelCanvas.width = 0;
        avatar.labelCanvas.height = 0;
        this.avatars.delete(id);
      }
    }
  }

  showChatBubble(senderId: string, text: string) {
    const a = this.avatars.get(senderId);
    if (!a) return;
    a.chatText = text;
    a.chatExpireAt = this.platform.now() + 5500;
    a.labelDirty = true;
  }

  spawnProjectileFx(x: number, y: number, z: number, yaw: number, weaponId: WeaponId, pitch = 0, shooterId = '') {
    // 限制同时在场视觉弹丸上限，防御异常高频广播
    if (this.projectiles.length >= 64) {
      const oldest = this.projectiles.shift();
      if (oldest) this.scene.remove(oldest.mesh);
    }
    const weapon = WEAPON_MAP[weaponId] || WEAPON_MAP.spring_blaster;
    let geo = this.projGeoCache.get(weapon.id);
    if (!geo) {
      geo = new THREE.SphereGeometry(weapon.id === 'lotus_mortar' ? 0.42 : 0.24, 8, 8);
      this.projGeoCache.set(weapon.id, geo);
    }
    let mat = this.projMatCache.get(weapon.id);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: weapon.accentColor });
      this.projMatCache.set(weapon.id, mat);
    }
    const mesh = new THREE.Mesh(geo, mat);
    const cosP = Math.cos(pitch);
    const fx = Math.sin(yaw) * cosP;
    const fy = Math.sin(pitch);
    const fz = Math.cos(yaw) * cosP;
    mesh.position.set(x + Math.sin(yaw) * 0.65, y + 1.42, z + Math.cos(yaw) * 0.65);
    this.scene.add(mesh);

    const vel = new THREE.Vector3(fx * weapon.projectileSpeed, fy * weapon.projectileSpeed, fz * weapon.projectileSpeed);
    this.projectiles.push({
      shooterId,
      mesh,
      vel,
      gravity: weapon.gravity,
      life: Math.min(3.2, weapon.maxRange / Math.max(10, weapon.projectileSpeed) + (weapon.gravity > 0 ? 0.6 : 0)),
    });
  }

  getPlayerPosition(playerId: string): { x: number; y: number; z: number } | null {
    const a = this.avatars.get(playerId);
    if (!a) return null;
    return { x: a.root.position.x, y: a.root.position.y, z: a.root.position.z };
  }

  getPassengerCountFor(driverId: string): number {
    if (!driverId) return 0;
    let count = 0;
    for (const a of this.avatars.values()) {
      if (a.passengerOf === driverId) count++;
    }
    return count;
  }

  /** 返回当前联机房内可被准星锁定或阻挡本地视觉子弹的远端敌对目标候选列表 */
  getAimCandidates(
    localTeam: TeamId,
    roomMode: 'coop_roam' | 'ffa' | 'team',
    allowArmedSpar = true,
  ): AimCandidate[] {
    const out: AimCandidate[] = [];
    for (const a of this.avatars.values()) {
      if (!a.alive) continue;
      if (roomMode === 'team' && localTeam !== 'none' && a.team === localTeam) continue;
      if (roomMode === 'coop_roam' && (!allowArmedSpar || a.weaponId === null)) continue;
      const isHeli = a.vehicle === 'heli';
      out.push({
        id: `remote:${a.id}`,
        x: a.root.position.x,
        y: a.root.position.y + 1.25,
        z: a.root.position.z,
        kind: 'enemy',
        name: a.name,
        hpRatio: a.maxHp > 0 ? a.hp / a.maxHp : undefined,
        directRadius: isHeli ? 2.4 : 1.35,
        assistBaseRadius: isHeli ? 3.8 : 2.15,
        assistMaxRadius: 4.6,
      });
    }
    return out;
  }

  /** 返回供本地子弹视觉碰撞使用的远端对手全身胶囊碰撞列表，杜绝子弹视觉穿过对手身体 */
  getBallisticTargets(
    localTeam: TeamId,
    roomMode: 'coop_roam' | 'ffa' | 'team',
    allowArmedSpar = true,
  ): BallisticTarget[] {
    const out: BallisticTarget[] = [];
    for (const a of this.avatars.values()) {
      if (!a.alive) continue;
      if (roomMode === 'team' && localTeam !== 'none' && a.team === localTeam) continue;
      if (roomMode === 'coop_roam' && (!allowArmedSpar || a.weaponId === null)) continue;
      const isHeli = a.vehicle === 'heli';
      const isVehicle = a.vehicle === 'car' || a.vehicle === 'moto' || a.vehicle === 'boat';
      const bx = a.root.position.x;
      const by = a.root.position.y;
      const bz = a.root.position.z;
      out.push({
        id: a.id,
        x: bx,
        y: by + 1.25,
        z: bz,
        capsuleBottomY: by + 0.35,
        capsuleTopY: by + (isHeli ? 2.8 : 2.25),
        hitRadius: isHeli ? 3.6 : isVehicle ? 2.0 : 1.35,
        splashX: bx,
        splashY: by,
        splashZ: bz,
      });
    }
    return out;
  }

  /** 联机准星中心射线目标吸附（跳过队友与死亡目标） */
  findAimTarget(
    rayOrigin: THREE.Vector3,
    rayDir: THREE.Vector3,
    maxRange: number,
    localTeam: TeamId,
    roomMode: 'coop_roam' | 'ffa' | 'team',
  ): { point: THREE.Vector3; kind: 'enemy'; name: string; distance: number; hpRatio?: number } | null {
    const best = selectBestAimTarget({
      rayOrigin,
      rayDir,
      maxRange,
      candidates: this.getAimCandidates(localTeam, roomMode),
      mode: 'roam',
      isMultiplayerCombat: roomMode !== 'coop_roam',
    });
    if (!best) return null;
    return {
      point: new THREE.Vector3(best.x, best.y, best.z),
      kind: 'enemy',
      name: best.name,
      distance: best.distance,
      hpRatio: best.hpRatio,
    };
  }

  findAimTargetPoint(
    rayOrigin: THREE.Vector3,
    rayDir: THREE.Vector3,
    maxRange: number,
    localTeam: TeamId,
    roomMode: 'coop_roam' | 'ffa' | 'team',
  ): THREE.Vector3 | null {
    return this.findAimTarget(rayOrigin, rayDir, maxRange, localTeam, roomMode)?.point ?? null;
  }

  getDriverSeatWorldPos(driverId: string, seatIndex: number): { x: number; y: number; z: number; yaw: number; vehicle: VehicleMode } | null {
    const drv = this.avatars.get(driverId);
    if (!drv || !drv.alive) return null;
    const pos = computeSeatWorldPos(
      drv.root.position.x,
      drv.root.position.y,
      drv.root.position.z,
      drv.root.rotation.y,
      drv.vehicle,
      seatIndex,
    );
    return { ...pos, yaw: drv.root.rotation.y, vehicle: drv.vehicle };
  }

  // 检测 9.5m 内可搭乘的好友/队友载具（跑车 / 直升机 / 小木船）
  findNearbyBoardableVehicle(
    px: number,
    py: number,
    pz: number,
    localTeam: TeamId,
    roomMode: 'coop_roam' | 'ffa' | 'team',
    isPlaying: boolean,
  ): BoardableVehicleHint | null {
    let best: BoardableVehicleHint | null = null;
    let bestD = 9.5;
    for (const a of this.avatars.values()) {
      if (!a.alive) continue;
      if (a.vehicle !== 'car' && a.vehicle !== 'moto' && a.vehicle !== 'heli' && a.vehicle !== 'boat') continue;
      if (isPlaying) {
        if (roomMode === 'ffa') continue;
        if (roomMode === 'team' && a.team !== localTeam) continue;
      }
      if (Math.abs(py - a.root.position.y) > 5.0) continue;
      const d = Math.hypot(px - a.root.position.x, pz - a.root.position.z);
      if (d < bestD) {
        bestD = d;
        const actionLabel =
          a.vehicle === 'car'
            ? '上副驾'
            : a.vehicle === 'moto'
              ? '搭后座'
              : a.vehicle === 'heli'
                ? '登飞机'
                : '同乘船';
        const vName =
          a.vehicle === 'car'
            ? '敞篷跑车'
            : a.vehicle === 'moto'
              ? '体素摩托'
              : a.vehicle === 'heli'
                ? '直升机'
                : a.boatStyle === 'swan'
                  ? '四人天鹅脚踏船'
                  : '四人游湖船';
        best = {
          driverId: a.id,
          driverName: a.name,
          vehicle: a.vehicle,
          actionLabel,
          promptLabel: `按 E 或点「${actionLabel}」搭乘 ${a.name} 的${vName}（同乘可自由赏景/开火）`,
        };
      }
    }
    return best;
  }

  // 防止本地玩家与联机好友/远端 AI 角色互相穿模（自动适配对方步行/跑车/游船包络，并忽略同车司机与本车乘客）
  resolvePlayerPushOut(
    px: number,
    py: number,
    pz: number,
    minDist = 1.95,
    ignoreDriverId: string | null = null,
    localPlayerId = '',
  ): { dx: number; dz: number } {
    let pushX = 0;
    let pushZ = 0;
    for (const a of this.avatars.values()) {
      if (!a.alive) continue;
      if (a.rideId) continue;
      if (ignoreDriverId && a.id === ignoreDriverId) continue;
      if (localPlayerId && a.passengerOf === localPlayerId) continue;
      if (a.passengerOf && ignoreDriverId && a.passengerOf === ignoreDriverId) continue;
      if (Math.abs(py - a.root.position.y) > 2.45) continue;
      const remoteHasWideHull = a.vehicle === 'car' || a.vehicle === 'boat';
      const reqDist = remoteHasWideHull ? Math.max(minDist, 2.85) : minDist;
      const dx = px + pushX - a.root.position.x;
      const dz = pz + pushZ - a.root.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.001 && dist < reqDist) {
        const overlap = reqDist - dist;
        pushX += (dx / dist) * overlap;
        pushZ += (dz / dist) * overlap;
      } else if (dist <= 0.001) {
        pushX += reqDist * 0.55;
      }
    }
    return { dx: pushX, dz: pushZ };
  }

  // 检测世界坐标点 (wx, wy, wz) 是否撞到远端玩家或其驾驶的跑车/游船（支持有向车身 OBB 精准判定）
  hitsRemotePoint(
    wx: number,
    wy: number,
    wz: number,
    ignoreDriverId: string | null = null,
    localPlayerId = '',
  ): boolean {
    for (const a of this.avatars.values()) {
      if (!a.alive || a.rideId) continue;
      if (ignoreDriverId && a.id === ignoreDriverId) continue;
      if (localPlayerId && a.passengerOf === localPlayerId) continue;
      if (a.passengerOf && ignoreDriverId && a.passengerOf === ignoreDriverId) continue;
      const ay = a.root.position.y;
      if (wy < ay - 0.35 || wy > ay + 2.15) continue;
      const dx = wx - a.root.position.x;
      const dz = wz - a.root.position.z;
      if (a.vehicle === 'car' || a.vehicle === 'boat') {
        const yaw = a.root.rotation.y;
        const cos = Math.cos(yaw);
        const sin = Math.sin(yaw);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) <= 1.38 && Math.abs(lz) <= 2.38) return true;
      } else if (a.vehicle === 'moto') {
        const yaw = a.root.rotation.y;
        const cos = Math.cos(yaw);
        const sin = Math.sin(yaw);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) <= 0.72 && Math.abs(lz) <= 1.38) return true;
      } else {
        if (dx * dx + dz * dz <= 0.62 * 0.62) return true;
      }
    }
    return false;
  }

  getMinimapDots(): MinimapTargetDot[] {
    const dots: MinimapTargetDot[] = [];
    for (const a of this.avatars.values()) {
      dots.push({
        x: a.root.position.x,
        z: a.root.position.z,
        team: a.team,
        alive: a.alive,
      });
    }
    return dots;
  }

  update(
    dt: number,
    elapsed: number,
    localDriver?: LocalDriverPose | null,
    rideRegistry?: PublicRideRegistry | null,
  ) {
    const now = this.platform.now();
    // 帧率无关指数平滑系数（30/60/120Hz 表现一致）
    const posBlend = 1 - Math.exp(-22 * dt);
    const yawBlend = 1 - Math.exp(-18 * dt);
    const delayBlend = 1 - Math.exp(-4 * dt);

    // 第一遍：使用自适应快照插值 + 速度外推更新所有独立移动的远端角色/司机
    for (const a of this.avatars.values()) {
      const snappedRide =
        a.rideId && a.rideSeatIndex >= 0 && rideRegistry ? rideRegistry.get(a.rideId) : undefined;
      const useDeterministicRideSnap = !!(snappedRide && snappedRide.deterministicRemoteSnap !== false);

      if (!a.passengerOf && !useDeterministicRideSnap) {
        a.root.rotation.x = 0;
        a.root.rotation.z = 0;
        if (a.sitting) {
          a.avatarHolder.scale.set(1.06, 0.88, 1.06);
          a.avatarHolder.rotation.set(0, 0, 0);
        } else if (a.emote === 'wave') {
          const et = now * 0.001;
          a.avatarHolder.scale.set(1, 1, 1);
          a.avatarHolder.rotation.set(0, Math.sin(et * 5.2) * 0.32, Math.sin(et * 10.5) * 0.24);
        } else if (a.emote === 'cheer') {
          const et = now * 0.001;
          const jump = Math.abs(Math.sin(et * 8.2));
          a.avatarHolder.scale.set(1 - jump * 0.08, 1 + jump * 0.14, 1 - jump * 0.08);
          a.avatarHolder.rotation.set(0, et * 5.4, Math.sin(et * 12) * 0.14);
        } else if (a.emote === 'clap') {
          const et = now * 0.001;
          const beat = Math.abs(Math.sin(et * 11));
          a.avatarHolder.scale.set(1 + beat * 0.08, 1 - beat * 0.06, 1 + beat * 0.08);
          a.avatarHolder.rotation.set(-0.1 - beat * 0.14, 0, Math.sin(et * 5.5) * 0.1);
        } else if (a.emote === 'meditate') {
          const et = now * 0.001;
          a.avatarHolder.scale.set(1.06, 0.88, 1.06);
          a.avatarHolder.rotation.set(-0.06, Math.sin(et * 0.9) * 0.16, 0);
        } else {
          a.avatarHolder.scale.set(1, 1, 1);
          a.avatarHolder.rotation.set(0, 0, 0);
        }

        const targetDelay = Math.max(65, Math.min(190, a.avgIntervalMs * 1.15 + a.jitterMs * 1.5));
        a.interpDelayMs += (targetDelay - a.interpDelayMs) * delayBlend;

        const pose = sampleMotionBuffer(a.samples, now - a.interpDelayMs);
        if (pose) {
          const ddx = pose.x - a.root.position.x;
          const ddy = pose.y - a.root.position.y;
          const ddz = pose.z - a.root.position.z;
          if (pose.teleported || ddx * ddx + ddy * ddy + ddz * ddz > TELEPORT_DIST_SQ) {
            a.root.position.set(pose.x, pose.y, pose.z);
            a.root.rotation.y = pose.yaw;
          } else {
            a.root.position.x += ddx * posBlend;
            a.root.position.y += ddy * posBlend;
            a.root.position.z += ddz * posBlend;
            a.root.rotation.y = lerpAngle(a.root.rotation.y, pose.yaw, yawBlend);
          }
        }
      }

      if (a.vehicle === 'heli') {
        a.heliRotor.rotation.y = elapsed * 32;
      }

      if (a.chatText && now >= a.chatExpireAt) {
        a.chatText = '';
        a.labelDirty = true;
      }
      if (a.labelDirty) {
        this.redrawLabel(a);
      }
    }

    // 第二遍：将同乘载具或公共设施的远端角色严格贴合到当前帧座椅坐标与姿态，彻底消除延迟甩尾
    for (const a of this.avatars.values()) {
      if (a.rideId && a.rideSeatIndex >= 0 && rideRegistry) {
        const ride = rideRegistry.get(a.rideId);
        if (ride && ride.deterministicRemoteSnap !== false && ride.getSeatPose(a.rideSeatIndex, this.tmpRidePose)) {
          a.root.position.set(this.tmpRidePose.x, this.tmpRidePose.y, this.tmpRidePose.z);
          a.root.rotation.order = 'YXZ';
          a.root.rotation.set(this.tmpRidePose.pitch, this.tmpRidePose.yaw, this.tmpRidePose.roll);
          if (this.tmpRidePose.sitting) {
            a.avatarHolder.scale.set(1.06, 0.88, 1.06);
          } else {
            a.avatarHolder.scale.set(1, 1, 1);
          }
          continue;
        }
      }
      if (!a.passengerOf || a.seatIndex < 0) continue;
      a.root.rotation.x = 0;
      a.root.rotation.z = 0;
      a.avatarHolder.scale.set(1, 1, 1);
      if (localDriver && localDriver.id && a.passengerOf === localDriver.id) {
        const seat = computeSeatWorldPos(
          localDriver.x,
          localDriver.y,
          localDriver.z,
          localDriver.yaw,
          localDriver.vehicle,
          a.seatIndex,
        );
        a.root.position.set(seat.x, seat.y, seat.z);
        a.root.rotation.y = lerpAngle(a.root.rotation.y, a.targetYaw, yawBlend);
        continue;
      }
      const drv = this.avatars.get(a.passengerOf);
      if (drv && drv.alive) {
        const seat = computeSeatWorldPos(
          drv.root.position.x,
          drv.root.position.y,
          drv.root.position.z,
          drv.root.rotation.y,
          drv.vehicle,
          a.seatIndex,
        );
        a.root.position.set(seat.x, seat.y, seat.z);
        a.root.rotation.y = lerpAngle(a.root.rotation.y, a.targetYaw, yawBlend);
      } else {
        a.root.position.lerp(a.targetPos, posBlend);
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      const prevX = p.mesh.position.x;
      const prevY = p.mesh.position.y;
      const prevZ = p.mesh.position.z;
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const curX = p.mesh.position.x;
      const curY = p.mesh.position.y;
      const curZ = p.mesh.position.z;
      const groundY = Math.max(0.35, sampleTerrain(curX, curZ)?.height ?? 1.2);
      const hitGround = curY <= groundY;
      const hitWall =
        !hitGround &&
        this.collider &&
        this.collider.raycastSolid(prevX, prevY, prevZ, curX, curY, curZ, 0.45);
      let hitBody = false;
      if (!hitGround && !hitWall) {
        if (
          localDriver &&
          localDriver.id &&
          localDriver.id !== p.shooterId &&
          segmentCapsuleIntersectT(
            prevX,
            prevY,
            prevZ,
            curX,
            curY,
            curZ,
            localDriver.x,
            localDriver.y + 0.35,
            localDriver.y + 2.15,
            localDriver.z,
            1.35,
          ) !== null
        ) {
          hitBody = true;
        } else {
          for (const a of this.avatars.values()) {
            if (!a.alive || a.id === p.shooterId) continue;
            if (
              segmentCapsuleIntersectT(
                prevX,
                prevY,
                prevZ,
                curX,
                curY,
                curZ,
                a.root.position.x,
                a.root.position.y + 0.35,
                a.root.position.y + 2.25,
                a.root.position.z,
                a.vehicle === 'heli' ? 3.2 : 1.35,
              ) !== null
            ) {
              hitBody = true;
              break;
            }
          }
        }
      }
      if (p.life <= 0 || hitGround || hitWall || hitBody) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  clear() {
    for (const a of this.avatars.values()) {
      this.scene.remove(a.root);
      disposeObject3D(a.root, { disposeTextures: true });
    }
    this.avatars.clear();
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
    }
    this.projectiles = [];
  }

  dispose() {
    this.clear();
    for (const geo of this.projGeoCache.values()) geo.dispose();
    this.projGeoCache.clear();
    for (const mat of this.projMatCache.values()) mat.dispose();
    this.projMatCache.clear();
  }
}
