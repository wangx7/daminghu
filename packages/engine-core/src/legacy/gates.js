// 大明湖入口大门体系（数据驱动单一真值源）
// 修改 GATES 坐标后，围墙留口(walls.js)、传送点(map_data.js)、小地图门标(hud.js)与3D模型全部自动联动，避免返工！
import * as THREE from 'three';
import { Vox } from './voxel/vox.js';
import { buildSnowCap, createSignboard } from './collider.js';
import { buildRoofTiles } from './roof_tiles.js';

const C = {
  STONE: 0xd8d2c5,
  STONE_D: 0xb5aea0,
  MARBLE: 0xedeae2,
  BRICK: 0x6e737b,
  BRICK_D: 0x545961,
  WALL_W: 0xebe6db,
  RED: 0xa82a24,
  RED_D: 0x7e1d19,
  WOOD: 0x6e472b,
  ROOF: 0x56606b,
  ROOF_GREEN: 0x267355,
  ROOF_GREEN_D: 0x1c5942,
  GLAZE_Y: 0xe8b931,
  GLAZE_YD: 0xc9961d,
  CYAN: 0x2b6b78,
  GOLD: 0xf0c24b,
  GLOW_WARM: 0xffc952,
  LANTERN: 0xff4b2b,
  FLOWER: 0xff7aa2,
  LEAF: 0x3f8f3a,
};

// 全部入口大门配置（与 truth/registry.json 同步）
export const GATES = [
  {
    id: 'southgate',
    name: '大明湖南门',
    tag: '百花洲入口',
    x: -217,
    z: 278,
    rotY: 0,
    spawnX: -217,
    spawnZ: 294,
    spawnYaw: Math.PI,
    openingRadius: 24,
    style: 'paifang_7',
    sign: '大明湖',
    backSign: '湖光山色',
    poem: '大明湖经典正南门“丹坊耀日”：五间六柱七楼黄琉璃瓦大牌坊，悬红底金字「大明湖」匾，西侧立清嘉庆于书佃《大眀湖》古碑，南通百花洲与曲水亭街。',
    status: 'built',
  },
  {
    id: 'northgate',
    name: '大明湖北门',
    tag: '明湖北路',
    x: -60,
    z: -421,
    rotY: 0,
    spawnX: -60,
    spawnZ: -428,
    spawnYaw: 0,
    openingRadius: 22,
    style: 'north_city_arch',
    sign: '大明湖',
    backSign: '北渚',
    poem: '大明湖北岸主入口，青砖灰石仿古城墙半圆券拱门，顶列雉堞城垛，门前双石狮雄踞，外接北门护城河桥，内邻明湖楼与北极阁。',
    status: 'verified',
  },
  {
    id: 'eastgate',
    name: '大明湖东门',
    tag: '鹊华路北广场',
    x: 519,
    z: -382,
    rotY: Math.PI / 2,
    spawnX: 532,
    spawnZ: -382,
    spawnYaw: -Math.PI / 2,
    openingRadius: 20,
    style: 'east_painted_gate',
    sign: '大明湖',
    backSign: '鹊华烟雨',
    poem: '大明湖东北侧主入口，朝东正对鹊华路北广场，五间六柱前后双柱列小青瓦满绘彩画大门，三级青石台阶与绿球灌木迎客，悬舒同题红底金字「大明湖」匾。',
    status: 'verified',
  },
  {
    id: 'southeastgate',
    name: '大明湖东南门',
    tag: '众泉汇流广场',
    x: 612,
    z: 145,
    rotY: 0,
    spawnX: 612,
    spawnZ: 158,
    spawnYaw: Math.PI,
    openingRadius: 18,
    style: 'se_plaza_gate',
    sign: '大明湖东南门',
    backSign: '超然致远',
    poem: '大明湖东南主入口（按察司街北口），开放式汉白玉华表石柱与景墙门庭，正中通透直望「众泉汇流」冲天大石牌坊、五孔鹊华桥与超然楼。',
    status: 'built',
  },
  {
    id: 'oldeastgate',
    name: '老东门',
    tag: '东护城河口',
    x: 863,
    z: 158,
    rotY: Math.PI / 2,
    spawnX: 878,
    spawnZ: 158,
    spawnYaw: -Math.PI / 2,
    openingRadius: 20,
    style: 'citygate',
    sign: '老东门',
    backSign: '大明湖',
    poem: '济南内城东门「齐川门」（老东门）历史遗址节点，原城门已不存，现以青石遗址铺装与低矮城基界碑铭记古城旧址。',
    status: 'built',
  },
  {
    id: 'southwestgate',
    name: '大明湖西南门',
    tag: '趵突泉北路口',
    x: -866,
    z: 216,
    rotY: -0.35,
    spawnX: -875,
    spawnZ: 240,
    spawnYaw: Math.PI - 0.35,
    openingRadius: 30,
    style: 'swgate_complex',
    sign: '大明湖',
    backSign: '湖光山色',
    poem: '大明湖西南角主入口，翠绿琉璃瓦重檐歇山二层门楼配六柱前抱厦门廊、大红宫灯与云片造型松，入园正对毛泽东《采桑子·重阳》黑金词碑。',
    status: 'built',
  },
];

