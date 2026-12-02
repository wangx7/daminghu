// 大明湖核心体素地标建筑库（4.0 精修版）：
// 1. 超然楼 2.0：东西双面宏伟汉白玉御道石阶 + 实心雕花楼体 + 7层宽敞室外环绕观景走廊 + 斗拱吻兽
// 2. 历下亭 2.0：舒展八角重檐翘角 + 金葫芦宝顶 + 亭内石桌茶具 + 杜甫名联
// 3. 大明湖正南门七楼大牌坊（面向正南迎客！正反双面蓝底金字「大明湖」+ 迎客亭房 + 石狮花坛）
// 4. 北门 / 东门 / 老东门 + 真实 OSM 跨水桥梁 + 巡航画舫
import * as THREE from 'three';
import { Vox } from './voxel/vox.js';
import {
  BRIDGES, CRUISE_MAIN_PATH, CRUISE_EAST_PATH, buildCatmullSpline, getWaterSignedDist, getWaterPushDir, sampleTerrain,
} from './map_data.js';
import { buildSnowCap, createSignboard } from './collider.js';
import { buildGates } from './gates.js';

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
  ROOF: 0x3b444d,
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

// 超然楼各层各面掐丝景泰蓝铜匾配置表（严格遵循实景“明五暗七、六重飞檐 + 东西抱厦”规制与陡匾俯角，100% 零遮挡、零穿模）
// 方位说明：east(+X) 朝东侧迎宾大广场（主打卡正面），west(-X) 朝大明湖主湖面；Vox 单格占 [x, x+1]，中心轴在 z = 0.5
const CHAORAN_PLAQUES = [
  // 顶层（第 6 重歇山主檐正下，全楼最高主匾，微前倾陡匾让广场与湖面仰视一览无余）
  { face: 'east',  y: 44.55, offset: 10.38, w: 7.0, h: 2.35, tilt: 0.14, title: '超然楼' },
  { face: 'west',  y: 44.55, offset: -9.38, w: 7.0, h: 2.35, tilt: 0.14, title: '超然楼' },
  // 中层（第 3 重正檐明间挑枋下，明湖新八景核心题名）
  { face: 'east',  y: 25.15, offset: 11.24, w: 6.6, h: 2.15, tilt: 0.12, title: '超然致远' },
  { face: 'west',  y: 25.15, offset: -10.24, w: 6.6, h: 2.15, tilt: 0.12, title: '湖光山色' },
  // 底层东西前出抱厦正门额枋下（迎宾主入口大铜匾，上贴 y=14 挑檐下缘、下留 y=8..11.52 完整抱柱联位，零遮挡！）
  { face: 'east',  y: 12.68, offset: 17.34, w: 7.2, h: 2.16, tilt: 0.08, title: '超然楼' },
  { face: 'west',  y: 12.68, offset: -16.34, w: 7.0, h: 2.14, tilt: 0.08, title: '超然楼' },
];

