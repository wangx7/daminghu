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
import {
  getMahjongCompassBaseTexture,
  getMahjongTileTexture,
  getMahjongWoodTableTexture,
} from './mahjongTextures';
import { getTableBadgeTexture } from './tableStatusTextures';
import {
  VOX_DICE_GEO,
  VOX_DICE_MAT,
  VOX_MJ_AI_STAND_GEO,
  VOX_MJ_FLAT_GEO,
  VOX_MJ_HERO_GEO,
  VOX_MJ_HERO_SEL_MAT,
  VOX_MJ_SHELL_MAT,
  VOX_MJ_WALL_GEO,
  VOX_RIVER_BEACON_GEO,
  VOX_RIVER_BEACON_MAT,
  VOX_TING_LANTERN_GEO,
  VOX_TING_LANTERN_MAT,
  buildVoxelRackMesh,
} from './voxelCardGeo';
import type {
  ITabletop3DGame,
  TabletopCallbacks,
  TabletopHudSnapshot,
  TabletopMultiplayerContext,
  TabletopSettlementSummary,
} from './types';

// 3D 写实翠玉背 + 鎏金接缝 + 温润象牙白瓷麻将牌（高清矢量字面 + 柔和自发光保底清晰可读）
const faceMatCache = new Map<number, THREE.MeshStandardMaterial>();
function getTileFaceMat(tile: number): THREE.MeshStandardMaterial {
  const cached = faceMatCache.get(tile);
  if (cached) return cached;
  const tex = getMahjongTileTexture(tile);
  const mat = keepAliveMat(
    new THREE.MeshStandardMaterial({
      ...(tex ? { map: tex, emissiveMap: tex } : { color: 0xfffdf7 }),
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.22,
      roughness: 0.3,
      metalness: 0.04,
    }),
  );
  faceMatCache.set(tile, mat);
  return mat;
}

const MATCH_RING_GEO = keepAliveGeo(new THREE.RingGeometry(0.068, 0.095, 4).rotateX(-Math.PI / 2).rotateY(Math.PI / 4));
const MATCH_RING_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
);
const TURN_BAR_GEO = keepAliveGeo(new THREE.BoxGeometry(0.32, 0.014, 0.036));
const TURN_BAR_OFF_MAT = keepAliveMat(new THREE.MeshBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.45 }));
const TURN_BAR_ON_MAT = keepAliveMat(new THREE.MeshBasicMaterial({ color: 0xfde047 }));

