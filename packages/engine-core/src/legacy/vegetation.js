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
  WORLD, TERRAIN, LANDMARKS, DOCKS, OUXIANG_XIE_POSITION,
  sampleTerrain, getBridgeHeight, getWaterPushDir,
} from './map_data.js';
import { GATES } from './gates.js';
import { ISLAND_WILLOW_SPOTS } from './landmarks_full.js';
import { detectCurrentSeason } from './seasons.js';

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
  // 遐园实景定景古树与曲径花木群（对照 01/02/13/14/15/18 实景照：读书堂双法桐、东门南侧框景斜柳、荷塘环池垂柳与春花、抱璧堂双杨、玉带河岸柳、浩然亭侧松）
  { id: 'XY-P1', name: '遐园树池西法桐', species: 'broadleaf', x: -374, z: 204, height: 14.5, yaw: 0.4 },
  { id: 'XY-P2', name: '遐园树池东法桐', species: 'broadleaf', x: -362, z: 204, height: 13.5, yaw: 1.9 },
  { id: 'XY-W1', name: '遐园东门南斜柳', species: 'willow', x: -308.0, z: 203.2, height: 9.2, yaw: 1.35 },
  { id: 'XY-W2', name: '遐园荷塘东北垂柳', species: 'willow', x: -346, z: 213, height: 9.5, yaw: 3.1 },
  { id: 'XY-W3', name: '遐园荷塘西北垂柳', species: 'willow', x: -376, z: 214, height: 9.8, yaw: 2.7 },
  { id: 'XY-W4', name: '遐园荷塘南岸垂柳', species: 'willow', x: -355, z: 235, height: 9.4, yaw: 0.1 },
  { id: 'XY-W5', name: '遐园金丝榭岸柳', species: 'willow', x: -392, z: 185, height: 8.8, yaw: 1.55 },
  { id: 'XY-W6', name: '遐园明漪舫西垂柳', species: 'willow', x: -396, z: 224, height: 9.0, yaw: 0.9 },
  { id: 'XY-F1', name: '遐园迎门山南海棠', species: 'blossom', x: -328, z: 206, height: 6.2, yaw: 0.7 },
  { id: 'XY-F2', name: '遐园迎门山北玉兰', species: 'blossom', x: -332, z: 182, height: 6.4, yaw: 2.1 },
  { id: 'XY-F3', name: '遐园曲径东碧桃', species: 'blossom', x: -350, z: 199, height: 5.8, yaw: 1.4 },
  { id: 'XY-F4', name: '遐园玉佩桥畔海棠', species: 'blossom', x: -380, z: 179, height: 6.0, yaw: 2.8 },
  { id: 'XY-G1', name: '遐园中庭古银杏', species: 'ginkgo', x: -354, z: 179, height: 11.8, yaw: 1.6 },
  { id: 'XY-B1', name: '抱璧堂东侧高杨', species: 'broadleaf', x: -356.5, z: 158, height: 13.5, yaw: 0.8 },
  { id: 'XY-B2', name: '抱璧堂西侧高杨', species: 'broadleaf', x: -381.5, z: 158, height: 12.8, yaw: 2.3 },
  { id: 'XY-C2', name: '浩然亭侧古松', species: 'conifer', x: -327, z: 161, height: 10.2, yaw: 0.5 },
];

// 历下亭岛其余 5 株临水古柳（与寿星柳及 ISLAND_WILLOW_SPOTS 37 株合共全湖 43 株岛柳）
const LIXIA_ISLAND_WILLOWS = [
  { x: -36, z: -2, h: 8.2, leanX: -1, leanZ: -1 },
  { x: -26, z: 16, h: 7.8, leanX: -1, leanZ: 1 },
  { x: 18, z: -12, h: 8.4, leanX: 1, leanZ: -1 },
  { x: 22, z: 10, h: 7.6, leanX: 1, leanZ: 1 },
  { x: 8, z: -19, h: 8.0, leanX: 1, leanZ: -1 },
];

