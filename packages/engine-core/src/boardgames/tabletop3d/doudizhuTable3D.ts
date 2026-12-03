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
  createSeatedGuofengCompanion,
  formatMatchDuration,
  getStoolLocalXZ,
  keepAliveGeo,
  keepAliveMat,
  stepPieceTweens,
  type PieceHopTween,
  type SeatedCompanionHandle,
} from './boardHelpers';
import { getPokerBackTexture, getPokerCardTexture } from './tileTextures';
import type {
  ITabletop3DGame,
  TabletopCallbacks,
  TabletopHudSnapshot,
  TabletopMultiplayerContext,
  TabletopSettlementSummary,
} from './types';

const FLAT_CARD_GEO = keepAliveGeo(new THREE.BoxGeometry(0.24, 0.012, 0.34));
const AI_STAND_CARD_GEO = keepAliveGeo(new THREE.BoxGeometry(0.19, 0.27, 0.012));
// 近景玩家专属大号高清 3D 立牌几何体（横划/点选丝滑零遮挡！）
const HERO_CARD_GEO = keepAliveGeo(new THREE.BoxGeometry(0.245, 0.35, 0.014));
const SHOCKWAVE_GEO = keepAliveGeo(new THREE.RingGeometry(0.22, 0.38, 32).rotateX(-Math.PI / 2));

const CARD_EDGE_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.38 }));
const CARD_SEL_EDGE_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: new THREE.Color(0xd97706),
    emissiveIntensity: 0.45,
    roughness: 0.25,
  }),
);
const RACK_WOOD_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.38, metalness: 0.16 }));
const RACK_GOLD_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.26, metalness: 0.68 }));

const SEAT_STOOL_MAP = [0, 4, 2] as const; // Seat 0=正西主位, Seat 1=右斜4号凳, Seat 2=左斜2号凳
const DEFAULT_SEAT_NAMES = ['你', '右席茶友', '左席茶友'];

let sharedPokerBackMat: THREE.MeshStandardMaterial | null = null;
function getPokerBackMat(): THREE.MeshStandardMaterial {
  if (sharedPokerBackMat) return sharedPokerBackMat;
  const tex = getPokerBackTexture();
  sharedPokerBackMat = keepAliveMat(
    new THREE.MeshStandardMaterial({
      ...(tex ? { map: tex } : { color: 0x1d4ed8 }),
      roughness: 0.35,
    }),
  );
  return sharedPokerBackMat;
}

const pokerFaceCache = new Map<string, THREE.MeshStandardMaterial>();
function getPokerFaceMat(card: DdzCard): THREE.MeshStandardMaterial {
  const key = `${card.suit}:${card.rank}`;
  const cached = pokerFaceCache.get(key);
  if (cached) return cached;
  const tex = getPokerCardTexture(card);
  const mat = keepAliveMat(
    new THREE.MeshStandardMaterial({
      ...(tex ? { map: tex } : { color: 0xffffff }),
      roughness: 0.25,
    }),
  );
  pokerFaceCache.set(key, mat);
  return mat;
}

export class DoudizhuTable3D implements ITabletop3DGame {
  public readonly kind = 'doudizhu' as const;
  public readonly root = new THREE.Group();

  private state: DdzState = createDdzState();
  private mp: TabletopMultiplayerContext | null = null;
  private selectedIds = new Set<number>();
  private hintCursor = 0;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: TabletopCallbacks;
  private matchSeq = 1;
  private startedAt = Date.now();
  private endedAt: number | null = null;

  // 3D 立牌架横划连选状态
  private dragStartIdx: number | null = null;
  private dragEndIdx: number | null = null;
  private dragSelectTarget = true;
  private _raycaster = new THREE.Raycaster();
  private _ndc = new THREE.Vector2();

  private baizeSurface: THREE.Mesh;
  private backMat: THREE.MeshStandardMaterial;
  private kittyGroup = new THREE.Group();
  private playedGroup = new THREE.Group();
  private otherHandsGroup = new THREE.Group();
  private myRackAnchor = new THREE.Group();
  private myHandGroup = new THREE.Group();
  private shockwaveRing: THREE.Mesh;
  private shockwaveMat: THREE.MeshBasicMaterial;
  private shockwaveTimer = 0;
  private tweens: PieceHopTween[] = [];
  private companions = new Map<number, SeatedCompanionHandle>();