// ====== 中国传统镇门汉白玉精雕石狮子（0.22m 微体素：须弥座 + 蹲坐雄躯 + 卷毛螺髻鬃 + 左雄踩绣球/右雌戏幼狮 + 翘尾）======
let _stoneLionGeos = null;
function getStoneLionGeos() {
  if (_stoneLionGeos) return _stoneLionGeos;
  const S = 0.22;
  const makeLion = (isMale) => {
    const v = new Vox();
    const BODY = C.MARBLE;
    const SHADE = C.STONE;
    const BASE = C.STONE_D;
    const EYE = 0x262930;
    const COLLAR = C.RED;
    const BELL = C.GOLD;

    // 1. 雕花须弥石座（y = 0..4，底部宽 7×9，中段束腰，上托莲台）
    v.box(-3, 0, -4, 3, 1, 4, (x, y, z) => ((x + z) & 1) ? BASE : SHADE);
    v.box(-2, 2, -3, 2, 2, 3, BASE); // 须弥束腰
    v.box(-3, 3, -4, 3, 3, 4, (x, y, z) => (Math.abs(x) === 3 || Math.abs(z) === 4) ? BODY : SHADE);

    // 2. 蹲坐后躯与健硕胸膛（面向 +Z）
    v.box(-2, 4, -3, 2, 6, 0, BODY);
    v.box(-2, 7, -2, 2, 8, 1, BODY);
    v.box(-1, 6, 1, 1, 8, 2, BODY); // 昂挺胸脯
    // 朱红项圈与鎏金铃铛
    v.box(-2, 8, 1, 2, 8, 2, COLLAR);
    v.set(0, 7, 2, BELL);

    // 3. 粗壮直立前腿与狮爪（z = 1..3）
    v.box(-2, 4, 1, -1, 7, 2, BODY);
    v.box(1, 4, 1, 2, 7, 2, BODY);
    v.box(-2, 4, 2, -1, 4, 3, SHADE);
    v.box(1, 4, 2, 2, 4, 3, SHADE);

    // 4. 传统“左雄踩绣球 / 右雌戏幼狮”特征物
    if (isMale) {
      // 雄狮前爪按绣球（汉白玉圆球 + 金丝纹）
      v.box(1, 4, 3, 2, 5, 4, BODY);
      v.set(1, 5, 4, BELL);
    } else {
      // 雌狮前爪护小幼狮（卧姿萌态小石狮）
      v.box(-2, 4, 3, -1, 4, 4, SHADE);
      v.set(-1, 5, 3, BODY).set(-1, 5, 4, EYE);
    }

    // 5. 威武狮头、圆眼阔口与环绕卷毛螺髻鬃毛（y = 9..13）
    v.box(-2, 9, -2, 2, 12, 1, SHADE); // 后脑丰厚卷鬃
    v.box(-2, 9, 0, 2, 12, 2, BODY);   // 狮面主体
    v.box(-1, 9, 3, 1, 10, 3, BODY);   // 威严阔吻
    v.set(0, 9, 3, COLLAR);            // 张口微露红舌
    v.set(0, 10, 3, SHADE);            // 狮子大鼻头
    v.set(-1, 11, 2, EYE).set(1, 11, 2, EYE); // 炯炯双目
    // 顶部螺髻卷毛与立耳
    v.box(-1, 13, -1, 1, 13, 1, SHADE);
    v.set(-2, 13, 0, BODY).set(2, 13, 0, BODY);
    // 颊边对称大卷鬃
    v.box(-3, 9, -1, -3, 11, 1, SHADE);
    v.box(3, 9, -1, 3, 11, 1, SHADE);

    // 6. 沿背优雅上卷的翘尾（z = -4..-3）
    v.box(0, 4, -4, 0, 7, -4, SHADE);
    v.set(0, 8, -3, BODY).set(0, 9, -3, SHADE);

    const geo = v.geometry(0.02);
    geo.scale(S, S, S);
    geo.computeBoundingSphere();
    return geo;
  };
  _stoneLionGeos = { male: makeLion(true), female: makeLion(false) };
  return _stoneLionGeos;
}

// 为任意大门在门前对称安放一对精雕汉白玉镇门石狮（面向外侧迎客，同时注册实体碰撞盒防穿模）
function addGuardianLions(group, gate, solidMat, collider, spreadX, frontZ, faceYaw = 0, scale = 1.0) {
  const geos = getStoneLionGeos();
  const cos = Math.cos(gate.rotY);
  const sin = Math.sin(gate.rotY);
  // 按中国传统“面向门外左雄右雌”礼制：当 faceYaw=0（朝 +Z）时，-X 为左侧（雄）、+X 为右侧（雌）；当 faceYaw=Math.PI（朝 -Z）时对调
  const facingNegZ = Math.abs(faceYaw - Math.PI) < 0.5;
  for (const s of [-1, 1]) {
    const lx = s * spreadX;
    const isMale = facingNegZ ? (s > 0) : (s < 0);
    const mesh = new THREE.Mesh(isMale ? geos.male : geos.female, solidMat);
    mesh.position.set(lx, 0, frontZ);
    mesh.rotation.y = faceYaw;
    if (scale !== 1.0) mesh.scale.setScalar(scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    if (collider) {
      const wx = gate.x + lx * cos + frontZ * sin;
      const wz = gate.z - lx * sin + frontZ * cos;
      const r = 0.85 * scale;
      collider.addBoxVolume(wx - r, 2, wz - r, wx + r, 2 + 2.9 * scale, wz + r);
    }
  }
}

// 1) 正南门黄色琉璃瓦五间六柱七楼大牌坊（1:1 实景校准：阔 15m / 顶高 ~9m 对齐实测 14.7m×8.38m，六主柱 + 六对前后红戗柱 + 抱鼓石 + 彩绘斗拱 + 黄琉璃三阶七楼 + 西侧《大眀湖》古碑 + 两侧绿瓦门房与白石小桥）
export function buildPaifang7(gate, solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), glow = new Vox();
  // 开阔柔和青石牌坊台基铺地（去黑白棋盘格）
  const PAVE_A = 0xb8b4a8;
  const PAVE_B = 0xada99d;
  v.box(-20, 0, -4, 20, 0, 5, (x, y, z) => (Math.floor(x / 2) + Math.floor(z / 2)) & 1 ? PAVE_A : PAVE_B);

  // 六根朱红主柱（1:1 跨度 15m：明间净宽 3m，左右次间各 2m，左右梢间各 1m）+ 灰石抱鼓石 + 六对前后斜撑红戗柱
  for (const cx of [-7, -5, -2, 2, 5, 7]) {
    const absX = Math.abs(cx);
    const h = absX === 2 ? 6 : (absX === 5 ? 5 : 4);
    // 灰石抱鼓石夹柱石座
    v.box(cx, 1, -1, cx, 2, 1, C.STONE_D);
    // 朱红主柱
    v.box(cx, 1, 0, cx, h, 0, C.RED);
    // 前后斜撑红色戗柱（由 z=±2 斜抵主柱中上部，还原标志性双排红戗柱）
    v.set(cx, 1, 2, C.RED).set(cx, 2, 1, C.RED).set(cx, Math.min(3, h - 1), 1, C.RED_D);
    v.set(cx, 1, -2, C.RED).set(cx, 2, -1, C.RED).set(cx, Math.min(3, h - 1), -1, C.RED_D);
  }

  // 五间多层青蓝绿彩绘额枋与翠绿斗拱（明间下方 y=1..4 保持 4m 净高畅通）
  v.box(-7, 4, 0, -5, 4, 0, (x) => (x & 1) ? C.CYAN : C.ROOF_GREEN);
  v.box(5, 4, 0, 7, 4, 0, (x) => (x & 1) ? C.CYAN : C.ROOF_GREEN);
  v.box(-7, 5, 0, 7, 5, 0, (x) => (x & 1) ? C.RED_D : C.GOLD);
  v.box(-5, 6, 0, 5, 6, 0, (x) => (x & 1) ? C.ROOF_GREEN : C.CYAN);
  v.box(-2, 7, 0, 2, 7, 0, (x) => (x & 1) ? C.ROOF_GREEN : C.CYAN);

  // 中央明间主楼黄琉璃瓦顶（顶高 y=9、脊吻 y=10，贴近实测 8.38m）
  v.box(-3, 8, -2, 3, 8, 2, C.GLAZE_Y);
  v.box(-2, 9, -1, 2, 9, 1, C.GLAZE_YD);
  v.box(-2, 9, 0, 2, 9, 0, C.GOLD);
  v.set(-2, 10, 0, C.GLAZE_YD).set(2, 10, 0, C.GLAZE_YD); // 正脊两端鸱吻
  v.set(-3, 9, -2, C.GOLD).set(3, 9, -2, C.GOLD).set(-3, 9, 2, C.GOLD).set(3, 9, 2, C.GOLD);

  // 左右次间二阶黄琉璃瓦楼 + 左右梢间三阶黄琉璃瓦楼
  for (const s of [-1, 1]) {
    // 次间二阶楼（x ∈ [-5..-2] 与 [2..5]）
    const x0 = s < 0 ? -5 : 2;
    const x1 = s < 0 ? -2 : 5;
    v.box(x0, 7, -1, x1, 7, 1, C.GLAZE_Y);
    v.box(x0 + 1, 8, 0, x1 - 1, 8, 0, C.GOLD);
    // 梢间三阶楼（x ∈ [-8..-5] 与 [5..8]）
    const ox0 = s < 0 ? -8 : 5;
    const ox1 = s < 0 ? -5 : 8;
    v.box(ox0, 6, -1, ox1, 6, 1, C.GLAZE_Y);
    v.box(ox0 + 1, 7, 0, ox1 - 1, 7, 0, C.GOLD);
  }

  // 西侧清嘉庆十六年于书佃题《大眀湖》古石碑（浅灰石碑身 + 碑座，还原“明字多一横”目+月异体字典故）
  v.box(-11, 0, 2, -9, 1, 4, C.STONE_D);
  v.box(-10, 2, 3, -10, 4, 3, C.STONE);
  v.set(-10, 5, 3, C.STONE_D);

  // G 区实景关键色：两侧对称仿明式门房（绿琉璃筒瓦歇山卷棚顶 + 红柱透窗，与黄琉璃牌坊形成强烈黄绿对比）+ 房前雕栏白石小桥
  for (const s of [-1, 1]) {
    const mx0 = s < 0 ? -19 : 13;
    const mx1 = s < 0 ? -13 : 19;
    v.box(mx0, 1, -3, mx1, 4, 1, (x, y, z) => {
      if (y === 1) return C.STONE_D;
      if (Math.abs(x) === 13 || Math.abs(x) === 19) return C.RED;
      if (z === 1 && y >= 2 && y <= 3 && ((x & 1) === 0)) return C.RED_D; // 透窗红柱
      return C.WALL_W;
    });
    // 绿琉璃筒瓦歇山卷棚顶
    v.box(mx0 - 1, 5, -4, mx1 + 1, 5, 2, C.ROOF_GREEN);
    v.box(mx0, 6, -3, mx1, 6, 1, C.ROOF_GREEN_D);
    v.box(mx0 + 1, 7, -2, mx1 - 1, 7, 0, C.ROOF_GREEN);
    // 房前雕栏白石小桥（z=3..5）
    const bx = s * 16;
    v.box(bx - 2, 0, 3, bx + 2, 0, 5, C.MARBLE);
    v.set(bx - 2, 1, 3, C.MARBLE).set(bx + 2, 1, 3, C.MARBLE);
    v.set(bx - 2, 1, 5, C.MARBLE).set(bx + 2, 1, 5, C.MARBLE);
  }
  glow.set(-4, 4, 1, C.LANTERN).set(4, 4, 1, C.LANTERN);
  glow.set(-4, 4, -1, C.LANTERN).set(4, 4, -1, C.LANTERN);

  const g = new THREE.Group();
  g.add(v.mesh(solidMat, 0.03, glow), glow.mesh(glowMat, 0.01));
  g.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => (y >= 6 && (color === C.GLAZE_Y || color === C.GLAZE_YD)) || (y >= 5 && (color === C.ROOF_GREEN || color === C.ROOF_GREEN_D)),
    () => true,
  ));
  // 实景南门牌坊为红底金字「大明湖」，外贴于明间额枋前外侧，仰视 0 遮挡
  const signSouth = createSignboard({ title: gate.sign, width: 3.8, height: 1.25, bgColor: '#8f1d18', textColor: '#f5d26b', seal: '', tilt: 0.06 });
  signSouth.position.set(0.5, 6.45, 1.28);
  const signNorth = createSignboard({ title: gate.backSign || gate.sign, width: 3.8, height: 1.25, bgColor: '#8f1d18', textColor: '#f5d26b', seal: '', tilt: 0.06 });
  signNorth.position.set(0.5, 6.45, -0.28);
  signNorth.rotation.y = Math.PI;
  const steleSign = createSignboard({ title: '大眀湖', width: 0.88, height: 2.6, vertical: true, bgColor: '#dcd7ca', borderColor: '#8f8a7d', textColor: '#145230', seal: '' });
  steleSign.position.set(-9.5, 3.6, 4.18);
  g.add(signSouth, signNorth, steleSign);

  const snow = buildSnowCap(v, 3);
  g.add(snow);
  snowMeshes.push(snow);
  g.position.set(gate.x, 2, gate.z);
  g.rotation.y = gate.rotY;
  collider.registerVox(v, gate.x, 2, gate.z, gate.rotY);
  return g;
}

