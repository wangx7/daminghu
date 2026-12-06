// Phase 2 大明湖全景点建筑扩展库（2.0 升级：全建筑 3D 立体碰撞 + 屋顶冬季积雪层 + 高清中文牌匾/名联）
import * as THREE from 'three';
import { Vox, charMaterial, hash } from './voxel/vox.js';
import { bird } from './voxel/cast.js';
import { buildSnowCap, createSignboard } from './collider.js';
import { buildRoofTiles } from './roof_tiles.js';

const C = {
  BRICK: 0x6e737b,
  BRICK_D: 0x545961,
  STONE: 0xd8d2c5,
  STONE_D: 0xb5aea0,
  MARBLE: 0xedeae2,
  RED: 0xa82a24,
  RED_D: 0x7e1d19,
  WOOD: 0x6e472b,
  ROOF: 0x3b444d,
  ROOF_GREEN: 0x2f6b55,
  ROOF_GREEN_D: 0x2c5847,
  GOLD: 0xf0c24b,
  WALL_W: 0xebe5d8,
  ROCK: 0x82878c,
  BRONZE: 0x4b5c49,
  LANTERN: 0xff5a2b,
  GLOW_WARM: 0xffc952,
  BAMBOO: 0x4ca64c,
};

export function makeGlowMat() {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: new THREE.Color(0xff9933),
    emissiveIntensity: 0.3,
  });
}

// 传统中式围合院墙生成器（粉墙黛瓦 + 青石方砖院地 + 宽敞朱红垂花院门 + 门前灯笼，团团可自由进出院子！）
function addCourtyard(v, g, x0, z0, x1, z1, gateSide = 'south') {
  // 院内青石方砖地面
  v.box(x0, 0, z0, x1, 0, z1, (x, y, z) => ((x + z) & 1) ? C.STONE : C.STONE_D);
  const cx = Math.round((x0 + x1) / 2);
  const cz = Math.round((z0 + z1) / 2);

  // 四周粉墙黛瓦院墙（y = 1..4，顶覆黛青瓦 y = 5）
  for (let x = x0; x <= x1; x++) {
    const openN = gateSide === 'north' && Math.abs(x - cx) <= 2;
    const openS = gateSide === 'south' && Math.abs(x - cx) <= 2;
    if (!openN) { v.box(x, 1, z0, x, 4, z0, C.WALL_W); v.set(x, 5, z0, C.ROOF); }
    if (!openS) { v.box(x, 1, z1, x, 4, z1, C.WALL_W); v.set(x, 5, z1, C.ROOF); }
  }
  for (let z = z0; z <= z1; z++) {
    const openW = gateSide === 'west' && Math.abs(z - cz) <= 2;
    const openE = gateSide === 'east' && Math.abs(z - cz) <= 2;
    if (!openW) { v.box(x0, 1, z, x0, 4, z, C.WALL_W); v.set(x0, 5, z, C.ROOF); }
    if (!openE) { v.box(x1, 1, z, x1, 4, z, C.WALL_W); v.set(x1, 5, z, C.ROOF); }
  }

  // 院门朱红门框 + 飞檐门楼 + 一对红灯笼
  if (gateSide === 'north' || gateSide === 'south') {
    const gz = gateSide === 'north' ? z0 : z1;
    const out = gateSide === 'north' ? -1 : 1;
    v.box(cx - 3, 1, gz, cx - 3, 5, gz, C.RED).box(cx + 3, 1, gz, cx + 3, 5, gz, C.RED);
    v.box(cx - 3, 5, gz, cx + 3, 5, gz, C.RED_D);
    v.box(cx - 4, 6, gz - 1, cx + 4, 6, gz + 1, C.ROOF);
    v.box(cx - 3, 7, gz, cx + 3, 7, gz, C.GOLD);
    g.set(cx - 3, 5, gz + out, C.LANTERN).set(cx + 3, 5, gz + out, C.LANTERN);
  } else {
    const gx = gateSide === 'west' ? x0 : x1;
    const out = gateSide === 'west' ? -1 : 1;
    v.box(gx, 1, cz - 3, gx, 5, cz - 3, C.RED).box(gx, 1, cz + 3, gx, 5, cz + 3, C.RED);
    v.box(gx, 5, cz - 3, gx, 5, cz + 3, C.RED_D);
    v.box(gx - 1, 6, cz - 4, gx + 1, 6, cz + 4, C.ROOF);
    v.box(gx, 7, cz - 3, gx, 7, cz + 3, C.GOLD);
    g.set(gx + out, 5, cz - 3, C.LANTERN).set(gx + out, 5, cz + 3, C.LANTERN);
  }
}

function finalizeBuilding(v, g, solidMat, glowMat, x, y, z, collider, snowMeshes, minSnowY = 5, rotY = 0) {
  // 自动在 y=0 处向下延伸 2 格石砌防悬空基座，确保临水建筑任何角度绝不露底缝
  const foot = [];
  v.each((vx, vy, vz) => { if (vy === 0) foot.push([vx, vz]); });
  for (const [fx, fz] of foot) {
    v.set(fx, -1, fz, C.STONE_D).set(fx, -2, fz, C.STONE_D);
  }
  const grp = new THREE.Group();
  grp.add(v.mesh(solidMat, 0.03, g), g.mesh(glowMat, 0.01));
  const snow = buildSnowCap(v, minSnowY);
  grp.add(snow);
  snowMeshes.push(snow);
  grp.position.set(x, y, z);
  grp.rotation.y = rotY;
  collider.registerVox(v, x, y, z, rotY);
  return grp;
}

// 1. 北极阁（7m 高台 + 36 级细分青石阶 + 连续光滑双道青石滑梯 + 阶前 1984 移栽双古银杏 + 钟鼓亭与殿内真武神龛）
export function buildBeijige(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  // 青灰条石高台
  v.box(-9, 0, -14, 9, 7, 14, (x, y, z) => (y % 2 === 0 && ((x + z) & 3) === 0) ? C.BRICK_D : C.BRICK);
  for (let x = -9; x <= 9; x += 2) {
    v.set(x, 8, -14, C.MARBLE);
    if (Math.abs(x) > 3) v.set(x, 8, 14, C.MARBLE);
  }
  for (let z = -14; z <= 14; z += 2) { v.set(-9, 8, z, C.MARBLE).set(9, 8, z, C.MARBLE); }
  // 朝南（+Z）可攀登碰撞阶梯底芯（较 36 级石阶踏面内收 1 格，绝不刺穿光滑青石滑道与细密石阶！）
  for (let i = 0; i < 7; i++) {
    v.box(-4, 0, 15 + i, 4, 6 - i, 15 + i, C.STONE_D);
  }
  v.box(-4, 0, 22, 4, 0, 23, C.STONE_D);
  v.box(-5, 7, 14, -5, 9, 14, C.MARBLE).box(5, 7, 14, 5, 9, 14, C.MARBLE); // 阶顶左右汉白玉石狮

  // 主殿（正门敞开可见殿内真武鎏金造像神龛意象）
  for (let x = -7; x <= 7; x++) {
    for (let z = -10; z <= 6; z++) {
      const onWall = Math.abs(x) === 7 || z === -10 || z === 6;
      if (!onWall) continue;
      if (z === 6 && Math.abs(x) <= 1) {
        v.box(x, 13, z, x, 14, z, C.RED);
        continue;
      }
      for (let y = 8; y <= 14; y++) {
        v.set(x, y, z, (Math.abs(x) === 7 || z === 6 || z === -10) && (Math.abs(x) % 3 === 1 || y === 14) ? C.RED : C.WALL_W);
      }
    }
  }
  // 殿内玄天上帝（真武）神台金像意象
  v.box(-2, 8, -7, 2, 9, -5, C.STONE_D);
  v.box(-1, 10, -6, 1, 12, -6, C.GOLD);
  g.set(0, 11, -5, C.GLOW_WARM);

  for (let step = 0; step < 5; step++) {
    const rx = 9 - step, rz = 10 - step;
    v.box(-rx, 15 + step, -2 - rz, rx, 15 + step, -2 + rz, step % 2 ? C.ROOF_GREEN_D : C.ROOF_GREEN);
  }
  v.box(-3, 20, -2, 3, 20, -2, C.GOLD);
  g.set(-8, 14, 7, C.LANTERN).set(8, 14, 7, C.LANTERN);

  // 高台南侧左右钟楼与鼓楼双小亭
  for (const sx of [-7, 7]) {
    for (const [px, pz] of [[sx - 1, 9], [sx + 1, 9], [sx - 1, 13], [sx + 1, 13]]) {
      v.box(px, 8, pz, px, 12, pz, C.RED);
    }
    v.box(sx - 2, 13, 8, sx + 2, 13, 14, C.ROOF_GREEN);
    v.box(sx - 1, 14, 9, sx + 1, 14, 13, C.ROOF);
    v.set(sx, 15, 11, C.GOLD);
  }

  // 阶前东西两侧 1984 年移栽的古银杏对植（BO-0453 14.5m / BO-0452 18.5m）已迁至四季联动 InstancedMesh 植被系统（vegetation.js），
  // 外移避开钟鼓亭屋檐与东侧青云道长，实现春夏翠绿、金秋满树灿黄、冬日疏枝覆雪的真实季相！

  const grp = finalizeBuilding(v, g, solidMat, glowMat, 161, 2, -355, collider, snowMeshes, 7);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 13 && (color === C.ROOF_GREEN || color === C.ROOF_GREEN_D || color === C.ROOF),
    (x, z) => z > 8 && Math.abs(x) > 4
      ? Math.abs(z - 11.5) > Math.abs(Math.abs(x - 0.5) - 7)
      : Math.abs(z + 1.5) > 4 && Math.abs(z + 1.5) - 4 > Math.abs(x - 0.5) * 0.65,
  ));

  // 细分 36 级青石踏步（合并为单个 InstancedMesh，36 DrawCall -> 1 DrawCall！）+ 两条光滑斜坡青石滑道 + 精准匹配踏面高度的连续碰撞体！
  const stepMat = new THREE.MeshStandardMaterial({ color: 0xcfc9bc, roughness: 0.72 });
  const slideMat = new THREE.MeshStandardMaterial({ color: 0xe8e5dc, roughness: 0.22, metalness: 0.1 });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xd5d0c4, roughness: 0.55 });
  const stepGeo = new THREE.BoxGeometry(9.0, 0.34, 0.48);
  const stepsInst = new THREE.InstancedMesh(stepGeo, stepMat, 36);
  const _stepM = new THREE.Matrix4();
  for (let s = 0; s < 36; s++) {
    const frac = s / 35;
    const sy = 7.83 - frac * 7.66;
    const sz = 15.30 + frac * 8.60;
    _stepM.makeTranslation(0.5, sy, sz);
    stepsInst.setMatrixAt(s, _stepM);
    // 每 2 级注册一个对齐视觉踏面顶缘的碰撞块（彻底消除玩家登阶下沉 0.8~1.5m！）
    if (s % 2 === 0 || s === 35) {
      const topWorldY = 2.0 + sy + 0.17;
      collider.addBoxVolume(161 - 4.0, 2.0, -355 + sz - 0.32, 161 + 5.0, topWorldY, -355 + sz + 0.32);
    }
  }
  stepsInst.instanceMatrix.needsUpdate = true;
  stepsInst.receiveShadow = true;
  stepsInst.castShadow = true;
  grp.add(stepsInst);
  const slopePitch = Math.atan2(7.66, 8.60);
  const slopeLen = Math.hypot(8.90, 7.93);
  const slideGeo = new THREE.BoxGeometry(0.96, 0.48, slopeLen);
  const curbGeo = new THREE.BoxGeometry(0.12, 0.58, slopeLen);
  for (const sx of [-1.5, 2.5]) {
    const slide = new THREE.Mesh(slideGeo, slideMat);
    slide.position.set(sx, 4.17, 19.68);
    slide.rotation.x = slopePitch;
    const curbL = new THREE.Mesh(curbGeo, curbMat);
    curbL.position.set(sx - 0.50, 4.21, 19.71);
    curbL.rotation.x = slopePitch;
    const curbR = new THREE.Mesh(curbGeo, curbMat);
    curbR.position.set(sx + 0.50, 4.21, 19.71);
    curbR.rotation.x = slopePitch;
    grp.add(slide, curbL, curbR);
  }

  const sign = createSignboard({ title: '北极阁', width: 5.0, height: 1.85, tilt: 0.08 });
  sign.position.set(0.5, 13.8, 7.18);
  grp.add(sign);
  return grp;
}

