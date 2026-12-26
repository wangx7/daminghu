import * as THREE from 'three';
import {
  GOMOKU_SIZE,
  applyGomokuMove,
  createGomokuState,
  pickGomokuAiMove,
  undoGomokuMove,
  type GomokuState,
} from '../engines/gomokuEngine';
import {
  ImpactRipple3D,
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
import { getGomokuBoardTexture } from './boardTextures';
import { getDefaultPlatformAdapter } from '../../platformAdapter';
import { disposeObject3D } from '../../threeDispose';
import type {
  ITabletop3DGame,
  TabletopCallbacks,
  TabletopHudSnapshot,
  TabletopMultiplayerContext,
  TabletopSettlementSummary,
} from './types';

const BOARD_SIZE = 2.94;
const PAD = BOARD_SIZE / 16;
const STEP = (BOARD_SIZE - PAD * 2) / (GOMOKU_SIZE - 1);

const BLACK_BOWL_POS = new THREE.Vector3(1.82, 0.16, 0.88);
const WHITE_BOWL_POS = new THREE.Vector3(-1.82, 0.16, -0.88);

// 立体双凸围棋/五子棋云子几何体 + 接触阴影 + 十字准星线 + 五子连珠金光柱
const STONE_GEO = keepAliveGeo(new THREE.SphereGeometry(0.082, 24, 16).scale(1, 0.44, 1));
const STONE_SHADOW_GEO = keepAliveGeo(new THREE.CircleGeometry(0.09, 18).rotateX(-Math.PI / 2));
const RING_GEO = keepAliveGeo(new THREE.RingGeometry(0.074, 0.106, 24).rotateX(-Math.PI / 2));
const DOT_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 12));
const GUIDE_LINE_GEO = keepAliveGeo(new THREE.PlaneGeometry(BOARD_SIZE - PAD * 2, 0.012).rotateX(-Math.PI / 2));
const WIN_BEAM_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.022, 0.022, 1, 14).rotateZ(Math.PI / 2));

const BLACK_STONE_MAT = keepAliveMat(
  new THREE.MeshPhysicalMaterial({
    color: 0x0f1722,
    emissive: new THREE.Color(0x061b17),
    emissiveIntensity: 0.25,
    roughness: 0.14,
    metalness: 0.08,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
  }),
);
const WHITE_STONE_MAT = keepAliveMat(
  new THREE.MeshPhysicalMaterial({
    color: 0xfbf8f0,
    roughness: 0.14,
    metalness: 0.02,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
  }),
);
const STONE_SHADOW_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
);
const GHOST_BLACK_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: new THREE.Color(0x22c55e), emissiveIntensity: 0.25, transparent: true, opacity: 0.65 }),
);
const GHOST_WHITE_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: new THREE.Color(0x4ade80), emissiveIntensity: 0.2, transparent: true, opacity: 0.72 }),
);
const GUIDE_LINE_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0x4ade80,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
);
const LAST_DOT_MAT = keepAliveMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
const WIN_RING_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.95, side: THREE.DoubleSide }),
);
const WIN_BEAM_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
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

function buildStoneBowl(pos: THREE.Vector3, bowlColor: number, stoneMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  g.position.set(pos.x, 0, pos.z);
  const woodMat = new THREE.MeshStandardMaterial({ color: bowlColor, roughness: 0.34, metalness: 0.12 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 12).scale(1, 0.62, 1), woodMat);
  body.position.y = 0.12;
  const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.05, 18), woodMat);
  mouth.position.y = 0.21;
  g.add(body, mouth);

  // 棋笥内饱满堆叠的立体光泽云子
  for (let i = 0; i < 7; i++) {
    const st = new THREE.Mesh(STONE_GEO, stoneMat);
    const r = i === 0 ? 0 : 0.095;
    const ang = (i / 6) * Math.PI * 2;
    st.position.set(Math.cos(ang) * r, 0.22 + (i % 2) * 0.018, Math.sin(ang) * r);
    st.rotation.z = (i - 3) * 0.08;
    g.add(st);
  }
  return g;
}

