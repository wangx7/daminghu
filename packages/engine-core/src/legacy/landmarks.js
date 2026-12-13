// 大明湖核心体素地标建筑库（4.0 精修版）：
// 1. 超然楼 2.0：东西双面宏伟汉白玉御道石阶 + 实心雕花楼体 + 7层宽敞室外环绕观景走廊 + 斗拱吻兽
// 2. 历下亭 5.1：八角重檐翘角 + 双层台基栏杆 + 金葫芦宝顶 + 亭内石桌茶具
// 3. 大明湖正南门七楼大牌坊（面向正南迎客！正反双面蓝底金字「大明湖」+ 迎客亭房 + 石狮花坛）
// 4. 北门 / 东门 / 老东门 + 真实 OSM 跨水桥梁 + 巡航画舫
import * as THREE from 'three';
import { Vox, hash } from './voxel/vox.js';
import {
  BRIDGES, CRUISE_MAIN_PATH, CRUISE_EAST_PATH, bridgeDeckHeight, buildCatmullSpline, getWaterSignedDist, getWaterPushDir, sampleTerrain,
} from './map_data.js';
import { buildSnowCap, createLazySnowMesh, createSignboard } from './collider.js';
import { buildGates } from './gates.js';
import { buildLixiaPavilionIsland } from './lixia_island.js';
import { buildRoofTiles } from './roof_tiles.js';
import { buildChaoranInteriorArt } from './chaoran_interior_art.js';
import {
  buildRefinedWestArchBridge,
  getWestArchPlaqueConfig,
  isRefinedWestArchBridge,
} from './west_bridges.js';

const C = {
  STONE: 0xd8d2c5,
  STONE_D: 0xb5aea0,
  MARBLE: 0xedeae2,
  DANBI: 0xe6d5a8, // 御道中轴丹陛石雕
  BRICK: 0x6e737b,
  BRICK_D: 0x545961,
  RED: 0xa82a24,
  RED_D: 0x7e1d19,
  WOOD: 0x6e472b,
  WOOD_L: 0x91623d,
  WOOD_D: 0x4a2f1c,
  ROOF: 0x56606b,
  ROOF_COPPER: 0x6b563c,
  ROOF_GOLD: 0xd9a738,
  GOLD: 0xf0c24b,
  WIN_DARK: 0x26201c,
  GLOW_WARM: 0xffc952,
  GLOW_GOLD: 0xffaa2b,
  LANTERN: 0xff4b2b,
  FLOWER: 0xff7aa2,
  LEAF: 0x3f8f3a,
};

// 超然楼各层各面掐丝景泰蓝铜匾配置表（严格遵循实景四面七匾规制与陡匾俯角，100% 零遮挡、零穿模）
// 方位说明：east(+X) 朝东侧迎宾大广场（主打卡正面），west(-X) 朝大明湖主湖面，north(-Z) 朝北，south(+Z) 朝南；中心轴在 x=0.5 / z=0.5
const CHAORAN_PLAQUES = [
  // 东立面（正面/主入口），从下往上：二层正门「超然楼」(欧阳中石)、四层外檐「湖光山色」(乾隆集字)、七层顶层「超然致远」(魏启后)
  { face: 'east',  y: 12.68, offset:  17.34, w: 7.2, h: 2.16, tilt: 0.08, title: '超然楼' },
  { face: 'east',  y: 25.15, offset:  11.24, w: 6.6, h: 2.15, tilt: 0.12, title: '湖光山色' },
  { face: 'east',  y: 44.55, offset:  10.38, w: 7.0, h: 2.35, tilt: 0.14, title: '超然致远' },
  // 北立面，从下往上：四层外檐「齐烟岱云」(米芾集字)、七层顶层「碧天垂影」(王铎集字)
  { face: 'north', y: 24.72, offset: -14.42, w: 6.6, h: 2.15, tilt: 0.12, title: '齐烟岱云' },
  { face: 'north', y: 44.55, offset: -11.34, w: 6.8, h: 2.25, tilt: 0.14, title: '碧天垂影' },
  // 南立面：五层室外外檐「栏杆拍遍」(黄永玉)
  { face: 'south', y: 30.65, offset:  14.42, w: 6.6, h: 2.15, tilt: 0.12, title: '栏杆拍遍' },
  // 西立面：五层外檐「鹰起超然」(苏轼集字)
  { face: 'west',  y: 30.65, offset: -10.42, w: 6.6, h: 2.15, tilt: 0.12, title: '鹰起超然' },
];

