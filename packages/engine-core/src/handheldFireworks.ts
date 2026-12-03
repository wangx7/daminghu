import * as THREE from 'three';
import type { FireworkToolId } from '@daminghu/shared';
import type { ChaoranFireworksShow } from './chaoranFireworks';

interface ActiveFountain {
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  age: number;
  maxAge: number;
  emitAcc: number;
  seed: number;
}

const FOUNTAIN_COLORS: Array<[number, number, number]> = [
  [1.0, 0.82, 0.34],
  [1.0, 0.46, 0.62],
  [0.32, 0.86, 1.0],
  [0.86, 0.56, 1.0],
  [1.0, 0.62, 0.24],
];

const SHARED_RED_MAT = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.42, metalness: 0.15 });
const SHARED_GOLD_MAT = new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.3, metalness: 0.6 });
const SHARED_DARK_MAT = new THREE.MeshStandardMaterial({ color: 0x2b2d42, roughness: 0.55, metalness: 0.3 });
const SHARED_SILVER_MAT = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.28, metalness: 0.72 });
const SHARED_GLOW_TIP_MAT = new THREE.MeshStandardMaterial({
  color: 0xfff5cc,
  emissive: new THREE.Color(0xffbe3b),
  emissiveIntensity: 1.6,
  roughness: 0.2,
});
for (const m of [SHARED_RED_MAT, SHARED_GOLD_MAT, SHARED_DARK_MAT, SHARED_SILVER_MAT, SHARED_GLOW_TIP_MAT]) {
  m.userData.keepAlive = true;
}

function keepGeo<T extends THREE.BufferGeometry>(geo: T): T {
  geo.userData.keepAlive = true;
  return geo;
}

const SHARED_GEOS = {
  gatlingGrip: keepGeo(new THREE.BoxGeometry(0.22, 0.34, 0.26)),
  gatlingHousing: keepGeo(new THREE.CylinderGeometry(0.22, 0.24, 0.42, 10)),
  gatlingBand: keepGeo(new THREE.CylinderGeometry(0.235, 0.235, 0.12, 10)),
  gatlingTube: keepGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.74, 6).rotateX(Math.PI / 2)),
  gatlingMuzzle: keepGeo(new THREE.TorusGeometry(0.145, 0.028, 6, 12)),
  sparklerStick: keepGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.88, 6)),
  sparklerHead: keepGeo(new THREE.OctahedronGeometry(0.085, 0)),
  mortarBody: keepGeo(new THREE.CylinderGeometry(0.16, 0.18, 0.92, 10)),
  mortarRing1: keepGeo(new THREE.CylinderGeometry(0.175, 0.175, 0.1, 10)),
  mortarRing2: keepGeo(new THREE.CylinderGeometry(0.185, 0.185, 0.1, 10)),
  handFountainCone: keepGeo(new THREE.CylinderGeometry(0.12, 0.22, 0.46, 8)),
  handFountainCap: keepGeo(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 8)),
  placedFountainBase: keepGeo(new THREE.CylinderGeometry(0.22, 0.34, 0.62, 10)),
  placedFountainRim: keepGeo(new THREE.CylinderGeometry(0.24, 0.25, 0.11, 10)),
  placedFountainNozzle: keepGeo(new THREE.CylinderGeometry(0.11, 0.16, 0.08, 8)),
};

/**
 * 构建 4 款手持烟花 3D 模型（加特林烟花 / 仙女棒 / 高空礼花筒 / 地面喷泉礼花）
 * 局部坐标基准：+Z 朝前方枪口/筒口方向，全部复用模块级常驻几何体与材质（零重复分配、零显存泄漏）！
 */
