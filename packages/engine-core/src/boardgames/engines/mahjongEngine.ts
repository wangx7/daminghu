/**
 * 136 张大众国标休闲麻将核心引擎（支持万/条/筒 + 东南西北中发白，吃/碰/明暗杠/自摸/点炮胡/听牌余张提示/番型结算 + 智能 AI）
 * 牌型编码 tileType (0..33)：
 * - 0..8: 一万~九万
 * - 9..17: 一条~九条
 * - 18..26: 一筒~九筒
 * - 27..30: 東 南 西 北
 * - 31..33: 中 發 白
 */

export interface MjMeld {
  type: 'chow' | 'pong' | 'kong_ming' | 'kong_an';
  tiles: number[]; // tileType 数组
  fromSeat?: number;
}

export interface MjClaimOption {
  kind: 'hu' | 'kong' | 'pong' | 'chow';
  tiles: number[]; // 若为吃牌，表示手牌中用来配对的两张
}

export interface MjFanResult {
  fans: Array<{ name: string; score: number }>;
  totalFan: number;
}

export interface MjTingEntry {
  tile: number;
  remain: number;
}

export interface MjState {
  phase: 'playing' | 'claiming' | 'ended';
  wall: number[];
  hands: [number[], number[], number[], number[]];
  melds: [MjMeld[], MjMeld[], MjMeld[], MjMeld[]];
  discards: [number[], number[], number[], number[]];
  turn: number; // 0 = 玩家(南), 1 = 下家AI(东), 2 = 对家AI(北), 3 = 上家AI(西)
  lastDrawnTile: number | null;
  lastDiscard: { seat: number; tile: number } | null;
  pendingClaims: MjClaimOption[]; // 供当前待响应真人座次选择的吃/碰/杠/胡操作
  claimSeat: number | null; // 当前处于 claiming 抉择中的真人座次（0..3）
  passedClaimSeats?: number[];
  justKongDrawn: boolean;
  winnerSeat: number | null;
  winType: 'zimo' | 'dianpao' | 'draw' | null;
  loserSeat: number | null;
  winTile: number | null;
  fanResult: MjFanResult | null;
  lastActionNote: string;
}

export interface MjTileMeta {
  id: number;
  suit: 'wan' | 'tiao' | 'tong' | 'wind' | 'dragon';
  num: number; // 1..9 for suits, 0 for honors
  topText: string;
  bottomText: string;
  color: string;
  fullName: string;
}

const CN_NUMS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const WIND_CHARS = ['東', '南', '西', '北'];
const DRAGON_CHARS = ['中', '發', '白'];

export const MJ_TILE_META: readonly MjTileMeta[] = Array.from({ length: 34 }, (_, id) => {
  if (id < 9) {
    return { id, suit: 'wan', num: id + 1, topText: CN_NUMS[id], bottomText: '萬', color: '#dc2626', fullName: `${CN_NUMS[id]}万` };
  }
  if (id < 18) {
    const n = id - 9;
    return { id, suit: 'tiao', num: n + 1, topText: CN_NUMS[n], bottomText: '條', color: '#15803d', fullName: `${CN_NUMS[n]}条` };
  }
  if (id < 27) {
    const n = id - 18;
    return { id, suit: 'tong', num: n + 1, topText: CN_NUMS[n], bottomText: '筒', color: '#1d4ed8', fullName: `${CN_NUMS[n]}筒` };
  }
  if (id < 31) {
    const ch = WIND_CHARS[id - 27];
    return { id, suit: 'wind', num: 0, topText: ch, bottomText: '', color: '#1e293b', fullName: `${ch}风` };
  }
  const ch = DRAGON_CHARS[id - 31];
  const col = id === 31 ? '#dc2626' : id === 32 ? '#15803d' : '#2563eb';
  return { id, suit: 'dragon', num: 0, topText: ch, bottomText: '', color: col, fullName: id === 31 ? '红中' : id === 32 ? '发财' : '白板' };
});

export function sortMjHand(hand: number[]): number[] {
  return hand.slice().sort((a, b) => a - b);
}

function toCounts(hand: number[]): Int8Array {
  const c = new Int8Array(34);
  for (let i = 0; i < hand.length; i++) c[hand[i]]++;
  return c;
}

