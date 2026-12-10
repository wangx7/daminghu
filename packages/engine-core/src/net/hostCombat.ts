import { WEAPON_MAP, type RoomConfig, type RoomPhase, type TeamId, type WeaponId } from '@daminghu/shared';
import { computeSplashFalloff, resolveBallisticSegment, type BallisticTarget } from '../combatBallistics';
import type { WorldCollider } from '../legacy/collider.js';
import { sampleTerrain } from '../legacy/map_data.js';
import type { HostEntity, HostProjectile } from './p2pTypes';

export interface HostCombatContext {
  phase: RoomPhase;
  config: RoomConfig;
  hostEntities: Map<string, HostEntity>;
  hostProjectiles: HostProjectile[];
  collider?: WorldCollider | null;
  applyHit: (shooter: HostEntity, target: HostEntity, weaponId: WeaponId, baseDamage: number) => void;
  fireFromBot: (
    shooterId: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
    weaponId: WeaponId,
    pitch: number,
  ) => void;
}

export function collectHostBallisticTargets(
  ctx: Pick<HostCombatContext, 'phase' | 'config' | 'hostEntities'>,
  shooterId: string,
  shooterTeam: TeamId,
  weapon: (typeof WEAPON_MAP)[WeaponId],
): BallisticTarget[] {
  const isFormalCombat = ctx.phase === 'playing' && ctx.config.mode !== 'coop_roam';
  const shooter = ctx.hostEntities.get(shooterId);
  const lagCompSec = shooter && !shooter.isHost && !shooter.isBot ? 0.048 : 0;
  const baseHitRadius = Math.max(1.55, 1.38 + weapon.projectileRadius);
  const targets: BallisticTarget[] = [];
  for (const target of ctx.hostEntities.values()) {
    if (target.id === shooterId || !target.alive) continue;
    if (!isFormalCombat && target.weaponId === null) continue;
    if (isFormalCombat && ctx.config.mode === 'team' && target.team === shooterTeam) continue;
    const vx = target.vx ?? 0;
    const vy = target.vy ?? 0;
    const vz = target.vz ?? 0;
    const speed = Math.hypot(vx, vz);
    const tx = target.x - vx * lagCompSec;
    const ty = target.y - vy * lagCompSec;
    const tz = target.z - vz * lagCompSec;
    const motionPad = lagCompSec > 0 ? Math.min(0.55, speed * 0.045) : 0;
    targets.push({
      id: target.id,
      x: tx,
      y: ty + 1.25,
      z: tz,
      capsuleBottomY: ty + 0.3,
      capsuleTopY: ty + (target.vehicle === 'heli' ? 2.85 : 2.35),
      hitRadius: (target.vehicle === 'heli' ? 4.2 : baseHitRadius) + motionPad,
      splashX: tx,
      splashY: ty,
      splashZ: tz,
    });
  }
  return targets;
}

export function stepHostProjectiles(ctx: HostCombatContext, dt: number): void {
  if (ctx.hostProjectiles.length === 0) return;
  const targetCache = new Map<string, BallisticTarget[]>();
  for (let i = ctx.hostProjectiles.length - 1; i >= 0; i--) {
    const p = ctx.hostProjectiles[i];
    const shooter = ctx.hostEntities.get(p.shooterId);
    const weapon = WEAPON_MAP[p.weaponId] || WEAPON_MAP.lotus_mortar;
    p.life -= dt;

    const prevX = p.x;
    const prevY = p.y;
    const prevZ = p.z;
    p.vy -= weapon.gravity * dt;
    const nextX = prevX + p.vx * dt;
    const nextY = prevY + p.vy * dt;
    const nextZ = prevZ + p.vz * dt;
    const groundY = Math.max(0.4, sampleTerrain(nextX, nextZ)?.height ?? 1.2);

    let targets: BallisticTarget[] = [];
    if (shooter) {
      const cacheKey = `${p.shooterId}:${p.weaponId}`;
      const cached = targetCache.get(cacheKey);
      if (cached) {
        targets = cached;
      } else {
        targets = collectHostBallisticTargets(ctx, p.shooterId, shooter.team, weapon);
        targetCache.set(cacheKey, targets);
      }
    }
    const seg = resolveBallisticSegment(prevX, prevY, prevZ, nextX, nextY, nextZ, targets, ctx.collider, groundY);
    const outOfRange = Math.hypot(nextX - p.originX, nextY - p.originY, nextZ - p.originZ) > weapon.maxRange;

    if (seg.hitType !== 'none' || outOfRange || p.life <= 0) {
      if (shooter && seg.hitType !== 'none') {
        if (weapon.splashRadius > 0) {
          for (const tgt of targets) {
            const tx = tgt.splashX ?? tgt.x;
            const ty = tgt.splashY ?? tgt.y;
            const tz = tgt.splashZ ?? tgt.z;
            const dist = Math.hypot(tx - seg.impactX, ty - seg.impactY, tz - seg.impactZ);
            if (tgt.id === seg.targetId || dist <= weapon.splashRadius) {
              if (tgt.id !== seg.targetId && ctx.collider && dist > 0.8) {
                const wallBlocked = ctx.collider.raycastSolid(
                  seg.impactX,
                  seg.impactY + 0.35,
                  seg.impactZ,
                  tx,
                  ty + 1.1,
                  tz,
                  0.5,
                );
                if (wallBlocked) continue;
              }
              const falloff = tgt.id === seg.targetId ? 1 : computeSplashFalloff(dist, weapon.splashRadius);
              const entity = ctx.hostEntities.get(tgt.id);
              if (entity?.alive) {
                ctx.applyHit(shooter, entity, p.weaponId, Math.round(weapon.damage * falloff));
              }
            }
          }
        } else if (seg.targetId) {
          const entity = ctx.hostEntities.get(seg.targetId);
          if (entity?.alive) {
            ctx.applyHit(shooter, entity, p.weaponId, weapon.damage);
          }
        }
      }
      ctx.hostProjectiles.splice(i, 1);
    } else {
      p.x = nextX;
      p.y = nextY;
      p.z = nextZ;
    }
  }
}

