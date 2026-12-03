export type PokerSuit = '♠' | '♥' | '♣' | '♦' | 'joker';

export interface DdzCard {
  id: number;
  /** 3..10, 11=J, 12=Q, 13=K, 14=A, 15=2, 16=小王, 17=大王 */
  rank: number;
  suit: PokerSuit;
  label: string;
  isRed: boolean;
}

export type DdzPatternType =
  | 'single'
  | 'pair'
  | 'triple'
  | 'triple_one'
  | 'triple_pair'
  | 'straight'
  | 'double_straight'
  | 'airplane'
  | 'airplane_singles'
  | 'airplane_pairs'
  | 'four_two_singles'
  | 'four_two_pairs'
  | 'bomb'
  | 'rocket';

export interface DdzHandPattern {
  type: DdzPatternType;
  mainRank: number;
  length: number;
  cards: DdzCard[];
  label: string;
}

export interface DdzState {
  phase: 'bidding' | 'playing' | 'ended';
  hands: [DdzCard[], DdzCard[], DdzCard[]];
  kitty: DdzCard[];
  landlord: number; // -1 during bidding, 0|1|2 after
  turn: number; // 0 = human, 1 = right AI, 2 = left AI
  bidTurn: number;
  bidHighest: number;
  bidWinner: number;
  bids: [number | null, number | null, number | null];
  lastPlay: { seat: number; pattern: DdzHandPattern } | null;
  lastTableActions: [string, string, string];
  passCount: number;
  bombCount: number;
  multiplier: number;
  winnerSeat: number | null;
  winnerRole: 'landlord' | 'farmers' | null;
  isSpring: boolean;
  playCounts: [number, number, number];
  startBidSeat?: number;
  redealCount?: number;
}

const RANK_LABELS: Record<number, string> = {
  3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
  11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2', 16: '小王', 17: '大王',
};

export function sortDdzCards(cards: DdzCard[]): DdzCard[] {
  return cards.slice().sort((a, b) => (b.rank !== a.rank ? b.rank - a.rank : a.id - b.id));
}

export function createDdzDeck(): DdzCard[] {
  const suits: PokerSuit[] = ['♠', '♥', '♣', '♦'];
  const deck: DdzCard[] = [];
  let id = 0;
  for (let rank = 3; rank <= 15; rank++) {
    for (const suit of suits) {
      deck.push({
        id: id++,
        rank,
        suit,
        label: RANK_LABELS[rank],
        isRed: suit === '♥' || suit === '♦',
      });
    }
  }
  deck.push({ id: id++, rank: 16, suit: 'joker', label: '小王', isRed: false });
  deck.push({ id: id++, rank: 17, suit: 'joker', label: '大王', isRed: true });
  return deck;
}

export function createDdzState(seed?: number, startBidSeat?: number, redealCount = 0): DdzState {
  const deck = createDdzDeck();
  let rng = (typeof seed === 'number' ? seed : Date.now() + redealCount * 7919) >>> 0;
  const nextRand = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 0x100000000;
  };
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const firstSeat =
    typeof startBidSeat === 'number'
      ? ((startBidSeat % 3) + 3) % 3
      : typeof seed === 'number'
        ? 0
        : Math.floor(Math.random() * 3);
  return {
    phase: 'bidding',
    hands: [
      sortDdzCards(deck.slice(0, 17)),
      sortDdzCards(deck.slice(17, 34)),
      sortDdzCards(deck.slice(34, 51)),
    ],
    kitty: sortDdzCards(deck.slice(51, 54)),
    landlord: -1,
    turn: firstSeat,
    bidTurn: firstSeat,
    bidHighest: 0,
    bidWinner: -1,
    bids: [null, null, null],
    lastPlay: null,
    lastTableActions: ['', '', ''],
    passCount: 0,
    bombCount: 0,
    multiplier: 1,
    winnerSeat: null,
    winnerRole: null,
    isSpring: false,
    playCounts: [0, 0, 0],
    startBidSeat: firstSeat,
    redealCount,
  };
}