const ORPHAN_TILES = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

function isThirteenOrphans(counts: Int8Array, meldCount: number): boolean {
  if (meldCount !== 0) return false;
  let hasPair = false;
  for (let i = 0; i < 34; i++) {
    if (ORPHAN_TILES.includes(i)) {
      if (counts[i] === 0) return false;
      if (counts[i] === 2) hasPair = true;
    } else if (counts[i] !== 0) {
      return false;
    }
  }
  return hasPair;
}

function isSevenPairs(counts: Int8Array, meldCount: number): boolean {
  if (meldCount !== 0) return false;
  let pairs = 0;
  for (let i = 0; i < 34; i++) {
    if (counts[i] === 2) pairs++;
    else if (counts[i] === 4) pairs += 2;
    else if (counts[i] !== 0) return false;
  }
  return pairs === 7;
}

function canFormMelds(counts: Int8Array, startIdx = 0): boolean {
  let i = startIdx;
  while (i < 34 && counts[i] === 0) i++;
  if (i >= 34) return true;

  // 尝试刻子
  if (counts[i] >= 3) {
    counts[i] -= 3;
    if (canFormMelds(counts, i)) {
      counts[i] += 3;
      return true;
    }
    counts[i] += 3;
  }
  // 尝试顺子（仅限万/条/筒 1..7）
  if (i < 27 && i % 9 <= 6 && counts[i + 1] > 0 && counts[i + 2] > 0) {
    counts[i]--;
    counts[i + 1]--;
    counts[i + 2]--;
    if (canFormMelds(counts, i)) {
      counts[i]++;
      counts[i + 1]++;
      counts[i + 2]++;
      return true;
    }
    counts[i]++;
    counts[i + 1]++;
    counts[i + 2]++;
  }
  return false;
}

/** 标准大众国标胡牌判定（4面子+1将 / 七小对 / 十三幺） */
export function canMahjongHu(hand: number[], meldCount: number): boolean {
  if (hand.length + meldCount * 3 !== 14) return false;
  const counts = toCounts(hand);
  if (isThirteenOrphans(counts, meldCount)) return true;
  if (isSevenPairs(counts, meldCount)) return true;

  for (let i = 0; i < 34; i++) {
    if (counts[i] >= 2) {
      counts[i] -= 2;
      const ok = canFormMelds(counts, 0);
      counts[i] += 2;
      if (ok) return true;
    }
  }
  return false;
}

/** 计算给定 13 张（含副露）手牌正在听哪些牌，并统计每张听牌在场上剩余可见余张 */
export function getMahjongTingList(
  hand13: number[],
  melds: MjMeld[],
  visibleCounts: Int8Array,
): MjTingEntry[] {
  if (hand13.length + melds.length * 3 !== 13) return [];
  const res: MjTingEntry[] = [];
  for (let t = 0; t < 34; t++) {
    const cand = [...hand13, t];
    if (canMahjongHu(cand, melds.length)) {
      const remain = Math.max(0, 4 - visibleCounts[t]);
      res.push({ tile: t, remain });
    }
  }
  return res;
}

export function computeVisibleCounts(state: MjState, viewerSeat: number): Int8Array {
  const c = new Int8Array(34);
  for (const t of state.hands[viewerSeat]) c[t]++;
  for (let s = 0; s < 4; s++) {
    for (const d of state.discards[s]) c[d]++;
    for (const m of state.melds[s]) {
      for (const t of m.tiles) c[t]++;
    }
  }
  return c;
}

/** 14 张轮到出牌时：计算打出哪几张可以立即听牌，返回 Map<tileType, MjTingEntry[]> */
export function getDiscardTingHints(state: MjState, seat: number): Map<number, MjTingEntry[]> {
  const out = new Map<number, MjTingEntry[]>();
  const hand = state.hands[seat];
  if (hand.length + state.melds[seat].length * 3 !== 14) return out;
  const vis = computeVisibleCounts(state, seat);
  const tried = new Set<number>();
  for (let i = 0; i < hand.length; i++) {
    const t = hand[i];
    if (tried.has(t)) continue;
    tried.add(t);
    const remHand = hand.slice(0, i).concat(hand.slice(i + 1));
    const ting = getMahjongTingList(remHand, state.melds[seat], vis);
    if (ting.length > 0) out.set(t, ting);
  }
  return out;
}

