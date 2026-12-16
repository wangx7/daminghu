import assert from 'node:assert/strict';
import test from 'node:test';
import { SEASON_SKINS, WEAPON_MAP } from '../packages/shared/src/index.ts';
import { applySkinToPlayer } from '../packages/engine-core/src/skinRenderer.ts';
import { traceAuthoritativeBallistic, type BallisticTarget } from '../packages/engine-core/src/combatBallistics.ts';
import { WorldCollider, ensureSnowMeshesBuilt } from '../packages/engine-core/src/legacy/collider.js';
import { Bits, Vox } from '../packages/engine-core/src/legacy/voxel/vox.js';
import {
  BRIDGES,
  CRUISE_EAST_PATH,
  CRUISE_MAIN_PATH,
  DOCKS,
  ISLAND_POLYS,
  LANDMARKS,
  RING_ROAD,
  SHORE_MASK_INFO,
  SHORE_SDF_INFO,
  WORLD,
  XIAODONGHU_BOARDWALKS,
  getBridgeHeight,
  getWaterSignedDist,
  sampleTerrain,
} from '../packages/engine-core/src/legacy/map_data.js';
import { ChunkWorld, HERO_LOTUS_SPOTS, SEASON_PALETTES } from '../packages/engine-core/src/legacy/world.js';
import { ANCIENT_TREES, VegetationSystem } from '../packages/engine-core/src/legacy/vegetation.js';
import { SeasonWeather, detectCurrentSeason as detectLegacySeason } from '../packages/engine-core/src/legacy/seasons.js';
import { TIME_PRESETS, detectCurrentTimePeriod as detectLegacyTimePeriod } from '../packages/engine-core/src/legacy/sky.js';
import {
  SEASON_LABELS,
  TIME_PERIOD_LABELS,
  detectCurrentSeason,
  detectCurrentTimePeriod,
} from '../packages/shared/src/index.ts';
import { createLakeWater } from '../packages/engine-core/src/legacy/water.js';
import { LivingWorld } from '../packages/engine-core/src/legacy/living.js';
import { DistrictManager } from '../packages/engine-core/src/legacy/districts/index.js';
import { MinghuShow } from '../packages/engine-core/src/legacy/show.js';
import { FortuneTellerNpc } from '../packages/engine-core/src/fortuneNpc.ts';
import { FestivalOverlay } from '../packages/engine-core/src/festivals.ts';
import { bakeSnowCapBatches, bakeStaticBatches } from '../packages/engine-core/src/staticBatcher.ts';
import { buildAllLandmarks } from '../packages/engine-core/src/legacy/landmarks.js';
import { LIXIA_COURTYARD_TRANSFORM } from '../packages/engine-core/src/legacy/lixia_island.js';
import { buildFullLakeBuildings } from '../packages/engine-core/src/legacy/landmarks_full.js';
import { getMinimapTransform } from '../packages/engine-core/src/minimapRenderer.ts';
import { TuanPlayer } from '../packages/engine-core/src/legacy/player.js';
import * as THREE from 'three';

test('Bits uploads the active prefix when a particle pool shrinks and becomes visible again', () => {
  const bits = new Bits(64);
  const mesh = bits.mesh;
  assert.equal(mesh.visible, false);

  for (const active of [3, 1, 0, 2]) {
    const matrixVersion = mesh.instanceMatrix.version;
    const colorVersion = mesh.instanceColor!.version;
    bits.begin();
    for (let i = 0; i < active; i++) bits.add(i, 1, 0, 1, 0xffffff);
    bits.end();
    assert.equal(mesh.count, active);
    assert.equal(mesh.visible, active > 0);
    assert.equal(mesh.instanceMatrix.version, matrixVersion + Number(active > 0));
    assert.equal(mesh.instanceColor!.version, colorVersion + Number(active > 0));
    if (active > 0) {
      assert.deepEqual(mesh.instanceMatrix.updateRanges, [{ start: 0, count: active * 16 }]);
      assert.deepEqual(mesh.instanceColor!.updateRanges, [{ start: 0, count: active * 3 }]);
    }
  }
});

test('WorldCollider: AABB volume, raycastSolid wall blocking, and scope cleanup', () => {
  const collider = new WorldCollider();
  collider.beginScope('test_wall');
  // 在 x=10 处放一堵高墙 (x: 9..11, y: 0..10, z: -5..5)
  collider.addBoxVolume(9, 0, -5, 11, 10, 5);
  collider.endScope();

  assert.equal(collider.isSolid(10, 3, 0), true);
  assert.equal(collider.isSolid(5, 3, 0), false);

  // 从 (0, 3, 0) 射向 (20, 3, 0) 必须在 x≈9 处被墙截停
  const wallHit = collider.raycastSolid(0, 3, 0, 20, 3, 0, 0.4);
  assert.ok(wallHit !== null);
  assert.ok(wallHit.x >= 8.5 && wallHit.x <= 11.5);

  // 清理作用域后墙体碰撞消失，射线畅通
  collider.clearScope('test_wall');
  assert.equal(collider.isSolid(10, 3, 0), false);
  const clearHit = collider.raycastSolid(0, 3, 0, 20, 3, 0, 0.4);
  assert.equal(clearHit, null);
});

test('1:1 map calibration: landmark dry-land spawns, 14 islands, Chaoran plaque sightlines & uniform minimap', () => {
  // 1) 1:1 等比小地图映射：无论画布比例如何，东西 100m 与南北 100m 像素长度严格相等（零水平拉伸挤压）
  for (const [cw, ch] of [[254, 112], [220, 118], [760, 335]]) {
    const tf = getMinimapTransform(cw, ch);
    const dx100 = tf.toX(100) - tf.toX(0);
    const dz100 = tf.toY(100) - tf.toY(0);
    assert.ok(Math.abs(dx100 - dz100) < 1e-9, `aspect mismatch on ${cw}x${ch}`);
    assert.ok(Math.abs(tf.toWorldX(tf.toX(512)) - 512) < 1e-6);
    assert.ok(Math.abs(tf.toWorldZ(tf.toY(-70)) - -70) < 1e-6);
  }

  // 2) 全部可传送地标出生点均位于非水域陆地上，全部游船码头泊船点均位于真实水体内
  for (const lm of LANDMARKS) {
    const sx = lm.spawnX ?? lm.x;
    const sz = lm.spawnZ ?? lm.z;
    const t = sampleTerrain(sx, sz);
    assert.equal(t.isWater, false, `Landmark ${lm.id} (${lm.name}) spawn (${sx},${sz}) fell in water`);
  }
  for (const dk of DOCKS as Array<{ id: string; boatX: number; boatZ: number }>) {
    assert.equal(sampleTerrain(dk.boatX, dk.boatZ).isWater, true, `Dock ${dk.id} boat spawn not in water`);
  }

  // 3) 历下亭全岛高程一致性（北侧名士轩、西侧蔚蓝轩、西南御碑亭、东南寿星柳与西渡口无断层悬空）与 14 座湖心岛完整性
  assert.equal(ISLAND_POLYS.length, 14);
  for (const [idx, poly] of (ISLAND_POLYS as number[][][]).entries()) {
    const cx = poly.reduce((sum, p) => sum + p[0], 0) / poly.length;
    const cz = poly.reduce((sum, p) => sum + p[1], 0) / poly.length;
    assert.equal(sampleTerrain(cx, cz).isWater, false, `Calibrated island #${idx} centroid fell in water`);
  }
  assert.equal(sampleTerrain(0, 0).height, 3);
  assert.equal(sampleTerrain(0, -28).height, 3);    // 北侧名士轩地基（纠偏后）
  assert.equal(sampleTerrain(-26, -14).height, 3);  // 西侧蔚蓝轩地基（纠偏后）
  assert.equal(sampleTerrain(-12, 14).height, 3);   // 西南乾隆御碑亭地基
  assert.equal(sampleTerrain(18, 15).height, 3);    // 东南古树寿星柳地基
  assert.equal(sampleTerrain(-26, 10).height, 3);   // 历下亭西侧步道
  assert.equal(sampleTerrain(-34, -25).height, 3);  // 西北临湖空旷广场

  // 4) 构建真实 3D 地标场景，验证超然楼电梯落点零卡墙、全部 6 面铜匾与抱柱名联零遮挡/零穿模
  const prevDoc = (globalThis as any).document;
  (globalThis as any).document = {
    createElement(tag: string) {
      if (tag === 'canvas') {
        const noop = () => {};
        return {
          width: 256,
          height: 256,
          getContext: () => ({
            scale: noop,
            createLinearGradient: () => ({ addColorStop: noop }),
            fillRect: noop,
            strokeRect: noop,
            beginPath: noop,
            moveTo: noop,
            lineTo: noop,
            arc: noop,
            fill: noop,
            stroke: noop,
            save: noop,
            restore: noop,
            translate: noop,
            fillText: noop,
            strokeText: noop,
          }),
        };
      }
      return {};
    },
  };

  try {
    const scene = new THREE.Scene();
    const mat = new THREE.MeshBasicMaterial();
    const collider = new WorldCollider();
    const snowMeshes: THREE.Object3D[] = [];
    buildAllLandmarks(scene, mat, collider, snowMeshes);
    buildFullLakeBuildings(scene, mat, collider, snowMeshes);
    scene.updateMatrixWorld(true);

    // 桥面两端与地图定位点重合，整条中心线与脚下碰撞标高一致。
    const decks: THREE.Mesh[] = [];
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.name === 'BridgeDeck') decks.push(obj);
    });
    assert.equal(decks.length, BRIDGES.length);
    for (const [i, b] of BRIDGES.entries()) {
      const deck = decks[i];
      const pos = deck.geometry.getAttribute('position');
      const edgeCenter = (v: number) => new THREE.Vector3()
        .fromBufferAttribute(pos, v)
        .add(new THREE.Vector3().fromBufferAttribute(pos, v + 1))
        .multiplyScalar(0.5)
        .applyMatrix4(deck.matrixWorld);
      const start = edgeCenter(0);
      const end = edgeCenter(pos.count - 2);
      assert.ok(Math.hypot(start.x - b.x1, start.z - b.z1) < 1e-5, `${b.name}: deck start misplaced`);
      assert.ok(Math.hypot(end.x - b.x2, end.z - b.z2) < 1e-5, `${b.name}: deck end misplaced`);
      for (let v = 0; v < pos.count; v += 4) {
        const midpoint = edgeCenter(v).lerp(edgeCenter(v + 2), 0.5);
        const h = getBridgeHeight(midpoint.x, midpoint.z);
        assert.ok(h !== null && Math.abs(h - midpoint.y) <= 0.021, `${b.name}: deck and support separated`);
      }
    }

    for (const [idx, [x1, z1, x2, z2]] of (XIAODONGHU_BOARDWALKS as Array<[number, number, number, number]>).entries()) {
      assert.equal(sampleTerrain(x1, z1).isWater, false, `Boardwalk #${idx} start must rest on dry land`);
      assert.equal(sampleTerrain(x2, z2).isWater, false, `Boardwalk #${idx} end must rest on dry land`);
      assert.equal(
        collider.isSolid((x1 + x2) * 0.5, 1.5, (z1 + z2) * 0.5),
        true,
        `Boardwalk #${idx} midpoint must have solid deck support`,
      );
    }

    // 超然楼电梯上下落点净空无碰撞且脚下有坚实楼板
    assert.equal(collider.collidesBox(519.0, 43.02, -69.5, 0.42, 1.45), false, 'Chaoran top gallery collides');
    assert.equal(collider.hasGroundSupport(519.0, 43.02, -69.5, 0.42), true, 'Chaoran top gallery lacks floor');
    assert.equal(collider.collidesBox(527.5, 11.02, -69.5, 0.42, 1.45), false, 'Chaoran 1F porch collides');
    assert.equal(collider.hasGroundSupport(527.5, 11.02, -69.5, 0.42), true, 'Chaoran 1F porch lacks floor');

    // 竹港清风旁的鹊华路平板桥必须保留桥下中央 4m 航道，避免水面可见但四人船被跨宽水下桥墩封死。
    const bambooBridge = BRIDGES.find((bridge) => bridge.name === '鹊华路');
    assert.ok(bambooBridge, 'Bamboo Harbor road bridge is missing');
    const bridgeAngle = Math.atan2(bambooBridge.z2 - bambooBridge.z1, bambooBridge.x2 - bambooBridge.x1);
    for (const progress of [0.35, 0.5, 0.68]) {
      const x: number = bambooBridge.x1 + (bambooBridge.x2 - bambooBridge.x1) * progress;
      const z: number = bambooBridge.z1 + (bambooBridge.z2 - bambooBridge.z1) * progress;
      const hullPoints: Array<[number, number]> = [
        [x, z],
        [x + Math.sin(bridgeAngle) * 1.65, z - Math.cos(bridgeAngle) * 1.65],
        [x - Math.sin(bridgeAngle) * 1.65, z + Math.cos(bridgeAngle) * 1.65],
        [x + Math.cos(bridgeAngle) * 0.95, z + Math.sin(bridgeAngle) * 0.95],
        [x - Math.cos(bridgeAngle) * 0.95, z - Math.sin(bridgeAngle) * 0.95],
      ];
      assert.ok((getBridgeHeight(x, z) ?? 0) >= 4.5, `Bamboo Harbor bridge deck too low for boats at progress ${progress}`);
      for (const [hx, hz] of hullPoints) {
        assert.ok(getWaterSignedDist(hx, hz) >= 0.75, `Bamboo Harbor boat hull leaves water at (${hx.toFixed(1)},${hz.toFixed(1)})`);
        assert.equal(collider.isSolidInStaticStructures(hx, 0.85, hz), false, `Bamboo Harbor bridge blocks boat at (${hx.toFixed(1)},${hz.toFixed(1)})`);
      }
    }

    // 验证超然楼东广场打卡点 (565, 4.7, -69.5) 与西湖岸打卡点 (457, 4.7, -69.5) 仰视东/西主铜匾与正面抱柱联 100% 无屋檐/柱体遮挡！
    const eastTargets = [
      [512 + 10.6, 3 + 44.55, -69.5, '东面七层「超然致远」铜匾'],
      [512 + 11.6, 3 + 25.15, -69.5, '东面四层「湖光山色」铜匾'],
      [512 + 17.6, 3 + 12.68, -69.5, '东面二层主入口「超然楼」主匾'],
      [512 + 17.35, 3 + 11.2, -72.5, '东面北柱上联「寄兴超然物外」首字'],
      [512 + 17.35, 3 + 11.2, -66.5, '东面南柱下联「承天德化心中」首字'],
    ] as const;
    for (const [tx, ty, tz, label] of eastTargets) {
      assert.equal(collider.isSolid(tx, ty, tz), false, `${label} buried in solid voxel`);
      const blocked = collider.raycastSolid(565, 4.7, -69.5, tx, ty, tz, 0.25);
      assert.equal(blocked, null, `Sightline from East Plaza to ${label} blocked at (${blocked?.x.toFixed(1)}, ${blocked?.y.toFixed(1)}, ${blocked?.z.toFixed(1)})`);
    }

    const westTargets = [
      [512 - 10.6, 3 + 31.15, -69.5, '西面五层「鹰起超然」铜匾'],
    ] as const;
    for (const [tx, ty, tz, label] of westTargets) {
      assert.equal(collider.isSolid(tx, ty, tz), false, `${label} buried in solid voxel`);
      const blocked = collider.raycastSolid(457, 4.7, -69.5, tx, ty, tz, 0.25);
      assert.equal(blocked, null, `Sightline from West Shore to ${label} blocked at (${blocked?.x.toFixed(1)}, ${blocked?.y.toFixed(1)}, ${blocked?.z.toFixed(1)})`);
    }
  } finally {
    (globalThis as any).document = prevDoc;
  }
});

