import type { GameMode, WeaponConfig } from '@daminghu/shared';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface SolidRaycastHit {
  x: number;
  y: number;
  z: number;
  dist: number;
}

export interface SolidRaycaster {
  raycastSolid(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    step?: number,
  ): SolidRaycastHit | null;
}

export interface BallisticTarget {
  id: string;
  x: number;
  y: number;
  z: number;
  hitRadius: number;
  /** Optional vertical capsule bottom Y (feet) for full-body hit detection */
  capsuleBottomY?: number;
  /** Optional vertical capsule top Y (head) for full-body hit detection */
  capsuleTopY?: number;
  /** Optional ground/feet position for splash distance; defaults to (x, y, z) */
  splashX?: number;
  splashY?: number;
  splashZ?: number;
}

export interface BallisticSplashHit {
  targetId: string;
  damage: number;
  distance: number;
  falloff: number;
  dirX: number;
  dirY: number;
  dirZ: number;
}

export interface BallisticTraceResult {
  hitType: 'none' | 'wall' | 'ground' | 'target';
  impactX: number;
  impactY: number;
  impactZ: number;
  directTargetId: string | null;
  splashHits: BallisticSplashHit[];
  travelDistance: number;
}

/**
 * 连续碰撞检测（CCD）：计算线段 A -> B 与球体 (C, radius) 的首次相交参数 t ∈ [0, 1]。
 * 若不相交返回 null；若起点 A 已在球内返回 0。
 */
export function segmentSphereIntersectT(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
): number | null {
  const rSq = radius * radius;
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const lenSq = dx * dx + dy * dy + dz * dz;

  const fx = ax - cx;
  const fy = ay - cy;
  const fz = az - cz;
  const c = fx * fx + fy * fy + fz * fz - rSq;
  if (c <= 0) return 0;
  if (lenSq < 1e-10) return null;

  const b = 2 * (fx * dx + fy * dy + fz * dz);
  const disc = b * b - 4 * lenSq * c;
  if (disc < 0) return null;

  const t = (-b - Math.sqrt(disc)) / (2 * lenSq);
  if (t >= 0 && t <= 1) return t;
  return null;
}

/**
 * 连续碰撞检测（CCD）：计算线段 A -> B 与竖直胶囊体 (cx, [y0, y1], cz, radius) 的精确首次相交参数 t ∈ [0, 1]。
 * 利用集合恒等式 Capsule = Cylinder(y∈[y0,y1]) ∪ Sphere(y0) ∪ Sphere(y1)，闭式求最小入口 t，杜绝擦头/修脚漏判。
 */
export function segmentCapsuleIntersectT(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  y0: number,
  y1: number,
  cz: number,
  radius: number,
): number | null {
  if (y0 >= y1) {
    return segmentSphereIntersectT(ax, ay, az, bx, by, bz, cx, (y0 + y1) * 0.5, cz, radius);
  }
  let bestT = Infinity;

  const tBot = segmentSphereIntersectT(ax, ay, az, bx, by, bz, cx, y0, cz, radius);
  if (tBot !== null && tBot < bestT) bestT = tBot;
  if (bestT === 0) return 0;

  const tTop = segmentSphereIntersectT(ax, ay, az, bx, by, bz, cx, y1, cz, radius);
  if (tTop !== null && tTop < bestT) bestT = tTop;
  if (bestT === 0) return 0;

  const rSq = radius * radius;
  const fx = ax - cx;
  const fz = az - cz;
  const cXZ = fx * fx + fz * fz - rSq;
  if (cXZ <= 0) {
    if (ay >= y0 && ay <= y1) return 0;
  } else {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const lenXZSq = dx * dx + dz * dz;
    if (lenXZSq > 1e-10) {
      const bXZ = 2 * (fx * dx + fz * dz);
      const disc = bXZ * bXZ - 4 * lenXZSq * cXZ;
      if (disc >= 0) {
        const tCyl = (-bXZ - Math.sqrt(disc)) / (2 * lenXZSq);
        if (tCyl >= 0 && tCyl <= 1 && tCyl < bestT) {
          const hitY = ay + dy * tCyl;
          if (hitY >= y0 && hitY <= y1) {
            bestT = tCyl;
          }
        }
      }
    }
  }

  return bestT <= 1 ? bestT : null;
}

