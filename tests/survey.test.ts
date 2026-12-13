import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import * as THREE from 'three';
import {
  GEO_ORIGIN,
  bd09ToGcj02,
  bd09ToWgs84,
  gcj02ToWgs84,
  geoBoundsToLocalRect,
  localToWgs84,
  wgs84ToGcj02,
  wgs84ToLocal,
} from '../packages/shared/src/index.ts';
import {
  parseLandmarkManifest,
  parseSatelliteConfig,
  transformColliderBox,
} from '../packages/engine-core/src/survey/surveyManifest.ts';
import { SurveyLandmarkLoader } from '../packages/engine-core/src/survey/surveyLandmarks.ts';
import { buildSurveyLandmarkSnowCap } from '../packages/engine-core/src/survey/surveySnowCap.ts';
import {
  STARTUP_LANDMARK_PRIORITY,
  canStreamSurveyLandmark,
  sortStartupSurveyLandmarks,
  SurveyLandmarkStreaming,
} from '../packages/engine-core/src/survey/surveyStreaming.ts';
import { WorldCollider } from '../packages/engine-core/src/legacy/collider.js';
import { DistrictManager } from '../packages/engine-core/src/legacy/districts/index.js';
import { buildAllLandmarks } from '../packages/engine-core/src/legacy/landmarks.js';
import { buildLixiaPavilionIsland } from '../packages/engine-core/src/legacy/lixia_island.js';
import { sampleTerrain } from '../packages/engine-core/src/legacy/map_data.js';

test('geo: origin maps to (0, 0) and unit step aligns with North=-Z / East=+X', () => {
  const origin = wgs84ToLocal(GEO_ORIGIN.lat, GEO_ORIGIN.lng);
  assert.equal(origin.x, 0);
  assert.equal(origin.z, 0);

  const northStep = wgs84ToLocal(GEO_ORIGIN.lat + 0.001, GEO_ORIGIN.lng);
  assert.ok(Math.abs(northStep.x) < 1e-6);
  assert.ok(Math.abs(northStep.z - -111.3) < 0.5, `expected z ≈ -111.3, got ${northStep.z}`);

  const eastStep = wgs84ToLocal(GEO_ORIGIN.lat, GEO_ORIGIN.lng + 0.001);
  assert.ok(Math.abs(eastStep.z) < 1e-6);
  assert.ok(Math.abs(eastStep.x - 89.3) < 0.5, `expected x ≈ 89.3, got ${eastStep.x}`);
});

test('geo: localToWgs84(wgs84ToLocal(p)) round-trip error < 1e-9 deg', () => {
  const pts = [
    { lat: 36.67419, lng: 117.02029 },
    { lat: 36.6762, lng: 117.0265 },
    { lat: 36.6705, lng: 117.0148 },
  ];
  for (const p of pts) {
    const local = wgs84ToLocal(p.lat, p.lng);
    const back = localToWgs84(local.x, local.z);
    assert.ok(Math.abs(back.lat - p.lat) < 1e-9);
    assert.ok(Math.abs(back.lng - p.lng) < 1e-9);
  }
});

test('geo: GCJ-02 and BD-09 conversions around Jinan have expected offset and sub-0.5m inverse accuracy', () => {
  const p = { lat: GEO_ORIGIN.lat, lng: GEO_ORIGIN.lng };
  const gcj = wgs84ToGcj02(p.lat, p.lng);
  const deltaLocal = wgs84ToLocal(gcj.lat, gcj.lng);
  const offsetMeters = Math.hypot(deltaLocal.x, deltaLocal.z);
  assert.ok(offsetMeters >= 100 && offsetMeters <= 1000, `expected 100-1000m GCJ offset, got ${offsetMeters}`);

  const backWgs = gcj02ToWgs84(gcj.lat, gcj.lng);
  const errLocal = wgs84ToLocal(backWgs.lat, backWgs.lng);
  const errMeters = Math.hypot(errLocal.x, errLocal.z);
  assert.ok(errMeters < 0.5, `expected round-trip error < 0.5m, got ${errMeters}`);

  const bdTest = bd09ToGcj02(gcj.lat + 0.006, gcj.lng + 0.0065);
  assert.ok(Number.isFinite(bdTest.lat) && Number.isFinite(bdTest.lng));
  const bdWgs = bd09ToWgs84(gcj.lat + 0.006, gcj.lng + 0.0065);
  assert.ok(Math.abs(bdWgs.lat - p.lat) < 0.01 && Math.abs(bdWgs.lng - p.lng) < 0.01);
});

test('geo: geoBoundsToLocalRect maps north to minZ and produces positive dimensions', () => {
  const rect = geoBoundsToLocalRect({
    north: 36.6785,
    south: 36.668,
    east: 117.03,
    west: 117.011,
  });
  const northEdge = wgs84ToLocal(36.6785, 117.02029);
  const southEdge = wgs84ToLocal(36.668, 117.02029);
  assert.ok(Math.abs(rect.minZ - northEdge.z) < 1e-6);
  assert.ok(Math.abs(rect.maxZ - southEdge.z) < 1e-6);
  assert.ok(rect.minZ < rect.maxZ);
  assert.ok(rect.width > 0);
  assert.ok(rect.depth > 0);
});

test('surveyManifest: parseLandmarkManifest resolves coordinates and skips invalid/disabled/duplicate entries', () => {
  const { landmarks, warnings } = parseLandmarkManifest({
    landmarks: [
      {
        id: 'chaoran',
        name: '超然楼',
        model: 'models/chaoran.glb',
        lat: GEO_ORIGIN.lat + 0.001,
        lng: GEO_ORIGIN.lng + 0.001,
        y: 1.5,
        rotationYDeg: 90,
        scale: 1,
      },
      {
        id: 'missing_model',
        lat: 36.674,
        lng: 117.02,
      },
      {
        id: 'disabled_item',
        model: 'models/disabled.glb',
        x: 10,
        z: 20,
        enabled: false,
      },
      {
        id: 'chaoran',
        model: 'models/chaoran_dup.glb',
        x: 0,
        z: 0,
      },
      {
        id: 'local_only',
        model: 'models/local.glb',
        x: 120,
        z: -45,
        replaceProcedural: false,
        replaceId: '明湖居',
      },
    ],
  });

  assert.equal(landmarks.length, 2);
  assert.equal(warnings.length, 3);

  assert.equal(landmarks[0].id, 'chaoran');
  assert.ok(Math.abs(landmarks[0].x - 89.3) < 0.5);
  assert.ok(Math.abs(landmarks[0].z - -111.3) < 0.5);
  assert.equal(landmarks[0].y, 1.5);
  assert.ok(Math.abs(landmarks[0].rotationY - Math.PI / 2) < 1e-9);
  assert.equal(landmarks[0].castShadow, true);
  assert.equal(landmarks[0].receiveShadow, true);
  assert.equal(landmarks[0].replaceProcedural, true);
  assert.equal(landmarks[0].replaceId, undefined);

  assert.equal(landmarks[1].id, 'local_only');
  assert.equal(landmarks[1].x, 120);
  assert.equal(landmarks[1].z, -45);
  assert.equal(landmarks[1].y, 0);
  assert.equal(landmarks[1].scale, 1);
  assert.equal(landmarks[1].replaceProcedural, false);
  assert.equal(landmarks[1].replaceId, '明湖居');
});

test('surveyManifest: transformColliderBox applies scale, 90deg Y rotation, and translation', () => {
  const aabb = transformColliderBox(
    {
      min: [-1, 0, -3],
      max: [2, 4, 5],
    },
    {
      x: 10,
      y: 2,
      z: 20,
      rotationY: Math.PI / 2,
      scale: 2,
    },
  );
  // 局部先乘 scale=2 -> x in [-2, 4], y in [0, 8], z in [-6, 10]
  // 绕 Y 旋转 +90° (x'=z, z'=-x) -> x' in [-6, 10], z' in [-4, 2]
  // 再平移 (+10, +2, +20) -> x in [4, 20], y in [2, 10], z in [16, 22]
  assert.ok(Math.abs(aabb.minX - 4) < 1e-6);
  assert.ok(Math.abs(aabb.maxX - 20) < 1e-6);
  assert.ok(Math.abs(aabb.minY - 2) < 1e-6);
  assert.ok(Math.abs(aabb.maxY - 10) < 1e-6);
  assert.ok(Math.abs(aabb.minZ - 16) < 1e-6);
  assert.ok(Math.abs(aabb.maxZ - 22) < 1e-6);
});

test('surveyManifest: parseSatelliteConfig rejects invalid bounds and accepts valid config', () => {
  assert.equal(
    parseSatelliteConfig({
      image: 'satellite.jpg',
      north: 36.66,
      south: 36.67,
      east: 117.03,
      west: 117.01,
    }),
    null,
  );
  assert.equal(
    parseSatelliteConfig({
      image: '',
      north: 36.68,
      south: 36.66,
      east: 117.03,
      west: 117.01,
    }),
    null,
  );

  const valid = parseSatelliteConfig({
    image: 'satellite.jpg',
    north: 36.6785,
    south: 36.668,
    east: 117.03,
    west: 117.011,
    opacity: 0.55,
  });
  assert.ok(valid);
  assert.equal(valid.opacity, 0.55);
});

