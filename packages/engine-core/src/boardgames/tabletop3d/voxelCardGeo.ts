import * as THREE from 'three';
import { Vox } from '../../legacy/voxel/vox.js';
import { keepAliveGeo, keepAliveMat } from './boardHelpers';

interface PlateSpec {
  geometry: THREE.PlaneGeometry;
  materialIndex: number;
}

/**
 * 将体素外壳（带阶梯削角与烘焙 AO 顶点色）与凹槽内的贴图面合并为单一索引 BufferGeometry。
 * 这样每张手牌或棋子仍为单一 THREE.Mesh，100% 兼容非递归 Raycaster 拾取与横划选牌。
 */
function combineVoxWithPlates(
  vox: any,
  nx: number,
  ny: number,
  nz: number,
  targetW: number,
  targetH: number,
  targetD: number,
  plates: PlateSpec[],
  jitter = 0.02,
): THREE.BufferGeometry {
  const shellGeo: THREE.BufferGeometry = vox.geometry(jitter);
  shellGeo.translate(-nx / 2, -ny / 2, -nz / 2);
  shellGeo.scale(targetW / nx, targetH / ny, targetD / nz);

  const shellPos = shellGeo.getAttribute('position') as THREE.BufferAttribute;
  const shellNor = shellGeo.getAttribute('normal') as THREE.BufferAttribute;
  const shellCol = shellGeo.getAttribute('color') as THREE.BufferAttribute;
  const shellIdx = shellGeo.getIndex()!;

  let totalVerts = shellPos.count;
  let totalIndices = shellIdx.count;
  for (const p of plates) {
    totalVerts += p.geometry.getAttribute('position').count;
    totalIndices += p.geometry.getIndex()!.count;
  }

  const posArr = new Float32Array(totalVerts * 3);
  const norArr = new Float32Array(totalVerts * 3);
  const colArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);
  const idxArr = totalVerts <= 65535 ? new Uint16Array(totalIndices) : new Uint32Array(totalIndices);

  posArr.set(shellPos.array as Float32Array, 0);
  norArr.set(shellNor.array as Float32Array, 0);
  colArr.set(shellCol.array as Float32Array, 0);
  for (let i = 0; i < shellIdx.count; i++) {
    idxArr[i] = shellIdx.getX(i);
  }

  const merged = new THREE.BufferGeometry();
  merged.addGroup(0, shellIdx.count, 0);

  let vOffset = shellPos.count;
  let iOffset = shellIdx.count;

  for (const p of plates) {
    const g = p.geometry;
    const pPos = g.getAttribute('position') as THREE.BufferAttribute;
    const pNor = g.getAttribute('normal') as THREE.BufferAttribute;
    const pUv = g.getAttribute('uv') as THREE.BufferAttribute;
    const pIdx = g.getIndex()!;

    posArr.set(pPos.array as Float32Array, vOffset * 3);
    norArr.set(pNor.array as Float32Array, vOffset * 3);
    uvArr.set(pUv.array as Float32Array, vOffset * 2);
    // 贴图牌面顶点色置纯白，保证贴图色彩不被 AO 压暗
    colArr.fill(1, vOffset * 3, (vOffset + pPos.count) * 3);

    for (let i = 0; i < pIdx.count; i++) {
      idxArr[iOffset + i] = pIdx.getX(i) + vOffset;
    }
    merged.addGroup(iOffset, pIdx.count, p.materialIndex);

    vOffset += pPos.count;
    iOffset += pIdx.count;
    g.dispose();
  }

  shellGeo.dispose();

  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norArr, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  merged.setIndex(new THREE.BufferAttribute(idxArr, 1));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return keepAliveGeo(merged);
}

// ============================================================================
// 1. 麻将：玉背竹榫 · 双层体素倒角牌壳 + 凹槽牌面 + 真点数体素骰子
// ============================================================================

const MJ_JADE_COLORS = [0x0d9468, 0x0f8a62, 0x129e70, 0x0b7d58];
const MJ_GOLD_SEAM = 0xd9a441;
const MJ_IVORY_COLORS = [0xfbf7ed, 0xf7f1e3, 0xf2ead6];

function jadeColor(x: number, y: number, z: number): number {
  return MJ_JADE_COLORS[Math.abs(x * 3 + y * 5 + z * 7) % MJ_JADE_COLORS.length];
}