export function createFireworkToolMesh(tool: FireworkToolId): THREE.Group {
  const root = new THREE.Group();
  root.userData.noStaticBatch = true;

  if (tool === 'gatling') {
    const grip = new THREE.Mesh(SHARED_GEOS.gatlingGrip, SHARED_DARK_MAT);
    grip.position.set(0, -0.14, -0.16);
    const housing = new THREE.Mesh(SHARED_GEOS.gatlingHousing, SHARED_RED_MAT);
    housing.rotation.x = Math.PI / 2;
    housing.position.set(0, 0.04, 0.02);
    const band = new THREE.Mesh(SHARED_GEOS.gatlingBand, SHARED_GOLD_MAT);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.04, 0.12);

    const barrelGroup = new THREE.Group();
    barrelGroup.name = 'barrelSpin';
    barrelGroup.position.set(0, 0.04, 0.56);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const tube = new THREE.Mesh(SHARED_GEOS.gatlingTube, i % 2 === 0 ? SHARED_GOLD_MAT : SHARED_RED_MAT);
      tube.position.set(Math.cos(ang) * 0.115, Math.sin(ang) * 0.115, 0);
      barrelGroup.add(tube);
    }
    const muzzleRing = new THREE.Mesh(SHARED_GEOS.gatlingMuzzle, SHARED_GLOW_TIP_MAT);
    muzzleRing.position.set(0, 0, 0.34);
    barrelGroup.add(muzzleRing);

    const tip = new THREE.Object3D();
    tip.name = 'tipAnchor';
    tip.position.set(0, 0.04, 0.98);
    root.userData.barrelSpin = barrelGroup;
    root.userData.tipAnchor = tip;
    root.add(grip, housing, band, barrelGroup, tip);
  } else if (tool === 'sparkler') {
    const stick = new THREE.Mesh(SHARED_GEOS.sparklerStick, SHARED_SILVER_MAT);
    stick.position.set(0, 0.34, 0.24);
    stick.rotation.x = 0.42;
    const sparkHead = new THREE.Mesh(SHARED_GEOS.sparklerHead, SHARED_GLOW_TIP_MAT);
    sparkHead.name = 'sparkHead';
    sparkHead.position.set(0, 0.74, 0.43);
    const tip = new THREE.Object3D();
    tip.name = 'tipAnchor';
    tip.position.set(0, 0.74, 0.43);
    root.userData.tipAnchor = tip;
    root.add(stick, sparkHead, tip);
  } else if (tool === 'mortar') {
    const body = new THREE.Mesh(SHARED_GEOS.mortarBody, SHARED_RED_MAT);
    body.rotation.x = Math.PI / 2 - 0.32;
    body.position.set(0, 0.14, 0.34);
    const ring1 = new THREE.Mesh(SHARED_GEOS.mortarRing1, SHARED_GOLD_MAT);
    ring1.rotation.x = Math.PI / 2 - 0.32;
    ring1.position.set(0, 0.24, 0.64);
    const ring2 = new THREE.Mesh(SHARED_GEOS.mortarRing2, SHARED_GOLD_MAT);
    ring2.rotation.x = Math.PI / 2 - 0.32;
    ring2.position.set(0, 0.05, 0.06);
    const tip = new THREE.Object3D();
    tip.name = 'tipAnchor';
    tip.position.set(0, 0.3, 0.8);
    root.userData.tipAnchor = tip;
    root.add(body, ring1, ring2, tip);
  } else {
    const cone = new THREE.Mesh(SHARED_GEOS.handFountainCone, SHARED_RED_MAT);
    cone.position.set(0, 0.08, 0.22);
    const cap = new THREE.Mesh(SHARED_GEOS.handFountainCap, SHARED_GOLD_MAT);
    cap.position.set(0, 0.32, 0.22);
    const tip = new THREE.Object3D();
    tip.name = 'tipAnchor';
    tip.position.set(0, 0.38, 0.22);
    root.userData.tipAnchor = tip;
    root.add(cone, cap, tip);
  }

  return root;
}

function createPlacedFountainMesh(): THREE.Group {
  const g = new THREE.Group();
  g.userData.noStaticBatch = true;
  const base = new THREE.Mesh(SHARED_GEOS.placedFountainBase, SHARED_RED_MAT);
  base.position.y = 0.31;
  const goldRim = new THREE.Mesh(SHARED_GEOS.placedFountainRim, SHARED_GOLD_MAT);
  goldRim.position.y = 0.58;
  const nozzle = new THREE.Mesh(SHARED_GEOS.placedFountainNozzle, SHARED_GLOW_TIP_MAT);
  nozzle.position.y = 0.65;
  g.add(base, goldRim, nozzle);
  return g;
}

const MORTAR_STYLES = ['kamuro', 'willow', 'brocade_rain', 'double_core', 'chrysanthemum', 'sky_rain'] as const;
const GATLING_STYLES = ['chrysanthemum', 'double_core', 'brocade_rain'] as const;

/**
 * 随身手持烟花管理器：
 * - 负责加特林连发、高空礼花筒、仙女棒持续火星轨迹、地面喷泉礼花盒
 * - 全粒子直接注入 ChaoranFireworksShow 共享 GPU 粒子池，零额外 WebGL DrawCall！
 */