function withCanvasStub<T>(fn: () => T): T {
  const prevDoc = (globalThis as { document?: unknown }).document;
  const noop = () => {};
  (globalThis as { document?: unknown }).document = {
    createElement: (tag: string) => {
      if (tag === 'canvas') {
        return {
          width: 256,
          height: 256,
          getContext: () => ({
            scale: noop,
            clearRect: noop,
            roundRect: noop,
            createLinearGradient: () => ({ addColorStop: noop }),
            createRadialGradient: () => ({ addColorStop: noop }),
            fillRect: noop,
            strokeRect: noop,
            beginPath: noop,
            closePath: noop,
            moveTo: noop,
            lineTo: noop,
            quadraticCurveTo: noop,
            bezierCurveTo: noop,
            arc: noop,
            ellipse: noop,
            fill: noop,
            stroke: noop,
            save: noop,
            restore: noop,
            translate: noop,
            rotate: noop,
            fillText: noop,
            strokeText: noop,
            measureText: () => ({ width: 40 }),
          }),
        };
      }
      return {};
    },
  };
  try {
    return fn();
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }
}

test('DistrictManager: replacedLandmarkIds skips procedural landmarks while preserving island ground and sky light refs', () => {
  withCanvasStub(() => {
    const baseScene = new THREE.Scene();
    const baseMat = new THREE.MeshBasicMaterial();
    const baseCollider = new WorldCollider() as any;
    const baseSnow: THREE.Object3D[] = [];
    const baseDistricts = new DistrictManager({
      scene: baseScene,
      voxelMat: baseMat,
      collider: baseCollider,
      snowMeshes: baseSnow,
    });
    baseDistricts.mountCore();

    assert.equal(baseCollider.isSolid(512 + 16, 8, -70), true, 'Chaoran base should be solid by default');
    assert.equal(baseCollider.isSolid(-3.4, 9, 1.38), true, 'Lixia upper roof collider should be solid by default');
    assert.equal(baseCollider.isSolid(161, 6, -355), true, 'Beijige platform should be solid by default');
    assert.equal(baseCollider.seats.has('seat_lixia_pavilion'), true, 'Lixia seat should exist by default');

    const replacedScene = new THREE.Scene();
    const replacedMat = new THREE.MeshBasicMaterial();
    const replacedCollider = new WorldCollider() as any;
    const replacedSnow: THREE.Object3D[] = [];
    const replacedDistricts = new DistrictManager({
      scene: replacedScene,
      voxelMat: replacedMat,
      collider: replacedCollider,
      snowMeshes: replacedSnow,
      replacedLandmarkIds: new Set(['lixia_pavilion', 'chaoran_tower', 'beijige', 'nanfengci']),
    });
    const refs = replacedDistricts.mountCore() as any;

    assert.equal(replacedCollider.isSolid(512 + 16, 8, -70), false, 'Chaoran should be skipped when replaced');
    assert.equal(replacedCollider.isSolid(-3.4, 9, 1.38), false, 'Lixia pavilion should be skipped when replaced');
    assert.equal(replacedCollider.isSolid(161, 6, -355), false, 'Beijige should be skipped when replaced');
    assert.equal(replacedCollider.isSolid(317.5, 5.5, -324.5), false, 'Nanfengci main hall should be skipped when replaced');
    assert.equal(replacedCollider.isSolid(373.5, 5.5, -337.5), true, 'Oushenci must remain intact when only nanfengci is replaced');
    assert.equal(replacedCollider.seats.has('seat_lixia_pavilion'), false, 'Lixia seat should be skipped when replaced');
    assert.equal(
      replacedCollider.hasGroundSupport(8, 3.05, 22, 0.42),
      true,
      'Lixia island ground support must remain intact',
    );
    assert.ok(refs.chaoran?.glowMat, 'SkyAndLighting requires chaoran.glowMat stub when replaced');
    assert.ok(refs.chaoran?.light, 'SkyAndLighting requires chaoran.light stub when replaced');
    baseMat.dispose();
    replacedMat.dispose();
  });
});

