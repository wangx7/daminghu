import * as THREE from 'three';
import type { FestivalKey } from '@daminghu/shared';
import { sampleTerrain } from './legacy/map_data.js';
import { disposeObject3D } from './threeDispose';

interface AnchorPoint {
  x: number;
  z: number;
  radius: number;
  count: number;
}

// 大明湖 5 大高曝光核心地标节庆锚点（轻装上阵，不铺满荒地）
const FESTIVAL_ANCHORS: readonly AnchorPoint[] = [
  { x: 468, z: -70, radius: 18, count: 14 }, // 超然楼西亲水广场
  { x: 576, z: -70, radius: 18, count: 14 }, // 超然楼东观礼广场
  { x: -217, z: 266, radius: 16, count: 12 }, // 大明湖南门广场
  { x: 2, z: 152, radius: 14, count: 10 }, // 司家码头牌楼
  { x: 75, z: -322, radius: 18, count: 10 }, // 明湖秀北岸看台
];

interface DragonBoatActor {
  group: THREE.Group;
  oars: THREE.Object3D[];
  laneOffset: number;
  phase: number;
  speed: number;
}

interface FloatingLotusLamp {
  x: number;
  z: number;
  phase: number;
  scale: number;
}

const _m4 = new THREE.Matrix4();
const _p3 = new THREE.Vector3();
const _q4 = new THREE.Quaternion();
const _e3 = new THREE.Euler();
const _s3 = new THREE.Vector3();

/**
 * 大明湖五大本土节庆惰性挂载层（春节灯会 / 元旦迎新 / 端午龙舟 / 中秋荷灯 / 国庆华章）：
 * - 非节日状态（festival === 'none'）下 0 Mesh、0 DrawCall、0 内存占用
 * - 切入节日时惰性构建并缓存，切出时释放显存，严格遵守 0 新增常驻 PointLight 性能红线
 */
export class FestivalOverlay {
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();
  private activeFestival: FestivalKey = 'none';
  private activeGroup: THREE.Group | null = null;
  private glowMaterials: THREE.MeshStandardMaterial[] = [];
  private dragonBoats: DragonBoatActor[] = [];
  private lotusLampMesh: THREE.InstancedMesh | null = null;
  private lotusLamps: FloatingLotusLamp[] = [];
  private swayingFlags: THREE.Mesh[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root.name = 'DamingFestivalOverlay';
    this.scene.add(this.root);
  }

  getFestival(): FestivalKey {
    return this.activeFestival;
  }

  setFestival(festival: FestivalKey): void {
    if (festival === this.activeFestival) return;
    this.clearActive();
    this.activeFestival = festival;
    if (festival === 'none') return;

    const grp = new THREE.Group();
    grp.name = `Festival_${festival}`;
    switch (festival) {
      case 'spring_festival':
        this.buildSpringFestival(grp);
        break;
      case 'new_year':
        this.buildNewYear(grp);
        break;
      case 'dragon_boat':
        this.buildDragonBoat(grp);
        break;
      case 'mid_autumn':
        this.buildMidAutumn(grp);
        break;
      case 'national_day':
        this.buildNationalDay(grp);
        break;
    }
    this.activeGroup = grp;
    this.root.add(grp);
  }

  private clearActive(): void {
    if (this.activeGroup) {
      this.root.remove(this.activeGroup);
      disposeObject3D(this.activeGroup);
      this.activeGroup = null;
    }
    this.glowMaterials = [];
    this.dragonBoats = [];
    this.lotusLampMesh = null;
    this.lotusLamps = [];
    this.swayingFlags = [];
  }

  private groundY(x: number, z: number): number {
    const t = sampleTerrain(x, z);
    return t.isWater ? 2.0 : Math.max(2.0, t.height);
  }