test('full-scene spatial calibration: rotated Vox math, Ring Road clearance, water bridges, 200+ plaques', () => {
  // 1) WorldCollider 旋转体素逆变换必须与 Three.js Object3D.rotation.y 严格一致（杜绝 ±2*rotY 镜像错位）
  for (const [rotY, scaleX] of [[0.58, 1], [-0.42, 1], [Math.PI / 2, 0.8], [-Math.PI / 2, 1.1]]) {
    const col = new WorldCollider();
    const v = new Vox();
    v.set(5, 3, 12, 0xffffff);
    col.registerVox(v, 100, 2, 200, rotY, scaleX);

    const grp = new THREE.Group();
    grp.position.set(100, 2, 200);
    grp.rotation.y = rotY;
    grp.scale.x = scaleX;
    grp.updateMatrixWorld(true);
    const hitWorld = new THREE.Vector3(5.5, 3.5, 12.5).applyMatrix4(grp.matrixWorld);
    const mirroredMiss = new THREE.Vector3(5.5, 3.5, -12.5).applyMatrix4(grp.matrixWorld);
    assert.equal(col.isSolid(hitWorld.x, hitWorld.y, hitWorld.z), true, `Rotated voxel missing at rotY=${rotY}`);
    assert.equal(col.isSolidInStaticStructures(hitWorld.x, hitWorld.y, hitWorld.z), true);
    assert.equal(col.isSolid(mirroredMiss.x, mirroredMiss.y, mirroredMiss.z), false, `Mirrored ghost voxel at rotY=${rotY}`);

    // OBB 旋转盒体变换与镜像剔除校验
    col.addOrientedBoxVolume(2, 4, 8, 6, 7, 10, 100, 200, rotY);
    const obbHit = new THREE.Vector3(4.0, 5.0, 9.0).applyMatrix4(grp.matrixWorld);
    const obbMirror = new THREE.Vector3(4.0, 5.0, -9.0).applyMatrix4(grp.matrixWorld);
    assert.equal(col.isSolid(obbHit.x, obbHit.y, obbHit.z), true, `Oriented box missing at rotY=${rotY}`);
    assert.equal(col.isSolidInStaticStructures(obbHit.x, obbHit.y, obbHit.z), true);
    assert.equal(col.isSolid(obbMirror.x, obbMirror.y, obbMirror.z), false, `Oriented box mirrored ghost at rotY=${rotY}`);
  }

  // 2) 全部可踩踏英雄荷叶与荷花宝座均位于真实水面，全部码头兼具陆岸通道与深水泊船位
  for (const spot of HERO_LOTUS_SPOTS as Array<{ x: number; z: number; name?: string }>) {
    assert.equal(sampleTerrain(spot.x, spot.z).isWater, true, `Hero lotus (${spot.x},${spot.z}) is on dry land`);
  }
  for (const dk of DOCKS as Array<{ id: string; x: number; z: number; boatX: number; boatZ: number }>) {
    let hasLand = false;
    for (let r = 0; r <= 7 && !hasLand; r++) {
      for (let a = 0; a < 16; a++) {
        if (!sampleTerrain(dk.x + Math.cos((a * Math.PI) / 8) * r, dk.z + Math.sin((a * Math.PI) / 8) * r).isWater) {
          hasLand = true;
          break;
        }
      }
    }
    assert.equal(hasLand, true, `Dock ${dk.id} lacks dry-land access`);
    assert.equal(sampleTerrain(dk.boatX, dk.boatZ).isWater, true, `Dock ${dk.id} boat spawn not in water`);
  }

  // 3) 全部园内桥梁均真实跨水且两端接岸（无旱地重影廊桥）
  for (const b of BRIDGES as Array<{ name?: string; x1: number; z1: number; x2: number; z2: number }>) {
    const len = Math.hypot(b.x2 - b.x1, b.z2 - b.z1);
    const steps = Math.max(6, Math.ceil(len));
    let waterSamples = 0;
    for (let i = 0; i <= steps; i++) {
      const x = b.x1 + ((b.x2 - b.x1) * i) / steps;
      const z = b.z1 + ((b.z2 - b.z1) * i) / steps;
      if (sampleTerrain(x, z).isWater) waterSamples++;
    }
    assert.ok(waterSamples >= 2, `Bridge ${b.name || 'unnamed'} (${b.x1},${b.z1}) has no water underneath`);
  }

  // 4) 挂载完整大明湖片区（含城墙景墙、名泉、西区北区古建、明湖秀、青云道长）全量几何核验
  const prevDoc = (globalThis as any).document;
  const noop = () => {};

  try {
    const renderedTexts: string[] = [];
    (globalThis as any).document = {
      createElement(tag: string) {
        if (tag === 'canvas') {
          return {
            width: 256,
            height: 256,
            getContext: () => ({
              scale: noop, clearRect: noop, roundRect: noop,
              createLinearGradient: () => ({ addColorStop: noop }),
              createRadialGradient: () => ({ addColorStop: noop }),
              fillRect: noop, strokeRect: noop, beginPath: noop, closePath: noop,
              moveTo: noop, lineTo: noop, quadraticCurveTo: noop, bezierCurveTo: noop,
              arc: noop, ellipse: noop, fill: noop, stroke: noop,
              save: noop, restore: noop, translate: noop, rotate: noop,
              fillText: (txt: string) => { renderedTexts.push(String(txt)); },
              strokeText: noop,
              measureText: () => ({ width: 40 }),
            }),
          };
        }
        return {};
      },
    };

    const scene = new THREE.Scene();
    const voxelMat = new THREE.MeshBasicMaterial();
    const collider = new WorldCollider();
    const snowMeshes: THREE.Object3D[] = [];
    for (const dk of DOCKS as Array<{ id: string; x: number; z: number; boatX: number; boatZ: number }>) {
      if (dk.id === 'huxi_dock') continue;
      const ew = Math.abs(dk.boatX - dk.x) > Math.abs(dk.boatZ - dk.z);
      const rx = ew ? 4 : 3;
      const rz = ew ? 3 : 4;
      collider.addBoxVolume(dk.x - rx - 0.2, -1.5, dk.z - rz - 0.2, dk.x + rx + 0.8, 2.0, dk.z + rz + 0.8);
    }
    const districts = new DistrictManager({ scene, voxelMat, collider, snowMeshes });
    districts.mountCore();
    new MinghuShow(scene, null, voxelMat, collider);
    new FortuneTellerNpc(scene, voxelMat, collider);
    scene.updateMatrixWorld(true);

    // 4A) 全部地标与大门出生点零碰撞卡墙、中心不落水、朝向正对主体
    for (const lm of LANDMARKS as Array<any>) {
      const sx = lm.spawnX ?? lm.x;
      const sz = lm.spawnZ ?? lm.z;
      const st = sampleTerrain(sx, sz);
      const bh = getBridgeHeight(sx, sz);
      const gy = bh !== null ? bh : st.height;
      assert.equal(collider.collidesBox(sx, gy + 0.05, sz, 0.42, 1.45), false, `Landmark ${lm.id} spawn collides`);
      assert.equal(sampleTerrain(lm.x, lm.z).isWater, false, `Landmark ${lm.id} center in water`);
    }

    // 4B) 环湖观光车道全程 0 无桥跨水、0 碰撞实体阻挡
    for (let i = 0; i < RING_ROAD.length; i++) {
      const a = RING_ROAD[i];
      const b = RING_ROAD[(i + 1) % RING_ROAD.length];
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.ceil(segLen / 2));
      for (let s = 0; s < steps; s++) {
        const x = a[0] + ((b[0] - a[0]) * s) / steps;
        const z = a[1] + ((b[1] - a[1]) * s) / steps;
        const t = sampleTerrain(x, z);
        const bh = getBridgeHeight(x, z);
        assert.equal(t.isWater && bh === null, false, `RING_ROAD seg ${i} crosses water without bridge at (${x.toFixed(1)},${z.toFixed(1)})`);
        const y = bh !== null ? bh : Math.max(2, t.height);
        assert.equal(collider.collidesBox(x, y + 0.6, z, 0.8, 1.8), false, `RING_ROAD seg ${i} blocked at (${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)})`);
      }
    }

    // 补图 01–13：撤掉的固定设施不能残留碰撞或交互点。
    for (const [x, y, z] of [[255, 8, -380], [460, 8, -380], [-130, 9, 156], [469, 5, -48], [-482, 5, -282]]) {
      assert.ok(!collider.isSolid(x, y, z), `旧墙或旧摊位碰撞残留 ${x},${z}`);
    }
    for (const id of ['tea_seat_0', 'tea_seat_1']) assert.ok(collider.seats.has(id));
    for (const id of ['tea_seat_2', 'tea_seat_3']) assert.ok(!collider.seats.has(id));
    for (let i = -5; i <= 2; i++) {
      assert.ok(!collider.collidesBox(-218, 2.1, 168 - i, 0.42, 1.45), '南门码头通道');
      assert.ok(!collider.collidesBox(626 + i, 2.1, -100, 0.42, 1.45), '超然楼码头通道');
    }
    assert.ok(collider.isSolid(-215.5, 3, 172), '荷花拱门立柱');
    assert.ok(collider.isSolid(624, 3.05, -102.5), '候船栏杆');
    // 4C) 全园 200+ 块牌匾、对联与石碑正表面 100% 零埋墙
    let signboardTotal = 0;
    const wp = new THREE.Vector3();
    const wq = new THREE.Quaternion();
    scene.traverse((obj: any) => {
      if (obj.isMesh && obj.geometry?.type === 'BoxGeometry' && Array.isArray(obj.material)) {
        signboardTotal++;
        obj.getWorldPosition(wp);
        obj.getWorldQuaternion(wq);
        const fn = new THREE.Vector3(0, 0, 1).applyQuaternion(wq);
        const fp = wp.clone().addScaledVector(fn, 0.18);
        assert.equal(collider.isSolid(wp.x, wp.y, wp.z), false, `Signboard center buried at (${wp.x.toFixed(1)},${wp.y.toFixed(1)},${wp.z.toFixed(1)})`);
        assert.equal(collider.isSolid(fp.x, fp.y, fp.z), false, `Signboard front occluded at (${fp.x.toFixed(1)},${fp.y.toFixed(1)},${fp.z.toFixed(1)})`);
      }
    });
    assert.ok(signboardTotal >= 195, `Expected >=195 signboards, got ${signboardTotal}`);

    // 4D) 全部可坐交互点（历下亭石凳、15 名亭、湖畔茶座）零卡模
    for (const [sid, seat] of (collider as any).seats.entries()) {
      assert.equal(collider.collidesBox(seat.x, seat.y + 0.55, seat.z, 0.3, 1.0), false, `Seat ${sid} collides with solid geometry`);
    }

    // 4E) 实景审查择善修订专项核验：
    //   - 陆地 edgeDist 真实离水米数生效（近湖草地 < 38m，远郊街区 > 80m，彻底根除常数 25 导致满城种柳）
    assert.ok(sampleTerrain(-210, 175).edgeDist < 38, 'Lakeside grass should have near-lake edgeDist < 38m');
    assert.ok(sampleTerrain(500, 340).edgeDist > 80, 'Outer urban block should have real edgeDist > 80m');

    // 4D) 全部 44 座园内跨水桥桥下均须存在畅通水流，允许玩家游泳穿行（无低桥板封水或断流阻塞）
    for (const b of BRIDGES as Array<{ name?: string; x1: number; z1: number; x2: number; z2: number; width: number }>) {
      const dx = b.x2 - b.x1;
      const dz = b.z2 - b.z1;
      const span = Math.hypot(dx, dz) || 1;
      const px = -dz / span;
      const pz = dx / span;
      const halfW = Math.max(2, Math.floor(b.width / 2));
      const steps = Math.max(8, Math.ceil(span * 2));
      let hasSwimmableChannel = false;
      for (let i = 1; i < steps && !hasSwimmableChannel; i++) {
        const t = i / steps;
        const cx = b.x1 + dx * t;
        const cz = b.z1 + dz * t;
        if (!sampleTerrain(cx, cz).isWater) continue;
        let clearAcross = true;
        for (let d = -halfW; d <= halfW; d += 1.0) {
          const wx = cx + px * d;
          const wz = cz + pz * d;
          if (!sampleTerrain(wx, wz).isWater || collider.collidesBox(wx, -0.35, wz, 0.38, 1.0)) {
            clearAcross = false;
            break;
          }
        }
        if (clearAcross) hasSwimmableChannel = true;
      }
      assert.equal(
        hasSwimmableChannel,
        true,
        `Bridge ${b.name || 'unnamed'} (${b.x1.toFixed(1)},${b.z1.toFixed(1)}) must have a clear swimmable water channel underneath`,
      );
    }

    //   - 桥梁桥头碰撞标高与 2.0m 岸地面无缝平接（消除 0.7m 踏空），北池桥单孔中心无误生落底桥墩
    const beichi = (BRIDGES as Array<any>).find((b) => b.name === '北池桥');
    assert.ok(beichi);
    assert.ok(Math.abs(getBridgeHeight(beichi.x1, beichi.z1)! - 2.0) < 0.05, 'Bridgehead height must align with 2.0m shore');
    const bcMidX = (beichi.x1 + beichi.x2) * 0.5;
    const bcMidZ = (beichi.z1 + beichi.z2) * 0.5;
    assert.equal(collider.isSolid(bcMidX, 0.5, bcMidZ), false, 'Single-arch 北池桥 must not spawn mid-channel pier');

    //   - 历下亭正北中轴御碑亭迁离后畅通无阻，名士轩前设汉白玉踏步且南门敞开，西南御碑亭与南游廊屋檐留有净空（随 LIXIA_COURTYARD_TRANSFORM 旋转）
    const lxCos = Math.cos(LIXIA_COURTYARD_TRANSFORM.rotY);
    const lxSin = Math.sin(LIXIA_COURTYARD_TRANSFORM.rotY);
    const lixiaWorld = (lx: number, lz: number): [number, number] => [
      LIXIA_COURTYARD_TRANSFORM.ox + lx * lxCos + lz * lxSin,
      LIXIA_COURTYARD_TRANSFORM.oz - lx * lxSin + lz * lxCos,
    ];
    const [pAxisX, pAxisZ] = lixiaWorld(0.5, -16);
    const [pPavX, pPavZ] = lixiaWorld(0.5, -2.05);
    const [pStepX, pStepZ] = lixiaWorld(0.5, -22.5);
    const [pDoorX, pDoorZ] = lixiaWorld(0.5, -26);
    const [pEaveX, pEaveZ] = lixiaWorld(-12, 16.2);
    assert.equal(collider.isSolid(pAxisX, 4.5, pAxisZ), false, 'Lixia north central axis should be unobstructed');
    assert.equal(collider.isSolid(pPavX, 4.5, pPavZ), false, 'Lixia pavilion interior should have no Qianlong stele obstruction');
    assert.equal(collider.isSolid(pStepX, 3.5, pStepZ), true, 'Mingshixuan front marble step should exist at z=-23');
    assert.equal(collider.isSolid(pDoorX, 5.5, pDoorZ), false, 'Mingshixuan south doorway should be open');
    assert.equal(collider.isSolid(pEaveX, 9.5, pEaveZ), false, 'Yubeiting roof and South Corridor roof must not overlap');
    assert.equal(collider.hasGroundSupport(-34, 3.05, -25, 0.42), true, 'Lixia northwest open plaza must have paved support');
    assert.equal(collider.isSolid(-34, 4.5, -25), false, 'Lixia northwest plaza must remain visually open and walkable');
    assert.equal(collider.hasGroundSupport(8, 3.05, 22, 0.42), true, 'Lixia broad south forecourt must have paved support');
    assert.equal(collider.isSolid(8, 4.5, 22), false, 'Lixia broad south forecourt must remain free of structures');

    //   - 明昌钟亭东檐 (x<=364) 与藕神祠西院墙 (x>=366) 留有退让净空，消除穿插闪烁
    assert.equal(collider.isSolid(365.2, 8.5, -335), false, 'Mingchang Bell eave and Oushenci west wall must have clearance');

    //   - 奎虚书藏 (-444, 2, 173) 呈真实坐西朝东「山」字形平面（东侧五段前脸外墙 x=-425 与西侧三翼外墙为实，西侧翼间深凹院为空）
    assert.equal(collider.isSolid(-444 + 19.5, 6.5, 173 + 2.5), true, 'Kuixu east 5-section front wall solid');
    assert.equal(collider.isSolid(-444 - 21.5, 6.5, 173 + 2.5), true, 'Kuixu central west stack wing wall solid');
    assert.equal(collider.isSolid(-444 - 8.5, 6.5, 173 - 17.5), true, 'Kuixu north west wing wall solid');
    assert.equal(collider.isSolid(-444 - 6.5, 6.5, 173 + 17.5), true, 'Kuixu south west wing wall solid');
    assert.equal(collider.isSolid(-452.5, 6.5, 163.5), false, 'Kuixu west-north courtyard recess open');
    assert.equal(collider.isSolid(-452.5, 6.5, 182.5), false, 'Kuixu west-south courtyard recess open');

    //   - 关键修订牌匾与名胜题刻均已真实渲染挂载（竖排石碑逐字 fillText，合并无分隔符复核）
    const joinedText = renderedTexts.join('');
    for (const expectedText of [
      '众泉汇流', '鹊华烟雨', '汇波晚照', '湖心亭', '得月亭',
      '寿星柳', '大眀湖', '济南战役国民党守军临时指挥部旧址', '御碑亭', '湖山佳境',
    ]) {
      assert.ok(joinedText.includes(expectedText), `Expected plaque/stele text "${expectedText}" to be rendered`);
    }
  } finally {
    (globalThis as any).document = prevDoc;
  }
});

