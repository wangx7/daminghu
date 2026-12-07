// Chunk 分块大世界体素地形引擎（5.0 全 3D 实体 & 轻功踏荷 / 坐荷赏景升级版）
// - 彻底移除所有零厚度 2D 单面荷叶/花瓣，100% 升级为带厚度、V 形叶缺口、微翘卷边与露珠的 3D 体素荷叶与多层立体荷花
// - 全湖精选布置「3D 盛放荷花宝座 & 碧玉王莲」弹性独立实体，支持团团轻功踩荷连跳与按 E 坐进荷花心赏景
// - 岸畔增植 3D 菖蒲香蒲芦苇丛与浅水底鹅卵石水草（配合高通透浅滩清澈见底！）
// - 码头、长椅、石凳全量注册 3D 碰撞与可坐锚点
import * as THREE from 'three';
import { Vox, Builder, hash, linc } from './voxel/vox.js';
import { lotusPad, lotusFlower } from './voxel/props.js';
import {
  WORLD, TERRAIN, sampleTerrain, LOTUS_ZONES, DOCKS, LANDMARKS, getWaterSignedDist, getWaterPushDir, getBridgeHeight,
} from './map_data.js';
import { detectCurrentSeason } from './seasons.js';

const ROAD_DARK_1 = linc(0x5d626b);
const ROAD_DARK_2 = linc(0x545961);
const LAKEBED_RENDER_DISTANCE = 18;
const lakebedHeight = (waterDist) => waterDist < 3.2 ? -1 : -2;
const CHUNK_AO = [0.45, 0.64, 0.83, 1.0];
let _chunkPosBuf = new Float32Array(32768 * 3);
let _chunkNorBuf = new Float32Array(32768 * 3);
let _chunkColBuf = new Float32Array(32768 * 3);
let _chunkIdxBuf = new Uint32Array(32768 * 6);

function ensureChunkBuffers(vertNeeded, idxNeeded) {
  if (_chunkPosBuf.length < vertNeeded * 3) {
    let cap = _chunkPosBuf.length;
    while (cap < vertNeeded * 3) cap *= 2;
    const np = new Float32Array(cap); np.set(_chunkPosBuf); _chunkPosBuf = np;
    const nn = new Float32Array(cap); nn.set(_chunkNorBuf); _chunkNorBuf = nn;
    const nc = new Float32Array(cap); nc.set(_chunkColBuf); _chunkColBuf = nc;
  }
  if (_chunkIdxBuf.length < idxNeeded) {
    let cap = _chunkIdxBuf.length;
    while (cap < idxNeeded) cap *= 2;
    const ni = new Uint32Array(cap); ni.set(_chunkIdxBuf); _chunkIdxBuf = ni;
  }
}

function emitTerrainFace(state, wx, wy, wz, lx, lz, a, s, r, g, bl, H, W) {
  const base = state.v;
  const iBase = state.i;
  ensureChunkBuffers(base + 4, iBase + 6);
  const pos = _chunkPosBuf;
  const nor = _chunkNorBuf;
  const col = _chunkColBuf;
  const idx = _chunkIdxBuf;

  const nrx = a === 0 ? s : 0;
  const nry = a === 1 ? s : 0;
  const nrz = a === 2 ? s : 0;
  const qlx = lx + nrx;
  const qy = wy + nry;
  const qlz = lz + nrz;
  const qCell = qlz * W + qlx;
  const offA = s > 0 ? 1 : 0;

  let ao0 = 0, ao1 = 0, ao2 = 0, ao3 = 0;
  let o = base * 3;

  for (let c = 0; c < 4; c++) {
    const cu = c === 1 || c === 2 ? 1 : 0;
    const cv = c >= 2 ? 1 : 0;
    const du = cu * 2 - 1;
    const dv = cv * 2 - 1;
    let vx, vy, vz, s1, s2, s3;
    if (a === 0) {
      vx = wx + offA; vy = wy + cu; vz = wz + cv;
      const h0 = H[qCell];
      const hDv = H[qCell + dv * W];
      s1 = (qy + du) < h0 ? 1 : 0;
      s2 = qy < hDv ? 1 : 0;
      s3 = (qy + du) < hDv ? 1 : 0;
    } else if (a === 1) {
      vx = wx + cv; vy = wy + offA; vz = wz + cu;
      s1 = qy < H[qCell + du * W] ? 1 : 0;
      s2 = qy < H[qCell + dv] ? 1 : 0;
      s3 = qy < H[qCell + dv + du * W] ? 1 : 0;
    } else {
      vx = wx + cu; vy = wy + cv; vz = wz + offA;
      const hDu = H[qCell + du];
      s1 = qy < hDu ? 1 : 0;
      s2 = (qy + dv) < H[qCell] ? 1 : 0;
      s3 = (qy + dv) < hDu ? 1 : 0;
    }
    const k = (s1 && s2) ? 0 : 3 - (s1 + s2 + s3);
    if (c === 0) ao0 = k;
    else if (c === 1) ao1 = k;
    else if (c === 2) ao2 = k;
    else ao3 = k;
    const m = CHUNK_AO[k];
    pos[o] = vx; pos[o + 1] = vy; pos[o + 2] = vz;
    nor[o] = nrx; nor[o + 1] = nry; nor[o + 2] = nrz;
    col[o] = r * m; col[o + 1] = g * (m * .97 + .03); col[o + 2] = bl * (m * .9 + .1);
    o += 3;
  }

  state.v = base + 4;
  const flip = (ao0 + ao2) < (ao1 + ao3);
  if (s > 0) {
    if (flip) {
      idx[iBase] = base + 1; idx[iBase + 1] = base + 2; idx[iBase + 2] = base + 3;
      idx[iBase + 3] = base + 1; idx[iBase + 4] = base + 3; idx[iBase + 5] = base;
    } else {
      idx[iBase] = base; idx[iBase + 1] = base + 1; idx[iBase + 2] = base + 2;
      idx[iBase + 3] = base; idx[iBase + 4] = base + 2; idx[iBase + 5] = base + 3;
    }
  } else {
    if (flip) {
      idx[iBase] = base; idx[iBase + 1] = base + 3; idx[iBase + 2] = base + 1;
      idx[iBase + 3] = base + 3; idx[iBase + 4] = base + 2; idx[iBase + 5] = base + 1;
    } else {
      idx[iBase] = base + 3; idx[iBase + 1] = base + 2; idx[iBase + 2] = base;
      idx[iBase + 3] = base + 2; idx[iBase + 4] = base + 1; idx[iBase + 5] = base;
    }
  }
  state.i = iBase + 6;
}

// 模块级常驻建筑退让表（避免每个 Chunk 循环重复分配数组，并与全部校准后地标坐标严格对齐）
const EXTRA_CLEAR_SPOTS = [
  [117, -15, 12], [-238, -70, 14], [-324, 152, 14], [-522, 52, 12], [399, 144, 12],
  [130, -351, 12], [130, -376, 17], [311, -38, 12], [516, -203, 12], [-619, 142, 12], [364, 147, 12],
  [-508, -275, 13], [-545, -284, 12], [-496, -284, 12], [-344, 232, 12], [428, 137, 12], [-637, 171, 12], [-59, 344, 12],
  [373, -340, 14], [165, 212, 16], [310, 24, 20], [458, 94, 15], [398, -10, 18],
  [-320, 210, 16], [-400, 208, 16], [-368, 198, 28], [-404, 195, 14], [-842, 188, 15],
  [-369, 160, 18], [-388, 174, 12], [-358, 224, 16], [-389, 233, 14], [-315, 194, 16], [-304, 194, 14],
  [-317, 153, 8], [-313, 172, 10], [-313, 214, 10], [-344.5, 149, 8], [-407, 152, 9],
  [45, -379, 40], [142, 7, 24], [337, 111, 24], [99, 196, 18], [88, 224, 16], [327, 76, 12],
  [-444, 173, 30], [355, -331, 16], [331, -293, 16], [350, -301, 14], [-778, -280, 16],
  [148, -336, 8], [175, -339, 8], [171, -334, 7], [513, -114, 22], [513, -32, 22],
  [498, -327, 30], [566, 107, 20], [533, 110, 16], [-436, 155, 14], [-196, 260, 13], [-482, -280, 13],
  [582, -348, 20], [680, 92, 30], [766, -155, 30], [-105, 228, 26], [-116, -355, 26],
  [-520, -262, 14], [91, -380, 18], [225, -354, 16], [-571, -349, 16], [274, 18, 20],
  // 西北欢乐游乐园全设施净空区（与西护城河/西圩子壕内移避让后的新坐标严格对齐）
  [-720, -276, 26], [-762, -243, 18], [-758, -278, 16], [-776, -206, 18],
  [-780, -182, 16], [-738, -290, 22], [-680, -332, 44], [-786, -162, 14],
];


