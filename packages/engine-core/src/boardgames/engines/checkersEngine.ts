export interface CheckersHole {
  id: number;
  q: number;
  r: number;
  s: number;
  /** 归一化 2D 绘图坐标（居中原点，便于 SVG 自适应绘制！） */
  px: number;
  py: number;
  /** 所属星角编号 0..5，中心六边形区为 -1 */
  corner: number;
}

export interface CheckersMove {
  fromId: number;
  toId: number;
  /** 完整弹跳路径（含起点与终点，支持逐格连跳动画） */
  path: number[];
}

export interface CheckersState {
  playerCount: 2 | 3 | 6;
  activeCorners: number[];
  /** 每个孔位上的玩家星角编号（0..5），null 表示空孔 */
  occupants: Array<number | null>;
  turnIdx: number;
  winnerCorner: number | null;
  lastMove: CheckersMove | null;
  history: Array<{ move: CheckersMove; prevTurnIdx: number }>;
}

export const CHECKERS_CORNER_META: Array<{ corner: number; name: string; color: string; stroke: string }> = [
  { corner: 0, name: '南·绯红', color: '#ef4444', stroke: '#fecaca' },
  { corner: 1, name: '西南·琥珀', color: '#f97316', stroke: '#fed7aa' },
  { corner: 2, name: '西北·鎏金', color: '#eab308', stroke: '#fef08a' },
  { corner: 3, name: '北·翠玉', color: '#22c55e', stroke: '#bbf7d0' },
  { corner: 4, name: '东北·琉璃', color: '#38bdf8', stroke: '#bae6fd' },
  { corner: 5, name: '东南·星紫', color: '#a855f7', stroke: '#e9d5ff' },
];

const HEX_DIRS: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, -1],
  [-1, 1],
];

// 构建标准 121 孔六角星中国跳棋棋盘（轴坐标 q + r + s = 0）：
// 满足 max(|q|,|r|,|s|) <= 4 为中心 61 孔大六边形；6 个星角各有 10 孔（例如 r > 4 && q <= 0 && s <= 0 等）
function buildStarBoard(): { holes: CheckersHole[]; keyMap: Map<string, number> } {
  const holes: CheckersHole[] = [];
  const keyMap = new Map<string, number>();

  for (let r = -8; r <= 8; r++) {
    for (let q = -8; q <= 8; q++) {
      const s = -q - r;
      const inCenter = Math.abs(q) <= 4 && Math.abs(r) <= 4 && Math.abs(s) <= 4;
      let corner = -1;
      if (!inCenter) {
        if (r > 4 && q >= -4 && q < 0 && s >= -4 && s < 0) corner = 0;       // 正南角（下，10孔）
        else if (q < -4 && r <= 4 && r > 0 && s <= 4 && s > 0) corner = 1;   // 西南角（10孔）
        else if (s > 4 && q >= -4 && q < 0 && r >= -4 && r < 0) corner = 2;  // 西北角（10孔）
        else if (r < -4 && q <= 4 && q > 0 && s <= 4 && s > 0) corner = 3;   // 正北角（上，10孔）
        else if (q > 4 && r >= -4 && r < 0 && s >= -4 && s < 0) corner = 4;  // 东北角（10孔）
        else if (s < -4 && q <= 4 && q > 0 && r <= 4 && r > 0) corner = 5;   // 东南角（10孔）
        else continue;
      }
      const id = holes.length;
      // 六角网格等距平面投影（r 朝下，0 角正下、3 角正上）
      const px = (q + r * 0.5) * 1.0;
      const py = r * (Math.sqrt(3) * 0.5);
      holes.push({ id, q, r, s, px, py, corner });
      keyMap.set(`${q},${r}`, id);
    }
  }
  return { holes, keyMap };
}

const STAR_BOARD = buildStarBoard();
export const CHECKERS_HOLES: readonly CheckersHole[] = STAR_BOARD.holes;

export function getOppositeCorner(corner: number): number {
  return (corner + 3) % 6;
}

export function createCheckersState(playerCount: 2 | 3 | 6 = 2): CheckersState {
  const activeCorners =
    playerCount === 2 ? [0, 3] : playerCount === 3 ? [0, 2, 4] : [0, 1, 2, 3, 4, 5];
  const activeSet = new Set(activeCorners);
  const occupants = CHECKERS_HOLES.map((h) => (h.corner >= 0 && activeSet.has(h.corner) ? h.corner : null));
  return {
    playerCount,
    activeCorners,
    occupants,
    turnIdx: 0,
    winnerCorner: null,
    lastMove: null,
    history: [],
  };
}