export function classifyDoudizhuHand(cards: DdzCard[], prev: DdzHandPattern | null = null): DdzHandPattern | null {
  const n = cards.length;
  if (n === 0) return null;
  const sorted = sortDdzCards(cards);
  const counts = new Map<number, number>();
  for (const c of sorted) counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
  const groups = Array.from(counts.entries()).sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0] - b[0]));

  // 王炸
  if (n === 2 && counts.has(16) && counts.has(17)) {
    return { type: 'rocket', mainRank: 17, length: 2, cards: sorted, label: '🚀 王炸！' };
  }
  if (n === 1) {
    return { type: 'single', mainRank: sorted[0].rank, length: 1, cards: sorted, label: sorted[0].label };
  }
  if (n === 2 && groups.length === 1) {
    return { type: 'pair', mainRank: groups[0][0], length: 2, cards: sorted, label: `对${RANK_LABELS[groups[0][0]]}` };
  }
  if (n === 3 && groups.length === 1) {
    return { type: 'triple', mainRank: groups[0][0], length: 3, cards: sorted, label: `三张${RANK_LABELS[groups[0][0]]}` };
  }
  if (n === 4 && groups.length === 1) {
    return { type: 'bomb', mainRank: groups[0][0], length: 4, cards: sorted, label: `💣 炸弹 ${RANK_LABELS[groups[0][0]]}` };
  }
  if (n === 4 && groups[0][1] === 3) {
    return { type: 'triple_one', mainRank: groups[0][0], length: 4, cards: sorted, label: `三带一 (${RANK_LABELS[groups[0][0]]})` };
  }
  if (n === 5 && groups.length === 2 && groups[0][1] === 3 && groups[1][1] === 2) {
    return { type: 'triple_pair', mainRank: groups[0][0], length: 5, cards: sorted, label: `三带二 (${RANK_LABELS[groups[0][0]]})` };
  }

  // 顺子（>=5 连单，不含 2 和王）
  if (n >= 5 && groups.every((g) => g[1] === 1 && g[0] <= 14)) {
    const ranks = groups.map((g) => g[0]).sort((a, b) => a - b);
    if (ranks[ranks.length - 1] - ranks[0] === n - 1) {
      return { type: 'straight', mainRank: ranks[0], length: n, cards: sorted, label: `顺子 (${n}张)` };
    }
  }

  // 连对（>=3 连对，不含 2 和王）
  if (n >= 6 && n % 2 === 0 && groups.every((g) => g[1] === 2 && g[0] <= 14)) {
    const ranks = groups.map((g) => g[0]).sort((a, b) => a - b);
    if (ranks[ranks.length - 1] - ranks[0] === ranks.length - 1) {
      return { type: 'double_straight', mainRank: ranks[0], length: ranks.length, cards: sorted, label: `连对 (${ranks.length}对)` };
    }
  }

  // 多解候选收集（例如 3333 4444 可解作四带两对或飞机带单，444 555 666 777 可解作 4 连纯飞机或 3 连飞机带单）
  const candidates: DdzHandPattern[] = [];

  // 四带二（两单或两对，四带二单不拆双王；双四张时取较大四张作为主牌点）
  if (n === 6 && groups[0][1] === 4 && !(counts.has(16) && counts.has(17))) {
    candidates.push({ type: 'four_two_singles', mainRank: groups[0][0], length: 6, cards: sorted, label: `四带二` });
  }
  if (n === 8 && groups[0][1] === 4 && groups.slice(1).every((g) => g[1] % 2 === 0)) {
    const fourRanks = groups.filter((g) => g[1] === 4).map((g) => g[0]);
    const mainFour = Math.max(...fourRanks);
    candidates.push({ type: 'four_two_pairs', mainRank: mainFour, length: 8, cards: sorted, label: `四带两对` });
  }

  // 飞机（纯飞机 / 飞机带单 / 飞机带对；同一长度优先取较大起始点数）
  const tripleRanks = groups.filter((g) => g[1] >= 3 && g[0] <= 14).map((g) => g[0]).sort((a, b) => a - b);
  if (tripleRanks.length >= 2) {
    for (let k = tripleRanks.length; k >= 2; k--) {
      for (let start = tripleRanks.length - k; start >= 0; start--) {
        if (tripleRanks[start + k - 1] - tripleRanks[start] !== k - 1) continue;
        const seqMin = tripleRanks[start];
        if (n === k * 3) {
          candidates.push({ type: 'airplane', mainRank: seqMin, length: k, cards: sorted, label: `✈️ 飞机 (${k}连)` });
        }
        if (n === k * 4) {
          candidates.push({ type: 'airplane_singles', mainRank: seqMin, length: k, cards: sorted, label: `✈️ 飞机带翅膀` });
        }
        if (n === k * 5) {
          const seqSet = new Set(tripleRanks.slice(start, start + k));
          let okPairs = true;
          let pairCnt = 0;
          for (const [rk, cnt] of counts.entries()) {
            const rem = seqSet.has(rk) ? cnt - 3 : cnt;
            if (rem % 2 !== 0) {
              okPairs = false;
              break;
            }
            pairCnt += rem / 2;
          }
          if (okPairs && pairCnt === k) {
            candidates.push({ type: 'airplane_pairs', mainRank: seqMin, length: k, cards: sorted, label: `✈️ 飞机带对` });
          }
        }
      }
    }
  }

  if (candidates.length === 0) return null;
  if (prev) {
    const beating = candidates.find((cand) => canBeatDoudizhu(cand, prev));
    if (beating) return beating;
  }
  return candidates[0];
}