const mixRGB = (a, b, t) => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

// 草地：以 4m 斑块为主的低频色差，避免 1m 棋盘式碎响
const grassAt = (P, wx, wz) => {
  const coarse = hash(Math.floor(wx / 4), Math.floor(wz / 4), 15);
  const mid = hash(Math.floor(wx / 2), Math.floor(wz / 2), 16);
  const v = coarse * 0.72 + mid * 0.28;
  const tone = v < 0.30 ? P.grass2 : (v > 0.64 ? P.grass3 : P.grass1);
  return mixRGB(tone, P.grass1, 0.45);
};

// 步道：2m 错缝石板，横向每 2m 一道深缝，避免 1m 白噪声
const pathAt = (P, wx, wz) => {
  const row = Math.floor(wz / 2);
  const col = Math.floor((wx + (row & 1)) / 2);
  const t = hash(row, col, 19);
  const slab = t < 0.5 ? P.path1 : P.path2;
  const joint = (wz % 2 + 2) % 2 === 0 ? 0.90 : 1;
  return mixRGB(slab, P.path1, 0.32).map((c) => c * joint);
};

// 广场：2m 错缝条石，仅保留轻微色差
const plazaAt = (P, wx, wz) => {
  const row = Math.floor(wz / 2);
  const col = Math.floor((wx + (row & 1)) / 2);
  const t = hash(row, col, 23);
  const slab = t < 0.5 ? P.plaza1 : P.plaza2;
  const joint = (wz % 2 + 2) % 2 === 0 ? 0.94 : 1;
  return mixRGB(slab, P.plaza1, 0.35).map((c) => c * joint);
};

export const SEASON_PALETTES = {
  spring: {
    name: '春风柳絮',
    icon: '🌸',
    grass1: linc(0x74bf4e),
    grass2: linc(0x63ad42),
    grass3: linc(0x88cc5e),
    path1: linc(0xd1cbb8),
    path2: linc(0xc2bba8),
    bank: linc(0xa8a396),
    bankDark: linc(0x88847a),
    plaza1: linc(0xd2ccba),
    plaza2: linc(0xc3bcaa),
    mud: linc(0x5d857a),
    pebble: linc(0x8ca89c),
    dirt: linc(0x7d6548),
    willowLeaf: [0x82cf4a, 0x99dc5c, 0xffb7cc],
    lotusLeaf: [0x479e4a, 0x5ab056, 0x3b8c3f],
    lotusFlower: [0xffc4d6, 0xfff0f5],
    showLotus: false,
    snow: false,
  },
  summer: {
    name: '荷风盛夏',
    icon: '🌿',
    grass1: linc(0x5eb546),
    grass2: linc(0x4ea13b),
    grass3: linc(0x6ec452),
    path1: linc(0xcfc9b8),
    path2: linc(0xbfb8a6),
    bank: linc(0xa49f94),
    bankDark: linc(0x858076),
    plaza1: linc(0xcec8b7),
    plaza2: linc(0xc1baa8),
    mud: linc(0x528278),
    pebble: linc(0x88a89a),
    dirt: linc(0x7d6548),
    willowLeaf: [0x4ca838, 0x5ec046, 0x3f912f],
    lotusLeaf: [0x359c42, 0x45b252, 0x2b8538],
    lotusFlower: [0xff8fb3, 0xffb8cf, 0xffffff],
    showLotus: true,
    snow: false,
  },
  autumn: {
    name: '秋水红枫',
    icon: '🍁',
    grass1: linc(0xb89642),
    grass2: linc(0xa68236),
    grass3: linc(0xc9a64f),
    path1: linc(0xc9bfa8),
    path2: linc(0xb8ad97),
    bank: linc(0x968f82),
    bankDark: linc(0x787268),
    plaza1: linc(0xd9cfb8),
    plaza2: linc(0xc9bfa6),
    mud: linc(0x58736c),
    pebble: linc(0x859188),
    dirt: linc(0x785c3e),
    willowLeaf: [0xe6a129, 0xd96226, 0xf2c037],
    lotusLeaf: [0x8c7b38, 0x786830, 0x9c8b42],
    lotusFlower: [0xffcad4, 0xf5ebe0],
    showLotus: true,
    snow: false,
  },
  winter: {
    name: '大明雪韵',
    icon: '❄️',
    grass1: linc(0xeef5fc),
    grass2: linc(0xdfeaf5),
    grass3: linc(0xf7fbff),
    path1: linc(0xd8e2ed),
    path2: linc(0xc8d4e0),
    bank: linc(0xa8b4c2),
    bankDark: linc(0x8894a3),
    plaza1: linc(0xe8eff7),
    plaza2: linc(0xd7e1ec),
    mud: linc(0x6b8294),
    pebble: linc(0x9cb0c2),
    dirt: linc(0x8a8a94),
    willowLeaf: [0xeaf4ff, 0xd5e6f7, 0x9eb2c4],
    lotusLeaf: [0xdde8f2],
    lotusFlower: [0xffffff],
    showLotus: false,
    snow: true,
  },
};

// 全湖精选「3D 可踩踏王莲 & 可坐盛放荷花宝座」坐标配置（靠近码头与荷塘栈道，方便团团随时踏荷连跳、坐花拍照！）
export const HERO_LOTUS_SPOTS = [
  // 南门码头荷塘踏荷连跳小径（从码头岸边一路连跳坐进中心大粉莲/白莲！）
  { x: -210, z: 160, kind: 'pad', r: 2.1 },
  { x: -205, z: 156, kind: 'pink', r: 2.3, seat: true, name: '南门粉莲宝座' },
  { x: -200, z: 151, kind: 'pad', r: 2.0 },
  { x: -195, z: 146, kind: 'white', r: 2.4, seat: true, name: '明湖白莲宝座' },
  // 司家码头荷塘踏荷群
  { x: 10,   z: 136, kind: 'pad', r: 2.1 },
  { x: 15,   z: 131, kind: 'pink', r: 2.3, seat: true, name: '司家红莲宝座' },
  { x: 21,   z: 127, kind: 'white', r: 2.3, seat: true, name: '秋柳玉莲宝座' },
  // 超然楼西侧观景荷塘（坐荷花正对超然楼拍绝美明信片！）
  { x: 446,  z: -68, kind: 'pad', r: 2.1 },
  { x: 448,  z: -58, kind: 'pink', r: 2.4, seat: true, name: '超然映日红莲' },
  { x: 442,  z: -63, kind: 'white', r: 2.3, seat: true, name: '超然凌波白莲' },
  // 铁公祠小沧浪荷塘（「四面荷花三面柳」核心赏荷点）
  { x: -488, z: -250, kind: 'pad', r: 2.1 },
  { x: -482, z: -245, kind: 'pink', r: 2.4, seat: true, name: '沧浪荷韵宝座' },
  { x: -476, z: -240, kind: 'white', r: 2.2, seat: true, name: '小沧浪白莲' },
  // 历下亭岛畔与小东湖荷塘
  { x: -46,  z: 18,  kind: 'pink', r: 2.3, seat: true, name: '历下亭畔红莲' },
  { x: 734,  z: -114, kind: 'pad', r: 2.1 },
  { x: 728,  z: -109, kind: 'white', r: 2.4, seat: true, name: '东湖玉莲宝座' },
];

