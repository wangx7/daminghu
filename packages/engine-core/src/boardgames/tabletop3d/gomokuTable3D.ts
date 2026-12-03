import * as THREE from 'three';
import {
  GOMOKU_SIZE,
  applyGomokuMove,
  createGomokuState,
  pickGomokuAiMove,
  undoGomokuMove,
  type GomokuState,
} from '../engines/gomokuEngine';
import { disposeObject3D } from '../../threeDispose';
import {
  createSeatedAiCompanion,
  keepAliveGeo,
  keepAliveMat,
  stepPieceTweens,
  type PieceHopTween,
} from './boardHelpers';
import { getGomokuBoardTexture } from './tileTextures';
import type { ITabletop3DGame, TabletopCallbacks, TabletopHudSnapshot } from './types';

const BOARD_SIZE = 2.94;
const PAD = BOARD_SIZE / 16;
const STEP = (BOARD_SIZE - PAD * 2) / (GOMOKU_SIZE - 1);

// 立体双凸围棋/五子棋云子几何体
const STONE_GEO = keepAliveGeo(new THREE.SphereGeometry(0.082, 20, 14).scale(1, 0.44, 1));
const RING_GEO = keepAliveGeo(new THREE.RingGeometry(0.072, 0.102, 24).rotateX(-Math.PI / 2));
const DOT_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 12));

const BLACK_STONE_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.18, metalness: 0.18 }));
const WHITE_STONE_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.16, metalness: 0.06 }));
const GHOST_STONE_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.55 }),
);
const LAST_DOT_MAT = keepAliveMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
const WIN_RING_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.95, side: THREE.DoubleSide }),
);
const AIM_RING_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
);

function gridToLocal(r: number, c: number): [number, number] {
  return [-BOARD_SIZE / 2 + PAD + c * STEP, -BOARD_SIZE / 2 + PAD + r * STEP];
}

function localToGrid(lx: number, lz: number): [number, number] | null {
  const c = Math.round((lx + BOARD_SIZE / 2 - PAD) / STEP);
  const r = Math.round((lz + BOARD_SIZE / 2 - PAD) / STEP);
  if (r < 0 || r >= GOMOKU_SIZE || c < 0 || c >= GOMOKU_SIZE) return null;
  return [r, c];
}

export class GomokuTable3D implements ITabletop3DGame {
  public readonly kind = 'gomoku' as const;
  public readonly root = new THREE.Group();

  private state: GomokuState = createGomokuState(GOMOKU_SIZE);
  private vsAi = true;
  private confirmMode: boolean;
  private pendingPos: [number, number] | null = null;
  private aiThinking = false;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: TabletopCallbacks;

  private boardSlab: THREE.Mesh;
  private stonesGroup = new THREE.Group();
  private winRingsGroup = new THREE.Group();
  private ghostStone: THREE.Mesh;
  private aimRing: THREE.Mesh;
  private lastDot: THREE.Mesh;
  private tweens: PieceHopTween[] = [];
  private companion: ReturnType<typeof createSeatedAiCompanion>;