/**
 * 计算溅射衰减系数与伤害（本地练习场与联机房主共用，保证双端结算一致）
 */
export function computeSplashFalloff(distance: number, splashRadius: number): number {
  if (splashRadius <= 0) return 0;
  const clamped = Math.max(0, Math.min(splashRadius, distance));
  return 1 - (clamped / splashRadius) * 0.55;
}

/**
 * 在单个时间步线段 prev -> next 上，同时比较墙体、地面和所有候选目标的首次接触位置，返回最近碰撞者。
 */
export function resolveBallisticSegment(
  prevX: number,
  prevY: number,
  prevZ: number,
  nextX: number,
  nextY: number,
  nextZ: number,
  targets: readonly BallisticTarget[],
  collider?: SolidRaycaster | null,
  groundY?: number,
): {
  hitType: 'none' | 'wall' | 'ground' | 'target';
  t: number;
  impactX: number;
  impactY: number;
  impactZ: number;
  targetId: string | null;
} {
  const dx = nextX - prevX;
  const dy = nextY - prevY;
  const dz = nextZ - prevZ;
  const segLen = Math.hypot(dx, dy, dz);

  let bestT = Infinity;
  let hitType: 'none' | 'wall' | 'ground' | 'target' = 'none';
  let targetId: string | null = null;

  // 1. 墙体/建筑/树木实体碰撞
  if (collider && segLen > 1e-6) {
    const wallHit = collider.raycastSolid(prevX, prevY, prevZ, nextX, nextY, nextZ, 0.4);
    if (wallHit) {
      const wallT = Math.max(0, Math.min(1, wallHit.dist / segLen));
      if (wallT < bestT) {
        bestT = wallT;
        hitType = 'wall';
        targetId = null;
      }
    }
  }

  // 2. 地面/水面碰撞（仅当起点在当前段地面上方且终点穿入地面以下时线性插值，避免远端高坡误判 t=0）
  if (groundY !== undefined && nextY <= groundY) {
    if (prevY > groundY && prevY !== nextY) {
      const groundT = Math.max(0, Math.min(1, (prevY - groundY) / (prevY - nextY)));
      if (groundT < bestT) {
        bestT = groundT;
        hitType = 'ground';
        targetId = null;
      }
    } else if (prevY <= groundY - 0.35) {
      bestT = 0;
      hitType = 'ground';
      targetId = null;
    }
  }

  // 3. 所有候选目标的连续路径碰撞（支持竖直胶囊全身判定，取沿路径最近者）
  for (let i = 0; i < targets.length; i++) {
    const tgt = targets[i];
    const t =
      tgt.capsuleBottomY !== undefined && tgt.capsuleTopY !== undefined
        ? segmentCapsuleIntersectT(
            prevX,
            prevY,
            prevZ,
            nextX,
            nextY,
            nextZ,
            tgt.x,
            tgt.capsuleBottomY,
            tgt.capsuleTopY,
            tgt.z,
            tgt.hitRadius,
          )
        : segmentSphereIntersectT(prevX, prevY, prevZ, nextX, nextY, nextZ, tgt.x, tgt.y, tgt.z, tgt.hitRadius);
    if (t !== null && t < bestT) {
      bestT = t;
      hitType = 'target';
      targetId = tgt.id;
    }
  }

  if (hitType === 'none') {
    return {
      hitType: 'none',
      t: 1,
      impactX: nextX,
      impactY: nextY,
      impactZ: nextZ,
      targetId: null,
    };
  }

  return {
    hitType,
    t: bestT,
    impactX: prevX + dx * bestT,
    impactY: prevY + dy * bestT,
    impactZ: prevZ + dz * bestT,
    targetId,
  };
}