// 2. 铁公祠 & 小沧浪 & 得月亭（实景纠偏：小沧浪卷棚顶、得月亭移至小沧浪东侧改为八角重檐攒尖顶、名联归位西廊圆洞门、湖山一览楼升二层！）
export function buildTiegongci(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  // 院落围墙（南向临湖敞开，西侧留圆洞门通道）
  addCourtyard(v, g, -26, -13, 25, 7, 'south');
  // 铁公祠正殿
  v.box(-10, 0, -10, 10, 1, 3, C.STONE);
  v.box(-8, 2, -8, 8, 7, 1, (x, y, z) => (Math.abs(x) === 8 || Math.abs(z) === 1 || z === -8) ? C.RED : C.WALL_W);
  for (let s = 0; s < 5; s++) v.box(-10 + s, 8 + s, -10 + s, 10 - s, 8 + s, 3 - s, C.ROOF);
  v.box(-5, 13, -3, 5, 13, -3, C.GOLD);

  // 西廊砖拱圆洞门（嵌清嘉庆刘凤诰「四面荷花三面柳，一城山色半城湖」石刻真迹位置！）
  v.box(-20, 0, 2, -18, 0, 12, C.STONE_D);
  for (let z = 2; z <= 12; z++) {
    for (let y = 1; y <= 6; y++) {
      const dz = z - 7;
      if (Math.hypot(dz, y - 2.6) < 2.3) continue; // 圆润砖拱洞门通行口
      v.set(-19, y, z, y <= 2 ? C.BRICK_D : C.WALL_W);
    }
    v.box(-20, 7, z, -18, 7, z, C.ROOF);
  }

  // 东北侧「湖山一览楼」（升级为二层重檐楼阁）
  v.box(13, 0, -10, 23, 1, 2, C.STONE);
  v.box(14, 2, -9, 22, 6, 1, (x, y, z) => (x === 14 || x === 22 || z === 1) ? C.RED : C.WALL_W);
  v.box(12, 7, -11, 24, 7, 3, C.ROOF);
  v.box(15, 8, -8, 21, 11, 0, (x, y, z) => (x === 15 || x === 21 || z === 0) ? C.RED_D : C.WALL_W);
  for (let s = 0; s < 3; s++) v.box(14 + s, 12 + s, -9 + s, 22 - s, 12 + s, 1 - s, C.ROOF);
  v.box(17, 15, -4, 19, 15, -4, C.GOLD);

  // 院内松竹梅意象与东侧曲廊
  for (const [bx, bz] of [[-24, -8], [-23, -8], [11, -10], [12, -10]]) v.box(bx, 1, bz, bx, 6, bz, C.BAMBOO);
  for (let z = 2; z <= 11; z++) {
    v.box(10, 0, z, 12, 0, z, C.STONE);
    if (z % 3 === 0) v.box(10, 1, z, 10, 5, z, C.RED).box(12, 1, z, 12, 5, z, C.RED);
    v.box(9, 6, z, 13, 6, z, C.ROOF);
  }

  // 临水「小沧浪亭」（灰瓦卷棚圆脊顶 + 临池美人靠 + 漏窗曲廊）
  v.box(-6, 0, 8, 6, 1, 18, C.MARBLE);
  for (const [px, pz] of [[-5, 9], [5, 9], [-5, 17], [5, 17], [0, 9], [0, 17]]) v.box(px, 2, pz, px, 6, pz, C.RED);
  for (let x = -5; x <= 5; x++) if (Math.abs(x) >= 2) v.set(x, 2, 17, C.WOOD);
  // 卷棚硬山/歇山圆润双脊（不设金色尖正脊，还原小沧浪标志性卷棚顶）
  v.box(-7, 7, 7, 7, 7, 19, C.ROOF);
  v.box(-6, 8, 9, 6, 8, 17, C.ROOF);
  v.box(-5, 9, 11, 5, 9, 15, C.ROOF);

  // 东西两侧临水赏荷曲廊（西连西廊洞门，东连得月亭）
  for (const [x0, x1] of [[-18, -7], [7, 16]]) {
    v.box(x0, 0, 12, x1, 1, 15, C.STONE);
    for (let x = x0; x <= x1; x++) {
      v.set(x, 2, 15, C.MARBLE);
      if ((x - x0) % 4 === 0) v.box(x, 2, 12, x, 5, 12, C.RED).box(x, 2, 15, x, 5, 15, C.RED);
    }
    v.box(x0 - 1, 6, 11, x1 + 1, 6, 16, C.ROOF);
    v.box(x0, 7, 13, x1, 7, 14, C.ROOF);
  }

  // 小沧浪东邻「得月亭」（1929 年建：八角重檐攒尖顶红柱亭，局部中心 (21, 15) -> 世界 (-508, -276) 稳立东侧陆地！）
  {
    const dx0 = 21, dz0 = 15;
    const inOct = (px, pz, R) => Math.max(Math.abs(px), Math.abs(pz)) <= R && (Math.abs(px) + Math.abs(pz)) <= Math.round(R * 1.414);
    for (let px = -5; px <= 5; px++) for (let pz = -5; pz <= 5; pz++) {
      if (inOct(px, pz, 5)) v.box(dx0 + px, 0, dz0 + pz, dx0 + px, 1, dz0 + pz, C.MARBLE);
    }
    for (const [px, pz] of [[4, 1], [1, 4], [-1, 4], [-4, 1], [-4, -1], [-1, -4], [1, -4], [4, -1]]) {
      v.box(dx0 + px, 2, dz0 + pz, dx0 + px, 6, dz0 + pz, C.RED);
    }
    // 下层八角飞檐
    for (let s = 0; s < 2; s++) {
      const R = 6 - s;
      for (let px = -R; px <= R; px++) for (let pz = -R; pz <= R; pz++) {
        if (inOct(px, pz, R)) v.set(dx0 + px, 7 + s, dz0 + pz, s === 0 ? C.ROOF_GREEN : C.ROOF);
      }
    }
    // 上层重檐攒尖顶
    for (let s = 0; s < 4; s++) {
      const R = 4 - s;
      for (let px = -R; px <= R; px++) for (let pz = -R; pz <= R; pz++) {
        if (inOct(px, pz, R)) v.set(dx0 + px, 9 + s, dz0 + pz, s === 0 ? C.RED_D : C.ROOF);
      }
    }
    v.box(dx0, 13, dz0, dx0, 14, dz0, C.GOLD);
    g.set(dx0 - 4, 6, dz0 + 4, C.LANTERN).set(dx0 + 4, 6, dz0 + 4, C.LANTERN);
  }

  g.set(-6, 6, 18, C.LANTERN).set(6, 6, 18, C.LANTERN).set(18, 6, 2, C.LANTERN);

  const grp = finalizeBuilding(v, g, solidMat, glowMat, -529, 2, -291, collider, snowMeshes, 6);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 6 && (color === C.ROOF || color === C.ROOF_GREEN),
    (x, z) => {
      if (x > 14.5 && z > 8.5) return Math.abs(z - 15.5) > Math.abs(x - 21.5);
      if (x < -17.5 && z > 1.5 && z < 12.5) return false;
      if (x >= 9 && x <= 13.5 && z >= 2 && z <= 11.5) return false;
      return true;
    },
  ));
  const sign = createSignboard({ title: '铁公祠', width: 4.8, height: 1.8 });
  sign.position.set(0.5, 6.9, 2.18);

  const signYilan = createSignboard({ title: '湖山一览楼', width: 4.2, height: 1.45 });
  signYilan.position.set(18.5, 11.1, 1.18);

  const sign2 = createSignboard({ title: '小沧浪亭', subtitle: '沧浪荷韵', width: 4.0, height: 1.45 });
  sign2.position.set(0.5, 6.05, 18.18);
  // 小沧浪本亭柱联（垂柳荷池与佛山倒影意境，避免与西廊洞门名联重复）
  const xclU = createSignboard({ title: '环城喜溢千家雨', width: 0.88, height: 4.0, vertical: true });
  xclU.position.set(5.5, 4.1, 18.16);
  const xclL = createSignboard({ title: '落日明生万井烟', width: 0.88, height: 4.0, vertical: true });
  xclL.position.set(-4.5, 4.1, 18.16);

  // 西廊洞门嵌壁名联（刘凤诰撰、铁保书「四面荷花三面柳，一城山色半城湖」真实原位！）
  const moonGateU = createSignboard({ title: '四面荷花三面柳', width: 0.86, height: 3.9, vertical: true, bgColor: '#2d3134', textColor: '#f2ead3' });
  moonGateU.position.set(-17.82, 3.8, 4.0);
  moonGateU.rotation.y = Math.PI / 2;
  const moonGateL = createSignboard({ title: '一城山色半城湖', width: 0.86, height: 3.9, vertical: true, bgColor: '#2d3134', textColor: '#f2ead3' });
  moonGateL.position.set(-17.82, 3.8, 10.5);
  moonGateL.rotation.y = Math.PI / 2;

  // 东侧八角重檐「得月亭」匾额
  const deyueSign = createSignboard({ title: '得月亭', width: 3.4, height: 1.3 });
  deyueSign.position.set(21.5, 6.05, 20.18);

  grp.add(sign, signYilan, sign2, xclU, xclL, moonGateU, moonGateL, deyueSign);
  return grp;
}

