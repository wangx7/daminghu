import * as THREE from 'three';
import {
  WEAPON_MAP,
  type CombatScoreboard,
  type EquippedWeaponId,
  type GameMode,
  type HitFeedbackEvent,
  type KillFeedItem,
  type MinimapTargetDot,
  type TeamId,
  type WeaponConfig,
} from '@daminghu/shared';
import type { GuofengBgmEngine } from './bgmEngine';
import {
  computeSplashFalloff,
  resolveBallisticSegment,
  selectBestAimTarget,
  type AimCandidate,
  type BallisticTarget,
} from './combatBallistics';
import type { WorldCollider } from './legacy/collider.js';
import { sampleTerrain, getWaterSignedDist } from './legacy/map_data.js';
import { OverheadNameplate } from './overheadNameplate';
import { disposeObject3D } from './threeDispose';

interface Projectile {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  origin: THREE.Vector3;
  weapon: WeaponConfig;
  ownerTeam: TeamId;
  fromPlayer: boolean;
  life: number;
}

interface SplashRing {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  maxRadius: number;
}

interface ImpactSpark {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  color: number;
  age: number;
  maxAge: number;
}

interface PracticeBot {
  id: string;
  name: string;
  team: TeamId;
  root: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  nameplate: OverheadNameplate;
  pos: THREE.Vector3;
  homePos: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  fireCooldown: number;
  patrolPhase: number;
  hitFlashTimer: number;
}

interface WildlifeTarget {
  kind: 'bird' | 'fish';
  name: string;
  root: THREE.Group;
  wingL?: THREE.Mesh;
  wingR?: THREE.Mesh;
  tail?: THREE.Mesh;
  center: THREE.Vector3;
  radius: number;
  speed: number;
  phase: number;
  altitude: number;
  alive: boolean;
  respawnTimer: number;
}

export function buildWeaponMesh(weapon: WeaponConfig): THREE.Group {
  const g = new THREE.Group();
  const mainMat = new THREE.MeshStandardMaterial({ color: weapon.color, roughness: 0.42, metalness: 0.12 });
  const accMat = new THREE.MeshStandardMaterial({ color: weapon.accentColor, roughness: 0.32, metalness: 0.18 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x3b2f2f, roughness: 0.8 });

  if (weapon.id === 'spring_blaster') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.96), mainMat);
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.42), accMat);
    barrel.position.set(0, 0.04, 0.58);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.42, 8), accMat);
    tank.rotation.x = Math.PI / 2;
    tank.position.set(0, 0.22, -0.06);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.18), gripMat);
    grip.position.set(0, -0.22, -0.24);
    g.add(body, barrel, tank, grip);
  } else if (weapon.id === 'lotus_mortar') {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.19, 1.12, 8), mainMat);
    tube.rotation.x = Math.PI / 2;
    const petal = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.24, 0.24, 6), accMat);
    petal.rotation.x = Math.PI / 2;
    petal.position.z = 0.52;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 12), accMat);
    ring.position.z = -0.15;
    g.add(tube, petal, ring);
  } else {
    // 鹊华长弓
    const bowUpper = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.72, 0.14), mainMat);
    bowUpper.position.set(0, 0.34, 0.06);
    bowUpper.rotation.x = -0.24;
    const bowLower = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.72, 0.14), mainMat);
    bowLower.position.set(0, -0.34, 0.06);
    bowLower.rotation.x = 0.24;
    const string = new THREE.Mesh(new THREE.BoxGeometry(0.025, 1.28, 0.025), accMat);
    string.position.z = -0.12;
    const arrow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.15), accMat);
    arrow.position.z = 0.24;
    g.add(bowUpper, bowLower, string, arrow);
  }
  g.position.set(0.85, 1.05, 0.45);
  return g;
}

function buildBotMesh(team: TeamId): { root: THREE.Group; bodyMat: THREE.MeshStandardMaterial } {
  const root = new THREE.Group();
  const primary = team === 'red' ? 0xe63946 : team === 'blue' ? 0x2563eb : 0xf59e0b;
  const bodyMat = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.65 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff6eb, roughness: 0.7 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.35, 1.1), bodyMat);
  body.position.y = 0.9;
  const head = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.95, 1.05), headMat);
  head.position.y = 1.95;
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.08), eyeMat);
  eyeL.position.set(-0.26, 2.02, 0.54);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.26;

  root.add(body, head, eyeL, eyeR);
  return { root, bodyMat };
}

const SHARED_WILDLIFE_GEOS = {
  birdBody: new THREE.BoxGeometry(0.75, 0.55, 1.25),
  birdBeak: new THREE.BoxGeometry(0.24, 0.2, 0.42),
  birdWing: new THREE.BoxGeometry(1.15, 0.12, 0.62),
  fishBody: new THREE.BoxGeometry(0.62, 0.52, 1.45),
  fishStripe: new THREE.BoxGeometry(0.66, 0.44, 0.38),
  fishTail: new THREE.BoxGeometry(0.18, 0.58, 0.62),
};
for (const g of Object.values(SHARED_WILDLIFE_GEOS)) {
  g.userData.keepAlive = true;
}
const SHARED_WILDLIFE_MATS = new Map<string, THREE.MeshStandardMaterial>();
function getSharedWildlifeMat(key: string, colorHex: number, roughness: number): THREE.MeshStandardMaterial {
  let mat = SHARED_WILDLIFE_MATS.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness });
    mat.userData.keepAlive = true;
    SHARED_WILDLIFE_MATS.set(key, mat);
  }
  return mat;
}

function buildBirdTargetMesh(colorHex: number): { root: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh } {
  const root = new THREE.Group();
  const bodyMat = getSharedWildlifeMat(`bird_${colorHex}`, colorHex, 0.6);
  const beakMat = getSharedWildlifeMat('bird_beak', 0xf59e0b, 0.5);

  const body = new THREE.Mesh(SHARED_WILDLIFE_GEOS.birdBody, bodyMat);
  const beak = new THREE.Mesh(SHARED_WILDLIFE_GEOS.birdBeak, beakMat);
  beak.position.set(0, 0.04, 0.78);
  const wingL = new THREE.Mesh(SHARED_WILDLIFE_GEOS.birdWing, bodyMat);
  wingL.position.set(-0.85, 0.1, 0);
  const wingR = new THREE.Mesh(SHARED_WILDLIFE_GEOS.birdWing, bodyMat);
  wingR.position.set(0.85, 0.1, 0);
  root.add(body, beak, wingL, wingR);
  return { root, wingL, wingR };
}