/**
 * 统一的弹道步进与溅射结算（供联机房主权威判定与回归测试使用，与本地 CombatSystem 物理参数一致）
 */
export function traceAuthoritativeBallistic(params: {
  originX: number;
  originY: number;
  originZ: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  weapon: WeaponConfig;
  targets: readonly BallisticTarget[];
  collider?: SolidRaycaster | null;
  getGroundHeight?: (x: number, z: number) => number;
  stepDt?: number;
  maxLifeSec?: number;
}): BallisticTraceResult {
  const {
    originX,
    originY,
    originZ,
    dirX,
    dirY,
    dirZ,
    weapon,
    targets,
    collider,
    getGroundHeight,
    stepDt = 1 / 60,
    maxLifeSec = 3.2,
  } = params;

  const dirLen = Math.hypot(dirX, dirY, dirZ) || 1;
  const ndx = dirX / dirLen;
  const ndy = dirY / dirLen;
  const ndz = dirZ / dirLen;

  let x = originX;
  let y = originY;
  let z = originZ;
  const vx = ndx * weapon.projectileSpeed;
  let vy = ndy * weapon.projectileSpeed;
  const vz = ndz * weapon.projectileSpeed;

  let hitType: 'none' | 'wall' | 'ground' | 'target' = 'none';
  let directTargetId: string | null = null;
  let impactX = originX;
  let impactY = originY;
  let impactZ = originZ;
  let travelDistance = 0;

  // 无重力武器按局部地形分段精确判定（避免直取 135m 远处高坡地面高度导致近处目标被 t=0 吞弹！）
  if (weapon.gravity <= 0) {
    const segStep = getGroundHeight ? 6.0 : weapon.maxRange;
    const totalSteps = Math.max(1, Math.ceil(weapon.maxRange / segStep));
    for (let s = 0; s < totalSteps; s++) {
      const d0 = (s / totalSteps) * weapon.maxRange;
      const d1 = ((s + 1) / totalSteps) * weapon.maxRange;
      const sx0 = originX + ndx * d0;
      const sy0 = originY + ndy * d0;
      const sz0 = originZ + ndz * d0;
      const sx1 = originX + ndx * d1;
      const sy1 = originY + ndy * d1;
      const sz1 = originZ + ndz * d1;
      const groundY = getGroundHeight ? Math.max(0.4, getGroundHeight(sx1, sz1)) : undefined;
      const seg = resolveBallisticSegment(sx0, sy0, sz0, sx1, sy1, sz1, targets, collider, groundY);
      if (seg.hitType !== 'none') {
        hitType = seg.hitType;
        directTargetId = seg.targetId;
        impactX = seg.impactX;
        impactY = seg.impactY;
        impactZ = seg.impactZ;
        travelDistance = Math.hypot(impactX - originX, impactY - originY, impactZ - originZ);
        break;
      }
      impactX = sx1;
      impactY = sy1;
      impactZ = sz1;
      travelDistance = d1;
    }
  } else {
    const maxSteps = Math.ceil(maxLifeSec / stepDt);
    for (let step = 0; step < maxSteps; step++) {
      const prevX = x;
      const prevY = y;
      const prevZ = z;
      vy -= weapon.gravity * stepDt;
      const nextX = prevX + vx * stepDt;
      const nextY = prevY + vy * stepDt;
      const nextZ = prevZ + vz * stepDt;
      const groundY = getGroundHeight ? Math.max(0.4, getGroundHeight(nextX, nextZ)) : undefined;

      const seg = resolveBallisticSegment(prevX, prevY, prevZ, nextX, nextY, nextZ, targets, collider, groundY);
      if (seg.hitType !== 'none') {
        hitType = seg.hitType;
        directTargetId = seg.targetId;
        impactX = seg.impactX;
        impactY = seg.impactY;
        impactZ = seg.impactZ;
        travelDistance += Math.hypot(impactX - prevX, impactY - prevY, impactZ - prevZ);
        break;
      }

      const stepDist = Math.hypot(nextX - prevX, nextY - prevY, nextZ - prevZ);
      travelDistance += stepDist;
      x = nextX;
      y = nextY;
      z = nextZ;
      impactX = x;
      impactY = y;
      impactZ = z;

      if (Math.hypot(x - originX, y - originY, z - originZ) >= weapon.maxRange) {
        break;
      }
    }
  }

  const splashHits: BallisticSplashHit[] = [];
  if (weapon.splashRadius > 0 && hitType !== 'none') {
    for (let i = 0; i < targets.length; i++) {
      const tgt = targets[i];
      const tx = tgt.splashX ?? tgt.x;
      const ty = tgt.splashY ?? tgt.y;
      const tz = tgt.splashZ ?? tgt.z;
      const dx = tx - impactX;
      const dy = ty - impactY;
      const dz = tz - impactZ;
      const dist = Math.hypot(dx, dy, dz);
      if (tgt.id === directTargetId || dist <= weapon.splashRadius) {
        // 非直接命中目标检查实体墙体视线阻挡，防止溅射穿墙伤人
        if (tgt.id !== directTargetId && collider && dist > 0.8) {
          const wallBlocked = collider.raycastSolid(
            impactX,
            impactY + 0.35,
            impactZ,
            tx,
            ty + 1.1,
            tz,
            0.5,
          );
          if (wallBlocked) continue;
        }
        const falloff = tgt.id === directTargetId ? 1 : computeSplashFalloff(dist, weapon.splashRadius);
        const dirScale = dist > 0.01 ? 1 / dist : 0;
        splashHits.push({
          targetId: tgt.id,
          damage: Math.round(weapon.damage * falloff),
          distance: dist,
          falloff,
          dirX: dirScale > 0 ? dx * dirScale : ndx,
          dirY: dirScale > 0 ? dy * dirScale : ndy,
          dirZ: dirScale > 0 ? dz * dirScale : ndz,
        });
      }
    }
  }

  return {
    hitType,
    impactX,
    impactY,
    impactZ,
    directTargetId,
    splashHits,
    travelDistance,
  };
}

