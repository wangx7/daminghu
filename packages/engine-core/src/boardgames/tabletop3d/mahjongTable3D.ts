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
  createSeatedGuofengCompanion,
  formatMatchDuration,
  keepAliveGeo,
  keepAliveMat,
  stepPieceTweens,
  type PieceHopTween,
  type SeatedCompanionHandle,
} from './boardHelpers';
import { getMahjongTileTexture } from './tileTextures';
import type {
  ITabletop3DGame,
  TabletopCallbacks,
  TabletopHudSnapshot,
  TabletopMultiplayerContext,
  TabletopSettlementSummary,
} from './types';

// 3D 立体翡翠玉背 + 象牙牌体麻将牌（平放河牌、他家暗立牌 & 近景大号可交互立牌）
const FLAT_TILE_GEO = keepAliveGeo(new THREE.BoxGeometry(0.112, 0.064, 0.148));
const AI_STAND_TILE_GEO = keepAliveGeo(new THREE.BoxGeometry(0.126, 0.17, 0.072));
const HERO_TILE_GEO = keepAliveGeo(new THREE.BoxGeometry(0.124, 0.184, 0.08));
const WALL_TILE_GEO = keepAliveGeo(new THREE.BoxGeometry(0.105, 0.06, 0.138));
const BEACON_GEO = keepAliveGeo(new THREE.ConeGeometry(0.048, 0.14, 6).rotateX(Math.PI));
const TING_PIP_GEO = keepAliveGeo(new THREE.OctahedronGeometry(0.024));
const DICE_GEO = keepAliveGeo(new THREE.BoxGeometry(0.054, 0.054, 0.054));

const IVORY_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0xf7f2e7, roughness: 0.28 }));
const HERO_SEL_IVORY_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: new THREE.Color(0xd97706),
    emissiveIntensity: 0.32,
    roughness: 0.24,
  }),
);
const JADE_BACK_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.22, metalness: 0.14 }));
const BEACON_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.92 }),
);
const TING_PIP_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 0.75,
    roughness: 0.2,
  }),
);
const RACK_WOOD_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.36, metalness: 0.16 }));
const RACK_GOLD_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.26, metalness: 0.68 }));

const faceMatCache = new Map<number, THREE.MeshStandardMaterial>();
function getTileFaceMat(tile: number): THREE.MeshStandardMaterial {
  const cached = faceMatCache.get(tile);
  if (cached) return cached;
  const tex = getMahjongTileTexture(tile);
  const mat = keepAliveMat(
    new THREE.MeshStandardMaterial({
      ...(tex ? { map: tex } : { color: 0xfffdf7 }),
      roughness: 0.22,
    }),
  );
  faceMatCache.set(tile, mat);
  return mat;
}

const DEFAULT_SEAT_NAMES = ['你', '东·下家', '北·对家', '西·上家'];
// 四家在 boardMount 局部系的东南西北圆凳坐标（r = 3.95m，与 HuxinMagicArena quad4 严丝合缝！）
const CARDINAL_SEAT_POS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 3.95, 0],
  [3.95, 0, Math.PI * 0.5],
  [0, -3.95, Math.PI],
  [-3.95, 0, -Math.PI * 0.5],
];

export class MahjongTable3D implements ITabletop3DGame {
  public readonly kind = 'mahjong' as const;
  public readonly root = new THREE.Group();

  private state: MjState = createMahjongState();
  private mp: TabletopMultiplayerContext | null = null;
  private selectedIdx: number | null = null;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: TabletopCallbacks;
  private matchSeq = 1;
  private startedAt = Date.now();
  private endedAt: number | null = null;

  // 3D 立牌尺手指横划滑牌预览状态（滑牌看听牌，再点打出，绝不误转镜头！）
  private dragInitialSelectedIdx: number | null = null;
  private dragCurrentIdx: number | null = null;
  private dragMovedTile = false;
  private _raycaster = new THREE.Raycaster();
  private _ndc = new THREE.Vector2();

  private wallsGroup = new THREE.Group();
  private riversGroup = new THREE.Group();
  private otherHandsGroup = new THREE.Group();
  private myRackAnchor = new THREE.Group();
  private myHandGroup = new THREE.Group();
  private myDecorGroup = new THREE.Group();
  private latestBeacon: THREE.Mesh;
  private dicePair: [THREE.Mesh, THREE.Mesh];
  private diceSpinTimer = 0.72;
  private tweens: PieceHopTween[] = [];
  private companions = new Map<number, SeatedCompanionHandle>();

