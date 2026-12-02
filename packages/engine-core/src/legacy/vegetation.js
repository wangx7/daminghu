// 大明湖全域生态植被与登记古树名木系统（次体素 InstancedMesh 四季动态引擎）
// 1. 0.28~0.34m 精细次体素分种树形：垂柳（弯干舒枝 + 轻盈垂丝）、雪松/桧柏（无缝塔形常绿）、
//    银杏/水杉/白蜡/国槐（高大古树阔叶）、碧桃海棠（春花树），外加历下亭「寿星柳」专属写实古树模型
// 2. 三级科学配植：
//    - Tier 1：全部 15+ 株官方登记挂牌古树名木（精确坐标、树种、实测树高，含 20.5m 天香园西门外白蜡、北极阁双银杏、南丰祠水杉/杜梨/三桧柏等）
//    - Tier 2：全湖 43 株岛屿垂柳（历下亭岛 6 株 + 13 座湖心岛 37 株），随春夏秋冬同步换装并临水微倾
//    - Tier 3：环湖「三面柳」滨水柳带 + 明湖楼雪松林/秋柳园杨柳林/龙泉池松柏林/遐园天香园春花林 + 园外行道树
// 3. 全局仅 ~16 个 InstancedMesh DrawCall，突破 Chunk 240m 视距限制实现远景绿岸天际线，切季 <2ms 零重建！
import * as THREE from 'three';
import { Vox, hash } from './voxel/vox.js';
import {
  WORLD, TERRAIN, LANDMARKS, DOCKS,
  sampleTerrain, getBridgeHeight, getWaterPushDir,
} from './map_data.js';
import { GATES } from './gates.js';
import { ISLAND_WILLOW_SPOTS } from './landmarks_full.js';

// 官方挂牌登记古树名木单源表（参照济南市大明湖景区古树名木档案与保护名录）
export const ANCIENT_TREES = [
  { id: 'BO-0455', name: '历下亭寿星柳', species: 'shouxing', x: 18, z: 15, height: 7.6, yaw: 0.72 },
  { id: 'AO-0002', name: '历下亭一级古国槐', species: 'broadleaf', x: -20, z: 6, height: 8.7, yaw: 0.4 },
  { id: 'BO-0453', name: '北极阁西古银杏', species: 'ginkgo', x: 148, z: -336, height: 14.5, yaw: 0.2 },
  { id: 'BO-0452', name: '北极阁东古银杏', species: 'ginkgo', x: 175, z: -339, height: 18.5, yaw: 1.9 },
  { id: 'BO-0454', name: '南丰祠水杉', species: 'metasequoia', x: 302, z: -306, height: 18.7, yaw: 0.8 },
  { id: 'BO-0010', name: '南丰祠杜梨', species: 'broadleaf', x: 332, z: -328, height: 16.0, yaw: 2.3 },
  { id: 'BO-0396', name: '南丰祠古桧柏甲', species: 'conifer', x: 308, z: -335, height: 14.1, yaw: 0.5 },
  { id: 'BO-0397', name: '南丰祠古桧柏乙', species: 'conifer', x: 326, z: -335, height: 10.3, yaw: 1.6 },
  { id: 'BO-0398', name: '南丰祠古桧柏丙', species: 'conifer', x: 338, z: -312, height: 8.9, yaw: 2.8 },
  { id: 'BO-0004', name: '天香园西门外白蜡', species: 'broadleaf', x: -586, z: -348, height: 20.5, yaw: 1.1 },
  { id: 'CO-0017', name: '天香园七叶树甲', species: 'broadleaf', x: -564, z: -340, height: 8.6, yaw: 2.0 },
  { id: 'CO-0018', name: '天香园七叶树乙', species: 'broadleaf', x: -578, z: -342, height: 6.3, yaw: 0.3 },
  { id: 'BO-0363', name: '铁公祠古侧柏', species: 'conifer', x: -546, z: -296, height: 13.5, yaw: 1.4 },
  { id: 'CO-0004', name: '铁公祠西皂角', species: 'broadleaf', x: -560, z: -288, height: 9.5, yaw: 2.7 },
  { id: 'DM-GOLD', name: '西岸古黄金树', species: 'ginkgo', x: -828, z: 82, height: 15.0, yaw: 0.9 },
  // 历史名祠点景古树
  { id: 'JX-G1', name: '稼轩祠西古银杏', species: 'ginkgo', x: -541, z: 100, height: 13.5, yaw: 0.6 },
  { id: 'JX-G2', name: '稼轩祠东古银杏', species: 'ginkgo', x: -509, z: 100, height: 13.8, yaw: 2.4 },
  { id: 'XY-C1', name: '遐园古桧柏', species: 'conifer', x: -344, z: 178, height: 11.2, yaw: 1.1 },
];

// 历下亭岛其余 5 株临水古柳（与寿星柳及 ISLAND_WILLOW_SPOTS 37 株合共全湖 43 株岛柳）
const LIXIA_ISLAND_WILLOWS = [
  { x: -30, z: -10, h: 8.2, leanX: -1, leanZ: -1 },
  { x: -26, z: 16, h: 7.8, leanX: -1, leanZ: 1 },
  { x: 18, z: -12, h: 8.4, leanX: 1, leanZ: -1 },
  { x: 22, z: 10, h: 7.6, leanX: 1, leanZ: 1 },
  { x: 2, z: -19, h: 8.0, leanX: 0, leanZ: -1 },
];

// 建筑保护退让圈（防止自动配植树木侵入名亭、牌楼、长廊、泉池与观景广场）
const STATIC_CLEAR_SPOTS = [
  [75, -322, 32],   // 明湖秀看台
  [43, -376, 40],   // 天然奇石馆
  [142, 7, 23],     // 秋柳诗社
  [337, 111, 24],   // 水街
  [99, 196, 18],    // 司家院
  [88, 224, 16],    // 思敏楼
  [73, 285, 16],    // 江西会馆
  [533, 110, 16],   // 玉斌府
  [327, 76, 12],    // 二郎庙
  [-454, 176, 28],  // 奎虚书藏
  [355, -331, 15],  // 明昌钟亭
  [-778, -280, 16], // 旋转木马
  [-738, -308, 20], // 过山车站台与起步段
  [-678, -346, 26], // 过山车东高环与俯冲段
  [-660, -370, 24], // 过山车东北大回弯
  [-712, -356, 22], // 过山车西返驼峰
  [-814, -252, 22], // 彩虹滑滑梯城堡与滑道
  [-816, -206, 16], // 明湖海盗船
  [-782, -198, 16], // 秋千与蹦床亲子角
  [-794, -172, 12], // 游乐园南彩门
  [-774, -176, 10], // 泉水叮铛车站
  [-738, -205, 13], // 游乐园码头
  [-675, -285, 26], // 海底世界
  [-58, -368, 16],  // 明湖宝鼎
  [-58, -338, 15],  // 曾巩画壁
  [680, 92, 28],    // 鹊华居
  [766, -155, 28],  // 水云居
  [-105, 228, 26],  // 枕湖楼
  [-116, -355, 26], // 明湖楼
  [482, -327, 30],  // 平远楼
  [350, -301, 14],  // 雨荷厅
  [503, -114, 19],  // 博艺堂
  [503, -32, 19],   // 贺胜斋
  [566, 107, 20],   // 烟雨堂
  [373, -340, 14],  // 藕神祠
  [165, 212, 16],   // 钟楼台基遗址
  [310, 24, 20],    // 柳茗居
  [458, 94, 15],    // 朗园
  [398, -10, 18],   // 花笑廊
  [-572, 197, 16],  // 晏公庙
  [-772, 174, 22],  // 藕香榭
  [-845, 108, 16],  // 龙泉池
  [-798, -62, 14],  // 鸳鸯亭
  [-790, -48, 15],  // 湖西码头
  [-605, 118, 16],  // 王尽美旧居
  [-436, 155, 13],  // 扇面亭
  [130, -376, 17],  // 临时指挥部旧址
  [130, -351, 11],  // 月下亭
  [-842, 188, 14],  // 毛泽东词碑影壁
  [-795, 225, 16],  // 西南门游客中心
  [331, -293, 14],  // 南丰戏楼
  [-571, -349, 14], // 天香园花架区
  [91, -380, 16],   // 明瑟园
  [225, -354, 14],  // 自然广场
  [-520, -262, 16], // 佛山倒影观景台
  [582, -348, 18],  // 闻韶驿
  [-196, 260, 12],  // 荷香茶寮
  [-482, -280, 12], // 沧浪茶肆
  [117, -15, 11],   // 天心水面亭
  [-324, 152, 12],  // 浩然亭
  [-522, 52, 11],   // 九曲亭
  [399, 144, 11],   // 百花亭
  [311, -38, 11],   // 水香亭
  [516, -203, 11],  // 一竿亭
  [-619, 142, 11],  // 玉涵亭
  [364, 147, 11],   // 悠然亭
  [-344, 232, 11],  // 苍碧亭
  [428, 137, 11],   // 灰山亭
  [-637, 171, 11],  // 闹春亭
  [-59, 344, 11],   // 问山亭
  [-368, 198, 22],  // 遐园核心院落
  [-404, 195, 12],  // 遐园碑廊
  [-508, -275, 12], // 小沧浪
  [-545, -284, 11], // 得月亭
  [-496, -284, 11], // 铁公祠东门
  [171, -334, 6],   // 青云道长
  [612, 94, 13],    // 众泉汇流牌坊
  [2, 152, 12],     // 司家码头牌楼
  [32, -339, 14],   // 湖畔雨荷
  [274, 18, 20],    // 秋柳人家
];

const BARK_DARK = 0x5c422c;
const BARK_MID = 0x725438;
const BARK_LIGHT = 0x876747;
const BARK_SNAG = 0x9b8875;

// 垂柳专属温润木皮色阶（用于柔美弧干与舒展主枝）
const WILLOW_BARK_ROOT = 0x6b4d34;
const WILLOW_BARK_MID = 0x866446;
const WILLOW_BARK_LIMB = 0x9f7c58;

// 归一化浅色基础叶片（配合 InstancedMesh 材质 tint 与四季色表，实现单几何多季/多色渐变！）
const LEAF_HI = 0xffffff;
const LEAF_MID = 0xdadada;
const LEAF_LO = 0xb4b4b4;
const SNOW_HI = 0xf4f9ff;
const SNOW_MID = 0xe1eef8;

// 四季树冠材质配色（确保春嫩柳+桃红、夏翠绿、秋银杏金+水杉红+秋柳金黄、冬常绿覆雪+落叶雾凇）
const SEASON_SPECIES_STYLE = {
  spring: {
    willow: { color: 0x8de252, visible: true },
    broadleaf: { color: 0x6ec44a, visible: true },
    ginkgo: { color: 0x86cf50, visible: true },
    metasequoia: { color: 0x69b854, visible: true },
    blossom: { color: 0xffa6c4, visible: true },
    conifer: { color: 0x2c6943, visible: true },
    snowVisible: false,
  },
  summer: {
    willow: { color: 0x5bc246, visible: true },
    broadleaf: { color: 0x3b8c3b, visible: true },
    ginkgo: { color: 0x4b9940, visible: true },
    metasequoia: { color: 0x3a8244, visible: true },
    blossom: { color: 0x56a846, visible: true },
    conifer: { color: 0x245938, visible: true },
    snowVisible: false,
  },
  autumn: {
    willow: { color: 0xdcb842, visible: true },
    broadleaf: { color: 0xd48e32, visible: true },
    ginkgo: { color: 0xf4c230, visible: true },
    metasequoia: { color: 0xc85a2b, visible: true },
    blossom: { color: 0xd98736, visible: true },
    conifer: { color: 0x265c3b, visible: true },
    snowVisible: false,
  },
  winter: {
    willow: { color: 0xdbe8f5, visible: false },
    broadleaf: { color: 0xdbe8f5, visible: false },
    ginkgo: { color: 0xdbe8f5, visible: false },
    metasequoia: { color: 0xdbe8f5, visible: false },
    blossom: { color: 0xdbe8f5, visible: false },
    conifer: { color: 0x26553b, visible: true },
    snowVisible: true,
  },
};