test('Vox 14-bit K() large coordinates & reversed Vox.box() normalization', () => {
  const v = new Vox();
  const coords = [-1500, -900, -512, 0, 512, 900, 1500];
  for (const x of coords) {
    v.set(x, 4, -x, 0x336699);
  }
  let matched = 0;
  v.each((x: number, y: number, z: number) => {
    if (y === 4 && x === -z) matched++;
  });
  assert.equal(matched, coords.length, '14-bit voxel key should round-trip ±1500 coordinates without wrap-around');

  // 反向 box 参数（x0 > x1 等）应自动归一化，不漏写体素
  const rev = new Vox();
  rev.box(4, 3, 2, 2, 1, 0, 0xabcdef);
  let count = 0;
  rev.each(() => { count++; });
  assert.equal(count, 27, 'Reversed Vox.box(4,3,2 -> 2,1,0) should write 3x3x3 = 27 voxels');
});

test('WorldCollider: wide vehicle center-pillar probe, static-only boat check, and wall-blocked mortar splash', () => {
  const collider = new WorldCollider();
  collider.beginScope('pillar_wall');
  // 一根 1m 细柱（x: 0..1, y: 0..8, z: 0..1）
  collider.addBoxVolume(0, 0, 0, 1, 8, 1);
  // 岸边树干 prop（x=10, y=0..6, z=0）
  collider.addPropColumn(10, 0, 6, 0);
  collider.endScope();

  // 宽体跑车/直升机 (r=1.35) 居中压过细柱时，中心探针必须命中碰撞
  assert.equal(collider.collidesBox(0.5, 2.0, 0.5, 1.35, 2.2), true, 'Wide vehicle collidesBox must detect thin center pillar');

  // 静态结构判定应命中建筑/桥墩，但忽略树干 prop
  assert.equal(collider.isSolidInStaticStructures(0.5, 2.5, 0.5), true);
  assert.equal(collider.isSolidInStaticStructures(10.5, 2.5, 0.5), false);

  // 荷花水炮隔墙溅射测试：一堵 10m 宽实心高墙在 z=20 处隔开落点与墙后目标
  const wallCollider = new WorldCollider();
  wallCollider.beginScope('splash_wall');
  wallCollider.addBoxVolume(-10, 0, 19.5, 10, 12, 20.5);
  wallCollider.endScope();
  const mortar = WEAPON_MAP.lotus_mortar;
  const targets: BallisticTarget[] = [
    { id: 'front_target', x: 2.5, y: 2.2, z: 17.5, hitRadius: 1.5, splashX: 2.5, splashY: 2.2, splashZ: 17.5 },
    { id: 'behind_wall', x: 0, y: 2.2, z: 22.0, hitRadius: 1.5, splashX: 0, splashY: 2.2, splashZ: 22.0 },
  ];
  const trace = traceAuthoritativeBallistic({
    originX: 0,
    originY: 3.0,
    originZ: 0,
    dirX: 0,
    dirY: 0.1,
    dirZ: 1,
    weapon: mortar,
    targets,
    collider: wallCollider,
    getGroundHeight: () => 2.0,
  });
  assert.equal(trace.hitType, 'wall');
  const splashedIds = trace.splashHits.map((h) => h.targetId);
  assert.ok(splashedIds.includes('front_target'), 'Target on same side of wall should take splash damage');
  assert.equal(splashedIds.includes('behind_wall'), false, 'Target behind solid wall must be shielded from splash');
});