export class GomokuTable3D implements ITabletop3DGame {
  public readonly kind = 'gomoku' as const;
  public readonly root = new THREE.Group();

  private state: GomokuState = createGomokuState(GOMOKU_SIZE);
  private vsAi = true;
  private mp: TabletopMultiplayerContext | null = null;
  private confirmMode: boolean;
  private pendingPos: [number, number] | null = null;
  private aiThinking = false;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: TabletopCallbacks;
  private matchSeq = 1;
  private syncedMoveCount = 0;
  private startedAt = Date.now();
  private endedAt: number | null = null;
  private lastAnimTotalSec = 0;

  private boardSlab: THREE.Mesh;
  private stonesGroup = new THREE.Group();
  private shadowGroup = new THREE.Group();
  private winRingsGroup = new THREE.Group();
  private impactRipple = new ImpactRipple3D();
  private winBeam: THREE.Mesh;
  private ghostStone: THREE.Mesh;
  private aimRing: THREE.Mesh;
  private aimRowLine: THREE.Mesh;
  private aimColLine: THREE.Mesh;
  private lastDot: THREE.Mesh;
  private tweens: PieceHopTween[] = [];
  private settles: PieceSettleBounce[] = [];
  private companion: SeatedCompanionHandle;

  constructor(callbacks: TabletopCallbacks) {
    this.callbacks = callbacks;
    this.root.name = 'table3d_gomoku';
    this.confirmMode = Boolean(getDefaultPlatformAdapter().isCoarsePointer?.());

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

    // 左右黑檀/黄杨 3D 棋笥（新落棋子真实从棋笥飞出落盘！）
    this.root.add(
      buildStoneBowl(BLACK_BOWL_POS, 0x26160c, BLACK_STONE_MAT),
      buildStoneBowl(WHITE_BOWL_POS, 0xb88646, WHITE_STONE_MAT),
    );

    this.ghostStone = new THREE.Mesh(STONE_GEO, GHOST_BLACK_MAT);
    this.ghostStone.visible = false;
    this.aimRing = new THREE.Mesh(RING_GEO, AIM_RING_MAT);
    this.aimRing.visible = false;
    this.aimRowLine = new THREE.Mesh(GUIDE_LINE_GEO, GUIDE_LINE_MAT);
    this.aimRowLine.visible = false;
    this.aimColLine = new THREE.Mesh(GUIDE_LINE_GEO, GUIDE_LINE_MAT);
    this.aimColLine.rotation.y = Math.PI / 2;
    this.aimColLine.visible = false;
    this.winBeam = new THREE.Mesh(WIN_BEAM_GEO, WIN_BEAM_MAT);
    this.winBeam.visible = false;
    this.lastDot = new THREE.Mesh(DOT_GEO, LAST_DOT_MAT);
    this.lastDot.visible = false;

    this.root.add(
      this.shadowGroup,
      this.stonesGroup,
      this.winRingsGroup,
      this.impactRipple.group,
      this.winBeam,
      this.aimRowLine,
      this.aimColLine,
      this.ghostStone,
      this.aimRing,
      this.lastDot,
    );

    const [cx, cz] = getStoolLocalXZ(3);
    this.companion = createSeatedGuofengCompanion(3, cx, cz, 'spring_willow');
    this.root.add(this.companion.group);
  }

  private get mySide(): 'black' | 'white' | null {
    if (this.mp?.enabled) {
      if (this.mp.mySeat === 0) return 'black';
      if (this.mp.mySeat === 1) return 'white';
      return null;
    }
    return 'black';
  }

  private isWhiteHuman(): boolean {
    if (this.mp?.enabled) return this.mp.humanSeats.includes(1);
    return !this.vsAi;
  }