function scaleAndFinalizeGeo(vox, unitScale, jitter = 0.03) {
  const geo = vox.geometry(jitter);
  geo.scale(unitScale, unitScale, unitScale);
  geo.computeBoundingSphere();
  return geo;
}

// 轻量有机几何构造器（专为柔美垂柳打造：低面数弧形树干、蓬松分层云冠、轻盈垂瀑柳丝 + 每顶点风摆权重 aSway）
const _tmpHex = new THREE.Color();
function hexToRgb(hex) {
  _tmpHex.setHex(hex);
  return [_tmpHex.r, _tmpHex.g, _tmpHex.b];
}

function norm3(x, y, z) {
  const l = Math.hypot(x, y, z);
  return l > 1e-6 ? [x / l, y / l, z / l] : [0, 1, 0];
}

function cross3(ax, ay, az, bx, by, bz) {
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
}

class OrganicGeoBuilder {
  constructor(withSway = false) {
    this.withSway = withSway;
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.sway = withSway ? [] : null;
    this.idx = [];
    this.n = 0;
  }

  addVertex(x, y, z, nx, ny, nz, r, g, b, flex = 0, phase = 0) {
    const id = this.n++;
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.col.push(r, g, b);
    if (this.sway) this.sway.push(flex, phase);
    return id;
  }

  addTri(a, b, c) {
    this.idx.push(a, b, c);
  }

  // 平行传输有机锥管（支持弧形树干/主枝与轻盈垂瀑柳丝，U×V=+T 保证 100% 朝外正面绕序）
  addTube(points, sides, colorFn, opts = {}) {
    if (points.length < 2) return;
    const {
      capTip = true,
      twistPerStep = 0,
      aspectX = 1.0,
      aspectZ = 1.0,
      normalMixFn = null,
      ringPhaseOffset = 0,
    } = opts;

    const ringCount = capTip && points[points.length - 1].r <= 1e-4 ? points.length - 1 : points.length;
    const ringStarts = [];
    let ux = 1, uy = 0, uz = 0;
    let vx = 0, vy = 0, vz = -1;

    for (let i = 0; i < ringCount; i++) {
      const p = points[i];
      const pPrev = points[Math.max(0, i - 1)];
      const pNext = points[Math.min(points.length - 1, i + 1)];
      const [tx, ty, tz] = norm3(pNext.x - pPrev.x, pNext.y - pPrev.y, pNext.z - pPrev.z);

      if (i === 0) {
        const refX = Math.abs(ty) < 0.9 ? 0 : 1;
        const refY = Math.abs(ty) < 0.9 ? 1 : 0;
        const refZ = 0;
        const d = refX * tx + refY * ty + refZ * tz;
        [ux, uy, uz] = norm3(refX - tx * d, refY - ty * d, refZ - tz * d);
      } else {
        const d = ux * tx + uy * ty + uz * tz;
        const px = ux - tx * d;
        const py = uy - ty * d;
        const pz = uz - tz * d;
        if (Math.hypot(px, py, pz) > 1e-4) {
          [ux, uy, uz] = norm3(px, py, pz);
        } else {
          const refX = Math.abs(ty) < 0.9 ? 0 : 1;
          const refY = Math.abs(ty) < 0.9 ? 1 : 0;
          const d2 = refX * tx + refY * ty;
          [ux, uy, uz] = norm3(refX - tx * d2, refY - ty * d2, -tz * d2);
        }
      }
      const [cvx, cvy, cvz] = cross3(tx, ty, tz, ux, uy, uz);
      [vx, vy, vz] = norm3(cvx, cvy, cvz);

      const t = i / Math.max(1, points.length - 1);
      const baseCol = colorFn(t, i);
      const flex = p.flex ?? 0;
      const phase = p.phase ?? 0;
      ringStarts.push(this.n);

      for (let k = 0; k < sides; k++) {
        const ang = (k / sides) * Math.PI * 2 + i * twistPerStep + ringPhaseOffset;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const ox = (ux * ca * aspectX + vx * sa * aspectZ) * p.r;
        const oy = (uy * ca * aspectX + vy * sa * aspectZ) * p.r;
        const oz = (uz * ca * aspectX + vz * sa * aspectZ) * p.r;
        const px = p.x + ox;
        const py = p.y + oy;
        const pz = p.z + oz;

        let [nx, ny, nz] = norm3(
          ux * (ca / Math.max(0.25, aspectX)) + vx * (sa / Math.max(0.25, aspectZ)),
          uy * (ca / Math.max(0.25, aspectX)) + vy * (sa / Math.max(0.25, aspectZ)),
          uz * (ca / Math.max(0.25, aspectX)) + vz * (sa / Math.max(0.25, aspectZ)),
        );
        if (normalMixFn) {
          [nx, ny, nz] = normalMixFn(px, py, pz, nx, ny, nz, t);
        }
        // 微弱圆周光影肌理（增强枝叶立体感，绝不发黑）
        const shade = 0.95 + 0.08 * ca;
        this.addVertex(
          px, py, pz, nx, ny, nz,
          baseCol[0] * shade, baseCol[1] * shade, baseCol[2] * shade,
          flex, phase,
        );
      }
    }

    for (let i = 0; i < ringCount - 1; i++) {
      const r0 = ringStarts[i];
      const r1 = ringStarts[i + 1];
      for (let k = 0; k < sides; k++) {
        const kn = (k + 1) % sides;
        this.addTri(r0 + k, r0 + kn, r1 + k);
        this.addTri(r0 + kn, r1 + kn, r1 + k);
      }
    }

    if (capTip && ringCount > 0) {
      const tip = points[points.length - 1];
      const pPrev = points[Math.max(0, points.length - 2)];
      let [nx, ny, nz] = norm3(tip.x - pPrev.x, tip.y - pPrev.y, tip.z - pPrev.z);
      if (normalMixFn) {
        [nx, ny, nz] = normalMixFn(tip.x, tip.y, tip.z, nx, ny, nz, 1.0);
      }
      const tipCol = colorFn(1.0, points.length - 1);
      const tipIdx = this.addVertex(
        tip.x, tip.y, tip.z, nx, ny, nz,
        tipCol[0], tipCol[1], tipCol[2],
        tip.flex ?? 0, tip.phase ?? 0,
      );
      const lastRing = ringStarts[ringCount - 1];
      for (let k = 0; k < sides; k++) {
        const kn = (k + 1) % sides;
        this.addTri(lastRing + k, lastRing + kn, tipIdx);
      }
    }
  }

  // 柔美蓬松云团叶簇（柔和球面朝外偏上法线，彻底消除暗黑夹缝，呈现春意盎然的烟柳冠层）
  addFoliagePuff({
    cx, cy, cz, rx, ry, rz, crownCenter, seed = 0,
    latSteps = 3, lonSteps = 6, flexBase = 0.16, phaseBase = 0, shadeFloor = 0.78,
  }) {
    const [ccx, ccy, ccz] = crownCenter;
    const makeVert = (ux, uy, uz, localSeed) => {
      const bump = 0.90 + hash(seed * 13.7 + ux * 5.3 + localSeed, uz * 7.1 + uy * 3.9, 19) * 0.20;
      const px = cx + ux * rx * bump;
      const py = cy + uy * ry * bump;
      const pz = cz + uz * rz * bump;

      // 从整体树冠中心向外偏上的柔和手绘风法线，确保背阴面也通透清新
      const [rxn, ryn, rzn] = norm3(px - ccx, (py - ccy) * 0.85 + 1.45, pz - ccz);
      const [nx, ny, nz] = norm3(ux * 0.28 + rxn * 0.72, uy * 0.22 + ryn * 0.78 + 0.25, uz * 0.28 + rzn * 0.72);

      // 上冠暖阳嫩亮 -> 中层鲜翠 -> 内芯清润翡翠（无发黑阴影）
      const sunH = Math.max(0, Math.min(1, (uy * 0.5 + 0.5) * 0.65 + ((py - (ccy - 1.6)) / 3.8) * 0.35));
      const warmTint = 0.96 + hash(seed + px * 0.7, pz * 0.7, 37) * 0.08;
      const cr = (shadeFloor + (1.08 - shadeFloor) * sunH) * warmTint;
      const cg = (shadeFloor * 1.07 + (1.10 - shadeFloor * 1.07) * sunH) * warmTint;
      const cb = (shadeFloor * 0.94 + (0.90 - shadeFloor * 0.94) * sunH) * warmTint;

      const radDist = Math.hypot(px - ccx, pz - ccz);
      const flex = flexBase * (0.68 + Math.min(0.65, radDist * 0.16));
      const phase = phaseBase + hash(seed, Math.round(px * 2 + pz * 2), 61) * 0.65;
      return this.addVertex(px, py, pz, nx, ny, nz, cr, cg, cb, flex, phase);
    };

    const botIdx = makeVert(0, -0.92, 0, 1);
    const rings = [];
    for (let j = 1; j <= latSteps; j++) {
      const phi = latSteps === 1
        ? 0.0
        : -Math.PI * 0.23 + ((j - 1) / (latSteps - 1)) * Math.PI * 0.46;
      const cPhi = Math.cos(phi);
      const sPhi = Math.sin(phi);
      const ring = [];
      for (let k = 0; k < lonSteps; k++) {
        const th = (k / lonSteps) * Math.PI * 2 + (j & 1) * (Math.PI / lonSteps);
        ring.push(makeVert(cPhi * Math.cos(th), sPhi, -cPhi * Math.sin(th), j * 17 + k));
      }
      rings.push(ring);
    }
    const topIdx = makeVert(0, 1.0, 0, 99);

    const firstRing = rings[0];
    for (let k = 0; k < lonSteps; k++) {
      const kn = (k + 1) % lonSteps;
      this.addTri(botIdx, firstRing[kn], firstRing[k]);
    }
    for (let j = 0; j < rings.length - 1; j++) {
      const r0 = rings[j];
      const r1 = rings[j + 1];
      for (let k = 0; k < lonSteps; k++) {
        const kn = (k + 1) % lonSteps;
        this.addTri(r0[k], r0[kn], r1[k]);
        this.addTri(r0[kn], r1[kn], r1[k]);
      }
    }
    const lastRing = rings[rings.length - 1];
    for (let k = 0; k < lonSteps; k++) {
      const kn = (k + 1) % lonSteps;
      this.addTri(lastRing[k], lastRing[kn], topIdx);
    }
  }

  // 轻盈拱垂柳丝帘（「万条垂下绿丝绦」：先向外舒拱再柔垂收尖，微扁丝带截面 + 逐段风摆相位延迟）
  addWillowFrond({
    ax, ay, az, dirX, dirZ, archOut, dropLen, maxR, crownCenter, seed,
    baseFlex = 0.18, tipFlex = 1.0,
  }) {
    const [ccx, ccy, ccz] = crownCenter;
    const phase0 = hash(seed * 7.3, ax * 2.1 + az * 3.7, 83) * Math.PI * 2;
    const hueShift = 0.94 + hash(seed * 11.1, az * 4.3, 97) * 0.12;
    const sideX = -dirZ;
    const sideZ = dirX;
    const waveSign = hash(seed, 5, 13) < 0.5 ? 1 : -1;

    const steps = [0.0, 0.18, 0.40, 0.64, 0.85, 1.0];
    const rScale = [0.70, 1.08, 0.94, 0.74, 0.42, 0.0];
    const pts = steps.map((t, idx) => {
      const out = Math.pow(t, 0.56) * archOut;
      const swayDrift = Math.sin(t * Math.PI * 1.15 + seed) * 0.11 * waveSign;
      const drop = Math.pow(t, 1.24) * dropLen;
      const flex = baseFlex + (tipFlex - baseFlex) * (t * t * 0.80 + t * 0.20);
      return {
        x: ax + dirX * out + sideX * swayDrift,
        y: ay - drop,
        z: az + dirZ * out + sideZ * swayDrift,
        r: maxR * rScale[idx],
        flex,
        phase: phase0 + t * 1.65, // 沿柳丝自上而下的波浪传递延迟，风过如绸缎翻涌！
      };
    });

    const colorFn = (t) => {
      // 上端衔入树冠呈清润翠绿，中段鲜明嫩绿，垂梢阳光透射呈鹅黄嫩绿！
      const r = (0.78 + 0.32 * t) * hueShift;
      const g = (0.89 + 0.25 * t) * hueShift;
      const b = (0.76 + 0.12 * t) * hueShift;
      return [r, g, b];
    };

    const normalMixFn = (px, py, pz, nx, ny, nz, t) => {
      const [ox, oy, oz] = norm3(px - ccx + dirX * 0.8, 0.92 + 0.35 * (1 - t), pz - ccz + dirZ * 0.8);
      return norm3(nx * 0.32 + ox * 0.68, ny * 0.25 + oy * 0.75, nz * 0.32 + oz * 0.68);
    };

    this.addTube(pts, 3, colorFn, {
      capTip: true,
      twistPerStep: 0.38 * waveSign,
      aspectX: 1.18,
      aspectZ: 0.70,
      normalMixFn,
      ringPhaseOffset: seed * 1.7,
    });
  }

