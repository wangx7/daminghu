/**
 * 3D 星河台球（中式八球简化规则）纯逻辑 + 2D 平面物理引擎（无 three 依赖，可在 Node 下直接单测）。
 * 坐标：球台局部系，x 为长边（-L..L），z 为短边（-W..W），单位米。
 */

export const BILLIARDS = {
  /** 台面（球心可达区域外沿）半长 / 半宽 */
  L: 1.2,
  W: 0.6,
  R: 0.045,
  /** 袋口捕获半径 */
  CORNER_POCKET_R: 0.105,
  MID_POCKET_R: 0.098,
  MAX_SPEED: 5.4,
  MIN_SPEED: 0.5,
  FRICTION: 0.62,
  DAMP: 0.28,
  CUSHION_E: 0.8,
  BALL_E: 0.95,
  STOP_SPEED: 0.014,
  DT: 1 / 120,
} as const;

export type BilliardsGroup = 'solid' | 'stripe';

export interface BilliardsBall {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  pocketed: boolean;
}

export interface BilliardsPocket {
  x: number;
  z: number;
  r: number;
}

export const BILLIARDS_POCKETS: readonly BilliardsPocket[] = [
  { x: -BILLIARDS.L - 0.015, z: -BILLIARDS.W - 0.015, r: BILLIARDS.CORNER_POCKET_R },
  { x: BILLIARDS.L + 0.015, z: -BILLIARDS.W - 0.015, r: BILLIARDS.CORNER_POCKET_R },
  { x: -BILLIARDS.L - 0.015, z: BILLIARDS.W + 0.015, r: BILLIARDS.CORNER_POCKET_R },
  { x: BILLIARDS.L + 0.015, z: BILLIARDS.W + 0.015, r: BILLIARDS.CORNER_POCKET_R },
  { x: 0, z: -BILLIARDS.W - 0.04, r: BILLIARDS.MID_POCKET_R },
  { x: 0, z: BILLIARDS.W + 0.04, r: BILLIARDS.MID_POCKET_R },
];

export interface ShotRecord {
  firstContact: number | null;
  pocketed: number[];
  cuePocketed: boolean;
  cushionHits: number;
  collisions: number;
  /** 击球前该击球方是否已清完自己的目标球（可打黑八） */
  clearedBefore: boolean;
  shooter: 0 | 1;
}

export interface BilliardsState {
  balls: BilliardsBall[];
  turn: 0 | 1;
  /** 两位玩家的分组，开球后未分组为 null */
  groups: [BilliardsGroup | null, BilliardsGroup | null];
  phase: 'aiming' | 'rolling' | 'ended';
  winner: 0 | 1 | null;
  foulFlag: boolean;
  /** 犯规后当前击球方拥有摆自由球权限 */
  ballInHand?: boolean;
  message: string;
  shots: number;
  /** 每方累计进球数 */
  scored: [number, number];
  fouls: [number, number];
}

