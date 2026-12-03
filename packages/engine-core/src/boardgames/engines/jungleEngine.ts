export type JungleSide = 'red' | 'blue';
export type JungleRank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface JunglePiece {
  side: JungleSide;
  rank: JungleRank;
}

export interface JungleMove {
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  isJump?: boolean;
  captured?: JunglePiece | null;
}

export interface JungleState {
  board: Array<Array<JunglePiece | null>>; // 9 rows × 7 cols
  turn: JungleSide;
  winner: JungleSide | null;
  winReason: string;
  lastMove: JungleMove | null;
  history: Array<{ move: JungleMove; prevTurn: JungleSide }>;
}

export const JUNGLE_ROWS = 9;
export const JUNGLE_COLS = 7;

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

export function isJungleRiver(r: number, c: number): boolean {
  return r >= 3 && r <= 5 && (c === 1 || c === 2 || c === 4 || c === 5);
}

export function getJungleTrapOwner(r: number, c: number): JungleSide | null {
  if ((r === 0 && (c === 2 || c === 4)) || (r === 1 && c === 3)) return 'blue';
  if ((r === 8 && (c === 2 || c === 4)) || (r === 7 && c === 3)) return 'red';
  return null;
}

export function getJungleDenOwner(r: number, c: number): JungleSide | null {
  if (r === 0 && c === 3) return 'blue';
  if (r === 8 && c === 3) return 'red';
  return null;
}

export function createJungleState(): JungleState {
  const board: Array<Array<JunglePiece | null>> = Array.from({ length: JUNGLE_ROWS }, () =>
    Array.from({ length: JUNGLE_COLS }, () => null),
  );
  // 蓝方（上方 rows 0..2）经典初始阵型
  const blueInit: Array<[number, number, JungleRank]> = [
    [0, 0, 7], // 狮
    [0, 6, 6], // 虎
    [1, 1, 3], // 狗
    [1, 5, 2], // 猫
    [2, 0, 1], // 鼠
    [2, 2, 5], // 豹
    [2, 4, 4], // 狼
    [2, 6, 8], // 象
  ];
  for (const [r, c, rank] of blueInit) {
    board[r][c] = { side: 'blue', rank };
    // 红方（下方 rows 6..8）严格中心对称
    board[JUNGLE_ROWS - 1 - r][JUNGLE_COLS - 1 - c] = { side: 'red', rank };
  }
  return {
    board,
    turn: 'red',
    winner: null,
    winReason: '',
    lastMove: null,
    history: [],
  };
}

function canCapture(
  attacker: JunglePiece,
  fromR: number,
  fromC: number,
  defender: JunglePiece,
  toR: number,
  toC: number,
): boolean {
  if (attacker.side === defender.side) return false;
  // 敌方踩入己方陷阱时战力归零，任意己方兽可吃！
  if (getJungleTrapOwner(toR, toC) === attacker.side) return true;

  const attInWater = isJungleRiver(fromR, fromC);
  const defInWater = isJungleRiver(toR, toC);
  // 水陆隔离：水中的鼠不可直接吃岸上任何兽（包括象），岸上的鼠也不可直接吃水中的鼠
  if (attInWater !== defInWater) return false;

  // 经典「鼠吃象」特例（且象不可吃鼠）
  if (attacker.rank === 1 && defender.rank === 8) return true;
  if (attacker.rank === 8 && defender.rank === 1) return false;
  return attacker.rank >= defender.rank;
}

const DIRS: Array<[number, number]> = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

export function getJungleLegalMoves(state: JungleState, r: number, c: number): JungleMove[] {
  if (state.winner) return [];
  const p = state.board[r]?.[c];
  if (!p || p.side !== state.turn) return [];

  const moves: JungleMove[] = [];
  for (const [dr, dc] of DIRS) {
    let nr = r + dr;
    let nc = c + dc;
    let isJump = false;
    if (nr < 0 || nr >= JUNGLE_ROWS || nc < 0 || nc >= JUNGLE_COLS) continue;

    // 狮(7)与虎(6)可沿直线跳过小河（若河道路径中无鼠阻挡）
    if (isJungleRiver(nr, nc)) {
      if (p.rank === 1) {
        // 鼠可直接涉水进入河格
      } else if (p.rank === 7 || p.rank === 6) {
        let blockedByRat = false;
        while (nr >= 0 && nr < JUNGLE_ROWS && nc >= 0 && nc < JUNGLE_COLS && isJungleRiver(nr, nc)) {
          if (state.board[nr][nc] !== null) {
            blockedByRat = true;
            break;
          }
          nr += dr;
          nc += dc;
        }
        if (blockedByRat || nr < 0 || nr >= JUNGLE_ROWS || nc < 0 || nc >= JUNGLE_COLS) continue;
        isJump = true;
      } else {
        continue;
      }
    }

    // 不可走入己方兽穴
    if (getJungleDenOwner(nr, nc) === p.side) continue;

    const target = state.board[nr][nc];
    if (!target || canCapture(p, r, c, target, nr, nc)) {
      moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, isJump, captured: target });
    }
  }
  return moves;
}

