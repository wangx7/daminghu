import * as THREE from 'three';
import { BOARD_GAME_CATALOG, BOARD_GAME_MAP, type BoardGameKind } from '@daminghu/shared';
import { disposeObject3D } from '../threeDispose';
import { buildHuxinThemeGroup } from './huxinThemes';
import type {
  ArenaViewStage,
  ITabletop3DGame,
  TabletopCallbacks,
  TabletopCameraMode,
  TabletopHudSnapshot,
} from './tabletop3d/types';

type TabletopFactory = (kind: BoardGameKind, callbacks: TabletopCallbacks) => ITabletop3DGame;
let cachedTabletopFactory: TabletopFactory | null = null;
let tabletopFactoryPromise: Promise<TabletopFactory> | null = null;

function preloadTabletopFactory(): Promise<TabletopFactory> {
  if (cachedTabletopFactory) return Promise.resolve(cachedTabletopFactory);
  if (!tabletopFactoryPromise) {
    tabletopFactoryPromise = import('./tabletop3d').then((m) => {
      cachedTabletopFactory = m.createTabletop3DGame;
      return m.createTabletop3DGame;
    });
  }
  return tabletopFactoryPromise;
}

/** 湖心岛 · 湖心亭万象星核玉台世界坐标（一层全景大开间中心略偏东，坐西朝东直望大明湖与超然楼！） */
export const HUXIN_ARENA_CENTER = { x: -237.4, y: 4.02, z: -70.0 };
export const HUXIN_ARENA_INTERACT_RADIUS = 8.8;
export const TABLE_SURFACE_Y = 1.0;

export interface ArenaSeatPose {
  seatIndex: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

// BoxGeometry 6 个材质槽位对应朝向的魔方旋转角（让选中晶面朝向玩家所在 +Z 方向！）
const CUBE_FACE_ROTATIONS: Array<{ rx: number; ry: number }> = [
  { rx: 0, ry: -Math.PI / 2 },  // face 0 (+X): jungle
  { rx: 0, ry: Math.PI / 2 },   // face 1 (-X): xiangqi
  { rx: Math.PI / 2, ry: 0 },   // face 2 (+Y): gomoku
  { rx: -Math.PI / 2, ry: 0 },  // face 3 (-Y): checkers
  { rx: 0, ry: 0 },             // face 4 (+Z): doudizhu
  { rx: 0, ry: Math.PI },       // face 5 (-Z): mahjong
];

function makeCubeFaceMaterial(icon: string, label: string, glowHex: string): THREE.MeshStandardMaterial {
  let tex: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 145);
      grad.addColorStop(0, '#1e293b');
      grad.addColorStop(1, '#09101f');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);

      ctx.strokeStyle = glowHex;
      ctx.lineWidth = 14;
      ctx.strokeRect(12, 12, 232, 232);
      ctx.strokeStyle = 'rgba(255, 250, 230, 0.55)';
      ctx.lineWidth = 3;
      ctx.strokeRect(26, 26, 204, 204);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '86px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
      ctx.fillText(icon, 128, 108);

      ctx.fillStyle = '#fffbeb';
      ctx.font = '900 34px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(label, 128, 196, 196);

      tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
    }
  }
  const col = new THREE.Color(glowHex);
  return new THREE.MeshStandardMaterial({
    ...(tex ? { map: tex } : { color: col }),
    emissive: col,
    emissiveIntensity: 0.32,
    roughness: 0.22,
    metalness: 0.42,
  });
}

function createHangingLantern(): THREE.Group {
  const g = new THREE.Group();
  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 1.35, 6),
    new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.6 }),
  );
  cord.position.y = 0.68;
  const silk = new THREE.Mesh(
    new THREE.SphereGeometry(0.36, 12, 10).scale(1, 1.22, 1),
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: new THREE.Color(0xff8c2b),
      emissiveIntensity: 0.95,
      roughness: 0.4,
    }),
  );
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.25, metalness: 0.7 });
  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.1, 8), goldMat);
  capTop.position.y = 0.42;
  const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.14, 0.1, 8), goldMat);
  capBot.position.y = -0.42;
  const tassel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.09, 0.36, 6),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: new THREE.Color(0xb45309), emissiveIntensity: 0.3 }),
  );
  tassel.position.y = -0.62;
  g.add(cord, silk, capTop, capBot, tassel);
  return g;
}

