import type { TeamId } from '@daminghu/shared';
import type { WorldCollider } from '../legacy/collider.js';
import { sampleTerrain, WORLD } from '../legacy/map_data.js';

export function getSafeSpawnPoint(
  team: TeamId,
  slotIdx: number,
  collider?: WorldCollider | null,
  arenaCenter?: { x: number; z: number } | null,
  avoidPoints?: ReadonlyArray<{ x: number; z: number }>,
): { x: number; y: number; z: number; yaw: number } {
  let base: { x: number; z: number; yaw: number };
  if (arenaCenter && (Math.abs(arenaCenter.x) > 1 || Math.abs(arenaCenter.z) > 1)) {
    const teamOffsetZ = team === 'red' ? 18 : team === 'blue' ? -18 : 0;
    base = {
      x: Math.max(WORLD.MIN_X + 24, Math.min(WORLD.MAX_X - 24, arenaCenter.x)),
      z: Math.max(WORLD.MIN_Z + 24, Math.min(WORLD.MAX_Z - 24, arenaCenter.z + teamOffsetZ)),
      yaw: team === 'blue' ? 0 : Math.PI,
    };
  } else {
    // 大明湖正南门广场（红队）、南岸北广场（蓝队）与正南门内空旷广场（自由，避开南门牌坊 z=294！）
    base =
      team === 'red'
        ? { x: -217, z: 298, yaw: Math.PI }
        : team === 'blue'
          ? { x: -217, z: 248, yaw: 0 }
          : { x: -217, z: 264, yaw: Math.PI };
  }

  const isTooClose = (cx: number, cz: number) => {
    if (!avoidPoints) return false;
    for (let i = 0; i < avoidPoints.length; i++) {
      if (Math.hypot(cx - avoidPoints[i].x, cz - avoidPoints[i].z) < 2.1) return true;
    }
    return false;
  };

  const angle = (slotIdx / 8) * Math.PI * 2;
  const radius = 5 + (slotIdx % 3) * 4;
  for (let r = radius; r <= 42; r += 3) {
    for (let k = 0; k < 8; k++) {
      const a = angle + (k * Math.PI) / 4;
      const nx = base.x + Math.cos(a) * r;
      const nz = base.z + Math.sin(a) * r;
      if (nx <= WORLD.MIN_X + 12 || nx >= WORLD.MAX_X - 12 || nz <= WORLD.MIN_Z + 12 || nz >= WORLD.MAX_Z - 12) continue;
      if (isTooClose(nx, nz)) continue;
      const terr = sampleTerrain(nx, nz);
      if (!terr.isWater && (!collider || !collider.collidesBox(nx, terr.height + 0.05, nz, 0.55, 1.8))) {
        return { x: nx, y: Math.max(2, terr.height), z: nz, yaw: base.yaw };
      }
    }
  }
  const fallbackBase = { x: -217, z: team === 'blue' ? 248 : 264, yaw: base.yaw };
  const baseTerr = sampleTerrain(fallbackBase.x, fallbackBase.z);
  return { ...fallbackBase, y: Math.max(2, baseTerr?.height ?? 2) };
}
