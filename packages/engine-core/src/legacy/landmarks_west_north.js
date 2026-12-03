// 大明湖西区 & 北区 1:1 导览图真实设施补全模块
// 依据：大明湖现场官方导览牌 (01_gateboard_east) + 高德底图 (09_amap_base)
// 西区：藕香榭、龙泉池(+跨渠石桥)、鸳鸯亭、湖西码头、王尽美旧居、扇面亭、铁公祠对联石壁与园门、遐园碑廊石壁
// 北区：北渚台(明湖宝鼎石坛)、曾巩画壁、济南战役临时指挥部旧址、南丰戏楼、闻韶驿
import * as THREE from 'three';
import { Vox } from './voxel/vox.js';
import { buildSnowCap, createSignboard } from './collider.js';

const C = {
  STONE: 0xd8d2c5,
  STONE_D: 0x9e988c,
  MARBLE: 0xedeae2,
  BRICK: 0x6e737b,
  BRICK_D: 0x545961,
  WALL_W: 0xebe6db,
  RED: 0xa82a24,
  RED_D: 0x7e1d19,
  WOOD: 0x6e472b,
  WOOD_L: 0x91623d,
  ROOF: 0x3b444d,
  ROOF_GREEN: 0x2e6b52,
  GOLD: 0xf0c24b,
  LANTERN: 0xff4b2b,
  WATER: 0x2ca9c9,
  WATER_L: 0x67d8ef,
  LEAF: 0x3f8f3a,
  PINK: 0xff82a9,
  ROCK: 0x7a766d,
  ROCK_D: 0x5c5850,
};

function place(v, g, solidMat, glowMat, x, y, z, collider, snowMeshes, minSnowY = 5, rotY = 0, extendBase = true) {
  if (extendBase) {
    // 自动将 y=0 基底向下延伸 2 格填平高差/水际线，杜绝任何建筑悬空漂浮！
    const foot = [];
    v.each((vx, vy, vz) => { if (vy === 0) foot.push([vx, vz]); });
    for (const [fx, fz] of foot) {
      if (!v.has(fx, -1, fz)) v.set(fx, -1, fz, C.STONE_D);
      if (!v.has(fx, -2, fz)) v.set(fx, -2, fz, C.STONE_D);
    }
  }
  const grp = new THREE.Group();
  grp.add(v.mesh(solidMat, 0.025));
  if (g && g.m.size > 0) grp.add(g.mesh(glowMat, 0.01));
  const snow = buildSnowCap(v, minSnowY);
  grp.add(snow);
  snowMeshes.push(snow);
  grp.position.set(x, y, z);
  grp.rotation.y = rotY;
  collider.registerVox(v, x, y, z, rotY);
  return grp;
}