export function canBeatDoudizhu(play: DdzHandPattern, prev: DdzHandPattern | null): boolean {
  if (!prev) return true;
  if (play.type === 'rocket') return true;
  if (prev.type === 'rocket') return false;
  if (play.type === 'bomb' && prev.type !== 'bomb') return true;
  if (play.type !== prev.type || play.length !== prev.length) return false;
  return play.mainRank > prev.mainRank;
}

export function applyDdzBid(state: DdzState, seat: number, score: 0 | 1 | 2 | 3): DdzState | null {
  if (state.phase !== 'bidding' || state.bidTurn !== seat) return null;
  if (score !== 0 && score <= state.bidHighest) return null;

  const nextBids: [number | null, number | null, number | null] = [...state.bids];
  nextBids[seat] = score;
  const nextActions: [string, string, string] = [...state.lastTableActions];
  nextActions[seat] = score === 0 ? '不叫' : `叫 ${score} 分`;

  let bidHighest = state.bidHighest;
  let bidWinner = state.bidWinner;
  if (score > bidHighest) {
    bidHighest = score;
    bidWinner = seat;
  }

  const allBid = nextBids.every((b) => b !== null);
  if (score === 3 || allBid) {
    // 若三人全部选择“不叫”（最高叫分为 0），前 2 次自动重洗重发并轮换首叫席位，第 3 次由首叫位保底 1 分坐庄防死循环
    if (bidHighest === 0 && (state.redealCount ?? 0) < 2) {
      const nextFirst = ((state.startBidSeat ?? 0) + 1) % 3;
      const fresh = createDdzState(undefined, nextFirst, (state.redealCount ?? 0) + 1);
      return {
        ...fresh,
        lastTableActions: ['全不叫·重发', '全不叫·重发', '全不叫·重发'],
      };
    }
    const landlord = bidWinner >= 0 ? bidWinner : (state.startBidSeat ?? 0);
    const baseScore = Math.max(1, bidHighest);
    const hands: [DdzCard[], DdzCard[], DdzCard[]] = [
      state.hands[0].slice(),
      state.hands[1].slice(),
      state.hands[2].slice(),
    ];
    hands[landlord] = sortDdzCards([...hands[landlord], ...state.kitty]);
    return {
      ...state,
      phase: 'playing',
      hands,
      landlord,
      turn: landlord,
      bids: nextBids,
      bidHighest: baseScore,
      bidWinner: landlord,
      multiplier: baseScore,
      lastTableActions: nextActions,
    };
  }

  const nextBidTurn = (seat + 1) % 3;
  return {
    ...state,
    bids: nextBids,
    bidHighest,
    bidWinner,
    turn: nextBidTurn,
    bidTurn: nextBidTurn,
    lastTableActions: nextActions,
  };
}