  private rebuildStones(dropPos?: [number, number]) {
    this.tweens.length = 0;
    this.settles.length = 0;
    this.lastAnimTotalSec = 0;
    this.impactRipple.hide();
    while (this.stonesGroup.children.length > 0) {
      this.stonesGroup.remove(this.stonesGroup.children[0]);
    }
    while (this.shadowGroup.children.length > 0) {
      this.shadowGroup.remove(this.shadowGroup.children[0]);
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

        const sh = new THREE.Mesh(STONE_SHADOW_GEO, STONE_SHADOW_MAT);
        sh.position.set(x, 0.102, z);
        this.shadowGroup.add(sh);

        if (dropPos && dropPos[0] === r && dropPos[1] === c) {
          const origin = stone === 'black' ? BLACK_BOWL_POS : WHITE_BOWL_POS;
          mesh.position.copy(origin);
          sh.position.set(origin.x, 0.102, origin.z);
          const dur = 0.25;
          this.lastAnimTotalSec = dur;
          this.tweens.push({
            object: mesh,
            waypoints: [origin.clone(), new THREE.Vector3(x, 0.132, z)],
            shadow: sh,
            shadowY: 0.102,
            baseY: 0.132,
            duration: dur,
            arcHeight: 0.4,
            arcMode: 'slam',
            easeMode: 'snappy',
            elapsed: 0,
            onComplete: () => {
              this.settles.push({ object: mesh, baseScale: 1, strength: 0.15, duration: 0.13, elapsed: 0 });
              this.impactRipple.trigger(x, 0.106, z, stone === 'black' ? 0xfde047 : 0x38bdf8, {
                duration: 0.3,
                maxScale: 1.55,
                sparks: 4,
                sparkSpeed: 0.65,
              });
            },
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

    // 五子连珠金线绝杀光柱！
    if (this.state.winLine.length >= 2) {
      const first = this.state.winLine[0];
      const last = this.state.winLine[this.state.winLine.length - 1];
      const [x0, z0] = gridToLocal(first[0], first[1]);
      const [x1, z1] = gridToLocal(last[0], last[1]);
      const len = Math.hypot(x1 - x0, z1 - z0) + 0.12;
      this.winBeam.position.set((x0 + x1) * 0.5, 0.175, (z0 + z1) * 0.5);
      this.winBeam.scale.set(len, 1, 1);
      this.winBeam.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
      this.winBeam.visible = true;
    } else {
      this.winBeam.visible = false;
    }

    this.refreshPendingVisual();
  }

  private refreshPendingVisual() {
    if (this.pendingPos) {
      const [px, pz] = gridToLocal(this.pendingPos[0], this.pendingPos[1]);
      this.ghostStone.material = this.state.turn === 'black' ? GHOST_BLACK_MAT : GHOST_WHITE_MAT;
      this.ghostStone.position.set(px, 0.165, pz);
      this.aimRing.position.set(px, 0.106, pz);
      this.aimRowLine.position.set(0, 0.105, pz);
      this.aimColLine.position.set(px, 0.105, 0);
      this.ghostStone.visible = true;
      this.aimRing.visible = true;
      this.aimRowLine.visible = true;
      this.aimColLine.visible = true;
    } else {
      this.ghostStone.visible = false;
      this.aimRing.visible = false;
      this.aimRowLine.visible = false;
      this.aimColLine.visible = false;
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

  private isSideHuman(side: 'black' | 'white'): boolean {
    if (this.mp?.enabled) {
      return this.mp.humanSeats.includes(side === 'black' ? 0 : 1);
    }
    return side === 'black' ? true : !this.vsAi;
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
      const mv = pickGomokuAiMove(this.state);
      if (mv) {
        const next = applyGomokuMove(this.state, mv[0], mv[1]);
        if (next) {
          this.state = next;
          this.rebuildStones(mv);
          this.callbacks.onPlaySfx?.('stone');
          if (next.winner) {
            this.endedAt = Date.now();
            const myCol = this.mySide ?? 'black';
            this.callbacks.onPlaySfx?.(next.winner === 'draw' ? 'draw' : next.winner === myCol ? 'win' : 'lose');
            if (next.winner === 'white') {
              this.companion.cheer();
              this.companion.say('承让承让，白子连珠！');
              this.callbacks.onBanter('⚪ 白棋五子连珠！');
            } else if (next.winner === 'black') {
              this.callbacks.onBanter('⚫ 黑棋五子连珠！');
            }
          }
          this.pushMultiplayerIfHost();
        }
      }
      this.aiThinking = false;
      this.callbacks.onHudChange();
      if (!this.state.winner) this.scheduleAiIfNeeded();
    }, Math.max(280, Math.round(this.lastAnimTotalSec * 1000) + 150));
  }

  private commitMove(r: number, c: number) {
    if (this.mp?.enabled && !this.mp.isHost) {
      this.pendingPos = null;
      this.refreshPendingVisual();
      this.mp.onSendAction?.({ r, c });
      return;
    }
    const next = applyGomokuMove(this.state, r, c);
    this.pendingPos = null;
    if (!next) return;
    this.state = next;
    this.rebuildStones([r, c]);
    this.callbacks.onPlaySfx?.('stone');
    if (next.winner) {
      this.endedAt = Date.now();
      const myCol = this.mySide ?? 'black';
      const isPassAndPlay = !this.vsAi && !this.mp?.enabled;
      this.callbacks.onPlaySfx?.(next.winner === 'draw' ? 'draw' : isPassAndPlay || next.winner === myCol ? 'win' : 'lose');
      if (next.winner === 'black') this.callbacks.onBanter('⚫ 五子连珠！黑棋大胜！');
      else if (next.winner === 'white') this.callbacks.onBanter('⚪ 五子连珠！白棋大胜！');
    }
    this.pushMultiplayerIfHost();
    if (!next.winner) this.scheduleAiIfNeeded();
    this.callbacks.onHudChange();
  }

  public getInteractiveObjects(): THREE.Object3D[] {
    return [this.boardSlab];
  }

  public handleRaycastHit(_hitObject: THREE.Object3D, hitPointLocal?: THREE.Vector3): void {
    if (this.state.winner || this.aiThinking || !hitPointLocal) return;
    if (this.mp?.enabled) {
      if (!this.mySide || this.state.turn !== this.mySide) return;
    } else if (this.vsAi && this.state.turn !== 'black') {
      return;
    }
    const pos = localToGrid(hitPointLocal.x, hitPointLocal.z);
    if (!pos) return;
    const [r, c] = pos;
    if (this.state.board[r][c] !== null) return;

    if (this.confirmMode) {
      if (this.pendingPos && this.pendingPos[0] === r && this.pendingPos[1] === c) {
        this.commitMove(r, c);
      } else {
        this.pendingPos = [r, c];
        this.callbacks.onPlaySfx?.('card_select');
        this.refreshPendingVisual();
        this.callbacks.onHudChange();
      }
    } else {
      this.commitMove(r, c);
    }
  }

  public update(dt: number, elapsed: number): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    stepPieceTweens(this.tweens, safeDt);
    stepPieceSettles(this.settles, safeDt);
    this.impactRipple.update(safeDt);
    if (this.ghostStone.visible) {
      this.ghostStone.position.y = 0.165 + Math.sin(elapsed * 5.0) * 0.025;
      const s = 1 + Math.sin(elapsed * 5.0) * 0.1;
      this.aimRing.scale.set(s, s, 1);
    }
    if (this.winBeam.visible) {
      const pulse = 1 + Math.sin(elapsed * 6.0) * 0.25;
      this.winBeam.scale.y = pulse;
      this.winBeam.scale.z = pulse;
    }
    const showAi = !this.isWhiteHuman();
    this.companion.update(dt, elapsed, showAi && (this.aiThinking || this.state.turn === 'white'), showAi);
  }

  private buildSettlement(): TabletopSettlementSummary | null {
    if (!this.state.winner) return null;
    const myCol = this.mySide ?? 'black';
    const isPassAndPlay = !this.vsAi && !this.mp?.enabled;
    const outcome: 'win' | 'lose' | 'draw' =
      this.state.winner === 'draw' ? 'draw' : isPassAndPlay ? 'win' : this.state.winner === myCol ? 'win' : 'lose';

    const totalMoves = Math.max(this.state.history.length, this.syncedMoveCount);
    const badges: string[] = [];
    if (this.state.winner !== 'draw') {
      badges.push(this.state.winLine.length > 5 ? `✨ ${this.state.winLine.length}子长连` : '✨ 五子连珠');
      badges.push(this.state.winner === 'black' ? '⚫ 黑子胜出' : '⚪ 白子胜出');
      if (totalMoves <= 25 && outcome === 'win') badges.push('⚡ 妙手速胜');
    } else {
      badges.push('🤝 满盘收官');
    }

    return {
      matchKey: `gomoku_${this.matchSeq}_${totalMoves}_${this.state.winner}`,
      outcome,
      stamp: outcome === 'draw' ? '满和' : outcome === 'win' ? '连珠' : '惜败',
      title:
        this.state.winner === 'draw'
          ? '🤝 满盘落尽 · 握手言和'
          : `🏆 ${this.state.winner === 'black' ? '黑棋' : '白棋'}五子连珠获胜！`,
      subtitle: `共弈 ${totalMoves} 手 · 耗时 ${formatMatchDuration(this.startedAt, this.endedAt ?? undefined)}`,
      scoreDelta: outcome === 'win' ? (totalMoves <= 25 ? 36 : 30) : outcome === 'draw' ? 6 : -12,
      badges,
      stats: [
        { label: '总手数', value: `${totalMoves} 手` },
        { label: '连珠数', value: this.state.winLine.length > 0 ? `${this.state.winLine.length} 连` : '平局', highlight: outcome === 'win' },
        { label: '执子方', value: myCol === 'black' ? '执黑先手' : '执白后手' },
        { label: '对局用时', value: formatMatchDuration(this.startedAt, this.endedAt ?? undefined) },
      ],
    };
  }

  public getHudData(): Partial<TabletopHudSnapshot> {
    const myCol = this.mySide ?? 'black';
    const isMyTurn =
      !this.state.winner &&
      !this.aiThinking &&
      (this.mp?.enabled ? this.state.turn === this.mySide : !this.vsAi || this.state.turn === 'black');

    let turnText: string;
    if (this.state.winner) {
      turnText =
        this.state.winner === 'draw'
          ? '🤝 平局收官'
          : `🏆 ${this.state.winner === 'black' ? '黑棋' : '白棋'}五子连珠获胜！`;
    } else if (this.aiThinking) {
      turnText = '🤖 白方茶友从黄杨棋笥拈子中…';
    } else if (this.state.turn === myCol || (!this.vsAi && !this.mp?.enabled)) {
      turnText =
        this.state.turn === 'black'
          ? '⚫ 黑棋回合 · 直点 3D 榧木棋盘'
          : '⚪ 白棋回合 · 直点 3D 榧木棋盘';
    } else {
      turnText = this.state.turn === 'black' ? '⚫ 等待黑棋落子…' : '⚪ 等待白棋落子…';
    }

    return {
      turnText,
      turnTone: this.state.winner ? 'win' : this.aiThinking ? 'thinking' : 'normal',
      ruleHint: this.confirmMode ? '防误触开：点棋盘预览全息棋子，再点同位或确认落子' : '直点 3D 棋盘从棋笥飞子落盘 · 双指可缩放棋盘',
      canUndo: !this.mp?.enabled && this.state.history.length > 0 && !this.aiThinking,
      canHint: isMyTurn,
      vsAi: this.vsAi,
      gomokuConfirmMode: this.confirmMode,
      confirmLabel: this.pendingPos ? '✅ 确认落子' : null,
      settlement: this.buildSettlement(),
    };
  }

  public performAction(action: string): void {
    if (action === 'confirm' && this.pendingPos) {
      this.commitMove(this.pendingPos[0], this.pendingPos[1]);
      return;
    }
    if (action === 'hint') {
      if (this.state.winner || this.aiThinking) return;
      if (this.mp?.enabled && this.mySide !== this.state.turn) return;
      const mv = pickGomokuAiMove(this.state);
      if (!mv) return;
      this.pendingPos = mv;
      this.callbacks.onPlaySfx?.('card_select');
      this.refreshPendingVisual();
      this.callbacks.onHudChange();
      return;
    }
    if (action === 'toggleConfirm') {
      this.confirmMode = !this.confirmMode;
      this.pendingPos = null;
      this.refreshPendingVisual();
      this.callbacks.onHudChange();
      return;
    }
    if (this.mp?.enabled && !this.mp.isHost) {
      if (action === 'restart') this.mp.onSendAction?.({ action: 'restart' });
      return;
    }
    if (action === 'undo' && !this.mp?.enabled) {
      this.clearAiTimer();
      this.pendingPos = null;
      this.endedAt = null;
      this.state = undoGomokuMove(this.state, this.vsAi ? 2 : 1);
      this.rebuildStones();
      this.callbacks.onHudChange();
    } else if (action === 'restart') {
      this.clearAiTimer();
      this.pendingPos = null;
      this.matchSeq++;
      this.syncedMoveCount = 0;
      this.startedAt = Date.now();
      this.endedAt = null;
      this.state = createGomokuState(GOMOKU_SIZE);
      this.rebuildStones();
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
    if (!ctx?.enabled || ctx.isHost) {
      this.scheduleAiIfNeeded();
    }
  }

  public exportState(): unknown {
    return {
      kind: 'gomoku',
      board: this.state.board,
      turn: this.state.turn,
      winner: this.state.winner,
      winLine: this.state.winLine,
      lastMove: this.state.lastMove,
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
    const s = snapshot as (Partial<GomokuState> & {
      kind?: string;
      _syncMeta?: { matchSeq?: number; moveCount?: number; startedAt?: number; endedAt?: number | null };
    });
    if (s.kind && s.kind !== 'gomoku') return;
    if (!Array.isArray(s.board) || s.board.length !== GOMOKU_SIZE) return;
    this.pendingPos = null;
    const prevWinner = this.state.winner;
    const prevLast = this.state.lastMove;
    this.state = {
      size: GOMOKU_SIZE,
      board: s.board,
      turn: s.turn ?? 'black',
      winner: s.winner ?? null,
      winLine: s.winLine ?? [],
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
      (!prevLast || prevLast[0] !== this.state.lastMove[0] || prevLast[1] !== this.state.lastMove[1]);
    if (moved) {
      this.callbacks.onPlaySfx?.('stone');
    }
    if (!prevWinner && this.state.winner) {
      const myCol = this.mySide ?? 'black';
      this.callbacks.onPlaySfx?.(this.state.winner === 'draw' ? 'draw' : this.state.winner === myCol ? 'win' : 'lose');
    }
    this.rebuildStones(this.state.lastMove ?? undefined);
  }

  public applyRemoteMove(fromSeat: number, move: unknown): void {
    if (!this.mp?.enabled || !this.mp.isHost) return;
    if (!move || typeof move !== 'object') return;
    const m = move as { action?: string; r?: unknown; c?: unknown };
    if (m.action === 'restart') {
      if (this.state.winner) this.performAction('restart');
      return;
    }
    const expectedSide = fromSeat === 0 ? 'black' : 'white';
    if (this.state.turn !== expectedSide) return;
    if (typeof m.r === 'number' && Number.isInteger(m.r) && typeof m.c === 'number' && Number.isInteger(m.c)) {
      this.commitMove(m.r, m.c);
    }
  }

  public dispose(): void {
    this.clearAiTimer();
    this.impactRipple.dispose();
    this.companion.dispose();
    disposeObject3D(this.root);
  }
}
