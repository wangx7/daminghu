export type XiangqiSide = 'red' | 'black';
export type XiangqiPieceType = 'K' | 'A' | 'E' | 'H' | 'R' | 'C' | 'P';

export interface XiangqiPiece {
  side: XiangqiSide;
  type: XiangqiPieceType;
}

export interface XiangqiMove {
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  captured?: XiangqiPiece | null;
}

export interface XiangqiState {
  board: Array<Array<XiangqiPiece | null>>; // 10 rows × 9 cols
  turn: XiangqiSide;
  winner: XiangqiSide | 'draw' | null;
  winReason: string;
  inCheck: boolean;
  quietMoves: number;
  lastMove: XiangqiMove | null;
  history: Array<{ move: XiangqiMove; prevTurn: XiangqiSide; prevQuietMoves: number }>;
}

export const XIANGQI_ROWS = 10;
export const XIANGQI_COLS = 9;

export const XIANGQI_LABELS: Record<XiangqiSide, Record<XiangqiPieceType, string>> = {
  red: { K: '帥', A: '仕', E: '相', H: '傌', R: '俥', C: '炮', P: '兵' },
  black: { K: '將', A: '士', E: '象', H: '馬', R: '車', C: '砲', P: '卒' },
};

export function createXiangqiState(): XiangqiState {
  const board: Array<Array<XiangqiPiece | null>> = Array.from({ length: XIANGQI_ROWS }, () =>
    Array.from({ length: XIANGQI_COLS }, () => null),
  );
  const backRow: XiangqiPieceType[] = ['R', 'H', 'E', 'A', 'K', 'A', 'E', 'H', 'R'];
  for (let c = 0; c < 9; c++) {
    board[0][c] = { side: 'black', type: backRow[c] };
    board[9][c] = { side: 'red', type: backRow[c] };
  }
  board[2][1] = { side: 'black', type: 'C' };
  board[2][7] = { side: 'black', type: 'C' };
  board[7][1] = { side: 'red', type: 'C' };
  board[7][7] = { side: 'red', type: 'C' };
  for (const c of [0, 2, 4, 6, 8]) {
    board[3][c] = { side: 'black', type: 'P' };
    board[6][c] = { side: 'red', type: 'P' };
  }
  return {
    board,
    turn: 'red',
    winner: null,
    winReason: '',
    inCheck: false,
    quietMoves: 0,
    lastMove: null,
    history: [],
  };
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < XIANGQI_ROWS && c >= 0 && c < XIANGQI_COLS;
}

function inPalace(side: XiangqiSide, r: number, c: number): boolean {
  if (c < 3 || c > 5) return false;
  return side === 'red' ? r >= 7 && r <= 9 : r >= 0 && r <= 2;
}

function generatePseudoMovesFor(board: Array<Array<XiangqiPiece | null>>, r: number, c: number): XiangqiMove[] {
  const p = board[r][c];
  if (!p) return [];
  const moves: XiangqiMove[] = [];
  const add = (toR: number, toC: number) => {
    if (!inBounds(toR, toC)) return;
    const t = board[toR][toC];
    if (!t || t.side !== p.side) {
      moves.push({ fromR: r, fromC: c, toR, toC, captured: t });
    }
  };

  if (p.type === 'K') {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      if (inPalace(p.side, r + dr, c + dc)) add(r + dr, c + dc);
    }
  } else if (p.type === 'A') {
    for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      if (inPalace(p.side, r + dr, c + dc)) add(r + dr, c + dc);
    }
  } else if (p.type === 'E') {
    for (const [dr, dc] of [[-2, -2], [-2, 2], [2, -2], [2, 2]]) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      // 象不过河
      if (p.side === 'red' && nr < 5) continue;
      if (p.side === 'black' && nr > 4) continue;
      // 塞象眼检测
      if (board[r + dr / 2][c + dc / 2] !== null) continue;
      add(nr, nc);
    }
  } else if (p.type === 'H') {
    const horseSteps: Array<[number, number, number, number]> = [
      [-2, -1, -1, 0], [-2, 1, -1, 0],
      [2, -1, 1, 0], [2, 1, 1, 0],
      [-1, -2, 0, -1], [1, -2, 0, -1],
      [-1, 2, 0, 1], [1, 2, 0, 1],
    ];
    for (const [dr, dc, lr, lc] of horseSteps) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      // 蹩马腿检测
      if (board[r + lr][c + lc] !== null) continue;
      add(nr, nc);
    }
  } else if (p.type === 'R') {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        const t = board[nr][nc];
        if (!t) {
          moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, captured: null });
        } else {
          if (t.side !== p.side) moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, captured: t });
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (p.type === 'C') {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      let nr = r + dr;
      let nc = c + dc;
      let jumped = false;
      while (inBounds(nr, nc)) {
        const t = board[nr][nc];
        if (!jumped) {
          if (!t) {
            moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, captured: null });
          } else {
            jumped = true;
          }
        } else if (t) {
          if (t.side !== p.side) moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, captured: t });
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (p.type === 'P') {
    const fwd = p.side === 'red' ? -1 : 1;
    add(r + fwd, c);
    const crossed = p.side === 'red' ? r <= 4 : r >= 5;
    if (crossed) {
      add(r, c - 1);
      add(r, c + 1);
    }
  }

  return moves;
}