export interface AimCandidate {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: 'enemy' | 'wildlife';
  name: string;
  hpRatio?: number;
  /** 准星直接命中的紧凑半径（命中实体核心判定区） */
  directRadius: number;
  /** 磁吸辅助的基础半径 */
  assistBaseRadius: number;
  /** 磁吸辅助的最大半径 */
  assistMaxRadius: number;
}

export interface AimSelectionResult {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: 'enemy' | 'wildlife';
  name: string;
  distance: number;
  hpRatio?: number;
  isDirect: boolean;
  angularError: number;
}

export function computeBallisticAimDirection(params: {
  origin: Vec3Like;
  target: Vec3Like;
  projectileSpeed: number;
  gravity: number;
}): Vec3Like {
  const { origin, target, projectileSpeed, gravity } = params;
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const dz = target.z - origin.z;
  const horizontalDistance = Math.hypot(dx, dz);
  const speed = Math.max(0.01, projectileSpeed);

  if (gravity <= 0 || horizontalDistance < 0.05) {
    const distance = Math.hypot(dx, dy, dz) || 1;
    return { x: dx / distance, y: dy / distance, z: dz / distance };
  }

  const k = (gravity * horizontalDistance * horizontalDistance) / (2 * speed * speed);
  const discriminant = horizontalDistance * horizontalDistance - 4 * k * (dy + k);
  if (discriminant < 0) {
    const flightTime = Math.min(2.2, horizontalDistance / (speed * 0.88));
    const compensatedY = dy + 0.5 * gravity * flightTime * flightTime;
    const distance = Math.hypot(dx, compensatedY, dz) || 1;
    return { x: dx / distance, y: compensatedY / distance, z: dz / distance };
  }

  const slope = (horizontalDistance - Math.sqrt(discriminant)) / (2 * k);
  const yawLength = Math.hypot(1, slope);
  return {
    x: (dx / horizontalDistance) / yawLength,
    y: slope / yawLength,
    z: (dz / horizontalDistance) / yawLength,
  };
}

