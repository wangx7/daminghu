import * as THREE from 'three';
import { BOARD_GAME_MAP, type BgmScene, type BoardGameKind } from '@daminghu/shared';
import type { BoardSfxKind } from '../bgmEngine';
import { disposeObject3D } from '../threeDispose';
import type { WorldCollider } from '../legacy/collider.js';
import { HuxinMagicCube } from './huxinMagicCube';
import { SettlementStage3D } from './tabletop3d/settlementStage3D';
import { buildHuxinThemeGroup } from './huxinThemes';
import { loadTabletopFactory, type TabletopFactory } from './tabletop3d/loader';
import type {
  ArenaViewStage,
  ITabletop3DGame,
  TabletopCameraMode,
  TabletopHudSnapshot,
  TabletopMultiplayerContext,
} from './tabletop3d/types';

/** 湖心岛 · 湖心亭万象星核玉台世界坐标（一层全景大开间中心略偏东，坐西朝东直望大明湖与超然楼！） */
export const HUXIN_ARENA_CENTER = { x: -241.4, y: 4.02, z: -70.0 };
export const HUXIN_ARENA_INTERACT_RADIUS = 8.8;
export const TABLE_SURFACE_Y = 1.0;
/** 结算展示为常驻模式（0 = 不自动踢回选局水晶，由玩家自主点「再来一局」或「换玩法」） */
const SETTLEMENT_SECONDS = 0;
const SPECTATOR_INITIAL_YAW = 0.42;

export interface ArenaSeatPose {
  seatIndex: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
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
  private mpContext: TabletopMultiplayerContext | null = null;
  private seatCameraYawOffset = 0;
  private mountGen = 0;
  private disposed = false;

  // 3D 结算舞台（支持收起复盘终局棋盘，不再强制倒计时踢回）
  private settlementStage = new SettlementStage3D();
  private settledKey: string | null = null;
  private settlementHidden = false;
  private lastCamPos = new THREE.Vector3();
  private lastAspect = 16 / 9;
  private lastViewportHeight = 900;
  private viewOffsetApplied = false;

