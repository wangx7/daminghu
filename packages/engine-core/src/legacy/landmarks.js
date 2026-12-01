// 大明湖核心体素地标建筑库（4.0 精修版）：
// 1. 超然楼 2.0：东西双面宏伟汉白玉御道石阶 + 实心雕花楼体 + 7层宽敞室外环绕观景走廊 + 斗拱吻兽
// 2. 历下亭 2.0：舒展八角重檐翘角 + 金葫芦宝顶 + 亭内石桌茶具 + 杜甫名联
// 3. 大明湖正南门七楼大牌坊（面向正南迎客！正反双面蓝底金字「大明湖」+ 迎客亭房 + 石狮花坛）
// 4. 北门 / 东门 / 老东门 + 真实 OSM 跨水桥梁 + 巡航画舫
import * as THREE from 'three';
import { Vox } from './voxel/vox.js';
import {
  BRIDGES, CRUISE_MAIN_PATH, CRUISE_EAST_PATH, buildCatmullSpline, getWaterSignedDist, getWaterPushDir,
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
  group.add(v.mesh(solidMat, 0.025));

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

  const light = new THREE.PointLight(0xffb84d, 0, 175, 1.35);
  light.position.set(34, 30, 0);
  group.add(light);

  group.position.set(503, 3, -70);
  collider.registerVox(v, 503, 3, -70);
  return { group, glowMat, light };
}