// ====== 1. 超然楼 4.0（1:1 复刻铜金瓦六重檐 + 东西抱厦 + 掐丝景泰蓝陡匾 + 东西双面抱柱名联零遮挡）======
export function buildChaoranPavilion(solidMat, collider, snowMeshes, skipVisualAndCollider = false) {
  if (skipVisualAndCollider) {
    const group = new THREE.Group();
    group.position.set(512, 3, -70);
    const glowMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.35,
      metalness: 0.1,
      emissive: new THREE.Color(0xffb433),
      emissiveIntensity: 0.08,
    });
    const light = {
      position: new THREE.Vector3(512 + 34, 3 + 30, -70),
      color: new THREE.Color(0xffb84d),
      intensity: 0,
      distance: 175,
      decay: 1.35,
    };
    return { group, glowMat, light };
  }
  const v = new Vox();
  const vMid = new Vox();   // 3~4 层艺术茶室与泰山玉雕展厅独立分网，确保每网顶点数 <= 65535 走 Uint16 索引
  const vUpper = new Vox(); // 5~7 层奇石展厅、顶层茶社与大歇山顶独立分网
  const glow = new Vox();
  const interiorGlow = new Vox(); // 室内常亮采光天窗、展陈洗墙灯与暖光宫灯（昼夜柔和照明，与外立面亮灯秀独立解耦）

  // E 区实景配色：深灰古铜（铜柱/铜瓦/铜栏/铜门/铜斗拱）+ 灰白花岗岩汉白玉台基（明度微提半档，日光下层次清晰可读）
  const GRANITE_A = 0xbcb9b1;
  const GRANITE_B = 0xb0aea5;
  const BRONZE_COL = 0x76655a;
  const BRONZE_WALL = 0x5d514a;
  const BRONZE_TILE = 0x58636e;
  const BRONZE_TRIM = 0x968471;

  // 1) 宽阔双层花岗岩+汉白玉须弥座高台基（贴合 OSM 真实基底：南北 Z: -22..22，东西 X: -18..19，柔和花岗岩去棋盘格）
  v.box(-18, 0, -22, 19, 2, 22, GRANITE_A);
  v.box(-16, 3, -20, 17, 6, 20, C.MARBLE);
  // 台基四周连续汉白玉栏板（东西御道主阶梯与南北副阶梯口留空畅通，贴合实景石栏并大幅减面）
  for (let z = -22; z <= 22; z++) {
    if (Math.abs(z) > 6) {
      v.set(-18, 3, z, C.MARBLE).set(19, 3, z, C.MARBLE);
      if (Math.abs(z) <= 20) v.set(-16, 7, z, C.MARBLE).set(17, 7, z, C.MARBLE);
    }
  }
  for (let x = -18; x <= 19; x++) {
    if (Math.abs(x) > 4) {
      v.set(x, 3, -22, C.MARBLE).set(x, 3, 22, C.MARBLE);
      if (x >= -16 && x <= 17) v.set(x, 7, -20, C.MARBLE).set(x, 7, 20, C.MARBLE);
    }
  }
  // 台基边缘暖光洗墙地灯带（避让东西正中御道石阶 z∈[-6,6]，不污染汉白玉踏步）
  for (let z = -20; z <= 20; z += 4) {
    if (Math.abs(z) <= 6) continue;
    glow.set(17, 6, z, C.GLOW_WARM).set(-16, 6, z, C.GLOW_WARM);
  }

  // 东面（+X 迎宾大广场）与西面（-X 朝大明湖）宽阔三出陛御道主石阶（中嵌云龙丹陛石雕）+ 南北副石阶
  for (let i = 0; i < 7; i++) {
    const ex = 25 - i;  // 东面主广场大石阶 (x=19..25)
    const wx = -24 + i; // 西面朝湖大石阶 (x=-24..-18)
    for (const sx of [ex, wx]) {
      v.box(sx, 0, -6, sx, i, 6, (x, y, z) => (y === i && Math.abs(z) <= 1) ? C.DANBI : C.MARBLE);
      v.set(sx, i + 1, -6, C.MARBLE).set(sx, i + 1, 6, C.MARBLE);
    }
    const sz = 28 - i;
    const nz = -28 + i;
    for (const zz of [sz, nz]) {
      v.box(-4, 0, zz, 4, i, zz, C.MARBLE);
      v.set(-4, i + 1, zz, C.MARBLE).set(4, i + 1, zz, C.MARBLE);
    }
  }

  // 2) 一层宽大外延裙房（第 1 重正檐）+ 东西中轴前出抱厦迎宾门厅 + 可步入双层挑空中庭大厅
  {
    const rx = 13, rz = 18;
    const y0 = 7, yTop = 12;
    const MARBLE_BLK_A = 0x383e48;
    const MARBLE_BLK_B = 0x434a56;
    const INLAY_CREAM = 0xf2ebdc;
    const INLAY_GOLD = 0xe3b349;
    const INLAY_GREEN = 0x388565;
    const INLAY_RED = 0xb3342d;
    const NANMU_D = 0x7c4f28;
    const NANMU_M = 0xa8713f;
    const NANMU_L = 0xc99159;
    const NANMU_HI = 0xe3b178;
    const ROSEWOOD = 0x632820;
    const JADE_GREEN = 0x54b576;
    const CLAY_FIG = 0xd6a76c;
    const SKYLIGHT_DAY = 0xfff8e8;
    const LAMP_WARM = 0xffdd94;

    // 底层台基顶面楼板（室内大厅区域铺黑大理石 + 圆形宝相花拼花 + 沿墙浅石收边；外圈回廊为深木/石地）
    v.box(-rx, y0, -rz, rx, y0, rz, (x, y, z) => {
      if (Math.abs(x) <= 10 && Math.abs(z) <= 14) {
        // 沿墙浅米石材收边线
        if (Math.abs(x) === 10 || Math.abs(z) === 14) return C.STONE;
        // 进东门正中视轴 (x=2, z=0) 镶嵌直径 9m 圆形宝相花拼花
        const dist = Math.hypot(x - 2, z);
        if (dist <= 4.6) {
          if (dist >= 3.9) return ((x + z) & 1) ? INLAY_GOLD : INLAY_GREEN;
          if (dist >= 2.8) return (Math.abs(x - 2) <= 1 || Math.abs(z) <= 1) ? INLAY_RED : INLAY_CREAM;
          if (dist >= 1.5) return ((x + z) & 1) ? INLAY_GOLD : INLAY_CREAM;
          return INLAY_RED;
        }
        return MARBLE_BLK_A;
      }
      return C.WOOD;
    });

    // 一层裙房外墙（仅保留外墙壳体，内部完全掏空！东西正门 z∈[-2,2], y=8..11 留 5m×4m 敞开贯通门洞）
    for (let x = -rx + 2; x <= rx - 2; x++) {
      for (let z = -rz + 3; z <= rz - 3; z++) {
        const onWall = Math.abs(x) === rx - 2 || Math.abs(z) === rz - 3;
        if (!onWall) continue;
        const isDoorway = Math.abs(x) === rx - 2 && Math.abs(z) <= 2;
        for (let y = y0 + 1; y <= yTop; y++) {
          if (isDoorway && y <= yTop - 1) continue; // 东西正门 5m×4m 净空门洞
          if (y === yTop) {
            v.set(x, y, z, BRONZE_TRIM);
          } else if (y > y0 + 1 && y < yTop && ((x + z) % 2 === 0)) {
            v.set(x, y, z, C.WIN_DARK);
          } else {
            v.set(x, y, z, BRONZE_COL);
          }
        }
      }
    }
    // 门洞两侧古铜门框立柱
    for (const dx of [-11, 11]) {
      for (const dz of [-3, 3]) {
        v.box(dx, y0 + 1, dz, dx, yTop, dz, BRONZE_TRIM);
      }
    }

    // 东西中轴前出抱厦门厅（东柱 x=16，西柱 x=-16，正中 z=-2..2 留 5m 净宽迎宾口，外侧不覆写大厅内黑大理石地）
    v.box(12, y0, -9, 16, y0, 9, C.STONE);
    v.box(-16, y0, -9, -12, y0, 9, C.STONE);
    for (const pz of [-9, -6, -3, 3, 6, 9]) {
      v.box(16, y0 + 1, pz, 16, yTop, pz, BRONZE_COL);
      v.box(-16, y0 + 1, pz, -16, yTop, pz, BRONZE_COL);
    }
    // 抱厦柱顶古铜斗拱额枋横梁（承托底层「超然楼」景泰蓝大铜匾）
    v.box(16, yTop, -9, 16, yTop, 9, BRONZE_TRIM);
    v.box(-16, yTop, -9, -16, yTop, 9, BRONZE_TRIM);

    // 室内中庭四隅古铜巨柱（对齐二层挑空栏杆四角 (±5, ±7)，承托二层回廊且 100% 避让南北登楼梯口 z=±8..±10！）
    for (const px of [-5, 5]) {
      for (const pz of [-7, 7]) {
        v.box(px, y0 + 1, pz, px, 19, pz, BRONZE_COL);
      }
    }

    // 核心展陈：《泉城揽胜》巨型楠木高浮雕大屏（背板与红花梨主框保留体素结构，正面 7m×7m 浮雕画芯与顶部「双龙戏珠」雕花额楣由 0.20m FineVox 精雕呈现！）
    v.box(-6, 8, -4, -6, 16, 4, ROSEWOOD);
    v.box(-5, 8, -4, -5, 8, 4, ROSEWOOD);
    v.box(-5, 8, -4, -5, 16, -4, ROSEWOOD);
    v.box(-5, 8, 4, -5, 16, 4, ROSEWOOD);
    v.box(-5, 16, -4, -5, 16, 4, ROSEWOOD);
    // 大屏正前方低矮朱红隔离护栏（x=-4, z∈[-4,4], y=8，防穿屏且不遮挡浮雕）
    v.box(-4, 8, -4, -4, 8, 4, C.RED);

    // 南北两壁「济南八景」木雕挂屏（z=±14 内壁，每侧 3 幅深框浅棕山水挂屏）
    for (const sz of [-14, 14]) {
      for (const cx of [-6, 0, 6]) {
        v.box(cx - 1, 9, sz, cx + 1, 11, sz, (x, y) => (y === 9 || y === 11) ? ROSEWOOD : ((x === cx) ? NANMU_HI : NANMU_L));
      }
    }

    // 东侧门厅内壁两侧：泉水文化发光导览展牌（呼应一层泉水体验馆；四角根雕改由 0.20m FineVox 精细雕琢！）
    for (const sz of [-6, 6]) {
      v.box(10, 9, sz - 1, 10, 11, sz + 1, BRONZE_TRIM);
      interiorGlow.set(10, 10, sz, LAMP_WARM);
    }
    // 西南壁：室内观光电梯门意象（古铜金框 + 常亮暖光楼层指示灯）
    v.box(-10, 8, 8, -10, 11, 10, BRONZE_TRIM);
    v.box(-10, 8, 9, -10, 10, 9, C.WIN_DARK);
    interiorGlow.set(-10, 11, 9, LAMP_WARM);

    // 1F 外墙顶 (y=12) 与 2F 回廊 (y=15) 之间的外圈内吊顶封边（y=13..14，排除二层内空 x∈[-7,7], z∈[-10,10]，彻底消除大厅抬头漏天缝！）
    for (let y = 13; y <= 14; y++) {
      for (let x = -11; x <= 11; x++) {
        for (let z = -15; z <= 15; z++) {
          if (Math.abs(x) <= 7 && Math.abs(z) <= 10) continue;
          v.set(x, y, z, BRONZE_WALL);
        }
      }
    }

    // 双侧对称登楼木梯（完全位于二层外墙 z=±11 之内，步高 1m，梯脚清开且上方全程留净空，按 W 直上二层回廊 y=15）
    // 南侧楼梯 z=8..10，从 x=6 (y=8) 逐级向西升至 x=0 (y=14)，一步踏上 x=-1 (y=15) 二层回廊；北侧楼梯 z=-10..-8 对称
    for (let step = 0; step < 7; step++) {
      const sx = 6 - step;
      const sy = 8 + step;
      v.box(sx, sy, 8, sx, sy, 10, C.WOOD_L);
      v.box(sx, sy, -10, sx, sy, -8, C.WOOD_L);
    }

    // 二层室内环绕回廊（与 upperFloors[0] 统一在 y=15，外沿紧贴二层内壁 x∈[-7,7], z∈[-10,10]，内侧 x∈[-4,4], z∈[-6,6] 留挑空天井）
    for (let x = -7; x <= 7; x++) {
      for (let z = -10; z <= 10; z++) {
        const inWell = Math.abs(x) <= 4 && Math.abs(z) <= 6;
        if (inWell) continue;
        // 楼梯口上方全程留出通行净空（x∈[0,7], z∈[8,10] 与 z∈[-10,-8]），不顶头不卡脚
        if (x >= 0 && x <= 7 && Math.abs(z) >= 8 && Math.abs(z) <= 10) continue;
        v.set(x, 15, z, C.WOOD);
      }
    }
    // 二层回廊内沿防坠朱红栏杆（y=16，四角古铜望柱）
    v.box(-5, 16, -7, 5, 16, -7, C.RED).box(-5, 16, 7, 5, 16, 7, C.RED);
    v.box(-5, 16, -6, -5, 16, 6, C.RED).box(5, 16, -6, 5, 16, 6, C.RED);
    for (const cx of [-5, 5]) for (const cz of [-7, 7]) v.set(cx, 16, cz, BRONZE_TRIM);

    // 二层北厅「老残游记陶艺馆」微缩街巷长卷与泥黄陶俑群像改由 0.20m FineVox 精雕（留出 x∈[-2,-1] 北梯宽敞落脚区！）
    interiorGlow.set(-7, 20, -8, LAMP_WARM).set(-2, 20, -8, LAMP_WARM);
    // 2F 西南壁观光电梯门（与 1F/3F/4F/5F 同一电梯井对齐）
    v.box(-7, 16, 7, -7, 18, 8, BRONZE_TRIM).box(-7, 16, 7, -7, 17, 7, C.WIN_DARK);
    interiorGlow.set(-7, 19, 7, LAMP_WARM);

    // 2F 东回廊登 3F 木梯（x=5..6, z=4..0 逐级向北升至 y=20，一步踏上 3F y=21 楼板，留出 x=7 东廊畅通！）
    for (let step = 0; step < 5; step++) {
      const sz = 4 - step;
      const sy = 16 + step;
      v.box(5, sy, sz, 6, sy, sz, C.WOOD_L);
    }

    // 室内中庭暖光宫灯（紧贴四隅古铜柱与廊下横梁悬挂，绝不悬空乱飘、不遮挡大屏与匾额！）
    for (const lx of [-5, 5]) {
      for (const lz of [-7, 7]) {
        v.set(lx, 14, lz === -7 ? -6 : 6, BRONZE_TRIM); // 梁柱挑灯托臂
        interiorGlow.set(lx, 13, lz === -7 ? -6 : 6, C.LANTERN);
        interiorGlow.set(lx, 19, lz === -7 ? -6 : 6, LAMP_WARM);
      }
    }
    // 廊下嵌入式暖光顶灯（紧贴外圈吊顶下沿 y=13，照亮八景挂屏与四角根雕）
    for (const lx of [-8, 0, 8]) {
      interiorGlow.set(lx, 13, -12, LAMP_WARM).set(lx, 13, 12, LAMP_WARM);
    }
    // 照亮《泉城揽胜》木雕大屏顶部嵌入梁底的洗墙灯（紧贴二层西廊底面 y=15，零浮空、零挡字！）
    interiorGlow.set(-5, 15, -3, LAMP_WARM).set(-5, 15, 3, LAMP_WARM);

    // 一层外圈深灰古铜廊柱与斗拱
    for (let z = -rz; z <= rz; z += 3) {
      if (Math.abs(z) > 9) {
        v.box(-rx, y0 + 1, z, -rx, yTop, z, BRONZE_COL).box(rx, y0 + 1, z, rx, yTop, z, BRONZE_COL);
        v.set(-rx - 1, yTop, z, BRONZE_TRIM).set(rx + 1, yTop, z, BRONZE_TRIM);
      }
    }
    for (let x = -rx; x <= rx; x += 3) {
      v.box(x, y0 + 1, -rz, x, yTop, -rz, BRONZE_COL).box(x, y0 + 1, rz, x, yTop, rz, BRONZE_COL);
      v.set(x, yTop, -rz - 1, BRONZE_TRIM).set(x, yTop, rz + 1, BRONZE_TRIM);
    }
    for (let z = -rz + 4; z <= rz - 4; z += 3) {
      if (Math.abs(z) <= 2) continue;
      glow.box(-rx + 2, y0 + 2, z, -rx + 2, yTop - 2, z, C.GLOW_WARM);
      glow.box(rx - 2, y0 + 2, z, rx - 2, yTop - 2, z, C.GLOW_WARM);
    }
    // 一层宽大裙房深灰铜瓦飞檐（第 1 重正檐）
    for (let step = 0; step < 2; step++) {
      const erx = rx + 3 - step * 2;
      const erz = rz + 3 - step * 2;
      const ry = yTop + 1 + step;
      for (let x = -erx; x <= erx; x++) {
        for (let z = -erz; z <= erz; z++) {
          if (Math.abs(x) < erx - 2 && Math.abs(z) < erz - 2) continue;
          const isCorner = Math.abs(x) >= erx - 1 && Math.abs(z) >= erz - 1;
          const isTip = Math.abs(x) === erx && Math.abs(z) === erz;
          const dy = isTip ? 2 : (isCorner ? 1 : 0);
          v.set(x, ry + dy, z, isCorner ? BRONZE_TRIM : BRONZE_TILE);
          if (step === 0 && (Math.abs(x) === erx || Math.abs(z) === erz) && Math.abs(z) > 9 && ((x + z) % 3 === 0)) {
            glow.set(x, ry + dy - 1, z, C.GLOW_GOLD);
          }
        }
      }
    }
    // 东西前出抱厦铜瓦飞檐（正中明间 z=-4..4 檐口微起翘 1 格且灯带随檐上移，100% 避让大铜匾不穿模！）
    for (let z = -10; z <= 10; z++) {
      const centerLift = Math.abs(z) <= 4 ? 1 : 0;
      const isEnd = Math.abs(z) === 10;
      v.box(13, yTop + 1 + centerLift, z, 18, yTop + 1 + centerLift + (isEnd ? 1 : 0), z, isEnd ? BRONZE_TRIM : BRONZE_TILE);
      v.box(-18, yTop + 1 + centerLift, z, -13, yTop + 1 + centerLift + (isEnd ? 1 : 0), z, isEnd ? BRONZE_TRIM : BRONZE_TILE);
      if (Math.abs(z) <= 9) {
        v.box(13, yTop + 2, z, 17, yTop + 2, z, BRONZE_TILE);
        v.box(-17, yTop + 2, z, -13, yTop + 2, z, BRONZE_TILE);
      }
      if (z % 2 === 0) {
        glow.set(18, yTop + centerLift + (Math.abs(z) <= 4 ? 1 : 0), z, C.GLOW_GOLD);
        glow.set(-18, yTop + centerLift + (Math.abs(z) <= 4 ? 1 : 0), z, C.GLOW_GOLD);
      }
    }
  }

  // 3) 中部四层腰檐主阁（第 2..5 重正檐：fi = 0..3，适度收分 eave=2 保证即使走到石阶脚下 25m 近距仰视也 0 遮挡！）+ 顶层高敞观景主阁
  // 全楼 2F~7F 室内全掏空并由室内木梯与观光电梯逐层贯通：2F 陶艺馆回廊 → 3F 艺术茶室与《日月同辉》壁画 → 4F 泰山玉雕展厅 → 5F 奇石化石展厅 → 顶层云端茶社直通 360° 室外观景廊！
  const UPPER_MARBLE_BLK = 0x383e48;
  const UPPER_FLOOR_TRIM = 0x7c6c5a;
  const UPPER_ROSEWOOD = 0x632820;
  const UPPER_CREAM = 0xf2ebdc;
  const UPPER_GOLD = 0xe3b349;
  const UPPER_JADE = 0x54b576;
  const UPPER_JADE_DARK = 0x2e6e50;
  const UPPER_SUN_RED = 0xe04f35;
  const UPPER_MOON_SILVER = 0xf0f5fa;
  const UPPER_FOSSIL_SAND = 0xd6c39e;
  const UPPER_STONE_INK = 0x4b4f57;
  const UPPER_NANMU = 0xc99159;
  const UPPER_SKYLIGHT = 0xfff8e8;
  const UPPER_LAMP_WARM = 0xffdd94;

  const upperFloors = [
    { y0: 15, h: 6, rx: 10, rz: 14, eave: 2, hasWaistEave: true },
    { y0: 21, h: 6, rx: 9,  rz: 13, eave: 2, hasWaistEave: true, hasMidPlaque: true },
    { y0: 27, h: 6, rx: 9,  rz: 12, eave: 2, hasWaistEave: true },
    { y0: 33, h: 6, rx: 8,  rz: 11, eave: 2, hasWaistEave: true },
    { y0: 39, h: 7, rx: 8,  rz: 10, eave: 0, hasWaistEave: false }, // 顶层 y=39..45 直承 y=46 大歇山顶，留出 2m 宽室外环绕观景廊！
  ];
  const balconyRailY = new Set(upperFloors.map((floor) => floor.y0 + 1));

  for (let fi = 0; fi < upperFloors.length; fi++) {
    const f = upperFloors[fi];
    const yTop = f.y0 + f.h - 1;
    const crx = fi === 4 ? 5 : f.rx - 2; // 顶层退缩核心墙至 ±5，留出宽敞无阻 360° 观景平座回廊
    const crz = f.rz - 3;

    const dst = fi === 0 ? v : (fi <= 2 ? vMid : vUpper);
    if (fi === 0) {
      // 二层中庭挑空层：外部保留平座廊道，内部 x∈[-7,7], z∈[-10,10] 掏空作为中庭挑空空间，顶面 y=20 设采光天窗
      for (let x = -f.rx; x <= f.rx; x++) {
        for (let z = -f.rz; z <= f.rz; z++) {
          if (Math.abs(x) <= crx - 1 && Math.abs(z) <= crz - 1) continue;
          v.set(x, f.y0, z, C.WOOD);
        }
      }
      for (let x = -crx; x <= crx; x++) {
        for (let z = -crz; z <= crz; z++) {
          const onWall = Math.abs(x) === crx || Math.abs(z) === crz;
          if (!onWall) continue;
          for (let y = f.y0 + 1; y <= yTop; y++) {
            if (y === yTop) v.set(x, y, z, BRONZE_TRIM);
            else if (y > f.y0 + 1 && y < yTop && (((x + z) % 2) === 0)) v.set(x, y, z, C.WIN_DARK);
            else v.set(x, y, z, BRONZE_COL);
          }
        }
      }
      // 中庭顶部采光天窗与藻井格栅（y=20, x∈[-4,4], z∈[-6,6]；走常亮室内天窗材质，白天透亮、夜晚温润）
      for (let x = -4; x <= 4; x++) {
        for (let z = -6; z <= 6; z++) {
          if (Math.abs(x) % 2 === 0 || Math.abs(z) % 3 === 0) {
            v.set(x, yTop, z, BRONZE_TRIM);
          } else {
            interiorGlow.set(x, yTop, z, UPPER_SKYLIGHT);
          }
        }
      }
    } else {
      // 3F~顶层楼板：为下一层上来的室内木梯留出楼梯口净空（4F/5F/顶层仅挖空 x∈[-1,2]，确保上层首级踏步 x=3 坐实不悬空且净高 >= 2.6m）
      for (let x = -f.rx; x <= f.rx; x++) {
        for (let z = -f.rz; z <= f.rz; z++) {
          if (fi === 1 && x >= 5 && x <= 6 && z >= 0 && z <= 4) continue;
          if (fi >= 2 && x >= -1 && x <= 2 && z >= 5 && z <= 6) continue;
          const isInner = Math.abs(x) < crx && Math.abs(z) < crz;
          let floorCol = C.WOOD;
          if (isInner) {
            if (fi === 1 || fi === 4) floorCol = C.WOOD_L; // 3F 艺术茶室与顶层茶社铺暖木地板
            else floorCol = (Math.abs(x) === crx - 1 || Math.abs(z) === crz - 1) ? UPPER_FLOOR_TRIM : UPPER_MARBLE_BLK; // 4F/5F 展厅铺深灰石地+暖石收边（兼顾下层吊顶观感）
          }
          dst.set(x, f.y0, z, floorCol);
        }
      }

      // 3F~顶层核心外墙（内部完全掏空，顶层东西两面留 3m×4m 敞开门洞直通 360° 室外观景回廊！）
      for (let x = -crx; x <= crx; x++) {
        for (let z = -crz; z <= crz; z++) {
          const onWall = Math.abs(x) === crx || Math.abs(z) === crz;
          if (!onWall) continue;
          const isTopDoor = fi === 4 && Math.abs(x) === crx && Math.abs(z) <= 1;
          for (let y = f.y0 + 1; y <= yTop; y++) {
            if (isTopDoor && y <= f.y0 + 4) continue; // 顶层东西观景门洞
            if (y === yTop) dst.set(x, y, z, BRONZE_TRIM);
            else if (y > f.y0 + 1 && y < yTop && (((x + z) % 2) === 0)) dst.set(x, y, z, C.WIN_DARK);
            else dst.set(x, y, z, BRONZE_COL);
          }
        }
      }

      // 室内逐层登楼木梯（3F→4F、4F→5F、5F→顶层，均设于南侧 z=5..6，x=3..-1，步高 1m）
      if (fi >= 1 && fi <= 3) {
        for (let step = 0; step < 5; step++) {
          const sx = 3 - step;
          const sy = f.y0 + 1 + step;
          dst.box(sx, sy, 5, sx, sy, 6, C.WOOD_L);
        }
      }

      // 各层室内展陈与防坠护栏（主体艺术壁画、玉玺碑、雄狮钟乳石、奇石展柜与茶席均由 0.20m FineVox 精雕呈现，零文字牌匾！）
      if (fi === 1) {
        // === 3F：艺术茶室 + 西墙 0.20m《日月同辉》巨幅体素壁画 + 南北壁「明湖八景」书画 ===
        dst.box(4, f.y0 + 1, 0, 4, f.y0 + 1, 4, C.RED);
        dst.box(5, f.y0 + 1, 5, 6, f.y0 + 1, 5, C.RED);
        interiorGlow.set(-5, yTop, -2, UPPER_LAMP_WARM).set(-5, yTop, 2, UPPER_LAMP_WARM);
        // 南北两壁「明湖八景」书画挂轴
        for (const sz of [-9, 9]) {
          for (const cx of [-4, 0, 4]) {
            dst.box(cx - 1, f.y0 + 2, sz, cx + 1, f.y0 + 4, sz, (x, y) =>
              (y === f.y0 + 2 || y === f.y0 + 4) ? UPPER_ROSEWOOD : ((x === cx) ? UPPER_JADE : UPPER_CREAM));
          }
        }
        // 3F 西南电梯门
        dst.box(-6, f.y0 + 1, 7, -6, f.y0 + 3, 8, BRONZE_TRIM).box(-6, f.y0 + 1, 7, -6, f.y0 + 2, 7, C.WIN_DARK);
        interiorGlow.set(-6, f.y0 + 4, 7, UPPER_LAMP_WARM);
        for (const lx of [-3, 3]) for (const lz of [-5, 2]) interiorGlow.set(lx, yTop, lz, C.LANTERN);
      } else if (fi === 2) {
        // === 4F：泰山玉雕展厅（北墙 0.20m《泰山青玉山水屏》+ 蟠龙玉玺碑 + 玉器展柜）===
        dst.box(-1, f.y0 + 1, 4, 2, f.y0 + 1, 4, C.RED); // 3F→4F 楼梯口北栏
        dst.box(-1, f.y0 + 1, -2, 1, f.y0 + 1, -2, C.RED); // 玉玺碑前方隔离红栏
        // 4F 西南电梯门
        dst.box(-6, f.y0 + 1, 6, -6, f.y0 + 3, 7, BRONZE_TRIM).box(-6, f.y0 + 1, 6, -6, f.y0 + 2, 6, C.WIN_DARK);
        interiorGlow.set(-6, f.y0 + 4, 6, UPPER_LAMP_WARM);
        for (const lx of [-3, 3]) for (const lz of [-4, 2]) interiorGlow.set(lx, yTop, lz, UPPER_LAMP_WARM);
      } else if (fi === 3) {
        // === 5F：奇石化石展厅（北墙 0.20m《远古菊石鱼化石岩板》+ 雄狮钟乳石 + 奇石水晶柜）===
        dst.box(-1, f.y0 + 1, 4, 2, f.y0 + 1, 4, C.RED); // 4F→5F 楼梯口北栏
        // 5F 西南电梯门
        dst.box(-5, f.y0 + 1, 5, -5, f.y0 + 3, 6, BRONZE_TRIM).box(-5, f.y0 + 1, 5, -5, f.y0 + 2, 5, C.WIN_DARK);
        interiorGlow.set(-5, f.y0 + 4, 5, UPPER_LAMP_WARM);
        for (const lx of [-2, 2]) for (const lz of [-4, 2]) interiorGlow.set(lx, yTop, lz, UPPER_LAMP_WARM);
      } else if (fi === 4) {
        // === 顶层（6/7F）：云端观景茶社（北墙 0.20m《云海松鹤水墨屏》+ 云端品茗茶席，东西门洞直通 360° 回廊）===
        dst.box(-1, f.y0 + 1, 4, 3, f.y0 + 1, 4, C.RED);
        dst.box(3, f.y0 + 1, 5, 3, f.y0 + 1, 6, C.RED);
        // 顶层西南电梯门
        dst.box(-4, f.y0 + 1, 3, -4, f.y0 + 3, 4, BRONZE_TRIM).box(-4, f.y0 + 1, 3, -4, f.y0 + 2, 3, C.WIN_DARK);
        interiorGlow.set(-4, f.y0 + 4, 3, UPPER_LAMP_WARM);
        for (const lx of [-2, 2]) for (const lz of [-3, 2]) interiorGlow.set(lx, yTop, lz, C.LANTERN);
      }
    }

    // 平座连续铜雕栏板与外圈深灰古铜檐柱 + 铜斗拱（连续栏板贴合实景铜栏且消除孤立柱冗余侧面）
    dst.box(-f.rx, f.y0 + 1, -f.rz, f.rx, f.y0 + 1, -f.rz, BRONZE_TRIM);
    dst.box(-f.rx, f.y0 + 1, f.rz, f.rx, f.y0 + 1, f.rz, BRONZE_TRIM);
    dst.box(-f.rx, f.y0 + 1, -f.rz + 1, -f.rx, f.y0 + 1, f.rz - 1, BRONZE_TRIM);
    dst.box(f.rx, f.y0 + 1, -f.rz + 1, f.rx, f.y0 + 1, f.rz - 1, BRONZE_TRIM);
    for (let x = -f.rx; x <= f.rx; x++) {
      if (Math.abs(x) % 3 === 0 || Math.abs(x) === f.rx) {
        dst.box(x, f.y0 + 1, -f.rz, x, yTop, -f.rz, BRONZE_COL);
        dst.box(x, f.y0 + 1, f.rz, x, yTop, f.rz, BRONZE_COL);
        dst.set(x, yTop, -f.rz - 1, BRONZE_TRIM).set(x, yTop, f.rz + 1, BRONZE_TRIM);
      }
    }
    for (let z = -f.rz; z <= f.rz; z++) {
      if (Math.abs(z) % 3 === 0 || Math.abs(z) === f.rz) {
        dst.box(-f.rx, f.y0 + 1, z, -f.rx, yTop, z, BRONZE_COL);
        dst.box(f.rx, f.y0 + 1, z, f.rx, yTop, z, BRONZE_COL);
        dst.set(-f.rx - 1, yTop, z, BRONZE_TRIM).set(f.rx + 1, yTop, z, BRONZE_TRIM);
      }
    }

    for (let x = -crx + 2; x <= crx - 2; x += 5) {
      glow.box(x, f.y0 + 2, -crz, x, yTop - 2, -crz, C.GLOW_WARM);
      glow.box(x, f.y0 + 2, crz, x, yTop - 2, crz, C.GLOW_WARM);
    }
    for (let z = -crz + 2; z <= crz - 2; z += 5) {
      if (fi === 4 && Math.abs(z) <= 1) continue; // 顶层东西观景门洞 z∈[-1,1] 必须保持 100% 净空，绝不插挡门发光柱！
      glow.box(-crx, f.y0 + 2, z, -crx, yTop - 2, z, C.GLOW_WARM);
      glow.box(crx, f.y0 + 2, z, crx, yTop - 2, z, C.GLOW_WARM);
    }

    if (f.hasWaistEave) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        glow.set(sx * (f.rx + 1), yTop - 1, sz * (f.rz + 1), C.LANTERN);
      }
      const erx = f.rx + f.eave;
      const erz = f.rz + f.eave;
      for (let step = 0; step < 2; step++) {
        const rx = erx - step * 2;
        const rz = erz - step * 2;
        const ry = yTop + step;
        for (let x = -rx; x <= rx; x++) {
          for (let z = -rz; z <= rz; z++) {
            if (Math.abs(x) < rx - 2 && Math.abs(z) < rz - 2) continue;
            // 中层挂匾处（fi=1，正中 z=-3..3）檐口微起翘 1 格，保证广场与湖面仰视「超然致远 / 湖光山色」完全无遮挡！
            const plaqueLift = (f.hasMidPlaque && step === 0 && Math.abs(x) >= rx - 1 && Math.abs(z) <= 3) ? 1 : 0;
            const isCorner = Math.abs(x) >= rx - 1 && Math.abs(z) >= rz - 1;
            const isTip = Math.abs(x) === rx && Math.abs(z) === rz;
            const dy = (isTip ? 2 : (isCorner ? 1 : 0)) + plaqueLift;
            dst.set(x, ry + dy, z, isCorner ? BRONZE_TRIM : BRONZE_TILE);
            if (step === 0 && (Math.abs(x) === rx || Math.abs(z) === rz) && (((x + z) % 3 === 0) || isTip)) {
              // 挂匾正前方不垂挂挡字灯块，改为沿挑檐上缘勾金光
              const gy = (f.hasMidPlaque && Math.abs(x) === rx && Math.abs(z) <= 3) ? ry + dy : ry + dy - 1;
              glow.set(x, gy, z, C.GLOW_GOLD);
              if (isTip) glow.set(x, ry + dy + 1, z, C.GLOW_WARM);
            }
          }
        }
      }
    }
  }

  // 4) 第 6 重正檐：顶层南北向长正脊大歇山铜瓦屋顶（y=46..52，四角飞檐高翘、正中明间微挑露匾、南北山花悬鱼博风！）
  {
    // 大歇山宽阔挑檐底层（rx=11, rz=14，内腔封实消除屋顶内部朝下废面，正中 z=-3..3 微挑高 1 格露出顶层主匾）
    vUpper.box(-7, 46, -10, 7, 46, 10, BRONZE_TILE);
    for (let x = -11; x <= 11; x++) {
      for (let z = -14; z <= 14; z++) {
        if (Math.abs(x) < 8 && Math.abs(z) < 11) continue;
        const isCorner = Math.abs(x) >= 10 && Math.abs(z) >= 13;
        const isTip = Math.abs(x) === 11 && Math.abs(z) === 14;
        const plaqueLift = (Math.abs(x) >= 10 && Math.abs(z) <= 3) ? 1 : 0;
        const dy = (isTip ? 2 : (isCorner ? 1 : 0)) + plaqueLift;
        vUpper.set(x, 46 + dy, z, isCorner ? BRONZE_TRIM : BRONZE_TILE);
        if ((Math.abs(x) === 11 || Math.abs(z) === 14) && (((x + z) % 3 === 0) || isTip)) {
          const gy = (Math.abs(x) === 11 && Math.abs(z) <= 3) ? 46 + dy : 45 + dy;
          glow.set(x, gy, z, C.GLOW_GOLD);
        }
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      glow.set(sx * 9, 44, sz * 11, C.LANTERN);
    }
    // 歇山屋面上部五级收分 + 南北两山面镂空博风山花
    for (let step = 1; step < 6; step++) {
      const rx = 10 - step;
      const rz = 13 - step;
      if (rx < 1 || rz < 3) break;
      vUpper.box(-rx, 46 + step, -rz, rx, 46 + step, rz, step === 5 ? BRONZE_TRIM : BRONZE_TILE);
      glow.set(-rx, 46 + step, -rz, C.GLOW_GOLD).set(rx, 46 + step, -rz, C.GLOW_GOLD);
      glow.set(-rx, 46 + step, rz, C.GLOW_GOLD).set(rx, 46 + step, rz, C.GLOW_GOLD);
    }
    vUpper.box(-1, 52, -7, 1, 52, 7, BRONZE_TRIM);
    vUpper.set(0, 53, -7, BRONZE_TRIM).set(0, 53, 7, BRONZE_TRIM); // 南北两端古铜大鸱吻
    vUpper.box(0, 53, -1, 0, 55, 1, BRONZE_TRIM);                    // 中央古铜宝葫芦刹顶
    glow.box(0, 53, -6, 0, 53, 6, C.GLOW_WARM);
    glow.set(0, 56, 0, C.GLOW_WARM);
  }

  // 为每块景泰蓝铜匾生成贴合檐柱与斗拱的古铜承匾托枋（绝不悬空、绝不凸出匾面）
  // 顶层主匾承托斗拱枋 (x = 9..10 / -9..-8, y = 44..45)
  vUpper.box(9, 44, -3, 9, 45, 3, BRONZE_TRIM).box(-9, 44, -3, -9, 45, 3, BRONZE_TRIM);
  // 中层牌匾承托斗拱枋 (x = 10 / -10, y = 24..25)
  vUpper.box(9, 24, -3, 10, 25, 3, BRONZE_TRIM).box(-10, 24, -3, -9, 25, 3, BRONZE_TRIM);

  const allGlow = { has: (x, y, z) => glow.has(x, y, z) || interiorGlow.has(x, y, z) };
  const group = new THREE.Group();
  group.add(v.mesh(solidMat, 0, allGlow, 0));
  group.add(vMid.mesh(solidMat, 0, allGlow));
  group.add(vUpper.mesh(solidMat, 0, allGlow));
  for (const artMesh of buildChaoranInteriorArt(solidMat)) {
    group.add(artMesh);
  }

  const glowMat = new THREE.MeshStandardMaterial({
    name: 'chaoran_exterior_glow',
    vertexColors: true,
    roughness: 0.35,
    metalness: 0.1,
    emissive: new THREE.Color(0xffb433),
    emissiveIntensity: 0.08,
  });
  const glowMesh = glow.mesh(glowMat, 0.01);
  glowMesh.name = 'chaoran_exterior_glow';
  glowMesh.castShadow = false;
  group.add(glowMesh);

  const interiorGlowMat = new THREE.MeshStandardMaterial({
    name: 'chaoran_interior_glow',
    vertexColors: true,
    roughness: 0.25,
    metalness: 0.02,
    emissive: new THREE.Color(0xffe4ad),
    emissiveIntensity: 0.72,
  });
  const interiorGlowMesh = interiorGlow.mesh(interiorGlowMat, 0.005);
  interiorGlowMesh.name = 'chaoran_interior_glow';
  interiorGlowMesh.castShadow = false;
  group.add(interiorGlowMesh);

  // 按 CHAORAN_PLAQUES 挂载全部六面掐丝景泰蓝鎏金铜匾（带真实陡匾俯角）
  for (const p of CHAORAN_PLAQUES) {
    const board = createSignboard({
      title: p.title,
      width: p.w,
      height: p.h,
      bgColor: '#0f2b5a',
      borderColor: '#eab949',
      textColor: '#ffeb99',
      seal: '',
      craft: 'cloisonne',
      tilt: p.tilt || 0,
      emissiveIntensity: 0.26,
    });
    if (p.face === 'east') {
      board.position.set(p.offset, p.y, 0.5);
      board.rotation.y = Math.PI / 2;
    } else if (p.face === 'west') {
      board.position.set(p.offset, p.y, 0.5);
      board.rotation.y = -Math.PI / 2;
    } else if (p.face === 'south') {
      board.position.set(0.5, p.y, p.offset);
    } else {
      board.position.set(0.5, p.y, p.offset);
      board.rotation.y = Math.PI;
    }
    group.add(board);
  }

  // 东面（+X 迎宾大广场）二层主入口外柱唯一外露景泰蓝楹联（欧阳中石撰书）：
  // 面西观楼右手北柱(-Z)上联「寄兴超然物外」，左手南柱(+Z)下联「承天德化心中」；其余各面楼外无外露柱联
  const crEastUpper = createSignboard({
    title: '寄兴超然物外', width: 0.92, height: 3.55, vertical: true,
    bgColor: '#0f2b5a', borderColor: '#eab949', textColor: '#ffeb99', craft: 'cloisonne', seal: '', emissiveIntensity: 0.24,
  });
  crEastUpper.position.set(17.18, 9.76, -2.5);
  crEastUpper.rotation.y = Math.PI / 2;

  const crEastLower = createSignboard({
    title: '承天德化心中', width: 0.92, height: 3.55, vertical: true,
    bgColor: '#0f2b5a', borderColor: '#eab949', textColor: '#ffeb99', craft: 'cloisonne', seal: '', emissiveIntensity: 0.24,
  });
  crEastLower.position.set(17.18, 9.76, 3.5);
  crEastLower.rotation.y = Math.PI / 2;

  // 室内各层全部改用 0.20m FineVox 沉浸式体素艺术浮雕/壁画/雕塑呈现，彻底去除室内扁平文字牌匾！
  group.add(crEastUpper, crEastLower);

  const snowMesh = buildSnowCap(v, 4);
  const snowMid = buildSnowCap(vMid, 4);
  const snowUpper = buildSnowCap(vUpper, 4);
  group.add(snowMesh, snowMid, snowUpper);
  snowMeshes.push(snowMesh, snowMid, snowUpper);

  // 虚拟点光源描述：由 SkyAndLighting 全局 2 盏动态 PointLight 池统一接管，避免 6 盏常驻光源污染全部 PBR Shader
  const light = {
    position: new THREE.Vector3(512 + 34, 3 + 30, -70),
    color: new THREE.Color(0xffb84d),
    intensity: 0,
    distance: 175,
    decay: 1.35,
  };

  group.position.set(512, 3, -70);
  // 渲染分网（保 Uint16 索引压体积），碰撞合回同一 Vox 整体注册（保持单建筑语义零重叠）
  for (const [k, col] of vMid.m) v.m.set(k, col);
  for (const [k, col] of vUpper.m) v.m.set(k, col);
  collider.registerVox(v, 512, 3, -70);
  return { group, glowMat, light };
}