// 1. 西区 · 藕香榭 (-772, 174)：石舫船体稳沉入水（延伸至湖底 y=-3，绝不悬空！）+ 翠绿琉璃瓦重檐舫厅 + 无高差接岸 Z 字曲桥
function buildOuxiangXie(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  // 石舫船身底座直入水面以下（local y=-3..1 -> 世界 Y=-1..3，吃水沉稳！）
  v.box(-8, -3, -5, 8, 1, 5, (x, y, z) => y === 1 ? C.MARBLE : (((x + z) & 1) ? C.STONE : C.STONE_D));
  for (let px = 9; px <= 12; px++) {
    const hw = Math.max(1, 5 - (px - 8));
    v.box(px, -3, -hw, px, 1, hw, (x, y) => y >= 0 ? C.MARBLE : C.STONE_D);
    v.set(px, 2, -hw, C.MARBLE).set(px, 2, hw, C.MARBLE);
  }
  v.set(13, 1, 0, C.MARBLE).set(13, 2, 0, C.GOLD); // 舫首望柱龙头意象
  for (let x = -8; x <= 8; x += 2) {
    v.set(x, 2, -5, C.MARBLE).set(x, 2, 5, C.MARBLE);
  }
  // 舫厅朱红立柱与花格木窗
  for (const px of [-7, -2, 2, 7]) {
    v.box(px, 2, -4, px, 6, -4, C.RED).box(px, 2, 4, px, 6, 4, C.RED);
  }
  v.box(-7, 2, -3, -7, 6, 3, C.WOOD).box(7, 2, -3, 7, 6, 3, C.WOOD);
  // 翠绿琉璃瓦重檐歇山顶
  for (let s = 0; s < 3; s++) {
    v.box(-9 + s, 7 + s, -6 + s, 9 - s, 7 + s, 6 - s, C.ROOF_GREEN);
  }
  v.box(-5, 10, 0, 5, 10, 0, C.GOLD);
  g.set(-7, 6, -5, C.LANTERN).set(7, 6, -5, C.LANTERN);
  g.set(-7, 6, 5, C.LANTERN).set(7, 6, 5, C.LANTERN);

  // Z字形汉白玉石栏曲桥：延伸至西岸陆地 (-823, 178 -> local x=-51)，桥面降为 local y=-1（世界顶 Y=2.0 平接岸地！），桥桩直抵湖底 (local y=-4)
  const bridgeSegs = [
    [-51, 4, -22, 4],
    [-22, 4, -22, -2],
    [-22, -2, -8, -2],
  ];
  const deckSet = new Set();
  for (const [x0, z0, x1, z1] of bridgeSegs) {
    const xa = Math.min(x0, x1), xb = Math.max(x0, x1);
    const za = Math.min(z0, z1), zb = Math.max(z0, z1);
    v.box(xa - 2, -1, za - 2, xb + 2, -1, zb + 2, C.STONE);
    for (let x = xa - 1; x <= xb + 1; x++) {
      for (let z = za - 1; z <= zb + 1; z++) {
        deckSet.add(`${x},${z}`);
      }
    }
    if (za === zb) {
      for (let x = xa; x <= xb; x += 5) {
        v.box(x, -4, za - 2, x, -2, za - 2, C.WOOD).box(x, -4, za + 2, x, -2, za + 2, C.WOOD);
      }
    } else {
      for (let z = za; z <= zb; z += 4) {
        v.box(xa - 2, -4, z, xa - 2, -2, z, C.WOOD).box(xa + 2, -4, z, xa + 2, -2, z, C.WOOD);
      }
    }
  }
  // 东端接水榭台基增设 2 级踏步 (x=-10..-9, y=0) 平缓登上水榭
  v.box(-10, 0, -4, -9, 0, 0, C.STONE);
  for (const [x0, z0, x1, z1] of bridgeSegs) {
    const xa = Math.min(x0, x1), xb = Math.max(x0, x1);
    const za = Math.min(z0, z1), zb = Math.max(z0, z1);
    if (za === zb) {
      for (let x = xa - 2; x <= xb + 2; x++) {
        if (x <= -49 || x >= -10) continue;
        if (!deckSet.has(`${x},${za - 2}`)) v.set(x, 0, za - 2, C.MARBLE);
        if (!deckSet.has(`${x},${za + 2}`)) v.set(x, 0, za + 2, C.MARBLE);
      }
    } else {
      for (let z = za - 2; z <= zb + 2; z++) {
        if (!deckSet.has(`${xa - 2},${z}`)) v.set(xa - 2, 0, z, C.MARBLE);
        if (!deckSet.has(`${xa + 2},${z}`)) v.set(xa + 2, 0, z, C.MARBLE);
      }
    }
  }
  // 水榭北侧亲水小木码头 + 荷塘木桩围堰（木桩直入湖底 local y=-4）
  v.box(-4, -1, -9, 1, -1, -6, C.WOOD_L);
  v.box(-4, -4, -9, -4, -2, -9, C.WOOD).box(1, -4, -9, 1, -2, -9, C.WOOD);
  for (let x = 9; x <= 28; x += 2) {
    v.box(x, -4, 0, x, 0, 0, C.WOOD);
  }

  const grp = place(v, g, solidMat, glowMat, -772, 2, 174, collider, snowMeshes, 7, 0, false);
  const s1 = createSignboard({ title: '藕香榭', width: 4.2, height: 1.5, bgColor: '#162d54' });
  s1.position.set(0.5, 6.05, -5.18);
  s1.rotation.y = Math.PI;
  const s2 = createSignboard({ title: '涵清', width: 3.4, height: 1.35, bgColor: '#3a1410' });
  s2.position.set(0.5, 6.05, 6.18);
  grp.add(s1, s2);
  return grp;
}