test('landmarks.original.json: parsed colliders preserve walkable stairs, doorways, and solid walls', () => {
  const manifestPath = resolve(process.cwd(), 'packages/web-client/public/assets/survey/landmarks.original.json');
  const rawJson = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const { landmarks, warnings } = parseLandmarkManifest(rawJson);

  assert.equal(warnings.length, 0);
  assert.equal(landmarks.length, 33);

  withCanvasStub(() => {
    const scene = new THREE.Scene();
    const voxelMat = new THREE.MeshBasicMaterial();
    const collider = new WorldCollider() as any;
    const snowMeshes: THREE.Object3D[] = [];
    const replaced = new Set(landmarks.map((lm) => lm.id));

    const districts = new DistrictManager({
      scene,
      voxelMat,
      collider,
      snowMeshes,
      replacedLandmarkIds: replaced,
    });
    districts.mountCore();

    collider.beginScope('survey_landmarks');
    for (const lm of landmarks) {
      for (const box of lm.colliders ?? []) {
        if (lm.rotationY !== 0 && typeof collider.addOrientedBoxVolume === 'function') {
          const s = lm.scale;
          collider.addOrientedBoxVolume(
            box.min[0] * s,
            box.min[1] * s + lm.y,
            box.min[2] * s,
            box.max[0] * s,
            box.max[1] * s + lm.y,
            box.max[2] * s,
            lm.x,
            lm.z,
            lm.rotationY,
          );
        } else {
          const aabb = transformColliderBox(box, lm);
          collider.addBoxVolume(aabb.minX, aabb.minY, aabb.minZ, aabb.maxX, aabb.maxY, aabb.maxZ);
        }
      }
    }
    collider.endScope();

    // 1) 历下亭：台基可站立，亭心走廊畅通（随岛体旋转 12.6°）
    assert.equal(collider.hasGroundSupport(-2.5, 3.48, 5.3, 0.42), true, 'Lixia platform should support standing');
    assert.equal(collider.collidesBox(-3.9, 4.2, -1.1, 0.42, 1.45), false, 'Lixia pavilion interior should be walkable');

    // 2) 超然楼：东西南北四面石阶逐级与体素踏面齐平可站立（不陷地、步高 <= 1.0m 可自动上阶），1F 抱厦与 7F 观景廊可站立，主阁内部实心防穿墙
    for (let i = 0; i < 7; i++) {
      const stepTopY = 4 + i;
      // 东主石阶 (local x = 25-i -> world x = 538-i)
      const ex = 538 - i;
      assert.equal(collider.hasGroundSupport(ex, stepTopY, -69.5, 0.38), true, `Chaoran east step ${i} should support standing at y=${stepTopY}`);
      assert.equal(collider.collidesBox(ex, stepTopY, -69.5, 0.38, 1.4), false, `Chaoran east step ${i} should be clear above y=${stepTopY}`);
      // 西主石阶 (local x = -24+i -> world x = 489+i)
      const wx = 489 + i;
      assert.equal(collider.hasGroundSupport(wx, stepTopY, -69.5, 0.38), true, `Chaoran west step ${i} should support standing at y=${stepTopY}`);
      assert.equal(collider.collidesBox(wx, stepTopY, -69.5, 0.38, 1.4), false, `Chaoran west step ${i} should be clear above y=${stepTopY}`);
      // 南副石阶 (local z = 28-i -> world z = -41.5-i)
      const sz = -41.5 - i;
      assert.equal(collider.hasGroundSupport(513, stepTopY, sz, 0.38), true, `Chaoran south step ${i} should support standing at y=${stepTopY}`);
      assert.equal(collider.collidesBox(513, stepTopY, sz, 0.38, 1.4), false, `Chaoran south step ${i} should be clear above y=${stepTopY}`);
      // 北副石阶 (local z = -28+i -> world z = -97.5+i)
      const nz = -97.5 + i;
      assert.equal(collider.hasGroundSupport(513, stepTopY, nz, 0.38), true, `Chaoran north step ${i} should support standing at y=${stepTopY}`);
      assert.equal(collider.collidesBox(513, stepTopY, nz, 0.38, 1.4), false, `Chaoran north step ${i} should be clear above y=${stepTopY}`);
    }
    assert.equal(collider.hasGroundSupport(539.0, 3.0, -69.5, 0.38), true, 'Chaoran east approach step should bridge plaza to step 0');
    assert.equal(collider.hasGroundSupport(527.5, 11.02, -69.5, 0.38), true, 'Chaoran 1F porch should support standing');
    assert.equal(collider.collidesBox(527.5, 11.02, -69.5, 0.38, 1.4), false, 'Chaoran 1F porch should be walkable');
    assert.equal(collider.hasGroundSupport(519.0, 43.02, -69.5, 0.38), true, 'Chaoran 7F gallery should support standing');
    assert.equal(collider.collidesBox(519.0, 43.02, -69.5, 0.38, 1.4), false, 'Chaoran 7F gallery should be walkable');
    // 超然楼全楼 1F~顶层可进入展馆：东/西正门可通行、1F 拼花中庭可站立、《泉城揽胜》大屏防穿屏、2F~5F 与顶层云端茶社全层掏空可步入且电梯落点畅通
    assert.equal(collider.collidesBox(524.0, 11.02, -69.5, 0.38, 1.4), false, 'Chaoran east doorway should be open for entry');
    assert.equal(collider.collidesBox(502.0, 11.02, -69.5, 0.38, 1.4), false, 'Chaoran west doorway should be open');
    assert.equal(collider.hasGroundSupport(515.0, 11.02, -69.5, 0.38), true, 'Chaoran 1F atrium floor should support standing');
    assert.equal(collider.collidesBox(515.0, 11.02, -69.5, 0.38, 1.4), false, 'Chaoran 1F atrium center should be walkable');
    assert.equal(collider.isSolid(507.5, 14.0, -69.5), true, 'Chaoran interior woodcarving screen should be solid');
    assert.equal(collider.hasGroundSupport(519.5, 19.02, -69.5, 0.38), true, 'Chaoran 2F gallery should support standing');
    assert.equal(collider.collidesBox(519.5, 19.02, -69.5, 0.38, 1.4), false, 'Chaoran 2F gallery should be walkable');
    // 3F 艺术茶室 / 4F 泰山玉雕展厅 / 5F 奇石化石展厅 / 顶层云端茶社均可站立、净空无阻且顶层东西门洞直通 360° 室外观景廊
    for (const [floorName, fy] of [
      ['3F tea & mural hall', 25.02],
      ['4F Taishan jade hall', 31.02],
      ['5F stone & fossil hall', 37.02],
      ['Top cloud tea house', 43.02],
    ] as const) {
      assert.equal(collider.hasGroundSupport(509.5, fy, -69.5, 0.38), true, `Chaoran ${floorName} should support standing`);
      assert.equal(collider.collidesBox(509.5, fy, -69.5, 0.38, 1.4), false, `Chaoran ${floorName} should be walkable`);
    }
    assert.equal(collider.collidesBox(517.5, 43.02, -69.5, 0.38, 1.4), false, 'Chaoran top east doorway to 360 gallery should be open');
    assert.equal(collider.collidesBox(507.5, 43.02, -69.5, 0.38, 1.4), false, 'Chaoran top west doorway to 360 gallery should be open');

    // 3) 北极阁：南石阶全程连续可攀登，高台顶可站立，南门敞开，后墙实心
    for (let z = -340; z <= -331; z += 1.0) {
      assert.ok(collider.findGroundBelow(161.5, z, 11) >= 2.0, `Beijige staircase missing support at z=${z}`);
    }
    assert.equal(collider.hasGroundSupport(161.0, 10.0, -346.0, 0.42), true, 'Beijige platform top should support standing');
    assert.equal(collider.collidesBox(161.0, 11.0, -349.0, 0.42, 1.45), false, 'Beijige south doorway should be open');
    assert.equal(collider.isSolid(161.0, 12.0, -363.0), true, 'Beijige north rear wall should be solid');

    // 4) 铁公祠：南门与西廊圆洞门畅通，小沧浪台基可站立且亭内畅通，正殿实心
    assert.equal(collider.collidesBox(-528.5, 3.1, -283.5, 0.42, 1.45), false, 'Tiegongci south gate should be open');
    assert.equal(collider.collidesBox(-547.5, 3.1, -282.5, 0.42, 1.45), false, 'Tiegongci west moon gate arch should be open');
    assert.equal(collider.hasGroundSupport(-535.5, 4.05, -277.5, 0.42), true, 'Xiaocanglang platform should support standing');
    assert.equal(collider.collidesBox(-535.5, 4.2, -277.5, 0.42, 1.45), false, 'Xiaocanglang interior should be walkable');
    assert.equal(collider.isSolid(-528.5, 6.0, -294.5), true, 'Tiegongci main hall should be solid');

    assert.ok(collider.isSolid(-563.5, 12, -306.5), '湖山一览楼二层在正殿西侧');
    assert.ok(!collider.isSolid(-510.5, 15, -296.5), '东侧不残留一览楼二层');
    assert.ok(collider.hasGroundSupport(-510.5, 4.05, -295.5, 0.42), '佛公祠内有地坪');
    for (let z = -290.5; z >= -298.5; z--) {
      assert.ok(!collider.collidesBox(-510.5, 4.1, z, 0.42, 1.45), '佛公祠中门至内堂可走');
    }
    for (let z = -282.5; z <= -277.5; z++) {
      assert.ok(collider.hasGroundSupport(-528.5, 4.05, z, 0.42), '南门至小沧浪游廊接引石台不能断开');
    }
    // 5) 稼轩祠：北大门与纪念正厅北门畅通，三进临湖楼实心
    assert.equal(collider.collidesBox(-524.5, 3.1, 86.5, 0.42, 1.45), false, 'Jiaxuan north gate should be open');
    assert.equal(collider.collidesBox(-524.5, 4.2, 100.5, 0.42, 1.45), false, 'Jiaxuan memorial hall doorway should be open');
    assert.equal(collider.isSolid(-524.5, 8.0, 116.5), true, 'Jiaxuan Hall 3 should be solid');

    // 6) 南丰祠：南门与正殿门畅通，东厢房实心
    assert.equal(collider.collidesBox(317.5, 3.1, -300.5, 0.42, 1.45), false, 'Nanfengci south gate should be open');
    assert.equal(collider.collidesBox(317.5, 4.2, -315.5, 0.42, 1.45), false, 'Nanfengci main hall doorway should be open');
    assert.equal(collider.isSolid(332.5, 6.0, -313.5), true, 'Nanfengci east wing should be solid');

    // 7) 明湖居：旋转 OBB 下正门畅通、室内与戏台可站立、木梯可攀登、后墙实心
    const mhj = landmarks.find((lm) => lm.id === 'minghuju')!;
    const cosM = Math.cos(mhj.rotationY);
    const sinM = Math.sin(mhj.rotationY);
    const mhjWorld = (lx: number, ly: number, lz: number): [number, number, number] => [
      mhj.x + lx * cosM + lz * sinM,
      ly + mhj.y,
      mhj.z - lx * sinM + lz * cosM,
    ];
    assert.equal(collider.collidesBox(...mhjWorld(0, 2.2, 14), 0.42, 1.45), false, 'Minghuju front doorway should be open');
    assert.equal(collider.hasGroundSupport(...mhjWorld(0, 2.05, 0), 0.42), true, 'Minghuju floor should support standing');
    assert.equal(collider.hasGroundSupport(...mhjWorld(0, 4.05, -10), 0.42), true, 'Minghuju stage should support standing');
    assert.equal(collider.hasGroundSupport(...mhjWorld(-14.5, 5.05, 9.0), 0.35), true, 'Minghuju stair should support climbing');
    assert.equal(collider.isSolid(...mhjWorld(0, 4.0, -14)), true, 'Minghuju rear wall should be solid');

    // 8) 南门牌坊：中门与次门通道畅通，主柱与《大眀湖》古碑实心
    assert.equal(collider.collidesBox(-216.5, 3.1, 278.5, 0.42, 1.45), false, 'Southgate center arch should be open');
    assert.equal(collider.collidesBox(-221.0, 3.1, 278.5, 0.42, 1.45), false, 'Southgate side arch should be open');
    assert.equal(collider.isSolid(-219.5, 5.0, 278.5), true, 'Southgate west inner pillar should be solid');
    assert.equal(collider.isSolid(-213.5, 5.0, 278.5), true, 'Southgate east inner pillar should be solid');
    assert.equal(collider.isSolid(-229.5, 5.0, 281.5), true, 'Southgate west stele should be solid');

    // 9) 汇波楼：旋转 OBB 下北水门拱洞畅通、西侧登城石阶可攀登、城头可站立、主楼实心
    const hbl = landmarks.find((lm) => lm.id === 'huibolou')!;
    const cosH = Math.cos(hbl.rotationY);
    const sinH = Math.sin(hbl.rotationY);
    const hblWorld = (lx: number, ly: number, lz: number): [number, number, number] => [
      hbl.x + lx * cosH + lz * sinH,
      ly + hbl.y,
      hbl.z - lx * sinH + lz * cosH,
    ];
    assert.equal(collider.isSolid(...hblWorld(0, 2.0, 4.0)), false, 'Huibolou water gate arch should be open');
    for (let i = 0; i < 9; i++) {
      assert.ok(collider.hasGroundSupport(...hblWorld(-34 + i, 1.05 + i, 0), 0.35), '汇波楼西阶每级均可站立');
    }
    assert.ok(collider.isSolid(...hblWorld(21, 8, 0)), '东侧城台与主体等高');
    assert.equal(collider.hasGroundSupport(...hblWorld(-8.0, 9.05, 6.5), 0.42), true, 'Huibolou city wall deck should support standing');
    assert.equal(collider.isSolid(...hblWorld(0, 11.0, 0)), true, 'Huibolou 1F body should be solid');

    // 10) 明昌钟亭：晏公台高台可站立、南/西石阶可登台、钟亭四周畅通、悬钟实心，且南岸钟楼台基独立保留
    assert.equal(collider.hasGroundSupport(355.5, 5.05, -325.5, 0.42), true, 'Mingchang platform should support standing');
    assert.equal(collider.collidesBox(355.5, 5.2, -326.5, 0.42, 1.45), false, 'Mingchang walkway around bell should be open');
    assert.equal(collider.isSolid(355.5, 7.5, -330.5), true, 'Mingchang hanging iron bell should be solid');
    assert.equal(collider.isSolid(59.5, 4.5, 206.5), false, '旧址不能残留钟楼台基碰撞');
    assert.equal(collider.isSolid(165.5, 4.5, 212.5), true, 'South-shore mingchang_stele must remain intact when mingchang is replaced');

    // 11) 藕神祠：实景北向院门与院内畅通、南侧祠堂实心
    assert.equal(collider.collidesBox(373.5, 3.1, -346.5, 0.42, 1.45), false, 'Oushenci north courtyard gate should be open');
    assert.equal(collider.collidesBox(373.5, 3.1, -342.5, 0.42, 1.45), false, 'Oushenci courtyard interior should be open');
    assert.equal(collider.isSolid(373.5, 5.5, -337.5), true, 'Oushenci shrine body should be solid');

    const lmWorld = (id: string) => {
      const lm = landmarks.find((item) => item.id === id)!;
      const c = Math.cos(lm.rotationY);
      const s = Math.sin(lm.rotationY);
      return (lx: number, ly: number, lz: number): [number, number, number] => [
        lm.x + lx * c + lz * s,
        ly + lm.y,
        lm.z - lx * s + lz * c,
      ];
    };

    // 12) 枕湖楼：旋转 OBB 下外廊可站立，一层主体实心
    const zhl = lmWorld('zhenhulou');
    assert.equal(collider.hasGroundSupport(...zhl(22.0, 2.05, 0), 0.42), true, 'Zhenhulou outer colonnade should support standing');
    assert.equal(collider.isSolid(...zhl(0, 5.0, 0)), true, 'Zhenhulou 1F body should be solid');

    // 13) 明湖楼：外廊可站立，一层主体实心
    assert.equal(collider.hasGroundSupport(-115.5, 4.05, -346.5, 0.42), true, 'Minghulou outer colonnade should support standing');
    assert.equal(collider.isSolid(-115.5, 7.0, -360.5), true, 'Minghulou 1F body should be solid');

    // 14) 平远楼：外廊可站立，一层主体实心
    assert.equal(collider.hasGroundSupport(498.5, 4.05, -311.5, 0.42), true, 'Pingyuanlou outer colonnade should support standing');
    assert.equal(collider.isSolid(498.5, 7.0, -326.5), true, 'Pingyuanlou 1F body should be solid');

    // 15) 大明湖北门：拱券门洞畅通、东门墩与门前西石狮实心
    assert.equal(collider.collidesBox(-59.5, 3.1, -420.5, 0.42, 1.45), false, 'Northgate center arch should be open');
    assert.equal(collider.isSolid(-52.5, 6.0, -420.5), true, 'Northgate east pier should be solid');
    assert.equal(collider.isSolid(-66.2, 3.5, -426.4), true, 'Northgate west guardian lion should be solid');

    // 16) 大明湖东门：90° 旋转 OBB 下中开间畅通、侧门房实心
    const eg = lmWorld('eastgate');
    assert.equal(collider.collidesBox(...eg(0, 1.1, 0), 0.42, 1.45), false, 'Eastgate center bay should be open');
    assert.equal(collider.isSolid(...eg(12.0, 4.0, 0)), true, 'Eastgate side gatehouse should be solid');

    // 17) 大明湖西南门：旋转 OBB 下前门廊与主门厅中轴畅通、西翼游客中心实心
    const swg = lmWorld('southwestgate');
    assert.equal(collider.collidesBox(...swg(0, 2.2, 7.0), 0.42, 1.45), false, 'Southwestgate portico should be open');
    assert.equal(collider.collidesBox(...swg(0, 1.2, 0), 0.42, 1.45), false, 'Southwestgate concourse should be open');
    assert.equal(collider.isSolid(...swg(-14.0, 4.0, 0)), true, 'Southwestgate west visitor-center wing should be solid');

    // 18) 大明湖东南门：中轴开阔通透、华表石柱与低景墙实心
    assert.equal(collider.collidesBox(612.5, 3.1, 145.5, 0.42, 1.45), false, 'Southeastgate center axis should be open');
    assert.equal(collider.isSolid(605.5, 5.0, 145.5), true, 'Southeastgate west pillar should be solid');
    assert.equal(collider.isSolid(622.5, 4.0, 145.5), true, 'Southeastgate east low wall should be solid');

    // 19) 老东门：90° 旋转 OBB 下中央拱门畅通、青砖城台实心
    const oeg = lmWorld('oldeastgate');
    assert.equal(collider.collidesBox(...oeg(0, 1.1, 0), 0.42, 1.45), false, 'Oldeastgate center arch should be open');
    assert.equal(collider.isSolid(...oeg(-8.0, 4.0, 0)), true, 'Oldeastgate north brick pier should be solid');

    // 20) 众泉汇流 · 鹊华烟雨牌坊：明间与次间门洞畅通、四根冲天石柱实心
    assert.equal(collider.collidesBox(612.5, 3.1, 94.5, 0.42, 1.45), false, 'Quehua paifang center arch should be open');
    assert.equal(collider.collidesBox(607.5, 3.1, 94.5, 0.42, 1.45), false, 'Quehua paifang west side arch should be open');
    assert.equal(collider.isSolid(609.5, 6.0, 94.5), true, 'Quehua paifang inner west pillar should be solid');

    // 22) 司家码头牌楼：中门畅通、两侧朱红立柱实心（北移至码头石坪 z=148，避让南岸沥青主路）
    assert.equal(collider.collidesBox(2.5, 3.1, 148, 0.42, 1.45), false, 'Sijia paifang center arch should be open');
    assert.equal(collider.isSolid(-2.5, 6.0, 148), true, 'Sijia paifang west pillar should be solid');

    // 23) 水云居：-35.5° 旋转 OBB 下西向院门与主水榭中庭畅通、南北茶轩实心
    const syj = lmWorld('shuiyunju');
    assert.equal(collider.collidesBox(...syj(-20.0, 1.1, 0), 0.42, 1.45), false, 'Shuiyunju west gate should be open');
    assert.equal(collider.collidesBox(...syj(0, 2.2, 0), 0.42, 1.45), false, 'Shuiyunju open pavilion floor should be walkable');
    assert.equal(collider.isSolid(...syj(0, 5.0, -16.0)), true, 'Shuiyunju north tea wing should be solid');

    // 24) 老舍纪念馆：南院门与院庭畅通、正殿实心
    assert.equal(collider.collidesBox(235.5, 3.1, 153.5, 0.42, 1.45), false, 'Laoshe south gate should be open');
    assert.equal(collider.collidesBox(235.5, 3.1, 149.0, 0.42, 1.45), false, 'Laoshe courtyard should be walkable');
    assert.equal(collider.isSolid(235.5, 6.0, 140.0), true, 'Laoshe main hall should be solid');

    // 25) 秋柳人家：西院门、一二进月亮门与二进穿堂过厅中轴均畅通、三进正房实心
    assert.equal(collider.collidesBox(259.5, 3.1, 18.5, 0.42, 1.45), false, 'Qiuliu west gate should be open');
    assert.equal(collider.collidesBox(268.5, 3.1, 18.5, 0.42, 1.45), false, 'Qiuliu partition moon gate should be open');
    assert.equal(collider.collidesBox(274.0, 4.2, 18.5, 0.42, 1.45), false, 'Qiuliu through-hall center passage should be open');
    assert.equal(collider.isSolid(284.0, 6.0, 18.5), true, 'Qiuliu third-courtyard main hall should be solid');

    assert.ok(!collider.isSolid(284.5, 16.5, 18.5), '民俗院内不可残留原二层楼碰撞');

    // 26) 鹊华居：西院门畅通、二层主楼实心
    assert.equal(collider.collidesBox(660.5, 3.1, 92.5, 0.42, 1.45), false, 'Quehuaju west gate should be open');
    assert.equal(collider.isSolid(680.5, 12.0, 92.5), true, 'Quehuaju 2F main hall should be solid');

    // 27) 天心水面亭：外圈石台与亭心可站立且亭内畅通、亭柱实心
    assert.equal(collider.hasGroundSupport(111.5, 3.05, -14.5, 0.42), true, 'Tianxin outer terrace should support standing');
    assert.equal(collider.hasGroundSupport(117.5, 4.05, -14.5, 0.42), true, 'Tianxin inner platform should support standing');
    assert.equal(collider.collidesBox(117.5, 4.2, -14.5, 0.42, 1.45), false, 'Tianxin interior should be walkable');
    assert.equal(collider.isSolid(121.5, 6.0, -14.5), true, 'Tianxin east pillar should be solid');

    // 28) 湖心亭（环波亭）：一层台基与全景开间畅通、二层观景露台可站立、西侧垂直飞行通道留空、角柱实心
    assert.equal(collider.hasGroundSupport(-241.5, 4.05, -69.5, 0.42), true, 'Huanbo 1F platform should support standing');
    assert.equal(collider.collidesBox(-241.5, 4.2, -69.5, 0.42, 1.45), false, 'Huanbo 1F panoramic arena should be open');
    assert.equal(collider.hasGroundSupport(-236.5, 12.05, -69.5, 0.42), true, 'Huanbo 2F balcony should support standing');
    assert.equal(collider.isSolid(-246.5, 11.5, -70.0), false, 'Huanbo 2F flight shaft opening must stay passable');
    assert.equal(collider.isSolid(-235.5, 6.0, -63.5), true, 'Huanbo 1F corner pillar should be solid');

    // 29) 钟楼台基：台面可站立、南侧碑体实心
    assert.equal(collider.hasGroundSupport(165.5, 8.05, 212.5, 0.42), true, 'Mingchang stele base should support standing');
    assert.equal(collider.isSolid(165.5, 10.0, 215.5), true, 'Mingchang stele body should be solid');

    // 30) 遐园（民国 1:500 蓝图 + 冬季无叶正射校准）：东正门/博艺月洞门/省图廊门畅通、东西向明漪舫可步入、玉佩桥与抱璧堂中轴石桥可站立
    assert.equal(collider.collidesBox(-313.0, 3.1, 194.5, 0.42, 1.45), false, 'Xiayuan east gate doorway should be open');
    assert.equal(collider.collidesBox(-344.5, 3.1, 149.0, 0.42, 1.45), false, 'Xiayuan north gate doorway should be open');
    assert.equal(collider.collidesBox(-313.0, 3.1, 172.0, 0.42, 1.45), false, 'Xiayuan east lakeside open corridor should be walkable');
    assert.equal(collider.collidesBox(-317.5, 3.1, 152.5, 0.42, 1.45), false, 'Xiayuan NE corridor to Haoran Pavilion should be walkable');
    assert.equal(collider.isSolid(-405.0, 3.5, 149.0), true, 'Xiayuan NW perimeter wall should be sealed');
    assert.equal(collider.isSolid(-311.5, 3.5, 172.0), false, 'Xiayuan east corridor lakeside edge must have no solid wall blocking Daming Lake');
    assert.equal(collider.collidesBox(-397.5, 3.1, 204.5, 0.42, 1.45), false, 'Xiayuan Jinsixie Boyi moon gate passage should be open');
    assert.equal(collider.collidesBox(-400.5, 3.1, 204.5, 0.42, 1.45), false, 'Xiayuan Fengya moon gate inner stone courtyard should be walkable');
    assert.equal(collider.hasGroundSupport(-387.5, 3.15, 204.5, 0.42), true, 'Xiayuan Yudai flat arch bridge aligned with Fengya gate should support standing');
    assert.equal(collider.isSolid(-402.8, 3.5, 204.5), true, 'Xiayuan Fengya gate Taihu rockery should be solid');
    assert.equal(collider.collidesBox(-418.0, 3.1, 166.5, 0.42, 1.45), false, 'Xiayuan Shandong Library east-facing corridor gate should be open');
    assert.equal(collider.collidesBox(-407.5, 3.1, 174.5, 0.42, 1.45), false, 'Xiayuan Nishan north connector archway should be open');
    assert.equal(collider.collidesBox(-388.5, 4.1, 233.5, 0.42, 1.45), false, 'Xiayuan east-west Mingyi Boat interior should be walkable');
    assert.equal(collider.hasGroundSupport(-387.5, 6.05, 174.5, 0.42), true, 'Xiayuan Yupei Bridge arch crest should support standing');
    assert.equal(collider.hasGroundSupport(-369.0, 5.05, 166.5, 0.42), true, 'Xiayuan Baobi Hall central axis bridge should support standing');
    // 遐园玉带河三座跨水桥下须全部为水体且拱洞下方游泳畅通（无实心封洞碰撞盒与凸岸阻挡）
    for (const [bLabel, bx, bz] of [
      ['玉佩桥', -387.5, 174.5],
      ['抱璧堂中轴石桥', -369.0, 166.5],
      ['玉带河平拱石小桥', -387.5, 204.5],
    ] as const) {
      assert.equal(sampleTerrain(bx, bz).isWater, true, `Xiayuan ${bLabel} center (${bx},${bz}) must have water underneath`);
      assert.equal(collider.collidesBox(bx, -0.35, bz, 0.38, 1.0), false, `Xiayuan ${bLabel} arch must allow swimming underneath`);
    }
    assert.equal(collider.hasGroundSupport(-369.0, 3.05, 159.5, 0.42), true, 'Xiayuan Baobi Hall front steps should support standing');
    assert.equal(collider.isSolid(-324.5, 5.0, 194.5), true, 'Xiayuan east-gate Taihu rockery should be solid');
    assert.equal(collider.isSolid(-369.0, 5.5, 153.5), true, 'Xiayuan Baobi Hall (Guoxue Jiangtang) should be solid');
    assert.equal(collider.isSolid(-406.0, 7.0, 190.0), true, 'Xiayuan Nishan Academy red-brick hall should be solid');

    // 31) 奎虚书藏（实测校准复原）：东门石阶可站立、五段红砖前脸与西三翼实心、西凹院畅通
    assert.equal(collider.hasGroundSupport(-422.5, 3.05, 173.5, 0.42), true, 'Kuixu east portico steps should support standing');
    assert.equal(collider.isSolid(-430.0, 8.0, 173.5), true, 'Kuixu east 5-section front spine should be solid');
    assert.equal(collider.isSolid(-456.0, 8.0, 173.5), true, 'Kuixu central west wing should be solid');
    assert.equal(collider.isSolid(-452.0, 8.0, 163.5), false, 'Kuixu west courtyard recess should be open');

    // 32) 济南海底世界（西北岸临水，北侧入口、亭阁伸入荷区）：三重檐八角亭入口可步入、15m 拱形海底隧道畅通、上层海狮露台可站立、假山外墙与亭顶实心
    assert.equal(collider.isSolidInStaticStructures(-665.5, 0.85, -228), true, 'Boat hull should meet the lakeside foundation');
    assert.equal(collider.isSolidInStaticStructures(-665.5, 0.85, -225), false, 'Open water beyond the foundation should remain navigable');
    assert.equal(collider.hasGroundSupport(-665.5, 3.05, -256.5, 0.42), true, 'Ocean World north pavilion red-carpet entrance should support standing');
    assert.equal(collider.isSolid(-665.5, 4.5, -250.5), false, 'Ocean World north pavilion doorway should be open for entry');
    assert.equal(collider.hasGroundSupport(-665.5, 3.05, -238.0, 0.42), true, 'Ocean World 15m underwater tunnel floor should support standing');
    assert.equal(collider.isSolid(-665.5, 5.0, -238.0), false, 'Ocean World 15m underwater tunnel interior should be walkable');
    for (const x of [-667.5, -663.5]) {
      assert.equal(collider.isSolid(x, 5.0, -238.0), true, 'Ocean World tunnel tanks should block entry above the curb');
    }
    for (const x of [-671.0, -665.5, -660.0]) {
      assert.equal(collider.isSolid(x, 4.5, -231.0), false, 'Ocean World tunnel exit should connect both galleries');
    }
    assert.equal(collider.isSolid(-657.5, 6.5, -234.0), true, 'Ocean World hanging jellyfish tank should be solid');
    assert.equal(collider.hasGroundSupport(-656.5, 3.05, -235.5, 0.42), true, 'Ocean World jellyfish palace floor should support standing');
    assert.equal(collider.hasGroundSupport(-665.5, 10.05, -238.0, 0.42), true, 'Ocean World upper performance terrace should support standing');
    assert.equal(collider.isSolid(-649.5, 6.0, -238.0), true, 'Ocean World rockery outer wall should be solid');
    assert.equal(collider.isSolid(-665.5, 12.0, -250.5), true, 'Ocean World octagonal pavilion roof should be solid');

    // 33) 湖畔雨荷：汉白玉池台可站立、雕像花灯主体实心防穿模
    assert.equal(collider.hasGroundSupport(32.5, 4.05, -329.0, 0.42), true, 'Yuhe marble terrace should support standing');
    assert.equal(collider.isSolid(32.5, 8.0, -335.5), true, 'Yuhe statue body should be solid');

    // 34) 明湖宝鼎：FineVox 1:1 莲瓣石座可站立、三足圆鼎主体实心且高度贴合实景（不超 3m）
    assert.equal(collider.hasGroundSupport(-54.8, 6.30, -367.5, 0.42), true, 'Minghu Ding marble altar should support standing');
    assert.equal(collider.isSolid(-57.5, 7.8, -367.5), true, 'Minghu Ding 1:1 cauldron body should be solid');
    assert.equal(collider.isSolid(-57.5, 9.5, -367.5), false, 'Minghu Ding 1:1 cauldron should stay below y=9.5');

    voxelMat.dispose();
  });
});