/** 计算指定孔位棋子的全部合法走法（包含单步邻移 + BFS 任意步长连续跨跳路径！） */
export function getCheckersLegalMoves(state: CheckersState, fromId: number): CheckersMove[] {
  if (state.winnerCorner !== null) return [];
  const activeCorner = state.activeCorners[state.turnIdx];
  if (state.occupants[fromId] !== activeCorner) return [];

  const start = CHECKERS_HOLES[fromId];
  const moves: CheckersMove[] = [];
  const visitedTargets = new Set<number>([fromId]);

  // 1) 相邻 6 方向单步移动
  for (const [dq, dr] of HEX_DIRS) {
    const nid = STAR_BOARD.keyMap.get(`${start.q + dq},${start.r + dr}`);
    if (nid !== undefined && state.occupants[nid] === null) {
      visitedTargets.add(nid);
      moves.push({ fromId, toId: nid, path: [fromId, nid] });
    }
  }

  // 2) BFS 连续多跳（支持单跨相邻支点连跳，完整记录每一跳的途径孔位供动画播放！）
  const queue: Array<{ id: number; path: number[] }> = [{ id: fromId, path: [fromId] }];
  const jumpVisited = new Set<number>([fromId]);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const h = CHECKERS_HOLES[cur.id];
    for (const [dq, dr] of HEX_DIRS) {
      const midId = STAR_BOARD.keyMap.get(`${h.q + dq},${h.r + dr}`);
      const landId = STAR_BOARD.keyMap.get(`${h.q + dq * 2},${h.r + dr * 2}`);
      if (
        midId !== undefined &&
        landId !== undefined &&
        state.occupants[midId] !== null &&
        state.occupants[landId] === null &&
        !jumpVisited.has(landId)
      ) {
        jumpVisited.add(landId);
        const nextPath = [...cur.path, landId];
        if (!visitedTargets.has(landId)) {
          visitedTargets.add(landId);
          moves.push({ fromId, toId: landId, path: nextPath });
        }
        queue.push({ id: landId, path: nextPath });
      }
    }
  }

  return moves;
}

function hasCornerWon(occupants: Array<number | null>, corner: number): boolean {
  const goalCorner = getOppositeCorner(corner);
  let totalInGoal = 0;
  for (let i = 0; i < CHECKERS_HOLES.length; i++) {
    if (CHECKERS_HOLES[i].corner === goalCorner) {
      if (occupants[i] !== corner) return false;
      totalInGoal++;
    }
  }
  return totalInGoal === 10;
}

export function getCheckersGoalProgress(state: CheckersState): Array<{ corner: number; inGoal: number }> {
  return state.activeCorners.map((corner) => {
    const goalCorner = getOppositeCorner(corner);
    let inGoal = 0;
    for (let i = 0; i < CHECKERS_HOLES.length; i++) {
      if (CHECKERS_HOLES[i].corner === goalCorner && state.occupants[i] === corner) {
        inGoal++;
      }
    }
    return { corner, inGoal };
  });
}

export function applyCheckersMove(state: CheckersState, fromId: number, toId: number): CheckersState | null {
  const legal = getCheckersLegalMoves(state, fromId).find((m) => m.toId === toId);
  if (!legal) return null;

  const nextOcc = state.occupants.slice();
  const activeCorner = state.activeCorners[state.turnIdx];
  nextOcc[toId] = activeCorner;
  nextOcc[fromId] = null;

  const won = hasCornerWon(nextOcc, activeCorner);
  const baseNext: CheckersState = {
    playerCount: state.playerCount,
    activeCorners: state.activeCorners,
    occupants: nextOcc,
    turnIdx: (state.turnIdx + 1) % state.activeCorners.length,
    winnerCorner: won ? activeCorner : null,
    lastMove: legal,
    history: [...state.history, { move: legal, prevTurnIdx: state.turnIdx }],
  };
  if (won) return baseNext;

  // 若下家所有棋子被完全堵死（0 合法走法），自动顺延给下一个可行动席位防止死锁
  const nPlayers = baseNext.activeCorners.length;
  for (let step = 0; step < nPlayers; step++) {
    const candIdx = (state.turnIdx + 1 + step) % nPlayers;
    const candCorner = baseNext.activeCorners[candIdx];
    const probeState = candIdx === baseNext.turnIdx ? baseNext : { ...baseNext, turnIdx: candIdx };
    let hasMove = false;
    for (let i = 0; i < CHECKERS_HOLES.length; i++) {
      if (probeState.occupants[i] === candCorner && getCheckersLegalMoves(probeState, i).length > 0) {
        hasMove = true;
        break;
      }
    }
    if (hasMove) {
      return probeState;
    }
  }
  return baseNext;
}

