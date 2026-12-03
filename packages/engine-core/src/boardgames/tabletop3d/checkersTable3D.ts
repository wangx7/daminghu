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
  createSeatedAiCompanion,
  keepAliveGeo,
  keepAliveMat,
  stepPieceTweens,
  type PieceHopTween,
} from './boardHelpers';
import type { ITabletop3DGame, TabletopCallbacks, TabletopHudSnapshot } from './types';

const HEX_SCALE = 0.195;

const HOLE_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.065, 0.068, 0.016, 16));
const HIT_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.095, 0.095, 0.08, 12));
const MARBLE_GEO = keepAliveGeo(new THREE.SphereGeometry(0.068, 20, 14));
const HALO_GEO = keepAliveGeo(new THREE.RingGeometry(0.068, 0.098, 20).rotateX(-Math.PI / 2));
const ARC_DOT_GEO = keepAliveGeo(new THREE.SphereGeometry(0.024, 10, 8));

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
      roughness: 0.12,
      metalness: 0.22,
    }),
  ),
);

const HOLE_CENTER_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 }));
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
  private tweens: PieceHopTween[] = [];
  private companion: ReturnType<typeof createSeatedAiCompanion>;

  constructor(callbacks: TabletopCallbacks) {
    this.callbacks = callbacks;
    this.root.name = 'table3d_checkers';

    // 深胡桃木星阵圆盘 + 鎏金星环边
    const discMat = new THREE.MeshStandardMaterial({ color: 0x192338, roughness: 0.36, metalness: 0.22 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.28, metalness: 0.65 });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.66, 1.72, 0.08, 36), discMat);
    disc.position.y = 0.03;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.68, 0.04, 8, 48).rotateX(Math.PI / 2), goldMat);
    rim.position.y = 0.07;
    this.root.add(disc, rim);

    // 121 孔真实 3D 凹槽与宽大隐形触控柱（手机一指好点！）
    for (const h of CHECKERS_HOLES) {
      const [x, z] = holeToLocal(h.id);
      const holeMesh = new THREE.Mesh(HOLE_GEO, h.corner >= 0 ? HOLE_CORNER_MATS[h.corner] : HOLE_CENTER_MAT);
      holeMesh.position.set(x, 0.072, z);
      this.root.add(holeMesh);

      const hit = new THREE.Mesh(HIT_GEO, INVIS_HIT_MAT);
      hit.position.set(x, 0.1, z);
      hit.userData.holeId = h.id;
      this.root.add(hit);
      this.hitMeshes.push(hit);
    }

    this.selectHalo = new THREE.Mesh(HALO_GEO, SELECT_HALO_MAT);
    this.selectHalo.visible = false;
    this.root.add(this.selectHalo, this.markerGroup, this.arcGroup, this.marbleGroup);

    this.companion = createSeatedAiCompanion(0x16a34a, 0x86efac, 0, -2.55, true);
    this.root.add(this.companion.group);

    this.rebuildMarbles();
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
      mesh.position.set(x, 0.128, z);
      mesh.userData.holeId = id;
      this.marbleGroup.add(mesh);

      if (animateMove && animateMove.toId === id && animateMove.path.length >= 2) {
        const waypoints = animateMove.path.map((pid) => {
          const [px, pz] = holeToLocal(pid);
          return new THREE.Vector3(px, 0.128, pz);
        });
        mesh.position.copy(waypoints[0]);
        const hops = Math.max(1, waypoints.length - 1);
        this.tweens.push({
          object: mesh,
          waypoints,
          duration: Math.min(0.95, 0.24 * hops),
          arcHeight: 0.24,
          elapsed: 0,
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
          0.14 + Math.sin(t * Math.PI) * 0.24,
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

    // 3D 金色连跳抛物线轨迹预览
    const activeArcMove =
      this.pendingTargetId !== null
        ? this.legalMap.get(this.pendingTargetId)
        : this.state.lastMove;
    this.rebuildArc(activeArcMove ? activeArcMove.path : null);

    for (const ch of this.marbleGroup.children) {
      const id = ch.userData.holeId as number;
      const isSel = this.selectedId === id;
      if (!this.tweens.some((tw) => tw.object === ch)) {
        ch.position.y = isSel ? 0.21 : 0.128;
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

  private stepAiTurn() {
    if (this.state.winnerCorner !== null || this.state.activeCorners[this.state.turnIdx] === 0) {
      this.aiThinking = false;
      this.callbacks.onHudChange();
      return;
    }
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
          if (next.winnerCorner !== null) {
            this.callbacks.onBanter(`🏆 ${CHECKERS_CORNER_META[next.winnerCorner].name} 赢得中国跳棋！`);
          }
        }
      }
      this.stepAiTurn();
    }, 420);
  }

  private commitMove(toId: number) {
    if (this.selectedId === null) return;
    const mv = this.legalMap.get(toId);
    const next = applyCheckersMove(this.state, this.selectedId, toId);
    this.selectedId = null;
    this.pendingTargetId = null;
    if (!next) return;
    this.state = next;
    this.rebuildMarbles(mv);
    if (mv && mv.path.length >= 4) this.callbacks.onBanter(`⭐ ${mv.path.length - 1} 连跳太丝滑啦！`);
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
    const isHuman = this.state.activeCorners[this.state.turnIdx] === 0 && this.state.winnerCorner === null;
    if (!isHuman || this.aiThinking) return;
    const id = hitObject.userData.holeId as number | undefined;
    if (id === undefined) return;

    if (this.state.occupants[id] === 0) {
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
      const s = 1 + Math.sin(elapsed * 5.4) * 0.09;
      this.selectHalo.scale.set(s, s, 1);
    }
    this.companion.group.position.y = this.companion.baseY + Math.sin(elapsed * 2.2) * 0.03;
    this.companion.turnHalo.visible = this.aiThinking;
  }

  public getHudData(): Partial<TabletopHudSnapshot> {
    const activeCorner = this.state.activeCorners[this.state.turnIdx];
    const hops = this.pendingTargetId !== null ? (this.legalMap.get(this.pendingTargetId)?.path.length ?? 2) - 1 : 0;
    return {
      turnText:
        this.state.winnerCorner !== null
          ? `🏆 ${CHECKERS_CORNER_META[this.state.winnerCorner].name} 获胜！`
          : this.aiThinking
            ? `🤖 ${CHECKERS_CORNER_META[activeCorner].name} AI 弹跳中…`
            : '🔴 你的回合 · 点 3D 红玻璃珠跳向对岸',
      turnTone: this.state.winnerCorner !== null ? 'win' : this.aiThinking ? 'thinking' : 'normal',
      ruleHint: '点红珠看全部绿光可达孔，点目标孔预览 3D 金色连跳抛物线再确认',
      canUndo: this.state.history.length > 0,
      checkersPlayerCount: this.playerCount,
      confirmLabel: this.pendingTargetId !== null ? `⭐ 确认跳跃（${hops} 步）` : null,
    };
  }

  public performAction(action: string, payload?: unknown): void {
    if (action === 'confirm' && this.pendingTargetId !== null) {
      this.commitMove(this.pendingTargetId);
    } else if (action === 'setMode' && (payload === 2 || payload === 3 || payload === 6)) {
      this.clearAiTimer();
      this.playerCount = payload;
      this.selectedId = null;
      this.pendingTargetId = null;
      this.state = createCheckersState(payload);
      this.rebuildMarbles();
      this.callbacks.onHudChange();
    } else if (action === 'undo') {
      this.clearAiTimer();
      this.selectedId = null;
      this.pendingTargetId = null;
      this.state = undoCheckersMove(this.state, this.playerCount);
      this.rebuildMarbles();
      this.callbacks.onHudChange();
    } else if (action === 'restart') {
      this.performAction('setMode', this.playerCount);
    }
  }

  public dispose(): void {
    this.clearAiTimer();
    disposeObject3D(this.root);
  }
}