function ivoryColor(x: number, y: number, z: number): number {
  return MJ_IVORY_COLORS[Math.abs(x * 2 + y * 3 + z * 5) % MJ_IVORY_COLORS.length];
}

function isCorner2D(a: number, b: number, na: number, nb: number): boolean {
  return (a === 0 || a === na - 1) && (b === 0 || b === nb - 1);
}

/**
 * 构建带体素削角与正面凹槽的麻将牌体：
 * - stackAxis = 'z'：立牌，-Z 为翠玉背，+Z 为象牙面（凹槽朝 +Z）
 * - stackAxis = 'y'：平放牌，-Y 为翠玉背，+Y 为象牙面（凹槽朝 +Y）
 */
function buildMahjongVoxelTile(
  w: number,
  h: number,
  d: number,
  stackAxis: 'y' | 'z',
  withPlate: boolean,
): THREE.BufferGeometry {
  const nx = 12;
  const ny = stackAxis === 'z' ? 18 : 7;
  const nz = stackAxis === 'z' ? 7 : 16;
  const v = new Vox();

  const totalT = stackAxis === 'z' ? nz : ny; // 7 层
  // 0..1 翠玉背，2 竹金细腰线，3..5 象牙主体，6 正面1格凸起外框（内凹槽底在 layer 5 顶面）
  for (let x = 0; x < nx; x++) {
    for (let y = 0; y < ny; y++) {
      for (let z = 0; z < nz; z++) {
        const u = x;
        const w2 = stackAxis === 'z' ? y : z;
        const nu = nx;
        const nw2 = stackAxis === 'z' ? ny : nz;
        const layer = stackAxis === 'z' ? z : y;

        // 四角体素削角（全程保留柔和阶梯）
        if (isCorner2D(u, w2, nu, nw2)) continue;
        // 背面边缘第 0 层多削一圈内角，制造温润玉背倒角
        const onOuterEdge = u === 0 || u === nu - 1 || w2 === 0 || w2 === nw2 - 1;
        const nearCorner =
          ((u <= 1 || u >= nu - 2) && (w2 === 0 || w2 === nw2 - 1)) ||
          ((w2 <= 1 || w2 >= nw2 - 2) && (u === 0 || u === nu - 1));
        if (layer === 0 && nearCorner) continue;

        // 顶层（layer === totalT - 1）仅保留 1 格边框形成真实 3D 内凹台面
        if (layer === totalT - 1 && !onOuterEdge) continue;

        let col: number;
        if (layer <= 1) col = jadeColor(x, y, z);
        else if (layer === 2) col = MJ_GOLD_SEAM;
        else col = ivoryColor(x, y, z);

        v.set(x, y, z, col);
      }
    }
  }

  if (!withPlate) {
    const geo: THREE.BufferGeometry = v.geometry(0.018);
    geo.translate(-nx / 2, -ny / 2, -nz / 2);
    geo.scale(w / nx, h / ny, d / nz);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return keepAliveGeo(geo);
  }

  const plates: PlateSpec[] = [];
  if (stackAxis === 'z') {
    const pw = ((nx - 2) / nx) * w;
    const ph = ((ny - 2) / ny) * h;
    // 内凹台面底在 voxel z = nz - 1，居中后为 (nz - 1 - nz/2) * (d/nz)
    const faceZ = ((nz - 1 - nz / 2) * d) / nz + 0.0006;
    const p = new THREE.PlaneGeometry(pw, ph);
    p.translate(0, 0, faceZ);
    plates.push({ geometry: p, materialIndex: 1 });
  } else {
    const pw = ((nx - 2) / nx) * w;
    const pd = ((nz - 2) / nz) * d;
    const faceY = ((ny - 1 - ny / 2) * h) / ny + 0.0006;
    const p = new THREE.PlaneGeometry(pw, pd);
    p.rotateX(-Math.PI / 2);
    p.translate(0, faceY, 0);
    plates.push({ geometry: p, materialIndex: 1 });
  }

  return combineVoxWithPlates(v, nx, ny, nz, w, h, d, plates, 0.018);
}

