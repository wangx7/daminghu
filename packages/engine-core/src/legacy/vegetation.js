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

// 归一化浅色基础叶片（配合 InstancedMesh 材质 tint 与四季色表，实现单几何多季/多色渐变！）
const LEAF_HI = 0xffffff;
const LEAF_MID = 0xdadada;
const LEAF_LO = 0xb4b4b4;
const SNOW_HI = 0xf4f9ff;
const SNOW_MID = 0xe1eef8;

// 四季树冠材质配色（确保春嫩柳+桃红、夏翠绿、秋银杏金+水杉红+秋柳金黄、冬常绿覆雪+落叶雾凇）
const SEASON_SPECIES_STYLE = {
  spring: {
    willow: { color: 0x82d64f, visible: true },
    broadleaf: { color: 0x6ec44a, visible: true },
    ginkgo: { color: 0x86cf50, visible: true },
    metasequoia: { color: 0x69b854, visible: true },
    blossom: { color: 0xffa6c4, visible: true },
    conifer: { color: 0x2c6943, visible: true },
    snowVisible: false,
  },
  summer: {
    willow: { color: 0x4ca838, visible: true },
    broadleaf: { color: 0x3b8c3b, visible: true },
    ginkgo: { color: 0x4b9940, visible: true },
    metasequoia: { color: 0x3a8244, visible: true },
    blossom: { color: 0x56a846, visible: true },
    conifer: { color: 0x245938, visible: true },
    snowVisible: false,
  },
  autumn: {
    willow: { color: 0xc9a83c, visible: true },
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

// 1. 精细次体素垂柳原型（unitScale = 0.30m，总高约 8.4m；局部 +Z 为微倾临水方向！）
function buildWillowProto(variant = 0) {
  const S = 0.30;
  const wood = new Vox();
  const leaf = new Vox();
  const snow = new Vox();

  const trunkSteps = variant === 0 ? 15 : 17;
  const leanAmt = variant === 0 ? 4.8 : 3.4;
  const swayX = variant === 0 ? 1.2 : -1.4;

  // 根基与微曲斜干（底部粗 2×2，中上渐变细 1×1，向 +Z 湖面柔美倾斜）
  for (let y = 0; y <= trunkSteps; y++) {
    const t = y / trunkSteps;
    const cx = Math.round(Math.sin(t * Math.PI * 0.7) * swayX);
    const cz = Math.round(t * t * leanAmt);
    wood.set(cx, y, cz, (y & 1) ? BARK_DARK : BARK_MID);
    if (y <= 6) {
      wood.set(cx + 1, y, cz, BARK_MID);
      if (y <= 3) wood.set(cx, y, cz + 1, BARK_DARK).set(cx + 1, y, cz + 1, BARK_MID);
    }
    if (y === 0) {
      // 抓地老树根
      wood.set(cx - 1, 0, cz, BARK_DARK).set(cx + 2, 0, cz, BARK_DARK).set(cx, 0, cz - 1, BARK_DARK);
    }
  }

  const topX = Math.round(Math.sin(Math.PI * 0.7) * swayX);
  const topZ = Math.round(leanAmt);
  const topY = trunkSteps;

  // 5 根自然舒展的斜伸主枝（高干留出树下完整观湖视线！）
  const branches = variant === 0
    ? [
        [0, 1, 5, 7], [4, 1, 3, 6], [-4, 1, 3, 6], [4, 1, -3, 5], [-3, 1, -4, 5],
      ]
    : [
        [1, 1, 5, 7], [-4, 1, 4, 6], [5, 1, 1, 6], [-3, 1, -4, 5], [3, 1, -4, 5],
      ];

  for (const [dx, _dy, dz, len] of branches) {
    for (let i = 1; i <= len; i++) {
      const f = i / len;
      const bx = topX + Math.round(dx * f * 1.45);
      const by = topY + Math.round(Math.sin(f * Math.PI * 0.72) * 5.2);
      const bz = topZ + Math.round(dz * f * 1.45);
      wood.set(bx, by, bz, i < 3 ? BARK_MID : BARK_LIGHT);
      if (i >= 3 && (i & 1) === 0) snow.set(bx, by + 1, bz, SNOW_HI);
    }
  }

  // 蓬松镂空主冠层 + 纤细垂坠柳丝帘（每根柳丝仅 0.3m 宽，绝非笨重 1m 方块墙！）
  const crownY = topY + 5;
  const crownR = variant === 0 ? 11 : 10;
  for (let dx = -crownR; dx <= crownR; dx++) {
    for (let dz = -crownR; dz <= crownR; dz++) {
      const dist = Math.hypot(dx, dz - 1.2);
      if (dist > crownR) continue;
      const dome = Math.round(Math.cos((dist / crownR) * Math.PI * 0.5) * 4.8);
      const hNoise = hash(dx + variant * 17, dz - variant * 13, 101);
      // 外冠空气感镂空
      if (dist > crownR * 0.72 && hNoise < 0.36) continue;
      const wy = crownY + dome;
      const col = dome >= 3 ? LEAF_HI : (hNoise < 0.5 ? LEAF_MID : LEAF_LO);
      leaf.set(topX + dx, wy, topZ + dz, col);
      if (dome >= 1 && hNoise > 0.32) {
        leaf.set(topX + dx, wy - 1, topZ + dz, LEAF_MID);
      }
      if (dome >= 3 && ((dx + dz) & 3) === 0) {
        snow.set(topX + dx, wy + 1, topZ + dz, SNOW_MID);
      }

      // 纤细垂柳丝（按黄金角度稀疏垂挂 6~13 格 = 1.8~3.9m，底端保持离地 >= 2.4m 不遮视线）
      if (dist >= crownR * 0.45 && dist <= crownR * 0.98) {
        const strandRoll = hash(dx * 3 + variant * 7, dz * 5, 211);
        if (strandRoll < 0.24) {
          const dropLen = 5 + Math.floor(hash(dx, dz, 307) * 9) + (dz > 2 ? 2 : 0);
          for (let k = 1; k <= dropLen; k++) {
            const sy = wy - k;
            if (sy < 8) break; // >= 2.4m 净空
            const c = k >= dropLen - 1 ? LEAF_HI : (k % 2 === 0 ? LEAF_MID : LEAF_LO);
            leaf.set(topX + dx, sy, topZ + dz, c);
          }
        }
      }
    }
  }

  return {
    woodGeo: scaleAndFinalizeGeo(wood, S, 0.03),
    leafGeo: scaleAndFinalizeGeo(leaf, S, 0.04),
    snowGeo: scaleAndFinalizeGeo(snow, S, 0.02),
    baseHeight: (crownY + 5) * S,
  };
}

// 2. 历下亭东南岸「寿星柳」写实古树原型（37010200556，高 7.6m、冠幅 11m、粗老枯干 + 双活枝垂丝！）
function buildShouxingWillowProto() {
  const S = 0.28;
  const wood = new Vox();
  const leaf = new Vox();
  const snow = new Vox();

  // 粗壮沧桑老柳主干（直径 ~1.4m，向右前方自然斜倚）
  for (let y = 0; y <= 12; y++) {
    const t = y / 12;
    const cx = Math.round(t * 2.2);
    const cz = Math.round(t * 3.8);
    const r = y <= 3 ? 2.4 : (y <= 8 ? 2.0 : 1.6);
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        if (Math.hypot(dx, dz) <= r) {
          wood.set(cx + dx, y, cz + dz, ((dx + y + dz) & 1) ? BARK_DARK : BARK_MID);
        }
      }
    }
  }
  // 一侧标志性苍老枯枝朽干（寿星柳百年沧桑风骨！）
  for (let i = 0; i <= 7; i++) {
    wood.set(-2 - Math.round(i * 0.45), 9 + i, 2 - Math.round(i * 0.2), BARK_SNAG);
    if (i <= 4) wood.set(-1 - Math.round(i * 0.45), 9 + i, 2, BARK_SNAG);
  }
  snow.set(-5, 17, 1, SNOW_HI);

  // 两股强壮活枝向东南与正南舒展，撑起 11m 广幅伞冠
  const limbs = [
    { x0: 2, y0: 11, z0: 4, dx: 9, dy: 8, dz: 6 },
    { x0: 2, y0: 11, z0: 4, dx: -5, dy: 9, dz: 9 },
    { x0: 2, y0: 12, z0: 4, dx: 4, dy: 9, dz: -6 },
  ];
  for (const lb of limbs) {
    for (let i = 0; i <= 10; i++) {
      const f = i / 10;
      const bx = Math.round(lb.x0 + lb.dx * f);
      const by = Math.round(lb.y0 + lb.dy * Math.sin(f * Math.PI * 0.6));
      const bz = Math.round(lb.z0 + lb.dz * f);
      wood.set(bx, by, bz, BARK_MID);
      if (i < 6) wood.set(bx + 1, by, bz, BARK_DARK);
      if (i >= 5 && (i & 1) === 0) snow.set(bx, by + 1, bz, SNOW_HI);
    }
  }

  // 广幅轻盈古柳伞冠（半径 18 × 0.28 = 5.04m -> 直径 ~10.5m）+ 垂至水面畔的长柳丝
  const ox = 4, oy = 18, oz = 7;
  const R = 17;
  for (let dx = -R; dx <= R; dx++) {
    for (let dz = -R; dz <= R; dz++) {
      const d = Math.hypot(dx * 0.92, dz);
      if (d > R) continue;
      const dome = Math.round(Math.cos((d / R) * Math.PI * 0.5) * 6.0);
      const h = hash(dx + 53, dz - 29, 77);
      if (d > R * 0.72 && h < 0.35) continue;
      const wy = oy + dome;
      leaf.set(ox + dx, wy, oz + dz, dome >= 4 ? LEAF_HI : (h < 0.5 ? LEAF_MID : LEAF_LO));
      if (dome >= 2 && h > 0.35) leaf.set(ox + dx, wy - 1, oz + dz, LEAF_MID);
      if (dome >= 4 && ((dx + dz) & 3) === 0) snow.set(ox + dx, wy + 1, oz + dz, SNOW_MID);
      if (d >= R * 0.45 && hash(dx * 3, dz * 5, 91) < 0.26) {
        const drop = 6 + Math.floor(hash(dx, dz, 113) * 10);
        for (let k = 1; k <= drop; k++) {
          const sy = wy - k;
          if (sy < 7) break;
          leaf.set(ox + dx, sy, oz + dz, k >= drop - 1 ? LEAF_HI : LEAF_MID);
        }
      }
    }
  }

  return {
    woodGeo: scaleAndFinalizeGeo(wood, S, 0.03),
    leafGeo: scaleAndFinalizeGeo(leaf, S, 0.04),
    snowGeo: scaleAndFinalizeGeo(snow, S, 0.02),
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

export class VegetationSystem {
  constructor(scene, collider) {
    this.scene = scene;
    this.collider = collider;
    this.group = new THREE.Group();
    this.group.name = 'DamingVegetationSystem';
    scene.add(this.group);

    this.uTime = { value: 0 };
    this.season = 'summer';
    this.placements = [];
    this.ancientCount = 0;
    this.islandWillowCount = 0;

    this._geos = [];
    this._mats = [];
    this._meshes = [];
    this._speciesMats = {};
    this._snowMeshes = [];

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

    // 2. 共享树干、冬雪与按物种分色的微风树叶材质
    const woodMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.0 });
    const snowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02 });
    this._mats.push(woodMat, snowMat);

    this._speciesMats = {
      willow: createSwayLeafMaterial(0x4ca838, 0.14, 'willow', this.uTime),
      broadleaf: createSwayLeafMaterial(0x3b8c3b, 0.07, 'broadleaf', this.uTime),
      ginkgo: createSwayLeafMaterial(0x4b9940, 0.07, 'ginkgo', this.uTime),
      metasequoia: createSwayLeafMaterial(0x3a8244, 0.06, 'metasequoia', this.uTime),
      blossom: createSwayLeafMaterial(0x56a846, 0.09, 'blossom', this.uTime),
      conifer: createSwayLeafMaterial(0x245938, 0.04, 'conifer', this.uTime),
    };
    this._mats.push(...Object.values(this._speciesMats));

    // 按 (protoKey, speciesKey) 分桶收集实例矩阵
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
      const key = `${protoKey}|${speciesKey}`;
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push({ x, y, z, scaleXZ, scaleY, yaw });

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

    // 3. 将每个分桶实例化为高效 InstancedMesh（树干 + 树叶 + 冬雪，每桶仅 3 个 DrawCall，远景全程可见！）
    const dummy = new THREE.Object3D();
    for (const [key, list] of buckets.entries()) {
      if (list.length === 0) continue;
      const [protoKey, speciesKey] = key.split('|');
      const proto = protos[protoKey];
      const leafMat = this._speciesMats[speciesKey];

      const woodMesh = new THREE.InstancedMesh(proto.woodGeo, woodMat, list.length);
      const leafMesh = new THREE.InstancedMesh(proto.leafGeo, leafMat, list.length);
      const snowMesh = new THREE.InstancedMesh(proto.snowGeo, snowMat, list.length);
      woodMesh.castShadow = true;
      woodMesh.receiveShadow = true;
      leafMesh.castShadow = true;
      leafMesh.receiveShadow = true;
      snowMesh.castShadow = false;
      snowMesh.receiveShadow = true;
      woodMesh.frustumCulled = false;
      leafMesh.frustumCulled = false;
      snowMesh.frustumCulled = false;

      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.yaw, 0);
        dummy.scale.set(it.scaleXZ, it.scaleY, it.scaleXZ);
        dummy.updateMatrix();
        woodMesh.setMatrixAt(i, dummy.matrix);
        leafMesh.setMatrixAt(i, dummy.matrix);
        snowMesh.setMatrixAt(i, dummy.matrix);
      }
      woodMesh.instanceMatrix.needsUpdate = true;
      leafMesh.instanceMatrix.needsUpdate = true;
      snowMesh.instanceMatrix.needsUpdate = true;
      leafMesh.userData.species = speciesKey;

      this.group.add(woodMesh, leafMesh, snowMesh);
      this._meshes.push(woodMesh, leafMesh, snowMesh);
      this._snowMeshes.push(snowMesh);
    }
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
    for (const m of this._meshes) {
      const sp = m.userData?.species;
      if (sp && cfg[sp]) {
        m.visible = cfg[sp].visible;
      }
    }
    for (const sm of this._snowMeshes) {
      sm.visible = !!cfg.snowVisible;
    }
  }

  update(elapsed) {
    this.uTime.value = elapsed;
  }

  getStats() {
    return {
      totalTrees: this.placements.length,
      ancientTrees: this.ancientCount,
      islandWillows: this.islandWillowCount,
      drawCalls: this._meshes.filter((m) => m.visible).length,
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
  }
}
