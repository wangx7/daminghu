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
import {
  getCardTableFeltTexture,
  getPokerBackTexture,
  getPokerCardTexture,
} from './cardTextures';
import { getTableBadgeTexture } from './tableStatusTextures';
import {
  VOX_CARD_AI_GEO,
  VOX_CARD_FLAT_GEO,
  VOX_CARD_HERO_GEO,
  VOX_CARD_RIM_MAT,
  VOX_CARD_SEL_RIM_MAT,
  buildVoxelKittyTrayMesh,
  buildVoxelRackMesh,
} from './voxelCardGeo';
import type {
  ITabletop3DGame,
  TabletopCallbacks,
  TabletopHudSnapshot,
  TabletopMultiplayerContext,
  TabletopSettlementSummary,
} from './types';

const SHOCKWAVE_GEO = keepAliveGeo(new THREE.RingGeometry(0.22, 0.38, 32).rotateX(-Math.PI / 2));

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
      ...(tex ? { map: tex, emissiveMap: tex } : { color: 0xffffff }),
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.2,
      roughness: 0.34,
      metalness: 0.02,
    }),
  );
  pokerFaceCache.set(key, mat);
  return mat;
}

const ddzBadgeMatCache = new Map<string, THREE.SpriteMaterial>();
function getDdzStatusBadgeMat(text: string): THREE.SpriteMaterial {
  const cached = ddzBadgeMatCache.get(text);
  if (cached) return cached;
  const isPass = text === '不要' || text === '不叫';
  const isLandlord = text.includes('地主') || text.includes('3分');
  const tex = getTableBadgeTexture(
    text,
    isLandlord ? 'rgba(180, 83, 9, 0.9)' : isPass ? 'rgba(30, 41, 59, 0.88)' : 'rgba(15, 76, 58, 0.9)',
    isLandlord ? '#fde047' : isPass ? '#94a3b8' : '#34d399',
    isLandlord ? '#fef9c3' : isPass ? '#cbd5e1' : '#ecfdf5',
  );
  const mat = keepAliveMat(
    new THREE.SpriteMaterial({
      ...(tex ? { map: tex } : { color: 0xfde047 }),
      transparent: true,
      depthWrite: false,
    }),
  );
  ddzBadgeMatCache.set(text, mat);
  return mat;
}

const KEY_CARD_RANKS: ReadonlyArray<{ rank: number; label: string; total: number }> = [
  { rank: 17, label: '大王', total: 1 },
  { rank: 16, label: '小王', total: 1 },
  { rank: 15, label: '2', total: 4 },
  { rank: 14, label: 'A', total: 4 },
  { rank: 13, label: 'K', total: 4 },
];

export class DoudizhuTable3D implements ITabletop3DGame {
  public readonly kind = 'doudizhu' as const;
  public readonly root = new THREE.Group();

  private state: DdzState = createDdzState();
  private mp: TabletopMultiplayerContext | null = null;
  private selectedIds = new Set<number>();
  private playedCardIds = new Set<number>();
  private playedRankCounts = new Map<number, number>();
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
  private statusBadgesGroup = new THREE.Group();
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

    // 1. 3D 典雅八角紫檀镶金丝绒扑克牌桌（高清放射状墨绿绒布 + 温润暗金细镶边）
    const baizeSideMat = new THREE.MeshStandardMaterial({ color: 0x3a2013, roughness: 0.42, metalness: 0.14 });
    const feltTex = getCardTableFeltTexture();
    const baizeTopMat = new THREE.MeshStandardMaterial({
      ...(feltTex ? { map: feltTex, emissiveMap: feltTex } : { color: 0x115238 }),
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.14,
      roughness: 0.88,
      metalness: 0.02,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xc89d4c, roughness: 0.28, metalness: 0.64 });
    const mat = new THREE.Mesh(new THREE.CylinderGeometry(2.12, 2.16, 0.05, 8), baizeSideMat);
    mat.position.y = 0.025;
    mat.userData.isBaizeSurface = true;
    const feltCap = new THREE.Mesh(
      new THREE.CircleGeometry(2.1, 8).rotateX(-Math.PI / 2).rotateY(Math.PI / 8),
      baizeTopMat,
    );
    feltCap.position.y = 0.0515;
    feltCap.userData.isBaizeSurface = true;
    this.baizeSurface = feltCap;
    const trim = new THREE.Mesh(
      new THREE.TorusGeometry(2.13, 0.036, 10, 8).rotateX(Math.PI / 2).rotateY(Math.PI / 8),
      trimMat,
    );
    trim.position.y = 0.052;
    this.root.add(mat, feltCap, trim);