export function groupOfBall(id: number): BilliardsGroup | 'eight' | 'cue' {
  if (id === 0) return 'cue';
  if (id === 8) return 'eight';
  return id < 8 ? 'solid' : 'stripe';
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createBilliardsState(seed = Date.now()): BilliardsState {
  const rnd = mulberry(seed);
  const R = BILLIARDS.R;
  const balls: BilliardsBall[] = [{ id: 0, x: -BILLIARDS.L / 2, z: 0, vx: 0, vz: 0, pocketed: false }];
  // 摆球：8 号居中（第 3 排中），后排两角一实一花
  const others = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15];
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }
  // 确保最后一排两个角为一实一花
  const lastRowLeft = others.findIndex((id) => id < 8);
  const lastRowRight = others.findIndex((id) => id > 8);
  const slots: number[] = [];
  const footX = BILLIARDS.L / 2 + 0.1;
  const dx = R * 2 * 0.8661 + 0.001;
  const dz = R * 2 + 0.002;
  const corners: [number, number] = [lastRowLeft, lastRowRight];
  const pool = others.filter((_, idx) => idx !== corners[0] && idx !== corners[1]);
  const cornerA = others[corners[0]];
  const cornerB = others[corners[1]];
  let pi = 0;
  for (let row = 0; row < 5; row++) {
    for (let k = 0; k <= row; k++) {
      let id: number;
      if (row === 2 && k === 1) id = 8;
      else if (row === 4 && k === 0) id = cornerA;
      else if (row === 4 && k === 4) id = cornerB;
      else id = pool[pi++];
      slots.push(id);
      balls.push({
        id,
        x: footX + row * dx,
        z: (k - row / 2) * dz,
        vx: 0,
        vz: 0,
        pocketed: false,
      });
    }
  }
  void slots;
  balls.sort((a, b) => a.id - b.id);
  return {
    balls,
    turn: 0,
    groups: [null, null],
    phase: 'aiming',
    winner: null,
    foulFlag: false,
    ballInHand: false,
    message: '开球！左右拖动瞄准，拖动蓄力条或点「击球」',
    shots: 0,
    scored: [0, 0],
    fouls: [0, 0],
  };
}

export function cloneBilliardsState(s: BilliardsState): BilliardsState {
  return {
    ...s,
    balls: s.balls.map((b) => ({ ...b })),
    groups: [s.groups[0], s.groups[1]],
    scored: [s.scored[0], s.scored[1]],
    fouls: [s.fouls[0], s.fouls[1]],
  };
}

export function newShotRecord(state: BilliardsState): ShotRecord {
  return {
    firstContact: null,
    pocketed: [],
    cuePocketed: false,
    cushionHits: 0,
    collisions: 0,
    clearedBefore: hasClearedGroup(state, state.turn),
    shooter: state.turn,
  };
}

export function hasClearedGroup(state: BilliardsState, player: 0 | 1): boolean {
  const g = state.groups[player];
  if (!g) return false;
  return state.balls.every((b) => b.pocketed || groupOfBall(b.id) !== g);
}

export function remainingOfGroup(state: BilliardsState, g: BilliardsGroup): number {
  return state.balls.filter((b) => !b.pocketed && groupOfBall(b.id) === g).length;
}

export function anyMoving(balls: BilliardsBall[]): boolean {
  for (const b of balls) {
    if (!b.pocketed && (b.vx !== 0 || b.vz !== 0)) return true;
  }
  return false;
}

export type BilliardsEvent = 'hit' | 'cushion' | 'pocket';

