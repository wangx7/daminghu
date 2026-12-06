import * as THREE from 'three';
import { Builder, hash } from './voxel/vox.js';

// 给外露的屋面体素铺两道筒瓦。瓦垄沿坡向排列，和底下的碰撞屋面共用坐标。
export function buildRoofTiles(vox, material, isRoof, runsAlongZ) {
  const builder = new Builder();
  const color = new THREE.Color();
  const profile = [-0.014, 0.072, 0.093, 0.072, -0.014];

  vox.each((x, y, z, hex) => {
    if (!isRoof(hex, y) || vox.has(x, y + 1, z)) return;
    const alongZ = runsAlongZ(x + 0.5, z + 0.5, y);
    const top = y + 1;
    for (let tile = 0; tile < 2; tile++) {
      color.setHex(hex).multiplyScalar(0.94 + 0.22 * hash(x * 2 + tile, z, y));
      // 瓦槽边缘埋入原屋面，色差以外仍有真实法线和光影。
      const base = builder.n;
      for (let i = 0; i < profile.length; i++) {
        const offset = tile * 0.5 + i * 0.125;
        const previous = profile[Math.max(0, i - 1)];
        const next = profile[Math.min(profile.length - 1, i + 1)];
        const span = i === 0 || i === profile.length - 1 ? 0.125 : 0.25;
        const slope = (next - previous) / span;
        const normalY = 1 / Math.hypot(1, slope);
        const crossNormal = -slope * normalY;
        for (let end = 0; end <= 1; end++) {
          builder.pos.push(x + (alongZ ? offset : end), top + profile[i], z + (alongZ ? end : offset));
          builder.nor.push(alongZ ? crossNormal : 0, normalY, alongZ ? 0 : crossNormal);
          builder.col.push(color.r, color.g, color.b);
        }
      }
      for (let i = 0; i < profile.length - 1; i++) {
        const a = base + i * 2;
        if (alongZ) builder.idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
        else builder.idx.push(a, a + 2, a + 3, a, a + 3, a + 1);
      }
      builder.n += profile.length * 2;
    }
  });

  const mesh = new THREE.Mesh(builder.geometry(), material);
  mesh.name = 'roof-tiles';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