// 3. 稼轩祠（三进轴线实景升级：一进北门影壁竹庭 -> 二进卷棚顶正厅（敞门见辛弃疾彩塑+两侧回廊书作碑刻）-> 三进两层临湖楼阁！）
export function buildJiaxuan(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  addCourtyard(v, g, -20, -20, 20, 16, 'north');
  // 一进院内孤峰太湖石假山与翠竹
  v.box(-2, 0, -14, 2, 1, -12, C.STONE_D);
  v.box(-1, 2, -13, 1, 3, -13, C.STONE).set(0, 4, -13, C.STONE);
  for (const bx of [-15, -14, 14, 15]) v.box(bx, 1, -15, bx, 6 + (bx & 1), -15, C.BAMBOO);

  // 二进卷棚顶纪念正厅 (z = -7..0，北向抱厦敞门可见殿内辛弃疾塑像，东西回廊嵌书作石刻！)
  v.box(-12, 0, -7, 12, 1, 0, C.STONE);
  for (let x = -10; x <= 10; x++) {
    for (let z = -6; z <= -1; z++) {
      const onWall = Math.abs(x) === 10 || z === -6 || z === -1;
      if (!onWall) continue;
      if ((z === -6 || z === -1) && Math.abs(x) <= 2) {
        v.set(x, 6, z, C.RED);
        continue;
      }
      for (let y = 2; y <= 6; y++) {
        v.set(x, y, z, (Math.abs(x) === 10 || Math.abs(x) === 4) ? C.RED : C.WALL_W);
      }
    }
  }
  // 殿内辛弃疾塑像（青铜古装词人立像 + 石座）
  v.box(-1, 2, -3, 1, 2, -3, C.MARBLE);
  v.box(0, 3, -3, 0, 5, -3, C.BRONZE).set(0, 6, -3, C.GOLD);
  // 卷棚青瓦双脊屋顶
  v.box(-12, 7, -8, 12, 7, 1, C.ROOF);
  v.box(-11, 8, -6, 11, 8, -1, C.ROOF);
  v.box(-10, 9, -5, 10, 9, -2, C.ROOF);
  g.set(-9, 6, -7, C.LANTERN).set(9, 6, -7, C.LANTERN);

  // 东西两侧碑刻回廊（嵌书作刻石意象）
  for (const sx of [-1, 1]) {
    const x0 = sx < 0 ? -18 : 13, x1 = sx < 0 ? -14 : 18;
    v.box(x0, 0, -10, x1, 1, 5, C.STONE);
    const outerX = sx < 0 ? x0 : x1;
    const innerX = sx < 0 ? x1 : x0;
    for (let z = -9; z <= 4; z++) {
      v.box(outerX, 2, z, outerX, 5, z, (z % 2 === 0) ? C.ROCK : C.WALL_W); // 嵌壁书作石刻
      if (z % 3 === 0) v.box(innerX, 2, z, innerX, 5, z, C.RED);
    }
    v.box(x0 - 1, 6, -10, x1 + 1, 6, 5, C.ROOF);
  }

  // 三进两层临湖楼阁 (z = 5..14)
  v.box(-11, 0, 5, 11, 1, 14, C.STONE);
  v.box(-9, 2, 6, 9, 6, 13, (x, y, z) => (Math.abs(x) === 9 || z === 6 || z === 13) ? C.RED : C.WALL_W);
  v.box(-11, 7, 4, 11, 7, 15, C.ROOF);
  v.box(-8, 8, 7, 8, 11, 12, (x, y, z) => (Math.abs(x) === 8 || z === 7 || z === 12) ? C.RED_D : C.WALL_W);
  for (let s = 0; s < 4; s++) v.box(-10 + s, 12 + s, 5 + s, 10 - s, 12 + s, 14 - s, C.ROOF);
  v.box(-5, 16, 9, 5, 16, 9, C.GOLD);
  g.set(-9, 7, 5, C.LANTERN).set(9, 7, 5, C.LANTERN);

  const grp = finalizeBuilding(v, g, solidMat, glowMat, -525, 2, 106, collider, snowMeshes, 7);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 6 && color === C.ROOF,
    (x, z) => !((x <= -13 || x >= 12) && z >= -10 && z <= 6),
  ));
  // 按实拍 01_jiaxuanci_gate：主匾「辛稼轩纪念祠」高悬于北大门门额上方，二进正厅悬「稼轩祠」与名联
  const gateSign = createSignboard({ title: '辛稼轩纪念祠', width: 6.8, height: 1.9, bgColor: '#1b1a18' });
  gateSign.position.set(0.5, 6.4, -21.2);
  gateSign.rotation.y = Math.PI;
  const sign = createSignboard({ title: '稼轩祠', width: 4.6, height: 1.65, bgColor: '#1b1a18' });
  sign.position.set(0.5, 6.15, -7.18);
  sign.rotation.y = Math.PI;
  const cL = createSignboard({ title: '铁板铜琶继东坡高唱大江东去', width: 0.88, height: 4.6, vertical: true, bgColor: '#3a1410' });
  cL.position.set(-4.5, 4.3, -6.18); cL.rotation.y = Math.PI;
  const cR = createSignboard({ title: '美芹悲黍冀南宋莫随鸿雁南飞', width: 0.88, height: 4.6, vertical: true, bgColor: '#3a1410' });
  cR.position.set(4.5, 4.3, -6.18); cR.rotation.y = Math.PI;
  grp.add(gateSign, sign, cL, cR);
  return grp;
}