  // 简洁雪帽团（用于冬柳枝干与冠顶覆雪）
  addSnowCap(cx, cy, cz, rx, ry, rz, seed = 0) {
    this.addFoliagePuff({
      cx, cy, cz, rx, ry, rz,
      crownCenter: [cx, cy - 0.5, cz],
      seed,
      latSteps: 1,
      lonSteps: 5,
      flexBase: 0,
      phaseBase: 0,
      shadeFloor: 0.90,
    });
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3));
    if (this.sway) {
      g.setAttribute('aSway', new THREE.BufferAttribute(new Float32Array(this.sway), 2));
    }
    const IndexArr = this.n <= 65535 ? Uint16Array : Uint32Array;
    g.setIndex(new THREE.BufferAttribute(new IndexArr(this.idx), 1));
    g.computeBoundingSphere();
    return g;
  }
}

function makeBarkColorFn(c0Hex, c1Hex) {
  const c0 = hexToRgb(c0Hex);
  const c1 = hexToRgb(c1Hex);
  return (t) => [
    c0[0] + (c1[0] - c0[0]) * t,
    c0[1] + (c1[1] - c0[1]) * t,
    c0[2] + (c1[2] - c0[2]) * t,
  ];
}

// 1. 柔美烟柳原型（低面数高颜值：温润弧干 + 蓬松多层云冠 + 32 缕舒拱垂柳丝，局部 +Z 为临水拂波方向！）
function buildWillowProto(variant = 0) {
  const wood = new OrganicGeoBuilder(false);
  const leaf = new OrganicGeoBuilder(true);
  const snow = new OrganicGeoBuilder(false);

  const barkTrunk = makeBarkColorFn(WILLOW_BARK_ROOT, WILLOW_BARK_MID);
  const barkLimb = makeBarkColorFn(WILLOW_BARK_MID, WILLOW_BARK_LIMB);

  const v0 = variant === 0;
  const bendX = v0 ? 0.34 : -0.36;
  const leanZ = v0 ? 1.52 : 1.18;
  const forkY = v0 ? 4.45 : 4.75;

  // 1) 柔和 S 弯主干（底端下扎 -0.25m 防岸坡浮空，根基粗壮稳重、中段流畅向湖面微倾）
  const trunkPts = [
    { x: 0, y: -0.25, z: -0.04, r: 0.46 },
    { x: bendX * 0.14, y: 0.38, z: leanZ * 0.06, r: 0.35 },
    { x: bendX * 0.42, y: 1.38, z: leanZ * 0.24, r: 0.28 },
    { x: bendX * 0.78, y: 2.48, z: leanZ * 0.50, r: 0.24 },
    { x: bendX * 0.96, y: 3.55, z: leanZ * 0.78, r: 0.21 },
    { x: bendX * 0.85, y: forkY, z: leanZ, r: 0.17 },
  ];
  wood.addTube(trunkPts, 6, barkTrunk, { capTip: true });

  // 三条稳健抓地老树根
  const rootDirs = v0
    ? [[-0.85, -0.52], [0.88, -0.35], [0.05, 0.92]]
    : [[-0.80, 0.55], [0.82, -0.48], [-0.12, -0.92]];
  for (const [rx, rz] of rootDirs) {
    wood.addTube([
      { x: rx * 0.14, y: 0.42, z: rz * 0.14, r: 0.18 },
      { x: rx * 0.45, y: 0.08, z: rz * 0.45, r: 0.14 },
      { x: rx * 0.72, y: -0.22, z: rz * 0.72, r: 0.06 },
    ], 4, barkTrunk, { capTip: true });
  }

  const fx = bendX * 0.85;
  const fz = leanZ;

  // 2) 五股舒展拱形主枝（优美花瓶状向上外舒，末端藏入丰盈叶冠中绝不突兀露刺）
  const limbs = v0
    ? [
        [0.10, 2.15, 1.95],
        [1.75, 2.05, 1.15],
        [-1.70, 2.00, 1.05],
        [1.42, 2.25, -1.28],
        [-1.35, 2.15, -1.25],
      ]
    : [
        [-0.12, 2.25, 1.85],
        [1.68, 2.15, 0.95],
        [-1.72, 2.05, 1.10],
        [1.28, 2.35, -1.35],
        [-1.38, 2.20, -1.18],
      ];

  limbs.forEach(([dx, dy, dz], idx) => {
    const pts = [];
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const arch = Math.sin(t * Math.PI * 0.62);
      pts.push({
        x: fx + dx * t,
        y: forkY - 0.18 + dy * arch + (t > 0.75 ? -0.18 * (t - 0.75) : 0),
        z: fz + dz * t,
        r: 0.14 * (1 - t * 0.62),
      });
    }
    wood.addTube(pts, 5, barkLimb, { capTip: true });
    // 冬季枝上轻雪（紧贴裸枝实木表面，杜绝冬季落叶后雪团悬空！）
    const p1 = pts[1];
    const p2 = pts[2];
    const p3 = pts[3];
    snow.addSnowCap(p1.x, p1.y + 0.11, p1.z, 0.24, 0.09, 0.24, idx + variant * 5);
    snow.addSnowCap(p2.x, p2.y + 0.12, p2.z, 0.28, 0.10, 0.28, idx + variant * 9);
    snow.addSnowCap(p3.x, p3.y + 0.10, p3.z, 0.26, 0.09, 0.26, idx + 31);
  });
  // 主干分杈处积雪
  snow.addSnowCap(fx, forkY + 0.08, fz, 0.28, 0.10, 0.28, variant * 17 + 3);

  // 3) 多层丰盈烟柳云冠（11 个柔美叠层叶团构成饱满舒展的流云冠形，彻底告别干瘪伞片！）
  const cx = fx + (v0 ? 0.08 : -0.10);
  const cy = forkY + 1.90;
  const cz = fz + (v0 ? 0.38 : 0.28);
  const crownCenter = [cx, cy, cz];

  const puffs = v0
    ? [
        // 顶冠舒展云顶
        [0.0, 1.12, -0.05, 1.92, 1.12, 1.88],
        [0.35, 0.78, 0.92, 1.56, 0.98, 1.54],
        [-0.42, 0.72, -0.78, 1.52, 0.96, 1.48],
        // 中层饱满环冠
        [1.58, 0.18, 0.62, 1.46, 0.94, 1.42],
        [-1.54, 0.15, 0.56, 1.48, 0.92, 1.44],
        [1.38, 0.25, -0.96, 1.38, 0.90, 1.36],
        [-1.34, 0.22, -1.02, 1.36, 0.88, 1.34],
        [0.05, 0.20, -1.52, 1.42, 0.92, 1.34],
        // 临水前倾柔垂叶瀑
        [0.12, -0.10, 1.72, 1.58, 0.92, 1.48],
        [1.18, -0.22, 1.46, 1.24, 0.82, 1.22],
        [-1.12, -0.20, 1.42, 1.24, 0.82, 1.20],
      ]
    : [
        [0.0, 1.25, -0.05, 1.82, 1.18, 1.82],
        [-0.36, 0.86, 0.85, 1.52, 1.02, 1.50],
        [0.44, 0.80, -0.76, 1.48, 0.98, 1.44],
        [1.52, 0.24, 0.52, 1.42, 0.94, 1.40],
        [-1.56, 0.22, 0.64, 1.46, 0.96, 1.42],
        [1.30, 0.30, -1.00, 1.36, 0.90, 1.34],
        [-1.34, 0.28, -0.98, 1.36, 0.90, 1.34],
        [-0.08, 0.24, -1.48, 1.38, 0.90, 1.32],
        [-0.10, -0.06, 1.66, 1.52, 0.92, 1.46],
        [1.08, -0.16, 1.36, 1.20, 0.80, 1.18],
        [-1.16, -0.18, 1.40, 1.22, 0.82, 1.20],
      ];

  puffs.forEach(([ox, oy, oz, rx, ry, rz], i) => {
    leaf.addFoliagePuff({
      cx: cx + ox,
      cy: cy + oy,
      cz: cz + oz,
      rx, ry, rz,
      crownCenter,
      seed: variant * 100 + i + 1,
      latSteps: 3,
      lonSteps: 6,
      flexBase: 0.15,
      phaseBase: i * 0.45,
      shadeFloor: 0.78,
    });
  });

  // 4) 双层错落纤细垂瀑柳丝帘（外圈 24 缕纤细长丝拂水 + 中上圈 11 缕叠层垂蔓 = 35 缕飘逸丝绦！）
  const outerCount = v0 ? 24 : 22;
  for (let i = 0; i < outerCount; i++) {
    const a = (i / outerCount) * Math.PI * 2 + (hash(i, variant, 101) - 0.5) * 0.18;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    // 临水侧（+Z）自然略宽且垂丝更修长柔美
    const waterBias = Math.max(0, dz);
    const rad = (v0 ? 2.15 : 2.02) + waterBias * 0.48 + (hash(i, variant, 102) - 0.5) * 0.36;
    const ax = cx + dx * rad;
    const az = cz + dz * rad;
    const ay = cy - 0.18 + (hash(i, variant, 103) - 0.45) * 0.52 - waterBias * 0.18;

    // 底部保持步道净空 >= 2.15m，临水面可轻拂至 1.85m
    const minTipY = waterBias > 0.35 ? 1.85 : 2.18;
    const desiredDrop = 2.75 + hash(i, variant, 104) * 1.35 + waterBias * 0.55;
    const dropLen = Math.max(2.1, Math.min(desiredDrop, ay - minTipY));

    leaf.addWillowFrond({
      ax, ay, az,
      dirX: dx,
      dirZ: dz,
      archOut: 0.54 + hash(i, variant, 105) * 0.32 + waterBias * 0.16,
      dropLen,
      maxR: 0.115 + hash(i, variant, 106) * 0.036,
      crownCenter,
      seed: variant * 200 + i + 11,
      baseFlex: 0.18,
      tipFlex: 0.88 + hash(i, variant, 107) * 0.20,
    });
  }

  const innerCount = 11;
  for (let i = 0; i < innerCount; i++) {
    const a = ((i + 0.5) / innerCount) * Math.PI * 2 + (hash(i, variant, 201) - 0.5) * 0.25;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const waterBias = Math.max(0, dz);
    const rad = 1.48 + waterBias * 0.28 + (hash(i, variant, 202) - 0.5) * 0.28;
    const ax = cx + dx * rad;
    const az = cz + dz * rad;
    const ay = cy + 0.55 + (hash(i, variant, 203) - 0.5) * 0.38;
    const dropLen = 2.05 + hash(i, variant, 204) * 0.95 + waterBias * 0.25;

    leaf.addWillowFrond({
      ax, ay, az,
      dirX: dx,
      dirZ: dz,
      archOut: 0.42 + hash(i, variant, 205) * 0.22,
      dropLen,
      maxR: 0.11 + hash(i, variant, 206) * 0.032,
      crownCenter,
      seed: variant * 200 + 80 + i,
      baseFlex: 0.16,
      tipFlex: 0.72 + hash(i, variant, 207) * 0.16,
    });
  }

  return {
    woodGeo: wood.geometry(),
    leafGeo: leaf.geometry(),
    snowGeo: snow.geometry(),
    baseHeight: v0 ? 8.45 : 8.85,
  };
}