test('landmarks.json: default manifest parses cleanly and all referenced GLB assets exist on disk', () => {
  const surveyDir = resolve(process.cwd(), 'packages/web-client/public/assets/survey');
  const manifestPath = resolve(surveyDir, 'landmarks.json');
  assert.equal(existsSync(manifestPath), true, 'default landmarks.json must exist');

  const rawJson = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const { landmarks, warnings } = parseLandmarkManifest(rawJson);

  assert.equal(warnings.length, 0);
  assert.equal(landmarks.length, 33);
  assert.deepEqual(
    landmarks.map((lm) => lm.id),
    [
      'lixia_pavilion',
      'chaoran_tower',
      'beijige',
      'tiegongci',
      'jiaxuan',
      'nanfengci',
      'minghuju',
      'southgate',
      'huibolou',
      'mingchang',
      'oushenci',
      'zhenhulou',
      'minghulou',
      'pingyuanlou',
      'northgate',
      'eastgate',
      'southwestgate',
      'southeastgate',
      'oldeastgate',
      'quehua_paifang',
      'sijia_paifang',
      'shuiyunju',
      'laoshe',
      'qiuliu',
      'quehuaju',
      'tianxin_pavilion',
      'huanbo_pavilion',
      'mingchang_stele',
      'xiayuan',
      'kuixu',
      'ocean_world',
      'yuhe',
      'minghu_ding',
    ],
  );

  for (const lm of landmarks) {
    const modelPath = resolve(surveyDir, lm.model);
    assert.equal(existsSync(modelPath), true, `referenced model must exist: ${lm.model}`);
    const bin = readFileSync(modelPath);
    assert.ok(bin.byteLength <= 2 * 1024 * 1024, `${lm.model} must stay <= 2 MiB (got ${bin.byteLength})`);
    assert.equal(bin.readUInt32LE(0), 0x46546c67, `${lm.model} must start with glTF magic`);
    assert.equal(bin.readUInt32LE(4), 2, `${lm.model} must be glTF version 2`);
    const jsonChunkLen = bin.readUInt32LE(12);
    const gltfJson = JSON.parse(bin.subarray(20, 20 + jsonChunkLen).toString('utf8'));
    assert.ok(Array.isArray(gltfJson.images) && gltfJson.images.length >= 1, `${lm.model} must embed at least 1 image`);
  }
});

