export type JungleSide = 'red' | 'blue';
export type JungleRank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type JungleCombatOutcome = 'capture' | 'mutual' | 'illegal';

export interface JunglePiece {
  id: number;
  side: JungleSide;
  rank: JungleRank;
  revealed: boolean;
}

export type JungleAction =
  | {
      kind: 'flip';
      r: number;
      c: number;
      piece?: JunglePiece;
    }
  | {
      kind: 'move';
      fromR: number;
      fromC: number;
      toR: number;
      toC: number;
      outcome: 'step' | 'capture' | 'mutual';
      mover: JunglePiece;
      captured: JunglePiece | null;
    };

export interface JungleHistoryEntry {
  board: Array<Array<JunglePiece | null>>;
  turnSeat: 0 | 1;
  seatSides: [JungleSide | null, JungleSide | null];
  deadRed: JungleRank[];
  deadBlue: JungleRank[];
  quietMoves: number;
  lastAction: JungleAction | null;
}

export interface JungleState {
  board: Array<Array<JunglePiece | null>>; // 4 rows × 4 cols（标准十六格斗兽暗棋）
  turnSeat: 0 | 1;
  /** 首翻定色：第 1 次翻出什么颜色即执该色，对家自动执另一色 */
  seatSides: [JungleSide | null, JungleSide | null];
  deadRed: JungleRank[];
  deadBlue: JungleRank[];
  quietMoves: number;
  winner: JungleSide | 'draw' | null;
  winnerSeat: 0 | 1 | null;
  winReason: string;
  lastAction: JungleAction | null;
  history: JungleHistoryEntry[];
}

export const JUNGLE_ROWS = 4;
export const JUNGLE_COLS = 4;

export const JUNGLE_NAMES: Record<JungleRank, { name: string; icon: string }> = {
  8: { name: '象', icon: '🐘' },
  7: { name: '狮', icon: '🦁' },
  6: { name: '虎', icon: '🐯' },
  5: { name: '豹', icon: '🐆' },
  4: { name: '狼', icon: '🐺' },
  3: { name: '狗', icon: '🐕' },
  2: { name: '猫', icon: '🐱' },
  1: { name: '鼠', icon: '🐭' },
};

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

function cloneBoard(board: Array<Array<JunglePiece | null>>): Array<Array<JunglePiece | null>> {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

/**
 * 斗兽暗棋相克判定：
 * - 象(8) > 狮(7) > 虎(6) > 豹(5) > 狼(4) > 狗(3) > 猫(2) > 鼠(1)
 * - 特例：鼠(1) 吃 象(8)，象(8) 不能吃 鼠(1)
 * - 同级相遇（如象撞象、虎撞虎、鼠撞鼠）：同归于尽（'mutual'）！
 */
export function resolveJungleCombat(attackerRank: JungleRank, defenderRank: JungleRank): JungleCombatOutcome {
  if (attackerRank === defenderRank) return 'mutual';
  if (attackerRank === 1 && defenderRank === 8) return 'capture';
  if (attackerRank === 8 && defenderRank === 1) return 'illegal';
  return attackerRank > defenderRank ? 'capture' : 'illegal';
}

/** 创建全新 4×4 十六格盲牌翻面「狮虎兽」棋局（16 枚棋子洗混全部背面朝上扣置） */
export function createJungleState(rng: () => number = Math.random): JungleState {
  const pool: JunglePiece[] = [];
  let nextId = 0;
  for (const side of ['red', 'blue'] as const) {
    for (let rank = 1 as JungleRank; rank <= 8; rank = (rank + 1) as JungleRank) {
      pool.push({
        id: nextId++,
        side,
        rank,
        revealed: false,
      });
    }
  }
  // Fisher-Yates 洗牌
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  const board: Array<Array<JunglePiece | null>> = Array.from({ length: JUNGLE_ROWS }, (_, r) =>
    Array.from({ length: JUNGLE_COLS }, (__, c) => pool[r * JUNGLE_COLS + c]),
  );

  return {
    board,
    turnSeat: 0,
    seatSides: [null, null],
    deadRed: [],
    deadBlue: [],
    quietMoves: 0,
    winner: null,
    winnerSeat: null,
    winReason: '',
    lastAction: null,
    history: [],
  };
}

/** 获取指定已翻开明牌在当前回合的所有合法走吃动作（暗牌阻挡不可穿、不可盲吃） */
export function getJunglePieceMoves(state: JungleState, r: number, c: number): Extract<JungleAction, { kind: 'move' }>[] {
  if (state.winner) return [];
  const activeSide = state.seatSides[state.turnSeat];
  if (!activeSide) return [];
  const p = state.board[r]?.[c];
  if (!p || !p.revealed || p.side !== activeSide) return [];

  const moves: Extract<JungleAction, { kind: 'move' }>[] = [];
  for (const [dr, dc] of DIRS) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= JUNGLE_ROWS || nc < 0 || nc >= JUNGLE_COLS) continue;
    const target = state.board[nr][nc];
    if (!target) {
      moves.push({
        kind: 'move',
        fromR: r,
        fromC: c,
        toR: nr,
        toC: nc,
        outcome: 'step',
        mover: { ...p },
        captured: null,
      });
      continue;
    }
    // 未翻开暗牌阻挡通路，不可盲吃！
    if (!target.revealed || target.side === p.side) continue;
    const combat = resolveJungleCombat(p.rank, target.rank);
    if (combat === 'capture' || combat === 'mutual') {
      moves.push({
        kind: 'move',
        fromR: r,
        fromC: c,
        toR: nr,
        toC: nc,
        outcome: combat,
        mover: { ...p },
        captured: { ...target },
      });
    }
  }
  return moves;
}

