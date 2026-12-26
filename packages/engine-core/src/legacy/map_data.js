// 济南大明湖 4.0 —— 基于 OpenStreetMap 真实矢量地图数据（1 方块 = 1 米，平面布局 1:1）
// 原点 (0, 0) = 历下亭真实 GPS (36.67419°N, 117.02029°E)，+X 为正东，+Z 为正南
import { OSM_DATA } from './osm_data.js';
import { GATES } from './gates.js';

// Phase 1 护城河外扩画布留边（完整包住西护城河 -921、东护城河 964、北护城河 -439 及两岸滨河步道）
const PAD_W = 60;
const PAD_E = 40;
const PAD_N = 20;
const PAD_S = 20;
const GRID_MIN_X = OSM_DATA.minX - PAD_W; // -960
const GRID_MAX_X = OSM_DATA.maxX + PAD_E; // 1000
const GRID_MIN_Z = OSM_DATA.minZ - PAD_N; // -480
const GRID_MAX_Z = OSM_DATA.maxZ + PAD_S; // 380

export const WORLD = {
  MIN_X: GRID_MIN_X,
  MAX_X: GRID_MAX_X,
  MIN_Z: GRID_MIN_Z,
  MAX_Z: GRID_MAX_Z,
  WATER_Y: 0,
  CHUNK_SIZE: 48,
};

export const TERRAIN = {
  WATER: 0,
  STONE_BANK: 1,
  WALKWAY: 2,
  ROAD: 3,
  GRASS: 4,
  PLAZA: 5,
  ISLAND: 6,
};

// 启动时解码 RLE 压缩的 1m 真实 OSM 地形表，并嵌入护城河外扩画布（实现 O(1) 极速地形查询）
const OSM_W = OSM_DATA.w;
const OSM_H = OSM_DATA.h;
const W = GRID_MAX_X - GRID_MIN_X;
const H = GRID_MAX_Z - GRID_MIN_Z;
const GRID = new Uint8Array(W * H);
GRID.fill(TERRAIN.GRASS);
{
  const rle = OSM_DATA.rle;
  let osmIdx = 0;
  for (let i = 0; i < rle.length; i += 2) {
    const val = rle[i];
    let rem = rle[i + 1];
    while (rem > 0) {
      const oz = Math.floor(osmIdx / OSM_W);
      const ox = osmIdx - oz * OSM_W;
      const run = Math.min(rem, OSM_W - ox);
      const dst = (oz + PAD_N) * W + (ox + PAD_W);
      GRID.fill(val, dst, dst + run);
      osmIdx += run;
      rem -= run;
    }
  }
}

// 遐园院内“还绿于园”：清除 OSM 原生把整个庭院标成的大片浅白水泥广场，改以绿草浓荫与蜿蜒曲径通幽小径串联各景
{
  const xMin = Math.max(0, -416 - GRID_MIN_X);
  const xMax = Math.min(W - 1, -315 - GRID_MIN_X);
  const zMin = Math.max(0, 151 - GRID_MIN_Z);
  const zMax = Math.min(H - 1, 246 - GRID_MIN_Z);
  for (let gz = zMin; gz <= zMax; gz++) {
    const row = gz * W;
    for (let gx = xMin; gx <= xMax; gx++) {
      const t = GRID[row + gx];
      if (t === TERRAIN.PLAZA || t === TERRAIN.WALKWAY) {
        GRID[row + gx] = TERRAIN.GRASS;
      }
    }
  }
  // 勾勒曲径通幽青石小径（1.4~1.8m 宽，自然婉转避让假山与水面，四季自动随地形贴图换装）
  const paintGardenPath = (pts, hw = 1.35) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[i + 1];
      const dx = x2 - x1, dz = z2 - z1;
      const len2 = dx * dx + dz * dz || 1;
      const minX = Math.max(0, Math.floor(Math.min(x1, x2) - hw - 1) - GRID_MIN_X);
      const maxX = Math.min(W - 1, Math.ceil(Math.max(x1, x2) + hw + 1) - GRID_MIN_X);
      const minZ = Math.max(0, Math.floor(Math.min(z1, z2) - hw - 1) - GRID_MIN_Z);
      const maxZ = Math.min(H - 1, Math.ceil(Math.max(z1, z2) + hw + 1) - GRID_MIN_Z);
      for (let gz = minZ; gz <= maxZ; gz++) {
        const wz = gz + GRID_MIN_Z + 0.5;
        const row = gz * W;
        for (let gx = minX; gx <= maxX; gx++) {
          if (GRID[row + gx] !== TERRAIN.GRASS) continue;
          const wx = gx + GRID_MIN_X + 0.5;
          const t = Math.max(0, Math.min(1, ((wx - x1) * dx + (wz - z1) * dz) / len2));
          const d = Math.hypot(wx - (x1 + t * dx), wz - (z1 + t * dz));
          if (d <= hw) GRID[row + gx] = TERRAIN.WALKWAY;
        }
      }
    }
  };
  // 东门绕迎门假山南北双幽径 → 读书堂中庭
  paintGardenPath([[-315, 194], [-320, 193], [-324, 187.5], [-334, 188.5], [-348, 192.5], [-363, 192]], 1.35);
  paintGardenPath([[-320, 195.5], [-323, 202.5], [-335, 204], [-348, 200], [-362, 195]], 1.25);
  // 读书堂中庭 → 荷塘亲水台、苍碧亭山径与明漪舫石板桥
  paintGardenPath([[-369, 198], [-368, 206], [-364, 212], [-359, 215.5]], 1.35);
  paintGardenPath([[-354, 215.5], [-346, 216], [-340, 222], [-344, 227]], 1.2);
  paintGardenPath([[-365, 214], [-375, 215], [-382, 219], [-388, 221]], 1.25);
  // 读书堂中庭 → 风雅月洞门平拱桥 & 玉佩桥东岸
  paintGardenPath([[-374, 195], [-378, 201], [-383, 204.5]], 1.25);
  paintGardenPath([[-371, 186], [-374, 179], [-382.5, 174.5]], 1.25);
  // 读书堂中庭 → 抱璧堂中轴石桥 & 北门（直连北侧沿湖主步道）与浩然亭曲径
  paintGardenPath([[-369, 186], [-369, 171]], 1.45);
  paintGardenPath([[-369, 162], [-357, 159.5], [-344.5, 158.5], [-344.5, 141.5]], 1.45);
  paintGardenPath([[-344.5, 158.5], [-333, 159.5], [-324, 157.5]], 1.25);
}

