import * as THREE from 'three';
import {
  JUNGLE_COLS,
  JUNGLE_NAMES,
  JUNGLE_ROWS,
  applyJungleAction,
  applyJungleFlip,
  createJungleState,
  getJungleAliveCounts,
  getJunglePieceMoves,
  pickJungleAiAction,
  undoJungleMove,
  type JungleAction,
  type JunglePiece,
  type JungleRank,
  type JungleSide,
  type JungleState,
} from '../engines/jungleEngine';
import { disposeObject3D } from '../../threeDispose';
import {
  MovePathTrail3D,
  createSeatedGuofengCompanion,
  formatMatchDuration,
  getStoolLocalXZ,
  keepAliveGeo,
  keepAliveMat,
  stepPieceSettles,
  stepPieceTweens,
  type PieceHopTween,
  type PieceSettleBounce,
  type SeatedCompanionHandle,
} from './boardHelpers';
import { getJungleMysteryBackTexture, getJunglePieceTexture } from './boardTextures';
import { getTableBadgeTexture } from './tableStatusTextures';
import { VOX_JUNGLE_BLOCK_GEO, VOX_JUNGLE_DEAD_GEO, VOX_JUNGLE_SHELL_MAT } from './voxelCardGeo';
import type {
  ITabletop3DGame,
  TabletopCallbacks,
  TabletopHudSnapshot,
  TabletopMultiplayerContext,
  TabletopSettlementSummary,
} from './types';

const CELL = 0.56;
const HALF_SPAN = ((JUNGLE_COLS - 1) * CELL) / 2; // 0.84m

const RECESS_GEO = keepAliveGeo(new THREE.BoxGeometry(0.5, 0.018, 0.5));
const SELECT_FRAME_GEO = keepAliveGeo(new THREE.RingGeometry(0.25, 0.31, 4).rotateX(-Math.PI / 2).rotateY(Math.PI / 4));
const TARGET_FRAME_GEO = keepAliveGeo(new THREE.RingGeometry(0.22, 0.285, 4).rotateX(-Math.PI / 2).rotateY(Math.PI / 4));
const PAD_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.14, 0.15, 0.02, 20));
const SHADOW_GEO = keepAliveGeo(new THREE.PlaneGeometry(0.5, 0.5).rotateX(-Math.PI / 2));
const BURST_RING_GEO = keepAliveGeo(new THREE.RingGeometry(0.16, 0.26, 28).rotateX(-Math.PI / 2));

const RECESS_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({ color: 0x132620, roughness: 0.42, metalness: 0.12 }),
);
const SHADOW_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.26, depthWrite: false }),
);

const SELECT_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.95, side: THREE.DoubleSide }),
);
const STEP_PAD_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0x4ade80,
    transparent: true,
    opacity: 0.84,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
);
const CAPTURE_PAD_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0xf87171,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
);
const MUTUAL_PAD_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
);
const HINT_PAD_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
);

// 全局共享兽牌材质缓存池（带温润灯影反光与自发光保底，避免暗光发灰或平面贴纸感）
const jungleFrontMatCache = new Map<string, THREE.MeshStandardMaterial>();
let jungleBackMatCached: THREE.MeshStandardMaterial | null = null;

function getSharedJungleFrontMat(side: JungleSide, rank: JungleRank): THREE.MeshStandardMaterial {
  const key = `${side}:${rank}`;
  const cached = jungleFrontMatCache.get(key);
  if (cached) return cached;
  const meta = JUNGLE_NAMES[rank];
  const frontTex = getJunglePieceTexture(side, meta.name, rank);
  const mat = keepAliveMat(
    new THREE.MeshStandardMaterial({
      ...(frontTex ? { map: frontTex, emissiveMap: frontTex } : { color: side === 'red' ? 0xdc2626 : 0x2563eb }),
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.34,
      roughness: 0.32,
      metalness: 0.08,
    }),
  );
  jungleFrontMatCache.set(key, mat);
  return mat;
}

function getSharedJungleBackMat(): THREE.MeshStandardMaterial {
  if (jungleBackMatCached) return jungleBackMatCached;
  const backTex = getJungleMysteryBackTexture();
  jungleBackMatCached = keepAliveMat(
    new THREE.MeshStandardMaterial({
      ...(backTex ? { map: backTex, emissiveMap: backTex } : { color: 0x1e1b2e }),
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.3,
      roughness: 0.36,
      metalness: 0.16,
    }),
  );
  return jungleBackMatCached;
}

const badgeSpriteMatCache = new Map<string, THREE.SpriteMaterial>();
function getJungleActionBadgeMat(kind: 'capture' | 'mutual'): THREE.SpriteMaterial {
  const cached = badgeSpriteMatCache.get(kind);
  if (cached) return cached;
  const tex =
    kind === 'capture'
      ? getTableBadgeTexture('吃', 'rgba(185, 28, 28, 0.92)', '#fecaca', '#fffbeb')
      : getTableBadgeTexture('兑', 'rgba(180, 83, 9, 0.92)', '#fde047', '#fffbeb');
  const mat = keepAliveMat(
    new THREE.SpriteMaterial({
      ...(tex ? { map: tex } : { color: kind === 'capture' ? 0xef4444 : 0xfacc15 }),
      transparent: true,
      depthWrite: false,
    }),
  );
  badgeSpriteMatCache.set(kind, mat);
  return mat;
}