// ====== 1. 超然楼 4.0（1:1 复刻铜金瓦六重檐 + 东西抱厦 + 掐丝景泰蓝陡匾 + 东西双面抱柱名联零遮挡）======
function buildChaoranPavilion(solidMat, collider, snowMeshes) {
  const v = new Vox();
  const glow = new Vox();

  // 1) 宽阔双层汉白玉须弥座高台基（贴合 OSM 真实基底：南北 Z: -22..22，东西 X: -18..19，东侧伸向百米迎宾大广场！）
  v.box(-18, 0, -22, 19, 2, 22, (x, y, z) => ((x + z) & 1) ? C.STONE : C.STONE_D);
  v.box(-16, 3, -20, 17, 6, 20, C.MARBLE);
  // 台基四周汉白玉莲花头望柱栏杆（东西御道主阶梯与南北副阶梯口留空畅通）
  for (let z = -22; z <= 22; z += 2) {
    if (Math.abs(z) > 6) {
      v.set(-18, 3, z, C.MARBLE).set(19, 3, z, C.MARBLE);
      if (Math.abs(z) <= 20) v.set(-16, 7, z, C.MARBLE).set(17, 7, z, C.MARBLE);
    }
  }
  for (let x = -18; x <= 19; x += 2) {
    if (Math.abs(x) > 4) {
      v.set(x, 3, -22, C.MARBLE).set(x, 3, 22, C.MARBLE);
      if (x >= -16 && x <= 17) v.set(x, 7, -20, C.MARBLE).set(x, 7, 20, C.MARBLE);
    }
  }
  // 台基边缘暖光洗墙地灯带
  for (let z = -20; z <= 20; z += 4) {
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

  // 2) 一层宽大外延裙房（第 1 重正檐）+ 东西中轴前出抱厦迎宾门厅
  {
    const rx = 13, rz = 18;
    const y0 = 7, yTop = 12;
    v.box(-rx, y0, -rz, rx, y0, rz, (x, y, z) => ((x + z) & 1) ? C.WOOD : C.WOOD_L);
    v.box(-rx + 2, y0 + 1, -rz + 3, rx - 2, yTop, rz - 3, (x, y, z) => {
      const onWall = Math.abs(x) === rx - 2 || Math.abs(z) === rz - 3;
      if (!onWall) return C.WOOD_D;
      if (y === yTop) return C.GOLD;
      // 东西正门中轴留出深邃铜门门厅意象
      if (Math.abs(z) <= 2 && Math.abs(x) === rx - 2 && y <= yTop - 1) return C.WOOD_D;
      if (y > y0 + 1 && y < yTop && ((x + z) % 2 === 0)) return C.WIN_DARK;
      return C.RED;
    });
    // 东西中轴前出抱厦门厅（东柱 x=16 占 [16,17]，西柱 x=-16 占 [-16,-15]，正中 z=-2..2 留 5m 净宽迎宾口）
    v.box(-16, y0, -9, 16, y0, 9, C.STONE);
    for (const pz of [-9, -6, -3, 3, 6, 9]) {
      v.box(16, y0 + 1, pz, 16, yTop, pz, C.RED);
      v.box(-16, y0 + 1, pz, -16, yTop, pz, C.RED);
    }
    // 抱厦柱顶铜雕额枋横梁（承托底层「超然楼」大铜匾）
    v.box(16, yTop, -9, 16, yTop, 9, C.GOLD);
    v.box(-16, yTop, -9, -16, yTop, 9, C.GOLD);

    // 一层外圈铜红廊柱与斗拱
    for (let z = -rz; z <= rz; z += 3) {
      if (Math.abs(z) > 9) {
        v.box(-rx, y0 + 1, z, -rx, yTop, z, C.RED).box(rx, y0 + 1, z, rx, yTop, z, C.RED);
        v.set(-rx - 1, yTop, z, C.GOLD).set(rx + 1, yTop, z, C.GOLD);
      }
    }
    for (let x = -rx; x <= rx; x += 3) {
      v.box(x, y0 + 1, -rz, x, yTop, -rz, C.RED).box(x, y0 + 1, rz, x, yTop, rz, C.RED);
      v.set(x, yTop, -rz - 1, C.GOLD).set(x, yTop, rz + 1, C.GOLD);
    }
    for (let z = -rz + 4; z <= rz - 4; z += 2) {
      if (Math.abs(z) <= 2) continue;
      glow.box(-rx + 2, y0 + 2, z, -rx + 2, yTop - 1, z, C.GLOW_WARM);
      glow.box(rx - 2, y0 + 2, z, rx - 2, yTop - 1, z, C.GLOW_WARM);
    }
    // 一层宽大裙房铜瓦飞檐（第 1 重正檐）
    for (let step = 0; step < 2; step++) {
      const erx = rx + 3 - step * 2;
      const erz = rz + 3 - step * 2;
      const ry = yTop + 1 + step;
      for (let x = -erx; x <= erx; x++) {
        for (let z = -erz; z <= erz; z++) {
          if (step === 0 && Math.abs(x) < erx - 2 && Math.abs(z) < erz - 2) continue;
          const isCorner = Math.abs(x) >= erx - 1 && Math.abs(z) >= erz - 1;
          const isTip = Math.abs(x) === erx && Math.abs(z) === erz;
          const dy = isTip ? 2 : (isCorner ? 1 : 0);
          v.set(x, ry + dy, z, isCorner ? C.ROOF_GOLD : C.ROOF_COPPER);
          if (step === 0 && (Math.abs(x) === erx || Math.abs(z) === erz) && Math.abs(z) > 9) {
            glow.set(x, ry + dy - 1, z, C.GLOW_GOLD);
          }
        }
      }
    }
    // 东西前出抱厦铜瓦飞檐（正中明间 z=-4..4 檐口微起翘 1 格且灯带随檐上移，100% 避让大铜匾不穿模！）
    for (let z = -10; z <= 10; z++) {
      const centerLift = Math.abs(z) <= 4 ? 1 : 0;
      const isEnd = Math.abs(z) === 10;
      v.box(13, yTop + 1 + centerLift, z, 18, yTop + 1 + centerLift + (isEnd ? 1 : 0), z, isEnd ? C.ROOF_GOLD : C.ROOF_COPPER);
      v.box(-18, yTop + 1 + centerLift, z, -13, yTop + 1 + centerLift + (isEnd ? 1 : 0), z, isEnd ? C.ROOF_GOLD : C.ROOF_COPPER);
      if (Math.abs(z) <= 9) {
        v.box(13, yTop + 2, z, 17, yTop + 2, z, C.ROOF_GOLD);
        v.box(-17, yTop + 2, z, -13, yTop + 2, z, C.ROOF_GOLD);
      }
      glow.set(18, yTop + centerLift + (Math.abs(z) <= 4 ? 1 : 0), z, C.GLOW_GOLD);
      glow.set(-18, yTop + centerLift + (Math.abs(z) <= 4 ? 1 : 0), z, C.GLOW_GOLD);
    }
  }

  // 3) 中部四层腰檐主阁（第 2..5 重正檐：fi = 0..3，适度收分 eave=2 保证即使走到石阶脚下 25m 近距仰视也 0 遮挡！）+ 顶层高敞观景主阁
  const upperFloors = [
    { y0: 15, h: 6, rx: 10, rz: 14, eave: 2, hasWaistEave: true },
    { y0: 21, h: 6, rx: 9,  rz: 13, eave: 2, hasWaistEave: true, hasMidPlaque: true },
    { y0: 27, h: 6, rx: 9,  rz: 12, eave: 2, hasWaistEave: true },
    { y0: 33, h: 6, rx: 8,  rz: 11, eave: 2, hasWaistEave: true },
    { y0: 39, h: 7, rx: 8,  rz: 10, eave: 0, hasWaistEave: false }, // 顶层 y=39..45 直承 y=46 大歇山顶，留出 2m 宽室外环绕观景廊！
  ];

  for (let fi = 0; fi < upperFloors.length; fi++) {
    const f = upperFloors[fi];
    const yTop = f.y0 + f.h - 1;
    const crx = fi === 4 ? 5 : f.rx - 2; // 顶层退缩核心墙至 ±5，留出宽敞无阻 360° 观景平座回廊
    const crz = f.rz - 3;

    v.box(-f.rx, f.y0, -f.rz, f.rx, f.y0, f.rz, (x, y, z) => ((x + z) & 1) ? C.WOOD : C.WOOD_L);

    v.box(-crx, f.y0 + 1, -crz, crx, yTop, crz, (x, y, z) => {
      const onWall = Math.abs(x) === crx || Math.abs(z) === crz;
      if (!onWall) return C.WOOD_D;
      if (y === yTop) return C.GOLD;
      if (y > f.y0 + 1 && y < yTop && (((x + z) % 2) === 0)) return C.WIN_DARK;
      return C.RED;
    });

    // 平座铜雕栏杆与外圈红铜檐柱 + 鎏金斗拱
    for (let x = -f.rx; x <= f.rx; x++) {
      if ((x & 1) === 0 || Math.abs(x) === f.rx) {
        v.set(x, f.y0 + 1, -f.rz, C.ROOF_COPPER).set(x, f.y0 + 1, f.rz, C.ROOF_COPPER);
      }
      if (Math.abs(x) % 3 === 0 || Math.abs(x) === f.rx) {
        v.box(x, f.y0 + 1, -f.rz, x, yTop, -f.rz, C.RED);
        v.box(x, f.y0 + 1, f.rz, x, yTop, f.rz, C.RED);
        v.set(x, yTop, -f.rz - 1, C.GOLD).set(x, yTop, f.rz + 1, C.GOLD);
      }
    }
    for (let z = -f.rz; z <= f.rz; z++) {
      if ((z & 1) === 0 || Math.abs(z) === f.rz) {
        v.set(-f.rx, f.y0 + 1, z, C.ROOF_COPPER).set(f.rx, f.y0 + 1, z, C.ROOF_COPPER);
      }
      if (Math.abs(z) % 3 === 0 || Math.abs(z) === f.rz) {
        v.box(-f.rx, f.y0 + 1, z, -f.rx, yTop, z, C.RED);
        v.box(f.rx, f.y0 + 1, z, f.rx, yTop, z, C.RED);
        v.set(-f.rx - 1, yTop, z, C.GOLD).set(f.rx + 1, yTop, z, C.GOLD);
      }
    }

    for (let x = -crx + 1; x <= crx - 1; x += 2) {
      glow.box(x, f.y0 + 2, -crz, x, yTop - 1, -crz, C.GLOW_WARM);
      glow.box(x, f.y0 + 2, crz, x, yTop - 1, crz, C.GLOW_WARM);
    }
    for (let z = -crz + 1; z <= crz - 1; z += 2) {
      glow.box(-crx, f.y0 + 2, z, -crx, yTop - 1, z, C.GLOW_WARM);
      glow.box(crx, f.y0 + 2, z, crx, yTop - 1, z, C.GLOW_WARM);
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
            if (Math.abs(x) < rx - 2 && Math.abs(z) < rz - 2 && step === 0) continue;
            // 中层挂匾处（fi=1，正中 z=-3..3）檐口微起翘 1 格，保证广场与湖面仰视「超然致远 / 湖光山色」完全无遮挡！
            const plaqueLift = (f.hasMidPlaque && step === 0 && Math.abs(x) >= rx - 1 && Math.abs(z) <= 3) ? 1 : 0;
            const isCorner = Math.abs(x) >= rx - 1 && Math.abs(z) >= rz - 1;
            const isTip = Math.abs(x) === rx && Math.abs(z) === rz;
            const dy = (isTip ? 2 : (isCorner ? 1 : 0)) + plaqueLift;
            v.set(x, ry + dy, z, isCorner ? C.ROOF_GOLD : C.ROOF_COPPER);
            if (step === 0 && (Math.abs(x) === rx || Math.abs(z) === rz)) {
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

  // 4) 第 6 重正檐：顶层南北向长正脊大歇山铜金瓦屋顶（y=46..52，四角飞檐高翘、正中明间微挑露匾、南北山花悬鱼博风！）
  {
    // 大歇山宽阔挑檐底层（rx=11, rz=14，正中 z=-3..3 微挑高 1 格露出顶层「超然楼」主匾）
    for (let x = -11; x <= 11; x++) {
      for (let z = -14; z <= 14; z++) {
        const isCorner = Math.abs(x) >= 10 && Math.abs(z) >= 13;
        const isTip = Math.abs(x) === 11 && Math.abs(z) === 14;
        const plaqueLift = (Math.abs(x) >= 10 && Math.abs(z) <= 3) ? 1 : 0;
        const dy = (isTip ? 2 : (isCorner ? 1 : 0)) + plaqueLift;
        v.set(x, 46 + dy, z, isCorner ? C.ROOF_GOLD : C.ROOF_COPPER);
        if (Math.abs(x) === 11 || Math.abs(z) === 14) {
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
      v.box(-rx, 46 + step, -rz, rx, 46 + step, rz, step === 5 ? C.ROOF_GOLD : C.ROOF_COPPER);
      glow.set(-rx, 46 + step, -rz, C.GLOW_GOLD).set(rx, 46 + step, -rz, C.GLOW_GOLD);
      glow.set(-rx, 46 + step, rz, C.GLOW_GOLD).set(rx, 46 + step, rz, C.GLOW_GOLD);
    }
    v.box(-1, 52, -7, 1, 52, 7, C.GOLD);
    v.set(0, 53, -7, C.GOLD).set(0, 53, 7, C.GOLD); // 南北两端鎏金大鸱吻
    v.box(0, 53, -1, 0, 55, 1, C.GOLD);             // 中央宝葫芦刹顶
    glow.box(0, 53, -6, 0, 53, 6, C.GLOW_WARM);
    glow.set(0, 56, 0, C.GLOW_WARM);
  }

  // 为每块景泰蓝铜匾生成贴合檐柱与斗拱的铜木承匾托枋（绝不悬空、绝不凸出匾面）
  // 顶层主匾承托斗拱枋 (x = 9..10 / -9..-8, y = 44..45)
  v.box(9, 44, -3, 9, 45, 3, C.GOLD).box(-9, 44, -3, -9, 45, 3, C.GOLD);
  // 中层牌匾承托斗拱枋 (x = 10 / -10, y = 24..25)
  v.box(9, 24, -3, 10, 25, 3, C.GOLD).box(-10, 24, -3, -9, 25, 3, C.GOLD);

  const group = new THREE.Group();
  group.add(v.mesh(solidMat, 0.025, glow));

  const glowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.35,
    metalness: 0.1,
    emissive: new THREE.Color(0xffb433),
    emissiveIntensity: 0.08,
  });
  const glowMesh = glow.mesh(glowMat, 0.01);
  glowMesh.castShadow = false;
  group.add(glowMesh);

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

  // 东面（+X 迎宾大广场）正门抱柱景泰蓝铜联：面西观楼右手北柱(-Z)上联「寄兴超然物外」，左手南柱(+Z)下联「承天德化心中」
  // 东抱厦红柱 x=16 占据 [16.0, 17.0]，柱础顶 y=8.0，牌匾下沿 y=11.60；联高 3.55 居中于 y=9.76（[7.985, 11.535]），全字完整零遮挡！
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

  // 西面（-X 朝大明湖主湖面）正门抱柱景泰蓝铜联：面东观楼右手南柱(+Z)上联「四面荷花三面柳」，左手北柱(-Z)下联「一城山色半城湖」
  const crWestUpper = createSignboard({
    title: '四面荷花三面柳', width: 0.92, height: 3.55, vertical: true,
    bgColor: '#0f2b5a', borderColor: '#eab949', textColor: '#ffeb99', craft: 'cloisonne', seal: '', emissiveIntensity: 0.24,
  });
  crWestUpper.position.set(-16.18, 9.76, 3.5);
  crWestUpper.rotation.y = -Math.PI / 2;

  const crWestLower = createSignboard({
    title: '一城山色半城湖', width: 0.92, height: 3.55, vertical: true,
    bgColor: '#0f2b5a', borderColor: '#eab949', textColor: '#ffeb99', craft: 'cloisonne', seal: '', emissiveIntensity: 0.24,
  });
  crWestLower.position.set(-16.18, 9.76, -2.5);
  crWestLower.rotation.y = -Math.PI / 2;

  group.add(crEastUpper, crEastLower, crWestUpper, crWestLower);

  const snowMesh = buildSnowCap(v, 4);
  group.add(snowMesh);
  snowMeshes.push(snowMesh);

  // 虚拟点光源描述：由 SkyAndLighting 全局 2 盏动态 PointLight 池统一接管，避免 6 盏常驻光源污染全部 PBR Shader
  const light = {
    position: new THREE.Vector3(503 + 34, 3 + 30, -70),
    color: new THREE.Color(0xffb84d),
    intensity: 0,
    distance: 175,
    decay: 1.35,
  };

  group.position.set(503, 3, -70);
  collider.registerVox(v, 503, 3, -70);
  return { group, glowMat, light };
}

// ====== 2. 历下亭岛全岛皇家园林群 5.0（实景纠偏：八角十六柱历下亭 + 北侧名士轩(嵌李邕杜甫石刻) + 西侧临湖蔚蓝轩 + 西南乾隆御碑亭 + 东南古树寿星柳 + 南门海右古亭与门东卧碑）======
function buildLixiaPavilion(solidMat, collider, snowMeshes) {
  const v = new Vox();
  const glow = new Vox();
  const inOct = (x, z, R) => Math.max(Math.abs(x), Math.abs(z)) <= R && (Math.abs(x) + Math.abs(z)) <= Math.round(R * 1.414);

  // 0) 全岛主轴与西渡口青石方砖御道（西码头 (-35,14) -> 传送点 (-22,1) -> 历下亭 (0,0) -> 南门 (0,19) & 北侧名士轩 (0,-24)）
  const paveRoad = (x0, z0, x1, z1, hw = 2) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0)));
    for (let i = 0; i <= steps; i++) {
      const cx = Math.round(x0 + ((x1 - x0) * i) / steps);
      const cz = Math.round(z0 + ((z1 - z0) * i) / steps);
      for (let dx = -hw; dx <= hw; dx++) {
        for (let dz = -hw; dz <= hw; dz++) {
          const px = cx + dx, pz = cz + dz;
          v.set(px, -1, pz, ((px + pz) & 1) ? C.STONE : C.STONE_D);
        }
      }
    }
  };
  paveRoad(-32, 14, -24, 6, 2);
  paveRoad(-24, 6, -9, 0, 2);
  paveRoad(-24, 6, -24, -8, 1);
  paveRoad(0, -23, 0, 19, 2);
  paveRoad(-11, 11, 0, 15, 1);
  paveRoad(8, 0, 13, 0, 1);
  // 中心历下亭院落开阔汉白玉/青石散水广场
  for (let x = -11; x <= 11; x++) {
    for (let z = -12; z <= 12; z++) {
      if (Math.hypot(x, z) <= 11.5) v.set(x, -1, z, ((x + z) & 1) ? C.STONE : C.MARBLE);
    }
  }

  // 1) 中心正八角汉白玉须弥座历下亭（内外双圈共 16 根朱红圆柱规制）
  for (let x = -8; x <= 8; x++) {
    for (let z = -8; z <= 8; z++) {
      if (inOct(x, z, 8)) v.box(x, 0, z, x, 1, z, C.MARBLE);
    }
  }
  // 四向亲水汉白玉阶梯
  v.box(-2, 0, -9, 2, 0, -9, C.STONE);
  v.box(-2, 0, 9, 2, 0, 9, C.STONE);
  v.box(-9, 0, -2, -9, 0, 2, C.STONE);
  v.box(9, 0, -2, 9, 0, 2, C.STONE);

  // 外圈八根檐柱 + 柱头金彩雀替
  const pillars = [[5, 2], [2, 5], [-2, 5], [-5, 2], [-5, -2], [-2, -5], [2, -5], [5, -2]];
  for (const [px, pz] of pillars) {
    v.box(px, 2, pz, px, 6, pz, C.RED);
    v.set(px, 6, pz, C.GOLD);
  }
  // 南向与西向挂匾额枋
  v.box(-2, 6, 5, 2, 6, 5, C.RED_D);
  v.box(-5, 6, -2, -5, 6, 2, C.RED_D);

  // 亭中偏南品茗石桌石凳（保留 E 键品茗坐席交互）
  v.box(-1, 2, 0, 1, 3, 1, C.MARBLE);
  v.set(0, 4, 0, C.ROOF_COPPER);
  v.set(3, 2, 1, C.STONE).set(-3, 2, 1, C.STONE).set(0, 2, 3, C.STONE);

  // 下层正八角重檐（八角飞檐翘角）
  for (let step = 0; step < 3; step++) {
    const R = 8 - step;
    const M = Math.round(R * 1.414);
    for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) {
      if (Math.abs(x) + Math.abs(z) <= M) {
        const isTip = step === 0 && (Math.abs(x) + Math.abs(z) === M) && (Math.abs(x) === R || Math.abs(z) === R);
        v.set(x, 7 + step + (isTip ? 1 : 0), z, isTip ? C.ROOF_GOLD : C.ROOF);
      }
    }
  }
  for (const [px, pz] of pillars) {
    glow.set(Math.sign(px) * (Math.abs(px) + 1), 6, Math.sign(pz) * (Math.abs(pz) + 1), C.LANTERN);
  }

  // 上层正八角亭身 + 攒尖金葫芦宝顶
  for (let step = 0; step < 6; step++) {
    const R = 5 - step;
    if (R < 0) break;
    const M = Math.round(R * 1.414);
    for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) {
      if (Math.abs(x) + Math.abs(z) <= M) v.set(x, 10 + step, z, step < 2 ? C.RED_D : C.ROOF);
    }
  }
  v.box(0, 16, 0, 0, 18, 0, C.GOLD);
  glow.set(0, 18, 0, C.GLOW_WARM);

  // 2) 西南侧「乾隆御碑亭」（归位至岛南门西侧 x=-15..-9, z=8..14，青瓦卷棚顶，与南游廊留足净空且彻底让开北向名士轩中轴！）
  v.box(-15, 0, 8, -9, 0, 14, C.STONE);
  for (const [px, pz] of [[-14, 9], [-10, 9], [-14, 13], [-10, 13]]) {
    v.box(px, 1, pz, px, 5, pz, C.RED);
  }
  v.box(-12, 1, 11, -12, 3, 11, C.STONE_D); // 约 2.5m 清代诗碑
  // 青瓦卷棚圆润屋面（无尖耸正脊）
  v.box(-16, 6, 7, -8, 6, 15, C.ROOF);
  v.box(-15, 7, 9, -9, 7, 13, C.ROOF);

  // 3) 北侧主殿「名士轩」（实景在主亭正北：坐北朝南面阔五间、带前外廊、汉白玉前踏步与东西耳房，敞门可见内壁李邕/杜甫线刻像！）
  v.box(-12, 0, -33, 12, 1, -24, C.STONE);
  v.box(-3, 0, -23, 3, 0, -23, C.MARBLE);
  for (let x = -9; x <= 9; x++) {
    for (let z = -32; z <= -26; z++) {
      const onWall = Math.abs(x) === 9 || z === -32 || z === -26;
      if (!onWall) continue;
      // 南墙正中 x∈[-2,2] 敞开殿门，方便步入瞻仰东西两壁石刻
      if (z === -26 && Math.abs(x) <= 2) {
        v.set(x, 6, z, C.RED_D);
        continue;
      }
      const isCornerOrPillar = Math.abs(x) === 9 || Math.abs(x) === 5 || Math.abs(x) === 3;
      for (let y = 2; y <= 6; y++) {
        v.set(x, y, z, isCornerOrPillar ? C.RED : C.WALL_W);
      }
    }
  }
  // 五开间前廊红柱
  for (const px of [-9, -5, -3, 3, 5, 9]) v.box(px, 2, -24, px, 6, -24, C.RED);
  // 东西耳房
  for (const sx of [-1, 1]) {
    const ex0 = sx < 0 ? -12 : 10, ex1 = sx < 0 ? -10 : 12;
    v.box(ex0, 2, -31, ex1, 5, -27, C.WALL_W);
    v.box(ex0 - 1, 6, -32, ex1 + 1, 6, -26, C.ROOF);
  }
  for (let s = 0; s < 4; s++) v.box(-10 + s, 7 + s, -33 + s, 10 - s, 7 + s, -23 - s, C.ROOF);
  v.box(-6, 11, -28, 6, 11, -28, C.GOLD);
  glow.set(-5, 6, -23, C.LANTERN).set(5, 6, -23, C.LANTERN);

  // 4) 西侧临湖厅堂「蔚蓝轩」（实景在主亭西侧：红柱青瓦三间四面出厦，西望湖天一色蔚蓝！）
  v.box(-31, 0, -20, -21, 1, -8, C.STONE);
  v.box(-29, 2, -18, -23, 6, -10, (x, y, z) => {
    const onEdge = x === -29 || x === -23 || z === -18 || z === -10;
    if (!onEdge) return C.MARBLE;
    if (y >= 3 && y <= 5 && ((x + z) & 1) === 0) return C.WOOD_D;
    return (x === -29 || x === -23) && (z === -18 || z === -10 || z === -14) ? C.RED : C.WALL_W;
  });
  // 四面出厦外廊柱
  for (const pz of [-19, -14, -9]) {
    v.box(-30, 2, pz, -30, 6, pz, C.RED).box(-22, 2, pz, -22, 6, pz, C.RED);
  }
  for (let s = 0; s < 4; s++) v.box(-32 + s, 7 + s, -21 + s, -20 - s, 7 + s, -7 - s, C.ROOF);
  v.box(-27, 11, -16, -26, 11, -12, C.GOLD);
  glow.set(-21, 6, -16, C.LANTERN).set(-21, 6, -12, C.LANTERN);

  // 5) 南侧登岛迎宾门「海右古亭」（x=-6..6, z=18..20）+ 门东侧卧碑 + 两侧沿湖长廊 + 东端「临湖阁」
  for (const px of [-5, -2, 2, 5]) {
    v.box(px, 0, 18, px, 6, 19, C.RED);
  }
  v.box(-5, 6, 18, 5, 6, 19, C.RED_D);
  v.box(-7, 7, 17, 7, 7, 21, C.ROOF);
  v.box(-5, 8, 18, 5, 8, 20, C.ROOF);
  v.box(-3, 9, 19, 3, 9, 19, C.GOLD);
  glow.set(-5, 5, 20, C.LANTERN).set(5, 5, 20, C.LANTERN);
  // 门东侧卧碑（x=6..8, z=15）
  v.box(6, 0, 15, 8, 2, 15, C.STONE_D);
  // 南侧连缀游廊
  for (let x = -14; x <= 11; x++) {
    if (Math.abs(x) <= 5) continue;
    v.set(x, 0, 18, C.STONE);
    v.set(x, 1, 19, C.RED_D); // 临水美人靠
    if (x % 4 === 0) v.box(x, 1, 17, x, 5, 17, C.RED).box(x, 1, 19, x, 5, 19, C.RED);
    v.box(x, 6, 17, x, 6, 20, C.ROOF);
  }
  // 东侧临湖敞轩「临湖阁 / 杜公诗廊」（x=13..18, z=-4..4，避开东南 (12,10) 诗韵石碑与寿星柳）
  v.box(13, 0, -4, 18, 1, 4, C.STONE);
  for (const [px, pz] of [[14, -3], [17, -3], [14, 3], [17, 3]]) v.box(px, 2, pz, px, 5, pz, C.RED);
  v.box(17, 2, -3, 17, 2, 3, C.WOOD_L);
  for (let s = 0; s < 3; s++) v.box(12 + s, 6 + s, -5 + s, 19 - s, 6 + s, 5 - s, C.ROOF);
  v.box(15, 9, -2, 15, 9, 2, C.GOLD);

  // 6) 历下亭全岛古树（含东南古树「寿星柳 37010200556」、一级古国槐「AO-0002」及 5 株岛周垂柳）已全面迁至四季联动 InstancedMesh 植被系统（vegetation.js），此处保留太湖景石与石灯笼
  {
    for (const [rx, rz] of [[-16, -8], [-19, 14], [9, -15]]) {
      v.box(rx - 1, 0, rz - 1, rx + 1, 2, rz + 1, C.STONE_D);
      v.set(rx, 3, rz, C.STONE).set(rx + 1, 2, rz, C.STONE);
    }
    for (const [lx, lz] of [[-32, 11], [-32, 17], [-20, 4], [-20, 10], [-5, 14], [5, 14]]) {
      v.box(lx, 0, lz, lx, 2, lz, C.STONE);
      glow.set(lx, 3, lz, C.GLOW_WARM);
      v.set(lx, 4, lz, C.ROOF);
    }
  }

  // 防悬空底部石基延伸
  const foot = [];
  v.each((vx, vy, vz) => { if (vy === 0 || vy === -1) foot.push([vx, vy, vz]); });
  for (const [fx, fy, fz] of foot) {
    if (fy === 0) v.set(fx, -1, fz, C.STONE_D).set(fx, -2, fz, C.STONE_D);
  }

  const group = new THREE.Group();
  group.add(v.mesh(solidMat, 0.03, glow));

  // 补齐历下亭内圈 8 根朱红金箍圆柱（与外圈 8 柱合共 16 根圆柱实景规制，细圆柱不阻挡通行与坐席）
  const innerColMat = new THREE.MeshStandardMaterial({ color: C.RED, roughness: 0.55 });
  const innerColGeo = new THREE.CylinderGeometry(0.22, 0.24, 4.8, 10);
  for (const [ix, iz] of [[3.2, 1.3], [1.3, 3.2], [-1.3, 3.2], [-3.2, 1.3], [-3.2, -1.3], [-1.3, -3.2], [1.3, -3.2], [3.2, -1.3]]) {
    const cm = new THREE.Mesh(innerColGeo, innerColMat);
    cm.position.set(ix + 0.5, 4.4, iz + 0.5);
    group.add(cm);
  }

  // 2022 年按故宫拓片复刻安装的 3.24 米高「乾隆御碑」（置于主亭内偏北，二龙戏珠碑座 + 六龙捧珠碑额，不遮挡南侧品茗石凳）
  const steleMat = new THREE.MeshStandardMaterial({ color: 0x5c636a, roughness: 0.75 });
  const steleBase = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.64, 0.65), steleMat);
  steleBase.position.set(0.5, 2.32, -2.5);
  const steleBody = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.95, 0.34), steleMat);
  steleBody.position.set(0.5, 3.62, -2.5);
  const steleCrown = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.65, 0.42), steleMat);
  steleCrown.position.set(0.5, 4.92, -2.5);
  group.add(steleBase, steleBody, steleCrown);
  const qianlongSteleSign = createSignboard({
    title: '乾隆御碑', subtitle: '御制游历下亭诗', width: 0.96, height: 1.55,
    bgColor: '#2d3339', borderColor: '#b99b52', textColor: '#ebe3ce', seal: '乾隆',
  });
  qianlongSteleSign.position.set(0.5, 3.65, -2.12);
  group.add(qianlongSteleSign);
  // 为主亭中央 3.24m 乾隆御碑注册实心碰撞盒，杜绝人物穿碑而过
  collider.addBoxVolume(-0.2, 5.0, -2.85, 1.2, 8.35, -2.15);

  const glowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: new THREE.Color(0xff9933),
    emissiveIntensity: 0.4,
  });
  group.add(glow.mesh(glowMat, 0.01));

  // 乾隆御书红底金字「历下亭」主匾
  const signSouth = createSignboard({
    title: '历下亭', width: 4.4, height: 1.55,
    bgColor: '#8a1c18', borderColor: '#f0c24b', textColor: '#ffeb99', seal: '乾隆', tilt: 0.08,
  });
  signSouth.position.set(0.5, 6.12, 6.22);

  const signWest = createSignboard({
    title: '历下亭', width: 4.2, height: 1.5,
    bgColor: '#8a1c18', borderColor: '#f0c24b', textColor: '#ffeb99', seal: '乾隆', tilt: 0.08,
  });
  signWest.position.set(-5.22, 6.12, 0.5);
  signWest.rotation.y = -Math.PI / 2;

  // 岛南门「海右古亭」杜甫名联（按实景杜甫联悬挂于岛南门正柱，主亭仅悬乾隆御匾避免重复！）
  const gateCoupletU = createSignboard({ title: '海右此亭古', width: 0.82, height: 3.4, vertical: true, bgColor: '#7a1814' });
  gateCoupletU.position.set(2.5, 3.5, 20.16);
  const gateCoupletL = createSignboard({ title: '济南名士多', width: 0.82, height: 3.4, vertical: true, bgColor: '#7a1814' });
  gateCoupletL.position.set(-1.5, 3.5, 20.16);

  // 北殿「名士轩」外匾 + 轩内东西两壁嵌墙石刻（西壁李邕/杜甫像，东壁何绍基诗碑）
  const mingshiSign = createSignboard({ title: '名士轩', width: 4.4, height: 1.55 });
  mingshiSign.position.set(0.5, 6.2, -22.82);

  const liDuCarving = createSignboard({
    title: '李邕 · 杜甫像', subtitle: '名士轩西壁石刻', width: 2.4, height: 1.43,
    bgColor: '#2f3437', borderColor: '#8d887c', textColor: '#e7e1d3', seal: '',
  });
  liDuCarving.position.set(-7.82, 4.2, -28.5);
  liDuCarving.rotation.y = Math.PI / 2;

  const heShaojiStele = createSignboard({
    title: '何绍基诗碑', subtitle: '名士轩东壁刻石', width: 2.4, height: 1.43,
    bgColor: '#2f3437', borderColor: '#8d887c', textColor: '#e7e1d3', seal: '',
  });
  heShaojiStele.position.set(8.82, 4.2, -28.5);
  heShaojiStele.rotation.y = -Math.PI / 2;

  // 西殿「蔚蓝轩」东西双面牌匾（东迎历下亭、西望蔚蓝主湖）
  const weilanEastSign = createSignboard({ title: '蔚蓝轩', width: 4.0, height: 1.5 });
  weilanEastSign.position.set(-20.82, 6.15, -13.5);
  weilanEastSign.rotation.y = Math.PI / 2;
  const weilanWestSign = createSignboard({ title: '蔚蓝轩', width: 4.0, height: 1.5 });
  weilanWestSign.position.set(-31.18, 6.15, -13.5);
  weilanWestSign.rotation.y = -Math.PI / 2;

  // 南门「海右古亭」、西南「御碑亭」、门东卧碑、东侧「临湖阁」及东南「寿星柳」保护铭牌
  const southGateSign = createSignboard({ title: '海右古亭', width: 4.4, height: 1.5, bgColor: '#8a1c18', seal: '' });
  southGateSign.position.set(0.5, 6.12, 20.18);

  const stelePavSign = createSignboard({ title: '御碑亭', width: 3.0, height: 1.15 });
  stelePavSign.position.set(-7.82, 5.35, 11.5);
  stelePavSign.rotation.y = Math.PI / 2;

  const wobieSign = createSignboard({ title: '历下亭记卧碑', width: 2.4, height: 0.95, bgColor: '#303437', seal: '' });
  wobieSign.position.set(7.5, 1.55, 16.18);

  const linhuSign = createSignboard({ title: '临湖阁', subtitle: '杜公诗廊', width: 3.4, height: 1.3 });
  linhuSign.position.set(12.82, 5.2, 0.5);
  linhuSign.rotation.y = -Math.PI / 2;

  const shouxingSign = createSignboard({
    title: '寿星柳', subtitle: '古树 37010200556', width: 2.2, height: 0.95,
    bgColor: '#1d3b2a', borderColor: '#b59d5c', textColor: '#f2f0e4', seal: '',
  });
  shouxingSign.position.set(16.82, 1.8, 15.5);
  shouxingSign.rotation.y = -Math.PI / 2;

  group.add(
    signSouth, signWest, gateCoupletU, gateCoupletL,
    mingshiSign, liDuCarving, heShaojiStele, weilanEastSign, weilanWestSign,
    southGateSign, stelePavSign, wobieSign, linhuSign, shouxingSign,
  );

  const snowMesh = buildSnowCap(v, 5);
  group.add(snowMesh);
  snowMeshes.push(snowMesh);

  // 视觉微抬 +0.04m 彻底消除岛上青石御道与 ISLAND 草地顶面 (y=3.0) 的共面深度闪烁 (Z-Fighting)
  group.position.set(0, 3.04, 0);
  collider.registerVox(v, 0, 3, 0);
  collider.addSeat({
    id: 'seat_lixia_pavilion',
    type: 'stool',
    label: '🍵 按 E 键在「历下亭」古石凳坐下品茗观湖',
    x: 0,
    y: 6.08,
    z: 3.0,
    yaw: 0,
    interactRadius: 5.8,
  });
  return { group, glowMat };
}