/** 单步物理推进；返回是否仍有球在运动 */
export function stepBilliards(
  balls: BilliardsBall[],
  dt: number,
  rec: ShotRecord | null,
  onEvent?: (kind: BilliardsEvent, intensity: number, ballId: number) => void,
): boolean {
  const { L, W, R } = BILLIARDS;
  let moving = false;
  for (const b of balls) {
    if (b.pocketed) continue;
    if (b.vx === 0 && b.vz === 0) continue;
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    const sp = Math.hypot(b.vx, b.vz);
    const ns = Math.max(0, sp - BILLIARDS.FRICTION * dt) * Math.exp(-BILLIARDS.DAMP * dt);
    if (ns < BILLIARDS.STOP_SPEED) {
      b.vx = 0;
      b.vz = 0;
    } else {
      const k = ns / sp;
      b.vx *= k;
      b.vz *= k;
      moving = true;
    }
  }

  // 球球碰撞
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (a.pocketed) continue;
    for (let j = i + 1; j < balls.length; j++) {
      const c = balls[j];
      if (c.pocketed) continue;
      if (a.vx === 0 && a.vz === 0 && c.vx === 0 && c.vz === 0) continue;
      const dx = c.x - a.x;
      const dz = c.z - a.z;
      const d2 = dx * dx + dz * dz;
      const minD = R * 2;
      if (d2 >= minD * minD || d2 < 1e-12) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const nz = dz / d;
      const overlap = minD - d;
      a.x -= nx * overlap * 0.5;
      a.z -= nz * overlap * 0.5;
      c.x += nx * overlap * 0.5;
      c.z += nz * overlap * 0.5;
      const rvx = c.vx - a.vx;
      const rvz = c.vz - a.vz;
      const vn = rvx * nx + rvz * nz;
      if (vn < 0) {
        const jImp = (-(1 + BILLIARDS.BALL_E) * vn) / 2;
        a.vx -= jImp * nx;
        a.vz -= jImp * nz;
        c.vx += jImp * nx;
        c.vz += jImp * nz;
        if (rec) {
          rec.collisions++;
          if (rec.firstContact === null) {
            if (a.id === 0) rec.firstContact = c.id;
            else if (c.id === 0) rec.firstContact = a.id;
          }
        }
        onEvent?.('hit', Math.min(1, -vn / 3), a.id === 0 ? c.id : a.id);
      }
      moving = true;
    }
  }

  // 落袋与库边
  for (const b of balls) {
    if (b.pocketed) continue;
    let inPocket = false;
    let nearPocket = false;
    for (const p of BILLIARDS_POCKETS) {
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      if (d < p.r) {
        inPocket = true;
        break;
      }
      if (d < p.r + 0.05) nearPocket = true;
    }
    if (inPocket) {
      b.pocketed = true;
      b.vx = 0;
      b.vz = 0;
      if (rec) {
        if (b.id === 0) rec.cuePocketed = true;
        else rec.pocketed.push(b.id);
      }
      onEvent?.('pocket', 1, b.id);
      continue;
    }
    if (nearPocket) continue;
    let hit = false;
    if (b.x < -L + R) {
      b.x = -L + R;
      if (b.vx < 0) {
        b.vx = -b.vx * BILLIARDS.CUSHION_E;
        b.vz *= 0.98;
        hit = true;
      }
    } else if (b.x > L - R) {
      b.x = L - R;
      if (b.vx > 0) {
        b.vx = -b.vx * BILLIARDS.CUSHION_E;
        b.vz *= 0.98;
        hit = true;
      }
    }
    if (b.z < -W + R) {
      b.z = -W + R;
      if (b.vz < 0) {
        b.vz = -b.vz * BILLIARDS.CUSHION_E;
        b.vx *= 0.98;
        hit = true;
      }
    } else if (b.z > W - R) {
      b.z = W - R;
      if (b.vz > 0) {
        b.vz = -b.vz * BILLIARDS.CUSHION_E;
        b.vx *= 0.98;
        hit = true;
      }
    }
    if (hit) {
      if (rec) rec.cushionHits++;
      onEvent?.('cushion', Math.min(1, Math.hypot(b.vx, b.vz) / 3), b.id);
    }
  }
  return moving;
}

export function powerToSpeed(power: number): number {
  const p = Math.min(1, Math.max(0.05, power));
  return BILLIARDS.MIN_SPEED + p * (BILLIARDS.MAX_SPEED - BILLIARDS.MIN_SPEED);
}

/** 犯规后将母球摆放到台面合法空位（校验边界与不与其他球重叠） */
export function setCueBallPosition(state: BilliardsState, x: number, z: number): boolean {
  if (state.phase !== 'aiming' || !state.ballInHand) return false;
  const { L, W, R } = BILLIARDS;
  const cx = Math.max(-L + R * 1.15, Math.min(L - R * 1.15, x));
  const cz = Math.max(-W + R * 1.15, Math.min(W - R * 1.15, z));
  for (const b of state.balls) {
    if (b.id === 0 || b.pocketed) continue;
    if (Math.hypot(b.x - cx, b.z - cz) < R * 2.08) return false;
  }
  const cue = state.balls[0];
  cue.pocketed = false;
  cue.x = cx;
  cue.z = cz;
  cue.vx = 0;
  cue.vz = 0;
  return true;
}