  constructor(callbacks: TabletopCallbacks) {
    this.callbacks = callbacks;
    this.root.name = 'table3d_mahjong';

    // 1. 3D 全自动红木翡翠绒布国标麻将机台
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x3b2012, roughness: 0.42, metalness: 0.16 });
    const velvetMat = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.84, metalness: 0.04 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.3, metalness: 0.62 });

    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.32, 0.08, 3.32), frameMat);
    frame.position.y = 0.02;
    const well = new THREE.Mesh(new THREE.BoxGeometry(3.04, 0.05, 3.04), velvetMat);
    well.position.y = 0.05;
    const centerPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.016, 0.46),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.3 }),
    );
    centerPlate.position.y = 0.076;
    const centerRing = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.21, 24).rotateX(-Math.PI / 2), goldMat);
    centerRing.position.y = 0.086;
    this.root.add(frame, well, centerPlate, centerRing);

    // 2. 桌心罗盘上的两枚 3D 象牙红点骰子（开局真实骨碌旋转！）
    const diceMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.22 });
    const d1 = new THREE.Mesh(DICE_GEO, diceMat);
    const d2 = new THREE.Mesh(DICE_GEO, diceMat);
    d1.position.set(-0.048, 0.112, -0.02);
    d2.position.set(0.052, 0.112, 0.028);
    this.dicePair = [d1, d2];
    this.root.add(d1, d2);

    // 3. 近景温润红木实木立牌尺（正对本地玩家视角，摆放 14 张大号立体象牙翡翠麻将牌！）
    const rackWood = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.044, 0.13), RACK_WOOD_MAT);
    rackWood.position.set(0, 0.094, 1.48);
    const rackGold = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.02, 0.022), RACK_GOLD_MAT);
    rackGold.position.set(0, 0.118, 1.54);
    this.myRackAnchor.add(rackWood, rackGold, this.myHandGroup, this.myDecorGroup);

    this.latestBeacon = new THREE.Mesh(BEACON_GEO, BEACON_MAT);
    this.latestBeacon.visible = false;
    this.root.add(
      this.wallsGroup,
      this.riversGroup,
      this.otherHandsGroup,
      this.myRackAnchor,
      this.latestBeacon,
    );

    // 4. 东南西北四张红木圆凳上的四季国风茶友（绝不穿桌，精准坐于 r = 3.95m 圆凳上！）
    const skins = ['summer_lotus', 'spring_willow', 'winter_snow', 'autumn_maple'] as const;
    for (let s = 0; s < 4; s++) {
      const [sx, sz] = CARDINAL_SEAT_POS[s];
      const comp = createSeatedGuofengCompanion(s, sx, sz, skins[s]);
      this.companions.set(s, comp);
      this.root.add(comp.group);
    }

    this.rebuildTable3D(false);
  }

  private get mySeat(): number {
    if (this.mp?.enabled) return this.mp.mySeat;
    return 0;
  }

  private get humanSeats(): readonly number[] {
    if (this.mp?.enabled && this.mp.humanSeats.length > 0) return this.mp.humanSeats;
    return [0];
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

  private createFlatTile(tile: number): THREE.Mesh {
    const face = getTileFaceMat(tile);
    return new THREE.Mesh(FLAT_TILE_GEO, [IVORY_MAT, IVORY_MAT, face, JADE_BACK_MAT, IVORY_MAT, IVORY_MAT]);
  }

  private createAiStandingTile(): THREE.Mesh {
    // 暗立牌：背面朝向桌心（翡翠绿背），正面象牙朝向持牌者自己
    return new THREE.Mesh(AI_STAND_TILE_GEO, [
      IVORY_MAT,
      IVORY_MAT,
      IVORY_MAT,
      IVORY_MAT,
      IVORY_MAT,
      JADE_BACK_MAT,
    ]);
  }

  private createHeroTile(tile: number, selected: boolean): THREE.Mesh {
    const face = getTileFaceMat(tile);
    const body = selected ? HERO_SEL_IVORY_MAT : IVORY_MAT;
    return new THREE.Mesh(HERO_TILE_GEO, [body, body, body, body, face, JADE_BACK_MAT]);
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
    this.clearGroup(this.otherHandsGroup);
    this.clearGroup(this.myHandGroup);
    this.clearGroup(this.myDecorGroup);

    // 1. 四面缩减式 3D 双层牌墙
    const remainingStacks = Math.ceil(this.state.wall.length / 2);
    const perSide = Math.ceil(remainingStacks / 4);
    const wallMatArr = [IVORY_MAT, IVORY_MAT, JADE_BACK_MAT, IVORY_MAT, IVORY_MAT, IVORY_MAT];
    const sideConfigs = [
      { cx: 0, cz: -1.0, rotY: 0 },
      { cx: 1.0, cz: 0, rotY: Math.PI / 2 },
      { cx: 0, cz: 1.0, rotY: Math.PI },
      { cx: -1.0, cz: 0, rotY: -Math.PI / 2 },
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
        const x = (i - (cnt - 1) / 2) * 0.11;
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
      { seat: 0, cx: 0, cz: 0.34, rotY: 0, fromPos: new THREE.Vector3(0, 0.34, 1.42) },
      { seat: 1, cx: 0.36, cz: 0, rotY: Math.PI / 2, fromPos: new THREE.Vector3(1.42, 0.34, 0) },
      { seat: 2, cx: 0, cz: -0.34, rotY: Math.PI, fromPos: new THREE.Vector3(0, 0.34, -1.42) },
      { seat: 3, cx: -0.36, cz: 0, rotY: -Math.PI / 2, fromPos: new THREE.Vector3(-1.42, 0.34, 0) },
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
        const lx = (col - (cols - 1) / 2) * 0.118;
        const lz = row * 0.155;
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
            const localFrom = rc.fromPos
              .clone()
              .sub(new THREE.Vector3(rc.cx, 0.108, rc.cz))
              .applyAxisAngle(new THREE.Vector3(0, 1, 0), -rc.rotY);
            mesh.position.copy(localFrom);
            this.tweens.push({
              object: mesh,
              waypoints: [localFrom, new THREE.Vector3(lx, 0, lz)],
              duration: 0.25,
              arcHeight: 0.22,
              elapsed: 0,
            });
          }
        }
      });
      this.riversGroup.add(rg);
    }

    // 3. 其余三家（或观战视角下四家）3D 立式暗牌墙 + 吃/碰/杠副露（结算时全部推倒亮明！）
    for (let s = 0; s < 4; s++) {
      if (s === this.mySeat && this.state.phase !== 'ended') continue;
      const [, , seatYaw] = CARDINAL_SEAT_POS[s];
      const seatAnchor = new THREE.Group();
      seatAnchor.rotation.y = seatYaw;

      const hg = new THREE.Group();
      hg.position.set(0, 0.162, 1.36);
      const hand = this.state.hands[s];
      const count = hand.length;
      const showFace = this.state.phase === 'ended';

      for (let i = 0; i < count; i++) {
        if (showFace) {
          const ft = this.createFlatTile(hand[i]);
          ft.position.set((i - (count - 1) / 2) * 0.118, -0.05, 0);
          hg.add(ft);
        } else {
          const st = this.createAiStandingTile();
          st.position.set((i - (count - 1) / 2) * 0.13, 0, 0);
          hg.add(st);
        }
      }

      let mx = (count * 0.5 + 0.9) * 0.125;
      for (const meld of this.state.melds[s]) {
        for (const mt of meld.tiles) {
          const ft = this.createFlatTile(mt);
          ft.position.set(mx, -0.052, -0.06);
          hg.add(ft);
          mx += 0.116;
        }
        mx += 0.036;
      }
      seatAnchor.add(hg);
      this.otherHandsGroup.add(seatAnchor);
    }

    // 4. 本地玩家专属近景红木立牌尺 + 14 张大号立体象牙麻将牌（轻点抬起预览听牌，再点抛入牌河！）
    const showHeroRack = this.mySeat >= 0 && this.state.phase !== 'ended';
    this.myRackAnchor.visible = showHeroRack;
    if (showHeroRack) {
      const [, , myYaw] = CARDINAL_SEAT_POS[this.mySeat];
      this.myRackAnchor.rotation.y = myYaw;
      this.rebuildHeroHandAndMelds();
    }
  }

  private rebuildHeroHandAndMelds() {
    this.clearGroup(this.myHandGroup);
    this.clearGroup(this.myDecorGroup);
    if (this.mySeat < 0) return;

    const seat = this.mySeat;
    const myHand = this.state.hands[seat];
    const isMyTurn = this.state.phase === 'playing' && this.state.turn === seat;
    const tingMap = isMyTurn ? getDiscardTingHints(this.state, seat) : new Map<number, unknown>();

    // 严控总宽 <= 1.80m，桌面端与手机 390px 竖屏均 100% 清晰落入前缘且两侧留足呼吸边距！
    const stepX = 0.125;
    myHand.forEach((tile, idx) => {
      const isSel = this.selectedIdx === idx;
      const mesh = this.createHeroTile(tile, isSel);
      const hasDrawnSlot = myHand.length % 3 === 2 && idx === myHand.length - 1;
      const drawGap = hasDrawnSlot ? 0.046 : 0;
      const x = (idx - (myHand.length - 1) / 2) * stepX + drawGap;
      const baseY = 0.21;
      const baseZ = 1.44;
      mesh.position.set(x, isSel ? baseY + 0.088 : baseY, isSel ? baseZ - 0.025 : baseZ);
      mesh.rotation.x = -0.42; // 牌面向近景相机微微后仰，字体与数字角标超清正对视线！
      mesh.userData.handIdx = idx;
      this.myHandGroup.add(mesh);

      // 若打出该张牌即可进入「听牌」，在 3D 麻将牌顶端悬浮一枚金色菱形听牌灵珠！
      if (tingMap.has(tile)) {
        const pip = new THREE.Mesh(TING_PIP_GEO, TING_PIP_MAT);
        pip.position.set(x, (isSel ? baseY + 0.088 : baseY) + 0.145, baseZ - 0.02);
        pip.userData.forHandIdx = idx;
        this.myDecorGroup.add(pip);
      }
    });

    // 本地已吃/碰/杠的副露整齐码放在红木立牌尺左前方
    let myMeldX = -1.24;
    for (const meld of this.state.melds[seat]) {
      for (const mt of meld.tiles) {
        const ft = this.createFlatTile(mt);
        ft.position.set(myMeldX, 0.11, 1.18);
        this.myDecorGroup.add(ft);
        myMeldX += 0.116;
      }
      myMeldX += 0.045;
    }
  }

  private syncSelectedTileVisual() {
    const baseY = 0.21;
    const baseZ = 1.44;
    for (const ch of this.myHandGroup.children) {
      const mesh = ch as THREE.Mesh;
      const idx = mesh.userData.handIdx as number | undefined;
      if (idx === undefined) continue;
      const isSel = this.selectedIdx === idx;
      mesh.position.y = isSel ? baseY + 0.088 : baseY;
      mesh.position.z = isSel ? baseZ - 0.025 : baseZ;
      const mats = mesh.material as THREE.Material[];
      const body = isSel ? HERO_SEL_IVORY_MAT : IVORY_MAT;
      mats[0] = body;
      mats[1] = body;
      mats[2] = body;
      mats[3] = body;
    }
    for (const ch of this.myDecorGroup.children) {
      const forIdx = ch.userData.forHandIdx as number | undefined;
      if (forIdx !== undefined) {
        ch.position.y = (this.selectedIdx === forIdx ? baseY + 0.088 : baseY) + 0.145;
      }
    }
  }

  /** 前景 3D 红木立牌尺单指按住横划滑牌预览（滑过实时抬牌看听牌，再点同一张即抛入牌河，绝不误转镜头！） */
  public beginDragSelect(ndcX: number, ndcY: number, camera: THREE.Camera): boolean {
    if (
      this.mySeat < 0 ||
      this.state.phase !== 'playing' ||
      this.state.turn !== this.mySeat ||
      this.myHandGroup.children.length === 0
    ) {
      return false;
    }
    this._ndc.set(ndcX, ndcY);
    this._raycaster.setFromCamera(this._ndc, camera);
    const hits = this._raycaster.intersectObjects(this.myHandGroup.children, false);
    if (hits.length === 0) return false;

    const idx = hits[0].object.userData.handIdx as number | undefined;
    if (idx === undefined) return false;

    this.dragInitialSelectedIdx = this.selectedIdx;
    this.dragCurrentIdx = idx;
    this.dragMovedTile = false;
    if (this.selectedIdx !== idx) {
      this.selectedIdx = idx;
      this.callbacks.onPlaySfx?.('tile_select');
      this.syncSelectedTileVisual();
      this.callbacks.onHudChange();
    }
    return true;
  }

  public updateDragSelect(ndcX: number, ndcY: number, camera: THREE.Camera): void {
    if (this.dragCurrentIdx === null) return;
    this._ndc.set(ndcX, ndcY);
    this._raycaster.setFromCamera(this._ndc, camera);
    const hits = this._raycaster.intersectObjects(this.myHandGroup.children, false);
    let idx: number | undefined;
    if (hits.length > 0) {
      idx = hits[0].object.userData.handIdx as number | undefined;
    } else if (this.myHandGroup.children.length > 0) {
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
    if (idx !== undefined && idx !== this.dragCurrentIdx) {
      this.dragCurrentIdx = idx;
      this.dragMovedTile = true;
      this.selectedIdx = idx;
      this.callbacks.onPlaySfx?.('tile_select');
      this.syncSelectedTileVisual();
      this.callbacks.onHudChange();
    }
  }

  public endDragSelect(): void {
    if (this.dragCurrentIdx === null) return;
    const idx = this.dragCurrentIdx;
    const shouldDiscard = !this.dragMovedTile && this.dragInitialSelectedIdx === idx;
    this.dragInitialSelectedIdx = null;
    this.dragCurrentIdx = null;
    this.dragMovedTile = false;
    if (shouldDiscard) {
      this.commitDiscard(idx);
    }
  }

  public cancelDragSelect(): void {
    this.dragInitialSelectedIdx = null;
    this.dragCurrentIdx = null;
    this.dragMovedTile = false;
  }

  private playEndSfx(next: MjState) {
    if (next.winnerSeat === null) {
      this.callbacks.onPlaySfx?.('draw');
    } else {
      const mySeat = this.mySeat >= 0 ? this.mySeat : 0;
      this.callbacks.onPlaySfx?.(next.winnerSeat === mySeat ? 'win' : 'lose');
    }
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

  private stepAiTurns() {
    this.clearAiTimer();
    if (this.mp?.enabled && !this.mp.isHost) return;
    // 若挂起鸣牌的真人玩家刚离座或断线，由房主自动代过并继续顺延，杜绝 claiming 阶段死锁
    if (this.state.phase === 'claiming') {
      const cSeat = this.state.claimSeat;
      if (cSeat !== null && !this.isSeatHuman(cSeat)) {
        const next = applyMahjongHumanClaim(this.state, null, this.humanSeats, cSeat);
        if (next !== this.state) {
          this.state = next;
          if (next.phase === 'ended') {
            this.endedAt = Date.now();
            this.playEndSfx(next);
          }
          this.rebuildTable3D(false);
          this.pushMultiplayerIfHost();
          this.callbacks.onHudChange();
          this.stepAiTurns();
        }
      }
      return;
    }
    if (this.state.phase !== 'playing') return;
    if (this.isSeatHuman(this.state.turn)) return;

    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      if (this.mp?.enabled && !this.mp.isHost) return;
      if (this.state.phase !== 'playing' || this.isSeatHuman(this.state.turn)) return;
      const seat = this.state.turn;
      const comp = this.companions.get(seat);
      const selfAct = getSelfTurnActions(this.state, seat);
      if (selfAct.canZimo) {
        const won = applyMahjongZimo(this.state, seat);
        if (won) {
          this.state = won;
          this.endedAt = Date.now();
          comp?.cheer();
          comp?.say('自摸胡啦！');
          this.playEndSfx(won);
          this.rebuildTable3D(false);
          this.callbacks.onBanter(`🀄 ${this.getSeatName(seat)} 自摸胡牌！`);
          this.pushMultiplayerIfHost();
        }
        this.callbacks.onHudChange();
        return;
      }
      if (selfAct.anKongTiles.length > 0) {
        const k = applyMahjongSelfKong(this.state, seat, selfAct.anKongTiles[0]);
        if (k) {
          this.state = k;
          comp?.say('暗杠！');
          this.callbacks.onPlaySfx?.('meld');
          this.rebuildTable3D(false);
          this.pushMultiplayerIfHost();
          this.callbacks.onHudChange();
          this.stepAiTurns();
          return;
        }
      }
      const discardTile = pickMahjongAiDiscard(this.state, seat);
      const next = applyMahjongDiscard(this.state, seat, discardTile, this.humanSeats);
      if (next) {
        this.state = next;
        this.callbacks.onPlaySfx?.('tile_discard');
        if (next.phase === 'ended') {
          this.endedAt = Date.now();
          this.playEndSfx(next);
        }
        this.rebuildTable3D(true);
        this.pushMultiplayerIfHost();
      }
      this.callbacks.onHudChange();
      this.stepAiTurns();
    }, 560);
  }

  private commitDiscard(idx: number) {
    const seat = this.mySeat;
    if (seat < 0) return;
    const tile = this.state.hands[seat]?.[idx];
    if (tile === undefined) return;

    if (this.mp?.enabled && !this.mp.isHost) {
      this.selectedIdx = null;
      this.syncSelectedTileVisual();
      this.mp.onSendAction?.({ action: 'discard', tile });
      return;
    }

    const next = applyMahjongDiscard(this.state, seat, tile, this.humanSeats);
    this.selectedIdx = null;
    if (!next) return;
    this.state = next;
    this.callbacks.onPlaySfx?.('tile_discard');
    if (next.phase === 'ended') {
      this.endedAt = Date.now();
      this.playEndSfx(next);
    }
    this.rebuildTable3D(true);
    this.pushMultiplayerIfHost();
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
    if (this.diceSpinTimer > 0) {
      this.diceSpinTimer = Math.max(0, this.diceSpinTimer - dt);
      const spin = this.diceSpinTimer * 18;
      this.dicePair[0].rotation.set(spin, spin * 1.3, 0);
      this.dicePair[1].rotation.set(-spin * 1.1, spin, spin * 0.7);
    }
    if (this.latestBeacon.visible) {
      this.latestBeacon.position.y = 0.32 + Math.sin(elapsed * 5.2) * 0.04;
      this.latestBeacon.rotation.y = elapsed * 2.4;
    }
    for (const ch of this.myDecorGroup.children) {
      if (ch.userData.forHandIdx !== undefined) {
        ch.rotation.y = elapsed * 2.6;
      }
    }
    for (const [seat, comp] of this.companions.entries()) {
      const showAi = !this.isSeatHuman(seat);
      comp.update(dt, elapsed, showAi && this.state.phase === 'playing' && this.state.turn === seat, showAi);
    }
  }

  private buildSettlement(): TabletopSettlementSummary | null {
    if (this.state.phase !== 'ended') return null;
    const mySeat = this.mySeat >= 0 ? this.mySeat : 0;
    const isDraw = this.state.winnerSeat === null;
    const outcome: 'win' | 'lose' | 'draw' = isDraw ? 'draw' : this.state.winnerSeat === mySeat ? 'win' : 'lose';
    const totalFan = this.state.fanResult?.totalFan ?? 0;
    const fans = this.state.fanResult?.fans ?? [];
    const winLabel = isDraw ? '荒庄流局' : this.state.winType === 'zimo' ? '自摸胡牌' : '荣和点炮';

    const badges: string[] = [];
    if (isDraw) {
      badges.push('🀄 牌墙摸尽');
    } else {
      for (const f of fans.slice(0, 4)) {
        badges.push(`${f.name} +${f.score}番`);
      }
      if (badges.length === 0) badges.push(`✨ ${Math.max(1, totalFan)} 番胡牌`);
    }

    const delta = isDraw ? 4 : outcome === 'win' ? Math.min(200, 18 + totalFan * 6) : -Math.min(120, 12 + totalFan * 3);

    return {
      matchKey: `mahjong_${this.matchSeq}_${this.state.wall.length}_${this.state.winnerSeat ?? 'draw'}`,
      outcome,
      stamp: isDraw ? '荒庄' : outcome === 'win' ? (this.state.winType === 'zimo' ? '自摸' : '荣和') : '惜败',
      title: isDraw
        ? '🀄 牌墙摸尽 · 荒庄流局'
        : `🏆 ${this.getSeatName(this.state.winnerSeat!)} ${winLabel}！`,
      subtitle: `${isDraw ? '四家言和' : `共 ${Math.max(1, totalFan)} 番`} · 耗时 ${formatMatchDuration(this.startedAt, this.endedAt ?? undefined)}`,
      scoreDelta: delta,
      badges,
      stats: [
        { label: '胡牌方式', value: winLabel, highlight: outcome === 'win' },
        { label: '总番数', value: isDraw ? '0 番' : `${Math.max(1, totalFan)} 番`, highlight: totalFan >= 8 },
        { label: '剩余牌墙', value: `${this.state.wall.length} 张` },
        { label: '对局用时', value: formatMatchDuration(this.startedAt, this.endedAt ?? undefined) },
      ],
    };
  }

  public getHudData(): Partial<TabletopHudSnapshot> {
    const seat = this.mySeat >= 0 ? this.mySeat : 0;
    const myHand = this.mySeat >= 0 ? this.state.hands[seat] : [];
    const isMyTurn = this.mySeat >= 0 && this.state.phase === 'playing' && this.state.turn === seat;
    const claimSeat = this.state.claimSeat ?? 0;
    const isMyClaim = this.mySeat >= 0 && this.state.phase === 'claiming' && claimSeat === this.mySeat;
    const selfAct = this.mySeat >= 0 ? getSelfTurnActions(this.state, seat) : { canZimo: false, anKongTiles: [], addKongTiles: [] };
    const discardTingMap = isMyTurn ? getDiscardTingHints(this.state, seat) : new Map<number, ReturnType<typeof getMahjongTingList>>();
    let currentTingList: ReturnType<typeof getMahjongTingList> = [];
    if (this.selectedIdx !== null && isMyTurn) {
      const t = myHand[this.selectedIdx];
      if (t !== undefined && discardTingMap.has(t)) currentTingList = discardTingMap.get(t)!;
    } else if (this.mySeat >= 0 && myHand.length + this.state.melds[seat].length * 3 === 13) {
      currentTingList = getMahjongTingList(myHand, this.state.melds[seat], computeVisibleCounts(this.state, seat));
    }

    let turnText = this.state.lastActionNote || '🀄 牌局进行中';
    if (this.state.phase === 'ended') {
      turnText = this.state.winnerSeat === null ? '🀄 荒庄流局' : `🏆 ${this.getSeatName(this.state.winnerSeat)} 胡牌！`;
    } else if (this.state.phase === 'claiming' && this.state.lastDiscard) {
      turnText = isMyClaim
        ? `✨ ${this.getSeatName(this.state.lastDiscard.seat)} 打出 ${MJ_TILE_META[this.state.lastDiscard.tile].fullName} · 请鸣牌或过`
        : `⏳ 等待 ${this.getSeatName(claimSeat)} 响应鸣牌…`;
    } else if (isMyTurn) {
      turnText =
        this.selectedIdx !== null && myHand[this.selectedIdx] !== undefined
          ? `🀄 已抬起「${MJ_TILE_META[myHand[this.selectedIdx]].fullName}」· 再点该 3D 牌或点打出即入河`
          : '🀄 轮到你出牌 · 点选或横划红木尺上的 3D 麻将牌！';
    } else {
      turnText = `⏳ ${this.getSeatName(this.state.turn)} 摸打中…`;
    }

    const rivalSeats = this.mySeat < 0 ? [0, 1, 2, 3] : [(seat + 3) % 4, (seat + 2) % 4, (seat + 1) % 4];

    return {
      turnText,
      turnTone: this.state.phase === 'ended' ? 'win' : isMyClaim ? 'danger' : !isMyTurn ? 'thinking' : 'normal',
      ruleHint: '单指横划或轻点红木牌尺 3D 象牙麻将牌抬起看听牌（金钻可听），再点同一张即抛入牌河！',
      canUndo: false,
      canHint: isMyTurn,
      settlement: this.buildSettlement(),
      mj: {
        phase: this.state.phase,
        isMyTurn,
        isMyClaim,
        wallCount: this.state.wall.length,
        hand: myHand,
        selectedIdx: this.selectedIdx,
        meldsCount: this.mySeat >= 0 ? this.state.melds[seat].length : 0,
        canZimo: isMyTurn && selfAct.canZimo,
        anKongTiles: isMyTurn ? selfAct.anKongTiles : [],
        addKongTiles: isMyTurn ? selfAct.addKongTiles : [],
        discardTingTileSet: [...discardTingMap.keys()],
        currentTingList,
        claimOptions: isMyClaim ? this.state.pendingClaims : [],
        claimTile: this.state.phase === 'claiming' && this.state.lastDiscard ? this.state.lastDiscard.tile : null,
        claimFromName: this.state.lastDiscard ? this.getSeatName(this.state.lastDiscard.seat) : '',
        rivals: rivalSeats.map((s) => ({
          seat: s,
          name: this.getSeatName(s),
          count: this.state.hands[s].length,
          active: this.state.turn === s,
        })),
        winnerText:
          this.state.phase === 'ended'
            ? this.state.winnerSeat === null
              ? '牌墙摸尽 · 荒庄流局'
              : `🏆 ${this.getSeatName(this.state.winnerSeat)} ${this.state.winType === 'zimo' ? '自摸胡牌' : '荣和胡牌'}！`
            : '',
        fanBreakdown: this.state.fanResult?.fans ?? [],
        totalFan: this.state.fanResult?.totalFan ?? 0,
      },
    };
  }

  public performAction(action: string, payload?: unknown): void {
    const seat = this.mySeat;
    if (action === 'tapTile' && typeof payload === 'number') {
      if (seat < 0 || this.state.phase !== 'playing' || this.state.turn !== seat) return;
      if (this.selectedIdx === payload) {
        this.commitDiscard(payload);
      } else {
        this.selectedIdx = payload;
        this.callbacks.onPlaySfx?.('tile_select');
        this.syncSelectedTileVisual();
        this.callbacks.onHudChange();
      }
      return;
    }
    if (action === 'hint') {
      if (seat < 0 || this.state.phase !== 'playing' || this.state.turn !== seat) return;
      const recTile = pickMahjongAiDiscard(this.state, seat);
      const idx = this.state.hands[seat]?.indexOf(recTile) ?? -1;
      if (idx >= 0) {
        this.selectedIdx = idx;
        this.callbacks.onPlaySfx?.('tile_select');
        this.syncSelectedTileVisual();
        this.callbacks.onHudChange();
      }
      return;
    }
    if (action === 'discardSelected' && this.selectedIdx !== null) {
      if (seat < 0 || this.state.phase !== 'playing' || this.state.turn !== seat) return;
      this.commitDiscard(this.selectedIdx);
      return;
    }

    if (this.mp?.enabled && !this.mp.isHost) {
      if (action === 'zimo') this.mp.onSendAction?.({ action: 'zimo' });
      else if (action === 'selfKong') this.mp.onSendAction?.({ action: 'selfKong', tile: payload });
      else if (action === 'claim') this.mp.onSendAction?.({ action: 'claim', opt: payload });
      else if (action === 'restart') this.mp.onSendAction?.({ action: 'restart' });
      return;
    }

    if (action === 'zimo' && seat >= 0) {
      const next = applyMahjongZimo(this.state, seat);
      if (!next) return;
      this.state = next;
      this.endedAt = Date.now();
      this.selectedIdx = null;
      this.playEndSfx(next);
      this.rebuildTable3D(false);
      this.pushMultiplayerIfHost();
      this.callbacks.onBanter(`🀄 自摸胡啦！共 ${next.fanResult?.totalFan ?? 1} 番！`);
      this.callbacks.onHudChange();
    } else if (action === 'selfKong' && seat >= 0 && typeof payload === 'number') {
      const next = applyMahjongSelfKong(this.state, seat, payload);
      if (!next) return;
      this.state = next;
      this.selectedIdx = null;
      this.callbacks.onPlaySfx?.('meld');
      this.rebuildTable3D(false);
      this.pushMultiplayerIfHost();
      this.callbacks.onBanter('✨ 开杠摸岭上牌！');
      this.callbacks.onHudChange();
    } else if (action === 'claim' && seat >= 0) {
      const opt = (payload as MjClaimOption | null) ?? null;
      const next = applyMahjongHumanClaim(this.state, opt, this.humanSeats, seat);
      if (!next) return;
      this.state = next;
      this.selectedIdx = null;
      if (next.phase === 'ended') {
        this.endedAt = Date.now();
        this.playEndSfx(next);
      } else if (opt) {
        this.callbacks.onPlaySfx?.('meld');
      } else {
        this.callbacks.onPlaySfx?.('tile_select');
      }
      this.rebuildTable3D(false);
      this.pushMultiplayerIfHost();
      if (opt?.kind === 'hu') this.callbacks.onBanter(`🎉 荣和胡牌！共 ${next.fanResult?.totalFan ?? 1} 番！`);
      else if (opt?.kind === 'pong') this.callbacks.onBanter('✨ 碰！');
      else if (opt?.kind === 'kong') this.callbacks.onBanter('🔥 明杠！');
      else if (opt?.kind === 'chow') this.callbacks.onBanter('🀄 吃！');
      this.callbacks.onHudChange();
      this.stepAiTurns();
    } else if (action === 'restart') {
      this.clearAiTimer();
      this.selectedIdx = null;
      this.matchSeq++;
      this.startedAt = Date.now();
      this.endedAt = null;
      this.diceSpinTimer = 0.72;
      this.state = createMahjongState();
      this.rebuildTable3D(false);
      this.pushMultiplayerIfHost();
      this.callbacks.onHudChange();
      this.stepAiTurns();
    }
  }

  public setMultiplayerContext(ctx: TabletopMultiplayerContext | null): void {
    this.clearAiTimer();
    this.mp = ctx;
    this.rebuildTable3D(false);
    if (!ctx?.enabled || ctx.isHost) {
      this.stepAiTurns();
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
    const s = snapshot as (MjState & { _syncMeta?: { matchSeq?: number; startedAt?: number; endedAt?: number | null } }) | null;
    if (!s || !Array.isArray(s.hands)) return;
    const prevDisc = this.state.lastDiscard;
    const prevPhase = this.state.phase;
    const animate = !!(s.lastDiscard && (!prevDisc || prevDisc.seat !== s.lastDiscard.seat || prevDisc.tile !== s.lastDiscard.tile));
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
    if (animate) {
      this.callbacks.onPlaySfx?.('tile_discard');
    }
    if (prevPhase !== 'ended' && s.phase === 'ended') {
      this.playEndSfx(s);
    }
    this.selectedIdx = null;
    this.rebuildTable3D(animate);
  }

  public applyRemoteMove(fromSeat: number, move: unknown): void {
    if (!this.mp?.enabled || !this.mp.isHost) return;
    const m = move as { action?: string; tile?: number; opt?: MjClaimOption | null };
    if (m?.action === 'restart') {
      this.performAction('restart');
      return;
    }
    if (m?.action === 'discard' && this.state.phase === 'playing' && this.state.turn === fromSeat && typeof m.tile === 'number') {
      const next = applyMahjongDiscard(this.state, fromSeat, m.tile, this.humanSeats);
      if (next) {
        this.state = next;
        this.callbacks.onPlaySfx?.('tile_discard');
        if (next.phase === 'ended') {
          this.endedAt = Date.now();
          this.playEndSfx(next);
        }
        this.rebuildTable3D(true);
        this.pushMultiplayerIfHost();
        this.callbacks.onHudChange();
        this.stepAiTurns();
      }
    } else if (m?.action === 'claim' && this.state.phase === 'claiming') {
      const next = applyMahjongHumanClaim(this.state, m.opt ?? null, this.humanSeats, fromSeat);
      if (next && next !== this.state) {
        this.state = next;
        if (next.phase === 'ended') {
          this.endedAt = Date.now();
          this.playEndSfx(next);
        } else if (m.opt) {
          this.callbacks.onPlaySfx?.('meld');
        }
        this.rebuildTable3D(false);
        this.pushMultiplayerIfHost();
        this.callbacks.onHudChange();
        this.stepAiTurns();
      }
    } else if (m?.action === 'zimo' && this.state.phase === 'playing' && this.state.turn === fromSeat) {
      const next = applyMahjongZimo(this.state, fromSeat);
      if (next) {
        this.state = next;
        this.endedAt = Date.now();
        this.playEndSfx(next);
        this.rebuildTable3D(false);
        this.pushMultiplayerIfHost();
        this.callbacks.onHudChange();
      }
    } else if (m?.action === 'selfKong' && this.state.phase === 'playing' && this.state.turn === fromSeat && typeof m.tile === 'number') {
      const next = applyMahjongSelfKong(this.state, fromSeat, m.tile);
      if (next) {
        this.state = next;
        this.callbacks.onPlaySfx?.('meld');
        this.rebuildTable3D(false);
        this.pushMultiplayerIfHost();
        this.callbacks.onHudChange();
      }
    }
  }

  public dispose(): void {
    this.clearAiTimer();
    for (const c of this.companions.values()) {
      c.dispose();
    }
    disposeObject3D(this.root);
  }
}