test('lixia_island: windowGlowMat stays off during daytime and illuminates only at night', () => {
  withCanvasStub(() => {
    const solidMat = new THREE.MeshBasicMaterial();
    const collider = new WorldCollider() as any;
    const snowMeshes: THREE.Object3D[] = [];

    const island = buildLixiaPavilionIsland(solidMat, collider, snowMeshes);
    assert.ok(island.windowGlowMat, 'buildLixiaPavilionIsland must expose windowGlowMat');
    assert.equal(island.windowGlowMat.emissiveIntensity, 0, 'window glow must start off for daytime');

    const scene = new THREE.Scene();
    const allCollider = new WorldCollider() as any;
    const allSnow: THREE.Object3D[] = [];
    const landmarks = buildAllLandmarks(scene, solidMat, allCollider, allSnow);
    assert.ok(landmarks.lixia.windowGlowMat, 'buildAllLandmarks lixia ref must retain windowGlowMat');

    landmarks.update(0, 0);
    assert.equal(landmarks.lixia.windowGlowMat.emissiveIntensity, 0, 'windows must stay dark at midday');

    landmarks.update(0, 1);
    assert.ok(landmarks.lixia.windowGlowMat.emissiveIntensity > 0.5, 'windows must light up at night');

    solidMat.dispose();
  });
});