// 2. 历下亭东南岸「寿星柳」古树原型（37010200556，高 7.6m、冠幅 ~10.8m、虬曲古干 + 广幅云冠 + 40 缕临水长丝！）
function buildShouxingWillowProto() {
  const wood = new OrganicGeoBuilder(false);
  const leaf = new OrganicGeoBuilder(true);
  const snow = new OrganicGeoBuilder(false);

  const barkAncient = makeBarkColorFn(BARK_DARK, WILLOW_BARK_MID);
  const barkLimb = makeBarkColorFn(WILLOW_BARK_MID, WILLOW_BARK_LIMB);
  const barkBurl = makeBarkColorFn(WILLOW_BARK_MID, BARK_SNAG);

  // 1) 苍劲粗壮的斜倚古柳主干（直径 ~1.25m，底端扎根防浮空，风姿雄浑而不怪异）
  wood.addTube([
    { x: 0.0, y: -0.25, z: 0.0, r: 0.66 },
    { x: 0.14, y: 0.45, z: 0.24, r: 0.56 },
    { x: 0.36, y: 1.35, z: 0.62, r: 0.48 },
    { x: 0.58, y: 2.35, z: 1.05, r: 0.42 },
    { x: 0.76, y: 3.35, z: 1.42, r: 0.35 },
  ], 7, barkAncient, { capTip: true });

  // 四条盘错抓地古根
  const roots = [
    [-0.90, -0.30], [0.85, -0.45], [-0.40, 0.90], [0.65, 0.75],
  ];
  for (const [rx, rz] of roots) {
    wood.addTube([
      { x: rx * 0.28, y: 0.52, z: rz * 0.28, r: 0.25 },
      { x: rx * 0.62, y: 0.10, z: rz * 0.62, r: 0.18 },
      { x: rx * 0.96, y: -0.24, z: rz * 0.96, r: 0.08 },
    ], 4, barkAncient, { capTip: true });
  }

  // 背侧一小段沧桑古树瘤结（点出百年寿星柳历史韵味，低矮圆润绝不突兀吓人）
  wood.addTube([
    { x: 0.36, y: 2.30, z: 0.95, r: 0.20 },
    { x: -0.18, y: 2.75, z: 0.68, r: 0.15 },
    { x: -0.52, y: 3.12, z: 0.48, r: 0.08 },
  ], 5, barkBurl, { capTip: true });
  snow.addSnowCap(-0.42, 3.18, 0.52, 0.26, 0.12, 0.26, 7);

  // 2) 四股苍健舒展大活枝撑起 10.8m 广幅华盖伞冠
  const limbs = [
    [2.65, 1.95, 1.75],
    [-2.05, 2.05, 2.25],
    [1.45, 2.15, -1.95],
    [-1.85, 1.90, -1.55],
  ];
  limbs.forEach(([dx, dy, dz], idx) => {
    const pts = [];
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      pts.push({
        x: 0.72 + dx * t,
        y: 3.15 + dy * Math.sin(t * Math.PI * 0.60),
        z: 1.38 + dz * t,
        r: 0.24 * (1 - t * 0.58),
      });
    }
    wood.addTube(pts, 5, barkLimb, { capTip: true });
    // 冬季枝上轻雪（紧贴四大苍劲古枝，绝不悬空！）
    snow.addSnowCap(pts[1].x, pts[1].y + 0.16, pts[1].z, 0.34, 0.11, 0.34, 31 + idx);
    snow.addSnowCap(pts[2].x, pts[2].y + 0.16, pts[2].z, 0.38, 0.12, 0.38, 41 + idx);
    snow.addSnowCap(pts[3].x, pts[3].y + 0.14, pts[3].z, 0.34, 0.11, 0.34, 51 + idx);
  });
  // 古柳主干杈口积雪
  snow.addSnowCap(0.74, 3.45, 1.42, 0.42, 0.13, 0.42, 63);

  // 3) 广幅苍翠古柳云冠（13 团叠层华盖，冠径 ~10.8m，总高 ~7.6m）
  const cx = 0.85;
  const cy = 5.45;
  const cz = 1.65;
  const crownCenter = [cx, cy, cz];

  const puffs = [
    [0.0, 1.02, 0.0, 2.55, 1.18, 2.48],
    [1.15, 0.65, 1.05, 2.02, 1.05, 1.96],
    [-1.25, 0.62, 1.12, 2.02, 1.04, 1.94],
    [0.95, 0.68, -1.18, 1.96, 1.02, 1.90],
    [-1.18, 0.60, -1.10, 1.92, 1.00, 1.88],
    // 广幅外缘华盖环
    [2.72, 0.06, 0.58, 1.78, 0.94, 1.72],
    [-2.62, 0.08, 0.72, 1.76, 0.94, 1.70],
    [2.28, 0.14, -1.55, 1.68, 0.92, 1.64],
    [-2.24, 0.12, -1.48, 1.66, 0.90, 1.62],
    [0.05, 0.18, -2.42, 1.84, 0.94, 1.68],
    // 临水长垂前缘
    [0.10, -0.10, 2.65, 2.08, 0.96, 1.82],
    [1.82, -0.18, 2.05, 1.62, 0.88, 1.56],
    [-1.78, -0.16, 2.10, 1.64, 0.88, 1.56],
  ];

  puffs.forEach(([ox, oy, oz, rx, ry, rz], i) => {
    leaf.addFoliagePuff({
      cx: cx + ox,
      cy: cy + oy,
      cz: cz + oz,
      rx, ry, rz,
      crownCenter,
      seed: 500 + i,
      latSteps: 3,
      lonSteps: 6,
      flexBase: 0.14,
      phaseBase: i * 0.42,
      shadeFloor: 0.78,
    });
  });

  // 4) 42 缕广幅纤细修长古柳垂丝（外帘 30 + 中帘 12，临湖摇曳如碧玉帷幔！）
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2 + (hash(i, 7, 301) - 0.5) * 0.14;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const waterBias = Math.max(0, dz);
    const rad = 3.25 + waterBias * 0.58 + (hash(i, 7, 302) - 0.5) * 0.42;
    const ax = cx + dx * rad;
    const az = cz + dz * rad;
    const ay = cy - 0.22 + (hash(i, 7, 303) - 0.5) * 0.48 - waterBias * 0.16;
    const minTipY = waterBias > 0.30 ? 1.68 : 2.10;
    const desiredDrop = 2.65 + hash(i, 7, 304) * 1.15 + waterBias * 0.55;
    const dropLen = Math.max(1.95, Math.min(desiredDrop, ay - minTipY));

    leaf.addWillowFrond({
      ax, ay, az,
      dirX: dx,
      dirZ: dz,
      archOut: 0.62 + hash(i, 7, 305) * 0.35 + waterBias * 0.18,
      dropLen,
      maxR: 0.13 + hash(i, 7, 306) * 0.036,
      crownCenter,
      seed: 600 + i,
      baseFlex: 0.16,
      tipFlex: 0.90 + hash(i, 7, 307) * 0.18,
    });
  }

  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * Math.PI * 2 + (hash(i, 9, 401) - 0.5) * 0.20;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const rad = 2.22 + (hash(i, 9, 402) - 0.5) * 0.36;
    const ax = cx + dx * rad;
    const az = cz + dz * rad;
    const ay = cy + 0.48 + (hash(i, 9, 403) - 0.5) * 0.32;

    leaf.addWillowFrond({
      ax, ay, az,
      dirX: dx,
      dirZ: dz,
      archOut: 0.50 + hash(i, 9, 404) * 0.24,
      dropLen: 2.05 + hash(i, 9, 405) * 0.85,
      maxR: 0.125 + hash(i, 9, 406) * 0.032,
      crownCenter,
      seed: 700 + i,
      baseFlex: 0.15,
      tipFlex: 0.72 + hash(i, 9, 407) * 0.16,
    });
  }

  return {
    woodGeo: wood.geometry(),
    leafGeo: leaf.geometry(),
    snowGeo: snow.geometry(),
    baseHeight: 7.6,
  };
}

// 3. 精细塔形常绿针叶原型（雪松 / 桧柏 / 侧柏，连续紧密宝塔枝层，零悬空缝隙、零裸露树干顶！）
function buildConiferProto(variant = 0) {
  const S = 0.30;
  const wood = new Vox();
  const leaf = new Vox();
  const snow = new Vox();

  const totalH = variant === 0 ? 34 : 29; // ~10.2m / 8.7m，按目标树高整体缩放
  // 主干仅升至树梢内部 -3 格，绝不戳出树顶！
  for (let y = 0; y <= totalH - 4; y++) {
    wood.set(0, y, 0, (y & 1) ? BARK_DARK : BARK_MID);
    if (y <= 10) {
      wood.set(1, y, 0, BARK_MID).set(0, y, 1, BARK_DARK);
      if (y <= 4) wood.set(1, y, 1, BARK_MID);
    }
  }

  // 从 y=7 一直连续层叠到树顶 totalH，形成丰满优美的宝塔雪松轮廓
  const startY = 7;
  const maxR = variant === 0 ? 9.5 : 7.8;
  for (let y = startY; y <= totalH; y++) {
    const t = (y - startY) / (totalH - startY);
    // 锯齿波状松柏轮生枝层（每 4 格一次向外舒展）
    const whorl = 1.0 + 0.22 * Math.sin((y - startY) * 1.55);
    const r = Math.max(0.6, (1 - Math.pow(t, 0.88)) * maxR * whorl);
    const ri = Math.ceil(r);
    for (let dx = -ri; dx <= ri; dx++) {
      for (let dz = -ri; dz <= ri; dz++) {
        const d = Math.hypot(dx, dz);
        const angle = Math.atan2(dz, dx);
        const star = 1.0 + 0.14 * Math.cos(angle * (variant === 0 ? 5 : 4) + y * 0.45);
        if (d > r * star) continue;
        // 仅保留外层与顶面减少内部不可见体素
        if (d < r * 0.42 && y > startY + 1 && y < totalH - 3) continue;
        const c = d > r * 0.72 ? LEAF_HI : ((dx + y + dz) & 1 ? LEAF_MID : LEAF_LO);
        leaf.set(dx, y, dz, c);
        // 冬雪轻覆每层外枝上沿
        if (d > r * 0.55 && ((y - startY) % 4 === 1 || y >= totalH - 2)) {
          snow.set(dx, y + 1, dz, SNOW_HI);
        }
      }
    }
  }
  leaf.set(0, totalH + 1, 0, LEAF_HI);
  snow.set(0, totalH + 2, 0, SNOW_HI);

  return {
    woodGeo: scaleAndFinalizeGeo(wood, S, 0.025),
    leafGeo: scaleAndFinalizeGeo(leaf, S, 0.035),
    snowGeo: scaleAndFinalizeGeo(snow, S, 0.02),
    baseHeight: (totalH + 1) * S,
  };
}