/** 获取当前回合全部合法动作（翻任意暗牌 + 走/吃任意己方明牌） */
export function getAllJungleActions(state: JungleState): JungleAction[] {
  if (state.winner) return [];
  const actions: JungleAction[] = [];
  const activeSide = state.seatSides[state.turnSeat];

  for (let r = 0; r < JUNGLE_ROWS; r++) {
    for (let c = 0; c < JUNGLE_COLS; c++) {
      const cell = state.board[r][c];
      if (!cell) continue;
      if (!cell.revealed) {
        actions.push({ kind: 'flip', r, c });
      } else if (activeSide && cell.side === activeSide) {
        actions.push(...getJunglePieceMoves(state, r, c));
      }
    }
  }
  return actions;
}

function countRemainingSides(board: Array<Array<JunglePiece | null>>): { red: number; blue: number; dark: number } {
  let red = 0;
  let blue = 0;
  let dark = 0;
  for (let r = 0; r < JUNGLE_ROWS; r++) {
    for (let c = 0; c < JUNGLE_COLS; c++) {
      const p = board[r][c];
      if (!p) continue;
      if (p.side === 'red') red++;
      else blue++;
      if (!p.revealed) dark++;
    }
  }
  return { red, blue, dark };
}

export function getJungleAliveCounts(state: JungleState): { redAlive: number; blueAlive: number; darkCount: number } {
  const c = countRemainingSides(state.board);
  return { redAlive: c.red, blueAlive: c.blue, darkCount: c.dark };
}

