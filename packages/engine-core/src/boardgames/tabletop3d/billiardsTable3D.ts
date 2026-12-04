import * as THREE from 'three';
import {
  BILLIARDS,
  BILLIARDS_POCKETS,
  createBilliardsState,
  deserializeBilliardsState,
  finishShot,
  pickBilliardsAiShot,
  remainingOfGroup,
  serializeBilliardsState,
  stepBilliards,
  strikeCue,
  type BilliardsGroup,
  type BilliardsState,
  type ShotRecord,
} from '../engines/billiardsEngine';
import { disposeObject3D } from '../../threeDispose';
import {
  createSeatedGuofengCompanion,
  formatMatchDuration,
  getStoolLocalXZ,
  keepAliveGeo,
  keepAliveMat,
  type SeatedCompanionHandle,
} from './boardHelpers';
import { getBilliardBallTexture } from './tileTextures';
import type {
  ITabletop3DGame,
  TabletopCallbacks,
  TabletopCameraMode,
  TabletopHudSnapshot,
  TabletopMultiplayerContext,
  TabletopSettlementSummary,
} from './types';

const { L, W, R } = BILLIARDS;
const FELT_Y = 0.082;
const TABLE_DROP = 0.22;
const FLOOR_Y = -(1.0 - TABLE_DROP);
const BALL_Y = FELT_Y + R;
const RAIL_W = 0.15;
const AIM_DRAG_SENS = 0.45;

const BALL_GEO = keepAliveGeo(new THREE.SphereGeometry(R, 48, 32));
const BALL_SHADOW_GEO = keepAliveGeo(new THREE.CircleGeometry(R * 1.15, 16).rotateX(-Math.PI / 2));
const SHADOW_MAT = keepAliveMat(new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }));
const GUIDE_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
);
const TARGET_GUIDE_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
);
const GHOST_GEO = keepAliveGeo(new THREE.RingGeometry(R * 0.82, R * 1.08, 28).rotateX(-Math.PI / 2));
const LINE_GEO = keepAliveGeo(new THREE.PlaneGeometry(1, 0.01).rotateX(-Math.PI / 2));

const ballMatCache = new Map<number, THREE.MeshPhysicalMaterial>();
function getBallMat(id: number): THREE.MeshPhysicalMaterial {
  const cached = ballMatCache.get(id);
  if (cached) return cached;
  const tex = getBilliardBallTexture(id);
  const mat = keepAliveMat(
    new THREE.MeshPhysicalMaterial({
      ...(tex ? { map: tex } : { color: id === 0 ? 0xffffff : id === 8 ? 0x111111 : 0xdc2626 }),
      roughness: 0.08,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
    }),
  );
  ballMatCache.set(id, mat);
  return mat;
}

interface BallVisual {
  mesh: THREE.Mesh;
  shadow: THREE.Mesh;
  lastX: number;
  lastZ: number;
  sink: { t: number; from: THREE.Vector3; to: THREE.Vector3; rackSlot: number } | null;
  inRack: boolean;
}

const GROUP_LABEL: Record<BilliardsGroup, string> = { solid: '全色球 1-7', stripe: '花色球 9-15' };

export class BilliardsTable3D implements ITabletop3DGame {
  public readonly kind = 'billiards' as const;
  public readonly root = new THREE.Group();

  private state: BilliardsState = createBilliardsState();
  private rec: ShotRecord | null = null;
  private acc = 0;
  private vsAi = true;
  private mp: TabletopMultiplayerContext | null = null;
  private callbacks: TabletopCallbacks;
  private matchSeq = 1;
  private startedAt = Date.now();
  private endedAt: number | null = null;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private aiThinking = false;

  private aimAngle = Math.PI;
  private power = 0.55;
  private shotAnim: { t: number; angle: number; power: number; dur: number } | null = null;
  private shotSeq = 0;
  private lastSeenShotSeq = 0;

  // 瞄准拖拽与镜头模式
  private camMode: TabletopCameraMode = 'scenic';
  private dragging = false;
  private dragLastNdcX = 0;
  private dragLastNdcY = 0;
  private dragMovedNdc = 0;
  private dragStartTable: THREE.Vector3 | null = null;

  private table = new THREE.Group();
  private felt: THREE.Mesh;
  private balls: BallVisual[] = [];
  private cueRig = new THREE.Group();
  private cueTip: THREE.Group = new THREE.Group();
  private aimLine: THREE.Mesh;
  private targetLine: THREE.Mesh;
  private ghostRing: THREE.Mesh;
  private companion: SeatedCompanionHandle;
  private rackCount = 0;
  private lastSfxAt = 0;
  private _raycaster = new THREE.Raycaster();
  private _ndc = new THREE.Vector2();
  private _plane = new THREE.Plane();
  private _tmp = new THREE.Vector3();
  private _tmpN = new THREE.Vector3();
  private _tmpQ = new THREE.Quaternion();
  private _tmpAxis = new THREE.Vector3();
  private _camPos = new THREE.Vector3();
  private _camLook = new THREE.Vector3();