// 2. 西区 · 龙泉池 (-795, 108) + 跨渠小石桥 (-795, 38)
function buildLongquanPool(solidMat, glowMat, collider, snowMeshes) {
  const root = new THREE.Group();
  // A) 龙泉池（太湖石叠石涌泉水池）
  {
    const v = new Vox(), g = new Vox();
    v.box(-7, 0, -6, 7, 0, 6, C.STONE_D);
    v.box(-6, 0, -5, 6, 0, 5, (x, y, z) => ((x + z) & 1) ? C.WATER : C.WATER_L);
    // 池周自然驳岸叠石
    for (let x = -7; x <= 7; x++) {
      v.set(x, 1, -6, (x & 1) ? C.ROCK : C.STONE).set(x, 1, 6, (x & 1) ? C.ROCK : C.STONE);
    }
    for (let z = -6; z <= 6; z++) {
      v.set(-7, 1, z, C.ROCK_D).set(7, 1, z, C.ROCK);
    }
    // 西侧引水叠石假山（泉水从叠石间涌出）
    v.box(-6, 1, -3, -3, 4, 2, (x, y, z) => ((x + y + z) & 1) ? C.ROCK : C.ROCK_D);
    v.box(-5, 5, -2, -4, 6, 1, C.ROCK);
    v.box(-3, 1, -1, -2, 2, 0, C.WATER_L);
    // 池畔石碑与石灯
    v.box(5, 1, 4, 6, 4, 5, C.STONE);
    g.set(6, 5, 5, C.LANTERN);
    const pg = place(v, g, solidMat, glowMat, -845, 2, 108, collider, snowMeshes, 4);
    const sign = createSignboard({ title: '龙泉池', subtitle: '引五龙潭清泉入湖', width: 4.0, height: 1.5, bgColor: '#1f3644' });
    sign.position.set(5.5, 3.2, 6.18);
    pg.add(sign);
    root.add(pg);
  }

  // B) 龙泉池北侧跨渠桥已正式升级纳入 map_data.js BRIDGES（当代七桥风月「湖西桥」），此处不再重复造浮空桥
  return root;
}

// 3. 西区 · 鸳鸯亭 (-798, -62) + 湖西码头 (-790, -48，西接陆岸 x=-795、东挑深水 x=-782)
function buildYuanyangAndHuxiDock(solidMat, glowMat, collider, snowMeshes) {
  const root = new THREE.Group();
  // A) 鸳鸯亭（实景纠偏：两座方亭错位以**一角对角相接**，青石方柱、木梁、灰瓦攒尖顶 + 亭畔题名立石！）
  {
    const v = new Vox(), g = new Vox();
    // 两个对角相接的方亭台基：南西亭中心 (-2, -2)，北东亭中心 (2, 2)，在原点 (0, 0) 共用一角相交！
    for (const [cx, cz] of [[-2, -2], [2, 2]]) {
      v.box(cx - 3, 0, cz - 3, cx + 3, 1, cz + 3, C.STONE);
      for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
        v.box(cx + dx, 2, cz + dz, cx + dx, 6, cz + dz, C.STONE_D); // 实景石柱
      }
      // 木额枋横梁
      v.box(cx - 2, 6, cz - 2, cx + 2, 6, cz - 2, C.WOOD).box(cx - 2, 6, cz + 2, cx + 2, 6, cz + 2, C.WOOD);
      v.box(cx - 2, 6, cz - 2, cx - 2, 6, cz + 2, C.WOOD).box(cx + 2, 6, cz - 2, cx + 2, 6, cz + 2, C.WOOD);
      // 灰瓦四角攒尖顶（在 (0, 0) 一角搭接连檐）
      v.box(cx - 3, 7, cz - 3, cx + 3, 7, cz + 3, C.ROOF);
      v.box(cx - 2, 8, cz - 2, cx + 2, 8, cz + 2, C.ROOF);
      v.box(cx - 1, 9, cz - 1, cx + 1, 9, cz + 1, C.ROOF);
      v.set(cx, 10, cz, C.STONE);
      g.set(cx, 6, cz, C.LANTERN);
    }
    // 亭旁题名景石 (-5, 3)
    v.box(-6, 0, 2, -5, 3, 3, C.ROCK);
    const yg = place(v, g, solidMat, glowMat, -798, 2, -62, collider, snowMeshes, 7, Math.PI / 2);
    const sign = createSignboard({ title: '鸳鸯亭', width: 3.2, height: 1.25, bgColor: '#2f2d2a' });
    sign.position.set(2.5, 6.05, 5.18);
    const rockSign = createSignboard({ title: '鸳鸯亭', width: 1.0, height: 2.0, vertical: true, bgColor: '#5c5850', textColor: '#c92a2a', seal: '' });
    rockSign.position.set(-5.0, 2.1, 4.18);
    yg.add(sign, rockSign);
    root.add(yg);
  }

  // B) 湖西码头 (-790, -48)：甲板顶标高对齐全湖码头统一 Y=2.0m（oy=1, y=0），全段满桩直抵湖底 (local y=-3 -> 世界 Y=-2)！
  {
    const v = new Vox(), g = new Vox();
    v.box(-5, 0, -7, 8, 0, 7, (x, y, z) => ((x + z) & 1) ? C.STONE : C.STONE_D);
    v.box(-5, -3, -7, -3, -1, 7, C.STONE_D);
    for (let z = -7; z <= 7; z += 3) {
      v.box(-1, -3, z, -1, -1, z, C.WOOD);
      v.box(3, -3, z, 3, -1, z, C.WOOD);
      v.box(8, -3, z, 8, 2, z, C.WOOD);
    }
    v.box(-3, 1, -6, -3, 5, -6, C.RED).box(-3, 1, 6, -3, 5, 6, C.RED);
    v.box(-4, 6, -7, -2, 6, 7, C.ROOF);
    g.set(-3, 5, -5, C.LANTERN).set(-3, 5, 5, C.LANTERN);
    const dg = place(v, g, solidMat, glowMat, -790, 1, -48, collider, snowMeshes, 6, 0, false);
    const sign = createSignboard({ title: '湖西码头', subtitle: '大明湖西岸游船', width: 4.4, height: 1.5, bgColor: '#162d54' });
    sign.position.set(-1.82, 5.1, 0.5);
    sign.rotation.y = Math.PI / 2;
    dg.add(sign);
    root.add(dg);
  }
  return root;
}