function isAllPongs(hand: number[], melds: MjMeld[]): boolean {
  if (melds.some((m) => m.type === 'chow')) return false;
  const c = toCounts(hand);
  let pairs = 0;
  for (let i = 0; i < 34; i++) {
    if (c[i] === 0 || c[i] === 3) continue;
    if (c[i] === 2) pairs++;
    else return false;
  }
  return pairs === 1;
}

/** 大众国标清晰番型结算 */
export function evaluateMahjongFans(
  hand14: number[],
  melds: MjMeld[],
  isZimo: boolean,
  isKongWin: boolean,
  isLastTile: boolean,
): MjFanResult {
  const counts = toCounts(hand14);
  const fans: Array<{ name: string; score: number }> = [];
  const allTiles = [...hand14, ...melds.flatMap((m) => m.tiles)];

  if (isThirteenOrphans(counts, melds.length)) {
    fans.push({ name: '十三幺', score: 88 });
  } else {
    const sevenP = isSevenPairs(counts, melds.length);
    if (sevenP) fans.push({ name: '七小对', score: 24 });

    const suits = new Set<string>();
    let hasHonor = false;
    for (const t of allTiles) {
      if (t < 9) suits.add('wan');
      else if (t < 18) suits.add('tiao');
      else if (t < 27) suits.add('tong');
      else hasHonor = true;
    }
    if (suits.size === 1 && !hasHonor) fans.push({ name: '清一色', score: 24 });
    else if (suits.size === 1 && hasHonor) fans.push({ name: '混一色', score: 6 });

    if (!sevenP && isAllPongs(hand14, melds)) {
      fans.push({ name: '碰碰胡', score: 6 });
    }

    // 一条龙（同花色 1..9 齐全）
    const totalCounts = toCounts(allTiles);
    for (const base of [0, 9, 18]) {
      let dragon = true;
      for (let k = 0; k < 9; k++) {
        if (totalCounts[base + k] < 1) { dragon = false; break; }
      }
      if (dragon) {
        fans.push({ name: '一条龙', score: 16 });
        break;
      }
    }

    if (melds.every((m) => m.type === 'kong_an')) {
      fans.push({ name: '门前清', score: 2 });
    }
  }

  if (isKongWin) fans.push({ name: '杠上开花', score: 8 });
  if (isLastTile) fans.push({ name: '海底捞月', score: 8 });
  if (isZimo) fans.push({ name: '自摸', score: 2 });
  if (fans.length === 0) fans.push({ name: '平胡', score: 1 });

  const totalFan = fans.reduce((acc, f) => acc + f.score, 0);
  return { fans, totalFan };
}

export function createMahjongState(seed?: number): MjState {
  const wall: number[] = [];
  for (let t = 0; t < 34; t++) {
    for (let k = 0; k < 4; k++) wall.push(t);
  }
  let rng = typeof seed === 'number' ? seed : Date.now();
  const nextRand = () => {
    rng = (rng * 1664525 + 1013904223) >>> 0;
    return rng / 0x100000000;
  };
  for (let i = wall.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [wall[i], wall[j]] = [wall[j], wall[i]];
  }

  const hands: [number[], number[], number[], number[]] = [
    sortMjHand(wall.splice(0, 13)),
    sortMjHand(wall.splice(0, 13)),
    sortMjHand(wall.splice(0, 13)),
    sortMjHand(wall.splice(0, 13)),
  ];
  // 庄家 seat 0 先摸第 14 张
  const firstDraw = wall.pop()!;
  hands[0] = sortMjHand([...hands[0], firstDraw]);

  return {
    phase: 'playing',
    wall,
    hands,
    melds: [[], [], [], []],
    discards: [[], [], [], []],
    turn: 0,
    lastDrawnTile: firstDraw,
    lastDiscard: null,
    pendingClaims: [],
    claimSeat: null,
    passedClaimSeats: [],
    justKongDrawn: false,
    winnerSeat: null,
    winType: null,
    loserSeat: null,
    winTile: null,
    fanResult: null,
    lastActionNote: '牌局开始，请你先出牌！',
  };
}