// 补通真实细支流水道 + 大明湖外围西/北/东三面护城河（坐标严格对齐 OpenStreetMap 实景矢量）
const EXTRA_CANALS = [
  { pts: [[-408, -271], [-406.6, -284.6], [-400, -302], [-390.1, -318.5], [-388, -324]], hw: 2.6 }, // 双桥引水溪
  { pts: [[130.1, -343.5], [130.1, -333.5]], hw: 3.0 },                                            // 北极阁西侧荷池桥下贯通口（清除桥下残留 1m 步道条）
  { pts: [[448.5, -14], [450.5, -4.5], [456, 3], [460, 8]], hw: 3.0 },                             // 芦花桥下南北贯通水道（疏通南端收窄断流口）
  { pts: [[-686, 192], [-679.7, 194.7], [-672, 199]], hw: 4.0 },                                   // 西南岸玉涵桥下入湖水湾
  { pts: [[-122, 327.8], [-78.3, 327.8], [-43, 329.5]], hw: 2.2 },                                 // 南门外百花洲引水古渠
  { pts: [[-844, 101], [-845, 38], [-845, 7]], hw: 2.0 },                                          // 西岸龙泉池引水春溪（北接实景西岸通航渠）
  // 西岸通航渠（按 OSM way 189540205 实景归位，净宽 10m，西接西护城河、东入主湖；湖西桥/烟波桥跨其上）
  { pts: [[-921.3, -0.3], [-905.2, -9.4], [-886.9, -13.3], [-872.4, -7.1], [-864.7, 6.0], [-834.8, 7.5], [-815.3, 5.2]], hw: 5.0 },
  { pts: [[-838, 113], [-833, 116], [-818, 116]], hw: 4.6 },                                         // 龙泉池东邻·柳岸桥锦鲤水湾
  // 遐园玉带河：自明漪舫北水池沿金丝榭东侧北流，正中贯通平拱石小桥、玉佩桥与抱璧堂前中轴石桥，绕至浩然亭西麓
  { pts: [[-387.5, 224.5], [-387.5, 170.5], [-383.5, 166.5], [-369, 166.5], [-342, 164], [-335, 155], [-333, 149]], hw: 2.2 },
  // 遐园明漪舫北临水池及荷塘西连通水道
  { pts: [[-391.5, 224.5], [-370, 224.5]], hw: 2.6 },
  // ====== Phase 1：大明湖西 / 北 / 东三面实景护城河 ======
  // 1) 西护城河（OSM way 31781499 + 1135328918 + 1135328917 + 580886007，净宽 12m，含两岸滨河步道）
  {
    pts: [
      [-909.4, 378.0], [-909.4, 344.1], [-902.4, 330.7], [-909.3, 319.9],
      [-909.0, 279.7], [-908.9, 265.6], [-910.3, 192.5], [-921.3, -0.3],
      [-915.8, -25.9], [-905.6, -47.0], [-845.5, -133.5], [-820.2, -172.4],
      [-799.2, -213.3], [-786.8, -275.0], [-783.8, -296.6], [-777.7, -311.0],
    ],
    hw: 6.0,
    walkway: 3.0,
  },
  // 2) 北护城河（OSM 西圩子壕 1414368077 + 北门段 189023852 + 东门段 189540204/1142035534，净宽 10m）
  {
    pts: [
      [-777.7, -311.0], [-738.4, -340.4], [-701.3, -360.0], [-667.9, -372.9],
      [-630.4, -381.5], [-594.0, -383.8], [-512.9, -383.1], [-343.5, -389.2],
      [-260.0, -404.3], [-233.7, -419.5], [-194.0, -419.2], [-143.5, -429.2],
      [-68.3, -435.9], [-21.6, -436.7], [35.4, -438.8], [100.2, -438.4],
      [201.9, -436.5], [320.8, -433.7], [397.8, -430.8], [444.0, -429.1],
      [512.5, -424.5], [542.5, -421.7], [572.2, -417.9], [658.5, -409.0],
      [687.4, -406.3], [719.3, -403.4], [755.5, -400.0],
    ],
    hw: 5.0,
    walkway: 2.5,
  },
  // 3) 东泺河出口段（OSM way 596871253，东北角汇合北/东护城河北泄）
  { pts: [[755.5, -400.0], [757.5, -478.0]], hw: 5.5, walkway: 2.5 },
  // 4) 汇波楼北水门泄洪渠（OSM way 1142033272..1142035533，穿汇波水门桥与汇波楼北泄入北护城河）
  {
    pts: [[383.8, -317.5], [378.9, -337.3], [379.6, -353.0], [380.2, -366.3], [385.9, -388.4], [390.6, -406.9], [397.8, -430.8]],
    hw: 4.0,
  },
  // 5) 东护城河（OSM way 193052945 + 580886008，净宽 12m，含两岸滨河步道）
  {
    pts: [
      [898.0, 378.0], [906.3, 355.0], [920.3, 342.5], [909.9, 324.8],
      [901.5, 312.3], [909.8, 229.7], [914.8, 183.6], [933.8, 141.7],
      [948.0, 111.7], [964.0, 78.0], [957.3, 17.8], [918.3, -34.4],
      [913.5, -43.8], [862.6, -143.4], [755.0, -361.0], [755.5, -400.0],
    ],
    hw: 6.0,
    walkway: 3.0,
  },
  // 6) 东护城河通航入湖渠（OSM way 189540202 + 1135328923..26，净宽 10m，穿黑虎泉北路桥直连小东湖）
  {
    pts: [[913.5, -43.8], [896.4, -36.5], [875.0, -24.8], [855.4, -15.1], [834.0, -4.5]],
    hw: 5.0,
  },
];

const EXTRA_CANAL_POLYS = [];
function carveAllExtraCanals() {
  const carveSegment = (x1, z1, x2, z2, hw, walkway = 0) => {
    const pad = hw + 1 + walkway;
    const minX = Math.max(0, Math.floor(Math.min(x1, x2) - pad) - GRID_MIN_X);
    const maxX = Math.min(W - 1, Math.ceil(Math.max(x1, x2) + pad) - GRID_MIN_X);
    const minZ = Math.max(0, Math.floor(Math.min(z1, z2) - pad) - GRID_MIN_Z);
    const maxZ = Math.min(H - 1, Math.ceil(Math.max(z1, z2) + pad) - GRID_MIN_Z);
    const dx = x2 - x1, dz = z2 - z1;
    const len2 = dx * dx + dz * dz + 1e-9;
    for (let gz = minZ; gz <= maxZ; gz++) {
      const wz = gz + GRID_MIN_Z + 0.5;
      const row = gz * W;
      for (let gx = minX; gx <= maxX; gx++) {
        const wx = gx + GRID_MIN_X + 0.5;
        const t = Math.max(0, Math.min(1, ((wx - x1) * dx + (wz - z1) * dz) / len2));
        const d = Math.hypot(wx - (x1 + t * dx), wz - (z1 + t * dz));
        if (d <= hw) {
          GRID[row + gx] = TERRAIN.WATER;
        } else if (d <= hw + 1.0 && GRID[row + gx] === TERRAIN.GRASS) {
          GRID[row + gx] = TERRAIN.STONE_BANK;
        } else if (walkway > 0 && d <= hw + 1.0 + walkway && GRID[row + gx] === TERRAIN.GRASS) {
          GRID[row + gx] = TERRAIN.WALKWAY;
        }
      }
    }
  };

  for (const c of EXTRA_CANALS) {
    const leftSide = [];
    const rightSide = [];
    for (let i = 0; i < c.pts.length - 1; i++) {
      const [x1, z1] = c.pts[i];
      const [x2, z2] = c.pts[i + 1];
      carveSegment(x1, z1, x2, z2, c.hw, c.walkway || 0);
      const len = Math.hypot(x2 - x1, z2 - z1) || 1;
      const nx = -(z2 - z1) / len, nz = (x2 - x1) / len;
      if (i === 0) {
        leftSide.push([x1 + nx * c.hw, z1 + nz * c.hw]);
        rightSide.push([x1 - nx * c.hw, z1 - nz * c.hw]);
      }
      leftSide.push([x2 + nx * c.hw, z2 + nz * c.hw]);
      rightSide.push([x2 - nx * c.hw, z2 - nz * c.hw]);
    }
    EXTRA_CANAL_POLYS.push([...leftSide, ...rightSide.reverse()]);
  }

  // 清除九曲亭白石入水曲桥旁 OSM 栅格化残余的灰砖凸舌（z=49..62 归还开阔水域，使岸线平整并由白石曲桥凌波直连九曲亭）
  for (let wz = 49; wz <= 62; wz++) {
    const gz = wz - GRID_MIN_Z;
    if (gz < 0 || gz >= H) continue;
    const row = gz * W;
    for (let wx = -526; wx <= -512; wx++) {
      const gx = wx - GRID_MIN_X;
      if (gx >= 0 && gx < W) GRID[row + gx] = TERRAIN.WATER;
    }
  }
}

const CALIBRATED_WATER_POLYS = OSM_DATA.waterPolys.map((poly, idx) => {
  if (idx === 1) {
    const overrides = new Map([
      ['681.2,-297.7', [681.2, -288.0]],
      ['644.4,-303.3', [644.4, -291.5]],
      ['612.3,-300.2', [612.3, -289.5]],
      ['594.3,-301.1', [594.3, -290.0]],
      ['832.5,22', [824.0, 18.0]],
      ['845.3,7.2', [835.0, 4.0]],
      ['844.6,-16.8', [834.0, -18.0]],
    ]);
    return poly.map((pt) => overrides.get(`${pt[0]},${pt[1]}`) || pt);
  }
  if (idx === 2) {
    return [
      [-595.2, 210.1], [-532.3, 213.3], [-467.3, 222.4], [-404.2, 233.6],
      [-459.2, 257.6], [-511.5, 234.7], [-558.2, 249.2], [-592.1, 245.3],
      [-595.2, 224.0], [-595.2, 210.1],
    ];
  }
  return poly;
});

// 按 0.5m 天地图正射影像逐岛校准的 14 座湖心洲岛平面偏移量（下标严格对应 OSM_DATA.islandPolys）
export const ISLAND_IMAGERY_OFFSETS = [
  [2, 2],    // #0 翠柳屏岛（四棵柳岛）
  [-4, 0],   // #1 湖心岛（环波亭岛）
  [0, 0],    // #2 历下亭岛（全图 GPS 原点基准，保持不动）
  [-2, 2],   // #3 北洋洲
  [2, 2],    // #4 葭芦洲（曾堤东）
  [-1, 1],   // #5 生态鸟岛（曾堤西）
  [-2, -2],  // #6 汇泉岛
  [-3, -2],  // #7 司家荷塘 · 芙蕖小洲
  [-2, 2],   // #8 小南岛（湖居岛）
  [-4, 1],   // #9 小东湖心 · 鸥鹭洲
  [1, -1],   // #10 小东湖东湾 · 东北洲
  [-2, 1],   // #11 小东湖东湾 · 西北洲
  [-2, -2],  // #12 小东湖东湾 · 南洲
  [-1, -3],  // #13 稼轩南池 · 听荷小洲
];

export const ISLAND_POLYS = OSM_DATA.islandPolys.map((poly, i) => {
  const [dx, dz] = ISLAND_IMAGERY_OFFSETS[i] || [0, 0];
  return dx === 0 && dz === 0 ? poly : poly.map(([x, z]) => [x + dx, z + dz]);
});