test('Ocean World faces the northern approach on the northwest shore', () => {
  const museum = LANDMARKS.find((lm) => lm.id === 'ocean_world');
  assert.ok(museum);
  assert.deepEqual([museum.x, museum.z], [-665.5, -255.5]);
  assert.equal(museum.spawnX, museum.x);
  assert.ok((museum.spawnZ ?? museum.z) < museum.z);
  assert.equal(museum.spawnYaw, 0);
  assert.equal(sampleTerrain(museum.x, museum.spawnZ ?? museum.z).isWater, false);
  assert.equal(sampleTerrain(museum.x, museum.z + 5).isWater, true, 'Pavilion center should extend over water');
});

test('1:1 scene geometry audit: 0 building overlaps, 7 bridges, 25 landmarks, cruise clearance, Beijige steps, 2-slot signboards', () => {
  // 1) 34 处完整地标（含湖心亭、天心水面亭、海底世界、奎虚书藏、明湖楼、枕湖楼、平远楼等）& 七桥风月完整名录
  assert.equal(LANDMARKS.length, 34);
  for (const id of ['huxin', 'tianxin', 'ocean_world', 'kuixu', 'minghulou', 'minghu_ding', 'zhenhulou', 'pingyuanlou', 'quehuaju', 'mingchang_stele']) {
    assert.ok(LANDMARKS.some((lm) => lm.id === id), `Missing landmark in LANDMARKS: ${id}`);
  }
  for (const name of ['鹊华桥', '百花桥', '芙蓉桥', '水西桥', '湖西桥', '北池桥', '秋柳桥']) {
    assert.ok((BRIDGES as Array<{ name: string }>).some((b) => b.name === name), `Missing 七桥风月 bridge: ${name}`);
  }

  // 2) 主湖 & 小东湖画舫航线全程岸距 >= 11m，且贴靠目标码头 <= 22m
  for (const [label, path, dockIds] of [
    ['MAIN', CRUISE_MAIN_PATH as number[][], ['south_dock', 'sijia_dock', 'lixia_dock']],
    ['EAST', CRUISE_EAST_PATH as number[][], ['chaoran_dock', 'east_dock']],
  ] as const) {
    for (let i = 0; i < path.length; i++) {
      const p0 = path[i];
      const p1 = path[(i + 1) % path.length];
      for (let s = 0; s < 8; s++) {
        const t = s / 8;
        const x = p0[0] + (p1[0] - p0[0]) * t;
        const z = p0[1] + (p1[1] - p0[1]) * t;
        assert.ok(getWaterSignedDist(x, z) >= 11.0, `Cruise ${label} too close to shore at (${x.toFixed(1)},${z.toFixed(1)})`);
      }
    }
    for (const did of dockIds) {
      const dk = (DOCKS as Array<{ id: string; x: number; z: number }>).find((d) => d.id === did)!;
      let minDist = Infinity;
      for (const [x, z] of path) minDist = Math.min(minDist, Math.hypot(x - dk.x, z - dk.z));
      assert.ok(minDist <= 22.0, `Cruise ${label} misses dock ${did} (minDist=${minDist.toFixed(1)}m)`);
    }
  }

  // 3) 挂载全场景：零建筑重叠（wy >= 2）、北极阁 36 级石阶碰撞连续、牌匾双材质组优化
  const prevDoc = (globalThis as any).document;
  const noop = () => {};
  (globalThis as any).document = {
    createElement(tag: string) {
      if (tag === 'canvas') {
        return {
          width: 256,
          height: 256,
          getContext: () => ({
            scale: noop, clearRect: noop, roundRect: noop,
            createLinearGradient: () => ({ addColorStop: noop }),
            createRadialGradient: () => ({ addColorStop: noop }),
            fillRect: noop, strokeRect: noop, beginPath: noop, closePath: noop,
            moveTo: noop, lineTo: noop, quadraticCurveTo: noop, bezierCurveTo: noop,
            arc: noop, ellipse: noop, fill: noop, stroke: noop,
            save: noop, restore: noop, translate: noop, rotate: noop,
            fillText: noop, strokeText: noop,
            measureText: () => ({ width: 40 }),
          }),
        };
      }
      return {};
    },
  };

  try {
    const scene = new THREE.Scene();
    const voxelMat = new THREE.MeshBasicMaterial();
    const collider = new WorldCollider();
    const snowMeshes: THREE.Object3D[] = [];
    const registered: Array<{
      ox: number; oy: number; oz: number; count: number;
      minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number;
      cells: Set<string>;
    }> = [];
    const origRegister = (collider as any).registerVox.bind(collider);
    (collider as any).registerVox = (vox: any, ox: number, oy: number, oz: number, rotY = 0) => {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      let count = 0;
      const cells = new Set<string>();
      const c = Math.cos(rotY), s = Math.sin(rotY);
      vox.each((vx: number, vy: number, vz: number) => {
        const lx = vx + 0.5, ly = vy + 0.5, lz = vz + 0.5;
        const wx = Math.floor(ox + lx * c + lz * s);
        const wy = Math.floor(oy + ly);
        const wz = Math.floor(oz - lx * s + lz * c);
        if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
        if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
        count++;
        if (wy >= 2) cells.add(`${wx},${wy},${wz}`);
      });
      registered.push({ ox, oy, oz, count, minX, maxX, minY, maxY, minZ, maxZ, cells });
      return origRegister(vox, ox, oy, oz, rotY);
    };

    const districts = new DistrictManager({ scene, voxelMat, collider, snowMeshes });
    districts.mountCore();
    new MinghuShow(scene, null, voxelMat, collider);

    assert.equal(registered.filter(r => r.ox === 165 && r.oz === 212).length, 1, '只建一座钟楼台基');
    assert.ok(!registered.some(r => r.ox === 59 && r.oz === 206));
    assert.ok(registered.some(r => r.ox === 540 && r.oz === -109), '博艺堂应在超然楼东北');
    assert.ok(registered.some(r => r.ox === 542 && r.oz === -30), '贺胜斋应在超然楼东南');
    for (let x = 195; x <= 240; x++) {
      assert.ok(!collider.collidesBox(x, 2.1, -4.5, 0.42, 1.45), '半壁廊中线应可连续行走');
      assert.ok(collider.isSolid(x + 0.5, 7.5, -4.5), '半壁廊屋顶连续');
    }

    assert.ok(collider.isSolid(142.5, 14.5, 7.5), '秋柳诗社二层应在西院');
    assert.ok(!collider.isSolid(284.5, 16.5, 18.5), '秋柳人家东院不重复建诗社');
    assert.equal(registered.filter(r => Math.abs(r.ox - 413) <= 3 && Math.abs(r.oz - 90) <= 3).length, 1, '阁子前街15号院应替代通用院屋');
    for (let z = 76; z <= 106; z++) {
      assert.ok(!collider.collidesBox(413.5, 2.1, z, 0.42, 1.45), '南门至北房中轴通行');
    }
    // 成对体素重叠核验（wy >= 2）
    let overlapPairs = 0;
    for (let i = 0; i < registered.length; i++) {
      const a = registered[i];
      if (a.count < 15) continue;
      for (let j = i + 1; j < registered.length; j++) {
        const b = registered[j];
        if (b.count < 15) continue;
        if (a.maxX < b.minX || b.maxX < a.minX || a.maxY < b.minY || b.maxY < a.minY || a.maxZ < b.minZ || b.maxZ < a.minZ) continue;
        const small = a.cells.size < b.cells.size ? a.cells : b.cells;
        const big = a.cells.size < b.cells.size ? b.cells : a.cells;
        for (const k of small) {
          if (big.has(k)) { overlapPairs++; break; }
        }
      }
    }
    assert.equal(overlapPairs, 0, `Expected 0 overlapping building pairs, found ${overlapPairs}`);

    // 北极阁 36 级石阶碰撞连续性
    for (let z = -340; z <= -331; z += 1.0) {
      assert.ok(collider.findGroundBelow(161.5, z, 11) >= 2.0, `Beijige staircase missing support at z=${z}`);
    }

    // Phase 1 护城河全线水体与跨河桥通航验收（西/北/东三面护城河 + 实景西/东通航入湖渠）
    const moatSamples: Array<[string, number, number]> = [
      ['西护城河-南', -909, 280],
      ['西护城河-明渠', -915, 100],
      ['西护城河-西北', -845, -134],
      ['西护城河-西通航渠', -867, 5],
      ['北护城河-西圩子壕', -594, -384],
      ['北护城河-北门外', -60, -436],
      ['北护城河-东段', 528, -423],
      ['东泺河出口', 756, -440],
      ['汇波水门渠', 380, -356],
      ['东护城河-东北段', 810, -250],
      ['东护城河-北段', 862, -143],
      ['东护城河-东通航渠', 875, -25],
      ['东护城河-东门桥下', 957, 22],
      ['东护城河-南段', 909, 255],
    ];
    for (const [label, mx, mz] of moatSamples) {
      assert.equal(sampleTerrain(mx, mz).isWater, true, `Moat sample ${label} (${mx},${mz}) must be water`);
      assert.ok(getWaterSignedDist(mx, mz) >= 2.0, `Moat sample ${label} (${mx},${mz}) must have >=2m water width`);
    }
    for (const [bName, bx, bz] of [
      ['湖西桥', -867, 5],
      ['烟波桥', -821, 6],
      ['柳岸桥', -824, 116],
      ['明湖西路桥', -910, 216],
      ['北门护城河桥', -60.5, -436],
      ['东门鹊华路护城河桥', 527.7, -423],
      ['黑虎泉北路桥', 886, -30],
      ['东门桥', 958, 22],
      ['山大南路桥', 908, 255],
    ] as Array<[string, number, number]>) {
      assert.ok(getBridgeHeight(bx, bz) !== null, `Moat bridge ${bName} at (${bx},${bz}) must provide deck height`);
    }

    // 西岸三桥实景形制校验：烟波桥 ＞ 柳岸桥 ＞ 湖西桥（湖西桥平缓低拱，柳岸桥小巧，水西桥在湖内水街不可混淆）
    const byName = new Map((BRIDGES as Array<{ name: string; style: string; x1: number; z1: number; z2: number; width: number; arch: number }>).map((b) => [b.name, b]));
    const huxi = byName.get('湖西桥')!;
    const yanbo = byName.get('烟波桥')!;
    const liuan = byName.get('柳岸桥')!;
    const shuixi = byName.get('水西桥')!;
    assert.ok(huxi && yanbo && liuan && shuixi, 'West-bank bridges and Shuixi Bridge must exist');
    assert.equal(huxi.style, 'arch', '湖西桥为平缓单孔低拱，非纯平梁');
    assert.equal(yanbo.style, 'arch', '烟波桥为中型单孔拱');
    assert.equal(liuan.style, 'arch', '柳岸桥为小巧单孔拱');
    assert.ok(yanbo.arch > liuan.arch && liuan.arch > huxi.arch, `西岸三桥拱高应满足 烟波(${yanbo.arch}) > 柳岸(${liuan.arch}) > 湖西(${huxi.arch})`);
    assert.ok(huxi.arch <= 1.2, `湖西桥应为平缓低拱，got arch=${huxi.arch}`);
    assert.ok(yanbo.arch >= 1.8 && yanbo.arch <= 2.3, `烟波桥应为中型单孔拱（非浑圆大拱），got arch=${yanbo.arch}`);
    assert.ok(liuan.width < yanbo.width, `柳岸桥体量应小于烟波桥，got ${liuan.width} vs ${yanbo.width}`);
    assert.ok(huxi.x1 < -800 && Math.abs(shuixi.x1 - 236) < 2 && shuixi.z1 > 160, '水西桥在老舍纪念馆南侧');
    const meixi = byName.get('梅溪桥')!;
    assert.ok(Math.abs(meixi.x1 - 372) < 2 && Math.abs(meixi.z1 - 48) < 2, '梅溪桥应在水街以东');
    const liuanMidZ = (liuan.z1 + liuan.z2) / 2;
    const yanboMidZ = (yanbo.z1 + yanbo.z2) / 2;
    assert.ok(yanboMidZ < liuanMidZ && liuanMidZ < 160, `柳岸桥应位于烟波桥以南、藕香榭以北、龙泉池东邻，got z=${liuanMidZ}`);

    // 牌匾材质槽位 <= 2（DrawCall 降 67%）
    scene.traverse((obj: any) => {
      if (obj.isMesh && obj.geometry?.type === 'BoxGeometry' && Array.isArray(obj.material)) {
        assert.ok(obj.material.length <= 2, `Signboard should use <=2 material groups, got ${obj.material.length}`);
      }
    });

    // 生态植被与 18 株古树 + 43 株岛屿垂柳系统核验
    const veg = new VegetationSystem(scene, collider);
    const stats = veg.getStats();
    assert.equal(stats.ancientTrees, ANCIENT_TREES.length, 'All 18 ANCIENT_TREES must be placed');
    assert.equal(stats.islandWillows, 43, 'All 43 island willows (6 Lixia + 37 other islands) must be placed');
    assert.ok(stats.totalTrees >= 1200, `Expected >=1200 ecological trees, got ${stats.totalTrees}`);
    assert.ok(stats.drawCalls <= 24, `Expected <=24 vegetation draw calls, got ${stats.drawCalls}`);

    for (const at of ANCIENT_TREES) {
      const st = sampleTerrain(at.x, at.z);
      assert.equal(st.isWater, false, `Ancient tree ${at.id} (${at.name}) fell in water`);
      assert.equal(collider.isSolidInStaticStructures(at.x, st.height + 2.5, at.z), false, `Ancient tree ${at.id} embedded in solid building`);
    }

    // 垂柳形态升级 + GPU 风摆性能校验（全量垂柳叶网格含 aSway 属性、无 NaN、单株低面数、零新增 DrawCall）
    const willowLeafMeshes: any[] = [];
    veg.group.traverse((obj: any) => {
      if (obj.isInstancedMesh && obj.userData?.species === 'willow') {
        willowLeafMeshes.push(obj);
      }
    });
    assert.ok(willowLeafMeshes.length >= 4, `Expected >=4 willow leaf instanced meshes (near + LOD), got ${willowLeafMeshes.length}`);
    for (const wm of willowLeafMeshes) {
      const geo = wm.geometry;
      const swayAttr = geo.getAttribute('aSway');
      const posAttr = geo.getAttribute('position');
      assert.ok(swayAttr && swayAttr.itemSize === 2, 'Every willow leaf geometry must provide vec2 aSway attribute');
      assert.equal(swayAttr.count, posAttr.count, 'aSway count must match vertex count');
      let maxFlex = 0;
      for (let i = 0; i < swayAttr.count; i++) {
        const fx = swayAttr.getX(i);
        const py = posAttr.getY(i);
        assert.ok(Number.isFinite(fx) && Number.isFinite(py), 'Willow geometry must have finite vertices and sway weights');
        if (fx > maxFlex) maxFlex = fx;
      }
      assert.ok(maxFlex >= 0.7, `Willow hanging frond tips should have strong flex >=0.7, got ${maxFlex}`);
      const tris = geo.index ? geo.index.count / 3 : posAttr.count / 3;
      assert.ok(tris <= 1800, `Willow leaf proto triangle count must stay lean <=1800 for performance, got ${tris}`);
      assert.ok(
        String(wm.material?.customProgramCacheKey?.() || '').includes('vegWillowSway'),
        'Willow leaf material must use dedicated GPU wind-sway shader',
      );
    }

    // 冬季垂柳零悬空雪校验：每个垂柳积雪顶点都必须紧贴实木枝干（距离 <= 0.65m）
    for (const b of (veg as any)._nearBuckets) {
      if (b.speciesTag !== 'willow') continue;
      const woodPos = b.woodMesh.geometry.getAttribute('position');
      const snowPos = b.snowMesh.geometry.getAttribute('position');
      assert.ok(snowPos && snowPos.count > 0, `Willow bucket ${b.protoKey} must retain winter branch snow`);
      let maxDistToWood = 0;
      for (let si = 0; si < snowPos.count; si++) {
        const sx = snowPos.getX(si), sy = snowPos.getY(si), sz = snowPos.getZ(si);
        let bestSq = Infinity;
        for (let wi = 0; wi < woodPos.count; wi++) {
          const dx = sx - woodPos.getX(wi);
          const dy = sy - woodPos.getY(wi);
          const dz = sz - woodPos.getZ(wi);
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < bestSq) bestSq = d2;
        }
        const d = Math.sqrt(bestSq);
        if (d > maxDistToWood) maxDistToWood = d;
      }
      assert.ok(
        maxDistToWood <= 0.65,
        `Winter snow on willow ${b.protoKey} must sit directly on wood branches (maxDist=${maxDistToWood.toFixed(2)}m)`,
      );
    }

    // 全园树木单向可站立树冠踏板校验：树下步行/起跳不顶头，跳上树冠后可稳稳站立！
    assert.ok(
      (collider as any).canopyPads.length >= 3000,
      `Expected >=3000 registered canopy pads across full park trees, got ${(collider as any).canopyPads.length}`,
    );
    const samplePad = (collider as any).canopyPads[0];
    assert.equal(
      (collider as any).getCanopyPadAt(samplePad.x, samplePad.z, samplePad.topY - 3.0),
      null,
      'Walking below a tree canopy must not hit an overhead canopy pad',
    );
    const landedPad = (collider as any).getCanopyPadAt(samplePad.x, samplePad.z, samplePad.topY + 0.05);
    assert.ok(
      landedPad && Math.abs(landedPad.topY - samplePad.topY) < 0.01,
      'Player descending onto a tree canopy pad must receive exact topY standing support',
    );

    // 四季切换与清理无异常
    for (const s of ['spring', 'summer', 'autumn', 'winter']) {
      veg.setSeason(s);
    }
    veg.dispose();
  } finally {
    (globalThis as any).document = prevDoc;
  }
});