    // 2. 近景紫檀鎏金 3D 体素立牌架（跟随本地玩家座位朝向）
    const voxelRack = buildVoxelRackMesh(3.26);
    voxelRack.position.set(0, 0.074, 1.61);
    this.myRackAnchor.add(voxelRack, this.myHandGroup);
    this.root.add(this.kittyGroup, this.playedGroup, this.statusBadgesGroup, this.otherHandsGroup, this.myRackAnchor);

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
    return new THREE.Mesh(VOX_CARD_FLAT_GEO, [VOX_CARD_RIM_MAT, topMat, this.backMat]);
  }

  private createHeroCardMesh(card: DdzCard, highlighted: boolean): THREE.Mesh {
    const frontMat = getPokerFaceMat(card);
    const rim = highlighted ? VOX_CARD_SEL_RIM_MAT : VOX_CARD_RIM_MAT;
    return new THREE.Mesh(VOX_CARD_HERO_GEO, [rim, frontMat, this.backMat]);
  }

  private createAiStandCard(card: DdzCard | null): THREE.Mesh {
    const frontMat = card ? getPokerFaceMat(card) : this.backMat;
    return new THREE.Mesh(VOX_CARD_AI_GEO, [VOX_CARD_RIM_MAT, frontMat, this.backMat]);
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

  private recordPlayedCards(cards: readonly DdzCard[] | undefined) {
    if (!cards || cards.length === 0) return;
    for (const c of cards) {
      if (this.playedCardIds.has(c.id)) continue;
      this.playedCardIds.add(c.id);
      this.playedRankCounts.set(c.rank, (this.playedRankCounts.get(c.rank) ?? 0) + 1);
    }
  }

  private resetCardCounter() {
    this.playedCardIds.clear();
    this.playedRankCounts.clear();
  }

  private rebuildTable3D(animateLatestPlay: boolean) {
    this.tweens.length = 0;
    this.dragStartIdx = null;
    this.dragEndIdx = null;
    this.clearGroup(this.kittyGroup);
    this.clearGroup(this.playedGroup);
    this.clearGroup(this.statusBadgesGroup);
    this.clearGroup(this.otherHandsGroup);
    this.clearGroup(this.myHandGroup);

    const viewSeat = this.mySeat >= 0 ? this.mySeat : 0;
    const viewYaw = this.seatYaw(viewSeat);

    // 1. 桌面正前方 3 张 3D 地主底牌 + 青玉鎏金体素托匣（叫牌期扣置，定地主后翻面亮出！）
    const kittyRevealed = this.state.phase !== 'bidding';
    const kittyHolder = new THREE.Group();
    kittyHolder.rotation.y = viewYaw;
    const kittyTray = buildVoxelKittyTrayMesh();
    kittyTray.position.set(0, 0.058, -1.28);
    kittyHolder.add(kittyTray);
    this.state.kitty.forEach((card, idx) => {
      const mesh = this.createFlatCardMesh(card, kittyRevealed);
      mesh.position.set((idx - 1) * 0.3, 0.082, -1.28);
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

      // 席位前方 3D 状态浮标（移至内侧高悬，绝不遮挡对手扇形手牌！）
      const rawAct = this.state.lastTableActions?.[s] ?? '';
      const badgeText =
        rawAct ||
        (this.state.phase === 'playing' && this.state.landlord === s ? '👑 地主' : '');
      if (badgeText) {
        const sYaw = this.seatYaw(s);
        const sp = new THREE.Sprite(getDdzStatusBadgeMat(badgeText));
        sp.scale.set(0.5, 0.21, 1);
        sp.position.set(Math.sin(sYaw) * 0.94, 0.54, Math.cos(sYaw) * 0.94);
        this.statusBadgesGroup.add(sp);
      }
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

    hand.forEach((card, idx) => {
      const mesh = this.createHeroCardMesh(card, this.selectedIds.has(card.id));
      mesh.rotation.x = -0.72;
      mesh.userData.cardId = card.id;
      mesh.userData.handIdx = idx;
      this.myHandGroup.add(mesh);
    });
    this.syncSelectionVisuals();
  }

  private syncSelectionVisuals() {
    if (this.mySeat < 0) return;
    const hand = this.state.hands[this.mySeat] ?? [];
    const m = hand.length;
    const spacing = m > 1 ? Math.min(0.202, 3.12 / (m - 1)) : 0;
    this.myHandGroup.children.forEach((ch) => {
      const mesh = ch as THREE.Mesh;
      const cid = mesh.userData.cardId as number | undefined;
      const idx = mesh.userData.handIdx as number | undefined;
      if (cid === undefined || idx === undefined) return;
      const isSel = this.isCardPreviewSelected(idx, cid);
      const offset = idx - (m - 1) / 2;
      // 沿牌面方向抬起选牌，避免遮住相邻牌的角标。
      const lift = isSel ? 0.14 : 0;
      mesh.position.set(
        offset * spacing,
        0.27 + offset * 0.005 + lift,
        1.51 + offset * 0.004 - lift * 0.88,
      );
      const mats = mesh.material as THREE.Material[];
      mats[0] = isSel ? VOX_CARD_SEL_RIM_MAT : VOX_CARD_RIM_MAT;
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
            this.resetCardCounter();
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
          if (playIds.length > 0) this.recordPlayedCards(next.lastPlay?.pattern.cards);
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
    const canBeatAny = !isMyPlay || !prevToBeat || findDoudizhuHints(myHand, prevToBeat).length > 0;
    const myRoleLabel =
      this.state.landlord === seat ? '👑 地主' : this.state.landlord >= 0 ? '🌾 农民' : '待叫分';

    // 公平记牌器：仅基于总牌数 - 己方手牌 - 已明牌打出记录（绝不偷看对手暗牌）
    const remainingKeyCards = KEY_CARD_RANKS.map(({ rank, label, total }) => {
      const inMine = myHand.filter((c) => c.rank === rank).length;
      const played = this.playedRankCounts.get(rank) ?? 0;
      return { label, count: Math.max(0, total - inMine - played) };
    });

    let turnText = '🃏 牌局进行中';
    if (this.state.phase === 'ended') {
      turnText = this.state.winnerRole === 'landlord' ? '👑 地主获胜！' : '🌾 农民获胜！';
    } else if (isMyBid) {
      turnText = `👑 当前最高 ${this.state.bidHighest} 分 · 请选择更高分或不叫`;
    } else if (isMyPlay) {
      turnText = !canBeatAny
        ? `🃏 要不起（${prevToBeat?.label ?? '上家'}）· 请点「不要」`
        : prevToBeat
          ? `🃏 你的回合 · 压过${prevToBeat.label}`
          : '🃏 你的回合 · 点选或横划选牌';
    } else {
      const who = this.getSeatName(this.state.phase === 'bidding' ? this.state.bidTurn : this.state.turn);
      turnText = `⏳ ${who}${this.state.phase === 'bidding' ? '叫分中…' : '出牌中…'}`;
    }

    const rivalSeats = this.mySeat < 0 ? [0, 1, 2] : [(seat + 2) % 3, (seat + 1) % 3];

    return {
      turnText,
      turnTone: this.state.phase === 'ended' ? 'win' : !isMyBid && !isMyPlay ? 'thinking' : !canBeatAny ? 'danger' : 'normal',
      ruleHint: '横划选牌 · 轻点桌面取消选择',
      canUndo: false,
      canHint: isMyPlay,
      settlement: this.buildSettlement(),
      ddz: {
        phase: this.state.phase,
        isMyBid,
        isMyPlay,
        canPass: isMyPlay && !!prevToBeat,
        canBeatAny,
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
          lastAction: this.state.lastTableActions?.[s] ?? '',
        })),
        remainingKeyCards,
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
        if (prev) this.callbacks.onBanter('🃏 当前手牌压不过上家，建议点「不要」');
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
        this.resetCardCounter();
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
      this.recordPlayedCards(playedPat?.cards);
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
      this.resetCardCounter();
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
      kind: 'doudizhu',
      ...this.state,
      _syncMeta: {
        matchSeq: this.matchSeq,
        startedAt: this.startedAt,
        endedAt: this.endedAt,
        playedCardIds: Array.from(this.playedCardIds),
      },
    };
  }

  public importState(snapshot: unknown): void {
    this.clearAiTimer();
    if (!snapshot || typeof snapshot !== 'object') return;
    const s = snapshot as (DdzState & {
      kind?: string;
      _syncMeta?: { matchSeq?: number; startedAt?: number; endedAt?: number | null; playedCardIds?: number[] };
    });
    if (s.kind && s.kind !== 'doudizhu') return;
    if (!Array.isArray(s.hands) || s.hands.length !== 3 || !Array.isArray(s.kitty)) return;
    const prevPlay = this.state.lastPlay;
    const prevPhase = this.state.phase;
    const prevRedeal = this.state.redealCount ?? 0;
    const prevMatchSeq = this.matchSeq;
    const prevCardSig = prevPlay ? prevPlay.pattern.cards.map((c) => c.id).join(',') : '';
    const nextCardSig = s.lastPlay ? s.lastPlay.pattern.cards.map((c) => c.id).join(',') : '';
    const animate = !!(s.lastPlay && (!prevPlay || prevPlay.seat !== s.lastPlay.seat || prevCardSig !== nextCardSig));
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
      this.resetCardCounter();
    }
    if (animate && s.lastPlay) {
      this.recordPlayedCards(s.lastPlay.pattern.cards);
    }
    const myHand = this.mySeat >= 0 ? this.state.hands[this.mySeat] : null;
    if (Array.isArray(myHand)) {
      const validIds = new Set(myHand.map((c) => c.id));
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
    if (!move || typeof move !== 'object') return;
    const m = move as { action?: string; bid?: unknown; ids?: unknown };
    if (m.action === 'restart') {
      if (this.state.phase === 'ended') this.performAction('restart');
      return;
    }
    if (
      m.action === 'bid' &&
      this.state.phase === 'bidding' &&
      this.state.bidTurn === fromSeat &&
      (m.bid === 0 || m.bid === 1 || m.bid === 2 || m.bid === 3)
    ) {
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
    } else if ((m.action === 'play' || m.action === 'pass') && this.state.phase === 'playing' && this.state.turn === fromSeat) {
      if (m.action === 'play' && (!Array.isArray(m.ids) || !m.ids.every((id) => typeof id === 'number' && Number.isInteger(id)))) {
        return;
      }
      const ids: number[] = m.action === 'pass' ? [] : (m.ids as number[]);
      const next = applyDdzPlay(this.state, fromSeat, ids);
      if (next) {
        this.state = next;
        if (ids.length > 0) this.recordPlayedCards(next.lastPlay?.pattern.cards);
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
