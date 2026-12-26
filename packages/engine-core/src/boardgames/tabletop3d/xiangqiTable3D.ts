import * as THREE from 'three';
import {
  XIANGQI_COLS,
  XIANGQI_LABELS,
  XIANGQI_ROWS,
  applyXiangqiMove,
  createXiangqiState,
  getXiangqiLegalMoves,
  pickXiangqiAiMove,
  undoXiangqiMove,
  type XiangqiMove,
  type XiangqiPiece,
  type XiangqiState,
} from '../engines/xiangqiEngine';
import { disposeObject3D } from '../../threeDispose';
import {
  ImpactRipple3D,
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
import {
  getXiangqiBoardTexture,
  getXiangqiCheckSealTexture,
  getXiangqiPieceTexture,
} from './boardTextures';
import type {
  ITabletop3DGame,
  TabletopCallbacks,
  TabletopHudSnapshot,
  TabletopMultiplayerContext,
  TabletopSettlementSummary,
} from './types';

const BOARD_W = 2.84;
const BOARD_H = 3.16;
const PAD_X = BOARD_W / 10;
const PAD_Z = BOARD_H / 11;
const CELL_X = (BOARD_W - PAD_X * 2) / 8;
const CELL_Z = (BOARD_H - PAD_Z * 2) / 9;

const PIECE_BASE_Y = 0.122;
const PIECE_SELECT_Y = 0.21;
const PIECE_SHADOW_Y = 0.088;

const PIECE_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.118, 0.128, 0.074, 28));
const MINI_PIECE_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.075, 0.082, 0.042, 20));
const PIECE_SHADOW_GEO = keepAliveGeo(new THREE.CircleGeometry(0.136, 20).rotateX(-Math.PI / 2));
const RING_GEO = keepAliveGeo(new THREE.RingGeometry(0.102, 0.148, 28).rotateX(-Math.PI / 2));
const PAD_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.058, 0.064, 0.02, 20));

const WOOD_EDGE_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0xa6743b, roughness: 0.34, metalness: 0.14 }));
const PIECE_SHADOW_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
);
const GOLD_RING_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.94, side: THREE.DoubleSide }),
);
const LEGAL_PAD_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.88, depthWrite: false }),
);
const CAPTURE_PAD_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.94, side: THREE.DoubleSide, depthWrite: false }),
);
const HINT_PAD_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.94, side: THREE.DoubleSide, depthWrite: false }),
);
const xiangqiFaceMatCache = new Map<string, THREE.MeshStandardMaterial>();
function getSharedXiangqiFaceMat(piece: XiangqiPiece): THREE.MeshStandardMaterial {
  const key = `${piece.side}:${piece.type}`;
  const cached = xiangqiFaceMatCache.get(key);
  if (cached) return cached;
  const label = XIANGQI_LABELS[piece.side][piece.type];
  const tex = getXiangqiPieceTexture(piece.side, label);
  const mat = keepAliveMat(
    new THREE.MeshStandardMaterial({
      ...(tex ? { map: tex, emissiveMap: tex } : { color: piece.side === 'red' ? 0xdc2626 : 0x111827 }),
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.3,
      roughness: 0.3,
      metalness: 0.06,
    }),
  );
  xiangqiFaceMatCache.set(key, mat);
  return mat;
}

function gridToLocal(r: number, c: number): [number, number] {
  return [-BOARD_W / 2 + PAD_X + c * CELL_X, -BOARD_H / 2 + PAD_Z + r * CELL_Z];
}

function localToGrid(lx: number, lz: number): [number, number] | null {
  const c = Math.round((lx + BOARD_W / 2 - PAD_X) / CELL_X);
  const r = Math.round((lz + BOARD_H / 2 - PAD_Z) / CELL_Z);
  if (r < 0 || r >= XIANGQI_ROWS || c < 0 || c >= XIANGQI_COLS) return null;
  return [r, c];
}

interface XiangqiMoveAnimProfile {
  pieceCurve: THREE.Curve<THREE.Vector3>;
  trailCurve: THREE.Curve<THREE.Vector3>;
  duration: number;
  arcHeight: number;
  arcMode: 'symmetric' | 'slam' | 'heavySlam';
  tiltAmount: number;
  coreColor: number;
  haloColor: number;
  ringColor: number;
}

