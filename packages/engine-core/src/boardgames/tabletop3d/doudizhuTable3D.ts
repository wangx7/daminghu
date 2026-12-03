import * as THREE from 'three';
import {
  applyDdzBid,
  applyDdzPlay,
  canBeatDoudizhu,
  classifyDoudizhuHand,
  createDdzState,
  findDoudizhuHints,
  pickDdzAiBid,
  pickDdzAiPlay,
  type DdzCard,
  type DdzState,
} from '../engines/doudizhuEngine';
import { disposeObject3D } from '../../threeDispose';
import {
  createSeatedAiCompanion,
  keepAliveGeo,
  keepAliveMat,
  stepPieceTweens,
  type PieceHopTween,
} from './boardHelpers';
import { getPokerBackTexture, getPokerCardTexture } from './tileTextures';
import type { ITabletop3DGame, TabletopCallbacks, TabletopHudSnapshot } from './types';

const CARD_GEO = keepAliveGeo(new THREE.BoxGeometry(0.24, 0.012, 0.34));
const STAND_CARD_GEO = keepAliveGeo(new THREE.BoxGeometry(0.2, 0.28, 0.012));
const CARD_EDGE_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4 }));

function makePokerBackMat(): THREE.MeshStandardMaterial {
  const tex = getPokerBackTexture();
  return new THREE.MeshStandardMaterial({
    ...(tex ? { map: tex } : { color: 0x1d4ed8 }),
    roughness: 0.35,
  });
}

function makePokerFaceMat(card: DdzCard): THREE.MeshStandardMaterial {
  const tex = getPokerCardTexture(card);
  return new THREE.MeshStandardMaterial({
    ...(tex ? { map: tex } : { color: 0xffffff }),
    roughness: 0.28,
  });
}

export class DoudizhuTable3D implements ITabletop3DGame {
  public readonly kind = 'doudizhu' as const;
  public readonly root = new THREE.Group();

  private state: DdzState = createDdzState();
  private selectedIds = new Set<number>();
  private hintCursor = 0;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: TabletopCallbacks;

  private backMat: THREE.MeshStandardMaterial;
  private kittyGroup = new THREE.Group();
  private playedGroup = new THREE.Group();
  private aiFansGroup = new THREE.Group();
  private myHandGroup = new THREE.Group();
  private tweens: PieceHopTween[] = [];
  private leftBuddy: ReturnType<typeof createSeatedAiCompanion>;
  private rightBuddy: ReturnType<typeof createSeatedAiCompanion>;

