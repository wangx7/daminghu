// 济南大明湖 4.0 —— 基于 OpenStreetMap 真实矢量地图数据（1 方块 = 1 米，平面布局 1:1）
// 原点 (0, 0) = 历下亭真实 GPS (36.67419°N, 117.02029°E)，+X 为正东，+Z 为正南
import { OSM_DATA } from './osm_data.js';
import { GATES } from './gates.js';

export const WORLD = {
  MIN_X: OSM_DATA.minX,
  MAX_X: OSM_DATA.maxX,
  MIN_Z: OSM_DATA.minZ,
  MAX_Z: OSM_DATA.maxZ,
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

// 启动时 3ms 解码 RLE 压缩的 1 米精度真实 OSM 地形表（实现 O(1) 极速地形查询！）
const W = OSM_DATA.w;
const H = OSM_DATA.h;
const GRID = new Uint8Array(W * H);
{
  const rle = OSM_DATA.rle;
  let idx = 0;
  for (let i = 0; i < rle.length; i += 2) {
    const val = rle[i];
    const cnt = rle[i + 1];
    GRID.fill(val, idx, idx + cnt);
    idx += cnt;
  }
}

// 补通因 1m 多边形栅格化被吞掉的真实细支流水道（双桥溪、北门护城河、北极阁西池连通口、南门外百花洲曲水渠、西岸龙泉溪）
const EXTRA_CANALS = [
  { pts: [[-408, -271], [-406.6, -284.6], [-400, -302], [-390.1, -318.5], [-388, -324]], hw: 2.6 }, // 双桥引水溪
  { pts: [[-108, -435.7], [-60.5, -435.7], [-12, -435.7]], hw: 3.6 },                              // 北门外北护城河
  { pts: [[130.1, -340.5], [130.1, -334.5]], hw: 2.0 },                                            // 北极阁西侧荷池桥下贯通口
  { pts: [[-122, 327.8], [-78.3, 327.8], [-43, 329.5]], hw: 2.2 },                                 // 南门外百花洲引水古渠
  { pts: [[-844, 101], [-842, 38], [-842, 26]], hw: 2.0 },                                         // 西岸龙泉池引水春溪
];

const EXTRA_CANAL_POLYS = [];
{
  const carveSegment = (x1, z1, x2, z2, hw) => {
    const minX = Math.max(0, Math.floor(Math.min(x1, x2) - hw - 1) - OSM_DATA.minX);
    const maxX = Math.min(W - 1, Math.ceil(Math.max(x1, x2) + hw + 1) - OSM_DATA.minX);
    const minZ = Math.max(0, Math.floor(Math.min(z1, z2) - hw - 1) - OSM_DATA.minZ);
    const maxZ = Math.min(H - 1, Math.ceil(Math.max(z1, z2) + hw + 1) - OSM_DATA.minZ);
    const dx = x2 - x1, dz = z2 - z1;
    const len2 = dx * dx + dz * dz + 1e-9;
    for (let gz = minZ; gz <= maxZ; gz++) {
      const wz = gz + OSM_DATA.minZ + 0.5;
      const row = gz * W;
      for (let gx = minX; gx <= maxX; gx++) {
        const wx = gx + OSM_DATA.minX + 0.5;
        const t = Math.max(0, Math.min(1, ((wx - x1) * dx + (wz - z1) * dz) / len2));
        const d = Math.hypot(wx - (x1 + t * dx), wz - (z1 + t * dz));
        if (d <= hw) {
          GRID[row + gx] = TERRAIN.WATER;
        } else if (d <= hw + 1.0 && GRID[row + gx] === TERRAIN.GRASS) {
          GRID[row + gx] = TERRAIN.STONE_BANK;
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
      carveSegment(x1, z1, x2, z2, c.hw);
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
    const gz = wz - OSM_DATA.minZ;
    if (gz < 0 || gz >= H) continue;
    const row = gz * W;
    for (let wx = -526; wx <= -512; wx++) {
      const gx = wx - OSM_DATA.minX;
      if (gx >= 0 && gx < W) GRID[row + gx] = TERRAIN.WATER;
    }
  }
}

// 供小地图直接渲染的真实水体（含补通支流）、14 座岛屿、真实建筑基底与全部园内主干道
export const WATER_POLYS = [...OSM_DATA.waterPolys, ...EXTRA_CANAL_POLYS];
export const ISLAND_POLYS = OSM_DATA.islandPolys;
export const ROAD_LINES = OSM_DATA.roadLines;
export const BUILDING_POLYS = OSM_DATA.buildingPolys || [];
// 剔除遐园旱地重影廊桥段，并认领七桥风月中的「水西桥」与西岸跨渠「湖西桥」（补齐当代全部七桥名录！）
export const BRIDGES = [
  ...OSM_DATA.bridges
    .filter((b) => b.style !== 'corridor')
    .map((b) => {
      if (b.name === '园内拱桥' && Math.abs(b.x1 - 372) < 3 && Math.abs(b.z1 - 48) < 3) {
        return { ...b, name: '水西桥' };
      }
      // 竹港清风水道上的鹊华路平板桥贴水而建会封死游船，抬高桥面形成桥洞供小木船通行
      if (b.name === '鹊华路' && Math.abs(b.x1 - 554.7) < 1 && Math.abs(b.z1 + 292.1) < 1) {
        return { ...b, arch: 3.0 };
      }
      return b;
    }),
  {
    name: '湖西桥',
    style: 'arch',
    x1: -848,
    z1: 38,
    x2: -836,
    z2: 38,
    width: 4.8,
    arch: 1.6,
  },
];

// 小东湖东湾三联芳洲原木栈桥单一真值源（供 landmarks_full.js 与 minimapRenderer.ts 共用）
export const XIAODONGHU_BOARDWALKS = [
  [811, -80, 796, -80],
  [773, -80, 766, -80],
  [762, -48, 770, -41],
];

// 真实大明湖环湖观光车闭环主干道（基于 OSM 真实道路栅格校准：0 无桥跨水、0 擦碰桥栏与古建，中线精准过桥！）
export const RING_ROAD = [
  [569, -69], [585, -85], [583, -145], [579, -167], [561, -213], [559, -263],
  [555.8, -263.3], [554.7, -292.1], [557, -319], [547, -329], [547, -337], [531, -353], [401, -351],
  [396, -356], [391, -356], [377, -356], [372, -359], [307, -359], [283, -339], [263, -335],
  [255, -363], [189, -363], [189, -325], [127, -325], [109, -321], [83, -345],
  [59, -345], [39, -325], [7, -323], [-23, -337], [-31, -345], [-31, -363],
  [-41, -383], [-59, -391], [-79, -391], [-87, -407], [-133, -407], [-189, -399], [-215, -389],
  [-247, -389], [-257, -379], [-293, -361], [-325, -353], [-353, -323], [-365, -317],
  [-384.4, -317], [-395.9, -320.1], [-419, -327], [-485, -337], [-581, -337], [-585, -329], [-585, -285],
  [-601, -273], [-655, -267], [-679, -255], [-729, -245], [-777, -145], [-813, -53],
  [-815, -11], [-821, -3], [-821, 61], [-825, 91], [-823, 233], [-819, 237],
  [-729, 237], [-689, 213], [-679, 219], [-663, 219], [-653, 227], [-637, 227],
  [-629, 233], [-617, 233], [-603, 247], [-603, 255], [-609, 261], [-609, 273],
  [-507, 279], [-491, 267], [-491, 261], [-485.3, 247.4], [-479.2, 211.4], [-479, 179],
  [-499, 159], [-505, 159], [-513, 151], [-513, 143], [-503, 139], [-465, 139],
  [-459, 143], [-309, 141], [-308, 152], [-306, 178], [-297, 235], [-287, 239], [-233, 243],
  [-219, 251], [-195, 249], [-179, 243], [-113, 187], [-75, 177], [-69, 183],
  [-69, 219], [-75, 229], [-75, 253], [-69, 259], [-67, 269], [-19, 269],
  [1, 259], [29, 259], [33, 255], [65, 253], [117, 253], [155, 243],
  [169, 243], [219, 219], [303, 213], [341, 205], [397, 177], [445, 167],
  [459, 165], [609, 135], [615, 129], [615, 107], [623, 97], [623, 89],
  [613, 77], [610.6, 63.8], [605, 23.4], [605, 3], [599, -5], [599, -17],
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
  { x: -450, z: -180, r: 68 },  // 铁公祠小沧浪大片荷塘
  { x: -320, z: 120, r: 62 },   // 南门与翠柳屏荷塘
  { x: -160, z: -210, r: 68 },  // 北岸荷花荡
  { x: 140, z: -200, r: 60 },   // 北极阁南荷塘
  { x: 120, z: 100, r: 58 },    // 司家码头与秋柳园荷塘
  { x: 370, z: -90, r: 56 },    // 超然楼西侧大片荷塘
  { x: 650, z: -110, r: 64 },   // 小东湖荷花荡（超然楼东侧！）
];

// 游船码头（真实 OSM GPS 位置）
export const DOCKS = [
  { id: 'chaoran_dock', name: '超然楼码头', x: 626, z: -100, boatX: 642, boatZ: -100 },
  { id: 'sijia_dock', name: '司家码头', x: 2, z: 142, boatX: 2, boatZ: 126 },
  { id: 'lixia_dock', name: '历下亭码头', x: -38, z: 14, boatX: -54, boatZ: 14 },
  { id: 'south_dock', name: '南门码头', x: -218, z: 168, boatX: -218, boatZ: 152 },
  { id: 'north_dock', name: '北极阁码头', x: 180, z: -292, boatX: 180, boatZ: -274 },
  { id: 'tiegong_dock', name: '铁公祠码头', x: -540, z: -262, boatX: -540, boatZ: -246 },
  { id: 'jiaxuan_dock', name: '稼轩祠码头', x: -478, z: 76, boatX: -478, boatZ: 60 },
  { id: 'huxi_dock', name: '湖西码头', x: -790, z: -48, boatX: -772, boatZ: -48 },
  { id: 'playground_dock', name: '游乐园码头', x: -738, z: -205, boatX: -724, boatZ: -205 },
  { id: 'east_dock', name: '小东湖游船码头', x: 706, z: 25, boatX: 692, boatZ: 18 },
];

// 21 处大明湖核心地标（基于 OpenStreetMap 真实 GPS 投影坐标）
export const LANDMARKS = [
  {
    id: 'chaoran', name: '超然楼', tag: '江北第一楼',
    x: 503, z: -70, spawnX: 558, spawnZ: -70, spawnYaw: -Math.PI / 2,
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
    poem: '东北岸南丰祠与藕神祠间的古钟亭，内悬金代明昌年间所铸古铁钟，为明湖古景之一。',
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
    x: -368, z: 198, spawnX: -304, spawnZ: 192, spawnYaw: -Math.PI / 2,
    poem: '“济南第一庭院”遐园，东门迎客、粉墙黛瓦曲廊围合，西邻山东图书馆旧址奎虚书藏。',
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
    x: -757, z: -241, spawnX: -742, spawnZ: -241, spawnYaw: -Math.PI / 2,
    poem: '西北岸集旋转摩天轮、梦幻旋转木马、彩虹三滑道滑滑梯、泉城飞龙过山车与明湖海盗船于一体的多人欢乐游乐园，紧邻游乐园码头与泉水叮铛车站。',
    built: true,
  },
  {
    id: 'yuhe', name: '湖畔雨荷', tag: '北岸花灯',
    x: 32, z: -339, spawnX: 32, spawnZ: -322, spawnYaw: Math.PI,
    poem: '北岸“湖畔雨荷”巨型古风花灯，毗邻明湖宝鼎与明湖楼，夜色亮灯尤为动人。',
    built: true,
  },
  {
    id: 'minghuju', name: '明湖居', tag: '老残游记戏楼',
    x: 152, z: 155, spawnX: 150, spawnZ: 130, spawnYaw: 0,
    poem: '“恍如由傲来峰西面，攀登泰山的景象。”——刘鹗《老残游记》白妞说书经典名楼。',
    built: true,
  },
  {
    id: 'tiegongci', name: '铁公祠 · 小沧浪', tag: '荷柳水榭',
    x: -529, z: -291, spawnX: -529, spawnZ: -261, spawnYaw: Math.PI,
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
    x: 390, z: -380, spawnX: 384, spawnZ: -348, spawnYaw: Math.PI,
    poem: '位于东北角古城墙上，夕阳西照、波光潋滟，为济南八景“汇波晚照”所在。',
    built: true,
  },
  {
    id: 'eastgate', name: '大明湖东门', tag: '东北主入口',
    x: 513, z: -380, spawnX: 528, spawnZ: -380, spawnYaw: -Math.PI / 2,
    poem: '大明湖东北侧主入口，朝东正对鹊华路北广场，三开间小青瓦彩绘大门与绿球灌木迎客。',
    built: true,
  },
  {
    id: 'qifeng', name: '七桥风月', tag: '新区水韵',
    x: 372, z: 66, spawnX: 372, spawnZ: 82, spawnYaw: Math.PI,
    poem: '汇聚鹊华、百花、芙蓉、水西、湖西、北池、秋柳七座景观名桥，串联老区与小东湖水系。',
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
      return 2.0 + Math.sin(clamped * Math.PI) * b.arch;
    }
  }
  return null;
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

export function sampleTerrain(x, z) {
  const gx = Math.floor(x) - OSM_DATA.minX;
  const gz = Math.floor(z) - OSM_DATA.minZ;
  if (gx < 0 || gx >= W || gz < 0 || gz >= H) {
    for (let i = 0; i < EXTRA_TERRAINS.length; i++) {
      const ext = EXTRA_TERRAINS[i];
      if (x >= ext.minX && x < ext.maxX && z >= ext.minZ && z < ext.maxZ) {
        return ext.sample(x, z);
      }
    }
    return { isWater: false, height: 2, type: TERRAIN.GRASS, edgeDist: 120 };
  }
  const type = GRID[gz * W + gx];
  if (type === TERRAIN.WATER) {
    return { isWater: true, height: -2, type: TERRAIN.WATER, edgeDist: 0 };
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
  const edgeDist = effType === TERRAIN.STONE_BANK ? Math.min(1.5, realWaterDist) : realWaterDist;
  return { isWater: false, height: h, type: effType, edgeDist };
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