// 4A. 南丰祠 (317, -316，曾巩祠，按 OSM 44×40m 格局扩容带东西配殿)
export function buildNanfengciMain(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  addCourtyard(v, g, -19, -16, 19, 15, 'south');
  v.box(-12, 0, -11, 12, 1, 2, C.STONE);
  for (let x = -10; x <= 10; x++) {
    for (let z = -9; z <= 0; z++) {
      const onWall = Math.abs(x) === 10 || z === -9 || z === 0;
      if (!onWall) continue;
      if (z === 0 && Math.abs(x) <= 2) {
        v.set(x, 7, z, C.RED);
        continue;
      }
      for (let y = 2; y <= 7; y++) v.set(x, y, z, (Math.abs(x) === 10 || z === 0) ? C.RED : C.WALL_W);
    }
  }
  // 殿内北宋文豪曾巩塑像意象
  v.box(-1, 2, -6, 1, 2, -5, C.MARBLE);
  v.box(0, 3, -6, 0, 5, -6, C.BRONZE).set(0, 6, -6, C.GOLD);
  for (let s = 0; s < 4; s++) v.box(-12 + s, 8 + s, -11 + s, 12 - s, 8 + s, 2 - s, C.ROOF);
  // 东西厢房
  for (const sx of [-1, 1]) {
    const x0 = sx < 0 ? -17 : 12, x1 = sx < 0 ? -12 : 17;
    v.box(x0, 0, -4, x1, 1, 9, C.STONE);
    v.box(x0 + 1, 2, -3, x1 - 1, 5, 8, C.WALL_W);
    for (let s = 0; s < 3; s++) v.box(x0 + s, 6 + s, -4 + s, x1 - s, 6 + s, 9 - s, C.ROOF);
  }
  g.set(-10, 7, 1, C.LANTERN).set(10, 7, 1, C.LANTERN);

  const grp = finalizeBuilding(v, g, solidMat, glowMat, 317, 2, -316, collider, snowMeshes, 6);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 6 && color === C.ROOF,
    (x, z) => !((x <= -11.5 || x >= 12) && z >= -4 && z <= 10),
  ));
  const sign1 = createSignboard({ title: '南丰祠', width: 4.5, height: 1.75 });
  sign1.position.set(0.5, 6.9, 1.18);
  const gateSign = createSignboard({ title: '南丰祠', width: 3.8, height: 1.15 });
  gateSign.position.set(0.5, 5.35, 16.18);
  grp.add(sign1, gateSign);
  return grp;
}

// 4B. 藕神祠（李清照纪念祠，(373, -340)：与西侧明昌钟亭东檐留足净距零穿插，粉墙黛瓦独立精巧小院 + 约 40㎡ 祀堂 + 徐北文撰楹联 + 祠内藕神塑像意象）
export function buildOushenci(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  addCourtyard(v, g, -7, -6, 7, 7, 'south');
  v.box(-5, 0, -4, 5, 1, 2, C.MARBLE);
  for (let x = -4; x <= 4; x++) {
    for (let z = -3; z <= 1; z++) {
      const onWall = Math.abs(x) === 4 || z === -3 || z === 1;
      if (!onWall) continue;
      if (z === 1 && Math.abs(x) <= 1) {
        v.set(x, 6, z, C.RED);
        continue;
      }
      for (let y = 2; y <= 6; y++) v.set(x, y, z, (Math.abs(x) === 4 || z === 1) && y === 6 ? C.RED : C.WALL_W);
    }
  }
  for (const [px, pz] of [[-4, 2], [4, 2], [-2, 2], [2, 2]]) v.box(px, 2, pz, px, 6, pz, C.RED);
  // 祠内宋装藕神彩塑意象
  v.box(0, 2, -2, 0, 4, -2, 0xf2c6d4).set(0, 5, -2, C.GOLD);
  for (let s = 0; s < 3; s++) v.box(-5 + s, 7 + s, -4 + s, 5 - s, 7 + s, 3 - s, C.ROOF_GREEN);
  v.box(-2, 10, -1, 2, 10, -1, C.GOLD);
  g.set(-4, 6, 3, C.LANTERN).set(4, 6, 3, C.LANTERN);

  const grp = finalizeBuilding(v, g, solidMat, glowMat, 373, 2, -340, collider, snowMeshes, 6);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 6 && (color === C.ROOF_GREEN || color === C.ROOF),
    () => true,
  ));
  const gateSign = createSignboard({ title: '藕神祠', width: 3.4, height: 1.15 });
  gateSign.position.set(0.5, 5.35, 8.18);
  const sign2 = createSignboard({ title: '藕神祠', subtitle: '李清照纪念祠', width: 3.8, height: 1.45 });
  sign2.position.set(0.5, 6.0, 3.18);
  const oushenU = createSignboard({ title: '是耶非耶水中仙子荷花影', width: 0.78, height: 4.0, vertical: true });
  oushenU.position.set(2.5, 4.0, 3.16);
  const oushenL = createSignboard({ title: '归去来兮宋代词宗才女魂', width: 0.78, height: 4.0, vertical: true });
  oushenL.position.set(-1.5, 4.0, 3.16);
  grp.add(gateSign, sign2, oushenU, oushenL);
  return grp;
}

// 5. 汇波楼（城台水门 + 面阔七间上下回廊约 13.6m 高主楼 + 南面二层檐下黎雄才题「汇波楼」+ 西面二层檐下刘海粟题「汇波晚照」）
export function buildHuibolou(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  // 青石城墙条石砌筑
  v.box(-15, 0, -8, 15, 8, 8, (x, y, z) => (y % 2 === 0 && ((x + z) & 3) === 0) ? C.BRICK_D : C.STONE_D);
  // 中央半圆石砌券洞水门
  for (let x = -3; x <= 3; x++) {
    const ax = Math.abs(x);
    const archTop = ax === 3 ? 3 : (ax === 2 ? 5 : 6);
    for (let y = 0; y <= archTop; y++) {
      for (let z = -8; z <= 8; z++) v.del(x, y, z);
    }
    v.set(x, archTop + 1, 8, C.STONE).set(x, archTop + 1, -8, C.STONE);
  }
  for (const sx of [-4, 4]) v.box(sx, -2, -9, sx, 4, 9, C.STONE_D);
  for (let x = -3; x <= 3; x += 2) v.set(x, 4, 0, C.BRONZE);
  v.box(-3, 5, 0, 3, 5, 0, C.BRONZE);
  // 东侧登城石阶
  for (let i = 0; i < 9; i++) {
    v.box(16 + i, 0, -2, 16 + i, 8 - i, 2, C.STONE);
  }
  for (let x = -15; x <= 15; x += 2) { v.set(x, 9, -8, C.BRICK).set(x, 9, 8, C.BRICK); }
  // 汇波楼上下两层回廊与翠绿琉璃瓦重檐歇山顶（楼高控制在 ~13.6m：y=9..22）
  v.box(-9, 9, -4, 9, 13, 4, (x, y, z) => (Math.abs(x) === 9 || Math.abs(z) === 4) && y < 13 ? C.WALL_W : C.RED);
  for (let x = -11; x <= 11; x += 3) v.box(x, 9, -6, x, 13, -6, C.RED).box(x, 9, 6, x, 13, 6, C.RED);
  v.box(-12, 14, -7, 12, 14, 7, C.ROOF_GREEN);
  // 二层回廊与明间
  v.box(-8, 15, -4, 8, 18, 4, C.RED_D);
  for (let x = -10; x <= 10; x += 2) v.set(x, 15, -5, C.MARBLE).set(x, 15, 5, C.MARBLE);
  for (let z = -5; z <= 5; z += 2) v.set(-10, 15, z, C.MARBLE).set(10, 15, z, C.MARBLE);
  for (let s = 0; s < 3; s++) v.box(-10 + s, 19 + s, -6 + s, 10 - s, 19 + s, 6 - s, C.ROOF_GREEN);
  v.box(-5, 22, 0, 5, 22, 0, C.GOLD);
  g.set(-11, 13, 6, C.LANTERN).set(11, 13, 6, C.LANTERN);

  // 水门洞区域 (x=-3..3) 保持水流直通护城河
  const foot = [];
  v.each((vx, vy, vz) => { if (vy === 0 && Math.abs(vx) > 3) foot.push([vx, vz]); });
  for (const [fx, fz] of foot) v.set(fx, -1, fz, C.STONE_D).set(fx, -2, fz, C.STONE_D);
  const grp = new THREE.Group();
  grp.add(v.mesh(solidMat, 0.03, g), g.mesh(glowMat, 0.01));
  const snow = buildSnowCap(v, 9);
  grp.add(snow);
  snowMeshes.push(snow);
  grp.position.set(387, 2, -383);
  grp.rotation.y = -0.36;
  collider.registerVox(v, 387, 2, -383, -0.36);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 14 && color === C.ROOF_GREEN,
    (x, z, y) => y >= 19
      ? Math.abs(z - 0.5) + 4 >= Math.abs(x - 0.5)
      : Math.abs(z - 0.5) * 12 >= Math.abs(x - 0.5) * 7,
  ));

  // 南面二层檐下悬黎雄才题「汇波楼」匾，西面二层檐下悬刘海粟题「汇波晚照」匾！
  const signSouth = createSignboard({ title: '汇波楼', width: 5.0, height: 1.75, bgColor: '#1b1a18', tilt: 0.06 });
  signSouth.position.set(0.5, 17.65, 5.18);
  const signWest = createSignboard({ title: '汇波晚照', width: 4.6, height: 1.65, bgColor: '#1b1a18', tilt: 0.06 });
  signWest.position.set(-8.18, 17.65, 0.5);
  signWest.rotation.y = -Math.PI / 2;
  const waterGateSign = createSignboard({ title: '北水门', width: 4.2, height: 1.45, bgColor: '#4a4e54', textColor: '#e9e4d8', seal: '' });
  waterGateSign.position.set(0.5, 7.6, 9.18);
  grp.add(signSouth, signWest, waterGateSign);
  return grp;
}