export function undoCheckersMove(state: CheckersState, steps = 1): CheckersState {
  let cur = state;
  for (let i = 0; i < steps && cur.history.length > 0; i++) {
    const last = cur.history[cur.history.length - 1];
    const occ = cur.occupants.slice();
    occ[last.move.fromId] = occ[last.move.toId];
    occ[last.move.toId] = null;
    const prevHist = cur.history.slice(0, -1);
    cur = {
      ...cur,
      occupants: occ,
      turnIdx: last.prevTurnIdx,
      winnerCorner: null,
      lastMove: prevHist.length ? prevHist[prevHist.length - 1].move : null,
      history: prevHist,
    };
  }
  return cur;
}

function getGoalTipCoord(corner: number): { gx: number; gy: number } {
  const goalCorner = getOppositeCorner(corner);
  let best = { gx: 0, gy: 0, maxR2: -1 };
  for (const h of CHECKERS_HOLES) {
    if (h.corner !== goalCorner) continue;
    const r2 = h.px * h.px + h.py * h.py;
    if (r2 > best.maxR2) best = { gx: h.px, gy: h.py, maxR2: r2 };
  }
  return { gx: best.gx, gy: best.gy };
}

export function pickCheckersAiMove(state: CheckersState): CheckersMove | null {
  if (state.winnerCorner !== null) return null;
  const activeCorner = state.activeCorners[state.turnIdx];
  const { gx, gy } = getGoalTipCoord(activeCorner);
  const goalCorner = getOppositeCorner(activeCorner);

  // 动态锁定目标角内最深的空孔作为终点引导，避免残局绕障往返震荡
  let targetX = gx;
  let targetY = gy;
  let bestEmptyDepth = -Infinity;
  for (const h of CHECKERS_HOLES) {
    if (h.corner !== goalCorner) continue;
    if (state.occupants[h.id] === activeCorner) continue;
    const depth = h.px * gx + h.py * gy;
    if (depth > bestEmptyDepth) {
      bestEmptyDepth = depth;
      targetX = h.px;
      targetY = h.py;
    }
  }

  // 查找自己上一步走法，抑制无意义的原路往返
  let prevOwnMove: CheckersMove | null = null;
  for (let i = state.history.length - 1; i >= 0; i--) {
    if (state.history[i].prevTurnIdx === state.turnIdx) {
      prevOwnMove = state.history[i].move;
      break;
    }
  }

  let best: CheckersMove | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < CHECKERS_HOLES.length; i++) {
    if (state.occupants[i] !== activeCorner) continue;
    const fromH = CHECKERS_HOLES[i];
    const fromDist = Math.hypot(fromH.px - targetX, fromH.py - targetY);
    const ms = getCheckersLegalMoves(state, i);
    for (const m of ms) {
      const toH = CHECKERS_HOLES[m.toId];
      const toDist = Math.hypot(toH.px - targetX, toH.py - targetY);
      const gain = fromDist - toDist;
      const stragglerBonus = fromDist * 0.24;
      const enterGoalBonus = fromH.corner !== goalCorner && toH.corner === goalCorner ? 3.2 : 0;
      const leaveGoalPenalty = fromH.corner === goalCorner && toH.corner !== goalCorner ? -6.5 : 0;
      const reversePenalty =
        prevOwnMove && prevOwnMove.fromId === m.toId && prevOwnMove.toId === m.fromId ? -4.2 : 0;
      const centerBonus = -Math.abs(toH.px * gy - toH.py * gx) * 0.012;
      const sc =
        gain * 3.0 +
        stragglerBonus +
        enterGoalBonus +
        leaveGoalPenalty +
        reversePenalty +
        centerBonus +
        Math.random() * 0.35;
      if (sc > bestScore) {
        bestScore = sc;
        best = m;
      }
    }
  }
  return best;
}