  constructor(callbacks: TabletopCallbacks) {
    this.callbacks = callbacks;
    this.root.name = 'table3d_doudizhu';
    this.backMat = makePokerBackMat();

    // 3D 翡翠绒布扑克桌垫 + 鎏金镶边
    const baizeMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.85, metalness: 0.04 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.32, metalness: 0.58 });
    const mat = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.08, 0.05, 8), baizeMat);
    mat.position.y = 0.025;
    const trim = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.045, 8, 8).rotateX(Math.PI / 2).rotateY(Math.PI / 8), trimMat);
    trim.position.y = 0.052;
    this.root.add(mat, trim);

    this.root.add(this.kittyGroup, this.playedGroup, this.aiFansGroup, this.myHandGroup);

    // 左右两位茶友坐于东西两侧斜对席
    this.leftBuddy = createSeatedAiCompanion(0xb45309, 0xfef08a, -2.35, -0.75, true);
    this.rightBuddy = createSeatedAiCompanion(0x9f1239, 0xfde68a, 2.35, -0.75, true);
    this.root.add(this.leftBuddy.group, this.rightBuddy.group);

    this.rebuildTable3D(false);
  }

  private createFlatCardMesh(card: DdzCard, faceUp: boolean): THREE.Mesh {
    const topMat = faceUp ? makePokerFaceMat(card) : this.backMat;
    // BoxGeometry: [+x, -x, +y(top), -y(bottom), +z, -z]
    return new THREE.Mesh(CARD_GEO, [CARD_EDGE_MAT, CARD_EDGE_MAT, topMat, this.backMat, CARD_EDGE_MAT, CARD_EDGE_MAT]);
  }

  private createStandingCardMesh(card: DdzCard | null): THREE.Mesh {
    const frontMat = card ? makePokerFaceMat(card) : this.backMat;
    // +z 面朝向玩家
    return new THREE.Mesh(STAND_CARD_GEO, [CARD_EDGE_MAT, CARD_EDGE_MAT, CARD_EDGE_MAT, CARD_EDGE_MAT, frontMat, this.backMat]);
  }

  private clearGroup(g: THREE.Group) {
    while (g.children.length > 0) {
      const ch = g.children[0];
      g.remove(ch);
      disposeObject3D(ch);
    }
  }

  private rebuildTable3D(animateLatestPlay: boolean) {
    this.tweens.length = 0;
    this.clearGroup(this.kittyGroup);
    this.clearGroup(this.playedGroup);
    this.clearGroup(this.aiFansGroup);
    this.clearGroup(this.myHandGroup);

    // 1. 正北 3 张地主底牌（叫牌期扣置，成局后翻面亮牌！）
    const kittyRevealed = this.state.phase !== 'bidding';
    this.state.kitty.forEach((card, idx) => {
      const mesh = this.createFlatCardMesh(card, kittyRevealed);
      mesh.position.set((idx - 1) * 0.3, 0.064, -1.32);
      this.kittyGroup.add(mesh);
    });

    // 2. 左右 AI 面前 3D 立式扇形手牌（真实反映剩余牌张数！）
    const buildAiFan = (count: number, cx: number, cz: number, rotY: number) => {
      const visibleCnt = Math.min(count, 17);
      const fan = new THREE.Group();
      fan.position.set(cx, 0.19, cz);
      fan.rotation.y = rotY;
      for (let i = 0; i < visibleCnt; i++) {
        const t = visibleCnt > 1 ? i / (visibleCnt - 1) - 0.5 : 0;
        const c = this.createStandingCardMesh(null);
        c.position.set(t * 0.92, 0, Math.abs(t) * 0.08);
        c.rotation.z = -t * 0.25;
        fan.add(c);
      }
      this.aiFansGroup.add(fan);
    };
    buildAiFan(this.state.hands[2].length, -1.35, -0.52, Math.PI * 0.38);
    buildAiFan(this.state.hands[1].length, 1.35, -0.52, -Math.PI * 0.38);

    // 3. 桌面中央 3D 飞出已打牌堆（每家独立区位，最新出牌带飞入抛物线！）
    const seatZones: Record<number, { x: number; z: number; fromX: number; fromZ: number }> = {
      0: { x: 0, z: 0.38, fromX: 0, fromZ: 1.45 },
      1: { x: 0.72, z: -0.25, fromX: 1.65, fromZ: -0.5 },
      2: { x: -0.72, z: -0.25, fromX: -1.65, fromZ: -0.5 },
    };
    const lp = this.state.lastPlay;
    const lpCards = lp?.pattern.cards ?? [];
    if (lp && lpCards.length > 0) {
      const zone = seatZones[lp.seat];
      const n = lpCards.length;
      const spacing = Math.min(0.18, 1.45 / Math.max(1, n));
      lpCards.forEach((card: DdzCard, idx: number) => {
        const mesh = this.createFlatCardMesh(card, true);
        const tx = zone.x + (idx - (n - 1) / 2) * spacing;
        const ty = 0.068 + idx * 0.0025;
        const tz = zone.z + (idx % 2) * 0.015;
        mesh.rotation.y = (idx - (n - 1) / 2) * -0.025;
        this.playedGroup.add(mesh);

        if (animateLatestPlay) {
          mesh.position.set(zone.fromX, 0.34, zone.fromZ);
          this.tweens.push({
            object: mesh,
            waypoints: [new THREE.Vector3(zone.fromX, 0.34, zone.fromZ), new THREE.Vector3(tx, ty, tz)],
            duration: 0.24 + idx * 0.02,
            arcHeight: 0.22,
            elapsed: 0,
          });
        } else {
          mesh.position.set(tx, ty, tz);
        }
      });
    }

    // 4. 你面前桌沿的真实 3D 弧形立牌（点击 3D 牌面亦可直接选牌！）
    const hand = this.state.hands[0];
    const m = hand.length;
    const hSpacing = Math.min(0.135, 2.15 / Math.max(1, m));
    hand.forEach((card, idx) => {
      const mesh = this.createStandingCardMesh(card);
      const isSel = this.selectedIds.has(card.id);
      const offset = idx - (m - 1) / 2;
      mesh.position.set(offset * hSpacing, isSel ? 0.27 : 0.19, 1.38 - Math.abs(offset) * 0.006);
      mesh.rotation.x = -0.34;
      mesh.userData.cardId = card.id;
      this.myHandGroup.add(mesh);
    });
  }

  private syncSelectionHeights() {
    for (const ch of this.myHandGroup.children) {
      const cid = ch.userData.cardId as number | undefined;
      if (cid === undefined) continue;
      ch.position.y = this.selectedIds.has(cid) ? 0.27 : 0.19;
    }
  }

  private clearAiTimer() {
    if (this.aiTimer !== null) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
  }

  private advanceAiIfNeeded() {
    this.clearAiTimer();
    if (this.state.phase === 'ended') return;
    if (this.state.phase === 'bidding' && this.state.bidTurn !== 0) {
      this.aiTimer = setTimeout(() => {
        this.aiTimer = null;
        const seat = this.state.bidTurn;
        const bid = pickDdzAiBid(this.state, seat);
        const next = applyDdzBid(this.state, seat, bid);
        if (next) {
          this.state = next;
          this.rebuildTable3D(false);
        }
        this.callbacks.onHudChange();
        this.advanceAiIfNeeded();
      }, 520);
    } else if (this.state.phase === 'playing' && this.state.turn !== 0) {
      this.aiTimer = setTimeout(() => {
        this.aiTimer = null;
        const seat = this.state.turn;
        const playIds = pickDdzAiPlay(this.state, seat);
        const next = applyDdzPlay(this.state, seat, playIds);
        if (next) {
          this.state = next;
          this.rebuildTable3D(playIds.length > 0);
          if (next.phase === 'ended') {
            this.callbacks.onBanter(next.winnerRole === 'landlord' ? '👑 地主大获全胜！' : '🎉 农民联手翻盘！');
          }
        }
        this.callbacks.onHudChange();
        this.advanceAiIfNeeded();
      }, 640);
    }
  }

  public getInteractiveObjects(): THREE.Object3D[] {
    return [...this.myHandGroup.children];
  }

  public handleRaycastHit(hitObject: THREE.Object3D): void {
    const cid = hitObject.userData.cardId as number | undefined;
    if (cid === undefined) return;
    this.performAction('toggleCard', cid);
  }

  public update(dt: number, elapsed: number): void {
    stepPieceTweens(this.tweens, dt);
    this.leftBuddy.group.position.y = this.leftBuddy.baseY + Math.sin(elapsed * 2.0) * 0.03;
    this.rightBuddy.group.position.y = this.rightBuddy.baseY + Math.sin(elapsed * 2.0 + 1.2) * 0.03;
    const activeSeat = this.state.phase === 'bidding' ? this.state.bidTurn : this.state.turn;
    this.leftBuddy.turnHalo.visible = this.state.phase !== 'ended' && activeSeat === 2;
    this.rightBuddy.turnHalo.visible = this.state.phase !== 'ended' && activeSeat === 1;
  }

  public getHudData(): Partial<TabletopHudSnapshot> {
    const myHand = this.state.hands[0];
    const isMyBid = this.state.phase === 'bidding' && this.state.bidTurn === 0;
    const isMyPlay = this.state.phase === 'playing' && this.state.turn === 0;
    const prevToBeat = this.state.lastPlay && this.state.lastPlay.seat !== 0 ? this.state.lastPlay.pattern : null;
    const selectedCards = myHand.filter((c) => this.selectedIds.has(c.id));
    const selectedPattern = classifyDoudizhuHand(selectedCards);
    const canPlaySelected = isMyPlay && !!selectedPattern && canBeatDoudizhu(selectedPattern, prevToBeat);
    const myRoleLabel =
      this.state.landlord === 0 ? '👑 地主' : this.state.landlord >= 0 ? '🌾 农民' : '待叫分';

    let turnText = '🃏 牌局进行中';
    if (this.state.phase === 'ended') {
      turnText = this.state.winnerRole === 'landlord' ? '👑 地主获胜！' : '🌾 农民获胜！';
    } else if (isMyBid) {
      turnText = '👑 请叫地主（当前最高 ' + this.state.bidHighest + ' 分）';
    } else if (isMyPlay) {
      turnText = prevToBeat ? `🃏 你的回合 · 压过${prevToBeat.label}` : '🃏 你的回合 · 自由出牌';
    } else {
      turnText = `🤖 ${this.state.phase === 'bidding' ? '茶友叫分中…' : '茶友出牌中…'}`;
    }

    return {
      turnText,
      turnTone: this.state.phase === 'ended' ? 'win' : !isMyBid && !isMyPlay ? 'thinking' : 'normal',
      ruleHint: '点桌面 3D 牌或底部划选出牌 · 支持顺子/连对/飞机/炸弹/王炸',
      canUndo: false,
      ddz: {
        phase: this.state.phase,
        isMyBid,
        isMyPlay,
        canPass: isMyPlay && !!prevToBeat,
        canPlaySelected,
        selectedPatternLabel: selectedPattern?.label ?? '',
        myRoleLabel,
        highestBid: this.state.bidHighest,
        multiplier: this.state.multiplier,
        hand: myHand,
        selectedIds: [...this.selectedIds],
        rivals: [
          {
            seat: 2,
            name: '左茶友',
            count: this.state.hands[2].length,
            isLandlord: this.state.landlord === 2,
            active: (this.state.phase === 'playing' ? this.state.turn : this.state.bidTurn) === 2,
          },
          {
            seat: 1,
            name: '右茶友',
            count: this.state.hands[1].length,
            isLandlord: this.state.landlord === 1,
            active: (this.state.phase === 'playing' ? this.state.turn : this.state.bidTurn) === 1,
          },
        ],
        winnerText:
          this.state.phase === 'ended'
            ? `${this.state.winnerRole === 'landlord' ? '👑 地主获胜' : '🌾 农民获胜'}（${this.state.multiplier} 倍）`
            : '',
      },
    };
  }

  public performAction(action: string, payload?: unknown): void {
    if (action === 'bid' && (payload === 0 || payload === 1 || payload === 2 || payload === 3)) {
      if (this.state.phase !== 'bidding' || this.state.bidTurn !== 0) return;
      const next = applyDdzBid(this.state, 0, payload);
      if (!next) return;
      this.state = next;
      if (payload === 3) this.callbacks.onBanter('👑 三分抢地主！这把稳了！');
      this.rebuildTable3D(false);
      this.callbacks.onHudChange();
      this.advanceAiIfNeeded();
    } else if (action === 'toggleCard' && typeof payload === 'number') {
      if (this.selectedIds.has(payload)) this.selectedIds.delete(payload);
      else this.selectedIds.add(payload);
      this.syncSelectionHeights();
      this.callbacks.onHudChange();
    } else if (action === 'setCardSelected' && payload && typeof payload === 'object') {
      const p = payload as { id: number; selected: boolean };
      if (p.selected) this.selectedIds.add(p.id);
      else this.selectedIds.delete(p.id);
      this.syncSelectionHeights();
      this.callbacks.onHudChange();
    } else if (action === 'hint') {
      const prev = this.state.lastPlay && this.state.lastPlay.seat !== 0 ? this.state.lastPlay.pattern : null;
      const hints = findDoudizhuHints(this.state.hands[0], prev);
      if (hints.length === 0) {
        this.selectedIds.clear();
      } else {
        const pick = hints[this.hintCursor % hints.length];
        this.hintCursor++;
        this.selectedIds = new Set(pick.map((c) => c.id));
      }
      this.syncSelectionHeights();
      this.callbacks.onHudChange();
    } else if (action === 'play') {
      const ids = [...this.selectedIds];
      const next = applyDdzPlay(this.state, 0, ids);
      if (!next) return;
      const playedPat = next.lastPlay?.pattern;
      this.selectedIds.clear();
      this.hintCursor = 0;
      this.state = next;
      this.rebuildTable3D(true);
      if (playedPat?.type === 'rocket') this.callbacks.onBanter('🚀 王炸清场！');
      else if (playedPat?.type === 'bomb') this.callbacks.onBanter('💣 炸弹翻倍！');
      if (next.phase === 'ended') {
        this.callbacks.onBanter(next.winnerRole === 'landlord' ? '👑 地主大胜！' : '🎉 农民联手获胜！');
      } else {
        this.advanceAiIfNeeded();
      }
      this.callbacks.onHudChange();
    } else if (action === 'pass') {
      const next = applyDdzPlay(this.state, 0, []);
      if (!next) return;
      this.selectedIds.clear();
      this.state = next;
      this.rebuildTable3D(false);
      this.callbacks.onHudChange();
      this.advanceAiIfNeeded();
    } else if (action === 'restart') {
      this.clearAiTimer();
      this.selectedIds.clear();
      this.hintCursor = 0;
      this.state = createDdzState();
      this.rebuildTable3D(false);
      this.callbacks.onHudChange();
    }
  }

  public dispose(): void {
    this.clearAiTimer();
    disposeObject3D(this.root);
  }
}