// 6A. 明昌钟亭（(355, -331)：四角重檐十字歇山顶 + 悬挂高 2.4m 口径 1.8m 金代圆铸铁钟，彻底告别旧版 5×5×4m 实心方块！）
export function buildMingchangPavilion(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  v.box(-7, 0, -7, 7, 1, 7, C.STONE);
  // 八柱撑起四角重檐十字歇山亭，四面正中畅通可近观古钟
  for (const [px, pz] of [[-6, -6], [6, -6], [-6, 6], [6, 6], [-3, -6], [3, -6], [-3, 6], [3, 6], [-6, -3], [-6, 3], [6, -3], [6, 3]]) {
    v.box(px, 2, pz, px, 7, pz, C.RED);
  }
  // 亭内木质挂钟梁架
  v.box(-3, 2, 0, -3, 6, 0, C.WOOD).box(3, 2, 0, 3, 6, 0, C.WOOD);
  v.box(-3, 6, 0, 3, 6, 0, C.WOOD);

  // 下层重檐裙顶
  v.box(-8, 8, -8, 8, 8, 8, C.ROOF_GREEN);
  v.box(-7, 9, -7, 7, 9, 7, C.ROOF);
  // 上层「十字歇山顶」（东西与南北两条正脊十字相交，四面出歇山山花！）
  v.box(-5, 10, -5, 5, 10, 5, C.RED_D);
  for (let s = 0; s < 3; s++) {
    const span = 6 - s;
    v.box(-span, 11 + s, -3 + Math.floor(s * 0.5), span, 11 + s, 3 - Math.floor(s * 0.5), s === 0 ? C.ROOF_GREEN : C.ROOF);
    v.box(-3 + Math.floor(s * 0.5), 11 + s, -span, 3 - Math.floor(s * 0.5), 11 + s, span, s === 0 ? C.ROOF_GREEN : C.ROOF);
  }
  // 十字交脊金瓦与宝顶
  v.box(-4, 14, 0, 4, 14, 0, C.GOLD);
  v.box(0, 14, -4, 0, 14, 4, C.GOLD);
  v.set(0, 15, 0, C.GOLD);
  g.set(-7, 7, 7, C.LANTERN).set(7, 7, 7, C.LANTERN);

  const grp = finalizeBuilding(v, g, solidMat, glowMat, 355, 2, -331, collider, snowMeshes, 8);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 8 && (color === C.ROOF_GREEN || color === C.ROOF),
    (x, z, y) => y >= 11
      ? Math.abs(z - 0.5) <= Math.abs(x - 0.5)
      : Math.abs(z - 0.5) >= Math.abs(x - 0.5),
  ));

  // 真实比例金代明昌大铁钟（高 2.4m、口径 1.8m：蒲牢双龙钟纽 + 收腰钟肩 + 侈口八卦裙边，悬于 y=6 横梁下）
  const bellMat = new THREE.MeshStandardMaterial({ color: 0x465247, roughness: 0.52, metalness: 0.42 });
  const rimGoldMat = new THREE.MeshStandardMaterial({ color: 0xb59449, roughness: 0.45, metalness: 0.5 });
  const bellUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.78, 1.45, 16), bellMat);
  bellUpper.position.set(0.5, 4.72, 0.5);
  const bellSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.92, 0.72, 16, 1, true), bellMat);
  bellSkirt.position.set(0.5, 3.65, 0.5);
  const bellWaistBand = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.05, 8, 20), rimGoldMat);
  bellWaistBand.rotation.x = Math.PI / 2;
  bellWaistBand.position.set(0.5, 4.35, 0.5);
  const bellCrown = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.08, 8, 12), rimGoldMat);
  bellCrown.position.set(0.5, 5.58, 0.5);
  grp.add(bellUpper, bellSkirt, bellWaistBand, bellCrown);
  collider.addBoxVolume(355 - 0.5, 4.8, -331 - 0.5, 355 + 1.5, 7.6, -331 + 1.5);

  const sign = createSignboard({ title: '明昌钟亭', subtitle: '金代明昌铁钟', width: 4.6, height: 1.65 });
  sign.position.set(0.5, 7.15, 7.18);
  grp.add(sign);
  return grp;
}

// 6B. 南岸 (59, 206) 「明昌晨钟」历史景石碑
export function buildMingchangStele(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox();
  v.box(-2, 0, -1, 2, 0, 1, C.STONE_D);
  v.box(-1, 1, 0, 1, 4, 0, C.STONE);
  v.box(-1, 5, 0, 1, 5, 0, C.ROOF);
  const st = finalizeBuilding(v, new Vox(), solidMat, glowMat, 59, 2, 206, collider, snowMeshes, 5);
  const sb = createSignboard({ title: '明昌晨钟', subtitle: '南岸古景碑', width: 3.4, height: 1.35, bgColor: '#2c2520' });
  sb.position.set(0.5, 3.25, 1.16);
  st.add(sb);
  return st;
}