function findKing(board: Array<Array<XiangqiPiece | null>>, side: XiangqiSide): [number, number] | null {
  for (let r = side === 'red' ? 7 : 0; r <= (side === 'red' ? 9 : 2); r++) {
    for (let c = 3; c <= 5; c++) {
      const p = board[r][c];
      if (p && p.side === side && p.type === 'K') return [r, c];
    }
  }
  return null;
}

const HORSE_ATTACK_OFFSETS: ReadonlyArray<[number, number, number, number]> = [
  // [drFromKing, dcFromKing, legDrFromKing, legDcFromKing]
  [-2, -1, -1, -1],
  [-2, 1, -1, 1],
  [2, -1, 1, -1],
  [2, 1, 1, 1],
  [-1, -2, -1, -1],
  [1, -2, 1, -1],
  [-1, 2, -1, 1],
  [1, 2, 1, 1],
];

export function isSideInCheck(board: Array<Array<XiangqiPiece | null>>, side: XiangqiSide): boolean {
  const kPos = findKing(board, side);
  if (!kPos) return true;
  const [kr, kc] = kPos;
  const opp: XiangqiSide = side === 'red' ? 'black' : 'red';

  // 1. 车 / 炮 / 将帅照面：沿四个正交方向射线 O(1) 零分配探测
  const dirs: ReadonlyArray<[number, number]> = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (let d = 0; d < 4; d++) {
    const dr = dirs[d][0];
    const dc = dirs[d][1];
    let r = kr + dr;
    let c = kc + dc;
    let jumped = false;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (!jumped) {
          if (p.side === opp && (p.type === 'R' || p.type === 'K')) return true;
          jumped = true;
        } else {
          if (p.side === opp && p.type === 'C') return true;
          break;
        }
      }
      r += dr;
      c += dc;
    }
  }

  // 2. 敌方马将军探测（含蹩马腿校验）
  for (let i = 0; i < HORSE_ATTACK_OFFSETS.length; i++) {
    const [dr, dc, lr, lc] = HORSE_ATTACK_OFFSETS[i];
    const hr = kr + dr;
    const hc = kc + dc;
    if (!inBounds(hr, hc)) continue;
    const hp = board[hr][hc];
    if (hp && hp.side === opp && hp.type === 'H' && board[kr + lr][kc + lc] === null) {
      return true;
    }
  }

  // 3. 敌方兵/卒将军探测（敌兵位于将前方或过河后的左右两格）
  const pawnFrontR = opp === 'black' ? kr - 1 : kr + 1;
  if (inBounds(pawnFrontR, kc)) {
    const fp = board[pawnFrontR][kc];
    if (fp && fp.side === opp && fp.type === 'P') return true;
  }
  const oppCrossed = opp === 'black' ? kr >= 5 : kr <= 4;
  if (oppCrossed) {
    if (kc > 0) {
      const lp = board[kr][kc - 1];
      if (lp && lp.side === opp && lp.type === 'P') return true;
    }
    if (kc + 1 < XIANGQI_COLS) {
      const rp = board[kr][kc + 1];
      if (rp && rp.side === opp && rp.type === 'P') return true;
    }
  }

  return false;
}