/** 翻开指定格子的暗牌（若是全场第 1 翻则自动触发首翻定色！） */
export function applyJungleFlip(state: JungleState, r: number, c: number): JungleState | null {
  if (state.winner) return null;
  const cell = state.board[r]?.[c];
  if (!cell || cell.revealed) return null;

  const snap: JungleHistoryEntry = {
    board: cloneBoard(state.board),
    turnSeat: state.turnSeat,
    seatSides: [...state.seatSides] as [JungleSide | null, JungleSide | null],
    deadRed: [...state.deadRed],
    deadBlue: [...state.deadBlue],
    quietMoves: state.quietMoves,
    lastAction: state.lastAction,
  };

  const nextBoard = cloneBoard(state.board);
  const flipped = nextBoard[r][c]!;
  flipped.revealed = true;

  const nextSeatSides: [JungleSide | null, JungleSide | null] = [...state.seatSides] as [
    JungleSide | null,
    JungleSide | null,
  ];
  if (nextSeatSides[0] === null || nextSeatSides[1] === null) {
    const mySeat = state.turnSeat;
    const otherSeat = (1 - mySeat) as 0 | 1;
    nextSeatSides[mySeat] = flipped.side;
    nextSeatSides[otherSeat] = flipped.side === 'red' ? 'blue' : 'red';
  }

  const nextTurnSeat = (1 - state.turnSeat) as 0 | 1;
  const action: JungleAction = { kind: 'flip', r, c, piece: { ...flipped } };

  const nextState: JungleState = {
    board: nextBoard,
    turnSeat: nextTurnSeat,
    seatSides: nextSeatSides,
    deadRed: [...state.deadRed],
    deadBlue: [...state.deadBlue],
    quietMoves: 0,
    winner: null,
    winnerSeat: null,
    winReason: '',
    lastAction: action,
    history: [...state.history, snap],
  };

  // 若翻完最后一枚暗牌后对家无任何可动棋子（被困毙），直接判当前翻牌方获胜
  if (getAllJungleActions(nextState).length === 0) {
    const mySide = nextSeatSides[state.turnSeat]!;
    const oppSide = nextSeatSides[nextTurnSeat]!;
    nextState.winner = mySide;
    nextState.winnerSeat = state.turnSeat;
    nextState.winReason = `${oppSide === 'red' ? '红方' : '蓝方'}被困无路可走，${mySide === 'red' ? '红方' : '蓝方'}获胜！`;
  }

  return nextState;
}

/** 执行己方已翻开兽牌的走子 / 吃子 / 同归于尽 */
export function applyJungleMove(
  state: JungleState,
  fromR: number,
  fromC: number,
  toR: number,
  toC: number,
): JungleState | null {
  const legal = getJunglePieceMoves(state, fromR, fromC).find((m) => m.toR === toR && m.toC === toC);
  if (!legal) return null;

  const snap: JungleHistoryEntry = {
    board: cloneBoard(state.board),
    turnSeat: state.turnSeat,
    seatSides: [...state.seatSides] as [JungleSide | null, JungleSide | null],
    deadRed: [...state.deadRed],
    deadBlue: [...state.deadBlue],
    quietMoves: state.quietMoves,
    lastAction: state.lastAction,
  };

  const nextBoard = cloneBoard(state.board);
  const mover = nextBoard[fromR][fromC]!;
  const target = nextBoard[toR][toC];
  const deadRed = [...state.deadRed];
  const deadBlue = [...state.deadBlue];

  const pushDead = (p: JunglePiece) => {
    if (p.side === 'red') deadRed.push(p.rank);
    else deadBlue.push(p.rank);
  };

  nextBoard[fromR][fromC] = null;
  if (legal.outcome === 'mutual' && target) {
    // 同级相遇同归于尽：双方棋子同时阵亡移出棋盘！
    nextBoard[toR][toC] = null;
    pushDead(mover);
    pushDead(target);
  } else {
    if (target) pushDead(target);
    nextBoard[toR][toC] = mover;
  }

  const nextQuiet = legal.outcome === 'step' ? state.quietMoves + 1 : 0;
  const nextTurnSeat = (1 - state.turnSeat) as 0 | 1;
  const mySide = state.seatSides[state.turnSeat]!;
  const oppSide = state.seatSides[nextTurnSeat]!;
  const counts = countRemainingSides(nextBoard);

  let winner: JungleSide | 'draw' | null = null;
  let winnerSeat: 0 | 1 | null = null;
  let winReason = '';

  const myRemain = mySide === 'red' ? counts.red : counts.blue;
  const oppRemain = oppSide === 'red' ? counts.red : counts.blue;

  if (myRemain === 0 && oppRemain === 0) {
    winner = 'draw';
    winReason = '最后双兽同归于尽 · 握手言和！';
  } else if (oppRemain === 0) {
    winner = mySide;
    winnerSeat = state.turnSeat;
    winReason = `${mySide === 'red' ? '红方' : '蓝方'}全歼敌兽获胜！`;
  } else if (myRemain === 0) {
    winner = oppSide;
    winnerSeat = nextTurnSeat;
    winReason = `${oppSide === 'red' ? '红方' : '蓝方'}余兽存活获胜！`;
  } else if (nextQuiet >= 40) {
    winner = 'draw';
    winReason = '连续40步无翻牌无吃子 · 握手言和！';
  }

  const nextState: JungleState = {
    board: nextBoard,
    turnSeat: nextTurnSeat,
    seatSides: [...state.seatSides] as [JungleSide | null, JungleSide | null],
    deadRed,
    deadBlue,
    quietMoves: nextQuiet,
    winner,
    winnerSeat,
    winReason,
    lastAction: legal,
    history: [...state.history, snap],
  };

  if (!winner && getAllJungleActions(nextState).length === 0) {
    nextState.winner = mySide;
    nextState.winnerSeat = state.turnSeat;
    nextState.winReason = `${oppSide === 'red' ? '红方' : '蓝方'}困毙无路可走，${mySide === 'red' ? '红方' : '蓝方'}获胜！`;
  }

  return nextState;
}