// 2) 三间四柱灰瓦牌坊（东南门 / 西南门）
function buildPaifang3(gate, solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), glow = new Vox();
  for (const cx of [-8, -3, 3, 8]) {
    v.box(cx - 1, 0, -1, cx + 1, 1, 1, C.MARBLE);
    const h = Math.abs(cx) === 3 ? 11 : 8;
    v.box(cx, 2, 0, cx, h, 0, C.RED);
  }
  v.box(-8, 7, 0, 8, 8, 0, C.RED_D);
  v.box(-3, 9, 0, 3, 10, 0, C.RED_D);
  v.box(-5, 11, -2, 5, 11, 2, C.ROOF);
  v.box(-4, 12, -1, 4, 12, 1, C.ROOF);
  v.box(-3, 13, 0, 3, 13, 0, C.GOLD);
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -9 : 4;
    const x1 = s < 0 ? -4 : 9;
    v.box(x0, 9, -2, x1, 9, 2, C.ROOF);
    v.box(x0 + 1, 10, -1, x1 - 1, 10, 1, C.ROOF);
    v.box(s * 10 - 1, 0, 3, s * 10 + 1, 1, 5, C.MARBLE);
    v.set(s * 10, 2, 4, C.FLOWER);
    glow.set(s * 5, 7, 1, C.LANTERN).set(s * 5, 7, -1, C.LANTERN);
  }
  const g = new THREE.Group();
  g.add(v.mesh(solidMat, 0.03, glow), glow.mesh(glowMat, 0.01));
  const signF = createSignboard({ title: gate.sign, width: 5.4, height: 1.85, bgColor: '#162d54', seal: '' });
  signF.position.set(0.5, 9.65, 1.18);
  const signB = createSignboard({ title: gate.backSign || gate.sign, width: 5.4, height: 1.85, bgColor: '#162d54', seal: '' });
  signB.position.set(0.5, 9.65, -0.18);
  signB.rotation.y = Math.PI;
  g.add(signF, signB);

  const snow = buildSnowCap(v, 5);
  g.add(snow);
  snowMeshes.push(snow);
  g.position.set(gate.x, 2, gate.z);
  g.rotation.y = gate.rotY;
  collider.registerVox(v, gate.x, 2, gate.z, gate.rotY);
  return g;
}