export class ChunkWorld {
  /**
   * @param {THREE.Scene} scene
   * @param {THREE.Material} mat
   * @param {any} [collider]
   * @param {string} [initialSeason]
   */
  constructor(scene, mat, collider = null, initialSeason = detectCurrentSeason()) {
    const resolvedSeason = SEASON_PALETTES[initialSeason] ? initialSeason : detectCurrentSeason();
    this.scene = scene;
    this.mat = mat;
    this.collider = collider;
    this.chunks = new Map();
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;
    scene.add(this.group);
    this.palette = SEASON_PALETTES[resolvedSeason];

    this.lampMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.35,
      emissive: new THREE.Color(0xffc252),
      emissiveIntensity: 0.15,
    });

    this.lotusGlowMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      emissive: new THREE.Color(0xffeef4),
      emissiveIntensity: 0.12,
    });

    this.viewRadius = 5;
    this.lastCX = null;
    this.lastCZ = null;
    this.season = resolvedSeason;

    // 注册全湖木栈道码头的永久 3D 支撑碰撞盒（按岸线泊船朝向自适应长轴，湖西专用石木码头由西区模块独立注册）
    if (this.collider) {
      for (const dk of DOCKS) {
        if (dk.id === 'huxi_dock') continue;
        const ew = Math.abs(dk.boatX - dk.x) > Math.abs(dk.boatZ - dk.z);
        const rx = ew ? 4 : 3;
        const rz = ew ? 3 : 4;
        this.collider.addBoxVolume(dk.x - rx - 0.2, -1.5, dk.z - rz - 0.2, dk.x + rx + 0.8, 2.0, dk.z + rz + 0.8);
      }
    }

    // 构建全湖精选可踩踏 / 可坐赏景的 3D 独立弹性王莲与盛放荷花宝座
    this.heroLotusGroup = new THREE.Group();
    scene.add(this.heroLotusGroup);
    this.heroLotuses = [];
    this._buildHeroInteractiveLotuses();

    // 构建全域空间分块远景地形底托（LOD）：
    // 按 192m×192m 合批并裁剪视锥，各 48m 区段在其详细 Chunk 加载后退出绘制。
    this._macroGrid = null;
    this.macroGroup = new THREE.Group();
    this.macroGroup.name = 'MacroTerrainLOD';
    this.macroGroup.matrixAutoUpdate = false;
    this.scene.add(this.macroGroup);
    this.macroTiles = [];
    this.macroTerrainMesh = this.macroGroup; // 保持字段向后兼容
    this._areaComplete = false;
    this._lastViewRadius = this.viewRadius;
    const chunkPadW = WORLD.CHUNK_SIZE + 2;
    this._chunkH = new Int16Array(chunkPadW * chunkPadW);
    this._chunkT = new Uint8Array(chunkPadW * chunkPadW);
    this._chunkWD = new Float32Array(chunkPadW * chunkPadW);
    this._buildMacroTerrain();
  }

  _buildMacroTerrain() {
    const size = WORLD.CHUNK_SIZE;
    const chunksPerTile = 4;
    const minCX = Math.floor(WORLD.MIN_X / size);
    const minCZ = Math.floor(WORLD.MIN_Z / size);
    const maxCX = Math.ceil(WORLD.MAX_X / size);
    const maxCZ = Math.ceil(WORLD.MAX_Z / size);
    const minX = minCX * size - 1;
    const minZ = minCZ * size - 1;
    const width = (maxCX - minCX) * size + 2;
    const depth = (maxCZ - minCZ) * size + 2;

    if (!this._macroGrid) {
      const heights = new Int8Array(width * depth);
      const types = new Uint8Array(width * depth);
      const drawn = new Uint8Array(width * depth);
      for (let z = 0; z < depth; z++) {
        const wz = minZ + z;
        for (let x = 0; x < width; x++) {
          const wx = minX + x;
          const i = z * width + x;
          const terrain = sampleTerrain(wx, wz);
          const waterDist = terrain.isWater ? getWaterSignedDist(wx, wz) : 0;
          heights[i] = terrain.isWater ? lakebedHeight(waterDist) : terrain.height;
          types[i] = terrain.type;
          drawn[i] = wx >= WORLD.MIN_X && wx < WORLD.MAX_X && wz >= WORLD.MIN_Z && wz < WORLD.MAX_Z
            && waterDist <= LAKEBED_RENDER_DISTANCE ? 1 : 0;
        }
      }
      this._macroGrid = { heights, types, drawn };
    }
    const { heights, types, drawn } = this._macroGrid;
    const offset = (x, z) => (z - minZ) * width + x - minX;

    for (const { mesh } of this.macroTiles) {
      this.macroGroup.remove(mesh);
      mesh.geometry.dispose();
    }
    this.macroTiles = [];

    const P = this.palette;
    const pickTopColor = (wx, wz, h, type) => {
      const r = hash(wx, wz, 7);
      if (type === TERRAIN.WATER) return h >= -1 && r < 0.48 ? P.pebble : P.mud;
      if (type === TERRAIN.STONE_BANK) return r < 0.5 ? P.bank : P.bankDark;
      if (type === TERRAIN.WALKWAY) return pathAt(P, wx, wz);
      if (type === TERRAIN.ROAD) {
        if (P.snow) return pathAt(P, wx, wz);
        const t = hash(Math.floor(wx / 3), Math.floor(wz / 3), 29);
        return mixRGB(t < 0.5 ? ROAD_DARK_1 : ROAD_DARK_2, ROAD_DARK_1, 0.55);
      }
      if (type === TERRAIN.PLAZA) {
        // 西南门广场：4m×3m 条石错缝
        const swp = (wx + 866) ** 2 + (wz - 216) ** 2 < 36 * 36;
        if (swp) {
          if ((wz % 3 + 3) % 3 === 0 || (wx % 4 + 4) % 4 === 0) return P.plaza2;
          return P.plaza1;
        }
        return plazaAt(P, wx, wz);
      }
      return grassAt(P, wx, wz);
    };

    for (let firstCZ = minCZ; firstCZ < maxCZ; firstCZ += chunksPerTile) {
      for (let firstCX = minCX; firstCX < maxCX; firstCX += chunksPerTile) {
        const geometry = new Builder();
        const ranges = [];
        const pushQuad = (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz, color, shade) => {
          const base = geometry.n;
          geometry.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
          for (let i = 0; i < 4; i++) {
            geometry.nor.push(nx, ny, nz);
            geometry.col.push(color[0] * shade, color[1] * shade, color[2] * shade);
          }
          geometry.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
          geometry.n += 4;
        };

        // 相邻格高度连续时，整段立面合成一个面；在分块边界也读同一张 1m 高程表。
        const pushWall = (plane, start, span, h, neighbor, direction, alongX, sign, color, shade) => {
          let run = 0;
          while (run < span) {
            const bottom = heights[neighbor + run * direction];
            let end = run + 1;
            while (end < span && heights[neighbor + end * direction] === bottom) end++;
            if (bottom < h) {
              const a = start + run;
              const b = start + end;
              if (alongX) {
                const from = sign > 0 ? a : b;
                const to = sign > 0 ? b : a;
                pushQuad(from, bottom, plane, to, bottom, plane, to, h, plane, from, h, plane, 0, 0, sign, color, shade);
              } else {
                const from = sign > 0 ? b : a;
                const to = sign > 0 ? a : b;
                pushQuad(plane, bottom, from, plane, bottom, to, plane, h, to, plane, h, from, sign, 0, 0, color, shade);
              }
            }
            run = end;
          }
        };

        const pushPatch = (x, z, spanX, spanZ, i) => {
          const h = heights[i];
          const type = types[i];
          const x1 = x + spanX;
          const z1 = z + spanZ;
          const shade = 0.96 + hash(x * 3.1, z * 5.3) * 0.08;
          const top = pickTopColor(x, z, h, type);
          const side = type === TERRAIN.WATER ? P.mud
            : (type === TERRAIN.STONE_BANK || type === TERRAIN.PLAZA || type === TERRAIN.ROAD) ? P.bank : P.dirt;

          pushQuad(x, h, z, x, h, z1, x1, h, z1, x1, h, z, 0, 1, 0, top, shade);
          pushWall(x, z, spanZ, h, i - 1, width, false, -1, side, 0.84 * shade);
          pushWall(x1, z, spanZ, h, i + spanX, width, false, 1, side, 0.84 * shade);
          pushWall(z, x, spanX, h, i - width, 1, true, -1, side, 0.78 * shade);
          pushWall(z1, x, spanX, h, i + spanZ * width, 1, true, 1, side, 0.78 * shade);
        };

        const endCZ = Math.min(maxCZ, firstCZ + chunksPerTile);
        const endCX = Math.min(maxCX, firstCX + chunksPerTile);
        const used = new Uint8Array(size * size);
        for (let cz = firstCZ; cz < endCZ; cz++) {
          for (let cx = firstCX; cx < endCX; cx++) {
            const firstIndex = geometry.idx.length;
            const startX = cx * size;
            const startZ = cz * size;
            used.fill(0);

            // 只合并同高度、同地表类型的格子。沿路面、浅滩和驳岸保留 1m 轮廓。
            for (let z = 0; z < size; z++) {
              for (let x = 0; x < size; x++) {
                const origin = offset(startX + x, startZ + z);
                if (used[z * size + x] || !drawn[origin]) continue;
                const h = heights[origin];
                const type = types[origin];
                const limit = type === TERRAIN.WATER ? 12 : 8;
                const matches = (dx, dz) => {
                  const p = origin + dz * width + dx;
                  return !used[(z + dz) * size + x + dx] && drawn[p] && heights[p] === h && types[p] === type;
                };

                let spanX = 1;
                while (spanX < limit && x + spanX < size && matches(spanX, 0)) spanX++;

                let spanZ = 1;
                rows: while (spanZ < limit && z + spanZ < size) {
                  for (let dx = 0; dx < spanX; dx++) {
                    if (!matches(dx, spanZ)) break rows;
                  }
                  spanZ++;
                }

                for (let dz = 0; dz < spanZ; dz++) {
                  const rowStart = (z + dz) * size + x;
                  used.fill(1, rowStart, rowStart + spanX);
                }
                pushPatch(startX + x, startZ + z, spanX, spanZ, origin);
              }
            }
            if (geometry.idx.length > firstIndex) ranges.push({ key: `${cx},${cz}`, start: firstIndex, end: geometry.idx.length });
          }
        }

        if (!ranges.length) continue;
        const geo = geometry.geometry();
        const originalIndices = geo.index.array.slice();
        geo.index.setUsage(THREE.DynamicDrawUsage);
        const mesh = new THREE.Mesh(geo, this.mat);
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        this.macroGroup.add(mesh);
        this.macroTiles.push({ mesh, originalIndices, ranges, loadedMask: 0 });
      }
    }
    this._syncMacroTileVisibility();
  }

  _syncMacroTileVisibility() {
    for (const tile of this.macroTiles) {
      let loadedMask = 0;
      for (let i = 0; i < tile.ranges.length; i++) {
        if (this.chunks.has(tile.ranges[i].key)) loadedMask |= 1 << i;
      }
      if (loadedMask === tile.loadedMask) continue;
      tile.loadedMask = loadedMask;

      // 192m 内仍是一个网格，只提交尚未加载详细地形的 48m 分块索引。
      const geo = tile.mesh.geometry;
      const indices = geo.index;
      let count = 0;
      for (let i = 0; i < tile.ranges.length; i++) {
        if (loadedMask & (1 << i)) continue;
        const { start, end } = tile.ranges[i];
        indices.array.set(tile.originalIndices.subarray(start, end), count);
        count += end - start;
      }
      geo.setDrawRange(0, count);
      tile.mesh.visible = count > 0;
      if (count > 0) {
        indices.clearUpdateRanges();
        indices.addUpdateRange(0, count);
        indices.needsUpdate = true;
      }
    }
  }

  _buildHeroInteractiveLotuses() {
    const padGeo = lotusPad(7, 3).geometry(0.02);
    const pinkFlowerGeo = lotusFlower('pink', 3).geometry(0.018);
    const whiteFlowerGeo = lotusFlower('white', 3).geometry(0.018);

    // 构建一个专属饱满低矮的 3D 盛放荷花花冠（让团团坐进花心时花瓣环绕四周却绝不遮挡萌脸！）
    const makeThroneFlowerGeo = (isWhite) => {
      const v = new Vox();
      const P1 = isWhite ? 0xffffff : 0xffdfea;
      const P2 = isWhite ? 0xf0f7ff : 0xff9ebb;
      const P3 = isWhite ? 0xddeee6 : 0xff6b9d;
      // 水下立体粗荷梗
      v.box(0, -6, 0, 0, -1, 0, 0x2d7a36);
      // 底层碧绿大托叶盘（直径 13 格）
      for (let x = -6; x <= 6; x++) {
        for (let z = -6; z <= 6; z++) {
          const d = Math.hypot(x, z);
          if (d <= 6.2) v.set(x, 0, z, d > 5.0 ? 0x48b252 : 0x35963f);
        }
      }
      // 外圈盛放仰瓣（舒展环绕）
      for (let x = -5; x <= 5; x++) {
        for (let z = -5; z <= 5; z++) {
          const d = Math.hypot(x, z);
          if (d >= 3.2 && d <= 5.2) {
            const lobe = Math.abs(Math.sin(Math.atan2(z, x) * 4)) > 0.25;
            if (lobe) v.set(x, d > 4.2 ? 2 : 1, z, d > 4.2 ? P3 : P2);
          }
        }
      }
      // 内圈柔粉/玉白花瓣碗 + 中央平整金黄莲蓬宝座（团团稳稳坐在莲蓬上！）
      for (let x = -3; x <= 3; x++) {
        for (let z = -3; z <= 3; z++) {
          const d = Math.hypot(x, z);
          if (d <= 2.3) v.set(x, 1, z, ((x + z) & 1) ? 0xffd447 : 0xf4b928); // 金黄莲蓬座垫
          else if (d <= 3.4) v.set(x, 2, z, P1);
        }
      }
      return v.geometry(0.018);
    };

    const pinkThroneGeo = makeThroneFlowerGeo(false);
    const whiteThroneGeo = makeThroneFlowerGeo(true);

    HERO_LOTUS_SPOTS.forEach((sp, idx) => {
      if (!sampleTerrain(sp.x, sp.z).isWater) return;
      const g = new THREE.Group();
      if (sp.kind === 'pad') {
        const m = new THREE.Mesh(padGeo, this.mat);
        m.scale.setScalar(0.32);
        m.castShadow = true;
        m.receiveShadow = true;
        g.add(m);
        // 荷叶边缘伴生一朵立体小粉莲装饰
        const sideF = new THREE.Mesh(idx % 2 === 0 ? pinkFlowerGeo : whiteFlowerGeo, this.lotusGlowMat);
        sideF.scale.setScalar(0.28);
        sideF.position.set(1.3, -0.35, -1.1);
        g.add(sideF);
      } else {
        const m = new THREE.Mesh(sp.kind === 'white' ? whiteThroneGeo : pinkThroneGeo, this.lotusGlowMat);
        m.scale.setScalar(0.38);
        m.castShadow = true;
        m.receiveShadow = true;
        g.add(m);
      }
      const baseY = 0.12;
      g.position.set(sp.x, baseY, sp.z);
      this.heroLotusGroup.add(g);

      const padEntry = {
        id: `hero_lotus_${idx}`,
        x: sp.x,
        z: sp.z,
        r: sp.r,
        topY: sp.kind === 'pad' ? 0.32 : 0.56,
        sink: 0,
        targetSink: 0,
        baseY,
        ph: idx * 1.37,
        group: g,
        seatId: sp.seat ? `seat_lotus_${idx}` : null,
        seatCfg: sp.seat ? {
          id: `seat_lotus_${idx}`,
          type: 'lotus',
          label: `🌸 按 E 键坐进 3D「${sp.name}」花心赏湖拍照`,
          x: sp.x,
          y: 0.62,
          z: sp.z,
          yaw: Math.atan2(-sp.x, -sp.z),
          interactRadius: 4.8,
          padRef: null,
        } : null,
      };
      if (padEntry.seatCfg) padEntry.seatCfg.padRef = padEntry;
      this.heroLotuses.push(padEntry);
    });

    this._syncHeroLotusSeason(!!this.palette.showLotus);
  }

  _syncHeroLotusSeason(enabled) {
    this.heroLotusGroup.visible = enabled;
    if (!this.collider) return;
    for (const h of this.heroLotuses) {
      if (enabled) {
        this.collider.addLotusPad(h);
        if (h.seatCfg) this.collider.addSeat(h.seatCfg);
      } else {
        this.collider.removeLotusPad(h.id);
        if (h.seatId) this.collider.removeSeat(h.seatId);
      }
    }
  }

  setNightFactor(nightFactor) {
    this.lampMat.emissiveIntensity = 0.12 + nightFactor * 2.1;
    this.lotusGlowMat.emissiveIntensity = 0.1 + nightFactor * 0.45;
  }

  // 每帧更新 3D 荷叶与荷花宝座的随波轻晃 & 团团踩/坐时的真实弹性下沉！
  updateHeroLotuses(elapsed, dt, player) {
    if (!this.heroLotusGroup.visible) return;
    for (const h of this.heroLotuses) {
      const d = player ? Math.hypot(player.pos.x - h.x, player.pos.z - h.z) : 999;
      const standingOn = d <= h.r + 0.25 && player && Math.abs(player.pos.y - h.topY) < 1.1;
      const sittingOn = player && player.sittingSeat && player.sittingSeat.id === h.seatId;
      h.targetSink = (standingOn || sittingOn) ? 0.18 : 0;
      h.sink = THREE.MathUtils.lerp(h.sink, h.targetSink, Math.min(1, dt * 10));
      const wave = Math.sin(elapsed * 2.1 + h.ph) * 0.045;
      h.group.position.y = h.baseY + wave - h.sink;
      h.group.rotation.z = Math.sin(elapsed * 1.6 + h.ph) * 0.025;
      if (h.seatCfg) h.seatCfg.y = 0.56 + wave - h.sink;
    }
  }

  // 切换春夏秋冬：清空当前 Chunk 缓存并立即重建玩家周边区块
  setSeason(seasonKey, px, pz) {
    if (!SEASON_PALETTES[seasonKey]) return;
    this.season = seasonKey;
    this.palette = SEASON_PALETTES[seasonKey];
    this._syncHeroLotusSeason(!!this.palette.showLotus);
    for (const [, entry] of this.chunks) {
      this.group.remove(entry.group);
      entry.dispose();
    }
    this.chunks.clear();
    this._buildMacroTerrain();
    this.lastCX = null;
    this.lastCZ = null;
    this._areaComplete = false;
    this.primeAround(px, pz, 1);
  }

  update(px, pz, maxBuildPerFrame = 3, budgetMs = 3.0) {
    const cx = Math.floor(px / WORLD.CHUNK_SIZE);
    const cz = Math.floor(pz / WORLD.CHUNK_SIZE);
    const R = this.viewRadius;

    // 稳态 O(1) 早退：玩家未跨 Chunk 且当前半径内 Chunk 已全部就绪时零开销返回！
    if (cx === this.lastCX && cz === this.lastCZ && R === this._lastViewRadius && this._areaComplete) {
      return;
    }

    let chunksChanged = false;
    if (cx !== this.lastCX || cz !== this.lastCZ || R !== this._lastViewRadius) {
      for (const [key, entry] of this.chunks) {
        if (Math.abs(entry.cx - cx) > R + 1 || Math.abs(entry.cz - cz) > R + 1) {
          this.group.remove(entry.group);
          entry.dispose();
          this.chunks.delete(key);
          chunksChanged = true;
        }
      }
      this.lastCX = cx;
      this.lastCZ = cz;
      this._lastViewRadius = R;
      this._areaComplete = false;
    }

    if (maxBuildPerFrame <= 0) {
      if (chunksChanged) this._syncMacroTileVisibility();
      return;
    }

    const missing = [];
    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dz * dz > (R + 0.5) * (R + 0.5)) continue;
        const tcx = cx + dx, tcz = cz + dz;
        const x0 = tcx * WORLD.CHUNK_SIZE, z0 = tcz * WORLD.CHUNK_SIZE;
        if (x0 + WORLD.CHUNK_SIZE < WORLD.MIN_X || x0 > WORLD.MAX_X) continue;
        if (z0 + WORLD.CHUNK_SIZE < WORLD.MIN_Z || z0 > WORLD.MAX_Z) continue;
        const key = `${tcx},${tcz}`;
        if (!this.chunks.has(key)) {
          missing.push({ cx: tcx, cz: tcz, key, d2: dx * dx + dz * dz });
        }
      }
    }

    if (missing.length === 0) {
      this._areaComplete = true;
      if (chunksChanged) this._syncMacroTileVisibility();
      return;
    }

    missing.sort((a, b) => a.d2 - b.d2);

    // 帧时间片预算（默认 <= 3.0ms/帧，至少构建 1 块），避免开屏与高速飞行加载多块 Chunk 引发掉帧尖刺
    const count = Math.min(maxBuildPerFrame, missing.length);
    const tStart = performance.now();
    let built = 0;
    for (let i = 0; i < count; i++) {
      if (i > 0 && performance.now() - tStart >= budgetMs) break;
      const m = missing[i];
      const entry = this._buildChunk(m.cx, m.cz);
      this.chunks.set(m.key, entry);
      this.group.add(entry.group);
      built++;
      chunksChanged = true;
    }
    if (built === missing.length) this._areaComplete = true;
    if (chunksChanged) this._syncMacroTileVisibility();
  }

  primeAround(px, pz, radius = 2) {
    const cx = Math.floor(px / WORLD.CHUNK_SIZE);
    const cz = Math.floor(pz / WORLD.CHUNK_SIZE);
    const maxD2 = (radius + 0.5) * (radius + 0.5);
    let added = false;
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dz * dz > maxD2) continue;
        const tcx = cx + dx, tcz = cz + dz;
        const x0 = tcx * WORLD.CHUNK_SIZE, z0 = tcz * WORLD.CHUNK_SIZE;
        if (x0 + WORLD.CHUNK_SIZE < WORLD.MIN_X || x0 > WORLD.MAX_X) continue;
        if (z0 + WORLD.CHUNK_SIZE < WORLD.MIN_Z || z0 > WORLD.MAX_Z) continue;
        const key = `${tcx},${tcz}`;
        if (!this.chunks.has(key)) {
          const entry = this._buildChunk(tcx, tcz);
          this.chunks.set(key, entry);
          this.group.add(entry.group);
          added = true;
        }
      }
    }
    this._areaComplete = false;
    if (added) this._syncMacroTileVisibility();
  }

  _buildChunk(cx, cz) {
    const S = WORLD.CHUNK_SIZE;
    const X0 = cx * S, Z0 = cz * S;
    const pad = 1;
    const W = S + pad * 2;
    const H = this._chunkH;
    const T = this._chunkT;
    const WD = this._chunkWD;

    for (let lz = -pad; lz < S + pad; lz++) {
      for (let lx = -pad; lx < S + pad; lx++) {
        const wx = X0 + lx, wz = Z0 + lz;
        const res = sampleTerrain(wx, wz);
        const idx = (lz + pad) * W + (lx + pad);
        // 近岸浅水区水底呈现自然阶梯浅滩（-1 ~ -2m），缓存水距避免双次查表
        if (res.isWater) {
          const wd = getWaterSignedDist(wx, wz);
          WD[idx] = wd;
          H[idx] = lakebedHeight(wd);
        } else {
          WD[idx] = 0;
          H[idx] = res.height;
        }
        T[idx] = res.type;
      }
    }

    const state = { v: 0, i: 0 };
    const P = this.palette;
    const NB = [[1, 0, 0, 1], [-1, 0, 0, -1], [0, 1, 2, 1], [0, -1, 2, -1]];

    const pickColor = (wx, wy, wz, h, type) => {
      const r = hash(wx, wz, 7);
      if (type === TERRAIN.WATER) return (h >= -1 && r < 0.48) ? P.pebble : P.mud;
      if (wy < h - 1) {
        if (type === TERRAIN.STONE_BANK || type === TERRAIN.PLAZA || type === TERRAIN.ROAD) return r < 0.5 ? P.bank : P.bankDark;
        return P.dirt;
      }
      if (type === TERRAIN.STONE_BANK) return r < 0.5 ? P.bank : P.bankDark;
      if (type === TERRAIN.WALKWAY) return pathAt(P, wx, wz);
      if (type === TERRAIN.ROAD) {
        if (P.snow) return pathAt(P, wx, wz);
        const t = hash(Math.floor(wx / 3), Math.floor(wz / 3), 29);
        return mixRGB(t < 0.5 ? ROAD_DARK_1 : ROAD_DARK_2, ROAD_DARK_1, 0.55);
      }
      if (type === TERRAIN.PLAZA) {
        // 西南门广场：与远景保持一致的 4m×3m 条石错缝
        const swp = (wx + 866) ** 2 + (wz - 216) ** 2 < 36 * 36;
        if (swp) {
          if ((wz % 3 + 3) % 3 === 0 || (wx % 4 + 4) % 4 === 0) return P.plaza2;
          return P.plaza1;
        }
        return plazaAt(P, wx, wz);
      }
      return grassAt(P, wx, wz);
    };

    for (let lz = 0; lz < S; lz++) {
      const plZ = lz + pad;
      const wz = Z0 + lz;
      const rowOff = plZ * W;
      for (let lx = 0; lx < S; lx++) {
        const plX = lx + pad;
        const wx = X0 + lx;
        const idx = rowOff + plX;
        const h = H[idx];
        const type = T[idx];
        // 深水区（离岸超过 18m）水底被深蔚蓝水色柔和覆盖，跳过底面加速构建；近岸 18m 内完整渲染清澈浅滩水底！
        if (type === TERRAIN.WATER && WD[idx] > LAKEBED_RENDER_DISTANCE) continue;

        const top = pickColor(wx, h - 1, wz, h, type);
        const j = 0.96 + hash(wx * 3.1, wz * 5.3) * 0.08;
        emitTerrainFace(state, wx, h - 1, wz, plX, plZ, 1, 1, top[0] * j, top[1] * j, top[2] * j, H, W);

        for (let ni = 0; ni < 4; ni++) {
          const nb = NB[ni];
          const hn = H[(plZ + nb[1]) * W + (plX + nb[0])];
          if (hn < h) {
            const yStart = Math.max(hn, -2);
            // 铺装/路面/步道的竖直落差面（台阶踢面）单独压暗，避免整段台地读成一整块纯白斜面
            const riser = type === TERRAIN.PLAZA || type === TERRAIN.ROAD || type === TERRAIN.WALKWAY || type === TERRAIN.STONE_BANK;
            for (let y = yStart; y < h; y++) {
              const c = riser ? (hash(wx, wz + y, 31) < 0.5 ? P.bankDark : P.bank) : pickColor(wx, y, wz, h, type);
              emitTerrainFace(state, wx, y, wz, plX, plZ, nb[2], nb[3], c[0] * j, c[1] * j, c[2] * j, H, W);
            }
          }
        }
      }
    }

    const chunkGroup = new THREE.Group();
    const disposables = [];
    const propCoords = [];
    const padIds = [];
    const seatIds = [];

    if (state.v > 0) {
      const geo = new THREE.BufferGeometry();
      const vLen = state.v * 3;
      geo.setAttribute('position', new THREE.BufferAttribute(_chunkPosBuf.slice(0, vLen), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(_chunkNorBuf.slice(0, vLen), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(_chunkColBuf.slice(0, vLen), 3));
      const idxArr = state.v <= 65535 ? new Uint16Array(state.i) : new Uint32Array(state.i);
      idxArr.set(_chunkIdxBuf.subarray(0, state.i));
      geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, this.mat);
      mesh.receiveShadow = true;
      // 平地与湖底地形无需投射阴影，关闭 castShadow 直接削减 ~125 阴影 DrawCall 与 ~35 万阴影三角形（视觉零损）
      mesh.castShadow = false;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      chunkGroup.add(mesh);
      disposables.push(geo);
    }

    this._populateFlora(chunkGroup, disposables, propCoords, padIds, seatIds, X0, Z0, S);
    chunkGroup.matrixAutoUpdate = false;
    chunkGroup.updateMatrix();

    return {
      cx,
      cz,
      group: chunkGroup,
      dispose: () => {
        for (const g of disposables) g.dispose();
        if (this.collider) {
          for (const [px, pz] of propCoords) this.collider.removePropColumn(px, pz);
          for (const pid of padIds) this.collider.removeLotusPad(pid);
          for (const sid of seatIds) this.collider.removeSeat(sid);
        }
      },
    };
  }

  _populateFlora(group, disposables, propCoords, padIds, seatIds, X0, Z0, S) {
    const P = this.palette;
    const b = new Builder();
    const lampB = new Builder();
    const emptySolid = () => false;

    // 任意尺寸 3D 实心六面体构建器（支持浮点厚度与微高度，彻底告别任何单面 2D 薄片！）
    const addBox3D = (target, x0, y0, z0, w, h, d, hex) => {
      const c = linc(hex);
      const x1 = x0 + w, y1 = y0 + h, z1 = z0 + d;
      const j = 0.94 + hash(Math.round(x0 * 2), Math.round(z0 * 2)) * 0.12;
      const r = c[0] * j, g = c[1] * j, bl = c[2] * j;
      const pushFace = (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz, sh) => {
        const p = target.n;
        target.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
        target.nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
        const cr = r * sh, cg = g * sh, cb = bl * sh;
        target.col.push(cr, cg, cb, cr, cg, cb, cr, cg, cb, cr, cg, cb);
        target.idx.push(p, p + 1, p + 2, p, p + 2, p + 3);
        target.n += 4;
      };
      pushFace(x0, y1, z0, x0, y1, z1, x1, y1, z1, x1, y1, z0, 0, 1, 0, 1.0);   // 顶
      pushFace(x0, y0, z1, x0, y0, z0, x1, y0, z0, x1, y0, z1, 0, -1, 0, 0.72); // 底
      pushFace(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 1, 0, 0, 0.9);   // +X
      pushFace(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, -1, 0, 0, 0.85); // -X
      pushFace(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1, 0.94);  // +Z
      pushFace(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1, 0.82); // -Z
    };

    const addBoxTo = (target, x0, y0, z0, x1, y1, z1, hex) => {
      const c = linc(hex);
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          for (let z = z0; z <= z1; z++) {
            const j = 0.94 + hash(x + y * 3, z) * 0.12;
            const r = c[0] * j, g = c[1] * j, bl = c[2] * j;
            if (x === x1) target.face(x, y, z, 0, 1, r, g, bl, emptySolid);
            if (x === x0) target.face(x, y, z, 0, -1, r, g, bl, emptySolid);
            if (y === y1) target.face(x, y, z, 1, 1, r, g, bl, emptySolid);
            if (y === y0) target.face(x, y, z, 1, -1, r, g, bl, emptySolid);
            if (z === z1) target.face(x, y, z, 2, 1, r, g, bl, emptySolid);
            if (z === z0) target.face(x, y, z, 2, -1, r, g, bl, emptySolid);
          }
        }
      }
    };
    const addBox = (x0, y0, z0, x1, y1, z1, hex) => addBoxTo(b, x0, y0, z0, x1, y1, z1, hex);

    // 1. 古风路灯 + 可坐木长椅/汉白玉石桌凳 + 翠竹花坛（树木已整体升级交由 vegetation.js 次体素 InstancedMesh 四季管理！）
    for (let wz = Z0 + 4; wz < Z0 + S; wz += 12) {
      for (let wx = X0 + 4; wx < X0 + S; wx += 12) {
        const jx = wx + Math.floor((hash(wx, wz, 1) - 0.5) * 5);
        const jz = wz + Math.floor((hash(wx, wz, 2) - 0.5) * 5);
        const t = sampleTerrain(jx, jz);
        // 全部 14 座湖心岛由定制古建与生态景观模块 1:1 精装，跳过随机路灯/公园木椅
        if (t.isWater || t.type === TERRAIN.ISLAND || t.type === TERRAIN.PLAZA || t.type === TERRAIN.WALKWAY || t.type === TERRAIN.ROAD || t.type === TERRAIN.STONE_BANK) continue;

        // 先执行全量地标、墙体、桥梁与实体建筑碰撞检测（路灯、长椅与花坛均严格避让，彻底消除路灯穿墙/花坛长上桥头！）
        let blockedByLandmark = Math.hypot(jx - 75, jz - (-322)) < 32
          || getBridgeHeight(jx, jz) !== null
          || getBridgeHeight(jx + 3, jz) !== null
          || getBridgeHeight(jx - 3, jz) !== null
          || getBridgeHeight(jx, jz + 3) !== null
          || getBridgeHeight(jx, jz - 3) !== null;
        if (!blockedByLandmark && this.collider && this.collider.isSolid(jx, t.height + 1, jz, true)) {
          blockedByLandmark = true;
        }
        if (!blockedByLandmark) {
          for (let li = 0; li < LANDMARKS.length; li++) {
            const lm = LANDMARKS[li];
            const clearR = lm.id === 'chaoran' ? 42 : (lm.id === 'ferris' ? 28 : 24);
            if (Math.hypot(jx - lm.x, jz - lm.z) < clearR) { blockedByLandmark = true; break; }
          }
        }
        if (!blockedByLandmark) {
          for (let ei = 0; ei < EXTRA_CLEAR_SPOTS.length; ei++) {
            const [ex, ez, er] = EXTRA_CLEAR_SPOTS[ei];
            if (Math.hypot(jx - ex, jz - ez) < er) { blockedByLandmark = true; break; }
          }
        }
        if (blockedByLandmark) continue;

        const nearRoadOrWalk =
          sampleTerrain(jx + 3, jz).type === TERRAIN.ROAD ||
          sampleTerrain(jx - 3, jz).type === TERRAIN.ROAD ||
          sampleTerrain(jx, jz + 3).type === TERRAIN.ROAD ||
          sampleTerrain(jx, jz - 3).type === TERRAIN.ROAD ||
          sampleTerrain(jx + 3, jz).type === TERRAIN.WALKWAY ||
          sampleTerrain(jx - 3, jz).type === TERRAIN.WALKWAY ||
          sampleTerrain(jx, jz + 3).type === TERRAIN.WALKWAY ||
          sampleTerrain(jx, jz - 3).type === TERRAIN.WALKWAY;
        if (nearRoadOrWalk && hash(jx, jz, 31) < 0.24) {
          addBox(jx, t.height, jz, jx, t.height + 4, jz, 0x3a3e45);
          addBoxTo(lampB, jx, t.height + 5, jz, jx, t.height + 5, jz, 0xffe49c);
          if (this.collider) {
            this.collider.addPropColumn(jx, t.height, t.height + 5, jz);
            propCoords.push([jx, jz]);
          }
          continue;
        }

        // 仅在景区园区范围内（edgeDist <= 95）布置木长椅、石桌凳、翠竹与花坛，绝不溢出到外围城市街区！
        if (t.edgeDist > 95) continue;
        const roll = hash(jx, jz, 3);
        if (roll > 0.27) continue;

        const baseY = t.height;
        if (roll < 0.08) {
          // 景区 3D 可坐休息区：调用真实最近水域梯度 getWaterPushDir 自动面向湖面！
          const sid = `chunk_seat_${jx}_${jz}`;
          if (hash(jx, jz, 17) < 0.58) {
            const push = getWaterPushDir(jx, jz);
            const faceEW = Math.abs(push.x) > Math.abs(push.z);
            if (faceEW) {
              const facePosX = push.x >= 0;
              addBox3D(b, jx - 0.3, baseY, jz - 1.2, 1.1, 0.55, 3.4, 0xa86f3d);
              addBox3D(b, facePosX ? jx - 0.45 : jx + 0.68, baseY + 0.55, jz - 1.2, 0.28, 0.9, 3.4, 0x87542b);
              addBox3D(b, jx - 0.35, baseY, jz - 1.2, 1.15, 0.85, 0.35, 0x5e3c24);
              addBox3D(b, jx - 0.35, baseY, jz + 1.85, 1.15, 0.85, 0.35, 0x5e3c24);
              if (this.collider) {
                this.collider.addPropColumn(jx, baseY, baseY + 1, jz);
                propCoords.push([jx, jz]);
                this.collider.addSeat({
                  id: sid, type: 'bench', label: '🪑 按 E 键在湖畔木长椅坐下小憩赏景',
                  x: jx + 0.25, y: baseY + 0.62, z: jz + 0.5,
                  yaw: facePosX ? Math.PI / 2 : -Math.PI / 2, interactRadius: 4.2,
                });
                seatIds.push(sid);
              }
            } else {
              const facePosZ = push.z >= 0;
              addBox3D(b, jx - 1.2, baseY, jz - 0.3, 3.4, 0.55, 1.1, 0xa86f3d);
              addBox3D(b, jx - 1.2, baseY + 0.55, facePosZ ? jz - 0.45 : jz + 0.68, 3.4, 0.9, 0.28, 0x87542b);
              addBox3D(b, jx - 1.2, baseY, jz - 0.35, 0.35, 0.85, 1.15, 0x5e3c24);
              addBox3D(b, jx + 1.85, baseY, jz - 0.35, 0.35, 0.85, 1.15, 0x5e3c24);
              if (this.collider) {
                this.collider.addPropColumn(jx, baseY, baseY + 1, jz);
                propCoords.push([jx, jz]);
                this.collider.addSeat({
                  id: sid, type: 'bench', label: '🪑 按 E 键在湖畔木长椅坐下小憩赏景',
                  x: jx + 0.5, y: baseY + 0.62, z: jz + 0.25,
                  yaw: facePosZ ? 0 : Math.PI, interactRadius: 4.2,
                });
                seatIds.push(sid);
              }
            }
          } else {
            addBox(jx, baseY, jz, jx, baseY + 1, jz, 0xd8d2c5);
            addBox3D(b, jx - 0.4, baseY + 1.0, jz - 0.4, 1.8, 0.32, 1.8, 0xedeae2); // 圆润厚石桌面
            addBox3D(b, jx - 1.8, baseY, jz + 0.1, 0.85, 0.65, 0.85, 0xc8c2b5);
            addBox3D(b, jx + 1.9, baseY, jz + 0.1, 0.85, 0.65, 0.85, 0xc8c2b5);
            if (this.collider) {
              this.collider.addPropColumn(jx, baseY, baseY + 1, jz);
              propCoords.push([jx, jz]);
              this.collider.addSeat({
                id: sid, type: 'stool', label: '🍵 按 E 键在汉白玉石凳坐下歇息',
                x: jx - 1.35, y: baseY + 0.7, z: jz + 0.5, yaw: Math.PI / 2, interactRadius: 4.2,
              });
              seatIds.push(sid);
            }
          }
          continue;
        }
        if (roll < 0.16) {
          const bCol = P.snow ? 0xcde3d2 : 0x3fa34d;
          const bLeaf = P.snow ? 0xeaf5ff : 0x5cc464;
          for (const [bx, bz, bh] of [[0, 0, 7], [2, 0, 6], [1, 2, 8], [-1, 1, 5]]) {
            addBox(jx + bx, baseY, jz + bz, jx + bx, baseY + bh, jz + bz, bCol);
            addBox(jx + bx - 1, baseY + bh, jz + bz, jx + bx + 1, baseY + bh, jz + bz, bLeaf);
          }
          if (this.collider) {
            this.collider.addPropColumn(jx, baseY, baseY + 7, jz);
            propCoords.push([jx, jz]);
          }
          continue;
        }
        if (roll < 0.27) {
          const flowers = P.snow ? [0xf2f8ff, 0xe2eef8] : [0xff5c8a, 0xffd166, 0xc084fc, 0xff8fab];
          addBox(jx - 1, baseY, jz - 1, jx + 1, baseY, jz + 1, P.snow ? 0xdde8f2 : 0x3b8c3f);
          for (const [fx, fz] of [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]]) {
            const fc = flowers[Math.floor(hash(jx + fx, jz + fz, 19) * flowers.length)];
            addBox3D(b, jx + fx + 0.15, baseY + 1, jz + fz + 0.15, 0.7, 0.65, 0.7, fc);
            addBox3D(b, jx + fx + 0.35, baseY + 1.65, jz + fz + 0.35, 0.3, 0.22, 0.3, 0xffe066); // 金黄花蕊
          }
          continue;
        }
      }
    }

    // 1.5 近岸浅滩 3D 菖蒲香蒲芦苇丛 + 水底摇曳水草 & 彩石（透过清亮翡翠水直接可见！）
    for (let wz = Z0 + 2; wz < Z0 + S; wz += 6) {
      for (let wx = X0 + 2; wx < X0 + S; wx += 6) {
        const t = sampleTerrain(wx, wz);
        if (!t.isWater) continue;
        const wd = getWaterSignedDist(wx, wz);
        if (wd > 0.6 && wd < 3.2 && !P.snow && hash(wx, wz, 41) < 0.34) {
          // 岸畔立体翠绿香蒲丛 + 棕褐蒲棒（3D 体素茎秆）
          const reedC = this.season === 'autumn' ? 0xc29b48 : 0x43a047;
          addBox3D(b, wx + 0.1, -1.0, wz + 0.1, 0.24, 2.5, 0.24, reedC);
          addBox3D(b, wx + 0.65, -1.0, wz + 0.45, 0.22, 2.9, 0.22, reedC);
          addBox3D(b, wx + 0.6, 1.45, wz + 0.4, 0.32, 0.55, 0.32, 0x6d4527); // 立体香蒲棒！
          addBox3D(b, wx - 0.3, -1.0, wz + 0.55, 0.22, 2.1, 0.22, 0x56b858);
        } else if (wd >= 1.5 && wd < 11.0 && hash(wx, wz, 43) < 0.38) {
          // 浅水底立体水草与青灰礁石点缀（复刻参考海报清澈水底细节！）
          addBox3D(b, wx, -1.2, wz, 1.1, 0.55, 0.9, 0x607d78);
          if (!P.snow) {
            addBox3D(b, wx + 0.3, -1.0, wz + 0.2, 0.25, 0.75, 0.25, 0x2c8a56);
          }
        }
      }
    }

    // 2. 100% 全 3D 立体荷花池（彻底清除 2D 薄片！带水下荷梗、厚实缺口荷叶、微翘卷边、露珠、双层立体花瓣与金黄莲蓬，大荷叶可真实踩踏！）
    if (P.showLotus) {
      for (const lz of LOTUS_ZONES) {
        if (lz.x + lz.r < X0 || lz.x - lz.r > X0 + S || lz.z + lz.r < Z0 || lz.z - lz.r > Z0 + S) continue;
        const step = lz.smallPond ? 3 : 5;
        const minWaterDist = lz.smallPond ? 0.9 : 1.6;
        for (let wz = Z0 + 2; wz < Z0 + S; wz += step) {
          for (let wx = X0 + 2; wx < X0 + S; wx += step) {
            const d = Math.hypot(wx - lz.x, wz - lz.z);
            if (d > lz.r) continue;
            // 避开精选独立英雄王莲/荷花宝座坐标防重叠
            if (HERO_LOTUS_SPOTS.some((hs) => Math.hypot(wx - hs.x, wz - hs.z) < 4.5)) continue;
            const density = 1 - d / lz.r;
            if (hash(wx, wz, 21) > density * (lz.smallPond ? 0.85 : 0.76)) continue;
            if (getWaterSignedDist(wx, wz) < minWaterDist) continue;

            const leafC = P.lotusLeaf[Math.floor(hash(wx, wz, 22) * P.lotusLeaf.length)];
            const rimC = P.lotusLeaf[0];
            const isTall = !lz.smallPond && hash(wx, wz, 26) < 0.38;
            const padY = lz.smallPond ? 0.06 : (isTall ? 0.65 : 0.14);

            // 水下立体青绿荷梗（从水底 y=-1.5 一直长到荷叶底面！）
            addBox3D(b, wx + 0.36, -1.4, wz + 0.36, 0.24, padY + 1.45, 0.24, 0x2a6e32);

            if (lz.smallPond) {
              // 遐园小荷塘精致浮水睡莲叶（1.4m 径贴水片群，还原 10/13 号实景）
              addBox3D(b, wx - 0.55, padY, wz - 0.30, 1.5, 0.14, 1.05, leafC);
              addBox3D(b, wx - 0.30, padY, wz - 0.55, 1.05, 0.14, 1.5, leafC);
            } else {
              // 3D 立体十字圆盘荷叶（厚 0.24m + 微翘立体叶缘 + V 形缺口 + 晶莹露珠！）
              addBox3D(b, wx - 0.85, padY, wz - 0.45, 2.7, 0.24, 1.9, leafC);
              addBox3D(b, wx - 0.45, padY, wz - 0.85, 1.9, 0.24, 2.7, leafC);
              // 荷叶边缘微翘立体卷边（留出一侧经典 V 形缺口）
              addBox3D(b, wx - 0.85, padY + 0.2, wz - 0.45, 0.28, 0.14, 1.9, rimC);
              addBox3D(b, wx + 1.57, padY + 0.2, wz - 0.45, 0.28, 0.14, 1.9, rimC);
              addBox3D(b, wx - 0.45, padY + 0.2, wz - 0.85, 1.9, 0.14, 0.28, rimC);
              if (hash(wx, wz, 29) < 0.5) {
                addBox3D(b, wx + 0.55, padY + 0.24, wz + 0.45, 0.24, 0.18, 0.24, 0xe0f8ff); // 3D 露珠
              }
            }

            // 注册这片 3D 荷叶为可踩踏平台（团团在任何荷塘都能踩着荷叶轻功水上漂！）
            if (this.collider) {
              const pid = `chunk_pad_${wx}_${wz}`;
              this.collider.addLotusPad({
                id: pid,
                x: wx + 0.5,
                z: wz + 0.5,
                r: 1.45,
                topY: padY + 0.26,
                sink: 0,
              });
              padIds.push(pid);
            }

            // 3D 多层立体盛放荷花（立体花托 + 外层舒展花瓣 + 内层抱合花瓣 + 金黄莲蓬花蕊）
            if (hash(wx, wz, 24) < 0.38) {
              const fHex = P.lotusFlower[Math.floor(hash(wx, wz, 25) * P.lotusFlower.length)];
              const fx = wx + 1.35, fz = wz + 0.85;
              const fy = padY + 0.55;
              addBox3D(b, fx + 0.38, -1.4, fz + 0.38, 0.24, fy + 1.45, 0.24, 0x2f7d38); // 独立花茎
              addBox3D(b, fx + 0.15, fy - 0.12, fz + 0.15, 0.7, 0.18, 0.7, 0x4ca84c);   // 绿色花萼托
              // 外层十字立体花瓣
              addBox3D(b, fx - 0.25, fy, fz + 0.1, 1.5, 0.36, 0.8, fHex);
              addBox3D(b, fx + 0.1, fy, fz - 0.25, 0.8, 0.36, 1.5, fHex);
              // 内层高耸花瓣与金黄莲蓬蕊
              addBox3D(b, fx + 0.05, fy + 0.32, fz + 0.05, 0.9, 0.42, 0.9, 0xfff3f7);
              addBox3D(b, fx + 0.28, fy + 0.72, fz + 0.28, 0.44, 0.24, 0.44, 0xffcf38);
            }
          }
        }
      }
    }

    // 3. 码头木栈道（按各码头实际登船岸向排布长轴与栓船桩，湖西与历下亭专用石木码头跳过防重影）
    for (const dk of DOCKS) {
      if (dk.id === 'huxi_dock' || dk.id === 'lixia_dock') continue;
      if (dk.x < X0 || dk.x >= X0 + S || dk.z < Z0 || dk.z >= Z0 + S) continue;
      const ew = Math.abs(dk.boatX - dk.x) > Math.abs(dk.boatZ - dk.z);
      const rx = ew ? 4 : 3;
      const rz = ew ? 3 : 4;
      addBox(dk.x - rx, 1, dk.z - rz, dk.x + rx, 1, dk.z + rz, 0x9c683e);
      const piles = ew
        ? [[-4, -3], [4, -3], [0, -3], [-4, 3], [4, 3], [0, 3]]
        : [[-3, -4], [3, -4], [-3, 0], [3, 0], [-3, 4], [3, 4]];
      for (const [px, pz] of piles) {
        addBox(dk.x + px, -2, dk.z + pz, dk.x + px, 3, dk.z + pz, 0x5c3c24);
        addBox3D(b, dk.x + px + 0.1, 3.0, dk.z + pz + 0.1, 0.8, 0.25, 0.8, 0xd9a74a); // 桩帽铜箍
      }
    }

    if (b.n > 0) {
      const geo = b.geometry();
      const mesh = new THREE.Mesh(geo, this.mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      group.add(mesh);
      disposables.push(geo);
    }
    if (lampB.n > 0) {
      const lGeo = lampB.geometry();
      const lMesh = new THREE.Mesh(lGeo, this.lampMat);
      lMesh.castShadow = false;
      lMesh.matrixAutoUpdate = false;
      lMesh.updateMatrix();
      group.add(lMesh);
      disposables.push(lGeo);
    }
  }

  dispose() {
    for (const [, entry] of this.chunks) {
      this.group.remove(entry.group);
      entry.dispose();
    }
    this.chunks.clear();
    this.scene.remove(this.group);
    for (const tile of this.macroTiles) {
      this.macroGroup.remove(tile.mesh);
      tile.mesh.geometry.dispose();
    }
    this.macroTiles = [];
    this.scene.remove(this.macroGroup);
    this.macroTerrainMesh = null;
    this.scene.remove(this.heroLotusGroup);
    const disposedGeos = new Set();
    this.heroLotusGroup.traverse((obj) => {
      if (obj.isMesh && obj.geometry && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
    });
    this.lampMat.dispose();
    this.lotusGlowMat.dispose();
  }
}