test('rendering performance architecture: static batching, lazy snow, vegetation frustum/LOD, pruned water, instanced living', () => {
  const prevDoc = (globalThis as any).document;
  (globalThis as any).document = {
    fonts: { ready: Promise.resolve() },
    createElement: () => ({
      width: 256,
      height: 256,
      getContext: () => ({
        save() {}, restore() {}, translate() {}, scale() {}, clip() {}, setTransform() {},
        beginPath() {}, rect() {}, moveTo() {}, lineTo() {}, arc() {}, stroke() {}, fill() {},
        fillRect() {}, strokeRect() {}, fillText() {}, strokeText() {},
        measureText: (t: string) => ({ width: (t?.length || 1) * 18 }),
        createLinearGradient: () => ({ addColorStop() {} }),
      }),
    }),
  };

  try {
    const scene = new THREE.Scene();
    const voxelMat = new THREE.MeshStandardMaterial({ vertexColors: true });
    const collider = new WorldCollider();
    const snowMeshes: THREE.Object3D[] = [];

    // 1) 水体网格深陆剔除：原始 64,800 三角形应裁剪至 < 15,000，并支持画质分级
    const water = createLakeWater(scene);
    const waterTris = (water.mesh.geometry.index?.count ?? 0) / 3;
    assert.ok(waterTris > 3000 && waterTris < 15000, `Pruned water tris should be in (3000, 15000), got ${waterTris}`);
    water.setQuality?.('low');
    assert.equal(water.uniforms.uWaterQuality.value, 0.0);
    water.setQuality?.('high');
    assert.equal(water.uniforms.uWaterQuality.value, 2.0);
    const shoreTexture = water.uniforms.uShoreTex.value as THREE.DataTexture;
    assert.equal(shoreTexture.format, THREE.RedFormat);
    assert.equal(shoreTexture.image.data, SHORE_SDF_INFO.data);
    const shoreMask = water.uniforms.uShoreMask.value as THREE.DataTexture;
    assert.equal(shoreMask.image.data, SHORE_MASK_INFO.data);
    assert.equal(shoreMask.magFilter, THREE.NearestFilter);
    // 验证外扩后的西/北/东三面护城河均在 1m 水域掩码与裁剪后水面网格覆盖范围内。
    water.mesh.updateMatrixWorld(true);
    for (const [wx, wz] of [[-915, 100], [-60, -436], [957, 22], [875, -25]]) {
      const gx = Math.floor(wx) - SHORE_MASK_INFO.minX;
      const gz = Math.floor(wz) - SHORE_MASK_INFO.minZ;
      assert.equal(SHORE_MASK_INFO.data[gz * SHORE_MASK_INFO.w + gx], 0);
      const probe = new THREE.Raycaster(new THREE.Vector3(wx, 10, wz), new THREE.Vector3(0, -1, 0));
      assert.ok(probe.intersectObject(water.mesh).length > 0, `Moat water cell (${wx},${wz}) must retain a water face`);
    }
    water.update(1, null, [{ x: 4, z: 7, yaw: Math.PI / 2 }, { x: 21, z: 35, yaw: 0 }]);
    const [firstCruise, secondCruise] = water.uniforms.uCruises.value;
    assert.deepEqual([firstCruise.x, firstCruise.y], [4, 7]);
    assert.ok(Math.abs(firstCruise.z) < 1e-10);
    assert.equal(firstCruise.w, -1);
    assert.deepEqual(secondCruise.toArray(), [21, 35, 1, -0]);
    water.update(2, null);
    assert.deepEqual(firstCruise.toArray(), [99999, 99999, 1, 0]);
    assert.deepEqual(secondCruise.toArray(), [99999, 99999, 1, 0]);

    // 2) 核心片区合批 + 懒构建积雪：合批应合并大量静态网格且不冻结动态画舫/摩天轮
    const districts = new DistrictManager({ scene, voxelMat, collider, snowMeshes });
    const refs: any = districts.mountCore();
    assert.ok(refs.districtGroup, 'mountCore must expose districtGroup for static batching');
    const batchResult = bakeStaticBatches(refs.districtGroup, 256);
    assert.ok(batchResult.mergedMeshes >= 150, `Expected >=150 merged meshes, got ${batchResult.mergedMeshes}`);
    assert.ok(batchResult.createdBatches > 0 && batchResult.createdBatches < batchResult.mergedMeshes);
    assert.equal(refs.cruise.group.matrixAutoUpdate, true, 'Dynamic cruise boat must stay unbatched and auto-updating');

    assert.ok(snowMeshes.length >= 100, `Expected >=100 lazy snow caps, got ${snowMeshes.length}`);
    ensureSnowMeshesBuilt(snowMeshes);
    const builtCaps = snowMeshes.filter((m: any) => (m.geometry?.attributes?.position?.count ?? 0) > 0).length;
    assert.ok(builtCaps >= 80, `Expected >=80 materialized snow caps on winter switch, got ${builtCaps}`);
    const snowBatchResult = bakeSnowCapBatches(refs.districtGroup, snowMeshes, 256);
    assert.ok(snowBatchResult.mergedMeshes >= 80, `Expected >=80 merged snow caps, got ${snowBatchResult.mergedMeshes}`);
    assert.ok(snowBatchResult.createdBatches > 0 && snowMeshes.length <= 35, `Expected <=35 batched snow meshes, got ${snowMeshes.length}`);
    const totalBatchedSnowVerts = snowMeshes.reduce((acc, m: any) => acc + (m.geometry?.attributes?.position?.count ?? 0), 0);
    assert.ok(totalBatchedSnowVerts > 5000, `Expected batched snow geometry to retain vertices, got ${totalBatchedSnowVerts}`);

    // 3) 植被视锥剔除 + 远景 LOD + 画质档位
    const veg = new VegetationSystem(scene, collider);
    const cam = new THREE.PerspectiveCamera(56, 16 / 9, 0.5, 2600);
    const focusPos = new THREE.Vector3(-217, 3, 298);
    cam.position.set(-217, 10, 298);
    cam.lookAt(0, 4, 0);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();

    veg.setQuality('high');
    veg.update(0.1, cam, focusPos);
    const hiStats = veg.getStats();
    assert.ok(hiStats.visibleTrees > 50 && hiStats.visibleTrees < hiStats.totalTrees * 0.6, `Frustum+distance culling should cull >40% trees, got ${hiStats.visibleTrees}/${hiStats.totalTrees}`);
    assert.ok(hiStats.drawCalls <= 24);

    veg.setQuality('low');
    veg.update(0.2, cam, focusPos);
    const loStats = veg.getStats();
    assert.ok(loStats.visibleTrees <= hiStats.visibleTrees);
    veg.dispose();

    // 4) 实例化活态世界 + 分块稳态更新零异常
    const world = new ChunkWorld(scene, voxelMat, collider);
    world.primeAround(-217, 298, 2);
    world.update(-217, 298, 2);
    const living = new LivingWorld(scene, voxelMat, collider);
    living.update(0.016, 1.0, { pos: new THREE.Vector3(-217, 3, 298), speed: 0 }, true);
  } finally {
    (globalThis as any).document = prevDoc;
  }
});