/** 牌墙双层共用标准体素砖（顶面翠玉、底面象牙） */
function buildMahjongWallTile(w: number, h: number, d: number): THREE.BufferGeometry {
  const nx = 10;
  const ny = 6;
  const nz = 14;
  const v = new Vox();
  for (let x = 0; x < nx; x++) {
    for (let y = 0; y < ny; y++) {
      for (let z = 0; z < nz; z++) {
        if (isCorner2D(x, z, nx, nz)) continue;
        const col = y >= 4 ? jadeColor(x, y, z) : y === 3 ? MJ_GOLD_SEAM : ivoryColor(x, y, z);
        v.set(x, y, z, col);
      }
    }
  }
  const geo: THREE.BufferGeometry = v.geometry(0.018);
  geo.translate(-nx / 2, -ny / 2, -nz / 2);
  geo.scale(w / nx, h / ny, d / nz);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return keepAliveGeo(geo);
}

/** 9×9×9 体素削角真点数骰子（1/4 朱砂红点，2/3/5/6 玄墨点，对面之和为 7） */
function buildVoxelDiceGeometry(size: number): THREE.BufferGeometry {
  const n = 9;
  const v = new Vox();
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) {
      for (let z = 0; z < n; z++) {
        const edgeCnt = (x === 0 || x === n - 1 ? 1 : 0) + (y === 0 || y === n - 1 ? 1 : 0) + (z === 0 || z === n - 1 ? 1 : 0);
        if (edgeCnt >= 2) continue; // 8 角 + 12 棱体素削角，留出 7×7 温润平面
        v.set(x, y, z, ivoryColor(x, y, z));
      }
    }
  }

  const carvePip = (px: number, py: number, pz: number, dx: number, dy: number, dz: number, color: number) => {
    v.del(px, py, pz);
    v.set(px - dx, py - dy, pz - dz, color);
  };

  const RED = 0xdc2626;
  const INK = 0x1e293b;

  // +Y = 1 (红)
  carvePip(4, 8, 4, 0, 1, 0, RED);
  // -Y = 6 (黑)
  for (const px of [2, 6]) {
    for (const pz of [2, 4, 6]) {
      carvePip(px, 0, pz, 0, -1, 0, INK);
    }
  }
  // +Z = 2 (黑)
  carvePip(2, 6, 8, 0, 0, 1, INK);
  carvePip(6, 2, 8, 0, 0, 1, INK);
  // -Z = 5 (黑)
  for (const [px, py] of [[2, 2], [6, 2], [4, 4], [2, 6], [6, 6]]) {
    carvePip(px, py, 0, 0, 0, -1, INK);
  }
  // +X = 3 (黑)
  carvePip(8, 2, 2, 1, 0, 0, INK);
  carvePip(8, 4, 4, 1, 0, 0, INK);
  carvePip(8, 6, 6, 1, 0, 0, INK);
  // -X = 4 (红)
  for (const [py, pz] of [[2, 2], [6, 2], [2, 6], [6, 6]]) {
    carvePip(0, py, pz, -1, 0, 0, RED);
  }

  const geo: THREE.BufferGeometry = v.geometry(0.015);
  geo.translate(-n / 2, -n / 2, -n / 2);
  geo.scale(size / n, size / n, size / n);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return keepAliveGeo(geo);
}

/** 麻将听牌提示：精致体素金灯笼（替代单调八面体） */
function buildVoxelTingLanternGeo(): THREE.BufferGeometry {
  const v = new Vox();
  // 中心 x,z in [-2..2], y in [0..6]
  v.set(0, 6, 0, 0xf59e0b);
  v.box(-1, 5, -1, 1, 5, 1, 0xd97706);
  v.box(-2, 2, -2, 2, 4, 2, (x: number, _y: number, z: number) =>
    Math.abs(x) === 2 && Math.abs(z) === 2 ? 0xf59e0b : 0xfef08a,
  );
  // 四角削角
  for (const sx of [-2, 2]) {
    for (const sz of [-2, 2]) {
      v.del(sx, 2, sz);
      v.del(sx, 4, sz);
    }
  }
  v.box(-1, 1, -1, 1, 1, 1, 0xd97706);
  v.set(0, 0, 0, 0xfde047);
  const geo: THREE.BufferGeometry = v.geometry(0.02);
  geo.translate(-0.5, -3.5, -0.5);
  geo.scale(0.0095, 0.0095, 0.0095);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return keepAliveGeo(geo);
}