function buildFishTargetMesh(colorHex: number): { root: THREE.Group; tail: THREE.Mesh } {
  const root = new THREE.Group();
  const bodyMat = getSharedWildlifeMat(`fish_${colorHex}`, colorHex, 0.35);
  const stripeMat = getSharedWildlifeMat('fish_stripe', 0xfff8eb, 0.4);

  const body = new THREE.Mesh(SHARED_WILDLIFE_GEOS.fishBody, bodyMat);
  const stripe = new THREE.Mesh(SHARED_WILDLIFE_GEOS.fishStripe, stripeMat);
  stripe.position.z = 0.15;
  const tail = new THREE.Mesh(SHARED_WILDLIFE_GEOS.fishTail, bodyMat);
  tail.position.z = -0.95;
  root.add(body, stripe, tail);
  return { root, tail };
}

export class CombatSystem {
  private scene: THREE.Scene;
  private bgm: GuofengBgmEngine;
  private projectiles: Projectile[] = [];
  private splashes: SplashRing[] = [];
  private sparks: ImpactSpark[] = [];
  private bots: PracticeBot[] = [];
  private wildlife: WildlifeTarget[] = [];
  private playerWeaponMesh: THREE.Group | null = null;
  private muzzleFlashMesh: THREE.Mesh | null = null;
  private mountedRoot: THREE.Group | null = null;
  private recoilOffset = 0;
  private muzzleFlashTimer = 0;
  private sparkGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
  private sparkInstMesh: THREE.InstancedMesh;
  private splashPool: THREE.Mesh[] = [];
  private splashRingGeo = (() => {
    const g = new THREE.RingGeometry(0.45, 0.85, 18);
    g.rotateX(-Math.PI / 2);
    return g;
  })();
  private _sparkMat4 = new THREE.Matrix4();
  private _sparkPos = new THREE.Vector3();
  private _sparkQuat = new THREE.Quaternion();
  private _sparkEuler = new THREE.Euler();
  private _sparkScale = new THREE.Vector3();
  private _sparkColor = new THREE.Color();
  private practiceMatchEnded = false;

  /** 默认空手（无武器、无对战状态） */
  public weaponId: EquippedWeaponId = null;
  public cooldown = 0;
  public mode: GameMode = 'roam';
  public playerTeam: TeamId = 'none';
  public playerHp = 100;
  public readonly playerMaxHp = 100;

  public scoreboard: CombatScoreboard = {
    mode: 'roam',
    redScore: 0,
    blueScore: 0,
    playerKills: 0,
    playerHits: 0,
    birdsCaught: 0,
    fishCaught: 0,
    timeRemainingSec: 180,
    activeTargets: 0,
  };

  private feedSeq = 1;
  private hitSeq = 1;
  private collider: WorldCollider | null;
  private playerName = '团团';
  private projGeoCache = new Map<string, THREE.BufferGeometry>();
  private projMatCache = new Map<string, THREE.MeshBasicMaterial>();
  private _tmpLook = new THREE.Vector3();
  private _tmpPush = new THREE.Vector3();
  public onKillFeed?: (item: KillFeedItem) => void;
  public onHitFeedback?: (event: HitFeedbackEvent) => void;
  public onPlayerDamaged?: (damage: number, remainingHp: number) => void;
  public onPracticeMatchEnd?: (scoreboard: CombatScoreboard) => void;