function gridToLocal(r: number, c: number): [number, number] {
  return [-HALF_SPAN + c * CELL, -HALF_SPAN + r * CELL];
}

export class JungleTable3D implements ITabletop3DGame {
  public readonly kind = 'jungle' as const;
  public readonly root = new THREE.Group();

  private state: JungleState = createJungleState();
  private vsAi = true;
  private mp: TabletopMultiplayerContext | null = null;
  private selected: [number, number] | null = null;
  private hintCell: [number, number] | null = null;
  private legalMoves: Extract<JungleAction, { kind: 'move' }>[] = [];
  private aiThinking = false;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: TabletopCallbacks;
  private matchSeq = 1;
  private syncedMoveCount = 0;
  private startedAt = Date.now();
  private endedAt: number | null = null;
  private ratKillsElephant = false;
  private mutualCount = 0;
  private lastAnimTotalSec = 0;

  private tileMeshes: THREE.Object3D[] = [];
  private pieceGroup = new THREE.Group();
  private shadowGroup = new THREE.Group();
  private deadGroup = new THREE.Group();
  private markerGroup = new THREE.Group();
  private badgeGroup = new THREE.Group();
  private pathTrail = new MovePathTrail3D();
  private selectFrame: THREE.Mesh;
  private lastFromFrame: THREE.Mesh;
  private lastActionFrame: THREE.Mesh;
  private burstRing: THREE.Mesh;
  private burstMat: THREE.MeshBasicMaterial;
  private burstTimer = 0;
  private tweens: PieceHopTween[] = [];
  private settles: PieceSettleBounce[] = [];
  private companion: SeatedCompanionHandle;