{
  const pointInPoly = (x, z, poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0];
      const zi = poly[i][1];
      const xj = poly[j][0];
      const zj = poly[j][1];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
        inside = !inside;
      }
    }
    return inside;
  };

  const polyBox = (poly, pad = 0) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const [px, pz] = poly[i];
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    return {
      x0: Math.max(0, Math.floor(minX - pad) - GRID_MIN_X),
      x1: Math.min(W - 1, Math.ceil(maxX + pad) - GRID_MIN_X),
      z0: Math.max(0, Math.floor(minZ - pad) - GRID_MIN_Z),
      z1: Math.min(H - 1, Math.ceil(maxZ + pad) - GRID_MIN_Z),
    };
  };

  const shiftedIndices = [];
  for (let i = 0; i < OSM_DATA.islandPolys.length; i++) {
    const [dx, dz] = ISLAND_IMAGERY_OFFSETS[i] || [0, 0];
    if (dx !== 0 || dz !== 0) shiftedIndices.push(i);
  }

  // 先修正外环主湖岸线失真段（w1 小东湖北岸/东南角 & w2 稼轩南池西尾翼），再执行洲岛重栅格化
  for (const wi of [1, 2]) {
    const oldPoly = OSM_DATA.waterPolys[wi];
    const b = polyBox(oldPoly, 2);
    for (let gz = b.z0; gz <= b.z1; gz++) {
      const wz = gz + GRID_MIN_Z + 0.5;
      const row = gz * W;
      for (let gx = b.x0; gx <= b.x1; gx++) {
        const wx = gx + GRID_MIN_X + 0.5;
        const idx = row + gx;
        const t = GRID[idx];
        if ((t === TERRAIN.WATER || t === TERRAIN.STONE_BANK) &&
            !CALIBRATED_WATER_POLYS.some((p) => pointInPoly(wx, wz, p))) {
          GRID[idx] = TERRAIN.GRASS;
        }
      }
    }
    const shoreCells = [];
    for (let gz = b.z0; gz <= b.z1; gz++) {
      const row = gz * W;
      for (let gx = b.x0; gx <= b.x1; gx++) {
        const idx = row + gx;
        if (GRID[idx] !== TERRAIN.GRASS) continue;
        const touchesWater =
          (gx > 0 && GRID[idx - 1] === TERRAIN.WATER) ||
          (gx + 1 < W && GRID[idx + 1] === TERRAIN.WATER) ||
          (gz > 0 && GRID[idx - W] === TERRAIN.WATER) ||
          (gz + 1 < H && GRID[idx + W] === TERRAIN.WATER);
        if (touchesWater) shoreCells.push(idx);
      }
    }
    for (const idx of shoreCells) {
      GRID[idx] = TERRAIN.STONE_BANK;
    }
  }

  // 第一遍：先标记旧岛包围盒外的大陆格，再安全擦除旧岛栅格
  const mainlandCells = new Set();
  for (const i of shiftedIndices) {
    const oldPoly = OSM_DATA.islandPolys[i];
    const b = polyBox(oldPoly, 3);
    for (let gz = b.z0; gz <= b.z1; gz++) {
      const wz = gz + GRID_MIN_Z + 0.5;
      const row = gz * W;
      for (let gx = b.x0; gx <= b.x1; gx++) {
        const wx = gx + GRID_MIN_X + 0.5;
        const t = GRID[row + gx];
        if (
          (t === TERRAIN.GRASS || t === TERRAIN.ROAD || t === TERRAIN.PLAZA || t === TERRAIN.WALKWAY) &&
          !pointInPoly(wx, wz, oldPoly)
        ) {
          mainlandCells.add(row + gx);
        }
      }
    }
  }

  for (const i of shiftedIndices) {
    const oldPoly = OSM_DATA.islandPolys[i];
    const b = polyBox(oldPoly, 3);
    for (let gz = b.z0; gz <= b.z1; gz++) {
      const wz = gz + GRID_MIN_Z + 0.5;
      const row = gz * W;
      for (let gx = b.x0; gx <= b.x1; gx++) {
        const wx = gx + GRID_MIN_X + 0.5;
        const idx = row + gx;
        const t = GRID[idx];
        if (pointInPoly(wx, wz, oldPoly) || t === TERRAIN.ISLAND) {
          GRID[idx] = TERRAIN.WATER;
        } else if (t === TERRAIN.STONE_BANK) {
          let nearMainland = false;
          for (let dz = -1; dz <= 1 && !nearMainland; dz++) {
            const nz = gz + dz;
            if (nz < 0 || nz >= H) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = gx + dx;
              if (nx >= 0 && nx < W && mainlandCells.has(nz * W + nx)) {
                nearMainland = true;
                break;
              }
            }
          }
          if (!nearMainland) GRID[idx] = TERRAIN.WATER;
        }
      }
    }
  }

  // 第二遍：将平移后的 13 座岛屿重新写入 1m 地形格
  for (const i of shiftedIndices) {
    const newPoly = ISLAND_POLYS[i];
    const b = polyBox(newPoly, 1);
    for (let gz = b.z0; gz <= b.z1; gz++) {
      const wz = gz + GRID_MIN_Z + 0.5;
      const row = gz * W;
      for (let gx = b.x0; gx <= b.x1; gx++) {
        const wx = gx + GRID_MIN_X + 0.5;
        if (pointInPoly(wx, wz, newPoly)) {
          GRID[row + gx] = TERRAIN.ISLAND;
        }
      }
    }
  }

  // 第三遍：为新岛屿生成 1m 亲水石驳岸外缘
  const bankCells = [];
  for (const i of shiftedIndices) {
    const b = polyBox(ISLAND_POLYS[i], 1);
    for (let gz = b.z0; gz <= b.z1; gz++) {
      const row = gz * W;
      for (let gx = b.x0; gx <= b.x1; gx++) {
        const idx = row + gx;
        if (GRID[idx] !== TERRAIN.ISLAND) continue;
        const touchesWater =
          (gx > 0 && GRID[idx - 1] === TERRAIN.WATER) ||
          (gx + 1 < W && GRID[idx + 1] === TERRAIN.WATER) ||
          (gz > 0 && GRID[idx - W] === TERRAIN.WATER) ||
          (gz + 1 < H && GRID[idx + W] === TERRAIN.WATER);
        if (touchesWater) bankCells.push(idx);
      }
    }
  }
  for (const idx of bankCells) {
    GRID[idx] = TERRAIN.STONE_BANK;
  }
}

// 在外湖岸线修正与洲岛重栅格化之后统一开挖支流与三面护城河，防止 w1 包围盒误擦东护城河北段！
carveAllExtraCanals();

// 西南岸影像采点 SW04/05 定位水榭及曲桥转角，岸端接现有陆地。
export const OUXIANG_XIE_POSITION = [-793, 179];
export const OUXIANG_BRIDGE_PATH = [
  [-826, 191], [-809, 191], [-809, 183], [-804, 183], [-804, 179], [-801, 179],
];

// 西北岸环湖路沿海底世界北侧通过。铺装、小地图和观光车共用绕行段。
const OCEAN_APPROACH = [[-699, -256], [-686, -264], [-676, -265], [-655, -265]];

const SOUTHWEST_WALKWAYS = [
  [
    [-874, 242], [-870, 229], [-866, 216], [-862, 205], [-862, 195],
    [-854, 197], [-841, 199], [-831, 196], ...OUXIANG_BRIDGE_PATH,
  ],
  [[-831, 196], [-830, 213], [-828, 226], [-821, 237]],
  // 西岸沿湖主步/车道：由曲桥岸端北接柳岸桥、烟波桥并汇入北段环湖路
  [[-831, 196], [-824, 185], [-824, 166], [-824, 92], [-821, 61], [-821, -4]],
  // 湖西桥（实景 x=-867, z=-3..12）南北岸接驳步道：与烟波桥形成跨通航渠环线
  [[-821, 18], [-867, 18], [-867, -10], [-821, -10]],
];

// 门内外铺装绕过词碑南侧，在曲桥岸端与沿湖支路相接。仅调整已有陆地。
for (const line of [...SOUTHWEST_WALKWAYS, OCEAN_APPROACH]) {
  const halfWidth = 2.5;
  for (let i = 1; i < line.length; i++) {
    const [x1, z1] = line[i - 1];
    const [x2, z2] = line[i];
    for (let z = Math.floor(Math.min(z1, z2) - halfWidth); z <= Math.ceil(Math.max(z1, z2) + halfWidth); z++) {
      const gz = z - GRID_MIN_Z;
      if (gz < 0 || gz >= H) continue;
      for (let x = Math.floor(Math.min(x1, x2) - halfWidth); x <= Math.ceil(Math.max(x1, x2) + halfWidth); x++) {
        const gx = x - GRID_MIN_X;
        if (gx < 0 || gx >= W) continue;
        const index = gz * W + gx;
        const type = GRID[index];
        if (type !== TERRAIN.GRASS && type !== TERRAIN.STONE_BANK) continue;
        if (distToSegment(x + 0.5, z + 0.5, x1, z1, x2, z2).dist <= halfWidth) {
          GRID[index] = TERRAIN.WALKWAY;
        }
      }
    }
  }
}

