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
  createSeatedAiCompanion,
  keepAliveGeo,
  keepAliveMat,
  stepPieceTweens,
  type PieceHopTween,
} from './boardHelpers';
import { getXiangqiBoardTexture, getXiangqiPieceTexture } from './tileTextures';
import type { ITabletop3DGame, TabletopCallbacks, TabletopHudSnapshot } from './types';

const BOARD_W = 2.84;
const BOARD_H = 3.16;
const PAD_X = BOARD_W / 10;
const PAD_Z = BOARD_H / 11;
const CELL_X = (BOARD_W - PAD_X * 2) / 8;
const CELL_Z = (BOARD_H - PAD_Z * 2) / 9;

const PIECE_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.118, 0.126, 0.072, 24));
const RING_GEO = keepAliveGeo(new THREE.RingGeometry(0.098, 0.145, 24).rotateX(-Math.PI / 2));
const PAD_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.095, 0.105, 0.018, 18));

const WOOD_EDGE_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0xb68649, roughness: 0.36, metalness: 0.12 }));
const GOLD_RING_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.94, side: THREE.DoubleSide }),
);
const LEGAL_PAD_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0x4ade80,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
);
const CAPTURE_PAD_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0xf87171,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
);

function gridToLocal(r: number, c: number): [number, number] {
  return [-BOARD_W / 2 + PAD_X + c * CELL_X, -BOARD_H / 2 + PAD_Z + r * CELL_Z];
}

function localToGrid(lx: number, lz: number): [number, number] | null {
  const c = Math.round((lx + BOARD_W / 2 - PAD_X) / CELL_X);
  const r = Math.round((lz + BOARD_H / 2 - PAD_Z) / CELL_Z);
  if (r < 0 || r >= XIANGQI_ROWS || c < 0 || c >= XIANGQI_COLS) return null;
  return [r, c];
}

export class XiangqiTable3D implements ITabletop3DGame {
  public readonly kind = 'xiangqi' as const;
  public readonly root = new THREE.Group();

  private state: XiangqiState = createXiangqiState();
  private vsAi = true;
  private selected: [number, number] | null = null;
  private legalMoves: XiangqiMove[] = [];
  private aiThinking = false;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: TabletopCallbacks;