// 2B) 东南门开放式汉白玉华表石柱与低矮景墙广场入口（中轴留出 12m 开阔视野，零遮挡正框后方「众泉汇流」冲天大石牌坊、鹊华桥与超然楼！）
export function buildSePlazaGate(gate, solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), glow = new Vox();
  // 青石铺装入口广场
  v.box(-14, 0, -4, 14, 0, 6, (x, y, z) => ((x + z) & 1) ? C.STONE : C.STONE_D);
  // 左右对称高雅汉白玉雕花望柱（x = ±7，中轴 13m 全通透！）+ 青砖黛瓦低景墙与花坛
  for (const s of [-1, 1]) {
    const px = s * 7;
    v.box(px - 1, 1, -1, px + 1, 1, 1, C.STONE_D);
    v.box(px, 2, 0, px, 7, 0, C.MARBLE);
    v.set(px, 8, 0, C.STONE); // 莲花望柱顶
    glow.set(px, 7, 1, C.GLOW_WARM).set(px, 7, -1, C.GLOW_WARM);

    // 外延低矮青砖白墙黛瓦景墙（x = ±8..±13，y = 1..4，既显入口仪式感又完全不挡远景）
    const x0 = s < 0 ? -13 : 8;
    const x1 = s < 0 ? -8 : 13;
    v.box(x0, 1, 0, x1, 3, 0, (x, y) => y === 1 ? C.STONE_D : C.WALL_W);
    v.box(x0, 4, -1, x1, 4, 1, C.ROOF);
    // 墙前四季花卉池
    v.box(x0 + 1, 1, 2, x1 - 1, 1, 3, C.MARBLE);
    v.box(x0 + 1, 2, 2, x1 - 1, 2, 3, (x) => (x & 1) ? C.FLOWER : C.LEAF);
  }

  const g = new THREE.Group();
  g.add(v.mesh(solidMat, 0.03, glow), glow.mesh(glowMat, 0.01));
  g.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y === 4 && color === C.ROOF,
    () => true,
  ));
  // 左侧景墙外挂浅灰石刻风格「大明湖东南门」指引匾（南向迎客）
  const signL = createSignboard({ title: gate.sign, subtitle: '众泉汇流 · 超然楼', width: 4.4, height: 1.45, bgColor: '#1f2b38', textColor: '#f5d77f', seal: '' });
  signL.position.set(-10.0, 2.7, 1.18);
  const signR = createSignboard({ title: gate.backSign || '超然致远', subtitle: '按察司街北口', width: 4.4, height: 1.45, bgColor: '#1f2b38', textColor: '#f5d77f', seal: '' });
  signR.position.set(11.0, 2.7, 1.18);
  g.add(signL, signR);

  const snow = buildSnowCap(v, 4);
  g.add(snow);
  snowMeshes.push(snow);
  g.position.set(gate.x, 2, gate.z);
  g.rotation.y = gate.rotY;
  collider.registerVox(v, gate.x, 2, gate.z, gate.rotY);
  return g;
}

// 3A) 实景大明湖北门：青砖灰石仿古城墙半圆券拱门 + 雉堞城垛女墙 + 门前双石狮（1:1 复刻北门实景照！）
export function buildNorthCityArchGate(gate, solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), glow = new Vox();
  // 实景青灰条石砌体（柔和暖灰石色层次，消除高反差黑白棋盘格）
  const brickTex = (x, y, z) => {
    const h = ((x * 3 + y * 5 + z * 2) & 7);
    if (h === 0 || h === 4) return 0xa8a499;
    if (h === 1 || h === 5) return 0x9b978c;
    if (h === 2 || h === 6) return 0x8f8c82;
    return 0x848178;
  };

  // 门前与门洞青石铺地（柔和低反差条石）
  v.box(-14, 0, -6, 14, 0, 6, (x, y, z) => (((x >> 1) + (z >> 1)) & 1) ? 0xb4b0a5 : 0xa6a297);

  // 厚重青砖城门主台（x ∈ [-11..11], z ∈ [-3..3], y ∈ [1..9]），正中留出半圆券拱大石门洞
  for (let x = -11; x <= 11; x++) {
    for (let y = 1; y <= 9; y++) {
      // 半圆石券拱洞：下半部 x ∈ [-3..3], y <= 3；上半部以 (0, 3.2) 为圆心半径 3.65 的半圆拱
      const inLowerArch = Math.abs(x) <= 3 && y <= 3;
      const archR = Math.hypot(x, y - 3.2);
      const inUpperArch = y >= 4 && archR < 3.65;
      if (inLowerArch || inUpperArch) continue;
      const isArchRim = (y >= 4 && archR >= 3.65 && archR <= 4.65) || (Math.abs(x) === 4 && y <= 4);
      for (let z = -3; z <= 3; z++) {
        const col = isArchRim && Math.abs(z) === 3 ? 0xcac6bc : brickTex(x, y, z);
        v.set(x, y, z, col);
      }
    }
  }

  // 主台顶沿浅灰条石压顶线 + 整齐带箭孔的城垛女墙（y = 10..11）
  v.box(-11, 9, -3, 11, 9, -3, 0xb8b4aa);
  v.box(-11, 9, 3, 11, 9, 3, 0xb8b4aa);
  for (let x = -11; x <= 11; x++) {
    const isCrenel = ((x + 12) % 3) !== 0; // 2 格宽城垛 + 1 格垛口
    if (isCrenel) {
      v.set(x, 10, -3, 0x9b988e).set(x, 11, -3, 0xb0aca2);
      v.set(x, 10, 3, 0x9b988e).set(x, 11, 3, 0xb0aca2);
    }
  }

  // 东西两翼低一级古城墙衔接段（x ∈ [-20..-12] 与 [12..20]，y = 1..7 + 城垛 y = 8）
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -20 : 12;
    const x1 = s < 0 ? -12 : 20;
    v.box(x0, 1, -2, x1, 7, 2, brickTex);
    for (let x = x0; x <= x1; x++) {
      if (((x + 24) % 3) !== 0) {
        v.set(x, 8, -2, 0xaba79d).set(x, 8, 2, 0xaba79d);
      }
    }
  }

  // 门洞两侧暖光壁灯（北侧门前左右安放一对精雕汉白玉镇门大石狮，面向明湖北路迎客！）
  for (const s of [-1, 1]) {
    glow.set(s * 5, 5, -4, C.GLOW_WARM).set(s * 5, 5, 4, C.GLOW_WARM);
  }

  const g = new THREE.Group();
  g.add(v.mesh(solidMat, 0.03, glow), glow.mesh(glowMat, 0.01));
  // 拱券正上方镶嵌黑底金字「大明湖」石匾（南北双面，北面向外、南面向园内）
  const signNorth = createSignboard({ title: gate.sign, width: 4.4, height: 1.45, bgColor: '#1b1d22', textColor: '#f2cf70', borderColor: '#b5aea0', seal: '' });
  signNorth.position.set(0.5, 8.2, -3.22);
  signNorth.rotation.y = Math.PI;
  const signSouth = createSignboard({ title: gate.backSign || gate.sign, width: 4.4, height: 1.45, bgColor: '#1b1d22', textColor: '#f2cf70', borderColor: '#b5aea0', seal: '' });
  signSouth.position.set(0.5, 8.2, 4.22);
  g.add(signNorth, signSouth);
  addGuardianLions(g, gate, solidMat, collider, 6.2, -5.4, Math.PI, 1.08);

  const snow = buildSnowCap(v, 7);
  g.add(snow);
  snowMeshes.push(snow);
  g.position.set(gate.x, 2, gate.z);
  g.rotation.y = gate.rotY;
  collider.registerVox(v, gate.x, 2, gate.z, gate.rotY);
  return g;
}