// 4. 西区 · 扇面亭 (-436, 155)（移回遐园与奎虚书藏北侧临湖陆地，紧邻扇面泉，彻底告别旧版 (-418,108) 深水悬空 2m！）
function buildShanmianPavilion(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  // 扇形石台与扇形屋顶
  for (let z = -4; z <= 4; z++) {
    const halfX = Math.round(3 + (z + 4) * 0.55);
    v.box(-halfX, 0, z, halfX, 1, z, C.STONE);
    v.box(-halfX - 1, 7, z, halfX + 1, 7, z, C.ROOF);
    if (z >= -3 && z <= 3) v.box(-halfX, 8, z, halfX, 8, z, C.ROOF);
  }
  for (const [px, pz] of [[-3, -3], [3, -3], [-6, 3], [0, 3], [6, 3]]) {
    v.box(px, 2, pz, px, 6, pz, C.RED);
  }
  g.set(0, 6, 0, C.LANTERN);
  const grp = place(v, g, solidMat, glowMat, -436, 2, 155, collider, snowMeshes, 7, 0.15);
  const sign = createSignboard({ title: '扇面亭', width: 3.6, height: 1.35, bgColor: '#162d54' });
  sign.position.set(0.5, 6.05, -3.18);
  sign.rotation.y = Math.PI;
  grp.add(sign);
  return grp;
}

// 5. 西区 · 铁公祠对联石壁 & 园门 (-518, -280) + 遐园碑廊石壁 (-408, 192)
function buildWestRockWalls(solidMat, glowMat, collider, snowMeshes) {
  const root = new THREE.Group();

  // A) 铁公祠东门垂花园门 (-496, -284)（实景东门为垂花门，名联已归位至小沧浪西廊圆洞门，消除东侧重门重联！）
  {
    const v = new Vox(), g = new Vox();
    v.box(-6, 0, -2, 6, 0, 2, C.STONE_D);
    for (const px of [-5, -2, 2, 5]) {
      v.box(px, 1, 0, px, 6, 0, C.RED);
    }
    // 垂花门莲瓣垂珠意象
    v.set(-2, 5, 1, C.GOLD).set(2, 5, 1, C.GOLD);
    v.box(-5, 1, 0, -3, 5, 0, C.WALL_W).box(3, 1, 0, 5, 5, 0, C.WALL_W);
    v.box(-7, 7, -2, 7, 7, 2, C.ROOF);
    v.box(-5, 8, -1, 5, 8, 1, C.ROOF);
    v.box(-3, 9, 0, 3, 9, 0, C.GOLD);
    g.set(-3, 6, 1, C.LANTERN).set(3, 6, 1, C.LANTERN);

    const wg = place(v, g, solidMat, glowMat, -496, 2, -284, collider, snowMeshes, 7, 0.35);
    const title = createSignboard({ title: '铁公祠', subtitle: '东园垂花门', width: 3.6, height: 1.3, bgColor: '#2c2520' });
    title.position.set(0.5, 6.05, 1.18);
    wg.add(title);
    root.add(wg);
  }

  // B) 遐园碑廊石壁 (-404, 195)（退让西长廊 z=181 与扇面泉 (-413,201)，零穿模！）
  {
    const v = new Vox(), g = new Vox();
    v.box(-1, 0, -9, 1, 1, 9, C.STONE_D);
    v.box(0, 2, -9, 0, 6, 9, (x, y, z) => (z % 4 === 0) ? C.WALL_W : C.ROCK_D);
    v.box(-2, 7, -10, 2, 7, 10, C.ROOF);
    for (let z = -8; z <= 8; z += 4) {
      v.box(2, 1, z, 2, 6, z, C.RED);
      if (z % 8 === 0) g.set(1, 6, z, C.LANTERN);
    }
    const bg = place(v, g, solidMat, glowMat, -404, 2, 195, collider, snowMeshes, 7);
    const sign = createSignboard({ title: '遐园碑廊', subtitle: '历代名士石刻', width: 4.2, height: 1.5, bgColor: '#2b2b2b' });
    sign.position.set(1.18, 5.4, 0.5);
    sign.rotation.y = Math.PI / 2;
    bg.add(sign);
    root.add(bg);
  }
  return root;
}