export class HandheldFireworksSystem {
  private scene: THREE.Scene;
  private fireworks: ChaoranFireworksShow;
  private fountains: ActiveFountain[] = [];
  private sparklerEmitAcc = 0;

  constructor(scene: THREE.Scene, fireworks: ChaoranFireworksShow) {
    this.scene = scene;
    this.fireworks = fireworks;
  }

  public getActiveFountainCount(): number {
    return this.fountains.length;
  }

  /**
   * 触发一次随身烟花（本地与联机远端共用同一入口，保证全员看到一致烟花效果）
   */
  public cast(
    tool: FireworkToolId,
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    seed: number,
    playSound = true,
  ) {
    const len = Math.hypot(dx, dy, dz) || 1;
    const nx = dx / len;
    const ny = dy / len;
    const nz = dz / len;
    const palIdx = Math.abs(Math.floor(seed)) % 8;

    if (tool === 'gatling') {
      // 加特林烟花：高速连发彩弹 + 炮口密集火星喷射 + 0.5s 后空中绽放小菊花
      const spreadX = (Math.sin(seed * 12.7) * 0.08);
      const spreadY = (Math.cos(seed * 7.3) * 0.07) + 0.06;
      const spreadZ = (Math.sin(seed * 19.1) * 0.08);
      const spd = 44 + (Math.abs(Math.sin(seed * 3.1)) * 10);
      const vx = (nx + spreadX) * spd;
      const vy = Math.max(4.5, (ny + spreadY) * spd);
      const vz = (nz + spreadZ) * spd;
      const style = GATLING_STYLES[Math.abs(Math.floor(seed)) % GATLING_STYLES.length];
      this.fireworks.launchCustomShell(
        x,
        y,
        z,
        vx,
        vy,
        vz,
        0.46 + (Math.abs(Math.cos(seed * 5.7)) * 0.2),
        style,
        0.44 + (Math.abs(Math.sin(seed * 9.3)) * 0.14),
        palIdx,
        true,
      );
      // 炮口喷出炽热金彩火花
      for (let i = 0; i < 8; i++) {
        const col = FOUNTAIN_COLORS[(palIdx + i) % FOUNTAIN_COLORS.length];
        const jx = (Math.random() - 0.5) * 4.5;
        const jy = (Math.random() - 0.3) * 4.0;
        const jz = (Math.random() - 0.5) * 4.5;
        this.fireworks.emitCustomSpark(
          x,
          y,
          z,
          nx * (11 + Math.random() * 8) + jx,
          ny * (11 + Math.random() * 8) + jy,
          nz * (11 + Math.random() * 8) + jz,
          col[0],
          col[1],
          col[2],
          0.35 + Math.random() * 0.28,
          0.75,
          0.91,
          8.0,
          true,
        );
      }
      if (playSound) this.fireworks.playHandheldAudio('gatling');
      return;
    }

    if (tool === 'mortar') {
      // 锦冠高空礼花筒：拖尾冲向 42~62m 高空绽放超然楼同款大烟花！
      const upBias = Math.max(0.58, ny + 0.45);
      const dirLen = Math.hypot(nx * 0.55, upBias, nz * 0.55) || 1;
      const spd = 48 + (Math.abs(Math.sin(seed * 4.1)) * 9);
      const style = MORTAR_STYLES[Math.abs(Math.floor(seed)) % MORTAR_STYLES.length];
      this.fireworks.launchCustomShell(
        x,
        y,
        z,
        (nx * 0.55 / dirLen) * spd,
        (upBias / dirLen) * spd,
        (nz * 0.55 / dirLen) * spd,
        1.45 + (Math.abs(Math.cos(seed * 2.9)) * 0.35),
        style,
        0.92 + (Math.abs(Math.sin(seed * 6.3)) * 0.24),
        palIdx,
        false,
      );
      for (let i = 0; i < 12; i++) {
        this.fireworks.emitCustomSpark(
          x,
          y,
          z,
          (Math.random() - 0.5) * 7,
          6 + Math.random() * 9,
          (Math.random() - 0.5) * 7,
          1.0,
          0.78,
          0.35,
          0.45 + Math.random() * 0.3,
          0.85,
          0.92,
          9.5,
          true,
        );
      }
      if (playSound) this.fireworks.playHandheldAudio('mortar');
      return;
    }

    if (tool === 'sparkler') {
      // 点亮仙女棒瞬间绽放一圈璀璨星花
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        const elev = (Math.random() - 0.3) * 5.2;
        const spd = 3.2 + Math.random() * 3.8;
        this.fireworks.emitCustomSpark(
          x,
          y,
          z,
          Math.cos(a) * spd,
          elev,
          Math.sin(a) * spd,
          1.0,
          0.88,
          0.52,
          0.48 + Math.random() * 0.35,
          0.72,
          0.92,
          6.5,
          true,
        );
      }
      if (playSound) this.fireworks.playHandheldAudio('sparkler');
      return;
    }