test('lixia_island: interior exhibits and steles render as FineVox 3D voxel paintings instead of flat text plaques', () => {
  withCanvasStub(() => {
    const solidMat = new THREE.MeshBasicMaterial();
    const collider = new WorldCollider() as any;
    const snowMeshes: THREE.Object3D[] = [];

    const island = buildLixiaPavilionIsland(solidMat, collider, snowMeshes);
    const artMeshes = new Map<string, THREE.Mesh>();
    island.group.traverse((obj: THREE.Object3D) => {
      if ((obj as THREE.Mesh).isMesh && obj.name.startsWith('lixia_art_')) {
        artMeshes.set(obj.name, obj as THREE.Mesh);
      }
    });

    const expectedArtNames = [
      'lixia_art_banquet_mural',
      'lixia_art_liqingzhao',
      'lixia_art_xinqiji',
      'lixia_art_lidu_stone_relief',
      'lixia_art_heshaoji_stele',
      'lixia_art_wobie_stele',
      'lixia_art_east_corridor_stele',
      'lixia_art_imperial_stele_face',
      'lixia_art_lotus_moon',
      'lixia_art_quehua_mist',
    ];
    let totalArtTriangles = 0;
    for (const name of expectedArtNames) {
      const mesh = artMeshes.get(name);
      assert.ok(mesh, `expected FineVox voxel artwork "${name}" to be mounted on Lixia Island`);
      const index = mesh.geometry.getIndex();
      assert.ok(index && index.count > 0, `voxel artwork "${name}" must have non-empty geometry`);
      totalArtTriangles += index.count / 3;
    }
    assert.ok(totalArtTriangles > 1000 && totalArtTriangles < 45000, `voxel artwork triangle budget should stay rich yet lightweight (got ${totalArtTriangles})`);

    solidMat.dispose();
  });
});

test('SurveyLandmarkLoader.updateLighting: suppresses lixia daytime orange glow and tracks chaoranGlowVal', () => {
  const scene = new THREE.Scene();
  const collider = new WorldCollider() as any;
  const loader = new SurveyLandmarkLoader(scene, collider);

  const lixiaGroup = new THREE.Group();
  const lixiaWinMat = new THREE.MeshStandardMaterial({
    color: 0xe6d4b5,
    emissive: 0xff580a,
    emissiveIntensity: 0.35,
  });
  const lixiaRoofMat = new THREE.MeshStandardMaterial({
    color: 0x3b444d,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
  lixiaGroup.add(
    new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), lixiaWinMat),
    new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), lixiaRoofMat),
  );
  loader.registerEmissiveMaterials({ id: 'lixia_pavilion' }, lixiaGroup);

  const chaoranGroup = new THREE.Group();
  const chaoranEaveMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffc952,
    emissiveIntensity: 0.26,
  });
  chaoranGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), chaoranEaveMat));
  loader.registerEmissiveMaterials({ id: 'chaoran_tower' }, chaoranGroup);

  loader.updateLighting(0, 0);
  assert.equal(lixiaWinMat.emissiveIntensity, 0, 'lixia GLB window glow must be off at midday');
  assert.equal(lixiaWinMat.color.getHex(), 0x304242, 'lixia GLB window color must switch to dark day tone');
  assert.ok(chaoranEaveMat.emissiveIntensity < 0.05, 'chaoran GLB glow must stay dim when unlit');

  loader.updateLighting(1, 1);
  assert.ok(lixiaWinMat.emissiveIntensity > 0.8, 'lixia GLB window glow must illuminate at night');
  assert.equal(lixiaWinMat.color.getHex(), 0xe6d4b5, 'lixia GLB window color must restore warm base at night');
  assert.ok(chaoranEaveMat.emissiveIntensity > 0.8, 'chaoran GLB glow must illuminate when chaoranGlowVal=1');

  loader.dispose();
});

