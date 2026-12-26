import * as THREE from 'three';
import {
  CHECKERS_CORNER_META,
  CHECKERS_HOLES,
  applyCheckersMove,
  createCheckersState,
  getCheckersGoalProgress,
  getCheckersLegalMoves,
  pickCheckersAiMove,
  undoCheckersMove,
  type CheckersMove,
  type CheckersState,
} from '../engines/checkersEngine';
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
import { getCheckersBoardTexture } from './boardTextures';
import type {
  ITabletop3DGame,
  TabletopCallbacks,
  TabletopHudSnapshot,
  TabletopMultiplayerContext,
  TabletopSettlementSummary,
} from './types';

const HEX_SCALE = 0.195;
const MARBLE_SEATED_Y = 0.114; // 半嵌于星孔凹槽内的真实玻璃弹珠高度

const HOLE_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.068, 0.052, 0.022, 16));
const HIT_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.095, 0.095, 0.08, 12));
const MARBLE_GEO = keepAliveGeo(new THREE.SphereGeometry(0.068, 24, 16));
const MARBLE_SHADOW_GEO = keepAliveGeo(new THREE.CircleGeometry(0.078, 16).rotateX(-Math.PI / 2));
const HALO_GEO = keepAliveGeo(new THREE.RingGeometry(0.068, 0.098, 20).rotateX(-Math.PI / 2));
const HOP_HALO_GEO = keepAliveGeo(new THREE.RingGeometry(0.072, 0.108, 6).rotateX(-Math.PI / 2));
const RIPPLE_GEO = keepAliveGeo(new THREE.RingGeometry(0.055, 0.09, 20).rotateX(-Math.PI / 2));

const INVIS_HIT_MAT = keepAliveMat(new THREE.MeshBasicMaterial({ visible: false }));
const MARBLE_SHADOW_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
);
const LEGAL_HALO_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0x4ade80,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
);
const MULTI_HOP_HALO_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
);
const PENDING_HALO_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
);
const SELECT_HALO_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, side: THREE.DoubleSide }),
);

// 晶莹猫眼玻璃弹珠材质（高透明清漆高光 + 内核柔光）
const MARBLE_MATS = CHECKERS_CORNER_META.map((m) =>
  keepAliveMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(m.color),
      emissive: new THREE.Color(m.color),
      emissiveIntensity: 0.2,
      roughness: 0.06,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    }),
  ),
);

const HOLE_CENTER_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0x162033, roughness: 0.58 }));
const HOLE_CORNER_MATS = CHECKERS_CORNER_META.map((m) =>
  keepAliveMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(m.color).multiplyScalar(0.42),
      roughness: 0.48,
    }),
  ),
);

function holeToLocal(id: number): [number, number] {
  const h = CHECKERS_HOLES[id];
  return [h.px * HEX_SCALE, h.py * HEX_SCALE];
}

export class CheckersTable3D implements ITabletop3DGame {
  public readonly kind = 'checkers' as const;
  public readonly root = new THREE.Group();

  private playerCount: 2 | 3 | 6 = 2;
  private aiFast = false;
  private state: CheckersState = createCheckersState(2);
  private mp: TabletopMultiplayerContext | null = null;
  private selectedId: number | null = null;
  private pendingTargetId: number | null = null;
  private legalMap = new Map<number, CheckersMove>();
  private aiThinking = false;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: TabletopCallbacks;
  private matchSeq = 1;
  private syncedMoveCount = 0;
  private startedAt = Date.now();
  private endedAt: number | null = null;
  private maxHopChain = 1;
  private lastAnimTotalSec = 0;

  private discMesh: THREE.Mesh;
  private hitMeshes: THREE.Object3D[] = [];
  private marbleGroup = new THREE.Group();
  private shadowGroup = new THREE.Group();
  private markerGroup = new THREE.Group();
  private arcGroup = new THREE.Group();
  private pathTrail = new MovePathTrail3D();
  private selectHalo: THREE.Mesh;
  private rippleMesh: THREE.Mesh;
  private rippleMat: THREE.MeshBasicMaterial;
  private rippleTimer = 0;
  private tweens: PieceHopTween[] = [];
  private settles: PieceSettleBounce[] = [];
  /** 外圈 1..5 号圆凳对应的 5 位四季国风茶友（按 2/3/6 人局自动上座对应方位！） */
  private companionsByStool = new Map<number, SeatedCompanionHandle>();