/** 牌河最新出牌体素金标（倒悬阶梯体素晶锥） */
function buildVoxelRiverBeaconGeo(): THREE.BufferGeometry {
  const v = new Vox();
  v.box(-2, 5, -2, 2, 6, 2, 0xfde047);
  for (const sx of [-2, 2]) {
    for (const sz of [-2, 2]) {
      v.del(sx, 5, sz);
      v.del(sx, 6, sz);
    }
  }
  v.box(-1, 3, -1, 1, 4, 1, 0xfacc15);
  v.set(0, 1, 0, 0xfef08a);
  v.set(0, 2, 0, 0xfde047);
  v.set(0, 0, 0, 0xffffff);
  const geo: THREE.BufferGeometry = v.geometry(0.015);
  geo.translate(-0.5, -3.5, -0.5);
  geo.scale(0.018, 0.018, 0.018);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return keepAliveGeo(geo);
}

export const VOX_MJ_HERO_GEO = buildMahjongVoxelTile(0.124, 0.184, 0.082, 'z', true);
export const VOX_MJ_FLAT_GEO = buildMahjongVoxelTile(0.112, 0.066, 0.148, 'y', true);
export const VOX_MJ_AI_STAND_GEO = buildMahjongVoxelTile(0.126, 0.172, 0.074, 'z', false);
export const VOX_MJ_WALL_GEO = buildMahjongWallTile(0.105, 0.06, 0.138);
export const VOX_DICE_GEO = buildVoxelDiceGeometry(0.062);
export const VOX_TING_LANTERN_GEO = buildVoxelTingLanternGeo();
export const VOX_RIVER_BEACON_GEO = buildVoxelRiverBeaconGeo();

export const VOX_MJ_SHELL_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.24,
    metalness: 0.06,
  }),
);
export const VOX_MJ_HERO_SEL_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    color: 0xfffbeb,
    emissive: new THREE.Color(0xd97706),
    emissiveIntensity: 0.36,
    roughness: 0.2,
    metalness: 0.08,
  }),
);
export const VOX_DICE_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.22,
    metalness: 0.04,
  }),
);
export const VOX_TING_LANTERN_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 0.65,
    roughness: 0.2,
  }),
);
export const VOX_RIVER_BEACON_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.94,
  }),
);

// ============================================================================
// 2. 斗地主：体素切角厚卡（Voxel Corner-Cut Card）
// ============================================================================

const CARD_RIM_COLORS = [0xfaf5eb, 0xf3ecdc, 0xe8dec8];
const CARD_CORE_GOLD = 0xd6b87c;

function buildVoxelCard(
  w: number,
  h: number,
  d: number,
  stackAxis: 'y' | 'z',
): THREE.BufferGeometry {
  const nx = 24;
  const ny = stackAxis === 'z' ? 34 : 4;
  const nz = stackAxis === 'z' ? 4 : 34;
  const v = new Vox();

  const totalT = stackAxis === 'z' ? nz : ny; // 4 层：0=背框, 1..2=卡芯, 3=正框
  for (let x = 0; x < nx; x++) {
    for (let y = 0; y < ny; y++) {
      for (let z = 0; z < nz; z++) {
        const u = x;
        const w2 = stackAxis === 'z' ? y : z;
        const nu = nx;
        const nw2 = stackAxis === 'z' ? ny : nz;
        const layer = stackAxis === 'z' ? z : y;

        // 四角阶梯切角（仅切最外 1×1 角，保证 [1..nx-2] × [1..nw2-2] 矩形卡面完全落在实体卡芯内）
        if (isCorner2D(u, w2, nu, nw2)) continue;

        const onOuterEdge = u === 0 || u === nu - 1 || w2 === 0 || w2 === nw2 - 1;
        // 0 与 3 层仅保留外框形成细微体素凹槽
        if ((layer === 0 || layer === totalT - 1) && !onOuterEdge) continue;

        const col =
          layer === 1 || layer === 2
            ? onOuterEdge
              ? CARD_CORE_GOLD
              : 0xfefcf7
            : CARD_RIM_COLORS[Math.abs(u + w2) % CARD_RIM_COLORS.length];
        v.set(x, y, z, col);
      }
    }
  }

  const plates: PlateSpec[] = [];
  if (stackAxis === 'z') {
    const pw = ((nx - 2) / nx) * w;
    const ph = ((ny - 2) / ny) * h;
    const frontZ = ((nz - 1 - nz / 2) * d) / nz + 0.0005;
    const backZ = ((1 - nz / 2) * d) / nz - 0.0005;

    const pFront = new THREE.PlaneGeometry(pw, ph);
    pFront.translate(0, 0, frontZ);
    const pBack = new THREE.PlaneGeometry(pw, ph);
    pBack.rotateY(Math.PI);
    pBack.translate(0, 0, backZ);

    plates.push({ geometry: pFront, materialIndex: 1 }, { geometry: pBack, materialIndex: 2 });
  } else {
    const pw = ((nx - 2) / nx) * w;
    const pd = ((nz - 2) / nz) * d;
    const topY = ((ny - 1 - ny / 2) * h) / ny + 0.0005;
    const botY = ((1 - ny / 2) * h) / ny - 0.0005;

    const pTop = new THREE.PlaneGeometry(pw, pd);
    pTop.rotateX(-Math.PI / 2);
    pTop.translate(0, topY, 0);

    const pBot = new THREE.PlaneGeometry(pw, pd);
    pBot.rotateX(Math.PI / 2);
    pBot.translate(0, botY, 0);

    plates.push({ geometry: pTop, materialIndex: 1 }, { geometry: pBot, materialIndex: 2 });
  }

  return combineVoxWithPlates(v, nx, ny, nz, w, h, d, plates, 0.012);
}