test('SurveyLandmarkLoader.loadAll: enforces bounded concurrency, preserves manifest order, and emits progress', async () => {
  const prevFetch = globalThis.fetch;
  const manifest = {
    landmarks: Array.from({ length: 8 }, (_, idx) => ({
      id: `lm_${idx}`,
      name: `地标${idx}`,
      model: `models/lm_${idx}.glb`,
      x: idx * 10,
      z: -idx * 5,
    })),
  };

  globalThis.fetch = (async () => ({
    ok: true,
    status: 200,
    json: async () => manifest,
  })) as unknown as typeof fetch;

  const scene = new THREE.Scene();
  const collider = new WorldCollider() as any;
  const loader = new SurveyLandmarkLoader(scene, collider);

  let inFlight = 0;
  let maxInFlight = 0;
  const progressEvents: Array<{
    completed: number;
    total: number;
    loaded: number;
    failed: number;
    currentId: string;
  }> = [];

  (loader as any).loadModel = async (_entry: unknown, url: string) => {
    inFlight++;
    if (inFlight > maxInFlight) maxInFlight = inFlight;
    try {
      const idx = Number(url.match(/lm_(\d+)\.glb/)?.[1] ?? 0);
      // 刻意让编号靠后的地标更快返回，验证最终挂载顺序仍严格遵循 manifest 顺序
      await new Promise((r) => setTimeout(r, (8 - idx) * 6));
      if (idx === 3) {
        throw new Error('mock network error');
      }
      const grp = new THREE.Group();
      grp.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
      return { scene: grp };
    } finally {
      inFlight--;
    }
  };

  try {
    const res = await loader.loadAll({
      concurrency: 3,
      onProgress: (p) => progressEvents.push(p),
    });

    assert.equal(maxInFlight, 3, 'concurrency=3 should saturate up to 3 parallel workers');
    assert.deepEqual(res.loaded, ['lm_0', 'lm_1', 'lm_2', 'lm_4', 'lm_5', 'lm_6', 'lm_7']);
    assert.deepEqual(res.failed, ['lm_3']);
    assert.deepEqual(res.replacedIds, ['lm_0', 'lm_1', 'lm_2', 'lm_4', 'lm_5', 'lm_6', 'lm_7']);
    assert.equal(loader.group.children.length, 7);
    assert.deepEqual(
      loader.group.children.map((c) => c.name),
      ['survey_lm_0', 'survey_lm_1', 'survey_lm_2', 'survey_lm_4', 'survey_lm_5', 'survey_lm_6', 'survey_lm_7'],
    );
    assert.equal(progressEvents.length, 8);
    assert.deepEqual(
      progressEvents.map((p) => p.completed),
      [1, 2, 3, 4, 5, 6, 7, 8],
    );
    const last = progressEvents[progressEvents.length - 1];
    assert.equal(last.total, 8);
    assert.equal(last.loaded, 7);
    assert.equal(last.failed, 1);
  } finally {
    globalThis.fetch = prevFetch;
    loader.dispose();
  }
});

test('SurveyLandmarkLoader.loadAll: mid-flight dispose cleans up already-loaded scenes and returns empty result', async () => {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = (async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      landmarks: [
        { id: 'a', model: 'models/a.glb', x: 0, z: 0 },
        { id: 'b', model: 'models/b.glb', x: 10, z: 0 },
        { id: 'c', model: 'models/c.glb', x: 20, z: 0 },
      ],
    }),
  })) as unknown as typeof fetch;

  const scene = new THREE.Scene();
  const collider = new WorldCollider() as any;
  const loader = new SurveyLandmarkLoader(scene, collider);
  let settledCount = 0;

  (loader as any).loadModel = async (_entry: unknown, url: string) => {
    const isFast = url.endsWith('a.glb');
    await new Promise((r) => setTimeout(r, isFast ? 5 : 30));
    settledCount++;
    if (isFast) {
      // 第一个完成稍后触发 dispose，覆盖已加载缓存清理与在途丢弃两条分支
      setTimeout(() => loader.dispose(), 2);
    }
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
    return { scene: grp };
  };

  try {
    const res = await loader.loadAll({ concurrency: 2 });
    assert.deepEqual(res.loaded, []);
    assert.deepEqual(res.failed, []);
    assert.deepEqual(res.replacedIds, []);
    assert.equal(loader.group.children.length, 0);
    assert.ok(settledCount >= 1);
  } finally {
    globalThis.fetch = prevFetch;
    loader.dispose();
  }
});

test('survey loader decodes the packed model and retries the original GLB when the packed copy is unusable', async () => {
  const { landmarks: [entry] } = parseLandmarkManifest([
    { id: 'hall', x: 0, z: 0, model: 'models/hall.glb', gzipModel: 'models/hall.glb.gz' },
  ]);
  const original = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0]);
  const packed = new Uint8Array(gzipSync(original));
  let packedBody = packed;
  let transportGzip = false;
  const requests: string[] = [];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    requests.push(String(input));
    return new Response(String(input).endsWith('.gz') ? packedBody : original, {
      headers: transportGzip ? { 'Content-Encoding': 'gzip' } : {},
    });
  };
  const loader = new SurveyLandmarkLoader(new THREE.Scene(), new WorldCollider(), '/survey/');
  let decoded = 0;
  Object.assign(loader, {
    loader: {
      parseAsync: async (buffer: ArrayBuffer, base: string) => {
        assert.deepEqual(new Uint8Array(buffer), original);
        assert.equal(base, '/survey/models/');
        decoded++;
        return { scene: new THREE.Group() };
      },
    },
  });

  try {
    // 1. 原始 .glb.gz（无 Content-Encoding）
    assert.ok(await loader.fetchLandmark(entry));
    assert.equal(decoded, 1);
    assert.deepEqual(requests, ['/survey/models/hall.glb.gz']);
    // 2. Vite preview 等已由浏览器解压为 GLB（带 Content-Encoding: gzip）
    packedBody = original;
    transportGzip = true;
    assert.ok(await loader.fetchLandmark(entry));
    assert.equal(decoded, 2);
    // 3. CDN 二次 gzip 压缩后浏览器仅解外层，载荷仍为 gzip（带 Content-Encoding: gzip）
    packedBody = packed;
    transportGzip = true;
    assert.ok(await loader.fetchLandmark(entry));
    assert.equal(decoded, 3);
    // 4. 非法载荷（如 HTML 404 回退页）时自动回退原始 .glb
    packedBody = new TextEncoder().encode('<!doctype html>');
    transportGzip = false;
    assert.ok(await loader.fetchLandmark(entry));
    assert.equal(decoded, 4);
    assert.deepEqual(requests.slice(1), [
      '/survey/models/hall.glb.gz',
      '/survey/models/hall.glb.gz',
      '/survey/models/hall.glb.gz',
      '/survey/models/hall.glb',
    ]);
  } finally {
    loader.dispose();
    globalThis.fetch = previousFetch;
  }
});

test('survey streaming swaps only an unoccupied fallback and leaves unrelated collision and shared materials intact', async () => {
  const { landmarks: [entry] } = parseLandmarkManifest([
    {
      id: 'zhenhulou', x: 105, z: 100, y: 10, model: 'hall.glb',
      colliders: [{ min: [0, 0, 0], max: [3, 3, 3] }],
    },
  ]);
  assert.equal(canStreamSurveyLandmark(entry), true);
  assert.equal(canStreamSurveyLandmark({ ...entry, replaceId: 'lixia', autoCollider: true }), false);
  const world = new WorldCollider();
  const scene = new THREE.Scene();
  const loader = new SurveyLandmarkLoader(scene, world);
  const snowMeshes: THREE.Object3D[] = [];
  const originalSnow = new THREE.Group();
  const shared = new THREE.MeshBasicMaterial();
  let disposedShared = false;
  shared.addEventListener('dispose', () => { disposedShared = true; });
  Object.assign(loader, { loadModel: async () => ({ scene: new THREE.Group() }) });
  const streaming = new SurveyLandmarkStreaming([entry], loader, world, snowMeshes);
  world.withScope('district', () => {
    streaming.addFallback(scene, entry.id, (snow) => {
      world.addBoxVolume(100, 10, 100, 104, 13, 103);
      const fallback = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 3), shared);
      fallback.position.set(102, 11.5, 101.5);
      fallback.add(originalSnow);
      snow.push(originalSnow);
      return fallback;
    }, [shared]);
    world.addBoxVolume(150, 10, 150, 152, 13, 152);
  });

  try {
    const nearby = { x: 102, z: 101 };
    const far = { x: 200, z: 200 };
    assert.equal(streaming.update(nearby, () => []), false);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(streaming.update(nearby, () => []), false);
    assert.equal(streaming.update(far, () => [nearby]), false);
    assert.equal(world.isSolid(102, 11, 101), true);
    assert.equal(world.isSolid(106, 11, 101), false);
    assert.deepEqual(snowMeshes, [originalSnow]);

    assert.equal(streaming.update(far, () => []), true);
    assert.equal(loader.group.children[0].name, 'survey_zhenhulou');
    assert.equal(world.isSolid(102, 11, 101), false);
    assert.equal(world.isSolid(106, 11, 101), true);
    assert.equal(world.isSolid(151, 11, 151), true);
    assert.deepEqual(snowMeshes, []);
    assert.equal(disposedShared, false);
    world.clearScope('district');
    assert.equal(world.isSolid(151, 11, 151), false);
    assert.equal(world.isSolid(106, 11, 101), true);
  } finally {
    streaming.dispose();
    loader.dispose();
    shared.dispose();
  }
});