// 7. 遐园（“济南第一庭院”：按 OSM 126×123m 真实园区全尺度粉墙黛瓦围合 + 折线围合东西长廊 + 园内两层「奎虚书藏」+ 太湖石假山！）
function buildXiayuan(solidMat, glowMat, collider, snowMeshes) {
  const root = new THREE.Group();

  // 辅助函数：沿任意世界坐标折线连续搭建带朱红廊柱、美人靠、卷棚黛瓦长顶的围合游廊
  const buildPolylineCorridor = (pts, signCfg = null, openGapZ = null) => {
    const v = new Vox(), g = new Vox();
    const ox = Math.round(pts[0][0]), oz = Math.round(pts[0][1]);
    let stepAcc = 0;
    for (let s = 0; s < pts.length - 1; s++) {
      const [x0, z0] = pts[s], [x1, z1] = pts[s + 1];
      const len = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0)));
      const dx = (x1 - x0) / len, dz = (z1 - z0) / len;
      const nx = -dz, nz = dx; // 垂直于廊道方向的法向量
      for (let i = 0; i <= len; i++) {
        const wAbsX = Math.round(x0 + dx * i);
        const wAbsZ = Math.round(z0 + dz * i);
        const wx = wAbsX - ox;
        const wz = wAbsZ - oz;
        const inGap = openGapZ && wAbsZ >= openGapZ[0] && wAbsZ <= openGapZ[1];
        // 宽 3m 青石廊道地面 + 5m 宽卷棚黛瓦顶
        for (let w = -1; w <= 1; w++) {
          const rx = Math.round(wx + nx * w), rz = Math.round(wz + nz * w);
          v.set(rx, 0, rz, C.STONE);
          v.set(rx, 6, rz, C.ROOF);
          v.set(rx, 7, rz, C.ROOF);
        }
        for (const w of [-2, 2]) {
          const rx = Math.round(wx + nx * w), rz = Math.round(wz + nz * w);
          v.set(rx, 6, rz, C.ROOF);
          if (!inGap) {
            if (stepAcc % 4 === 0) {
              v.box(rx, 1, rz, rx, 5, rz, C.RED); // 朱红廊柱
            } else {
              v.set(rx, 1, rz, C.WOOD); // 临池美人靠
            }
          }
        }
        v.set(wx, 8, wz, C.STONE_D); // 屋脊
        if (stepAcc % 9 === 0) g.set(wx, 5, wz, C.LANTERN);
        stepAcc++;
      }
    }
    const cg = finalizeBuilding(v, g, solidMat, glowMat, ox, 2, oz, collider, snowMeshes, 6);
    if (signCfg) {
      const sb = createSignboard({ title: signCfg.title, width: 3.6, height: 1.35 });
      sb.position.set(signCfg.x - ox, 5.18, signCfg.z - oz);
      sb.rotation.y = signCfg.rotY;
      cg.add(sb);
    }
    root.add(cg);
  };

  // 7A) 全尺度粉墙黛瓦园区大围墙（X=[-426,-310], Z=[149,258]：按实景开设东正门，东北角留开阔临湖敞口给浩然亭 (-318,146)，绝不遮挡浩然亭与环湖车道！）
  {
    const v = new Vox(), g = new Vox();
    const ox = -368, oz = 198;
    const x0 = -58, x1 = 58, z0 = -49, z1 = 60;
    // 北墙（正中留通湖口，东北角 x > 36 即世界 x > -332 留开阔临湖敞口衔接浩然亭）与南墙（留月洞门，东端收束至东长廊 x<=52）
    for (let x = x0; x <= x1; x++) {
      if (Math.abs(x) > 3 && x <= 36) {
        v.box(x, 0, z0, x, 0, z0, C.STONE_D).box(x, 1, z0, x, 4, z0, C.WALL_W).set(x, 5, z0, C.ROOF);
      }
      if (Math.abs(x) > 3 && x <= 52) {
        v.box(x, 0, z1, x, 0, z1, C.STONE_D).box(x, 1, z1, x, 4, z1, C.WALL_W).set(x, 5, z1, C.ROOF);
      }
    }
    // 西墙（东侧按实景敞开临湖、直接透出东长廊与园景，不再砌封闭白墙，仅保留正东迎客大门楼）
    for (let z = z0; z <= z1; z++) {
      const isWin = Math.abs(z) % 10 >= 4 && Math.abs(z) % 10 <= 6;
      v.set(x0, 0, z, C.STONE_D);
      for (let y = 1; y <= 4; y++) {
        if (isWin && y === 2 && (z & 1)) continue;
        v.set(x0, y, z, C.WALL_W);
      }
      v.set(x0, 5, z, C.ROOF);
    }
    // 东侧「遐园」正大门楼（面向正东迎南门游客，罗正钧手书「遐园」意象！）
    const egZ = -6;
    v.box(x1 - 1, 0, egZ - 5, x1 + 1, 6, egZ - 4, C.RED).box(x1 - 1, 0, egZ + 4, x1 + 1, 6, egZ + 5, C.RED);
    v.box(x1 - 2, 7, egZ - 7, x1 + 2, 7, egZ + 7, C.ROOF);
    v.box(x1 - 1, 8, egZ - 5, x1 + 1, 8, egZ + 5, C.ROOF);
    v.box(x1, 9, egZ - 3, x1, 9, egZ + 3, C.GOLD);
    g.set(x1 + 2, 5, egZ - 5, C.LANTERN).set(x1 + 2, 5, egZ + 5, C.LANTERN);

    const wallGrp = finalizeBuilding(v, g, solidMat, glowMat, ox, 2, oz, collider, snowMeshes, 5);
    const eastGateSign = createSignboard({ title: '遐园', subtitle: '济南第一庭院', width: 5.0, height: 1.85 });
    eastGateSign.position.set(x1 + 2.18, 5.95, egZ + 0.5);
    eastGateSign.rotation.y = Math.PI / 2;
    wallGrp.add(eastGateSign);
    root.add(wallGrp);
  }

  // 7B) 遐园园内核心：太湖石假山叠翠 + 临池「遐园水榭」（江南园林框景）
  {
    const v = new Vox(), g = new Vox();
    // 西侧太湖石假山叠翠
    for (let x = -22; x <= -8; x++) {
      for (let z = -10; z <= 8; z++) {
        const h = Math.max(0, Math.round(8 - Math.hypot(x + 15, z + 1) * 0.72 + hash(x, z, 11) * 2.6));
        if (h > 0) v.box(x, 1, z, x, h, z, C.ROCK);
      }
    }
    // 东侧江南园林「遐园水榭」（约 18×12m 歇山敞轩）
    v.box(0, 0, -6, 18, 1, 6, C.STONE);
    for (const [px, pz] of [[1, -5], [9, -5], [17, -5], [1, 5], [9, 5], [17, 5]]) v.box(px, 2, pz, px, 6, pz, C.RED);
    v.box(2, 2, -5, 16, 2, -5, C.WOOD);
    for (let s = 0; s < 4; s++) v.box(-1 + s, 7 + s, -7 + s, 19 - s, 7 + s, 7 - s, s === 0 ? C.ROOF_GREEN : C.ROOF);
    v.box(5, 11, 0, 13, 11, 0, C.GOLD);
    g.set(1, 6, -6, C.LANTERN).set(17, 6, -6, C.LANTERN);
    for (const [bx, bz] of [[-24, -10], [-23, -10], [20, -8], [21, -8], [-24, 8], [20, 8]]) {
      v.box(bx, 1, bz, bx, 7, bz, C.BAMBOO);
    }

    const grp = finalizeBuilding(v, g, solidMat, glowMat, -366, 2, 182, collider, snowMeshes, 5);
    const xieSign = createSignboard({ title: '遐园水榭', width: 4.2, height: 1.5 });
    xieSign.position.set(9.5, 6.05, -5.18);
    xieSign.rotation.y = Math.PI;
    grp.add(xieSign);
    root.add(grp);
  }

  // 7B-2) 奎虚书藏（原山东省立图书馆藏书楼，1935-1936 年建）：按真实「山」字形平面近代砖混藏书楼风貌重建！
  // 西侧南北贯通主脊 + 东向凸出中央门厅与南北双翼，竖向长条阅览高窗 + 民国青砖石线脚女儿墙平顶（彻底告别古庙红柱大金脊！）
  {
    const v = new Vox(), g = new Vox();
    const inShanPlan = (x, z) => {
      if (x >= -12 && x <= -2 && z >= -19 && z <= 19) return true; // 西侧连续主书库脊部
      if (x > -2 && x <= 10 && Math.abs(z) <= 5) return true;      // 中央东向门厅凸翼
      if (x > -2 && x <= 8 && Math.abs(z) >= 11 && Math.abs(z) <= 19) return true; // 南北双翼
      return false;
    };
    const isPlanBoundary = (x, z) =>
      inShanPlan(x, z) && (!inShanPlan(x + 1, z) || !inShanPlan(x - 1, z) || !inShanPlan(x, z + 1) || !inShanPlan(x, z - 1));

    // 花岗岩条石勒脚台基与东门石阶
    for (let x = -13; x <= 11; x++) {
      for (let z = -20; z <= 20; z++) {
        if (inShanPlan(x, z) || inShanPlan(x - 1, z) || inShanPlan(x + 1, z)) {
          v.box(x, 0, z, x, 1, z, C.STONE);
        }
      }
    }
    v.box(11, 0, -3, 13, 0, 3, C.MARBLE).box(11, 1, -2, 12, 1, 2, C.MARBLE);

    // 二层近代青砖与浅灰水刷石竖向高窗立面（y=2..11）+ 现代主义水平腰线与女儿墙压顶（y=12..14）
    for (let x = -12; x <= 10; x++) {
      for (let z = -19; z <= 19; z++) {
        if (!inShanPlan(x, z)) continue;
        const edge = isPlanBoundary(x, z);
        for (let y = 2; y <= 11; y++) {
          if (!edge) {
            if (y === 11) v.set(x, y, z, C.STONE_D);
            continue;
          }
          // 东立面正门洞口
          if (x === 10 && Math.abs(z) <= 1 && y <= 6) {
            v.set(x, y, z, C.WOOD);
            continue;
          }
          if (y === 6 || y === 11) {
            v.set(x, y, z, C.MARBLE); // 民国建筑浅色石材水平腰线与檐线
          } else {
            const winBand = (y >= 3 && y <= 5) || (y >= 7 && y <= 10);
            const winSlot = ((x + z) % 3 === 0) && !(x === 10 && Math.abs(z) <= 2);
            if (winBand && winSlot) {
              v.set(x, y, z, C.BRICK_D);
              if (y === 4 || y === 8) g.set(x, y, z, C.GLOW_WARM);
            } else {
              v.set(x, y, z, C.BRICK);
            }
          }
        }
        // 平屋面与女儿墙阶梯式门头山花
        v.set(x, 12, z, edge ? C.MARBLE : C.STONE_D);
        if (edge) v.set(x, 13, z, C.STONE);
      }
    }
    // 中央东门厅顶部标志性阶梯牌匾山花女儿墙（y=13..15）
    v.box(8, 13, -4, 10, 14, 4, C.MARBLE);
    v.box(9, 15, -2, 10, 15, 2, C.STONE);

    const kGrp = finalizeBuilding(v, g, solidMat, glowMat, -454, 2, 176, collider, snowMeshes, 12);
    const kuixuSign = createSignboard({
      title: '奎虚书藏', subtitle: '原山东省立图书馆藏书楼', width: 5.6, height: 1.85,
      bgColor: '#2c3136', borderColor: '#cfc8b8', textColor: '#f5efe0', seal: '',
    });
    kuixuSign.position.set(11.18, 9.2, 0.5);
    kuixuSign.rotation.y = Math.PI / 2;
    kGrp.add(kuixuSign);
    root.add(kGrp);
  }

  // 7C) 严格按 OSM 真实折线围合的「东长廊」（北端于 z=162 退让浩然亭假山零重叠，东门 z=189..195 留无障碍穿行口）、「西长廊」与南侧联廊
  buildPolylineCorridor([
    [-318, 162], [-318, 173], [-316, 222], [-322, 224], [-323, 240], [-316, 252],
  ], { title: '东长廊', x: -319.3, z: 192, rotY: -Math.PI / 2 }, [189, 195]);
  buildPolylineCorridor([
    [-422, 168], [-420, 181], [-398, 181], [-398, 240], [-378, 240],
  ], { title: '西长廊', x: -394.82, z: 206, rotY: Math.PI / 2 });
  // 南侧联廊衔接东西长廊，形成完整合围游廊（中间避开苍碧亭与内池）
  buildPolylineCorridor([
    [-378, 248], [-324, 248],
  ], null);

  return root;
}