// 6. 西区 · 王尽美旧居 (-605, 118) + 西南门游客中心 (-795, 225)
function buildWestHistoricBuildings(solidMat, glowMat, collider, snowMeshes) {
  const root = new THREE.Group();
  const buildCourtyardHall = (name, subtitle, x, z, rx, rz, rotY) => {
    const v = new Vox(), g = new Vox();
    v.box(-rx - 1, 0, -rz - 1, rx + 1, 1, rz + 1, C.STONE);
    v.box(-rx, 2, -rz, rx, 7, rz, (px, py, pz) => (Math.abs(px) === rx || Math.abs(pz) === rz) ? C.BRICK : C.WALL_W);
    for (let s = 0; s < 3; s++) v.box(-rx - 1 + s, 8 + s, -rz - 1 + s, rx + 1 - s, 8 + s, rz + 1 - s, C.ROOF);
    v.box(-rx + 3, 11, 0, rx - 3, 11, 0, C.GOLD);
    g.set(-rx + 1, 6, rz + 1, C.LANTERN).set(rx - 1, 6, rz + 1, C.LANTERN);
    const grp = place(v, g, solidMat, glowMat, x, 2, z, collider, snowMeshes, 8, rotY);
    const sign = createSignboard({ title: name, subtitle, width: 5.2, height: 1.8, bgColor: '#1f2937' });
    sign.position.set(0.5, 6.9, rz + 1.18);
    grp.add(sign);
    return grp;
  };
  root.add(buildCourtyardHall('王尽美旧居', '中共一大代表纪念地', -605, 118, 9, 6, 0));

  // 西南门内迎门词碑影壁 (-842, 188)：1:1 复刻实景纯黑光面大理石毛泽东手书《采桑子·重阳》流金草书巨碑 + 两级条石台座 + 四周绿篱草坪！
  {
    const v = new Vox(), g = new Vox();
    // 环绕巨碑的茂密翠绿矮灌木绿篱与两级浅米灰条石须弥基座
    v.box(-7, 0, -2, 7, 0, 2, (x, y, z) => (Math.abs(x) === 7 || Math.abs(z) === 2) ? 0x3b8c3f : C.STONE_D);
    v.box(-6, 1, -1, 6, 1, 1, (x, y, z) => ((x + z) & 1) ? C.STONE : C.STONE_D);
    // 11m 宽 × 4m 高极简庄严纯黑光面大理石整碑（无顶盖、无多余灯笼，完全贴合实景！）
    v.box(-5, 2, 0, 5, 5, 0, 0x14171c);
    const sg = place(v, g, solidMat, glowMat, -842, 2, 188, collider, snowMeshes, 5, -0.35);

    // 专属高分辨率竖排全文黑金行草《采桑子·重阳》碑面贴图（从右至左 11 列鎏金书法 + 左侧大号落款「毛泽东」）
    const buildMaoCalligraphyFace = () => {
      if (typeof document === 'undefined') return null;
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 420;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      // 抛光黑大理石微纹理底色
      const bg = ctx.createLinearGradient(0, 0, 1024, 420);
      bg.addColorStop(0, '#12151a');
      bg.addColorStop(0.5, '#191d24');
      bg.addColorStop(1, '#101318');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1024, 420);

      // 鎏金流光文字渐变
      const gold = ctx.createLinearGradient(0, 20, 0, 400);
      gold.addColorStop(0, '#fff3b8');
      gold.addColorStop(0.45, '#f2c85b');
      gold.addColorStop(1, '#c9962c');
      ctx.fillStyle = gold;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetX = 2;
      ctx.shadowOffsetY = 2;

      // 从右至左竖排《采桑子·重阳》全文（还原实景气势磅礴的纵列布局）
      const cols = [
        '人生易老',
        '天难老，',
        '岁岁重阳。',
        '今又重阳，',
        '战地黄花',
        '分外香。',
        '一年一度',
        '秋风劲，',
        '不似春光。',
        '胜似春光，',
        '寥廓江天',
        '万里霜。',
      ];
      const rightX = 950;
      const colGap = 62;
      ctx.font = 'italic bold 46px WK, "STKaiti", "KaiTi", serif';
      cols.forEach((colText, ci) => {
        const cx = rightX - ci * colGap;
        const chars = [...colText];
        const stepY = 330 / Math.max(4, chars.length);
        const startY = 48 + (ci % 2 === 1 ? 18 : 0);
        chars.forEach((ch, ri) => {
          ctx.fillText(ch, cx + Math.sin(ri * 1.4 + ci) * 3, startY + ri * stepY);
        });
      });

      // 最左侧奔放落款「毛泽东」
      ctx.font = 'italic bold 66px WK, "STKaiti", "KaiTi", serif';
      const sig = ['毛', '泽', '东'];
      sig.forEach((ch, idx) => {
        ctx.fillText(ch, 118 + (idx === 1 ? -6 : 4), 108 + idx * 96);
      });

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.28,
        metalness: 0.35,
        emissive: new THREE.Color('#4a3812'),
        emissiveMap: tex,
        emissiveIntensity: 0.22,
      });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 3.85), mat);
      plane.position.set(0.5, 4.0, 1.06);
      return plane;
    };

    const calligFace = buildMaoCalligraphyFace();
    if (calligFace) {
      sg.add(calligFace);
    } else {
      const frontPoem = createSignboard({
        title: '人生易老天难老 岁岁重阳',
        subtitle: '毛泽东手书《采桑子·重阳》词碑',
        width: 8.6,
        height: 2.5,
        bgColor: '#16191e',
        borderColor: '#b9994c',
        textColor: '#f5d77f',
        seal: '',
      });
      frontPoem.position.set(0.5, 4.0, 1.18);
      sg.add(frontPoem);
    }

    const backPoem = createSignboard({
      title: '胜似春光 寥廓江天万里霜',
      subtitle: '湖光荷影 · 步移景异',
      width: 8.6,
      height: 2.5,
      bgColor: '#16191e',
      borderColor: '#b9994c',
      textColor: '#f5d77f',
      seal: '',
    });
    backPoem.position.set(0.5, 4.0, -0.18);
    backPoem.rotation.y = Math.PI;
    sg.add(backPoem);
    root.add(sg);
  }
  return root;
}