  constructor(scene: THREE.Scene, bgm: GuofengBgmEngine, collider?: WorldCollider | null) {
    this.scene = scene;
    this.bgm = bgm;
    this.collider = collider ?? null;
    this.sparkInstMesh = new THREE.InstancedMesh(
      this.sparkGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      64,
    );
    this.sparkInstMesh.frustumCulled = false;
    this.sparkInstMesh.count = 0;
    this.sparkInstMesh.visible = false;
    this.sparkInstMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(64 * 3), 3);
    this.scene.add(this.sparkInstMesh);
    this.spawnWildlife(-210, 210);
  }

  setPlayerName(name: string) {
    const clean = name.trim();
    if (clean) this.playerName = clean;
  }

  getPlayerName(): string {
    return this.playerName;
  }

  mountWeaponToPlayer(playerRoot: THREE.Group) {
    this.mountedRoot = playerRoot;
    this.setWeapon(this.weaponId);
  }

  setWeapon(id: EquippedWeaponId) {
    this.weaponId = id;
    this.recoilOffset = 0;
    this.muzzleFlashTimer = 0;
    if (this.mountedRoot) {
      if (this.playerWeaponMesh) {
        this.mountedRoot.remove(this.playerWeaponMesh);
        disposeObject3D(this.playerWeaponMesh);
        this.playerWeaponMesh = null;
        this.muzzleFlashMesh = null;
      }
      if (id !== null) {
        const w = WEAPON_MAP[id];
        this.playerWeaponMesh = buildWeaponMesh(w);
        const flashMat = new THREE.MeshBasicMaterial({
          color: w.accentColor,
          transparent: true,
          opacity: 0.92,
        });
        const flash = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 6), flashMat);
        flash.position.set(0, 0.05, 0.86);
        flash.visible = false;
        this.playerWeaponMesh.add(flash);
        this.muzzleFlashMesh = flash;
        this.mountedRoot.add(this.playerWeaponMesh);
      }
    }
  }

  setMode(mode: GameMode, centerX: number, centerZ: number) {
    this.mode = mode;
    this.practiceMatchEnded = false;
    this.clearBots();
    this.playerHp = this.playerMaxHp;
    this.scoreboard = {
      mode,
      redScore: 0,
      blueScore: 0,
      playerKills: 0,
      playerHits: 0,
      birdsCaught: this.scoreboard.birdsCaught,
      fishCaught: this.scoreboard.fishCaught,
      timeRemainingSec: 180,
      activeTargets: 0,
    };

    if (mode === 'roam') {
      this.playerTeam = 'none';
      return;
    }

    if (mode === 'hunt') {
      this.playerTeam = 'none';
      this.clearWildlife();
      this.spawnWildlife(centerX, centerZ - 45);
      return;
    }

    if (mode === 'practice_solo') {
      this.playerTeam = 'red';
      const avoid = { x: centerX, z: centerZ };
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        const dist = 24 + (i % 2) * 12;
        this.spawnBot(`solo-${i}`, `游侠靶 ${i + 1}`, 'blue', centerX + Math.cos(angle) * dist, centerZ + Math.sin(angle) * dist, i * 1.1, avoid);
      }
    } else if (mode === 'practice_team') {
      this.playerTeam = 'red';
      const avoid = { x: centerX, z: centerZ };
      for (let i = 0; i < 3; i++) {
        const x = centerX - 14 + i * 12;
        const z = centerZ - 14;
        this.spawnBot(`red-${i}`, `超然红队·${i + 1}`, 'red', x, z, i * 1.4, avoid);
      }
      for (let i = 0; i < 4; i++) {
        const x = centerX - 20 + i * 13;
        const z = centerZ - 46;
        this.spawnBot(`blue-${i}`, `历下蓝队·${i + 1}`, 'blue', x, z, i * 1.2 + 0.5, avoid);
      }
    }
  }

  private clearWildlife() {
    for (const w of this.wildlife) {
      this.scene.remove(w.root);
      disposeObject3D(w.root);
    }
    this.wildlife = [];
  }

  private spawnWildlife(centerX: number, centerZ: number) {
    // 6 只盘旋的湖畔飞鸟（白鹭/翠鸟/金莺）
    const birdSpecs = [
      { name: '明湖白鹭', color: 0xf8fafc, r: 24, alt: 10.5, spd: 0.72 },
      { name: '柳梢翠鸟', color: 0x2ec4b6, r: 19, alt: 8.5, spd: 0.88 },
      { name: '荷塘金莺', color: 0xfbbf24, r: 30, alt: 12.0, spd: 0.64 },
      { name: '明湖白鹭', color: 0xf1f5f9, r: 26, alt: 9.5, spd: -0.78 },
      { name: '湖心红嘴鸥', color: 0xffe4e6, r: 34, alt: 11.2, spd: 0.58 },
      { name: '柳梢翠鸟', color: 0x38bdf8, r: 22, alt: 8.0, spd: -0.84 },
    ];
    birdSpecs.forEach((b, i) => {
      const { root, wingL, wingR } = buildBirdTargetMesh(b.color);
      this.scene.add(root);
      this.wildlife.push({
        kind: 'bird',
        name: b.name,
        root,
        wingL,
        wingR,
        center: new THREE.Vector3(centerX + (i % 3 - 1) * 18, 0, centerZ - 18),
        radius: b.r,
        speed: b.spd,
        phase: i * 1.05,
        altitude: b.alt,
        alive: true,
        respawnTimer: 0,
      });
    });

    // 6 条湖面大锦鲤（严格采样大明湖真实开阔水域，绝不刷到陆地或地图外！）
    const findWaterCenter = (px: number, pz: number, idx: number): [number, number] => {
      const fallbacks: Array<[number, number]> = [
        [-165, 65], [-95, 35], [105, -60], [-280, -140], [320, -135], [645, -80],
      ];
      for (let r = 24; r <= 180; r += 18) {
        for (let k = 0; k < 12; k++) {
          const ang = (k / 12) * Math.PI * 2 + idx * 0.55;
          const cx = px + Math.cos(ang) * r;
          const cz = pz + Math.sin(ang) * r;
          const terr = sampleTerrain(cx, cz);
          if (terr?.isWater && getWaterSignedDist(cx, cz) >= 12) {
            return [cx, cz];
          }
        }
      }
      return fallbacks[idx % fallbacks.length];
    };
    const fishColors = [0xff595e, 0xff9f1c, 0xffca3a, 0xff595e, 0xf97316, 0xfbbf24];
    for (let i = 0; i < 6; i++) {
      const { root, tail } = buildFishTargetMesh(fishColors[i]);
      this.scene.add(root);
      const [fx, fz] = findWaterCenter(centerX + (i - 2.5) * 24, centerZ, i);
      const safeR = Math.max(5, Math.min(11, getWaterSignedDist(fx, fz) - 3.5));
      this.wildlife.push({
        kind: 'fish',
        name: i % 2 === 0 ? '赤金大锦鲤' : '明湖红鲤',
        root,
        tail,
        center: new THREE.Vector3(fx, 0, fz),
        radius: safeR,
        speed: (i % 2 === 0 ? 1 : -1) * (0.55 + (i % 3) * 0.14),
        phase: i * 1.3,
        altitude: 0.45,
        alive: true,
        respawnTimer: 0,
      });
    }
  }

  private getTerrainHeight(x: number, z: number): number {
    const t = sampleTerrain(x, z);
    return typeof t === 'number' ? t : (t?.height ?? 1.2);
  }

  private findSafeBotSpot(x: number, z: number, avoidPos?: { x: number; z: number }): { x: number; y: number; z: number } {
    const tryPos = (cx: number, cz: number) => {
      if (avoidPos && Math.hypot(cx - avoidPos.x, cz - avoidPos.z) < 2.6) return null;
      for (const other of this.bots) {
        if (other.alive && Math.hypot(cx - other.pos.x, cz - other.pos.z) < 2.0) return null;
      }
      const terr = sampleTerrain(cx, cz);
      if (terr?.isWater) return null;
      const ground = this.collider ? Math.max(terr.height, this.collider.findGroundBelow(cx, cz, 12)) : Math.max(1.2, terr.height);
      if (this.collider && this.collider.collidesBox(cx, ground + 0.05, cz, 0.55, 1.75)) return null;
      return { x: cx, y: Math.max(1.2, ground), z: cz };
    };
    const direct = tryPos(x, z);
    if (direct) return direct;
    for (let r = 3; r <= 30; r += 3) {
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
        const cand = tryPos(x + Math.cos(a) * r, z + Math.sin(a) * r);
        if (cand) return cand;
      }
    }
    return { x, y: Math.max(1.2, this.getTerrainHeight(x, z)), z };
  }

  private spawnBot(id: string, name: string, team: TeamId, x: number, z: number, phase: number, avoidPos?: { x: number; z: number }) {
    const spot = this.findSafeBotSpot(x, z, avoidPos);
    const { root, bodyMat } = buildBotMesh(team);
    const nameplate = new OverheadNameplate();
    nameplate.setBaseHeight(3.08);
    nameplate.setVisible(true);
    nameplate.updateState(name, team, 100, 100);
    root.add(nameplate.sprite);
    root.position.set(spot.x, spot.y, spot.z);
    this.scene.add(root);
    this.bots.push({
      id,
      name,
      team,
      root,
      bodyMat,
      nameplate,
      pos: new THREE.Vector3(spot.x, spot.y, spot.z),
      homePos: new THREE.Vector3(spot.x, spot.y, spot.z),
      yaw: 0,
      hp: 100,
      maxHp: 100,
      alive: true,
      respawnTimer: 0,
      fireCooldown: 1.8 + Math.random() * 1.4,
      patrolPhase: phase,
      hitFlashTimer: 0,
    });
  }

  // 防止玩家与 AI 角色互相穿模（扩大圆柱推离半径至 1.95m，彻底覆盖双方体素身体与手持武器包络）
  resolvePlayerPushOut(px: number, py: number, pz: number, minDist = 1.95): { dx: number; dz: number } {
    let pushX = 0;
    let pushZ = 0;
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      if (Math.abs(py - bot.pos.y) > 2.35) continue;
      const dx = px + pushX - bot.pos.x;
      const dz = pz + pushZ - bot.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.001 && dist < minDist) {
        const overlap = minDist - dist;
        pushX += (dx / dist) * overlap;
        pushZ += (dz / dist) * overlap;
      } else if (dist <= 0.001) {
        pushX += minDist * 0.55;
      }
    }
    return { dx: pushX, dz: pushZ };
  }

  // 检测世界坐标点 (wx, wy, wz) 是否撞到任意存活 AI 角色（供跑车真实多点车身碰撞调用）
  hitsBotPoint(wx: number, wy: number, wz: number, extraR = 0.55): boolean {
    const rSq = extraR * extraR;
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (!bot.alive) continue;
      if (wy < bot.pos.y - 0.3 || wy > bot.pos.y + 2.0) continue;
      const dx = wx - bot.pos.x;
      const dz = wz - bot.pos.z;
      if (dx * dx + dz * dz <= rSq) return true;
    }
    return false;
  }

  private clearBots() {
    for (const b of this.bots) {
      b.nameplate.dispose();
      this.scene.remove(b.root);
      disposeObject3D(b.root);
    }
    this.bots = [];
  }

  /** 返回当前场景内可被准星锁定的 AI 靶子与飞鸟/锦鲤候选列表 */
  getAimCandidates(): AimCandidate[] {
    const out: AimCandidate[] = [];
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      if (this.playerTeam !== 'none' && bot.team === this.playerTeam) continue;
      out.push({
        id: `bot:${bot.id}`,
        x: bot.pos.x,
        y: bot.pos.y + 1.35,
        z: bot.pos.z,
        kind: 'enemy',
        name: bot.name,
        hpRatio: bot.hp / bot.maxHp,
        directRadius: 1.2,
        assistBaseRadius: 1.9,
        assistMaxRadius: 4.0,
      });
    }
    for (let i = 0; i < this.wildlife.length; i++) {
      const w = this.wildlife[i];
      if (!w.alive) continue;
      out.push({
        id: `wildlife:${i}`,
        x: w.root.position.x,
        y: w.root.position.y,
        z: w.root.position.z,
        kind: 'wildlife',
        name: w.name,
        directRadius: 1.35,
        assistBaseRadius: w.kind === 'bird' ? 2.2 : 2.1,
        assistMaxRadius: 4.2,
      });
    }
    return out;
  }

  /** 准星中心射线目标锁定：优先准星直指与模式优先目标，再按偏离角度磁吸 */
  findAimTarget(
    rayOrigin: THREE.Vector3,
    rayDir: THREE.Vector3,
    maxRange: number,
  ): { point: THREE.Vector3; kind: 'enemy' | 'wildlife'; name: string; distance: number; hpRatio?: number } | null {
    const best = selectBestAimTarget({
      rayOrigin,
      rayDir,
      maxRange,
      candidates: this.getAimCandidates(),
      mode: this.mode,
    });
    if (!best) return null;
    return {
      point: new THREE.Vector3(best.x, best.y, best.z),
      kind: best.kind,
      name: best.name,
      distance: best.distance,
      hpRatio: best.hpRatio,
    };
  }

  /** 准星中心射线目标距离吸附：优先锁定准星正对的 AI 靶子或飞鸟锦鲤，消除第三人称视差 */
  findAimTargetPoint(rayOrigin: THREE.Vector3, rayDir: THREE.Vector3, maxRange: number): THREE.Vector3 | null {
    return this.findAimTarget(rayOrigin, rayDir, maxRange)?.point ?? null;
  }

  firePlayer(playerPos: THREE.Vector3, yaw: number, pitch = 0.06, aimDirOverride?: THREE.Vector3): boolean {
    if (this.weaponId === null || this.cooldown > 0) return false;
    const weapon = WEAPON_MAP[this.weaponId];
    this.cooldown = weapon.cooldownSec;

    let dir: THREE.Vector3;
    if (aimDirOverride) {
      dir = aimDirOverride.clone().normalize();
    } else {
      dir = new THREE.Vector3(
        Math.sin(yaw) * Math.cos(pitch),
        Math.sin(pitch) + (weapon.gravity > 0 ? 0.22 : 0),
        Math.cos(yaw) * Math.cos(pitch),
      ).normalize();
    }

    // 从胸前近身安全距离 (0.55m) 起算弹道，杜绝贴脸交火时子弹在对手身后生成穿模漏判！
    const origin = new THREE.Vector3(
      playerPos.x + Math.sin(yaw) * 0.55,
      playerPos.y + 1.42,
      playerPos.z + Math.cos(yaw) * 0.55,
    );
    this.spawnProjectile(origin, dir, weapon, this.playerTeam, true);
    this.bgm.playWeaponFire(weapon.id);

    // 触发枪身后坐力回弹与枪口闪光
    this.recoilOffset = weapon.id === 'lotus_mortar' ? 0.42 : weapon.id === 'quehua_bow' ? 0.3 : 0.2;
    this.muzzleFlashTimer = 0.075;
    if (this.muzzleFlashMesh) {
      this.muzzleFlashMesh.visible = true;
      this.muzzleFlashMesh.scale.setScalar(weapon.id === 'lotus_mortar' ? 1.45 : 1.0);
    }
    return true;
  }

  private getSharedProjectileAssets(weapon: WeaponConfig): { geo: THREE.BufferGeometry; mat: THREE.MeshBasicMaterial } {
    let geo = this.projGeoCache.get(weapon.id);
    if (!geo) {
      if (weapon.id === 'quehua_bow') {
        geo = new THREE.BoxGeometry(0.16, 0.16, 1.85);
      } else if (weapon.id === 'spring_blaster') {
        const bolt = new THREE.CylinderGeometry(0.15, 0.22, 1.35, 6);
        bolt.rotateX(Math.PI / 2);
        geo = bolt;
      } else {
        geo = new THREE.SphereGeometry(weapon.projectileRadius, 10, 10);
      }
      this.projGeoCache.set(weapon.id, geo);
    }
    let mat = this.projMatCache.get(weapon.id);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: weapon.color });
      this.projMatCache.set(weapon.id, mat);
    }
    return { geo, mat };
  }

  private spawnProjectile(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    weapon: WeaponConfig,
    ownerTeam: TeamId,
    fromPlayer: boolean,
  ) {
    const { geo, mat } = this.getSharedProjectileAssets(weapon);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    this._tmpLook.copy(origin).add(dir);
    mesh.lookAt(this._tmpLook);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      vel: dir.clone().multiplyScalar(weapon.projectileSpeed),
      origin: origin.clone(),
      weapon,
      ownerTeam,
      fromPlayer,
      life: 3.2,
    });
  }

  private spawnSplash(pos: THREE.Vector3, color: number, radius: number) {
    let mesh = this.splashPool.pop();
    if (!mesh) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      });
      mesh = new THREE.Mesh(this.splashRingGeo, mat);
    } else {
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(color);
      mat.opacity = 0.78;
      mesh.visible = true;
    }
    mesh.scale.setScalar(0.4);
    mesh.position.set(pos.x, pos.y + 0.25, pos.z);
    if (!mesh.parent) this.scene.add(mesh);
    this.splashes.push({ mesh, age: 0, maxAge: 0.42, maxRadius: Math.max(1.6, radius) });
    this.spawnImpactSparks(pos, color, radius >= 5 ? 9 : 5);
  }

  private spawnImpactSparks(pos: THREE.Vector3, color: number, count = 5) {
    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= 64) break;
      const ang = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 7;
      this.sparks.push({
        x: pos.x,
        y: pos.y + 0.3,
        z: pos.z,
        vx: Math.cos(ang) * spd,
        vy: 4.5 + Math.random() * 5.5,
        vz: Math.sin(ang) * spd,
        rx: 0,
        ry: 0,
        color,
        age: 0,
        maxAge: 0.34 + Math.random() * 0.16,
      });
    }
  }

  private emitHit(damage: number, eliminated: boolean, kind: HitFeedbackEvent['kind']) {
    this.onHitFeedback?.({
      id: this.hitSeq++,
      damage,
      eliminated,
      kind,
      timestamp: Date.now(),
    });
  }

  private emitFeed(text: string, team: TeamId) {
    this.onKillFeed?.({
      id: this.feedSeq++,
      text,
      team,
      timestamp: Date.now(),
    });
  }

  getCooldownRatio(): number {
    if (this.weaponId === null) return 0;
    const cd = WEAPON_MAP[this.weaponId].cooldownSec;
    return cd > 0 ? Math.max(0, Math.min(1, this.cooldown / cd)) : 0;
  }

  getMinimapTargets(): MinimapTargetDot[] {
    return this.bots.map((b) => ({
      x: b.pos.x,
      z: b.pos.z,
      team: b.team,
      alive: b.alive,
    }));
  }

  update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    camera: THREE.Camera,
    externalTargets?: readonly BallisticTarget[],
  ) {
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);

    // 枪身后坐力弹性复位 + 枪口闪光衰减
    if (this.playerWeaponMesh) {
      if (this.recoilOffset > 0.001) {
        this.recoilOffset = Math.max(0, this.recoilOffset - dt * 2.6);
      } else {
        this.recoilOffset = 0;
      }
      this.playerWeaponMesh.position.z = 0.45 - this.recoilOffset;
      this.playerWeaponMesh.rotation.x = -this.recoilOffset * 0.65;
    }
    if (this.muzzleFlashMesh && this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleFlashMesh.visible = false;
      } else {
        this.muzzleFlashMesh.scale.multiplyScalar(0.88);
      }
    }

    if ((this.mode === 'practice_solo' || this.mode === 'practice_team') && !this.practiceMatchEnded) {
      if (this.scoreboard.timeRemainingSec > 0) {
        this.scoreboard.timeRemainingSec = Math.max(0, this.scoreboard.timeRemainingSec - dt);
      }
      if (this.scoreboard.timeRemainingSec <= 0) {
        this.practiceMatchEnded = true;
        this.onPracticeMatchEnd?.({ ...this.scoreboard });
      }
    }

    // 0. 更新湖畔飞鸟与大锦鲤动画（空手漫游且距离 >120m 自动隐藏跳过更新，靠近或持枪 100% 展现！）
    const cullFarWildlife = this.mode === 'roam' && this.weaponId === null;
    for (const w of this.wildlife) {
      if (!w.alive) {
        w.respawnTimer -= dt;
        if (w.respawnTimer <= 0) {
          w.alive = true;
          w.root.visible = true;
        }
        continue;
      }
      if (cullFarWildlife) {
        const wdx = w.center.x - playerPos.x;
        const wdz = w.center.z - playerPos.z;
        if (wdx * wdx + wdz * wdz > 125 * 125) {
          w.root.visible = false;
          continue;
        }
      }
      w.root.visible = true;
      const a = elapsed * w.speed + w.phase;
      const nx = w.center.x + Math.cos(a) * w.radius;
      const nz = w.center.z + Math.sin(a) * w.radius;
      const ny = w.kind === 'bird' ? w.altitude + Math.sin(elapsed * 2.4 + w.phase) * 1.4 : w.altitude + Math.sin(elapsed * 3 + w.phase) * 0.14;
      const dx = -Math.sin(a) * w.speed;
      const dz = Math.cos(a) * w.speed;
      w.root.position.set(nx, ny, nz);
      w.root.rotation.y = Math.atan2(dx, dz);
      if (w.wingL && w.wingR) {
        const flap = Math.sin(elapsed * 12 + w.phase) * 0.55;
        w.wingL.rotation.z = flap;
        w.wingR.rotation.z = -flap;
      }
      if (w.tail) {
        w.tail.rotation.y = Math.sin(elapsed * 9 + w.phase) * 0.42;
      }
    }

    // 1. 更新 AI Bot 巡逻、重生与交火
    let aliveCount = 0;
    for (const bot of this.bots) {
      if (!bot.alive) {
        bot.respawnTimer -= dt;
        if (bot.respawnTimer <= 0) {
          const safeSpot = this.findSafeBotSpot(bot.homePos.x, bot.homePos.z, { x: playerPos.x, z: playerPos.z });
          bot.alive = true;
          bot.hp = bot.maxHp;
          bot.pos.set(safeSpot.x, safeSpot.y, safeSpot.z);
          bot.root.position.copy(bot.pos);
          bot.root.visible = true;
          bot.nameplate.updateState(bot.name, bot.team, bot.hp, bot.maxHp);
        }
        continue;
      }
      aliveCount++;
      const t = elapsed * 0.75 + bot.patrolPhase;
      const targetX = bot.homePos.x + Math.sin(t) * 8.5;
      const targetZ = bot.homePos.z + Math.cos(t * 0.8) * 6.5;
      const dx = targetX - bot.pos.x;
      const dz = targetZ - bot.pos.z;
      const stepX = dx * Math.min(1, dt * 1.6);
      const stepZ = dz * Math.min(1, dt * 1.6);

      // 分轴实体碰撞检测：AI 绝不穿墙/穿建筑/穿树，且不与玩家或同伴重叠
      const canStand = (cx: number, cz: number) => {
        const terr = sampleTerrain(cx, cz);
        if (terr?.isWater) return false;
        const gy = Math.max(1.2, terr.height);
        if (this.collider && this.collider.collidesBox(cx, gy + 0.05, cz, 0.52, 1.75)) return false;
        if (Math.abs(playerPos.y - gy) < 2.35 && Math.hypot(cx - playerPos.x, cz - playerPos.z) < 1.98) return false;
        for (const other of this.bots) {
          if (other === bot || !other.alive) continue;
          if (Math.hypot(cx - other.pos.x, cz - other.pos.z) < 1.95) return false;
        }
        return true;
      };
      if (Math.abs(stepX) > 1e-4 && canStand(bot.pos.x + stepX, bot.pos.z)) {
        bot.pos.x += stepX;
      }
      if (Math.abs(stepZ) > 1e-4 && canStand(bot.pos.x, bot.pos.z + stepZ)) {
        bot.pos.z += stepZ;
      }
      bot.pos.y = Math.max(1.2, this.getTerrainHeight(bot.pos.x, bot.pos.z));
      bot.yaw = Math.atan2(dx, dz);
      bot.root.position.copy(bot.pos);
      bot.root.rotation.y = bot.yaw;

      // 受击闪白衰减
      if (bot.hitFlashTimer > 0) {
        bot.hitFlashTimer = Math.max(0, bot.hitFlashTimer - dt);
        bot.bodyMat.emissiveIntensity = bot.hitFlashTimer > 0 ? (bot.hitFlashTimer / 0.14) * 0.8 : 0;
      }

      if (this.mode === 'practice_team' || this.mode === 'practice_solo') {
        bot.fireCooldown -= dt;
        if (bot.fireCooldown <= 0) {
          bot.fireCooldown = this.mode === 'practice_solo' ? 2.4 + Math.random() * 1.5 : 1.7 + Math.random() * 1.3;
          // 寻找最近敌对目标（包含玩家，让单人练习也有真实对枪紧张感！）
          let targetPos: THREE.Vector3 | null = null;
          let bestDist = 78;

          if (this.playerTeam === 'none' || bot.team !== this.playerTeam) {
            const dPlayer = bot.pos.distanceTo(playerPos);
            if (dPlayer < bestDist) {
              bestDist = dPlayer;
              targetPos = playerPos;
            }
          }
          if (this.mode === 'practice_team') {
            for (const other of this.bots) {
              if (!other.alive || other.team === bot.team) continue;
              const d = bot.pos.distanceTo(other.pos);
              if (d < bestDist) {
                bestDist = d;
                targetPos = other.pos;
              }
            }
          }

          if (targetPos) {
            const wallBlocked = this.collider?.raycastSolid(
              bot.pos.x,
              bot.pos.y + 1.5,
              bot.pos.z,
              targetPos.x,
              targetPos.y + 1.3,
              targetPos.z,
              0.7,
            );
            if (!wallBlocked) {
              const aim = targetPos.clone().sub(bot.pos);
              aim.y += 1.05;
              const spread = this.mode === 'practice_solo' ? 0.18 : 0.12;
              aim.x += (Math.random() - 0.5) * bestDist * spread;
              aim.z += (Math.random() - 0.5) * bestDist * spread;
              this.spawnProjectile(
                bot.pos.clone().add(new THREE.Vector3(0, 1.5, 0)),
                aim.normalize(),
                WEAPON_MAP.spring_blaster,
                bot.team,
                false,
              );
            }
          }
        }
      }
    }
    this.scoreboard.activeTargets = aliveCount;

    // 2. 更新弹道与命中判定（全路径连续碰撞 CCD：同时比较墙体、地面与所有目标的首次接触位置，杜绝低帧率穿靶与背后墙截胡）
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      const prevX = p.mesh.position.x;
      const prevY = p.mesh.position.y;
      const prevZ = p.mesh.position.z;
      p.vel.y -= p.weapon.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      this._tmpLook.copy(p.mesh.position).add(p.vel);
      p.mesh.lookAt(this._tmpLook);

      const curX = p.mesh.position.x;
      const curY = p.mesh.position.y;
      const curZ = p.mesh.position.z;
      const groundY = Math.max(0.4, this.getTerrainHeight(curX, curZ));

      const segTargets: BallisticTarget[] = [];
      if (p.fromPlayer) {
        // 联机对战时（含远端敌方目标），跳过本地野生飞鸟/锦鲤防止视觉子弹被野生动物截胡而房主仍命中敌方
        if (!externalTargets || externalTargets.length === 0) {
          for (let wi = 0; wi < this.wildlife.length; wi++) {
            const w = this.wildlife[wi];
            if (!w.alive) continue;
            segTargets.push({
              id: `w:${wi}`,
              x: w.root.position.x,
              y: w.root.position.y,
              z: w.root.position.z,
              hitRadius: (w.kind === 'bird' ? 2.4 : 2.6) + p.weapon.projectileRadius,
            });
          }
        }
        if (externalTargets && externalTargets.length > 0) {
          for (let ei = 0; ei < externalTargets.length; ei++) {
            const ext = externalTargets[ei];
            segTargets.push({
              ...ext,
              id: `ext:${ext.id}`,
              hitRadius: ext.hitRadius + p.weapon.projectileRadius,
            });
          }
        }
      } else if (p.ownerTeam === 'none' || p.ownerTeam !== this.playerTeam) {
        segTargets.push({
          id: '__player__',
          x: playerPos.x,
          y: playerPos.y + 1.15,
          z: playerPos.z,
          capsuleBottomY: playerPos.y + 0.35,
          capsuleTopY: playerPos.y + 2.05,
          hitRadius: 1.2 + p.weapon.projectileRadius,
        });
      }
      for (let bi = 0; bi < this.bots.length; bi++) {
        const bot = this.bots[bi];
        if (!bot.alive) continue;
        if (p.ownerTeam !== 'none' && bot.team === p.ownerTeam) continue;
        segTargets.push({
          id: `b:${bi}`,
          x: bot.pos.x,
          y: bot.pos.y + 1.3,
          z: bot.pos.z,
          capsuleBottomY: bot.pos.y + 0.35,
          capsuleTopY: bot.pos.y + 2.35,
          hitRadius: 1.38 + p.weapon.projectileRadius,
        });
      }

      const seg = resolveBallisticSegment(prevX, prevY, prevZ, curX, curY, curZ, segTargets, this.collider, groundY);
      const impacted = seg.hitType !== 'none';
      const expired = !impacted && (p.mesh.position.distanceTo(p.origin) > p.weapon.maxRange || p.life <= 0);
      let directHitBotIndex = -1;

      if (impacted) {
        p.mesh.position.set(seg.impactX, seg.impactY, seg.impactZ);
        if (seg.hitType === 'target' && seg.targetId) {
          if (seg.targetId === '__player__') {
            const dmg = this.mode === 'practice_solo' ? 10 : 12;
            this.playerHp = Math.max(0, this.playerHp - dmg);
            this.bgm.playPlayerHurt();
            this.onPlayerDamaged?.(dmg, this.playerHp);
            if (this.playerHp <= 0) {
              this.playerHp = this.playerMaxHp;
              if (p.ownerTeam === 'blue') this.scoreboard.blueScore++;
              else if (p.ownerTeam === 'red') this.scoreboard.redScore++;
              this.emitFeed(`${this.playerName} 被游侠水弹击中，已迅速重整状态！`, p.ownerTeam);
            }
          } else if (seg.targetId.startsWith('w:')) {
            const wi = Number(seg.targetId.slice(2));
            const w = this.wildlife[wi];
            if (w?.alive) {
              this.catchWildlife(w, p.weapon);
            }
          } else if (seg.targetId.startsWith('b:')) {
            const bi = Number(seg.targetId.slice(2));
            const bot = this.bots[bi];
            if (bot?.alive) {
              directHitBotIndex = bi;
              this.applyDamageToBot(bot, p.weapon.damage, p.fromPlayer, p.ownerTeam, p.vel, p.weapon.knockback);
            }
          }
        }
      }

      if (impacted || expired) {
        if (impacted && p.weapon.splashRadius > 0) {
          this.spawnSplash(p.mesh.position, p.weapon.color, p.weapon.splashRadius);
          // 荷花水炮落水溅射也可一次性抓鱼！
          if (p.fromPlayer) {
            for (const w of this.wildlife) {
              if (!w.alive) continue;
              if (p.mesh.position.distanceTo(w.root.position) <= p.weapon.splashRadius) {
                this.catchWildlife(w, p.weapon);
              }
            }
          }
          for (let bi = 0; bi < this.bots.length; bi++) {
            if (bi === directHitBotIndex) continue;
            const bot = this.bots[bi];
            if (!bot.alive) continue;
            if (p.ownerTeam !== 'none' && bot.team === p.ownerTeam) continue;
            const d = p.mesh.position.distanceTo(bot.pos);
            if (d <= p.weapon.splashRadius) {
              // 实体墙体阻挡溅射伤害（防隔墙炸死）
              const wallBlocked = this.collider?.raycastSolid(
                p.mesh.position.x,
                p.mesh.position.y + 0.35,
                p.mesh.position.z,
                bot.pos.x,
                bot.pos.y + 1.2,
                bot.pos.z,
                0.5,
              );
              if (wallBlocked) continue;
              const falloff = computeSplashFalloff(d, p.weapon.splashRadius);
              const splashDir = bot.pos.clone().sub(p.mesh.position);
              if (splashDir.lengthSq() < 0.01) splashDir.copy(p.vel);
              this.applyDamageToBot(
                bot,
                Math.round(p.weapon.damage * falloff),
                p.fromPlayer,
                p.ownerTeam,
                splashDir,
                p.weapon.knockback * falloff,
              );
            }
          }
        } else if (impacted) {
          this.spawnSplash(p.mesh.position, p.weapon.color, 1.8);
        }
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // 3. 更新水花扩散环（对象池零材质创建/销毁）与受击飞溅火花（单 InstancedMesh 合批！）
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const s = this.splashes[i];
      s.age += dt;
      const ratio = s.age / s.maxAge;
      if (ratio >= 1) {
        s.mesh.visible = false;
        if (this.splashPool.length < 16) {
          this.splashPool.push(s.mesh);
        } else {
          this.scene.remove(s.mesh);
          (s.mesh.material as THREE.Material).dispose();
        }
        this.splashes.splice(i, 1);
      } else {
        const scale = 0.4 + ratio * (s.maxRadius * 0.65);
        s.mesh.scale.setScalar(scale);
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.78 * (1 - ratio);
      }
    }

    let sparkCount = 0;
    const sparkColArr = this.sparkInstMesh.instanceColor!.array as Float32Array;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.age += dt;
      if (sp.age >= sp.maxAge) {
        this.sparks.splice(i, 1);
      } else {
        sp.vy -= 18 * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.z += sp.vz * dt;
        sp.rx += dt * 7;
        sp.ry += dt * 9;
        const sc = Math.max(0.05, 1 - sp.age / sp.maxAge);
        this._sparkEuler.set(sp.rx, sp.ry, 0);
        this._sparkQuat.setFromEuler(this._sparkEuler);
        this._sparkMat4.compose(
          this._sparkPos.set(sp.x, sp.y, sp.z),
          this._sparkQuat,
          this._sparkScale.setScalar(sc),
        );
        this.sparkInstMesh.setMatrixAt(sparkCount, this._sparkMat4);
        this._sparkColor.setHex(sp.color);
        sparkColArr[sparkCount * 3] = this._sparkColor.r;
        sparkColArr[sparkCount * 3 + 1] = this._sparkColor.g;
        sparkColArr[sparkCount * 3 + 2] = this._sparkColor.b;
        sparkCount++;
      }
    }
    this.sparkInstMesh.count = sparkCount;
    this.sparkInstMesh.visible = sparkCount > 0;
    if (sparkCount > 0) {
      this.sparkInstMesh.instanceMatrix.clearUpdateRanges();
      this.sparkInstMesh.instanceMatrix.addUpdateRange(0, sparkCount * 16);
      this.sparkInstMesh.instanceMatrix.needsUpdate = true;
      this.sparkInstMesh.instanceColor!.clearUpdateRanges();
      this.sparkInstMesh.instanceColor!.addUpdateRange(0, sparkCount * 3);
      this.sparkInstMesh.instanceColor!.needsUpdate = true;
    }

    if (this.playerHp < this.playerMaxHp) {
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + dt * 4);
    }
  }

  private catchWildlife(w: WildlifeTarget, weapon: WeaponConfig) {
    if (!w.alive) return;
    w.alive = false;
    w.respawnTimer = 5.0;
    w.root.visible = false;
    this.spawnSplash(w.root.position, w.kind === 'bird' ? 0xfde047 : 0x38bdf8, 3.2);
    this.bgm.playHit(true);
    this.emitHit(1, true, 'wildlife');
    if (w.kind === 'bird') {
      this.scoreboard.birdsCaught++;
      this.emitFeed(`${this.playerName} 用 ${weapon.name} 惊起一只「${w.name}」+1`, 'none');
    } else {
      this.scoreboard.fishCaught++;
      this.emitFeed(`${this.playerName} 用 ${weapon.name} 捕获一条「${w.name}」+1`, 'none');
    }
  }

  private applyDamageToBot(
    bot: PracticeBot,
    dmg: number,
    fromPlayer: boolean,
    ownerTeam: TeamId,
    vel: THREE.Vector3,
    knockback = 3,
  ) {
    if (!bot.alive) return;
    bot.hp = Math.max(0, bot.hp - dmg);
    bot.nameplate.updateState(bot.name, bot.team, bot.hp, bot.maxHp);

    // 受击闪白
    bot.hitFlashTimer = 0.14;
    bot.bodyMat.emissive.setHex(0xffffff);
    bot.bodyMat.emissiveIntensity = 0.8;

    // 真实按武器 knockback 分步击退（避免穿墙或落水）
    this._tmpPush.set(vel.x, 0, vel.z);
    if (this._tmpPush.lengthSq() > 1e-6) {
      const pushDist = Math.min(4.2, Math.max(0.6, knockback * 0.28));
      const steps = Math.max(1, Math.ceil(pushDist / 0.7));
      this._tmpPush.normalize().multiplyScalar(pushDist / steps);
      for (let s = 0; s < steps; s++) {
        const nx = bot.pos.x + this._tmpPush.x;
        const nz = bot.pos.z + this._tmpPush.z;
        const terr = sampleTerrain(nx, nz);
        if (!terr?.isWater && (!this.collider || !this.collider.collidesBox(nx, bot.pos.y + 0.05, nz, 0.52, 1.75))) {
          bot.pos.x = nx;
          bot.pos.z = nz;
        } else {
          break;
        }
      }
    }

    if (fromPlayer) {
      this.scoreboard.playerHits++;
    }

    if (bot.hp <= 0) {
      bot.alive = false;
      bot.respawnTimer = 4.5;
      bot.root.visible = false;
      if (fromPlayer) {
        this.scoreboard.playerKills++;
        this.bgm.playHit(true);
        this.emitHit(dmg, true, 'bot');
        this.emitFeed(`${this.playerName} 击败了 ${bot.name}`, ownerTeam);
      }
      if (ownerTeam === 'red') this.scoreboard.redScore++;
      if (ownerTeam === 'blue') this.scoreboard.blueScore++;
    } else if (fromPlayer) {
      this.bgm.playHit(false);
      this.emitHit(dmg, false, 'bot');
    }
  }

  hasActiveProjectiles(): boolean {
    return this.projectiles.length > 0;
  }

  dispose() {
    this.clearBots();
    this.clearWildlife();
    if (this.playerWeaponMesh && this.mountedRoot) {
      this.mountedRoot.remove(this.playerWeaponMesh);
      disposeObject3D(this.playerWeaponMesh);
      this.playerWeaponMesh = null;
      this.muzzleFlashMesh = null;
    }
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
    }
    this.projectiles = [];
    for (const s of this.splashes) {
      this.scene.remove(s.mesh);
      (s.mesh.material as THREE.Material).dispose();
    }
    this.splashes = [];
    for (const pm of this.splashPool) {
      this.scene.remove(pm);
      (pm.material as THREE.Material).dispose();
    }
    this.splashPool = [];
    this.splashRingGeo.dispose();
    this.sparks = [];
    this.scene.remove(this.sparkInstMesh);
    (this.sparkInstMesh.material as THREE.Material).dispose();
    this.sparkGeo.dispose();
    for (const geo of this.projGeoCache.values()) geo.dispose();
    this.projGeoCache.clear();
    for (const mat of this.projMatCache.values()) mat.dispose();
    this.projMatCache.clear();
  }
}