// 建筑保护退让圈（防止自动配植树木侵入名亭、牌楼、长廊、泉池与观景广场）
const STATIC_CLEAR_SPOTS = [
  [75, -322, 32],   // 明湖秀看台
  [45, -379, 40],   // 天然奇石馆
  [142, 7, 23],     // 秋柳诗社
  [413, 90, 20],   // 阁子前街 15 号院
  [337, 111, 24],   // 水街
  [97, 197, 16],    // 司家院
  [90, 217, 14],    // 思敏楼
  [73, 285, 16],    // 江西会馆
  [533, 110, 16],   // 玉斌府
  [327, 76, 12],    // 二郎庙
  [-444, 173, 32],  // 奎虚书藏（卫星正射校准）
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
  [-665.5, -242.5, 26], // 海底世界（西北岸临水）
  [-665.5, -268, 9], // 北侧步道正对亭阁的视线通道
  [-58, -368, 16],  // 明湖宝鼎
  [-58, -338, 22],  // 曾巩画壁与南侧观景广场
  [-407, -285, 10], // 铁公祠双桥南桥
  [-390, -319, 10], // 铁公祠双桥北桥
  [680, 92, 28],    // 鹊华居
  [766, -155, 28],  // 水云居
  [-105, 228, 26],  // 枕湖楼
  [-116, -355, 26], // 明湖楼
  [498, -327, 30],  // 平远楼
  [350, -301, 14],  // 雨荷厅
  [540, -109, 19],  // 博艺堂
  [542, -30, 19],   // 贺胜斋
  [566, 107, 20],   // 烟雨堂
  [373, -340, 14],  // 藕神祠
  [200, -5, 8], [212, -5, 8], [224, -5, 8], [236, -5, 8], // 半壁廊
  [-564, -307, 12], // 湖山一览楼
  [165, 212, 16],   // 钟楼台基遗址
  [310, 24, 20],    // 柳茗居
  [458, 94, 15],    // 朗园
  [398, -10, 18],   // 花笑廊
  [-572, 197, 16],  // 晏公庙
  [...OUXIANG_XIE_POSITION, 22], // 藕香榭
  [-826, 191, 8],   // 廊榭曲桥岸端（防垂柳枝条遮挡桥口视线）
  [-824, 116, 13],  // 柳岸桥与南北桥头（清障保实走畅通，龙泉池东邻）
  [-833, 116, 9],   // 柳岸桥西侧锦鲤水湾与叠石（防树干长进水湾）
  [-845, 108, 16],  // 龙泉池
  [-798, -62, 14],  // 鸳鸯亭
  [-790, -48, 15],  // 湖西码头
  [-605, 118, 16],  // 王尽美旧居
  [-435, 209, 12],  // 扇面亭（奎虚书藏南侧）
  [130, -376, 17],  // 临时指挥部旧址
  [130, -351, 11],  // 月下亭
  [-842, 188, 14],  // 毛泽东词碑影壁
  [-874, 244, 28],  // 西南门外开阔入口广场（清空挡门随机乔木，露出门楼、售票处与 5A 景石）
  [-795, 225, 16],  // 西南门游客中心
  [331, -293, 14],  // 南丰戏楼
  [-571, -349, 14], // 天香园花架区
  [91, -380, 16],   // 明瑟园
  [225, -354, 14],  // 自然广场
  [-520, -262, 16], // 佛山倒影观景台
  [582, -348, 18],  // 闻韶驿
  [24, 158, 7],     // 大碗茶伞座
  [-196, 260, 12],  // 荷香茶社
  [117, -15, 11],   // 天心水面亭
  [-324, 152, 12],  // 浩然亭
  [-317, 153, 8],   // 遐东东北临湖折廊（亭前拐角）
  [-313, 172, 10],  // 遐东临湖敞廊北段
  [-313, 214, 10],  // 遐东临湖敞廊南段
  [-344.5, 149, 8], // 遐园北门
  [-407, 152, 9],   // 西北闭环园墙内草坪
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
  [-369, 192, 15],  // 遐园读书堂遗址核心庭院广场（收窄净空让周边树冠与树池法桐自然成荫）
  [-406, 190, 14],  // 尼山书院（东南红砖配楼）
  [-369, 158, 12],  // 国学讲堂（抱璧堂，校准 19×9m + 前阶通透视角）
  [-358, 223, 13],  // 遐园荷塘主景视野
  [-324, 152, 9],   // 浩然亭假山与登山石阶
  [-389, 233, 13],  // 明漪舫（东西横置金丝榭南端）
  [-388, 174, 8],   // 玉佩桥
  [-508, -275, 12], // 得月亭
  [-536, -277, 12], // 小沧浪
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

// 垂柳专属温润微体素木皮色阶（方案 B：温润栗褐树根 → 暖雪松褐弯干 → 受光浅栗分枝，轮廓清晰不发黑）
const WILLOW_BARK_ROOT = 0x6f4726;
const WILLOW_BARK_MID = 0x8f5d34;
const WILLOW_BARK_LIMB = 0xa87242;

// 归一化浅色基础叶片（配合 InstancedMesh 材质 tint 与四季色表，实现单几何多季/多色渐变！）
const LEAF_HI = 0xffffff;
const LEAF_MID = 0xdadada;
const LEAF_LO = 0xb4b4b4;
const SNOW_HI = 0xf4f9ff;
const SNOW_MID = 0xe1eef8;

// 四季树冠材质配色（确保春嫩柳+桃红、夏翠绿叠翠、秋银杏金+水杉红+秋柳金黄、冬常绿覆雪+落叶雾凇）
// 垂柳材质采用通透淡色季节滤镜，完整保留微体素顶冠鹅黄绿 → 中冠翠绿 → 下冠青碧的冷暖叠翠色阶！
const SEASON_SPECIES_STYLE = {
  spring: {
    willow: { color: 0xf4f9d6, visible: true },
    broadleaf: { color: 0x6ec44a, visible: true },
    ginkgo: { color: 0x86cf50, visible: true },
    metasequoia: { color: 0x69b854, visible: true },
    blossom: { color: 0xffa6c4, visible: true },
    conifer: { color: 0x2c6943, visible: true },
    snowVisible: false,
  },
  summer: {
    willow: { color: 0xeaf4e6, visible: true },
    broadleaf: { color: 0x3b8c3b, visible: true },
    ginkgo: { color: 0x4b9940, visible: true },
    metasequoia: { color: 0x3a8244, visible: true },
    blossom: { color: 0x56a846, visible: true },
    conifer: { color: 0x245938, visible: true },
    snowVisible: false,
  },
  autumn: {
    willow: { color: 0xf8c854, visible: true },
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

// ====== 精细微体素贪心网格化构造器（方案 B · 精细微体素叠翠柳）======
// 通过同色/同层 2D 切片贪心合面，在保持 100% 锐利 0.28m 微体素阶梯美感的前提下将三角面压低 ~75%，
// 单株全园垂柳兼具优雅斜倚古干、分层错落青绿云冠与纤细像素垂丝，同时稳控 <= 1,800 三角形！
const _tmpHex = new THREE.Color();
function hexToRgb(hex) {
  _tmpHex.setHex(hex);
  return [_tmpHex.r, _tmpHex.g, _tmpHex.b];
}

// 垂柳叶色板（直接源自方案 B sRGB 真色：暖阳鹅黄顶冠 → 鲜明青嫩中冠 → 招牌清碧翡翠低冠！）
const WILLOW_LEAF_PALETTE = [
  null, // 0 = empty
  hexToRgb(0xd7ec6a), // 1: 顶层向阳鹅黄嫩绿（阳光高光层）
  hexToRgb(0xb0df5e), // 2: 上冠明快黄绿嫩叶
  hexToRgb(0x6fd172), // 3: 中冠鲜翠柳绿
  hexToRgb(0x43bb7e), // 4: 中下冠清润翡翠绿
  hexToRgb(0x2da68e), // 5: 阴面与低枝招牌青碧绿（方案 B 灵魂蓝绿冷暖对比）
  hexToRgb(0x21897a), // 6: 云冠底沿清透深青碧（清亮通透不发黑）
];

const WILLOW_WOOD_PALETTE = [
  null,
  hexToRgb(WILLOW_BARK_ROOT),
  hexToRgb(WILLOW_BARK_MID),
  hexToRgb(WILLOW_BARK_LIMB),
  hexToRgb(BARK_SNAG),
];

const WILLOW_SNOW_PALETTE = [
  null,
  hexToRgb(SNOW_HI),
  hexToRgb(SNOW_MID),
];

const FACE_SHADE = [
  0.96, // +X
  0.88, // -X
  1.08, // +Y (阳光顶面明丽提亮)
  0.82, // -Y (清爽通透底面，杜绝黑死)
  0.98, // +Z (临水受光面)
  0.86, // -Z
];

class GreedyMicroVox {
  constructor(unitScale = 0.24, palette = WILLOW_LEAF_PALETTE, withSway = false) {
    this.scale = unitScale;
    this.palette = palette;
    this.withSway = withSway;
    this.cells = new Map(); // integer key -> paletteIdx (1..N)
    this.minX = Infinity; this.maxX = -Infinity;
    this.minY = Infinity; this.maxY = -Infinity;
    this.minZ = Infinity; this.maxZ = -Infinity;
    // 额外附加的非对齐纤细像素垂丝缓冲（直接合入同一 BufferGeometry）
    this.extraPos = [];
    this.extraNor = [];
    this.extraCol = [];
    this.extraSway = withSway ? [] : null;
    this.extraIdx = [];
    this.extraV = 0;
  }

  _key(x, y, z) {
    return (x + 512) + (y + 512) * 1024 + (z + 512) * 1048576;
  }

  set(x, y, z, matId) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    const iz = Math.round(z);
    if (matId <= 0) {
      this.cells.delete(this._key(ix, iy, iz));
      return;
    }
    this.cells.set(this._key(ix, iy, iz), matId);
    if (ix < this.minX) this.minX = ix;
    if (ix > this.maxX) this.maxX = ix;
    if (iy < this.minY) this.minY = iy;
    if (iy > this.maxY) this.maxY = iy;
    if (iz < this.minZ) this.minZ = iz;
    if (iz > this.maxZ) this.maxZ = iz;
  }

  has(x, y, z) {
    return this.cells.has(this._key(Math.round(x), Math.round(y), Math.round(z)));
  }

  // 在世界坐标 (wx, wy, wz) 绘制半径为 radM 的微体素阶梯枝干截面
  stampSphereWorld(wx, wy, wz, radM, matId) {
    const S = this.scale;
    const cx = wx / S;
    const cy = wy / S;
    const cz = wz / S;
    const r = Math.max(0.45, radM / S);
    const ri = Math.ceil(r);
    for (let dx = -ri; dx <= ri; dx++) {
      for (let dy = -ri; dy <= ri; dy++) {
        for (let dz = -ri; dz <= ri; dz++) {
          const ix = Math.round(cx) + dx;
          const iy = Math.round(cy) + dy;
          const iz = Math.round(cz) + dz;
          const d = Math.hypot(ix - cx, iy - cy, iz - cz);
          if (d <= r) this.set(ix, iy, iz, matId);
        }
      }
    }
  }

  // 沿控制点曲线绘制连贯微体素弯干/舒枝（无断节、阶梯感利落！）
  addSteppedBranch(points, matIdFn) {
    const S = this.scale;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const dist = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      const steps = Math.max(2, Math.ceil(dist / (S * 0.55)));
      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        const tGlobal = (i + f) / (points.length - 1);
        const wx = a.x + (b.x - a.x) * f;
        const wy = a.y + (b.y - a.y) * f;
        const wz = a.z + (b.z - a.z) * f;
        const rad = a.r + (b.r - a.r) * f;
        this.stampSphereWorld(wx, wy, wz, rad, matIdFn(tGlobal));
      }
    }
  }

  // 构建方案 B 标志性的「平底微拱 · 分层微体素云冠垫」（宽阔舒展、阶梯锐利、顶暖鹅黄底青碧！）
  addMicroVoxelCloudPad({
    cx, cy, cz, rx, ry, rz, toneTier = 'mid', seed = 0,
  }) {
    const S = this.scale;
    // 组合主云垫 + 2 个错落子瓣，形成自然不对称的国风盆景式阶梯云层
    const lobes = [
      { ox: 0, oy: 0, oz: 0, rx, ry, rz },
      { ox: rx * 0.44, oy: -ry * 0.10, oz: rz * 0.22, rx: rx * 0.58, ry: ry * 0.72, rz: rz * 0.60 },
      { ox: -rx * 0.40, oy: -ry * 0.08, oz: -rz * 0.20, rx: rx * 0.56, ry: ry * 0.74, rz: rz * 0.58 },
    ];
    for (let li = 0; li < lobes.length; li++) {
      const lb = lobes[li];
      const gx0 = Math.floor((cx + lb.ox - lb.rx) / S);
      const gx1 = Math.ceil((cx + lb.ox + lb.rx) / S);
      const gy0 = Math.floor((cy + lb.oy - lb.ry * 0.22) / S);
      const gy1 = Math.ceil((cy + lb.oy + lb.ry) / S);
      const gz0 = Math.floor((cz + lb.oz - lb.rz) / S);
      const gz1 = Math.ceil((cz + lb.oz + lb.rz) / S);
      for (let iy = gy0; iy <= gy1; iy++) {
        const wy = (iy + 0.5) * S;
        const ny = (wy - (cy + lb.oy)) / Math.max(0.1, lb.ry);
        // 平底微拱：底部齐整轻盈托在枝头、顶部呈优美多层微体素阶梯拱起
        if (ny < -0.18 || ny > 1.0) continue;
        const layerRadiusScale = ny < 0 ? (0.94 + ny * 0.28) : Math.sqrt(Math.max(0.06, 1.0 - ny * ny * 0.94));
        for (let iz = gz0; iz <= gz1; iz++) {
          const wz = (iz + 0.5) * S;
          const nz = (wz - (cz + lb.oz)) / Math.max(0.1, lb.rz * layerRadiusScale);
          for (let ix = gx0; ix <= gx1; ix++) {
            const wx = (ix + 0.5) * S;
            const nx = (wx - (cx + lb.ox)) / Math.max(0.1, lb.rx * layerRadiusScale);
            const r2 = nx * nx + nz * nz;
            // 按水平柱坐标做温和有机轮廓微调，保持每层水平面平整高效贪心合面
            const rimMod = 0.95 + Math.sin((ix + seed) * 0.62) * 0.055 + Math.cos((iz - seed) * 0.62) * 0.055;
            if (r2 > rimMod) continue;
            // 按云冠冷暖档位与局部阶梯层高精准着色（方案 B：顶层鹅黄暖阳 → 中层鲜翠 → 低层招牌青碧翡翠！）
            let palId;
            if (toneTier === 'sun') {
              palId = ny > 0.28 ? 1 : (ny > -0.02 ? 2 : 3);
            } else if (toneTier === 'bright') {
              palId = ny > 0.42 ? 1 : (ny > 0.04 ? 2 : 3);
            } else if (toneTier === 'cool') {
              palId = ny > 0.42 ? 4 : (ny > 0.02 ? 5 : 6);
            } else {
              palId = ny > 0.36 ? 2 : (ny > 0.0 ? 3 : 4);
            }
            this.set(ix, iy, iz, palId);
          }
        }
      }
    }
  }

  // 添加一条极轻盈像素柳丝（3 面纤细微棱柱 + 像素阶梯错位：三角面直降 54%，单株可挂 36+ 缕轻盈垂丝帘！）
  addPixelWillowVine({
    ax, ay, az, dropLen, width = 0.062, toneTier = 'mid', seed = 0, segments = 2,
    baseFlex = 0.16, tipFlex = 0.90,
  }) {
    const phase0 = hash(seed * 7.3, ax * 2.1 + az * 3.7, 83) * Math.PI * 2;
    const rot0 = hash(seed * 3.7, ax - az, 19) * Math.PI * 2;
    const stepSignX = hash(seed, 1, 31) < 0.5 ? 1 : -1;
    const stepSignZ = hash(seed, 2, 37) < 0.5 ? 1 : -1;

    const pushQuad = (x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3, nx, ny, nz, rgb, shade, fBot, pBot, fTop, pTop) => {
      const base = this.extraV;
      this.extraPos.push(x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3);
      this.extraNor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
      const r = rgb[0] * shade, g = rgb[1] * shade, b = rgb[2] * shade;
      this.extraCol.push(r, g, b, r, g, b, r, g, b, r, g, b);
      if (this.extraSway) {
        this.extraSway.push(fBot, pBot, fBot, pBot, fTop, pTop, fTop, pTop);
      }
      this.extraIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      this.extraV += 4;
    };

    const sides = 3;
    const angStep = (Math.PI * 2) / sides;

    for (let s = 0; s < segments; s++) {
      const t0 = s / segments;
      const t1 = (s + 1) / segments;
      // 像素珠串级微小错位，呈现方案 B 纤细灵动的体素垂丝质感而非硬直木棍
      const stepOff = s === 0 ? 0 : (s === 1 ? 0.044 : -0.032);
      const cx = ax + stepOff * stepSignX;
      const cz = az + stepOff * 0.72 * stepSignZ;
      const rTop = width * 0.58 * (1.0 - t0 * 0.22);
      const rBot = width * 0.58 * (1.0 - t1 * 0.34);
      const yTop = ay - t0 * dropLen + (s > 0 ? 0.03 : 0);
      const yBot = ay - t1 * dropLen;

      const fTop = baseFlex + (tipFlex - baseFlex) * (t0 * t0 * 0.76 + t0 * 0.24);
      const fBot = baseFlex + (tipFlex - baseFlex) * (t1 * t1 * 0.76 + t1 * 0.24);
      const pTop = phase0 + t0 * 1.45;
      const pBot = phase0 + t1 * 1.45;

      // 垂丝色阶随所属云冠冷暖呼应（青碧云冠垂翡翠青丝、向阳顶冠垂鹅黄嫩丝！）
      let palId;
      if (toneTier === 'cool') {
        palId = s === 0 ? 5 : 4;
      } else if (toneTier === 'sun') {
        palId = s === 0 ? 2 : 1;
      } else if (toneTier === 'bright') {
        palId = s === 0 ? 3 : 2;
      } else {
        palId = s === 0 ? 4 : 3;
      }
      const rgb = this.palette[palId];

      for (let i = 0; i < sides; i++) {
        const a0 = rot0 + i * angStep;
        const a1 = rot0 + ((i + 1) % sides) * angStep;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        const am = (a0 + a1) * 0.5;
        const nx = Math.cos(am), nz = Math.sin(am);
        const shade = 0.88 + 0.14 * (nx * 0.45 + nz * 0.55 + 0.35);
        pushQuad(
          cx + c0 * rBot, yBot, cz + s0 * rBot,
          cx + c1 * rBot, yBot, cz + s1 * rBot,
          cx + c1 * rTop, yTop, cz + s1 * rTop,
          cx + c0 * rTop, yTop, cz + s0 * rTop,
          nx, 0, nz, rgb, shade, fBot, pBot, fTop, pTop
        );
      }
    }
  }

  // 2D 切片贪心合面，输出紧凑锐利的微体素 BufferGeometry（可选携带 aSway 供 GPU 湖风摇曳）
  geometry(crownCenter = null, canopyFlex = 0.12) {
    const pos = [];
    const nor = [];
    const col = [];
    const sway = this.withSway ? [] : null;
    const idx = [];
    let vCount = 0;

    if (this.cells.size > 0) {
      const S = this.scale;
      const nx = this.maxX - this.minX + 1;
      const ny = this.maxY - this.minY + 1;
      const nz = this.maxZ - this.minZ + 1;
      const ox = -this.minX;
      const oy = -this.minY;
      const oz = -this.minZ;
      const nxy = nx * ny;
      const grid = new Uint8Array(nx * ny * nz);

      for (const [k, matId] of this.cells) {
        const x = (k % 1024) - 512;
        const y = (Math.floor(k / 1024) % 1024) - 512;
        const z = Math.floor(k / 1048576) - 512;
        grid[(x + ox) + (y + oy) * nx + (z + oz) * nxy] = matId;
      }

      const getAt = (gx, gy, gz) => {
        if (gx < 0 || gx >= nx || gy < 0 || gy >= ny || gz < 0 || gz >= nz) return 0;
        return grid[gx + gy * nx + gz * nxy];
      };

      const dims = [nx, ny, nz];
      const ccx = crownCenter ? crownCenter[0] : 0;
      const ccz = crownCenter ? crownCenter[2] : 0;

      const emitQuad = (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nrx, nry, nrz, matId, faceIdx) => {
        const rgb = this.palette[matId] || [1, 1, 1];
        const sh = FACE_SHADE[faceIdx];
        const r = rgb[0] * sh, g = rgb[1] * sh, b = rgb[2] * sh;
        const base = vCount;
        pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
        nor.push(nrx, nry, nrz, nrx, nry, nrz, nrx, nry, nrz, nrx, nry, nrz);
        col.push(r, g, b, r, g, b, r, g, b, r, g, b);
        if (sway) {
          const verts = [[ax, az], [bx, bz], [cx, cz], [dx, dz]];
          for (let vi = 0; vi < 4; vi++) {
            const vx = verts[vi][0], vz = verts[vi][1];
            const dist = Math.hypot(vx - ccx, vz - ccz);
            const flex = canopyFlex * (0.65 + Math.min(0.65, dist * 0.16));
            const ph = (vx * 0.45 + vz * 0.35);
            sway.push(flex, ph);
          }
        }
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        vCount += 4;
      };

      // 6 个方向逐切片 2D 贪心矩形合并
      for (let axis = 0; axis < 3; axis++) {
        const uAxis = (axis + 1) % 3;
        const vAxis = (axis + 2) % 3;
        const dimD = dims[axis];
        const dimU = dims[uAxis];
        const dimV = dims[vAxis];
        const mask = new Uint8Array(dimU * dimV);
        const q = [0, 0, 0];

        for (let dir = -1; dir <= 1; dir += 2) {
          const faceIdx = axis * 2 + (dir > 0 ? 0 : 1);
          const nrx = axis === 0 ? dir : 0;
          const nry = axis === 1 ? dir : 0;
          const nrz = axis === 2 ? dir : 0;

          for (let d = 0; d < dimD; d++) {
            mask.fill(0);
            for (let v = 0; v < dimV; v++) {
              for (let u = 0; u < dimU; u++) {
                q[axis] = d; q[uAxis] = u; q[vAxis] = v;
                const cur = getAt(q[0], q[1], q[2]);
                if (cur === 0) continue;
                q[axis] = d + dir;
                const nb = getAt(q[0], q[1], q[2]);
                if (nb === 0) {
                  mask[v * dimU + u] = cur;
                }
              }
            }

            for (let v = 0; v < dimV; v++) {
              for (let u = 0; u < dimU; ) {
                const matId = mask[v * dimU + u];
                if (matId === 0) { u++; continue; }
                let w = 1;
                while (u + w < dimU && mask[v * dimU + u + w] === matId) w++;
                let h = 1;
                outerH: while (v + h < dimV) {
                  for (let k = 0; k < w; k++) {
                    if (mask[(v + h) * dimU + u + k] !== matId) break outerH;
                  }
                  h++;
                }
                for (let dv = 0; dv < h; dv++) {
                  for (let du = 0; du < w; du++) {
                    mask[(v + dv) * dimU + u + du] = 0;
                  }
                }

                // 将局部网格坐标换算回世界米制坐标并严格按朝外逆时针发面
                const dPos = ((d + (dir > 0 ? 1 : 0)) - (axis === 0 ? ox : axis === 1 ? oy : oz)) * S;
                const u0 = (u - (uAxis === 0 ? ox : uAxis === 1 ? oy : oz)) * S;
                const u1 = (u + w - (uAxis === 0 ? ox : uAxis === 1 ? oy : oz)) * S;
                const v0 = (v - (vAxis === 0 ? ox : vAxis === 1 ? oy : oz)) * S;
                const v1 = (v + h - (vAxis === 0 ? ox : vAxis === 1 ? oy : oz)) * S;

                if (axis === 0) {
                  // uAxis=Y, vAxis=Z
                  if (dir > 0) emitQuad(dPos, u0, v1, dPos, u0, v0, dPos, u1, v0, dPos, u1, v1, nrx, nry, nrz, matId, faceIdx);
                  else emitQuad(dPos, u0, v0, dPos, u0, v1, dPos, u1, v1, dPos, u1, v0, nrx, nry, nrz, matId, faceIdx);
                } else if (axis === 1) {
                  // uAxis=Z, vAxis=X
                  if (dir > 0) emitQuad(v0, dPos, u0, v0, dPos, u1, v1, dPos, u1, v1, dPos, u0, nrx, nry, nrz, matId, faceIdx);
                  else emitQuad(v0, dPos, u1, v0, dPos, u0, v1, dPos, u0, v1, dPos, u1, nrx, nry, nrz, matId, faceIdx);
                } else {
                  // uAxis=X, vAxis=Y
                  if (dir > 0) emitQuad(u0, v0, dPos, u1, v0, dPos, u1, v1, dPos, u0, v1, dPos, nrx, nry, nrz, matId, faceIdx);
                  else emitQuad(u1, v0, dPos, u0, v0, dPos, u0, v1, dPos, u1, v1, dPos, nrx, nry, nrz, matId, faceIdx);
                }
                u += w;
              }
            }
          }
        }
      }
    }

    // 合并额外附加的纤细微体素垂丝几何
    if (this.extraV > 0) {
      const offset = vCount;
      for (let i = 0; i < this.extraPos.length; i++) pos.push(this.extraPos[i]);
      for (let i = 0; i < this.extraNor.length; i++) nor.push(this.extraNor[i]);
      for (let i = 0; i < this.extraCol.length; i++) col.push(this.extraCol[i]);
      if (sway && this.extraSway) {
        for (let i = 0; i < this.extraSway.length; i++) sway.push(this.extraSway[i]);
      }
      for (let i = 0; i < this.extraIdx.length; i++) idx.push(this.extraIdx[i] + offset);
      vCount += this.extraV;
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
    if (sway) {
      g.setAttribute('aSway', new THREE.BufferAttribute(new Float32Array(sway), 2));
    }
    const IndexArr = vCount <= 65535 ? Uint16Array : Uint32Array;
    g.setIndex(new THREE.BufferAttribute(new IndexArr(idx), 1));
    g.computeBoundingSphere();
    return g;
  }
}

// 为微体素木枝顶面精准生成冬季零悬空积雪层（紧贴树干分叉与裸枝顶面，距离 <= 0.35m！）
function populateBranchSnowFromWood(woodVox, snowVox, minWorldY = 2.4) {
  const S = woodVox.scale;
  const minGridY = Math.floor(minWorldY / S);
  for (const [k] of woodVox.cells) {
    const x = (k % 1024) - 512;
    const y = (Math.floor(k / 1024) % 1024) - 512;
    const z = Math.floor(k / 1048576) - 512;
    if (y < minGridY) continue;
    if (!woodVox.has(x, y + 1, z) && hash(x * 3.1, z * 5.7 + y, 47) > 0.32) {
      snowVox.set(x, y + 1, z, ((x + z) & 1) === 0 ? 1 : 2);
    }
  }
}

// 1. 精细微体素叠翠垂柳原型（方案 B：温润栗褐 S 弯古干 + 5 层 0.28m 微体素冷暖叠翠云冠 + 36 缕纤细像素垂丝，局部 +Z 朝湖！）
function buildWillowProto(variant = 0) {
  const S_WOOD = 0.24;
  const S_LEAF = 0.29;
  const wood = new GreedyMicroVox(S_WOOD, WILLOW_WOOD_PALETTE, false);
  const leaf = new GreedyMicroVox(S_LEAF, WILLOW_LEAF_PALETTE, true);
  const snow = new GreedyMicroVox(S_WOOD, WILLOW_SNOW_PALETTE, false);

  const v0 = variant === 0;
  const side = v0 ? 1 : -1;
  const leanZ = v0 ? 1.85 : 1.58;
  const forkY = v0 ? 4.65 : 4.82;

  // 1) 优雅 S 弯斜倚微体素古干（厚实抓地树基 → 优雅斜倚弓腰 → 向上挺拔舒展分叉，复刻方案 B 灵魂剪影！）
  wood.addSteppedBranch([
    { x: 0.0, y: -0.24, z: -0.14, r: 0.50 },
    { x: side * 0.08, y: 0.48, z: 0.06, r: 0.40 },
    { x: side * 0.22, y: 1.48, z: leanZ * 0.26, r: 0.32 },
    { x: side * 0.40, y: 2.65, z: leanZ * 0.56, r: 0.26 },
    { x: side * 0.48, y: 3.72, z: leanZ * 0.84, r: 0.21 },
    { x: side * 0.40, y: forkY, z: leanZ, r: 0.18 },
  ], (t) => (t < 0.25 ? 1 : (t < 0.72 ? 2 : 3)));

  // 3 条粗壮立体抓地微体素树根
  const rootDirs = [
    [-0.80 * side, -0.58],
    [0.86 * side, -0.38],
    [0.06 * side, 0.88],
  ];
  for (const [rx, rz] of rootDirs) {
    wood.addSteppedBranch([
      { x: rx * 0.15, y: 0.46, z: rz * 0.15, r: 0.24 },
      { x: rx * 0.54, y: 0.08, z: rz * 0.54, r: 0.17 },
      { x: rx * 0.88, y: -0.22, z: rz * 0.88, r: 0.11 },
    ], () => 1);
  }

  const fx = side * 0.40;
  const fz = leanZ;

  // 2) 五层错落不对称舒展古枝 + 宽幅平底微拱云冠垫（留出优雅通透树下净空与可见分叉古枝！）
  const shelves = v0
    ? [
        // 顶层向阳鹅黄嫩绿主云冠
        { x: 0.32, y: 8.10, z: 1.52, rx: 1.98, ry: 0.78, rz: 1.88, tone: 'sun', vines: 7, dropMin: 1.5, dropMax: 2.9 },
        // 中上层临水伸展暖阳明绿云冠
        { x: 1.88, y: 6.88, z: 2.52, rx: 1.78, ry: 0.70, rz: 1.68, tone: 'bright', vines: 8, dropMin: 1.5, dropMax: 2.8 },
        // 左侧舒展清碧青绿云冠（方案 B 标志性盆景冷暖叠翠对比！）
        { x: -1.85, y: 5.98, z: 1.52, rx: 1.66, ry: 0.66, rz: 1.56, tone: 'cool', vines: 7, dropMin: 1.4, dropMax: 2.6 },
        // 临水低探拂波翡翠青冠
        { x: -0.10, y: 5.38, z: 3.42, rx: 1.74, ry: 0.68, rz: 1.60, tone: 'cool', vines: 8, dropMin: 1.3, dropMax: 2.4 },
        // 后侧平衡翠绿云冠（360° 环视饱满协调）
        { x: 0.22, y: 6.55, z: -0.45, rx: 1.64, ry: 0.66, rz: 1.50, tone: 'mid', vines: 6, dropMin: 1.4, dropMax: 2.6 },
      ]
    : [
        { x: -0.28, y: 8.28, z: 1.35, rx: 1.92, ry: 0.76, rz: 1.84, tone: 'sun', vines: 7, dropMin: 1.5, dropMax: 2.9 },
        { x: -1.82, y: 7.02, z: 2.28, rx: 1.74, ry: 0.68, rz: 1.64, tone: 'bright', vines: 8, dropMin: 1.5, dropMax: 2.8 },
        { x: 1.82, y: 6.10, z: 1.35, rx: 1.62, ry: 0.66, rz: 1.52, tone: 'cool', vines: 7, dropMin: 1.4, dropMax: 2.6 },
        { x: 0.22, y: 5.48, z: 3.18, rx: 1.70, ry: 0.66, rz: 1.56, tone: 'cool', vines: 8, dropMin: 1.3, dropMax: 2.4 },
        { x: -0.18, y: 6.68, z: -0.52, rx: 1.60, ry: 0.66, rz: 1.48, tone: 'mid', vines: 6, dropMin: 1.4, dropMax: 2.6 },
      ];

  shelves.forEach((sh, idx) => {
    // 从主干分叉点优雅弯曲延伸至各云冠底部托起（枝条清晰可见、不闷堵）
    const startY = Math.min(forkY, sh.y - 1.25);
    const midX = fx + (sh.x - fx) * 0.50;
    const midY = startY + (sh.y - 0.28 - startY) * 0.56;
    const midZ = fz + (sh.z - fz) * 0.50;
    wood.addSteppedBranch([
      { x: fx, y: startY, z: fz, r: 0.16 },
      { x: midX, y: midY, z: midZ, r: 0.13 },
      { x: sh.x * 0.90 + fx * 0.10, y: sh.y - 0.12, z: sh.z * 0.90 + fz * 0.10, r: 0.10 },
    ], (t) => (t < 0.40 ? 2 : 3));

    // 分层微体素云冠垫
    leaf.addMicroVoxelCloudPad({
      cx: sh.x,
      cy: sh.y,
      cz: sh.z,
      rx: sh.rx,
      ry: sh.ry,
      rz: sh.rz,
      toneTier: sh.tone,
      seed: variant * 100 + idx * 17 + 5,
    });

    // 沿云冠外缘垂落 36 缕长短错落的极细像素柳丝帘（底部始终留出优雅悬空净空，绝不戳地！）
    for (let k = 0; k < sh.vines; k++) {
      const ang = (k / sh.vines) * Math.PI * 2 + idx * 0.92 + (hash(idx, k, 11 + variant) - 0.5) * 0.42;
      const radFrac = 0.64 + hash(idx, k, 23 + variant) * 0.34;
      const vx = sh.x + Math.cos(ang) * sh.rx * radFrac;
      const vz = sh.z + Math.sin(ang) * sh.rz * radFrac;
      const vy = sh.y - sh.ry * 0.08;
      const waterSide = vz > fz + 0.9;
      const minTipY = waterSide ? 2.15 : 2.55;
      // 长短韵律交错（短丝轻巧、长丝飘逸）
      const rhythm = (k % 3 === 0) ? 1.0 : ((k % 3 === 1) ? 0.62 : 0.80);
      const wantDrop = (sh.dropMin + hash(idx, k, 37 + variant) * (sh.dropMax - sh.dropMin)) * rhythm;
      const dropLen = Math.max(0.95, Math.min(wantDrop, vy - minTipY));
      leaf.addPixelWillowVine({
        ax: vx,
        ay: vy,
        az: vz,
        dropLen,
        width: 0.056 + hash(idx, k, 41 + variant) * 0.018,
        toneTier: sh.tone,
        seed: variant * 300 + idx * 40 + k,
        segments: 2,
        baseFlex: 0.16,
        tipFlex: 0.84 + hash(idx, k, 53 + variant) * 0.14,
      });
    }
  });

  populateBranchSnowFromWood(wood, snow, 2.4);

  const canopyPads = shelves.map((sh) => ({
    x: sh.x,
    y: sh.y + sh.ry * 0.90,
    z: sh.z,
    r: Math.max(sh.rx, sh.rz) * 0.92,
  }));

  return {
    woodGeo: wood.geometry(),
    leafGeo: leaf.geometry([fx, forkY + 1.8, fz + 0.6], 0.11),
    snowGeo: snow.geometry(),
    baseHeight: v0 ? 8.85 : 9.02,
    canopyPads,
  };
}

// 2. 历下亭东南岸「寿星柳」古树原型（方案 B 宏伟盆景古柳版：虬曲栗褐粗干 + 6 层广幅冷暖叠翠云冠 + 40 缕纤细像素垂丝！）
function buildShouxingWillowProto() {
  const S_WOOD = 0.28;
  const S_LEAF = 0.35;
  const wood = new GreedyMicroVox(S_WOOD, WILLOW_WOOD_PALETTE, false);
  const leaf = new GreedyMicroVox(S_LEAF, WILLOW_LEAF_PALETTE, true);
  const snow = new GreedyMicroVox(S_WOOD, WILLOW_SNOW_PALETTE, false);

  // 苍劲粗壮的斜倚古柳微体素主干
  wood.addSteppedBranch([
    { x: 0.0, y: -0.28, z: -0.10, r: 0.66 },
    { x: 0.16, y: 0.48, z: 0.24, r: 0.55 },
    { x: 0.42, y: 1.48, z: 0.72, r: 0.46 },
    { x: 0.68, y: 2.52, z: 1.18, r: 0.38 },
    { x: 0.82, y: 3.55, z: 1.56, r: 0.30 },
  ], (t) => (t < 0.30 ? 1 : (t < 0.72 ? 2 : 3)));

  // 4 条盘错古根
  for (const [rx, rz] of [[-0.95, -0.35], [0.90, -0.45], [-0.42, 0.92], [0.70, 0.78]]) {
    wood.addSteppedBranch([
      { x: rx * 0.25, y: 0.50, z: rz * 0.25, r: 0.29 },
      { x: rx * 0.65, y: 0.10, z: rz * 0.65, r: 0.21 },
      { x: rx * 1.04, y: -0.26, z: rz * 1.04, r: 0.14 },
    ], () => 1);
  }

  // 背侧苍老树瘤短枯枝（点出百年寿星柳沧桑神韵）
  wood.addSteppedBranch([
    { x: 0.42, y: 2.38, z: 0.98, r: 0.20 },
    { x: -0.25, y: 2.90, z: 0.68, r: 0.15 },
    { x: -0.62, y: 3.22, z: 0.46, r: 0.11 },
  ], () => 4);

  const fx = 0.82;
  const fy = 3.55;
  const fz = 1.56;

  // 6 层广幅华盖叠翠云冠（总高 ~7.6m、冠幅 ~10.4m！）
  const shelves = [
    { x: 0.78, y: 6.95, z: 1.68, rx: 2.48, ry: 0.84, rz: 2.38, tone: 'sun', vines: 8, dropMin: 1.6, dropMax: 2.9 },
    { x: 2.95, y: 5.88, z: 2.52, rx: 2.18, ry: 0.74, rz: 2.05, tone: 'bright', vines: 7, dropMin: 1.5, dropMax: 2.7 },
    { x: -1.72, y: 5.75, z: 2.88, rx: 2.10, ry: 0.72, rz: 2.00, tone: 'cool', vines: 7, dropMin: 1.4, dropMax: 2.6 },
    { x: 0.98, y: 5.02, z: 4.05, rx: 2.22, ry: 0.74, rz: 1.98, tone: 'cool', vines: 8, dropMin: 1.3, dropMax: 2.4 },
    { x: 2.42, y: 5.62, z: -0.38, rx: 1.94, ry: 0.70, rz: 1.82, tone: 'mid', vines: 5, dropMin: 1.4, dropMax: 2.5 },
    { x: -1.48, y: 5.48, z: -0.28, rx: 1.90, ry: 0.70, rz: 1.80, tone: 'mid', vines: 5, dropMin: 1.4, dropMax: 2.5 },
  ];

  shelves.forEach((sh, idx) => {
    const midX = fx + (sh.x - fx) * 0.52;
    const midY = fy + (sh.y - 0.30 - fy) * 0.58;
    const midZ = fz + (sh.z - fz) * 0.52;
    wood.addSteppedBranch([
      { x: fx, y: fy - 0.12, z: fz, r: 0.24 },
      { x: midX, y: midY, z: midZ, r: 0.18 },
      { x: sh.x * 0.90 + fx * 0.10, y: sh.y - 0.14, z: sh.z * 0.90 + fz * 0.10, r: 0.13 },
    ], (t) => (t < 0.42 ? 2 : 3));

    leaf.addMicroVoxelCloudPad({
      cx: sh.x,
      cy: sh.y,
      cz: sh.z,
      rx: sh.rx,
      ry: sh.ry,
      rz: sh.rz,
      toneTier: sh.tone,
      seed: 500 + idx * 23,
    });

    for (let k = 0; k < sh.vines; k++) {
      const ang = (k / sh.vines) * Math.PI * 2 + idx * 0.8 + (hash(idx, k, 61) - 0.5) * 0.38;
      const radFrac = 0.65 + hash(idx, k, 67) * 0.32;
      const vx = sh.x + Math.cos(ang) * sh.rx * radFrac;
      const vz = sh.z + Math.sin(ang) * sh.rz * radFrac;
      const vy = sh.y - sh.ry * 0.08;
      const waterSide = vz > fz + 1.2;
      const minTipY = waterSide ? 1.95 : 2.35;
      const rhythm = (k % 3 === 0) ? 1.0 : ((k % 3 === 1) ? 0.64 : 0.82);
      const wantDrop = (sh.dropMin + hash(idx, k, 71) * (sh.dropMax - sh.dropMin)) * rhythm;
      const dropLen = Math.max(1.0, Math.min(wantDrop, vy - minTipY));
      leaf.addPixelWillowVine({
        ax: vx,
        ay: vy,
        az: vz,
        dropLen,
        width: 0.064 + hash(idx, k, 73) * 0.020,
        toneTier: sh.tone,
        seed: 700 + idx * 40 + k,
        segments: 2,
        baseFlex: 0.15,
        tipFlex: 0.86 + hash(idx, k, 79) * 0.12,
      });
    }
  });

  populateBranchSnowFromWood(wood, snow, 2.3);

  const canopyPads = shelves.map((sh) => ({
    x: sh.x,
    y: sh.y + sh.ry * 0.90,
    z: sh.z,
    r: Math.max(sh.rx, sh.rz) * 0.92,
  }));

  return {
    woodGeo: wood.geometry(),
    leafGeo: leaf.geometry([0.85, 5.5, 1.8], 0.10),
    snowGeo: snow.geometry(),
    baseHeight: 7.8,
    canopyPads,
  };
}

// 3. 精细塔形常绿针叶原型（雪松 / 桧柏 / 侧柏，连续紧密宝塔枝层，零悬空缝隙、零裸露树干顶！）
function buildConiferProto(variant = 0) {
  // 采用 0.44m 轻量化体素步长：保持 10.2m / 8.8m 同等宝塔轮廓与树冠踏板，单棵面数直降 ~55%！
  const S = 0.44;
  const wood = new Vox();
  const leaf = new Vox();
  const snow = new Vox();

  const totalH = variant === 0 ? 23 : 20; // ~10.1m / 8.8m，按目标树高整体缩放
  // 主干仅升至树梢内部 -3 格，绝不戳出树顶！
  for (let y = 0; y <= totalH - 3; y++) {
    wood.set(0, y, 0, (y & 1) ? BARK_DARK : BARK_MID);
    if (y <= 6) {
      wood.set(1, y, 0, BARK_MID).set(0, y, 1, BARK_DARK);
      if (y <= 3) wood.set(1, y, 1, BARK_MID);
    }
  }

  // 从 y=5 一直连续层叠到树顶 totalH，形成丰满优美的宝塔雪松轮廓
  const startY = 5;
  const maxR = variant === 0 ? 6.5 : 5.3;
  for (let y = startY; y <= totalH; y++) {
    const t = (y - startY) / (totalH - startY);
    // 锯齿波状松柏轮生枝层（每 3 格一次向外舒展）
    const whorl = 1.0 + 0.22 * Math.sin((y - startY) * 2.1);
    const r = Math.max(0.55, (1 - Math.pow(t, 0.88)) * maxR * whorl);
    const ri = Math.ceil(r);
    for (let dx = -ri; dx <= ri; dx++) {
      for (let dz = -ri; dz <= ri; dz++) {
        const d = Math.hypot(dx, dz);
        const angle = Math.atan2(dz, dx);
        const star = 1.0 + 0.14 * Math.cos(angle * (variant === 0 ? 5 : 4) + y * 0.6);
        if (d > r * star) continue;
        // 实心填充让 Vox 网格化器自动剔除全部内部不可见体素面
        const c = d > r * 0.72 ? LEAF_HI : ((dx + y + dz) & 1 ? LEAF_MID : LEAF_LO);
        leaf.set(dx, y, dz, c);
        // 冬雪轻覆每层外枝上沿
        if (d > r * 0.55 && ((y - startY) % 3 === 1 || y >= totalH - 1)) {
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
    canopyPads: [
      { x: 0, y: (totalH * 0.54) * S, z: 0, r: maxR * 0.56 * S },
      { x: 0, y: (totalH * 0.78) * S, z: 0, r: maxR * 0.34 * S },
      { x: 0, y: (totalH * 0.96) * S, z: 0, r: 0.95 },
    ],
  };
}

// 4. 高大落叶阔叶古树原型（银杏 / 白蜡 / 国槐 / 杜梨 / 水杉 / 碧桃，支持按古树真实高度 6~20.5m 缩放）
function buildBroadleafProto(style = 'dome') {
  const isSpire = style === 'spire'; // 水杉（高耸羽状圆锥冠）
  const isBlossom = style === 'blossom'; // 碧桃/海棠（低矮优雅展枝花树）
  // 阔叶与水杉采用 0.44m 轻量化体素步长，保持原有 11~12.5m 冠幅与轮廓，单棵面数从 ~5,400 降至 ~2,200！
  const S = isBlossom ? 0.32 : 0.44;
  const wood = new Vox();
  const leaf = new Vox();
  const snow = new Vox();

  const trunkH = isSpire ? 20 : (isBlossom ? 10 : 12);

  for (let y = 0; y <= trunkH; y++) {
    const cx = isBlossom ? Math.round(Math.sin(y * 0.25) * 1.2) : 0;
    wood.set(cx, y, 0, (y & 1) ? BARK_DARK : BARK_MID);
    if (!isBlossom && y <= Math.floor(trunkH * 0.6)) {
      wood.set(cx + 1, y, 0, BARK_MID).set(cx, y, 1, BARK_DARK);
      if (y <= 4) wood.set(cx + 1, y, 1, BARK_MID);
    }
  }

  if (isSpire) {
    // 水杉：高大挺拔羽状锥冠
    for (let y = 7; y <= 28; y++) {
      const t = (y - 7) / 21;
      const r = Math.max(0.65, Math.sin(Math.pow(t, 0.72) * Math.PI) * 5.4 + (1 - t) * 1.3);
      const ri = Math.ceil(r);
      for (let dx = -ri; dx <= ri; dx++) {
        for (let dz = -ri; dz <= ri; dz++) {
          const d = Math.hypot(dx, dz);
          if (d > r) continue;
          const h = hash(dx * 2 + y, dz * 3, 55);
          if (d > r * 0.78 && h < 0.28) continue;
          leaf.set(dx, y, dz, d > r * 0.68 ? LEAF_HI : (h < 0.5 ? LEAF_MID : LEAF_LO));
        }
      }
    }
    // 水杉冬季仅在主干与短横枝实木上方点缀少量贴枝雪粒，绝不在隐形树叶上悬空挂雪！
    for (let y = 10; y <= 26; y += 4) {
      wood.set(1, y, 0, BARK_MID).set(-1, y + 1, 0, BARK_MID);
      snow.set(1, y + 1, 0, SNOW_HI).set(-1, y + 2, 0, SNOW_HI);
    }
    snow.set(0, trunkH + 1, 0, SNOW_HI);
    leaf.set(0, 29, 0, LEAF_HI);
    return {
      woodGeo: scaleAndFinalizeGeo(wood, S, 0.025),
      leafGeo: scaleAndFinalizeGeo(leaf, S, 0.035),
      snowGeo: scaleAndFinalizeGeo(snow, S, 0.02),
      baseHeight: 29 * S,
      canopyPads: [
        { x: 0, y: 18 * S, z: 0, r: 2.3 },
        { x: 0, y: 24 * S, z: 0, r: 1.6 },
        { x: 0, y: 29 * S, z: 0, r: 1.0 },
      ],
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
        [0, trunkH + 6, 0, 5.9],
        [4, trunkH + 4, 2, 4.6],
        [-4, trunkH + 4, 2, 4.7],
        [2, trunkH + 4, -4, 4.5],
        [-3, trunkH + 3, -4, 4.2],
        [0, trunkH + 9, 0, 3.8],
      ];

  // 主分枝伸向各个冠团中心
  for (const [lx, ly, lz] of lobes) {
    const steps = 5;
    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      const bx = Math.round(lx * f * 0.75);
      const by = Math.round(trunkH - 1 + (ly - trunkH) * f * 0.8);
      const bz = Math.round(lz * f * 0.75);
      wood.set(bx, by, bz, BARK_MID);
      if (i >= 3 && (i & 1) === 0) snow.set(bx, by + 1, bz, SNOW_HI);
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
          // 实心球体让 Vox 网格化器彻底消除镂空内腔与球冠交叠内部的冗余三角形
          const h = hash(lx + dx * 3, ly + dy * 5 + dz * 7, 141);
          if (d > 0.86 && h < 0.30) continue;
          const col = dy > 1 ? LEAF_HI : (dy >= -1 ? LEAF_MID : LEAF_LO);
          leaf.set(lx + dx, ly + dy, lz + dz, col);
        }
      }
    }
  }

  const topMax = isBlossom ? (trunkH + 10) : (trunkH + 13);
  const unitM = S * crownScale;
  const canopyPads = lobes.map(([lx, ly, lz, r]) => ({
    x: lx * unitM,
    y: (ly + r * 0.66) * unitM,
    z: lz * unitM,
    r: r * 0.85 * unitM,
  }));
  return {
    woodGeo: scaleAndFinalizeGeo(wood, unitM, 0.03),
    leafGeo: scaleAndFinalizeGeo(leaf, unitM, 0.04),
    snowGeo: scaleAndFinalizeGeo(snow, unitM, 0.02),
    baseHeight: topMax * unitM,
    canopyPads,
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

  // 垂柳远景微体素分层云冠 + 纤细像素垂丝轮廓（约 ~220 tris，携带 aSway 与近景微体素垂柳无缝衔接！）
  const wLeaf = new GreedyMicroVox(0.56, WILLOW_LEAF_PALETTE, true);
  wLeaf.addMicroVoxelCloudPad({ cx: 0.1, cy: 7.4, cz: 1.25, rx: 2.25, ry: 0.95, rz: 2.15, toneTier: 'sun', seed: 901 });
  wLeaf.addMicroVoxelCloudPad({ cx: 1.4, cy: 6.1, cz: 2.05, rx: 1.75, ry: 0.82, rz: 1.70, toneTier: 'bright', seed: 902 });
  wLeaf.addMicroVoxelCloudPad({ cx: -1.35, cy: 5.4, cz: 1.55, rx: 1.65, ry: 0.78, rz: 1.65, toneTier: 'cool', seed: 903 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.22;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const rad = 1.95 + Math.max(0, dz) * 0.45;
    wLeaf.addPixelWillowVine({
      ax: dx * rad,
      ay: 5.95 - Math.max(0, dz) * 0.35,
      az: 1.45 + dz * rad,
      dropLen: 2.3 + (i & 1) * 0.65,
      width: 0.12,
      toneTier: i % 3 === 0 ? 'cool' : (i % 3 === 1 ? 'sun' : 'mid'),
      seed: 920 + i,
      segments: 2,
      baseFlex: 0.16,
      tipFlex: 0.84,
    });
  }
  const willowLodGeo = wLeaf.geometry([0.1, 6.2, 1.4], 0.10);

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
        cLeaf.set(dx, y, dz, d > r * 0.65 ? LEAF_HI : LEAF_MID);
      }
    }
  }
  cLeaf.set(0, 12, 0, LEAF_HI);

  // 阔叶/银杏/水杉/春花云团轮廓（约 ~90 tris）
  const bLeaf = new Vox();
  for (let dx = -3; dx <= 3; dx++) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dz = -3; dz <= 3; dz++) {
        const d = Math.hypot(dx / 3.1, dy / 2.2, dz / 3.1);
        if (d > 1.0) continue;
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

// 为树叶材质注入微风轻拂顶点着色器（全部普通树叶共享同一 GLSL 程序缓存键，仅 uSwayAmp 不同，省去 4 次冗余 PBR Shader 编译！）
function createSwayLeafMaterial(colorHex, swayAmp, _keyTag, sharedTimeUniform) {
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.0,
  });
  mat.customProgramCacheKey = () => 'vegSway_v1';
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
  low: { nearDist: 76, shadowDist: 0, farDist: 340, castShadow: false },
  medium: { nearDist: 136, shadowDist: 102, farDist: 495, castShadow: true },
  high: { nearDist: 168, shadowDist: 120, farDist: 565, castShadow: true },
  ultra: { nearDist: 205, shadowDist: 138, farDist: 630, castShadow: true },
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
  /**
   * @param {THREE.Scene} scene
   * @param {any} [collider]
   * @param {string} [initialSeason]
   */
  constructor(scene, collider = null, initialSeason = detectCurrentSeason()) {
    const resolvedSeason = SEASON_SPECIES_STYLE[initialSeason] ? initialSeason : detectCurrentSeason();
    this.scene = scene;
    this.collider = collider;
    this.group = new THREE.Group();
    this.group.name = 'DamingVegetationSystem';
    scene.add(this.group);

    this.uTime = { value: 0 };
    this.season = resolvedSeason;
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
    this.setSeason(resolvedSeason);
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
    // 西岸实景通航渠走廊 + 湖西桥/烟波桥两头不种树（树冠压桥、树根压渠）
    if (wx >= -928 && wx <= -808 && wz >= -22 && wz <= 18) return true;
    // 东护城河通航入湖渠 + 黑虎泉北路桥两头不种树
    if (wx >= 830 && wx <= 924 && wz >= -52 && wz <= 6) return true;
    // 西南门实测模型地台范围内不种树（避免树穿过石板广场）
    if ((wx + 866) ** 2 + (wz - 216) ** 2 < 34 * 34) return true;
    // 遐园三门与正殿、石舫前庭不种树，避免遮挡门楼与匾额
    if ((wx + 313) ** 2 + (wz - 194.5) ** 2 < 9 * 9) return true;
    if ((wx + 344.5) ** 2 + (wz - 149) ** 2 < 8 * 8) return true;
    if ((wx + 399.5) ** 2 + (wz - 204.5) ** 2 < 9 * 9) return true;
    if ((wx + 369) ** 2 + (wz - 154) ** 2 < 8 * 8) return true;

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
      willow: createWillowSwayMaterial(0xeaf4e6, 0.42, 'willow', this.uTime),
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

      // 注册真实 3D 树干圆柱碰撞体（精确浮点位置+真实树干半径，彻底防穿树）+ 单向可站立树冠踏板
      if (this.collider) {
        const ix = Math.round(x);
        const iz = Math.round(z);
        const y0 = Math.floor(y);
        const y1 = y0 + Math.max(4, Math.min(8, Math.round(targetH * 0.65)));
        this.collider.addPropColumn(ix, y0, y1, iz);
        if (typeof this.collider.addCylinder === 'function') {
          const trunkR = Math.max(0.45, Math.min(0.95, 0.44 * scaleXZ));
          this.collider.addCylinder(x, z, trunkR, y0 - 0.5, y1);
        }
        if (proto.canopyPads && typeof this.collider.addCanopyPad === 'function') {
          const cosY = Math.cos(yaw);
          const sinY = Math.sin(yaw);
          for (let ci = 0; ci < proto.canopyPads.length; ci++) {
            const cp = proto.canopyPads[ci];
            const wx = x + (cp.x * cosY + cp.z * sinY) * scaleXZ;
            const wz = z + (-cp.x * sinY + cp.z * cosY) * scaleXZ;
            const wy = y + cp.y * scaleY;
            const wr = cp.r * scaleXZ;
            this.collider.addCanopyPad(wx, wy, wz, wr);
          }
        }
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
      } else if (at.species === 'willow') {
        protoKey = hash(at.x, at.z, 7) < 0.5 ? 'willow0' : 'willow1';
        speciesKey = 'willow';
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
        // 遐园院内不做滨水柳带（院内玉带河两岸由园内乔木承担）
        if (jx >= -420 && jx <= -308 && jz >= 144 && jz <= 250) continue;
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
        const inXiayuan = jx >= -420 && jx <= -308 && jz >= 144 && jz <= 250;
        const inSpringGarden =
          (jx >= -435 && jx <= -305 && jz >= 145 && jz <= 265) || // 遐园
          (jx >= -620 && jx <= -520 && jz >= -375 && jz <= -305); // 天香园
        const inEastEco = jx >= 600 && jx <= 865 && jz >= -240 && jz <= 145;

        const prob = inXiayuan
          ? 0.24
          : ((inMinghuCedar || inNanfengGrove || inLongquanPine || inQiuliu || inEastEco)
            ? 0.64
            : (inPark ? 0.50 : 0.24));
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
        } else if (inXiayuan) {
          // 遐园：槐、银杏为主，点缀玉兰/海棠，只在边角留少量松柏，避免院内成林
          if (spRoll < 0.34) {
            addInstance('broadleaf', 'broadleaf', jx, t.height, jz, 7.8 + hRand * 2.6, yaw, 'grove', 7.4);
          } else if (spRoll < 0.60) {
            addInstance('broadleaf', 'ginkgo', jx, t.height, jz, 8.4 + hRand * 2.8, yaw, 'grove', 7.6);
          } else if (spRoll < 0.80) {
            addInstance('blossom', 'blossom', jx, t.height, jz, 5.2 + hRand * 1.8, yaw, 'grove', 6.2);
          } else {
            addInstance('blossom', 'blossom', jx, t.height, jz, 5.0 + hRand * 1.6, yaw, 'grove', 6.0);
          }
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
      woodMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      leafMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      snowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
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
        leafMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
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

  setMobileMode(isMobile) {
    const next = !!isMobile;
    if (this._isMobile === next) return;
    this._isMobile = next;
    const baseCfg = QUALITY_VEG_CONFIG[this.quality] || QUALITY_VEG_CONFIG.high;
    const cast = baseCfg.castShadow && !(this._isMobile && this.quality === 'medium');
    for (const b of this._nearBuckets) {
      b.woodMesh.castShadow = cast;
      b.leafMesh.castShadow = cast;
    }
    this._cullDirty = true;
  }

  setQuality(level) {
    if (!QUALITY_VEG_CONFIG[level] || this.quality === level) return;
    this.quality = level;
    const cast = QUALITY_VEG_CONFIG[level].castShadow && !(this._isMobile && level === 'medium');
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
    const rawQCfg = QUALITY_VEG_CONFIG[this.quality] || QUALITY_VEG_CONFIG.high;
    // 移动端适度收紧近景与远景树裁剪，并在 medium 档关闭树木投射阴影（保留建筑与古树层次），显著降低驾车/漫游阴影三角形
    const qCfg = this._isMobile
      ? {
          nearDist: this.quality === 'low' ? 68 : this.quality === 'medium' ? 110 : rawQCfg.nearDist,
          shadowDist: this.quality === 'medium' ? 0 : Math.min(rawQCfg.shadowDist, 92),
          farDist: this.quality === 'low' ? 300 : this.quality === 'medium' ? 430 : Math.min(rawQCfg.farDist, 500),
          castShadow: rawQCfg.castShadow && this.quality !== 'medium',
        }
      : rawQCfg;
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
    for (const mesh of this._meshes) {
      if (mesh?.isInstancedMesh) mesh.dispose();
    }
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
