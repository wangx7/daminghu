export type GomokuStone = 'black' | 'white';

export interface GomokuState {
  size: number;
  board: Array<Array<GomokuStone | null>>;
  turn: GomokuStone;
  winner: GomokuStone | 'draw' | null;
  winLine: Array<[number, number]>;
  lastMove: [number, number] | null;
  history: Array<{ r: number; c: number; stone: GomokuStone }>;
}

export const GOMOKU_SIZE = 15;

export function createGomokuState(size = GOMOKU_SIZE): GomokuState {
  return {
    size,
    board: Array.from({ length: size }, () => Array.from({ length: size }, () => null)),
    turn: 'black',
    winner: null,
    winLine: [],
    lastMove: null,
    history: [],
  };
}

const AXES: Array<[number, number]> = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

function findWinLine(board: Array<Array<GomokuStone | null>>, r: number, c: number, stone: GomokuStone): Array<[number, number]> {
  const n = board.length;
  for (const [dr, dc] of AXES) {
    const line: Array<[number, number]> = [[r, c]];
    for (const sign of [-1, 1]) {
      let nr = r + dr * sign;
      let nc = c + dc * sign;
      while (nr >= 0 && nr < n && nc >= 0 && nc < n && board[nr][nc] === stone) {
        if (sign < 0) line.unshift([nr, nc]);
        else line.push([nr, nc]);
        nr += dr * sign;
        nc += dc * sign;
      }
    }
    if (line.length >= 5) return line;
  }
  return [];
}

export function applyGomokuMove(state: GomokuState, r: number, c: number): GomokuState | null {
  if (state.winner) return null;
  if (r < 0 || r >= state.size || c < 0 || c >= state.size) return null;
  if (state.board[r][c] !== null) return null;

  const nextBoard = state.board.map((row) => row.slice());
  nextBoard[r][c] = state.turn;
  const winLine = findWinLine(nextBoard, r, c, state.turn);
  const nextHistory = [...state.history, { r, c, stone: state.turn }];
  const winner: GomokuStone | 'draw' | null =
    winLine.length >= 5
      ? state.turn
      : nextHistory.length >= state.size * state.size
        ? 'draw'
        : null;

  return {
    size: state.size,
    board: nextBoard,
    turn: state.turn === 'black' ? 'white' : 'black',
    winner,
    winLine,
    lastMove: [r, c],
    history: nextHistory,
  };
}

export function undoGomokuMove(state: GomokuState, steps = 1): GomokuState {
  let cur = state;
  for (let i = 0; i < steps && cur.history.length > 0; i++) {
    const last = cur.history[cur.history.length - 1];
    const b = cur.board.map((row) => row.slice());
    b[last.r][last.c] = null;
    const prevHist = cur.history.slice(0, -1);
    const prevLast = prevHist.length ? prevHist[prevHist.length - 1] : null;
    cur = {
      size: cur.size,
      board: b,
      turn: last.stone,
      winner: null,
      winLine: [],
      lastMove: prevLast ? [prevLast.r, prevLast.c] : null,
      history: prevHist,
    };
  }
  return cur;
}

function scorePointFor(board: Array<Array<GomokuStone | null>>, r: number, c: number, stone: GomokuStone): number {
  const n = board.length;
  let total = 0;
  for (const [dr, dc] of AXES) {
    let count = 1;
    let openEnds = 0;
    for (const sign of [-1, 1]) {
      let nr = r + dr * sign;
      let nc = c + dc * sign;
      while (nr >= 0 && nr < n && nc >= 0 && nc < n && board[nr][nc] === stone) {
        count++;
        nr += dr * sign;
        nc += dc * sign;
      }
      if (nr >= 0 && nr < n && nc >= 0 && nc < n && board[nr][nc] === null) {
        openEnds++;
      }
    }
    if (count >= 5) total += 100000;
    else if (count === 4 && openEnds === 2) total += 15000;
    else if (count === 4 && openEnds === 1) total += 2800;
    else if (count === 3 && openEnds === 2) total += 2400;
    else if (count === 3 && openEnds === 1) total += 260;
    else if (count === 2 && openEnds === 2) total += 180;
    else if (count === 2 && openEnds === 1) total += 35;
    else total += 6;
  }
  return total;
}

export function pickGomokuAiMove(state: GomokuState): [number, number] | null {
  if (state.winner) return null;
  const n = state.size;
  if (state.history.length === 0) {
    const mid = Math.floor(n / 2);
    return [mid, mid];
  }
  const ai = state.turn;
  const opp: GomokuStone = ai === 'black' ? 'white' : 'black';
  const mid = (n - 1) / 2;

  let best: [number, number] | null = null;
  let bestScore = -Infinity;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (state.board[r][c] !== null) continue;
      // 仅搜索已有落子周围 2 格内的候选点，极速且不漏好手
      let nearStone = false;
      for (let dr = -2; dr <= 2 && !nearStone; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < n && nc >= 0 && nc < n && state.board[nr][nc] !== null) {
            nearStone = true;
            break;
          }
        }
      }
      if (!nearStone) continue;
      const atk = scorePointFor(state.board, r, c, ai);
      const def = scorePointFor(state.board, r, c, opp);
      const centerBonus = Math.max(0, 10 - (Math.abs(r - mid) + Math.abs(c - mid)));
      const score = atk * 1.12 + def * 1.0 + centerBonus + Math.random() * 4;
      if (score > bestScore) {
        bestScore = score;
        best = [r, c];
      }
    }
  }
  return best;
}