// 7. 北区 · 北渚台（明湖宝鼎三层石坛）(-58, -368) + 曾巩画壁 (-58, -338)
function buildBeizhuAltarAndMural(solidMat, glowMat, collider, snowMeshes) {
  const root = new THREE.Group();

  // A) 北渚台（托起明湖宝鼎的三层汉白玉须弥座石坛 + 四向石阶 + 望柱栏板）
  {
    const v = new Vox(), g = new Vox();
    // 第一层石坛基座 (22×22m)
    v.box(-11, 0, -11, 11, 1, 11, (x, y, z) => ((x + z) & 1) ? C.STONE : C.STONE_D);
    // 第二层汉白玉坛台 (16×16m)
    v.box(-8, 2, -8, 8, 3, 8, C.MARBLE);
    // 坛周汉白玉望柱护栏（四面正中留 5m 宽御道台阶口）
    for (let i = -11; i <= 11; i += 2) {
      if (Math.abs(i) > 3) {
        v.set(i, 2, -11, C.MARBLE).set(i, 2, 11, C.MARBLE);
        v.set(-11, 2, i, C.MARBLE).set(11, 2, i, C.MARBLE);
      }
    }
    for (let i = -8; i <= 8; i += 2) {
      if (Math.abs(i) > 2) {
        v.set(i, 4, -8, C.MARBLE).set(i, 4, 8, C.MARBLE);
        v.set(-8, 4, i, C.MARBLE).set(8, 4, i, C.MARBLE);
      }
    }
    // 四向可登石阶
    v.box(-2, 1, 9, 2, 2, 11, C.STONE);
    v.box(-2, 1, -11, 2, 2, -9, C.STONE);
    v.box(9, 1, -2, 11, 2, 2, C.STONE);
    v.box(-11, 1, -2, -9, 2, 2, C.STONE);
    // 四角仿古宫灯柱
    for (const [lx, lz] of [[-10, -10], [10, -10], [-10, 10], [10, 10]]) {
      v.box(lx, 2, lz, lx, 5, lz, C.STONE);
      g.set(lx, 6, lz, C.LANTERN);
    }
    const ag = place(v, g, solidMat, glowMat, -58, 2, -368, collider, snowMeshes, 4);
    const sign = createSignboard({ title: '北渚台', subtitle: '明湖宝鼎石坛', width: 4.4, height: 1.5, bgColor: '#2c2018' });
    sign.position.set(0.5, 2.8, 12.18);
    ag.add(sign);
    root.add(ag);
  }

  // B) 曾巩画壁 (-58, -338)（北渚台正南临湖大型青石雕花画壁）
  {
    const v = new Vox(), g = new Vox();
    v.box(-11, 0, -1, 11, 1, 1, C.STONE_D);
    v.box(-10, 2, 0, 10, 7, 0, (x, y) => {
      if (Math.abs(x) === 10 || y === 2 || y === 7) return C.MARBLE;
      return ((x + y) % 3 === 0) ? C.STONE : C.ROCK;
    });
    v.box(-12, 8, -2, 12, 8, 2, C.ROOF);
    v.box(-10, 9, -1, 10, 9, 1, C.ROOF);
    v.box(-8, 10, 0, 8, 10, 0, C.GOLD);
    g.set(-10, 6, 1, C.LANTERN).set(10, 6, 1, C.LANTERN);
    const mg = place(v, g, solidMat, glowMat, -58, 2, -338, collider, snowMeshes, 8);
    const sign = createSignboard({ title: '曾巩画壁', subtitle: '北宋齐州知州治水长卷', width: 6.2, height: 2.0, bgColor: '#2c2520' });
    sign.position.set(0.5, 5.2, 1.18);
    mg.add(sign);
    root.add(mg);
  }
  return root;
}