export function applyDdzPlay(state: DdzState, seat: number, cardIds: number[]): DdzState | null {
  if (state.phase !== 'playing' || state.turn !== seat) return null;
  const hand = state.hands[seat];
  const prevPlay = state.lastPlay && state.lastPlay.seat !== seat ? state.lastPlay.pattern : null;

  // 不出（过牌）
  if (cardIds.length === 0) {
    if (!prevPlay) return null; // 首出不可不出
    const nextActions: [string, string, string] = [...state.lastTableActions];
    nextActions[seat] = '不出';
    const nextPass = state.passCount + 1;
    const resetTrick = nextPass >= 2;
    return {
      ...state,
      turn: (seat + 1) % 3,
      passCount: resetTrick ? 0 : nextPass,
      lastPlay: resetTrick ? null : state.lastPlay,
      lastTableActions: nextActions,
    };
  }

  const idSet = new Set(cardIds);
  const chosen = hand.filter((c) => idSet.has(c.id));
  if (chosen.length !== cardIds.length) return null;
  const pat = classifyDoudizhuHand(chosen, prevPlay);
  if (!pat || !canBeatDoudizhu(pat, prevPlay)) return null;

  const nextHands: [DdzCard[], DdzCard[], DdzCard[]] = [
    state.hands[0].slice(),
    state.hands[1].slice(),
    state.hands[2].slice(),
  ];
  nextHands[seat] = hand.filter((c) => !idSet.has(c.id));

  const nextActions: [string, string, string] = [...state.lastTableActions];
  nextActions[seat] = pat.label;
  const nextCounts: [number, number, number] = [...state.playCounts];
  nextCounts[seat]++;

  const isBoom = pat.type === 'bomb' || pat.type === 'rocket';
  const bombCount = state.bombCount + (isBoom ? 1 : 0);
  let multiplier = state.multiplier * (isBoom ? 2 : 1);

  if (nextHands[seat].length === 0) {
    const isLandlord = seat === state.landlord;
    const farmers = [0, 1, 2].filter((s) => s !== state.landlord);
    const isSpring = isLandlord
      ? farmers.every((f) => nextCounts[f] === 0)
      : nextCounts[state.landlord] <= 1;
    if (isSpring) multiplier *= 2;
    return {
      ...state,
      phase: 'ended',
      hands: nextHands,
      lastPlay: { seat, pattern: pat },
      lastTableActions: nextActions,
      passCount: 0,
      bombCount,
      multiplier,
      winnerSeat: seat,
      winnerRole: isLandlord ? 'landlord' : 'farmers',
      isSpring,
      playCounts: nextCounts,
    };
  }

  return {
    ...state,
    hands: nextHands,
    turn: (seat + 1) % 3,
    lastPlay: { seat, pattern: pat },
    lastTableActions: nextActions,
    passCount: 0,
    bombCount,
    multiplier,
    playCounts: nextCounts,
  };
}