// 供小地图直接渲染的真实水体（含修剪后外湖轮廓与补通支流）、14 座岛屿、真实建筑基底与全部园内主干道
export const WATER_POLYS = [...CALIBRATED_WATER_POLYS, ...EXTRA_CANAL_POLYS];
const scenicRoads = OSM_DATA.roadLines.map(line => {
  const i = line.findIndex(([x, z]) => x === -663.9 && z === -262.2);
  return i < 0 ? line : [...line.slice(0, i), ...OCEAN_APPROACH, ...line.slice(i + 1)];
});
export const ROAD_LINES = [...scenicRoads, ...SOUTHWEST_WALKWAYS];
export const BUILDING_POLYS = OSM_DATA.buildingPolys || [];
// 取天地图 EPSG:4326 影像中清晰可见的石桥面横断，校准桥轴的东西、南北平移（米）。
const BRIDGE_IMAGERY_OFFSETS = new Map([
  ['玉带桥', [1.2, 4.1]],
  ['鹊华桥', [-1.8, 0.3]],
  ['鹊华路', [3.9, -0.2]],
  ['芙蓉桥', [0.0, -2.4]],
  ['幼安桥', [2.2, 0.0]],
  ['南丰桥', [1.2, 0.0]],
  ['秋柳桥', [-1.2, 0.0]],
  ['藕香桥', [0.0, -1.8]],
]);
const isBambooHarborBridge = (b) => b.name === '鹊华路' && Math.abs(b.x1 - 554.7) < 1 && Math.abs(b.z1 + 292.1) < 1;
// 剔除遐园旱地重影廊桥段，并认领七桥风月中的「水西桥」与西岸跨渠「湖西桥」（补齐当代全部七桥名录！）
export const BRIDGES = [
  ...OSM_DATA.bridges
    .filter((b) => b.style !== 'corridor')
    .map((b) => {
      if (b.name === '园内拱桥' && Math.abs(b.x1 - 372) < 3 && Math.abs(b.z1 - 48) < 3) {
        return { ...b, name: '梅溪桥' };
      }
      // 老舍纪念馆南侧的水西桥，和水街以东的梅溪桥分别命名。
      if (b.name === '园内拱桥' && Math.abs(b.x1 - 236) < 2 && Math.abs(b.z1 - 170) < 2) {
        return { ...b, name: '水西桥' };
      }
      if (b.name === '齐鲁桥') {
        // I 区实景核查：应为「齐音桥」（得名于明·王象春《齐音》）
        return { ...b, name: '齐音桥' };
      }
      if (b.name === '正谊桥') {
        // I 区实景核查：正谊桥为景区最高单孔石拱桥（单侧 25 级台阶）
        return { ...b, arch: 3.4 };
      }
      if (b.name === '柳烟桥') {
        // I 区实景核查：平坦细长的石板桥
        return { ...b, arch: 0.45 };
      }
      if (b.name === '兰青桥') {
        // I 区实景核查：矮桥身石桥
        return { ...b, arch: 0.6 };
      }
      if (b.style === 'zigzag_wood' && Math.abs(b.x1 + 519) < 8) {
        // J 区实景核查：稼轩祠北侧七曲石桥（直连藕亭/九曲亭）
        return { ...b, name: '七曲石桥' };
      }
      if (b.name === '双桥') {
        // C 区实景核查：铁公祠双桥为双排四孔低平石板桥+桥下水闸，非高拱桥
        return { ...b, arch: 0.35 };
      }
      if (b.name === '幼安桥') {
        // 西南岸经典石拱桥：恢复饱满单孔圆弧石拱桥型，顺接西南岸主环路
        const [dx, dz] = BRIDGE_IMAGERY_OFFSETS.get('幼安桥') || [0, 0];
        return { ...b, style: 'arch', x1: b.x1 + dx, z1: b.z1 + dz, x2: b.x2 + dx, z2: b.z2 + dz, arch: 2.6 };
      }
      if (b.name === '玉涵桥') {
        // 西南岸石拱桥：抬升拱矢高呈现清晰半月拱券
        return { ...b, style: 'arch', arch: 2.4 };
      }
      const bambooHarbor = isBambooHarborBridge(b);
      const offset = b.name !== '鹊华路' || bambooHarbor ? BRIDGE_IMAGERY_OFFSETS.get(b.name) : undefined;
      if (offset) {
        const [dx, dz] = offset;
        // 竹港清风桥保留已校验的游船净空；芙蓉桥按影像石桥实宽 5.6m 校准。
        return {
          ...b, x1: b.x1 + dx, z1: b.z1 + dz, x2: b.x2 + dx, z2: b.z2 + dz,
          width: b.name === '芙蓉桥' ? 5.6 : b.width,
          arch: bambooHarbor ? 3 : b.arch,
        };
      }
      return b;
    }),
  {
    // 湖西桥（最西端、按 OSM way 577161524 + B 区实景档案 03~06）：平缓单孔低拱（三桥中最低平，桥面近直，非高半圆拱、非纯平梁），青灰条石栏板蓝漆题字，跨窄通航渠接西护城河。
    name: '湖西桥',
    style: 'arch',
    x1: -867,
    z1: -10,
    x2: -867,
    z2: 13,
    width: 4.8,
    arch: 1.05,
  },
  {
    // 烟波桥（柳岸桥之北、B 区实景档案 07~10）：西岸三桥中拱势最明显的中型单孔拱（仍非浑圆满月拱），条石桥台、镂空长方栏板与石阶黄色防滑条，中线对齐西岸环湖主道 (x=-821)。
    name: '烟波桥',
    style: 'arch',
    x1: -821,
    z1: -2,
    x2: -821,
    z2: 14,
    width: 6.5,
    arch: 2.1,
  },
  {
    // 柳岸桥（西南门内沿湖岸北行、龙泉池东邻、A 区实景档案 03~07）：跨龙泉池东侧锦鲤水湾入湖口，体量小巧的单孔圆拱桥，桥拱与水潭倒影合成圆月。
    name: '柳岸桥',
    style: 'arch',
    x1: -824,
    z1: 109,
    x2: -824,
    z2: 123,
    width: 4.4,
    arch: 1.65,
  },
  // ====== Phase 1 护城河跨河桥梁（严格按 OSM 实景桥位） ======
  {
    name: '明湖西路桥',
    style: 'arch',
    x1: -921,
    z1: 216,
    x2: -899,
    z2: 216,
    width: 7.2,
    arch: 2.0,
  },
  {
    name: '东门鹊华路护城河桥',
    style: 'arch',
    x1: 527.7,
    z1: -415.0,
    x2: 527.7,
    z2: -431.0,
    width: 7.2,
    arch: 2.0,
  },
  {
    name: '黑虎泉北路桥',
    style: 'arch',
    x1: 892,
    z1: -43,
    x2: 880,
    z2: -17,
    width: 7.2,
    arch: 2.4,
  },
  {
    name: '东门桥',
    style: 'arch',
    x1: 944,
    z1: 28,
    x2: 972,
    z2: 16,
    width: 7.2,
    arch: 2.2,
  },
  {
    name: '山大南路桥',
    style: 'arch',
    x1: 894,
    z1: 255,
    x2: 922,
    z2: 255,
    width: 7.2,
    arch: 2.2,
  },
];

const bambooHarborBridge = BRIDGES.find((b) => b.name === '鹊华路' && b.arch === 3);
const quehuaBridge = BRIDGES.find((b) => b.name === '鹊华桥');
const youanBridge = BRIDGES.find((b) => b.name === '幼安桥');

// 小东湖东湾三联芳洲原木栈桥单一真值源（供 landmarks_full.js 与 minimapRenderer.ts 共用）
export const XIAODONGHU_BOARDWALKS = [
  [811, -80, 797, -80],
  [774, -79, 764, -79],
  [759, -47, 768, -40],
];