// 8A. 众泉汇流 · 鹊华烟雨冲天式汉白玉大石牌坊 (612, 2, 94)
export function buildQuehuaPaifang(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  // 四根冲天式石方柱（明间宽 5m，左右次间各 3m）+ 须弥石座 + 卷云石抱鼓石 + 冲出檐顶的云纹望柱头
  for (const px of [-7, -3, 3, 7]) {
    const isMain = Math.abs(px) === 3;
    const colTop = isMain ? 12 : 10;
    // 须弥石座与前后卷云抱鼓石
    v.box(px - 1, 0, -1, px + 1, 0, 1, C.STONE_D);
    v.box(px, 1, -2, px, 2, 2, C.STONE);
    v.set(px, 3, -1, C.MARBLE).set(px, 3, 1, C.MARBLE);
    // 冲天石方柱本体
    v.box(px, 1, 0, px, colTop, 0, C.MARBLE);
    // 冲出石檐之上的云纹望柱头（实景冲天牌坊最鲜明特征！）
    v.box(px, colTop + 1, 0, px, colTop + 2, 0, C.STONE);
  }

  // 明间石额枋 + 石雕雀替 + 石斗拱 + 仿木石瓦单檐顶（y = 6..10）
  v.box(-3, 7, 0, 3, 8, 0, C.MARBLE);
  v.set(-2, 6, 0, C.STONE).set(2, 6, 0, C.STONE); // 明间石雀替
  v.box(-3, 9, -1, 3, 9, 1, (x) => (x & 1) ? C.STONE_D : C.STONE); // 石斗拱
  v.box(-4, 10, -2, 4, 10, 2, (x, y, z) => (Math.abs(z) === 2 && (x & 1)) ? C.MARBLE : C.STONE); // 仿木石瓦顶

  // 左右次间石额枋 + 石斗拱 + 低一级石瓦单檐顶（y = 5..8）
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -7 : 3;
    const x1 = s < 0 ? -3 : 7;
    v.box(x0, 6, 0, x1, 7, 0, C.MARBLE);
    v.box(x0, 8, -1, x1, 8, 1, (x) => (x & 1) ? C.STONE_D : C.STONE);
    v.box(s < 0 ? -8 : 3, 9, -2, s < 0 ? -3 : 8, 9, 2, C.STONE);
  }

  const grp = finalizeBuilding(v, g, solidMat, glowMat, 612, 2, 94, collider, snowMeshes, 7);
  // 实景为浅灰白花岗岩石底阴刻青碧绿大字「众泉汇流」（南面）与「鹊华烟雨」（北面）
  const signS = createSignboard({
    title: '众泉汇流',
    width: 5.2,
    height: 1.55,
    bgColor: '#d9d5cb',
    borderColor: '#b5b0a4',
    textColor: '#2d7a64',
    seal: '',
  });
  signS.position.set(0.5, 8.0, 1.18);
  const signN = createSignboard({
    title: '鹊华烟雨',
    width: 5.2,
    height: 1.55,
    bgColor: '#d9d5cb',
    borderColor: '#b5b0a4',
    textColor: '#2d7a64',
    seal: '',
  });
  signN.position.set(0.5, 8.0, -0.18);
  signN.rotation.y = Math.PI;
  grp.add(signS, signN);
  return grp;
}

// 8B. 司家码头牌楼 (2, 2, 152)
export function buildSijiaPaifang(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  for (const px of [-5, 5]) v.box(px, 0, -1, px, 8, 1, C.RED);
  v.box(-7, 8, -2, 7, 8, 2, C.ROOF);
  v.box(-5, 9, -1, 5, 9, 1, C.ROOF);
  v.box(-3, 10, 0, 3, 10, 0, C.GOLD);
  g.set(-5, 7, -2, C.LANTERN).set(5, 7, -2, C.LANTERN);
  const grp = finalizeBuilding(v, g, solidMat, glowMat, 2, 2, 152, collider, snowMeshes, 6);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 8 && color === C.ROOF,
    () => true,
  ));
  const signN = createSignboard({ title: '司家码头', width: 5.0, height: 1.8 });
  signN.position.set(0.5, 6.9, -1.18);
  signN.rotation.y = Math.PI;
  const signS = createSignboard({ title: '司家码头', width: 5.0, height: 1.8 });
  signS.position.set(0.5, 6.9, 2.18);
  grp.add(signN, signS);
  return grp;
}

// 8C. 水云居滨水大庭院 (766, 2, -155)
export function buildShuiyunju(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  addCourtyard(v, g, -20, -21, 20, 21, 'west');
  v.box(-13, 1, -10, 13, 1, 10, C.MARBLE);
  for (const [px, pz] of [[-11, -8], [11, -8], [-11, 8], [11, 8], [0, -8], [0, 8]]) v.box(px, 2, pz, px, 7, pz, C.RED);
  for (let s = 0; s < 5; s++) v.box(-14 + s, 8 + s, -11 + s, 14 - s, 8 + s, 11 - s, C.ROOF_GREEN);
  v.box(-5, 13, 0, 5, 13, 0, C.GOLD);
  // 南北两翼茶轩
  for (const sz of [-1, 1]) {
    const z0 = sz < 0 ? -19 : 13, z1 = sz < 0 ? -13 : 19;
    v.box(-10, 1, z0, 10, 1, z1, C.STONE);
    v.box(-8, 2, z0 + 1, 8, 6, z1 - 1, C.WALL_W);
    for (let s = 0; s < 3; s++) v.box(-10 + s, 7 + s, z0 + s, 10 - s, 7 + s, z1 - s, C.ROOF);
  }
  g.set(-12, 7, -8, C.LANTERN).set(12, 7, -8, C.LANTERN).set(-12, 7, 8, C.LANTERN).set(12, 7, 8, C.LANTERN);
  const grp = finalizeBuilding(v, g, solidMat, glowMat, 766, 2, -155, collider, snowMeshes, 6, -0.62);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => (y >= 8 && color === C.ROOF_GREEN) || (y >= 7 && color === C.ROOF),
    () => true,
  ));
  const sign = createSignboard({ title: '水云居', width: 4.8, height: 1.8 });
  sign.position.set(-11.18, 6.9, 0.5);
  sign.rotation.y = -Math.PI / 2;
  const gateSign = createSignboard({ title: '水云居', width: 3.8, height: 1.15 });
  gateSign.position.set(-20.18, 5.35, 0.5);
  gateSign.rotation.y = -Math.PI / 2;
  grp.add(sign, gateSign);
  return grp;
}

// 8D. 老舍与济南陈列馆 · 老舍纪念馆 (235, 2, 142)
export function buildLaoshe(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  addCourtyard(v, g, -15, -12, 15, 11, 'south');
  v.box(-11, 0, -9, 11, 1, 4, C.STONE);
  v.box(-9, 2, -7, 9, 7, 2, (x, y, z) => (Math.abs(x) === 9 || z === 2) ? C.BRICK : C.WALL_W);
  for (let s = 0; s < 4; s++) v.box(-11 + s, 8 + s, -9 + s, 11 - s, 8 + s, 4 - s, C.ROOF);
  g.set(-8, 7, 3, C.LANTERN).set(8, 7, 3, C.LANTERN);
  const grp = finalizeBuilding(v, g, solidMat, glowMat, 235, 2, 142, collider, snowMeshes, 6);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 8 && color === C.ROOF,
    () => true,
  ));
  const sign = createSignboard({ title: '老舍纪念馆', subtitle: '老舍与济南陈列馆', width: 5.6, height: 1.85 });
  sign.position.set(0.5, 6.85, 3.18);
  const gateSign = createSignboard({ title: '老舍纪念馆', width: 3.9, height: 1.15 });
  gateSign.position.set(0.5, 5.35, 12.18);
  grp.add(sign, gateSign);
  return grp;
}