  private boardSlab: THREE.Mesh;
  private pieceGroup = new THREE.Group();
  private markerGroup = new THREE.Group();
  private selectRing: THREE.Mesh;
  private lastFromRing: THREE.Mesh;
  private lastToRing: THREE.Mesh;
  private tweens: PieceHopTween[] = [];
  private companion: ReturnType<typeof createSeatedAiCompanion>;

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
      roughness: 0.44,
      metalness: 0.06,
    });
    const slabGeo = new THREE.BoxGeometry(BOARD_W, 0.06, BOARD_H);
    this.boardSlab = new THREE.Mesh(slabGeo, [frameMat, frameMat, topMat, frameMat, frameMat, frameMat]);
    this.boardSlab.position.y = 0.055;
    this.boardSlab.userData.isBoardSurface = true;
    this.root.add(this.boardSlab);

    this.selectRing = new THREE.Mesh(RING_GEO, GOLD_RING_MAT);
    this.selectRing.visible = false;
    const lastMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    this.lastFromRing = new THREE.Mesh(RING_GEO, lastMat);
    this.lastToRing = new THREE.Mesh(RING_GEO, lastMat);
    this.lastFromRing.visible = false;
    this.lastToRing.visible = false;
    this.root.add(this.selectRing, this.lastFromRing, this.lastToRing, this.markerGroup, this.pieceGroup);

    this.companion = createSeatedAiCompanion(0x1f2937, 0xd97706, 0, -2.55, true);
    this.root.add(this.companion.group);

    this.rebuildPieces();
  }

  private createPieceMesh(piece: XiangqiPiece, r: number, c: number): THREE.Mesh {
    const label = XIANGQI_LABELS[piece.side][piece.type];
    const tex = getXiangqiPieceTexture(piece.side, label);
    const topMat = new THREE.MeshStandardMaterial({
      ...(tex ? { map: tex } : { color: piece.side === 'red' ? 0xdc2626 : 0x111827 }),
      roughness: 0.34,
      metalness: 0.08,
    });
    const mesh = new THREE.Mesh(PIECE_GEO, [WOOD_EDGE_MAT, topMat, WOOD_EDGE_MAT]);
    const [x, z] = gridToLocal(r, c);
    mesh.position.set(x, 0.122, z);
    mesh.rotation.y = Math.PI / 2;
    mesh.userData.cell = [r, c];
    return mesh;
  }

  private rebuildPieces(animateMove?: XiangqiMove) {
    this.tweens.length = 0;
    while (this.pieceGroup.children.length > 0) {
      const ch = this.pieceGroup.children[0];
      this.pieceGroup.remove(ch);
      disposeObject3D(ch);
    }

    for (let r = 0; r < XIANGQI_ROWS; r++) {
      for (let c = 0; c < XIANGQI_COLS; c++) {
        const p = this.state.board[r][c];
        if (!p) continue;
        const mesh = this.createPieceMesh(p, r, c);
        this.pieceGroup.add(mesh);

        if (animateMove && animateMove.toR === r && animateMove.toC === c) {
          const [fx, fz] = gridToLocal(animateMove.fromR, animateMove.fromC);
          const [tx, tz] = gridToLocal(r, c);
          mesh.position.set(fx, 0.122, fz);
          this.tweens.push({
            object: mesh,
            waypoints: [new THREE.Vector3(fx, 0.122, fz), new THREE.Vector3(tx, 0.122, tz)],
            duration: 0.28,
            arcHeight: 0.24,
            elapsed: 0,
          });
        }
      }
    }

    if (this.state.lastMove) {
      const [fx, fz] = gridToLocal(this.state.lastMove.fromR, this.state.lastMove.fromC);
      const [tx, tz] = gridToLocal(this.state.lastMove.toR, this.state.lastMove.toC);
      this.lastFromRing.position.set(fx, 0.089, fz);
      this.lastToRing.position.set(tx, 0.089, tz);
      this.lastFromRing.visible = true;
      this.lastToRing.visible = true;
    } else {
      this.lastFromRing.visible = false;
      this.lastToRing.visible = false;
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
        const pad = new THREE.Mesh(PAD_GEO, mv.captured ? CAPTURE_PAD_MAT : LEGAL_PAD_MAT);
        pad.position.set(tx, 0.094, tz);
        pad.userData.cell = [mv.toR, mv.toC];
        this.markerGroup.add(pad);
      }
    } else {
      this.selectRing.visible = false;
      this.legalMoves = [];
    }

    for (const ch of this.pieceGroup.children) {
      const cell = ch.userData.cell as [number, number] | undefined;
      if (!cell) continue;
      const isSel = !!(this.selected && this.selected[0] === cell[0] && this.selected[1] === cell[1]);
      if (!this.tweens.some((tw) => tw.object === ch)) {
        ch.position.y = isSel ? 0.21 : 0.122;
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

  private scheduleAiIfNeeded() {
    if (!this.vsAi || this.state.winner || this.state.turn !== 'black') return;
    this.aiThinking = true;
    this.callbacks.onHudChange();
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      const mv = pickXiangqiAiMove(this.state);
      if (mv) {
        const next = applyXiangqiMove(this.state, mv.fromR, mv.fromC, mv.toR, mv.toC);
        if (next) {
          this.state = next;
          this.rebuildPieces(mv);
          if (next.winner) this.callbacks.onBanter(`♟️ ${next.winReason}`);
          else if (next.inCheck) this.callbacks.onBanter('⚔️ 黑方将军！');
        }
      }
      this.aiThinking = false;
      this.callbacks.onHudChange();
    }, 450);
  }

  public getInteractiveObjects(): THREE.Object3D[] {
    return [this.boardSlab, ...this.pieceGroup.children, ...this.markerGroup.children];
  }

  public handleRaycastHit(hitObject: THREE.Object3D, hitPointLocal?: THREE.Vector3): void {
    if (this.state.winner || this.aiThinking) return;
    if (this.vsAi && this.state.turn !== 'red') return;

    let cell = hitObject.userData.cell as [number, number] | undefined;
    if (!cell && hitObject.userData.isBoardSurface && hitPointLocal) {
      cell = localToGrid(hitPointLocal.x, hitPointLocal.z) ?? undefined;
    }
    if (!cell) return;
    const [r, c] = cell;

    if (this.selected) {
      const mv = this.legalMoves.find((m) => m.toR === r && m.toC === c);
      if (mv) {
        const next = applyXiangqiMove(this.state, mv.fromR, mv.fromC, mv.toR, mv.toC);
        this.selected = null;
        if (next) {
          this.state = next;
          this.rebuildPieces(mv);
          if (next.winner) this.callbacks.onBanter(`♟️ ${next.winReason}`);
          else if (next.inCheck) this.callbacks.onBanter('⚔️ 将军！');
          if (!next.winner) this.scheduleAiIfNeeded();
        }
        this.callbacks.onHudChange();
        return;
      }
    }

    const p = this.state.board[r][c];
    if (p && p.side === this.state.turn) {
      this.selected = [r, c];
    } else {
      this.selected = null;
    }
    this.refreshSelectionVisuals();
    this.callbacks.onHudChange();
  }

  public update(dt: number, elapsed: number): void {
    stepPieceTweens(this.tweens, dt);
    if (this.selectRing.visible) {
      const s = 1 + Math.sin(elapsed * 5.2) * 0.08;
      this.selectRing.scale.set(s, s, 1);
    }
    this.companion.group.visible = this.vsAi;
    this.companion.group.position.y = this.companion.baseY + Math.sin(elapsed * 1.9) * 0.03;
    this.companion.turnHalo.visible = this.vsAi && (this.aiThinking || this.state.turn === 'black');
  }

  public getHudData(): Partial<TabletopHudSnapshot> {
    return {
      turnText: this.state.winner
        ? `🏆 ${this.state.winReason}`
        : this.aiThinking
          ? '🤖 黑方茶友运筹中…'
          : this.state.inCheck
            ? `⚠️ 将军！请${this.state.turn === 'red' ? '红方' : '黑方'}应将`
            : this.state.turn === 'red'
              ? '🔴 红方执先行 · 直点 3D 棋子'
              : '⚫ 黑方回合',
      turnTone: this.state.winner ? 'win' : this.state.inCheck ? 'danger' : this.aiThinking ? 'thinking' : 'normal',
      ruleHint: '直接点击 3D 檀木棋子与绿光落点 · 完整蹩马腿/塞象眼/将帅照面',
      canUndo: this.state.history.length > 0,
      vsAi: this.vsAi,
      confirmLabel: null,
    };
  }

  public performAction(action: string): void {
    if (action === 'undo') {
      this.clearAiTimer();
      this.selected = null;
      this.state = undoXiangqiMove(this.state, this.vsAi ? 2 : 1);
      this.rebuildPieces();
      this.callbacks.onHudChange();
    } else if (action === 'restart') {
      this.clearAiTimer();
      this.selected = null;
      this.state = createXiangqiState();
      this.rebuildPieces();
      this.callbacks.onHudChange();
    } else if (action === 'toggleAi') {
      this.vsAi = !this.vsAi;
      this.performAction('restart');
    }
  }

  public dispose(): void {
    this.clearAiTimer();
    disposeObject3D(this.root);
  }
}