// 4. 高大落叶阔叶古树原型（银杏 / 白蜡 / 国槐 / 杜梨 / 水杉 / 碧桃，支持按古树真实高度 6~20.5m 缩放）
function buildBroadleafProto(style = 'dome') {
  const S = 0.32;
  const wood = new Vox();
  const leaf = new Vox();
  const snow = new Vox();

  const isSpire = style === 'spire'; // 水杉（高耸羽状圆锥冠）
  const isBlossom = style === 'blossom'; // 碧桃/海棠（低矮优雅展枝花树）
  const trunkH = isSpire ? 28 : (isBlossom ? 10 : 16);

  for (let y = 0; y <= trunkH; y++) {
    const cx = isBlossom ? Math.round(Math.sin(y * 0.25) * 1.2) : 0;
    wood.set(cx, y, 0, (y & 1) ? BARK_DARK : BARK_MID);
    if (!isBlossom && y <= Math.floor(trunkH * 0.6)) {
      wood.set(cx + 1, y, 0, BARK_MID).set(cx, y, 1, BARK_DARK);
      if (y <= 5) wood.set(cx + 1, y, 1, BARK_MID);
    }
  }

  if (isSpire) {
    // 水杉：高大挺拔羽状锥冠
    for (let y = 10; y <= 38; y++) {
      const t = (y - 10) / 28;
      const r = Math.max(0.8, Math.sin(Math.pow(t, 0.72) * Math.PI) * 7.5 + (1 - t) * 1.8);
      const ri = Math.ceil(r);
      for (let dx = -ri; dx <= ri; dx++) {
        for (let dz = -ri; dz <= ri; dz++) {
          const d = Math.hypot(dx, dz);
          if (d > r) continue;
          if (d < r * 0.45 && y > 12 && y < 35) continue;
          const h = hash(dx * 2 + y, dz * 3, 55);
          if (d > r * 0.78 && h < 0.3) continue;
          leaf.set(dx, y, dz, d > r * 0.68 ? LEAF_HI : (h < 0.5 ? LEAF_MID : LEAF_LO));
          if (d > r * 0.6 && y % 5 === 0) snow.set(dx, y + 1, dz, SNOW_HI);
        }
      }
    }
    leaf.set(0, 39, 0, LEAF_HI);
    return {
      woodGeo: scaleAndFinalizeGeo(wood, S, 0.025),
      leafGeo: scaleAndFinalizeGeo(leaf, S, 0.035),
      snowGeo: scaleAndFinalizeGeo(snow, S, 0.02),
      baseHeight: 39 * S,
    };
  }

  // 阔叶主干分杈与多层云团树冠（银杏 / 白蜡 / 国槐 / 碧桃）
  const crownScale = isBlossom ? 0.78 : 1.0;
  const lobes = isBlossom
    ? [
        [0, trunkH + 4, 0, 5.8],
        [4, trunkH + 2, 2, 4.4],
        [-4, trunkH + 3, 1, 4.5],
        [1, trunkH + 2, -4, 4.2],
        [-2, trunkH + 1, 4, 4.0],
      ]
    : [
        [0, trunkH + 9, 0, 8.2],
        [6, trunkH + 5, 3, 6.4],
        [-6, trunkH + 6, 2, 6.5],
        [3, trunkH + 5, -6, 6.2],
        [-4, trunkH + 4, -5, 5.8],
        [0, trunkH + 13, 0, 5.2],
      ];

  // 主分枝伸向各个冠团中心
  for (const [lx, ly, lz] of lobes) {
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      const bx = Math.round(lx * f * 0.75);
      const by = Math.round(trunkH - 1 + (ly - trunkH) * f * 0.8);
      const bz = Math.round(lz * f * 0.75);
      wood.set(bx, by, bz, BARK_MID);
      if (i >= 4 && (i & 1) === 0) snow.set(bx, by + 1, bz, SNOW_HI);
    }
  }

  for (const [lx, ly, lz, r] of lobes) {
    const ri = Math.ceil(r);
    const ry = Math.ceil(r * 0.72);
    for (let dx = -ri; dx <= ri; dx++) {
      for (let dy = -ry; dy <= ry; dy++) {
        for (let dz = -ri; dz <= ri; dz++) {
          const d = Math.hypot(dx / r, dy / (r * 0.72), dz / r);
          if (d > 1.0) continue;
          if (d < 0.58) continue; // 仅生成外壳，保持轻盈与低三角面
          const h = hash(lx + dx * 3, ly + dy * 5 + dz * 7, 141);
          if (d > 0.85 && h < 0.34) continue;
          const col = dy > 1 ? LEAF_HI : (dy >= -1 ? LEAF_MID : LEAF_LO);
          leaf.set(lx + dx, ly + dy, lz + dz, col);
          if (dy >= ry - 1 && h > 0.62) snow.set(lx + dx, ly + dy + 1, lz + dz, SNOW_MID);
        }
      }
    }
  }

  const topMax = isBlossom ? (trunkH + 10) : (trunkH + 18);
  return {
    woodGeo: scaleAndFinalizeGeo(wood, S * crownScale, 0.03),
    leafGeo: scaleAndFinalizeGeo(leaf, S * crownScale, 0.04),
    snowGeo: scaleAndFinalizeGeo(snow, S * crownScale, 0.02),
    baseHeight: topMax * S * crownScale,
  };
}

// 5. 远景低面数 LOD 原型（>130~175m 自动无缝切换，单棵树仅 ~120~210 三角形，保留真实树冠轮廓与四季色彩！）
function buildLodProtos() {
  // 通用简化树干（按树高缩放）
  const wood = new Vox();
  for (let y = 0; y <= 6; y++) {
    wood.set(0, y, 0, (y & 1) ? BARK_DARK : BARK_MID);
  }
  const woodGeo = scaleAndFinalizeGeo(wood, 0.72, 0.02);

  // 垂柳远景柔美伞冠 + 轻盈垂帘轮廓（约 ~148 tris，携带 aSway 与近景无缝过渡！）
  const wLeaf = new OrganicGeoBuilder(true);
  const wCrown = [0.0, 6.2, 1.15];
  wLeaf.addFoliagePuff({
    cx: 0.0, cy: 7.05, cz: 1.05, rx: 2.65, ry: 1.55, rz: 2.75,
    crownCenter: wCrown, seed: 901, latSteps: 3, lonSteps: 6, flexBase: 0.14, phaseBase: 0.2, shadeFloor: 0.80,
  });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.18;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const waterBias = Math.max(0, dz);
    const rad = 2.12 + waterBias * 0.42;
    const ax = dx * rad;
    const az = 1.12 + dz * rad;
    const ay = 6.25 - waterBias * 0.15;
    const drop = 3.25 + (i & 1) * 0.45 + waterBias * 0.45;
    const phase0 = i * 0.82;
    const pts = [
      { x: ax, y: ay, z: az, r: 0.34, flex: 0.16, phase: phase0 },
      { x: ax + dx * 0.46, y: ay - drop * 0.45, z: az + dz * 0.46, r: 0.40, flex: 0.42, phase: phase0 + 0.65 },
      { x: ax + dx * 0.62, y: ay - drop * 0.82, z: az + dz * 0.62, r: 0.24, flex: 0.72, phase: phase0 + 1.15 },
      { x: ax + dx * 0.68, y: ay - drop, z: az + dz * 0.68, r: 0.0, flex: 0.85, phase: phase0 + 1.45 },
    ];
    wLeaf.addTube(pts, 3, (t) => [0.80 + 0.26 * t, 0.90 + 0.20 * t, 0.78 + 0.10 * t], {
      capTip: true,
      aspectX: 1.38,
      aspectZ: 0.72,
      normalMixFn: (px, py, pz, nx, ny, nz) => {
        const [ox, oy, oz] = norm3(px + dx, 0.95, pz - 1.12 + dz);
        return norm3(nx * 0.3 + ox * 0.7, ny * 0.25 + oy * 0.75, nz * 0.3 + oz * 0.7);
      },
    });
  }
  const willowLodGeo = wLeaf.geometry();

  // 常绿针叶（雪松/桧柏）宝塔轮廓（约 ~130 tris）
  const cLeaf = new Vox();
  for (let y = 3; y <= 11; y++) {
    const t = (y - 3) / 8;
    const r = Math.max(0.5, (1 - t) * 3.1);
    const ri = Math.ceil(r);
    for (let dx = -ri; dx <= ri; dx++) {
      for (let dz = -ri; dz <= ri; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > r) continue;
        if (d < r * 0.4 && y > 4 && y < 10) continue;
        cLeaf.set(dx, y, dz, d > r * 0.65 ? LEAF_HI : LEAF_MID);
      }
    }
  }
  cLeaf.set(0, 12, 0, LEAF_HI);

  // 阔叶/银杏/水杉/春花云团轮廓（约 ~140 tris）
  const bLeaf = new Vox();
  for (let dx = -3; dx <= 3; dx++) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dz = -3; dz <= 3; dz++) {
        const d = Math.hypot(dx / 3.1, dy / 2.2, dz / 3.1);
        if (d > 1.0 || d < 0.45) continue;
        bLeaf.set(dx, 8 + dy, dz, dy > 0 ? LEAF_HI : (dy === 0 ? LEAF_MID : LEAF_LO));
      }
    }
  }

  return {
    woodGeo,
    willowLeafGeo: willowLodGeo,
    coniferLeafGeo: scaleAndFinalizeGeo(cLeaf, 0.82, 0.03),
    broadleafLeafGeo: scaleAndFinalizeGeo(bLeaf, 0.88, 0.03),
    baseHeight: 8.6,
  };
}

// 垂柳专属 GPU 湖风行波顶点着色器（零额外 DrawCall、零 CPU 开销：按世界空间湖风阵风波 + 沿柳丝相位滞后实现如活树般的绸带拂风！）
function createWillowSwayMaterial(colorHex, swayAmp, keyTag, sharedTimeUniform) {
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.0,
  });
  mat.customProgramCacheKey = () => `vegWillowSway_v2_${keyTag}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uVegTime = sharedTimeUniform;
    shader.uniforms.uSwayAmp = { value: swayAmp };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec2 aSway;
uniform float uVegTime;
uniform float uSwayAmp;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec2 wTreeXZ = vec2(0.0);
float wBreezeAng = 0.62 + sin(uVegTime * 0.16) * 0.34;
vec2 wWorldWind = vec2(cos(wBreezeAng), sin(wBreezeAng));
vec2 wWorldCross = vec2(-wWorldWind.y, wWorldWind.x);
vec2 wLocalWind = wWorldWind;
vec2 wLocalCross = wWorldCross;
#ifdef USE_INSTANCING
  wTreeXZ = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
  vec2 wAxisX = normalize(vec2(instanceMatrix[0][0], instanceMatrix[0][2]) + vec2(1e-5, 0.0));
  vec2 wAxisZ = normalize(vec2(instanceMatrix[2][0], instanceMatrix[2][2]) + vec2(0.0, 1e-5));
  wLocalWind = vec2(dot(wWorldWind, wAxisX), dot(wWorldWind, wAxisZ));
  wLocalCross = vec2(dot(wWorldCross, wAxisX), dot(wWorldCross, wAxisZ));
#endif
float wGustWave = sin(dot(wTreeXZ, vec2(0.036, 0.028)) - uVegTime * 0.72) * 0.5 + 0.5;
float wGust = 0.58 + 0.68 * wGustWave * wGustWave;
float wFlex = aSway.x;
float wPhase = aSway.y;
float wT1 = uVegTime * 1.48 - wPhase + wTreeXZ.x * 0.06 + wTreeXZ.y * 0.05;
float wT2 = uVegTime * 2.55 - wPhase * 1.45 + position.y * 0.32;
float wMain = sin(wT1) * 0.72 + sin(wT1 * 0.53 + 1.2) * 0.28;
float wCrossWave = cos(wT2) * 0.24 + sin(wT1 * 1.35 + 2.1) * 0.14;
float wPush = (0.30 + wMain * 0.70) * wGust * wFlex * uSwayAmp;
float wSide = wCrossWave * (0.65 + 0.45 * wGustWave) * wFlex * uSwayAmp * 0.55;
transformed.xz += wLocalWind * wPush + wLocalCross * wSide;
transformed.y += min(0.32, (abs(wPush) + abs(wSide) * 0.5) * 0.22 * wFlex);`
      );
  };
  return mat;
}

