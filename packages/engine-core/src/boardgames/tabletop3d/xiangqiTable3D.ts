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
  createSeatedGuofengCompanion,
  getStoolLocalXZ,
  keepAliveGeo,
  keepAliveMat,
  stepPieceTweens,
  type PieceHopTween,
  type SeatedCompanionHandle,
} from './boardHelpers';
import {
  getXiangqiBoardTexture,
  getXiangqiCheckSealTexture,
  getXiangqiPieceTexture,
} from './tileTextures';
import type {
  ITabletop3DGame,
  TabletopCallbacks,
  TabletopHudSnapshot,
  TabletopMultiplayerContext,
} from './types';

const BOARD_W = 2.84;
const BOARD_H = 3.16;
const PAD_X = BOARD_W / 10;
const PAD_Z = BOARD_H / 11;
const CELL_X = (BOARD_W - PAD_X * 2) / 8;
const CELL_Z = (BOARD_H - PAD_Z * 2) / 9;

const PIECE_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.118, 0.126, 0.072, 24));
const MINI_PIECE_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.075, 0.08, 0.042, 18));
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
  private mp: TabletopMultiplayerContext | null = null;
  private selected: [number, number] | null = null;
  private legalMoves: XiangqiMove[] = [];
  private capturedPieces: XiangqiPiece[] = [];
  private aiThinking = false;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: TabletopCallbacks;

  private boardSlab: THREE.Mesh;
  private pieceGroup = new THREE.Group();
  private capturedGroup = new THREE.Group();
  private markerGroup = new THREE.Group();
  private selectRing: THREE.Mesh;
  private lastFromRing: THREE.Mesh;
  private lastToRing: THREE.Mesh;
  private checkSealSprite: THREE.Sprite;
  private tweens: PieceHopTween[] = [];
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
      roughness: 0.44,
      metalness: 0.06,
    });
    const slabGeo = new THREE.BoxGeometry(BOARD_W, 0.06, BOARD_H);
    this.boardSlab = new THREE.Mesh(slabGeo, [frameMat, frameMat, topMat, frameMat, frameMat, frameMat]);
    this.boardSlab.position.y = 0.055;
    this.boardSlab.userData.isBoardSurface = true;
    this.root.add(this.boardSlab);

    // 桌侧左右雕花收子圆木盒（收纳被吃的 3D 木棋子）
    const bowlFeltMat = new THREE.MeshStandardMaterial({ color: 0x450a0a, roughness: 0.7 });
    for (const [bx, bz] of [[-1.84, -0.68], [1.84, 0.68]]) {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.25, 0.09, 20), frameMat);
      bowl.position.set(bx, 0.045, bz);
      const felt = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.24, 0.02, 20), bowlFeltMat);
      felt.position.set(bx, 0.085, bz);
      this.root.add(bowl, felt);
    }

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
      this.checkSealSprite,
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
    const label = XIANGQI_LABELS[piece.side][piece.type];
    const tex = getXiangqiPieceTexture(piece.side, label);
    const topMat = new THREE.MeshStandardMaterial({
      ...(tex ? { map: tex } : { color: piece.side === 'red' ? 0xdc2626 : 0x111827 }),
      roughness: 0.34,
      metalness: 0.08,
    });
    const mesh = new THREE.Mesh(mini ? MINI_PIECE_GEO : PIECE_GEO, [WOOD_EDGE_MAT, topMat, WOOD_EDGE_MAT]);
    if (!mini) {
      const [x, z] = gridToLocal(r, c);
      mesh.position.set(x, 0.122, z);
      mesh.userData.cell = [r, c];
    }
    mesh.rotation.y = Math.PI / 2;
    return mesh;
  }

  private rebuildPieces(animateMove?: XiangqiMove) {
    this.tweens.length = 0;
    while (this.pieceGroup.children.length > 0) {
      const ch = this.pieceGroup.children[0];
      this.pieceGroup.remove(ch);
      disposeObject3D(ch);
    }
    while (this.capturedGroup.children.length > 0) {
      const ch = this.capturedGroup.children[0];
      this.capturedGroup.remove(ch);
      disposeObject3D(ch);
    }

    let checkedKingPos: [number, number] | null = null;
    for (let r = 0; r < XIANGQI_ROWS; r++) {
      for (let c = 0; c < XIANGQI_COLS; c++) {
        const p = this.state.board[r][c];
        if (!p) continue;
        const mesh = this.createPieceMesh(p, r, c);
        // 若联机对家坐在北席（执黑），棋子字面旋转朝向北席便于阅读
        if (this.mySide === 'black') {
          mesh.rotation.y = -Math.PI / 2;
        }
        this.pieceGroup.add(mesh);

        if (this.state.inCheck && p.type === 'K' && p.side === this.state.turn) {
          checkedKingPos = gridToLocal(r, c);
        }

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

    // 渲染两侧木盒中的被吃棋子堆叠
    let redCapIdx = 0;
    let blkCapIdx = 0;
    for (const cp of this.capturedPieces) {
      const m = this.createPieceMesh(cp, 0, 0, true);
      const isRed = cp.side === 'red';
      const idx = isRed ? redCapIdx++ : blkCapIdx++;
      const bx = isRed ? -1.84 : 1.84;
      const bz = isRed ? -0.68 : 0.68;
      const ringR = (idx % 5) * 0.032;
      const ang = idx * 2.1;
      m.position.set(bx + Math.cos(ang) * ringR, 0.115 + Math.floor(idx / 4) * 0.038, bz + Math.sin(ang) * ringR);
      this.capturedGroup.add(m);
    }

    if (checkedKingPos && !this.state.winner) {
      this.checkSealSprite.position.set(checkedKingPos[0], 0.46, checkedKingPos[1]);
      this.checkSealSprite.visible = true;
    } else {
      this.checkSealSprite.visible = false;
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

  private pushMultiplayerIfHost() {
    if (this.mp?.enabled && this.mp.isHost) {
      this.mp.onPushState?.(this.exportState());
    }
  }

  private scheduleAiIfNeeded() {
    if (this.state.winner || this.state.turn !== 'black') return;
    if (this.mp?.enabled && !this.mp.isHost) return;
    if (this.isBlackHuman()) return;

    this.aiThinking = true;
    this.callbacks.onHudChange();
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      const mv = pickXiangqiAiMove(this.state);
      if (mv) {
        const next = applyXiangqiMove(this.state, mv.fromR, mv.fromC, mv.toR, mv.toC);
        if (next) {
          if (mv.captured) this.capturedPieces.push(mv.captured);
          this.state = next;
          this.rebuildPieces(mv);
          if (next.winner) {
            this.companion.cheer();
            this.callbacks.onBanter(`♟️ ${next.winReason}`);
          } else if (next.inCheck) {
            this.companion.say('看招 · 将军！');
            this.callbacks.onBanter('⚔️ 黑方将军！');
          }
          this.pushMultiplayerIfHost();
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
          this.rebuildPieces(mv);
          if (next.winner) this.callbacks.onBanter(`♟️ ${next.winReason}`);
          else if (next.inCheck) this.callbacks.onBanter('⚔️ 将军！');
          this.pushMultiplayerIfHost();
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
    if (this.checkSealSprite.visible) {
      const pulse = 0.44 + Math.sin(elapsed * 6.5) * 0.06;
      this.checkSealSprite.scale.set(pulse, pulse, 1);
      this.checkSealSprite.position.y = 0.46 + Math.sin(elapsed * 4.5) * 0.04;
    }
    const showAi = !this.isBlackHuman();
    this.companion.update(dt, elapsed, showAi && (this.aiThinking || this.state.turn === 'black'), showAi);
  }

  public getHudData(): Partial<TabletopHudSnapshot> {
    return {
      turnText: this.state.winner
        ? `🏆 ${this.state.winReason}`
        : this.aiThinking
          ? '🤖 黑方茶友沉思落子中…'
          : this.state.inCheck
            ? `⚔️ 将军！轮到${this.state.turn === 'red' ? '红方' : '黑方'}应将`
            : this.state.turn === 'red'
              ? '🔴 红方回合 · 直点 3D 棋子行棋'
              : '⚫ 黑方回合',
      turnTone: this.state.winner ? 'win' : this.state.inCheck ? 'danger' : this.aiThinking ? 'thinking' : 'normal',
      ruleHint: '楚河汉界 · 马走日象飞田 · 炮隔山打子 · 拖拽空白可环视大明湖',
      canUndo: !this.mp?.enabled && this.state.history.length > 0,
      vsAi: this.vsAi,
    };
  }

  public performAction(action: string): void {
    if (this.mp?.enabled && !this.mp.isHost) {
      if (action === 'restart') this.mp.onSendAction?.({ action: 'restart' });
      return;
    }
    if (action === 'undo' && !this.mp?.enabled) {
      this.clearAiTimer();
      this.selected = null;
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
      this.capturedPieces = [];
      this.state = createXiangqiState();
      this.rebuildPieces();
      this.pushMultiplayerIfHost();
      this.callbacks.onHudChange();
    } else if (action === 'toggleAi' && !this.mp?.enabled) {
      this.vsAi = !this.vsAi;
      this.performAction('restart');
    }
  }

  public setMultiplayerContext(ctx: TabletopMultiplayerContext): void {
    this.mp = ctx;
    this.rebuildPieces();
    if (ctx.enabled && ctx.isHost) {
      this.scheduleAiIfNeeded();
    }
  }

  public exportState(): unknown {
    return {
      board: this.state.board,
      turn: this.state.turn,
      inCheck: this.state.inCheck,
      winner: this.state.winner,
      winReason: this.state.winReason,
      lastMove: this.state.lastMove,
      capturedPieces: this.capturedPieces,
    };
  }

  public importState(snapshot: unknown): void {
    const s = snapshot as (Partial<XiangqiState> & { capturedPieces?: XiangqiPiece[] }) | null;
    if (!s || !Array.isArray(s.board)) return;
    this.selected = null;
    this.capturedPieces = Array.isArray(s.capturedPieces) ? s.capturedPieces : [];
    this.state = {
      board: s.board,
      turn: s.turn ?? 'red',
      inCheck: !!s.inCheck,
      winner: s.winner ?? null,
      winReason: s.winReason ?? '',
      lastMove: s.lastMove ?? null,
      history: [],
    };
    this.rebuildPieces(this.state.lastMove ?? undefined);
  }

  public applyRemoteMove(fromSeat: number, move: unknown): void {
    if (!this.mp?.enabled || !this.mp.isHost) return;
    const m = move as { action?: string; fromR?: number; fromC?: number; toR?: number; toC?: number };
    if (m?.action === 'restart') {
      this.performAction('restart');
      return;
    }
    const expectedSide = fromSeat === 0 ? 'red' : 'black';
    if (this.state.turn !== expectedSide) return;
    if (typeof m.fromR === 'number' && typeof m.fromC === 'number' && typeof m.toR === 'number' && typeof m.toC === 'number') {
      const legal = getXiangqiLegalMoves(this.state, m.fromR, m.fromC).find((x) => x.toR === m.toR && x.toC === m.toC);
      if (!legal) return;
      const next = applyXiangqiMove(this.state, m.fromR, m.fromC, m.toR, m.toC);
      if (next) {
        if (legal.captured) this.capturedPieces.push(legal.captured);
        this.state = next;
        this.rebuildPieces(legal);
        this.pushMultiplayerIfHost();
        if (!next.winner) this.scheduleAiIfNeeded();
        this.callbacks.onHudChange();
      }
    }
  }

  public dispose(): void {
    this.clearAiTimer();
    this.companion.dispose();
    this.checkSealSprite.material.dispose();
    disposeObject3D(this.root);
  }
}