/** 智能提示合法出牌列表（按从小到大排序，首出推荐顺子/连对/三带/单对，跟牌推荐最小可压牌型） */
export function findDoudizhuHints(hand: DdzCard[], prev: DdzHandPattern | null): DdzCard[][] {
  const byRank = new Map<number, DdzCard[]>();
  for (const c of sortDdzCards(hand)) {
    const arr = byRank.get(c.rank) ?? [];
    arr.push(c);
    byRank.set(c.rank, arr);
  }
  const ranksAsc = Array.from(byRank.keys()).sort((a, b) => a - b);
  const hints: DdzCard[][] = [];

  const pushUnique = (cards: DdzCard[]) => {
    const key = cards.map((c) => c.id).sort((a, b) => a - b).join(',');
    if (!hints.some((h) => h.map((c) => c.id).sort((a, b) => a - b).join(',') === key)) {
      hints.push(cards);
    }
  };

  if (!prev) {
    // 首出：若整手牌能一把出完直接返回！
    if (classifyDoudizhuHand(hand)) pushUnique(hand);
    // 尝试飞机（>=2 连三张）
    for (let i = 0; i < ranksAsc.length; i++) {
      const r0 = ranksAsc[i];
      if (r0 > 14 || byRank.get(r0)!.length < 3) continue;
      const triples: DdzCard[] = [...byRank.get(r0)!.slice(0, 3)];
      let len = 1;
      for (let r = r0 + 1; r <= 14; r++) {
        const arr = byRank.get(r);
        if (!arr || arr.length < 3) break;
        triples.push(...arr.slice(0, 3));
        len++;
        if (len >= 2) pushUnique(triples.slice());
      }
    }
    // 尝试 3+ 连对
    for (let i = 0; i < ranksAsc.length; i++) {
      const r0 = ranksAsc[i];
      if (r0 > 14 || byRank.get(r0)!.length < 2) continue;
      const pairs: DdzCard[] = [...byRank.get(r0)!.slice(0, 2)];
      let len = 1;
      for (let r = r0 + 1; r <= 14; r++) {
        const arr = byRank.get(r);
        if (!arr || arr.length < 2) break;
        pairs.push(...arr.slice(0, 2));
        len++;
        if (len >= 3) pushUnique(pairs.slice());
      }
    }
    // 尝试 5+ 顺子
    for (let i = 0; i < ranksAsc.length; i++) {
      if (ranksAsc[i] > 14) break;
      const run: DdzCard[] = [byRank.get(ranksAsc[i])![0]];
      for (let r = ranksAsc[i] + 1; r <= 14; r++) {
        const arr = byRank.get(r);
        if (!arr) break;
        run.push(arr[0]);
        if (run.length >= 5) pushUnique(run.slice());
      }
    }
    // 三带一 / 三带二 / 三张
    for (const r of ranksAsc) {
      const arr = byRank.get(r)!;
      if (arr.length === 3) {
        const kickerSingle = ranksAsc.find((kr) => kr !== r && byRank.get(kr)!.length === 1);
        if (kickerSingle !== undefined) pushUnique([...arr, byRank.get(kickerSingle)![0]]);
        const kickerPair = ranksAsc.find((kr) => kr !== r && byRank.get(kr)!.length === 2);
        if (kickerPair !== undefined) pushUnique([...arr, ...byRank.get(kickerPair)!]);
        pushUnique(arr);
      }
    }
    for (const r of ranksAsc) {
      const arr = byRank.get(r)!;
      if (arr.length === 2) pushUnique(arr);
    }
    for (const r of ranksAsc) {
      const arr = byRank.get(r)!;
      if (arr.length === 1) pushUnique(arr);
    }
    if (hints.length === 0 && hand.length > 0) pushUnique([hand[hand.length - 1]]);
    return hints;
  }

  if (prev.type === 'rocket') return [];

  if (prev.type === 'single') {
    for (const r of ranksAsc) {
      if (r > prev.mainRank) pushUnique([byRank.get(r)![0]]);
    }
  } else if (prev.type === 'pair') {
    for (const r of ranksAsc) {
      const arr = byRank.get(r)!;
      if (r > prev.mainRank && arr.length >= 2) pushUnique(arr.slice(0, 2));
    }
  } else if (prev.type === 'triple' || prev.type === 'triple_one' || prev.type === 'triple_pair') {
    for (const r of ranksAsc) {
      const arr = byRank.get(r)!;
      if (r <= prev.mainRank || arr.length < 3) continue;
      if (prev.type === 'triple') {
        pushUnique(arr.slice(0, 3));
      } else if (prev.type === 'triple_one') {
        const kr = ranksAsc.find((k) => k !== r);
        if (kr !== undefined) pushUnique([...arr.slice(0, 3), byRank.get(kr)![0]]);
      } else {
        const kr = ranksAsc.find((k) => k !== r && byRank.get(k)!.length >= 2);
        if (kr !== undefined) pushUnique([...arr.slice(0, 3), ...byRank.get(kr)!.slice(0, 2)]);
      }
    }
  } else if (prev.type === 'straight') {
    for (let start = prev.mainRank + 1; start + prev.length - 1 <= 14; start++) {
      const run: DdzCard[] = [];
      let ok = true;
      for (let r = start; r < start + prev.length; r++) {
        const arr = byRank.get(r);
        if (!arr) { ok = false; break; }
        run.push(arr[0]);
      }
      if (ok) pushUnique(run);
    }
  } else if (prev.type === 'double_straight') {
    for (let start = prev.mainRank + 1; start + prev.length - 1 <= 14; start++) {
      const run: DdzCard[] = [];
      let ok = true;
      for (let r = start; r < start + prev.length; r++) {
        const arr = byRank.get(r);
        if (!arr || arr.length < 2) { ok = false; break; }
        run.push(arr[0], arr[1]);
      }
      if (ok) pushUnique(run);
    }
  } else if (prev.type === 'airplane' || prev.type === 'airplane_singles' || prev.type === 'airplane_pairs') {
    const k = prev.length;
    for (let start = prev.mainRank + 1; start + k - 1 <= 14; start++) {
      const body: DdzCard[] = [];
      const bodyRanks = new Set<number>();
      let ok = true;
      for (let r = start; r < start + k; r++) {
        const arr = byRank.get(r);
        if (!arr || arr.length < 3) { ok = false; break; }
        body.push(arr[0], arr[1], arr[2]);
        bodyRanks.add(r);
      }
      if (!ok) continue;
      if (prev.type === 'airplane') {
        pushUnique(body);
      } else if (prev.type === 'airplane_singles') {
        const kickers: DdzCard[] = [];
        for (const r of ranksAsc) {
          if (bodyRanks.has(r)) continue;
          for (const c of byRank.get(r)!) {
            if (kickers.length < k) kickers.push(c);
          }
        }
        if (kickers.length === k) {
          const cand = [...body, ...kickers];
          const pat = classifyDoudizhuHand(cand, prev);
          if (pat && canBeatDoudizhu(pat, prev)) {
            pushUnique(cand);
          }
        }
      } else {
        const kickers: DdzCard[] = [];
        for (const r of ranksAsc) {
          if (bodyRanks.has(r)) continue;
          const arr = byRank.get(r)!;
          for (let i = 0; i + 1 < arr.length && kickers.length < k * 2; i += 2) {
            kickers.push(arr[i], arr[i + 1]);
          }
        }
        if (kickers.length === k * 2) {
          const cand = [...body, ...kickers];
          const pat = classifyDoudizhuHand(cand, prev);
          if (pat && canBeatDoudizhu(pat, prev)) pushUnique(cand);
        }
      }
    }
  } else if (prev.type === 'four_two_singles' || prev.type === 'four_two_pairs') {
    for (const r of ranksAsc) {
      const arr = byRank.get(r)!;
      if (r <= prev.mainRank || arr.length < 4) continue;
      if (prev.type === 'four_two_singles') {
        const kickers: DdzCard[] = [];
        for (const kr of ranksAsc) {
          if (kr === r) continue;
          for (const c of byRank.get(kr)!) {
            if (kickers.length < 2) kickers.push(c);
          }
        }
        if (kickers.length === 2 && !(kickers.some((c) => c.rank === 16) && kickers.some((c) => c.rank === 17))) {
          pushUnique([...arr.slice(0, 4), ...kickers]);
        }
      } else {
        const kickers: DdzCard[] = [];
        for (const kr of ranksAsc) {
          if (kr === r) continue;
          const kArr = byRank.get(kr)!;
          for (let i = 0; i + 1 < kArr.length && kickers.length < 4; i += 2) {
            kickers.push(kArr[i], kArr[i + 1]);
          }
        }
        if (kickers.length === 4) pushUnique([...arr.slice(0, 4), ...kickers]);
      }
    }
  }

  // 炸弹（可压任意非王炸且比自身小的牌型）
  for (const r of ranksAsc) {
    const arr = byRank.get(r)!;
    if (arr.length === 4 && (prev.type !== 'bomb' || r > prev.mainRank)) {
      pushUnique(arr);
    }
  }
  // 王炸
  if (byRank.has(16) && byRank.has(17)) {
    pushUnique([byRank.get(16)![0], byRank.get(17)![0]]);
  }

  return hints;
}