/**
 * 湖心岛「全景真 3D 桌面棋牌 + 3D 星核魔方 + 全岛流光扫过魔法变身 + 黄金赏景镜头」总控系统：
 * - 湖心亭一层敞开 11m 全景临湖视野，暖金宫灯 + 桌面专属柔光点亮温润雕花玉台
 * - 入座即切入“坐西朝东、桌面+大明湖落日星河同框”的黄金 3D 赏景对弈视角（零 2D 大弹窗遮挡！）
 * - 支持直接点击/触控 3D 星核魔方晶面、直接点击 3D 棋子/玻璃珠/扑克/麻将牌，拖拽空白可 360° 环视湖景
 */
export class HuxinMagicArena {
  public readonly group: THREE.Group;
  public readonly seats: ArenaSeatPose[] = [];
  public activeTheme: BoardGameKind | null = null;
  public transforming = false;
  public stage: ArenaViewStage = 'idle';
  public cameraMode: TabletopCameraMode = 'scenic';
  public selectedCubeGame: BoardGameKind = 'jungle';

  // 桌面 3D 游戏挂载点（局部 -Z 朝向正东大明湖全景，+Z 朝向西侧玩家座席！）
  private boardMount: THREE.Group;
  private activeGame3D: ITabletop3DGame | null = null;
  private boardPopTimer = 0;

  // 3D 星核魔方与精细星轨金环
  private cubeGroup: THREE.Group;
  private cubeMesh: THREE.Mesh;
  private orbitRingA: THREE.Mesh;
  private orbitRingB: THREE.Mesh;
  private tableAuraMat: THREE.MeshBasicMaterial;
  private tableLight: THREE.PointLight;
  private lanterns: THREE.Group[] = [];

  // 全岛流光扫过冲击波层（水平扫描光环 + 垂直流光光幕 + 天穹光罩）
  private sweepGroup: THREE.Group;
  private sweepTorus: THREE.Mesh;
  private sweepTorusMat: THREE.MeshBasicMaterial;
  private sweepCurtain: THREE.Mesh;
  private sweepCurtainMat: THREE.MeshBasicMaterial;
  private sweepDome: THREE.Mesh;
  private sweepDomeMat: THREE.MeshBasicMaterial;
  private sweepAge = 0;
  private sweepDuration = 1.45;
  private sweepTargetTheme: BoardGameKind | null = null;
  private pendingStartGame: BoardGameKind | null = null;

  // 镜头平滑插值与自由环视偏移
  private orbitYaw = 0;
  private orbitPitch = 0;
  private camPosSmooth = new THREE.Vector3();
  private camLookSmooth = new THREE.Vector3();
  private camInit = false;
  private _tmpTargetPos = new THREE.Vector3();
  private _tmpTargetLook = new THREE.Vector3();
  private _tmpLocalHit = new THREE.Vector3();
  private _raycaster = new THREE.Raycaster();
  private _ndc = new THREE.Vector2();

  // 6 大主题按需懒加载缓存
  private themeGroups = new Map<BoardGameKind, THREE.Group>();
  private themeOrbiters = new Map<BoardGameKind, THREE.Group>();
  private sound: { ctx?: AudioContext | null; master?: GainNode | null; enabled?: boolean } | null;

  // 对外回调（通知 Vue 极简悬浮 HUD 刷新 & 头顶 3D 冒泡喊话）
  public onHudUpdated?: (snapshot: TabletopHudSnapshot) => void;
  public onBanter?: (text: string) => void;