/** 获取指定座次对刚打出的牌可执行的吃/碰/杠/胡选项 */
export function getSeatClaimOptions(state: MjState, seat: number, fromSeat: number, tile: number): MjClaimOption[] {
  if (seat === fromSeat) return [];
  const hand = state.hands[seat];
  const melds = state.melds[seat];
  const opts: MjClaimOption[] = [];

  if (canMahjongHu([...hand, tile], melds.length)) {
    opts.push({ kind: 'hu', tiles: [tile] });
  }
  const sameCount = hand.filter((t) => t === tile).length;
  if (sameCount >= 3 && state.wall.length > 0) {
    opts.push({ kind: 'kong', tiles: [tile, tile, tile] });
  }
  if (sameCount >= 2) {
    opts.push({ kind: 'pong', tiles: [tile, tile] });
  }
  // 仅下家可吃（万/条/筒）
  if (seat === (fromSeat + 1) % 4 && tile < 27) {
    const suitBase = Math.floor(tile / 9) * 9;
    const pos = tile % 9;
    const has = (x: number) => hand.includes(x);
    if (pos >= 2 && has(suitBase + pos - 2) && has(suitBase + pos - 1)) {
      opts.push({ kind: 'chow', tiles: [suitBase + pos - 2, suitBase + pos - 1] });
    }
    if (pos >= 1 && pos <= 7 && has(suitBase + pos - 1) && has(suitBase + pos + 1)) {
      opts.push({ kind: 'chow', tiles: [suitBase + pos - 1, suitBase + pos + 1] });
    }
    if (pos <= 6 && has(suitBase + pos + 1) && has(suitBase + pos + 2)) {
      opts.push({ kind: 'chow', tiles: [suitBase + pos + 1, suitBase + pos + 2] });
    }
  }
  return opts;
}

/** 当前回合座次可执行的自摸胡 / 暗杠 / 加杠 */
export function getSelfTurnActions(state: MjState, seat: number): { canZimo: boolean; anKongTiles: number[]; addKongTiles: number[] } {
  if (state.phase !== 'playing' || state.turn !== seat) {
    return { canZimo: false, anKongTiles: [], addKongTiles: [] };
  }
  const hand = state.hands[seat];
  const melds = state.melds[seat];
  const canZimo = canMahjongHu(hand, melds.length);
  const anKongTiles: number[] = [];
  const addKongTiles: number[] = [];
  if (state.wall.length > 0) {
    const c = toCounts(hand);
    for (let t = 0; t < 34; t++) {
      if (c[t] === 4) anKongTiles.push(t);
    }
    for (const m of melds) {
      if (m.type === 'pong' && hand.includes(m.tiles[0])) {
        addKongTiles.push(m.tiles[0]);
      }
    }
  }
  return { canZimo, anKongTiles, addKongTiles };
}

function drawNextTileFor(state: MjState, nextSeat: number, isKong = false, note = ''): MjState {
  if (state.wall.length === 0) {
    return {
      ...state,
      phase: 'ended',
      winnerSeat: null,
      winType: 'draw',
      pendingClaims: [],
      claimSeat: null,
      passedClaimSeats: [],
      lastActionNote: '牌墙摸完，本局荒庄流局！',
    };
  }
  const wall = state.wall.slice();
  const drawn = wall.pop()!;
  const hands: [number[], number[], number[], number[]] = [
    state.hands[0].slice(),
    state.hands[1].slice(),
    state.hands[2].slice(),
    state.hands[3].slice(),
  ];
  hands[nextSeat] = sortMjHand([...hands[nextSeat], drawn]);
  return {
    ...state,
    phase: 'playing',
    wall,
    hands,
    turn: nextSeat,
    lastDrawnTile: drawn,
    pendingClaims: [],
    claimSeat: null,
    passedClaimSeats: [],
    justKongDrawn: isKong,
    lastActionNote: note || state.lastActionNote,
  };
}