// 3B) 实景大明湖东门：局部 +Z 为正面（配合 rotY = +π/2 正朝正东 +X 鹊华路广场！），
//     五间六柱（前后双柱列共 12 柱）廊式满绘苏式彩画大门 + 梢间红色木格栅门 + 三级灰石台阶 + 红底金字「大明湖」匾 + 两侧白粉墙与绿球灌木
export function buildEastPaintedGate(gate, solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), glow = new Vox();
  const PLAZA_A = 0xb8b4a8;
  const PLAZA_B = 0xada99d;
  const TILE_GRAY = 0x525a63;
  const TILE_GRAY_D = 0x454d56;
  const RIDGE_GRAY = 0x9aa2ab;
  const PAINT_BLUE = 0x1e5c9e;
  const PAINT_GREEN = 0x1d8a5e;
  const PAINT_GOLD = 0xd9a838;

  // 门前开阔柔和青石板大广场（局部 +Z 为东侧前广场，-Z 为西侧入园步道，去除棋盘格）
  v.box(-20, 0, -6, 20, 0, 9, (x, y, z) => (Math.floor(x / 2) + Math.floor(z / 2)) & 1 ? PLAZA_A : PLAZA_B);
  // 门前三级灰石踏步感台基（柔和微抬，确保连续步行零卡顿）
  v.box(-12, 0, -3, 12, 0, 4, PLAZA_A);

  // 五开间六柱（前后双柱列 z=-2, +2，共 12 根朱红立柱 + 汉白玉柱础）
  // 明间 [-3..3] 净宽 5m、次间 [-7..-3]/[3..7] 敞通、梢间 [-11..-7]/[7..11] 装红色木格栅门
  const colXs = [-11, -7, -3, 3, 7, 11];
  for (const cx of colXs) {
    for (const cz of [-2, 2]) {
      v.set(cx, 1, cz, C.MARBLE);
      v.box(cx, 2, cz, cx, 6, cz, C.RED);
    }
  }
  // 梢间（[-10..-8] 与 [8..10]）红色木格栅门与矮石裙
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -10 : 8;
    const x1 = s < 0 ? -8 : 10;
    v.box(x0, 1, 0, x1, 1, 0, C.STONE);
    for (let x = x0; x <= x1; x++) {
      v.set(x, 2, 0, C.RED_D).set(x, 4, 0, C.RED_D).set(x, 5, 0, C.RED);
      if (x === s * 9) v.box(x, 2, 0, x, 5, 0, C.RED_D);
    }
    // 外梢柱侧翼透空红木花格屏风
    const fx = s * 11;
    v.box(fx, 1, -1, fx, 1, 1, C.STONE);
    v.set(fx, 2, -1, C.RED_D).set(fx, 4, -1, C.RED_D).set(fx, 2, 1, C.RED_D).set(fx, 4, 1, C.RED_D);
  }

  // 檐下满绘绚丽青蓝绿金苏式彩画额枋与斗拱（复刻实景东门最高密度满绘彩画！）
  for (let x = -11; x <= 11; x++) {
    const ax = Math.abs(x);
    const bandColor = ax % 4 === 0 ? PAINT_GOLD : (ax % 2 === 0 ? PAINT_BLUE : PAINT_GREEN);
    v.set(x, 6, -2, bandColor).set(x, 6, 2, bandColor);
  }
  for (const cx of colXs) {
    v.box(cx, 6, -1, cx, 6, 1, PAINT_GREEN);
  }
  v.box(-12, 7, -3, 12, 7, 3, (x, y, z) => {
    if (Math.abs(z) === 3) {
      const m = Math.abs(x) % 3;
      return m === 0 ? PAINT_BLUE : (m === 1 ? PAINT_GREEN : PAINT_GOLD);
    }
    if (Math.abs(z) === 2) return C.RED;
    return C.RED_D;
  });

  // 典雅青灰小青瓦单檐硬山顶 + 灰砖正脊 + 两端青砖鸱吻（去黑白棋盘格）
  v.box(-13, 8, -4, 13, 8, 4, (x) => (x & 1) ? TILE_GRAY : TILE_GRAY_D);
  v.box(-12, 9, -3, 12, 9, 3, (x) => (x & 1) ? TILE_GRAY_D : TILE_GRAY);
  v.box(-11, 10, -2, 11, 10, 2, TILE_GRAY);
  v.box(-11, 11, -1, 11, 11, 1, TILE_GRAY_D);
  v.box(-11, 11, 0, 11, 11, 0, RIDGE_GRAY); // 灰砖正脊
  v.set(-10, 12, 0, RIDGE_GRAY).set(10, 12, 0, RIDGE_GRAY); // 正脊两端青砖鸱吻

  // 两侧低矮白粉墙 + 灰瓦墙帽 + 门前修剪圆润翠绿大球形灌木
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -19 : 12;
    const x1 = s < 0 ? -12 : 19;
    v.box(x0, 1, -1, x1, 4, 1, (x, y) => y === 1 ? C.STONE_D : C.WALL_W);
    v.box(x0, 5, -2, x1, 5, 2, TILE_GRAY);
    const bx = s * 13;
    v.box(bx - 1, 1, 2, bx + 1, 2, 4, C.LEAF);
    v.set(bx, 3, 3, C.LEAF).set(bx, 3, 2, C.LEAF);
    // 廊下朱红宫灯
    glow.set(s * 5, 6, -3, C.LANTERN).set(s * 5, 6, 3, C.LANTERN);
  }

  const g = new THREE.Group();
  g.add(v.mesh(solidMat, 0.03, glow), glow.mesh(glowMat, 0.01));
  g.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 5 && (color === TILE_GRAY || color === TILE_GRAY_D),
    () => true,
  ));
  // 实景东门：红底金字「大明湖」匾（舒同题，局部 +Z 正面朝东迎客）
  const signFront = createSignboard({ title: gate.sign, width: 5.2, height: 1.65, bgColor: '#991b17', textColor: '#f8d76e', seal: '' });
  signFront.position.set(0.5, 6.85, 3.22);
  const signBack = createSignboard({ title: gate.backSign || gate.sign, width: 5.0, height: 1.6, bgColor: '#991b17', textColor: '#f8d76e', seal: '' });
  signBack.position.set(0.5, 6.85, -3.22);
  signBack.rotation.y = Math.PI;
  g.add(signFront, signBack);

  const snow = buildSnowCap(v, 5);
  g.add(snow);
  snowMeshes.push(snow);
  g.position.set(gate.x, 2, gate.z);
  g.rotation.y = gate.rotY;
  collider.registerVox(v, gate.x, 2, gate.z, gate.rotY);
  return g;
}

