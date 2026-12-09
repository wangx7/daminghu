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
  formatMatchDuration,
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

const PIECE_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.118, 0.128, 0.074, 28));
const MINI_PIECE_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.075, 0.082, 0.042, 20));
const PIECE_SHADOW_GEO = keepAliveGeo(new THREE.CircleGeometry(0.136, 20).rotateX(-Math.PI / 2));
const RING_GEO = keepAliveGeo(new THREE.RingGeometry(0.102, 0.148, 28).rotateX(-Math.PI / 2));
const PAD_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.058, 0.064, 0.02, 20));
const TRAIL_DOT_GEO = keepAliveGeo(new THREE.SphereGeometry(0.017, 10, 8));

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
const TRAIL_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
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

  private boardSlab: THREE.Mesh;
  private pieceGroup = new THREE.Group();
  private shadowGroup = new THREE.Group();
  private trailGroup = new THREE.Group();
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
      this.shadowGroup,
      this.trailGroup,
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
    while (this.shadowGroup.children.length > 0) {
      this.shadowGroup.remove(this.shadowGroup.children[0]);
    }
    while (this.trailGroup.children.length > 0) {
      this.trailGroup.remove(this.trailGroup.children[0]);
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

        const [sx, sz] = gridToLocal(r, c);
        const sh = new THREE.Mesh(PIECE_SHADOW_GEO, PIECE_SHADOW_MAT);
        sh.position.set(sx, 0.088, sz);
        this.shadowGroup.add(sh);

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

    // 渲染两侧木槽中的被吃棋子（双列整齐码放，左红右黑一目了然）
    let redCapIdx = 0;
    let blkCapIdx = 0;
    for (const cp of this.capturedPieces) {
      const m = this.createPieceMesh(cp, 0, 0, true);
      const isRed = cp.side === 'red';
      const idx = isRed ? redCapIdx++ : blkCapIdx++;
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = (isRed ? -1.78 : 1.78) + (col === 0 ? -0.085 : 0.085);
      const bz = -0.88 + Math.min(row, 7) * 0.24;
      const by = 0.098 + Math.floor(row / 8) * 0.044;
      m.position.set(bx, by, bz);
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
      // 淡金轨迹弧点：一眼看清马跳、炮飞、车冲的长距离落子来源
      const steps = 6;
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const dot = new THREE.Mesh(TRAIL_DOT_GEO, TRAIL_MAT);
        dot.position.set(fx + (tx - fx) * t, 0.11 + Math.sin(t * Math.PI) * 0.14, fz + (tz - fz) * t);
        this.trailGroup.add(dot);
      }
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
          this.rebuildPieces(mv);
          this.playMoveSfx(mv, next);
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
    }, 450);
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
          this.rebuildPieces(mv);
          this.playMoveSfx(mv, next);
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
    this.rebuildPieces();
    if (!ctx?.enabled || ctx.isHost) {
      this.scheduleAiIfNeeded();
    }
  }

  public exportState(): unknown {
    return {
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
    const s = snapshot as (Partial<XiangqiState> & {
      capturedPieces?: XiangqiPiece[];
      _syncMeta?: { matchSeq?: number; moveCount?: number; startedAt?: number; endedAt?: number | null };
    }) | null;
    if (!s || !Array.isArray(s.board)) return;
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
      this.playMoveSfx(this.state.lastMove, this.state);
    }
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
        this.playMoveSfx(legal, next);
        if (next.winner) this.endedAt = Date.now();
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