  constructor(callbacks: TabletopCallbacks) {
    this.callbacks = callbacks;
    this.root.name = 'table3d_checkers';

    const discMat = new THREE.MeshStandardMaterial({ color: 0x192338, roughness: 0.36, metalness: 0.22 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.28, metalness: 0.65 });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.66, 1.72, 0.08, 48), discMat);
    disc.position.y = 0.03;
    disc.userData.isCheckersDisc = true;
    this.discMesh = disc;

    // 1:1 对齐 121 孔的六芒星阵营与六向连线网格顶面！
    const boardTex = getCheckersBoardTexture();
    const boardFace = new THREE.Mesh(
      new THREE.CircleGeometry(1.658, 48).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({
        ...(boardTex ? { map: boardTex, emissiveMap: boardTex } : { color: 0x192338 }),
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.28,
        roughness: 0.42,
        metalness: 0.12,
      }),
    );
    boardFace.position.y = 0.0715;
    boardFace.userData.isCheckersDisc = true;

    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.68, 0.04, 8, 48).rotateX(Math.PI / 2), goldMat);
    rim.position.y = 0.07;
    this.root.add(disc, boardFace, rim);

    // 121 孔真实漏斗凹槽与隐形触控柱
    for (const h of CHECKERS_HOLES) {
      const [x, z] = holeToLocal(h.id);
      const holeMesh = new THREE.Mesh(HOLE_GEO, h.corner >= 0 ? HOLE_CORNER_MATS[h.corner] : HOLE_CENTER_MAT);
      holeMesh.position.set(x, 0.068, z);
      this.root.add(holeMesh);

      const hit = new THREE.Mesh(HIT_GEO, INVIS_HIT_MAT);
      hit.position.set(x, 0.1, z);
      hit.userData.holeId = h.id;
      this.root.add(hit);
      this.hitMeshes.push(hit);
    }

    this.selectHalo = new THREE.Mesh(HALO_GEO, SELECT_HALO_MAT);
    this.selectHalo.visible = false;

    this.rippleMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.rippleMesh = new THREE.Mesh(RIPPLE_GEO, this.rippleMat);
    this.rippleMesh.visible = false;

    this.root.add(
      this.selectHalo,
      this.rippleMesh,
      this.shadowGroup,
      this.markerGroup,
      this.arcGroup,
      this.pathTrail.group,
      this.marbleGroup,
    );

    // 在 1..5 号红木圆凳上全部预置四季国风茶友（2人亮3号、3人亮2&4号、6人五席全满！）
    for (let stool = 1; stool <= 5; stool++) {
      const [sx, sz] = getStoolLocalXZ(stool);
      const comp = createSeatedGuofengCompanion(stool, sx, sz);
      this.companionsByStool.set(stool, comp);
      this.root.add(comp.group);
    }

    this.rebuildMarbles();
  }

  private get myCorner(): number {
    if (this.mp?.enabled) {
      if (this.mp.mySeat < 0 || this.mp.mySeat >= this.state.activeCorners.length) return -1;
      return this.state.activeCorners[this.mp.mySeat];
    }
    return 0;
  }

  private isTurnIdxHuman(turnIdx: number): boolean {
    if (this.mp?.enabled) {
      return this.mp.humanSeats.includes(turnIdx);
    }
    return this.state.activeCorners[turnIdx] === 0;
  }

  private triggerRippleAtHole(holeId: number) {
    const [hx, hz] = holeToLocal(holeId);
    this.rippleMesh.position.set(hx, 0.086, hz);
    this.rippleMesh.scale.setScalar(0.6);
    this.rippleMat.opacity = 0.92;
    this.rippleMesh.visible = true;
    this.rippleTimer = 0.28;
  }

  private buildHopTrailCurve(path: number[]): THREE.CurvePath<THREE.Vector3> {
    const curvePath = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, az] = holeToLocal(path[i]);
      const [bx, bz] = holeToLocal(path[i + 1]);
      curvePath.add(
        new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(ax, 0.105, az),
          new THREE.Vector3((ax + bx) * 0.5, 0.255, (az + bz) * 0.5),
          new THREE.Vector3(bx, 0.105, bz),
        ),
      );
    }
    return curvePath;
  }

  private rebuildMarbles(animateMove?: CheckersMove, preLift = false) {
    this.tweens.length = 0;
    this.settles.length = 0;
    this.lastAnimTotalSec = 0;
    while (this.marbleGroup.children.length > 0) {
      this.marbleGroup.remove(this.marbleGroup.children[0]);
    }
    while (this.shadowGroup.children.length > 0) {
      this.shadowGroup.remove(this.shadowGroup.children[0]);
    }

    let animatedTrailActive = false;
    for (let id = 0; id < CHECKERS_HOLES.length; id++) {
      const owner = this.state.occupants[id];
      if (owner === null) continue;
      const [x, z] = holeToLocal(id);
      const mesh = new THREE.Mesh(MARBLE_GEO, MARBLE_MATS[owner]);
      mesh.position.set(x, MARBLE_SEATED_Y, z);
      mesh.userData.holeId = id;
      this.marbleGroup.add(mesh);

      const sh = new THREE.Mesh(MARBLE_SHADOW_GEO, MARBLE_SHADOW_MAT);
      sh.position.set(x, 0.081, z);
      mesh.userData.shadowMesh = sh;
      this.shadowGroup.add(sh);

      if (animateMove && animateMove.toId === id && animateMove.path.length >= 2) {
        const pathIds = animateMove.path;
        const waypoints = pathIds.map((pid) => {
          const [px, pz] = holeToLocal(pid);
          return new THREE.Vector3(px, MARBLE_SEATED_Y, pz);
        });
        mesh.position.copy(waypoints[0]);
        sh.position.set(waypoints[0].x, 0.081, waypoints[0].z);
        const hops = Math.max(1, waypoints.length - 1);
        const dur = Math.min(0.92, 0.22 * hops);
        const preLiftDur = preLift ? 0.09 : 0;
        this.lastAnimTotalSec = preLiftDur + dur;

        const cornerColor = new THREE.Color(CHECKERS_CORNER_META[owner].color).getHex();
        this.pathTrail.setCurve(this.buildHopTrailCurve(pathIds), 0xfde047, cornerColor, {
          radius: 0.014,
          initialProgress: 0,
          segments: Math.min(72, 24 * hops),
          arrowScale: 0.85,
        });
        animatedTrailActive = true;

        this.tweens.push({
          object: mesh,
          waypoints,
          shadow: sh,
          shadowY: 0.081,
          baseY: MARBLE_SEATED_Y,
          duration: dur,
          arcHeight: 0.27,
          arcMode: 'slam',
          preLiftDuration: preLiftDur,
          preLiftHeight: preLift ? 0.08 : 0,
          easeMode: 'snappy',
          elapsed: 0,
          onProgress: (flightP) => {
            this.pathTrail.setProgress(flightP);
          },
          onStep: (segIdx) => {
            const targetHole = pathIds[Math.min(pathIds.length - 1, segIdx + 1)];
            this.triggerRippleAtHole(targetHole);
            this.callbacks.onPlaySfx?.('marble_hop', segIdx);
          },
          onComplete: () => {
            this.pathTrail.setProgress(1);
            this.settles.push({
              object: mesh,
              baseScale: 1,
              strength: 0.16,
              duration: 0.14,
              elapsed: 0,
            });
          },
        });
      }
    }

    this.refreshSelectionVisuals(animatedTrailActive);
  }

  private rebuildArc(path: number[] | null, preserveAnimatedTrail = false) {
    while (this.arcGroup.children.length > 0) {
      this.arcGroup.remove(this.arcGroup.children[0]);
    }
    if (preserveAnimatedTrail) return;
    if (!path || path.length < 2) {
      this.pathTrail.clear();
      return;
    }
    if (this.pendingTargetId !== null) {
      // 预览连跳时以明快金色流光弧带呈现完整路径
      this.pathTrail.setCurve(this.buildHopTrailCurve(path), 0x38bdf8, 0xfde047, {
        radius: 0.014,
        initialProgress: 1,
        segments: Math.min(72, 24 * (path.length - 1)),
        arrowScale: 0.85,
      });
    } else {
      this.pathTrail.setCurve(this.buildHopTrailCurve(path), 0xfde047, 0xf59e0b, {
        radius: 0.013,
        initialProgress: 1,
        segments: Math.min(72, 24 * (path.length - 1)),
        arrowScale: 0.82,
      });
    }
  }

  private refreshSelectionVisuals(preserveAnimatedTrail = false) {
    while (this.markerGroup.children.length > 0) {
      this.markerGroup.remove(this.markerGroup.children[0]);
    }
    this.legalMap.clear();

    if (this.selectedId !== null) {
      const [sx, sz] = holeToLocal(this.selectedId);
      this.selectHalo.position.set(sx, 0.088, sz);
      this.selectHalo.visible = true;
      for (const mv of getCheckersLegalMoves(this.state, this.selectedId)) {
        this.legalMap.set(mv.toId, mv);
        const [tx, tz] = holeToLocal(mv.toId);
        const isPending = this.pendingTargetId === mv.toId;
        const isMultiHop = mv.path.length >= 3;
        const halo = new THREE.Mesh(
          isMultiHop ? HOP_HALO_GEO : HALO_GEO,
          isPending ? PENDING_HALO_MAT : isMultiHop ? MULTI_HOP_HALO_MAT : LEGAL_HALO_MAT,
        );
        halo.position.set(tx, 0.088, tz);
        halo.userData.holeId = mv.toId;
        this.markerGroup.add(halo);
      }
    } else {
      this.selectHalo.visible = false;
    }

    const activeArcMove =
      this.pendingTargetId !== null
        ? this.legalMap.get(this.pendingTargetId)
        : this.state.lastMove;
    this.rebuildArc(activeArcMove ? activeArcMove.path : null, preserveAnimatedTrail);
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

  private stepAiTurn() {
    this.clearAiTimer();
    if (this.state.winnerCorner !== null) {
      this.aiThinking = false;
      this.callbacks.onHudChange();
      return;
    }
    if (this.mp?.enabled && !this.mp.isHost) return;
    if (this.isTurnIdxHuman(this.state.turnIdx)) {
      this.aiThinking = false;
      this.callbacks.onHudChange();
      return;
    }

    const activeCorner = this.state.activeCorners[this.state.turnIdx];
    this.aiThinking = true;
    this.callbacks.onHudChange();
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      if (this.mp?.enabled && !this.mp.isHost) {
        this.aiThinking = false;
        return;
      }
      if (this.state.winnerCorner !== null || this.isTurnIdxHuman(this.state.turnIdx)) {
        this.aiThinking = false;
        this.callbacks.onHudChange();
        return;
      }
      const mv = pickCheckersAiMove(this.state);
      if (mv) {
        const next = applyCheckersMove(this.state, mv.fromId, mv.toId);
        if (next) {
          this.state = next;
          this.rebuildMarbles(mv, !this.aiFast);
          const comp = this.companionsByStool.get(activeCorner);
          if (mv.path.length >= 4) {
            comp?.cheer();
            comp?.say(`${mv.path.length - 1}连跳！`);
          }
          if (next.winnerCorner !== null) {
            this.endedAt = Date.now();
            comp?.cheer();
            this.callbacks.onPlaySfx?.(next.winnerCorner === this.myCorner ? 'win' : 'lose');
            this.callbacks.onBanter(`🏆 ${CHECKERS_CORNER_META[next.winnerCorner].name} 赢得中国跳棋！`);
          }
          this.pushMultiplayerIfHost();
        }
      } else {
        this.aiThinking = false;
        this.callbacks.onHudChange();
        return;
      }
      this.stepAiTurn();
    }, Math.max(this.aiFast ? 140 : 300, Math.round(this.lastAnimTotalSec * 1000) + (this.aiFast ? 60 : 140)));
  }

  private commitMove(toId: number) {
    if (this.selectedId === null) return;
    const fromId = this.selectedId;
    if (this.mp?.enabled && !this.mp.isHost) {
      this.selectedId = null;
      this.pendingTargetId = null;
      this.refreshSelectionVisuals();
      this.mp.onSendAction?.({ fromId, toId });
      return;
    }
    const mv = this.legalMap.get(toId);
    const next = applyCheckersMove(this.state, fromId, toId);
    this.selectedId = null;
    this.pendingTargetId = null;
    if (!next) return;
    if (mv) {
      const hops = Math.max(1, mv.path.length - 1);
      if (hops > this.maxHopChain) this.maxHopChain = hops;
    }
    this.state = next;
    this.rebuildMarbles(mv);
    if (mv && mv.path.length >= 4) this.callbacks.onBanter(`⭐ ${mv.path.length - 1} 连跳太丝滑啦！`);
    this.pushMultiplayerIfHost();
    if (next.winnerCorner !== null) {
      this.endedAt = Date.now();
      this.callbacks.onPlaySfx?.(next.winnerCorner === this.myCorner || this.myCorner < 0 ? 'win' : 'lose');
      this.callbacks.onBanter(`🏆 ${CHECKERS_CORNER_META[next.winnerCorner].name} 赢得中国跳棋！`);
    } else {
      this.stepAiTurn();
    }
    this.callbacks.onHudChange();
  }

  /** 磁吸选孔：手机触屏或点到星盘空隙时自动吸附到最近的合法落孔或己方玻璃珠 */
  private findMagneticHoleId(lx: number, lz: number, myCorner: number): number | null {
    // 1. 已选己方珠时，优先磁吸最近的合法可达落孔
    if (this.selectedId !== null && this.legalMap.size > 0) {
      let bestLegal: number | null = null;
      let bestDistSq = 0.27 * 0.27;
      for (const holeId of this.legalMap.keys()) {
        const [hx, hz] = holeToLocal(holeId);
        const dSq = (hx - lx) * (hx - lx) + (hz - lz) * (hz - lz);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestLegal = holeId;
        }
      }
      if (bestLegal !== null) return bestLegal;
    }

    // 2. 否则磁吸最近的己方玻璃珠
    let bestOwn: number | null = null;
    let bestOwnDistSq = 0.26 * 0.26;
    for (let id = 0; id < CHECKERS_HOLES.length; id++) {
      if (this.state.occupants[id] !== myCorner) continue;
      const [hx, hz] = holeToLocal(id);
      const dSq = (hx - lx) * (hx - lx) + (hz - lz) * (hz - lz);
      if (dSq < bestOwnDistSq) {
        bestOwnDistSq = dSq;
        bestOwn = id;
      }
    }
    return bestOwn;
  }

  public getInteractiveObjects(): THREE.Object3D[] {
    return [...this.marbleGroup.children, ...this.hitMeshes, this.discMesh];
  }

  public handleRaycastHit(hitObject: THREE.Object3D, hitPointLocal?: THREE.Vector3): void {
    const myCorner = this.myCorner;
    const activeCorner = this.state.activeCorners[this.state.turnIdx];
    if (myCorner < 0 || activeCorner !== myCorner || this.state.winnerCorner !== null || this.aiThinking) return;

    let id = hitObject.userData.holeId as number | undefined;
    const isDirectlyActionable =
      id !== undefined &&
      (this.state.occupants[id] === myCorner || (this.selectedId !== null && this.legalMap.has(id)));
    if (!isDirectlyActionable && hitPointLocal) {
      const snapped = this.findMagneticHoleId(hitPointLocal.x, hitPointLocal.z, myCorner);
      if (snapped !== null) id = snapped;
    }
    if (id === undefined) return;

    if (this.state.occupants[id] === myCorner) {
      this.selectedId = id;
      this.pendingTargetId = null;
      this.callbacks.onPlaySfx?.('card_select');
      this.refreshSelectionVisuals();
      this.callbacks.onHudChange();
      return;
    }

    if (this.selectedId !== null && this.legalMap.has(id)) {
      if (this.pendingTargetId === id) {
        this.commitMove(id);
      } else {
        this.pendingTargetId = id;
        this.callbacks.onPlaySfx?.('card_select');
        this.refreshSelectionVisuals();
        this.callbacks.onHudChange();
      }
    }
  }

  public update(dt: number, elapsed: number): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    stepPieceTweens(this.tweens, safeDt);
    stepPieceSettles(this.settles, safeDt);
    this.pathTrail.update(safeDt, elapsed);
    if (this.selectHalo.visible) {
      const s = 1 + Math.sin(elapsed * 6.0) * 0.1;
      this.selectHalo.scale.set(s, s, 1);
    }
    const liftK = 1 - Math.exp(-26 * safeDt);
    for (const ch of this.marbleGroup.children) {
      if (this.tweens.some((tw) => tw.object === ch)) continue;
      const id = ch.userData.holeId as number;
      const isSel = this.selectedId === id;
      const targetY = isSel ? 0.2 + Math.sin(elapsed * 5.6) * 0.009 : MARBLE_SEATED_Y;
      ch.position.y = THREE.MathUtils.lerp(ch.position.y, targetY, liftK);
      if (!this.settles.some((s) => s.object === ch)) {
        const targetSc = isSel ? 1.07 : 1.0;
        ch.scale.setScalar(THREE.MathUtils.lerp(ch.scale.x, targetSc, liftK));
      }
      const sh = ch.userData.shadowMesh as THREE.Mesh | undefined;
      if (sh) {
        const lift = Math.max(0, ch.position.y - MARBLE_SEATED_Y);
        const s = THREE.MathUtils.clamp(1 - lift * 0.52, 0.56, 1);
        sh.scale.set(s, s, 1);
      }
    }
    if (this.rippleTimer > 0) {
      this.rippleTimer = Math.max(0, this.rippleTimer - dt);
      const p = 1 - this.rippleTimer / 0.28;
      this.rippleMesh.scale.setScalar(0.6 + p * 1.35);
      this.rippleMat.opacity = (1 - p) * 0.85;
      if (this.rippleTimer === 0) this.rippleMesh.visible = false;
    }
    const activeCorner = this.state.activeCorners[this.state.turnIdx];
    for (const [stoolCorner, comp] of this.companionsByStool.entries()) {
      const idxInGame = this.state.activeCorners.indexOf(stoolCorner);
      const isActiveInMode = idxInGame >= 0 && !this.isTurnIdxHuman(idxInGame);
      comp.update(dt, elapsed, isActiveInMode && activeCorner === stoolCorner && this.state.winnerCorner === null, isActiveInMode);
    }
  }

  private buildSettlement(): TabletopSettlementSummary | null {
    if (this.state.winnerCorner === null) return null;
    const myCorner = this.myCorner >= 0 ? this.myCorner : 0;
    const outcome: 'win' | 'lose' = this.state.winnerCorner === myCorner ? 'win' : 'lose';
    const progress = getCheckersGoalProgress(this.state);
    const myGoal = progress.find((p) => p.corner === myCorner)?.inGoal ?? 0;
    const winnerMeta = CHECKERS_CORNER_META[this.state.winnerCorner];
    const totalSteps = Math.max(this.state.history.length, this.syncedMoveCount);

    const badges: string[] = [`⭐ ${this.playerCount}人六芒星阵`];
    if (this.maxHopChain >= 3) badges.push(`🚀 最高 ${this.maxHopChain} 连跳`);
    if (outcome === 'win') badges.push(`🏆 ${winnerMeta.name}全员归营`);

    return {
      matchKey: `checkers_${this.matchSeq}_${totalSteps}_${this.state.winnerCorner}`,
      outcome,
      stamp: outcome === 'win' ? (this.maxHopChain >= 4 ? '飞星' : '凯旋') : '惜败',
      title: `🏆 ${winnerMeta.name} 率先全员抵达对岸！`,
      subtitle: `${this.playerCount}人局 · 共行 ${totalSteps} 步 · 耗时 ${formatMatchDuration(this.startedAt, this.endedAt ?? undefined)}`,
      scoreDelta: outcome === 'win' ? 28 + Math.min(12, this.maxHopChain * 2) : -10,
      badges,
      stats: [
        { label: '我的归营', value: `${myGoal} / 10`, highlight: outcome === 'win' },
        { label: '最高连跳', value: `${this.maxHopChain} 连跳`, highlight: this.maxHopChain >= 3 },
        { label: '总步数', value: `${totalSteps} 步` },
        { label: '对局用时', value: formatMatchDuration(this.startedAt, this.endedAt ?? undefined) },
      ],
    };
  }

  public getHudData(): Partial<TabletopHudSnapshot> {
    const activeCorner = this.state.activeCorners[this.state.turnIdx];
    const meta = CHECKERS_CORNER_META[activeCorner];
    const hasSeat = this.myCorner >= 0;
    const myMeta = hasSeat ? CHECKERS_CORNER_META[this.myCorner] : null;
    const isMyTurn = hasSeat && this.state.winnerCorner === null && !this.aiThinking && activeCorner === this.myCorner;
    const progress = getCheckersGoalProgress(this.state).map((p) => {
      const cm = CHECKERS_CORNER_META[p.corner];
      return { corner: p.corner, name: cm.name, color: cm.color, inGoal: p.inGoal };
    });
    return {
      turnText:
        this.state.winnerCorner !== null
          ? `🏆 ${CHECKERS_CORNER_META[this.state.winnerCorner].name} 全员抵达对岸获胜！`
          : isMyTurn && myMeta
            ? `${myMeta.name} 你的回合 · 磁吸点选 3D 玻璃珠跳向对岸`
            : !hasSeat
              ? `👀 观战中 · ${meta.name} 回合`
              : `🤖 ${meta.name} 茶友连跳思考中…`,
      turnTone: this.state.winnerCorner !== null ? 'win' : isMyTurn ? 'normal' : 'thinking',
      ruleHint: '绿环单步 · 金星环多连跳！点目标孔预览金色抛物线并确认连跳',
      canUndo: !this.mp?.enabled && this.state.history.length > 0 && activeCorner === 0,
      canHint: isMyTurn,
      checkersPlayerCount: this.playerCount,
      confirmLabel: this.pendingTargetId !== null ? '⚡ 确认连跳' : null,
      settlement: this.buildSettlement(),
      checkers: {
        progress,
        aiFast: this.aiFast,
      },
    };
  }

  public performAction(action: string, payload?: unknown): void {
    if (action === 'toggleAiFast') {
      this.aiFast = !this.aiFast;
      this.callbacks.onHudChange();
      return;
    }
    if (action === 'confirm' && this.pendingTargetId !== null) {
      this.commitMove(this.pendingTargetId);
      return;
    }
    if (action === 'hint') {
      const myCorner = this.myCorner;
      const activeCorner = this.state.activeCorners[this.state.turnIdx];
      if (myCorner < 0 || activeCorner !== myCorner || this.state.winnerCorner !== null || this.aiThinking) return;
      const mv = pickCheckersAiMove(this.state);
      if (!mv) return;
      this.selectedId = mv.fromId;
      this.pendingTargetId = mv.toId;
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
      this.selectedId = null;
      this.pendingTargetId = null;
      this.endedAt = null;
      this.state = undoCheckersMove(this.state, this.playerCount);
      this.rebuildMarbles();
      this.callbacks.onHudChange();
    } else if (action === 'setPlayers') {
      const cnt = payload as 2 | 3 | 6;
      if (cnt === 2 || cnt === 3 || cnt === 6) {
        this.clearAiTimer();
        this.playerCount = cnt;
        this.selectedId = null;
        this.pendingTargetId = null;
        this.matchSeq++;
        this.syncedMoveCount = 0;
        this.startedAt = Date.now();
        this.endedAt = null;
        this.maxHopChain = 1;
        this.state = createCheckersState(cnt);
        this.rebuildMarbles();
        this.pushMultiplayerIfHost();
        this.stepAiTurn();
        this.callbacks.onHudChange();
      }
    } else if (action === 'restart') {
      this.clearAiTimer();
      this.selectedId = null;
      this.pendingTargetId = null;
      this.matchSeq++;
      this.syncedMoveCount = 0;
      this.startedAt = Date.now();
      this.endedAt = null;
      this.maxHopChain = 1;
      this.state = createCheckersState(this.playerCount);
      this.rebuildMarbles();
      this.pushMultiplayerIfHost();
      this.stepAiTurn();
      this.callbacks.onHudChange();
    }
  }

  public setMultiplayerContext(ctx: TabletopMultiplayerContext | null): void {
    this.clearAiTimer();
    this.mp = ctx;
    if (!ctx?.enabled || ctx.isHost) {
      this.stepAiTurn();
    }
  }

  public exportState(): unknown {
    return {
      kind: 'checkers',
      playerCount: this.playerCount,
      activeCorners: this.state.activeCorners,
      turnIdx: this.state.turnIdx,
      occupants: this.state.occupants,
      winnerCorner: this.state.winnerCorner,
      lastMove: this.state.lastMove,
      _syncMeta: {
        matchSeq: this.matchSeq,
        moveCount: Math.max(this.state.history.length, this.syncedMoveCount),
        startedAt: this.startedAt,
        endedAt: this.endedAt,
        maxHopChain: this.maxHopChain,
      },
    };
  }

  public importState(snapshot: unknown): void {
    this.clearAiTimer();
    if (!snapshot || typeof snapshot !== 'object') return;
    const s = snapshot as (Partial<CheckersState> & {
      kind?: string;
      playerCount?: 2 | 3 | 6;
      _syncMeta?: {
        matchSeq?: number;
        moveCount?: number;
        startedAt?: number;
        endedAt?: number | null;
        maxHopChain?: number;
      };
    });
    if (s.kind && s.kind !== 'checkers') return;
    if (!Array.isArray(s.occupants)) return;
    this.selectedId = null;
    this.pendingTargetId = null;
    if (s.playerCount === 2 || s.playerCount === 3 || s.playerCount === 6) {
      this.playerCount = s.playerCount;
    }
    const prevWinner = this.state.winnerCorner;
    this.state = {
      playerCount: this.playerCount,
      activeCorners: s.activeCorners ?? [0, 3],
      turnIdx: s.turnIdx ?? 0,
      occupants: s.occupants,
      winnerCorner: s.winnerCorner ?? null,
      lastMove: s.lastMove ?? null,
      history: [],
    };
    if (s._syncMeta) {
      if (typeof s._syncMeta.matchSeq === 'number') this.matchSeq = s._syncMeta.matchSeq;
      if (typeof s._syncMeta.moveCount === 'number') this.syncedMoveCount = s._syncMeta.moveCount;
      if (typeof s._syncMeta.startedAt === 'number') this.startedAt = s._syncMeta.startedAt;
      if (typeof s._syncMeta.maxHopChain === 'number') this.maxHopChain = s._syncMeta.maxHopChain;
      this.endedAt = s._syncMeta.endedAt ?? (this.state.winnerCorner !== null ? (this.endedAt ?? Date.now()) : null);
    } else if (prevWinner === null && this.state.winnerCorner !== null) {
      this.endedAt = Date.now();
    } else if (this.state.winnerCorner === null) {
      this.endedAt = null;
    }
    if (prevWinner === null && this.state.winnerCorner !== null) {
      this.callbacks.onPlaySfx?.(this.state.winnerCorner === this.myCorner ? 'win' : 'lose');
    }
    this.rebuildMarbles(this.state.lastMove ?? undefined);
  }

  public applyRemoteMove(fromSeat: number, move: unknown): void {
    if (!this.mp?.enabled || !this.mp.isHost) return;
    if (!move || typeof move !== 'object') return;
    const m = move as { action?: string; fromId?: unknown; toId?: unknown };
    if (m.action === 'restart') {
      if (this.state.winnerCorner !== null) this.performAction('restart');
      return;
    }
    if (fromSeat !== this.state.turnIdx) return;
    if (typeof m.fromId === 'number' && Number.isInteger(m.fromId) && typeof m.toId === 'number' && Number.isInteger(m.toId)) {
      const legal = getCheckersLegalMoves(this.state, m.fromId).find((x) => x.toId === m.toId);
      if (!legal) return;
      const next = applyCheckersMove(this.state, m.fromId, m.toId);
      if (next) {
        this.state = next;
        this.rebuildMarbles(legal);
        if (next.winnerCorner !== null) {
          this.endedAt = Date.now();
          this.callbacks.onPlaySfx?.(next.winnerCorner === this.myCorner ? 'win' : 'lose');
        }
        this.pushMultiplayerIfHost();
        if (next.winnerCorner === null) this.stepAiTurn();
        this.callbacks.onHudChange();
      }
    }
  }

  public dispose(): void {
    this.clearAiTimer();
    this.pathTrail.dispose();
    for (const c of this.companionsByStool.values()) {
      c.dispose();
    }
    this.rippleMat.dispose();
    disposeObject3D(this.root);
  }
}