    // 地面火树银花喷泉：在脚前方地面/楼顶摆下一座持续 12s 的喷泉礼花！
    if (this.fountains.length >= 6) {
      const oldest = this.fountains.shift();
      if (oldest) this.scene.remove(oldest.mesh);
    }
    const mesh = createPlacedFountainMesh();
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.fountains.push({
      mesh,
      x,
      y,
      z,
      age: 0,
      maxAge: 12.0,
      emitAcc: 0,
      seed,
    });
    if (playSound) this.fireworks.playHandheldAudio('fountain');
  }

  /** 为正在手持点亮仙女棒的角色（本地或远端）持续喷洒璀璨金星尾迹 */
  public emitSparklerTrail(tipX: number, tipY: number, tipZ: number, dt: number, playSound = false) {
    this.sparklerEmitAcc += dt;
    if (this.sparklerEmitAcc < 0.028) return;
    this.sparklerEmitAcc = 0;
    for (let i = 0; i < 3; i++) {
      const col = i === 0 ? [1.0, 0.94, 0.65] : FOUNTAIN_COLORS[(Math.random() * FOUNTAIN_COLORS.length) | 0];
      this.fireworks.emitCustomSpark(
        tipX + (Math.random() - 0.5) * 0.08,
        tipY + (Math.random() - 0.5) * 0.08,
        tipZ + (Math.random() - 0.5) * 0.08,
        (Math.random() - 0.5) * 3.4,
        1.2 + Math.random() * 2.8,
        (Math.random() - 0.5) * 3.4,
        col[0],
        col[1],
        col[2],
        0.38 + Math.random() * 0.34,
        0.58 + Math.random() * 0.28,
        0.92,
        6.2,
        true,
      );
    }
    if (playSound) this.fireworks.playHandheldAudio('sparkler');
  }

  public update(dt: number, listenerX?: number, listenerZ?: number) {
    if (this.fountains.length === 0) return;
    const safeDt = Math.min(0.05, dt);
    for (let i = this.fountains.length - 1; i >= 0; i--) {
      const f = this.fountains[i];
      f.age += safeDt;
      if (f.age >= f.maxAge) {
        this.scene.remove(f.mesh);
        this.fountains.splice(i, 1);
        continue;
      }
      f.emitAcc += safeDt;
      const intensity = f.age < 1.0 ? f.age : f.age > f.maxAge - 1.5 ? (f.maxAge - f.age) / 1.5 : 1.0;
      if (f.emitAcc >= 0.032) {
        f.emitAcc = 0;
        const burst = Math.max(2, Math.round(5 * intensity));
        for (let k = 0; k < burst; k++) {
          const ang = Math.random() * Math.PI * 2;
          const spread = (0.8 + Math.random() * 2.6) * intensity;
          const col = FOUNTAIN_COLORS[((f.seed + k + ((f.age * 4) | 0)) % FOUNTAIN_COLORS.length + FOUNTAIN_COLORS.length) % FOUNTAIN_COLORS.length];
          this.fireworks.emitCustomSpark(
            f.x,
            f.y + 0.68,
            f.z,
            Math.cos(ang) * spread,
            (10.5 + Math.random() * 7.5) * (0.55 + 0.45 * intensity),
            Math.sin(ang) * spread,
            col[0],
            col[1],
            col[2],
            0.95 + Math.random() * 0.75,
            0.78 + Math.random() * 0.35,
            0.95,
            13.5,
            true,
          );
        }
        if (listenerX !== undefined && listenerZ !== undefined && Math.hypot(listenerX - f.x, listenerZ - f.z) < 28) {
          this.fireworks.playHandheldAudio('fountain');
        }
      }
    }
  }

  public dispose() {
    for (const f of this.fountains) {
      this.scene.remove(f.mesh);
    }
    this.fountains.length = 0;
  }
}