  // 精雕立体 3D 星核魔方（支持 360° 拖拽自由旋转 + 甩转惯性）
  private magicCube: HuxinMagicCube;
  private roundTableParts: THREE.Object3D[] = [];
  private roundTableVisible = true;
  private tableAura: THREE.Mesh;
  private tableAuraMat: THREE.MeshBasicMaterial;
  private tableLightAnchor: THREE.Object3D;
  private tableLightSource: {
    anchor: THREE.Object3D;
    color: THREE.Color;
    intensity: number;
    distance: number;
    decay: number;
  };
  private lanterns: THREE.Group[] = [];
  private stoolNodes: THREE.Group[] = [];
  private teaSteamPuffs: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];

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
  private tableFactories = new Map<BoardGameKind, TabletopFactory>();
  private tableFactoryLoads = new Map<BoardGameKind, Promise<TabletopFactory>>();
  private loadingKind: BoardGameKind | null = null;
  private loadingProgress = 0;
  private loadingLabel = '';
  private loadingError: string | null = null;
  private lastLoadingPercentEmitted = -1;

  // 镜头平滑插值与自由环视偏移
  private orbitYaw = 0;
  private orbitElevation: number | null = null;
  private zoomFactor = 1.0;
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

  // 对外回调（通知 Vue 极简悬浮 HUD 刷新、头顶 3D 冒泡喊话、16 种棋牌拟真音效与联机开局请求）
  public onHudUpdated?: (snapshot: TabletopHudSnapshot) => void;
  public onBanter?: (text: string) => void;
  public onPlaySfx?: (kind: BoardSfxKind, stepIndex?: number) => void;
  public onRequestLaunchGame?: (kind: BoardGameKind) => void;
  /** 一局结束并展示完 3D 结算后，请求自动返回选局水晶 */
  public onRequestAutoReturn?: () => void;

  constructor(scene: THREE.Scene, sound: any = null, collider?: Pick<WorldCollider, 'addBoxVolume'>) {
    this.sound = sound;
    this.group = new THREE.Group();
    this.group.name = 'huxin_magic_arena';
    this.group.position.set(HUXIN_ARENA_CENTER.x, HUXIN_ARENA_CENTER.y, HUXIN_ARENA_CENTER.z);
    this.group.userData.noStaticBatch = true;
    collider?.addBoxVolume(
      HUXIN_ARENA_CENTER.x - 1.85,
      HUXIN_ARENA_CENTER.y,
      HUXIN_ARENA_CENTER.z - 1.85,
      HUXIN_ARENA_CENTER.x + 1.85,
      HUXIN_ARENA_CENTER.y + 0.72,
      HUXIN_ARENA_CENTER.z + 1.85,
    );
    collider?.addBoxVolume(
      HUXIN_ARENA_CENTER.x - 2.62,
      HUXIN_ARENA_CENTER.y + 0.72,
      HUXIN_ARENA_CENTER.z - 2.62,
      HUXIN_ARENA_CENTER.x + 2.62,
      HUXIN_ARENA_CENTER.y + 1.03,
      HUXIN_ARENA_CENTER.z + 2.62,
    );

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
    this.tableAura = tableAura;
    this.group.add(tableAura);

    // 桌缘东角青瓷小茶具（茶壶 + 两只茶盏 + 袅袅升起的 3D 茶烟热气，营造湖上雅弈氛围！）
    const porcelainMat = new THREE.MeshStandardMaterial({ color: 0x99d6c6, roughness: 0.18, metalness: 0.1 });
    const pot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10).scale(1, 0.78, 1), porcelainMat);
    pot.position.set(1.98, 1.11, -1.05);
    const cup1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.045, 0.08, 10), porcelainMat);
    cup1.position.set(1.88, 1.05, -0.78);
    const cup2 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.045, 0.08, 10), porcelainMat);
    cup2.position.set(2.12, 1.05, -0.82);
    this.group.add(pot, cup1, cup2);
    this.roundTableParts.push(pedestal, apron, tableSurface, goldRim, tableAura, pot, cup1, cup2);

    const steamGeo = new THREE.SphereGeometry(0.052, 8, 6);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf8fafc,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const puff = new THREE.Mesh(steamGeo, mat);
      puff.position.set(1.98, 1.24, -1.05);
      this.group.add(puff);
      this.teaSteamPuffs.push({ mesh: puff, mat });
    }

    // 亭内四角悬垂暖金丝绸宫灯（贴合四角屋檐，绝不挡住桌心魔方与湖景！）
    for (const [lx, lz] of [[-5.1, -5.1], [5.1, -5.1], [-5.1, 5.1], [5.1, 5.1]]) {
      const lan = createHangingLantern();
      lan.position.set(lx, 5.55, lz);
      this.group.add(lan);
      this.lanterns.push(lan);
    }

    // 桌面专属暖光主照明虚拟锚点（接入 SkyAndLighting 全局 2 光源池，避免为全湖所有 PBR 材质增加常驻第 3 盏 PointLight！）
    this.tableLightAnchor = new THREE.Object3D();
    this.tableLightAnchor.position.set(-1.45, 4.15, 0.85);
    this.group.add(this.tableLightAnchor);
    this.tableLightSource = {
      anchor: this.tableLightAnchor,
      color: new THREE.Color(0xffd28e),
      intensity: 0,
      distance: 20,
      decay: 1.3,
    };

    // 2. 外圈 6 席宽敞环绕红木雅座（Seat 0 固定在正西侧，坐西朝东面向大明湖全景与超然楼！）
    const stoolTopMat = new THREE.MeshStandardMaterial({ color: 0x7c202d, roughness: 0.42 });
    const stoolGeo = new THREE.CylinderGeometry(0.46, 0.38, 0.56, 8);
    const ringGeo = new THREE.TorusGeometry(0.5, 0.04, 6, 16).rotateX(Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const ang = Math.PI + (i / 6) * Math.PI * 2;
      const sx = Math.cos(ang) * 3.95;
      const sz = Math.sin(ang) * 3.95;
      collider?.addBoxVolume(
        HUXIN_ARENA_CENTER.x + sx - 0.46,
        HUXIN_ARENA_CENTER.y,
        HUXIN_ARENA_CENTER.z + sz - 0.46,
        HUXIN_ARENA_CENTER.x + sx + 0.46,
        HUXIN_ARENA_CENTER.y + 0.56,
        HUXIN_ARENA_CENTER.z + sz + 0.46,
      );
      const stoolNode = new THREE.Group();
      stoolNode.position.set(sx, 0, sz);
      const stool = new THREE.Mesh(stoolGeo, stoolTopMat);
      stool.position.y = 0.28;
      const sRing = new THREE.Mesh(ringGeo, goldMat);
      sRing.position.y = 0.56;
      stoolNode.add(stool, sRing);
      this.group.add(stoolNode);
      this.stoolNodes.push(stoolNode);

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

    // 4. 桌心悬浮精雕「3D 万象星核魔方」（360° 自由拖拽旋球 + 凸起金角与浮雕晶面！）
    this.magicCube = new HuxinMagicCube();
    this.magicCube.root.position.set(0, 1.18, 0);
    this.boardMount.add(this.magicCube.root);
    this.settlementStage.group.position.set(0, 1.28, 0);
    this.boardMount.add(this.settlementStage.group);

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

  public getVirtualLight() {
    return this.tableLightSource;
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

  /** 根据 6 人六角雅座或 4 人东南西北麻将方阵动态切换外圈红木圆凳排布，确保人人端坐真圆凳绝不悬空！ */
  public applyStoolLayout(mode: 'hex6' | 'quad4') {
    if (mode === 'quad4') {
      // 0: 正西(+Z local), 1: 正南(+X local), 2: 正东(-Z local), 3: 正北(-X local)
      const angles = [Math.PI, Math.PI * 0.5, 0, Math.PI * 1.5];
      for (let i = 0; i < this.stoolNodes.length; i++) {
        if (i < 4) {
          const ang = angles[i];
          const sx = Math.cos(ang) * 3.95;
          const sz = Math.sin(ang) * 3.95;
          this.stoolNodes[i].visible = true;
          this.stoolNodes[i].position.set(sx, 0, sz);
        } else {
          this.stoolNodes[i].visible = false;
        }
      }
    } else {
      for (let i = 0; i < this.stoolNodes.length; i++) {
        const ang = Math.PI + (i / 6) * Math.PI * 2;
        const sx = Math.cos(ang) * 3.95;
        const sz = Math.sin(ang) * 3.95;
        this.stoolNodes[i].visible = true;
        this.stoolNodes[i].position.set(sx, 0, sz);
      }
    }
  }

  /** 按逻辑座位计算外圈世界坐标圆凳位姿（支持 4 人麻将与 6 人圆桌） */
  public getGameSeatWorldPose(kind: BoardGameKind | null, gameSeatIndex: number, checkersCount: 2 | 3 | 6 = 2): ArenaSeatPose {
    if (kind === 'mahjong') {
      const angles = [Math.PI, Math.PI * 0.5, 0, Math.PI * 1.5];
      const ang = angles[((gameSeatIndex % 4) + 4) % 4];
      const sx = Math.cos(ang) * 3.95;
      const sz = Math.sin(ang) * 3.95;
      return {
        seatIndex: gameSeatIndex,
        x: HUXIN_ARENA_CENTER.x + sx,
        y: HUXIN_ARENA_CENTER.y + 0.54,
        z: HUXIN_ARENA_CENTER.z + sz,
        yaw: Math.atan2(-sx, -sz),
      };
    }
    const mapByKind: Record<string, number[]> = {
      jungle: [0, 3],
      xiangqi: [0, 3],
      gomoku: [0, 3],
      billiards: [0, 3],
      doudizhu: [0, 4, 2],
      checkers: checkersCount === 2 ? [0, 3] : checkersCount === 3 ? [0, 2, 4] : [0, 1, 2, 3, 4, 5],
    };
    const list = (kind && mapByKind[kind]) || [0, 3];
    const stoolIdx = list[((gameSeatIndex % list.length) + list.length) % list.length];
    return this.getSeatPose(stoolIdx);
  }

  /** 计算指定逻辑座位在 boardMount 局部系中的基准水平朝向角，让每位入座真人都从自己圆凳正视桌面！ */
  public setSeatCameraForGameSeat(kind: BoardGameKind | null, gameSeatIndex: number, checkersCount: 2 | 3 | 6 = 2) {
    if (gameSeatIndex < 0) {
      this.seatCameraYawOffset = 0;
      return;
    }
    if (kind === 'mahjong') {
      // 0->0, 1->+PI/2 (+X), 2->PI (-Z), 3->-PI/2 (-X)
      const offsets = [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5];
      this.seatCameraYawOffset = offsets[((gameSeatIndex % 4) + 4) % 4];
      return;
    }
    const mapByKind: Record<string, number[]> = {
      jungle: [0, 3],
      xiangqi: [0, 3],
      gomoku: [0, 3],
      billiards: [0, 3],
      doudizhu: [0, 4, 2],
      checkers: checkersCount === 2 ? [0, 3] : checkersCount === 3 ? [0, 2, 4] : [0, 1, 2, 3, 4, 5],
    };
    const list = (kind && mapByKind[kind]) || [0, 3];
    const stoolIdx = list[((gameSeatIndex % list.length) + list.length) % list.length];
    // getStoolLocalXZ(stoolIdx) = [-sin(ang)*R, cos(ang)*R] => atan2(x, z) = -ang
    this.seatCameraYawOffset = -(stoolIdx / 6) * Math.PI * 2;
  }

  /**
   * 镜头靠近本地座位且角度较低时，隐藏本地角色以免遮挡桌面。
   */
  public shouldHideLocalAvatarBody(): boolean {
    if (this.stage === 'idle' || this.stage === 'spectating' || this.stage === 'transforming') {
      return false;
    }
    if (this.cameraMode === 'topdown' || this.getOrbitElevation() > 1.04) {
      return false;
    }
    // 手机横屏：始终显示自己的座位角色（视角已上移抬高，不会遮挡牌桌）
    if (this.isCompactLandscape()) {
      return false;
    }
    return Math.abs(this.orbitYaw) < 0.32;
  }

  /** 手机横屏（视口高度 ≤ 560px 且宽屏）：需要给底部操作栏与自己的手牌让位 */
  private isCompactLandscape(): boolean {
    return this.lastViewportHeight > 0 && this.lastViewportHeight <= 560 && this.lastAspect > 1.25;
  }

  /** 离开桌面视角后恢复镜头的视口偏移（由主循环在 idle 时调用） */
  public releaseCamera(camera: THREE.PerspectiveCamera) {
    if (this.viewOffsetApplied) {
      camera.clearViewOffset();
      this.viewOffsetApplied = false;
    }
  }

  public get hasActiveTableGame(): boolean {
    return this.activeGame3D !== null;
  }

  public getActiveGame3D(): ITabletop3DGame | null {
    return this.activeGame3D;
  }

  public getCheckersPlayerCount(): 2 | 3 | 6 {
    if (this.activeGame3D?.kind === 'checkers') {
      const cnt = this.activeGame3D.getHudData().checkersPlayerCount;
      if (cnt === 2 || cnt === 3 || cnt === 6) return cnt;
    }
    return 2;
  }

  public setMultiplayerContext(ctx: TabletopMultiplayerContext | null) {
    this.mpContext = ctx;
    if (this.activeGame3D) {
      this.activeGame3D.setMultiplayerContext?.(ctx);
      if (ctx && ctx.mySeat >= 0) {
        this.setSeatCameraForGameSeat(this.activeGame3D.kind, ctx.mySeat, this.getCheckersPlayerCount());
      } else if (!ctx) {
        this.seatCameraYawOffset = 0;
      }
      this.emitHudSnapshot();
    }
  }

  /** 强制清理桌面上的 3D 棋局（如所有真人均离座或联机解散时停止后台 AI 循环） */
  public clearTableGame() {
    this.mountGen++;
    this.pendingStartGame = null;
    this.clearActiveGame3D();
    this.applyStoolLayout('hex6');
    this.seatCameraYawOffset = 0;
    this.magicCube.root.visible = true;
    if (this.stage === 'playing' || this.stage === 'spectating' || this.stage === 'transforming') {
      this.stage = 'cube';
    }
    this.emitHudSnapshot();
  }

  /** 进入 3D 湖心亭对弈桌：打开桌心 3D 魔方或恢复已有棋局，切入黄金赏景桌面视角 */
  public enterTableSession(initialCamPos?: THREE.Vector3) {
    this.resetCameraPose();
    if (initialCamPos) {
      this.camPosSmooth.copy(initialCamPos);
      this.camLookSmooth.set(HUXIN_ARENA_CENTER.x, HUXIN_ARENA_CENTER.y + 1.5, HUXIN_ARENA_CENTER.z);
      this.camInit = true;
    } else {
      this.camInit = false;
    }
    this.stage = this.activeGame3D ? 'playing' : 'cube';
    this.magicCube.root.visible = this.stage === 'cube';
    if (this.stage === 'cube') {
      this.applyStoolLayout('hex6');
      this.seatCameraYawOffset = 0;
      this.magicCube.alignToGame(this.selectedCubeGame, false);
      void this.preloadTabletopFactory(this.selectedCubeGame).catch((error: unknown) => {
        console.warn('[HuxinMagicArena] Tabletop preload failed:', error);
      });
    }
    this.emitHudSnapshot();
  }

  /** 以自由围观者身份切入近景看棋（不占用任何圆凳座席，全桌在座角色 100% 可见，且可发头顶冒泡弹幕！） */
  public enterSpectatorSession(initialCamPos?: THREE.Vector3) {
    if (!this.activeGame3D) return;
    this.resetCameraPose(SPECTATOR_INITIAL_YAW);
    this.seatCameraYawOffset = 0;
    if (initialCamPos) {
      this.camPosSmooth.copy(initialCamPos);
      this.camLookSmooth.set(HUXIN_ARENA_CENTER.x, HUXIN_ARENA_CENTER.y + 1.3, HUXIN_ARENA_CENTER.z);
      this.camInit = true;
    } else {
      this.camInit = false;
    }
    this.stage = 'spectating';
    this.magicCube.root.visible = false;
    this.emitHudSnapshot();
  }

  /** 离座返回自由漫游（联机棋局进行中时保留 3D 棋盘在桌上实时跳动供周围玩家围观！） */
  public leaveTableSession(keepBoardForMultiplayer = false) {
    this.stage = 'idle';
    this.pendingStartGame = null;
    this.loadingKind = null;
    this.loadingError = null;
    this.camInit = false;
    this.seatCameraYawOffset = 0;
    if (!keepBoardForMultiplayer) {
      this.mountGen++;
      this.clearActiveGame3D();
      this.applyStoolLayout('hex6');
      this.magicCube.root.visible = true;
    } else {
      this.magicCube.root.visible = !this.activeGame3D;
    }
    this.emitHudSnapshot();
  }

  /** 切回桌心 3D 魔方选局（隐藏旧棋盘，魔方浮现旋转） */
  public openCubeSelector() {
    this.mountGen++;
    this.clearActiveGame3D();
    this.applyStoolLayout('hex6');
    this.seatCameraYawOffset = 0;
    this.pendingStartGame = null;
    this.loadingKind = null;
    this.loadingError = null;
    this.stage = 'cube';
    this.resetCameraPose();
    this.magicCube.root.visible = true;
    this.magicCube.alignToGame(this.selectedCubeGame, false);
    this.emitHudSnapshot();
  }

  public selectCubeGame(kind: BoardGameKind) {
    this.selectedCubeGame = kind;
    this.magicCube.alignToGame(kind, false);
    const meta = BOARD_GAME_MAP[kind];
    this.tableAuraMat.color.setHex(meta.sweepColor);
    void this.preloadTabletopFactory(kind).catch((error: unknown) => {
      console.warn('[HuxinMagicArena] Tabletop preload failed:', error);
    });
    this.emitHudSnapshot();
  }

  /** 从 3D 魔方唤醒全岛流光变身并在流光扫过后直接在 3D 桌面上具象化对应棋牌！（backgroundOnly=true 时仅后台开局不劫持漫游房主镜头） */
  public launchGameOnTable(kind: BoardGameKind, backgroundOnly = false) {
    this.mountGen++;
    this.selectedCubeGame = kind;
    this.pendingStartGame = kind;
    this.loadingKind = kind;
    this.loadingProgress = 18;
    this.loadingLabel = `正在准备${BOARD_GAME_MAP[kind].shortName}桌面`;
    this.loadingError = null;
    this.lastLoadingPercentEmitted = 18;
    this.clearActiveGame3D();
    this.applyStoolLayout(kind === 'mahjong' ? 'quad4' : 'hex6');
    if (!backgroundOnly) {
      this.stage = 'transforming';
      this.resetCameraPose();
    }
    this.magicCube.root.visible = true;
    // 在流光扫岛期间只加载本次玩法，并在模块未就绪时继续显示进度。
    void this.requestTabletopFactory(kind, true).catch((error: unknown) => {
      console.error('[HuxinMagicArena] Tabletop launch failed:', error);
    });
    this.triggerTransform(kind, !backgroundOnly);
    this.emitHudSnapshot();
  }

  /** 供联机旁观者或同桌客机在收到房主棋局同步时直接在桌上具象化并更新 3D 棋盘（即使玩家在亭边步行也能实时看见每一步落子/翻牌！） */
  public syncRemoteTableGame(
    kind: BoardGameKind | null,
    serializedState: unknown,
    mpCtx: TabletopMultiplayerContext | null,
  ) {
    this.mpContext = mpCtx;
    const gen = ++this.mountGen;
    if (!kind) {
      this.pendingStartGame = null;
      this.clearActiveGame3D();
      this.applyStoolLayout('hex6');
      this.seatCameraYawOffset = 0;
      this.resetCameraPose();
      this.magicCube.root.visible = true;
      if (this.stage === 'playing' || this.stage === 'spectating' || this.stage === 'transforming') {
        this.stage = 'cube';
      }
      this.emitHudSnapshot();
      return;
    }
    this.selectedCubeGame = kind;
    this.applyStoolLayout(kind === 'mahjong' ? 'quad4' : 'hex6');
    const applySync = (factory: TabletopFactory) => {
      if (this.disposed || gen !== this.mountGen) return;
      if (!this.activeGame3D || this.activeGame3D.kind !== kind) {
        this.resetCameraPose();
        this.clearActiveGame3D();
        const inst = factory(kind, {
          onHudChange: () => this.emitHudSnapshot(),
          onBanter: (txt) => this.onBanter?.(txt),
          onPlaySfx: (sfxKind, stepIdx) => this.onPlaySfx?.(sfxKind, stepIdx),
        });
        this.boardMount.add(inst.root);
        this.activeGame3D = inst;
        this.magicCube.root.visible = false;
      }
      if (this.mpContext) {
        this.activeGame3D.setMultiplayerContext?.(this.mpContext);
        if (this.mpContext.mySeat >= 0) {
          this.setSeatCameraForGameSeat(kind, this.mpContext.mySeat, this.getCheckersPlayerCount());
        }
      }
      if (serializedState !== undefined && serializedState !== null) {
        this.activeGame3D.importState?.(serializedState);
      }
      if (this.mpContext && this.mpContext.mySeat >= 0 && (this.stage === 'cube' || this.stage === 'transforming')) {
        this.stage = 'playing';
      }
      this.emitHudSnapshot();
    };
    const cachedFactory = this.tableFactories.get(kind);
    if (cachedFactory) applySync(cachedFactory);
    else {
      void this.requestTabletopFactory(kind, false).then(applySync).catch((error: unknown) => {
        console.error('[HuxinMagicArena] Remote tabletop load failed:', error);
      });
    }
  }

  private resetCameraPose(yaw = 0) {
    this.cameraMode = 'scenic';
    this.orbitYaw = yaw;
    this.orbitElevation = null;
    this.zoomFactor = 1.0;
  }

  public useTabletopCameraControl() {
    if (this.stage !== 'playing' && this.stage !== 'spectating') return;
    const supportsOverheadView = this.activeGame3D?.kind === 'billiards' || this.activeGame3D?.kind === 'mahjong';
    const switchToOverhead = supportsOverheadView && this.cameraMode === 'scenic';
    this.resetCameraPose(this.stage === 'spectating' ? SPECTATOR_INITIAL_YAW : 0);
    if (switchToOverhead) this.cameraMode = 'topdown';
    this.emitHudSnapshot();
  }

  private getDefaultElevation(): number {
    const kind = this.activeGame3D?.kind;
    const isPortrait = this.lastAspect < 0.85;
    if (kind === 'mahjong') {
      return this.cameraMode === 'topdown' ? 1.3 : isPortrait ? 0.96 : 0.84;
    }
    if (kind === 'billiards') {
      return this.cameraMode === 'topdown' ? 1.44 : isPortrait ? 0.88 : 0.53;
    }
    if (kind === 'doudizhu') return isPortrait ? 0.89 : 0.71;
    return isPortrait ? 0.95 : 0.84;
  }

  private getOrbitElevation(): number {
    return this.orbitElevation ?? this.getDefaultElevation();
  }

  /** 支持桌面模式下的鼠标滚轮与双指捏合平滑缩放 */
  public zoomTabletopCamera(delta: number) {
    if (this.stage !== 'playing' && this.stage !== 'spectating' && this.stage !== 'cube') return;
    this.zoomFactor = THREE.MathUtils.clamp(this.zoomFactor + delta, 0.75, 1.35);
  }

  /** 根据当前棋桌阶段返回期望的专属国风配乐场景 */
  public getDesiredBgmScene(): BgmScene | null {
    if (this.stage === 'idle') return null;
    if (this.activeGame3D) return BOARD_GAME_MAP[this.activeGame3D.kind].bgmScene;
    if (this.stage === 'transforming' && this.pendingStartGame) {
      return BOARD_GAME_MAP[this.pendingStartGame].bgmScene;
    }
    return 'board_cube';
  }

  /** 选魔方阶段拖拽直接 360° 自由旋转 3D 星核魔方（带甩转惯性并自动高亮正对晶面！）；对局/观战阶段拖拽 360° 环视大明湖与棋桌 */
  public orbitCamera(deltaX: number, deltaY: number) {
    if (this.stage === 'cube') {
      const front = this.magicCube.dragRotate(deltaX, deltaY);
      if (front !== this.selectedCubeGame) {
        this.selectedCubeGame = front;
        this.tableAuraMat.color.setHex(BOARD_GAME_MAP[front].sweepColor);
        this.emitHudSnapshot();
      }
      return;
    }
    if (this.stage === 'playing' || this.stage === 'spectating') {
      // 台球在随杆模式下主动环视拖拽（例如右键拖动）时，自动切入全景自由环视模式，避免被随杆机位锁死！
      if (this.activeGame3D?.kind === 'billiards' && this.cameraMode === 'scenic' && (Math.abs(deltaX) > 0 || Math.abs(deltaY) > 0)) {
        this.cameraMode = 'topdown';
        if (this.orbitElevation === null) this.orbitElevation = 0.78;
        this.emitHudSnapshot();
      }
      this.orbitYaw = THREE.MathUtils.euclideanModulo(this.orbitYaw - deltaX * 0.0055 + Math.PI, Math.PI * 2) - Math.PI;
      if (deltaY !== 0) {
        this.orbitElevation = THREE.MathUtils.clamp(this.getOrbitElevation() + deltaY * 0.004, 0.32, 1.48);
      }
    }
  }

  /** 按下指针时检测是否落在前景 3D 手牌托架上（若是则开启 3D 连拖多选手牌，不旋转镜头！） */
  public beginPointerInteraction(ndcX: number, ndcY: number, camera: THREE.Camera): 'card-drag' | 'orbit' {
    if (this.stage === 'playing' && this.activeGame3D?.beginDragSelect) {
      if (this.activeGame3D.beginDragSelect(ndcX, ndcY, camera)) {
        return 'card-drag';
      }
    }
    return 'orbit';
  }

  public updatePointerCardDrag(ndcX: number, ndcY: number, camera: THREE.Camera) {
    if (this.stage === 'playing') {
      this.activeGame3D?.updateDragSelect?.(ndcX, ndcY, camera);
    }
  }

  public endPointerCardDrag() {
    if (this.stage === 'playing') {
      this.activeGame3D?.endDragSelect?.();
    }
  }

  public cancelPointerCardDrag() {
    this.activeGame3D?.cancelDragSelect?.();
  }

  /** 检测桌面鼠标是否悬停在可交互 3D 棋子/手牌/晶石上（用于切换 pointer 光标提升手感） */
  public checkPointerHover(ndcX: number, ndcY: number, camera: THREE.Camera): boolean {
    if (this.stage !== 'cube' && this.stage !== 'playing') return false;
    this._ndc.set(ndcX, ndcY);
    this._raycaster.setFromCamera(this._ndc, camera);
    if (this.stage === 'cube') {
      return this._raycaster.intersectObjects(this.magicCube.interactiveMeshes, false).length > 0;
    }
    if (this.stage === 'playing' && this.activeGame3D) {
      return this._raycaster.intersectObjects(this.activeGame3D.getInteractiveObjects(), false).length > 0;
    }
    return false;
  }

  /** 切换 3D 结算战报牌显隐，方便玩家自由复盘终局棋盘或麻将牌型 */
  public toggleSettlementPlaque() {
    if (!this.settledKey) return;
    this.settlementHidden = !this.settlementHidden;
    this.settlementStage.group.visible = !this.settlementHidden;
    this.emitHudSnapshot();
  }

  /** 处理桌面 3D 射线点击/触控（直点 3D 魔方晶面 或 直点 3D 棋子/棋盘/牌面！） */
  public handlePointerTap(ndcX: number, ndcY: number, camera: THREE.Camera): boolean {
    if (this.stage !== 'cube' && this.stage !== 'playing') return false;
    this._ndc.set(ndcX, ndcY);
    this._raycaster.setFromCamera(this._ndc, camera);

    if (this.stage === 'cube') {
      const hits = this._raycaster.intersectObjects(this.magicCube.interactiveMeshes, false);
      if (hits.length > 0) {
        const picked = hits[0].object.userData.cubeGameKind as BoardGameKind | undefined;
        if (picked) {
          if (this.selectedCubeGame === picked) {
            if (this.onRequestLaunchGame) {
              this.onRequestLaunchGame(picked);
            } else {
              this.launchGameOnTable(picked);
            }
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
    this.settledKey = null;
    this.hideSettlement();
    if (this.activeGame3D) {
      this.boardMount.remove(this.activeGame3D.root);
      this.activeGame3D.dispose();
      this.activeGame3D = null;
    }
  }

  private async preloadTabletopFactory(kind: BoardGameKind): Promise<TabletopFactory> {
    const cached = this.tableFactories.get(kind);
    if (cached) return cached;
    const existing = this.tableFactoryLoads.get(kind);
    if (existing) return existing;

    const promise = loadTabletopFactory(kind)
      .then((factory) => {
        this.tableFactories.set(kind, factory);
        this.tableFactoryLoads.delete(kind);
        return factory;
      })
      .catch((error: unknown) => {
        this.tableFactoryLoads.delete(kind);
        throw error;
      });
    this.tableFactoryLoads.set(kind, promise);
    return promise;
  }

  private async requestTabletopFactory(kind: BoardGameKind, reportLoading: boolean): Promise<TabletopFactory> {
    try {
      const factory = await this.preloadTabletopFactory(kind);
      if (this.disposed || (reportLoading && this.loadingKind !== kind)) return factory;
      if (reportLoading) {
        this.loadingProgress = Math.max(this.loadingProgress, 88);
        this.loadingLabel = `正在点亮${BOARD_GAME_MAP[kind].shortName}牌桌`;
        this.emitHudSnapshot();
        if (!this.transforming && this.pendingStartGame === kind) {
          this.pendingStartGame = null;
          this.mountGame3D(kind);
        }
      }
      return factory;
    } catch (error) {
      if (reportLoading && !this.disposed && this.loadingKind === kind) {
        this.loadingError = error instanceof Error ? error.message : '游戏资源加载失败';
        this.loadingLabel = '桌面加载失败，请返回选局后重试';
        this.pendingStartGame = null;
        this.loadingKind = null;
        this.transforming = false;
        this.magicCube.root.visible = true;
        // 仅当玩家当前在棋桌会话内时回退魔方态，后台房主漫游中不劫持其镜头
        if (this.stage !== 'idle') {
          this.stage = 'cube';
        }
        this.emitHudSnapshot();
      }
      throw error;
    }
  }

  private mountGame3D(kind: BoardGameKind) {
    const gen = ++this.mountGen;
    const applyMount = (factory: TabletopFactory) => {
      if (this.disposed || gen !== this.mountGen) return;
      if (this.stage === 'idle' && !this.mpContext?.enabled) return;
      if (this.stage === 'cube') return;
      this.clearActiveGame3D();
      this.applyStoolLayout(kind === 'mahjong' ? 'quad4' : 'hex6');
      const inst = factory(kind, {
        onHudChange: () => this.emitHudSnapshot(),
        onBanter: (txt) => this.onBanter?.(txt),
        onPlaySfx: (sfxKind, stepIdx) => this.onPlaySfx?.(sfxKind, stepIdx),
      });
      if (this.mpContext) {
        inst.setMultiplayerContext?.(this.mpContext);
        if (this.mpContext.mySeat >= 0) {
          this.setSeatCameraForGameSeat(kind, this.mpContext.mySeat, this.getCheckersPlayerCount());
        }
      } else {
        this.seatCameraYawOffset = 0;
      }
      inst.root.scale.setScalar(0.01);
      this.boardMount.add(inst.root);
      this.activeGame3D = inst;
      this.boardPopTimer = 0.38;
      this.magicCube.root.visible = false;
      if (this.stage !== 'idle' && this.stage !== 'spectating') {
        this.stage = 'playing';
      }
      if (this.mpContext?.enabled && this.mpContext.isHost && inst.exportState) {
        this.mpContext.onPushState?.(inst.exportState());
      }
      this.emitHudSnapshot();
    };

    const cachedFactory = this.tableFactories.get(kind);
    if (cachedFactory) {
      applyMount(cachedFactory);
    } else {
      void this.requestTabletopFactory(kind, true).then(applyMount).catch((error: unknown) => {
        console.error('[HuxinMagicArena] Tabletop mount failed:', error);
      });
    }
  }

  public getHudSnapshot(): TabletopHudSnapshot {
    const activeKind = this.activeGame3D?.kind ?? null;
    const desiredMeta = activeKind
      ? BOARD_GAME_MAP[activeKind]
      : this.stage === 'transforming' && this.pendingStartGame
        ? BOARD_GAME_MAP[this.pendingStartGame]
        : null;
    const base: TabletopHudSnapshot = {
      stage: this.stage,
      selectedCubeGame: this.selectedCubeGame,
      activeGame: activeKind,
      cameraMode: this.cameraMode,
      turnText: '✨ 拨动万象晶核 · 选定后全岛流光变身',
      turnTone: 'normal',
      ruleHint: '拖动光环或点下方快捷图标，点击正前方晶石直接开局',
      canUndo: false,
      settlementHidden: this.settlementHidden,
      isSpectating: this.stage === 'spectating',
      isMultiplayer: Boolean(this.mpContext?.enabled),
      mySeat: this.mpContext ? this.mpContext.mySeat : 0,
      humanPlayerCount: this.mpContext ? this.mpContext.humanSeats.length : 1,
      bgmScene: desiredMeta ? desiredMeta.bgmScene : 'board_cube',
      bgmTitle: desiredMeta ? desiredMeta.bgmTitle : '《湖心星枢》',
      loadingProgress: this.stage === 'transforming' ? this.loadingProgress : undefined,
      loadingLabel: this.stage === 'transforming' ? this.loadingLabel : undefined,
      loadingError: this.loadingError,
      ddz: null,
      mj: null,
    };
    if ((this.stage === 'playing' || this.stage === 'spectating') && this.activeGame3D) {
      const data = this.activeGame3D.getHudData();
      if (this.stage === 'spectating') {
        return {
          ...base,
          ...data,
          isSpectating: true,
          canUndo: false,
          confirmLabel: null,
          ddz: data.ddz ? { ...data.ddz, isMyBid: false, isMyPlay: false, hand: [] } : null,
          mj: data.mj ? { ...data.mj, isMyTurn: false, claimOptions: [], hand: [] } : null,
        };
      }
      return { ...base, ...data };
    }
    return base;
  }

  private emitHudSnapshot() {
    const snap = this.getHudSnapshot();
    this.trackSettlement(snap);
    this.onHudUpdated?.(snap);
  }

  /** 一局结束 → 弹出 3D 结算舞台（常驻展示，支持随时收起复盘终局）；新局/离桌 → 收起 */
  private trackSettlement(snap: TabletopHudSnapshot) {
    const s = snap.settlement ?? null;
    const live = (snap.stage === 'playing' || snap.stage === 'spectating') && this.activeGame3D !== null;
    if (!s || !live) {
      if (this.settlementStage.active) this.hideSettlement();
      if (!s) {
        this.settledKey = null;
        this.settlementHidden = false;
      }
      return;
    }
    if (this.settledKey === s.matchKey) return;
    this.settledKey = s.matchKey;
    this.settlementHidden = false;
    this.settlementStage.show(s, SETTLEMENT_SECONDS);
  }

  private hideSettlement() {
    this.settlementStage.hide();
    this.settlementHidden = false;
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

    // 仅保留当前激活主题，及时释放已退出的全息主题网格与精灵贴图显存
    for (const [k, tg] of Array.from(this.themeGroups.entries())) {
      if (k === kind) {
        tg.visible = true;
        for (const ch of tg.children) {
          const baseScale = (ch.userData.baseScale as THREE.Vector3 | undefined) ?? new THREE.Vector3(1, 1, 1);
          ch.scale.copy(baseScale).multiplyScalar(0.001);
        }
      } else {
        this.group.remove(tg);
        disposeObject3D(tg, { disposeTextures: true });
        this.themeGroups.delete(k);
        this.themeOrbiters.delete(k);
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

  /** 适配屏幕比例的对局机位，围绕桌面平滑旋转并保留玩家拖动后选定的俯角。 */
  public updateTabletopCamera(
    camera: THREE.PerspectiveCamera,
    dt: number,
    aspect: number,
    viewportHeight = 900,
  ): boolean {
    if (this.stage === 'idle') return false;
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const safeAspect = Math.max(0.42, Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9);
    const isPortrait = safeAspect < 0.85;
    this.lastAspect = safeAspect;
    if (Number.isFinite(viewportHeight) && viewportHeight > 0) {
      this.lastViewportHeight = viewportHeight;
    }
    const compactLandscape = this.isCompactLandscape();
    const targetFov = isPortrait ? 70 : compactLandscape ? 62 : 56;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    const tanHalfV = Math.tan(THREE.MathUtils.degToRad(targetFov * 0.5));
    const tanHalfH = tanHalfV * safeAspect;

    if (this.stage === 'transforming') {
      // 全岛 1.45s 宏大流光扫过俯瞰运镜
      const p = Math.min(1, this.sweepAge / this.sweepDuration);
      const ang = -0.35 + p * 0.85;
      const dist = 22.5 * (isPortrait ? 1.18 : 1.0);
      this._tmpTargetPos.set(
        HUXIN_ARENA_CENTER.x - Math.cos(ang) * dist,
        HUXIN_ARENA_CENTER.y + 13.8,
        HUXIN_ARENA_CENTER.z + Math.sin(ang) * dist,
      );
      this._tmpTargetLook.set(HUXIN_ARENA_CENTER.x + 2.0, HUXIN_ARENA_CENTER.y + 3.0, HUXIN_ARENA_CENTER.z);
    } else if (this.stage === 'cube') {
      // 魔方选局：按视锥宽度精确自适应拉距，同时限制最大距 <= 4.75m 避免退入湖心亭西侧木梯产生遮挡
      const minCubeDist = 1.5 / (0.72 * tanHalfH);
      const dist = Math.max(3.95, Math.min(4.75, minCubeDist)) * this.zoomFactor;
      this._tmpTargetPos.set(0, 1.95, dist);
      this.boardMount.localToWorld(this._tmpTargetPos);

      this._tmpTargetLook.set(0, 1.28, -0.2);
      this.boardMount.localToWorld(this._tmpTargetLook);
    } else {
      // 对局与观战阶段：优先询问游戏是否提供专属第三人称镜头（如台球随杆视角），否则沿用通用桌面视锥包络计算
      const rig = this.activeGame3D?.getCameraRig?.(this.cameraMode, isPortrait, this.stage === 'spectating') ?? null;
      if (rig) {
        // zoomFactor 沿 look→pos 方向缩放
        this._tmpTargetPos.copy(rig.pos).sub(rig.look).multiplyScalar(this.zoomFactor).add(rig.look);
        this._tmpTargetLook.copy(rig.look);
        this.boardMount.localToWorld(this._tmpTargetPos);
        this.boardMount.localToWorld(this._tmpTargetLook);
      } else {
        const kind = this.activeGame3D?.kind ?? 'jungle';
        const isCardGame = kind === 'doudizhu' || kind === 'mahjong';

        // 每款棋牌的物理包围半径（中心半宽、中心半深、近景牌架/前缘半宽与前缘 Z）
        const boundsByKind: Record<BoardGameKind, { halfW: number; halfD: number; nearHalfW: number; nearZ: number }> = {
          jungle: { halfW: 1.45, halfD: 1.45, nearHalfW: 1.38, nearZ: 1.35 },
          xiangqi: { halfW: 1.54, halfD: 1.64, nearHalfW: 1.46, nearZ: 1.56 },
          gomoku: { halfW: 1.54, halfD: 1.54, nearHalfW: 1.48, nearZ: 1.48 },
          checkers: { halfW: 1.72, halfD: 1.72, nearHalfW: 1.52, nearZ: 1.65 },
          doudizhu: { halfW: 1.65, halfD: 1.75, nearHalfW: 1.67, nearZ: 1.72 },
          mahjong: { halfW: 1.68, halfD: 1.68, nearHalfW: 1.59, nearZ: 1.64 },
          billiards: { halfW: 1.62, halfD: 0.98, nearHalfW: 1.5, nearZ: 1.02 },
        };
        const b = boundsByKind[kind];

        let baseDist: number;
        let lookDistForward: number;
        let lookY: number;
        const fitElevation = this.getDefaultElevation();
        const cosE = Math.cos(fitElevation);

        if (this.cameraMode === 'topdown') {
          lookDistForward = kind === 'billiards' ? 0 : -0.04;
          lookY = kind === 'billiards' ? -0.14 : 0.06;
          const minDistW = b.halfW / ((kind === 'billiards' ? 0.88 : 0.86) * tanHalfH);
          const minDistD = b.halfD / ((kind === 'billiards' ? 0.82 : 0.78) * tanHalfV);
          baseDist = Math.max(kind === 'billiards' ? 3.15 : 4.0, minDistW, minDistD);
        } else if (isCardGame) {
          lookDistForward = 0;
          lookY = isPortrait ? 0.16 : 0.22;
          if (isPortrait) {
            const minDistCenter = b.halfW / (0.9 * tanHalfH);
            const minDistNear = b.nearHalfW / (0.86 * tanHalfH) + b.nearZ * cosE;
            baseDist = Math.max(4.6, minDistCenter, minDistNear);
          } else {
            const minHorizNear = b.nearZ * cosE + b.nearHalfW / (0.9 * tanHalfH);
            const minHorizCenter = b.halfW / (0.9 * tanHalfH);
            baseDist = Math.max(3.68, minHorizNear, minHorizCenter);
          }
        } else {
          lookDistForward = kind === 'billiards' ? (isPortrait ? 0.16 : 0.68) : 0;
          lookY = kind === 'billiards' ? (isPortrait ? 0.22 : 0.46) : 0.14;
          if (isPortrait) {
            const minDistCenter = b.halfW / (0.88 * tanHalfH);
            const minDistNear = b.nearHalfW / (0.86 * tanHalfH) + b.nearZ * cosE * 0.45;
            baseDist = Math.max(4.45, minDistCenter, minDistNear);
          } else {
            const minHorizNear = b.nearZ * cosE + b.nearHalfW / (0.9 * tanHalfH);
            const minHorizCenter = b.halfW / (0.88 * tanHalfH);
            baseDist = Math.max(4.1, Math.max(minHorizNear, minHorizCenter) / cosE);
          }
        }

        const elevation = this.getOrbitElevation();
        // 约束最大水平半径 <= 4.35m（亭内开间净空半径），彻底杜绝竖屏后退穿入西侧阶梯或角柱造成黑块遮挡！
        const maxPavilionDist = 4.35 / Math.max(0.35, Math.cos(elevation));
        // 斜看方形棋盘时仅在水平方向略微拉远给靠近操作栏的角留出空间，保持纯水平环视高度不变
        const diagonalMargin = kind === 'xiangqi' ? 0.06 * Math.abs(Math.sin(2 * this.orbitYaw)) : 0;
        const finalDist = Math.min(isPortrait ? maxPavilionDist : 8.6, baseDist * this.zoomFactor);
        const totalYaw = this.seatCameraYawOffset + this.orbitYaw;
        const horiz = Math.cos(elevation) * finalDist * (1 + diagonalMargin);
        const vert = Math.sin(elevation) * finalDist;
        const lx = Math.sin(totalYaw) * horiz;
        const lz = Math.cos(totalYaw) * horiz;

        this._tmpTargetPos.set(lx, vert + 0.15, lz);
        this.boardMount.localToWorld(this._tmpTargetPos);

        const lookX = -Math.sin(this.seatCameraYawOffset) * lookDistForward;
        const lookZ = -Math.cos(this.seatCameraYawOffset) * lookDistForward;
        this._tmpTargetLook.set(lookX, lookY, lookZ);
        this.boardMount.localToWorld(this._tmpTargetLook);
      }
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
    this.lastCamPos.copy(this.camPosSmooth);

    // 手机横屏：画面整体上移，把近景手牌/自己的座位让出底部操作栏，避免被遮挡
    if (compactLandscape && (this.stage === 'playing' || this.stage === 'spectating')) {
      const H = 1000;
      camera.setViewOffset(H * safeAspect, H, 0, H * 0.13, H * safeAspect, H);
      this.viewOffsetApplied = true;
    } else if (this.viewOffsetApplied) {
      camera.clearViewOffset();
      this.viewOffsetApplied = false;
    }
    return true;
  }

  public update(
    dt: number,
    elapsed: number,
    focusX = HUXIN_ARENA_CENTER.x,
    focusZ = HUXIN_ARENA_CENTER.z,
    wallDt = dt,
  ) {
    const safeDt = Math.min(0.05, Math.max(0, dt));

    // 台球局隐藏圆玉台与茶具，换上落地实木台球桌；其余时刻恢复（木质麻将桌与斗地主牌桌隐藏外圈霓虹光环以免违和）
    const wantRound = this.activeGame3D?.kind !== 'billiards';
    if (wantRound !== this.roundTableVisible) {
      this.roundTableVisible = wantRound;
      for (const part of this.roundTableParts) {
        part.visible = wantRound;
      }
    }
    this.tableAura.visible = wantRound && this.activeGame3D?.kind !== 'mahjong' && this.activeGame3D?.kind !== 'doudizhu';

    // 靠近湖心亭 38m 内开启暖金桌面主灯，离开归零释放给全局动态光池
    const dist = Math.hypot(focusX - HUXIN_ARENA_CENTER.x, focusZ - HUXIN_ARENA_CENTER.z);
    const targetIntensity = dist < 38 ? (this.stage !== 'idle' ? 4.4 : 3.2) : 0;
    this.tableLightSource.intensity = THREE.MathUtils.lerp(
      this.tableLightSource.intensity,
      targetIntensity,
      Math.min(1, safeDt * 6),
    );

    // 亭内四角丝绸宫灯随湖风轻摆 + 青瓷茶壶袅袅升起 3D 热茶烟
    for (let i = 0; i < this.lanterns.length; i++) {
      this.lanterns[i].rotation.z = Math.sin(elapsed * 1.4 + i * 1.5) * 0.055;
      this.lanterns[i].rotation.x = Math.cos(elapsed * 1.1 + i * 1.2) * 0.04;
    }
    const showSteam = dist < 38 && this.roundTableVisible;
    for (let i = 0; i < this.teaSteamPuffs.length; i++) {
      const sp = this.teaSteamPuffs[i];
      sp.mesh.visible = showSteam;
      if (showSteam) {
        const phase = (elapsed * 0.38 + i * 0.25) % 1;
        sp.mesh.position.set(
          1.98 + Math.sin(elapsed * 1.7 + i * 2.1) * 0.065 * phase,
          1.22 + phase * 0.72,
          -1.05 + Math.cos(elapsed * 1.4 + i * 1.6) * 0.065 * phase,
        );
        sp.mesh.scale.setScalar(0.65 + phase * 1.45);
        sp.mat.opacity = Math.sin(phase * Math.PI) * 0.26;
      }
    }

    // 1. 精雕立体 3D 万象星核魔方（支持 360° 拖拽自由旋转 + 惯性甩转 + 自动识别朝前晶面！）
    if (this.magicCube.root.visible) {
      const cubeMode = this.transforming ? 'transforming' : this.stage === 'cube' ? 'cube' : 'idle';
      this.magicCube.update(
        safeDt,
        elapsed,
        cubeMode,
        (frontKind) => {
          this.selectedCubeGame = frontKind;
          this.tableAuraMat.color.setHex(BOARD_GAME_MAP[frontKind].sweepColor);
          this.emitHudSnapshot();
        },
        this.selectedCubeGame,
      );
    }
    this.tableAuraMat.opacity = 0.42 + Math.sin(elapsed * 3.0) * 0.14;

    // 2. 更新 3D 全岛流光扫描波 + 波前同步显形主题奇观（按真实流逝时间推进，避免低帧率/软件渲染把 1.45s 过渡拉长数十秒）
    if (this.transforming) {
      const sweepStep = Math.max(safeDt, Math.min(this.sweepDuration, Math.max(0, wallDt)));
      this.sweepAge += sweepStep;
      const p = Math.min(1, this.sweepAge / this.sweepDuration);
      this.loadingProgress = Math.max(this.loadingProgress, Math.floor(18 + p * 68));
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
            const baseScale = (ch.userData.baseScale as THREE.Vector3 | undefined) ?? new THREE.Vector3(1, 1, 1);
            ch.scale.copy(baseScale).multiplyScalar(Math.max(0.001, pop));
          }
        }
      }

      if (p >= 1) {
        this.transforming = false;
        this.sweepGroup.visible = false;
        if (this.sweepTargetTheme) {
          const tg = this.themeGroups.get(this.sweepTargetTheme);
          if (tg) {
            for (const ch of tg.children) {
              const baseScale = (ch.userData.baseScale as THREE.Vector3 | undefined) ?? new THREE.Vector3(1, 1, 1);
              ch.scale.copy(baseScale);
            }
          }
        }
        // 流光扫完，直接在 3D 桌面上弹出具象化的 3D 棋盘/牌桌！
        if (this.pendingStartGame) {
          const toMount = this.pendingStartGame;
          if (this.tableFactories.has(toMount)) {
            this.pendingStartGame = null;
            this.loadingProgress = 100;
            this.mountGame3D(toMount);
          } else {
            this.loadingProgress = 90;
            this.loadingLabel = `等待${BOARD_GAME_MAP[toMount].shortName}资源完成`;
            this.emitHudSnapshot();
          }
        }
      }
    }

    if (this.stage === 'transforming' && this.lastLoadingPercentEmitted !== this.loadingProgress) {
      const bucket = Math.floor(this.loadingProgress / 2) * 2;
      if (bucket !== this.lastLoadingPercentEmitted) {
        this.lastLoadingPercentEmitted = bucket;
        this.emitHudSnapshot();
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

    // 3.5 3D 结算舞台更新（仅在 SETTLEMENT_SECONDS > 0 时才自动退回）
    if (this.settlementStage.active) {
      const left = this.settlementStage.update(safeDt, elapsed, this.lastCamPos);
      if (SETTLEMENT_SECONDS > 0 && left <= 0) {
        this.hideSettlement();
        const mp = this.mpContext;
        if (this.stage === 'playing' && (!mp?.enabled || mp.isHost)) {
          this.onRequestAutoReturn?.();
        }
      }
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
    this.disposed = true;
    this.mountGen++;
    this.clearActiveGame3D();
    this.settlementStage.dispose();
    this.group.parent?.remove(this.group);
    disposeObject3D(this.group, { disposeTextures: true });
    this.themeGroups.clear();
    this.themeOrbiters.clear();
  }
}