  constructor(scene: THREE.Scene, sound: any = null) {
    this.sound = sound;
    this.group = new THREE.Group();
    this.group.name = 'huxin_magic_arena';
    this.group.position.set(HUXIN_ARENA_CENTER.x, HUXIN_ARENA_CENTER.y, HUXIN_ARENA_CENTER.z);
    this.group.userData.noStaticBatch = true;

    // 1. 升级版大尺寸国风科幻「万象星核玉台」（直径 5.1m 雕花红木+青玉桌面+鎏金星环，6 大真 3D 棋牌直接落于其上！）
    const rosewoodMat = new THREE.MeshStandardMaterial({ color: 0x3b2214, roughness: 0.46, metalness: 0.16 });
    const jadeMat = new THREE.MeshStandardMaterial({ color: 0xdbece4, roughness: 0.28, metalness: 0.15 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.26, metalness: 0.7 });
    const darkCoreMat = new THREE.MeshStandardMaterial({
      color: 0x162235,
      emissive: new THREE.Color(0x0c4a6e),
      emissiveIntensity: 0.22,
      roughness: 0.32,
      metalness: 0.35,
    });

    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.85, 0.72, 8), jadeMat);
    pedestal.position.y = 0.36;
    const apron = new THREE.Mesh(new THREE.CylinderGeometry(2.62, 2.38, 0.24, 8), rosewoodMat);
    apron.position.y = 0.84;
    const tableSurface = new THREE.Mesh(new THREE.CylinderGeometry(2.46, 2.46, 0.06, 8), darkCoreMat);
    tableSurface.position.y = 0.97;
    const goldRim = new THREE.Mesh(
      new THREE.TorusGeometry(2.58, 0.065, 8, 8).rotateX(Math.PI / 2).rotateY(Math.PI / 8),
      goldMat,
    );
    goldRim.position.y = 0.98;
    this.group.add(pedestal, apron, tableSurface, goldRim);

    // 精致桌面星纹微光环（替代厚重遮挡绿光柱！）
    this.tableAuraMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const tableAura = new THREE.Mesh(new THREE.RingGeometry(2.12, 2.34, 32).rotateX(-Math.PI / 2), this.tableAuraMat);
    tableAura.position.y = 1.005;
    this.group.add(tableAura);

    // 桌缘东角青瓷小茶具（茶壶 + 两只茶盏，营造湖上雅弈氛围！）
    const porcelainMat = new THREE.MeshStandardMaterial({ color: 0x99d6c6, roughness: 0.18, metalness: 0.1 });
    const pot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10).scale(1, 0.78, 1), porcelainMat);
    pot.position.set(1.98, 1.11, -1.05);
    const cup1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.045, 0.08, 10), porcelainMat);
    cup1.position.set(1.88, 1.05, -0.78);
    const cup2 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.045, 0.08, 10), porcelainMat);
    cup2.position.set(2.12, 1.05, -0.82);
    this.group.add(pot, cup1, cup2);

    // 亭内四角悬垂暖金丝绸宫灯（贴合四角屋檐，绝不挡住桌心魔方与湖景！）
    for (const [lx, lz] of [[-5.1, -5.1], [5.1, -5.1], [-5.1, 5.1], [5.1, 5.1]]) {
      const lan = createHangingLantern();
      lan.position.set(lx, 5.55, lz);
      this.group.add(lan);
      this.lanterns.push(lan);
    }

    // 桌面专属暖光主照明灯（靠近湖心亭自动点亮，离开自动归零省 GPU！）
    this.tableLight = new THREE.PointLight(0xffd28e, 0, 18, 1.35);
    this.tableLight.position.set(0, 4.55, 0);
    this.group.add(this.tableLight);

    // 2. 外圈 6 席宽敞环绕红木雅座（Seat 0 固定在正西侧，坐西朝东面向大明湖全景与超然楼！）
    const stoolTopMat = new THREE.MeshStandardMaterial({ color: 0x7c202d, roughness: 0.42 });
    const stoolGeo = new THREE.CylinderGeometry(0.46, 0.38, 0.56, 8);
    const ringGeo = new THREE.TorusGeometry(0.5, 0.04, 6, 16).rotateX(Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      // i = 0 => ang = PI (正西侧 -X，面向正东 +X 大明湖开阔全景！)
      const ang = Math.PI + (i / 6) * Math.PI * 2;
      const sx = Math.cos(ang) * 3.95;
      const sz = Math.sin(ang) * 3.95;
      const stool = new THREE.Mesh(stoolGeo, stoolTopMat);
      stool.position.set(sx, 0.28, sz);
      const sRing = new THREE.Mesh(ringGeo, goldMat);
      sRing.position.set(sx, 0.56, sz);
      this.group.add(stool, sRing);
      const yawToCenter = Math.atan2(-sx, -sz);
      this.seats.push({
        seatIndex: i,
        x: HUXIN_ARENA_CENTER.x + sx,
        y: HUXIN_ARENA_CENTER.y + 0.54,
        z: HUXIN_ARENA_CENTER.z + sz,
        yaw: yawToCenter,
      });
    }

    // 3. 桌面 3D 游戏挂载节点（-Z 朝向正东大明湖，+Z 朝向西侧玩家座席！）
    this.boardMount = new THREE.Group();
    this.boardMount.name = 'tabletop3d_mount';
    this.boardMount.position.set(0, TABLE_SURFACE_Y, 0);
    this.boardMount.rotation.y = -Math.PI / 2;
    this.group.add(this.boardMount);

    // 4. 桌心悬浮旋转「3D 万象星核魔方」（点击任意晶面即可直接选中/唤醒变身！）
    this.cubeGroup = new THREE.Group();
    this.cubeGroup.position.set(0, 2.22, 0);
    const faceMats = BOARD_GAME_CATALOG.map((g) => makeCubeFaceMaterial(g.icon, g.shortName, g.cssGlow));
    this.cubeMesh = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.06, 1.06), faceMats);
    this.cubeMesh.name = 'magic_cube_mesh';
    const wireMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.13, 1.13, 1.13),
      new THREE.MeshBasicMaterial({
        color: 0xfde68a,
        wireframe: true,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.orbitRingA = new THREE.Mesh(
      new THREE.TorusGeometry(1.06, 0.024, 6, 36),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.orbitRingB = new THREE.Mesh(
      new THREE.TorusGeometry(1.26, 0.02, 6, 36),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.orbitRingA.rotation.x = Math.PI * 0.35;
    this.orbitRingB.rotation.y = Math.PI * 0.25;
    this.cubeGroup.add(this.cubeMesh, wireMesh, this.orbitRingA, this.orbitRingB);
    this.boardMount.add(this.cubeGroup);
    // 注意：挂载在 boardMount 内，高度相对于 TABLE_SURFACE_Y
    this.cubeGroup.position.set(0, 1.18, 0);

    // 5. 全岛 3D 流光扫过冲击波（r: 1.4m -> 28m 横扫整座湖心岛！）
    this.sweepGroup = new THREE.Group();
    this.sweepGroup.visible = false;
    this.sweepTorusMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sweepTorus = new THREE.Mesh(new THREE.TorusGeometry(1, 0.09, 10, 64), this.sweepTorusMat);
    this.sweepTorus.rotation.x = Math.PI / 2;
    this.sweepTorus.position.y = 0.45;

    this.sweepCurtainMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sweepCurtain = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 14, 48, 1, true), this.sweepCurtainMat);
    this.sweepCurtain.position.y = 5.5;

    this.sweepDomeMat = new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sweepDome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), this.sweepDomeMat);
    this.sweepDome.position.y = 0.1;
    this.sweepGroup.add(this.sweepTorus, this.sweepCurtain, this.sweepDome);
    this.group.add(this.sweepGroup);

    scene.add(this.group);
  }

  private ensureThemeGroup(kind: BoardGameKind): THREE.Group {
    const existing = this.themeGroups.get(kind);
    if (existing) return existing;
    const built = buildHuxinThemeGroup(kind);
    this.themeGroups.set(kind, built.group);
    this.themeOrbiters.set(kind, built.orbiter);
    this.group.add(built.group);
    return built.group;
  }

  public isPlayerNear(px: number, py: number, pz: number): boolean {
    if (Math.abs(py - HUXIN_ARENA_CENTER.y) > 4.2) return false;
    return Math.hypot(px - HUXIN_ARENA_CENTER.x, pz - HUXIN_ARENA_CENTER.z) <= HUXIN_ARENA_INTERACT_RADIUS;
  }

  public shouldEnableBloom(px: number, pz: number): boolean {
    if (this.transforming) return true;
    if (this.activeTheme === null) return false;
    return Math.hypot(px - HUXIN_ARENA_CENTER.x, pz - HUXIN_ARENA_CENTER.z) <= 95;
  }

  public getSeatPose(seatIndex: number): ArenaSeatPose {
    return this.seats[((seatIndex % this.seats.length) + this.seats.length) % this.seats.length];
  }

  /** 进入 3D 湖心亭对弈桌：打开桌心 3D 魔方或恢复已有棋局，切入黄金赏景桌面视角 */
  public enterTableSession(initialCamPos?: THREE.Vector3) {
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.cameraMode = 'scenic';
    if (initialCamPos) {
      this.camPosSmooth.copy(initialCamPos);
      this.camLookSmooth.set(HUXIN_ARENA_CENTER.x, HUXIN_ARENA_CENTER.y + 1.5, HUXIN_ARENA_CENTER.z);
      this.camInit = true;
    } else {
      this.camInit = false;
    }
    this.stage = this.activeGame3D ? 'playing' : 'cube';
    this.cubeGroup.visible = this.stage === 'cube';
    this.emitHudSnapshot();
  }

  /** 离座返回自由漫游（保留湖心岛全息变身主题继续供全湖观赏！） */
  public leaveTableSession() {
    this.stage = 'idle';
    this.pendingStartGame = null;
    this.camInit = false;
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    // 若当前没有进行中棋局则展示旋转魔方；若桌上有棋局也可收起恢复魔方悬停
    this.clearActiveGame3D();
    this.cubeGroup.visible = true;
    this.emitHudSnapshot();
  }

  /** 切回桌心 3D 魔方选局（隐藏旧棋盘，魔方浮现旋转） */
  public openCubeSelector() {
    this.clearActiveGame3D();
    this.pendingStartGame = null;
    this.stage = 'cube';
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.cubeGroup.visible = true;
    this.emitHudSnapshot();
  }

  public selectCubeGame(kind: BoardGameKind) {
    this.selectedCubeGame = kind;
    const meta = BOARD_GAME_MAP[kind];
    this.tableAuraMat.color.setHex(meta.sweepColor);
    this.emitHudSnapshot();
  }

  /** 从 3D 魔方唤醒全岛流光变身并在流光扫过后直接在 3D 桌面上具象化对应棋牌！ */
  public launchGameOnTable(kind: BoardGameKind) {
    this.selectedCubeGame = kind;
    this.pendingStartGame = kind;
    this.clearActiveGame3D();
    this.stage = 'transforming';
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.cubeGroup.visible = true;
    // 在 1.45s 流光扫岛动画期间并行按需加载 3D 桌游引擎分包，首屏零体积负担！
    void preloadTabletopFactory();
    this.triggerTransform(kind, true);
    this.emitHudSnapshot();
  }

  public toggleCameraMode() {
    this.cameraMode = this.cameraMode === 'scenic' ? 'topdown' : 'scenic';
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.emitHudSnapshot();
  }

  /** 拖拽桌面空白区自由 360° 环视大明湖与 3D 棋局 */
  public orbitCamera(deltaX: number, deltaY: number) {
    if (this.stage === 'cube') {
      // 选魔方阶段拖拽可同时微转视角欣赏湖景
      this.orbitYaw = THREE.MathUtils.clamp(this.orbitYaw - deltaX * 0.0045, -1.1, 1.1);
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + deltaY * 0.003, -0.25, 0.35);
      return;
    }
    if (this.stage === 'playing') {
      this.orbitYaw -= deltaX * 0.0055;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + deltaY * 0.004, -0.32, 0.45);
    }
  }

  /** 处理桌面 3D 射线点击/触控（直点 3D 魔方晶面 或 直点 3D 棋子/棋盘/牌面！） */
  public handlePointerTap(ndcX: number, ndcY: number, camera: THREE.Camera): boolean {
    if (this.stage !== 'cube' && this.stage !== 'playing') return false;
    this._ndc.set(ndcX, ndcY);
    this._raycaster.setFromCamera(this._ndc, camera);

    if (this.stage === 'cube') {
      const hits = this._raycaster.intersectObject(this.cubeMesh, false);
      if (hits.length > 0 && hits[0].face) {
        const matIdx = hits[0].face.materialIndex;
        const picked = BOARD_GAME_CATALOG[matIdx]?.id;
        if (picked) {
          if (this.selectedCubeGame === picked) {
            this.launchGameOnTable(picked);
          } else {
            this.selectCubeGame(picked);
          }
          return true;
        }
      }
      return false;
    }

    if (this.stage === 'playing' && this.activeGame3D) {
      const targets = this.activeGame3D.getInteractiveObjects();
      const hits = this._raycaster.intersectObjects(targets, false);
      if (hits.length > 0) {
        const hit = hits[0];
        this._tmpLocalHit.copy(hit.point);
        this.boardMount.worldToLocal(this._tmpLocalHit);
        this.activeGame3D.handleRaycastHit(hit.object, this._tmpLocalHit);
        return true;
      }
    }
    return false;
  }

  public performGameAction(action: string, payload?: unknown) {
    this.activeGame3D?.performAction(action, payload);
  }

  private clearActiveGame3D() {
    if (this.activeGame3D) {
      this.boardMount.remove(this.activeGame3D.root);
      this.activeGame3D.dispose();
      this.activeGame3D = null;
    }
  }

  private mountGame3D(kind: BoardGameKind) {
    const applyMount = (factory: TabletopFactory) => {
      if (this.stage === 'idle') return;
      this.clearActiveGame3D();
      const inst = factory(kind, {
        onHudChange: () => this.emitHudSnapshot(),
        onBanter: (txt) => this.onBanter?.(txt),
      });
      inst.root.scale.setScalar(0.01);
      this.boardMount.add(inst.root);
      this.activeGame3D = inst;
      this.boardPopTimer = 0.38;
      this.cubeGroup.visible = false;
      this.stage = 'playing';
      this.emitHudSnapshot();
    };

    if (cachedTabletopFactory) {
      applyMount(cachedTabletopFactory);
    } else {
      void preloadTabletopFactory().then(applyMount);
    }
  }

  public getHudSnapshot(): TabletopHudSnapshot {
    const base: TabletopHudSnapshot = {
      stage: this.stage,
      selectedCubeGame: this.selectedCubeGame,
      activeGame: this.activeGame3D?.kind ?? null,
      cameraMode: this.cameraMode,
      turnText: '✨ 旋转星核魔方 · 选定后全岛流光变身',
      turnTone: 'normal',
      ruleHint: '直接点击桌上 3D 魔方晶面或下方快捷图标开局',
      canUndo: false,
      ddz: null,
      mj: null,
    };
    if (this.stage === 'playing' && this.activeGame3D) {
      return { ...base, ...this.activeGame3D.getHudData() };
    }
    return base;
  }

  private emitHudSnapshot() {
    this.onHudUpdated?.(this.getHudSnapshot());
  }

  /**
   * 触发「全岛流光扫过 · 魔法变身」特效！
   */
  public triggerTransform(kind: BoardGameKind | null, playAudio = true) {
    this.sweepTargetTheme = kind;
    this.sweepAge = 0;
    this.transforming = true;

    if (kind) {
      this.ensureThemeGroup(kind);
    }

    const meta = kind ? BOARD_GAME_MAP[kind] : null;
    const primaryHex = meta ? meta.sweepColor : 0x38bdf8;
    const accentHex = meta ? meta.accentColor : 0xfde68a;

    this.sweepTorusMat.color.setHex(primaryHex);
    this.sweepCurtainMat.color.setHex(primaryHex);
    this.sweepDomeMat.color.setHex(accentHex);
    this.tableAuraMat.color.setHex(primaryHex);
    this.sweepGroup.visible = true;

    for (const [k, tg] of this.themeGroups.entries()) {
      if (k === kind) {
        tg.visible = true;
        for (const ch of tg.children) {
          ch.scale.setScalar(0.001);
        }
      } else {
        tg.visible = false;
      }
    }
    this.activeTheme = kind;

    if (playAudio) {
      this.playSweepSound(!!kind);
    }
  }

  private playSweepSound(entering: boolean) {
    const ctx = this.sound?.ctx;
    const dest = this.sound?.master || ctx?.destination;
    if (!ctx || !dest || this.sound?.enabled === false) return;
    try {
      const now = ctx.currentTime;
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(entering ? 110 : 280, now);
      sub.frequency.exponentialRampToValueAtTime(entering ? 330 : 95, now + 0.95);
      const subG = ctx.createGain();
      subG.gain.setValueAtTime(0.0001, now);
      subG.gain.exponentialRampToValueAtTime(0.16, now + 0.14);
      subG.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
      sub.connect(subG);
      subG.connect(dest);
      sub.start(now);
      sub.stop(now + 1.25);

      const notes = entering ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [783.99, 659.25, 523.25];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.085);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now + idx * 0.085);
        g.gain.exponentialRampToValueAtTime(0.075, now + idx * 0.085 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.085 + 0.52);
        osc.connect(g);
        g.connect(dest);
        osc.start(now + idx * 0.085);
        osc.stop(now + idx * 0.085 + 0.55);
      });
    } catch {
      // ignore WebAudio unlock issues
    }
  }

  /**
   * 驱动「湖心亭黄金赏景对弈镜头」：
   * - 赏景模式：坐西朝东，下半画面清晰铺开暖光 3D 棋盘，上半画面将大明湖落日星河、湖心荷柳与超然楼尽收眼底！
   * - 俯瞰模式：72° 清晰俯视策略落子，零遮挡！
   * - 手机竖屏自适应拉距，确保整盘 3D 棋桌完整落入屏幕！
   */
  public updateTabletopCamera(camera: THREE.PerspectiveCamera, dt: number, aspect: number): boolean {
    if (this.stage === 'idle') return false;
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const portraitBoost = aspect < 1.05 ? Math.min(1.58, 1.06 / Math.max(0.46, aspect)) : 1.0;

    if (this.stage === 'transforming') {
      // 全岛 1.45s 宏大流光扫过俯瞰运镜
      const p = Math.min(1, this.sweepAge / this.sweepDuration);
      const ang = -0.35 + p * 0.85;
      const dist = 22.5 * (aspect < 0.85 ? 1.18 : 1.0);
      this._tmpTargetPos.set(
        HUXIN_ARENA_CENTER.x - Math.cos(ang) * dist,
        HUXIN_ARENA_CENTER.y + 13.8,
        HUXIN_ARENA_CENTER.z + Math.sin(ang) * dist,
      );
      this._tmpTargetLook.set(HUXIN_ARENA_CENTER.x + 2.0, HUXIN_ARENA_CENTER.y + 3.0, HUXIN_ARENA_CENTER.z);
    } else if (this.stage === 'cube') {
      // 魔方选局：坐西朝东，桌心发光 3D 魔方 + 背景全景夕阳/星夜大明湖！
      const dist = 4.65 * (aspect < 0.85 ? 1.24 : 1.0);
      const yaw = this.orbitYaw;
      const lx = Math.sin(yaw) * dist;
      const lz = Math.cos(yaw) * dist;
      const ly = 2.05 + this.orbitPitch * 2.2;
      this._tmpTargetPos.set(lx, ly, lz);
      this.boardMount.localToWorld(this._tmpTargetPos);

      this._tmpTargetLook.set(0, 1.18, -1.2);
      this.boardMount.localToWorld(this._tmpTargetLook);
    } else {
      // 对局阶段：赏景对弈视角 vs 俯瞰策略视角
      const isCardGame = this.activeGame3D?.kind === 'doudizhu' || this.activeGame3D?.kind === 'mahjong';
      let baseDist: number;
      let baseElev: number;
      let lookZ: number;
      let lookY: number;

      if (this.cameraMode === 'topdown') {
        baseDist = (isCardGame ? 4.3 : 4.0) * portraitBoost;
        baseElev = 1.22 + this.orbitPitch * 0.55; // ~70°
        lookZ = isCardGame ? 0.16 : 0.04;
        lookY = 0.06;
      } else {
        // 黄金赏景视角（~32° 低倾角远眺）：下半画面铺开立体 3D 棋桌，上半画面直望大明湖波光、夕阳晚霞与超然楼！
        baseDist = (isCardGame ? 4.35 : 4.1) * portraitBoost;
        baseElev = (aspect < 0.85 ? 0.58 : 0.53) + this.orbitPitch;
        lookZ = isCardGame ? -0.58 : -0.68;
        lookY = aspect < 0.85 ? 0.42 : 0.46;
      }

      const clampedElev = THREE.MathUtils.clamp(baseElev, 0.34, 1.42);
      const horiz = Math.cos(clampedElev) * baseDist;
      const vert = Math.sin(clampedElev) * baseDist;
      const lx = Math.sin(this.orbitYaw) * horiz;
      const lz = Math.cos(this.orbitYaw) * horiz;

      this._tmpTargetPos.set(lx, vert + 0.15, lz);
      this.boardMount.localToWorld(this._tmpTargetPos);

      this._tmpTargetLook.set(0, lookY, lookZ);
      this.boardMount.localToWorld(this._tmpTargetLook);
    }

    if (!this.camInit) {
      this.camPosSmooth.copy(this._tmpTargetPos);
      this.camLookSmooth.copy(this._tmpTargetLook);
      this.camInit = true;
    } else {
      const k = 1 - Math.exp(-7.5 * safeDt);
      this.camPosSmooth.lerp(this._tmpTargetPos, k);
      this.camLookSmooth.lerp(this._tmpTargetLook, k);
    }

    camera.position.copy(this.camPosSmooth);
    camera.up.set(0, 1, 0);
    camera.lookAt(this.camLookSmooth);
    return true;
  }

  public update(dt: number, elapsed: number, focusX = HUXIN_ARENA_CENTER.x, focusZ = HUXIN_ARENA_CENTER.z) {
    const safeDt = Math.min(0.05, Math.max(0, dt));

    // 靠近湖心亭 38m 内开启暖金桌面主灯，离开归零省 GPU
    const dist = Math.hypot(focusX - HUXIN_ARENA_CENTER.x, focusZ - HUXIN_ARENA_CENTER.z);
    const targetIntensity = dist < 38 ? (this.stage !== 'idle' ? 4.4 : 3.2) : 0;
    this.tableLight.intensity = THREE.MathUtils.lerp(this.tableLight.intensity, targetIntensity, Math.min(1, safeDt * 6));

    // 亭内四角丝绸宫灯随湖风轻摆
    for (let i = 0; i < this.lanterns.length; i++) {
      this.lanterns[i].rotation.z = Math.sin(elapsed * 1.4 + i * 1.5) * 0.055;
      this.lanterns[i].rotation.x = Math.cos(elapsed * 1.1 + i * 1.2) * 0.04;
    }

    // 1. 悬浮旋转 3D 星核魔方（选局态自动丝滑旋正选中晶面朝向玩家，空闲态优雅自转！）
    if (this.cubeGroup.visible) {
      const spinBoost = this.transforming ? 5.8 : 1.0;
      this.cubeGroup.position.y = 1.18 + Math.sin(elapsed * 2.1) * 0.12;
      if (this.stage === 'cube' && !this.transforming) {
        const idx = BOARD_GAME_CATALOG.findIndex((g) => g.id === this.selectedCubeGame);
        const targetRot = CUBE_FACE_ROTATIONS[Math.max(0, idx)];
        const k = 1 - Math.exp(-8 * safeDt);
        this.cubeMesh.rotation.x = THREE.MathUtils.lerp(this.cubeMesh.rotation.x, targetRot.rx, k);
        this.cubeMesh.rotation.y = THREE.MathUtils.lerp(this.cubeMesh.rotation.y, targetRot.ry, k);
      } else {
        this.cubeMesh.rotation.y += safeDt * 0.72 * spinBoost;
        this.cubeMesh.rotation.x = Math.sin(elapsed * 0.9) * 0.28;
      }
      this.orbitRingA.rotation.z += safeDt * 1.35 * spinBoost;
      this.orbitRingB.rotation.x += safeDt * 1.05 * spinBoost;
    }
    this.tableAuraMat.opacity = 0.42 + Math.sin(elapsed * 3.0) * 0.14;

    // 2. 更新 3D 全岛流光扫描波 + 波前同步显形主题奇观
    if (this.transforming) {
      this.sweepAge += safeDt;
      const p = Math.min(1, this.sweepAge / this.sweepDuration);
      const easeOut = 1 - Math.pow(1 - p, 2.4);
      const waveR = 1.4 + easeOut * 26.5;

      this.sweepTorus.scale.set(waveR, waveR, 1);
      this.sweepCurtain.scale.set(waveR, 1, waveR);
      this.sweepDome.scale.setScalar(waveR * 0.95);

      const fade = p < 0.15 ? p / 0.15 : Math.max(0, 1 - (p - 0.15) / 0.85);
      this.sweepTorusMat.opacity = fade * 0.95;
      this.sweepCurtainMat.opacity = fade * 0.42;
      this.sweepDomeMat.opacity = fade * 0.22;

      if (this.sweepTargetTheme) {
        const tg = this.themeGroups.get(this.sweepTargetTheme);
        if (tg) {
          for (const ch of tg.children) {
            const d = typeof ch.userData.radialDist === 'number' ? ch.userData.radialDist : 6;
            const localP = THREE.MathUtils.clamp((waveR - d + 2.5) / 4.5, 0, 1);
            const pop = localP < 0.7 ? (localP / 0.7) * 1.08 : 1.08 - ((localP - 0.7) / 0.3) * 0.08;
            ch.scale.setScalar(Math.max(0.001, pop));
          }
        }
      }

      if (p >= 1) {
        this.transforming = false;
        this.sweepGroup.visible = false;
        if (this.sweepTargetTheme) {
          const tg = this.themeGroups.get(this.sweepTargetTheme);
          if (tg) {
            for (const ch of tg.children) ch.scale.setScalar(1);
          }
        }
        // 流光扫完，直接在 3D 桌面上弹出具象化的 3D 棋盘/牌桌！
        if (this.pendingStartGame) {
          const toMount = this.pendingStartGame;
          this.pendingStartGame = null;
          this.mountGame3D(toMount);
        }
      }
    }

    // 3. 桌面 3D 棋盘弹性升起与实时交互动画
    if (this.activeGame3D) {
      if (this.boardPopTimer > 0) {
        this.boardPopTimer = Math.max(0, this.boardPopTimer - safeDt);
        const p = 1 - this.boardPopTimer / 0.38;
        const elastic = p < 0.72 ? (p / 0.72) * 1.06 : 1.06 - ((p - 0.72) / 0.28) * 0.06;
        this.activeGame3D.root.scale.setScalar(Math.max(0.01, elastic));
        if (this.boardPopTimer === 0) this.activeGame3D.root.scale.setScalar(1);
      }
      this.activeGame3D.update(safeDt, elapsed);
    }

    // 4. 当前激活主题的浮空全息环绕动画
    if (this.activeTheme) {
      const orb = this.themeOrbiters.get(this.activeTheme);
      if (orb) {
        orb.rotation.y = elapsed * 0.28;
      }
    }
  }

  public dispose() {
    this.clearActiveGame3D();
    this.group.parent?.remove(this.group);
    disposeObject3D(this.group, { disposeTextures: true });
    this.themeGroups.clear();
    this.themeOrbiters.clear();
  }
}