export function getAllJungleMoves(state: JungleState): JungleMove[] {
  const out: JungleMove[] = [];
  for (let r = 0; r < JUNGLE_ROWS; r++) {
    for (let c = 0; c < JUNGLE_COLS; c++) {
      if (state.board[r][c]?.side === state.turn) {
        out.push(...getJungleLegalMoves(state, r, c));
      }
    }
  }
  return out;
}

export function applyJungleMove(state: JungleState, fromR: number, fromC: number, toR: number, toC: number): JungleState | null {
  const legal = getJungleLegalMoves(state, fromR, fromC).find((m) => m.toR === toR && m.toC === toC);
  if (!legal) return null;

  const nextBoard = state.board.map((row) => row.slice());
  const mover = nextBoard[fromR][fromC]!;
  nextBoard[toR][toC] = mover;
  nextBoard[fromR][fromC] = null;

  const opp: JungleSide = state.turn === 'red' ? 'blue' : 'red';
  let winner: JungleSide | null = null;
  let winReason = '';

  if (getJungleDenOwner(toR, toC) === opp) {
    winner = state.turn;
    winReason = `${state.turn === 'red' ? '红方' : '蓝方'}攻入对方兽穴获胜！`;
  } else {
    let oppCount = 0;
    for (let r = 0; r < JUNGLE_ROWS; r++) {
      for (let c = 0; c < JUNGLE_COLS; c++) {
        if (nextBoard[r][c]?.side === opp) oppCount++;
      }
    }
    if (oppCount === 0) {
      winner = state.turn;
      winReason = `${state.turn === 'red' ? '红方' : '蓝方'}全歼敌兽获胜！`;
    }
  }

  const nextState: JungleState = {
    board: nextBoard,
    turn: opp,
    winner,
    winReason,
    lastMove: legal,
    history: [...state.history, { move: legal, prevTurn: state.turn }],
  };

  if (!winner && getAllJungleMoves(nextState).length === 0) {
    nextState.winner = state.turn;
    nextState.winReason = `${opp === 'red' ? '红方' : '蓝方'}无子可走，${state.turn === 'red' ? '红方' : '蓝方'}获胜！`;
  }
  return nextState;
}

export function undoJungleMove(state: JungleState, steps = 1): JungleState {
  let cur = state;
  for (let i = 0; i < steps && cur.history.length > 0; i++) {
    const last = cur.history[cur.history.length - 1];
    const b = cur.board.map((row) => row.slice());
    b[last.move.fromR][last.move.fromC] = b[last.move.toR][last.move.toC];
    b[last.move.toR][last.move.toC] = last.move.captured ?? null;
    const prevHist = cur.history.slice(0, -1);
    cur = {
      board: b,
      turn: last.prevTurn,
      winner: null,
      winReason: '',
      lastMove: prevHist.length ? prevHist[prevHist.length - 1].move : null,
      history: prevHist,
    };
  }
  return cur;
}

const RANK_VAL: Record<JungleRank, number> = {
  1: 55, // 鼠能克象且能下水，价值高于普通低阶兽
  2: 24,
  3: 34,
  4: 46,
  5: 62,
  6: 88,
  7: 105,
  8: 118,
};

function evalJungle(state: JungleState, aiSide: JungleSide): number {
  if (state.winner === aiSide) return 100000;
  if (state.winner && state.winner !== aiSide) return -100000;
  let score = 0;
  const enemyDenR = aiSide === 'red' ? 0 : 8;
  const myDenR = aiSide === 'red' ? 8 : 0;
  for (let r = 0; r < JUNGLE_ROWS; r++) {
    for (let c = 0; c < JUNGLE_COLS; c++) {
      const p = state.board[r][c];
      if (!p) continue;
      const distToGoal = Math.abs(r - (p.side === aiSide ? enemyDenR : myDenR)) + Math.abs(c - 3);
      const val = RANK_VAL[p.rank] + Math.max(0, 12 - distToGoal) * 3.5;
      if (p.side === aiSide) score += val;
      else score -= val;
    }
  }
  return score;
}

export function pickJungleAiMove(state: JungleState): JungleMove | null {
  const moves = getAllJungleMoves(state);
  if (moves.length === 0) return null;
  const aiSide = state.turn;
  let best = moves[0];
  let bestScore = -Infinity;

  for (const m of moves) {
    const s1 = applyJungleMove(state, m.fromR, m.fromC, m.toR, m.toC);
    if (!s1) continue;
    if (s1.winner === aiSide) return m;
    // 1 层极小化前瞻（防送吃 / 防对方直接进巢）
    const oppMoves = getAllJungleMoves(s1);
    let worstReply = evalJungle(s1, aiSide);
    if (oppMoves.length > 0) {
      worstReply = Infinity;
      for (const om of oppMoves) {
        const s2 = applyJungleMove(s1, om.fromR, om.fromC, om.toR, om.toC);
        if (!s2) continue;
        const sc = evalJungle(s2, aiSide);
        if (sc < worstReply) worstReply = sc;
      }
    }
    const jitter = Math.random() * 2.5;
    if (worstReply + jitter > bestScore) {
      bestScore = worstReply + jitter;
      best = m;
    }
  }
  return best;
}