export function getXiangqiLegalMoves(state: XiangqiState, r: number, c: number): XiangqiMove[] {
  if (state.winner) return [];
  const p = state.board[r]?.[c];
  if (!p || p.side !== state.turn) return [];

  const pseudo = generatePseudoMovesFor(state.board, r, c);
  if (pseudo.length === 0) return [];
  const simBoard = state.board.map((row) => row.slice());
  const legal: XiangqiMove[] = [];
  for (const m of pseudo) {
    const origTo = simBoard[m.toR][m.toC];
    simBoard[m.toR][m.toC] = p;
    simBoard[m.fromR][m.fromC] = null;
    const checkSelf = isSideInCheck(simBoard, p.side);
    simBoard[m.fromR][m.fromC] = p;
    simBoard[m.toR][m.toC] = origTo;
    if (!checkSelf) legal.push(m);
  }
  return legal;
}

export function getAllXiangqiLegalMoves(state: XiangqiState): XiangqiMove[] {
  const out: XiangqiMove[] = [];
  for (let r = 0; r < XIANGQI_ROWS; r++) {
    for (let c = 0; c < XIANGQI_COLS; c++) {
      if (state.board[r][c]?.side === state.turn) {
        out.push(...getXiangqiLegalMoves(state, r, c));
      }
    }
  }
  return out;
}

function hasAttackingMaterial(board: Array<Array<XiangqiPiece | null>>): boolean {
  for (let r = 0; r < XIANGQI_ROWS; r++) {
    for (let c = 0; c < XIANGQI_COLS; c++) {
      const p = board[r][c];
      if (p && (p.type === 'R' || p.type === 'H' || p.type === 'C' || p.type === 'P')) {
        return true;
      }
    }
  }
  return false;
}

export function applyXiangqiMove(state: XiangqiState, fromR: number, fromC: number, toR: number, toC: number): XiangqiState | null {
  const legal = getXiangqiLegalMoves(state, fromR, fromC).find((m) => m.toR === toR && m.toC === toC);
  if (!legal) return null;

  const nextBoard = state.board.map((row) => row.slice());
  nextBoard[toR][toC] = nextBoard[fromR][fromC];
  nextBoard[fromR][fromC] = null;

  const opp: XiangqiSide = state.turn === 'red' ? 'black' : 'red';
  const oppInCheck = isSideInCheck(nextBoard, opp);
  const prevQuiet = state.quietMoves ?? 0;
  const nextQuiet = legal.captured ? 0 : prevQuiet + 1;

  const nextState: XiangqiState = {
    board: nextBoard,
    turn: opp,
    winner: null,
    winReason: '',
    inCheck: oppInCheck,
    quietMoves: nextQuiet,
    lastMove: legal,
    history: [...state.history, { move: legal, prevTurn: state.turn, prevQuietMoves: prevQuiet }],
  };

  if (getAllXiangqiLegalMoves(nextState).length === 0) {
    nextState.winner = state.turn;
    nextState.winReason = oppInCheck
      ? `绝杀！${state.turn === 'red' ? '红方' : '黑方'}大获全胜！`
      : `困毙！${opp === 'red' ? '红方' : '黑方'}无子可动，${state.turn === 'red' ? '红方' : '黑方'}胜！`;
  } else if (!hasAttackingMaterial(nextBoard)) {
    nextState.winner = 'draw';
    nextState.winReason = '双方均无攻城子力 · 握手言和！';
  } else if (nextQuiet >= 120) {
    nextState.winner = 'draw';
    nextState.winReason = '六十回合无吃子 · 自然限着言和！';
  }
  return nextState;
}

export function undoXiangqiMove(state: XiangqiState, steps = 1): XiangqiState {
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
      inCheck: isSideInCheck(b, last.prevTurn),
      quietMoves: last.prevQuietMoves ?? 0,
      lastMove: prevHist.length ? prevHist[prevHist.length - 1].move : null,
      history: prevHist,
    };
  }
  return cur;
}

const PIECE_VAL: Record<XiangqiPieceType, number> = {
  K: 10000,
  R: 920,
  C: 470,
  H: 430,
  E: 210,
  A: 210,
  P: 110,
};