// ====== 2. 历下亭岛全岛皇家园林群 4.0（八角重檐历下亭 + 北侧蔚蓝轩 + 御碑亭 + 东侧名士轩 + 南迎宾垂花门 + 西侧杜公诗廊与全岛青石铺装古柳）======
function buildLixiaPavilion(solidMat, collider, snowMeshes) {
  const v = new Vox();
  const glow = new Vox();
  const inOct = (x, z, R) => Math.max(Math.abs(x), Math.abs(z)) <= R && (Math.abs(x) + Math.abs(z)) <= Math.round(R * 1.414);

  // 0) 全岛主轴与西渡口青石方砖御道（西码头 (-35,14) -> 传送点 (-26,10) -> 历下亭 (0,0) -> 南门 (0,19) & 北蔚蓝轩 (0,-24)）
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
  paveRoad(-35, 14, -24, 10, 2);
  paveRoad(-24, 10, -9, 0, 2);
  paveRoad(0, -24, 0, 19, 2);
  paveRoad(-9, 0, 12, 2, 2);
  // 中心历下亭院落开阔汉白玉/青石散水广场
  for (let x = -11; x <= 11; x++) {
    for (let z = -11; z <= 12; z++) {
      if (Math.hypot(x, z) <= 11.5) v.set(x, -1, z, ((x + z) & 1) ? C.STONE : C.MARBLE);
    }
  }

  // 1) 中心正八角汉白玉须弥座历下亭（真实比例约 17m 径）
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

  // 正八角八根朱红亭柱 + 柱头金彩雀替（置于柱顶正上方，避免向前凸出遮咬乾隆御匾边角）
  const pillars = [[5, 2], [2, 5], [-2, 5], [-5, 2], [-5, -2], [-2, -5], [2, -5], [5, -2]];
  for (const [px, pz] of pillars) {
    v.box(px, 2, pz, px, 6, pz, C.RED);
    v.set(px, 6, pz, C.GOLD);
  }
  // 南向与西向挂匾额枋
  v.box(-2, 6, 5, 2, 6, 5, C.RED_D);
  v.box(-5, 6, -2, -5, 6, 2, C.RED_D);

  // 亭中石桌、茶具与四方石凳
  v.box(-1, 2, -1, 1, 3, 1, C.MARBLE);
  v.set(0, 4, 0, C.ROOF_COPPER);
  v.set(3, 2, 0, C.STONE).set(-3, 2, 0, C.STONE).set(0, 2, 3, C.STONE).set(0, 2, -3, C.STONE);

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

  // 上层正八角亭身 + 攒尖金葫芦宝顶（总高约 18m，比例挺拔自然）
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

  // 2) 乾隆御碑亭（历下亭正北 z=-19..-13）
  v.box(-4, 0, -19, 4, 0, -13, C.STONE);
  for (const [px, pz] of [[-3, -18], [3, -18], [-3, -14], [3, -14]]) v.box(px, 1, pz, px, 5, pz, C.RED);
  v.box(-1, 1, -16, 1, 4, -16, C.STONE_D);
  v.box(-5, 6, -20, 5, 6, -12, C.ROOF);
  v.box(-3, 7, -18, 3, 7, -14, C.ROOF);
  v.box(-1, 8, -16, 1, 8, -16, C.GOLD);

  // 3) 北侧主殿「蔚蓝轩」（清代名轩，坐北朝南 x=-9..9, z=-32..-24，稳居岛北陆地中心！）
  v.box(-9, 0, -32, 9, 1, -24, C.STONE);
  v.box(-8, 2, -31, 8, 6, -25, (x, y, z) => {
    if (z === -25 && Math.abs(x) <= 1 && y <= 5) return C.WOOD_D;
    if (Math.abs(x) === 8 || z === -25 || z === -31) return C.RED;
    return C.MARBLE;
  });
  for (const px of [-8, -4, 4, 8]) v.box(px, 2, -24, px, 6, -24, C.RED);
  for (let s = 0; s < 4; s++) v.box(-10 + s, 7 + s, -33 + s, 10 - s, 7 + s, -23 - s, C.ROOF);
  v.box(-5, 11, -28, 5, 11, -28, C.GOLD);
  glow.set(-5, 6, -23, C.LANTERN).set(5, 6, -23, C.LANTERN);

  // 4) 东侧配殿「名士轩」（内收校准至 x=12..19, z=-4..10，100% 稳立于岛东高台绝不悬空！）
  v.box(12, 0, -4, 19, 1, 10, C.STONE);
  v.box(13, 2, -3, 18, 6, 9, (x, y, z) => (x === 13 || x === 18 || z === -3 || z === 9) ? C.RED : C.MARBLE);
  for (let s = 0; s < 4; s++) v.box(11 + s, 7 + s, -5 + s, 20 - s, 7 + s, 11 - s, C.ROOF);
  v.box(15, 11, 0, 16, 11, 6, C.GOLD);
  glow.set(12, 6, -2, C.LANTERN).set(12, 6, 8, C.LANTERN);

  // 5) 南侧登岛迎宾垂花牌楼门（正对南岸司家码头 x=-6..6, z=18..20，悬「海右古亭」匾）
  for (const px of [-5, -2, 2, 5]) {
    v.box(px, 0, 18, px, 6, 19, C.RED);
  }
  v.box(-5, 6, 18, 5, 6, 19, C.RED_D);
  v.box(-7, 7, 17, 7, 7, 21, C.ROOF);
  v.box(-5, 8, 18, 5, 8, 20, C.ROOF);
  v.box(-3, 9, 19, 3, 9, 19, C.GOLD);
  glow.set(-5, 5, 20, C.LANTERN).set(5, 5, 20, C.LANTERN);
  // 南侧与东侧红柱灰瓦连缀游廊（围合皇家园林岛院落感，留出通道自由出入）
  for (let x = -14; x <= 11; x++) {
    if (Math.abs(x) <= 5) continue;
    v.set(x, 0, 18, C.STONE);
    v.set(x, 1, 19, C.RED_D); // 临水美人靠
    if (x % 4 === 0) v.box(x, 1, 17, x, 5, 17, C.RED).box(x, 1, 19, x, 5, 19, C.RED);
    v.box(x, 6, 17, x, 6, 20, C.ROOF);
  }

  // 6) 西半岛园林补完（彻底告别原 65% 西岛荒地！增设西北「杜公诗碑水榭」(-28,-14)、太湖石竹影与 6 棵疏朗高干古垂柳）
  {
    const wx = -27, wz = -14;
    v.box(wx - 5, 0, wz - 4, wx + 5, 0, wz + 4, (x, y, z) => ((x + z) & 1) ? C.STONE : C.MARBLE);
    for (const [px, pz] of [[-4, -3], [4, -3], [-4, 3], [4, 3], [0, -3]]) {
      v.box(wx + px, 1, wz + pz, wx + px, 5, wz + pz, C.RED);
    }
    // 美人靠与杜甫宴游诗碑
    v.box(wx - 4, 1, wz - 3, wx + 4, 1, wz - 3, C.WOOD_L);
    v.box(wx - 1, 1, wz, wx + 1, 4, wz, C.STONE_D);
    for (let s = 0; s < 3; s++) v.box(wx - 6 + s, 6 + s, wz - 5 + s, wx + 6 - s, 6 + s, wz + 5 - s, C.ROOF);
    v.box(wx - 3, 9, wz, wx + 3, 9, wz, C.GOLD);
    glow.set(wx - 4, 5, wz + 4, C.LANTERN).set(wx + 4, 5, wz + 4, C.LANTERN);
    paveRoad(-24, 10, wx, wz + 4, 1);

    // 岛内太湖石叠石与高挑古柳（树干高 8m 不挡视线，疏朗掩映红柱黛瓦）
    for (const [rx, rz] of [[-16, -8], [-18, 15], [9, -15]]) {
      v.box(rx - 1, 0, rz - 1, rx + 1, 2, rz + 1, C.STONE_D);
      v.set(rx, 3, rz, C.STONE).set(rx + 1, 2, rz, C.STONE);
    }
    const willowSpots = [[-33, -4], [-31, 18], [-18, -27], [12, -22], [17, 15], [-15, 22]];
    for (const [tx, tz] of willowSpots) {
      v.box(tx, 0, tz, tx, 7, tz, C.WOOD);
      for (let dx = -3; dx <= 3; dx++) {
        for (let dz = -3; dz <= 3; dz++) {
          const d2 = dx * dx + dz * dz;
          if (d2 > 10) continue;
          if (d2 <= 6 || ((dx + dz) & 1) === 0) v.set(tx + dx, 8, tz + dz, C.LEAF);
          if (d2 <= 3) v.set(tx + dx, 9, tz + dz, C.LEAF);
          if (d2 >= 6 && (Math.abs(dx * 3 + dz * 5) % 3 === 0)) {
            v.box(tx + dx, 5, tz + dz, tx + dx, 7, tz + dz, C.LEAF);
          }
        }
      }
    }
    // 西渡口与步道暖光石灯笼
    for (const [lx, lz] of [[-34, 11], [-34, 17], [-20, 7], [-20, 13], [-5, 14], [5, 14]]) {
      v.box(lx, 0, lz, lx, 2, lz, C.STONE);
      glow.set(lx, 3, lz, C.GLOW_WARM);
      v.set(lx, 4, lz, C.ROOF);
    }
  }

  // 防悬空底部石基延伸（确保全岛临边游廊与南门无缝扎入岛基）
  const foot = [];
  v.each((vx, vy, vz) => { if (vy === 0 || vy === -1) foot.push([vx, vy, vz]); });
  for (const [fx, fy, fz] of foot) {
    if (fy === 0) v.set(fx, -1, fz, C.STONE_D).set(fx, -2, fz, C.STONE_D);
  }

  const group = new THREE.Group();
  group.add(v.mesh(solidMat, 0.03));

  const glowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: new THREE.Color(0xff9933),
    emissiveIntensity: 0.4,
  });
  group.add(glow.mesh(glowMat, 0.01));

  // 乾隆御书红底金字「历下亭」主匾（南、西双面无遮挡悬于额枋 y=6.12，彻底消除旧版 y=7.2 插进八角重檐的瑕疵！）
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

  // 杜甫千古名联（面北观亭：右手东柱 [2,5] 挂上联「海右此亭古」，左手西柱 [-2,5] 挂下联「济南名士多」，纠偏旧版左右颠倒！）
  const coupletUpper = createSignboard({ title: '海右此亭古', width: 0.88, height: 3.6, vertical: true, bgColor: '#7a1814' });
  coupletUpper.position.set(2.5, 3.95, 6.16);
  const coupletLower = createSignboard({ title: '济南名士多', width: 0.88, height: 3.6, vertical: true, bgColor: '#7a1814' });
  coupletLower.position.set(-1.5, 3.95, 6.16);

  // 北殿「蔚蓝轩」、东殿「名士轩」、南迎宾门「海右古亭」与西轩「名士诗廊」牌匾（全部精确外贴零穿模）
  const weilanSign = createSignboard({ title: '蔚蓝轩', width: 4.2, height: 1.55 });
  weilanSign.position.set(0.5, 6.2, -23.82);

  const mingshiSign = createSignboard({ title: '名士轩', width: 4.0, height: 1.5 });
  mingshiSign.position.set(12.82, 6.15, 3.5);
  mingshiSign.rotation.y = -Math.PI / 2;

  const southGateSign = createSignboard({ title: '海右古亭', width: 4.4, height: 1.5, bgColor: '#8a1c18', seal: '' });
  southGateSign.position.set(0.5, 6.12, 20.18);

  const westXieSign = createSignboard({ title: '杜公诗廊', width: 3.6, height: 1.35 });
  westXieSign.position.set(-26.5, 5.18, -9.82);

  group.add(signSouth, signWest, coupletUpper, coupletLower, weilanSign, mingshiSign, southGateSign, westXieSign);

  const snowMesh = buildSnowCap(v, 5);
  group.add(snowMesh);
  snowMeshes.push(snowMesh);

  group.position.set(0, 3, 0);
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
    // 按大明湖实景补图核对结果逐桥校准「七桥风月」与「玉带桥」真实孔数与方孔/拱孔形制：
    // 鹊华桥(三孔拱)、秋柳桥(三孔拱)、玉带桥(三孔拱)、芙蓉桥(五孔方孔)、百花桥(三孔方孔)、水西/湖西/北池(单孔拱)
    const isSquareMulti = b.name === '芙蓉桥' || b.name === '百花桥';
    const style = b.name === '秋柳桥' || isSquareMulti ? 'multi_arch' : rawStyle;
    // 保证每座跨水桥至少 5m 宽（halfW >= 2），护栏外移至 ±halfW，留出至少 3m 净宽供行人顺畅通行！
    const halfW = Math.max(2, Math.floor(b.width / 2));
    const railOnly = new Vox();

    const numArches =
      style === 'multi_arch'
        ? b.name === '芙蓉桥'
          ? 5
          : b.name === '鹊华桥' || b.name === '秋柳桥' || b.name === '玉带桥' || b.name === '百花桥'
            ? 3
            : len >= 34
              ? 3
              : 2
        : 1;

    for (let i = 0; i <= len; i++) {
      const t = i / (len || 1);
      const y = Math.round(2 + Math.sin(t * Math.PI) * b.arch);

      if (style === 'corridor') {
        // 遐园东/西长廊跨水廊桥（朱红廊柱 + 灰瓦廊顶 + 美人靠矮栏）
        v.box(i, y, -halfW, i, y, halfW, (x) => (x & 1) ? C.STONE : C.STONE_D);
        v.box(i, y - 1, -halfW, i, y - 1, halfW, C.STONE_D);
        v.set(i, y + 1, -halfW, C.RED_D).set(i, y + 1, halfW, C.RED_D);
        railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
        if (i % 4 === 0 || i === len) {
          v.box(i, y + 1, -halfW, i, y + 4, -halfW, C.RED);
          v.box(i, y + 1, halfW, i, y + 4, halfW, C.RED);
        }
        // 灰瓦双坡廊顶
        v.box(i, y + 5, -halfW - 1, i, y + 5, halfW + 1, C.ROOF);
        v.box(i, y + 6, -halfW + 1, i, y + 6, halfW - 1, C.ROOF);
      } else if (style === 'twin_arch') {
        // 西区双桥（紧凑型青石单孔拱桥 + 汉白玉望柱栏板）
        v.box(i, y, -halfW, i, y, halfW, (x) => (x & 1) ? C.STONE : C.STONE_D);
        v.box(i, y - 1, -halfW, i, y - 1, halfW, C.STONE_D);
        v.set(i, y + 1, -halfW, C.MARBLE).set(i, y + 1, halfW, C.MARBLE);
        railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
        if (i % 3 === 0) {
          v.set(i, y + 2, -halfW, C.MARBLE).set(i, y + 2, halfW, C.MARBLE);
          railOnly.set(i, y + 2, -halfW, 1).set(i, y + 2, halfW, 1);
        }
      } else if (style === 'zigzag_wood') {
        // 朱红原木护栏亲水曲桥（九曲亭连桥）
        v.box(i, y, -halfW, i, y, halfW, (x) => (x & 1) ? C.WOOD : C.WOOD_L);
        v.box(i, y - 1, -halfW, i, y - 1, halfW, C.WOOD_D);
        v.set(i, y + 1, -halfW, C.RED).set(i, y + 1, halfW, C.RED);
        railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
        if (i % 4 === 0) {
          v.set(i, y + 2, -halfW, C.GOLD).set(i, y + 2, halfW, C.GOLD);
          railOnly.set(i, y + 2, -halfW, 1).set(i, y + 2, halfW, 1);
          if (i > 1 && i < len - 1) {
            v.box(i, -2, -halfW, i, y - 2, -halfW, C.WOOD_D);
            v.box(i, -2, halfW, i, y - 2, halfW, C.WOOD_D);
          }
        }
      } else if (style === 'flat_slab') {
        // 低矮平直青石板桥（北石板桥、曾堤、湖居桥、鹊华路、汇波水门桥）
        v.box(i, y, -halfW, i, y, halfW, (x) => (x & 1) ? C.STONE : C.STONE_D);
        v.box(i, y - 1, -halfW, i, y - 1, halfW, C.STONE_D);
        // 低矮青石路缘石（每 5 格立一矮石墩）
        if (i % 5 === 0) {
          v.set(i, y + 1, -halfW, C.STONE).set(i, y + 1, halfW, C.STONE);
          railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
        }
        if (i > 3 && i < len - 3 && i % 10 === 0) {
          v.box(i - 1, -3, -halfW, i + 1, y - 2, halfW, C.STONE_D);
          railOnly.box(i - 1, -1, -halfW, i + 1, y - 1, halfW, 1);
        }
      } else if (style === 'multi_arch') {
        // 多孔石桥（鹊华三孔拱、秋柳三孔拱、玉带三孔拱、芙蓉五孔方孔、百花三孔方孔等）
        v.box(i, y, -halfW, i, y, halfW, (x) => (x & 1) ? C.STONE : C.STONE_D);
        const archPhase = (t * numArches) % 1;
        if (isSquareMulti) {
          // 方孔石桥（芙蓉桥 / 百花桥）：平直简洁石梁底缘，孔洞呈规整方形
          v.box(i, y - 1, -halfW, i, y - 1, halfW, C.STONE_D);
        } else {
          // 计算多孔连续拱券下缘，形成真实多孔石拱剪影！
          const archCut = Math.round(Math.sin(archPhase * Math.PI) * Math.min(3.0, Math.max(1.5, y - 0.5)));
          const soffitY = Math.max(0, y - 1 - Math.max(0, 2 - archCut));
          v.box(i, soffitY, -halfW, i, y - 1, halfW, C.STONE_D);
        }
        // 汉白玉雕花栏板与望柱石狮意象
        v.set(i, y + 1, -halfW, C.MARBLE).set(i, y + 1, halfW, C.MARBLE);
        railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
        if (i % 4 === 0) {
          v.set(i, y + 2, -halfW, C.MARBLE).set(i, y + 2, halfW, C.MARBLE);
          if (i % 8 === 0) v.set(i, y + 3, -halfW, C.GOLD).set(i, y + 3, halfW, C.GOLD);
          railOnly.set(i, y + 2, -halfW, 1).set(i, y + 2, halfW, 1);
        }
        // 在每两孔交界处立宽厚青石桥墩直抵水底
        const pierDist = Math.abs(archPhase - Math.round(archPhase));
        if (i > 2 && i < len - 2 && pierDist < (0.85 * numArches / Math.max(1, len))) {
          v.box(i, -3, -halfW, i, y - 2, halfW, C.STONE_D);
          railOnly.box(i, -1, -halfW, i, y - 1, halfW, 1);
        }
      } else {
        // 经典园内单孔石拱桥
        v.box(i, y, -halfW, i, y, halfW, (x) => (x & 1) ? C.STONE : C.STONE_D);
        v.box(i, y - 1, -halfW, i, y - 1, halfW, C.STONE_D);
        v.set(i, y + 1, -halfW, C.MARBLE).set(i, y + 1, halfW, C.MARBLE);
        railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
        if (i % 6 === 0) {
          v.set(i, y + 2, -halfW, C.MARBLE).set(i, y + 2, halfW, C.MARBLE);
          railOnly.set(i, y + 2, -halfW, 1).set(i, y + 2, halfW, 1);
        }
        if (i > 4 && i < len - 4 && i % 16 === 0) {
          v.box(i - 1, -3, -halfW, i + 1, y - 2, halfW, C.STONE_D);
          railOnly.box(i - 1, -1, -halfW, i + 1, y - 1, halfW, 1);
        }
      }
    }
    const bg = new THREE.Group();
    bg.add(v.mesh(solidMat, 0.025));
    const snow = buildSnowCap(v, 2);
    bg.add(snow);
    snowMeshes.push(snow);

    // 七桥风月与玉带桥栏板中段双面汉白玉桥名刻石
    const NAMED_BRIDGES = new Set(['鹊华桥', '芙蓉桥', '秋柳桥', '百花桥', '水西桥', '湖西桥', '北池桥', '玉带桥']);
    if (NAMED_BRIDGES.has(b.name)) {
      const midY = Math.round(2 + b.arch) + 1.5;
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
function buildCruiseBoat(solidMat, boatTitle = '明湖画舫', scale = 0.85) {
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

  const deckAnchor = new THREE.Object3D();
  deckAnchor.position.set(6.8 * (scale / 0.85), 2.35 * (scale / 0.85), 0);
  group.add(deckAnchor);

  const state = {
    name: boatTitle,
    group,
    glowMat,
    x: 60,
    z: -120,
    yaw: 0,
    speed: 6.2,
    getDeckWorldPos(outVec) {
      deckAnchor.getWorldPosition(outVec);
      return outVec;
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

  const cruise = buildCruiseBoat(solidMat, '明湖画舫', 0.85);
  scene.add(cruise.group);

  const eastCruise = buildCruiseBoat(solidMat, '鹊华画舫', 0.68);
  eastCruise.speed = 5.0;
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
  };

  const update = (t, nightFactor) => {
    updateSingleCruise(cruise, mainSpline, t * cruise.speed, t, 14.0);
    updateSingleCruise(eastCruise, eastSpline, t * eastCruise.speed, t, 9.5);

    const lan = 0.25 + nightFactor * 1.6;
    lixia.glowMat.emissiveIntensity = lan;
    gates.glowMat.emissiveIntensity = lan;
    cruise.glowMat.emissiveIntensity = lan * 1.1;
    eastCruise.glowMat.emissiveIntensity = lan * 1.1;
  };

  // 初始化首帧画舫深水坐标，避免 update 前停留在原点 (0,0,0) 与历下亭重叠
  updateSingleCruise(cruise, mainSpline, 0, 0, 14.0);
  updateSingleCruise(eastCruise, eastSpline, 0, 0, 9.5);

  return { chaoran, lixia, gates, cruise, eastCruise, cruises: [cruise, eastCruise], update };
}
