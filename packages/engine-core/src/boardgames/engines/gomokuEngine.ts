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
  if (!Number.isInteger(r) || !Number.isInteger(c)) return null;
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

function scoreLineDir(
  board: Array<Array<GomokuStone | null>>,
  r: number,
  c: number,
  dr: number,
  dc: number,
  stone: GomokuStone,
): { five: boolean; liveFour: boolean; rushFour: number; liveThree: number; score: number } {
  const n = board.length;
  const get = (step: number): 'same' | 'empty' | 'block' => {
    if (step === 0) return 'same';
    const nr = r + dr * step;
    const nc = c + dc * step;
    if (nr < 0 || nr >= n || nc < 0 || nc >= n) return 'block';
    const cell = board[nr][nc];
    if (cell === null) return 'empty';
    return cell === stone ? 'same' : 'block';
  };

  // 1) 连续同色连珠与两端气口
  let left = 0;
  while (get(-(left + 1)) === 'same') left++;
  let right = 0;
  while (get(right + 1) === 'same') right++;
  const contig = 1 + left + right;
  const leftNext = get(-(left + 1));
  const rightNext = get(right + 1);
  const openEnds = (leftNext === 'empty' ? 1 : 0) + (rightNext === 'empty' ? 1 : 0);

  if (contig >= 5) {
    return { five: true, liveFour: false, rushFour: 0, liveThree: 0, score: 120000 };
  }
  if (contig === 4 && openEnds === 2) {
    return { five: false, liveFour: true, rushFour: 0, liveThree: 0, score: 18000 };
  }
  if (contig === 4 && openEnds === 1) {
    return { five: false, liveFour: false, rushFour: 1, liveThree: 0, score: 3400 };
  }

  // 2) 检测单格跳冲四 / 跳活三（如 ⚫⚫_⚫ 或 ⚫_⚫⚫）
  let jumpLeft = 0;
  if (leftNext === 'empty') {
    while (get(-(left + 2 + jumpLeft)) === 'same') jumpLeft++;
  }
  let jumpRight = 0;
  if (rightNext === 'empty') {
    while (get(right + 2 + jumpRight) === 'same') jumpRight++;
  }

  const jumpFourCount = (contig + jumpLeft >= 4 ? 1 : 0) + (contig + jumpRight >= 4 ? 1 : 0);
  if (jumpFourCount >= 2) {
    return { five: false, liveFour: false, rushFour: 2, liveThree: 0, score: 16000 };
  }
  if (jumpFourCount === 1) {
    return { five: false, liveFour: false, rushFour: 1, liveThree: 0, score: 3100 };
  }

  if (contig === 3 && openEnds === 2) {
    const wideOpen = get(-(left + 2)) !== 'block' || get(right + 2) !== 'block';
    if (wideOpen) {
      return { five: false, liveFour: false, rushFour: 0, liveThree: 1, score: 2600 };
    }
    return { five: false, liveFour: false, rushFour: 0, liveThree: 0, score: 420 };
  }

  if (
    (contig + jumpLeft === 3 && leftNext === 'empty' && rightNext === 'empty' && get(-(left + 2 + jumpLeft)) === 'empty') ||
    (contig + jumpRight === 3 && leftNext === 'empty' && rightNext === 'empty' && get(right + 2 + jumpRight) === 'empty')
  ) {
    return { five: false, liveFour: false, rushFour: 0, liveThree: 1, score: 2100 };
  }

  if (contig === 3 && openEnds === 1) {
    return { five: false, liveFour: false, rushFour: 0, liveThree: 0, score: 320 };
  }
  if (contig === 2 && openEnds === 2) {
    return { five: false, liveFour: false, rushFour: 0, liveThree: 0, score: 210 };
  }
  if (contig === 2 && openEnds === 1) {
    return { five: false, liveFour: false, rushFour: 0, liveThree: 0, score: 42 };
  }
  return { five: false, liveFour: false, rushFour: 0, liveThree: 0, score: 8 };
}

function scorePointFor(board: Array<Array<GomokuStone | null>>, r: number, c: number, stone: GomokuStone): number {
  let total = 0;
  let rushFours = 0;
  let liveThrees = 0;
  let hasLiveFour = false;

  for (const [dr, dc] of AXES) {
    const d = scoreLineDir(board, r, c, dr, dc, stone);
    if (d.five) return 150000;
    if (d.liveFour) hasLiveFour = true;
    rushFours += d.rushFour;
    liveThrees += d.liveThree;
    total += d.score;
  }

  // 复合杀棋加分：双冲四、冲四活三（四三绝杀）、双活三
  if (hasLiveFour || rushFours >= 2) total += 24000;
  else if (rushFours >= 1 && liveThrees >= 1) total += 19000;
  else if (liveThrees >= 2) total += 11000;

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
      let score: number;
      if (atk >= 150000) score = 1000000 + atk;
      else if (def >= 150000) score = 500000 + def;
      else if (atk >= 22000) score = 120000 + atk + def * 0.4;
      else if (def >= 22000) score = 90000 + def + atk * 0.4;
      else score = atk * 1.12 + def * 1.04 + centerBonus + Math.random() * 3.5;

      if (score > bestScore) {
        bestScore = score;
        best = [r, c];
      }
    }
  }
  return best;
}