/** 通用应用一步动作（翻牌或走吃） */
export function applyJungleAction(state: JungleState, action: JungleAction): JungleState | null {
  if (action.kind === 'flip') {
    return applyJungleFlip(state, action.r, action.c);
  }
  return applyJungleMove(state, action.fromR, action.fromC, action.toR, action.toC);
}

export function undoJungleMove(state: JungleState, steps = 1): JungleState {
  let cur = state;
  for (let i = 0; i < steps && cur.history.length > 0; i++) {
    const snap = cur.history[cur.history.length - 1];
    cur = {
      board: cloneBoard(snap.board),
      turnSeat: snap.turnSeat,
      seatSides: [...snap.seatSides] as [JungleSide | null, JungleSide | null],
      deadRed: [...snap.deadRed],
      deadBlue: [...snap.deadBlue],
      quietMoves: snap.quietMoves,
      winner: null,
      winnerSeat: null,
      winReason: '',
      lastAction: snap.lastAction,
      history: cur.history.slice(0, -1),
    };
  }
  return cur;
}

const RANK_SCORE: Record<JungleRank, number> = {
  1: 68, // 鼠可猎象，战略价值极高！
  2: 24,
  3: 34,
  4: 48,
  5: 64,
  6: 88,
  7: 112,
  8: 132,
};

function isThreatenedAt(
  board: Array<Array<JunglePiece | null>>,
  r: number,
  c: number,
  piece: JunglePiece,
  includeMutual = false,
): boolean {
  for (const [dr, dc] of DIRS) {
    const nr = r + dr;
    const nc = c + dc;
    const adj = board[nr]?.[nc];
    if (!adj || !adj.revealed || adj.side === piece.side) continue;
    const res = resolveJungleCombat(adj.rank, piece.rank);
    if (res === 'capture' || (includeMutual && res === 'mutual')) return true;
  }
  return false;
}

function evalMaterialBalance(board: Array<Array<JunglePiece | null>>, aiSide: JungleSide): number {
  let diff = 0;
  for (let r = 0; r < JUNGLE_ROWS; r++) {
    for (let c = 0; c < JUNGLE_COLS; c++) {
      const p = board[r][c];
      if (!p || !p.revealed) continue;
      const v = RANK_SCORE[p.rank];
      diff += p.side === aiSide ? v : -v;
    }
  }
  return diff;
}