export const VOX_CARD_HERO_GEO = buildVoxelCard(0.244, 0.348, 0.012, 'z');
export const VOX_CARD_FLAT_GEO = buildVoxelCard(0.24, 0.012, 0.34, 'y');
export const VOX_CARD_AI_GEO = buildVoxelCard(0.19, 0.27, 0.011, 'z');

export const VOX_CARD_RIM_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.32,
    metalness: 0.06,
  }),
);
export const VOX_CARD_SEL_RIM_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    color: 0xfef08a,
    emissive: new THREE.Color(0xd97706),
    emissiveIntensity: 0.48,
    roughness: 0.22,
    metalness: 0.14,
  }),
);

// ============================================================================
// 3. 狮虎兽（4×4 盲翻斗兽暗棋）：乌檀鎏金防窥体素方牌
// ============================================================================

function buildVoxelJungleBlock(sizeXZ: number, height: number): THREE.BufferGeometry {
  const nx = 14;
  const ny = 5;
  const nz = 14;
  const v = new Vox();

  for (let x = 0; x < nx; x++) {
    for (let y = 0; y < ny; y++) {
      for (let z = 0; z < nz; z++) {
        // 严守防窥：红蓝双方共用完全相同的乌檀木 + 鎏金四角包钉体素壳！
        if (isCorner2D(x, z, nx, nz)) continue;
        const onBorder = x === 0 || x === nx - 1 || z === 0 || z === nz - 1;
        if ((y === 0 || y === ny - 1) && !onBorder) continue;

        const isGoldCorner =
          (x <= 2 || x >= nx - 3) &&
          (z <= 2 || z >= nz - 3) &&
          onBorder &&
          (y === 0 || y === ny - 1 || y === 2);

        const col = isGoldCorner
          ? 0xeab308
          : y === 2 && onBorder
            ? 0x92400e
            : (x + y + z) % 2 === 0
              ? 0x2c1d12
              : 0x3b2516;
        v.set(x, y, z, col);
      }
    }
  }

  const pSize = ((nx - 2) / nx) * sizeXZ;
  const topY = ((ny - 1 - ny / 2) * height) / ny + 0.0006;
  const botY = ((1 - ny / 2) * height) / ny - 0.0006;

  // +Y 正面神兽纹理
  const pTop = new THREE.PlaneGeometry(pSize, pSize);
  pTop.rotateX(-Math.PI / 2);
  pTop.translate(0, topY, 0);

  // -Y 盲牌背面：暗牌未翻开时 mesh.rotation.z = Math.PI 翻转 180°，
  // 需绕 Y 再转 180° 使经 rotation.z = PI 后「兽」字与回纹完全正立不镜像！
  const pBot = new THREE.PlaneGeometry(pSize, pSize);
  pBot.rotateX(Math.PI / 2);
  pBot.rotateY(Math.PI);
  pBot.translate(0, botY, 0);

  return combineVoxWithPlates(
    v,
    nx,
    ny,
    nz,
    sizeXZ,
    height,
    sizeXZ,
    [
      { geometry: pTop, materialIndex: 1 },
      { geometry: pBot, materialIndex: 2 },
    ],
    0.02,
  );
}

export const VOX_JUNGLE_BLOCK_GEO = buildVoxelJungleBlock(0.45, 0.102);
export const VOX_JUNGLE_DEAD_GEO = buildVoxelJungleBlock(0.24, 0.06);

export const VOX_JUNGLE_SHELL_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.32,
    metalness: 0.24,
  }),
);