// 3C) 三开间 / 五开间通用古风大门楼（备用样式）
function buildGateHouse(gate, solidMat, glowMat, collider, snowMeshes, wide = false) {
  const v = new Vox(), glow = new Vox();
  const half = wide ? 13 : 10;
  const openW = wide ? 5 : 4;
  // 两侧青砖白墙门房
  v.box(-half, 0, -3, -openW - 1, 6, 3, (x, y, z) => (y <= 1 || Math.abs(z) === 3 && (x === -half || x === -openW - 1)) ? C.BRICK : C.WALL_W);
  v.box(openW + 1, 0, -3, half, 6, 3, (x, y, z) => (y <= 1 || Math.abs(z) === 3 && (x === half || x === openW + 1)) ? C.BRICK : C.WALL_W);
  // 门洞朱红立柱
  for (const px of [-openW, openW]) v.box(px, 0, -3, px, 7, 3, C.RED);
  // 重檐歇山灰瓦大顶
  v.box(-half - 2, 7, -5, half + 2, 7, 5, C.ROOF);
  v.box(-half, 8, -4, half, 8, 4, C.ROOF);
  v.box(-half + 3, 9, -2, half - 3, 9, 2, C.ROOF);
  v.box(-half + 5, 10, 0, half - 5, 10, 0, C.GOLD);
  if (wide) {
    // 五开间东门加中楼歇山挑高
    v.box(-openW - 1, 10, -2, openW + 1, 11, 2, C.RED_D);
    v.box(-openW - 2, 12, -3, openW + 2, 12, 3, C.ROOF);
    v.box(-openW, 13, -1, openW, 13, 1, C.ROOF);
    v.box(-openW + 1, 14, 0, openW - 1, 14, 0, C.GOLD);
  }
  // 门前石狮/石灯柱与花坛
  for (const s of [-1, 1]) {
    v.box(s * (openW + 3), 0, -6, s * (openW + 3), 3, -6, C.STONE);
    glow.set(s * (openW + 3), 4, -6, C.GLOW_WARM);
    v.box(s * (openW + 5) - 1, 0, 5, s * (openW + 5) + 1, 1, 7, C.MARBLE);
    v.set(s * (openW + 5), 2, 6, C.LEAF);
    glow.set(s * openW, 6, 4, C.LANTERN).set(s * openW, 6, -4, C.LANTERN);
  }

  const g = new THREE.Group();
  g.add(v.mesh(solidMat, 0.03, glow), glow.mesh(glowMat, 0.01));
  const signY = wide ? 10.6 : 5.75;
  const signFrontZ = wide ? 3.18 : 4.18;
  const signBackZ = wide ? -2.18 : -3.18;
  const signF = createSignboard({ title: gate.sign, width: 7.0, height: 2.3, bgColor: '#162d54' });
  signF.position.set(0.5, signY, signFrontZ);
  const signB = createSignboard({ title: gate.backSign || gate.sign, width: 7.0, height: 2.3, bgColor: '#162d54' });
  signB.position.set(0.5, signY, signBackZ);
  signB.rotation.y = Math.PI;
  g.add(signF, signB);

  const snow = buildSnowCap(v, 5);
  g.add(snow);
  snowMeshes.push(snow);
  g.position.set(gate.x, 2, gate.z);
  g.rotation.y = gate.rotY;
  collider.registerVox(v, gate.x, 2, gate.z, gate.rotY);
  return g;
}

// 4) 齐川门（老东门）历史遗址节点（F 区实景档案 1.3：原城门已不存，不建虚假城门楼，以青石铺装路口 + 两侧低矮青砖城墙残基纪念碑墩标识）
export function buildCityGate(gate, solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), glow = new Vox();
  const PAVE_A = 0xb8b4a8;
  const PAVE_B = 0xada99d;
  // 路口柔和青石板铺装（中轴完全敞通）
  v.box(-14, 0, -6, 14, 0, 8, (x, y, z) => (Math.floor(x / 2) + Math.floor(z / 2)) & 1 ? PAVE_A : PAVE_B);
  // 南北两侧低矮青砖古城墙残基纪念石墩 + 遗址界碑（不建城门楼）
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -11 : 6;
    const x1 = s < 0 ? -6 : 11;
    v.box(x0, 1, -2, x1, 2, 2, C.STONE_D);
    v.box(x0 + 1, 3, -1, x1 - 1, 4, 1, C.BRICK);
    v.set(s * 8, 5, 0, C.STONE);
    glow.set(s * 6, 3, 2, C.GLOW_WARM).set(s * 6, 3, -2, C.GLOW_WARM);
  }

  const g = new THREE.Group();
  g.add(v.mesh(solidMat, 0.03, glow), glow.mesh(glowMat, 0.01));
  const signF = createSignboard({ title: '老东门遗址', subtitle: '齐川门旧址', width: 4.8, height: 1.65, bgColor: '#3a342e', textColor: '#ebe4d5', seal: '' });
  signF.position.set(-8.0, 3.6, 2.22);
  const signB = createSignboard({ title: '老东门遗址', subtitle: '齐川门旧址', width: 4.8, height: 1.65, bgColor: '#3a342e', textColor: '#ebe4d5', seal: '' });
  signB.position.set(8.0, 3.6, -2.22);
  signB.rotation.y = Math.PI;
  g.add(signF, signB);

  const snow = buildSnowCap(v, 3);
  g.add(snow);
  snowMeshes.push(snow);
  g.position.set(gate.x, 2, gate.z);
  g.rotation.y = gate.rotY;
  collider.registerVox(v, gate.x, 2, gate.z, gate.rotY);
  return g;
}

// 5) 粉墙黛瓦园林门（西门）
export function buildGardenGate(gate, solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), glow = new Vox();
  // 门前青石砖铺装广场
  v.box(-11, 0, -5, 11, 0, 6, (x, y, z) => ((x + z) & 1) ? C.STONE : C.STONE_D);
  v.box(-9, 1, -1, -4, 5, 1, (x, y) => y === 1 ? C.STONE_D : C.WALL_W);
  v.box(4, 1, -1, 9, 5, 1, (x, y) => y === 1 ? C.STONE_D : C.WALL_W);
  v.box(-9, 6, -2, -4, 6, 2, C.ROOF);
  v.box(4, 6, -2, 9, 6, 2, C.ROOF);
  // 中央门楼
  v.box(-4, 1, -2, -4, 7, 2, C.RED);
  v.box(4, 1, -2, 4, 7, 2, C.RED);
  v.box(-4, 6, -2, 4, 7, 2, C.RED_D);
  v.box(-6, 8, -3, 6, 8, 3, C.ROOF);
  v.box(-5, 9, -2, 5, 9, 2, C.ROOF);
  v.box(-3, 10, 0, 3, 10, 0, C.GOLD);
  glow.set(-4, 5, 3, C.LANTERN).set(4, 5, 3, C.LANTERN);
  glow.set(-4, 5, -3, C.LANTERN).set(4, 5, -3, C.LANTERN);

  const g = new THREE.Group();
  g.add(v.mesh(solidMat, 0.03, glow), glow.mesh(glowMat, 0.01));
  g.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 6 && color === C.ROOF,
    () => true,
  ));
  const signF = createSignboard({ title: gate.sign, width: 5.2, height: 1.75, bgColor: '#8f1d18', textColor: '#f5d26b', seal: '' });
  signF.position.set(0.5, 6.75, 3.18);
  const signB = createSignboard({ title: gate.backSign || gate.sign, width: 5.2, height: 1.75, bgColor: '#8f1d18', textColor: '#f5d26b', seal: '' });
  signB.position.set(0.5, 6.75, -2.18);
  signB.rotation.y = Math.PI;
  g.add(signF, signB);

  const snow = buildSnowCap(v, 5);
  g.add(snow);
  snowMeshes.push(snow);
  g.position.set(gate.x, 2, gate.z);
  g.rotation.y = gate.rotY;
  collider.registerVox(v, gate.x, 2, gate.z, gate.rotY);
  return g;
}