// 真实大明湖环湖观光车闭环主干道（基于 OSM 真实道路栅格校准：0 无桥跨水、0 擦碰桥栏与古建，中线精准过桥！）
export const RING_ROAD = [
  [569, -69], [585, -85], [583, -145], [579, -167], [561, -213], [559, -258],
  [bambooHarborBridge.x2, bambooHarborBridge.z2], [bambooHarborBridge.x1, bambooHarborBridge.z1],
  [557, -319], [547, -329], [547, -337], [531, -353], [401, -351],
  [396, -356], [391, -356], [377, -356], [372, -359], [307, -359], [283, -339], [263, -335],
  [255, -364], [225, -371], [191, -364], [189, -325], [127, -325], [109, -321], [93, -337],
  [58, -337], [39, -325], [7, -323], [-23, -337], [-31, -345], [-31, -363],
  [-41, -383], [-59, -391], [-79, -391], [-87, -407], [-133, -407], [-189, -399], [-215, -389],
  [-247, -389], [-257, -379], [-293, -361], [-325, -353], [-353, -323], [-365, -317],
  [-384.4, -317], [-395.9, -320.1], [-419, -327], [-485, -337], [-581, -337], [-585, -329], [-585, -285],
  [-601, -273], ...[...OCEAN_APPROACH].reverse(), [-729, -245], [-777, -145], [-813, -53],
  [-815, -11], [-821, -3], [-821, 61], [-824, 91], [-824, 130], [-823, 233], [-819, 237],
  [-729, 237], [-689, 213], [-679, 219], [-663, 219], [-653, 227], [-637, 227],
  [-629, 233], [-617, 233], [-603, 247], [-603, 255], [-609, 261], [-609, 273],
  [-507, 279], [-491, 267], [-491, 261], [youanBridge.x2, youanBridge.z2], [youanBridge.x1, youanBridge.z1], [-479, 179],
  [-499, 159], [-505, 159], [-513, 151], [-513, 143], [-503, 139], [-465, 139],
  [-459, 143], [-309, 141], [-308, 152], [-306, 178], [-297, 235], [-287, 239], [-233, 243],
  [-219, 251], [-195, 249], [-179, 243], [-113, 187], [-75, 177], [-69, 183],
  [-69, 219], [-75, 229], [-75, 253], [-69, 259], [-67, 269], [-19, 269],
  [1, 259], [29, 259], [33, 255], [65, 253], [117, 253], [155, 243],
  [169, 243], [219, 219], [262, 216], [303, 213], [341, 205], [370, 191], [397, 177], [445, 167],
  [459, 165], [525, 152], [575, 142], [609, 135], [615, 129], [615, 107], [623, 97], [623, 89],
  [613, 77], [quehuaBridge.x2, quehuaBridge.z2], [quehuaBridge.x1, quehuaBridge.z1], [605, 3], [599, -5], [599, -17],
  [593, -27], [589, -59], [571, -67],
];

// 主湖双层「明湖画舫」100% 纯开阔深水闭环样条控制点（全航程水深岸距 >= 14m，且依次贴近南门/司家/历下亭码头 <= 20.5m 可直接登船！）
export const CRUISE_MAIN_PATH = [
  [155, -155], [40, -172], [-110, -172], [-240, -168],
  [-390, -172], [-460, -110], [-450, -15], [-345, 25],
  [-245, 108], [-218, 149], [-185, 118], [-82, 88],
  [2, 122], [-30, 82], [-58, 15],
  [-86, -68], [35, -88], [145, -100],
];

// 小东湖「鹊华画舫」100% 纯开阔深水闭环样条控制点（全航程岸距 >= 13m，且依次贴近超然楼码头与小东湖码头 <= 19m 可登船！）
export const CRUISE_EAST_PATH = [
  [655, -148], [692, -135], [708, -75], [705, -25], [694, 12], [685, -45], [645, -100],
];

// 构建弧长均匀参数化的闭合 Catmull-Rom 平滑样条采样器
export function buildCatmullSpline(points, samples = 480) {
  const n = points.length;
  const evalPt = (u) => {
    const wrapped = ((u % n) + n) % n;
    const i = Math.floor(wrapped);
    const t = wrapped - i;
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    const t2 = t * t, t3 = t2 * t;
    const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
    const z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
    return [x, z];
  };

  const lut = [];
  let total = 0;
  let prev = evalPt(0);
  for (let s = 1; s <= samples; s++) {
    const cur = evalPt((s / samples) * n);
    const len = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
    lut.push({ x0: prev[0], z0: prev[1], x1: cur[0], z1: cur[1], len, start: total });
    total += len;
    prev = cur;
  }

  return {
    total,
    sample(dist) {
      const d = ((dist % total) + total) % total;
      let lo = 0, hi = lut.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (lut[mid].start + lut[mid].len < d) lo = mid + 1;
        else hi = mid;
      }
      const seg = lut[lo];
      const t = (d - seg.start) / (seg.len + 1e-9);
      const x = seg.x0 + (seg.x1 - seg.x0) * t;
      const z = seg.z0 + (seg.z1 - seg.z0) * t;
      const yaw = -Math.atan2(seg.z1 - seg.z0, seg.x1 - seg.x0);
      return { x, z, yaw };
    },
  };
}

// 荷花塘分布区域（全部精准落在真实 OSM 水域内！）
export const LOTUS_ZONES = [
  { x: -694, z: -234, r: 10, smallPond: true }, // 海底世界西侧荷区
  { x: -638, z: -242, r: 9, smallPond: true },  // 亭阁东侧水湾
  { x: -460, z: -185, r: 62 },  // 铁公祠小沧浪大片荷塘
  { x: -310, z: 105, r: 54 },   // 南门与翠柳屏南湾荷塘
  { x: -160, z: -200, r: 58 },  // 北岸荷花荡
  { x: 135, z: -195, r: 54 },   // 北极阁南荷塘
  { x: 75, z: 95, r: 42 },      // 司家码头西侧荷塘（避开秋柳园陆地）
  { x: 320, z: -155, r: 46 },   // 超然楼西侧荷塘（圆心移至纯水域，90% 水面覆盖）
  { x: 678, z: -115, r: 44 },   // 小东湖荷花荡（移至开阔东湖水域）
  { x: -358, z: 223, r: 14, smallPond: true }, // 遐园荷塘浮水睡莲与荷花（春夏秋绽放、冬季随冰面隐去）
];

// 游船码头（真实 OSM GPS 位置）
export const DOCKS = [
  { id: 'chaoran_dock', name: '超然楼码头', x: 626, z: -100, boatX: 642, boatZ: -100 },
  { id: 'sijia_dock', name: '司家码头', x: 2, z: 142, boatX: 2, boatZ: 126 },
  { id: 'lixia_dock', name: '历下亭码头', x: -38, z: 14, boatX: -54, boatZ: 14 },
  { id: 'south_dock', name: '南门码头', x: -218, z: 168, boatX: -218, boatZ: 152 },
  { id: 'north_dock', name: '北极阁码头', x: 176, z: -294, boatX: 176, boatZ: -276 },
  { id: 'tiegong_dock', name: '铁公祠码头', x: -532, z: -261, boatX: -532, boatZ: -245 },
  { id: 'jiaxuan_dock', name: '稼轩祠码头', x: -478, z: 76, boatX: -478, boatZ: 60 },
  { id: 'huxi_dock', name: '湖西码头', x: -788, z: -48, boatX: -772, boatZ: -48 },
  { id: 'playground_dock', name: '游乐园码头', x: -738, z: -205, boatX: -724, boatZ: -205 },
  { id: 'east_dock', name: '小东湖游船码头', x: 706, z: 25, boatX: 692, boatZ: 18 },
];