// 8E. 秋柳人家 (274, 2, 18)
export function buildQiuliu(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  addCourtyard(v, g, -15, -11, 15, 11, 'west');
  // 第一进与第二进分隔月亮门花墙 (x=-6) + 穿堂过厅 (x=-4..1)
  for (let z = -10; z <= 10; z++) {
    if (Math.abs(z) >= 3) v.box(-6, 1, z, -6, 4, z, C.WALL_W).set(-6, 5, z, C.ROOF);
  }
  // 第二进穿堂厅（正中 z∈[-2,2] 留贯通门廊供游客步入第三进）
  v.box(-3, 0, -7, 2, 1, 7, C.STONE);
  for (const sz of [-1, 1]) {
    const z0 = sz < 0 ? -6 : 2, z1 = sz < 0 ? -2 : 6;
    v.box(-2, 2, z0, 1, 6, z1, (x, y, z) => (x === -2 || x === 1 || Math.abs(z) === 6) ? C.WOOD : C.WALL_W);
  }
  v.box(-3, 7, -7, 2, 7, 7, C.ROOF);
  v.box(-2, 8, -5, 1, 8, 5, C.ROOF);
  // 第三进深院正房 (x=6..13) 及南北厢房
  v.box(6, 0, -8, 13, 1, 8, C.STONE);
  v.box(7, 2, -7, 12, 7, 7, (x, y, z) => (x === 7 || Math.abs(z) === 7) ? C.WOOD : C.WALL_W);
  for (let s = 0; s < 3; s++) v.box(6 + s, 8 + s, -8 + s, 13 - s, 8 + s, 8 - s, C.ROOF);
  for (const sz of [-1, 1]) {
    const z0 = sz < 0 ? -10 : 7, z1 = sz < 0 ? -7 : 10;
    v.box(-12, 1, z0, -8, 5, z1, C.WALL_W);
    v.box(-12, 6, z0, -8, 6, z1, C.ROOF);
  }
  g.set(-3, 6, -3, C.LANTERN).set(-3, 6, 3, C.LANTERN).set(6, 6, -4, C.LANTERN).set(6, 6, 4, C.LANTERN);
  const grp = finalizeBuilding(v, g, solidMat, glowMat, 274, 2, 18, collider, snowMeshes, 6);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 6 && color === C.ROOF,
    (lx, lz, ly) => (lx >= -4 && lx <= 3) || (lx <= -7)
      ? Math.abs(lx - 0.5) >= Math.abs(lz - 0.5) * 0.4
      : Math.abs(lx - 9.5) >= Math.abs(lz - 0.5) * 0.4,
  ));
  const sign = createSignboard({ title: '秋柳人家', subtitle: '三进泉城古民居', width: 4.6, height: 1.75 });
  sign.position.set(5.82, 6.85, 0.5);
  sign.rotation.y = -Math.PI / 2;
  const gateSign = createSignboard({ title: '秋柳人家', width: 3.8, height: 1.15 });
  gateSign.position.set(-15.18, 5.35, 0.5);
  gateSign.rotation.y = -Math.PI / 2;
  grp.add(sign, gateSign);
  return grp;
}

// 8F. 鹊华居滨水园林院落 (680, 2, 92)
export function buildQuehuaju(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  addCourtyard(v, g, -20, -17, 20, 17, 'west');
  v.box(-12, 1, -11, 12, 1, 11, C.STONE);
  v.box(-10, 2, -9, 10, 7, 9, (x, y, z) => (Math.abs(x) === 10 || Math.abs(z) === 9) ? C.RED : C.WALL_W);
  v.box(-12, 8, -11, 12, 8, 11, C.ROOF);
  v.box(-8, 9, -7, 8, 13, 7, C.WALL_W);
  for (let s = 0; s < 4; s++) v.box(-10 + s, 14 + s, -9 + s, 10 - s, 14 + s, 9 - s, C.ROOF);
  v.box(-4, 18, 0, 4, 18, 0, C.GOLD);
  g.set(-11, 7, -9, C.LANTERN).set(-11, 7, 9, C.LANTERN);
  const grp = finalizeBuilding(v, g, solidMat, glowMat, 680, 2, 92, collider, snowMeshes, 7);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 8 && color === C.ROOF,
    () => true,
  ));
  const sign = createSignboard({ title: '鹊华居', width: 4.8, height: 1.8 });
  sign.position.set(-10.18, 6.85, 0.5);
  sign.rotation.y = -Math.PI / 2;
  const gateSign = createSignboard({ title: '鹊华居', width: 3.8, height: 1.15 });
  gateSign.position.set(-20.18, 5.35, 0.5);
  gateSign.rotation.y = -Math.PI / 2;
  grp.add(sign, gateSign);
  return grp;
}

// 8. 东扩新区六大地标（超然楼以东一直到黑虎泉北路东门！）
function buildEastExpansion(solidMat, glowMat, collider, snowMeshes, replacedIds = null) {
  const all = new THREE.Group();
  const has = (...keys) => !!(replacedIds && keys.some((k) => replacedIds.has(k)));

  // A) 众泉汇流 · 鹊华烟雨冲天式汉白玉大石牌坊 (612, 2, 94)
  if (!has('quehua_paifang', '众泉汇流', '鹊华烟雨')) {
    all.add(buildQuehuaPaifang(solidMat, glowMat, collider, snowMeshes));
  }

  // B) 司家码头牌楼 (2, 2, 152)
  if (!has('sijia_paifang', '司家码头')) {
    all.add(buildSijiaPaifang(solidMat, glowMat, collider, snowMeshes));
  }

  // C) 水云居滨水大庭院 (766, 2, -155)
  if (!has('shuiyunju', '水云居')) {
    all.add(buildShuiyunju(solidMat, glowMat, collider, snowMeshes));
  }

  // D) 老舍与济南陈列馆 · 老舍纪念馆 (235, 2, 142)
  if (!has('laoshe', '老舍纪念馆')) {
    all.add(buildLaoshe(solidMat, glowMat, collider, snowMeshes));
  }

  // E) 秋柳人家 (274, 2, 18)
  if (!has('qiuliu', '秋柳人家')) {
    all.add(buildQiuliu(solidMat, glowMat, collider, snowMeshes));
  }

  // F) 鹊华居滨水园林院落 (680, 2, 92)
  if (!has('quehuaju', '鹊华居')) {
    all.add(buildQuehuaju(solidMat, glowMat, collider, snowMeshes));
  }

  return all;
}

// 9. 天空盘旋小鸟群
function buildBirds(scene) {
  const bMat = charMaterial(0.2);
  const birdGeo = bird('fly').geometry(0.02);
  const birds = [];
  const birdConfigs = [
    { cx: 0, cz: 0, r: 95, y: 26, spd: 0.25, ph: 0 },
    { cx: 40, cz: -20, r: 120, y: 32, spd: 0.22, ph: 1.7 },
    { cx: 640, cz: 60, r: 75, y: 36, spd: 0.28, ph: 3.1 },
    { cx: 680, cz: 40, r: 60, y: 42, spd: -0.24, ph: 4.5 },
    { cx: -350, cz: -120, r: 110, y: 28, spd: 0.21, ph: 2.2 },
    { cx: 220, cz: 100, r: 130, y: 30, spd: -0.19, ph: 5.0 },
  ];
  for (const cfg of birdConfigs) {
    const m = new THREE.Mesh(birdGeo, bMat);
    m.scale.setScalar(0.14);
    m.userData.noStaticBatch = true;
    scene.add(m);
    birds.push({ mesh: m, ...cfg });
  }
  return (t) => {
    for (const b of birds) {
      const a = t * b.spd + b.ph;
      const x = b.cx + Math.cos(a) * b.r;
      const z = b.cz + Math.sin(a) * b.r;
      const nx = b.cx + Math.cos(a + Math.sign(b.spd) * 0.05) * b.r;
      const nz = b.cz + Math.sin(a + Math.sign(b.spd) * 0.05) * b.r;
      b.mesh.position.set(x, b.y + Math.sin(t * 2.5 + b.ph) * 2.2, z);
      b.mesh.rotation.y = Math.atan2(nx - x, nz - z);
    }
  };
}

export function buildExtraLandmarks(scene, solidMat, collider, snowMeshes, replacedIds = null) {
  const glowMat = makeGlowMat();
  const has = (...keys) => !!(replacedIds && keys.some((k) => replacedIds.has(k)));
  if (!has('beijige', '北极阁')) scene.add(buildBeijige(solidMat, glowMat, collider, snowMeshes));
  if (!has('tiegongci', '铁公祠')) scene.add(buildTiegongci(solidMat, glowMat, collider, snowMeshes));
  if (!has('jiaxuan', '稼轩祠')) scene.add(buildJiaxuan(solidMat, glowMat, collider, snowMeshes));
  if (!has('nanfengci', '南丰祠')) scene.add(buildNanfengciMain(solidMat, glowMat, collider, snowMeshes));
  if (!has('oushenci', '藕神祠')) scene.add(buildOushenci(solidMat, glowMat, collider, snowMeshes));
  if (!has('huibolou', '汇波楼')) scene.add(buildHuibolou(solidMat, glowMat, collider, snowMeshes));
  if (!has('mingchang', '明昌钟亭')) scene.add(buildMingchangPavilion(solidMat, glowMat, collider, snowMeshes));
  if (!has('mingchang_stele', '明昌晨钟')) scene.add(buildMingchangStele(solidMat, glowMat, collider, snowMeshes));
  if (!has('xiayuan', '遐园')) scene.add(buildXiayuan(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildEastExpansion(solidMat, glowMat, collider, snowMeshes, replacedIds));
  const updateBirds = buildBirds(scene);
  return {
    update(t, nightFactor) {
      glowMat.emissiveIntensity = 0.25 + nightFactor * 1.55;
      updateBirds(t);
    },
  };
}