  constructor(callbacks: TabletopCallbacks) {
    this.callbacks = callbacks;
    this.root.name = 'table3d_jungle_blind4x4';

    // 1. 精雕红木鎏金 4×4 十六格方盘底座
    const rosewoodMat = new THREE.MeshStandardMaterial({ color: 0x3b2012, roughness: 0.42, metalness: 0.16 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.25, metalness: 0.72 });
    const jadeTopMat = new THREE.MeshStandardMaterial({ color: 0x1b3b32, roughness: 0.36, metalness: 0.1 });

    const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.085, 2.58), rosewoodMat);
    boardFrame.position.y = 0.032;
    const boardInner = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.026, 2.38), jadeTopMat);
    boardInner.position.y = 0.078;
    const goldBorder = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.02, 2.44), goldMat);
    goldBorder.position.y = 0.072;
    this.root.add(boardFrame, goldBorder, boardInner);

    // 16 枚青玉凹槽格（每格均可点击选子或落子）
    for (let r = 0; r < JUNGLE_ROWS; r++) {
      for (let c = 0; c < JUNGLE_COLS; c++) {
        const [x, z] = gridToLocal(r, c);
        const recess = new THREE.Mesh(RECESS_GEO, RECESS_MAT);
        recess.position.set(x, 0.092, z);
        recess.userData.cell = [r, c];
        this.root.add(recess);
        this.tileMeshes.push(recess);
      }
    }

    // 2. 左右两侧雕花阵亡兽牌收纳木匣（展示被吃与同归于尽的 3D 兽牌！）
    for (const sx of [-1.62, 1.62]) {
      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.06, 2.28), rosewoodMat);
      tray.position.set(sx, 0.03, 0);
      const trayFelt = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 0.015, 2.18),
        new THREE.MeshStandardMaterial({ color: sx < 0 ? 0x450a0a : 0x172554, roughness: 0.65 }),
      );
      trayFelt.position.set(sx, 0.062, 0);
      this.root.add(tray, trayFelt);
    }

    // 3. 选中高亮框、上一步标记与翻牌/同归于尽冲击光环
    this.selectFrame = new THREE.Mesh(SELECT_FRAME_GEO, SELECT_MAT);
    this.selectFrame.visible = false;

    const lastMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    this.lastFromFrame = new THREE.Mesh(SELECT_FRAME_GEO, lastMat);
    this.lastFromFrame.visible = false;
    this.lastActionFrame = new THREE.Mesh(SELECT_FRAME_GEO, lastMat);
    this.lastActionFrame.visible = false;

    this.burstMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.burstRing = new THREE.Mesh(BURST_RING_GEO, this.burstMat);
    this.burstRing.visible = false;

    this.root.add(
      this.selectFrame,
      this.lastFromFrame,
      this.lastActionFrame,
      this.burstRing,
      this.shadowGroup,
      this.pathTrail.group,
      this.markerGroup,
      this.badgeGroup,
      this.deadGroup,
      this.pieceGroup,
    );

    // 4. 对岸 3 号红木圆凳上的真实四季国风茶友（秋枫雅帽）
    const [cx, cz] = getStoolLocalXZ(3);
    this.companion = createSeatedGuofengCompanion(3, cx, cz, 'autumn_maple');
    this.root.add(this.companion.group);

    this.rebuildPieces();
  }

  private get mySeat(): 0 | 1 | -1 {
    if (this.mp?.enabled) {
      return this.mp.mySeat === 0 || this.mp.mySeat === 1 ? this.mp.mySeat : -1;
    }
    return 0;
  }

  private isSeatHuman(seat: 0 | 1): boolean {
    if (this.mp?.enabled) {
      return this.mp.humanSeats.includes(seat);
    }
    return seat === 0 || !this.vsAi;
  }

  private buildBeastBlock(piece: JunglePiece, isMiniDead = false): THREE.Mesh {
    const frontMat = getSharedJungleFrontMat(piece.side, piece.rank);
    const backMat = getSharedJungleBackMat();
    // 体素方牌 3 材质槽: 0=乌檀鎏金防窥壳, 1=+Y正面像素神兽, 2=-Y乌木八卦盲背
    return new THREE.Mesh(isMiniDead ? VOX_JUNGLE_DEAD_GEO : VOX_JUNGLE_BLOCK_GEO, [
      VOX_JUNGLE_SHELL_MAT,
      frontMat,
      backMat,
    ]);
  }

  private triggerBurst(x: number, z: number, colorHex: number) {
    this.burstRing.position.set(x, 0.115, z);
    this.burstRing.scale.setScalar(0.5);
    this.burstMat.color.setHex(colorHex);
    this.burstMat.opacity = 0.95;
    this.burstRing.visible = true;
    this.burstTimer = 0.42;
  }

  private rebuildPieces(animateAction?: JungleAction | null, preLift = false) {
    this.tweens.length = 0;
    this.settles.length = 0;
    this.lastAnimTotalSec = 0;
    this.pathTrail.clear();
    while (this.pieceGroup.children.length > 0) {
      const ch = this.pieceGroup.children[0];
      this.pieceGroup.remove(ch);
      disposeObject3D(ch);
    }
    while (this.shadowGroup.children.length > 0) {
      this.shadowGroup.remove(this.shadowGroup.children[0]);
    }
    while (this.deadGroup.children.length > 0) {
      const ch = this.deadGroup.children[0];
      this.deadGroup.remove(ch);
      disposeObject3D(ch);
    }

    let animatedMoveTrail = false;
    for (let r = 0; r < JUNGLE_ROWS; r++) {
      for (let c = 0; c < JUNGLE_COLS; c++) {
        const p = this.state.board[r][c];
        if (!p) continue;
        const mesh = this.buildBeastBlock(p, false);
        const [x, z] = gridToLocal(r, c);
        mesh.position.set(x, 0.146, z);
        // 未翻开盲牌翻转 180° 使 -Y 祥云暗面朝上；已翻开则 0° 使 +Y 神兽浮雕朝上！
        mesh.rotation.z = p.revealed ? 0 : Math.PI;
        mesh.userData.cell = [r, c];
        this.pieceGroup.add(mesh);

        const sh = new THREE.Mesh(SHADOW_GEO, SHADOW_MAT);
        sh.position.set(x, 0.102, z);
        mesh.userData.shadowMesh = sh;
        this.shadowGroup.add(sh);

        if (animateAction?.kind === 'flip' && animateAction.r === r && animateAction.c === c) {
          mesh.rotation.z = Math.PI;
          const dur = 0.3;
          this.lastAnimTotalSec = dur;
          this.tweens.push({
            object: mesh,
            waypoints: [new THREE.Vector3(x, 0.146, z), new THREE.Vector3(x, 0.146, z)],
            shadow: sh,
            shadowY: 0.102,
            baseY: 0.146,
            duration: dur,
            arcHeight: 0.46,
            arcMode: 'slam',
            elapsed: 0,
            flipFromZ: Math.PI,
            flipToZ: 0,
            onComplete: () => {
              this.settles.push({ object: mesh, baseScale: 1, strength: 0.16, duration: 0.15, elapsed: 0 });
              this.triggerBurst(x, z, p.side === 'red' ? 0xf87171 : 0x60a5fa);
            },
          });
        } else if (animateAction?.kind === 'move' && animateAction.toR === r && animateAction.toC === c) {
          const [fx, fz] = gridToLocal(animateAction.fromR, animateAction.fromC);
          mesh.position.set(fx, 0.146, fz);
          sh.position.set(fx, 0.102, fz);
          const preLiftDur = preLift ? 0.1 : 0;
          const isCapture = animateAction.outcome === 'capture';
          const dur = isCapture ? 0.34 : 0.28;
          this.lastAnimTotalSec = preLiftDur + dur;
          const trailCurve = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(fx, 0.114, fz),
            new THREE.Vector3((fx + x) * 0.5, 0.22, (fz + z) * 0.5),
            new THREE.Vector3(x, 0.114, z),
          );
          const coreCol = p.side === 'red' ? 0xfde047 : 0x7dd3fc;
          const haloCol = p.side === 'red' ? 0xf97316 : 0x3b82f6;
          this.pathTrail.setCurve(trailCurve, coreCol, haloCol, {
            radius: 0.018,
            initialProgress: 0,
            segments: 36,
            arrowScale: 1.05,
          });
          animatedMoveTrail = true;

          this.tweens.push({
            object: mesh,
            waypoints: [new THREE.Vector3(fx, 0.146, fz), new THREE.Vector3(x, 0.146, z)],
            shadow: sh,
            shadowY: 0.102,
            baseY: 0.146,
            duration: dur,
            arcHeight: isCapture ? 0.4 : 0.26,
            arcMode: isCapture ? 'heavySlam' : 'slam',
            preLiftDuration: preLiftDur,
            preLiftHeight: preLift ? 0.1 : 0,
            tiltAmount: 0.18,
            easeMode: 'snappy',
            elapsed: 0,
            onProgress: (flightP) => {
              this.pathTrail.setProgress(flightP);
            },
            onComplete: () => {
              this.pathTrail.setProgress(1);
              this.settles.push({
                object: mesh,
                baseScale: 1,
                strength: isCapture ? 0.22 : 0.14,
                duration: isCapture ? 0.18 : 0.14,
                elapsed: 0,
              });
              if (isCapture) {
                this.triggerBurst(x, z, 0xfacc15);
              }
            },
          });
        }
      }
    }

    if (animateAction?.kind === 'move' && animateAction.outcome === 'mutual') {
      const [mx, mz] = gridToLocal(animateAction.toR, animateAction.toC);
      this.triggerBurst(mx, mz, 0xfde047);
      this.lastAnimTotalSec = 0.42;
    }

    // 渲染两侧木匣中的阵亡 3D 兽牌（按阶位从大到小排序，方便记牌推算！）
    const renderTray = (ranks: JungleRank[], side: JungleSide, trayX: number) => {
      const sorted = ranks.slice().sort((a, b) => b - a);
      sorted.forEach((rk, idx) => {
        const m = this.buildBeastBlock({ id: -1, side, rank: rk, revealed: true }, true);
        const z = -0.92 + idx * 0.265;
        m.position.set(trayX, 0.095, z);
        this.deadGroup.add(m);
      });
    };
    renderTray(this.state.deadRed, 'red', -1.62);
    renderTray(this.state.deadBlue, 'blue', 1.62);

    const last = this.state.lastAction;
    if (last) {
      if (last.kind === 'move') {
        const [fx, fz] = gridToLocal(last.fromR, last.fromC);
        const [lx, lz] = gridToLocal(last.toR, last.toC);
        this.lastFromFrame.position.set(fx, 0.104, fz);
        this.lastFromFrame.visible = true;
        this.lastActionFrame.position.set(lx, 0.104, lz);
        this.lastActionFrame.visible = true;
        if (!animatedMoveTrail) {
          const trailCurve = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(fx, 0.114, fz),
            new THREE.Vector3((fx + lx) * 0.5, 0.21, (fz + lz) * 0.5),
            new THREE.Vector3(lx, 0.114, lz),
          );
          const isRed = last.mover.side === 'red';
          this.pathTrail.setCurve(trailCurve, isRed ? 0xfde047 : 0x7dd3fc, isRed ? 0xf97316 : 0x3b82f6, {
            radius: 0.017,
            initialProgress: 1,
            segments: 36,
            arrowScale: 1.0,
          });
        }
      } else {
        const [lx, lz] = gridToLocal(last.r, last.c);
        this.lastFromFrame.visible = false;
        this.lastActionFrame.position.set(lx, 0.104, lz);
        this.lastActionFrame.visible = true;
      }
    } else {
      this.lastFromFrame.visible = false;
      this.lastActionFrame.visible = false;
    }

    this.refreshSelectionVisuals();
  }

  private refreshSelectionVisuals() {
    while (this.markerGroup.children.length > 0) {
      this.markerGroup.remove(this.markerGroup.children[0]);
    }
    while (this.badgeGroup.children.length > 0) {
      this.badgeGroup.remove(this.badgeGroup.children[0]);
    }
    if (this.selected) {
      const [sr, sc] = this.selected;
      const [sx, sz] = gridToLocal(sr, sc);
      this.selectFrame.position.set(sx, 0.106, sz);
      this.selectFrame.visible = true;
      this.legalMoves = getJunglePieceMoves(this.state, sr, sc);
      for (const mv of this.legalMoves) {
        const [tx, tz] = gridToLocal(mv.toR, mv.toC);
        const isHint = !!(this.hintCell && this.hintCell[0] === mv.toR && this.hintCell[1] === mv.toC);
        const isCombat = mv.outcome === 'capture' || mv.outcome === 'mutual';
        const mat = isHint
          ? HINT_PAD_MAT
          : mv.outcome === 'mutual'
            ? MUTUAL_PAD_MAT
            : mv.outcome === 'capture'
              ? CAPTURE_PAD_MAT
              : STEP_PAD_MAT;
        // 吃子/同归于尽标记抬高至敌方厚牌顶面之上，避免被 3D 方牌遮挡埋没！
        const pad = new THREE.Mesh(isCombat ? TARGET_FRAME_GEO : PAD_GEO, mat);
        pad.position.set(tx, isCombat ? 0.206 : 0.108, tz);
        pad.userData.cell = [mv.toR, mv.toC];
        this.markerGroup.add(pad);

        if (isCombat) {
          const sp = new THREE.Sprite(getJungleActionBadgeMat(mv.outcome === 'mutual' ? 'mutual' : 'capture'));
          sp.scale.set(0.28, 0.13, 1);
          sp.position.set(tx, 0.34, tz);
          this.badgeGroup.add(sp);
        }
      }
    } else if (this.hintCell) {
      const [hr, hc] = this.hintCell;
      const [hx, hz] = gridToLocal(hr, hc);
      this.selectFrame.position.set(hx, 0.208, hz);
      this.selectFrame.visible = true;
      this.legalMoves = [];
    } else {
      this.selectFrame.visible = false;
      this.legalMoves = [];
    }
  }

  private clearAiTimer() {
    if (this.aiTimer !== null) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
    this.aiThinking = false;
  }

  private pushMultiplayerIfHost() {
    if (this.mp?.enabled && this.mp.isHost) {
      this.mp.onPushState?.(this.exportState());
    }
  }

  private announceAction(prevSides: [JungleSide | null, JungleSide | null], next: JungleState, byCompanion: boolean) {
    const act = next.lastAction;
    if (act?.kind === 'flip') {
      this.callbacks.onPlaySfx?.('flip');
    } else if (act?.kind === 'move') {
      if (act.outcome === 'mutual') {
        this.mutualCount++;
        this.callbacks.onPlaySfx?.('mutual');
      } else if (act.outcome === 'capture') {
        if (act.mover.rank === 1 && act.captured?.rank === 8) {
          this.ratKillsElephant = true;
        }
        this.callbacks.onPlaySfx?.('wood_capture');
      } else {
        this.callbacks.onPlaySfx?.('wood_move');
      }
    }

    if (prevSides[0] === null && next.seatSides[0] !== null && act?.kind === 'flip' && act.piece) {
      const myCol = next.seatSides[0] === 'red' ? '🔴红兽' : '🔵蓝兽';
      const msg = `✨ 首翻定色！主位执${myCol}`;
      if (byCompanion) this.companion.say('定色开战，请赐教！');
      this.callbacks.onBanter(msg);
    } else if (act?.kind === 'move') {
      if (act.outcome === 'mutual') {
        const nm = JUNGLE_NAMES[act.mover.rank].name;
        if (byCompanion) this.companion.say(`双${nm}同归于尽！`);
        this.callbacks.onBanter(`💥 双${nm}硬碰硬 · 同归于尽！`);
      } else if (act.outcome === 'capture' && act.mover.rank === 1 && act.captured?.rank === 8) {
        if (byCompanion) this.companion.cheer();
        this.callbacks.onBanter('🐭 奇兵突袭！灵鼠钻鼻克巨象！');
      }
    }

    if (next.winner) {
      this.endedAt = Date.now();
      const localSeat: 0 | 1 = this.mySeat === 1 ? 1 : 0;
      const mySide = next.seatSides[localSeat];
      const sfx =
        next.winner === 'draw' ? 'draw' : !this.vsAi && !this.mp?.enabled ? 'win' : next.winner === mySide ? 'win' : 'lose';
      this.callbacks.onPlaySfx?.(sfx);
      if (byCompanion) this.companion.cheer();
      this.callbacks.onBanter(`🏆 ${next.winReason}`);
    }
  }

  private scheduleAiIfNeeded() {
    this.clearAiTimer();
    if (this.state.winner) return;
    if (this.mp?.enabled && !this.mp.isHost) return;
    if (this.isSeatHuman(this.state.turnSeat)) return;

    this.aiThinking = true;
    this.callbacks.onHudChange();
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      if (this.mp?.enabled && !this.mp.isHost) {
        this.aiThinking = false;
        return;
      }
      if (this.state.winner || this.isSeatHuman(this.state.turnSeat)) {
        this.aiThinking = false;
        this.callbacks.onHudChange();
        return;
      }
      const act = pickJungleAiAction(this.state);
      if (act) {
        const prevSides: [JungleSide | null, JungleSide | null] = [...this.state.seatSides] as [
          JungleSide | null,
          JungleSide | null,
        ];
        const next = applyJungleAction(this.state, act);
        if (next) {
          this.state = next;
          this.rebuildPieces(next.lastAction, true);
          this.announceAction(prevSides, next, true);
          this.pushMultiplayerIfHost();
        }
      }
      this.aiThinking = false;
      this.callbacks.onHudChange();
      this.scheduleAiIfNeeded();
    }, Math.max(300, Math.round(this.lastAnimTotalSec * 1000) + 170));
  }

  private executePlayerAction(act: JungleAction) {
    this.hintCell = null;
    if (this.mp?.enabled && !this.mp.isHost) {
      this.selected = null;
      this.refreshSelectionVisuals();
      this.mp.onSendAction?.(act);
      return;
    }
    const prevSides: [JungleSide | null, JungleSide | null] = [...this.state.seatSides] as [
      JungleSide | null,
      JungleSide | null,
    ];
    const next = applyJungleAction(this.state, act);
    this.selected = null;
    if (!next) return;
    this.state = next;
    this.rebuildPieces(next.lastAction);
    this.announceAction(prevSides, next, false);
    this.pushMultiplayerIfHost();
    this.scheduleAiIfNeeded();
    this.callbacks.onHudChange();
  }

  public getInteractiveObjects(): THREE.Object3D[] {
    return [...this.pieceGroup.children, ...this.markerGroup.children, ...this.tileMeshes];
  }

  public handleRaycastHit(hitObject: THREE.Object3D): void {
    if (this.state.winner || this.aiThinking) return;
    if (this.mp?.enabled) {
      if (this.mySeat < 0 || this.state.turnSeat !== this.mySeat) return;
    } else if (this.vsAi && this.state.turnSeat !== 0) {
      return;
    }

    const cell = hitObject.userData.cell as [number, number] | undefined;
    if (!cell) return;
    const [r, c] = cell;
    const target = this.state.board[r][c];

    // 1. 若已选中一枚己方明牌，优先检查是否点击了合法走吃目标格
    if (this.selected) {
      const mv = this.legalMoves.find((m) => m.toR === r && m.toC === c);
      if (mv) {
        this.executePlayerAction(mv);
        return;
      }
      // 点同一枚已选棋子则取消选中
      if (this.selected[0] === r && this.selected[1] === c) {
        this.selected = null;
        this.refreshSelectionVisuals();
        this.callbacks.onHudChange();
        return;
      }
    }

    // 2. 若点击的是未翻开的盲牌（且当前未处于走子目标，直接翻面！）
    if (target && !target.revealed) {
      const nextPreview = applyJungleFlip(this.state, r, c);
      if (nextPreview) {
        this.executePlayerAction({ kind: 'flip', r, c });
      }
      return;
    }

    // 3. 点击己方已翻开明牌则选中它展示走吃光圈
    this.hintCell = null;
    const activeSide = this.state.seatSides[this.state.turnSeat];
    if (target && target.revealed && activeSide && target.side === activeSide) {
      this.selected = [r, c];
      this.callbacks.onPlaySfx?.('card_select');
    } else {
      this.selected = null;
    }
    this.refreshSelectionVisuals();
    this.callbacks.onHudChange();
  }

  public update(dt: number, elapsed: number): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    stepPieceTweens(this.tweens, safeDt);
    stepPieceSettles(this.settles, safeDt);
    this.pathTrail.update(safeDt, elapsed);
    if (this.selectFrame.visible) {
      const s = 1 + Math.sin(elapsed * 6.2) * 0.08;
      this.selectFrame.scale.set(s, s, 1);
    }
    const liftK = 1 - Math.exp(-26 * safeDt);
    for (const ch of this.pieceGroup.children) {
      if (this.tweens.some((tw) => tw.object === ch)) continue;
      const cell = ch.userData.cell as [number, number] | undefined;
      if (!cell) continue;
      const isSel = !!(this.selected && this.selected[0] === cell[0] && this.selected[1] === cell[1]);
      const targetY = isSel ? 0.24 + Math.sin(elapsed * 5.6) * 0.01 : 0.146;
      ch.position.y = THREE.MathUtils.lerp(ch.position.y, targetY, liftK);
      if (!this.settles.some((s) => s.object === ch)) {
        const targetSc = isSel ? 1.045 : 1.0;
        ch.scale.setScalar(THREE.MathUtils.lerp(ch.scale.x, targetSc, liftK));
      }
      const sh = ch.userData.shadowMesh as THREE.Mesh | undefined;
      if (sh) {
        const lift = Math.max(0, ch.position.y - 0.146);
        const s = THREE.MathUtils.clamp(1 - lift * 0.52, 0.56, 1);
        sh.scale.set(s, s, 1);
      }
    }
    for (const sp of this.badgeGroup.children) {
      sp.position.y = 0.34 + Math.sin(elapsed * 5.6) * 0.024;
    }
    if (this.burstTimer > 0) {
      this.burstTimer = Math.max(0, this.burstTimer - dt);
      const p = 1 - this.burstTimer / 0.42;
      this.burstRing.scale.setScalar(0.5 + p * 1.45);
      this.burstMat.opacity = (1 - p) * 0.9;
      if (this.burstTimer === 0) this.burstRing.visible = false;
    }
    const showAi = !this.isSeatHuman(1);
    this.companion.update(dt, elapsed, showAi && (this.aiThinking || this.state.turnSeat === 1), showAi);
  }

  private buildSettlement(localSeat: 0 | 1): TabletopSettlementSummary | null {
    if (!this.state.winner) return null;
    const mySide = this.state.seatSides[localSeat];
    const counts = getJungleAliveCounts(this.state);
    const isPassAndPlay = !this.vsAi && !this.mp?.enabled;
    const outcome: 'win' | 'lose' | 'draw' =
      this.state.winner === 'draw'
        ? 'draw'
        : isPassAndPlay
          ? 'win'
          : mySide && this.state.winner === mySide
            ? 'win'
            : 'lose';

    const badges: string[] = [];
    if (mySide) badges.push(`主执${mySide === 'red' ? '红兽' : '蓝兽'}`);
    if (this.ratKillsElephant) badges.push('🐭 灵鼠猎象');
    if (this.mutualCount > 0) badges.push(`💥 同归于尽 ×${this.mutualCount}`);

    const stamp =
      outcome === 'draw'
        ? '言和'
        : outcome === 'win'
          ? this.state.winReason.includes('困')
            ? '困杀'
            : '全歼'
          : '惜败';

    const moveCount = Math.max(this.state.history.length, this.syncedMoveCount);
    return {
      matchKey: `jungle_${this.matchSeq}_${moveCount}_${this.state.winner}`,
      outcome,
      stamp,
      title: outcome === 'draw' ? '🤝 万兽僵持 · 握手言和' : `🏆 ${this.state.winReason}`,
      subtitle: `${isPassAndPlay ? '双人同屏对弈' : this.mp?.enabled ? '湖心联机对弈' : '明湖雅弈人机局'} · 耗时 ${formatMatchDuration(this.startedAt, this.endedAt ?? undefined)}`,
      scoreDelta: outcome === 'win' ? 28 + (this.ratKillsElephant ? 8 : 0) : outcome === 'draw' ? 6 : -10,
      badges,
      stats: [
        { label: '对局步数', value: `${moveCount} 步` },
        { label: '红兽存活', value: `${counts.redAlive} / 8`, highlight: this.state.winner === 'red' },
        { label: '蓝兽存活', value: `${counts.blueAlive} / 8`, highlight: this.state.winner === 'blue' },
        { label: '用时', value: formatMatchDuration(this.startedAt, this.endedAt ?? undefined) },
      ],
    };
  }

  public getHudData(): Partial<TabletopHudSnapshot> {
    const localSeat: 0 | 1 = this.mySeat === 1 ? 1 : 0;
    const mySide = this.state.seatSides[localSeat];
    const turnSide = this.state.seatSides[this.state.turnSeat];
    const counts = getJungleAliveCounts(this.state);
    const sideBadge = (s: JungleSide | null) => (s === 'red' ? '🔴红兽' : s === 'blue' ? '🔵蓝兽' : '🎲待首翻定色');
    const isMyTurn = !this.state.winner && !this.aiThinking && (this.mp?.enabled ? this.state.turnSeat === this.mySeat : !this.vsAi || this.state.turnSeat === 0);

    let turnText: string;
    if (this.state.winner) {
      turnText = this.state.winner === 'draw' ? `🤝 ${this.state.winReason}` : `🏆 ${this.state.winReason}`;
    } else if (this.aiThinking) {
      turnText = `🤖 茶友（${sideBadge(turnSide)}）思考翻走中…`;
    } else if (this.state.seatSides[0] === null) {
      turnText =
        this.state.turnSeat === localSeat || (!this.vsAi && !this.mp?.enabled)
          ? '首翻定色 · 请选择一张暗牌'
          : '🎲 等待对家首翻定色…';
    } else if (this.state.turnSeat === localSeat) {
      turnText = `${sideBadge(mySide)} 你的回合 · 翻暗牌或移动明牌`;
    } else if (!this.vsAi && !this.mp?.enabled) {
      turnText = `${sideBadge(turnSide)} 对家回合 · 同屏轮流执棋`;
    } else {
      turnText = `${sideBadge(turnSide)} 对方回合`;
    }

    return {
      turnText,
      turnTone: this.state.winner ? 'win' : this.aiThinking ? 'thinking' : 'normal',
      ruleHint: `🔴余${counts.redAlive} · 🔵余${counts.blueAlive} · 暗牌${counts.darkCount} ｜ 鼠吃象 · 同级归尽`,
      canUndo: !this.mp?.enabled && this.state.history.length > 0 && !this.aiThinking,
      canHint: isMyTurn,
      vsAi: this.vsAi,
      settlement: this.buildSettlement(localSeat),
      jungle: {
        mySide,
        redAlive: counts.redAlive,
        blueAlive: counts.blueAlive,
        darkCount: counts.darkCount,
        deadRed: [...this.state.deadRed],
        deadBlue: [...this.state.deadBlue],
      },
    };
  }

  public performAction(action: string): void {
    if (action === 'hint') {
      if (this.state.winner || this.aiThinking) return;
      const act = pickJungleAiAction(this.state);
      if (!act) return;
      if (act.kind === 'move') {
        this.selected = [act.fromR, act.fromC];
        this.hintCell = [act.toR, act.toC];
      } else {
        this.selected = null;
        this.hintCell = [act.r, act.c];
      }
      this.callbacks.onPlaySfx?.('card_select');
      this.refreshSelectionVisuals();
      this.callbacks.onHudChange();
      return;
    }
    if (this.mp?.enabled && !this.mp.isHost) {
      if (action === 'restart') this.mp.onSendAction?.({ kind: 'restart' });
      return;
    }
    if (action === 'undo' && !this.mp?.enabled) {
      this.clearAiTimer();
      this.selected = null;
      this.hintCell = null;
      this.endedAt = null;
      this.state = undoJungleMove(this.state, this.vsAi ? 2 : 1);
      this.rebuildPieces();
      this.callbacks.onHudChange();
    } else if (action === 'restart') {
      this.clearAiTimer();
      this.selected = null;
      this.hintCell = null;
      this.matchSeq++;
      this.syncedMoveCount = 0;
      this.startedAt = Date.now();
      this.endedAt = null;
      this.ratKillsElephant = false;
      this.mutualCount = 0;
      this.state = createJungleState();
      this.rebuildPieces();
      this.pushMultiplayerIfHost();
      this.scheduleAiIfNeeded();
      this.callbacks.onHudChange();
    } else if (action === 'toggleAi' && !this.mp?.enabled) {
      this.vsAi = !this.vsAi;
      this.performAction('restart');
    }
  }

  public setMultiplayerContext(ctx: TabletopMultiplayerContext | null): void {
    this.clearAiTimer();
    this.mp = ctx;
    if (!ctx?.enabled || ctx.isHost) {
      this.scheduleAiIfNeeded();
    }
  }

  public exportState(): unknown {
    return {
      kind: 'jungle',
      board: this.state.board,
      turnSeat: this.state.turnSeat,
      seatSides: this.state.seatSides,
      deadRed: this.state.deadRed,
      deadBlue: this.state.deadBlue,
      quietMoves: this.state.quietMoves,
      winner: this.state.winner,
      winnerSeat: this.state.winnerSeat,
      winReason: this.state.winReason,
      lastAction: this.state.lastAction,
      _syncMeta: {
        matchSeq: this.matchSeq,
        moveCount: Math.max(this.state.history.length, this.syncedMoveCount),
        startedAt: this.startedAt,
        endedAt: this.endedAt,
        ratKillsElephant: this.ratKillsElephant,
        mutualCount: this.mutualCount,
      },
    };
  }

  public importState(snapshot: unknown): void {
    this.clearAiTimer();
    if (!snapshot || typeof snapshot !== 'object') return;
    const s = snapshot as (Partial<JungleState> & {
      kind?: string;
      _syncMeta?: {
        matchSeq?: number;
        moveCount?: number;
        startedAt?: number;
        endedAt?: number | null;
        ratKillsElephant?: boolean;
        mutualCount?: number;
      };
    });
    if (s.kind && s.kind !== 'jungle') return;
    if (!Array.isArray(s.board) || s.board.length !== 4 || !Array.isArray(s.board[0]) || s.board[0].length !== 4) return;
    this.selected = null;
    const prevWinner = this.state.winner;
    const prevLastJson = this.state.lastAction ? JSON.stringify(this.state.lastAction) : '';
    const prevMoveCount = this.syncedMoveCount;
    this.state = {
      board: s.board,
      turnSeat: s.turnSeat ?? 0,
      seatSides: s.seatSides ?? [null, null],
      deadRed: s.deadRed ?? [],
      deadBlue: s.deadBlue ?? [],
      quietMoves: s.quietMoves ?? 0,
      winner: s.winner ?? null,
      winnerSeat: s.winnerSeat ?? null,
      winReason: s.winReason ?? '',
      lastAction: s.lastAction ?? null,
      history: [],
    };
    if (s._syncMeta) {
      if (typeof s._syncMeta.matchSeq === 'number') this.matchSeq = s._syncMeta.matchSeq;
      if (typeof s._syncMeta.moveCount === 'number') this.syncedMoveCount = s._syncMeta.moveCount;
      if (typeof s._syncMeta.startedAt === 'number') this.startedAt = s._syncMeta.startedAt;
      if (typeof s._syncMeta.ratKillsElephant === 'boolean') this.ratKillsElephant = s._syncMeta.ratKillsElephant;
      if (typeof s._syncMeta.mutualCount === 'number') this.mutualCount = s._syncMeta.mutualCount;
      this.endedAt = s._syncMeta.endedAt ?? (this.state.winner ? (this.endedAt ?? Date.now()) : null);
    } else if (!prevWinner && this.state.winner) {
      this.endedAt = Date.now();
    } else if (!this.state.winner) {
      this.endedAt = null;
    }
    const nextLastJson = this.state.lastAction ? JSON.stringify(this.state.lastAction) : '';
    const isNewAction = !!this.state.lastAction && (nextLastJson !== prevLastJson || this.syncedMoveCount !== prevMoveCount);
    if (isNewAction && this.state.lastAction) {
      const la = this.state.lastAction;
      if (la.kind === 'flip') this.callbacks.onPlaySfx?.('flip');
      else if (la.outcome === 'mutual') this.callbacks.onPlaySfx?.('mutual');
      else if (la.outcome === 'capture') this.callbacks.onPlaySfx?.('wood_capture');
      else this.callbacks.onPlaySfx?.('wood_move');
    }
    if (!prevWinner && this.state.winner) {
      const localSeat: 0 | 1 = this.mySeat === 1 ? 1 : 0;
      const mySide = this.state.seatSides[localSeat];
      this.callbacks.onPlaySfx?.(
        this.state.winner === 'draw' ? 'draw' : mySide && this.state.winner === mySide ? 'win' : 'lose',
      );
    }
    this.rebuildPieces(isNewAction ? this.state.lastAction : null);
  }

  public applyRemoteMove(fromSeat: number, move: unknown): void {
    if (!this.mp?.enabled || !this.mp.isHost) return;
    if (!move || typeof move !== 'object') return;
    const m = move as Record<string, unknown>;
    if (m.kind === 'restart') {
      if (this.state.winner) this.performAction('restart');
      return;
    }
    if (fromSeat !== this.state.turnSeat) return;
    if (m.kind === 'flip') {
      if (typeof m.r !== 'number' || typeof m.c !== 'number' || !Number.isInteger(m.r) || !Number.isInteger(m.c)) return;
      this.executePlayerAction({ kind: 'flip', r: m.r, c: m.c });
    } else if (m.kind === 'move') {
      if (
        typeof m.fromR !== 'number' ||
        typeof m.fromC !== 'number' ||
        typeof m.toR !== 'number' ||
        typeof m.toC !== 'number' ||
        !Number.isInteger(m.fromR) ||
        !Number.isInteger(m.fromC) ||
        !Number.isInteger(m.toR) ||
        !Number.isInteger(m.toC)
      ) {
        return;
      }
      const legalMove = getJunglePieceMoves(this.state, m.fromR, m.fromC).find(
        (a) => a.toR === m.toR && a.toC === m.toC,
      );
      if (legalMove) this.executePlayerAction(legalMove);
    }
  }

  public dispose(): void {
    this.clearAiTimer();
    this.pathTrail.dispose();
    this.companion.dispose();
    disposeObject3D(this.root);
  }
}