export function pickDdzAiBid(state: DdzState, seat: number): 0 | 1 | 2 | 3 {
  const hand = state.hands[seat];
  let power = 0;
  for (const c of hand) {
    if (c.rank === 17) power += 4;
    else if (c.rank === 16) power += 3;
    else if (c.rank === 15) power += 2;
    else if (c.rank === 14) power += 1;
  }
  const desired: 0 | 1 | 2 | 3 = power >= 9 ? 3 : power >= 6 ? 2 : power >= 4 ? 1 : 0;
  return desired > state.bidHighest ? desired : 0;
}

export function pickDdzAiPlay(state: DdzState, seat: number): number[] {
  const hand = state.hands[seat];
  const prev = state.lastPlay && state.lastPlay.seat !== seat ? state.lastPlay.pattern : null;
  const hints = findDoudizhuHints(hand, prev);
  if (hints.length === 0) return [];
  if (!prev) {
    return hints[0].map((c) => c.id);
  }
  // 若同阵营农民刚出了大牌或快要出完，选择让牌配合，绝不炸自己队友！
  const prevSeat = state.lastPlay!.seat;
  const bothFarmers = seat !== state.landlord && prevSeat !== state.landlord;
  if (bothFarmers && (prev.mainRank >= 13 || state.hands[prevSeat].length <= 4) && hand.length > 4) {
    return [];
  }
  // 非紧急情况不轻易浪费炸弹，且绝不炸同阵营农民
  const first = hints[0];
  const pat = classifyDoudizhuHand(first, prev);
  if (pat && (pat.type === 'bomb' || pat.type === 'rocket')) {
    if (bothFarmers) return [];
    if (hand.length > 6 && state.hands[prevSeat].length > 5) return [];
  }
  return first.map((c) => c.id);
}