test('survey startup ordering prioritizes southgate & tour landmarks and registers fallbacks for all 25 streamed landmarks', async () => {
  const manifestPath = resolve(process.cwd(), 'packages/web-client/public/assets/survey/landmarks.json');
  const rawJson = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const { landmarks } = parseLandmarkManifest(rawJson);

  const deferred = landmarks.filter(canStreamSurveyLandmark);
  const deferredSet = new Set(deferred);
  const startup = sortStartupSurveyLandmarks(landmarks.filter((entry) => !deferredSet.has(entry)));

  assert.deepEqual(
    startup.map((entry) => entry.id),
    [...STARTUP_LANDMARK_PRIORITY],
    'startup core landmarks must start with southgate and follow the 5-shot tour priority order',
  );
  assert.equal(deferred.length, 25, 'all 25 non-core landmarks should stream in the background');

  // Verify every single streamed landmark actually registers a procedural fallback in DistrictManager.mountCore()
  withCanvasStub(() => {
    const scene = new THREE.Scene();
    const voxelMat = new THREE.MeshBasicMaterial();
    const collider = new WorldCollider() as any;
    const snowMeshes: THREE.Object3D[] = [];
    const loader = new SurveyLandmarkLoader(scene, collider);
    const streaming = new SurveyLandmarkStreaming(deferred, loader, collider, snowMeshes);
    const registeredFallbackIds = new Set<string>();
    const wrappedAddFallback: typeof streaming.addFallback = (parent, id, build, sharedMaterials) => {
      registeredFallbackIds.add(id);
      streaming.addFallback(parent, id, build, sharedMaterials);
    };

    try {
      const districts = new DistrictManager({
        scene,
        voxelMat,
        collider,
        snowMeshes,
        replacedLandmarkIds: new Set(startup.map((entry) => entry.id)),
        addSurveyFallback: wrappedAddFallback,
      });
      districts.mountCore();
      for (const entry of deferred) {
        assert.equal(
          registeredFallbackIds.has(entry.id),
          true,
          `streamed landmark "${entry.id}" must register a procedural fallback via addSurveyFallback`,
        );
      }
    } finally {
      streaming.dispose();
      loader.dispose();
      voxelMat.dispose();
    }
  });

  // Verify priorityFocus (director tour camera) drives fetch order independently of player position
  const fetchedOrder: string[] = [];
  const { landmarks: twoEntries } = parseLandmarkManifest([
    { id: 'zhenhulou', x: -100, z: 220, y: 2, model: 'zhenhulou.glb', colliders: [{ min: [0, 0, 0], max: [2, 2, 2] }] },
    { id: 'shuiyunju', x: 760, z: -150, y: 2, model: 'shuiyunju.glb', colliders: [{ min: [0, 0, 0], max: [2, 2, 2] }] },
  ]);
  const scene2 = new THREE.Scene();
  const collider2 = new WorldCollider();
  const loader2 = new SurveyLandmarkLoader(scene2, collider2);
  Object.assign(loader2, {
    fetchLandmark: async (entry: { id: string }) => {
      fetchedOrder.push(entry.id);
      return new THREE.Group();
    },
  });
  const streaming2 = new SurveyLandmarkStreaming(twoEntries, loader2, collider2, []);
  const dummyMat = new THREE.MeshBasicMaterial();
  for (const e of twoEntries) {
    streaming2.addFallback(scene2, e.id, () => new THREE.Group(), [dummyMat]);
  }
  try {
    // Player sits at South Gate (-217, 298), while tour camera looks east near Shuiyunju (750, -140)
    streaming2.update({ x: -217, z: 298 }, () => [], { x: 750, z: -140 });
    assert.equal(fetchedOrder[0], 'shuiyunju', 'tour camera focus should prioritize nearest landmark to camera');
  } finally {
    streaming2.dispose();
    loader2.dispose();
    dummyMat.dispose();
  }
});

test('survey deadline aborts a stalled GLB and keeps its procedural fallback', async () => {
  const loader = new SurveyLandmarkLoader(new THREE.Scene(), new WorldCollider());
  const previousFetch = globalThis.fetch;
  let aborted = false;
  globalThis.fetch = async (_, init) => new Promise<Response>((_, reject) => {
    init?.signal?.addEventListener('abort', () => {
      aborted = true;
      reject(init.signal?.reason);
    });
  });
  try {
    const { landmarks } = parseLandmarkManifest([{ id: 'hall', x: 0, z: 0, model: 'hall.glb' }]);
    const result = await loader.loadEntries(landmarks, { budgetMs: 30 });
    assert.equal(aborted, true);
    assert.deepEqual(result.failed, ['hall']);
    assert.deepEqual(result.replacedIds, []);
    assert.equal(loader.group.children.length, 0);
  } finally {
    globalThis.fetch = previousFetch;
    loader.dispose();
  }
});

test('surveySnowCap: covers sky-exposed roofs and outdoor terraces while keeping indoor floors and signboards snow-free', () => {
  const root = new THREE.Group();
  const solidMat = new THREE.MeshStandardMaterial({ color: 0x6b7280 });
  const signMat = new THREE.MeshStandardMaterial({ map: new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1) });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xffcc66, emissive: new THREE.Color(0xff9933), emissiveIntensity: 0.9 });

  // 1) 室内外贯通的大底板（x∈[-6,6], z∈[-6,6], y=2）：中心 [-2,2]×[-2,2] 位于屋顶之下（室内），外圈为露空露台
  const terrace = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, 12), solidMat);
  terrace.position.set(0, 1.75, 0);
  // 2) 上方屋顶（x∈[-2,2], z∈[-2,2], 顶面 y=8）：完全露空，同时遮蔽正下方室内地面
  const roof = new THREE.Mesh(new THREE.BoxGeometry(4, 0.6, 4), solidMat);
  roof.position.set(0, 7.7, 0);
  // 3) 书法牌匾与发光灯笼（位于建筑外侧露空处，必须跳过不被雪覆盖）
  const signboard = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 0.2), signMat);
  signboard.position.set(10, 5, 0);
  const lantern = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), glowMat);
  lantern.position.set(-10, 5, 0);
  lantern.name = 'eave_glow';

  root.add(terrace, roof, signboard, lantern);
  const snowMesh = buildSurveyLandmarkSnowCap(root);
  assert.ok(snowMesh, 'should generate a winter snow cap mesh for sky-exposed surfaces');

  const pos = snowMesh.geometry.attributes.position;
  assert.ok(pos.count > 0, 'snow cap geometry must contain triangles');

  let roofSnowCount = 0;
  let outerTerraceSnowCount = 0;
  let indoorLeakCount = 0;
  let skippedPropSnowCount = 0;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > 7.9) roofSnowCount++;
    if (y >= 1.9 && y <= 3.0 && (Math.abs(x) > 2.5 || Math.abs(z) > 2.5)) outerTerraceSnowCount++;
    if (y >= 1.5 && y <= 4.0 && Math.abs(x) < 1.2 && Math.abs(z) < 1.2) indoorLeakCount++;
    if (Math.abs(x) > 8.0) skippedPropSnowCount++;
  }

  assert.ok(roofSnowCount > 0, 'upper roof top must receive snow');
  assert.ok(outerTerraceSnowCount > 0, 'sky-exposed outer terrace around roof must receive snow');
  assert.equal(indoorLeakCount, 0, 'indoor floor directly beneath roof must have zero snow leakage');
  assert.equal(skippedPropSnowCount, 0, 'textured signboards and emissive glow meshes must not be covered in snow');

  snowMesh.geometry.dispose();
  terrace.geometry.dispose();
  roof.geometry.dispose();
  signboard.geometry.dispose();
  lantern.geometry.dispose();
  solidMat.dispose();
  signMat.map?.dispose();
  signMat.dispose();
  glowMat.dispose();
});

test('SurveyLandmarkLoader: lazily builds auto winter snow caps for GLBs without embedded snow-cap meshes and toggles visibility', () => {
  const scene = new THREE.Scene();
  const collider = new WorldCollider();
  const loader = new SurveyLandmarkLoader(scene, collider);
  const { landmarks } = parseLandmarkManifest([
    { id: 'test_gate', x: 10, y: 2, z: -20, model: 'test_gate.glb' },
    { id: 'test_winter_mount', x: 30, y: 2, z: -20, model: 'test_winter_mount.glb' },
  ]);

  const makeBuilding = () => {
    const g = new THREE.Group();
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(6, 1, 4),
      new THREE.MeshStandardMaterial({ color: 0x55606e }),
    );
    roof.position.set(0, 5, 0);
    g.add(roof);
    return g;
  };

  try {
    // 1) 非冬季挂载：零预生成自动雪帽开销
    const b1 = makeBuilding();
    assert.equal(loader.mountLandmark(landmarks[0], b1), true);
    assert.equal(b1.getObjectByName('snow-cap-auto-test_gate'), undefined, 'auto snow cap should stay lazy outside winter');

    // 2) 切换冬季：惰性生成并显示自动雪帽
    loader.setWinter(true);
    const cap1 = b1.getObjectByName('snow-cap-auto-test_gate');
    assert.ok(cap1, 'switching to winter must generate auto snow cap for GLB without embedded snow-cap');
    assert.equal(cap1.visible, true);

    // 3) 冬季期间新流式挂载的地标：立即生成并显示雪帽
    const b2 = makeBuilding();
    assert.equal(loader.mountLandmark(landmarks[1], b2), true);
    const cap2 = b2.getObjectByName('snow-cap-auto-test_winter_mount');
    assert.ok(cap2, 'landmark mounted during winter must immediately build auto snow cap');
    assert.equal(cap2.visible, true);

    // 4) 切回非冬季：自动雪帽隐藏
    loader.setWinter(false);
    assert.equal(cap1.visible, false);
    assert.equal(cap2.visible, false);
  } finally {
    loader.dispose();
  }
});