// ====== 3. 全部入口大门楼（已迁至数据驱动模块 js/gates.js，单点真值源）======
function buildAllGates(solidMat, collider, snowMeshes) {
  return buildGates(solidMat, collider, snowMeshes);
}

// ====== 4. 全部真实 OSM 园内桥梁（按 6 种大明湖真实桥型差异化建模：多孔石拱桥 / 平直石板桥 / 朱红木曲桥 / 遐园廊桥 / 双桥 / 单孔石拱桥）======
function buildBridges(solidMat, collider, snowMeshes) {
  const group = new THREE.Group();
  for (const b of BRIDGES) {
    const dx = b.x2 - b.x1, dz = b.z2 - b.z1;
    const len = Math.ceil(Math.hypot(dx, dz));
    const angle = Math.atan2(dz, dx);
    const v = new Vox();
    const rawStyle = b.style || 'arch';
    // 按大明湖实景核对校准「七桥风月」与「玉带桥」真实孔数与方孔/拱孔形制：
    // 鹊华桥(五孔联拱)、芙蓉桥(五孔方孔)、秋柳桥(三孔拱)、玉带桥(三孔拱)、百花桥(三孔方孔)、水西/湖西/北池(单孔拱)
    const isSquareMulti = b.name === '芙蓉桥' || b.name === '百花桥';
    const isYuexiaWhiteBridge = Math.abs(b.x1 - 130) < 1.5 && Math.abs(b.z1 - (-331.1)) < 2.5;
    const style = b.name === '秋柳桥' || isSquareMulti ? 'multi_arch' : rawStyle;
    // 保证每座跨水桥至少 5m 宽（halfW >= 2），护栏外移至 ±halfW，留出至少 3m 净宽供行人顺畅通行！
    const halfW = Math.max(2, Math.floor(b.width / 2));
    const railOnly = new Vox();

    const numArches =
      style === 'multi_arch'
        ? b.name === '芙蓉桥' || b.name === '鹊华桥'
          ? 5
          : b.name === '秋柳桥' || b.name === '玉带桥' || b.name === '百花桥'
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
    for (let i = 0; i <= len; i++) {
      const t = i / (len || 1);
      // 底层结构体素采用 floor 对齐，绝不刺穿顶面连续弧形桥面；顶面连续石板严格贴合 getBridgeHeight (2.0 + sin * arch)（0.00m 误差！）
      const exactTop = 2.0 + Math.sin(t * Math.PI) * b.arch;
      const y = Math.floor(exactTop - 1.0);
      if (i < len) {
        const tNext = (i + 1) / (len || 1);
        const nextTop = 2.0 + Math.sin(tNext * Math.PI) * b.arch;
        const deckHex = (isYuexiaWhiteBridge || isJiuquBridge) ? C.MARBLE : ((i & 1) ? C.STONE : C.STONE_D);
        pushDeckQuad(i, exactTop + 0.02, i + 1, nextTop + 0.02, -halfW, halfW + 1, deckHex);
      }

      if (style === 'corridor') {
        v.box(i, y, -halfW, i, y, halfW, (x) => (x & 1) ? C.STONE : C.STONE_D);
        v.box(i, y - 1, -halfW, i, y - 1, halfW, C.STONE_D);
        v.set(i, y + 1, -halfW, C.RED_D).set(i, y + 1, halfW, C.RED_D);
        railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
        if (i % 4 === 0 || i === len) {
          v.box(i, y + 1, -halfW, i, y + 4, -halfW, C.RED);
          v.box(i, y + 1, halfW, i, y + 4, halfW, C.RED);
        }
        v.box(i, y + 5, -halfW - 1, i, y + 5, halfW + 1, C.ROOF);
        v.box(i, y + 6, -halfW + 1, i, y + 6, halfW - 1, C.ROOF);
      } else if (style === 'twin_arch') {
        v.box(i, y, -halfW, i, y, halfW, (x) => (x & 1) ? C.STONE : C.STONE_D);
        v.box(i, y - 1, -halfW, i, y - 1, halfW, C.STONE_D);
        v.set(i, y + 1, -halfW, C.MARBLE).set(i, y + 1, halfW, C.MARBLE);
        railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
        if (i % 3 === 0) {
          v.set(i, y + 2, -halfW, C.MARBLE).set(i, y + 2, halfW, C.MARBLE);
          railOnly.set(i, y + 2, -halfW, 1).set(i, y + 2, halfW, 1);
        }
      } else if (style === 'zigzag_wood') {
        // 九曲亭白石入水曲桥（按实景改为白石桥面 + 汉白玉栏柱，栏杆碰撞末端退让 5 格避让九曲亭台基！）
        v.box(i, y, -halfW, i, y, halfW, (x) => (x & 1) ? C.MARBLE : C.STONE);
        v.box(i, y - 1, -halfW, i, y - 1, halfW, C.STONE_D);
        if (i < len - 5) {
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
        v.box(i, y - 1, -halfW, i, y - 1, halfW, C.STONE_D);
        if (i % 5 === 0) {
          v.set(i, y + 1, -halfW, C.STONE).set(i, y + 1, halfW, C.STONE);
          railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
        }
        if (i > 3 && i < len - 3 && i % 10 === 0) {
          v.box(i - 1, -3, -halfW, i + 1, y - 2, halfW, C.STONE_D);
          railOnly.box(i - 1, -1, -halfW, i + 1, y - 1, halfW, 1);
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
          : (x) => ((x & 1) ? C.STONE : C.STONE_D);
        v.box(i, y, -halfW, i, y, halfW, deckColFn);
        if (t < 0.22 || t > 0.78) {
          v.box(i, Math.max(0, y - 1), -halfW, i, y - 1, halfW, isYuexiaWhiteBridge ? C.STONE : C.STONE_D);
        }
        if (i <= 1 || i >= len - 1) {
          v.box(i, -2, -halfW, i, y - 1, halfW, C.STONE_D);
        }
        v.set(i, y + 1, -halfW, C.MARBLE).set(i, y + 1, halfW, C.MARBLE);
        railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
        if (i % 6 === 0) {
          v.set(i, y + 2, -halfW, C.MARBLE).set(i, y + 2, halfW, C.MARBLE);
          railOnly.set(i, y + 2, -halfW, 1).set(i, y + 2, halfW, 1);
        }
      }
    }
    const bg = new THREE.Group();
    bg.add(v.mesh(solidMat, 0.025));
    if (deckPos.length > 0) {
      const dGeo = new THREE.BufferGeometry();
      dGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckPos, 3));
      dGeo.setAttribute('normal', new THREE.Float32BufferAttribute(deckNor, 3));
      dGeo.setAttribute('color', new THREE.Float32BufferAttribute(deckCol, 3));
      dGeo.setIndex(deckIdx);
      const dMesh = new THREE.Mesh(dGeo, solidMat);
      dMesh.receiveShadow = true;
      bg.add(dMesh);
    }
    const snow = buildSnowCap(v, 2);
    bg.add(snow);
    snowMeshes.push(snow);

    // 七桥风月与玉带桥栏板中段双面汉白玉桥名刻石
    const NAMED_BRIDGES = new Set(['鹊华桥', '芙蓉桥', '秋柳桥', '百花桥', '水西桥', '湖西桥', '北池桥', '玉带桥']);
    if (NAMED_BRIDGES.has(b.name)) {
      const midY = Math.round(1.0 + b.arch) + 1.5;
      const plaqueA = createSignboard({
        title: b.name,
        width: 2.6,
        height: 0.9,
        bgColor: '#dfd9cc',
        borderColor: '#9a9282',
        textColor: '#2d241c',
        seal: '',
      });
      plaqueA.position.set(len * 0.5, midY, halfW + 1.18);
      const plaqueB = createSignboard({
        title: b.name,
        width: 2.6,
        height: 0.9,
        bgColor: '#dfd9cc',
        borderColor: '#9a9282',
        textColor: '#2d241c',
        seal: '',
      });
      plaqueB.position.set(len * 0.5, midY, -halfW - 0.18);
      plaqueB.rotation.y = Math.PI;
      bg.add(plaqueA, plaqueB);
    }

    bg.position.set(b.x1, 0, b.z1);
    bg.rotation.y = -angle;
    if (collider) collider.registerVox(railOnly, b.x1, 0, b.z1, -angle);
    group.add(bg);
  }
  return group;
}