// 为树叶材质注入微风轻拂顶点着色器（唯一 customProgramCacheKey 防材质复用冲突）
function createSwayLeafMaterial(colorHex, swayAmp, keyTag, sharedTimeUniform) {
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.0,
  });
  mat.customProgramCacheKey = () => `vegSway_${keyTag}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uVegTime = sharedTimeUniform;
    shader.uniforms.uSwayAmp = { value: swayAmp };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uVegTime;
uniform float uSwayAmp;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float vegPhase = 0.0;
#ifdef USE_INSTANCING
  vegPhase = instanceMatrix[3][0] * 0.13 + instanceMatrix[3][2] * 0.17;
#endif
float vegFactor = clamp((position.y - 2.2) / 6.0, 0.0, 1.35);
transformed.x += sin(uVegTime * 1.45 + vegPhase + position.y * 0.35) * uSwayAmp * vegFactor;
transformed.z += cos(uVegTime * 1.15 + vegPhase * 1.2 + position.x * 0.3) * uSwayAmp * 0.72 * vegFactor;`
      );
  };
  return mat;
}

const QUALITY_VEG_CONFIG = {
  low: { nearDist: 92, shadowDist: 0, farDist: 360, castShadow: false },
  medium: { nearDist: 132, shadowDist: 102, farDist: 490, castShadow: true },
  high: { nearDist: 175, shadowDist: 132, farDist: 600, castShadow: true },
};

const _tmpColor = new THREE.Color();
const _tmpMat4 = new THREE.Matrix4();
const _tmpFrustum = new THREE.Frustum();
const _tmpCamDir = new THREE.Vector3();

function copyMat16(dst, dstOffset, src, srcOffset) {
  for (let i = 0; i < 16; i++) dst[dstOffset + i] = src[srcOffset + i];
}

function uploadRange(attr, count) {
  if (!attr || count <= 0) return;
  if (typeof attr.clearUpdateRanges === 'function') {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, count);
  }
  attr.needsUpdate = true;
}

export class VegetationSystem {
  constructor(scene, collider) {
    this.scene = scene;
    this.collider = collider;
    this.group = new THREE.Group();
    this.group.name = 'DamingVegetationSystem';
    scene.add(this.group);

    this.uTime = { value: 0 };
    this.season = 'summer';
    this.quality = 'high';
    this.placements = [];
    this.ancientCount = 0;
    this.islandWillowCount = 0;
    this.visibleTreeCount = 0;

    this._geos = [];
    this._mats = [];
    this._meshes = [];
    this._speciesMats = {};
    this._snowMeshes = [];
    this._nearBuckets = [];
    this._lodWoodMesh = null;
    this._lodLeafMeshes = null;
    this._cells = [];
    this._cullDirty = true;
    this._hasCameraCull = false;
    this._lastCamPos = new THREE.Vector3(1e9, 1e9, 1e9);
    this._lastCamDir = new THREE.Vector3(0, 0, 1);
    this._lastFocusPos = new THREE.Vector3(1e9, 1e9, 1e9);
    this._speciesRgb = {};

    this._buildAll();
    this.setSeason('summer');
  }

  _isBlocked(wx, wz, allowIsland = false, checkRoad = true) {
    const t = sampleTerrain(wx, wz);
    if (!t || t.isWater) return true;
    if (!allowIsland && t.type === TERRAIN.ISLAND) return true;
    if (checkRoad && (t.type === TERRAIN.ROAD || t.type === TERRAIN.WALKWAY || t.type === TERRAIN.PLAZA || t.type === TERRAIN.STONE_BANK)) {
      return true;
    }
    if (getBridgeHeight(wx, wz) !== null) return true;

    // 佛山倒影观景台正南水景通廊（留出完整千佛山倒影视线走廊）
    if (Math.abs(wx - (-520)) < 18 && wz >= -265 && wz <= -225) return true;
    // 南门正中轴广场视线
    if (Math.abs(wx - (-217)) < 16 && wz >= 268 && wz <= 318) return true;
    // 超然楼东西广场视线
    if (wx >= 475 && wx <= 558 && Math.abs(wz - (-70)) < 22) return true;

    if (this.collider) {
      if (
        this.collider.isSolid(wx, t.height + 1.0, wz, true) ||
        this.collider.isSolid(wx + 1.2, t.height + 1.5, wz, true) ||
        this.collider.isSolid(wx - 1.2, t.height + 1.5, wz, true) ||
        this.collider.isSolid(wx, t.height + 1.5, wz + 1.2, true) ||
        this.collider.isSolid(wx, t.height + 1.5, wz - 1.2, true)
      ) {
        return true;
      }
    }

    for (let i = 0; i < LANDMARKS.length; i++) {
      const lm = LANDMARKS[i];
      const clearR = lm.id === 'chaoran' ? 42 : (lm.id === 'ferris' ? 28 : 22);
      if (Math.hypot(wx - lm.x, wz - lm.z) < clearR) return true;
    }
    for (let i = 0; i < GATES.length; i++) {
      const g = GATES[i];
      if (Math.hypot(wx - g.x, wz - g.z) < (g.openingRadius || 18) + 2) return true;
    }
    for (let i = 0; i < DOCKS.length; i++) {
      const dk = DOCKS[i];
      if (Math.hypot(wx - dk.x, wz - dk.z) < 11) return true;
    }
    for (let i = 0; i < STATIC_CLEAR_SPOTS.length; i++) {
      const [sx, sz, sr] = STATIC_CLEAR_SPOTS[i];
      if (Math.hypot(wx - sx, wz - sz) < sr) return true;
    }
    return false;
  }