// 8. 北区 · 济南战役临时指挥部旧址 (161, -395) + 南丰戏楼 (317, -284) + 闻韶驿 (582, -348)
function buildNorthExtraLandmarks(solidMat, glowMat, collider, snowMeshes) {
  const root = new THREE.Group();

  // A) 济南战役国民党守军临时指挥部旧址 (130, -376)（归位至月下亭 (130, -351) 正北成仁祠北大厅及地下掩体轴线，南侧白石桥直抵月下亭！）
  {
    const v = new Vox(), g = new Vox();
    // 连接月下亭 (z=-355) 至北大厅的白石小桥与步道（消除 2m 断口！）
    v.box(-2, 0, 7, 2, 0, 20, (x, y, z) => (z >= 15) ? C.MARBLE : (((x + z) & 1) ? C.STONE : C.STONE_D));
    for (let z = 15; z <= 20; z += 2) v.set(-2, 1, z, C.MARBLE).set(2, 1, z, C.MARBLE);
    v.box(-9, 0, -6, 9, 1, 6, C.STONE);
    v.box(-8, 2, -5, 8, 7, 5, (x, y, z) => (Math.abs(x) === 8 || Math.abs(z) === 5) ? C.BRICK : C.WALL_W);
    // 南侧偏东下沉式青砖地下掩体入口意象
    v.box(3, 0, 6, 7, 3, 9, C.BRICK_D);
    v.box(4, 1, 7, 6, 2, 9, C.ROCK_D);
    for (let s = 0; s < 3; s++) v.box(-9 + s, 8 + s, -6 + s, 9 - s, 8 + s, 6 - s, C.ROOF);
    g.set(-5, 6, 6, C.LANTERN).set(5, 6, 6, C.LANTERN);
    const jg = place(v, g, solidMat, glowMat, 130, 2, -376, collider, snowMeshes, 8);
    const sign = createSignboard({ title: '济南战役国民党守军临时指挥部旧址', subtitle: '成仁祠北大厅地下室', width: 8.6, height: 2.05, bgColor: '#5c1818' });
    sign.position.set(0.5, 6.85, 6.18);
    jg.add(sign);
    root.add(jg);
  }

  // B) 南丰戏楼 (331, -293)（纯陆地且与南丰祠南墙 z=-301 及雨荷厅 x>=340 均留净距零穿模；镂空中央大厅挑空，配木梯直上东西两层看台！）
  {
    const v = new Vox(), g = new Vox();
    v.box(-6, 0, -6, 6, 1, 6, C.STONE);
    // 南侧主戏台（z=2..5 抬高台口朝北正对南丰祠院）
    v.box(-4, 2, 2, 4, 3, 5, C.WOOD);
    v.box(-5, 2, 5, 5, 7, 5, (x) => (Math.abs(x) === 5) ? C.RED : C.WALL_W);
    // 东西两侧双层看台、木栏与登楼木梯
    for (const sx of [-1, 1]) {
      const x0 = sx < 0 ? -5 : 3, x1 = sx < 0 ? -3 : 5;
      v.box(x0, 2, -5, x1, 2, 2, C.WOOD_L);
      v.box(x0, 6, -5, x1, 6, 2, C.WOOD_L);
      const railX = sx < 0 ? -3 : 3;
      for (let z = -4; z <= 1; z += 2) v.set(railX, 3, z, C.RED).set(railX, 7, z, C.RED);
      // 东西两翼登二层看台木梯 (z = -5..-2)
      for (let st = 0; st < 4; st++) {
        v.set(sx * 4, 2 + st, -5 + st, C.WOOD);
      }
      v.box(sx * 5, 2, -5, sx * 5, 11, 5, (x, y, z) => (Math.abs(z) === 5 || y === 6) ? C.RED : C.WALL_W);
    }
    for (const px of [-5, -2, 2, 5]) v.box(px, 2, -5, px, 11, -5, C.RED);
    // 下层外挑腰檐（仅沿四周出檐，中央完全挑空留给二层看台通透视线！）
    for (let x = -7; x <= 7; x++) {
      for (let z = -7; z <= 7; z++) {
        if (Math.abs(x) >= 6 || Math.abs(z) >= 6) v.set(x, 8, z, C.ROOF);
      }
    }
    for (let s = 0; s < 3; s++) v.box(-6 + s, 12 + s, -6 + s, 6 - s, 12 + s, 6 - s, C.ROOF);
    v.box(-3, 15, 0, 3, 15, 0, C.GOLD);
    g.set(-5, 7, -6, C.LANTERN).set(5, 7, -6, C.LANTERN);
    const ng = place(v, g, solidMat, glowMat, 331, 2, -293, collider, snowMeshes, 8);
    const signN = createSignboard({ title: '南丰戏楼', subtitle: '清光绪方形古戏台', width: 4.8, height: 1.75, bgColor: '#3a1410' });
    signN.position.set(0.5, 10.6, -5.18);
    signN.rotation.y = Math.PI;
    const signS = createSignboard({ title: '南丰戏楼', width: 4.4, height: 1.55, bgColor: '#3a1410' });
    signS.position.set(0.5, 10.6, 6.18);
    ng.add(signN, signS);
    root.add(ng);
  }

  // C) 闻韶驿 (582, -348)（东门东侧曲艺文化仿古院落）
  {
    const v = new Vox(), g = new Vox();
    v.box(-11, 0, -8, 11, 1, 8, C.STONE);
    v.box(-10, 2, -7, 10, 7, 7, (x, y, z) => (Math.abs(x) === 10 || Math.abs(z) === 7) ? C.RED : C.WALL_W);
    for (let s = 0; s < 4; s++) v.box(-12 + s, 8 + s, -9 + s, 12 - s, 8 + s, 9 - s, C.ROOF);
    v.box(-6, 12, 0, 6, 12, 0, C.GOLD);
    g.set(-9, 7, 8, C.LANTERN).set(9, 7, 8, C.LANTERN);
    const wg = place(v, g, solidMat, glowMat, 582, 2, -348, collider, snowMeshes, 8);
    const sign = createSignboard({ title: '闻韶驿', subtitle: '曲山艺海 · 东门雅集', width: 4.8, height: 1.75, bgColor: '#162d54' });
    sign.position.set(0.5, 6.9, 8.18);
    wg.add(sign);
    root.add(wg);
  }

  return root;
}

export function buildWestNorthLandmarks(scene, solidMat, collider, snowMeshes) {
  const glowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: new THREE.Color(0xff9933),
    emissiveIntensity: 0.32,
  });

  scene.add(buildOuxiangXie(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildLongquanPool(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildYuanyangAndHuxiDock(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildShanmianPavilion(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildWestRockWalls(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildWestHistoricBuildings(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildBeizhuAltarAndMural(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildNorthExtraLandmarks(solidMat, glowMat, collider, snowMeshes));

  return {
    update(nightFactor) {
      glowMat.emissiveIntensity = 0.25 + nightFactor * 1.65;
    },
  };
}