// 6) 西南门实景翠绿琉璃瓦重檐歇山门楼群（1:1 精修西南门实景照：二层绿瓦主楼+红木长窗+红底金匾+一楼独立前出绿瓦门廊+左右云片造型松！）
export function buildSwGateComplex(gate, solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), glow = new Vox();
  // 门前宽阔转角石砖广场铺装与内庭铺装（条石错缝，替换 1m 黑白棋盘格）
  const PAVE = 0xd3cdc0, PAVE_L = 0xc7c0b2, PAVE_J = 0xb2aa9b, PAVE_EDGE = 0xa39b8d;
  v.box(-22, 0, -10, 22, 0, 22, (x, y, z) => {
    if (x <= -20 || x >= 20 || z <= -8 || z >= 20) return PAVE_EDGE; // 外圈压边石
    if (((z + 10) % 3) === 0) return PAVE_J;                        // 每 3m 一道石缝
    return (((x + 22) >> 1) & 1) ? PAVE : PAVE_L;                   // 2m 条石微差
  });
  // 中央主门楼：一楼宽阔朱红通廊（x ∈ [-8, 8] 留空畅通）
  for (const px of [-9, -5, 5, 9]) {
    v.box(px, 1, -3, px, 6, -3, C.RED);
    v.box(px, 1, 3, px, 6, 3, C.RED);
  }
  // 一楼前出独立翠绿琉璃瓦歇山抱厦门廊（z = 4..8，实景六根朱红柱五开间 + 灰石抱鼓石 + 青蓝彩绘额枋 + 左右双大红圆灯笼 + 宽阔青石台阶！）
  for (const px of [-8, -5, -2, 2, 5, 8]) {
    v.box(px, 1, 6, px, 1, 8, C.STONE); // 柱脚浅灰石抱鼓石座
    v.box(px, 2, 7, px, 5, 7, C.RED);
  }
  v.box(-8, 5, 7, 8, 5, 7, (x) => (x & 1) ? C.CYAN : C.ROOF_GREEN);
  v.box(-9, 6, 4, 9, 6, 8, C.ROOF_GREEN);
  v.box(-8, 7, 5, 8, 7, 7, C.ROOF_GREEN_D);
  v.box(-7, 8, 6, 7, 8, 6, C.ROOF_GREEN);
  // 门廊前五步宽阔青石台阶
  v.box(-8, 1, 8, 8, 1, 9, C.STONE);
  // 实景西南门左右次间檐下悬挂两只饱满大红圆宫灯 + 金穗！
  for (const s of [-1, 1]) {
    const lx = s * 4;
    glow.box(lx - 1, 4, 7, lx, 4, 7, C.LANTERN);
    v.set(lx, 3, 7, C.GOLD); // 灯笼底金穗
  }

  // 主楼一楼挑檐（翠绿琉璃瓦）
  v.box(-11, 7, -5, 11, 7, 4, C.ROOF_GREEN);
  v.box(-10, 8, -4, 10, 8, 3, C.ROOF_GREEN_D);

  // 二楼红柱+满排红木格栅长窗主体（复刻实景二楼落地朱红木格窗！）
  v.box(-9, 8, -3, 9, 12, 3, (x, y, z) => {
    if (Math.abs(x) === 9) return C.RED;
    if (Math.abs(z) === 3) {
      if (y === 12) return (x & 1) ? C.CYAN : C.ROOF_GREEN; // 檐下青蓝绿彩绘额枋
      return ((x + y) & 1) ? C.RED_D : C.WOOD;              // 朱红木格栅窗
    }
    return C.WALL_W;
  });
  // 二楼翠绿琉璃瓦卷棚歇山大顶（屋脊圆润双坡收顶，还原实景 2000 年重建形制）
  v.box(-12, 13, -5, 12, 13, 5, C.ROOF_GREEN);
  v.box(-10, 14, -4, 10, 14, 4, C.ROOF_GREEN_D);
  v.box(-8, 15, -2, 8, 15, 2, C.ROOF_GREEN);
  v.box(-7, 16, -1, 7, 16, 1, C.ROOF_GREEN_D);
  v.set(-12, 14, -5, C.ROOF_GREEN).set(12, 14, -5, C.ROOF_GREEN).set(-12, 14, 5, C.ROOF_GREEN).set(12, 14, 5, C.ROOF_GREEN);

  // 左右两翼对称翠绿瓦配殿（西翼：原售票处/游船票务窗口；东翼：游客服务中心/咨询窗口）+ 门前精致「云片造型罗汉松」花坛（收窄宽度不遮两翼门匾）！
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -18 : 10;
    const x1 = s < 0 ? -10 : 18;
    const isWinX = (x) => (s < 0 ? (x === -16 || x === -15 || x === -13 || x === -12) : (x === 12 || x === 13 || x === 15 || x === 16));
    v.box(x0, 1, -5, x1, 5, 4, (x, y, z) => {
      if (z === 4 && (y === 2 || y === 3) && isWinX(x)) return 0x243647; // 售票/咨询暗青玻璃窗
      if (x === x0 || x === x1 || Math.abs(z) === 5 || z === 4) return C.RED;
      return C.WALL_W;
    });
    // 窗口外挑浅灰石窗台 + 窗内暖光
    for (const wx of (s < 0 ? [-16, -15, -13, -12] : [12, 13, 15, 16])) {
      v.set(wx, 1, 5, C.STONE);
      glow.set(wx, 3, 3, 0xffd584);
    }
    v.box(x0 - 1, 6, -6, x1 + 1, 6, 5, C.ROOF_GREEN);
    v.box(x0, 7, -4, x1, 7, 3, C.ROOF_GREEN_D);
    // 门前花坛 + 紧凑云片造型罗汉松（贴门廊外侧 px=±10，正面不遮挡左右翼「售票处 / 游客服务中心」）
    const px = s * 10;
    v.box(px - 2, 0, 7, px + 2, 1, 11, C.STONE);
    v.box(px - 1, 1, 8, px + 1, 1, 10, 0x5c4a35);
    for (let i = 0; i <= 4; i++) v.set(px, 2 + i, 9, C.WOOD);   // 主干
    v.box(px - 2, 4, 8, px + 1, 4, 10, C.LEAF);                 // 下层云片
    v.box(px - 1, 6, 8, px + 2, 6, 10, 0x347c31);               // 中层云片
    v.box(px - 1, 7, 9, px + 1, 8, 10, C.LEAF);                 // 上层云片
    glow.set(s * 5, 5, 8, C.LANTERN).set(s * 5, 6, -4, C.LANTERN);
  }

  // 西南门外广场左侧「国家AAAAA级旅游景区」天然质感景石碑（置于开阔外广场 z=18..20，留出中轴通道且不挡背后售票处）
  v.box(-11, 1, 18, -6, 1, 20, C.STONE_D);                      // 浅灰花岗岩底座
  v.box(-10, 2, 19, -7, 4, 19, (x, y) => ((x + y) & 1) ? 0x8e877a : 0x7a7368); // 泰山石/青灰景石主石身
  v.set(-11, 2, 19, 0x7a7368).set(-11, 3, 19, 0x8e877a);        // 左侧自然石肩
  v.set(-6, 2, 19, 0x8e877a).set(-6, 3, 19, 0x7a7368);          // 右侧自然石肩
  v.box(-9, 5, 19, -8, 5, 19, 0x9b9487);                        // 自然石峰顶
  // 东侧广场边缘「大明湖全景导览」仿古绿瓦导览牌（移至外广场右缘 z=16..17，不遮东翼游客服务中心）
  v.box(16, 1, 16, 18, 1, 17, C.STONE_D);
  v.box(16, 2, 16, 18, 4, 16, 0x35434f);
  v.box(16, 5, 16, 18, 5, 17, C.ROOF_GREEN);

  const g = new THREE.Group();
  g.add(v.mesh(solidMat, 0.03, glow), glow.mesh(glowMat, 0.01));
  g.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 6 && (color === C.ROOF_GREEN || color === C.ROOF_GREEN_D),
    () => true,
  ));
  // 实景西南门为红底金字「大明湖」匾，高悬于二楼重檐正中（外贴 z=4.22 避免与 z=3 主墙重叠）
  const signF = createSignboard({ title: gate.sign, width: 6.2, height: 1.95, bgColor: '#8f1d18', textColor: '#f5d26b', seal: '', tilt: 0.06 });
  signF.position.set(0.5, 11.4, 4.22);
  const signB = createSignboard({ title: gate.backSign || gate.sign, width: 6.2, height: 1.95, bgColor: '#8f1d18', textColor: '#f5d26b', seal: '', tilt: 0.06 });
  signB.position.set(0.5, 11.4, -3.22);
  signB.rotation.y = Math.PI;
  // 中开间门柱悬挂实景名联「四面荷花三面柳 / 一城山色半城湖」
  const coupletR = createSignboard({ title: '四面荷花三面柳', width: 0.56, height: 3.1, vertical: true, bgColor: '#161b18', borderColor: '#267355', textColor: '#86e2b3', seal: '' });
  coupletR.position.set(2.5, 4.1, 8.22);
  const coupletL = createSignboard({ title: '一城山色半城湖', width: 0.56, height: 3.1, vertical: true, bgColor: '#161b18', borderColor: '#267355', textColor: '#86e2b3', seal: '' });
  coupletL.position.set(-1.5, 4.1, 8.22);
  // 二层西面内侧「迎旭」匾（实景四匾之一）
  const signWest = createSignboard({ title: '迎旭', width: 2.8, height: 1.15, bgColor: '#8f1d18', borderColor: '#d4af37', textColor: '#f5d26b', seal: '' });
  signWest.position.set(-9.25, 11.0, 0.5);
  signWest.rotation.y = -Math.PI / 2;
  // 西翼售票处匾（现大明湖主景区免费开放，保留原建筑售票窗口用于游船/联票）与东翼游客服务中心匾
  const ticketSign = createSignboard({ title: '售票处', subtitle: '游船票务 · 主景区免费开放', width: 4.4, height: 1.1, bgColor: '#23303d', borderColor: '#c8a656', textColor: '#f4d982', seal: '' });
  ticketSign.position.set(-13.5, 5.15, 5.22);
  const serviceSign = createSignboard({ title: '游客服务中心', subtitle: '导览咨询 · 志愿服务', width: 4.4, height: 1.1, bgColor: '#23303d', borderColor: '#c8a656', textColor: '#f4d982', seal: '' });
  serviceSign.position.set(14.5, 5.15, 5.22);
  // 外广场左侧「国家AAAAA级旅游景区 · 天下第一泉风景区」景石标牌与东侧外广场全景导览牌
  const sign5A = createSignboard({ title: '国家AAAAA级旅游景区', subtitle: '天下第一泉风景区 · 大明湖', width: 3.4, height: 2.1, bgColor: '#7d1814', borderColor: '#e2bd59', textColor: '#ffe182', seal: '' });
  sign5A.position.set(-8.0, 3.35, 20.15);
  const guideSign = createSignboard({ title: '大明湖全景导览', subtitle: '西南门 · 免费开放景区', width: 2.9, height: 2.4, bgColor: '#1d3b4a', borderColor: '#c9a959', textColor: '#e8f1f5', seal: '' });
  guideSign.position.set(17.5, 3.35, 17.22);
  g.add(signF, signB, coupletR, coupletL, signWest, ticketSign, serviceSign, sign5A, guideSign);

  const snow = buildSnowCap(v, 6);
  g.add(snow);
  snowMeshes.push(snow);
  g.position.set(gate.x, 2, gate.z);
  g.rotation.y = gate.rotY;
  collider.registerVox(v, gate.x, 2, gate.z, gate.rotY);
  return g;
}