/**
 * 准星辅助选目标（优先级：直接指向 > 模式优先类别 > 偏离准星角度最小，并对当前锁定目标提供防抖余量）
 */
export function selectBestAimTarget(params: {
  rayOrigin: Vec3Like;
  rayDir: Vec3Like;
  maxRange: number;
  candidates: readonly AimCandidate[];
  mode: GameMode;
  isMultiplayerCombat?: boolean;
  isTouch?: boolean;
  previousTargetId?: string | null;
  collider?: SolidRaycaster | null;
}): AimSelectionResult | null {
  const {
    rayOrigin,
    rayDir,
    maxRange,
    candidates,
    mode,
    isMultiplayerCombat = false,
    isTouch = false,
    previousTargetId = null,
    collider = null,
  } = params;

  const preferKind: 'enemy' | 'wildlife' | null =
    isMultiplayerCombat || mode === 'practice_solo' || mode === 'practice_team'
      ? 'enemy'
      : mode === 'hunt'
        ? 'wildlife'
        : null;

  // 桌面端磁吸范围更克制，避免抢锁；触屏端保留较宽容的辅助范围
  const assistScale = isTouch ? 1.0 : 0.65;
  const distGrowRate = isTouch ? 0.024 : 0.014;

  let best: (AimSelectionResult & { priorityRank: number; score: number }) | null = null;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const rx = c.x - rayOrigin.x;
    const ry = c.y - rayOrigin.y;
    const rz = c.z - rayOrigin.z;
    const t = rx * rayDir.x + ry * rayDir.y + rz * rayDir.z;
    if (t <= 0.6 || t > maxRange) continue;

    const px = rayOrigin.x + rayDir.x * t - c.x;
    const py = rayOrigin.y + rayDir.y * t - c.y;
    const pz = rayOrigin.z + rayDir.z * t - c.z;
    const perpDist = Math.hypot(px, py, pz);

    const isDirect = perpDist <= c.directRadius;
    const assistRadius = Math.max(
      c.directRadius,
      Math.min(c.assistMaxRadius * assistScale, c.assistBaseRadius * assistScale + t * distGrowRate),
    );
    if (!isDirect && perpDist > assistRadius) continue;

    // 防止磁吸锁定被实心墙体完全遮挡的目标
    if (!isDirect && collider && t > 3.5) {
      const blocked = collider.raycastSolid(rayOrigin.x, rayOrigin.y, rayOrigin.z, c.x, c.y, c.z, 0.75);
      if (blocked && blocked.dist < t - 1.4) continue;
    }

    const angularError = perpDist / t;
    const isPreferred = preferKind !== null && c.kind === preferKind;
    // 优先级档位（越大越优先）：
    // 3: 模式优先目标且准星直接指向
    // 2: 非优先目标但准星直接指向
    // 1: 模式优先目标且在磁吸范围内
    // 0: 非优先目标且在磁吸范围内
    const priorityRank = (isDirect ? 2 : 0) + (isPreferred ? 1 : 0);

    // 同档位内：直接指向比距离（近的遮挡远的），磁吸比偏离准星角度（含当前目标防抖余量）
    let score = isDirect ? t : angularError;
    if (!isDirect && previousTargetId && c.id === previousTargetId) {
      score *= 0.82;
    }

    if (!best || priorityRank > best.priorityRank || (priorityRank === best.priorityRank && score < best.score)) {
      best = {
        id: c.id,
        x: c.x,
        y: c.y,
        z: c.z,
        kind: c.kind,
        name: c.name,
        distance: t,
        hpRatio: c.hpRatio,
        isDirect,
        angularError,
        priorityRank,
        score,
      };
    }
  }

  if (!best) return null;
  return {
    id: best.id,
    x: best.x,
    y: best.y,
    z: best.z,
    kind: best.kind,
    name: best.name,
    distance: best.distance,
    hpRatio: best.hpRatio,
    isDirect: best.isDirect,
    angularError: best.angularError,
  };
}