// ====== 5. 精雕 3D 双层古风「明湖画舫 / 鹊华画舫」大游船（可登船乘坐环游大明湖，100% 纯开阔深水航线！）======
function buildCruiseBoat(solidMat, boatTitle = '明湖画舫', scale = 0.85, rideId = 'cruise_main', seatCapacity = 10) {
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

export function buildAllLandmarks(scene, solidMat, collider, snowMeshes) {
  const chaoran = buildChaoranPavilion(solidMat, collider, snowMeshes);
  scene.add(chaoran.group);

  const lixia = buildLixiaPavilion(solidMat, collider, snowMeshes);
  scene.add(lixia.group);

  const gates = buildAllGates(solidMat, collider, snowMeshes);
  scene.add(gates.group);

  const bridges = buildBridges(solidMat, collider, snowMeshes);
  scene.add(bridges);

  const mainSpline = buildCatmullSpline(CRUISE_MAIN_PATH, 560);
  const eastSpline = buildCatmullSpline(CRUISE_EAST_PATH, 280);

  const cruise = buildCruiseBoat(solidMat, '明湖画舫', 0.85, 'cruise_main', 10);
  cruise.group.userData.noStaticBatch = true;
  scene.add(cruise.group);

  const eastCruise = buildCruiseBoat(solidMat, '鹊华画舫', 0.68, 'cruise_east', 8);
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
    lixia.glowMat.emissiveIntensity = lan;
    gates.glowMat.emissiveIntensity = lan;
    cruise.glowMat.emissiveIntensity = lan * 1.1;
    eastCruise.glowMat.emissiveIntensity = lan * 1.1;
  };

  // 初始化首帧画舫深水坐标，避免 update 前停留在原点 (0,0,0) 与历下亭重叠
  updateSingleCruise(cruise, mainSpline, 0, 0, 12.0);
  updateSingleCruise(eastCruise, eastSpline, 0, 0, 10.5);

  return { chaoran, lixia, gates, cruise, eastCruise, cruises: [cruise, eastCruise], update };
}