export function applyMahjongZimo(state: MjState, seat: number): MjState | null {
  if (state.phase !== 'playing' || state.turn !== seat) return null;
  if (!canMahjongHu(state.hands[seat], state.melds[seat].length)) return null;
  const fanResult = evaluateMahjongFans(
    state.hands[seat],
    state.melds[seat],
    true,
    state.justKongDrawn,
    state.wall.length === 0,
  );
  return {
    ...state,
    phase: 'ended',
    winnerSeat: seat,
    winType: 'zimo',
    loserSeat: null,
    winTile: state.lastDrawnTile,
    fanResult,
    pendingClaims: [],
    claimSeat: null,
    passedClaimSeats: [],
    lastActionNote: `${seat === 0 ? '你' : `${seat + 1}号位`} 自摸胡牌！（${fanResult.totalFan}番）`,
  };
}

export function applyMahjongSelfKong(state: MjState, seat: number, tile: number): MjState | null {
  if (state.phase !== 'playing' || state.turn !== seat || state.wall.length === 0) return null;
  const hand = state.hands[seat].slice();
  const melds: [MjMeld[], MjMeld[], MjMeld[], MjMeld[]] = [
    state.melds[0].slice(),
    state.melds[1].slice(),
    state.melds[2].slice(),
    state.melds[3].slice(),
  ];
  const c = hand.filter((t) => t === tile).length;
  if (c === 4) {
    const nextHand = hand.filter((t) => t !== tile);
    melds[seat] = [...melds[seat], { type: 'kong_an', tiles: [tile, tile, tile, tile] }];
    const hands: [number[], number[], number[], number[]] = [
      state.hands[0].slice(),
      state.hands[1].slice(),
      state.hands[2].slice(),
      state.hands[3].slice(),
    ];
    hands[seat] = nextHand;
    return drawNextTileFor({ ...state, hands, melds }, seat, true, `${seat === 0 ? '你' : `${seat + 1}号位`} 暗杠「${MJ_TILE_META[tile].fullName}」！`);
  }
  const pongIdx = melds[seat].findIndex((m) => m.type === 'pong' && m.tiles[0] === tile);
  if (pongIdx >= 0 && c >= 1) {
    const idx = hand.indexOf(tile);
    hand.splice(idx, 1);
    const updated = melds[seat].slice();
    updated[pongIdx] = { type: 'kong_ming', tiles: [tile, tile, tile, tile], fromSeat: updated[pongIdx].fromSeat };
    melds[seat] = updated;
    const hands: [number[], number[], number[], number[]] = [
      state.hands[0].slice(),
      state.hands[1].slice(),
      state.hands[2].slice(),
      state.hands[3].slice(),
    ];
    hands[seat] = hand;
    return drawNextTileFor({ ...state, hands, melds }, seat, true, `${seat === 0 ? '你' : `${seat + 1}号位`} 加杠「${MJ_TILE_META[tile].fullName}」！`);
  }
  return null;
}

export function applyMahjongDiscard(
  state: MjState,
  seat: number,
  tile: number,
  humanSeats: readonly number[] = [0],
): MjState | null {
  if (state.phase !== 'playing' || state.turn !== seat) return null;
  const hand = state.hands[seat].slice();
  const idx = hand.indexOf(tile);
  if (idx < 0) return null;
  hand.splice(idx, 1);

  const hands: [number[], number[], number[], number[]] = [
    state.hands[0].slice(),
    state.hands[1].slice(),
    state.hands[2].slice(),
    state.hands[3].slice(),
  ];
  hands[seat] = sortMjHand(hand);

  const discards: [number[], number[], number[], number[]] = [
    state.discards[0].slice(),
    state.discards[1].slice(),
    state.discards[2].slice(),
    state.discards[3].slice(),
  ];
  discards[seat] = [...discards[seat], tile];

  const afterDiscard: MjState = {
    ...state,
    hands,
    discards,
    lastDiscard: { seat, tile },
    pendingClaims: [],
    claimSeat: null,
    passedClaimSeats: [],
    justKongDrawn: false,
    lastActionNote: `${seat === 0 ? '你' : `${seat + 1}号位`} 打出「${MJ_TILE_META[tile].fullName}」`,
  };

  return resolveClaimsAfterDiscard(afterDiscard, humanSeats, []);
}