/** 母球出杆；angle 为 xz 平面方向（atan2(dz, dx)） */
export function strikeCue(state: BilliardsState, angle: number, power: number): ShotRecord | null {
  if (state.phase !== 'aiming') return null;
  const cue = state.balls[0];
  if (cue.pocketed) return null;
  const v = powerToSpeed(power);
  cue.vx = Math.cos(angle) * v;
  cue.vz = Math.sin(angle) * v;
  const rec = newShotRecord(state);
  state.ballInHand = false;
  state.phase = 'rolling';
  state.shots++;
  return rec;
}

function placeCueBall(state: BilliardsState) {
  const cue = state.balls[0];
  cue.pocketed = false;
  cue.vx = 0;
  cue.vz = 0;
  const R = BILLIARDS.R;
  const candidates: Array<[number, number]> = [];
  for (let k = 0; k < 9; k++) {
    const x = -BILLIARDS.L / 2 - k * 0.05;
    candidates.push([x, 0], [x, 0.14], [x, -0.14]);
  }
  for (const [x, z] of candidates) {
    const free = state.balls.every((b) => b.id === 0 || b.pocketed || Math.hypot(b.x - x, b.z - z) > R * 2.2);
    if (free) {
      cue.x = x;
      cue.z = z;
      return;
    }
  }
  cue.x = -BILLIARDS.L / 2;
  cue.z = 0;
}

/** 所有球静止后结算本杆规则（原地修改 state） */
export function finishShot(state: BilliardsState, rec: ShotRecord): BilliardsState {
  const me = rec.shooter;
  const opp: 0 | 1 = me === 0 ? 1 : 0;
  const pocketedSet = rec.pocketed.slice();
  const eightPocketed = pocketedSet.includes(8);
  let foul = false;
  let reason = '';

  if (rec.cuePocketed) {
    foul = true;
    reason = '母球落袋';
  } else if (rec.firstContact === null) {
    foul = true;
    reason = '空杆未碰球';
  } else {
    const fc = groupOfBall(rec.firstContact);
    const myGroup = state.groups[me];
    if (myGroup) {
      if (rec.clearedBefore) {
        if (fc !== 'eight') {
          foul = true;
          reason = '应先击打黑八';
        }
      } else if (fc !== myGroup) {
        foul = true;
        reason = fc === 'eight' ? '过早击打黑八' : '先碰对方球';
      }
    } else if (fc === 'eight') {
      foul = true;
      reason = '开球阶段先碰黑八';
    }
  }

  // 黑八裁决
  if (eightPocketed) {
    const tableOpen = state.groups[me] === null;
    const win = !foul && !tableOpen && rec.clearedBefore;
    state.winner = win ? me : opp;
    state.phase = 'ended';
    state.foulFlag = foul;
    state.message = win
      ? '🎱 黑八入袋 · 清台制胜！'
      : foul
        ? `黑八入袋但${reason || '犯规'}，判负`
        : '黑八提前落袋，判负';
    if (foul) state.fouls[me]++;
    state.scored[me] += pocketedSet.filter((id) => id !== 8).length;
    return state;
  }

  // 未分组时：以首个合法落袋球定组
  if (!state.groups[me] && !foul) {
    const first = pocketedSet.find((id) => id !== 8);
    if (first !== undefined) {
      const g = groupOfBall(first) as BilliardsGroup;
      state.groups[me] = g;
      state.groups[opp] = g === 'solid' ? 'stripe' : 'solid';
    }
  }

  let mine = 0;
  for (const id of pocketedSet) {
    state.scored[groupOfBall(id) === state.groups[me] ? me : opp]++;
    if (groupOfBall(id) === state.groups[me]) mine++;
  }

  if (foul) {
    state.fouls[me]++;
    state.foulFlag = true;
    state.ballInHand = true;
    state.turn = opp;
    state.message = `犯规：${reason} · 对方自由球（可点「摆自由球」重摆母球）`;
  } else if (mine > 0) {
    state.foulFlag = false;
    state.ballInHand = false;
    state.turn = me;
    state.message = `进球 ${mine} 颗 · 继续击球`;
  } else {
    state.foulFlag = false;
    state.ballInHand = false;
    state.turn = opp;
    state.message = pocketedSet.length > 0 ? '落入对方球 · 换手' : '未进球 · 换手';
  }

  if (state.balls[0].pocketed) placeCueBall(state);
  state.phase = 'aiming';
  return state;
}

