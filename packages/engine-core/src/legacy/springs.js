// 泉城名泉通用构建模块（读取 OSM_DATA.springs）
// 大明湖园内（感应井泉、司家井、扇面泉）率先接入，后续扩展趵突泉、五龙潭、黑虎泉直接复用！
import * as THREE from 'three';
import { Vox } from './voxel/vox.js';
import { OSM_DATA } from './osm_data.js';
import { buildSnowCap, createSignboard } from './collider.js';

const C = {
  STONE: 0xd5cfc2,
  STONE_D: 0x8f8a7f,
  MARBLE: 0xedeae2,
  WATER: 0x2ca9c9,
  WATER_LIGHT: 0x67d8ef,
};

export function buildSprings(scene, solidMat, collider, snowMeshes) {
  const springs = OSM_DATA.springs || [];
  const group = new THREE.Group();
  const bubbles = [];

  const bubbleGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
  const bubbleMat = new THREE.MeshStandardMaterial({
    color: 0xdff9ff,
    emissive: 0x45c8e8,
    emissiveIntensity: 0.45,
    roughness: 0.2,
  });

  for (const sp of springs) {
    const v = new Vox();
    const g = new THREE.Group();
    const isGanying = sp.name === '感应井泉';
    const isShanmian = sp.name === '扇面泉';
    const isSijia = sp.name === '司家井';

    if (isGanying) {
      // 感应井泉（实景：长方形青石干池院落 + 偏北独石圆井圈，井径约 1m、井深约 2m 可俯视深井幽水！）
      v.box(-3, 0, -4, 3, 0, 4, (x, y, z) => ((x + z) & 1) ? C.STONE : C.STONE_D);
      for (let x = -3; x <= 3; x++) {
        v.set(x, 1, -4, C.MARBLE);
        if (Math.abs(x) >= 2) v.set(x, 1, 4, C.MARBLE);
      }
      for (let z = -4; z <= 4; z++) v.set(-3, 1, z, C.MARBLE).set(3, 1, z, C.MARBLE);
      // 偏北 z=-1 处凿通深井井筒至 y=-2，井底涌现清泉
      v.del(0, 0, -1);
      for (const [dx, dz] of [[-1, -1], [1, -1], [0, -2], [0, 0]]) v.box(dx, -2, dz, dx, 0, dz, C.STONE_D);
      v.set(0, -2, -1, C.WATER);
      // 独石圆井栏（外径 ~1.35m，内径 ~1.0m）
      const collarMat = new THREE.MeshStandardMaterial({ color: C.MARBLE, roughness: 0.65 });
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.18, 10, 20), collarMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0.5, 1.18, -0.5);
      const waterDisc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.52, 0.52, 0.08, 16),
        new THREE.MeshStandardMaterial({ color: C.WATER, emissive: 0x1b6e85, emissiveIntensity: 0.35, roughness: 0.18 }),
      );
      waterDisc.position.set(0.5, -0.35, -0.5);
      g.add(collar, waterDisc);
      v.box(-1, 1, -5, 1, 4, -5, C.STONE);
      const sign = createSignboard({ title: sp.name, subtitle: '正德古井 · 泉城名泉', width: 2.85, height: 1.25, bgColor: '#1f3644' });
      sign.position.set(0.5, 3.05, -3.82);
      g.add(sign);
    } else if (isShanmian) {
      // 扇面泉（实景：奎虚书藏旁标志性半月/扇面形泉池，北侧直弦、南向圆弧展开！）
      for (let x = -5; x <= 5; x++) {
        for (let z = -2; z <= 4; z++) {
          const r = Math.hypot(x, z + 2);
          if (r > 6.2) continue;
          const isRim = z === -2 || r >= 5.15;
          if (isRim) {
            v.box(x, 0, z, x, 1, z, C.MARBLE);
          } else {
            v.set(x, 0, z, ((x + z) & 1) ? C.WATER : C.WATER_LIGHT);
          }
        }
      }
      v.box(-1, 1, -3, 1, 4, -3, C.STONE);
      const sign = createSignboard({ title: sp.name, subtitle: '珍珠泉群 · 半月扇池', width: 2.85, height: 1.25, bgColor: '#1f3644' });
      sign.position.set(0.5, 3.05, -1.82);
      g.add(sign);
    } else {
      // 司家井（实景：古宅庭院青石八角井栏古井 + 东向衔接司家院青石甬路）
      v.box(-2, 0, -2, 8, 0, 2, (x, y, z) => ((x + z) & 1) ? C.STONE : C.STONE_D);
      v.del(0, 0, 0);
      v.set(0, -1, 0, C.WATER);
      const wellRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.68, 0.72, 0.78, 8, 1, true),
        new THREE.MeshStandardMaterial({ color: C.STONE, roughness: 0.7, side: THREE.DoubleSide }),
      );
      wellRing.position.set(0.5, 1.39, 0.5);
      const wellWater = new THREE.Mesh(
        new THREE.CylinderGeometry(0.6, 0.6, 0.08, 8),
        new THREE.MeshStandardMaterial({ color: C.WATER, emissive: 0x1b6e85, emissiveIntensity: 0.3, roughness: 0.2 }),
      );
      wellWater.position.set(0.5, 0.85, 0.5);
      g.add(wellRing, wellWater);
      if (isSijia) v.box(-1, 1, -3, 1, 4, -3, C.STONE);
      const sign = createSignboard({ title: sp.name, subtitle: '司家故宅古泉井', width: 2.85, height: 1.25, bgColor: '#1f3644' });
      sign.position.set(0.5, 3.05, -1.82);
      g.add(sign);
    }

    g.add(v.mesh(solidMat, 0.02));

    // 循环上浮泉水气泡（圆井收敛于井口中心，扇面池散落池心）
    for (let k = 0; k < 4; k++) {
      const m = new THREE.Mesh(bubbleGeo, bubbleMat);
      const bx = isShanmian ? (k - 1.5) * 0.9 : 0.5 + (k % 2 === 0 ? -0.15 : 0.15);
      const bz = isGanying ? -0.5 : (isShanmian ? 1.2 + (k % 2) * 0.8 : 0.5);
      m.position.set(bx, 1.0, bz);
      g.add(m);
      bubbles.push({ mesh: m, phase: k * 1.57 + sp.x * 0.1 });
    }

    const snow = buildSnowCap(v, 2);
    g.add(snow);
    snowMeshes.push(snow);
    g.position.set(Math.round(sp.x), 2, Math.round(sp.z));
    collider.registerVox(v, Math.round(sp.x), 2, Math.round(sp.z));
    group.add(g);
  }

  scene.add(group);
  return {
    group,
    update(t) {
      for (const b of bubbles) {
        const p = (t * 1.4 + b.phase) % 1;
        b.mesh.position.y = 0.8 + p * 1.2;
        const s = 0.6 + Math.sin(p * Math.PI) * 0.7;
        b.mesh.scale.setScalar(s);
      }
    },
  };
}