// 21 处大明湖核心地标（基于 OpenStreetMap 真实 GPS 投影坐标）
export const LANDMARKS = [
  {
    id: 'chaoran', name: '超然楼', tag: '江北第一楼',
    x: 512, z: -70, spawnX: 558, spawnZ: -70, spawnYaw: -Math.PI / 2,
    poem: '高 51.7 米七层重檐歇山顶，西望老区主湖，东临鹊华路与小东湖，有“江北第一楼”之誉。',
    built: true,
  },
  {
    id: 'lixia', name: '历下亭', tag: '湖心名亭',
    x: 0, z: 0, spawnX: -22, spawnZ: 1, spawnYaw: Math.PI / 2,
    poem: '“海右此亭古，济南名士多。”——杜甫《陪李北海宴历下亭》（历下亭岛真实中心）',
    built: true,
  },
  {
    id: 'huxin', name: '湖心亭 · 环波亭', tag: '魔方棋牌馆',
    x: -242, z: -69, spawnX: -239.5, spawnZ: -58, spawnYaw: Math.PI + 0.15,
    poem: '湖心孤岛双层重檐名亭，一层设 3D 星核魔方棋牌馆，二层 360° 观景露台可揽全湖烟波。',
    built: true,
  },
  {
    id: 'tianxin', name: '天心水面亭', tag: '湖心六角亭',
    x: 117, z: -15, spawnX: 126, spawnZ: -7, spawnYaw: Math.PI * 0.75,
    poem: '“月到天心处，风来水面时。”——历下亭东侧湖心小岛六角青瓦名亭，四面碧波环绕。',
    built: true,
  },
  {
    id: 'quehua', name: '鹊华广场 · 鹊华桥', tag: '小东湖核心',
    x: 612, z: 94, spawnX: 612, spawnZ: 114, spawnYaw: Math.PI,
    poem: '五孔联拱鹊华桥与南端石坊（南题“众泉汇流”、北题“鹊华烟雨”），北望小东湖与超然楼东立面。',
    built: true,
  },
  {
    id: 'shuiyunju', name: '水云居 · 小东湖', tag: '东湖水韵',
    x: 766, z: -155, spawnX: 736, spawnZ: -155, spawnYaw: Math.PI / 2,
    poem: '超然楼东侧小东湖东岸水榭园林，湖面开阔静谧，观光与泛舟绝佳去处。',
    built: true,
  },
  {
    id: 'laoshe', name: '老舍纪念馆', tag: '济南的冬天',
    x: 235, z: 142, spawnX: 235, spawnZ: 162, spawnYaw: Math.PI,
    poem: '“济南的冬天是响晴的。”——位于大明湖南岸东南侧的古朴四合院纪念馆。',
    built: true,
  },
  {
    id: 'qiuliu', name: '秋柳人家 · 秋柳园', tag: '渔洋诗韵',
    x: 274, z: 18, spawnX: 252, spawnZ: 18, spawnYaw: Math.PI / 2,
    poem: '清代诗宗王士禛《秋柳诗》纪念园林，毗邻老舍纪念馆与七桥风月水系。',
    built: true,
  },
  {
    id: 'sijia', name: '司家码头', tag: '南岸古码头',
    x: 2, z: 142, spawnX: 2, spawnZ: 158, spawnYaw: Math.PI,
    poem: '南岸正对历下亭的历史古渡码头，可由此登船泛舟直达湖心历下亭。',
    built: true,
  },
  {
    id: 'mingchang', name: '明昌钟亭', tag: '金代古钟',
    x: 355, z: -331, spawnX: 355, spawnZ: -314, spawnYaw: Math.PI,
    poem: '南丰祠内晏公台上的四角重檐八柱古钟亭，内悬金代明昌年间所铸龙钮八卦古铁钟，为明湖古景之一。',
    built: true,
  },
  {
    id: 'southgate', name: '大明湖南门', tag: '百花洲入口',
    x: -217, z: 278, spawnX: -217, spawnZ: 294, spawnYaw: Math.PI,
    poem: '“丹坊耀日”五间六柱七楼黄琉璃瓦大牌坊，西侧立清嘉庆《大眀湖》古碑，南临百花洲与曲水亭街，北望历下亭。',
    built: true,
  },
  {
    id: 'xiayuan', name: '遐园', tag: '济南第一庭院',
    x: -368, z: 198, spawnX: -304, spawnZ: 194, spawnYaw: -Math.PI / 2,
    poem: '“济南第一庭院”遐园，白墙灰瓦东门迎客、门外立罗正钧篆书石碣，园内聚浩然亭、苍碧亭、明漪舫、玉佩桥、金丝榭与抱璧堂国学讲堂，西连尼山书院与山东省图书馆旧址奎虚书藏。',
    built: true,
  },
  {
    id: 'jiaxuan', name: '稼轩祠', tag: '西南岸词祠',
    x: -525, z: 106, spawnX: -525, spawnZ: 84, spawnYaw: 0,
    poem: '“众里寻他千百度，蓦然回首，那人却在，灯火阑珊处。”——纪念济南词人辛弃疾。',
    built: true,
  },
  {
    id: 'ferris', name: '大明湖游乐园', tag: '多人欢乐乐园',
    x: -762, z: -243, spawnX: -747, spawnZ: -243, spawnYaw: -Math.PI / 2,
    poem: '西北岸集旋转摩天轮、梦幻旋转木马、彩虹三滑道滑滑梯、泉城飞龙过山车与明湖海盗船于一体的多人欢乐游乐园，紧邻游乐园码头与泉水叮铛车站。',
    built: true,
  },
  {
    id: 'yuhe', name: '湖畔雨荷', tag: '北岸花灯',
    x: 32, z: -336, spawnX: 32, spawnZ: -322, spawnYaw: Math.PI,
    poem: '北岸“湖畔雨荷”巨型古风花灯，毗邻明湖宝鼎与明湖楼，夜色亮灯尤为动人。',
    built: true,
  },
  {
    id: 'minghuju', name: '明湖居', tag: '老残游记戏楼',
    x: 154, z: 156, spawnX: 150, spawnZ: 130, spawnYaw: 0,
    poem: '“恍如由傲来峰西面，攀登泰山的景象。”——刘鹗《老残游记》白妞说书经典名楼。',
    built: true,
  },
  {
    id: 'tiegongci', name: '铁公祠 · 小沧浪', tag: '荷柳水榭',
    x: -529, z: -291, spawnX: -540, spawnZ: -263, spawnYaw: Math.PI - 0.37,
    poem: '“四面荷花三面柳，一城山色半城湖。”——位于大明湖西北岸的园林名胜。',
    built: true,
  },
  {
    id: 'northgate', name: '大明湖北门', tag: '明湖北路',
    x: -60, z: -421, spawnX: -60, spawnZ: -428, spawnYaw: 0,
    poem: '青砖灰石仿古城墙半圆券拱门，顶列雉堞城垛，门前双石狮雄踞，外接北门护城河桥，内邻明湖楼与北极阁。',
    built: true,
  },
  {
    id: 'beijige', name: '北极阁', tag: '俯瞰全湖',
    x: 161, z: -355, spawnX: 161, spawnZ: -328, spawnYaw: Math.PI,
    poem: '位于大明湖北岸偏东高台之上，始建于元代，登台可俯瞰全湖风光。',
    built: true,
  },
  {
    id: 'nanfengci', name: '南丰祠 · 藕神祠', tag: '曾巩与清照',
    x: 317, z: -316, spawnX: 317, spawnZ: -292, spawnYaw: Math.PI,
    poem: '“争渡，争渡，惊起一滩鸥鹭。”——北岸曾堤旁纪念曾巩的南丰祠，东侧相邻为纪念李清照的藕神祠。',
    built: true,
  },
  {
    id: 'huibolou', name: '汇波楼', tag: '汇波晚照',
    x: 389, z: -383, spawnX: 395, spawnZ: -350, spawnYaw: Math.PI + 0.18,
    poem: '位于东北角古城墙上，夕阳西照、波光潋滟，为济南八景“汇波晚照”所在。',
    built: true,
  },
  {
    id: 'eastgate', name: '大明湖东门', tag: '东北主入口',
    x: 519, z: -382, spawnX: 532, spawnZ: -382, spawnYaw: -Math.PI / 2,
    poem: '大明湖东北侧主入口，朝东正对鹊华路北广场，五间六柱满绘彩画小青瓦大门与绿球灌木迎客，悬舒同题红底金字「大明湖」匾。',
    built: true,
  },
  {
    id: 'qifeng', name: '七桥风月', tag: '新区水韵',
    x: 372, z: 66, spawnX: 372, spawnZ: 82, spawnYaw: Math.PI,
    poem: '汇聚鹊华、百花、芙蓉、水西、湖西、北池、秋柳七座景观名桥，串联老区与小东湖水系。',
    built: true,
  },
  {
    id: 'ocean_world', name: '济南海底世界', tag: '西北岸临水 · 湖中有海',
    // 导航标记指向岸上门槛，亭阁中心在其南侧 5m，传送点留在环湖路。
    x: -665.5, z: -255.5, spawnX: -665.5, spawnZ: -265, spawnYaw: 0,
    poem: '坐落于大明湖西北岸，毗邻游乐园。从北侧环湖路向南，沿红毯走进伸向荷塘的三重檐八角亭，穿过亭阁便是海底展馆。馆内汇集 15 米拱形海底隧道、美人鱼剧场、梦幻莲花水母宫、活珊瑚与淡水展区，登梯可至上层海狮剧场、鳄鱼池与人鱼同乐露台。',
    built: true,
  },
  {
    id: 'kuixu', name: '奎虚书藏', tag: '省图旧址',
    x: -444, z: 174, spawnX: -412, spawnZ: 173, spawnYaw: -Math.PI / 2,
    poem: '山东省图书馆旧址，紧邻遐园西侧，中西合璧青砖红瓦藏书楼，书香古韵犹存。',
    built: true,
  },
  {
    id: 'minghulou', name: '明湖楼', tag: '北岸名楼',
    x: -116, z: -361, spawnX: -116, spawnZ: -336, spawnYaw: Math.PI,
    poem: '大明湖北门西侧临湖古建名楼，凭栏南望湖光山色尽收眼底。',
    built: true,
  },
  {
    id: 'minghu_ding', name: '明湖宝鼎', tag: '北门铜鼎',
    x: -58, z: -368, spawnX: -58, spawnZ: -350, spawnYaw: Math.PI,
    poem: '矗立于大明湖北门广场的青铜三足宝鼎，庄严古朴，为北岸中轴迎宾地标。',
    built: true,
  },
  {
    id: 'zhenhulou', name: '枕湖楼', tag: '南岸古楼',
    x: -106, z: 228, spawnX: -106, spawnZ: 254, spawnYaw: Math.PI,
    poem: '坐落于大明湖南岸东偏的临湖重檐名楼，近水而建，晨昏倒影清雅如画。',
    built: true,
  },
  {
    id: 'pingyuanlou', name: '平远楼', tag: '东北湖楼',
    x: 499, z: -327, spawnX: 499, spawnZ: -302, spawnYaw: Math.PI,
    poem: '大明湖东北岸临水高楼，近东门与汇波楼，远眺平湖烟波浩渺。',
    built: true,
  },
  {
    id: 'quehuaju', name: '鹊华居', tag: '小东湖茶榭',
    x: 681, z: 93, spawnX: 656, spawnZ: 93, spawnYaw: Math.PI / 2,
    poem: '小东湖南岸临水茶榭，紧邻鹊华桥东侧，品茗观桥别具韵致。',
    built: true,
  },
  {
    id: 'mingchang_stele', name: '钟楼台基遗址', tag: '古城遗迹',
    x: 165.5, z: 212.5, spawnX: 165.5, spawnZ: 193, spawnYaw: 0,
    poem: '明湖居南侧的钟楼寺台基遗址，石碑铭记济南古城千年钟声旧事。',
    built: true,
  },
];

