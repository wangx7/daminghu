import * as THREE from 'three';
import {
  CHECKERS_CORNER_META,
  CHECKERS_HOLES,
  applyCheckersMove,
  createCheckersState,
  getCheckersLegalMoves,
  pickCheckersAiMove,
  undoCheckersMove,
  type CheckersMove,
  type CheckersState,
} from '../engines/checkersEngine';
import { disposeObject3D } from '../../threeDispose';
import {
  createSeatedGuofengCompanion,
  getStoolLocalXZ,
  keepAliveGeo,
  keepAliveMat,
  stepPieceTweens,
  type PieceHopTween,
  type SeatedCompanionHandle,
} from './boardHelpers';
import type {
  ITabletop3DGame,
  TabletopCallbacks,
  TabletopHudSnapshot,
  TabletopMultiplayerContext,
} from './types';

const HEX_SCALE = 0.195;
const MARBLE_SEATED_Y = 0.114; // 半嵌于星孔凹槽内的真实玻璃弹珠高度

const HOLE_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.068, 0.052, 0.022, 16));
const HIT_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.095, 0.095, 0.08, 12));
const MARBLE_GEO = keepAliveGeo(new THREE.SphereGeometry(0.068, 20, 14));
const HALO_GEO = keepAliveGeo(new THREE.RingGeometry(0.068, 0.098, 20).rotateX(-Math.PI / 2));
const ARC_DOT_GEO = keepAliveGeo(new THREE.SphereGeometry(0.024, 10, 8));
const RIPPLE_GEO = keepAliveGeo(new THREE.RingGeometry(0.055, 0.09, 20).rotateX(-Math.PI / 2));

const INVIS_HIT_MAT = keepAliveMat(new THREE.MeshBasicMaterial({ visible: false }));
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
const PENDING_HALO_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
);
const SELECT_HALO_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, side: THREE.DoubleSide }),
);
const ARC_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
);