// ====== 2. 历下亭岛全岛实景园林群（已迁至精细建筑模块 lixia_island.js）======
function buildLixiaPavilion(solidMat, collider, snowMeshes, replacedIds = null) {
  return buildLixiaPavilionIsland(solidMat, collider, snowMeshes, replacedIds);
}

// ====== 3. 全部入口大门楼（已迁至数据驱动模块 js/gates.js，单点真值源）======
function buildAllGates(solidMat, collider, snowMeshes, replacedIds = null, addSurveyFallback = null) {
  return buildGates(solidMat, collider, snowMeshes, replacedIds, addSurveyFallback);
}

// ====== 4. 全部真实 OSM 园内桥梁（按 6 种大明湖真实桥型差异化建模：多孔石拱桥 / 平直石板桥 / 朱红木曲桥 / 遐园廊桥 / 双桥 / 单孔石拱桥）======
function buildBridges(solidMat, collider, snowMeshes, replacedIds = null) {
  const group = new THREE.Group();
  for (const b of BRIDGES) {
    if (replacedIds && (replacedIds.has(b.name) || replacedIds.has(`bridge:${b.name}`))) continue;
    const dx = b.x2 - b.x1, dz = b.z2 - b.z1;
    const span = Math.hypot(dx, dz);
    const len = Math.ceil(span);
    const scaleX = span / len;
    const angle = Math.atan2(dz, dx);
    const v = new Vox();
    const rawStyle = b.style || 'arch';
    // 按大明湖实景核对校准「七桥风月」「曾堤四桥」与「玉带桥」真实孔数与方孔/拱孔形制：
    // 鹊华桥(五孔联拱)、芙蓉桥(五孔方孔)、百花桥(三孔方孔)、凝雪桥(三孔方孔)、南丰桥(三孔白玉拱)、秋柳桥(三孔拱)、玉带桥(三孔拱)
    const isSquareMulti = b.name === '芙蓉桥' || b.name === '百花桥' || b.name === '凝雪桥';
    const isYuexiaWhiteBridge = Math.abs(b.x1 - 130) < 1.5 && Math.abs(b.z1 - (-331.1)) < 2.5;
    const style = b.name === '秋柳桥' || b.name === '南丰桥' || isSquareMulti ? 'multi_arch' : rawStyle;
    // 保证每座跨水桥至少 5m 宽（halfW >= 2），护栏外移至 ±halfW，留出至少 3m 净宽供行人顺畅通行！
    const halfW = Math.max(2, Math.floor(b.width / 2));
    const railOnly = new Vox();

    const numArches =
      style === 'multi_arch'
        ? b.name === '芙蓉桥'
          ? 7
          : b.name === '鹊华桥'
            ? 5
            : b.name === '秋柳桥' || b.name === '玉带桥' || b.name === '百花桥' || b.name === '凝雪桥' || b.name === '南丰桥'
              ? 3
              : len >= 34
                ? 3
                : 2
        : 1;

    const deckPos = [];
    const deckNor = [];
    const deckCol = [];
    const deckIdx = [];
    const pushDeckQuad = (x0, y0, x1, y1, z0, z1, hex) => {
      const c = new THREE.Color(hex);
      const base = deckPos.length / 3;
      const dx = x1 - x0, dy = y1 - y0;
      const l = Math.hypot(dx, dy) || 1;
      const nx = -dy / l, ny = dx / l;
      deckPos.push(x0, y0, z0, x0, y0, z1, x1, y1, z1, x1, y1, z0);
      deckNor.push(nx, ny, 0, nx, ny, 0, nx, ny, 0, nx, ny, 0);
      deckCol.push(c.r, c.g, c.b, c.r, c.g, c.b, c.r, c.g, c.b, c.r, c.g, c.b);
      deckIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };

    const isJiuquBridge = style === 'zigzag_wood';
    const isHuxiBridge = b.name === '湖西桥';
    const isYanboBridge = b.name === '烟波桥';
    const isLiuanBridge = b.name === '柳岸桥';
    const isRefinedWest = isRefinedWestArchBridge(b.name);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const exactTop = bridgeDeckHeight(b, t);
      const nextTop = bridgeDeckHeight(b, (i + 1) / len);
      // 下坡段也按较低端处理，避免结构体素穿过连续桥面。
      const y = Math.floor(Math.min(exactTop, nextTop) - 1);
      const deckHex = (isYuexiaWhiteBridge || isJiuquBridge)
        ? C.MARBLE
        : isHuxiBridge
          ? ((i & 1) ? 0xb4bec4 : 0x9da7ad)
          : ((i & 1) ? C.STONE : C.STONE_D);
      // 烟波桥实景细部：上下坡石阶前缘嵌黄色防滑条（B 区实景档案 09/10），与桥面齐平无缝拼接
      if (isYanboBridge && i >= 1 && i <= len - 2 && Math.abs(i - (len - 1) * 0.5) >= 1.5) {
        const splitTop = exactTop + (nextTop - exactTop) * 0.16;
        pushDeckQuad(i, exactTop + 0.02, i + 0.16, splitTop + 0.02, -halfW, halfW + 1, C.ROOF_GOLD);
        pushDeckQuad(i + 0.16, splitTop + 0.02, i + 1, nextTop + 0.02, -halfW, halfW + 1, deckHex);
      } else {
        pushDeckQuad(i, exactTop + 0.02, i + 1, nextTop + 0.02, -halfW, halfW + 1, deckHex);
      }
      if (isRefinedWest) continue;

      if (style === 'corridor') {
        v.box(i, y, -halfW, i, y, halfW, (x) => (x & 1) ? C.STONE : C.STONE_D);
        v.box(i, y - 1, -halfW, i, y - 1, halfW, C.STONE_D);
        v.set(i, y + 1, -halfW, C.RED_D).set(i, y + 1, halfW, C.RED_D);
        railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
        if (i % 4 === 0 || i === len - 1) {
          v.box(i, y + 1, -halfW, i, y + 4, -halfW, C.RED);
          v.box(i, y + 1, halfW, i, y + 4, halfW, C.RED);
        }
        v.box(i, y + 5, -halfW - 1, i, y + 5, halfW + 1, C.ROOF);
        v.box(i, y + 6, -halfW + 1, i, y + 6, halfW - 1, C.ROOF);
      } else if (style === 'twin_arch') {
        // 实景铁公祠双桥：双排四孔低平石板桥 + 灰砖分水桥墩 + 桥下水闸 + 低矮青石护栏
        v.box(i, y, -halfW, i, y, halfW, (x) => (x & 1) ? C.STONE : C.STONE_D);
        // 两端实心桥台 + 3 座分水石墩（均分四孔）
        const isAbutment = i <= 1 || i >= len - 2;
        const p1 = Math.round(len * 0.25);
        const p2 = Math.round(len * 0.50);
        const p3 = Math.round(len * 0.75);
        const isPier = i === p1 || i === p2 || i === p3;
        if (isAbutment) {
          v.box(i, -2, -halfW, i, y - 1, halfW, C.BRICK_D);
        } else if (isPier) {
          v.box(i, -2, -halfW, i, y - 1, halfW, C.BRICK_D);
        } else if (i > 1 && i < len - 2) {
          // 桥下调控水位木闸板（略低于桥面、半浸水面）
          v.box(i, -1, 0, i, y - 1, 0, C.WOOD_D);
        }
        // 低矮青石通栏 + 每 4m 一根汉白玉望柱
        v.set(i, y + 1, -halfW, C.STONE_D).set(i, y + 1, halfW, C.STONE_D);
        railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
        if (i % 4 === 0 || i === len - 1) {
          v.set(i, y + 1, -halfW, C.MARBLE).set(i, y + 1, halfW, C.MARBLE);
        }
      } else if (style === 'zigzag_wood') {
        // 九曲亭白石入水曲桥（按实景改为白石桥面 + 汉白玉栏柱，栏杆碰撞末端退让 6 格彻底让开九曲亭入口！）
        v.box(i, y, -halfW, i, y, halfW, (x) => (x & 1) ? C.MARBLE : C.STONE);
        v.box(i, y - 1, -halfW, i, y - 1, halfW, C.STONE_D);
        if (i < len - 6) {
          v.set(i, y + 1, -halfW, C.MARBLE).set(i, y + 1, halfW, C.MARBLE);
          railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
          if (i % 4 === 0) {
            v.set(i, y + 2, -halfW, C.STONE).set(i, y + 2, halfW, C.STONE);
            railOnly.set(i, y + 2, -halfW, 1).set(i, y + 2, halfW, 1);
            if (i > 1) {
              v.box(i, -2, -halfW, i, y - 2, -halfW, C.STONE_D);
              v.box(i, -2, halfW, i, y - 2, halfW, C.STONE_D);
            }
          }
        }
      } else if (style === 'flat_slab') {
        v.box(i, y, -halfW, i, y, halfW, (x) => (x & 1) ? C.STONE : C.STONE_D);
        // 桥面抬高（arch >= 2）的平板桥仅在两端岸侧保留实心桥台，桥下留出通航净空
        const raised = b.arch >= 2;
        if (!raised || t < 0.2 || t > 0.7) v.box(i, y - 1, -halfW, i, y - 1, halfW, C.STONE_D);
        if (i % 5 === 0) {
          v.set(i, y + 1, -halfW, C.STONE).set(i, y + 1, halfW, C.STONE);
          railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
        }
        if (raised && (i <= 1 || i >= len - 2)) {
          v.box(i, -2, -halfW, i, y - 1, halfW, C.STONE_D);
        }
        if (!raised && i > 3 && i < len - 3 && i % 10 === 0) {
          v.box(i - 1, -3, -halfW, i + 1, y - 2, -3, C.STONE_D);
          v.box(i - 1, -3, 2, i + 1, y - 2, halfW, C.STONE_D);
          railOnly.box(i - 1, -1, -halfW, i + 1, y - 1, -3, 1);
          railOnly.box(i - 1, -1, 2, i + 1, y - 1, halfW, 1);
        }
      } else if (style === 'multi_arch') {
        v.box(i, y, -halfW, i, y, halfW, (x) => (x & 1) ? C.STONE : C.STONE_D);
        const archPhase = (t * numArches) % 1;
        if (isSquareMulti) {
          if (y >= 2) v.box(i, y - 1, -halfW, i, y - 1, halfW, C.STONE_D);
        } else {
          const sinA = Math.sin(archPhase * Math.PI);
          if (sinA < 0.55 && y >= 1) {
            v.box(i, Math.max(0, y - 1), -halfW, i, y - 1, halfW, C.STONE_D);
          }
        }
        v.set(i, y + 1, -halfW, C.MARBLE).set(i, y + 1, halfW, C.MARBLE);
        railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
        if (i % 4 === 0) {
          v.set(i, y + 2, -halfW, C.MARBLE).set(i, y + 2, halfW, C.MARBLE);
          if (i % 8 === 0) v.set(i, y + 3, -halfW, C.GOLD).set(i, y + 3, halfW, C.GOLD);
          railOnly.set(i, y + 2, -halfW, 1).set(i, y + 2, halfW, 1);
        }
        let onPier = false;
        for (let k = 1; k < numArches; k++) {
          if (Math.abs(i - Math.round((k * len) / numArches)) === 0) {
            onPier = true;
            break;
          }
        }
        if (onPier) {
          v.box(i, -3, -halfW, i, y - 1, halfW, C.STONE_D);
          railOnly.box(i, -1, -halfW, i, y - 1, halfW, 1);
        }
      } else {
        const deckColFn = isYuexiaWhiteBridge
          ? C.MARBLE
          : isHuxiBridge
            ? (x) => ((x & 1) ? 0xb4bec4 : 0x9da7ad)
            : (x) => ((x & 1) ? C.STONE : C.STONE_D);
        v.box(i, y, -halfW, i, y, halfW, deckColFn);
        // 单孔石拱券：以平滑椭圆拱洞曲线掏空券下水面净空，两侧券肩实心顺接桥台，外沿勾勒清晰拱券石圈
        const u = (i + 0.5) / len;
        const sinArch = Math.sin(u * Math.PI);
        const archRise = b.arch || 1.2;
        // 湖西桥为平缓低拱、柳岸桥为小巧圆拱：拱洞顶点略高于常规系数，保证水面净空与拱券圆弧轮廓清晰
        const vaultPeak = isHuxiBridge
          ? Math.max(1.2, archRise + 0.65)
          : isLiuanBridge
            ? Math.max(1.1, archRise + 0.55)
            : Math.max(0.8, archRise + 0.35);
        const vaultY = Math.round(sinArch * vaultPeak);
        const ringHex = isYuexiaWhiteBridge
          ? C.STONE
          : isHuxiBridge
            ? 0xbec7cc
            : isYanboBridge
              ? C.MARBLE
              : isLiuanBridge
                ? C.STONE
                : C.BRICK;
        const abutmentHex = isYuexiaWhiteBridge
          ? C.STONE_D
          : isHuxiBridge
            ? 0x9aa4aa
            : isYanboBridge
              ? C.STONE_D
              : isLiuanBridge
                ? C.STONE_D
                : C.BRICK_D;
        if (i <= 1 || i >= len - 2) {
          // 两端实心青石桥台直入水下
          v.box(i, -2, -halfW, i, y - 1, halfW, abutmentHex);
        } else {
          // 券肩实心腹墙（拱顶上方至桥面下，靠近两端自然弯落入水形成完整圆弧拱洞）
          const spandrelLow = Math.max(0, vaultY);
          if (spandrelLow <= y - 1) {
            v.box(i, spandrelLow, -halfW, i, y - 1, halfW, abutmentHex);
          }
          // 两侧外立面加 1 格厚条石拱券圈，使侧面清晰呈现传统半月石拱轮廓
          const ringY = Math.max(0, Math.min(y - 1, vaultY));
          if (ringY <= y - 1) {
            v.set(i, ringY, -halfW, ringHex).set(i, ringY, halfW, ringHex);
          }
        }
        // 栏板：暗青石通栏，望柱严格左右对称且避开正中桥名牌匾；
        // 短跨桥仅两端桥头加柱头，避免 2m 高大白柱把短桥衬成碉堡。
        const distFromEnd = Math.min(i, len - 1 - i);
        const midDist = Math.abs(i - (len - 1) * 0.5);
        const postStep = isHuxiBridge || isYanboBridge ? 3 : 4;
        const isPost = distFromEnd === 0 || (distFromEnd % postStep === 0 && midDist >= 1.5);
        const railHex = isHuxiBridge
          ? 0x9aa6ad
          : isYanboBridge
            ? ((i & 1) ? C.STONE : C.BRICK) // 镂空长方栏板明暗交替节奏
            : isLiuanBridge
              ? C.STONE_D
              : C.STONE_D;
        const postHex = isPost
          ? (isHuxiBridge ? 0xc8d1d6 : isLiuanBridge ? C.STONE : C.MARBLE)
          : railHex;
        v.set(i, y + 1, -halfW, postHex).set(i, y + 1, halfW, postHex);
        railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
        if (isPost && (distFromEnd === 0 || len >= 20 || isYanboBridge)) {
          v.set(i, y + 2, -halfW, isHuxiBridge ? 0xc8d1d6 : C.MARBLE)
            .set(i, y + 2, halfW, isHuxiBridge ? 0xc8d1d6 : C.MARBLE);
          railOnly.set(i, y + 2, -halfW, 1).set(i, y + 2, halfW, 1);
        }
      }
    }
    // I 区实景：梅溪桥为全景区唯一带廊的桥——桥面一侧补卷棚顶四柱三开间观景木廊与长椅（不占主通道）
    if (b.name === '梅溪桥' && len >= 10) {
      const cStart = Math.max(2, Math.floor(len * 0.2));
      const cEnd = Math.min(len - 3, Math.floor(len * 0.8));
      const midY = Math.round(bridgeDeckHeight(b, 0.5));
      // 桥轴从北向南，局部 +Z 指西。四柱分三间，东半幅通行。
      const corrZ = halfW;
      const posts = new Set(Array.from({ length: 4 }, (_, j) => Math.round(cStart + j * (cEnd - cStart) / 3)));
      for (let i = cStart; i <= cEnd; i++) {
        if (posts.has(i)) {
          railOnly.box(i, midY + 1, corrZ, i, midY + 4, corrZ, 1);
          v.box(i, midY + 1, corrZ, i, midY + 4, corrZ, C.RED);
        }
        v.set(i, midY + 1, corrZ - 1, C.WOOD);
        railOnly.set(i, midY + 1, corrZ - 1, 1);
        v.box(i, midY + 5, corrZ - 1, i, midY + 5, corrZ + 1, C.ROOF);
        v.set(i, midY + 6, corrZ, C.BRICK);
      }
    }

    const bg = new THREE.Group();
    if (isRefinedWest) {
      bg.add(buildRefinedWestArchBridge(b, len, halfW, solidMat, railOnly));
    } else {
      bg.add(v.mesh(solidMat, 0.025));
    }
    if (deckPos.length > 0) {
      const dGeo = new THREE.BufferGeometry();
      dGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckPos, 3));
      dGeo.setAttribute('normal', new THREE.Float32BufferAttribute(deckNor, 3));
      dGeo.setAttribute('color', new THREE.Float32BufferAttribute(deckCol, 3));
      dGeo.setIndex(deckIdx);
      const dMesh = new THREE.Mesh(dGeo, solidMat);
      dMesh.name = 'BridgeDeck';
      dMesh.receiveShadow = true;
      bg.add(dMesh);

      const deckSnow = createLazySnowMesh(() => {
        const sPos = new Float32Array(deckPos.length);
        const sNor = new Float32Array(deckNor.length);
        const sCol = new Float32Array(deckCol.length);
        for (let vi = 0; vi < deckPos.length; vi += 3) {
          const isTop = deckNor[vi + 1] > 0.4;
          sPos[vi] = deckPos[vi];
          sPos[vi + 1] = deckPos[vi + 1] + (isTop ? 0.065 : 0.0);
          sPos[vi + 2] = deckPos[vi + 2];
          sNor[vi] = deckNor[vi];
          sNor[vi + 1] = deckNor[vi + 1];
          sNor[vi + 2] = deckNor[vi + 2];
          const tone = hash(Math.floor(deckPos[vi]), Math.floor(deckPos[vi + 2]), 13) < 0.5 ? 0.96 : 0.91;
          sCol[vi] = tone * 0.96;
          sCol[vi + 1] = tone * 0.985;
          sCol[vi + 2] = Math.min(1.0, tone * 1.02);
        }
        const sIdx = [];
        for (let ti = 0; ti + 2 < deckIdx.length; ti += 3) {
          const a = deckIdx[ti], b2 = deckIdx[ti + 1], c = deckIdx[ti + 2];
          if (deckNor[a * 3 + 1] > 0.4 && deckNor[b2 * 3 + 1] > 0.4 && deckNor[c * 3 + 1] > 0.4) {
            sIdx.push(a, b2, c);
          }
        }
        const sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
        sg.setAttribute('normal', new THREE.BufferAttribute(sNor, 3));
        sg.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
        sg.setIndex(sIdx);
        sg.computeBoundingBox();
        sg.computeBoundingSphere();
        return sg;
      });
      bg.add(deckSnow);
      snowMeshes.push(deckSnow);
    }
    if (!isRefinedWest) {
      const snow = buildSnowCap(v, 2);
      bg.add(snow);
      snowMeshes.push(snow);
    }

    // 七桥风月与玉带桥栏板中段双面汉白玉桥名刻石
    const NAMED_BRIDGES = new Set(['鹊华桥', '芙蓉桥', '秋柳桥', '百花桥', '梅溪桥', '水西桥', '湖西桥', '北池桥', '玉带桥', '柳岸桥', '烟波桥']);
    if (NAMED_BRIDGES.has(b.name)) {
      const westPlaque = getWestArchPlaqueConfig(b.name);
      const midY = westPlaque
        ? bridgeDeckHeight(b, 0.5) + westPlaque.yOffset
        : Math.round(1.0 + b.arch) + 1.5;
      const plaqueOpts = westPlaque
        ? {
          title: b.name,
          width: westPlaque.width,
          height: westPlaque.height,
          bgColor: westPlaque.bgColor,
          borderColor: westPlaque.borderColor,
          textColor: westPlaque.textColor,
          seal: '',
        }
        : {
          title: b.name,
          width: 2.6,
          height: 0.9,
          bgColor: '#dfd9cc',
          borderColor: '#9a9282',
          textColor: '#2d241c',
          seal: '',
        };
      const plaqueOffsetZ = westPlaque ? 0.07 : 0.18;
      const plaqueA = createSignboard(plaqueOpts);
      plaqueA.position.set(len * 0.5, midY, halfW + 1 + plaqueOffsetZ);
      const plaqueB = createSignboard(plaqueOpts);
      plaqueB.position.set(len * 0.5, midY, -halfW - plaqueOffsetZ);
      plaqueB.rotation.y = Math.PI;
      bg.add(plaqueA, plaqueB);
    }

    // 体素桥面横向中心在局部 z=0.5；对齐定位线后再沿桥轴缩放到实际跨长。
    bg.position.set(b.x1 + 0.5 * Math.sin(angle), 0, b.z1 - 0.5 * Math.cos(angle));
    bg.rotation.y = -angle;
    bg.scale.x = scaleX;
    if (collider) collider.registerVox(railOnly, bg.position.x, 0, bg.position.z, -angle, scaleX);
    group.add(bg);
  }
  return group;
}