/** 无渲染快速仿真一杆直至全部静止，并结算规则 */
export function simulateShot(state: BilliardsState, angle: number, power: number): BilliardsState {
  const s = cloneBilliardsState(state);
  const rec = strikeCue(s, angle, power);
  if (!rec) return s;
  let guard = 0;
  while (stepBilliards(s.balls, BILLIARDS.DT, rec) && guard++ < 120 * 25) {
    // keep stepping
  }
  for (const b of s.balls) {
    b.vx = 0;
    b.vz = 0;
  }
  return finishShot(s, rec);
}

export function targetBallIds(state: BilliardsState, player: 0 | 1): number[] {
  const g = state.groups[player];
  const alive = state.balls.filter((b) => !b.pocketed && b.id !== 0);
  if (!g) return alive.filter((b) => b.id !== 8).map((b) => b.id);
  if (hasClearedGroup(state, player)) return [8];
  return alive.filter((b) => groupOfBall(b.id) === g).map((b) => b.id);
}

function scoreOutcome(before: BilliardsState, after: BilliardsState, me: 0 | 1): number {
  if (after.winner === me) return 1000;
  if (after.winner !== null) return -1000;
  let sc = 0;
  const myBefore = before.scored[me];
  sc += (after.scored[me] - myBefore) * 40;
  sc -= (after.scored[me === 0 ? 1 : 0] - before.scored[me === 0 ? 1 : 0]) * 28;
  if (after.foulFlag && after.turn !== me) sc -= 45;
  if (after.turn === me) sc += 18;
  return sc;
}

function isSegmentBlockedByBall(
  balls: readonly BilliardsBall[],
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  ignoreA: number,
  ignoreB: number,
  clearance: number,
): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-8) return false;
  const clearSq = clearance * clearance;
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (b.pocketed || b.id === ignoreA || b.id === ignoreB) continue;
    const t = Math.max(0, Math.min(1, ((b.x - x0) * dx + (b.z - z0) * dz) / lenSq));
    const px = x0 + dx * t - b.x;
    const pz = z0 + dz * t - b.z;
    if (px * px + pz * pz < clearSq) return true;
  }
  return false;
}