const MARBLE_MATS = CHECKERS_CORNER_META.map((m) =>
  keepAliveMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(m.color),
      emissive: new THREE.Color(m.color),
      emissiveIntensity: 0.16,
      roughness: 0.09,
      metalness: 0.25,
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
  private state: CheckersState = createCheckersState(2);
  private mp: TabletopMultiplayerContext | null = null;
  private selectedId: number | null = null;
  private pendingTargetId: number | null = null;
  private legalMap = new Map<number, CheckersMove>();
  private aiThinking = false;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: TabletopCallbacks;

  private hitMeshes: THREE.Object3D[] = [];
  private marbleGroup = new THREE.Group();
  private markerGroup = new THREE.Group();
  private arcGroup = new THREE.Group();
  private selectHalo: THREE.Mesh;
  private rippleMesh: THREE.Mesh;
  private rippleMat: THREE.MeshBasicMaterial;
  private rippleTimer = 0;
  private tweens: PieceHopTween[] = [];
  /** 外圈 1..5 号圆凳对应的 5 位四季国风茶友（按 2/3/6 人局自动上座对应方位！） */
  private companionsByStool = new Map<number, SeatedCompanionHandle>();

  constructor(callbacks: TabletopCallbacks) {
    this.callbacks = callbacks;
    this.root.name = 'table3d_checkers';

    const discMat = new THREE.MeshStandardMaterial({ color: 0x192338, roughness: 0.36, metalness: 0.22 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.28, metalness: 0.65 });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.66, 1.72, 0.08, 36), discMat);
    disc.position.y = 0.03;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.68, 0.04, 8, 48).rotateX(Math.PI / 2), goldMat);
    rim.position.y = 0.07;
    this.root.add(disc, rim);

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

    this.root.add(this.selectHalo, this.rippleMesh, this.markerGroup, this.arcGroup, this.marbleGroup);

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

  private rebuildMarbles(animateMove?: CheckersMove) {
    this.tweens.length = 0;
    while (this.marbleGroup.children.length > 0) {
      this.marbleGroup.remove(this.marbleGroup.children[0]);
    }

    for (let id = 0; id < CHECKERS_HOLES.length; id++) {
      const owner = this.state.occupants[id];
      if (owner === null) continue;
      const [x, z] = holeToLocal(id);
      const mesh = new THREE.Mesh(MARBLE_GEO, MARBLE_MATS[owner]);
      mesh.position.set(x, MARBLE_SEATED_Y, z);
      mesh.userData.holeId = id;
      this.marbleGroup.add(mesh);

      if (animateMove && animateMove.toId === id && animateMove.path.length >= 2) {
        const pathIds = animateMove.path;
        const waypoints = pathIds.map((pid) => {
          const [px, pz] = holeToLocal(pid);
          return new THREE.Vector3(px, MARBLE_SEATED_Y, pz);
        });
        mesh.position.copy(waypoints[0]);
        const hops = Math.max(1, waypoints.length - 1);
        this.tweens.push({
          object: mesh,
          waypoints,
          duration: Math.min(1.05, 0.24 * hops),
          arcHeight: 0.24,
          elapsed: 0,
          onStep: (segIdx) => {
            const targetHole = pathIds[Math.min(pathIds.length - 1, segIdx + 1)];
            this.triggerRippleAtHole(targetHole);
          },
        });
      }
    }

    this.refreshSelectionVisuals();
  }

  private rebuildArc(path: number[] | null) {
    while (this.arcGroup.children.length > 0) {
      this.arcGroup.remove(this.arcGroup.children[0]);
    }
    if (!path || path.length < 2) return;
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, az] = holeToLocal(path[i]);
      const [bx, bz] = holeToLocal(path[i + 1]);
      for (let s = 1; s <= 5; s++) {
        const t = s / 6;
        const dot = new THREE.Mesh(ARC_DOT_GEO, ARC_MAT);
        dot.position.set(
          ax + (bx - ax) * t,
          0.13 + Math.sin(t * Math.PI) * 0.24,
          az + (bz - az) * t,
        );
        this.arcGroup.add(dot);
      }
    }
  }

  private refreshSelectionVisuals() {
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
        const halo = new THREE.Mesh(HALO_GEO, isPending ? PENDING_HALO_MAT : LEGAL_HALO_MAT);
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
    this.rebuildArc(activeArcMove ? activeArcMove.path : null);

    for (const ch of this.marbleGroup.children) {
      const id = ch.userData.holeId as number;
      const isSel = this.selectedId === id;
      if (!this.tweens.some((tw) => tw.object === ch)) {
        ch.position.y = isSel ? 0.2 : MARBLE_SEATED_Y;
      }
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

  private stepAiTurn() {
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
      const mv = pickCheckersAiMove(this.state);
      if (mv) {
        const next = applyCheckersMove(this.state, mv.fromId, mv.toId);
        if (next) {
          this.state = next;
          this.rebuildMarbles(mv);
          const comp = this.companionsByStool.get(activeCorner);
          if (mv.path.length >= 4) {
            comp?.cheer();
            comp?.say(`${mv.path.length - 1}连跳！`);
          }
          if (next.winnerCorner !== null) {
            comp?.cheer();
            this.callbacks.onBanter(`🏆 ${CHECKERS_CORNER_META[next.winnerCorner].name} 赢得中国跳棋！`);
          }
          this.pushMultiplayerIfHost();
        }
      }
      this.stepAiTurn();
    }, 420);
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
    this.state = next;
    this.rebuildMarbles(mv);
    if (mv && mv.path.length >= 4) this.callbacks.onBanter(`⭐ ${mv.path.length - 1} 连跳太丝滑啦！`);
    this.pushMultiplayerIfHost();
    if (next.winnerCorner !== null) {
      this.callbacks.onBanter(`🏆 ${CHECKERS_CORNER_META[next.winnerCorner].name} 赢得中国跳棋！`);
    } else {
      this.stepAiTurn();
    }
    this.callbacks.onHudChange();
  }

  public getInteractiveObjects(): THREE.Object3D[] {
    return [...this.marbleGroup.children, ...this.hitMeshes];
  }

  public handleRaycastHit(hitObject: THREE.Object3D): void {
    const myCorner = this.myCorner;
    const activeCorner = this.state.activeCorners[this.state.turnIdx];
    if (myCorner < 0 || activeCorner !== myCorner || this.state.winnerCorner !== null || this.aiThinking) return;

    const id = hitObject.userData.holeId as number | undefined;
    if (id === undefined) return;

    if (this.state.occupants[id] === myCorner) {
      this.selectedId = id;
      this.pendingTargetId = null;
      this.refreshSelectionVisuals();
      this.callbacks.onHudChange();
      return;
    }

    if (this.selectedId !== null && this.legalMap.has(id)) {
      if (this.pendingTargetId === id) {
        this.commitMove(id);
      } else {
        this.pendingTargetId = id;
        this.refreshSelectionVisuals();
        this.callbacks.onHudChange();
      }
    }
  }

  public update(dt: number, elapsed: number): void {
    stepPieceTweens(this.tweens, dt);
    if (this.selectHalo.visible) {
      const s = 1 + Math.sin(elapsed * 5.0) * 0.1;
      this.selectHalo.scale.set(s, s, 1);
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

  public getHudData(): Partial<TabletopHudSnapshot> {
    const activeCorner = this.state.activeCorners[this.state.turnIdx];
    const meta = CHECKERS_CORNER_META[activeCorner];
    const myCorner = this.myCorner >= 0 ? this.myCorner : 0;
    const myMeta = CHECKERS_CORNER_META[myCorner];
    return {
      turnText:
        this.state.winnerCorner !== null
          ? `🏆 ${CHECKERS_CORNER_META[this.state.winnerCorner].name} 全员抵达对岸获胜！`
          : activeCorner === myCorner
            ? `${myMeta.name} 你的回合 · 点 3D 玻璃珠跳向对岸`
            : `🤖 ${meta.name} 茶友连跳思考中…`,
      turnTone: this.state.winnerCorner !== null ? 'win' : activeCorner === myCorner ? 'normal' : 'thinking',
      ruleHint: '点己方玻璃珠看绿光可达孔，点目标孔预览 3D 金色玻璃抛物线并确认连跳！',
      canUndo: !this.mp?.enabled && this.state.history.length > 0 && activeCorner === 0,
      checkersPlayerCount: this.playerCount,
      confirmLabel: this.pendingTargetId !== null ? '⚡ 确认连跳' : null,
    };
  }

  public performAction(action: string, payload?: unknown): void {
    if (action === 'confirm' && this.pendingTargetId !== null) {
      this.commitMove(this.pendingTargetId);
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
      this.state = createCheckersState(this.playerCount);
      this.rebuildMarbles();
      this.pushMultiplayerIfHost();
      this.stepAiTurn();
      this.callbacks.onHudChange();
    }
  }

  public setMultiplayerContext(ctx: TabletopMultiplayerContext): void {
    this.mp = ctx;
    if (ctx.enabled && ctx.isHost) {
      this.stepAiTurn();
    }
  }

  public exportState(): unknown {
    return {
      playerCount: this.playerCount,
      activeCorners: this.state.activeCorners,
      turnIdx: this.state.turnIdx,
      occupants: this.state.occupants,
      winnerCorner: this.state.winnerCorner,
      lastMove: this.state.lastMove,
    };
  }

  public importState(snapshot: unknown): void {
    const s = snapshot as (Partial<CheckersState> & { playerCount?: 2 | 3 | 6 }) | null;
    if (!s || !Array.isArray(s.occupants)) return;
    this.selectedId = null;
    this.pendingTargetId = null;
    if (s.playerCount === 2 || s.playerCount === 3 || s.playerCount === 6) {
      this.playerCount = s.playerCount;
    }
    this.state = {
      playerCount: this.playerCount,
      activeCorners: s.activeCorners ?? [0, 3],
      turnIdx: s.turnIdx ?? 0,
      occupants: s.occupants,
      winnerCorner: s.winnerCorner ?? null,
      lastMove: s.lastMove ?? null,
      history: [],
    };
    this.rebuildMarbles(this.state.lastMove ?? undefined);
  }

  public applyRemoteMove(fromSeat: number, move: unknown): void {
    if (!this.mp?.enabled || !this.mp.isHost) return;
    const m = move as { action?: string; fromId?: number; toId?: number };
    if (m?.action === 'restart') {
      this.performAction('restart');
      return;
    }
    if (fromSeat !== this.state.turnIdx) return;
    if (typeof m.fromId === 'number' && typeof m.toId === 'number') {
      const legal = getCheckersLegalMoves(this.state, m.fromId).find((x) => x.toId === m.toId);
      if (!legal) return;
      const next = applyCheckersMove(this.state, m.fromId, m.toId);
      if (next) {
        this.state = next;
        this.rebuildMarbles(legal);
        this.pushMultiplayerIfHost();
        if (next.winnerCorner === null) this.stepAiTurn();
        this.callbacks.onHudChange();
      }
    }
  }

  public dispose(): void {
    this.clearAiTimer();
    for (const c of this.companionsByStool.values()) {
      c.dispose();
    }
    this.rippleMat.dispose();
    disposeObject3D(this.root);
  }
}