/** 按棋子类型（马走日弧线、炮隔山高抛、车行直道贴地冲刺、象飞田斜跃）生成干脆有力的 3D 走棋曲线与节奏 */
function buildXiangqiMoveProfile(piece: XiangqiPiece | null, mv: XiangqiMove): XiangqiMoveAnimProfile {
  const [fx, fz] = gridToLocal(mv.fromR, mv.fromC);
  const [tx, tz] = gridToLocal(mv.toR, mv.toC);
  const dr = mv.toR - mv.fromR;
  const dc = mv.toC - mv.fromC;
  const cellDist = Math.hypot(dr, dc);
  const isRed = piece?.side !== 'black';
  const coreColor = isRed ? 0xfde047 : 0x7dd3fc;
  const haloColor = isRed ? 0xf97316 : 0x0ea5e9;
  const ringColor = isRed ? 0xfb923c : 0x38bdf8;
  const arcMode: 'slam' | 'heavySlam' = mv.captured ? 'heavySlam' : 'slam';

  const p0 = new THREE.Vector3(fx, PIECE_BASE_Y, fz);
  const p1 = new THREE.Vector3(tx, PIECE_BASE_Y, tz);
  const t0 = new THREE.Vector3(fx, 0.104, fz);
  const t1 = new THREE.Vector3(tx, 0.104, tz);

  if (piece?.type === 'H') {
    // 马走日：先沿长轴疾跨马腿，再干脆拐弯砸落日字对角！
    const legR = Math.abs(dr) === 2 ? mv.fromR + Math.sign(dr) : mv.fromR;
    const legC = Math.abs(dc) === 2 ? mv.fromC + Math.sign(dc) : mv.fromC;
    const [lx, lz] = gridToLocal(legR, legC);
    const pieceCtrl = new THREE.Vector3(lx, PIECE_BASE_Y, lz);
    const trailCtrl = new THREE.Vector3(lx, 0.195, lz);
    return {
      pieceCurve: new THREE.QuadraticBezierCurve3(p0, pieceCtrl, p1),
      trailCurve: new THREE.QuadraticBezierCurve3(t0, trailCtrl, t1),
      duration: 0.38,
      arcHeight: mv.captured ? 0.42 : 0.36,
      arcMode,
      tiltAmount: 0.22,
      coreColor,
      haloColor,
      ringColor,
    };
  }

  const mx = (fx + tx) * 0.5;
  const mz = (fz + tz) * 0.5;
  let duration = THREE.MathUtils.clamp(0.26 + cellDist * 0.024, 0.28, 0.44);
  let arcHeight = mv.captured ? 0.3 : 0.23;
  let trailPeakY = 0.172;
  let tiltAmount = 0.16;

  if (piece?.type === 'C') {
    if (mv.captured) {
      // 炮隔山打子：高抛腾空越过炮架后凌空重砸吃子！
      duration = THREE.MathUtils.clamp(0.35 + cellDist * 0.024, 0.38, 0.5);
      arcHeight = 0.5;
      trailPeakY = 0.31;
      tiltAmount = 0.22;
    } else {
      duration = THREE.MathUtils.clamp(0.27 + cellDist * 0.024, 0.29, 0.44);
      arcHeight = 0.19;
      trailPeakY = 0.152;
      tiltAmount = 0.16;
    }
  } else if (piece?.type === 'R') {
    // 车行直道：贴盘疾冲，迅猛干脆
    duration = THREE.MathUtils.clamp(0.26 + cellDist * 0.023, 0.28, 0.44);
    arcHeight = mv.captured ? 0.22 : 0.14;
    trailPeakY = 0.142;
    tiltAmount = 0.19;
  } else if (piece?.type === 'E') {
    // 象飞田：干脆舒展的对角大跃迁
    duration = 0.36;
    arcHeight = mv.captured ? 0.38 : 0.32;
    trailPeakY = 0.22;
    tiltAmount = 0.19;
  }

  return {
    pieceCurve: new THREE.LineCurve3(p0, p1),
    trailCurve: new THREE.QuadraticBezierCurve3(t0, new THREE.Vector3(mx, trailPeakY, mz), t1),
    duration,
    arcHeight,
    arcMode,
    tiltAmount,
    coreColor,
    haloColor,
    ringColor,
  };
}

interface XiangqiRebuildAnimOptions {
  preLift?: boolean;
  fromSelected?: boolean;
  onLandSfx?: () => void;
}

export class XiangqiTable3D implements ITabletop3DGame {
  public readonly kind = 'xiangqi' as const;
  public readonly root = new THREE.Group();

  private state: XiangqiState = createXiangqiState();
  private vsAi = true;
  private mp: TabletopMultiplayerContext | null = null;
  private selected: [number, number] | null = null;
  private hintTarget: [number, number] | null = null;
  private legalMoves: XiangqiMove[] = [];
  private capturedPieces: XiangqiPiece[] = [];
  private aiThinking = false;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: TabletopCallbacks;
  private matchSeq = 1;
  private syncedMoveCount = 0;
  private startedAt = Date.now();
  private endedAt: number | null = null;
  private lastAnimTotalSec = 0;
  private opponentMoveAnimating = false;
  private preLiftPulseTimer = 0;
  private boardRecoilY = 0;
  private boardRecoilVel = 0;

  private boardSlab: THREE.Mesh;
  private pieceGroup = new THREE.Group();
  private shadowGroup = new THREE.Group();
  private capturedGroup = new THREE.Group();
  private markerGroup = new THREE.Group();
  private selectRing: THREE.Mesh;
  private lastFromRing: THREE.Mesh;
  private lastToRing: THREE.Mesh;
  private lastRingMat: THREE.MeshBasicMaterial;
  private pathTrail = new MovePathTrail3D();
  private impactRipple = new ImpactRipple3D();
  private checkSealSprite: THREE.Sprite;
  private tweens: PieceHopTween[] = [];
  private settles: PieceSettleBounce[] = [];
  private companion: SeatedCompanionHandle;