function evalBoard(board: Array<Array<XiangqiPiece | null>>, aiSide: XiangqiSide): number {
  let score = 0;
  for (let r = 0; r < XIANGQI_ROWS; r++) {
    for (let c = 0; c < XIANGQI_COLS; c++) {
      const p = board[r][c];
      if (!p) continue;
      let v = PIECE_VAL[p.type];
      if (p.type === 'P') {
        const crossed = p.side === 'red' ? r <= 4 : r >= 5;
        if (crossed) {
          const advance = p.side === 'red' ? 4 - r : r - 5;
          const nearPalace = 4 - Math.abs(c - 4);
          v += 95 + Math.min(3, advance) * 18 + nearPalace * 10;
        }
      } else if (p.type === 'H') {
        // 跃马出槽与河口要津加成
        if (r >= 2 && r <= 7 && c >= 1 && c <= 7) v += 28;
        v += (4 - Math.abs(c - 4)) * 5;
      } else if (p.type === 'C') {
        // 中炮镇神威
        if (c === 4) v += 32;
      } else if (p.type === 'R') {
        // 车占肋道(3,5)与巡河要道加成
        if (c === 3 || c === 5) v += 20;
        if (r >= 2 && r <= 7) v += 16;
      }
      v += (4 - Math.abs(c - 4)) * 4;
      score += p.side === aiSide ? v : -v;
    }
  }
  return score;
}

export function pickXiangqiAiMove(state: XiangqiState): XiangqiMove | null {
  const moves = getAllXiangqiLegalMoves(state);
  if (moves.length === 0) return null;
  const aiSide = state.turn;
  const opp: XiangqiSide = aiSide === 'red' ? 'black' : 'red';
  // 优先搜索吃子着法提升剪枝效率
  moves.sort((a, b) => (b.captured ? PIECE_VAL[b.captured.type] : 0) - (a.captured ? PIECE_VAL[a.captured.type] : 0));

  let best = moves[0];
  let bestScore = -Infinity;
  const board = state.board.map((row) => row.slice());

  for (const m of moves) {
    const mover = board[m.fromR][m.fromC];
    const cap = board[m.toR][m.toC];
    board[m.toR][m.toC] = mover;
    board[m.fromR][m.fromC] = null;

    const givesCheck = isSideInCheck(board, opp);

    // 1 层 Alpha-Beta 极小化对手最优反击
    let minReply = Infinity;
    let oppHasLegal = false;
    outer: for (let r = 0; r < XIANGQI_ROWS; r++) {
      for (let c = 0; c < XIANGQI_COLS; c++) {
        const op = board[r][c];
        if (!op || op.side !== opp) continue;
        const pms = generatePseudoMovesFor(board, r, c);
        for (const om of pms) {
          const oCap = board[om.toR][om.toC];
          board[om.toR][om.toC] = op;
          board[om.fromR][om.fromC] = null;
          if (!isSideInCheck(board, opp)) {
            oppHasLegal = true;
            const sc = evalBoard(board, aiSide);
            if (sc < minReply) minReply = sc;
            if (minReply <= bestScore - 40) {
              board[om.fromR][om.fromC] = op;
              board[om.toR][om.toC] = oCap;
              break outer;
            }
          }
          board[om.fromR][om.fromC] = op;
          board[om.toR][om.toC] = oCap;
        }
      }
    }

    board[m.fromR][m.fromC] = mover;
    board[m.toR][m.toC] = cap;

    // 抑制无吃子原路往返消极摸鱼
    let antiRepeat = 0;
    if (
      !cap &&
      state.history.length >= 2 &&
      state.history[state.history.length - 2].move.fromR === m.toR &&
      state.history[state.history.length - 2].move.fromC === m.toC &&
      state.history[state.history.length - 2].move.toR === m.fromR &&
      state.history[state.history.length - 2].move.toC === m.fromC
    ) {
      antiRepeat = -75;
    }

    const checkBonus = givesCheck ? 28 : 0;
    const total = (!oppHasLegal ? 99999 : minReply + checkBonus + antiRepeat) + Math.random() * 5;
    if (total > bestScore) {
      bestScore = total;
      best = m;
    }
  }
  return best;
}
