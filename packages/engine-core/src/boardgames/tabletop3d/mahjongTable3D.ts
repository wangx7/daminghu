import * as THREE from 'three';
import {
  MJ_TILE_META,
  applyMahjongDiscard,
  applyMahjongHumanClaim,
  applyMahjongSelfKong,
  applyMahjongZimo,
  computeVisibleCounts,
  createMahjongState,
  getDiscardTingHints,
  getMahjongTingList,
  getSelfTurnActions,
  pickMahjongAiDiscard,
  type MjClaimOption,
  type MjState,
} from '../engines/mahjongEngine';
import { disposeObject3D } from '../../threeDispose';
import {
  createSeatedAiCompanion,
  keepAliveGeo,
  keepAliveMat,
  stepPieceTweens,
  type PieceHopTween,
} from './boardHelpers';
import { getMahjongTileTexture } from './tileTextures';
import type { ITabletop3DGame, TabletopCallbacks, TabletopHudSnapshot } from './types';

// 3D 立体翡翠玉背 + 象牙牌体麻将牌（平放打牌 & 立放手牌）
const FLAT_TILE_GEO = keepAliveGeo(new THREE.BoxGeometry(0.112, 0.064, 0.148));
const STAND_TILE_GEO = keepAliveGeo(new THREE.BoxGeometry(0.132, 0.175, 0.072));
const WALL_TILE_GEO = keepAliveGeo(new THREE.BoxGeometry(0.105, 0.06, 0.138));
const BEACON_GEO = keepAliveGeo(new THREE.ConeGeometry(0.048, 0.14, 6).rotateX(Math.PI));

const IVORY_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0xf7f2e7, roughness: 0.3 }));
const JADE_BACK_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.24, metalness: 0.12 }));
const BEACON_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.92 }),
);

const faceMatCache = new Map<number, THREE.MeshStandardMaterial>();
function getTileFaceMat(tile: number): THREE.MeshStandardMaterial {
  const cached = faceMatCache.get(tile);
  if (cached) return cached;
  const tex = getMahjongTileTexture(tile);
  const mat = keepAliveMat(
    new THREE.MeshStandardMaterial({
      ...(tex ? { map: tex } : { color: 0xfffdf7 }),
      roughness: 0.25,
    }),
  );
  faceMatCache.set(tile, mat);
  return mat;
}

const SEAT_NAMES = ['你', '东·下家', '北·对家', '西·上家'];

export class MahjongTable3D implements ITabletop3DGame {
  public readonly kind = 'mahjong' as const;
  public readonly root = new THREE.Group();

  private state: MjState = createMahjongState();
  private selectedIdx: number | null = null;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: TabletopCallbacks;

  private wallsGroup = new THREE.Group();
  private riversGroup = new THREE.Group();
  private aiHandsGroup = new THREE.Group();
  private myHandGroup = new THREE.Group();
  private latestBeacon: THREE.Mesh;
  private tweens: PieceHopTween[] = [];
  private buddies: Array<ReturnType<typeof createSeatedAiCompanion>> = [];