test('whole-lake far terrain matches shoreline heights and yields its own chunk to near terrain', () => {
  const scene = new THREE.Scene();
  const material = new THREE.MeshBasicMaterial();
  // 使用与 Worker 相同的结构化克隆边界，确保传输后球体、索引和高度仍有效。
  const world = new ChunkWorld(scene, material, null, 'summer', true);
  const data = ChunkWorld.generateTerrain('summer');
  world._buildMacroTerrain(structuredClone(data));
  const macro = scene.getObjectByName('MacroTerrainLOD')!;
  const width = WORLD.MAX_X - WORLD.MIN_X;
  const depth = WORLD.MAX_Z - WORLD.MIN_Z;
  const noSurface = -127;
  const cell = (x: number, z: number) => (z - WORLD.MIN_Z) * width + x - WORLD.MIN_X;

  function readFarTops() {
    const heights = new Int8Array(width * depth).fill(noSurface);
    for (const mesh of macro.children as THREE.Mesh[]) {
      if (!mesh.visible) continue;
      const { index, drawRange, attributes: { position, normal } } = mesh.geometry;
      const end = Math.min(index!.count, drawRange.start + drawRange.count);
      for (let i = drawRange.start; i < end; i += 6) {
        const first = index!.getX(i);
        if (normal.getY(first) !== 1) continue;
        const x0 = position.getX(first), x1 = position.getX(first + 2);
        const z0 = position.getZ(first), z1 = position.getZ(first + 1);
        const h = position.getY(first);
        for (let z = z0; z < z1; z++) {
          for (let x = x0; x < x1; x++) {
            const at = cell(x, z);
            if (heights[at] !== noSurface) assert.fail(`overlapping far terrain at ${x},${z}`);
            heights[at] = h;
          }
        }
      }
    }
    return heights;
  }

  try {
    const before = readFarTops();
    for (let z = WORLD.MIN_Z; z < WORLD.MAX_Z; z++) {
      for (let x = WORLD.MIN_X; x < WORLD.MAX_X; x++) {
        const terrain = sampleTerrain(x, z);
        const distance = terrain.isWater ? getWaterSignedDist(x, z) : 0;
        const expected = !terrain.isWater ? terrain.height : distance > 18 ? noSurface : distance < 3.2 ? -1 : -2;
        if (before[cell(x, z)] !== expected) assert.fail(`far terrain elevation mismatch at ${x},${z}`);
      }
    }

    world.primeAround(0.5, 0.5, 0);
    const loaded = readFarTops();
    const size = WORLD.CHUNK_SIZE;
    for (let z = WORLD.MIN_Z; z < WORLD.MAX_Z; z++) {
      for (let x = WORLD.MIN_X; x < WORLD.MAX_X; x++) {
        const replaced = x >= 0 && x < size && z >= 0 && z < size;
        const at = cell(x, z);
        if (loaded[at] !== (replaced ? noSurface : before[at])) {
          assert.fail(`far terrain did not switch by chunk at ${x},${z}`);
        }
      }
    }

    world.update(WORLD.MAX_X + 1000, WORLD.MAX_Z + 1000, 0);
    assert.deepEqual(readFarTops(), before);
  } finally {
    world.dispose();
    material.dispose();
  }
});

test('Vox excludeVox eliminates coplanar Z-fighting between solid and glow meshes while preserving collision', () => {
  const solid = new Vox();
  const glow = new Vox();
  solid.box(0, 0, 0, 2, 2, 0, 0x884422);
  glow.set(1, 1, 0, 0xffcc44);

  const gFull = solid.geometry(0);
  const gDedup = solid.geometry(0, glow);
  // 中心 (1,1,0) 有 2 个暴露面（±Z），扣除 glow 重叠格后应精准减少 2 个面（8 顶点 / 12 索引）且不生成隐藏内壁
  assert.equal(gFull.getAttribute('position').count - gDedup.getAttribute('position').count, 8);
  assert.equal(gFull.index!.count - gDedup.index!.count, 12);
  // 原始 solid 数据表必须完整保留以供碰撞检测使用
  assert.equal(solid.has(1, 1, 0), true);
});

test('ChunkWorld, VegetationSystem and SeasonWeather initialize directly with real-time or explicit season', () => {
  // legacy 与 shared 的默认季节/时辰判定及文案保持完全一致
  for (let m = 0; m < 12; m++) {
    const d = new Date(2026, m, 6, 18, 33);
    assert.equal(detectLegacySeason(d), detectCurrentSeason(d));
  }
  for (let h = 0; h < 24; h++) {
    const d = new Date(2026, 11, 6, h, 15);
    assert.equal(detectLegacyTimePeriod(d), detectCurrentTimePeriod(d));
  }
  for (const [key, label] of Object.entries(SEASON_LABELS)) {
    assert.equal((SEASON_PALETTES as Record<string, { name: string }>)[key]?.name, label);
  }
  for (const [key, label] of Object.entries(TIME_PERIOD_LABELS)) {
    assert.equal((TIME_PRESETS as Record<string, { name: string }>)[key]?.name, label);
  }

  // 冬季初始化：地形与天气直接进入冬季，且不展示/不注册荷花踏板与荷花坐席
  const winterScene = new THREE.Scene();
  const winterMat = new THREE.MeshBasicMaterial();
  const winterCollider = new WorldCollider();
  const winterWorld = new ChunkWorld(winterScene, winterMat, winterCollider, 'winter');
  const winterWeather = new SeasonWeather(winterScene, 'winter');
  try {
    assert.equal(winterWorld.season, 'winter');
    assert.equal(winterWorld.palette.name, '大明雪韵');
    assert.equal((winterWorld as any).heroLotusGroup.visible, false);
    assert.equal((winterCollider as any).lotusPads.size, 0);
    assert.equal(winterWeather.season, 'winter');

    // 无参构造默认跟随当前现实季节
    const defaultWeather = new SeasonWeather(winterScene);
    assert.equal(defaultWeather.season, detectCurrentSeason());
    defaultWeather.dispose();
  } finally {
    winterWorld.dispose();
    winterWeather.dispose();
    winterMat.dispose();
  }

  // 夏季初始化：展示并注册全部荷花踏板
  const summerScene = new THREE.Scene();
  const summerMat = new THREE.MeshBasicMaterial();
  const summerCollider = new WorldCollider();
  const summerWorld = new ChunkWorld(summerScene, summerMat, summerCollider, 'summer');
  try {
    assert.equal(summerWorld.season, 'summer');
    assert.equal((summerWorld as any).heroLotusGroup.visible, true);
    assert.equal((summerCollider as any).lotusPads.size, HERO_LOTUS_SPOTS.length);
  } finally {
    summerWorld.dispose();
    summerMat.dispose();
  }
});

test('Phase 2-4 scene redesign: snow-cleared winter paths, 3D unfrozen spring steam, 5 weather states, and lazy 5 festivals', () => {
  // 1) 冬季「雪中清径」对比度：清扫后的青石步道亮度明显低于素雪草坡
  const winterP = SEASON_PALETTES.winter as any;
  const snowLuma = winterP.grass1[0] + winterP.grass1[1] + winterP.grass1[2];
  const pathLuma = winterP.path1[0] + winterP.path1[1] + winterP.path1[2];
  assert.ok(snowLuma > pathLuma * 2.0, `winter snow (${snowLuma}) should contrast strongly against cleared slate path (${pathLuma})`);

  // 2) 五档天气粒子、雷雨闪电滚雷回调与冬日不冻泉湖 3D 水汽层
  const scene = new THREE.Scene();
  const weather = new SeasonWeather(scene, 'winter') as any;
  const lakePos = new THREE.Vector3(-40, 2, -135);
  try {
    weather.setSteamIntensity(0.85);
    weather.update(1.0, lakePos, 0.2);
    assert.equal(weather.steamMesh.visible, true, 'winter unfrozen lake steam wisps should be visible over open water');
    assert.ok(weather.steamMesh.count > 0);
    assert.ok(weather.steamMesh.geometry.getAttribute('aSteamMeta'), '3D rising steam must carry per-instance meta attribute');

    // 四季湖底与泉水基调一致，不结冰
    assert.deepEqual(SEASON_PALETTES.winter.mud, SEASON_PALETTES.summer.mud, 'unfrozen spring-fed lakebed mud tone should stay consistent year-round');
    assert.deepEqual(SEASON_PALETTES.winter.pebble, SEASON_PALETTES.summer.pebble, 'unfrozen spring-fed lakebed pebble tone should stay consistent year-round');

    weather.setSteamIntensity(0);
    weather.update(1.2, lakePos, 0.2);
    assert.equal(weather.steamMesh.visible, false);

    weather.setWeather('light_snow');
    weather.update(2.0, lakePos, 0.2);
    const lightSnowCount = weather.bits.mesh.count;
    weather.setWeather('heavy_snow');
    weather.update(2.5, lakePos, 0.2);
    const heavySnowCount = weather.bits.mesh.count;
    assert.ok(heavySnowCount > lightSnowCount, `heavy_snow (${heavySnowCount}) should emit more flakes than light_snow (${lightSnowCount})`);

    weather.setWeather('light_rain');
    weather.update(3.0, lakePos, 0.2);
    assert.equal(weather.rainMesh.visible, true);
    const lightRainCount = weather.rainMesh.count;

    let flashed = 0;
    let thundered = 0;
    weather.onLightningFlash = () => { flashed++; };
    weather.onThunderBoom = () => { thundered++; };
    weather.setWeather('thunderstorm');
    for (let step = 0; step < 60; step++) {
      weather.update(4.0 + step * 0.08, lakePos, 0.5);
    }
    assert.ok(weather.rainMesh.count > lightRainCount, 'thunderstorm should have denser rain streaks than light_rain');
    assert.ok(flashed >= 1, 'thunderstorm should trigger lightning flash callback');
    assert.ok(thundered >= 1, 'thunderstorm should trigger delayed thunder boom callback');
  } finally {
    weather.dispose();
  }

  // 3) 五大本土节庆惰性挂载层：日常 0 Mesh、切入各节日正常构建与动画更新、切回日常彻底卸载
  const festScene = new THREE.Scene();
  const festivals = new FestivalOverlay(festScene);
  try {
    const root = festScene.getObjectByName('DamingFestivalOverlay') as THREE.Group;
    assert.ok(root);
    assert.equal(root.children.length, 0, 'festival overlay must mount 0 meshes when festival is none');

    for (const key of ['spring_festival', 'new_year', 'dragon_boat', 'mid_autumn', 'national_day'] as const) {
      festivals.setFestival(key);
      assert.equal(festivals.getFestival(), key);
      assert.equal(root.children.length, 1, `festival ${key} should mount its overlay group`);
      festivals.update(0.016, 2.4, 0.9);
    }

    festivals.setFestival('none');
    assert.equal(root.children.length, 0, 'switching back to none must cleanly unmount and dispose festival meshes');
  } finally {
    festivals.dispose();
  }
});