/** 真人玩家对场上弃牌作出 吃/碰/杠/胡 或 过(null) 的回应（完整支持单机与 4 人联机任意席位！） */
export function applyMahjongHumanClaim(
  state: MjState,
  choice: MjClaimOption | null,
  humanSeats: readonly number[] = [0],
  claimerSeat?: number,
): MjState {
  if (state.phase !== 'claiming' || !state.lastDiscard) return state;
  const activeClaimSeat = state.claimSeat ?? 0;
  if (claimerSeat !== undefined && claimerSeat !== activeClaimSeat) return state;

  if (!choice) {
    const nextPassed = [...(state.passedClaimSeats ?? []), activeClaimSeat];
    return resolveClaimsAfterDiscard(
      { ...state, pendingClaims: [], claimSeat: null, passedClaimSeats: nextPassed },
      humanSeats,
      nextPassed,
    );
  }
  const allowed = state.pendingClaims.some(
    (o) =>
      o.kind === choice.kind &&
      o.tiles.length === choice.tiles.length &&
      o.tiles.every((t, idx) => t === choice.tiles[idx]),
  );
  if (!allowed) return state;
  return executeClaim(state, activeClaimSeat, choice);
}

function executeClaim(state: MjState, seat: number, choice: MjClaimOption): MjState {
  const { seat: fromSeat, tile } = state.lastDiscard!;
  const seatLabel = seat === 0 ? '你' : `${seat + 1}号位`;

  if (choice.kind === 'hu') {
    const full14 = sortMjHand([...state.hands[seat], tile]);
    const hands: [number[], number[], number[], number[]] = [
      state.hands[0].slice(),
      state.hands[1].slice(),
      state.hands[2].slice(),
      state.hands[3].slice(),
    ];
    hands[seat] = full14;
    const fanResult = evaluateMahjongFans(full14, state.melds[seat], false, false, state.wall.length === 0);
    return {
      ...state,
      phase: 'ended',
      hands,
      winnerSeat: seat,
      winType: 'dianpao',
      loserSeat: fromSeat,
      winTile: tile,
      fanResult,
      pendingClaims: [],
      claimSeat: null,
      passedClaimSeats: [],
      lastActionNote: `${seatLabel} 点炮胡牌！（${fanResult.totalFan}番）`,
    };
  }

  const hand = state.hands[seat].slice();
  for (const need of choice.tiles) {
    const i = hand.indexOf(need);
    if (i >= 0) hand.splice(i, 1);
  }
  const hands: [number[], number[], number[], number[]] = [
    state.hands[0].slice(),
    state.hands[1].slice(),
    state.hands[2].slice(),
    state.hands[3].slice(),
  ];
  hands[seat] = sortMjHand(hand);

  const discards: [number[], number[], number[], number[]] = [
    state.discards[0].slice(),
    state.discards[1].slice(),
    state.discards[2].slice(),
    state.discards[3].slice(),
  ];
  discards[fromSeat] = discards[fromSeat].slice(0, -1);

  const melds: [MjMeld[], MjMeld[], MjMeld[], MjMeld[]] = [
    state.melds[0].slice(),
    state.melds[1].slice(),
    state.melds[2].slice(),
    state.melds[3].slice(),
  ];

  const meldTiles = sortMjHand([...choice.tiles, tile]);
  const meldType: MjMeld['type'] =
    choice.kind === 'kong' ? 'kong_ming' : choice.kind === 'pong' ? 'pong' : 'chow';
  melds[seat] = [...melds[seat], { type: meldType, tiles: meldTiles, fromSeat }];

  if (choice.kind === 'kong') {
    return drawNextTileFor(
      { ...state, hands, discards, melds, pendingClaims: [], claimSeat: null, passedClaimSeats: [] },
      seat,
      true,
      `${seatLabel} 明杠「${MJ_TILE_META[tile].fullName}」！`,
    );
  }

  return {
    ...state,
    phase: 'playing',
    hands,
    discards,
    melds,
    turn: seat,
    lastDrawnTile: null,
    pendingClaims: [],
    claimSeat: null,
    passedClaimSeats: [],
    lastActionNote: `${seatLabel} ${choice.kind === 'pong' ? '碰' : '吃'}了「${MJ_TILE_META[tile].fullName}」！`,
  };
}

/**
 * 严格按国标优先级「胡 > 杠/碰 > 吃」仲裁真人席位与 AI 席位的鸣牌请求：
 * - 支持任意数量真人席位（单机 [0] 或联机 [0..3]），若高优先级席位为真人则挂起等待其选择，点“过”后继续向后顺延！
 */