  constructor(callbacks: TabletopCallbacks) {
    this.callbacks = callbacks;
    this.root.name = 'table3d_mahjong';

    // 3D 全自动红木翡翠绒布国标麻将机台
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x3b2012, roughness: 0.42, metalness: 0.16 });
    const velvetMat = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.84, metalness: 0.04 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.3, metalness: 0.62 });

    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.08, 3.26), frameMat);
    frame.position.y = 0.02;
    const well = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.05, 2.96), velvetMat);
    well.position.y = 0.05;
    // 桌心小罗盘/升牌盘饰环
    const centerRing = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.22, 24).rotateX(-Math.PI / 2), goldMat);
    centerRing.position.y = 0.078;
    this.root.add(frame, well, centerRing);

    this.latestBeacon = new THREE.Mesh(BEACON_GEO, BEACON_MAT);
    this.latestBeacon.visible = false;
    this.root.add(this.wallsGroup, this.riversGroup, this.aiHandsGroup, this.myHandGroup, this.latestBeacon);

    // 3 位麻将茶友（右·下家、北·对家、左·上家）
    const eastB = createSeatedAiCompanion(0x047857, 0xfde68a, 2.48, 0, true);
    const northB = createSeatedAiCompanion(0x1d4ed8, 0xfde68a, 0, -2.48, true);
    const westB = createSeatedAiCompanion(0xb45309, 0xfef08a, -2.48, 0, true);
    this.buddies = [eastB, northB, westB];
    this.root.add(eastB.group, northB.group, westB.group);

    this.rebuildTable3D(false);
  }

  private createFlatTile(tile: number): THREE.Mesh {
    const face = getTileFaceMat(tile);
    // +y 为牌面，-y 为翡翠绿背
    return new THREE.Mesh(FLAT_TILE_GEO, [IVORY_MAT, IVORY_MAT, face, JADE_BACK_MAT, IVORY_MAT, IVORY_MAT]);
  }

  private createStandingTile(tile: number | null): THREE.Mesh {
    const front = tile !== null ? getTileFaceMat(tile) : IVORY_MAT;
    // +z 为牌面朝向玩家，-z 为翡翠绿背
    return new THREE.Mesh(STAND_TILE_GEO, [IVORY_MAT, IVORY_MAT, IVORY_MAT, IVORY_MAT, front, JADE_BACK_MAT]);
  }

  private clearGroup(g: THREE.Group) {
    while (g.children.length > 0) {
      g.remove(g.children[0]);
    }
  }

  private rebuildTable3D(animateLatestDiscard: boolean) {
    this.tweens.length = 0;
    this.clearGroup(this.wallsGroup);
    this.clearGroup(this.riversGroup);
    this.clearGroup(this.aiHandsGroup);
    this.clearGroup(this.myHandGroup);

    // 1. 四面缩减式 3D 双层牌墙（根据剩余牌墙数量动态展示真实牌垛！）
    const remainingStacks = Math.ceil(this.state.wall.length / 2);
    const perSide = Math.ceil(remainingStacks / 4);
    const wallMatArr = [IVORY_MAT, IVORY_MAT, JADE_BACK_MAT, IVORY_MAT, IVORY_MAT, IVORY_MAT];
    const sideConfigs = [
      { cx: 0, cz: -1.04, rotY: 0 },
      { cx: 1.04, cz: 0, rotY: Math.PI / 2 },
      { cx: 0, cz: 1.04, rotY: Math.PI },
      { cx: -1.04, cz: 0, rotY: -Math.PI / 2 },
    ];
    let leftStacks = remainingStacks;
    for (const sc of sideConfigs) {
      const cnt = Math.min(12, Math.min(perSide, leftStacks));
      leftStacks -= cnt;
      if (cnt <= 0) continue;
      const wg = new THREE.Group();
      wg.position.set(sc.cx, 0.105, sc.cz);
      wg.rotation.y = sc.rotY;
      for (let i = 0; i < cnt; i++) {
        const x = (i - (cnt - 1) / 2) * 0.112;
        const bot = new THREE.Mesh(WALL_TILE_GEO, wallMatArr);
        bot.position.set(x, 0, 0);
        const top = new THREE.Mesh(WALL_TILE_GEO, wallMatArr);
        top.position.set(x, 0.062, 0);
        wg.add(bot, top);
      }
      this.wallsGroup.add(wg);
    }

    // 2. 四家中央 3D 牌河（整齐排列的象牙翡翠牌 + 最新打牌头顶金色光锥！）
    const riverConfigs = [
      { seat: 0, cx: 0, cz: 0.34, rotY: 0, dirZ: 1, fromPos: new THREE.Vector3(0, 0.32, 1.32) },
      { seat: 1, cx: 0.38, cz: 0, rotY: Math.PI / 2, dirZ: 1, fromPos: new THREE.Vector3(1.32, 0.32, 0) },
      { seat: 2, cx: 0, cz: -0.34, rotY: Math.PI, dirZ: 1, fromPos: new THREE.Vector3(0, 0.32, -1.32) },
      { seat: 3, cx: -0.38, cz: 0, rotY: -Math.PI / 2, dirZ: 1, fromPos: new THREE.Vector3(-1.32, 0.32, 0) },
    ];
    this.latestBeacon.visible = false;
    for (const rc of riverConfigs) {
      const discards = this.state.discards[rc.seat];
      const rg = new THREE.Group();
      rg.position.set(rc.cx, 0.108, rc.cz);
      rg.rotation.y = rc.rotY;
      const cols = 6;
      discards.forEach((tile, idx) => {
        const row = Math.floor(idx / cols);
        const col = idx % cols;
        const mesh = this.createFlatTile(tile);
        const lx = (col - (cols - 1) / 2) * 0.12;
        const lz = row * 0.158 * rc.dirZ;
        mesh.position.set(lx, 0, lz);
        rg.add(mesh);

        const isLatest =
          this.state.lastDiscard &&
          this.state.lastDiscard.seat === rc.seat &&
          idx === discards.length - 1;
        if (isLatest) {
          const wp = new THREE.Vector3(lx, 0, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), rc.rotY);
          this.latestBeacon.position.set(rc.cx + wp.x, 0.34, rc.cz + wp.z);
          this.latestBeacon.visible = true;
          if (animateLatestDiscard) {
            const localFrom = rc.fromPos.clone().sub(new THREE.Vector3(rc.cx, 0.108, rc.cz)).applyAxisAngle(new THREE.Vector3(0, 1, 0), -rc.rotY);
            mesh.position.copy(localFrom);
            this.tweens.push({
              object: mesh,
              waypoints: [localFrom, new THREE.Vector3(lx, 0, lz)],
              duration: 0.24,
              arcHeight: 0.2,
              elapsed: 0,
            });
          }
        }
      });
      this.riversGroup.add(rg);
    }

    // 3. 三家 AI 3D 立式手牌 + 吃/碰/杠副露
    const aiSeats = [
      { seat: 1, cx: 1.32, cz: 0, rotY: -Math.PI / 2 },
      { seat: 2, cx: 0, cz: -1.32, rotY: 0 },
      { seat: 3, cx: -1.32, cz: 0, rotY: Math.PI / 2 },
    ];
    for (const as of aiSeats) {
      const hg = new THREE.Group();
      hg.position.set(as.cx, 0.165, as.cz);
      hg.rotation.y = as.rotY;
      const count = this.state.hands[as.seat].length;
      const showFace = this.state.phase === 'ended';
      for (let i = 0; i < count; i++) {
        const t = this.createStandingTile(showFace ? this.state.hands[as.seat][i] : null);
        t.position.set((i - (count - 1) / 2) * 0.136, 0, 0);
        hg.add(t);
      }
      // 副露平铺在手牌右侧
      let mx = (count * 0.5 + 1.1) * 0.136;
      for (const meld of this.state.melds[as.seat]) {
        for (const mt of meld.tiles) {
          const ft = this.createFlatTile(mt);
          ft.position.set(mx, -0.055, 0.08);
          hg.add(ft);
          mx += 0.118;
        }
        mx += 0.04;
      }
      this.aiHandsGroup.add(hg);
    }

    // 4. 你面前桌沿的真实 3D 立式可点选麻将手牌 + 副露（直接点击 3D 麻将牌即可预选/打出！）
    const myHand = this.state.hands[0];
    myHand.forEach((tile, idx) => {
      const mesh = this.createStandingTile(tile);
      const isSel = this.selectedIdx === idx;
      const drawGap = myHand.length % 3 === 2 && idx === myHand.length - 1 ? 0.08 : 0;
      mesh.position.set(
        (idx - (myHand.length - 1) / 2) * 0.144 + drawGap,
        isSel ? 0.25 : 0.168,
        1.34,
      );
      mesh.rotation.x = -0.26;
      mesh.userData.handIdx = idx;
      this.myHandGroup.add(mesh);
    });

    let myMeldX = -1.25;
    for (const meld of this.state.melds[0]) {
      for (const mt of meld.tiles) {
        const ft = this.createFlatTile(mt);
        ft.position.set(myMeldX, 0.11, 1.15);
        this.myHandGroup.add(ft);
        myMeldX += 0.118;
      }
      myMeldX += 0.05;
    }
  }

  private syncSelectedTileHeight() {
    for (const ch of this.myHandGroup.children) {
      const idx = ch.userData.handIdx as number | undefined;
      if (idx === undefined) continue;
      ch.position.y = this.selectedIdx === idx ? 0.25 : 0.168;
    }
  }

  private clearAiTimer() {
    if (this.aiTimer !== null) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
  }

  private stepAiTurns() {
    this.clearAiTimer();
    if (this.state.phase !== 'playing' || this.state.turn === 0) return;
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      const seat = this.state.turn;
      const selfAct = getSelfTurnActions(this.state, seat);
      if (selfAct.canZimo) {
        const won = applyMahjongZimo(this.state, seat);
        if (won) {
          this.state = won;
          this.rebuildTable3D(false);
          this.callbacks.onBanter(`🀄 ${SEAT_NAMES[seat]} 自摸胡牌！`);
        }
        this.callbacks.onHudChange();
        return;
      }
      if (selfAct.anKongTiles.length > 0) {
        const k = applyMahjongSelfKong(this.state, seat, selfAct.anKongTiles[0]);
        if (k) {
          this.state = k;
          this.rebuildTable3D(false);
          this.callbacks.onHudChange();
          this.stepAiTurns();
          return;
        }
      }
      const discardTile = pickMahjongAiDiscard(this.state, seat);
      const next = applyMahjongDiscard(this.state, seat, discardTile);
      if (next) {
        this.state = next;
        this.rebuildTable3D(true);
      }
      this.callbacks.onHudChange();
      this.stepAiTurns();
    }, 560);
  }

  private commitDiscard(idx: number) {
    const tile = this.state.hands[0][idx];
    if (tile === undefined) return;
    const next = applyMahjongDiscard(this.state, 0, tile);
    this.selectedIdx = null;
    if (!next) return;
    this.state = next;
    this.rebuildTable3D(true);
    this.callbacks.onHudChange();
    this.stepAiTurns();
  }

  public getInteractiveObjects(): THREE.Object3D[] {
    return this.myHandGroup.children.filter((ch) => ch.userData.handIdx !== undefined);
  }

  public handleRaycastHit(hitObject: THREE.Object3D): void {
    const idx = hitObject.userData.handIdx as number | undefined;
    if (idx === undefined) return;
    this.performAction('tapTile', idx);
  }

  public update(dt: number, elapsed: number): void {
    stepPieceTweens(this.tweens, dt);
    if (this.latestBeacon.visible) {
      this.latestBeacon.position.y = 0.32 + Math.sin(elapsed * 5.2) * 0.04;
      this.latestBeacon.rotation.y = elapsed * 2.4;
    }
    this.buddies.forEach((b, i) => {
      const seat = i + 1;
      b.group.position.y = b.baseY + Math.sin(elapsed * 2.0 + i * 1.1) * 0.03;
      b.turnHalo.visible = this.state.phase === 'playing' && this.state.turn === seat;
    });
  }

  public getHudData(): Partial<TabletopHudSnapshot> {
    const myHand = this.state.hands[0];
    const isMyTurn = this.state.phase === 'playing' && this.state.turn === 0;
    const selfAct = getSelfTurnActions(this.state, 0);
    const discardTingMap = isMyTurn ? getDiscardTingHints(this.state, 0) : new Map<number, ReturnType<typeof getMahjongTingList>>();
    let currentTingList: ReturnType<typeof getMahjongTingList> = [];
    if (this.selectedIdx !== null && isMyTurn) {
      const t = myHand[this.selectedIdx];
      if (t !== undefined && discardTingMap.has(t)) currentTingList = discardTingMap.get(t)!;
    } else if (myHand.length + this.state.melds[0].length * 3 === 13) {
      currentTingList = getMahjongTingList(myHand, this.state.melds[0], computeVisibleCounts(this.state, 0));
    }

    let turnText = this.state.lastActionNote || '🀄 牌局进行中';
    if (this.state.phase === 'ended') {
      turnText = this.state.winnerSeat === null ? '🀄 荒庄流局' : `🏆 ${SEAT_NAMES[this.state.winnerSeat]} 胡牌！`;
    } else if (this.state.phase === 'claiming' && this.state.lastDiscard) {
      turnText = `✨ ${SEAT_NAMES[this.state.lastDiscard.seat]} 打出 ${MJ_TILE_META[this.state.lastDiscard.tile].fullName}`;
    } else if (isMyTurn) {
      turnText = '🀄 轮到你出牌（点 3D 麻将牌或下方牌条）';
    } else {
      turnText = `🤖 ${SEAT_NAMES[this.state.turn]} 摸打中…`;
    }

    return {
      turnText,
      turnTone: this.state.phase === 'ended' ? 'win' : this.state.phase === 'claiming' ? 'danger' : !isMyTurn ? 'thinking' : 'normal',
      ruleHint: '136 张国标休闲麻将 · 轻点 3D 牌抬起预览，再点打出防手滑',
      canUndo: false,
      mj: {
        phase: this.state.phase,
        isMyTurn,
        wallCount: this.state.wall.length,
        hand: myHand,
        selectedIdx: this.selectedIdx,
        meldsCount: this.state.melds[0].length,
        canZimo: isMyTurn && selfAct.canZimo,
        anKongTiles: isMyTurn ? selfAct.anKongTiles : [],
        addKongTiles: isMyTurn ? selfAct.addKongTiles : [],
        discardTingTileSet: [...discardTingMap.keys()],
        currentTingList,
        claimOptions: this.state.pendingClaims,
        claimTile: this.state.phase === 'claiming' && this.state.lastDiscard ? this.state.lastDiscard.tile : null,
        claimFromName: this.state.lastDiscard ? SEAT_NAMES[this.state.lastDiscard.seat] : '',
        rivals: [
          { seat: 3, name: '西·上家', count: this.state.hands[3].length, active: this.state.turn === 3 },
          { seat: 2, name: '北·对家', count: this.state.hands[2].length, active: this.state.turn === 2 },
          { seat: 1, name: '东·下家', count: this.state.hands[1].length, active: this.state.turn === 1 },
        ],
        winnerText:
          this.state.phase === 'ended'
            ? this.state.winnerSeat === null
              ? '牌墙摸尽 · 荒庄流局'
              : `🏆 ${SEAT_NAMES[this.state.winnerSeat]} ${this.state.winType === 'zimo' ? '自摸胡牌' : '荣和胡牌'}！`
            : '',
        fanBreakdown: this.state.fanResult?.fans ?? [],
        totalFan: this.state.fanResult?.totalFan ?? 0,
      },
    };
  }

  public performAction(action: string, payload?: unknown): void {
    if (action === 'tapTile' && typeof payload === 'number') {
      if (this.state.phase !== 'playing' || this.state.turn !== 0) return;
      if (this.selectedIdx === payload) {
        this.commitDiscard(payload);
      } else {
        this.selectedIdx = payload;
        this.syncSelectedTileHeight();
        this.callbacks.onHudChange();
      }
    } else if (action === 'discardSelected' && this.selectedIdx !== null) {
      if (this.state.phase !== 'playing' || this.state.turn !== 0) return;
      this.commitDiscard(this.selectedIdx);
    } else if (action === 'zimo') {
      const next = applyMahjongZimo(this.state, 0);
      if (!next) return;
      this.state = next;
      this.selectedIdx = null;
      this.rebuildTable3D(false);
      this.callbacks.onBanter(`🀄 自摸胡啦！共 ${next.fanResult?.totalFan ?? 1} 番！`);
      this.callbacks.onHudChange();
    } else if (action === 'selfKong' && typeof payload === 'number') {
      const next = applyMahjongSelfKong(this.state, 0, payload);
      if (!next) return;
      this.state = next;
      this.selectedIdx = null;
      this.rebuildTable3D(false);
      this.callbacks.onBanter('✨ 开杠摸岭上牌！');
      this.callbacks.onHudChange();
    } else if (action === 'claim') {
      const opt = (payload as MjClaimOption | null) ?? null;
      const next = applyMahjongHumanClaim(this.state, opt);
      if (!next) return;
      this.state = next;
      this.selectedIdx = null;
      this.rebuildTable3D(false);
      if (opt?.kind === 'hu') this.callbacks.onBanter(`🎉 荣和胡牌！共 ${next.fanResult?.totalFan ?? 1} 番！`);
      else if (opt?.kind === 'pong') this.callbacks.onBanter('✨ 碰！');
      else if (opt?.kind === 'kong') this.callbacks.onBanter('🔥 明杠！');
      else if (opt?.kind === 'chow') this.callbacks.onBanter('🀄 吃！');
      this.callbacks.onHudChange();
      this.stepAiTurns();
    } else if (action === 'restart') {
      this.clearAiTimer();
      this.selectedIdx = null;
      this.state = createMahjongState();
      this.rebuildTable3D(false);
      this.callbacks.onHudChange();
    }
  }

  public dispose(): void {
    this.clearAiTimer();
    disposeObject3D(this.root);
  }
}