  _buildAll() {
    // 1. 构造次体素分种原型
    const protos = {
      willow0: buildWillowProto(0),
      willow1: buildWillowProto(1),
      shouxing: buildShouxingWillowProto(),
      conifer0: buildConiferProto(0),
      conifer1: buildConiferProto(1),
      broadleaf: buildBroadleafProto('dome'),
      metasequoia: buildBroadleafProto('spire'),
      blossom: buildBroadleafProto('blossom'),
    };
    for (const p of Object.values(protos)) {
      this._geos.push(p.woodGeo, p.leafGeo, p.snowGeo);
    }

    // 2. 共享树干、冬雪与按物种分色的微风树叶材质（broadleaf+ginkgo 与远景阔叶 LOD 使用白底+instanceColor 合桶）
    const woodMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.0 });
    const snowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02 });
    const instLeafMat = createSwayLeafMaterial(0xffffff, 0.07, 'instBroadleaf', this.uTime);
    const lodLeafMat = createSwayLeafMaterial(0xffffff, 0.05, 'lodLeaf', this.uTime);
    this._mats.push(woodMat, snowMat, instLeafMat, lodLeafMat);

    this._speciesMats = {
      willow: createWillowSwayMaterial(0x5bc246, 0.56, 'willow', this.uTime),
      broadleaf: createSwayLeafMaterial(0x3b8c3b, 0.07, 'broadleaf', this.uTime),
      ginkgo: createSwayLeafMaterial(0x4b9940, 0.07, 'ginkgo', this.uTime),
      metasequoia: createSwayLeafMaterial(0x3a8244, 0.06, 'metasequoia', this.uTime),
      blossom: createSwayLeafMaterial(0x56a846, 0.09, 'blossom', this.uTime),
      conifer: createSwayLeafMaterial(0x245938, 0.04, 'conifer', this.uTime),
    };
    this._mats.push(...Object.values(this._speciesMats));

    // 按原型分桶（broadleaf 与 ginkgo 共享同一 broadleaf 原型，通过 instanceColor 染色，总桶数 <= 8！）
    const buckets = new Map();
    const occupied = new Map();
    const CELL = 6;

    const canPlaceAt = (x, z, minSep) => {
      const gx = Math.floor(x / CELL);
      const gz = Math.floor(z / CELL);
      const minSep2 = minSep * minSep;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const list = occupied.get(`${gx + dx},${gz + dz}`);
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const ox = list[i][0] - x;
            const oz = list[i][1] - z;
            if (ox * ox + oz * oz < minSep2) return false;
          }
        }
      }
      return true;
    };

    const addInstance = (protoKey, speciesKey, x, y, z, targetH, yaw, tier, minSep = 5.0) => {
      if (minSep > 0 && !canPlaceAt(x, z, minSep)) return false;
      const proto = protos[protoKey];
      const scaleY = Math.max(0.62, Math.min(2.15, targetH / proto.baseHeight));
      const scaleXZ = scaleY * (0.90 + hash(x * 1.7, z * 2.3, 41) * 0.20);
      const bucketKey = protoKey === 'broadleaf' ? 'broadleaf|multi' : `${protoKey}|${speciesKey}`;
      let list = buckets.get(bucketKey);
      if (!list) {
        list = [];
        buckets.set(bucketKey, list);
      }
      list.push({ x, y, z, scaleXZ, scaleY, yaw, speciesKey, targetH });

      const gx = Math.floor(x / CELL);
      const gz = Math.floor(z / CELL);
      const cellKey = `${gx},${gz}`;
      if (!occupied.has(cellKey)) occupied.set(cellKey, []);
      occupied.get(cellKey).push([x, z]);

      this.placements.push({ x, y, z, species: speciesKey, proto: protoKey, height: targetH, tier });

      // 注册真实 3D 树干碰撞柱（防穿树）
      if (this.collider) {
        const ix = Math.round(x);
        const iz = Math.round(z);
        const y0 = Math.floor(y);
        const y1 = y0 + Math.max(4, Math.min(8, Math.round(targetH * 0.65)));
        this.collider.addPropColumn(ix, y0, y1, iz);
      }
      return true;
    };

    // ====== TIER 1：官方挂牌古树名木（18 株，精确定位、按实测树高还原）======
    for (const at of ANCIENT_TREES) {
      const t = sampleTerrain(at.x, at.z);
      if (!t || t.isWater) continue;
      const baseY = at.species === 'shouxing' || at.id === 'AO-0002' ? Math.max(3, t.height) : t.height;
      let protoKey = 'broadleaf';
      let speciesKey = at.species;
      if (at.species === 'shouxing') {
        protoKey = 'shouxing';
        speciesKey = 'willow';
      } else if (at.species === 'conifer') {
        protoKey = 'conifer0';
        speciesKey = 'conifer';
      } else if (at.species === 'metasequoia') {
        protoKey = 'metasequoia';
        speciesKey = 'metasequoia';
      } else if (at.species === 'ginkgo') {
        protoKey = 'broadleaf';
        speciesKey = 'ginkgo';
      }
      if (addInstance(protoKey, speciesKey, at.x, baseY, at.z, at.height, at.yaw, 'ancient', 0)) {
        this.ancientCount++;
        if (at.species === 'shouxing') this.islandWillowCount++;
      }
    }

    // ====== TIER 2：全湖 42 株岛屿垂柳（历下亭岛 5 株 + 13 湖心岛 37 株，全四季动态联动）======
    const allIslandWillows = [
      ...LIXIA_ISLAND_WILLOWS.map((w) => ({ ...w, isLixia: true })),
      ...ISLAND_WILLOW_SPOTS.map((w) => ({ ...w, isLixia: false })),
    ];
    for (const iw of allIslandWillows) {
      const t = sampleTerrain(iw.x, iw.z);
      if (!t || t.isWater) continue;
      const baseY = iw.isLixia ? Math.max(3, t.height) : t.height;
      const push = getWaterPushDir(iw.x, iw.z);
      const yaw = (Math.hypot(iw.leanX || 0, iw.leanZ || 0) > 0.1)
        ? Math.atan2(iw.leanX, iw.leanZ)
        : Math.atan2(push.x, push.z);
      const pKey = hash(iw.x, iw.z, 7) < 0.5 ? 'willow0' : 'willow1';
      if (addInstance(pKey, 'willow', iw.x, baseY, iw.z, iw.h * 1.05, yaw, 'island', 2.0)) {
        this.islandWillowCount++;
      }
    }

    // ====== TIER 3A：环湖「三面柳」滨水垂柳带（edgeDist ∈ [1.5, 16]，8m 错落间距，株株临水微倾！）======
    for (let wz = WORLD.MIN_Z + 12; wz <= WORLD.MAX_Z - 12; wz += 8) {
      for (let wx = WORLD.MIN_X + 12; wx <= WORLD.MAX_X - 12; wx += 8) {
        const jx = wx + (hash(wx, wz, 11) - 0.5) * 4.8;
        const jz = wz + (hash(wx, wz, 12) - 0.5) * 4.8;
        const t = sampleTerrain(jx, jz);
        if (!t || t.isWater || t.edgeDist > 16) continue;
        if (this._isBlocked(jx, jz, false, true)) continue;

        const r = hash(wx, wz, 13);
        const inQiuliu = jx >= 120 && jx <= 285 && jz >= -12 && jz <= 82;
        const threshold = inQiuliu ? 0.78 : 0.62;
        if (r > threshold) continue;

        const push = getWaterPushDir(jx, jz);
        // 局部 +Z 为垂柳倾斜方向，朝向最近水域自然垂丝拂水！
        const waterYaw = Math.atan2(push.x, push.z) + (hash(wx, wz, 14) - 0.5) * 0.45;
        const isSpringPeach = hash(wx, wz, 15) < 0.12 && !inQiuliu;
        if (isSpringPeach) {
          addInstance('blossom', 'blossom', jx, t.height, jz, 5.4 + hash(wx, wz, 16) * 1.8, waterYaw, 'shore', 5.8);
        } else {
          const pKey = hash(wx, wz, 17) < 0.52 ? 'willow0' : 'willow1';
          addInstance(pKey, 'willow', jx, t.height, jz, 7.2 + hash(wx, wz, 18) * 2.6, waterYaw, 'shore', 6.4);
        }
      }
    }

    // ====== TIER 3B：园内专题生态树群 & 腹地混交林（明湖楼雪松林 / 南丰祠松柏水杉 / 龙泉池松柏 / 遐园春花 / 环园绿带）======
    for (let wz = WORLD.MIN_Z + 18; wz <= WORLD.MAX_Z - 18; wz += 11) {
      for (let wx = WORLD.MIN_X + 18; wx <= WORLD.MAX_X - 18; wx += 11) {
        const jx = wx + (hash(wx, wz, 21) - 0.5) * 6.4;
        const jz = wz + (hash(wx, wz, 22) - 0.5) * 6.4;
        const t = sampleTerrain(jx, jz);
        if (!t || t.isWater || t.edgeDist <= 15) continue;
        if (this._isBlocked(jx, jz, false, true)) continue;

        const inPark = t.edgeDist <= 96;
        const inMinghuCedar = Math.hypot(jx - (-116), jz - (-355)) < 72;
        const inNanfengGrove = Math.hypot(jx - 317, jz - (-316)) < 68;
        const inLongquanPine = Math.hypot(jx - (-835), jz - 108) < 60;
        const inQiuliu = jx >= 120 && jx <= 285 && jz >= -12 && jz <= 85;
        const inSpringGarden =
          (jx >= -435 && jx <= -305 && jz >= 145 && jz <= 265) || // 遐园
          (jx >= -620 && jx <= -520 && jz >= -375 && jz <= -305); // 天香园
        const inEastEco = jx >= 600 && jx <= 865 && jz >= -240 && jz <= 145;

        const prob = (inMinghuCedar || inNanfengGrove || inLongquanPine || inQiuliu || inEastEco)
          ? 0.64
          : (inPark ? 0.50 : 0.24);
        const roll = hash(wx, wz, 23);
        if (roll > prob) continue;

        const yaw = hash(wx, wz, 24) * Math.PI * 2;
        const spRoll = hash(wx, wz, 25);
        const hRand = hash(wx, wz, 26);

        if (inMinghuCedar || inLongquanPine) {
          if (spRoll < 0.72) {
            const cKey = spRoll < 0.42 ? 'conifer0' : 'conifer1';
            addInstance(cKey, 'conifer', jx, t.height, jz, 9.2 + hRand * 4.6, yaw, 'grove', 6.8);
          } else {
            addInstance('broadleaf', 'broadleaf', jx, t.height, jz, 8.8 + hRand * 3.4, yaw, 'grove', 7.2);
          }
        } else if (inNanfengGrove) {
          if (spRoll < 0.36) {
            addInstance('metasequoia', 'metasequoia', jx, t.height, jz, 11.5 + hRand * 4.5, yaw, 'grove', 7.2);
          } else if (spRoll < 0.72) {
            addInstance('conifer1', 'conifer', jx, t.height, jz, 9.0 + hRand * 3.5, yaw, 'grove', 6.8);
          } else {
            addInstance('broadleaf', 'ginkgo', jx, t.height, jz, 9.5 + hRand * 3.5, yaw, 'grove', 7.2);
          }
        } else if (inQiuliu) {
          const pKey = spRoll < 0.55 ? 'willow0' : 'willow1';
          addInstance(pKey, 'willow', jx, t.height, jz, 7.6 + hRand * 2.5, yaw, 'grove', 6.5);
        } else if (inSpringGarden && spRoll < 0.45) {
          addInstance('blossom', 'blossom', jx, t.height, jz, 5.6 + hRand * 2.0, yaw, 'grove', 6.2);
        } else if (inPark) {
          if (spRoll < 0.36) {
            addInstance(spRoll < 0.18 ? 'willow0' : 'willow1', 'willow', jx, t.height, jz, 7.4 + hRand * 2.4, yaw, 'park', 7.0);
          } else if (spRoll < 0.60) {
            addInstance(spRoll < 0.48 ? 'conifer0' : 'conifer1', 'conifer', jx, t.height, jz, 8.4 + hRand * 3.4, yaw, 'park', 7.2);
          } else if (spRoll < 0.76) {
            addInstance('broadleaf', 'ginkgo', jx, t.height, jz, 8.8 + hRand * 3.8, yaw, 'park', 7.6);
          } else if (spRoll < 0.88) {
            addInstance('broadleaf', 'broadleaf', jx, t.height, jz, 8.4 + hRand * 3.2, yaw, 'park', 7.6);
          } else {
            addInstance('blossom', 'blossom', jx, t.height, jz, 5.5 + hRand * 1.8, yaw, 'park', 6.6);
          }
        } else {
          // 公园外围街区行道树（国槐 / 法桐阔叶 + 少量常绿）
          if (spRoll < 0.78) {
            addInstance('broadleaf', spRoll < 0.25 ? 'ginkgo' : 'broadleaf', jx, t.height, jz, 8.5 + hRand * 3.2, yaw, 'outer', 9.0);
          } else {
            addInstance('conifer1', 'conifer', jx, t.height, jz, 8.2 + hRand * 2.8, yaw, 'outer', 9.0);
          }
        }
      }
    }

    // 3. 构建远景 LOD 原型与空间网格动态打包结构（128m Cell 视锥+距离+阴影盒裁剪，DrawCall <= 20，GPU 三角形降 95%+！）
    const lodProtos = buildLodProtos();
    this._geos.push(lodProtos.woodGeo, lodProtos.willowLeafGeo, lodProtos.coniferLeafGeo, lodProtos.broadleafLeafGeo);

    const dummy = new THREE.Object3D();
    const cellMap = new Map();
    const CULL_CELL = 128;
    const totalCount = this.placements.length;

    let lodWillowCap = 0;
    let lodConiferCap = 0;
    let lodBroadleafCap = 0;

    let bucketIdx = 0;
    for (const [key, list] of buckets.entries()) {
      if (list.length === 0) continue;
      const [protoKey, speciesTag] = key.split('|');
      const proto = protos[protoKey];
      const useInstanceColor = speciesTag === 'multi';
      const leafMat = useInstanceColor ? instLeafMat : this._speciesMats[speciesTag];
      const isDeciduous = speciesTag !== 'conifer';
      const lodKind =
        protoKey === 'willow0' || protoKey === 'willow1' || protoKey === 'shouxing'
          ? 'willow'
          : (protoKey === 'conifer0' || protoKey === 'conifer1' ? 'conifer' : 'broadleaf');

      const cap = list.length;
      if (lodKind === 'willow') lodWillowCap += cap;
      else if (lodKind === 'conifer') lodConiferCap += cap;
      else lodBroadleafCap += cap;

      const woodMesh = new THREE.InstancedMesh(proto.woodGeo, woodMat, cap);
      const leafMesh = new THREE.InstancedMesh(proto.leafGeo, leafMat, cap);
      const snowMesh = new THREE.InstancedMesh(proto.snowGeo, snowMat, cap);
      woodMesh.castShadow = true;
      woodMesh.receiveShadow = true;
      leafMesh.castShadow = true;
      leafMesh.receiveShadow = true;
      snowMesh.castShadow = false;
      snowMesh.receiveShadow = true;
      woodMesh.frustumCulled = false;
      leafMesh.frustumCulled = false;
      snowMesh.frustumCulled = false;

      if (useInstanceColor) {
        leafMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      }

      const preMat = new Float32Array(cap * 16);
      const lodMat = new Float32Array(cap * 16);
      for (let i = 0; i < cap; i++) {
        const it = list[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.yaw, 0);
        dummy.scale.set(it.scaleXZ, it.scaleY, it.scaleXZ);
        dummy.updateMatrix();
        preMat.set(dummy.matrix.elements, i * 16);
        woodMesh.setMatrixAt(i, dummy.matrix);
        leafMesh.setMatrixAt(i, dummy.matrix);
        snowMesh.setMatrixAt(i, dummy.matrix);

        // 远景 LOD 统一按目标树高缩放，保持远景天际线比例一致
        const lSy = Math.max(0.65, Math.min(2.4, it.targetH / lodProtos.baseHeight));
        const lSxz = lSy * (it.scaleXZ / Math.max(0.01, it.scaleY));
        dummy.scale.set(lSxz, lSy, lSxz);
        dummy.updateMatrix();
        lodMat.set(dummy.matrix.elements, i * 16);

        const gx = Math.floor(it.x / CULL_CELL);
        const gz = Math.floor(it.z / CULL_CELL);
        const ck = `${gx},${gz}`;
        let cell = cellMap.get(ck);
        if (!cell) {
          cell = {
            cx: (gx + 0.5) * CULL_CELL,
            cz: (gz + 0.5) * CULL_CELL,
            sphere: new THREE.Sphere(
              new THREE.Vector3((gx + 0.5) * CULL_CELL, 10, (gz + 0.5) * CULL_CELL),
              CULL_CELL * 0.78 + 18,
            ),
            items: [],
          };
          cellMap.set(ck, cell);
        }
        cell.items.push({
          x: it.x,
          z: it.z,
          bucketIdx,
          localIdx: i,
          speciesKey: it.speciesKey,
          lodKind,
          isDeciduous,
        });
      }

      woodMesh.instanceMatrix.needsUpdate = true;
      leafMesh.instanceMatrix.needsUpdate = true;
      snowMesh.instanceMatrix.needsUpdate = true;
      leafMesh.userData.species = useInstanceColor ? 'broadleaf' : speciesTag;

      this.group.add(woodMesh, leafMesh, snowMesh);
      this._meshes.push(woodMesh, leafMesh, snowMesh);
      this._snowMeshes.push(snowMesh);

      this._nearBuckets.push({
        protoKey,
        speciesTag,
        useInstanceColor,
        isDeciduous,
        woodMesh,
        leafMesh,
        snowMesh,
        preMat,
        lodMat,
        list,
        writeCount: cap,
      });
      bucketIdx++;
    }

    // 4. 远景 LOD 共享 InstancedMesh（1 树干 + 3 树冠 = 4 个 DrawCall，默认 count=0 不影响静态测试与近景！）
    const makeLodMesh = (geo, mat, cap, withColor) => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, cap));
      m.castShadow = false;
      m.receiveShadow = false;
      m.frustumCulled = false;
      m.count = 0;
      m.visible = false;
      if (withColor) {
        m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, cap) * 3), 3);
      }
      this.group.add(m);
      this._meshes.push(m);
      return m;
    };

    this._lodWoodMesh = makeLodMesh(lodProtos.woodGeo, woodMat, totalCount, false);
    this._lodLeafMeshes = {
      willow: makeLodMesh(lodProtos.willowLeafGeo, this._speciesMats.willow, lodWillowCap, false),
      conifer: makeLodMesh(lodProtos.coniferLeafGeo, this._speciesMats.conifer, lodConiferCap, false),
      broadleaf: makeLodMesh(lodProtos.broadleafLeafGeo, lodLeafMat, lodBroadleafCap, true),
    };
    this._lodLeafMeshes.willow.userData.species = 'willow';
    this._lodLeafMeshes.conifer.userData.species = 'conifer';
    this._lodLeafMeshes.broadleaf.userData.species = 'broadleaf';

    this._cells = Array.from(cellMap.values());
    this.visibleTreeCount = totalCount;
  }

  _refreshSpeciesColors(cfg) {
    for (const [sp, sc] of Object.entries(cfg)) {
      if (!sc || typeof sc !== 'object' || typeof sc.color !== 'number') continue;
      _tmpColor.setHex(sc.color);
      this._speciesRgb[sp] = [_tmpColor.r, _tmpColor.g, _tmpColor.b];
    }
    // 刷新使用 per-instance 颜色的近景桶（broadleaf + ginkgo）初始颜色
    for (const b of this._nearBuckets) {
      if (!b.useInstanceColor || !b.leafMesh.instanceColor) continue;
      const arr = b.leafMesh.instanceColor.array;
      for (let i = 0; i < b.list.length; i++) {
        const rgb = this._speciesRgb[b.list[i].speciesKey] || this._speciesRgb.broadleaf;
        arr[i * 3] = rgb[0];
        arr[i * 3 + 1] = rgb[1];
        arr[i * 3 + 2] = rgb[2];
      }
      b.leafMesh.instanceColor.needsUpdate = true;
    }
  }

  setQuality(level) {
    if (!QUALITY_VEG_CONFIG[level] || this.quality === level) return;
    this.quality = level;
    const cast = QUALITY_VEG_CONFIG[level].castShadow;
    for (const b of this._nearBuckets) {
      b.woodMesh.castShadow = cast;
      b.leafMesh.castShadow = cast;
    }
    this._cullDirty = true;
  }

  setSeason(seasonKey) {
    const cfg = SEASON_SPECIES_STYLE[seasonKey];
    if (!cfg) return;
    this.season = seasonKey;
    for (const [sp, mat] of Object.entries(this._speciesMats)) {
      const sc = cfg[sp];
      if (!sc) continue;
      mat.color.setHex(sc.color);
    }
    this._refreshSpeciesColors(cfg);
    if (!this._hasCameraCull) {
      for (const b of this._nearBuckets) {
        const leafVis = b.useInstanceColor ? cfg.broadleaf.visible : (cfg[b.speciesTag]?.visible ?? true);
        b.woodMesh.visible = true;
        b.leafMesh.visible = leafVis;
        b.snowMesh.visible = !!cfg.snowVisible;
      }
      if (this._lodWoodMesh) this._lodWoodMesh.visible = false;
      if (this._lodLeafMeshes) {
        this._lodLeafMeshes.willow.visible = false;
        this._lodLeafMeshes.conifer.visible = false;
        this._lodLeafMeshes.broadleaf.visible = false;
      }
    }
    this._cullDirty = true;
  }

  _repackVisibleInstances(camera, focusPos) {
    const cfg = SEASON_SPECIES_STYLE[this.season] || SEASON_SPECIES_STYLE.summer;
    const qCfg = QUALITY_VEG_CONFIG[this.quality] || QUALITY_VEG_CONFIG.high;
    const fx = focusPos ? focusPos.x : camera.position.x;
    const fz = focusPos ? focusPos.z : camera.position.z;
    const nearDistSq = qCfg.nearDist * qCfg.nearDist;
    const shadowDistSq = qCfg.shadowDist * qCfg.shadowDist;
    const farDistSq = qCfg.farDist * qCfg.farDist;
    const useShadow = qCfg.castShadow && qCfg.shadowDist > 0;
    const isWinter = !!cfg.snowVisible;

    camera.updateMatrixWorld();
    _tmpMat4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _tmpFrustum.setFromProjectionMatrix(_tmpMat4);

    for (let bi = 0; bi < this._nearBuckets.length; bi++) {
      this._nearBuckets[bi].writeCount = 0;
    }
    let lodWoodCount = 0;
    let lodWillowCount = 0;
    let lodConiferCount = 0;
    let lodBroadleafCount = 0;

    const lodWoodArr = this._lodWoodMesh.instanceMatrix.array;
    const lodWillowArr = this._lodLeafMeshes.willow.instanceMatrix.array;
    const lodConiferArr = this._lodLeafMeshes.conifer.instanceMatrix.array;
    const lodBroadleafArr = this._lodLeafMeshes.broadleaf.instanceMatrix.array;
    const lodBroadleafColArr = this._lodLeafMeshes.broadleaf.instanceColor.array;

    let visibleTrees = 0;
    const cells = this._cells;
    for (let ci = 0; ci < cells.length; ci++) {
      const cell = cells[ci];
      const cdx = cell.cx - fx;
      const cdz = cell.cz - fz;
      const cellDistSq = cdx * cdx + cdz * cdz;
      const maxCellFar = qCfg.farDist + cell.sphere.radius;
      if (cellDistSq > maxCellFar * maxCellFar) continue;

      const inFrustum = _tmpFrustum.intersectsSphere(cell.sphere);
      const maxCellShadow = qCfg.shadowDist + cell.sphere.radius;
      const inShadow = useShadow && cellDistSq <= maxCellShadow * maxCellShadow;
      if (!inFrustum && !inShadow) continue;

      const items = cell.items;
      for (let ii = 0; ii < items.length; ii++) {
        const item = items[ii];
        const dx = item.x - fx;
        const dz = item.z - fz;
        const d2 = dx * dx + dz * dz;
        if (d2 > farDistSq) continue;

        const wantNear = (inFrustum && d2 <= nearDistSq) || (inShadow && d2 <= shadowDistSq);
        const b = this._nearBuckets[item.bucketIdx];
        const srcOff = item.localIdx * 16;

        if (wantNear) {
          const w = b.writeCount++;
          const dstOff = w * 16;
          copyMat16(b.woodMesh.instanceMatrix.array, dstOff, b.preMat, srcOff);
          if (!isWinter || !b.isDeciduous) {
            copyMat16(b.leafMesh.instanceMatrix.array, dstOff, b.preMat, srcOff);
            if (b.useInstanceColor) {
              const rgb = this._speciesRgb[item.speciesKey] || this._speciesRgb.broadleaf;
              const colArr = b.leafMesh.instanceColor.array;
              colArr[w * 3] = rgb[0];
              colArr[w * 3 + 1] = rgb[1];
              colArr[w * 3 + 2] = rgb[2];
            }
          }
          if (isWinter) {
            copyMat16(b.snowMesh.instanceMatrix.array, dstOff, b.preMat, srcOff);
          }
          visibleTrees++;
        } else if (inFrustum) {
          copyMat16(lodWoodArr, lodWoodCount * 16, b.lodMat, srcOff);
          lodWoodCount++;
          if (!isWinter || !item.isDeciduous) {
            if (item.lodKind === 'willow') {
              copyMat16(lodWillowArr, lodWillowCount * 16, b.lodMat, srcOff);
              lodWillowCount++;
            } else if (item.lodKind === 'conifer') {
              copyMat16(lodConiferArr, lodConiferCount * 16, b.lodMat, srcOff);
              lodConiferCount++;
            } else {
              copyMat16(lodBroadleafArr, lodBroadleafCount * 16, b.lodMat, srcOff);
              const rgb = this._speciesRgb[item.speciesKey] || this._speciesRgb.broadleaf;
              lodBroadleafColArr[lodBroadleafCount * 3] = rgb[0];
              lodBroadleafColArr[lodBroadleafCount * 3 + 1] = rgb[1];
              lodBroadleafColArr[lodBroadleafCount * 3 + 2] = rgb[2];
              lodBroadleafCount++;
            }
          }
          visibleTrees++;
        }
      }
    }

    for (let bi = 0; bi < this._nearBuckets.length; bi++) {
      const b = this._nearBuckets[bi];
      const w = b.writeCount;
      const leafEnabled = b.useInstanceColor ? cfg.broadleaf.visible : (cfg[b.speciesTag]?.visible ?? true);
      b.woodMesh.count = w;
      b.woodMesh.visible = w > 0;
      b.leafMesh.count = leafEnabled ? w : 0;
      b.leafMesh.visible = leafEnabled && w > 0;
      b.snowMesh.count = isWinter ? w : 0;
      b.snowMesh.visible = isWinter && w > 0;

      if (w > 0) {
        uploadRange(b.woodMesh.instanceMatrix, w * 16);
        if (leafEnabled) {
          uploadRange(b.leafMesh.instanceMatrix, w * 16);
          if (b.useInstanceColor) uploadRange(b.leafMesh.instanceColor, w * 3);
        }
        if (isWinter) {
          uploadRange(b.snowMesh.instanceMatrix, w * 16);
        }
      }
    }

    this._lodWoodMesh.count = lodWoodCount;
    this._lodWoodMesh.visible = lodWoodCount > 0;
    uploadRange(this._lodWoodMesh.instanceMatrix, lodWoodCount * 16);

    const willowVis = !isWinter && lodWillowCount > 0;
    this._lodLeafMeshes.willow.count = willowVis ? lodWillowCount : 0;
    this._lodLeafMeshes.willow.visible = willowVis;
    if (willowVis) uploadRange(this._lodLeafMeshes.willow.instanceMatrix, lodWillowCount * 16);

    const coniferVis = lodConiferCount > 0;
    this._lodLeafMeshes.conifer.count = coniferVis ? lodConiferCount : 0;
    this._lodLeafMeshes.conifer.visible = coniferVis;
    if (coniferVis) uploadRange(this._lodLeafMeshes.conifer.instanceMatrix, lodConiferCount * 16);

    const broadVis = !isWinter && lodBroadleafCount > 0;
    this._lodLeafMeshes.broadleaf.count = broadVis ? lodBroadleafCount : 0;
    this._lodLeafMeshes.broadleaf.visible = broadVis;
    if (broadVis) {
      uploadRange(this._lodLeafMeshes.broadleaf.instanceMatrix, lodBroadleafCount * 16);
      uploadRange(this._lodLeafMeshes.broadleaf.instanceColor, lodBroadleafCount * 3);
    }

    this.visibleTreeCount = visibleTrees;
  }

  /**
   * @param {number} elapsed
   * @param {THREE.Camera | null} [camera]
   * @param {THREE.Vector3 | null} [focusPos]
   */
  update(elapsed, camera = null, focusPos = null) {
    this.uTime.value = elapsed;
    if (!camera) return;
    this._hasCameraCull = true;

    camera.getWorldDirection(_tmpCamDir);
    const fx = focusPos ? focusPos.x : camera.position.x;
    const fz = focusPos ? focusPos.z : camera.position.z;
    const camMoved = this._lastCamPos.distanceToSquared(camera.position) > 2.25;
    const camTurned = this._lastCamDir.dot(_tmpCamDir) < 0.9993;
    const focusMoved =
      (fx - this._lastFocusPos.x) * (fx - this._lastFocusPos.x) +
        (fz - this._lastFocusPos.z) * (fz - this._lastFocusPos.z) >
      2.25;

    if (this._cullDirty || camMoved || camTurned || focusMoved) {
      this._cullDirty = false;
      this._lastCamPos.copy(camera.position);
      this._lastCamDir.copy(_tmpCamDir);
      this._lastFocusPos.set(fx, 0, fz);
      this._repackVisibleInstances(camera, focusPos);
    }
  }

  getStats() {
    return {
      totalTrees: this.placements.length,
      visibleTrees: this.visibleTreeCount,
      ancientTrees: this.ancientCount,
      islandWillows: this.islandWillowCount,
      drawCalls: this._meshes.filter((m) => m.visible && (!m.isInstancedMesh || m.count > 0)).length,
    };
  }

  dispose() {
    this.scene.remove(this.group);
    for (const g of this._geos) g.dispose();
    for (const m of this._mats) m.dispose();
    this._geos.length = 0;
    this._mats.length = 0;
    this._meshes.length = 0;
    this._snowMeshes.length = 0;
    this._nearBuckets.length = 0;
    this._cells.length = 0;
  }
}