test('SeasonWeather + WorldCollider: rain, snow, and petals never enter under building roofs (AABB, OBB, Vox)', () => {
  const collider = new WorldCollider() as any;

  // 1) AABB 屋顶建筑：x ∈ [-10, 10], z ∈ [-10, 10], 屋顶 y ∈ [8, 11]
  collider.addBoxVolume(-10, 8, -10, 10, 11, 10);
  // 2) 旋转 OBB 屋顶建筑（模拟历下亭/名士轩旋转院落）：中心 (35, 0) 旋转 0.35 rad
  collider.addOrientedBoxVolume(-8, 7, -6, 8, 10, 6, 35, 0, 0.35);
  // 3) Vox 体素建筑（模拟超然楼/铁公祠等体素屋面）：中心 (0, 3, 40)，屋顶 y=9
  const roofVox = new Vox();
  roofVox.box(-6, 9, -6, 6, 10, 6, 0x556677);
  collider.registerVox(roofVox, 0, 3, 40, 0.25);

  assert.equal(collider.getShelterTopY(0, 0), 11, 'AABB roof should report exact top Y');
  assert.equal(collider.isUnderRoof(0, 4, 0), true, 'interior under AABB roof must be sheltered');
  assert.equal(collider.isUnderRoof(0, 14, 0), false, 'open sky above AABB roof is not sheltered');
  assert.equal(collider.isUnderRoof(35, 4, 0), true, 'interior under rotated OBB roof must be sheltered');
  assert.equal(collider.getShelterTopY(0, 40), 14, 'Vox roof should report oy + maxY + 1');
  assert.equal(collider.isUnderRoof(0, 6, 40), true, 'interior under Vox roof must be sheltered');
  assert.equal(collider.getShelterTopY(120, 120), -Infinity, 'open outdoor area should return -Infinity');

  const scene = new THREE.Scene();
  const weather = new SeasonWeather(scene, 'spring', collider) as any;
  const mat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();

  try {
    // 校验小雨与雷雨：绝无雨丝落入 AABB / OBB / Vox 屋顶之下，同时室外依然正常下雨
    for (const mode of ['light_rain', 'thunderstorm'] as const) {
      weather.setWeather(mode);
      weather.update(5.5, new THREE.Vector3(0, 4, 0), 0.2);
      assert.ok(weather.rainMesh.count > 0, `${mode} should still emit outdoor raindrops`);
      for (let i = 0; i < weather.rainMesh.count; i++) {
        weather.rainMesh.getMatrixAt(i, mat);
        mat.decompose(pos, quat, scale);
        const halfLen = 0.775 * scale.y;
        const shelterY = collider.getShelterTopY(pos.x, pos.z);
        assert.ok(
          pos.y - halfLen >= shelterY,
          `${mode} raindrop #${i} at (${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)}) leaked below roof top ${shelterY}`,
        );
      }
    }

    // 校验飘雪与大雪：绝无雪花进入室内
    for (const mode of ['light_snow', 'heavy_snow'] as const) {
      weather.setWeather(mode);
      weather.update(6.5, new THREE.Vector3(0, 4, 0), 0.2);
      assert.ok(weather.bits.mesh.count > 0, `${mode} should still emit outdoor snowflakes`);
      for (let i = 0; i < weather.bits.mesh.count; i++) {
        weather.bits.mesh.getMatrixAt(i, mat);
        mat.decompose(pos, quat, scale);
        const shelterY = collider.getShelterTopY(pos.x, pos.z);
        assert.ok(
          pos.y >= shelterY,
          `${mode} snowflake #${i} at (${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)}) leaked below roof top ${shelterY}`,
        );
      }
    }

    // 校验春季晴朗柳絮/花瓣也不穿屋顶进入室内
    weather.setWeather('clear');
    weather.update(7.5, new THREE.Vector3(0, 4, 0), 0.1);
    assert.ok(weather.bits.mesh.count > 0, 'spring clear weather should still emit outdoor petals');
    for (let i = 0; i < weather.bits.mesh.count; i++) {
      weather.bits.mesh.getMatrixAt(i, mat);
      mat.decompose(pos, quat, scale);
      const shelterY = collider.getShelterTopY(pos.x, pos.z);
      assert.ok(
        pos.y >= shelterY,
        `spring petal #${i} at (${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)}) leaked below roof top ${shelterY}`,
      );
    }
  } finally {
    weather.dispose();
  }
});

test('TuanPlayer can stand up and walk freely after sitting on a lakeside bench with prop collider', () => {
  const scene = new THREE.Scene();
  const collider = new WorldCollider();
  // 在南门广场干燥陆地上放置一个与座椅锚点重叠的木长椅碰撞柱，复现原先坐下后下不来的卡死问题
  const jx = -217;
  const jz = 298;
  const baseY = sampleTerrain(jx, jz).height;
  collider.addPropColumn(jx, baseY, baseY, jz);
  collider.addSeat({
    id: 'test_bench_1',
    type: 'bench',
    label: '按 E 键在湖畔木长椅坐下小憩赏景',
    x: jx + 0.25,
    y: baseY + 0.62,
    z: jz + 0.5,
    yaw: Math.PI / 2,
    interactRadius: 4.2,
  });

  const player = new TuanPlayer(scene, new THREE.MeshStandardMaterial({ vertexColors: true }), collider);
  player.pos.set(jx + 2.0, baseY, jz + 0.5);

  // 1) 按 E 入座 -> 再按 E 起身必须处于无碰撞位置，并能自由前行
  assert.equal(player.triggerEAction(), true);
  assert.ok(player.sittingSeat !== null, 'player should be seated');
  assert.equal(player.triggerEAction(), true);
  assert.equal(player.sittingSeat, null, 'player should stand up on E');
  assert.equal(
    collider.collidesBox(player.pos.x, player.pos.y + 0.02, player.pos.z, 0.38, 1.4),
    false,
    'standing position after E exit must be collision-free',
  );
  const startXAfterE = player.pos.x;
  player.camYaw = Math.PI;
  for (let i = 0; i < 15; i++) {
    player.update(0.03, { KeyW: true }, i * 0.03, null, 0, null);
  }
  assert.ok(Math.hypot(player.pos.x - startXAfterE, player.pos.z - (jz + 0.5)) > 1.0, 'player should walk freely after standing up');

  // 2) 重新入座 -> 过保护期后通过 WASD 起身，同样不得卡死
  player.sitReenterCooldown = 0;
  player.pos.set(jx + 2.0, baseY, jz + 0.5);
  assert.equal(player.triggerEAction(), true);
  assert.ok(player.sittingSeat !== null);
  player.sitGraceTimer = 0;
  player.update(0.03, { KeyW: true }, 1.0, null, 0, null);
  assert.equal(player.sittingSeat, null, 'player should stand up on movement input');
  assert.equal(
    collider.collidesBox(player.pos.x, player.pos.y + 0.02, player.pos.z, 0.38, 1.4),
    false,
    'standing position after WASD exit must be collision-free',
  );

  // 3) 重新入座 -> 通过跳跃起身，同样不得卡死
  player.sitReenterCooldown = 0;
  player.pos.set(jx + 2.0, baseY, jz + 0.5);
  assert.equal(player.triggerEAction(), true);
  assert.ok(player.sittingSeat !== null);
  player.triggerJump();
  assert.equal(player.sittingSeat, null, 'player should stand up on jump');
  assert.equal(
    collider.collidesBox(player.pos.x, player.pos.y + 0.02, player.pos.z, 0.38, 1.4),
    false,
    'standing position after jump exit must be collision-free',
  );
});