export function stepHostBots(ctx: HostCombatContext, dt: number): void {
  if (ctx.phase !== 'playing' || ctx.config.mode === 'coop_roam') return;

  const all = Array.from(ctx.hostEntities.values());
  for (const bot of all) {
    if (!bot.isBot || !bot.alive) continue;
    bot.botPhase += dt;

    // 寻找最近敌对目标
    let nearest: HostEntity | null = null;
    let bestDist = Infinity;
    for (const cand of all) {
      if (cand.id === bot.id || !cand.alive) continue;
      if (ctx.config.mode === 'team' && cand.team === bot.team) continue;
      const d = Math.hypot(cand.x - bot.x, cand.z - bot.z);
      if (d < bestDist) {
        bestDist = d;
        nearest = cand;
      }
    }

    const canBotStand = (cx: number, cz: number) => {
      const terr = sampleTerrain(cx, cz);
      if (terr?.isWater) return false;
      const gy = Math.max(1.2, terr?.height ?? 1.2);
      if (ctx.collider && ctx.collider.collidesBox(cx, gy + 0.05, cz, 0.52, 1.75)) return false;
      for (const other of all) {
        if (other.id === bot.id || !other.alive) continue;
        if (Math.abs(other.y - gy) < 2.35 && Math.hypot(cx - other.x, cz - other.z) < 1.95) return false;
      }
      return true;
    };

    if (nearest && bestDist < 85) {
      const dx = nearest.x - bot.x;
      const dz = nearest.z - bot.z;
      bot.yaw = Math.atan2(dx, dz);
      if (bestDist > 16) {
        const stepX = Math.sin(bot.yaw) * 6.2 * dt;
        const stepZ = Math.cos(bot.yaw) * 6.2 * dt;
        if (canBotStand(bot.x + stepX, bot.z)) bot.x += stepX;
        if (canBotStand(bot.x, bot.z + stepZ)) bot.z += stepZ;
      }
      bot.botFireCd -= dt;
      if (bot.botFireCd <= 0 && bestDist < 55) {
        const blocked = ctx.collider?.raycastSolid(
          bot.x,
          bot.y + 1.35,
          bot.z,
          nearest.x,
          nearest.y + 1.35,
          nearest.z,
          0.7,
        );
        if (!blocked) {
          bot.botFireCd = 1.6 + Math.random() * 1.1;
          const spreadYaw = bot.yaw + (Math.random() - 0.5) * 0.22;
          const aimPitch = Math.atan2(nearest.y - bot.y, Math.max(1, bestDist));
          ctx.fireFromBot(bot.id, bot.x, bot.y, bot.z, spreadYaw, bot.weaponId || 'spring_blaster', aimPitch);
        } else {
          // 视线被墙遮挡时稍作冷却，避免每帧 60Hz 重复体素射线空转
          bot.botFireCd = 0.25 + Math.random() * 0.2;
        }
      }
    } else {
      const tx = bot.botHomeX + Math.cos(bot.botPhase * 0.7) * 9;
      const tz = bot.botHomeZ + Math.sin(bot.botPhase * 0.7) * 9;
      const stepX = (tx - bot.x) * Math.min(1, dt * 3);
      const stepZ = (tz - bot.z) * Math.min(1, dt * 3);
      bot.yaw = Math.atan2(tx - bot.x, tz - bot.z);
      if (canBotStand(bot.x + stepX, bot.z)) bot.x += stepX;
      if (canBotStand(bot.x, bot.z + stepZ)) bot.z += stepZ;
    }
    bot.y = Math.max(1.2, sampleTerrain(bot.x, bot.z)?.height ?? 2);
  }
}