  constructor(callbacks: TabletopCallbacks) {
    this.callbacks = callbacks;
    this.root.name = 'table3d_doudizhu';
    this.backMat = getPokerBackMat();

    // 1. 3D 翡翠绒布扑克桌垫 + 鎏金八角镶边
    const baizeMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.85, metalness: 0.04 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.32, metalness: 0.58 });
    const mat = new THREE.Mesh(new THREE.CylinderGeometry(2.12, 2.15, 0.05, 8), baizeMat);
    mat.position.y = 0.025;
    mat.userData.isBaizeSurface = true;
    this.baizeSurface = mat;
    const trim = new THREE.Mesh(
      new THREE.TorusGeometry(2.12, 0.045, 8, 8).rotateX(Math.PI / 2).rotateY(Math.PI / 8),
      trimMat,
    );
    trim.position.y = 0.052;
    this.root.add(mat, trim);

    // 2. 近景红木鎏金 3D 立牌托架（跟随本地玩家座位朝向）
    const rackBase = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.048, 0.16), RACK_WOOD_MAT);
    rackBase.position.set(0, 0.072, 1.72);
    const rackLip = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.024, 0.025), RACK_GOLD_MAT);
    rackLip.position.set(0, 0.1, 1.79);
    this.myRackAnchor.add(rackBase, rackLip, this.myHandGroup);
    this.root.add(this.kittyGroup, this.playedGroup, this.otherHandsGroup, this.myRackAnchor);

    // 3. 炸弹/王炸 3D 金色冲击光环
    this.shockwaveMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.shockwaveRing = new THREE.Mesh(SHOCKWAVE_GEO, this.shockwaveMat);
    this.shockwaveRing.visible = false;
    this.root.add(this.shockwaveRing);

    // 4. 三席圆凳上的四季国风茶友（本地真人或联机真人入座时自动隐藏对应 AI 模型！）
    const skins = ['summer_lotus', 'autumn_maple', 'spring_willow'] as const;
    for (let seat = 0; seat < 3; seat++) {
      const stoolIdx = SEAT_STOOL_MAP[seat];
      const [sx, sz] = getStoolLocalXZ(stoolIdx);
      const comp = createSeatedGuofengCompanion(stoolIdx, sx, sz, skins[seat]);
      this.companions.set(seat, comp);
      this.root.add(comp.group);
    }

    this.rebuildTable3D(false);
    this.advanceAiIfNeeded();
  }

  private get mySeat(): number {
    if (this.mp?.enabled) return this.mp.mySeat;
    return 0;
  }

  private isSeatHuman(seat: number): boolean {
    if (this.mp?.enabled) return this.mp.humanSeats.includes(seat);
    return seat === 0;
  }

  private getSeatName(seat: number): string {
    if (this.mp?.enabled && this.mp.seatNames?.[seat]) {
      return this.mp.seatNames[seat];
    }
    return seat === this.mySeat ? '你' : DEFAULT_SEAT_NAMES[seat] ?? `牌友${seat + 1}`;
  }

  private seatYaw(seat: number): number {
    const stoolIdx = SEAT_STOOL_MAP[((seat % 3) + 3) % 3];
    return -(stoolIdx / 6) * Math.PI * 2;
  }

  private createFlatCardMesh(card: DdzCard, faceUp: boolean): THREE.Mesh {
    const topMat = faceUp ? getPokerFaceMat(card) : this.backMat;
    return new THREE.Mesh(FLAT_CARD_GEO, [
      CARD_EDGE_MAT,
      CARD_EDGE_MAT,
      topMat,
      this.backMat,
      CARD_EDGE_MAT,
      CARD_EDGE_MAT,
    ]);
  }

  private createHeroCardMesh(card: DdzCard, highlighted: boolean): THREE.Mesh {
    const frontMat = getPokerFaceMat(card);
    const edge = highlighted ? CARD_SEL_EDGE_MAT : CARD_EDGE_MAT;
    return new THREE.Mesh(HERO_CARD_GEO, [edge, edge, edge, edge, frontMat, this.backMat]);
  }

  private createAiStandCard(card: DdzCard | null): THREE.Mesh {
    const frontMat = card ? getPokerFaceMat(card) : this.backMat;
    return new THREE.Mesh(AI_STAND_CARD_GEO, [
      CARD_EDGE_MAT,
      CARD_EDGE_MAT,
      CARD_EDGE_MAT,
      CARD_EDGE_MAT,
      frontMat,
      this.backMat,
    ]);
  }

  private clearGroup(g: THREE.Group) {
    while (g.children.length > 0) {
      g.remove(g.children[0]);
    }
  }

  private triggerShockwave(colorHex: number) {
    this.shockwaveRing.position.set(0, 0.085, 0);
    this.shockwaveRing.scale.setScalar(0.5);
    this.shockwaveMat.color.setHex(colorHex);
    this.shockwaveMat.opacity = 0.95;
    this.shockwaveRing.visible = true;
    this.shockwaveTimer = 0.52;
  }

  private rebuildTable3D(animateLatestPlay: boolean) {
    this.tweens.length = 0;
    this.clearGroup(this.kittyGroup);
    this.clearGroup(this.playedGroup);
    this.clearGroup(this.otherHandsGroup);
    this.clearGroup(this.myHandGroup);

    const viewSeat = this.mySeat >= 0 ? this.mySeat : 0;
    const viewYaw = this.seatYaw(viewSeat);

    // 1. 桌面正前方 3 张 3D 地主底牌（叫牌期扣置，定地主后翻面亮出！）
    const kittyRevealed = this.state.phase !== 'bidding';
    const kittyHolder = new THREE.Group();
    kittyHolder.rotation.y = viewYaw;
    this.state.kitty.forEach((card, idx) => {
      const mesh = this.createFlatCardMesh(card, kittyRevealed);
      mesh.position.set((idx - 1) * 0.3, 0.066, -1.28);
      kittyHolder.add(mesh);
    });
    this.kittyGroup.add(kittyHolder);

    // 2. 其他席位面前的 3D 立式扇形暗牌（对局结束时翻开亮牌；观战者看三家皆为暗牌防窥！）
    for (let s = 0; s < 3; s++) {
      if (s === this.mySeat) continue;
      const hand = this.state.hands[s];
      const visibleCnt = Math.min(hand.length, 20);
      const fanAnchor = new THREE.Group();
      fanAnchor.rotation.y = this.seatYaw(s);
      const fan = new THREE.Group();
      fan.position.set(0, 0.19, 1.56);
      fan.rotation.y = Math.PI; // 牌背朝向桌心，牌面朝向该席位自身
      const showFace = this.state.phase === 'ended';
      for (let i = 0; i < visibleCnt; i++) {
        const t = visibleCnt > 1 ? i / (visibleCnt - 1) - 0.5 : 0;
        const c = this.createAiStandCard(showFace ? hand[i] : null);
        c.position.set(t * 0.96, 0, i * 0.002 + Math.abs(t) * 0.06);
        c.rotation.z = -t * 0.22;
        if (showFace) c.rotation.y = Math.PI;
        fan.add(c);
      }
      fanAnchor.add(fan);
      this.otherHandsGroup.add(fanAnchor);
    }

    // 3. 桌面中央 3D 飞出已打牌区（按出牌座位真实飞入桌心！）
    const lp = this.state.lastPlay;
    const lpCards = lp?.pattern.cards ?? [];
    if (lp && lpCards.length > 0) {
      const sYaw = this.seatYaw(lp.seat);
      const dirX = Math.sin(sYaw);
      const dirZ = Math.cos(sYaw);
      const centerX = dirX * 0.42;
      const centerZ = dirZ * 0.42;
      const fromX = dirX * 1.55;
      const fromZ = dirZ * 1.55;

      const playCluster = new THREE.Group();
      playCluster.position.set(centerX, 0.07, centerZ);
      playCluster.rotation.y = viewYaw;
      const n = lpCards.length;
      const spacing = Math.min(0.175, 1.48 / Math.max(1, n));
      lpCards.forEach((card: DdzCard, idx: number) => {
        const mesh = this.createFlatCardMesh(card, true);
        const lx = (idx - (n - 1) / 2) * spacing;
        const ly = idx * 0.0025;
        const lz = (idx % 2) * 0.012;
        mesh.rotation.y = (idx - (n - 1) / 2) * -0.02;
        playCluster.add(mesh);

        if (animateLatestPlay) {
          const localFrom = new THREE.Vector3(fromX - centerX, 0.28, fromZ - centerZ).applyAxisAngle(
            new THREE.Vector3(0, 1, 0),
            -viewYaw,
          );
          mesh.position.copy(localFrom);
          this.tweens.push({
            object: mesh,
            waypoints: [localFrom, new THREE.Vector3(lx, ly, lz)],
            duration: 0.24 + idx * 0.018,
            arcHeight: 0.22,
            elapsed: 0,
          });
        } else {
          mesh.position.set(lx, ly, lz);
        }
      });
      this.playedGroup.add(playCluster);
    }

    // 4. 本地入座玩家专属近景红木 3D 弧形立牌架（直接点选 & 单指横划连选！）
    this.myRackAnchor.visible = this.mySeat >= 0;
    if (this.mySeat >= 0) {
      this.myRackAnchor.rotation.y = this.seatYaw(this.mySeat);
      this.rebuildHeroRackCards();
    }
  }

  private isCardPreviewSelected(idx: number, cardId: number): boolean {
    if (this.dragStartIdx !== null && this.dragEndIdx !== null) {
      const lo = Math.min(this.dragStartIdx, this.dragEndIdx);
      const hi = Math.max(this.dragStartIdx, this.dragEndIdx);
      if (idx >= lo && idx <= hi) {
        return this.dragSelectTarget;
      }
    }
    return this.selectedIds.has(cardId);
  }

  private rebuildHeroRackCards() {
    this.clearGroup(this.myHandGroup);
    if (this.mySeat < 0) return;
    const hand = this.state.hands[this.mySeat] ?? [];
    const m = hand.length;
    if (m === 0) return;

    // 最大总宽严格控制在 <= 1.80m，确保手机 390px 竖屏与桌面端 100% 完整落入视野！
    const spacing = m > 1 ? Math.min(0.112, 1.54 / (m - 1)) : 0;
    hand.forEach((card, idx) => {
      const isSel = this.isCardPreviewSelected(idx, card.id);
      const mesh = this.createHeroCardMesh(card, isSel);
      const offset = idx - (m - 1) / 2;
      const baseY = 0.225;
      const baseZ = 1.66 + idx * 0.0028 - Math.abs(offset) * 0.004;
      mesh.position.set(offset * spacing, isSel ? baseY + 0.088 : baseY, isSel ? baseZ + 0.032 : baseZ);
      mesh.rotation.x = -0.44; // 后仰朝向近景相机，大字花色一目了然！
      mesh.userData.cardId = card.id;
      mesh.userData.handIdx = idx;
      this.myHandGroup.add(mesh);
    });
  }

  private syncSelectionVisuals() {
    if (this.mySeat < 0) return;
    const hand = this.state.hands[this.mySeat] ?? [];
    const m = hand.length;
    const spacing = m > 1 ? Math.min(0.112, 1.54 / (m - 1)) : 0;
    this.myHandGroup.children.forEach((ch) => {
      const mesh = ch as THREE.Mesh;
      const cid = mesh.userData.cardId as number | undefined;
      const idx = mesh.userData.handIdx as number | undefined;
      if (cid === undefined || idx === undefined) return;
      const isSel = this.isCardPreviewSelected(idx, cid);
      const offset = idx - (m - 1) / 2;
      const baseY = 0.225;
      const baseZ = 1.66 + idx * 0.0028 - Math.abs(offset) * 0.004;
      mesh.position.set(offset * spacing, isSel ? baseY + 0.088 : baseY, isSel ? baseZ + 0.032 : baseZ);
      const mats = mesh.material as THREE.Material[];
      const edge = isSel ? CARD_SEL_EDGE_MAT : CARD_EDGE_MAT;
      mats[0] = edge;
      mats[1] = edge;
      mats[2] = edge;
      mats[3] = edge;
    });
  }

  /** 前景 3D 扑克立牌单指按住横划连选（不转镜头，丝滑成顺！） */
  public beginDragSelect(ndcX: number, ndcY: number, camera: THREE.Camera): boolean {
    if (this.mySeat < 0 || this.myHandGroup.children.length === 0) return false;
    this._ndc.set(ndcX, ndcY);
    this._raycaster.setFromCamera(this._ndc, camera);
    const hits = this._raycaster.intersectObjects(this.myHandGroup.children, false);
    if (hits.length === 0) return false;

    const topHit = hits[0].object;
    const idx = topHit.userData.handIdx as number | undefined;
    const cid = topHit.userData.cardId as number | undefined;
    if (idx === undefined || cid === undefined) return false;

    this.dragStartIdx = idx;
    this.dragEndIdx = idx;
    this.dragSelectTarget = !this.selectedIds.has(cid);
    this.callbacks.onPlaySfx?.('card_select');
    this.syncSelectionVisuals();
    return true;
  }

  public updateDragSelect(ndcX: number, ndcY: number, camera: THREE.Camera): void {
    if (this.dragStartIdx === null) return;
    this._ndc.set(ndcX, ndcY);
    this._raycaster.setFromCamera(this._ndc, camera);
    const hits = this._raycaster.intersectObjects(this.myHandGroup.children, false);
    let idx: number | undefined;
    if (hits.length > 0) {
      idx = hits[0].object.userData.handIdx as number | undefined;
    } else if (this.myHandGroup.children.length > 0) {
      // 容错投影：横划手速较快、手指略偏出立牌上下沿时，按屏幕 X 轴吸附到最近的手牌
      const tmpV = new THREE.Vector3();
      let bestDist = 0.14;
      for (const ch of this.myHandGroup.children) {
        const hIdx = ch.userData.handIdx as number | undefined;
        if (hIdx === undefined) continue;
        ch.getWorldPosition(tmpV);
        tmpV.project(camera);
        const dx = Math.abs(tmpV.x - ndcX);
        if (dx < bestDist && Math.abs(tmpV.y - ndcY) < 0.45) {
          bestDist = dx;
          idx = hIdx;
        }
      }
    }
    if (idx !== undefined && idx !== this.dragEndIdx) {
      this.dragEndIdx = idx;
      this.callbacks.onPlaySfx?.('card_select');
      this.syncSelectionVisuals();
    }
  }

  public endDragSelect(): void {
    if (this.dragStartIdx === null || this.dragEndIdx === null) return;
    const hand = this.mySeat >= 0 ? this.state.hands[this.mySeat] ?? [] : [];
    const lo = Math.min(this.dragStartIdx, this.dragEndIdx);
    const hi = Math.max(this.dragStartIdx, this.dragEndIdx);
    for (let i = lo; i <= hi; i++) {
      const card = hand[i];
      if (!card) continue;
      if (this.dragSelectTarget) this.selectedIds.add(card.id);
      else this.selectedIds.delete(card.id);
    }
    this.dragStartIdx = null;
    this.dragEndIdx = null;
    this.syncSelectionVisuals();
    this.callbacks.onHudChange();
  }

  public cancelDragSelect(): void {
    if (this.dragStartIdx === null && this.dragEndIdx === null) return;
    this.dragStartIdx = null;
    this.dragEndIdx = null;
    this.syncSelectionVisuals();
  }

  private clearAiTimer() {
    if (this.aiTimer !== null) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
  }

  private pushMultiplayerIfHost() {
    if (this.mp?.enabled && this.mp.isHost) {
      this.mp.onPushState?.(this.exportState());
    }
  }

  private advanceAiIfNeeded() {
    this.clearAiTimer();
    if (this.state.phase === 'ended') return;
    if (this.mp?.enabled && !this.mp.isHost) return;

    if (this.state.phase === 'bidding' && !this.isSeatHuman(this.state.bidTurn)) {
      this.aiTimer = setTimeout(() => {
        this.aiTimer = null;
        if (this.mp?.enabled && !this.mp.isHost) return;
        if (this.state.phase !== 'bidding' || this.isSeatHuman(this.state.bidTurn)) return;
        const seat = this.state.bidTurn;
        const bid = pickDdzAiBid(this.state, seat);
        const prevRedeal = this.state.redealCount ?? 0;
        const next = applyDdzBid(this.state, seat, bid);
        if (next) {
          this.state = next;
          const comp = this.companions.get(seat);
          if ((next.redealCount ?? 0) > prevRedeal) {
            this.selectedIds.clear();
            this.callbacks.onBanter('🃏 全员不叫，重新洗牌发牌！');
          } else {
            comp?.say(bid === 0 ? '不叫' : `${bid}分！`);
          }
          this.callbacks.onPlaySfx?.('card_select');
          this.rebuildTable3D(false);
          this.pushMultiplayerIfHost();
        }
        this.callbacks.onHudChange();
        this.advanceAiIfNeeded();
      }, 520);
    } else if (this.state.phase === 'playing' && !this.isSeatHuman(this.state.turn)) {
      this.aiTimer = setTimeout(() => {
        this.aiTimer = null;
        if (this.mp?.enabled && !this.mp.isHost) return;
        if (this.state.phase !== 'playing' || this.isSeatHuman(this.state.turn)) return;
        const seat = this.state.turn;
        const playIds = pickDdzAiPlay(this.state, seat);
        const next = applyDdzPlay(this.state, seat, playIds);
        if (next) {
          this.state = next;
          const comp = this.companions.get(seat);
          if (playIds.length === 0) {
            comp?.say('不要');
            this.callbacks.onPlaySfx?.('card_select');
          } else if (next.lastPlay?.pattern.type === 'rocket' || next.lastPlay?.pattern.type === 'bomb') {
            comp?.cheer();
            comp?.say(next.lastPlay.pattern.type === 'rocket' ? '王炸！' : '炸弹！');
            this.triggerShockwave(0xfde047);
            this.callbacks.onPlaySfx?.('bomb');
          } else {
            this.callbacks.onPlaySfx?.('card_play');
          }
          this.rebuildTable3D(playIds.length > 0);
          if (next.phase === 'ended') {
            this.endedAt = Date.now();
            comp?.cheer();
            this.playEndSfx(next);
            this.callbacks.onBanter(next.winnerRole === 'landlord' ? '👑 地主大获全胜！' : '🎉 农民联手翻盘！');
          }
          this.pushMultiplayerIfHost();
        }
        this.callbacks.onHudChange();
        this.advanceAiIfNeeded();
      }, 640);
    }
  }

  private playEndSfx(next: DdzState) {
    const seat = this.mySeat >= 0 ? this.mySeat : 0;
    const myRole = next.landlord === seat ? 'landlord' : 'farmers';
    this.callbacks.onPlaySfx?.(next.winnerRole === myRole ? 'win' : 'lose');
  }

  public getInteractiveObjects(): THREE.Object3D[] {
    return [...this.myHandGroup.children, this.baizeSurface];
  }

  public handleRaycastHit(hitObject: THREE.Object3D): void {
    const cid = hitObject.userData.cardId as number | undefined;
    if (cid !== undefined) {
      this.performAction('toggleCard', cid);
      return;
    }
    // 轻点空白绒布桌面快速取消全部已选手牌
    if (hitObject.userData.isBaizeSurface && this.selectedIds.size > 0) {
      this.selectedIds.clear();
      this.callbacks.onPlaySfx?.('card_select');
      this.syncSelectionVisuals();
      this.callbacks.onHudChange();
    }
  }

  public update(dt: number, elapsed: number): void {
    stepPieceTweens(this.tweens, dt);
    if (this.shockwaveTimer > 0) {
      this.shockwaveTimer = Math.max(0, this.shockwaveTimer - dt);
      const p = 1 - this.shockwaveTimer / 0.52;
      this.shockwaveRing.scale.setScalar(0.5 + p * 3.8);
      this.shockwaveMat.opacity = (1 - p) * 0.9;
      if (this.shockwaveTimer === 0) this.shockwaveRing.visible = false;
    }

    const activeSeat = this.state.phase === 'bidding' ? this.state.bidTurn : this.state.turn;
    for (const [seat, comp] of this.companions.entries()) {
      const showAi = !this.isSeatHuman(seat);
      comp.crown.visible = showAi && this.state.landlord === seat;
      comp.update(dt, elapsed, showAi && this.state.phase !== 'ended' && activeSeat === seat, showAi);
    }
  }

  private buildSettlement(): TabletopSettlementSummary | null {
    if (this.state.phase !== 'ended' || !this.state.winnerRole) return null;
    const seat = this.mySeat >= 0 ? this.mySeat : 0;
    const myRole = this.state.landlord === seat ? 'landlord' : 'farmers';
    const outcome: 'win' | 'lose' = this.state.winnerRole === myRole ? 'win' : 'lose';
    const isLandlordWin = this.state.winnerRole === 'landlord';
    const baseDelta = Math.min(180, 12 * Math.max(1, this.state.multiplier)) * (myRole === 'landlord' ? 2 : 1);

    const badges: string[] = [
      myRole === 'landlord' ? '👑 本局地主' : '🌾 本局农民',
      `🔥 总倍率 ×${this.state.multiplier}`,
    ];
    if (this.state.isSpring) {
      badges.push(isLandlordWin ? '🌸 春天 ×2' : '❄️ 反春 ×2');
    }

    return {
      matchKey: `doudizhu_${this.matchSeq}_${this.state.multiplier}_${this.state.winnerRole}`,
      outcome,
      stamp: this.state.isSpring
        ? isLandlordWin
          ? '春天'
          : '反春'
        : outcome === 'win'
          ? '大胜'
          : '惜败',
      title: isLandlordWin ? '👑 地主大获全胜！' : '🌾 农民联手翻盘！',
      subtitle: `倍率 ×${this.state.multiplier} · 耗时 ${formatMatchDuration(this.startedAt, this.endedAt ?? undefined)}`,
      scoreDelta: outcome === 'win' ? baseDelta : -Math.round(baseDelta * 0.7),
      badges,
      stats: [
        { label: '我的身份', value: myRole === 'landlord' ? '👑 地主' : '🌾 农民' },
        { label: '最终倍率', value: `×${this.state.multiplier}`, highlight: this.state.multiplier >= 4 },
        { label: '剩余手牌', value: `${this.state.hands[seat]?.length ?? 0} 张` },
        { label: '对局用时', value: formatMatchDuration(this.startedAt, this.endedAt ?? undefined) },
      ],
    };
  }

  public getHudData(): Partial<TabletopHudSnapshot> {
    const seat = this.mySeat >= 0 ? this.mySeat : 0;
    const myHand = this.mySeat >= 0 ? this.state.hands[seat] : [];
    const isMyBid = this.mySeat >= 0 && this.state.phase === 'bidding' && this.state.bidTurn === seat;
    const isMyPlay = this.mySeat >= 0 && this.state.phase === 'playing' && this.state.turn === seat;
    const prevToBeat = this.state.lastPlay && this.state.lastPlay.seat !== seat ? this.state.lastPlay.pattern : null;
    const selectedCards = myHand.filter((c) => this.selectedIds.has(c.id));
    const selectedPattern = classifyDoudizhuHand(selectedCards, prevToBeat);
    const canPlaySelected = isMyPlay && !!selectedPattern && canBeatDoudizhu(selectedPattern, prevToBeat);
    const myRoleLabel =
      this.state.landlord === seat ? '👑 地主' : this.state.landlord >= 0 ? '🌾 农民' : '待叫分';

    let turnText = '🃏 牌局进行中';
    if (this.state.phase === 'ended') {
      turnText = this.state.winnerRole === 'landlord' ? '👑 地主获胜！' : '🌾 农民获胜！';
    } else if (isMyBid) {
      turnText = `👑 请叫地主（当前最高 ${this.state.bidHighest} 分）`;
    } else if (isMyPlay) {
      turnText = prevToBeat
        ? `🃏 你的回合 · 压过${prevToBeat.label}（直点/横划 3D 立牌）`
        : '🃏 你的回合 · 直点或横划桌上 3D 立牌出牌';
    } else {
      const who = this.getSeatName(this.state.phase === 'bidding' ? this.state.bidTurn : this.state.turn);
      turnText = `⏳ ${who}${this.state.phase === 'bidding' ? '叫分中…' : '出牌中…'}`;
    }

    const rivalSeats = this.mySeat < 0 ? [0, 1, 2] : [(seat + 2) % 3, (seat + 1) % 3];

    return {
      turnText,
      turnTone: this.state.phase === 'ended' ? 'win' : !isMyBid && !isMyPlay ? 'thinking' : 'normal',
      ruleHint: '直接点选或单指横划红木架 3D 扑克牌即可选牌，点空白桌面取消全选！',
      canUndo: false,
      canHint: isMyPlay,
      settlement: this.buildSettlement(),
      ddz: {
        phase: this.state.phase,
        isMyBid,
        isMyPlay,
        canPass: isMyPlay && !!prevToBeat,
        canPlaySelected,
        selectedCount: selectedCards.length,
        selectedPatternLabel: selectedPattern?.label ?? '',
        myRoleLabel,
        highestBid: this.state.bidHighest,
        multiplier: this.state.multiplier,
        hand: myHand,
        selectedIds: [...this.selectedIds],
        rivals: rivalSeats.map((s) => ({
          seat: s,
          name: this.getSeatName(s),
          count: this.state.hands[s].length,
          isLandlord: this.state.landlord === s,
          active: (this.state.phase === 'playing' ? this.state.turn : this.state.bidTurn) === s,
        })),
        winnerText:
          this.state.phase === 'ended'
            ? `${this.state.winnerRole === 'landlord' ? '👑 地主获胜' : '🌾 农民获胜'}（${this.state.multiplier} 倍）`
            : '',
      },
    };
  }

  public performAction(action: string, payload?: unknown): void {
    const seat = this.mySeat;
    if (action === 'toggleCard' && typeof payload === 'number') {
      if (this.selectedIds.has(payload)) this.selectedIds.delete(payload);
      else this.selectedIds.add(payload);
      this.callbacks.onPlaySfx?.('card_select');
      this.syncSelectionVisuals();
      this.callbacks.onHudChange();
      return;
    }
    if (action === 'setCardSelected' && payload && typeof payload === 'object') {
      const p = payload as { id: number; selected: boolean };
      if (p.selected) this.selectedIds.add(p.id);
      else this.selectedIds.delete(p.id);
      this.syncSelectionVisuals();
      this.callbacks.onHudChange();
      return;
    }
    if (action === 'clearSelection') {
      this.selectedIds.clear();
      this.callbacks.onPlaySfx?.('card_select');
      this.syncSelectionVisuals();
      this.callbacks.onHudChange();
      return;
    }
    if (action === 'hint' && seat >= 0) {
      const prev = this.state.lastPlay && this.state.lastPlay.seat !== seat ? this.state.lastPlay.pattern : null;
      const hints = findDoudizhuHints(this.state.hands[seat], prev);
      if (hints.length === 0) {
        this.selectedIds.clear();
      } else {
        const pick = hints[this.hintCursor % hints.length];
        this.hintCursor++;
        this.selectedIds = new Set(pick.map((c) => c.id));
        this.callbacks.onPlaySfx?.('card_select');
      }
      this.syncSelectionVisuals();
      this.callbacks.onHudChange();
      return;
    }

    if (this.mp?.enabled && !this.mp.isHost) {
      if (action === 'bid') this.mp.onSendAction?.({ action: 'bid', bid: payload });
      else if (action === 'play') {
        const ids = [...this.selectedIds];
        this.selectedIds.clear();
        this.syncSelectionVisuals();
        this.mp.onSendAction?.({ action: 'play', ids });
      } else if (action === 'pass') {
        this.selectedIds.clear();
        this.syncSelectionVisuals();
        this.mp.onSendAction?.({ action: 'pass' });
      } else if (action === 'restart') {
        this.mp.onSendAction?.({ action: 'restart' });
      }
      return;
    }

    if (action === 'bid' && seat >= 0 && (payload === 0 || payload === 1 || payload === 2 || payload === 3)) {
      if (this.state.phase !== 'bidding' || this.state.bidTurn !== seat) return;
      const prevRedeal = this.state.redealCount ?? 0;
      const next = applyDdzBid(this.state, seat, payload);
      if (!next) return;
      this.state = next;
      this.callbacks.onPlaySfx?.('card_select');
      if ((next.redealCount ?? 0) > prevRedeal) {
        this.selectedIds.clear();
        this.callbacks.onBanter('🃏 全员不叫，重新洗牌发牌！');
      } else if (payload === 3) {
        this.callbacks.onBanter('👑 三分抢地主！这把稳了！');
      }
      this.rebuildTable3D(false);
      this.pushMultiplayerIfHost();
      this.callbacks.onHudChange();
      this.advanceAiIfNeeded();
    } else if (action === 'play' && seat >= 0) {
      const ids = [...this.selectedIds];
      const next = applyDdzPlay(this.state, seat, ids);
      if (!next) return;
      const playedPat = next.lastPlay?.pattern;
      this.selectedIds.clear();
      this.hintCursor = 0;
      this.state = next;
      if (playedPat?.type === 'rocket') {
        this.triggerShockwave(0xf43f5e);
        this.callbacks.onPlaySfx?.('bomb');
        this.callbacks.onBanter('🚀 王炸清场！');
      } else if (playedPat?.type === 'bomb') {
        this.triggerShockwave(0xfde047);
        this.callbacks.onPlaySfx?.('bomb');
        this.callbacks.onBanter('💣 炸弹翻倍！');
      } else {
        this.callbacks.onPlaySfx?.('card_play');
      }
      this.rebuildTable3D(true);
      this.pushMultiplayerIfHost();
      if (next.phase === 'ended') {
        this.endedAt = Date.now();
        this.playEndSfx(next);
        this.callbacks.onBanter(next.winnerRole === 'landlord' ? '👑 地主大胜！' : '🎉 农民联手获胜！');
      } else {
        this.advanceAiIfNeeded();
      }
      this.callbacks.onHudChange();
    } else if (action === 'pass' && seat >= 0) {
      const next = applyDdzPlay(this.state, seat, []);
      if (!next) return;
      this.selectedIds.clear();
      this.state = next;
      this.callbacks.onPlaySfx?.('card_select');
      this.rebuildTable3D(false);
      this.pushMultiplayerIfHost();
      this.callbacks.onHudChange();
      this.advanceAiIfNeeded();
    } else if (action === 'restart') {
      this.clearAiTimer();
      this.selectedIds.clear();
      this.hintCursor = 0;
      this.matchSeq++;
      this.startedAt = Date.now();
      this.endedAt = null;
      this.state = createDdzState();
      this.rebuildTable3D(false);
      this.pushMultiplayerIfHost();
      this.callbacks.onHudChange();
      this.advanceAiIfNeeded();
    }
  }

  public setMultiplayerContext(ctx: TabletopMultiplayerContext | null): void {
    this.clearAiTimer();
    this.mp = ctx;
    this.rebuildTable3D(false);
    if (!ctx?.enabled || ctx.isHost) {
      this.advanceAiIfNeeded();
    }
  }

  public exportState(): unknown {
    return {
      ...this.state,
      _syncMeta: {
        matchSeq: this.matchSeq,
        startedAt: this.startedAt,
        endedAt: this.endedAt,
      },
    };
  }

  public importState(snapshot: unknown): void {
    this.clearAiTimer();
    const s = snapshot as (DdzState & { _syncMeta?: { matchSeq?: number; startedAt?: number; endedAt?: number | null } }) | null;
    if (!s || !Array.isArray(s.hands)) return;
    const prevPlay = this.state.lastPlay;
    const prevPhase = this.state.phase;
    const prevRedeal = this.state.redealCount ?? 0;
    const prevMatchSeq = this.matchSeq;
    const animate = !!(s.lastPlay && (!prevPlay || prevPlay.seat !== s.lastPlay.seat || prevPlay.pattern.cards.length !== s.lastPlay.pattern.cards.length));
    this.state = s;
    if (s._syncMeta) {
      if (typeof s._syncMeta.matchSeq === 'number') this.matchSeq = s._syncMeta.matchSeq;
      if (typeof s._syncMeta.startedAt === 'number') this.startedAt = s._syncMeta.startedAt;
      this.endedAt = s._syncMeta.endedAt ?? (s.phase === 'ended' ? (this.endedAt ?? Date.now()) : null);
    } else if (prevPhase !== 'ended' && s.phase === 'ended') {
      this.endedAt = Date.now();
    } else if (s.phase !== 'ended') {
      this.endedAt = null;
    }
    if (this.matchSeq !== prevMatchSeq || (s.redealCount ?? 0) > prevRedeal) {
      this.selectedIds.clear();
    }
    if (this.mySeat >= 0) {
      const validIds = new Set(this.state.hands[this.mySeat].map((c) => c.id));
      for (const id of [...this.selectedIds]) {
        if (!validIds.has(id)) this.selectedIds.delete(id);
      }
    }
    if (animate && s.lastPlay) {
      const pt = s.lastPlay.pattern.type;
      if (pt === 'rocket' || pt === 'bomb') {
        this.triggerShockwave(pt === 'rocket' ? 0xf43f5e : 0xfde047);
        this.callbacks.onPlaySfx?.('bomb');
      } else {
        this.callbacks.onPlaySfx?.('card_play');
      }
    }
    if (prevPhase !== 'ended' && s.phase === 'ended') {
      this.playEndSfx(s);
    }
    this.rebuildTable3D(animate);
  }

  public applyRemoteMove(fromSeat: number, move: unknown): void {
    if (!this.mp?.enabled || !this.mp.isHost) return;
    const m = move as { action?: string; bid?: 0 | 1 | 2 | 3; ids?: number[] };
    if (m?.action === 'restart') {
      this.performAction('restart');
      return;
    }
    if (m?.action === 'bid' && this.state.phase === 'bidding' && this.state.bidTurn === fromSeat && m.bid !== undefined) {
      const prevRedeal = this.state.redealCount ?? 0;
      const next = applyDdzBid(this.state, fromSeat, m.bid);
      if (next) {
        this.state = next;
        if ((next.redealCount ?? 0) > prevRedeal) {
          this.selectedIds.clear();
        }
        this.callbacks.onPlaySfx?.('card_select');
        this.rebuildTable3D(false);
        this.pushMultiplayerIfHost();
        this.callbacks.onHudChange();
        this.advanceAiIfNeeded();
      }
    } else if ((m?.action === 'play' || m?.action === 'pass') && this.state.phase === 'playing' && this.state.turn === fromSeat) {
      const ids = m.action === 'pass' ? [] : (m.ids ?? []);
      const next = applyDdzPlay(this.state, fromSeat, ids);
      if (next) {
        this.state = next;
        if (ids.length === 0) {
          this.callbacks.onPlaySfx?.('card_select');
        } else if (next.lastPlay?.pattern.type === 'rocket' || next.lastPlay?.pattern.type === 'bomb') {
          this.triggerShockwave(0xfde047);
          this.callbacks.onPlaySfx?.('bomb');
        } else {
          this.callbacks.onPlaySfx?.('card_play');
        }
        if (next.phase === 'ended') {
          this.endedAt = Date.now();
          this.playEndSfx(next);
        }
        this.rebuildTable3D(ids.length > 0);
        this.pushMultiplayerIfHost();
        this.callbacks.onHudChange();
        this.advanceAiIfNeeded();
      }
    }
  }

  public dispose(): void {
    this.clearAiTimer();
    for (const c of this.companions.values()) {
      c.dispose();
    }
    this.shockwaveMat.dispose();
    disposeObject3D(this.root);
  }
}
