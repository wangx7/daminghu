import * as THREE from 'three';
import {
  JUNGLE_COLS,
  JUNGLE_NAMES,
  JUNGLE_ROWS,
  applyJungleMove,
  createJungleState,
  getJungleDenOwner,
  getJungleLegalMoves,
  getJungleTrapOwner,
  isJungleRiver,
  pickJungleAiMove,
  undoJungleMove,
  type JungleMove,
  type JunglePiece,
  type JungleState,
} from '../engines/jungleEngine';
import { disposeObject3D } from '../../threeDispose';
import {
  createSeatedAiCompanion,
  keepAliveGeo,
  keepAliveMat,
  stepPieceTweens,
  type PieceHopTween,
} from './boardHelpers';
import { getJunglePieceTexture } from './tileTextures';
import type { ITabletop3DGame, TabletopCallbacks, TabletopHudSnapshot } from './types';

const CELL = 0.355;
const BOARD_W = JUNGLE_COLS * CELL;
const BOARD_H = JUNGLE_ROWS * CELL;

const PIECE_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.145, 0.152, 0.085, 24));
const RING_GEO = keepAliveGeo(new THREE.RingGeometry(0.105, 0.155, 24).rotateX(-Math.PI / 2));
const PAD_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.125, 0.135, 0.02, 20));
const CELL_TILE_GEO = keepAliveGeo(new THREE.BoxGeometry(CELL - 0.025, 0.05, CELL - 0.025));

const RED_SIDE_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.35, metalness: 0.25 }));
const BLUE_SIDE_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.35, metalness: 0.25 }));
const GOLD_RING_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
);
const LEGAL_PAD_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0x4ade80,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
);
const JUMP_PAD_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
);

function cellToLocal(r: number, c: number): [number, number] {
  return [(c - (JUNGLE_COLS - 1) / 2) * CELL, (r - (JUNGLE_ROWS - 1) / 2) * CELL];
}

export class JungleTable3D implements ITabletop3DGame {
  public readonly kind = 'jungle' as const;
  public readonly root = new THREE.Group();

  private state: JungleState = createJungleState();
  private vsAi = true;
  private selected: [number, number] | null = null;
  private legalMoves: JungleMove[] = [];
  private aiThinking = false;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: TabletopCallbacks;

  private interactiveMeshes: THREE.Object3D[] = [];
  private pieceGroup = new THREE.Group();
  private markerGroup = new THREE.Group();
  private riverMat: THREE.MeshStandardMaterial;
  private selectRing: THREE.Mesh;
  private tweens: PieceHopTween[] = [];
  private companion: ReturnType<typeof createSeatedAiCompanion>;