  constructor(callbacks: TabletopCallbacks) {
    this.callbacks = callbacks;
    this.root.name = 'table3d_billiards';
    this.table.name = 'billiards_table_group';
    this.table.position.y = -TABLE_DROP;
    this.root.add(this.table);
    this.buildTable();

    this.felt = this.table.getObjectByName('billiards_felt') as THREE.Mesh;

    // 彩球
    for (const b of this.state.balls) {
      const mesh = new THREE.Mesh(BALL_GEO, getBallMat(b.id));
      mesh.position.set(b.x, BALL_Y, b.z);
      const shadow = new THREE.Mesh(BALL_SHADOW_GEO, SHADOW_MAT);
      shadow.position.set(b.x, FELT_Y + 0.002, b.z);
      this.table.add(shadow, mesh);
      this.balls.push({ mesh, shadow, lastX: b.x, lastZ: b.z, sink: null, inRack: false });
    }

    // 球杆（杆尖在局部原点，沿 -X 延伸；经典枫木+乌木+黄铜接环）
    const stickMat = new THREE.MeshStandardMaterial({ color: 0xe8d3a8, roughness: 0.36, metalness: 0.08 });
    const stickDark = new THREE.MeshStandardMaterial({ color: 0x1c1410, roughness: 0.42, metalness: 0.12 });
    const tipMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.65, metalness: 0.0 });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0125, 0.62, 12).rotateZ(Math.PI / 2), stickMat);
    shaft.position.x = -0.31 - 0.006;
    const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0185, 0.52, 12).rotateZ(Math.PI / 2), stickDark);
    butt.position.x = -0.62 - 0.26;
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0068, 0.014, 10).rotateZ(Math.PI / 2), tipMat);
    tip.position.x = -0.002;
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0135, 0.0135, 0.02, 12).rotateZ(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.8, roughness: 0.3 }),
    );
    ring.position.x = -0.62;
    this.cueTip.add(shaft, butt, tip, ring);
    this.cueTip.rotation.z = 0.1;
    this.cueRig.add(this.cueTip);
    this.table.add(this.cueRig);

    // 瞄准辅助
    this.aimLine = new THREE.Mesh(LINE_GEO, GUIDE_MAT);
    this.targetLine = new THREE.Mesh(LINE_GEO, TARGET_GUIDE_MAT);
    this.ghostRing = new THREE.Mesh(GHOST_GEO, GUIDE_MAT);
    for (const m of [this.aimLine, this.targetLine, this.ghostRing]) {
      m.visible = false;
      m.renderOrder = 5;
      this.table.add(m);
    }

    const [cx, cz] = getStoolLocalXZ(3);
    this.companion = createSeatedGuofengCompanion(3, cx, cz, 'summer_lotus');
    this.root.add(this.companion.group);

    this.syncVisualsImmediate();
    this.scheduleAiIfNeeded();
  }

  // ---------------------------------------------------------------- 球台建模（经典实木落地台球桌 + 吊灯）
  private buildTable() {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a2412, roughness: 0.45, metalness: 0.1 });
    const feltMat = new THREE.MeshStandardMaterial({
      color: 0x11804e,
      roughness: 0.95,
      metalness: 0.0,
      emissive: new THREE.Color(0x0a3d26),
      emissiveIntensity: 0.12,
    });
    const cushionMat = new THREE.MeshStandardMaterial({ color: 0x0d6b42, roughness: 0.82 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.8, roughness: 0.3 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x1b120b, roughness: 0.78, metalness: 0.05, side: THREE.DoubleSide });
    const diamondMat = new THREE.MeshStandardMaterial({ color: 0xf3ede0, roughness: 0.35, metalness: 0.05 });
    const pocketMat = new THREE.MeshBasicMaterial({ color: 0x030712 });

    const outerW = (L + RAIL_W) * 2;
    const outerD = (W + RAIL_W) * 2;
    const base = new THREE.Mesh(new THREE.BoxGeometry(outerW, 0.07, outerD), woodMat);
    base.position.y = 0.035;
    this.table.add(base);

    // 实木裙板
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(outerW, 0.2, outerD), woodMat);
    skirt.position.y = -0.1;
    this.table.add(skirt);

    // 6 条落地实木桌腿（四角 + 两条长边中点）与脚垫块
    const legH = -0.2 - FLOOR_Y;
    const legY = (-0.2 + FLOOR_Y) / 2;
    const legGeo = new THREE.BoxGeometry(0.16, legH, 0.16);
    const padGeo = new THREE.BoxGeometry(0.21, 0.04, 0.21);
    const legX = outerW / 2 - 0.14;
    const legZ = outerD / 2 - 0.14;
    for (const lx of [-legX, 0, legX]) {
      for (const lz of [-legZ, legZ]) {
        const leg = new THREE.Mesh(legGeo, woodMat);
        leg.position.set(lx, legY, lz);
        const pad = new THREE.Mesh(padGeo, brassMat);
        pad.position.set(lx, FLOOR_Y + 0.02, lz);
        this.table.add(leg, pad);
      }
    }

    const felt = new THREE.Mesh(new THREE.BoxGeometry(L * 2 + 0.04, 0.012, W * 2 + 0.04), feltMat);
    felt.name = 'billiards_felt';
    felt.position.y = FELT_Y - 0.006;
    this.table.add(felt);

    // 四面实木边框
    const railH = 0.07;
    const railY = FELT_Y + railH / 2 - 0.004;
    const mk = (w: number, d: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, railH, d), woodMat);
      m.position.set(x, railY, z);
      this.table.add(m);
    };
    mk(outerW, RAIL_W, 0, -(W + RAIL_W / 2));
    mk(outerW, RAIL_W, 0, W + RAIL_W / 2);
    mk(RAIL_W, W * 2, -(L + RAIL_W / 2), 0);
    mk(RAIL_W, W * 2, L + RAIL_W / 2, 0);

    // 四角黄铜包角
    const cornerGeo = new THREE.BoxGeometry(RAIL_W + 0.03, railH + 0.006, RAIL_W + 0.03);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const corner = new THREE.Mesh(cornerGeo, brassMat);
        corner.position.set(sx * (outerW / 2 - (RAIL_W + 0.03) / 2 + 0.004), railY + 0.001, sz * (outerD / 2 - (RAIL_W + 0.03) / 2 + 0.004));
        this.table.add(corner);
      }
    }

    // 橡胶库边（避开袋口，经典绒面绿）
    const cushH = 0.026;
    const cy = FELT_Y + cushH / 2;
    const addCushion = (len: number, x: number, z: number, horizontal: boolean) => {
      const geo = new THREE.BoxGeometry(horizontal ? len : 0.05, cushH, horizontal ? 0.05 : len);
      const m = new THREE.Mesh(geo, cushionMat);
      m.position.set(x, cy, z);
      this.table.add(m);
    };
    const mouthC = 0.13;
    const mouthM = 0.1;
    const halfSeg = L - mouthC - mouthM;
    for (const sz of [-1, 1]) {
      addCushion(halfSeg, -(mouthM + halfSeg / 2), sz * (W + 0.025), true);
      addCushion(halfSeg, mouthM + halfSeg / 2, sz * (W + 0.025), true);
    }
    const endSeg = W * 2 - mouthC * 2;
    addCushion(endSeg, -(L + 0.025), 0, false);
    addCushion(endSeg, L + 0.025, 0, false);

    // 袋口（皮革开口袋杯 + 黑洞底盘 + 黄铜圈）
    for (const p of BILLIARDS_POCKETS) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.85, p.r * 0.72, 0.12, 24, 1, true), leatherMat);
      cup.position.set(p.x, FELT_Y + 0.073 - 0.06, p.z);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(p.r * 0.82, 24).rotateX(-Math.PI / 2), pocketMat);
      hole.position.set(p.x, FELT_Y + 0.004, p.z);
      const gr = new THREE.Mesh(new THREE.TorusGeometry(p.r * 0.84, 0.0075, 8, 24).rotateX(Math.PI / 2), brassMat);
      gr.position.set(p.x, FELT_Y + 0.075, p.z);
      this.table.add(cup, hole, gr);
    }

    // 台面落点与珍珠白菱形标
    const spotMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.65 });
    for (const sx of [-L / 2, L / 2 + 0.1]) {
      const sp = new THREE.Mesh(new THREE.CircleGeometry(0.012, 12).rotateX(-Math.PI / 2), spotMat);
      sp.position.set(sx, FELT_Y + 0.003, 0);
      this.table.add(sp);
    }
    const dia = new THREE.OctahedronGeometry(0.011, 0);
    dia.scale(1, 0.35, 1);
    for (let i = 1; i <= 3; i++) {
      for (const sz of [-1, 1]) {
        for (const sx of [-1, 1]) {
          const d = new THREE.Mesh(dia, diamondMat);
          d.position.set(sx * (i * 0.28 + 0.08), railY + railH / 2 + 0.002, sz * (W + RAIL_W / 2));
          this.table.add(d);
        }
      }
    }

    // 经典墨绿长方形台球吊灯 + 暖白内衬 + 双吊杆 + 点光源
    const shadeMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.42, metalness: 0.25 });
    const shade = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.32), shadeMat);
    shade.position.set(0, FELT_Y + 1.05, 0);
    const bulbPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.42, 0.26).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfff4d6 }),
    );
    bulbPlane.position.set(0, FELT_Y + 0.998, 0);
    const rodGeo = new THREE.CylinderGeometry(0.012, 0.012, 1.6, 8);
    for (const rx of [-0.45, 0.45]) {
      const rod = new THREE.Mesh(rodGeo, brassMat);
      rod.position.set(rx, FELT_Y + 1.05 + 0.8, 0);
      this.table.add(rod);
    }
    const lampLight = new THREE.PointLight(0xfff1d6, 2.0, 4.5, 1.6);
    lampLight.position.set(0, FELT_Y + 0.95, 0);
    this.table.add(shade, bulbPlane, lampLight);
  }

  // ---------------------------------------------------------------- 逻辑辅助
  private get mySeat(): number {
    return this.mp?.enabled ? this.mp.mySeat : 0;
  }

  private isPlayerHuman(p: 0 | 1): boolean {
    if (this.mp?.enabled) return this.mp.humanSeats.includes(p);
    return p === 0 || !this.vsAi;
  }

  private isMyTurnToShoot(): boolean {
    if (this.state.phase !== 'aiming' || this.state.winner !== null) return false;
    if (this.shotAnim || this.aiThinking) return false;
    if (this.mp?.enabled) return this.mp.mySeat === this.state.turn;
    return this.state.turn === 0 || !this.vsAi;
  }

  private playerName(p: 0 | 1): string {
    if (this.mp?.enabled && this.mp.seatNames?.[p]) return this.mp.seatNames[p];
    if (!this.mp?.enabled && !this.vsAi) return p === 0 ? '甲方' : '乙方';
    return p === this.mySeat ? '你' : p === 1 ? '星河茶友' : '对手';
  }

  private syncVisualsImmediate() {
    this.rackCount = 0;
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.state.balls[i];
      const v = this.balls[i];
      v.sink = null;
      v.inRack = false;
      v.mesh.visible = !b.pocketed;
      v.shadow.visible = !b.pocketed;
      v.mesh.scale.setScalar(1);
      if (b.pocketed) {
        this.placeInRack(v, this.rackCount++);
      } else {
        v.mesh.position.set(b.x, BALL_Y, b.z);
        v.shadow.position.set(b.x, FELT_Y + 0.002, b.z);
      }
      v.lastX = b.x;
      v.lastZ = b.z;
    }
  }

  private rackPos(slot: number): THREE.Vector3 {
    // 落袋球沿近侧边框外整齐排列
    return new THREE.Vector3(-L + 0.08 + slot * (R * 2.2), 0.04 + R, W + RAIL_W + 0.13);
  }

  private placeInRack(v: BallVisual, slot: number) {
    const p = this.rackPos(slot);
    v.mesh.visible = true;
    v.mesh.scale.setScalar(0.92);
    v.mesh.position.copy(p);
    v.shadow.visible = false;
    v.inRack = true;
  }

  private sfx(kind: 'ball_hit' | 'ball_cushion' | 'pocket', intensity: number) {
    const now = Date.now();
    if (kind !== 'pocket' && (intensity < 0.08 || now - this.lastSfxAt < 38)) return;
    this.lastSfxAt = now;
    this.callbacks.onPlaySfx?.(kind);
  }

  // ---------------------------------------------------------------- 出杆
  private clearAiTimer() {
    if (this.aiTimer !== null) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
    this.aiThinking = false;
  }

  private scheduleAiIfNeeded() {
    this.clearAiTimer();
    if (this.state.phase !== 'aiming' || this.state.winner !== null) return;
    if (this.mp?.enabled && !this.mp.isHost) return;
    if (this.isPlayerHuman(this.state.turn)) return;
    this.aiThinking = true;
    this.callbacks.onHudChange();
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      if (this.state.phase !== 'aiming' || this.isPlayerHuman(this.state.turn)) {
        this.aiThinking = false;
        return;
      }
      const shot = pickBilliardsAiShot(this.state);
      this.aimAngle = shot.angle;
      this.power = shot.power;
      this.callbacks.onHudChange();
      this.aiTimer = setTimeout(() => {
        this.aiTimer = null;
        this.aiThinking = false;
        this.beginShot(shot.angle, shot.power);
      }, 700);
    }, 750);
  }

  private beginShot(angle: number, power: number) {
    if (this.state.phase !== 'aiming' || this.shotAnim) return;
    this.dragging = false;
    this.dragStartTable = null;
    this.dragMovedNdc = 0;
    this.shotAnim = { t: 0, angle, power, dur: 0.16 + (1 - power) * 0.06 };
    this.aimAngle = angle;
    this.callbacks.onHudChange();
  }

  private fireShot(angle: number, power: number) {
    if (this.mp?.enabled && this.mp.isHost) {
      this.shotSeq++;
      this.mp.onPushState?.({ ...(serializeBilliardsState(this.state) as object), _shot: { angle, power, seq: this.shotSeq } });
    }
    const rec = strikeCue(this.state, angle, power);
    if (!rec) return;
    this.rec = rec;
    this.acc = 0;
    this.sfx('ball_hit', 1);
    this.callbacks.onHudChange();
  }

  private requestShot(angle: number, power: number) {
    if (!this.isMyTurnToShoot()) return;
    if (this.mp?.enabled && !this.mp.isHost) {
      this.shotAnim = null;
      this.mp.onSendAction?.({ angle, power });
      return;
    }
    this.beginShot(angle, power);
  }

  private finishRolling() {
    const rec = this.rec;
    this.rec = null;
    for (const b of this.state.balls) {
      b.vx = 0;
      b.vz = 0;
    }
    if (!rec) {
      this.state.phase = 'aiming';
      return;
    }
    finishShot(this.state, rec);
    if (this.state.phase === 'ended') {
      this.endedAt = Date.now();
      const me = (this.mp?.enabled ? this.mp.mySeat : 0) as number;
      const won = this.state.winner === me || (!this.mp?.enabled && !this.vsAi);
      this.callbacks.onPlaySfx?.(won ? 'win' : 'lose');
      this.callbacks.onBanter(`🎱 ${this.playerName(this.state.winner ?? 0)} 清台获胜！`);
      this.companion.cheer();
    } else {
      // 对局继续时把母球放回（犯规后自动摆球）
      this.syncCueIfRespawn();
      // 轮到玩家时把瞄准方向对准最近目标球
      if (this.isPlayerHuman(this.state.turn)) this.autoAimNearest();
    }
    if (this.mp?.enabled && this.mp.isHost) {
      this.mp.onPushState?.(serializeBilliardsState(this.state));
    }
    this.callbacks.onHudChange();
    this.scheduleAiIfNeeded();
  }

  private syncCueIfRespawn() {
    const b = this.state.balls[0];
    const v = this.balls[0];
    if (!b.pocketed && v.inRack) {
      // 母球被罚回台面
      v.inRack = false;
      this.rackCount = Math.max(0, this.rackCount - 1);
      v.sink = null;
      v.mesh.visible = true;
      v.mesh.scale.setScalar(1);
      v.shadow.visible = true;
      v.mesh.position.set(b.x, BALL_Y, b.z);
      v.lastX = b.x;
      v.lastZ = b.z;
    }
  }

  private autoAimNearest() {
    const cue = this.state.balls[0];
    let best: { d: number; a: number } | null = null;
    for (const b of this.state.balls) {
      if (b.id === 0 || b.pocketed) continue;
      const d = Math.hypot(b.x - cue.x, b.z - cue.z);
      if (!best || d < best.d) best = { d, a: Math.atan2(b.z - cue.z, b.x - cue.x) };
    }
    if (best) this.aimAngle = best.a;
  }

  // ---------------------------------------------------------------- 交互
  public getInteractiveObjects(): THREE.Object3D[] {
    return [this.felt];
  }

  public handleRaycastHit(_hit: THREE.Object3D, hitPointLocal?: THREE.Vector3): void {
    if (!hitPointLocal || !this.isMyTurnToShoot()) return;
    const cue = this.state.balls[0];
    const dx = hitPointLocal.x - cue.x;
    const dz = hitPointLocal.z - cue.z;
    if (Math.hypot(dx, dz) < R * 1.5) return;
    this.aimAngle = Math.atan2(dz, dx);
    this.callbacks.onPlaySfx?.('card_select');
    this.callbacks.onHudChange();
  }

  private pointerToTable(ndcX: number, ndcY: number, camera: THREE.Camera, out: THREE.Vector3): boolean {
    this.table.updateWorldMatrix(true, false);
    this._ndc.set(ndcX, ndcY);
    this._raycaster.setFromCamera(this._ndc, camera);
    this._tmpN.set(0, 1, 0).transformDirection(this.table.matrixWorld);
    this._tmp.set(0, FELT_Y + R, 0);
    this.table.localToWorld(this._tmp);
    this._plane.setFromNormalAndCoplanarPoint(this._tmpN, this._tmp);
    const hit = this._raycaster.ray.intersectPlane(this._plane, this._tmp);
    if (!hit) return false;
    out.copy(this._tmp);
    this.table.worldToLocal(out);
    return true;
  }

  public beginDragSelect(ndcX: number, ndcY: number, camera: THREE.Camera): boolean {
    if (!this.isMyTurnToShoot()) return false;
    this.dragging = true;
    this.dragLastNdcX = ndcX;
    this.dragLastNdcY = ndcY;
    this.dragMovedNdc = 0;
    const p = new THREE.Vector3();
    if (this.pointerToTable(ndcX, ndcY, camera, p) && Math.abs(p.x) <= L + 0.12 && Math.abs(p.z) <= W + 0.12) {
      this.dragStartTable = p;
    } else {
      this.dragStartTable = null;
    }
    return true;
  }

  public updateDragSelect(ndcX: number, ndcY: number, camera: THREE.Camera): void {
    if (!this.dragging) return;
    this.dragMovedNdc += Math.abs(ndcX - this.dragLastNdcX) + Math.abs(ndcY - this.dragLastNdcY);
    if (this.camMode === 'topdown') {
      if (this.pointerToTable(ndcX, ndcY, camera, this._tmp)) {
        const cue = this.state.balls[0];
        const dx = this._tmp.x - cue.x;
        const dz = this._tmp.z - cue.z;
        if (Math.hypot(dx, dz) > R * 1.5) {
          this.aimAngle = Math.atan2(dz, dx);
        }
      }
    } else {
      this.aimAngle += (ndcX - this.dragLastNdcX) * AIM_DRAG_SENS;
    }
    this.dragLastNdcX = ndcX;
    this.dragLastNdcY = ndcY;
    this.callbacks.onHudChange();
  }

  public endDragSelect(): void {
    if (!this.dragging) return;
    const moved = this.dragMovedNdc;
    const startTable = this.dragStartTable;
    this.dragging = false;
    this.dragStartTable = null;
    this.dragMovedNdc = 0;
    if (moved < 0.02 && startTable) {
      this.handleRaycastHit(this.felt, startTable);
    } else {
      this.callbacks.onHudChange();
    }
  }

  public cancelDragSelect(): void {
    this.dragging = false;
    this.dragStartTable = null;
    this.dragMovedNdc = 0;
  }

  public getCameraRig(
    mode: TabletopCameraMode,
    isPortrait: boolean,
    spectating: boolean,
  ): { pos: THREE.Vector3; look: THREE.Vector3 } | null {
    this.camMode = mode;
    const cue = this.state.balls[0];
    if (
      spectating ||
      mode !== 'scenic' ||
      this.state.phase !== 'aiming' ||
      this.state.winner !== null ||
      cue.pocketed ||
      this.aiThinking ||
      !this.isPlayerHuman(this.state.turn) ||
      (this.mp?.enabled && this.mp.mySeat !== this.state.turn)
    ) {
      return null;
    }
    const a = this.shotAnim ? this.shotAnim.angle : this.aimAngle;
    const dirX = Math.cos(a);
    const dirZ = Math.sin(a);
    const back = isPortrait ? 1.45 : 1.15;
    const h = isPortrait ? 0.85 : 0.62;
    this._camPos.set(cue.x - dirX * back, FELT_Y + h - TABLE_DROP, cue.z - dirZ * back);
    this._camLook.set(cue.x + dirX * 0.7, FELT_Y - TABLE_DROP, cue.z + dirZ * 0.7);
    return { pos: this._camPos, look: this._camLook };
  }

  // ---------------------------------------------------------------- 每帧更新
  public update(dt: number, elapsed: number): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));

    // 出杆动画 → 触发击球
    if (this.shotAnim) {
      this.shotAnim.t += safeDt;
      if (this.shotAnim.t >= this.shotAnim.dur) {
        const { angle, power } = this.shotAnim;
        this.shotAnim = null;
        this.fireShot(angle, power);
      }
    }

    // 物理推进
    if (this.rec && this.state.phase === 'rolling') {
      this.acc += safeDt;
      let guard = 0;
      let moving = true;
      while (this.acc >= BILLIARDS.DT && guard++ < 12) {
        this.acc -= BILLIARDS.DT;
        moving = stepBilliards(this.state.balls, BILLIARDS.DT, this.rec, (kind, intensity) => {
          this.sfx(kind === 'hit' ? 'ball_hit' : kind === 'cushion' ? 'ball_cushion' : 'pocket', intensity);
        });
        if (!moving) break;
      }
      if (!moving) this.finishRolling();
    }

    this.syncMeshes(safeDt);
    this.updateCueAndGuides(elapsed, safeDt);

    const aiVisible = this.vsAi || (this.mp?.enabled === true && !this.mp.humanSeats.includes(1));
    this.companion.update(dt, elapsed, aiVisible && this.state.turn === 1 && this.state.winner === null, aiVisible);
  }

  private syncMeshes(dt: number) {
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.state.balls[i];
      const v = this.balls[i];
      if (b.pocketed) {
        if (v.inRack) continue;
        if (!v.sink) {
          // 就近袋口下沉
          let best = BILLIARDS_POCKETS[0];
          let bd = Infinity;
          for (const p of BILLIARDS_POCKETS) {
            const d = Math.hypot(p.x - b.x, p.z - b.z);
            if (d < bd) {
              bd = d;
              best = p;
            }
          }
          v.sink = {
            t: 0,
            from: v.mesh.position.clone(),
            to: new THREE.Vector3(best.x, FELT_Y - 0.02, best.z),
            rackSlot: this.rackCount++,
          };
          v.shadow.visible = false;
        }
        v.sink.t += dt;
        const k = Math.min(1, v.sink.t / 0.38);
        v.mesh.position.lerpVectors(v.sink.from, v.sink.to, k * k);
        v.mesh.scale.setScalar(Math.max(0.2, 1 - k * 0.7));
        if (k >= 1) {
          this.placeInRack(v, v.sink.rackSlot);
          v.sink = null;
        }
        continue;
      }
      v.mesh.visible = true;
      v.mesh.position.x = b.x;
      v.mesh.position.z = b.z;
      v.mesh.position.y = BALL_Y;
      v.shadow.position.set(b.x, FELT_Y + 0.002, b.z);
      const dx = b.x - v.lastX;
      const dz = b.z - v.lastZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 1e-6) {
        this._tmpAxis.set(dz, 0, -dx).normalize();
        this._tmpQ.setFromAxisAngle(this._tmpAxis, dist / R);
        v.mesh.quaternion.premultiply(this._tmpQ);
      }
      v.lastX = b.x;
      v.lastZ = b.z;
    }
  }

  private updateCueAndGuides(elapsed: number, dt: number) {
    void dt;
    const cue = this.state.balls[0];
    const canAim =
      !cue.pocketed &&
      this.state.phase === 'aiming' &&
      this.state.winner === null &&
      (this.isMyTurnToShoot() || this.shotAnim !== null || this.aiThinking);

    this.cueRig.visible = canAim;
    this.aimLine.visible = canAim && !this.shotAnim;
    this.targetLine.visible = false;
    this.ghostRing.visible = false;
    if (!canAim) return;

    const angle = this.shotAnim ? this.shotAnim.angle : this.aimAngle;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);

    // 杆位：按当前力度后拉，出杆时前冲
    let pull = 0.07 + this.power * 0.28;
    if (!this.dragging && !this.shotAnim && this.isMyTurnToShoot()) {
      pull += Math.sin(elapsed * 3.0) * 0.008;
    }
    if (this.shotAnim) {
      const k = Math.min(1, this.shotAnim.t / this.shotAnim.dur);
      pull = (0.07 + this.shotAnim.power * 0.28) * (1 - k * k) + 0.006 * k;
    }
    const gap = R + pull;
    this.cueRig.position.set(cue.x - dirX * gap, BALL_Y, cue.z - dirZ * gap);
    this.cueRig.rotation.y = -angle;

    // 瞄准线射线检测
    let tMax = Infinity;
    let hitBall: (typeof this.state.balls)[number] | null = null;
    for (const b of this.state.balls) {
      if (b.id === 0 || b.pocketed) continue;
      const ox = b.x - cue.x;
      const oz = b.z - cue.z;
      const proj = ox * dirX + oz * dirZ;
      if (proj <= 0) continue;
      const perp2 = ox * ox + oz * oz - proj * proj;
      const rr = (R * 2) * (R * 2);
      if (perp2 >= rr) continue;
      const t = proj - Math.sqrt(rr - perp2);
      if (t > 0 && t < tMax) {
        tMax = t;
        hitBall = b;
      }
    }
    const wallT = (dirX > 0 ? (L - R - cue.x) / dirX : dirX < 0 ? (-L + R - cue.x) / dirX : Infinity);
    const wallTz = (dirZ > 0 ? (W - R - cue.z) / dirZ : dirZ < 0 ? (-W + R - cue.z) / dirZ : Infinity);
    const wall = Math.min(wallT, wallTz);
    if (wall < tMax) {
      tMax = wall;
      hitBall = null;
    }
    const len = Math.max(0.02, tMax - R * 0.4);
    this.aimLine.scale.x = len;
    this.aimLine.position.set(cue.x + dirX * (R * 0.4 + len / 2), FELT_Y + 0.006, cue.z + dirZ * (R * 0.4 + len / 2));
    this.aimLine.rotation.y = -angle;

    if (!this.shotAnim) {
      const gx = cue.x + dirX * tMax;
      const gz = cue.z + dirZ * tMax;
      this.ghostRing.position.set(gx, FELT_Y + 0.007, gz);
      this.ghostRing.visible = true;
      if (hitBall) {
        const tx = hitBall.x - gx;
        const tz = hitBall.z - gz;
        const td = Math.hypot(tx, tz) || 1;
        const tl = 0.32;
        const ta = Math.atan2(tz, tx);
        this.targetLine.scale.x = tl;
        this.targetLine.position.set(hitBall.x + (tx / td) * (tl / 2 + R), FELT_Y + 0.006, hitBall.z + (tz / td) * (tl / 2 + R));
        this.targetLine.rotation.y = -ta;
        this.targetLine.visible = true;
      }
    }
  }

  // ---------------------------------------------------------------- HUD / 结算
  private buildSettlement(): TabletopSettlementSummary | null {
    const w = this.state.winner;
    if (w === null) return null;
    const me = (this.mp?.enabled ? this.mp.mySeat : 0) as number;
    const pass = !this.mp?.enabled && !this.vsAi;
    const outcome: 'win' | 'lose' = pass || w === me ? 'win' : 'lose';
    const dur = formatMatchDuration(this.startedAt, this.endedAt ?? undefined);
    const mine = (me === 1 ? 1 : 0) as 0 | 1;
    const badges: string[] = [];
    if (outcome === 'win') {
      badges.push('🎱 清台制胜');
      if (this.state.fouls[mine] === 0) badges.push('🧼 零犯规');
      if (this.state.shots <= 14) badges.push('⚡ 速战速决');
    }
    return {
      matchKey: `billiards_${this.matchSeq}_${this.state.shots}_${w}`,
      outcome,
      stamp: outcome === 'win' ? '清台' : '惜败',
      title: `🏆 ${this.playerName(w)} 黑八制胜！`,
      subtitle: `共 ${this.state.shots} 杆 · 用时 ${dur}`,
      scoreDelta: outcome === 'win' ? (this.state.fouls[mine] === 0 ? 34 : 28) : -10,
      badges,
      stats: [
        { label: '总杆数', value: `${this.state.shots} 杆` },
        { label: '我方进球', value: `${this.state.scored[mine]} 颗`, highlight: outcome === 'win' },
        { label: '我方犯规', value: `${this.state.fouls[mine]} 次` },
        { label: '对局用时', value: dur },
      ],
    };
  }

  public getHudData(): Partial<TabletopHudSnapshot> {
    const s = this.state;
    const myP = (this.mp?.enabled ? (this.mp.mySeat === 1 ? 1 : 0) : 0) as 0 | 1;
    const oppP = (myP === 0 ? 1 : 0) as 0 | 1;
    const gMe = s.groups[myP];
    const gOpp = s.groups[oppP];
    let turnText: string;
    if (s.winner !== null) turnText = `🏆 ${this.playerName(s.winner)} 清台获胜`;
    else if (s.phase === 'rolling' || this.shotAnim) turnText = '🎱 球在滚动…';
    else if (this.aiThinking) turnText = '🤖 对手瞄准中…';
    else if (this.isMyTurnToShoot()) turnText = '🎯 你的击球 · 左右拖动瞄准，调好力度点「击球」';
    else turnText = `⏳ 等待 ${this.playerName(s.turn)} 击球`;

    return {
      turnText,
      turnTone: s.winner !== null ? 'win' : this.aiThinking ? 'thinking' : s.foulFlag ? 'danger' : 'normal',
      ruleHint: s.message || '中式八球：先清己方球，再打黑八',
      canUndo: false,
      canHint: this.isMyTurnToShoot(),
      vsAi: this.vsAi,
      confirmLabel: this.isMyTurnToShoot() ? '🎱 击球' : null,
      settlement: this.buildSettlement(),
      billiards: {
        power: this.power,
        isMyShot: this.isMyTurnToShoot(),
        rolling: s.phase === 'rolling' || this.shotAnim !== null,
        myGroupLabel: gMe ? GROUP_LABEL[gMe] : '未分组',
        oppGroupLabel: gOpp ? GROUP_LABEL[gOpp] : '未分组',
        myLeft: gMe ? remainingOfGroup(s, gMe) : 7,
        oppLeft: gOpp ? remainingOfGroup(s, gOpp) : 7,
        message: s.message,
      },
    };
  }

  public performAction(action: string, payload?: unknown): void {
    if (action === 'aimNudge') {
      if (!this.isMyTurnToShoot()) return;
      this.aimAngle += Math.sign(Number(payload) || 0) * 0.006;
      this.callbacks.onHudChange();
      return;
    }
    if (action === 'setPower') {
      const p = Number(payload);
      if (Number.isFinite(p)) {
        this.power = Math.min(1, Math.max(0.1, p));
        this.callbacks.onHudChange();
      }
      return;
    }
    if (action === 'confirm') {
      this.requestShot(this.aimAngle, this.power);
      return;
    }
    if (action === 'hint') {
      if (!this.isMyTurnToShoot()) return;
      const shot = pickBilliardsAiShot(this.state);
      this.aimAngle = shot.angle;
      this.power = shot.power;
      this.callbacks.onPlaySfx?.('card_select');
      this.callbacks.onHudChange();
      return;
    }
    if (this.mp?.enabled && !this.mp.isHost) {
      if (action === 'restart') this.mp.onSendAction?.({ action: 'restart' });
      return;
    }
    if (action === 'restart') {
      this.clearAiTimer();
      this.rec = null;
      this.shotAnim = null;
      this.matchSeq++;
      this.startedAt = Date.now();
      this.endedAt = null;
      this.state = createBilliardsState();
      this.syncVisualsImmediate();
      this.autoAimNearest();
      if (this.mp?.enabled && this.mp.isHost) this.mp.onPushState?.(serializeBilliardsState(this.state));
      this.callbacks.onHudChange();
      this.scheduleAiIfNeeded();
    } else if (action === 'toggleAi' && !this.mp?.enabled) {
      this.vsAi = !this.vsAi;
      this.performAction('restart');
    }
  }

  public setMultiplayerContext(ctx: TabletopMultiplayerContext | null): void {
    this.clearAiTimer();
    this.mp = ctx;
    if (!ctx?.enabled || ctx.isHost) this.scheduleAiIfNeeded();
  }

  public exportState(): unknown {
    return {
      ...(serializeBilliardsState(this.state) as object),
      _syncMeta: { matchSeq: this.matchSeq, startedAt: this.startedAt, endedAt: this.endedAt },
    };
  }

  public importState(snapshot: unknown): void {
    const raw = snapshot as { _shot?: { angle: number; power: number; seq: number }; _syncMeta?: { matchSeq?: number; startedAt?: number; endedAt?: number | null } } | null;
    const parsed = deserializeBilliardsState(snapshot);
    if (!parsed) return;
    this.clearAiTimer();
    const prevWinner = this.state.winner;
    this.state = parsed;
    if (raw?._syncMeta) {
      if (typeof raw._syncMeta.matchSeq === 'number') this.matchSeq = raw._syncMeta.matchSeq;
      if (typeof raw._syncMeta.startedAt === 'number') this.startedAt = raw._syncMeta.startedAt;
      this.endedAt = raw._syncMeta.endedAt ?? this.endedAt;
    }
    this.rec = null;
    this.shotAnim = null;
    this.syncVisualsImmediate();
    if (raw?._shot && raw._shot.seq !== this.lastSeenShotSeq) {
      // 客机本地复现房主这一杆（同一物理引擎，确定性一致）
      this.lastSeenShotSeq = raw._shot.seq;
      const rec = strikeCue(this.state, raw._shot.angle, raw._shot.power);
      if (rec) {
        this.rec = rec;
        this.acc = 0;
        this.aimAngle = raw._shot.angle;
        this.sfx('ball_hit', 1);
      }
    } else if (!prevWinner && this.state.winner !== null) {
      this.endedAt = this.endedAt ?? Date.now();
      const me = this.mp?.mySeat ?? 0;
      this.callbacks.onPlaySfx?.(this.state.winner === me ? 'win' : 'lose');
    }
    this.callbacks.onHudChange();
  }

  public applyRemoteMove(fromSeat: number, move: unknown): void {
    if (!this.mp?.enabled || !this.mp.isHost) return;
    const m = move as { action?: string; angle?: number; power?: number };
    if (m?.action === 'restart') {
      this.performAction('restart');
      return;
    }
    if (this.state.phase !== 'aiming' || this.state.turn !== fromSeat || this.shotAnim) return;
    if (typeof m.angle === 'number' && typeof m.power === 'number') {
      this.beginShot(m.angle, Math.min(1, Math.max(0.05, m.power)));
    }
  }

  public dispose(): void {
    this.clearAiTimer();
    this.companion.dispose();
    disposeObject3D(this.root);
  }
}