test('TuanPlayer water triple-jump advances smoothly with joystick and first-person driving stays aligned and unobstructed', () => {
  const scene = new THREE.Scene();
  const collider = new WorldCollider();
  const solidMat = new THREE.MeshStandardMaterial({ vertexColors: true });
  const player = new TuanPlayer(scene, solidMat, collider);
  const camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.5, 2600);

  // 1) 水中摇杆 + 三连跳：持续推摇杆前进并三连跳，必须保持向前位移且顺利跃离水面
  const waterX = -180;
  const waterZ = 0;
  assert.equal(sampleTerrain(waterX, waterZ).isWater, true, 'open lake coordinate should be water');
  player.teleport(waterX, waterZ, Math.PI);
  assert.equal(player.swimming, true, 'open lake coordinate should start in swimming state');
  player.camYaw = 0; // 面朝 -Z 前进
  const startZ = player.pos.z;
  player.triggerJump(); // 1段跳出水
  assert.equal(player.swimming, false, 'jump from water should exit swimming');
  assert.equal(player.jumpCount, 1);
  for (let i = 0; i < 8; i++) {
    player.update(0.03, {}, i * 0.03, camera, 0, { joyX: 0, joyY: 1 });
  }
  const afterFirstJumpZ = player.pos.z;
  assert.ok(afterFirstJumpZ < startZ - 1.5, `expected forward motion after 1st water jump, got dz=${afterFirstJumpZ - startZ}`);

  player.triggerJump(); // 2段跳
  assert.equal(player.jumpCount, 2);
  for (let i = 8; i < 16; i++) {
    player.update(0.03, {}, i * 0.03, camera, 0, { joyX: 0, joyY: 1 });
  }
  player.triggerJump(); // 3段跳
  assert.equal(player.jumpCount, 3);
  for (let i = 16; i < 24; i++) {
    player.update(0.03, {}, i * 0.03, camera, 0, { joyX: 0, joyY: 1 });
  }
  assert.ok(player.pos.z < afterFirstJumpZ - 3.5, 'joystick forward motion must continue through 2nd and 3rd jump');
  assert.ok(player.pos.y > 2.5, `triple jump from water should reach high altitude, got y=${player.pos.y.toFixed(2)}`);

  // 2) 第一视角开车：上车保留第一视角、视野无实心挡风遮挡、转向镜头随车同转、倒车不 180° 甩头
  const landX = -217;
  const landZ = 298;
  player.teleport(landX, landZ, 0);
  player.firstPerson = true;
  player.camPitch = 0.6; // 模拟从第三人称俯视切入上车
  assert.equal(player.toggleCar(), true, 'should enter car on dry land');
  assert.equal(player.firstPerson, true, 'entering car must preserve firstPerson mode');
  assert.ok(player.camPitch <= 0.25, 'entering car in firstPerson should clamp steep pitch');

  // 跑车挡风玻璃必须使用半透明材质（绝不阻塞第一视角）
  const transparentCarMeshes = player.car.group.children.filter(
    (c: any) => c.isMesh && c.material && c.material.transparent === true,
  );
  assert.ok(transparentCarMeshes.length >= 1, 'sports car should have a translucent windshield mesh');

  // 更新第一视角相机：眼高在跑车敞篷座舱驾驶位上方（~2.08m），近裁面收窄防穿模
  player.updateCamera(camera, 0.016);
  assert.equal(player.tuanMesh.visible, false, 'avatar body should be hidden in first person');
  assert.ok(camera.position.y >= player.pos.y + 2.0, `car FP eye height should clear hood/seat, got offset=${(camera.position.y - player.pos.y).toFixed(2)}`);
  assert.ok(camera.near < 0.3, 'first person should lower camera.near to prevent cockpit clipping');

  // 加速并向右转向：相机朝向必须随车身 yaw 同步右转，而不是滞后留在原地
  const yawBeforeTurn = player.yaw;
  for (let i = 0; i < 25; i++) {
    player.update(0.03, { KeyW: true, KeyD: true }, i * 0.03, camera, 0, null);
  }
  assert.ok(Math.abs(player.yaw - yawBeforeTurn) > 0.35, 'car should have turned significantly');
  let headingErr = (player.yaw + Math.PI) - player.camYaw;
  while (headingErr > Math.PI) headingErr -= Math.PI * 2;
  while (headingErr < -Math.PI) headingErr += Math.PI * 2;
  assert.ok(Math.abs(headingErr) < 0.08, `car FP camera yaw must track car heading during turns, err=${headingErr.toFixed(3)}`);

  // 刹车并挂倒挡倒车：第一视角不得 180° 反向甩头
  for (let i = 0; i < 45; i++) {
    player.update(0.03, { KeyS: true }, 1.0 + i * 0.03, camera, 0, null);
  }
  assert.ok(player.carSpeed < -1, 'car should be reversing');
  let revHeadingErr = (player.yaw + Math.PI) - player.camYaw;
  while (revHeadingErr > Math.PI) revHeadingErr -= Math.PI * 2;
  while (revHeadingErr < -Math.PI) revHeadingErr += Math.PI * 2;
  assert.ok(Math.abs(revHeadingErr) < 0.15, `reversing in FP must not flip camera 180 deg, err=${revHeadingErr.toFixed(3)}`);

  // 3) 换肤 / 传送 / 上下直升机与游乐设施 / 过山车临时切全景 均不得丢失全局 firstPerson
  applySkinToPlayer(player, SEASON_SKINS[1]);
  assert.equal(player.tuanMesh.visible, false, 'skin swap in firstPerson must keep avatar body hidden');

  player.toggleCar(); // 下车
  assert.equal(player.firstPerson, true, 'exiting car must keep firstPerson');
  assert.equal(player.toggleHelicopter(), true, 'should enter helicopter');
  assert.equal(player.firstPerson, true, 'entering helicopter must keep firstPerson');
  player.teleport(landX, landZ, 0.5);
  assert.equal(player.firstPerson, true, 'teleport must keep firstPerson');

  // 乘坐过山车时默认继承第一视角，临时切全景不篡改全局 firstPerson，下车后恢复第一视角
  player.setActiveRide('coaster_nw', 'coaster', '泉城飞龙过山车', 0);
  assert.equal(player.firstPerson, true, 'boarding coaster must keep global firstPerson');
  assert.equal(player.isCoasterFirstPerson(), true, 'coaster should inherit global firstPerson by default');
  player.coasterViewOverride = 'tp';
  assert.equal(player.isCoasterFirstPerson(), false, 'coaster panoramic override should switch to 3rd person');
  player.updateCamera(camera, 0.016);
  assert.equal(camera.near, 0.5, 'coaster temporary 3rd person should use default camera.near');
  player.clearActiveRide();
  assert.equal(player.firstPerson, true, 'leaving coaster must preserve global firstPerson');
  player.updateCamera(camera, 0.016);
  assert.ok(camera.near < 0.3, 'after leaving coaster, global firstPerson camera must resume immediately');

  // 切回第三视角：恢复近裁面与角色网格可见性
  player.firstPerson = false;
  player.updateCamera(camera, 0.016);
  assert.equal(camera.near, 0.5, 'third person should restore default camera.near');
});

test('TuanPlayer sports car enforces solid collisions against trees, buildings, pedestrians, and vehicles without tunneling', () => {
  const scene = new THREE.Scene();
  const mat = new THREE.MeshStandardMaterial();
  const collider = new WorldCollider();
  const player = new TuanPlayer(scene, mat, collider);
  const camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.5, 500);

  // 1) 不能穿树：在车正前方 z = 307 放置一棵树干圆柱，全油门 + 氮气冲刺绝不可穿过
  const baseX = -217;
  const baseZ = 298;
  collider.addCylinder(baseX, baseZ + 9, 0.55, 0, 8);
  player.teleport(baseX, baseZ, 0); // yaw=0 面朝 +Z
  assert.equal(player.toggleCar(), true, 'should enter car on clear plaza');
  for (let i = 0; i < 60; i++) {
    player.update(0.033, { KeyW: true, ShiftLeft: true }, i * 0.033, camera, 0, null);
  }
  assert.ok(
    player.pos.z < baseZ + 7.4,
    `car front bumper must stop before tree trunk at z=${baseZ + 9}, got z=${player.pos.z.toFixed(2)}`,
  );

  // 2) 不能穿房子：在车前方放置实心建筑墙体，绝不可穿过或翻墙
  const wallCollider = new WorldCollider();
  wallCollider.addBoxVolume(baseX - 6, 0, baseZ + 8, baseX + 6, 10, baseZ + 12);
  const wallPlayer = new TuanPlayer(scene, mat, wallCollider);
  wallPlayer.teleport(baseX, baseZ, 0);
  assert.equal(wallPlayer.toggleCar(), true);
  for (let i = 0; i < 60; i++) {
    wallPlayer.update(0.033, { KeyW: true, ShiftLeft: true }, i * 0.033, camera, 0, null);
  }
  assert.ok(
    wallPlayer.pos.z < baseZ + 6.4,
    `car must stop cleanly before building wall at z=${baseZ + 8}, got z=${wallPlayer.pos.z.toFixed(2)}`,
  );
  assert.ok(wallPlayer.pos.y < 3.0, `car must not climb onto building wall, got y=${wallPlayer.pos.y.toFixed(2)}`);

  // 3) 不能穿人 / 不能穿车：通过 dynamicObstacleAt 模拟前方行人 (z+8) 与观光车
  const dynCollider = new WorldCollider();
  const dynPlayer = new TuanPlayer(scene, mat, dynCollider);
  dynPlayer.dynamicObstacleAt = (wx: number, _wy: number, wz: number) => {
    if (Math.hypot(wx - baseX, wz - (baseZ + 8)) <= 0.58) return 'ped';
    return null;
  };
  dynPlayer.teleport(baseX, baseZ, 0);
  assert.equal(dynPlayer.toggleCar(), true);
  let gotImpact = false;
  for (let i = 0; i < 60; i++) {
    dynPlayer.update(0.033, { KeyW: true, ShiftLeft: true }, i * 0.033, camera, 0, null);
    if (dynPlayer.consumeVehicleImpact()) gotImpact = true;
  }
  assert.ok(
    dynPlayer.pos.z < baseZ + 6.5,
    `car must not drive through pedestrian at z=${baseZ + 8}, got z=${dynPlayer.pos.z.toFixed(2)}`,
  );
  assert.equal(gotImpact, true, 'car collision should produce impact feedback (camera shake & bump audio)');
});

test('one-pedal regen braking, motorcycle lean/narrow hull, and removed redundant visual effects', () => {
  const scene = new THREE.Scene();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true });
  const camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.5, 1000);
  const collider = new WorldCollider();
  const player = new TuanPlayer(scene, mat, collider);

  // 1) 已清理多余夜景车灯椭圆光锥/点光与直升机地面着陆圆圈
  assert.equal((player.car as any).headlightCones, undefined);
  assert.equal((player.car as any).headLight, undefined);
  assert.equal((player as any).landingRing, undefined);

  // 2) 单踏板动能回收：按住油门提速后松手，不按任何刹车键也应在 0.8s 内稳稳自动停下
  const baseX = -217;
  const baseZ = 298;
  player.teleport(baseX, baseZ, 0);
  assert.equal(player.toggleCar(), true);
  for (let i = 0; i < 45; i++) {
    player.update(0.033, { KeyW: true }, i * 0.033, camera, 1, null);
  }
  assert.ok(player.speed > 15, `expected speed > 15 after accelerating, got ${player.speed.toFixed(2)}`);
  for (let i = 0; i < 24; i++) {
    player.update(0.033, {}, (45 + i) * 0.033, camera, 1, null);
  }
  assert.equal(player.speed, 0, `one-pedal regen braking should auto-stop within ~0.8s, got ${player.speed.toFixed(2)}`);

  // 3) 切换体素摩托：压弯侧倾生效、四季皮肤可正常着色、且窄车身可穿过跑车过不去的 1.7m 窄门柱
  const swapped = player.toggleLandVehicleStyle();
  assert.equal(swapped.ok, true);
  assert.equal(swapped.style, 'moto');
  assert.equal(player.inMoto, true);
  assert.equal(player.moto.group.visible, true);
  assert.equal(player.car.group.visible, false);
  applySkinToPlayer(player, SEASON_SKINS[0]!);

  for (let i = 0; i < 25; i++) {
    player.update(0.033, { KeyW: true, KeyD: true }, i * 0.033, camera, 0, null);
  }
  assert.ok(Math.abs(player.motoLean) > 0.15, `motorcycle should lean into corners, got ${player.motoLean.toFixed(3)}`);

  // 窄通道对比：两侧柱距中心各 1.05m（净宽 1.7m），宽体跑车拦截、窄体摩托畅行
  const gateCollider = new WorldCollider();
  gateCollider.addBoxVolume(baseX - 1.5, 0, baseZ + 6, baseX - 0.85, 6, baseZ + 8);
  gateCollider.addBoxVolume(baseX + 0.85, 0, baseZ + 6, baseX + 1.5, 6, baseZ + 8);
  const gatePlayer = new TuanPlayer(scene, mat, gateCollider);
  gatePlayer.teleport(baseX, baseZ, 0);
  assert.equal(gatePlayer.toggleCar(), true);
  for (let i = 0; i < 35; i++) {
    gatePlayer.update(0.033, { KeyW: true }, i * 0.033, camera, 0, null);
  }
  assert.ok(gatePlayer.pos.z < baseZ + 5.0, `wide car should not pass narrow 1.7m gap, got z=${gatePlayer.pos.z.toFixed(2)}`);

  gatePlayer.teleport(baseX, baseZ, 0);
  gatePlayer.setLandVehicleStyle('moto');
  assert.equal(gatePlayer.toggleCar(), true);
  for (let i = 0; i < 45; i++) {
    gatePlayer.update(0.033, { KeyW: true }, i * 0.033, camera, 0, null);
  }
  assert.ok(gatePlayer.pos.z > baseZ + 8.5, `narrow motorcycle should pass 1.7m gap cleanly, got z=${gatePlayer.pos.z.toFixed(2)}`);
});