  constructor(callbacks: TabletopCallbacks) {
    this.callbacks = callbacks;
    this.root.name = 'table3d_jungle';

    // 雕花红木棋盘底框
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2f1c11, roughness: 0.5, metalness: 0.15 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + 0.22, 0.08, BOARD_H + 0.22), frameMat);
    base.position.y = 0.02;
    this.root.add(base);

    const grassMatA = new THREE.MeshStandardMaterial({ color: 0x4d9b58, roughness: 0.72 });
    const grassMatB = new THREE.MeshStandardMaterial({ color: 0x5fb06a, roughness: 0.72 });
    this.riverMat = new THREE.MeshStandardMaterial({
      color: 0x1e90d6,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.28,
      roughness: 0.18,
      metalness: 0.3,
      transparent: true,
      opacity: 0.9,
    });
    const trapMat = new THREE.MeshStandardMaterial({ color: 0xd9a74a, roughness: 0.55 });
    const denRedMat = new THREE.MeshStandardMaterial({
      color: 0xc2410c,
      emissive: new THREE.Color(0x7c2d12),
      emissiveIntensity: 0.25,
      roughness: 0.4,
    });
    const denBlueMat = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      emissive: new THREE.Color(0x1e3a8a),
      emissiveIntensity: 0.25,
      roughness: 0.4,
    });

    for (let r = 0; r < JUNGLE_ROWS; r++) {
      for (let c = 0; c < JUNGLE_COLS; c++) {
        const [x, z] = cellToLocal(r, c);
        const river = isJungleRiver(r, c);
        const den = getJungleDenOwner(r, c);
        const trap = getJungleTrapOwner(r, c);

        const mat = river
          ? this.riverMat
          : den === 'red'
            ? denRedMat
            : den === 'blue'
              ? denBlueMat
              : trap
                ? trapMat
                : (r + c) % 2 === 0
                  ? grassMatA
                  : grassMatB;
        const tile = new THREE.Mesh(CELL_TILE_GEO, mat);
        tile.position.set(x, river ? 0.048 : den ? 0.075 : 0.062, z);
        tile.userData.cell = [r, c];
        this.root.add(tile);
        this.interactiveMeshes.push(tile);
      }
    }

    this.selectRing = new THREE.Mesh(RING_GEO, GOLD_RING_MAT);
    this.selectRing.visible = false;
    this.root.add(this.selectRing, this.markerGroup, this.pieceGroup);

    // 蓝方 AI 明湖茶友坐于正北对岸
    this.companion = createSeatedAiCompanion(0x1d4ed8, 0xfde68a, 0, -2.55, true);
    this.root.add(this.companion.group);

    this.rebuildPieces();
  }

  private createPieceMesh(piece: JunglePiece, r: number, c: number): THREE.Mesh {
    const info = JUNGLE_NAMES[piece.rank];
    const tex = getJunglePieceTexture(piece.side, info.icon, info.name, piece.rank);
    const sideMat = piece.side === 'red' ? RED_SIDE_MAT : BLUE_SIDE_MAT;
    const topMat = new THREE.MeshStandardMaterial({
      ...(tex ? { map: tex } : { color: piece.side === 'red' ? 0xef4444 : 0x3b82f6 }),
      roughness: 0.3,
      metalness: 0.12,
    });
    // CylinderGeometry 材质顺序：[侧面, 顶面, 底面]
    const mesh = new THREE.Mesh(PIECE_GEO, [sideMat, topMat, sideMat]);
    const [x, z] = cellToLocal(r, c);
    mesh.position.set(x, 0.132, z);
    // 旋转顶面文字朝向玩家（+Z 方向）
    mesh.rotation.y = Math.PI / 2;
    mesh.userData.cell = [r, c];
    return mesh;
  }

  private rebuildPieces(animateMove?: { fromR: number; fromC: number; toR: number; toC: number; isJump?: boolean }) {
    this.tweens.length = 0;
    while (this.pieceGroup.children.length > 0) {
      const ch = this.pieceGroup.children[0];
      this.pieceGroup.remove(ch);
      disposeObject3D(ch);
    }
    this.interactiveMeshes = this.interactiveMeshes.filter((m) => m.parent === this.root);

    for (let r = 0; r < JUNGLE_ROWS; r++) {
      for (let c = 0; c < JUNGLE_COLS; c++) {
        const p = this.state.board[r][c];
        if (!p) continue;
        const mesh = this.createPieceMesh(p, r, c);
        this.pieceGroup.add(mesh);
        this.interactiveMeshes.push(mesh);

        if (animateMove && animateMove.toR === r && animateMove.toC === c) {
          const [fx, fz] = cellToLocal(animateMove.fromR, animateMove.fromC);
          const [tx, tz] = cellToLocal(r, c);
          mesh.position.set(fx, 0.132, fz);
          this.tweens.push({
            object: mesh,
            waypoints: [new THREE.Vector3(fx, 0.132, fz), new THREE.Vector3(tx, 0.132, tz)],
            duration: animateMove.isJump ? 0.44 : 0.24,
            arcHeight: animateMove.isJump ? 0.56 : 0.18,
            elapsed: 0,
          });
        }
      }
    }
    this.refreshSelectionVisuals();
  }

  private refreshSelectionVisuals() {
    while (this.markerGroup.children.length > 0) {
      const ch = this.markerGroup.children[0];
      this.markerGroup.remove(ch);
    }

    if (this.selected) {
      const [sr, sc] = this.selected;
      const [sx, sz] = cellToLocal(sr, sc);
      this.selectRing.position.set(sx, 0.095, sz);
      this.selectRing.visible = true;
      this.legalMoves = getJungleLegalMoves(this.state, sr, sc);

      for (const mv of this.legalMoves) {
        const [tx, tz] = cellToLocal(mv.toR, mv.toC);
        const pad = new THREE.Mesh(PAD_GEO, mv.isJump ? JUMP_PAD_MAT : LEGAL_PAD_MAT);
        pad.position.set(tx, 0.095, tz);
        pad.userData.cell = [mv.toR, mv.toC];
        this.markerGroup.add(pad);
      }
    } else {
      this.selectRing.visible = false;
      this.legalMoves = [];
    }

    // 选中棋子略微浮空高亮
    for (const ch of this.pieceGroup.children) {
      const cell = ch.userData.cell as [number, number] | undefined;
      if (!cell) continue;
      const isSel = !!(this.selected && this.selected[0] === cell[0] && this.selected[1] === cell[1]);
      if (!this.tweens.some((tw) => tw.object === ch)) {
        ch.position.y = isSel ? 0.23 : 0.132;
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
    if (!this.vsAi || this.state.winner || this.state.turn !== 'blue') return;
    this.aiThinking = true;
    this.callbacks.onHudChange();
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      const mv = pickJungleAiMove(this.state);
      if (mv) {
        const next = applyJungleMove(this.state, mv.fromR, mv.fromC, mv.toR, mv.toC);
        if (next) {
          this.state = next;
          this.rebuildPieces(mv);
          if (next.winner) this.callbacks.onBanter(`🏆 ${next.winReason}`);
        }
      }
      this.aiThinking = false;
      this.callbacks.onHudChange();
    }, 450);
  }

  public getInteractiveObjects(): THREE.Object3D[] {
    return [...this.interactiveMeshes, ...this.markerGroup.children];
  }

  public handleRaycastHit(hitObject: THREE.Object3D): void {
    const cell = hitObject.userData.cell as [number, number] | undefined;
    if (!cell || this.state.winner || this.aiThinking) return;
    if (this.vsAi && this.state.turn !== 'red') return;
    const [r, c] = cell;

    if (this.selected) {
      const mv = this.legalMoves.find((m) => m.toR === r && m.toC === c);
      if (mv) {
        const next = applyJungleMove(this.state, mv.fromR, mv.fromC, mv.toR, mv.toC);
        this.selected = null;
        if (next) {
          this.state = next;
          this.rebuildPieces(mv);
          if (mv.isJump) this.callbacks.onBanter('🦁 狮虎飞跃大河！');
          else if (mv.captured?.rank === 8) this.callbacks.onBanter('🐭 小鼠偷吃大象啦！');
          if (next.winner) this.callbacks.onBanter(`🏆 ${next.winReason}`);
          else this.scheduleAiIfNeeded();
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
    this.riverMat.emissiveIntensity = 0.22 + Math.sin(elapsed * 2.4) * 0.08;
    if (this.selectRing.visible) {
      const s = 1 + Math.sin(elapsed * 5.2) * 0.07;
      this.selectRing.scale.set(s, s, 1);
    }
    this.companion.group.visible = this.vsAi;
    this.companion.group.position.y = this.companion.baseY + Math.sin(elapsed * 2.0) * 0.03;
    this.companion.turnHalo.visible = this.vsAi && (this.aiThinking || this.state.turn === 'blue');
  }

  public getHudData(): Partial<TabletopHudSnapshot> {
    return {
      turnText: this.state.winner
        ? `🏆 ${this.state.winReason}`
        : this.aiThinking
          ? '🤖 蓝方茶友思考中…'
          : this.state.turn === 'red'
            ? '🔴 红方回合 · 点 3D 棋子走棋'
            : '🔵 蓝方回合',
      turnTone: this.state.winner ? 'win' : this.aiThinking ? 'thinking' : 'normal',
      ruleHint: '象>狮>虎>豹>狼>狗>猫>鼠，鼠吃象且可入河，狮虎可跃河',
      canUndo: this.state.history.length > 0,
      vsAi: this.vsAi,
      confirmLabel: null,
    };
  }

  public performAction(action: string): void {
    if (action === 'undo') {
      this.clearAiTimer();
      this.selected = null;
      this.state = undoJungleMove(this.state, this.vsAi ? 2 : 1);
      this.rebuildPieces();
      this.callbacks.onHudChange();
    } else if (action === 'restart') {
      this.clearAiTimer();
      this.selected = null;
      this.state = createJungleState();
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