/** 智能斗兽暗棋 AI：兼顾吃大子、小鼠猎象、避开天敌、安全翻暗牌、残局追猎与和棋权衡 */
export function pickJungleAiAction(state: JungleState): JungleAction | null {
  const actions = getAllJungleActions(state);
  if (actions.length === 0) return null;

  const aiSeat = state.turnSeat;
  const aiSide = state.seatSides[aiSeat];
  // 若首翻未定色，随机翻一张中心或四角盲牌
  if (!aiSide) {
    return actions[Math.floor(Math.random() * actions.length)];
  }

  const curBalance = evalMaterialBalance(state.board, aiSide);
  let best: JungleAction = actions[0];
  let bestScore = -Infinity;

  for (const act of actions) {
    let score = Math.random() * 4.5;

    if (act.kind === 'move') {
      const next = applyJungleMove(state, act.fromR, act.fromC, act.toR, act.toC);
      if (!next) continue;
      if (next.winner === aiSide) return act;
      if (next.winner === 'draw') {
        // 劣势求稳逼和得分高，大优则尽量避免主动走成和棋
        score += curBalance < -20 ? 180 : curBalance > 30 ? -120 : 12;
      } else if (next.winner && next.winner !== aiSide) {
        score -= 50000;
      } else if (act.outcome === 'capture' && act.captured) {
        score += RANK_SCORE[act.captured.rank] * 1.45;
        if (act.mover.rank === 1 && act.captured.rank === 8) score += 95; // 鼠吃象暴击奖励！
        if (isThreatenedAt(next.board, act.toR, act.toC, act.mover)) {
          score -= RANK_SCORE[act.mover.rank] * 0.92;
        }
      } else if (act.outcome === 'mutual' && act.captured) {
        // 同归于尽：若原本己方正被威胁或对方是高阶核心，果断兑子！
        const wasInDanger = isThreatenedAt(state.board, act.fromR, act.fromC, act.mover);
        score += wasInDanger ? 48 : act.mover.rank >= 7 ? 16 : 8;
      } else {
        // 普通走步：若原位置正被天敌紧贴，优先逃跑；也警觉同级兑子风险
        const wasInDanger = isThreatenedAt(state.board, act.fromR, act.fromC, act.mover);
        const nowInDanger = isThreatenedAt(next.board, act.toR, act.toC, act.mover);
        const nowMutualRisk = isThreatenedAt(next.board, act.toR, act.toC, act.mover, true);
        if (wasInDanger && !nowInDanger) score += RANK_SCORE[act.mover.rank] * 0.95;
        if (!wasInDanger && nowInDanger) score -= RANK_SCORE[act.mover.rank] * 1.15;
        else if (!wasInDanger && nowMutualRisk && curBalance > 30) score -= RANK_SCORE[act.mover.rank] * 0.25;

        // 全盘曼哈顿追猎梯度：主动逼近可吃的敌兽，避免残局原地游荡至 40 步判和
        let bestChaseGain = 0;
        for (let r = 0; r < JUNGLE_ROWS; r++) {
          for (let c = 0; c < JUNGLE_COLS; c++) {
            const enemy = next.board[r][c];
            if (!enemy || !enemy.revealed || enemy.side === aiSide) continue;
            if (resolveJungleCombat(act.mover.rank, enemy.rank) === 'capture') {
              const oldDist = Math.abs(act.fromR - r) + Math.abs(act.fromC - c);
              const newDist = Math.abs(act.toR - r) + Math.abs(act.toC - c);
              if (newDist < oldDist) {
                const gain = (RANK_SCORE[enemy.rank] * (newDist === 1 ? 0.36 : 0.16)) / newDist;
                if (gain > bestChaseGain) bestChaseGain = gain;
              }
            }
          }
        }
        score += bestChaseGain + 6;
      }
    } else {
      // 翻暗牌评估（注意：真实暗棋 AI 绝不偷看暗牌底面，仅根据周围已知明牌推理风险！）
      score += 26;
      for (const [dr, dc] of DIRS) {
        const adj = state.board[act.r + dr]?.[act.c + dc];
        if (!adj || !adj.revealed) continue;
        if (adj.side === aiSide) {
          // 紧挨自家大象翻牌有翻出敌鼠风险；紧挨自家狮虎则较安全可顺手吃小兽
          if (adj.rank === 8) score -= 14;
          else if (adj.rank >= 6) score += 8;
          else if (adj.rank <= 2) score -= 8;
        } else {
          // 紧挨敌方高阶兽翻牌容易白送给对方吃，除非敌方是大象（有翻出己方鼠反杀的惊喜）
          if (adj.rank >= 6 && adj.rank < 8) score -= 16;
          else if (adj.rank <= 3) score += 6;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      best = act;
    }
  }

  return best;
}