// ====== 5. 精雕 3D 双层古风「明湖画舫 / 鹊华画舫」大游船（可登船乘坐环游大明湖，100% 纯开阔深水航线！）======
function buildCruiseBoat(solidMat, boatTitle = '明湖画舫', scale = 0.85, rideId = 'cruise_main', seatCapacity = 10, snowMeshes = null) {
  const v = new Vox(), glow = new Vox();
  // 1) 宽阔船体（长 24 格 x∈[-11,12]，宽 9 格 z∈[-4,4]）
  v.box(-10, 0, -4, 10, 1, 4, C.WOOD_D);
  v.box(-11, 1, -3, 11, 2, 3, C.WOOD);
  // 尖翘船头 + 金色昂扬龙头雕饰
  v.box(11, 1, -2, 12, 2, 2, C.WOOD);
  v.box(12, 2, -1, 13, 3, 1, C.RED);
  v.box(13, 3, 0, 14, 5, 0, C.GOLD); // 金龙头
  v.set(14, 5, -1, C.GOLD).set(14, 5, 1, C.GOLD);
  // 船尾翘尾 + 船舵
  v.box(-12, 1, -2, -11, 2, 2, C.WOOD_D);
  v.box(-12, 3, -1, -12, 4, 1, C.RED);

  // 2) 一层甲板木地板 + 四周朱红雕花护栏 + 舱内木座椅
  v.box(-10, 2, -4, 10, 2, 4, C.WOOD_L);
  for (let x = -10; x <= 10; x++) {
    if ((x & 1) === 0) v.set(x, 3, -4, C.RED).set(x, 3, 4, C.RED);
  }
  for (const x of [-6, -2, 2, 6]) {
    v.box(x, 3, -3, x, 6, -3, C.RED);
    v.box(x, 3, 3, x, 6, 3, C.RED);
    v.set(x, 6, -4, C.GOLD).set(x, 6, 4, C.GOLD); // 斗拱
    // 两侧挂暖红宫灯
    glow.set(x, 5, -4, C.LANTERN).set(x, 5, 4, C.LANTERN);
  }
  // 一层船舱内木长凳
  v.box(-5, 3, -2, 5, 3, -2, C.WOOD).box(-5, 3, 2, 5, 3, 2, C.WOOD);

  // 3) 二层重檐飞檐观景甲板（带露天护栏 + 雕花宝顶阁楼，团团可登船站在船头/二层赏景！）
  v.box(-8, 7, -4, 8, 7, 4, C.ROOF);
  v.box(-6, 8, -3, 6, 8, 3, C.WOOD_L); // 二层观景台地板
  for (let x = -6; x <= 6; x += 2) v.set(x, 9, -3, C.RED_D).set(x, 9, 3, C.RED_D);
  for (const x of [-4, 0, 4]) {
    v.box(x, 9, -2, x, 11, -2, C.RED);
    v.box(x, 9, 2, x, 11, 2, C.RED);
  }
  // 顶部重檐歇山飞檐屋顶 + 金脊
  v.box(-6, 12, -3, 6, 12, 3, C.ROOF);
  v.box(-5, 13, -2, 5, 13, 2, C.ROOF);
  v.box(-3, 14, -1, 3, 14, 1, C.ROOF_COPPER);
  v.box(-2, 15, 0, 2, 15, 0, C.GOLD);
  v.set(-6, 13, -3, C.ROOF_GOLD).set(6, 13, -3, C.ROOF_GOLD).set(-6, 13, 3, C.ROOF_GOLD).set(6, 13, 3, C.ROOF_GOLD);

  // 船头与二层灯笼
  glow.set(11, 4, -2, C.LANTERN).set(11, 4, 2, C.LANTERN);
  glow.set(-6, 11, -3, C.GLOW_WARM).set(6, 11, -3, C.GLOW_WARM);
  glow.set(-6, 11, 3, C.GLOW_WARM).set(6, 11, 3, C.GLOW_WARM);

  const group = new THREE.Group();
  const bodyMesh = v.mesh(solidMat, 0.025);
  bodyMesh.scale.setScalar(scale);
  bodyMesh.position.set(0, -0.3, 0);
  group.add(bodyMesh);

  if (snowMeshes) {
    const roofSnow = buildSnowCap(v, 7);
    roofSnow.scale.setScalar(scale);
    roofSnow.position.set(0, -0.3, 0);
    group.add(roofSnow);
    snowMeshes.push(roofSnow);
  }

  const glowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: new THREE.Color(0xff7733),
    emissiveIntensity: 1.2,
  });
  const glowMesh = glow.mesh(glowMat, 0.01);
  glowMesh.scale.setScalar(scale);
  glowMesh.position.set(0, -0.3, 0);
  group.add(glowMesh);

  // 船头 2K 牌匾
  const sign = createSignboard({ title: boatTitle, width: 3.4 * (scale / 0.85), height: 1.2 * (scale / 0.85), bgColor: '#3a1410' });
  sign.position.set(5.4 * (scale / 0.85), 5.6 * (scale / 0.85), 0);
  sign.rotation.y = Math.PI / 2;
  group.add(sign);

  const sRatio = scale / 0.85;
  const deckAnchor = new THREE.Object3D();
  deckAnchor.position.set(6.8 * sRatio, 2.35 * sRatio, 0);
  group.add(deckAnchor);

  // 多舱位观景锚点（一层船头 / 一层画舱 / 二层飞檐露天甲板，支持 8~10 人同船赏景！）
  const seatDefs = seatCapacity >= 10
    ? [
        { x: 7.4, y: 2.35, z: -1.45, yawOff: Math.PI / 2, sitting: false, label: '一层船头左舷' },
        { x: 7.4, y: 2.35, z: 1.45, yawOff: Math.PI / 2, sitting: false, label: '一层船头右舷' },
        { x: 2.2, y: 7.35, z: -1.55, yawOff: Math.PI / 2, sitting: false, label: '二层前甲板左' },
        { x: 2.2, y: 7.35, z: 1.55, yawOff: Math.PI / 2, sitting: false, label: '二层前甲板右' },
        { x: -2.2, y: 7.35, z: -1.55, yawOff: Math.PI / 2, sitting: false, label: '二层后甲板左' },
        { x: -2.2, y: 7.35, z: 1.55, yawOff: Math.PI / 2, sitting: false, label: '二层后甲板右' },
        { x: 2.0, y: 2.85, z: -1.65, yawOff: Math.PI, sitting: true, label: '一层画舱左前座' },
        { x: 2.0, y: 2.85, z: 1.65, yawOff: 0, sitting: true, label: '一层画舱右前座' },
        { x: -2.2, y: 2.85, z: -1.65, yawOff: Math.PI, sitting: true, label: '一层画舱左后座' },
        { x: -2.2, y: 2.85, z: 1.65, yawOff: 0, sitting: true, label: '一层画舱右后座' },
      ]
    : [
        { x: 7.2, y: 2.35, z: -1.35, yawOff: Math.PI / 2, sitting: false, label: '一层船头左舷' },
        { x: 7.2, y: 2.35, z: 1.35, yawOff: Math.PI / 2, sitting: false, label: '一层船头右舷' },
        { x: 2.1, y: 7.35, z: -1.45, yawOff: Math.PI / 2, sitting: false, label: '二层前甲板左' },
        { x: 2.1, y: 7.35, z: 1.45, yawOff: Math.PI / 2, sitting: false, label: '二层前甲板右' },
        { x: -2.1, y: 7.35, z: -1.45, yawOff: Math.PI / 2, sitting: false, label: '二层后甲板左' },
        { x: -2.1, y: 7.35, z: 1.45, yawOff: Math.PI / 2, sitting: false, label: '二层后甲板右' },
        { x: 0.0, y: 2.85, z: -1.55, yawOff: Math.PI, sitting: true, label: '一层画舱左座' },
        { x: 0.0, y: 2.85, z: 1.55, yawOff: 0, sitting: true, label: '一层画舱右座' },
      ];

  const seatAnchors = seatDefs.map((sd) => {
    const a = new THREE.Object3D();
    a.position.set(sd.x * sRatio, sd.y * sRatio, sd.z * sRatio);
    group.add(a);
    return { anchor: a, ...sd };
  });
  const _tmpPos = new THREE.Vector3();

  const state = {
    id: rideId,
    name: boatTitle,
    group,
    glowMat,
    x: 60,
    z: -120,
    yaw: 0,
    speed: 6.2,
    seatCount: seatAnchors.length,
    getDeckWorldPos(outVec) {
      deckAnchor.getWorldPosition(outVec);
      return outVec;
    },
    getSeatLabel(seatIndex) {
      return seatAnchors[((seatIndex % seatAnchors.length) + seatAnchors.length) % seatAnchors.length].label;
    },
    getSeatWorldPose(seatIndex, out) {
      const s = seatAnchors[((seatIndex % seatAnchors.length) + seatAnchors.length) % seatAnchors.length];
      s.anchor.getWorldPosition(_tmpPos);
      out.x = _tmpPos.x;
      out.y = _tmpPos.y;
      out.z = _tmpPos.z;
      out.yaw = state.yaw + s.yawOff;
      out.pitch = 0;
      out.roll = 0;
      out.sitting = s.sitting;
      return true;
    },
    registerRide(registry, collider) {
      if (!registry) return;
      registry.register({
        id: rideId,
        kind: 'cruise',
        name: boatTitle,
        seatCount: seatAnchors.length,
        interactRadius: 24,
        deterministicRemoteSnap: true,
        supportsSeatSwitch: true,
        getInteractAnchor(px, _py, pz) {
          const dist = Math.hypot(px - state.x, pz - state.z);
          return {
            x: state.x,
            y: 2.2,
            z: state.z,
            dist,
            promptLabel: `按 E 键登上双层「${boatTitle}」（${seatAnchors.length} 座可多人同游）`,
            actionLabel: '登画舫',
          };
        },
        getSeatPose: (seatIndex, out) => state.getSeatWorldPose(seatIndex, out),
        getSeatLabel: (seatIndex) => state.getSeatLabel(seatIndex),
        getSpeed: () => state.speed,
        getExitPos(_seatIndex, cur) {
          for (let r = 4; r <= 16; r += 3) {
            for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
              const nx = cur.x + Math.cos(a) * r;
              const nz = cur.z + Math.sin(a) * r;
              const t = sampleTerrain(nx, nz);
              if (!t.isWater && (!collider || !collider.collidesBox(nx, t.height + 0.1, nz, 0.4, 1.4))) {
                return { x: nx, y: t.height, z: nz, swimming: false };
              }
            }
          }
          return { x: cur.x, y: -0.35, z: cur.z, swimming: true };
        },
      });
    },
  };
  return state;
}