  constructor(callbacks: TabletopCallbacks) {
    this.callbacks = callbacks;
    this.root.name = 'table3d_gomoku';
    this.confirmMode =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth <= 900);

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x3f2412, roughness: 0.45, metalness: 0.12 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(BOARD_SIZE + 0.16, 0.09, BOARD_SIZE + 0.16), frameMat);
    frame.position.y = 0.025;
    this.root.add(frame);

    const tex = getGomokuBoardTexture();
    const topMat = new THREE.MeshStandardMaterial({
      ...(tex ? { map: tex } : { color: 0xdfb363 }),
      roughness: 0.38,
      metalness: 0.05,
    });
    this.boardSlab = new THREE.Mesh(new THREE.BoxGeometry(BOARD_SIZE, 0.07, BOARD_SIZE), [
      frameMat,
      frameMat,
      topMat,
      frameMat,
      frameMat,
      frameMat,
    ]);
    this.boardSlab.position.y = 0.065;
    this.boardSlab.userData.isBoardSurface = true;
    this.root.add(this.boardSlab);

    this.ghostStone = new THREE.Mesh(STONE_GEO, GHOST_STONE_MAT);
    this.ghostStone.visible = false;
    this.aimRing = new THREE.Mesh(RING_GEO, AIM_RING_MAT);
    this.aimRing.visible = false;
    this.lastDot = new THREE.Mesh(DOT_GEO, LAST_DOT_MAT);
    this.lastDot.visible = false;

    this.root.add(this.stonesGroup, this.winRingsGroup, this.ghostStone, this.aimRing, this.lastDot);

    this.companion = createSeatedAiCompanion(0xe2e8f0, 0x334155, 0, -2.55, true);
    this.root.add(this.companion.group);
  }

  private rebuildStones(dropPos?: [number, number]) {
    this.tweens.length = 0;
    while (this.stonesGroup.children.length > 0) {
      this.stonesGroup.remove(this.stonesGroup.children[0]);
    }
    while (this.winRingsGroup.children.length > 0) {
      this.winRingsGroup.remove(this.winRingsGroup.children[0]);
    }

    for (let r = 0; r < GOMOKU_SIZE; r++) {
      for (let c = 0; c < GOMOKU_SIZE; c++) {
        const stone = this.state.board[r][c];
        if (!stone) continue;
        const [x, z] = gridToLocal(r, c);
        const mesh = new THREE.Mesh(STONE_GEO, stone === 'black' ? BLACK_STONE_MAT : WHITE_STONE_MAT);
        mesh.position.set(x, 0.132, z);
        this.stonesGroup.add(mesh);

        if (dropPos && dropPos[0] === r && dropPos[1] === c) {
          mesh.position.set(x, 0.42, z);
          this.tweens.push({
            object: mesh,
            waypoints: [new THREE.Vector3(x, 0.42, z), new THREE.Vector3(x, 0.132, z)],
            duration: 0.18,
            arcHeight: 0.04,
            elapsed: 0,
          });
        }
      }
    }

    if (this.state.lastMove) {
      const [lx, lz] = gridToLocal(this.state.lastMove[0], this.state.lastMove[1]);
      this.lastDot.position.set(lx, 0.172, lz);
      this.lastDot.visible = true;
    } else {
      this.lastDot.visible = false;
    }

    for (const [wr, wc] of this.state.winLine) {
      const [wx, wz] = gridToLocal(wr, wc);
      const ring = new THREE.Mesh(RING_GEO, WIN_RING_MAT);
      ring.position.set(wx, 0.106, wz);
      this.winRingsGroup.add(ring);
    }

    this.refreshPendingVisual();
  }

  private refreshPendingVisual() {
    if (this.pendingPos) {
      const [px, pz] = gridToLocal(this.pendingPos[0], this.pendingPos[1]);
      this.ghostStone.position.set(px, 0.165, pz);
      this.aimRing.position.set(px, 0.106, pz);
      this.ghostStone.visible = true;
      this.aimRing.visible = true;
    } else {
      this.ghostStone.visible = false;
      this.aimRing.visible = false;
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
    if (!this.vsAi || this.state.winner || this.state.turn !== 'white') return;
    this.aiThinking = true;
    this.callbacks.onHudChange();
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      const mv = pickGomokuAiMove(this.state);
      if (mv) {
        const next = applyGomokuMove(this.state, mv[0], mv[1]);
        if (next) {
          this.state = next;
          this.rebuildStones(mv);
          if (next.winner === 'white') this.callbacks.onBanter('⚪ 白棋五子连珠！');
        }
      }
      this.aiThinking = false;
      this.callbacks.onHudChange();
    }, 340);
  }

  private commitMove(r: number, c: number) {
    const next = applyGomokuMove(this.state, r, c);
    this.pendingPos = null;
    if (!next) return;
    this.state = next;
    this.rebuildStones([r, c]);
    if (next.winner === 'black') this.callbacks.onBanter('⚫ 五子连珠！黑棋大胜！');
    else if (next.winner === 'white') this.callbacks.onBanter('⚪ 五子连珠！白棋大胜！');
    else this.scheduleAiIfNeeded();
    this.callbacks.onHudChange();
  }

  public getInteractiveObjects(): THREE.Object3D[] {
    return [this.boardSlab];
  }

  public handleRaycastHit(_hitObject: THREE.Object3D, hitPointLocal?: THREE.Vector3): void {
    if (this.state.winner || this.aiThinking || !hitPointLocal) return;
    if (this.vsAi && this.state.turn !== 'black') return;
    const pos = localToGrid(hitPointLocal.x, hitPointLocal.z);
    if (!pos) return;
    const [r, c] = pos;
    if (this.state.board[r][c] !== null) return;

    if (this.confirmMode) {
      if (this.pendingPos && this.pendingPos[0] === r && this.pendingPos[1] === c) {
        this.commitMove(r, c);
      } else {
        this.pendingPos = [r, c];
        this.refreshPendingVisual();
        this.callbacks.onHudChange();
      }
    } else {
      this.commitMove(r, c);
    }
  }

  public update(dt: number, elapsed: number): void {
    stepPieceTweens(this.tweens, dt);
    if (this.ghostStone.visible) {
      this.ghostStone.position.y = 0.165 + Math.sin(elapsed * 5.0) * 0.025;
      const s = 1 + Math.sin(elapsed * 5.0) * 0.1;
      this.aimRing.scale.set(s, s, 1);
    }
    this.companion.group.visible = this.vsAi;
    this.companion.group.position.y = this.companion.baseY + Math.sin(elapsed * 2.1) * 0.03;
    this.companion.turnHalo.visible = this.vsAi && (this.aiThinking || this.state.turn === 'white');
  }

  public getHudData(): Partial<TabletopHudSnapshot> {
    return {
      turnText: this.state.winner
        ? this.state.winner === 'draw'
          ? '🤝 平局收官'
          : `🏆 ${this.state.winner === 'black' ? '黑棋' : '白棋'}五子连珠获胜！`
        : this.aiThinking
          ? '🤖 白方茶友落子中…'
          : this.state.turn === 'black'
            ? '⚫ 黑棋回合 · 直点 3D 榧木棋盘'
            : '⚪ 白棋回合',
      turnTone: this.state.winner ? 'win' : this.aiThinking ? 'thinking' : 'normal',
      ruleHint: this.confirmMode ? '防误触开：点棋盘预览 3D 全息棋子，再点同位或确认落子' : '直点 3D 棋盘落子 · 五子连珠即胜',
      canUndo: this.state.history.length > 0,
      vsAi: this.vsAi,
      gomokuConfirmMode: this.confirmMode,
      confirmLabel: this.pendingPos ? '✅ 确认落子' : null,
    };
  }

  public performAction(action: string): void {
    if (action === 'confirm' && this.pendingPos) {
      this.commitMove(this.pendingPos[0], this.pendingPos[1]);
    } else if (action === 'toggleConfirm') {
      this.confirmMode = !this.confirmMode;
      this.pendingPos = null;
      this.refreshPendingVisual();
      this.callbacks.onHudChange();
    } else if (action === 'undo') {
      this.clearAiTimer();
      this.pendingPos = null;
      this.state = undoGomokuMove(this.state, this.vsAi ? 2 : 1);
      this.rebuildStones();
      this.callbacks.onHudChange();
    } else if (action === 'restart') {
      this.clearAiTimer();
      this.pendingPos = null;
      this.state = createGomokuState(GOMOKU_SIZE);
      this.rebuildStones();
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