  constructor(callbacks: TabletopCallbacks) {
    this.callbacks = callbacks;
    this.root.name = 'table3d_xiangqi';

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x3b2010, roughness: 0.45, metalness: 0.14 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + 0.16, 0.08, BOARD_H + 0.16), frameMat);
    frame.position.y = 0.02;
    this.root.add(frame);

    const boardTex = getXiangqiBoardTexture();
    const topMat = new THREE.MeshStandardMaterial({
      ...(boardTex ? { map: boardTex } : { color: 0xe2bc7b }),
      roughness: 0.96,
      metalness: 0,
    });
    const slabGeo = new THREE.BoxGeometry(BOARD_W, 0.06, BOARD_H);
    this.boardSlab = new THREE.Mesh(slabGeo, [frameMat, frameMat, topMat, frameMat, frameMat, frameMat]);
    this.boardSlab.position.y = 0.055;
    this.boardSlab.userData.isBoardSurface = true;
    this.root.add(this.boardSlab);

    // 桌侧左右雕花收子木槽（红/黑分槽整齐收纳被吃棋子，不再杂乱堆高！）
    for (const [bx, col] of [[-1.78, 0x450a0a], [1.78, 0x111827]] as const) {
      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.065, 2.2), frameMat);
      tray.position.set(bx, 0.032, 0);
      const felt = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.016, 2.08),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.72 }),
      );
      felt.position.set(bx, 0.068, 0);
      this.root.add(tray, felt);
    }

    this.selectRing = new THREE.Mesh(RING_GEO, GOLD_RING_MAT);
    this.selectRing.visible = false;
    this.lastRingMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.lastFromRing = new THREE.Mesh(RING_GEO, this.lastRingMat);
    this.lastToRing = new THREE.Mesh(RING_GEO, this.lastRingMat);
    this.lastFromRing.visible = false;
    this.lastToRing.visible = false;

    // 将军时悬浮在受将方帅/将头顶的 3D 朱砂鎏金「將」字光印
    const sealTex = getXiangqiCheckSealTexture();
    const sealMat = new THREE.SpriteMaterial({
      ...(sealTex ? { map: sealTex } : { color: 0xef4444 }),
      transparent: true,
      depthWrite: false,
    });
    this.checkSealSprite = new THREE.Sprite(sealMat);
    this.checkSealSprite.scale.set(0.46, 0.46, 1);
    this.checkSealSprite.visible = false;

    this.root.add(
      this.selectRing,
      this.lastFromRing,
      this.lastToRing,
      this.impactRipple.group,
      this.checkSealSprite,
      this.shadowGroup,
      this.pathTrail.group,
      this.markerGroup,
      this.capturedGroup,
      this.pieceGroup,
    );

    const [cx, cz] = getStoolLocalXZ(3);
    this.companion = createSeatedGuofengCompanion(3, cx, cz, 'winter_snow');
    this.root.add(this.companion.group);

    this.rebuildPieces();
  }

  private get mySide(): 'red' | 'black' | null {
    if (this.mp?.enabled) {
      if (this.mp.mySeat === 0) return 'red';
      if (this.mp.mySeat === 1) return 'black';
      return null;
    }
    return 'red';
  }

  private isBlackHuman(): boolean {
    if (this.mp?.enabled) return this.mp.humanSeats.includes(1);
    return !this.vsAi;
  }

  private createPieceMesh(piece: XiangqiPiece, r: number, c: number, mini = false): THREE.Mesh {
    const topMat = getSharedXiangqiFaceMat(piece);
    const mesh = new THREE.Mesh(mini ? MINI_PIECE_GEO : PIECE_GEO, [WOOD_EDGE_MAT, topMat, WOOD_EDGE_MAT]);
    if (!mini) {
      const [x, z] = gridToLocal(r, c);
      mesh.position.set(x, PIECE_BASE_Y, z);
      mesh.userData.cell = [r, c];
    }
    mesh.rotation.y = this.mySide === 'black' ? -Math.PI / 2 : Math.PI / 2;
    return mesh;
  }

  private syncPieceOrientations() {
    const targetRotY = this.mySide === 'black' ? -Math.PI / 2 : Math.PI / 2;
    for (const ch of this.pieceGroup.children) {
      ch.rotation.y = targetRotY;
    }
    for (const ch of this.capturedGroup.children) {
      ch.rotation.y = targetRotY;
    }
  }

  private computeCapturedSlotPos(side: 'red' | 'black', idx: number): [number, number, number] {
    const isRed = side === 'red';
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const bx = (isRed ? -1.78 : 1.78) + (col === 0 ? -0.085 : 0.085);
    const bz = -0.88 + Math.min(row, 7) * 0.24;
    const by = 0.098 + Math.floor(row / 8) * 0.044;
    return [bx, by, bz];
  }

  private rebuildPieces(animateMove?: XiangqiMove, animOpts?: XiangqiRebuildAnimOptions) {
    this.tweens.length = 0;
    this.settles.length = 0;
    this.opponentMoveAnimating = false;
    this.preLiftPulseTimer = 0;
    this.lastAnimTotalSec = 0;
    this.pathTrail.clear();
    this.impactRipple.hide();

    while (this.pieceGroup.children.length > 0) {
      const ch = this.pieceGroup.children[0];
      this.pieceGroup.remove(ch);
      disposeObject3D(ch);
    }
    while (this.shadowGroup.children.length > 0) {
      this.shadowGroup.remove(this.shadowGroup.children[0]);
    }
    while (this.capturedGroup.children.length > 0) {
      const ch = this.capturedGroup.children[0];
      this.capturedGroup.remove(ch);
      disposeObject3D(ch);
    }

    let checkedKingPos: [number, number] | null = null;
    let movedPiece: XiangqiPiece | null = null;
    let animatedMoverProfile: XiangqiMoveAnimProfile | null = null;
    let animatedPreLiftDur = 0;

    for (let r = 0; r < XIANGQI_ROWS; r++) {
      for (let c = 0; c < XIANGQI_COLS; c++) {
        const p = this.state.board[r][c];
        if (!p) continue;
        const mesh = this.createPieceMesh(p, r, c);
        this.pieceGroup.add(mesh);

        const [sx, sz] = gridToLocal(r, c);
        const sh = new THREE.Mesh(PIECE_SHADOW_GEO, PIECE_SHADOW_MAT);
        sh.position.set(sx, PIECE_SHADOW_Y, sz);
        mesh.userData.shadowMesh = sh;
        this.shadowGroup.add(sh);

        if (this.state.inCheck && p.type === 'K' && p.side === this.state.turn) {
          checkedKingPos = gridToLocal(r, c);
        }

        if (animateMove && animateMove.toR === r && animateMove.toC === c) {
          movedPiece = p;
          const profile = buildXiangqiMoveProfile(p, animateMove);
          animatedMoverProfile = profile;
          const [fx, fz] = gridToLocal(animateMove.fromR, animateMove.fromC);
          const [tx, tz] = gridToLocal(r, c);
          const preLiftDur = animOpts?.preLift ? 0.11 : 0;
          const preLiftHeight = animOpts?.preLift ? 0.115 : animOpts?.fromSelected ? PIECE_SELECT_Y - PIECE_BASE_Y : 0;
          animatedPreLiftDur = preLiftDur;

          mesh.position.set(fx, PIECE_BASE_Y + (animOpts?.fromSelected ? preLiftHeight : 0), fz);
          sh.position.set(fx, PIECE_SHADOW_Y, fz);

          this.pathTrail.setCurve(profile.trailCurve, profile.coreColor, profile.haloColor, {
            radius: 0.019,
            initialProgress: 0,
            segments: 48,
            arrowScale: 1.08,
          });
          this.lastRingMat.color.setHex(profile.ringColor);
          this.lastFromRing.position.set(fx, 0.089, fz);
          this.lastToRing.position.set(tx, 0.089, tz);
          this.lastFromRing.visible = true;
          this.lastToRing.visible = false;

          if (preLiftDur > 0) {
            this.preLiftPulseTimer = preLiftDur;
            this.opponentMoveAnimating = true;
          }
          this.lastAnimTotalSec = preLiftDur + profile.duration;

          const isHeavyImpact = Boolean(animateMove.captured || this.state.inCheck);
          const rippleColor = isHeavyImpact ? 0xf43f5e : profile.coreColor;
          const rippleScale = this.state.inCheck ? 3.0 : animateMove.captured ? 2.6 : 2.05;

          this.tweens.push({
            object: mesh,
            waypoints: [new THREE.Vector3(fx, PIECE_BASE_Y, fz), new THREE.Vector3(tx, PIECE_BASE_Y, tz)],
            curve: profile.pieceCurve,
            shadow: sh,
            shadowY: PIECE_SHADOW_Y,
            baseY: PIECE_BASE_Y,
            duration: profile.duration,
            arcHeight: profile.arcHeight,
            arcMode: profile.arcMode,
            preLiftDuration: preLiftDur,
            preLiftHeight,
            tiltAmount: profile.tiltAmount,
            easeMode: 'snappy',
            elapsed: 0,
            onProgress: (flightP) => {
              this.pathTrail.setProgress(flightP);
            },
            onComplete: () => {
              this.pathTrail.setProgress(1);
              this.lastToRing.visible = true;
              this.opponentMoveAnimating = false;
              this.settles.push({
                object: mesh,
                baseScale: 1,
                strength: this.state.inCheck ? 0.24 : animateMove.captured ? 0.21 : 0.14,
                duration: isHeavyImpact ? 0.19 : 0.15,
                elapsed: 0,
              });
              // 棋子重落棋盘的细微实木震感回弹
              this.boardRecoilVel = this.state.inCheck ? -0.34 : animateMove.captured ? -0.26 : -0.15;
              this.impactRipple.trigger(tx, 0.093, tz, rippleColor, {
                duration: isHeavyImpact ? 0.44 : 0.32,
                maxScale: rippleScale,
                sparks: this.state.inCheck ? 8 : animateMove.captured ? 7 : 4,
                sparkSpeed: isHeavyImpact ? 1.15 : 0.72,
              });
              animOpts?.onLandSfx?.();
            },
          });
        }
      }
    }

    // 渲染两侧木槽中的被吃棋子（若本步刚吃子，则先留在落点待击中瞬间抛飞入槽！）
    const animateCapturedIdx =
      animateMove?.captured && animatedMoverProfile && this.capturedPieces.length > 0
        ? this.capturedPieces.length - 1
        : -1;
    let redCapIdx = 0;
    let blkCapIdx = 0;
    for (let i = 0; i < this.capturedPieces.length; i++) {
      const cp = this.capturedPieces[i];
      const isRed = cp.side === 'red';
      const slotIdx = isRed ? redCapIdx++ : blkCapIdx++;
      const [bx, by, bz] = this.computeCapturedSlotPos(cp.side, slotIdx);

      if (i === animateCapturedIdx && animateMove && animatedMoverProfile) {
        // 吃子瞬间前原位留驻，命中后优雅缩飞入侧槽
        const [tx, tz] = gridToLocal(animateMove.toR, animateMove.toC);
        const capMesh = this.createPieceMesh(cp, animateMove.toR, animateMove.toC, false);
        capMesh.userData.cell = undefined;
        capMesh.position.set(tx, PIECE_BASE_Y, tz);
        this.capturedGroup.add(capMesh);

        const capShadow = new THREE.Mesh(PIECE_SHADOW_GEO, PIECE_SHADOW_MAT);
        capShadow.position.set(tx, PIECE_SHADOW_Y, tz);
        this.shadowGroup.add(capShadow);

        const hitDelay = animatedPreLiftDur + animatedMoverProfile.duration * 0.84;
        this.tweens.push({
          object: capMesh,
          waypoints: [new THREE.Vector3(tx, PIECE_BASE_Y, tz), new THREE.Vector3(bx, by, bz)],
          duration: 0.34,
          arcHeight: 0.48,
          arcMode: 'slam',
          delay: hitDelay,
          scaleFrom: 1.0,
          scaleTo: 0.64,
          spinY: (isRed ? -1 : 1) * Math.PI * 1.4,
          easeMode: 'snappy',
          elapsed: 0,
          onStart: () => {
            capShadow.visible = false;
          },
          onComplete: () => {
            this.settles.push({
              object: capMesh,
              baseScale: 0.64,
              strength: 0.14,
              duration: 0.14,
              elapsed: 0,
            });
          },
        });
      } else {
        const m = this.createPieceMesh(cp, 0, 0, true);
        m.position.set(bx, by, bz);
        this.capturedGroup.add(m);
      }
    }

    if (checkedKingPos && !this.state.winner) {
      this.checkSealSprite.position.set(checkedKingPos[0], 0.46, checkedKingPos[1]);
      this.checkSealSprite.visible = true;
    } else {
      this.checkSealSprite.visible = false;
    }

    // 非动画重建（如悔棋 / 同步首帧）保留完整静态路径光带与流光指示
    if (!animatedMoverProfile) {
      if (this.state.lastMove) {
        const lm = this.state.lastMove;
        const lastPiece = this.state.board[lm.toR]?.[lm.toC] ?? movedPiece;
        const profile = buildXiangqiMoveProfile(lastPiece, lm);
        const [fx, fz] = gridToLocal(lm.fromR, lm.fromC);
        const [tx, tz] = gridToLocal(lm.toR, lm.toC);
        this.lastRingMat.color.setHex(profile.ringColor);
        this.lastFromRing.position.set(fx, 0.089, fz);
        this.lastToRing.position.set(tx, 0.089, tz);
        this.lastFromRing.visible = true;
        this.lastToRing.visible = true;
        this.pathTrail.setCurve(profile.trailCurve, profile.coreColor, profile.haloColor, {
          radius: 0.018,
          initialProgress: 1,
          segments: 48,
          arrowScale: 1.05,
        });
      } else {
        this.lastFromRing.visible = false;
        this.lastToRing.visible = false;
      }
    }

    this.refreshSelectionVisuals();
  }

  private refreshSelectionVisuals() {
    while (this.markerGroup.children.length > 0) {
      this.markerGroup.remove(this.markerGroup.children[0]);
    }
    if (this.selected) {
      const [sr, sc] = this.selected;
      const [sx, sz] = gridToLocal(sr, sc);
      this.selectRing.position.set(sx, 0.092, sz);
      this.selectRing.visible = true;
      this.legalMoves = getXiangqiLegalMoves(this.state, sr, sc);
      for (const mv of this.legalMoves) {
        const [tx, tz] = gridToLocal(mv.toR, mv.toC);
        const isHint = !!(this.hintTarget && this.hintTarget[0] === mv.toR && this.hintTarget[1] === mv.toC);
        const pad = new THREE.Mesh(mv.captured ? RING_GEO : PAD_GEO, isHint ? HINT_PAD_MAT : mv.captured ? CAPTURE_PAD_MAT : LEGAL_PAD_MAT);
        pad.position.set(tx, mv.captured ? 0.163 : 0.094, tz);
        pad.userData.cell = [mv.toR, mv.toC];
        this.markerGroup.add(pad);
      }
    } else {
      this.selectRing.visible = false;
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

  private isSideHuman(side: 'red' | 'black'): boolean {
    if (this.mp?.enabled) {
      return this.mp.humanSeats.includes(side === 'red' ? 0 : 1);
    }
    return side === 'red' ? true : !this.vsAi;
  }

  private scheduleAiIfNeeded() {
    this.clearAiTimer();
    if (this.state.winner) return;
    if (this.mp?.enabled && !this.mp.isHost) return;
    if (this.isSideHuman(this.state.turn)) return;

    this.aiThinking = true;
    this.callbacks.onHudChange();
    // 等己方落子干脆砸盘并留出短促呼吸节奏，流畅连贯不拖泥带水
    const aiDelayMs = Math.max(300, Math.round(this.lastAnimTotalSec * 1000) + 170);
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      if (this.mp?.enabled && !this.mp.isHost) {
        this.aiThinking = false;
        return;
      }
      if (this.state.winner || this.isSideHuman(this.state.turn)) {
        this.aiThinking = false;
        this.callbacks.onHudChange();
        return;
      }
      const mv = pickXiangqiAiMove(this.state);
      if (mv) {
        const next = applyXiangqiMove(this.state, mv.fromR, mv.fromC, mv.toR, mv.toC);
        if (next) {
          if (mv.captured) this.capturedPieces.push(mv.captured);
          this.state = next;
          this.callbacks.onPlaySfx?.('card_select');
          this.rebuildPieces(mv, {
            preLift: true,
            onLandSfx: () => this.playMoveSfx(mv, next),
          });
          if (next.winner) {
            this.endedAt = Date.now();
            if (next.winner === 'black') this.companion.cheer();
            this.callbacks.onBanter(`♟️ ${next.winReason}`);
          } else if (next.inCheck) {
            this.companion.say('看招 · 将军！');
            this.callbacks.onBanter(`⚔️ ${this.state.turn === 'red' ? '黑方' : '红方'}将军！`);
          }
          this.pushMultiplayerIfHost();
        }
      }
      this.aiThinking = false;
      this.callbacks.onHudChange();
      if (!this.state.winner) this.scheduleAiIfNeeded();
    }, aiDelayMs);
  }

  private playMoveSfx(mv: XiangqiMove, next: XiangqiState) {
    if (next.winner) {
      const myCol = this.mySide ?? 'red';
      const isPassAndPlay = !this.vsAi && !this.mp?.enabled;
      const sfx =
        next.winner === 'draw' ? 'draw' : isPassAndPlay ? 'win' : next.winner === myCol ? 'win' : 'lose';
      this.callbacks.onPlaySfx?.(sfx);
    } else if (next.inCheck) {
      this.callbacks.onPlaySfx?.('check');
    } else if (mv.captured) {
      this.callbacks.onPlaySfx?.('wood_capture');
    } else {
      this.callbacks.onPlaySfx?.('wood_move');
    }
  }

  public getInteractiveObjects(): THREE.Object3D[] {
    return [this.boardSlab, ...this.pieceGroup.children, ...this.markerGroup.children];
  }

  public handleRaycastHit(hitObject: THREE.Object3D, hitPointLocal?: THREE.Vector3): void {
    if (this.state.winner || this.aiThinking || this.opponentMoveAnimating) return;
    if (this.mp?.enabled) {
      if (!this.mySide || this.state.turn !== this.mySide) return;
    } else if (this.vsAi && this.state.turn !== 'red') {
      return;
    }

    let cell = hitObject.userData.cell as [number, number] | undefined;
    if (!cell && hitObject.userData.isBoardSurface && hitPointLocal) {
      cell = localToGrid(hitPointLocal.x, hitPointLocal.z) ?? undefined;
    }
    if (!cell) return;
    const [r, c] = cell;

    if (this.selected) {
      const mv = this.legalMoves.find((m) => m.toR === r && m.toC === c);
      if (mv) {
        this.hintTarget = null;
        if (this.mp?.enabled && !this.mp.isHost) {
          this.selected = null;
          this.refreshSelectionVisuals();
          this.mp.onSendAction?.({ fromR: mv.fromR, fromC: mv.fromC, toR: mv.toR, toC: mv.toC });
          return;
        }
        const next = applyXiangqiMove(this.state, mv.fromR, mv.fromC, mv.toR, mv.toC);
        this.selected = null;
        if (next) {
          if (mv.captured) this.capturedPieces.push(mv.captured);
          this.state = next;
          this.rebuildPieces(mv, {
            fromSelected: true,
            onLandSfx: () => this.playMoveSfx(mv, next),
          });
          if (next.winner) {
            this.endedAt = Date.now();
            this.callbacks.onBanter(`♟️ ${next.winReason}`);
          } else if (next.inCheck) {
            this.callbacks.onBanter('⚔️ 将军！');
          }
          this.pushMultiplayerIfHost();
          if (!next.winner) this.scheduleAiIfNeeded();
        }
        this.callbacks.onHudChange();
        return;
      }
      if (this.selected[0] === r && this.selected[1] === c) {
        this.selected = null;
        this.hintTarget = null;
        this.refreshSelectionVisuals();
        this.callbacks.onHudChange();
        return;
      }
    }

    this.hintTarget = null;
    const p = this.state.board[r][c];
    if (p && p.side === this.state.turn) {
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
    this.impactRipple.update(safeDt);

    // 落子实木微震弹簧阻尼回归
    if (Math.abs(this.boardRecoilY) > 1e-4 || Math.abs(this.boardRecoilVel) > 1e-4) {
      const accel = -340 * this.boardRecoilY - 26 * this.boardRecoilVel;
      this.boardRecoilVel += accel * safeDt;
      this.boardRecoilY = THREE.MathUtils.clamp(this.boardRecoilY + this.boardRecoilVel * safeDt, -0.026, 0.008);
      if (Math.abs(this.boardRecoilY) < 2e-4 && Math.abs(this.boardRecoilVel) < 2e-3) {
        this.boardRecoilY = 0;
        this.boardRecoilVel = 0;
      }
      this.root.position.y = this.boardRecoilY;
    }

    if (this.selectRing.visible) {
      const s = 1 + Math.sin(elapsed * 6.4) * 0.09;
      this.selectRing.scale.set(s, s, 1);
    }
    if (this.preLiftPulseTimer > 0) {
      this.preLiftPulseTimer = Math.max(0, this.preLiftPulseTimer - safeDt);
      const pulse = 1.06 + Math.sin(elapsed * 26) * 0.16;
      this.lastFromRing.scale.set(pulse, pulse, 1);
    } else if (this.lastFromRing.visible) {
      this.lastFromRing.scale.setScalar(1);
    }

    // 选中提子采用高响应弹簧提拉与轻快浮息，点击瞬间反馈清脆利落
    const liftK = 1 - Math.exp(-26 * safeDt);
    for (const ch of this.pieceGroup.children) {
      const cell = ch.userData.cell as [number, number] | undefined;
      if (!cell) continue;
      if (this.tweens.some((tw) => tw.object === ch)) continue;
      const isSel = !!(this.selected && this.selected[0] === cell[0] && this.selected[1] === cell[1]);
      const targetY = isSel ? PIECE_SELECT_Y + Math.sin(elapsed * 5.6) * 0.01 : PIECE_BASE_Y;
      ch.position.y = THREE.MathUtils.lerp(ch.position.y, targetY, liftK);
      if (!this.settles.some((s) => s.object === ch)) {
        const targetSc = isSel ? 1.045 : 1.0;
        const curSc = THREE.MathUtils.lerp(ch.scale.x, targetSc, liftK);
        ch.scale.setScalar(curSc);
      }
      const sh = ch.userData.shadowMesh as THREE.Mesh | undefined;
      if (sh) {
        const lift = Math.max(0, ch.position.y - PIECE_BASE_Y);
        const s = THREE.MathUtils.clamp(1 - lift * 0.52, 0.56, 1);
        sh.scale.set(s, s, 1);
      }
    }

    if (this.checkSealSprite.visible) {
      const pulse = 0.44 + Math.sin(elapsed * 7.2) * 0.065;
      this.checkSealSprite.scale.set(pulse, pulse, 1);
      this.checkSealSprite.position.y = 0.46 + Math.sin(elapsed * 5.2) * 0.045;
    }
    const showAi = !this.isBlackHuman();
    this.companion.update(safeDt, elapsed, showAi && (this.aiThinking || this.state.turn === 'black'), showAi);
  }

  private buildSettlement(): TabletopSettlementSummary | null {
    if (!this.state.winner) return null;
    const myCol = this.mySide ?? 'red';
    const isPassAndPlay = !this.vsAi && !this.mp?.enabled;
    const outcome: 'win' | 'lose' | 'draw' =
      this.state.winner === 'draw' ? 'draw' : isPassAndPlay ? 'win' : this.state.winner === myCol ? 'win' : 'lose';

    const redCaps = this.capturedPieces.filter((p) => p.side === 'black').length;
    const blkCaps = this.capturedPieces.filter((p) => p.side === 'red').length;
    const moveCount = Math.max(this.state.history.length, this.syncedMoveCount);
    const rounds = Math.max(1, Math.ceil(moveCount / 2));
    const isMate = this.state.winReason.includes('绝杀');

    const badges: string[] = [];
    if (outcome !== 'draw') {
      badges.push(isMate ? '⚔️ 绝杀破阵' : '🛡️ 困毙胜出');
      badges.push(this.state.winner === 'red' ? '🔴 红帅奏凯' : '⚫ 黑将称雄');
    } else {
      badges.push('🤝 楚汉言和');
    }
    if (rounds <= 20 && outcome === 'win') badges.push('⚡ 霹雳快攻');

    return {
      matchKey: `xiangqi_${this.matchSeq}_${moveCount}_${this.state.winner}`,
      outcome,
      stamp: outcome === 'draw' ? '言和' : outcome === 'win' ? (isMate ? '绝杀' : '困杀') : '惜败',
      title: outcome === 'draw' ? `🤝 ${this.state.winReason}` : `🏆 ${this.state.winReason}`,
      subtitle: `共战 ${rounds} 回合（${moveCount} 步）· 耗时 ${formatMatchDuration(this.startedAt, this.endedAt ?? undefined)}`,
      scoreDelta: outcome === 'win' ? (isMate ? 36 : 30) : outcome === 'draw' ? 8 : -14,
      badges,
      stats: [
        { label: '总回合', value: `${rounds} 回合` },
        { label: '红方斩获', value: `${redCaps} 子`, highlight: this.state.winner === 'red' },
        { label: '黑方斩获', value: `${blkCaps} 子`, highlight: this.state.winner === 'black' },
        { label: '对局用时', value: formatMatchDuration(this.startedAt, this.endedAt ?? undefined) },
      ],
    };
  }

  public getHudData(): Partial<TabletopHudSnapshot> {
    const myCol = this.mySide ?? 'red';
    const isMyTurn =
      !this.state.winner &&
      !this.aiThinking &&
      (this.mp?.enabled ? this.state.turn === this.mySide : !this.vsAi || this.state.turn === 'red');

    let turnText: string;
    if (this.state.winner) {
      turnText = this.state.winner === 'draw' ? `🤝 ${this.state.winReason}` : `🏆 ${this.state.winReason}`;
    } else if (this.aiThinking) {
      turnText = '🤖 黑方茶友沉思落子中…';
    } else if (this.state.inCheck) {
      turnText = `⚔️ 将军！轮到${this.state.turn === 'red' ? '红方' : '黑方'}应将`;
    } else if (this.state.turn === myCol || (!this.vsAi && !this.mp?.enabled)) {
      turnText =
        this.state.turn === 'red'
          ? '🔴 红方回合 · 直点 3D 棋子行棋'
          : '⚫ 黑方回合 · 直点 3D 棋子行棋';
    } else {
      turnText = this.state.turn === 'red' ? '🔴 等待红方行棋…' : '⚫ 等待黑方行棋…';
    }

    let redCount = 0;
    let blackCount = 0;
    for (let r = 0; r < XIANGQI_ROWS; r++) {
      for (let c = 0; c < XIANGQI_COLS; c++) {
        const p = this.state.board[r][c];
        if (p?.side === 'red') redCount++;
        else if (p?.side === 'black') blackCount++;
      }
    }

    return {
      turnText,
      turnTone: this.state.winner ? 'win' : this.state.inCheck ? 'danger' : this.aiThinking ? 'thinking' : 'normal',
      ruleHint: '楚河汉界 · 马走日象飞田 · 炮隔山打子 · 双指捏合或滚轮可缩放棋盘',
      canUndo: !this.mp?.enabled && this.state.history.length > 0 && !this.aiThinking,
      canHint: isMyTurn,
      vsAi: this.vsAi,
      settlement: this.buildSettlement(),
      xiangqi: {
        redCount,
        blackCount,
        quietMoves: this.state.quietMoves,
        inCheck: this.state.inCheck,
      },
    };
  }

  public performAction(action: string): void {
    if (action === 'hint') {
      if (this.state.winner || this.aiThinking) return;
      const mv = pickXiangqiAiMove(this.state);
      if (!mv) return;
      this.selected = [mv.fromR, mv.fromC];
      this.hintTarget = [mv.toR, mv.toC];
      this.callbacks.onPlaySfx?.('card_select');
      this.refreshSelectionVisuals();
      this.callbacks.onHudChange();
      return;
    }
    if (this.mp?.enabled && !this.mp.isHost) {
      if (action === 'restart') this.mp.onSendAction?.({ action: 'restart' });
      return;
    }
    if (action === 'undo' && !this.mp?.enabled) {
      this.clearAiTimer();
      this.selected = null;
      this.hintTarget = null;
      this.endedAt = null;
      const steps = this.vsAi ? 2 : 1;
      for (let i = 0; i < steps && this.state.history.length > 0; i++) {
        const lastHist = this.state.history[this.state.history.length - 1];
        if (lastHist.move.captured && this.capturedPieces.length > 0) {
          this.capturedPieces.pop();
        }
        this.state = undoXiangqiMove(this.state, 1);
      }
      this.rebuildPieces();
      this.callbacks.onHudChange();
    } else if (action === 'restart') {
      this.clearAiTimer();
      this.selected = null;
      this.hintTarget = null;
      this.matchSeq++;
      this.syncedMoveCount = 0;
      this.startedAt = Date.now();
      this.endedAt = null;
      this.capturedPieces = [];
      this.state = createXiangqiState();
      this.rebuildPieces();
      this.pushMultiplayerIfHost();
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
    // 仅原地同步棋子朝向，绝不清空正在播放的联机走棋路径动画！
    this.syncPieceOrientations();
    if (!ctx?.enabled || ctx.isHost) {
      this.scheduleAiIfNeeded();
    }
  }

  public exportState(): unknown {
    return {
      kind: 'xiangqi',
      board: this.state.board,
      turn: this.state.turn,
      inCheck: this.state.inCheck,
      quietMoves: this.state.quietMoves,
      winner: this.state.winner,
      winReason: this.state.winReason,
      lastMove: this.state.lastMove,
      capturedPieces: this.capturedPieces,
      _syncMeta: {
        matchSeq: this.matchSeq,
        moveCount: Math.max(this.state.history.length, this.syncedMoveCount),
        startedAt: this.startedAt,
        endedAt: this.endedAt,
      },
    };
  }

  public importState(snapshot: unknown): void {
    this.clearAiTimer();
    if (!snapshot || typeof snapshot !== 'object') return;
    const s = snapshot as (Partial<XiangqiState> & {
      kind?: string;
      capturedPieces?: XiangqiPiece[];
      _syncMeta?: { matchSeq?: number; moveCount?: number; startedAt?: number; endedAt?: number | null };
    });
    if (s.kind && s.kind !== 'xiangqi') return;
    if (!Array.isArray(s.board) || s.board.length !== 10 || !Array.isArray(s.board[0]) || s.board[0].length !== 9) return;
    this.selected = null;
    this.hintTarget = null;
    this.capturedPieces = Array.isArray(s.capturedPieces) ? s.capturedPieces : [];
    const prevWinner = this.state.winner;
    const prevLast = this.state.lastMove;
    this.state = {
      board: s.board,
      turn: s.turn ?? 'red',
      inCheck: !!s.inCheck,
      quietMoves: s.quietMoves ?? 0,
      winner: s.winner ?? null,
      winReason: s.winReason ?? '',
      lastMove: s.lastMove ?? null,
      history: [],
    };
    if (s._syncMeta) {
      if (typeof s._syncMeta.matchSeq === 'number') this.matchSeq = s._syncMeta.matchSeq;
      if (typeof s._syncMeta.moveCount === 'number') this.syncedMoveCount = s._syncMeta.moveCount;
      if (typeof s._syncMeta.startedAt === 'number') this.startedAt = s._syncMeta.startedAt;
      this.endedAt = s._syncMeta.endedAt ?? (this.state.winner ? (this.endedAt ?? Date.now()) : null);
    } else if (!prevWinner && this.state.winner) {
      this.endedAt = Date.now();
    } else if (!this.state.winner) {
      this.endedAt = null;
    }
    const moved =
      !!this.state.lastMove &&
      (!prevLast ||
        prevLast.fromR !== this.state.lastMove.fromR ||
        prevLast.fromC !== this.state.lastMove.fromC ||
        prevLast.toR !== this.state.lastMove.toR ||
        prevLast.toC !== this.state.lastMove.toC);
    if (moved && this.state.lastMove) {
      const lm = this.state.lastMove;
      const movedPiece = this.state.board[lm.toR]?.[lm.toC];
      const isOpponentMove = !!movedPiece && movedPiece.side !== this.mySide;
      if (isOpponentMove) this.callbacks.onPlaySfx?.('card_select');
      this.rebuildPieces(lm, {
        preLift: isOpponentMove,
        onLandSfx: () => this.playMoveSfx(lm, this.state),
      });
    } else {
      this.rebuildPieces();
    }
  }

  public applyRemoteMove(fromSeat: number, move: unknown): void {
    if (!this.mp?.enabled || !this.mp.isHost) return;
    if (!move || typeof move !== 'object') return;
    const m = move as { action?: string; fromR?: unknown; fromC?: unknown; toR?: unknown; toC?: unknown };
    if (m.action === 'restart') {
      if (this.state.winner) this.performAction('restart');
      return;
    }
    const expectedSide = fromSeat === 0 ? 'red' : 'black';
    if (this.state.turn !== expectedSide) return;
    if (
      typeof m.fromR === 'number' &&
      Number.isInteger(m.fromR) &&
      typeof m.fromC === 'number' &&
      Number.isInteger(m.fromC) &&
      typeof m.toR === 'number' &&
      Number.isInteger(m.toR) &&
      typeof m.toC === 'number' &&
      Number.isInteger(m.toC)
    ) {
      const legal = getXiangqiLegalMoves(this.state, m.fromR, m.fromC).find((x) => x.toR === m.toR && x.toC === m.toC);
      if (!legal) return;
      const next = applyXiangqiMove(this.state, m.fromR, m.fromC, m.toR, m.toC);
      if (next) {
        if (legal.captured) this.capturedPieces.push(legal.captured);
        this.state = next;
        const isOpponentMove = expectedSide !== this.mySide;
        if (isOpponentMove) this.callbacks.onPlaySfx?.('card_select');
        this.rebuildPieces(legal, {
          preLift: isOpponentMove,
          onLandSfx: () => this.playMoveSfx(legal, next),
        });
        if (next.winner) this.endedAt = Date.now();
        this.pushMultiplayerIfHost();
        if (!next.winner) this.scheduleAiIfNeeded();
        this.callbacks.onHudChange();
      }
    }
  }

  public dispose(): void {
    this.clearAiTimer();
    this.pathTrail.dispose();
    this.impactRipple.dispose();
    this.lastRingMat.dispose();
    this.companion.dispose();
    this.checkSealSprite.material.dispose();
    disposeObject3D(this.root);
  }
}