/** AI：对目标球 × 袋口做“假想球”几何瞄准 + 遮挡剪枝与优先排序，再用真实物理仿真择优（带轻微人类误差） */
export function pickBilliardsAiShot(
  state: BilliardsState,
  rnd: () => number = Math.random,
): { angle: number; power: number } {
  const me = state.turn;
  const cue = state.balls[0];
  const targets = targetBallIds(state, me);
  const R = BILLIARDS.R;
  const clearance = R * 1.92;
  const scoredCands: Array<{ angle: number; power: number; heur: number }> = [];
  const fallbackCands: Array<{ angle: number; power: number; heur: number }> = [];

  for (const id of targets) {
    const tb = state.balls[id];
    if (tb.pocketed) continue;
    for (const p of BILLIARDS_POCKETS) {
      const px = p.x - tb.x;
      const pz = p.z - tb.z;
      const pd = Math.hypot(px, pz) || 1;
      const gx = tb.x - (px / pd) * R * 2;
      const gz = tb.z - (pz / pd) * R * 2;
      const angle = Math.atan2(gz - cue.z, gx - cue.x);
      const cd = Math.hypot(gx - cue.x, gz - cue.z);
      // 切角过大的直接放弃
      const toTb = Math.atan2(tb.z - cue.z, tb.x - cue.x);
      let cut = Math.abs(angle - toTb);
      if (cut > Math.PI) cut = Math.PI * 2 - cut;
      if (cut > 1.2) continue;
      // 几何遮挡剪枝：母球到假想球或目标球到袋口被他球挡住的跳过昂贵物理仿真
      const blockedCue = isSegmentBlockedByBall(state.balls, cue.x, cue.z, gx, gz, 0, id, clearance);
      const blockedObj = isSegmentBlockedByBall(state.balls, tb.x, tb.z, p.x, p.z, 0, id, clearance);
      if (blockedCue || blockedObj) continue;
      const need = Math.min(1, 0.28 + (cd + pd) * 0.34);
      const heur = cut * 1.6 + (cd + pd) * 0.6;
      scoredCands.push({ angle, power: need, heur });
      if (need + 0.18 <= 1.02) {
        scoredCands.push({ angle, power: Math.min(1, need + 0.18), heur: heur + 0.25 });
      }
    }
    // 直线轻推兜底
    const dist = Math.hypot(tb.x - cue.x, tb.z - cue.z);
    fallbackCands.push({ angle: Math.atan2(tb.z - cue.z, tb.x - cue.x), power: 0.5, heur: dist });
  }

  // 优先取几何上最易进袋的前 14 个候选进行物理仿真（削减 75%+ 主线程耗时），无通畅路线时回退至直线推进
  scoredCands.sort((a, b) => a.heur - b.heur);
  fallbackCands.sort((a, b) => a.heur - b.heur);
  const evalList =
    scoredCands.length > 0
      ? [...scoredCands.slice(0, 14), ...fallbackCands.slice(0, 2)]
      : fallbackCands.length > 0
        ? fallbackCands.slice(0, 8)
        : [{ angle: Math.atan2(-cue.z, -cue.x) + (rnd() - 0.5) * 0.6, power: 0.55, heur: 0 }];

  let best = evalList[0];
  let bestScore = -Infinity;
  for (const c of evalList) {
    const after = simulateShot(state, c.angle, c.power);
    const sc = scoreOutcome(state, after, me) + rnd() * 6;
    if (sc > bestScore) {
      bestScore = sc;
      best = c;
    }
  }
  // 人类级误差：±1.2°
  return { angle: best.angle + (rnd() - 0.5) * 0.04, power: best.power };
}

export function serializeBilliardsState(s: BilliardsState): unknown {
  return {
    balls: s.balls.map((b) => [b.id, +b.x.toFixed(4), +b.z.toFixed(4), b.pocketed ? 1 : 0]),
    turn: s.turn,
    groups: s.groups,
    phase: s.phase === 'rolling' ? 'aiming' : s.phase,
    winner: s.winner,
    foulFlag: s.foulFlag,
    ballInHand: Boolean(s.ballInHand),
    message: s.message,
    shots: s.shots,
    scored: s.scored,
    fouls: s.fouls,
  };
}

export function deserializeBilliardsState(raw: unknown): BilliardsState | null {
  const r = raw as Partial<Record<string, unknown>> | null;
  if (!r || !Array.isArray(r.balls) || r.balls.length !== 16) return null;
  const balls: BilliardsBall[] = [];
  for (const row of r.balls as unknown[]) {
    if (!Array.isArray(row) || row.length < 4) return null;
    balls.push({ id: Number(row[0]), x: Number(row[1]), z: Number(row[2]), vx: 0, vz: 0, pocketed: row[3] === 1 });
  }
  balls.sort((a, b) => a.id - b.id);
  return {
    balls,
    turn: r.turn === 1 ? 1 : 0,
    groups: (Array.isArray(r.groups) ? r.groups : [null, null]) as BilliardsState['groups'],
    phase: r.phase === 'ended' ? 'ended' : 'aiming',
    winner: r.winner === 0 || r.winner === 1 ? r.winner : null,
    foulFlag: Boolean(r.foulFlag),
    ballInHand: Boolean(r.ballInHand),
    message: typeof r.message === 'string' ? r.message : '',
    shots: Number(r.shots) || 0,
    scored: (Array.isArray(r.scored) ? r.scored : [0, 0]) as [number, number],
    fouls: (Array.isArray(r.fouls) ? r.fouls : [0, 0]) as [number, number],
  };
}