// 自动将 js/gates.js 中的全部入口大门同步为可传送地标（单一真值源，避免坐标多处维护）
{
  const byId = new Map(LANDMARKS.map((lm) => [lm.id, lm]));
  for (const g of GATES) {
    const entry = {
      id: g.id,
      name: g.name,
      tag: g.tag,
      x: g.x,
      z: g.z,
      spawnX: g.spawnX,
      spawnZ: g.spawnZ,
      spawnYaw: g.spawnYaw,
      poem: g.poem,
      built: true,
      isGate: true,
    };
    if (byId.has(g.id)) {
      Object.assign(byId.get(g.id), entry);
    } else {
      LANDMARKS.push(entry);
    }
  }
}

// ====== 几何与 O(1) 真实 OSM 地形查询 ======

export function distToSegment(x, z, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1;
  const len2 = dx * dx + dz * dz + 1e-9;
  let t = ((x - x1) * dx + (z - z1) * dz) / len2;
  const clamped = Math.max(0, Math.min(1, t));
  const px = x1 + clamped * dx, pz = z1 + clamped * dz;
  return { dist: Math.hypot(x - px, z - pz), t: clamped, rawT: t };
}

// 桥梁 32m 空间网格索引（整数键 O(1) 查询，零字符串/临时对象分配！）
const BRIDGE_CELL = 32;
const BRIDGE_GRID = new Map();
function bridgeCellKey(cx, cz) {
  return (cx + 32768) * 65536 + (cz + 32768);
}
for (let i = 0; i < BRIDGES.length; i++) {
  const b = BRIDGES[i];
  const halfW = Math.max(2, Math.floor(b.width / 2)) + 0.55;
  const pad = halfW + 2.0;
  const x0 = Math.floor((Math.min(b.x1, b.x2) - pad) / BRIDGE_CELL);
  const x1 = Math.floor((Math.max(b.x1, b.x2) + pad) / BRIDGE_CELL);
  const z0 = Math.floor((Math.min(b.z1, b.z2) - pad) / BRIDGE_CELL);
  const z1 = Math.floor((Math.max(b.z1, b.z2) + pad) / BRIDGE_CELL);
  for (let cx = x0; cx <= x1; cx++) {
    for (let cz = z0; cz <= z1; cz++) {
      const k = bridgeCellKey(cx, cz);
      let arr = BRIDGE_GRID.get(k);
      if (!arr) { arr = []; BRIDGE_GRID.set(k, arr); }
      arr.push(b);
    }
  }
}

export function getBridgeHeight(x, z) {
  const bucket = BRIDGE_GRID.get(bridgeCellKey(Math.floor(x / BRIDGE_CELL), Math.floor(z / BRIDGE_CELL)));
  if (!bucket) return null;
  for (let i = 0; i < bucket.length; i++) {
    const b = bucket[i];
    const dx = b.x2 - b.x1;
    const dz = b.z2 - b.z1;
    const len2 = dx * dx + dz * dz + 1e-9;
    const rawT = ((x - b.x1) * dx + (z - b.z1) * dz) / len2;
    if (rawT < -0.02 || rawT > 1.02) continue;
    const clamped = rawT < 0 ? 0 : (rawT > 1 ? 1 : rawT);
    const px = b.x1 + clamped * dx;
    const pz = b.z1 + clamped * dz;
    const halfW = Math.max(2, Math.floor(b.width / 2)) + 0.55;
    const ox = x - px;
    const oz = z - pz;
    if (ox * ox + oz * oz <= halfW * halfW) {
      return bridgeDeckHeight(b, clamped);
    }
  }
  return null;
}

export function bridgeDeckHeight(bridge, t) {
  return 2 + Math.sin(t * Math.PI) * bridge.arch;
}

// ====== 全湖 2m 精度双向水岸有符号距离场与全量程陆地离水距离表（4ms 预计算）======
const SDF_STEP = 2;
const SDF_W = Math.ceil(W / SDF_STEP);
const SDF_H = Math.ceil(H / SDF_STEP);
const SHORE_SDF = new Uint8Array(SDF_W * SDF_H);
const LAND_WATER_DIST = new Uint8Array(SDF_W * SDF_H); // 陆地格到最近真实水体的实际米数（0..255m）
{
  const N = SDF_W * SDF_H;
  const INF = 30000;
  const dWater = new Uint16Array(N); // 水像素到最近陆地的距离
  const dLand = new Uint16Array(N);  // 陆地像素到最近水体的距离
  for (let sz = 0; sz < SDF_H; sz++) {
    const gz = Math.min(H - 1, sz * SDF_STEP);
    const gz1 = Math.min(H - 1, gz + 1);
    const gRow = gz * W;
    const gRow1 = gz1 * W;
    const sRow = sz * SDF_W;
    for (let sx = 0; sx < SDF_W; sx++) {
      const gx = Math.min(W - 1, sx * SDF_STEP);
      const gx1 = Math.min(W - 1, gx + 1);
      // 2×2 细支流优先保留判定：若 2×2 子块中至少 2 格为水或本格为水，确保窄水渠绝不被降采样吞掉
      const wCnt =
        (GRID[gRow + gx] === TERRAIN.WATER ? 1 : 0) +
        (GRID[gRow + gx1] === TERRAIN.WATER ? 1 : 0) +
        (GRID[gRow1 + gx] === TERRAIN.WATER ? 1 : 0) +
        (GRID[gRow1 + gx1] === TERRAIN.WATER ? 1 : 0);
      const isW = wCnt >= 2 || GRID[gRow + gx] === TERRAIN.WATER;
      dWater[sRow + sx] = isW ? INF : 0;
      dLand[sRow + sx] = isW ? 0 : INF;
    }
  }
  const chamfer2D = (arr) => {
    for (let z = 0; z < SDF_H; z++) {
      const r = z * SDF_W;
      for (let x = 0; x < SDF_W; x++) {
        let v = arr[r + x];
        if (v === 0) continue;
        if (x > 0 && arr[r + x - 1] + 3 < v) v = arr[r + x - 1] + 3;
        if (z > 0) {
          const rp = r - SDF_W;
          if (arr[rp + x] + 3 < v) v = arr[rp + x] + 3;
          if (x > 0 && arr[rp + x - 1] + 4 < v) v = arr[rp + x - 1] + 4;
          if (x + 1 < SDF_W && arr[rp + x + 1] + 4 < v) v = arr[rp + x + 1] + 4;
        }
        arr[r + x] = v;
      }
    }
    for (let z = SDF_H - 1; z >= 0; z--) {
      const r = z * SDF_W;
      for (let x = SDF_W - 1; x >= 0; x--) {
        let v = arr[r + x];
        if (v === 0) continue;
        if (x + 1 < SDF_W && arr[r + x + 1] + 3 < v) v = arr[r + x + 1] + 3;
        if (z + 1 < SDF_H) {
          const rn = r + SDF_W;
          if (arr[rn + x] + 3 < v) v = arr[rn + x] + 3;
          if (x + 1 < SDF_W && arr[rn + x + 1] + 4 < v) v = arr[rn + x + 1] + 4;
          if (x > 0 && arr[rn + x - 1] + 4 < v) v = arr[rn + x - 1] + 4;
        }
        arr[r + x] = v;
      }
    }
  };
  chamfer2D(dWater);
  chamfer2D(dLand);

  // 编码到 0..255（128 为水陆分界线，每米 4 个量化级，覆盖 ±31.75m 范围）并同步导出全量程陆地岸距
  const scale = (SDF_STEP / 3.0) * 4.0;
  const meterPerUnit = SDF_STEP / 3.0;
  for (let i = 0; i < N; i++) {
    if (dWater[i] > 0) {
      SHORE_SDF[i] = Math.min(255, Math.round(128 + (dWater[i] - 1.5) * scale));
      LAND_WATER_DIST[i] = 0;
    } else {
      SHORE_SDF[i] = Math.max(0, Math.round(128 - (dLand[i] - 1.5) * scale));
      LAND_WATER_DIST[i] = Math.min(255, Math.max(1, Math.round((dLand[i] - 1.5) * meterPerUnit)));
    }
  }
}

// 多片区扩展地形注册表（供百花洲、曲水亭街、五龙潭、趵突泉、解放阁等后续片区无缝接入 1m OSM 地形）
const EXTRA_TERRAINS = [];
const LANDMARK_LISTENERS = [];