export function buildAllLandmarks(scene, solidMat, collider, snowMeshes, replacedIds = null, addSurveyFallback = null) {
  const skipChaoran = !!(replacedIds && (replacedIds.has('chaoran_tower') || replacedIds.has('chaoran') || replacedIds.has('超然楼')));
  const chaoran = buildChaoranPavilion(solidMat, collider, snowMeshes, skipChaoran);
  scene.add(chaoran.group);

  const lixia = buildLixiaPavilion(solidMat, collider, snowMeshes, replacedIds);
  scene.add(lixia.group);

  const gates = buildAllGates(solidMat, collider, snowMeshes, replacedIds, addSurveyFallback);
  scene.add(gates.group);

  const bridges = buildBridges(solidMat, collider, snowMeshes, replacedIds);
  scene.add(bridges);

  const mainSpline = buildCatmullSpline(CRUISE_MAIN_PATH, 560);
  const eastSpline = buildCatmullSpline(CRUISE_EAST_PATH, 280);

  const cruise = buildCruiseBoat(solidMat, '明湖画舫', 0.85, 'cruise_main', 10, snowMeshes);
  cruise.group.userData.noStaticBatch = true;
  scene.add(cruise.group);

  const eastCruise = buildCruiseBoat(solidMat, '鹊华画舫', 0.68, 'cruise_east', 8, snowMeshes);
  eastCruise.speed = 5.0;
  eastCruise.group.userData.noStaticBatch = true;
  scene.add(eastCruise.group);

  const updateSingleCruise = (boat, spline, dist, t, minClearance) => {
    const s = spline.sample(dist);
    let cx = s.x, cz = s.z;
    // 双重水深保险：若水岸有符号距离低于阈值，自动沿深水梯度推离，100% 物理级杜绝触岸！
    const wd = getWaterSignedDist(cx, cz);
    if (wd < minClearance) {
      const push = getWaterPushDir(cx, cz);
      cx += push.x * (minClearance - wd);
      cz += push.z * (minClearance - wd);
    }
    boat.x = cx;
    boat.z = cz;
    boat.yaw = s.yaw;
    boat.group.position.set(cx, 0.05 + Math.sin(t * 2.1) * 0.07, cz);
    boat.group.rotation.set(Math.sin(t * 1.6) * 0.015, s.yaw, Math.cos(t * 1.9) * 0.018);
    boat.group.updateMatrixWorld(true);
  };

  const update = (t, nightFactor) => {
    updateSingleCruise(cruise, mainSpline, t * cruise.speed, t, 12.0);
    updateSingleCruise(eastCruise, eastSpline, t * eastCruise.speed, t, 10.5);

    const lan = 0.25 + nightFactor * 1.6;
    lixia.glowMat.emissiveIntensity = 0.10 + nightFactor * 1.55;
    if (lixia.windowGlowMat) {
      lixia.windowGlowMat.emissiveIntensity = nightFactor > 0.05 ? Math.pow(nightFactor, 1.35) * 0.95 : 0;
    }
    gates.glowMat.emissiveIntensity = lan;
    cruise.glowMat.emissiveIntensity = lan * 1.1;
    eastCruise.glowMat.emissiveIntensity = lan * 1.1;
  };

  // 初始化首帧画舫深水坐标，避免 update 前停留在原点 (0,0,0) 与历下亭重叠
  updateSingleCruise(cruise, mainSpline, 0, 0, 12.0);
  updateSingleCruise(eastCruise, eastSpline, 0, 0, 10.5);

  return { chaoran, lixia, gates, cruise, eastCruise, cruises: [cruise, eastCruise], update };
}