// ============================================================================
// 4. 体素紫檀鎏金立牌架 & 斗地主青玉底牌托匣
// ============================================================================

const VOX_WOOD_SHARED_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.36,
    metalness: 0.18,
  }),
);

let cachedRackBaseGeo: THREE.BufferGeometry | null = null;
let cachedRackCapGeo: THREE.BufferGeometry | null = null;
let cachedKittyTrayGeo: THREE.BufferGeometry | null = null;

function getVoxelRackCapGeo(): THREE.BufferGeometry {
  if (cachedRackCapGeo) return cachedRackCapGeo;
  const v = new Vox();
  v.box(0, 0, 0, 2, 2, 4, (x: number, y: number, z: number) =>
    y === 2 || z === 4 ? 0xf4c44e : (x + z) % 2 === 0 ? 0x451a03 : 0x5c2408,
  );
  v.box(0, 1, 3, 2, 3, 4, 0xf4c44e);
  const geo: THREE.BufferGeometry = v.geometry(0.02);
  geo.translate(-1.5, -1.5, -2.5);
  geo.scale(0.028, 0.024, 0.032);
  geo.computeBoundingSphere();
  cachedRackCapGeo = keepAliveGeo(geo);
  return cachedRackCapGeo;
}

function getVoxelRackBaseGeo(): THREE.BufferGeometry {
  if (cachedRackBaseGeo) return cachedRackBaseGeo;
  const v = new Vox();
  // 可水平拉伸的紫檀木槽体素条（x=0..15, y=0..2, z=0..4）
  v.box(0, 0, 0, 15, 1, 4, (x: number, _y: number, z: number) => ((x + z) % 2 === 0 ? 0x451a03 : 0x572207));
  v.box(0, 2, 3, 15, 2, 4, 0xeab308); // 前缘鎏金阶梯压条
  v.box(0, 2, 0, 15, 2, 0, 0x3b1503); // 后挡背脊
  const geo: THREE.BufferGeometry = v.geometry(0.015);
  geo.translate(-8, -1, -2.5);
  geo.scale(1 / 16, 0.024, 0.03);
  geo.computeBoundingSphere();
  cachedRackBaseGeo = keepAliveGeo(geo);
  return cachedRackBaseGeo;
}

/** 创建紫檀鎏金体素立牌架（中心位于 local (0,0,0)） */
export function buildVoxelRackMesh(length: number): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(getVoxelRackBaseGeo(), VOX_WOOD_SHARED_MAT);
  body.scale.x = length;
  g.add(body);

  const capGeo = getVoxelRackCapGeo();
  const leftCap = new THREE.Mesh(capGeo, VOX_WOOD_SHARED_MAT);
  leftCap.position.set(-length / 2 - 0.025, 0.01, 0);
  const rightCap = new THREE.Mesh(capGeo, VOX_WOOD_SHARED_MAT);
  rightCap.position.set(length / 2 + 0.025, 0.01, 0);
  g.add(leftCap, rightCap);
  return g;
}

/** 斗地主桌面正北 3 张地主底牌的青玉鎏金体素浅托盘 */
export function buildVoxelKittyTrayMesh(): THREE.Mesh {
  if (!cachedKittyTrayGeo) {
    const nx = 32;
    const ny = 3;
    const nz = 14;
    const v = new Vox();
    for (let x = 0; x < nx; x++) {
      for (let y = 0; y < ny; y++) {
        for (let z = 0; z < nz; z++) {
          if (isCorner2D(x, z, nx, nz)) continue;
          const border = x === 0 || x === nx - 1 || z === 0 || z === nz - 1;
          if (y === 2 && !border) continue;
          const isDivider = y === 1 && (x === 10 || x === 21);
          const col =
            y === 2 || isDivider
              ? 0xf4c44e
              : y === 0
                ? 0x3b2012
                : (x + z) % 2 === 0
                  ? 0x0f5132
                  : 0x13653f;
          v.set(x, y, z, col);
        }
      }
    }
    const geo: THREE.BufferGeometry = v.geometry(0.018);
    geo.translate(-nx / 2, -ny / 2, -nz / 2);
    geo.scale(0.98 / nx, 0.036 / ny, 0.44 / nz);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    cachedKittyTrayGeo = keepAliveGeo(geo);
  }
  return new THREE.Mesh(cachedKittyTrayGeo, VOX_WOOD_SHARED_MAT);
}