export function registerDistrictTerrain(provider) {
  // provider: { id, minX, maxX, minZ, maxZ, sample(x, z) }
  if (!EXTRA_TERRAINS.some((p) => p.id === provider.id)) {
    EXTRA_TERRAINS.push(provider);
    WORLD.MIN_X = Math.min(WORLD.MIN_X, provider.minX);
    WORLD.MAX_X = Math.max(WORLD.MAX_X, provider.maxX);
    WORLD.MIN_Z = Math.min(WORLD.MIN_Z, provider.minZ);
    WORLD.MAX_Z = Math.max(WORLD.MAX_Z, provider.maxZ);
  }
}

export function registerDistrictLandmarks(districtId, districtName, list) {
  let added = 0;
  for (const lm of list) {
    if (!LANDMARKS.some((e) => e.id === lm.id)) {
      LANDMARKS.push({ ...lm, district: districtId, districtName, built: true });
      added++;
    }
  }
  if (added > 0) {
    for (const fn of LANDMARK_LISTENERS) fn(LANDMARKS);
  }
}

export function onLandmarksChanged(fn) {
  LANDMARK_LISTENERS.push(fn);
}

// 零分配原地地形采样，消除碰撞检测与粒子热路径每帧数百次临时对象 GC 压力
export function sampleTerrainInto(x, z, out) {
  const gx = Math.floor(x) - GRID_MIN_X;
  const gz = Math.floor(z) - GRID_MIN_Z;
  if (gx < 0 || gx >= W || gz < 0 || gz >= H) {
    for (let i = 0; i < EXTRA_TERRAINS.length; i++) {
      const ext = EXTRA_TERRAINS[i];
      if (x >= ext.minX && x < ext.maxX && z >= ext.minZ && z < ext.maxZ) {
        const res = ext.sample(x, z);
        out.isWater = res.isWater;
        out.height = res.height;
        out.type = res.type;
        out.edgeDist = res.edgeDist;
        return out;
      }
    }
    out.isWater = false;
    out.height = 2;
    out.type = TERRAIN.GRASS;
    out.edgeDist = 120;
    return out;
  }
  const type = GRID[gz * W + gx];
  if (type === TERRAIN.WATER) {
    out.isWater = true;
    out.height = -2;
    out.type = TERRAIN.WATER;
    out.edgeDist = 0;
    return out;
  }
  let effType = type;
  let adjWater = false;
  if (type === TERRAIN.STONE_BANK) {
    const idx = gz * W + gx;
    adjWater =
      (gx > 0 && GRID[idx - 1] === TERRAIN.WATER) ||
      (gx + 1 < W && GRID[idx + 1] === TERRAIN.WATER) ||
      (gz > 0 && GRID[idx - W] === TERRAIN.WATER) ||
      (gz + 1 < H && GRID[idx + W] === TERRAIN.WATER);
    const adjIsland =
      (gx > 0 && GRID[idx - 1] === TERRAIN.ISLAND) ||
      (gx + 1 < W && GRID[idx + 1] === TERRAIN.ISLAND) ||
      (gz > 0 && GRID[idx - W] === TERRAIN.ISLAND) ||
      (gz + 1 < H && GRID[idx + W] === TERRAIN.ISLAND);
    // 消除湖心岛内侧宽石滩造成的岛屿视觉缩水：仅紧邻水体的 1m 外缘保留亲水驳岸，内圈归还绿地岛面
    if (!adjWater && adjIsland) effType = TERRAIN.ISLAND;
  }
  // 历下亭全岛（[-52..28, -44..36]）与超然楼核心台地统一抬升至 3，消除岛内高差断层与配殿悬空
  const inLixiaIsland = x >= -52 && x <= 28 && z >= -44 && z <= 36;
  const isChaoranCore = x >= 475 && x <= 532 && z >= -98 && z <= -42;
  let h = 2;
  if (inLixiaIsland && effType === TERRAIN.ISLAND) h = 3;
  else if (inLixiaIsland && effType === TERRAIN.STONE_BANK) h = adjWater ? 1 : 2;
  else if (isChaoranCore) h = 3;
  else if (effType === TERRAIN.STONE_BANK) h = 1;
  const sx = Math.min(SDF_W - 1, gx >> 1);
  const sz = Math.min(SDF_H - 1, gz >> 1);
  const realWaterDist = Math.max(1, LAND_WATER_DIST[sz * SDF_W + sx]);
  out.isWater = false;
  out.height = h;
  out.type = effType;
  out.edgeDist = effType === TERRAIN.STONE_BANK ? Math.min(1.5, realWaterDist) : realWaterDist;
  return out;
}

// 零分配高度速查（专供 WorldCollider.isSolid 等超高频碰撞原语调用）
export function sampleTerrainHeight(x, z) {
  const gx = Math.floor(x) - GRID_MIN_X;
  const gz = Math.floor(z) - GRID_MIN_Z;
  if (gx < 0 || gx >= W || gz < 0 || gz >= H) {
    for (let i = 0; i < EXTRA_TERRAINS.length; i++) {
      const ext = EXTRA_TERRAINS[i];
      if (x >= ext.minX && x < ext.maxX && z >= ext.minZ && z < ext.maxZ) {
        return ext.sample(x, z).height;
      }
    }
    return 2;
  }
  const type = GRID[gz * W + gx];
  if (type === TERRAIN.WATER) return -2;
  let effType = type;
  let adjWater = false;
  if (type === TERRAIN.STONE_BANK) {
    const idx = gz * W + gx;
    adjWater =
      (gx > 0 && GRID[idx - 1] === TERRAIN.WATER) ||
      (gx + 1 < W && GRID[idx + 1] === TERRAIN.WATER) ||
      (gz > 0 && GRID[idx - W] === TERRAIN.WATER) ||
      (gz + 1 < H && GRID[idx + W] === TERRAIN.WATER);
    const adjIsland =
      (gx > 0 && GRID[idx - 1] === TERRAIN.ISLAND) ||
      (gx + 1 < W && GRID[idx + 1] === TERRAIN.ISLAND) ||
      (gz > 0 && GRID[idx - W] === TERRAIN.ISLAND) ||
      (gz + 1 < H && GRID[idx + W] === TERRAIN.ISLAND);
    if (!adjWater && adjIsland) effType = TERRAIN.ISLAND;
  }
  if (x >= -52 && x <= 28 && z >= -44 && z <= 36) {
    if (effType === TERRAIN.ISLAND) return 3;
    if (effType === TERRAIN.STONE_BANK) return adjWater ? 1 : 2;
    return 2;
  }
  if (x >= 475 && x <= 532 && z >= -98 && z <= -42) return 3;
  return effType === TERRAIN.STONE_BANK ? 1 : 2;
}

export function sampleTerrain(x, z) {
  return sampleTerrainInto(x, z, { isWater: false, height: 2, type: TERRAIN.GRASS, edgeDist: 120 });
}

export const SHORE_SDF_INFO = {
  data: SHORE_SDF,
  w: SDF_W,
  h: SDF_H,
  // 2×2 采样块中心对应 minX + (sx + 0.5) * SDF_STEP，与 WebGL LinearFilter 纹素中心严格对齐（消除 +0.5m 偏移！）
  minX: WORLD.MIN_X,
  maxX: WORLD.MIN_X + SDF_W * SDF_STEP,
  minZ: WORLD.MIN_Z,
  maxZ: WORLD.MIN_Z + SDF_H * SDF_STEP,
};

export const SHORE_MASK_INFO = { data: GRID, w: W, h: H, minX: WORLD.MIN_X, minZ: WORLD.MIN_Z };

// O(1) 双线性插值查询世界坐标处的有符号水深岸距（正值=水内离岸米数，负值=陆上离水米数）
export function getWaterSignedDist(x, z) {
  const fx = (x - WORLD.MIN_X) / SDF_STEP - 0.5;
  const fz = (z - WORLD.MIN_Z) / SDF_STEP - 0.5;
  const x0 = Math.max(0, Math.min(SDF_W - 1, Math.floor(fx)));
  const z0 = Math.max(0, Math.min(SDF_H - 1, Math.floor(fz)));
  const x1 = Math.min(SDF_W - 1, x0 + 1);
  const z1 = Math.min(SDF_H - 1, z0 + 1);
  const tx = Math.max(0, Math.min(1, fx - x0));
  const tz = Math.max(0, Math.min(1, fz - z0));
  const a = SHORE_SDF[z0 * SDF_W + x0];
  const b = SHORE_SDF[z0 * SDF_W + x1];
  const c = SHORE_SDF[z1 * SDF_W + x0];
  const d = SHORE_SDF[z1 * SDF_W + x1];
  const val = (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  return (val - 128) * 0.25;
}

// 计算指向更开阔深水处的单位梯度向量（供游船、野鸭、锦鲤遇浅滩平滑转向防搁浅）
export function getWaterPushDir(x, z) {
  const gx = getWaterSignedDist(x + 2.5, z) - getWaterSignedDist(x - 2.5, z);
  const gz = getWaterSignedDist(x, z + 2.5) - getWaterSignedDist(x, z - 2.5);
  const len = Math.hypot(gx, gz);
  if (len < 1e-4) return { x: 0, z: 0 };
  return { x: gx / len, z: gz / len };
}