export function buildGates(solidMat, collider, snowMeshes, replacedIds = null, addSurveyFallback = null) {
  const group = new THREE.Group();
  const glowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: new THREE.Color(0xffb433),
    emissiveIntensity: 0.4,
  });

  for (const gate of GATES) {
    if (replacedIds && (replacedIds.has(gate.id) || replacedIds.has(gate.name))) continue;
    const build = (snow) => {
      if (gate.style === 'paifang_7') return buildPaifang7(gate, solidMat, glowMat, collider, snow);
      if (gate.style === 'swgate_complex') return buildSwGateComplex(gate, solidMat, glowMat, collider, snow);
      if (gate.style === 'north_city_arch') return buildNorthCityArchGate(gate, solidMat, glowMat, collider, snow);
      if (gate.style === 'east_painted_gate') return buildEastPaintedGate(gate, solidMat, glowMat, collider, snow);
      if (gate.style === 'se_plaza_gate') return buildSePlazaGate(gate, solidMat, glowMat, collider, snow);
      if (gate.style === 'paifang_3') return buildPaifang3(gate, solidMat, glowMat, collider, snow);
      if (gate.style === 'gatehouse_5') return buildGateHouse(gate, solidMat, glowMat, collider, snow, true);
      if (gate.style === 'citygate') return buildCityGate(gate, solidMat, glowMat, collider, snow);
      if (gate.style === 'garden_gate') return buildGardenGate(gate, solidMat, glowMat, collider, snow);
      return buildGateHouse(gate, solidMat, glowMat, collider, snow, false);
    };
    if (addSurveyFallback) addSurveyFallback(group, gate.id, build, [solidMat, glowMat]);
    else group.add(build(snowMeshes));
  }
  return { group, glowMat };
}