function resolveClaimsAfterDiscard(
  state: MjState,
  humanSeats: readonly number[],
  passedSeats: readonly number[],
): MjState {
  const { seat: fromSeat, tile } = state.lastDiscard!;
  const humanSet = new Set(humanSeats);
  const passedSet = new Set(passedSeats);

  // 1) 优先级 1：荣和胡牌（按逆时针截胡顺序）
  const huSeats: number[] = [];
  for (let offset = 1; offset <= 3; offset++) {
    const s = (fromSeat + offset) % 4;
    if (passedSet.has(s)) continue;
    const opts = getSeatClaimOptions(state, s, fromSeat, tile);
    if (opts.some((o) => o.kind === 'hu')) huSeats.push(s);
  }
  if (huSeats.length > 0) {
    const firstHu = huSeats[0];
    const opts = getSeatClaimOptions(state, firstHu, fromSeat, tile);
    if (humanSet.has(firstHu)) {
      const claimOpts = huSeats.length > 1 ? opts.filter((o) => o.kind === 'hu') : opts;
      return {
        ...state,
        phase: 'claiming',
        claimSeat: firstHu,
        pendingClaims: claimOpts,
        passedClaimSeats: [...passedSeats],
      };
    }
    const huOpt = opts.find((o) => o.kind === 'hu')!;
    return executeClaim(state, firstHu, huOpt);
  }

  // 2) 优先级 2：明杠 / 碰牌
  for (let offset = 1; offset <= 3; offset++) {
    const s = (fromSeat + offset) % 4;
    if (passedSet.has(s)) continue;
    const opts = getSeatClaimOptions(state, s, fromSeat, tile);
    const hasPongOrKong = opts.some((o) => o.kind === 'kong' || o.kind === 'pong');
    if (!hasPongOrKong) continue;
    if (humanSet.has(s)) {
      return {
        ...state,
        phase: 'claiming',
        claimSeat: s,
        pendingClaims: opts,
        passedClaimSeats: [...passedSeats],
      };
    }
    const kong = opts.find((o) => o.kind === 'kong');
    if (kong) return executeClaim(state, s, kong);
    const pong = opts.find((o) => o.kind === 'pong');
    if (pong && (tile >= 27 || state.hands[s].length <= 10)) {
      return executeClaim(state, s, pong);
    }
  }

  // 3) 优先级 3：下家吃牌
  const nextSeat = (fromSeat + 1) % 4;
  if (!passedSet.has(nextSeat) && humanSet.has(nextSeat)) {
    const opts = getSeatClaimOptions(state, nextSeat, fromSeat, tile).filter((o) => o.kind === 'chow');
    if (opts.length > 0) {
      return {
        ...state,
        phase: 'claiming',
        claimSeat: nextSeat,
        pendingClaims: opts,
        passedClaimSeats: [...passedSeats],
      };
    }
  }

  return drawNextTileFor(state, nextSeat);
}

/** 实用向听/孤张估价 AI：优先保留顺子/刻子/搭子，先打孤立字牌与边张 */
export function pickMahjongAiDiscard(state: MjState, seat: number): number {
  const hand = state.hands[seat];
  const counts = toCounts(hand);
  let worstTile = hand[hand.length - 1];
  let worstVal = Infinity;

  const tried = new Set<number>();
  for (const t of hand) {
    if (tried.has(t)) continue;
    tried.add(t);
    let val = 0;
    if (counts[t] >= 3) val += 36;
    else if (counts[t] === 2) val += 18;
    if (t < 27) {
      const pos = t % 9;
      if (pos > 0 && counts[t - 1] > 0) val += 14;
      if (pos < 8 && counts[t + 1] > 0) val += 14;
      if (pos > 1 && counts[t - 2] > 0) val += 6;
      if (pos < 7 && counts[t + 2] > 0) val += 6;
      // 中张(3..7)比边张更有成顺潜力
      val += 4 - Math.abs(pos - 4);
    } else {
      // 单张字牌优先打出
      if (counts[t] === 1) val -= 8;
    }
    val += Math.random() * 1.5;
    if (val < worstVal) {
      worstVal = val;
      worstTile = t;
    }
  }
  return worstTile;
}