const mjStampMatCache = new Map<string, THREE.SpriteMaterial>();
function getMjStampMat(text: string): THREE.SpriteMaterial {
  const cached = mjStampMatCache.get(text);
  if (cached) return cached;
  const isHu = text.includes('胡');
  const tex = getTableBadgeTexture(
    text,
    isHu ? 'rgba(185, 28, 28, 0.94)' : 'rgba(180, 83, 9, 0.92)',
    '#fde047',
    '#fffbeb',
  );
  const mat = keepAliveMat(
    new THREE.SpriteMaterial({
      ...(tex ? { map: tex } : { color: 0xfde047 }),
      transparent: true,
      depthWrite: false,
    }),
  );
  mjStampMatCache.set(text, mat);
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

  // 3D 立牌尺手指横划滑牌预览状态（滑牌看听牌，按钮确认出牌，绝不误转镜头！）
  private dragInitialSelectedIdx: number | null = null;
  private dragCurrentIdx: number | null = null;
  private _raycaster = new THREE.Raycaster();
  private _ndc = new THREE.Vector2();

  private wallsGroup = new THREE.Group();
  private riversGroup = new THREE.Group();
  private matchRingsGroup = new THREE.Group();
  private otherHandsGroup = new THREE.Group();
  private myRackAnchor = new THREE.Group();
  private myHandGroup = new THREE.Group();
  private myDecorGroup = new THREE.Group();
  private compassBars: THREE.Mesh[] = [];
  private visibleTileAnchors: Array<{ tile: number; pos: THREE.Vector3 }> = [];
  private claimStampSprite: THREE.Sprite;
  private claimStampTimer = 0;
  private latestBeacon: THREE.Mesh;
  private dicePair: [THREE.Mesh, THREE.Mesh];
  private diceSpinTimer = 0.72;
  private tweens: PieceHopTween[] = [];
  private companions = new Map<number, SeatedCompanionHandle>();

  constructor(callbacks: TabletopCallbacks) {
    this.callbacks = callbacks;
    this.root.name = 'table3d_mahjong';

    // 1. 3D 写实胡桃木/红木镶铜国标麻将桌（温润木纹桌心，白瓷牌面高对比清晰耐看！）
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x361c10, roughness: 0.38, metalness: 0.12 });
    const woodTex = getMahjongWoodTableTexture();
    const woodTopMat = new THREE.MeshStandardMaterial({
      ...(woodTex ? { map: woodTex, emissiveMap: woodTex } : { color: 0x6e4124 }),
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.16,
      roughness: 0.46,
      metalness: 0.05,
    });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4a44a, roughness: 0.28, metalness: 0.65 });

    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.36, 0.08, 3.36), frameMat);
    frame.position.y = 0.02;
    const well = new THREE.Mesh(new THREE.BoxGeometry(3.06, 0.05, 3.06), [
      frameMat,
      frameMat,
      woodTopMat,
      frameMat,
      frameMat,
      frameMat,
    ]);
    well.position.y = 0.05;
    // 红木桌框内嵌细黄铜线框
    const innerBrassGeoH = new THREE.BoxGeometry(3.1, 0.012, 0.02);
    const innerBrassGeoV = new THREE.BoxGeometry(0.02, 0.012, 3.1);
    const bN = new THREE.Mesh(innerBrassGeoH, goldMat);
    bN.position.set(0, 0.072, -1.54);
    const bS = new THREE.Mesh(innerBrassGeoH, goldMat);
    bS.position.set(0, 0.072, 1.54);
    const bW = new THREE.Mesh(innerBrassGeoV, goldMat);
    bW.position.set(-1.54, 0.072, 0);
    const bE = new THREE.Mesh(innerBrassGeoV, goldMat);
    bE.position.set(1.54, 0.072, 0);

    const compassTex = getMahjongCompassBaseTexture();
    const compassTopMat = new THREE.MeshStandardMaterial({
      ...(compassTex ? { map: compassTex, emissiveMap: compassTex } : { color: 0x26170e }),
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.26,
      roughness: 0.34,
      metalness: 0.22,
    });
    const compassSideMat = new THREE.MeshStandardMaterial({ color: 0x2a180e, roughness: 0.36, metalness: 0.35 });
    const centerPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.018, 0.48),
      [compassSideMat, compassSideMat, compassTopMat, compassSideMat, compassSideMat, compassSideMat],
    );
    centerPlate.position.y = 0.077;
    const centerRing = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.205, 32).rotateX(-Math.PI / 2), goldMat);
    centerRing.position.y = 0.088;
    this.root.add(frame, well, bN, bS, bW, bE, centerPlate, centerRing);

    // 四向轮次金灯条（南/東/北/西自动点亮当前摸打方位！）
    const barSpecs: Array<[number, number, number]> = [
      [0, 0.22, 0],
      [0.22, 0, Math.PI / 2],
      [0, -0.22, 0],
      [-0.22, 0, Math.PI / 2],
    ];
    for (const [bx, bz, rot] of barSpecs) {
      const bar = new THREE.Mesh(TURN_BAR_GEO, TURN_BAR_OFF_MAT);
      bar.position.set(bx, 0.09, bz);
      bar.rotation.y = rot;
      this.root.add(bar);
      this.compassBars.push(bar);
    }

    this.claimStampSprite = new THREE.Sprite(getMjStampMat('碰！'));
    this.claimStampSprite.scale.set(0.75, 0.34, 1);
    this.claimStampSprite.position.set(0, 0.56, 0);
    this.claimStampSprite.visible = false;

    // 2. 桌心罗盘上的两枚真点数 3D 体素骰子（开局骨碌旋转，落地稳稳贴平！）
    const d1 = new THREE.Mesh(VOX_DICE_GEO, VOX_DICE_MAT);
    const d2 = new THREE.Mesh(VOX_DICE_GEO, VOX_DICE_MAT);
    d1.position.set(-0.052, 0.115, -0.02);
    d2.position.set(0.056, 0.115, 0.028);
    d1.rotation.set(0, 0.35, 0);
    d2.rotation.set(Math.PI * 0.5, -0.45, 0);
    this.dicePair = [d1, d2];
    this.root.add(d1, d2);

    // 3. 近景体素紫檀鎏金立牌尺（正对本地玩家视角，摆放 14 张大号体素微雕麻将牌！）
    const voxelRack = buildVoxelRackMesh(3.10);
    voxelRack.position.set(0, 0.095, 1.55);
    this.myRackAnchor.add(voxelRack, this.myHandGroup, this.myDecorGroup);

    this.latestBeacon = new THREE.Mesh(VOX_RIVER_BEACON_GEO, VOX_RIVER_BEACON_MAT);
    this.latestBeacon.visible = false;
    this.root.add(
      this.wallsGroup,
      this.riversGroup,
      this.matchRingsGroup,
      this.otherHandsGroup,
      this.myRackAnchor,
      this.latestBeacon,
      this.claimStampSprite,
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

  private triggerClaimStamp(text: string) {
    this.claimStampSprite.material = getMjStampMat(text);
    this.claimStampSprite.position.set(0, 0.56, 0);
    this.claimStampSprite.scale.set(0.78, 0.36, 1);
    this.claimStampSprite.visible = true;
    this.claimStampTimer = 1.25;
  }

  private createFlatTile(tile: number): THREE.Mesh {
    const face = getTileFaceMat(tile);
    return new THREE.Mesh(VOX_MJ_FLAT_GEO, [VOX_MJ_SHELL_MAT, face]);
  }

  private createFaceDownMeldTile(): THREE.Mesh {
    return new THREE.Mesh(VOX_MJ_WALL_GEO, VOX_MJ_SHELL_MAT);
  }

  private createAiStandingTile(): THREE.Mesh {
    // 暗立牌：背面朝向桌心（翠玉体素背），正面象牙朝向持牌者自己
    return new THREE.Mesh(VOX_MJ_AI_STAND_GEO, VOX_MJ_SHELL_MAT);
  }

  private createHeroTile(tile: number, selected: boolean): THREE.Mesh {
    const face = getTileFaceMat(tile);
    const shell = selected ? VOX_MJ_HERO_SEL_MAT : VOX_MJ_SHELL_MAT;
    return new THREE.Mesh(VOX_MJ_HERO_GEO, [shell, face]);
  }

  private clearGroup(g: THREE.Group) {
    while (g.children.length > 0) {
      g.remove(g.children[0]);
    }
  }

  private rebuildTable3D(animateLatestDiscard: boolean) {
    this.dragCurrentIdx = null;
    this.tweens.length = 0;
    this.visibleTileAnchors.length = 0;
    this.clearGroup(this.wallsGroup);
    this.clearGroup(this.riversGroup);
    this.clearGroup(this.matchRingsGroup);
    this.clearGroup(this.otherHandsGroup);
    this.clearGroup(this.myHandGroup);
    this.clearGroup(this.myDecorGroup);

    // 1. 四面缩减式 3D 双层体素牌墙（略外移至 1.08m，留出充裕牌河净空避免穿模）
    const remainingStacks = Math.ceil(this.state.wall.length / 2);
    const perSide = Math.ceil(remainingStacks / 4);
    const sideConfigs = [
      { cx: 0, cz: -1.08, rotY: 0 },
      { cx: 1.08, cz: 0, rotY: Math.PI / 2 },
      { cx: 0, cz: 1.08, rotY: Math.PI },
      { cx: -1.08, cz: 0, rotY: -Math.PI / 2 },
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
        const bot = new THREE.Mesh(VOX_MJ_WALL_GEO, VOX_MJ_SHELL_MAT);
        bot.position.set(x, 0, 0);
        const top = new THREE.Mesh(VOX_MJ_WALL_GEO, VOX_MJ_SHELL_MAT);
        top.position.set(x, 0.062, 0);
        wg.add(bot, top);
      }
      this.wallsGroup.add(wg);
    }

    // 2. 四家中央 3D 牌河（每行 7 张紧凑排列，后期 24+ 张零撞墙 + 同步记录锚点供熟张高亮！）
    const riverConfigs = [
      { seat: 0, cx: 0, cz: 0.31, rotY: 0, fromPos: new THREE.Vector3(0, 0.34, 1.42) },
      { seat: 1, cx: 0.33, cz: 0, rotY: Math.PI / 2, fromPos: new THREE.Vector3(1.42, 0.34, 0) },
      { seat: 2, cx: 0, cz: -0.31, rotY: Math.PI, fromPos: new THREE.Vector3(0, 0.34, -1.42) },
      { seat: 3, cx: -0.33, cz: 0, rotY: -Math.PI / 2, fromPos: new THREE.Vector3(-1.42, 0.34, 0) },
    ];
    this.latestBeacon.visible = false;
    for (const rc of riverConfigs) {
      const discards = this.state.discards[rc.seat];
      const rg = new THREE.Group();
      rg.position.set(rc.cx, 0.108, rc.cz);
      rg.rotation.y = rc.rotY;
      const cols = 7;
      discards.forEach((tile, idx) => {
        const row = Math.floor(idx / cols);
        const col = idx % cols;
        const mesh = this.createFlatTile(tile);
        const lx = (col - (cols - 1) / 2) * 0.114;
        const lz = row * 0.146;
        mesh.position.set(lx, 0, lz);
        rg.add(mesh);

        const wp = new THREE.Vector3(lx, 0, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), rc.rotY);
        this.visibleTileAnchors.push({
          tile,
          pos: new THREE.Vector3(rc.cx + wp.x, 0.146, rc.cz + wp.z),
        });

        const isLatest =
          this.state.lastDiscard &&
          this.state.lastDiscard.seat === rc.seat &&
          idx === discards.length - 1;
        if (isLatest) {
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

    // 3. 其余三家（或观战视角下四家）3D 立式暗牌墙 + 吃/碰/明暗杠副露（暗杠两端扣翠玉背！）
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
        meld.tiles.forEach((mt, ti) => {
          const isHiddenAnKong = meld.type === 'kong_an' && !showFace && (ti === 0 || ti === 3);
          const ft = isHiddenAnKong ? this.createFaceDownMeldTile() : this.createFlatTile(mt);
          ft.position.set(mx, -0.052, -0.06);
          hg.add(ft);
          if (!isHiddenAnKong) {
            const worldLocal = new THREE.Vector3(mx, 0.148, 1.3).applyAxisAngle(new THREE.Vector3(0, 1, 0), seatYaw);
            this.visibleTileAnchors.push({ tile: mt, pos: worldLocal });
          }
          mx += 0.116;
        });
        mx += 0.036;
      }
      seatAnchor.add(hg);
      this.otherHandsGroup.add(seatAnchor);
    }

    // 4. 本地玩家专属近景红木立牌尺 + 14 张大号立体象牙麻将牌
    const showHeroRack = this.mySeat >= 0 && this.state.phase !== 'ended';
    this.myRackAnchor.visible = showHeroRack;
    if (showHeroRack) {
      const [, , myYaw] = CARDINAL_SEAT_POS[this.mySeat];
      this.myRackAnchor.rotation.y = myYaw;
      this.rebuildHeroHandAndMelds();
    }
    this.refreshMatchingRiverHighlights();
  }

  private rebuildHeroHandAndMelds() {
    this.clearGroup(this.myHandGroup);
    this.clearGroup(this.myDecorGroup);
    if (this.mySeat < 0) return;

    const seat = this.mySeat;
    const myHand = this.state.hands[seat];
    const isMyTurn = this.state.phase === 'playing' && this.state.turn === seat;
    const tingMap = isMyTurn ? getDiscardTingHints(this.state, seat) : new Map<number, unknown>();

    // 引擎按牌值排序。只改变摸入牌的显示位置，操作仍使用原手牌索引。
    const drawn = isMyTurn && this.state.lastDrawnTile !== null ? myHand.lastIndexOf(this.state.lastDrawnTile) : -1;
    const stepX = 0.209;
    myHand.forEach((tile, idx) => {
      const isSel = this.selectedIdx === idx;
      const mesh = this.createHeroTile(tile, isSel);
      const slot = idx === drawn ? myHand.length - 1 : drawn >= 0 && idx > drawn ? idx - 1 : idx;
      const x = (slot - (myHand.length - 1) / 2) * stepX + (idx === drawn ? 0.075 : 0);
      const baseY = 0.275;
      const baseZ = 1.46;
      mesh.position.set(x, isSel ? baseY + 0.088 : baseY, isSel ? baseZ - 0.025 : baseZ);
      mesh.rotation.x = -0.68; // 牌面向近景相机微微后仰，字体与数字角标超清正对视线！
      mesh.userData.handIdx = idx;
      this.myHandGroup.add(mesh);

      // 若打出该张牌即可进入「听牌」，在 3D 麻将牌顶端悬浮一枚精致体素鎏金听牌小宫灯！
      if (tingMap.has(tile)) {
        const pip = new THREE.Mesh(VOX_TING_LANTERN_GEO, VOX_TING_LANTERN_MAT);
        pip.position.set(x, (isSel ? baseY + 0.088 : baseY) + 0.205, baseZ - 0.02);
        pip.userData.forHandIdx = idx;
        this.myDecorGroup.add(pip);
      }
    });

    // 本地已吃/碰/杠的副露整齐码放在红木立牌尺左前方（暗杠两端扣翠玉背）
    const [, , myYaw] = CARDINAL_SEAT_POS[seat];
    let myMeldX = -1.24;
    for (const meld of this.state.melds[seat]) {
      meld.tiles.forEach((mt, ti) => {
        const isHiddenAnKong = meld.type === 'kong_an' && (ti === 0 || ti === 3);
        const ft = isHiddenAnKong ? this.createFaceDownMeldTile() : this.createFlatTile(mt);
        ft.position.set(myMeldX, 0.11, 1.24);
        this.myDecorGroup.add(ft);
        if (!isHiddenAnKong) {
          const worldLocal = new THREE.Vector3(myMeldX, 0.148, 1.24).applyAxisAngle(new THREE.Vector3(0, 1, 0), myYaw);
          this.visibleTileAnchors.push({ tile: mt, pos: worldLocal });
        }
        myMeldX += 0.116;
      });
      myMeldX += 0.045;
    }
  }

  /** 选中手牌某张时，自动高亮牌河与各家副露中所有同款熟张，防点炮一目了然！ */
  private refreshMatchingRiverHighlights() {
    this.clearGroup(this.matchRingsGroup);
    if (this.mySeat < 0 || this.selectedIdx === null || this.state.phase === 'ended') return;
    const selTile = this.state.hands[this.mySeat]?.[this.selectedIdx];
    if (selTile === undefined) return;
    for (const anchor of this.visibleTileAnchors) {
      if (anchor.tile !== selTile) continue;
      const ring = new THREE.Mesh(MATCH_RING_GEO, MATCH_RING_MAT);
      ring.position.copy(anchor.pos);
      this.matchRingsGroup.add(ring);
    }
  }

  private syncSelectedTileVisual() {
    const baseY = 0.275;
    const baseZ = 1.46;
    for (const ch of this.myHandGroup.children) {
      const mesh = ch as THREE.Mesh;
      const idx = mesh.userData.handIdx as number | undefined;
      if (idx === undefined) continue;
      const isSel = this.selectedIdx === idx;
      mesh.position.y = isSel ? baseY + 0.088 : baseY;
      mesh.position.z = isSel ? baseZ - 0.025 : baseZ;
      const mats = mesh.material as THREE.Material[];
      mats[0] = isSel ? VOX_MJ_HERO_SEL_MAT : VOX_MJ_SHELL_MAT;
    }
    for (const ch of this.myDecorGroup.children) {
      const forIdx = ch.userData.forHandIdx as number | undefined;
      if (forIdx !== undefined) {
        ch.position.y = (this.selectedIdx === forIdx ? baseY + 0.088 : baseY) + 0.205;
      }
    }
    this.refreshMatchingRiverHighlights();
  }

  /** 前景 3D 红木立牌尺单指按住横划滑牌预览（滑过实时抬牌看听牌，按钮确认出牌，绝不误转镜头！） */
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
      this.selectedIdx = idx;
      this.callbacks.onPlaySfx?.('tile_select');
      this.syncSelectedTileVisual();
      this.callbacks.onHudChange();
    }
  }

  public endDragSelect(): void {
    this.dragCurrentIdx = null;
  }

  public cancelDragSelect(): void {
    if (this.dragCurrentIdx === null) return;
    this.dragCurrentIdx = null;
    this.selectedIdx = this.dragInitialSelectedIdx;
    this.syncSelectedTileVisual();
    this.callbacks.onHudChange();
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
          this.triggerClaimStamp('自摸胡！');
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
          this.triggerClaimStamp('暗杠！');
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
      if (this.diceSpinTimer === 0) {
        const snap = (a: number) => Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
        this.dicePair[0].rotation.set(snap(this.dicePair[0].rotation.x), this.dicePair[0].rotation.y, snap(this.dicePair[0].rotation.z));
        this.dicePair[1].rotation.set(snap(this.dicePair[1].rotation.x), this.dicePair[1].rotation.y, snap(this.dicePair[1].rotation.z));
      } else {
        const spin = this.diceSpinTimer * 18;
        this.dicePair[0].rotation.set(spin, spin * 1.3, 0);
        this.dicePair[1].rotation.set(-spin * 1.1, spin, spin * 0.7);
      }
    }
    if (this.latestBeacon.visible) {
      this.latestBeacon.position.y = 0.32 + Math.sin(elapsed * 5.2) * 0.04;
      this.latestBeacon.rotation.y = elapsed * 2.4;
    }
    if (this.claimStampTimer > 0) {
      this.claimStampTimer = Math.max(0, this.claimStampTimer - dt);
      const p = 1 - this.claimStampTimer / 1.25;
      const pop = p < 0.18 ? 0.6 + (p / 0.18) * 0.5 : 1.1 - ((p - 0.18) / 0.82) * 0.15;
      this.claimStampSprite.scale.set(0.78 * pop, 0.36 * pop, 1);
      this.claimStampSprite.position.y = 0.52 + p * 0.22;
      if (this.claimStampTimer === 0) this.claimStampSprite.visible = false;
    }
    for (let i = 0; i < this.compassBars.length; i++) {
      this.compassBars[i].material =
        this.state.phase !== 'ended' && this.state.turn === i ? TURN_BAR_ON_MAT : TURN_BAR_OFF_MAT;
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
          ? `🀄 已抬起「${MJ_TILE_META[myHand[this.selectedIdx]].fullName}」· 点击下方按钮确认`
          : '🀄 轮到你出牌 · 点选或横划预览';
    } else {
      turnText = `⏳ ${this.getSeatName(this.state.turn)} 摸打中…`;
    }

    const rivalSeats = this.mySeat < 0 ? [0, 1, 2, 3] : [(seat + 3) % 4, (seat + 2) % 4, (seat + 1) % 4];

    return {
      turnText,
      turnTone: this.state.phase === 'ended' ? 'win' : isMyClaim ? 'danger' : !isMyTurn ? 'thinking' : 'normal',
      ruleHint: '点选或横划预览 · 点击打出确认',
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
        claimTile: this.state.lastDiscard?.tile ?? null,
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
      if (!Number.isInteger(payload) || this.state.hands[seat][payload] === undefined) return;
      this.selectedIdx = payload;
      this.callbacks.onPlaySfx?.('tile_select');
      this.syncSelectedTileVisual();
      this.callbacks.onHudChange();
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
      this.triggerClaimStamp('自摸胡！');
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
      this.triggerClaimStamp('开杠！');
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
      if (opt?.kind === 'hu') {
        this.triggerClaimStamp('荣和胡！');
        this.callbacks.onBanter(`🎉 荣和胡牌！共 ${next.fanResult?.totalFan ?? 1} 番！`);
      } else if (opt?.kind === 'pong') {
        this.triggerClaimStamp('碰！');
        this.callbacks.onBanter('✨ 碰！');
      } else if (opt?.kind === 'kong') {
        this.triggerClaimStamp('明杠！');
        this.callbacks.onBanter('🔥 明杠！');
      } else if (opt?.kind === 'chow') {
        this.triggerClaimStamp('吃！');
        this.callbacks.onBanter('🀄 吃！');
      }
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
      kind: 'mahjong',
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
    if (!snapshot || typeof snapshot !== 'object') return;
    const s = snapshot as (MjState & {
      kind?: string;
      _syncMeta?: { matchSeq?: number; startedAt?: number; endedAt?: number | null };
    });
    if (s.kind && s.kind !== 'mahjong') return;
    if (!Array.isArray(s.hands) || s.hands.length !== 4 || !Array.isArray(s.discards)) return;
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
    if (!move || typeof move !== 'object') return;
    const m = move as { action?: string; tile?: unknown; opt?: unknown };
    if (m.action === 'restart') {
      if (this.state.phase === 'ended') this.performAction('restart');
      return;
    }
    if (m.action === 'discard' && this.state.phase === 'playing' && this.state.turn === fromSeat && typeof m.tile === 'number' && Number.isInteger(m.tile)) {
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
    } else if (m.action === 'claim' && this.state.phase === 'claiming') {
      let safeOpt: MjClaimOption | null = null;
      if (m.opt !== null && m.opt !== undefined) {
        if (typeof m.opt !== 'object') return;
        const opt = m.opt as Partial<MjClaimOption>;
        if (
          (opt.kind !== 'hu' && opt.kind !== 'kong' && opt.kind !== 'pong' && opt.kind !== 'chow') ||
          !Array.isArray(opt.tiles) ||
          !opt.tiles.every((t) => typeof t === 'number' && Number.isInteger(t))
        ) {
          return;
        }
        safeOpt = { kind: opt.kind, tiles: opt.tiles };
      }
      const next = applyMahjongHumanClaim(this.state, safeOpt, this.humanSeats, fromSeat);
      if (next && next !== this.state) {
        this.state = next;
        if (next.phase === 'ended') {
          this.endedAt = Date.now();
          this.playEndSfx(next);
        } else if (safeOpt) {
          this.callbacks.onPlaySfx?.('meld');
        }
        this.rebuildTable3D(false);
        this.pushMultiplayerIfHost();
        this.callbacks.onHudChange();
        this.stepAiTurns();
      }
    } else if (m.action === 'zimo' && this.state.phase === 'playing' && this.state.turn === fromSeat) {
      const next = applyMahjongZimo(this.state, fromSeat);
      if (next) {
        this.state = next;
        this.endedAt = Date.now();
        this.playEndSfx(next);
        this.rebuildTable3D(false);
        this.pushMultiplayerIfHost();
        this.callbacks.onHudChange();
      }
    } else if (m.action === 'selfKong' && this.state.phase === 'playing' && this.state.turn === fromSeat && typeof m.tile === 'number' && Number.isInteger(m.tile)) {
      const next = applyMahjongSelfKong(this.state, fromSeat, m.tile);
      if (next) {
        this.state = next;
        if (next.phase === 'ended') {
          this.endedAt = Date.now();
          this.playEndSfx(next);
        } else {
          this.callbacks.onPlaySfx?.('meld');
        }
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