  private buildLanternRing(
    grp: THREE.Group,
    bodyHex: number,
    emissiveHex: number,
    trimHex: number,
  ): void {
    const spots: Array<{ x: number; y: number; z: number }> = [];
    for (const a of FESTIVAL_ANCHORS) {
      for (let i = 0; i < a.count; i++) {
        const ang = (i / a.count) * Math.PI * 2;
        const x = a.x + Math.cos(ang) * a.radius;
        const z = a.z + Math.sin(ang) * a.radius;
        const t = sampleTerrain(x, z);
        if (t.isWater) continue;
        // 留出超然楼东西正门中轴视线通廊，避免灯柱挡在正门台阶前
        if (x > 445 && x < 605 && Math.abs(z + 70) < 8.5) continue;
        // 留出南门牌坊南北正门中轴视线通廊
        if (z > 240 && z < 305 && Math.abs(x + 217) < 7.5) continue;
        spots.push({ x, y: Math.max(2, t.height), z });
      }
    }
    if (spots.length === 0) return;

    const poleGeo = new THREE.BoxGeometry(0.24, 5.2, 0.24);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x6b211a, roughness: 0.78 });
    const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, spots.length);

    const bodyGeo = new THREE.BoxGeometry(0.86, 1.05, 0.86);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: bodyHex,
      emissive: new THREE.Color(emissiveHex),
      emissiveIntensity: 0.45,
      roughness: 0.42,
    });
    this.glowMaterials.push(bodyMat);
    const bodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, spots.length);

    const capGeo = new THREE.BoxGeometry(0.62, 0.22, 0.62);
    const capMat = new THREE.MeshStandardMaterial({ color: trimHex, roughness: 0.35, metalness: 0.45 });
    const capInst = new THREE.InstancedMesh(capGeo, capMat, spots.length);

    spots.forEach((sp, i) => {
      _m4.makeTranslation(sp.x, sp.y + 2.6, sp.z);
      poleInst.setMatrixAt(i, _m4);
      _m4.makeTranslation(sp.x, sp.y + 4.85, sp.z);
      bodyInst.setMatrixAt(i, _m4);
      _m4.makeTranslation(sp.x, sp.y + 5.45, sp.z);
      capInst.setMatrixAt(i, _m4);
    });
    poleInst.instanceMatrix.needsUpdate = true;
    bodyInst.instanceMatrix.needsUpdate = true;
    capInst.instanceMatrix.needsUpdate = true;
    grp.add(poleInst, bodyInst, capInst);
  }

  /** 1. 春节（迎春花灯会）：大红灯笼阵 + 双广场大型朱红鎏金花灯塔 */
  private buildSpringFestival(grp: THREE.Group): void {
    this.buildLanternRing(grp, 0xdc2626, 0xff5a1f, 0xfbbf24);

    const towerMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.65 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.55 });
    const coreGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: new THREE.Color(0xff6b2b),
      emissiveIntensity: 0.65,
      roughness: 0.35,
    });
    this.glowMaterials.push(coreGlowMat);

    // 对称分列于超然楼广场南北两侧与南门广场东西两侧，框景而不遮挡正门中轴
    for (const [tx, tz] of [
      [476, -86],
      [476, -54],
      [-204, 258],
      [-230, 258],
    ]) {
      const y = this.groundY(tx, tz);
      const tower = new THREE.Group();
      tower.position.set(tx, y, tz);

      const base = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.0, 4.4), towerMat);
      base.position.y = 0.5;
      const mid = new THREE.Mesh(new THREE.BoxGeometry(3.1, 3.2, 3.1), coreGlowMat);
      mid.position.y = 2.6;
      const eave = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.45, 4.8), goldMat);
      eave.position.y = 4.35;
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.2, 2.1), coreGlowMat);
      top.position.y = 5.6;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(1.8, 1.8, 4), goldMat);
      spire.rotation.y = Math.PI / 4;
      spire.position.y = 7.5;
      tower.add(base, mid, eave, top, spire);
      grp.add(tower);
    }
  }

  /** 2. 元旦（鎏金迎新）：蓝金星光迎新灯柱 + 超然楼广场迎新拱门 */
  private buildNewYear(grp: THREE.Group): void {
    this.buildLanternRing(grp, 0xfde68a, 0xf59e0b, 0x38bdf8);

    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.45, metalness: 0.3 });
    const goldGlow = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: new THREE.Color(0xfbbf24),
      emissiveIntensity: 0.7,
      roughness: 0.25,
      metalness: 0.5,
    });
    this.glowMaterials.push(goldGlow);

    const ax = 576;
    const az = -70;
    const ay = this.groundY(ax, az);
    const arch = new THREE.Group();
    arch.position.set(ax, ay, az);
    const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.9, 7.2, 0.9), pillarMat);
    leftP.position.set(0, 3.6, -5.2);
    const rightP = new THREE.Mesh(new THREE.BoxGeometry(0.9, 7.2, 0.9), pillarMat);
    rightP.position.set(0, 3.6, 5.2);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.3, 11.8), goldGlow);
    beam.position.set(0, 7.4, 0);
    arch.add(leftP, rightP, beam);
    grp.add(arch);
  }

  /** 3. 端午节（大明湖龙舟大赛）：主湖 3 艘动态划行彩绘龙舟 + 码头彩旗 */
  private buildDragonBoat(grp: THREE.Group): void {
    const palettes = [
      { hull: 0xc81e1e, trim: 0xfbbf24, oar: 0xfef08a, laneOffset: -18, phase: 0.0, speed: 9.8 },
      { hull: 0x0f766e, trim: 0xf59e0b, oar: 0x99f6e4, laneOffset: 0, phase: 0.22, speed: 10.4 },
      { hull: 0x1d4ed8, trim: 0xfacc15, oar: 0xbfdbfe, laneOffset: 18, phase: 0.46, speed: 9.5 },
    ];

    const headGeo = new THREE.BoxGeometry(1.2, 1.3, 2.0);
    const hullGeo = new THREE.BoxGeometry(1.75, 0.72, 13.5);
    const tailGeo = new THREE.BoxGeometry(0.7, 1.9, 1.2);
    const drummerGeo = new THREE.BoxGeometry(0.75, 1.15, 0.75);
    const oarGeo = new THREE.BoxGeometry(0.14, 0.14, 2.2);

    for (const cfg of palettes) {
      const boat = new THREE.Group();
      const hullMat = new THREE.MeshStandardMaterial({ color: cfg.hull, roughness: 0.58 });
      const trimMat = new THREE.MeshStandardMaterial({ color: cfg.trim, roughness: 0.35, metalness: 0.35 });
      const oarMat = new THREE.MeshStandardMaterial({ color: cfg.oar, roughness: 0.65 });

      const hull = new THREE.Mesh(hullGeo, hullMat);
      hull.position.y = 0.36;
      const head = new THREE.Mesh(headGeo, trimMat);
      head.position.set(0, 1.18, 7.2);
      const tail = new THREE.Mesh(tailGeo, trimMat);
      tail.position.set(0, 1.35, -7.0);
      tail.rotation.x = -0.35;
      const drum = new THREE.Mesh(drummerGeo, trimMat);
      drum.position.set(0, 1.1, 4.6);
      boat.add(hull, head, tail, drum);

      const oars: THREE.Object3D[] = [];
      for (let row = 0; row < 5; row++) {
        const rz = 2.8 - row * 1.9;
        for (const side of [-1, 1]) {
          const pivot = new THREE.Group();
          pivot.position.set(side * 0.95, 0.68, rz);
          const oar = new THREE.Mesh(oarGeo, oarMat);
          oar.rotation.y = side * (Math.PI / 2);
          oar.position.set(side * 0.95, -0.32, 0);
          pivot.add(oar);
          boat.add(pivot);
          oars.push(pivot);
        }
      }
      grp.add(boat);
      this.dragonBoats.push({
        group: boat,
        oars,
        laneOffset: cfg.laneOffset,
        phase: cfg.phase,
        speed: cfg.speed,
      });
    }

    // 司家码头与明湖秀看台彩旗点缀
    this.buildFestivalFlags(grp, [0xdc2626, 0xf59e0b, 0x10b981, 0x2563eb], 24);
  }

  /** 4. 中秋节（明湖秋月）：72 盏发光体素莲花河灯随波漂浮于近岸开放水面 */
  private buildMidAutumn(grp: THREE.Group): void {
    const centers = [
      { x: 0, z: 32, r: 44 }, // 历下亭南岸水域
      { x: 430, z: -70, r: 52 }, // 超然楼西湖面
      { x: -195, z: 135, r: 45 }, // 南门码头水域
      { x: 75, z: -265, r: 52 }, // 明湖秀北岸水域
      { x: -465, z: -235, r: 42 }, // 铁公祠小沧浪
    ];

    const lamps: FloatingLotusLamp[] = [];
    for (let ci = 0; ci < centers.length; ci++) {
      const c = centers[ci];
      for (let k = 0; k < 22; k++) {
        const ang = (k / 22) * Math.PI * 2 + ci * 0.7;
        const rad = 8 + ((k * 37 + ci * 13) % 100) / 100 * (c.r - 8);
        const x = c.x + Math.cos(ang) * rad;
        const z = c.z + Math.sin(ang) * rad;
        if (!sampleTerrain(x, z).isWater) continue;
        lamps.push({ x, z, phase: ang * 2.1 + k * 0.63, scale: 0.75 + (k % 4) * 0.14 });
        if (lamps.length >= 72) break;
      }
      if (lamps.length >= 72) break;
    }

    if (lamps.length === 0) return;
    const lampGeo = new THREE.CylinderGeometry(0.45, 0.28, 0.34, 6);
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xffc8dc,
      emissive: new THREE.Color(0xff9e3d),
      emissiveIntensity: 0.95,
      roughness: 0.35,
    });
    this.glowMaterials.push(lampMat);
    const inst = new THREE.InstancedMesh(lampGeo, lampMat, lamps.length);
    inst.frustumCulled = false;
    grp.add(inst);
    this.lotusLampMesh = inst;
    this.lotusLamps = lamps;
  }

  /** 5. 国庆节（金秋华章）：迎风红旗阵 + 超然楼广场大型立体菊花花坛 */
  private buildNationalDay(grp: THREE.Group): void {
    this.buildFestivalFlags(grp, [0xdc2626], 36);

    // 超然楼东观礼广场大型多层金秋立体花坛
    const fx = 576;
    const fz = -70;
    const fy = this.groundY(fx, fz);
    const mound = new THREE.Group();
    mound.position.set(fx, fy, fz);
    const tiers = [
      { r: 5.4, h: 0.75, y: 0.38, hex: 0x3f8f3f },
      { r: 4.1, h: 0.85, y: 1.15, hex: 0xea580c },
      { r: 2.8, h: 0.85, y: 1.95, hex: 0xfacc15 },
      { r: 1.4, h: 0.9, y: 2.75, hex: 0xdc2626 },
    ];
    for (const tier of tiers) {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(tier.r * 0.85, tier.r, tier.h, 8),
        new THREE.MeshStandardMaterial({ color: tier.hex, roughness: 0.72 }),
      );
      mesh.position.y = tier.y;
      mound.add(mesh);
    }
    grp.add(mound);
  }

  private buildFestivalFlags(grp: THREE.Group, colors: number[], maxCount: number): void {
    const poleGeo = new THREE.BoxGeometry(0.16, 5.6, 0.16);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.35, metalness: 0.55 });
    const flagGeo = new THREE.BoxGeometry(1.85, 1.15, 0.08);
    const flagMats = colors.map(
      (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.62 }),
    );

    let placed = 0;
    for (const a of FESTIVAL_ANCHORS) {
      const n = Math.min(a.count, Math.ceil(maxCount / FESTIVAL_ANCHORS.length));
      for (let i = 0; i < n && placed < maxCount; i++) {
        const ang = (i / n) * Math.PI * 2 + 0.3;
        const x = a.x + Math.cos(ang) * (a.radius + 2);
        const z = a.z + Math.sin(ang) * (a.radius + 2);
        const t = sampleTerrain(x, z);
        if (t.isWater) continue;
        const y = Math.max(2, t.height);

        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(x, y + 2.8, z);
        const flag = new THREE.Mesh(flagGeo, flagMats[placed % flagMats.length]);
        flag.position.set(x + 0.95, y + 4.95, z);
        grp.add(pole, flag);
        this.swayingFlags.push(flag);
        placed++;
      }
    }
  }

  update(dt: number, elapsed: number, lampFactor: number): void {
    if (this.activeFestival === 'none') return;

    // 夜晚花灯与莲花河灯柔和提亮（白天保持温润质感）
    const glow = 0.25 + lampFactor * 1.15;
    for (let i = 0; i < this.glowMaterials.length; i++) {
      this.glowMaterials[i].emissiveIntensity = glow;
    }

    // 端午龙舟沿主湖宽阔东西椭圆形水航道劈波竞渡
    if (this.dragonBoats.length > 0) {
      for (const db of this.dragonBoats) {
        db.phase = (db.phase + (dt * db.speed) / 480) % 1;
        const theta = db.phase * Math.PI * 2;
        const rx = 185 + db.laneOffset * 0.4;
        const rz = 44 + db.laneOffset * 0.45;
        const cx = -95;
        const cz = -145;
        const x = cx + Math.cos(theta) * rx;
        const z = cz + Math.sin(theta) * rz;
        const dx = -Math.sin(theta) * rx;
        const dz = Math.cos(theta) * rz;
        const yaw = Math.atan2(dx, dz);
        db.group.position.set(x, 0.08 + Math.sin(elapsed * 4.5 + db.laneOffset) * 0.06, z);
        db.group.rotation.y = yaw;
        const stroke = Math.sin(elapsed * 6.8 + db.laneOffset * 0.2);
        for (let oi = 0; oi < db.oars.length; oi++) {
          db.oars[oi].rotation.x = stroke * 0.58;
        }
      }
    }

    // 中秋莲花河灯随波轻晃
    if (this.lotusLampMesh && this.lotusLamps.length > 0) {
      for (let i = 0; i < this.lotusLamps.length; i++) {
        const l = this.lotusLamps[i];
        const wx = l.x + Math.sin(elapsed * 0.35 + l.phase) * 0.55;
        const wz = l.z + Math.cos(elapsed * 0.28 + l.phase) * 0.55;
        const wy = 0.16 + Math.sin(elapsed * 2.2 + l.phase) * 0.045;
        _p3.set(wx, wy, wz);
        _e3.set(0, elapsed * 0.2 + l.phase, 0);
        _q4.setFromEuler(_e3);
        _s3.setScalar(l.scale);
        _m4.compose(_p3, _q4, _s3);
        this.lotusLampMesh.setMatrixAt(i, _m4);
      }
      this.lotusLampMesh.instanceMatrix.needsUpdate = true;
    }

    // 国庆/端午红旗彩旗微风摆动
    if (this.swayingFlags.length > 0) {
      for (let i = 0; i < this.swayingFlags.length; i++) {
        this.swayingFlags[i].rotation.y = Math.sin(elapsed * 3.4 + i * 0.7) * 0.22;
      }
    }
  }

  dispose(): void {
    this.clearActive();
    this.scene.remove(this.root);
  }
}
