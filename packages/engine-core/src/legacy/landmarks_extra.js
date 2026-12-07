// Phase 2 大明湖全景点建筑扩展库（2.0 升级：全建筑 3D 立体碰撞 + 屋顶冬季积雪层 + 高清中文牌匾/名联）
import * as THREE from 'three';
import { Vox, charMaterial, hash } from './voxel/vox.js';
import { bird } from './voxel/cast.js';
import { buildSnowCap, createSignboard } from './collider.js';
import { buildRoofTiles } from './roof_tiles.js';
import { FineVox, registerBox } from './fine_vox.js';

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
  ROOF_L: 0x55606b,
  BAOBI_BRICK: 0x9aa0a6,
  BAOBI_BRICK_D: 0x80878e,
  CURTAIN_W: 0xe6dcc8,
  ROOF_GREEN: 0x2f6b55,
  ROOF_GREEN_D: 0x2c5847,
  RED_BRICK: 0x8e3a2b,
  RED_BRICK_D: 0x742d21,
  TILE_RED: 0xb54b2c,
  TILE_RED_D: 0x973c22,
  JADE_TRIM: 0x1d7a5f,
  BLUE_TRIM: 0x23528a,
  WATER: 0x2a8896,
  WATER_LIGHT: 0x4fb3bf,
  LOTUS_PINK: 0xe88ca5,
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

// 7. 遐园（“济南第一庭院”：0.25m 精细体素网格 + 实景照片 + 民国蓝图 + OSM 水系 1:1 精修复刻！
//    含：三开间粉墙步步锦花窗东门（防穿模加高门框）+ 1909 罗正钧石碣 + 遐东亭廊 + 瘦透太湖石主假山（障景）+ 自然低矮太湖石荷塘驳岸
//    + 玉带河阶梯条石驳岸 + 玉佩单孔条石拱红栏桥 + 金丝榭 28 间碑刻长廊（含博艺月洞门）+ 明漪舫玻璃长窗与汉白玉栏
//    + 国学讲堂（抱璧堂五间青砖凹廊）+ 读书堂旧址圆形广场 + 尼山书院红砖二层楼与国学展廊 + 冬季屋顶覆雪层！）
export function buildXiayuan(solidMat, glowMat, collider, snowMeshes) {
  void snowMeshes;
  const XIAYUAN_OX = -368;
  const XIAYUAN_OZ = 198;
  const XY_UNIT = 0.35;
  const root = new THREE.Group();
  root.position.set(XIAYUAN_OX, 2, XIAYUAN_OZ);

  // 本地色彩表（精确校准自 01–18 实景照片）
  const XY = {
    WALL_W: 0xede8dc,       // 粉白墙面
    GRAY_BRICK: 0x626870,   // 青灰小砖勒脚
    GRAY_BRICK_D: 0x4c5158, // 深青灰砖缝/阴面
    STONE: 0xd4cec2,        // 浅暖花岗岩条石
    STONE_D: 0xaba496,      // 深花岗岩基石
    STONE_MOSS: 0x878d80,   // 临水风化青石
    MARBLE: 0xe8e4da,       // 汉白玉栏杆/压顶
    STELE_STONE: 0xc8c2b4,  // 罗正钧石碣石灰岩
    STELE_TEXT: 0x4b535b,   // 碑刻浅墨青石面（非死黑）
    WOOD_DARK: 0x4a2c1d,    // 深栗木大门/廊架
    RED: 0x9e2520,          // 建筑朱红柱/窗框
    RED_D: 0x761b17,        // 深枣红额枋/挂落
    JADE: 0x1a7254,         // 翠绿步步锦挂落
    BLUE_EAVE: 0x225285,    // 檐头蓝彩画
    ROOF: 0x3c444d,         // 小青瓦灰面
    ROOF_D: 0x2c333b,       // 小青瓦阴瓦垄
    RIDGE: 0xc5bfb3,        // 浅灰白屋脊
    BAOBI: 0x92979d,        // 抱璧堂浅暖青灰清水砖
    BAOBI_D: 0x7b8086,      // 抱璧堂深砖
    IRON: 0x2e343b,         // 抱璧堂铁艺竖格栅
    CURTAIN: 0xe3dac6,      // 明漪舫米白窗帘
    GLASS_DARK: 0x2f434a,   // 深蓝绿玻窗反光面
    RED_BRICK: 0x923d2d,    // 尼山书院红砖
    RED_BRICK_D: 0x783022,  // 红砖暗面
    HEDGE: 0x2f6838,        // 长廊岸边修剪绿篱
    HEDGE_L: 0x3f7e47,      // 绿篱亮部
  };
  const TAIHU_PAL = [0xc9c2b6, 0xb2aba0, 0x938d83];
  const isSnowRoofHex = (hex) => (
    hex === XY.ROOF || hex === XY.ROOF_D || hex === XY.RIDGE
  );

  const attachArch = (solid, glow, ox, oz, name, buildExtras = null, snowMinY = 2.45) => {
    const grp = new THREE.Group();
    const sm = solid.mesh(solidMat, 0.015, null, `${name}-solid`);
    if (sm) grp.add(sm);
    if (glow) {
      const gm = glow.mesh(glowMat, 0.0, null, `${name}-glow`);
      if (gm) grp.add(gm);
    }
    if (snowMinY != null) {
      const snowVox = solid.buildSnowVox(snowMinY, isSnowRoofHex);
      const snm = snowVox.mesh(solidMat, 0.012, solid, `snow-cap-${name}`);
      if (snm) {
        snm.visible = false;
        grp.add(snm);
      }
    }
    if (buildExtras) buildExtras(grp);
    grp.position.set(ox - XIAYUAN_OX, 0, oz - XIAYUAN_OZ);
    root.add(grp);
    return grp;
  };

  // 通用建筑小廊段生成器（支持双面通透临湖敞廊 openSide='both'：花岗岩方柱 + 双侧无背石条凳 + 红木顶梁 + 暖金宫灯）
  const addGallerySegment = (b, colliderOx, colliderOz, {
    x0, z0, x1, z1,
    openSide = 'east',
    colHex = XY.RED,
    beamHex = null,
    trimHex = XY.JADE,
    floorHex = XY.STONE,
    postStep = 2.4,
    bench = true,
    eaveY = 3.15,
    ridgeY = 4.05,
    wallLeft = true,
    registerCol = true,
    glow = null,
  }) => {
    const alongZ = Math.abs(z1 - z0) >= Math.abs(x1 - x0);
    const len = alongZ ? (z1 - z0) : (x1 - x0);
    const isBoth = openSide === 'both';
    const useWall = wallLeft && !isBoth;
    const topBeamHex = beamHex ?? (isBoth ? XY.RED_D : colHex);
    const floorTop = isBoth ? 0.22 : 0.08;
    b.mBox(x0, -0.7, z0, x1, floorTop, z1, floorHex);
    if (registerCol) registerBox(collider, colliderOx, 2, colliderOz, x0, -0.7, z0, x1, floorTop, z1);

    const posts = Math.max(1, Math.round(len / postStep));
    if (alongZ) {
      const wallX = openSide === 'east' ? x0 + 0.16 : x1 - 0.16;
      const postCols = isBoth
        ? [x0 + 0.18, x1 - 0.18]
        : [openSide === 'east' ? x1 - 0.18 : x0 + 0.18];
      if (useWall) {
        b.mBox(wallX - 0.14, 0.08, z0, wallX + 0.14, 0.85, z1, XY.GRAY_BRICK);
        b.mBox(wallX - 0.12, 0.85, z0, wallX + 0.12, eaveY - 0.1, z1, XY.WALL_W);
        if (registerCol) registerBox(collider, colliderOx, 2, colliderOz, wallX - 0.22, 0.08, z0, wallX + 0.22, ridgeY, z1);
      }
      for (const postX of postCols) {
        for (let i = 0; i <= posts; i++) {
          const pz = z0 + (len * i) / posts;
          b.mBox(postX - 0.14, 0.08, pz - 0.14, postX + 0.14, 0.24, pz + 0.14, XY.STONE);
          b.mBox(postX - 0.11, 0.24, pz - 0.11, postX + 0.11, eaveY - 0.05, pz + 0.11, colHex);
          const skipEndGap = isBoth && posts >= 3 && (i === 0 || i === posts - 1);
          if (bench && i < posts && !skipEndGap) {
            const nz = z0 + (len * (i + 1)) / posts;
            const mz = (pz + nz) * 0.5;
            b.mBox(postX - 0.22, 0.44, pz + 0.14, postX + 0.22, 0.56, nz - 0.14, XY.STONE);
            b.mBox(postX - 0.12, 0.08, mz - 0.12, postX + 0.12, 0.44, mz + 0.12, XY.STONE_D);
          }
        }
        b.mBox(postX - 0.11, eaveY - 0.22, z0, postX + 0.11, eaveY, z1, topBeamHex);
        b.mBox(postX - 0.08, eaveY - 0.48, z0, postX + 0.08, eaveY - 0.22, z1, trimHex);
      }
      if (isBoth) {
        const cx = (x0 + x1) * 0.5;
        for (let i = 0; i < posts; i++) {
          const pz = z0 + (len * i) / posts;
          const nz = z0 + (len * (i + 1)) / posts;
          const mz = (pz + nz) * 0.5;
          b.mBox(x0 + 0.18, eaveY - 0.18, mz - 0.08, x1 - 0.18, eaveY, mz + 0.08, topBeamHex);
          if (glow && (i % 2 === 1)) {
            b.mBox(cx - 0.20, eaveY - 0.35, mz - 0.20, cx + 0.20, eaveY - 0.18, mz + 0.20, XY.RED_D);
            glow.mBox(cx - 0.16, eaveY - 0.85, mz - 0.16, cx + 0.16, eaveY - 0.35, mz + 0.16, C.LANTERN);
          }
        }
      }
      b.pitchedRoof({
        x0: x0 - 0.35, z0: z0 - 0.15, x1: x1 + 0.35, z1: z1 + 0.15,
        eaveY, ridgeY, axis: 'z', juanpeng: true,
        tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, eaveTrimHex: XY.BLUE_EAVE,
      });
      if (registerCol) registerBox(collider, colliderOx, 2, colliderOz, x0, eaveY - 0.05, z0, x1, ridgeY + 0.2, z1);
    } else {
      const wallZ = openSide === 'south' ? z0 + 0.16 : z1 - 0.16;
      const postRows = isBoth
        ? [z0 + 0.18, z1 - 0.18]
        : [openSide === 'south' ? z1 - 0.18 : z0 + 0.18];
      if (useWall) {
        b.mBox(x0, 0.08, wallZ - 0.14, x1, 0.85, wallZ + 0.14, XY.GRAY_BRICK);
        b.mBox(x0, 0.85, wallZ - 0.12, x1, eaveY - 0.1, wallZ + 0.12, XY.WALL_W);
        if (registerCol) registerBox(collider, colliderOx, 2, colliderOz, x0, 0.08, wallZ - 0.22, x1, ridgeY, wallZ + 0.22);
      }
      for (const postZ of postRows) {
        for (let i = 0; i <= posts; i++) {
          const px = x0 + (len * i) / posts;
          b.mBox(px - 0.14, 0.08, postZ - 0.14, px + 0.14, 0.24, postZ + 0.14, XY.STONE);
          b.mBox(px - 0.11, 0.24, postZ - 0.11, px + 0.11, eaveY - 0.05, postZ + 0.11, colHex);
          const skipEndGap = isBoth && posts >= 3 && (i === 0 || i === posts - 1);
          if (bench && i < posts && !skipEndGap) {
            const nx = x0 + (len * (i + 1)) / posts;
            const mx = (px + nx) * 0.5;
            b.mBox(px + 0.14, 0.44, postZ - 0.22, nx - 0.14, 0.56, postZ + 0.22, XY.STONE);
            b.mBox(mx - 0.12, 0.08, postZ - 0.12, mx + 0.12, 0.44, postZ + 0.12, XY.STONE_D);
          }
        }
        b.mBox(x0, eaveY - 0.22, postZ - 0.11, x1, eaveY, postZ + 0.11, topBeamHex);
        b.mBox(x0, eaveY - 0.48, postZ - 0.08, x1, eaveY - 0.22, postZ + 0.08, trimHex);
      }
      if (isBoth) {
        const cz = (z0 + z1) * 0.5;
        for (let i = 0; i < posts; i++) {
          const px = x0 + (len * i) / posts;
          const nx = x0 + (len * (i + 1)) / posts;
          const mx = (px + nx) * 0.5;
          b.mBox(mx - 0.08, eaveY - 0.18, z0 + 0.18, mx + 0.08, eaveY, z1 - 0.18, topBeamHex);
          if (glow && (i % 2 === 1)) {
            b.mBox(mx - 0.20, eaveY - 0.35, cz - 0.20, mx + 0.20, eaveY - 0.18, cz + 0.20, XY.RED_D);
            glow.mBox(mx - 0.16, eaveY - 0.85, cz - 0.16, mx + 0.16, eaveY - 0.35, cz + 0.16, C.LANTERN);
          }
        }
      }
      b.pitchedRoof({
        x0: x0 - 0.15, z0: z0 - 0.35, x1: x1 + 0.15, z1: z1 + 0.35,
        eaveY, ridgeY, axis: 'x', juanpeng: true,
        tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, eaveTrimHex: XY.BLUE_EAVE,
      });
      if (registerCol) registerBox(collider, colliderOx, 2, colliderOz, x0, eaveY - 0.25, z0 - 0.25, x1, ridgeY + 0.2, z1 + 0.25);
    }
  };

  // =========================================================================
  // 7A) 尼山书院（山东省图书馆国学分馆）+ 西北国学展廊 + 「山东省图书馆」东向歇山廊门
  // =========================================================================
  {
    const b = new FineVox(XY_UNIT);
    const g = new FineVox(XY_UNIT);
    const ox = -406, oz = 190;

    // 1) 尼山书院红砖二层配楼（世界 X=[-411.5,-400.5], Z=[184.5,195.5] -> 局部 [-5.5, 5.5]）
    b.mBox(-5.5, -2.0, -5.5, 5.5, 0.9, 5.5, XY.STONE_D);
    b.mBox(-5.6, 0.9, -5.6, 5.6, 1.15, 5.6, XY.STONE);
    b.mBox(-5.5, 1.15, -5.5, 5.5, 7.25, 5.5, XY.RED_BRICK);
    for (const sx of [-5.55, 4.95]) {
      for (const sz of [-5.55, 4.95]) {
        b.mBox(sx, 1.15, sz, sx + 0.6, 7.6, sz + 0.6, XY.RED_BRICK_D);
      }
    }
    b.mBox(-5.62, 4.35, -5.62, 5.62, 4.55, 5.62, XY.STONE);
    b.mBox(-5.68, 7.15, -5.68, 5.68, 7.45, 5.68, XY.STONE);
    b.mBox(-5.5, 7.45, -5.5, 5.5, 8.15, -5.1, XY.RED_BRICK_D);
    b.mBox(-5.5, 7.45, 5.1, 5.5, 8.15, 5.5, XY.RED_BRICK_D);
    b.mBox(-5.5, 7.45, -5.5, -5.1, 8.15, 5.5, XY.RED_BRICK_D);
    b.mBox(5.1, 7.45, -5.5, 5.5, 8.15, 5.5, XY.RED_BRICK_D);
    b.mBox(-5.55, 8.15, -5.55, 5.55, 8.32, 5.55, XY.STONE);
    b.mBox(-5.1, 7.45, -5.1, 5.1, 7.75, 5.1, XY.GRAY_BRICK);

    // 东/西/南/北立面双层深绿格栅竖窗
    const drawRedBrickWin = (wx, wy, wz, onX) => {
      if (onX) {
        b.mBox(wx - 0.14, wy - 0.12, wz - 0.68, wx + 0.14, wy, wz + 0.68, XY.STONE);
        b.mBox(wx - 0.10, wy, wz - 0.60, wx + 0.10, wy + 1.85, wz + 0.60, XY.GLASS_DARK);
        b.mBox(wx - 0.12, wy, wz - 0.06, wx + 0.12, wy + 1.85, wz + 0.06, XY.IRON);
        b.mBox(wx - 0.12, wy + 0.85, wz - 0.60, wx + 0.12, wy + 0.98, wz + 0.60, XY.IRON);
        g.mBox(wx - 0.06, wy + 0.25, wz - 0.45, wx + 0.06, wy + 1.60, wz + 0.45, C.GLOW_WARM);
      } else {
        b.mBox(wx - 0.68, wy - 0.12, wz - 0.14, wx + 0.68, wy, wz + 0.14, XY.STONE);
        b.mBox(wx - 0.60, wy, wz - 0.10, wx + 0.60, wy + 1.85, wz + 0.10, XY.GLASS_DARK);
        b.mBox(wx - 0.06, wy, wz - 0.12, wx + 0.06, wy + 1.85, wz + 0.12, XY.IRON);
        b.mBox(wx - 0.60, wy + 0.85, wz - 0.12, wx + 0.60, wy + 0.98, wz + 0.12, XY.IRON);
        g.mBox(wx - 0.45, wy + 0.25, wz - 0.06, wx + 0.45, wy + 1.60, wz + 0.06, C.GLOW_WARM);
      }
    };
    for (const wy of [1.75, 5.05]) {
      for (const wz of [-3.2, 3.2]) {
        drawRedBrickWin(-5.52, wy, wz, true);
        drawRedBrickWin(5.52, wy, wz, true);
      }
      if (wy > 4) {
        drawRedBrickWin(-5.52, wy, 0, true);
        drawRedBrickWin(5.52, wy, 0, true);
      }
      for (const wx of [-3.2, 0, 3.2]) {
        drawRedBrickWin(wx, wy, -5.52, false);
        drawRedBrickWin(wx, wy, 5.52, false);
      }
    }
    // 西向正门与石平顶门廊
    b.mBox(-5.60, 1.15, -1.25, -5.42, 3.95, 1.25, XY.WOOD_DARK);
    b.mBox(-7.5, -2.0, -2.3, -5.5, 0.35, 2.3, XY.STONE);
    b.mBox(-7.8, -2.0, -1.9, -7.5, 0.18, 1.9, XY.STONE_D);
    b.mBox(-7.25, 0.35, -2.05, -6.95, 3.95, -1.75, XY.STONE);
    b.mBox(-7.25, 0.35, 1.75, -6.95, 3.95, 2.05, XY.STONE);
    b.mBox(-7.55, 3.95, -2.35, -5.5, 4.32, 2.35, XY.MARBLE);
    registerBox(collider, ox, 2, oz, -5.5, -2.0, -5.5, 5.5, 8.32, 5.5);
    registerBox(collider, ox, 2, oz, -7.8, -2.0, -2.3, -5.5, 0.35, 2.3);

    // 2) 前院石长凳
    b.mBox(-13.4, 0, -18.2, -12.6, 0.48, -14.8, XY.MARBLE);
    b.mBox(-13.4, 0, -6.2, -12.6, 0.48, -2.8, XY.MARBLE);

    // 3) 西北国学展廊 + 「山东省图书馆」东向红柱歇山廊门（门洞 Z=[-26.5,-20.5] -> 畅通测试点 x=-12, z=-23.5）
    addGallerySegment(b, ox, oz, {
      x0: -13.4, z0: -34.0, x1: -10.6, z1: -26.5, openSide: 'east',
      colHex: XY.RED, trimHex: XY.JADE, eaveY: 3.25, ridgeY: 4.2,
    });
    addGallerySegment(b, ox, oz, {
      x0: -13.4, z0: -20.5, x1: -10.6, z1: -13.0, openSide: 'east',
      colHex: XY.RED, trimHex: XY.JADE, eaveY: 3.25, ridgeY: 4.2,
    });
    b.mBox(-13.6, -2.0, -26.5, -10.2, 0.12, -20.5, XY.STONE);
    registerBox(collider, ox, 2, oz, -13.6, -2.0, -26.5, -10.2, 0.12, -20.5);
    for (const pz of [-26.2, -25.1, -21.9, -20.8]) {
      b.mBox(-10.85, 0.12, pz - 0.14, -10.55, 3.85, pz + 0.14, XY.RED);
      registerBox(collider, ox, 2, oz, -10.9, 0.12, pz - 0.18, -10.5, 3.85, pz + 0.18);
    }
    for (const pz of [-26.2, -20.8]) {
      b.mBox(-13.35, 0.12, pz - 0.14, -13.05, 3.85, pz + 0.14, XY.RED);
      registerBox(collider, ox, 2, oz, -13.4, 0.12, pz - 0.18, -13.0, 3.85, pz + 0.18);
    }
    b.mBox(-13.4, 3.45, -26.5, -10.6, 3.88, -20.5, XY.JADE);
    b.pitchedRoof({
      x0: -14.1, z0: -26.9, x1: -9.9, z1: -20.1,
      eaveY: 3.95, ridgeY: 5.55, axis: 'z', hip: true,
      tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, gableHex: XY.RED_D, upturn: 0.25,
    });
    registerBox(collider, ox, 2, oz, -14.0, 3.5, -26.8, -10.2, 5.6, -20.2);

    // 4) 南侧东西向连廊（通行口 x∈[-3.2, 0.2]，畅通测试点 x=-1.5, z=-15.5）
    addGallerySegment(b, ox, oz, {
      x0: -10.6, z0: -16.2, x1: -3.2, z1: -13.6, openSide: 'south',
      colHex: XY.RED, trimHex: XY.JADE, eaveY: 3.15, ridgeY: 4.05,
    });
    addGallerySegment(b, ox, oz, {
      x0: 0.2, z0: -16.2, x1: 5.5, z1: -13.6, openSide: 'south',
      colHex: XY.RED, trimHex: XY.JADE, eaveY: 3.15, ridgeY: 4.05,
    });
    b.mBox(-3.2, -2.0, -16.2, 0.2, 0.08, -13.6, XY.STONE);
    registerBox(collider, ox, 2, oz, -3.2, -2.0, -16.2, 0.2, 0.08, -13.6);
    b.pitchedRoof({
      x0: -3.2, z0: -16.55, x1: 0.2, z1: -13.25,
      eaveY: 3.15, ridgeY: 4.05, axis: 'x', juanpeng: true,
      tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, eaveTrimHex: XY.BLUE_EAVE,
    });
    registerBox(collider, ox, 2, oz, -3.2, 3.05, -16.5, 0.2, 4.15, -13.3);

    attachArch(b, g, ox, oz, 'xy-nishan', (grp) => {
      const nishanSign = createSignboard({
        title: '尼山书院', subtitle: '山东省图书馆国学分馆', width: 3.6, height: 1.25,
        bgColor: '#e8e3d6', borderColor: '#7b7468', textColor: '#262420', seal: '',
      });
      nishanSign.position.set(-5.68, 7.85, 0.0);
      nishanSign.rotation.y = -Math.PI / 2;
      grp.add(nishanSign);

      const libGateSign = createSignboard({
        title: '山东省图书馆', width: 3.3, height: 1.05,
        bgColor: '#f3efe6', borderColor: '#5c554b', textColor: '#1b1d20', seal: '',
      });
      libGateSign.position.set(-9.88, 3.72, -23.5);
      libGateSign.rotation.y = Math.PI / 2;
      grp.add(libGateSign);
    }, 3.1);
  }

  // =========================================================================
  // 7B) 国学讲堂 / 抱璧堂（对照 15_国学讲堂_抱璧堂.jpg：五间浅暖青灰清水砖 + 凹廊竖格栅 + 三段山花顶！）
  // =========================================================================
  {
    const b = new FineVox(XY_UNIT);
    const g = new FineVox(XY_UNIT);
    const ox = -369, oz = 154;

    // 1) 花岗岩石砌台基与宽阔 5 级石阶（满足 (-369.0, 3.05, 159.5) 踏步支撑）
    b.mBox(-9.4, -2.0, -4.3, 9.4, 0.95, 3.3, XY.STONE_D);
    b.mBox(-9.45, 0.88, -4.35, 9.45, 1.06, 3.35, XY.STONE);
    b.mBox(-2.4, -2.0, 3.3, 2.4, 1.06, 4.4, XY.STONE);
    registerBox(collider, ox, 2, oz, -9.4, -2.0, -4.3, 9.4, 1.06, 3.3);
    registerBox(collider, ox, 2, oz, -2.4, -2.0, 3.3, 2.4, 1.06, 4.4);
    for (let st = 0; st < 5; st++) {
      const sz0 = 4.4 + st * 0.36;
      const sz1 = sz0 + 0.38;
      const sy = Math.max(0.18, 1.02 - st * 0.19);
      b.mBox(-2.25, -0.5, sz0, 2.25, sy, sz1, st === 0 ? XY.MARBLE : XY.STONE);
      registerBox(collider, ox, 2, oz, -2.25, -0.5, sz0, 2.25, st <= 2 ? 1.0 : sy, sz1);
    }

    // 2) 主体浅暖青灰清水砖墙体（满足 (-369.0, 5.5, 153.5) 实心）
    b.mBox(-9.1, 1.06, -4.0, 9.1, 4.25, 1.2, XY.BAOBI);
    for (const sx of [-1, 1]) {
      const wx0 = sx < 0 ? -9.1 : 6.5;
      const wx1 = sx < 0 ? -6.5 : 9.1;
      b.mBox(wx0, 1.06, 1.2, wx1, 4.25, 3.0, XY.BAOBI);
      b.mBox(wx0 - 0.08, 4.18, -4.08, wx1 + 0.08, 4.36, 3.08, XY.STONE_D);
      const cx = (wx0 + wx1) * 0.5;
      b.mBox(cx - 0.65, 2.15, 2.98, cx + 0.65, 3.65, 3.12, XY.IRON);
      b.mBox(cx - 0.50, 2.25, 3.02, cx + 0.50, 3.55, 3.16, XY.GLASS_DARK);
      b.mBox(cx - 0.72, 2.02, 2.96, cx + 0.72, 2.16, 3.16, XY.STONE);
      g.mBox(cx - 0.35, 2.4, 3.04, cx + 0.35, 3.35, 3.14, C.GLOW_WARM);
    }
    // 中央前凸门厅（x∈[-2.2, 2.2], z∈[1.2, 4.0]）
    b.mBox(-2.2, 1.06, 1.2, 2.2, 4.35, 4.0, XY.BAOBI);
    b.mBox(-2.28, 4.22, 1.2, 2.28, 4.42, 4.08, XY.STONE);
    b.mBox(-1.15, 1.06, 3.92, 1.15, 3.42, 4.08, XY.IRON);
    b.mBox(-1.00, 1.15, 3.96, 1.00, 3.30, 4.12, XY.GLASS_DARK);
    for (let gx = -0.7; gx <= 0.71; gx += 0.7) {
      b.mBox(gx - 0.06, 1.15, 3.98, gx + 0.06, 3.30, 4.16, XY.IRON);
    }
    b.mBox(-1.05, 2.75, 3.98, 1.05, 2.90, 4.16, XY.IRON);
    g.mBox(-0.65, 1.5, 3.97, 0.65, 2.65, 4.10, C.GLOW_WARM);

    // 3) 两侧内凹外廊（x∈[-6.5, -2.2] 与 [2.2, 6.5]，前檐方柱 + 细密竖格栅长窗）
    for (const side of [-1, 1]) {
      const gx0 = side < 0 ? -6.5 : 2.2;
      const gx1 = side < 0 ? -2.2 : 6.5;
      const postX = side < 0 ? -4.35 : 4.35;
      b.mBox(postX - 0.20, 1.06, 2.75, postX + 0.20, 4.25, 3.10, XY.BAOBI_D);
      b.mBox(gx0, 4.08, 2.82, gx1, 4.32, 3.10, XY.STONE);
      b.mBox(gx0, 1.06, 1.20, gx1, 1.58, 1.44, XY.STONE_D);
      b.mBox(gx0 + 0.15, 1.58, 1.22, gx1 - 0.15, 3.75, 1.34, XY.GLASS_DARK);
      for (let rx = gx0 + 0.35; rx <= gx1 - 0.3; rx += 0.68) {
        b.mBox(rx - 0.06, 1.58, 1.26, rx + 0.06, 3.75, 1.38, XY.IRON);
      }
      g.mBox(gx0 + 0.6, 2.0, 1.24, gx1 - 0.6, 3.3, 1.35, C.GLOW_WARM);
    }

    // 4) 三段人字小山花灰瓦大屋顶
    b.pitchedRoof({
      x0: -9.7, z0: -4.6, x1: 9.7, z1: 3.5,
      eaveY: 4.35, ridgeY: 6.35, axis: 'x',
      tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, gableHex: XY.BAOBI_D,
    });
    b.pitchedRoof({
      x0: -2.65, z0: 0.2, x1: 2.65, z1: 4.55,
      eaveY: 4.42, ridgeY: 6.18, axis: 'z',
      tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, gableHex: XY.BAOBI,
    });
    for (const sx of [-7.8, 7.8]) {
      b.pitchedRoof({
        x0: sx - 1.7, z0: -4.4, x1: sx + 1.7, z1: 3.55,
        eaveY: 4.35, ridgeY: 5.85, axis: 'z',
        tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, gableHex: XY.BAOBI,
      });
    }
    registerBox(collider, ox, 2, oz, -9.2, 0, -4.2, 9.2, 6.2, 3.8);

    attachArch(b, g, ox, oz, 'xy-baobi', (grp) => {
      const hallSign = createSignboard({
        title: '国学讲堂', subtitle: '抱璧堂 · 原海岳楼遗址', width: 2.35, height: 0.85,
        bgColor: '#7a251d', borderColor: '#d9b552', textColor: '#f8df81', seal: '',
      });
      hallSign.position.set(0.0, 3.82, 4.14);
      grp.add(hallSign);
    }, 4.2);
  }

  // =========================================================================
  // 7C) 东门三开间粉墙花窗门屋 + 1909 罗正钧石碣 + 遐东亭廊 + 迎门瘦透太湖石假山 + 闭环园墙
  // =========================================================================
  {
    const b = new FineVox(XY_UNIT);
    const g = new FineVox(XY_UNIT);
    const ox = -313, oz = 194;

    // 1) 东门三开间门屋（局部 x∈[-1.5, 1.5], z∈[-10.5, 10.5]，加高净空至 3.75m 防第三人称相机穿顶黑屏！）
    b.mBox(-1.55, -2.0, -10.5, 1.55, 0.28, 10.5, XY.STONE);
    b.mBox(1.55, -2.0, -2.6, 2.25, 0.22, 2.6, XY.STONE_D);
    b.mBox(2.25, -2.0, -2.6, 2.75, 0.12, 2.6, XY.STONE);
    registerBox(collider, ox, 2, oz, -1.55, -2.0, -10.5, 2.75, 0.28, 10.5);

    // 左右门墙各两开间（z∈[-10.5,-2.1] 和 [2.1,10.5]）：青砖勒脚 + 粉白墙 + 透空步步锦红木花窗
    for (const [zStart, zEnd] of [[-10.5, -2.1], [2.1, 10.5]]) {
      const segs = 2;
      for (let i = 0; i <= segs; i++) {
        const pz = zStart + ((zEnd - zStart) * i) / segs;
        b.mBox(-1.35, 0.28, pz - 0.14, -1.02, 3.72, pz + 0.14, XY.STONE_D);
      }
      b.mBox(-1.36, 0.62, zStart + 0.1, -0.96, 0.78, zEnd - 0.1, XY.STONE);
      b.mBox(-1.28, 0.28, (zStart + zEnd) * 0.5 - 0.14, -1.04, 0.62, (zStart + zEnd) * 0.5 + 0.14, XY.STONE_D);

      b.mBox(0.95, 0.28, zStart, 1.35, 0.60, zEnd, XY.STONE_D);
      b.mBox(0.96, 0.60, zStart, 1.34, 1.44, zEnd, XY.GRAY_BRICK);
      b.mBox(0.98, 2.95, zStart, 1.32, 3.72, zEnd, XY.WALL_W);
      b.mBox(1.00, 3.45, zStart, 1.38, 3.75, zEnd, XY.RED_D);
      b.mBox(-1.26, 3.45, zStart, -0.98, 3.75, zEnd, XY.RED_D);

      const midZ = (zStart + zEnd) * 0.5;
      const c1 = zStart + (zEnd - zStart) * 0.27;
      const c2 = zStart + (zEnd - zStart) * 0.73;
      const hw = 0.96;
      b.mBox(0.98, 1.44, zStart, 1.32, 2.95, c1 - hw, XY.WALL_W);
      b.mBox(0.98, 1.44, c1 + hw, 1.32, 2.95, c2 - hw, XY.WALL_W);
      b.mBox(0.98, 1.44, c2 + hw, 1.32, 2.95, zEnd, XY.WALL_W);
      b.mBox(1.04, 1.44, midZ - 0.10, 1.36, 3.50, midZ + 0.10, XY.WOOD_DARK);
      for (const wc of [c1, c2]) {
        b.latticeWindow({
          x: 1.15, z: wc, y0: 1.46, y1: 2.92, span: hw * 2,
          axis: 'z', frameHex: XY.STONE_D, muntinHex: XY.RED,
        });
      }
      registerBox(collider, ox, 2, oz, 0.85, 0.28, zStart, 1.42, 3.75, zEnd);
    }

    // 中央门洞（z∈[-2.1, 2.1]，净宽 3.6m，净高 3.5m，保证 (-313.0, 3.1, 194.5) 畅通且相机不进死黑顶！）
    for (const px of [-1.18, 1.18]) {
      for (const pz of [-1.96, 1.96]) {
        b.mBox(px - 0.18, 0.28, pz - 0.18, px + 0.18, 4.45, pz + 0.18, XY.STONE_D);
        registerBox(collider, ox, 2, oz, px - 0.18, 0.28, pz - 0.18, px + 0.18, 4.45, pz + 0.18);
      }
      b.mBox(px - 0.14, 3.72, -1.84, px + 0.14, 4.45, 1.84, XY.RED_D);
      b.mBox(px - 0.08, 3.52, -1.80, px + 0.08, 3.72, -1.10, XY.RED_D);
      b.mBox(px - 0.08, 3.52, 1.10, px + 0.08, 3.72, 1.80, XY.RED_D);
    }
    b.pitchedRoof({
      x0: -1.85, z0: -10.5, x1: 1.85, z1: -2.1,
      eaveY: 3.78, ridgeY: 4.82, axis: 'z',
      tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, gableHex: XY.WALL_W,
    });
    b.pitchedRoof({
      x0: -1.85, z0: 2.1, x1: 1.85, z1: 10.5,
      eaveY: 3.78, ridgeY: 4.82, axis: 'z',
      tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, gableHex: XY.WALL_W,
    });
    b.pitchedRoof({
      x0: -2.15, z0: -2.35, x1: 2.15, z1: 2.35,
      eaveY: 4.50, ridgeY: 5.75, axis: 'z',
      tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, gableHex: XY.RED_D, upturn: 0.25,
    });
    // 门屋顶层实心碰撞（底高 3.75m，高出人物眼高，使相机臂碰顶自动收拢不穿模！）
    registerBox(collider, ox, 2, oz, -1.8, 3.75, -10.5, 1.38, 5.75, 10.5);

    // 2) 门外北侧 1909 罗正钧篆书「遐园」卧式石碣 + 南侧景区导览牌
    b.mBox(2.75, 0.0, -5.45, 3.25, 0.34, -4.95, XY.STONE_D);
    b.mBox(2.75, 0.0, -3.75, 3.25, 0.34, -3.25, XY.STONE_D);
    b.mBox(2.72, 0.34, -5.60, 3.28, 1.52, -3.10, XY.STELE_STONE);
    b.mBox(2.70, 1.52, -5.64, 3.30, 1.64, -3.06, XY.STONE);
    registerBox(collider, ox, 2, oz, 2.7, 0.0, -5.65, 3.28, 1.65, -3.05);

    b.mBox(2.55, 0.0, 3.7, 2.85, 0.92, 5.1, XY.WOOD_DARK);
    b.mBox(2.60, 0.92, 3.65, 2.95, 1.48, 5.15, 0xe4d7bf);

    // 3) 遐东临湖敞廊（向北延伸至浩然亭 Z=151.2 处再折向西直上浩然亭东台阶！）
    addGallerySegment(b, ox, oz, {
      x0: -1.35, z0: 151.2 - oz, x1: 1.35, z1: -10.5, openSide: 'both', wallLeft: false,
      postStep: 3.0, colHex: XY.STONE_D, beamHex: XY.RED_D, trimHex: XY.JADE, floorHex: XY.GRAY_BRICK,
      eaveY: 3.18, ridgeY: 4.05, bench: true, glow: g,
    });
    // 东北拐角临湖敞廊（在浩然亭 Z=151.2..153.9 处折向西，直通浩然亭东台阶！）
    addGallerySegment(b, ox, oz, {
      x0: -320.2 - ox, z0: 151.2 - oz, x1: -1.35, z1: 153.9 - oz, openSide: 'both', wallLeft: false,
      postStep: 3.0, colHex: XY.STONE_D, beamHex: XY.RED_D, trimHex: XY.JADE, floorHex: XY.GRAY_BRICK,
      eaveY: 3.18, ridgeY: 4.05, bench: true, glow: g,
    });
    b.mBox(-321.5 - ox, -0.4, 151.2 - oz, -319.8 - ox, 0.22, 153.9 - oz, XY.STONE);
    registerBox(collider, ox, 2, oz, -321.5 - ox, -0.4, 151.2 - oz, -319.8 - ox, 0.22, 153.9 - oz);

    addGallerySegment(b, ox, oz, {
      x0: -1.35, z0: 10.5, x1: 1.35, z1: 223 - oz, openSide: 'both', wallLeft: false,
      postStep: 3.0, colHex: XY.STONE_D, beamHex: XY.RED_D, trimHex: XY.JADE, floorHex: XY.GRAY_BRICK,
      eaveY: 3.18, ridgeY: 4.05, bench: true, glow: g,
    });
    addGallerySegment(b, ox, oz, {
      x0: -7.5, z0: 223 - oz, x1: -4.9, z1: 246 - oz, openSide: 'west',
      colHex: XY.WOOD_DARK, trimHex: XY.RED_D, eaveY: 3.18, ridgeY: 4.05, bench: true,
    });
    addGallerySegment(b, ox, oz, {
      x0: -4.9, z0: 223 - oz, x1: 1.35, z1: 225.6 - oz, openSide: 'south',
      colHex: XY.WOOD_DARK, trimHex: XY.RED_D, eaveY: 3.18, ridgeY: 4.05, bench: false,
    });
    collider.addSeat({
      id: 'seat_xiayuan_east_corridor_n',
      type: 'bench',
      label: '🪑 按 E 键在「遐东临湖长廊」倚栏远眺大明湖',
      x: -312.3, y: 2.58, z: 172.0, yaw: Math.PI / 2, interactRadius: 4.5,
    });
    collider.addSeat({
      id: 'seat_xiayuan_east_corridor_ne',
      type: 'bench',
      label: '🪑 按 E 键在「遐东临湖长廊」北段歇息观景',
      x: -316.8, y: 2.58, z: 152.0, yaw: 0, interactRadius: 4.5,
    });

    // 4) 迎门瘦透太湖石主假山（0.35m 镂空多孔峰林，满足 (-324.5, 5.0, 194.5) 实心！）
    b.taihuRockery([
      { x: -11.5, y0: 0, z: 0.5, rx: 1.9, rz: 1.8, h: 4.6 },
      { x: -10.0, y0: 0, z: -1.4, rx: 1.3, rz: 1.2, h: 3.4 },
      { x: -12.8, y0: 0, z: -2.8, rx: 1.5, rz: 1.4, h: 3.7 },
      { x: -10.2, y0: 0, z: 3.2, rx: 1.45, rz: 1.4, h: 3.6 },
      { x: -12.6, y0: 0, z: 5.4, rx: 1.35, rz: 1.3, h: 2.9 },
      { x: -9.0, y0: 0, z: 1.6, rx: 0.9, rz: 0.9, h: 1.8 },
      { x: -17.0, y0: 0, z: 18.0, rx: 2.6, rz: 2.6, h: 2.5 },
    ], TAIHU_PAL, 17);
    registerBox(collider, ox, 2, oz, -13.6, 0, -3.8, -9.2, 4.3, 4.2);
    registerBox(collider, ox, 2, oz, -21.0, 0, 14.0, -14.0, 2.3, 22.5);

    // 5) 粉墙黛瓦北墙（水门瓦顶补齐并在 X=-330.2 自然收尾让出浩然亭山麓）+ 南墙月洞门 + 西南角闭环墙
    const addGardenWall = (wx0, wx1, wz) => {
      const lx0 = wx0 - ox, lx1 = wx1 - ox, lz = wz - oz;
      b.mBox(lx0, -0.6, lz - 0.18, lx1, 0.72, lz + 0.18, XY.GRAY_BRICK);
      b.mBox(lx0, 0.72, lz - 0.16, lx1, 2.55, lz + 0.16, XY.WALL_W);
      b.pitchedRoof({
        x0: lx0, z0: lz - 0.28, x1: lx1, z1: lz + 0.28,
        eaveY: 2.55, ridgeY: 2.90, axis: 'x',
        tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.ROOF_D, eaveTrimHex: null,
      });
      registerBox(collider, ox, 2, oz, lx0, 0, lz - 0.24, lx1, 2.95, lz + 0.24);
    };
    // 北墙西段闭合（X=-418.2..-378.4 贴合抱璧堂西山墙 + 西北转角封口回墙 X=-418.0, Z=149..156.4 接国学展廊）
    addGardenWall(-418.2, -378.4, 149);
    {
      const lx = -418.0 - ox, lz0 = 149.0 - oz, lz1 = 156.4 - oz;
      b.mBox(lx - 0.18, -0.6, lz0, lx + 0.18, 0.72, lz1, XY.GRAY_BRICK);
      b.mBox(lx - 0.16, 0.72, lz0, lx + 0.16, 2.55, lz1, XY.WALL_W);
      b.pitchedRoof({
        x0: lx - 0.28, z0: lz0, x1: lx + 0.28, z1: lz1,
        eaveY: 2.55, ridgeY: 2.90, axis: 'z',
        tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.ROOF_D, eaveTrimHex: null,
      });
      registerBox(collider, ox, 2, oz, lx - 0.24, 0, lz0, lx + 0.24, 2.95, lz1);
    }
    addGardenWall(-359.6, -348.0, 149);
    // 遐园北门（世界中心 X=-344.5, Z=149.0 -> 局部 nx=-31.5, nz=-45.0）
    // 对照实景：石门框砖砌门屋（面阔 5.4m / 门洞 2.5m / 门高 2.76m），门额居洞口正上方，
    // 小式悬山小青瓦顶仅覆门屋（檐口 3.79 / 脊 4.65，檐角起翘 0.22），两翼接粉墙黛瓦与方花窗。
    {
      const nx = -31.5, nz = -45.0;
      const halfBody = 2.70;   // 门屋半宽
      const halfOpen = 1.25;   // 门洞半宽
      const halfFrame = 1.45;  // 石门框外沿
      const gateTop = 3.70;    // 砖砌到檐下

      b.mBox(nx - 3.5, -2.0, nz - 1.5, nx + 3.5, 0.24, nz + 1.5, XY.STONE);
      b.mBox(nx - 2.4, -2.0, nz - 2.2, nx + 2.4, 0.14, nz - 1.5, XY.STONE_D);
      b.mBox(nx - 2.4, -2.0, nz + 1.5, nx + 2.4, 0.14, nz + 2.2, XY.STONE_D);
      registerBox(collider, ox, 2, oz, nx - 3.5, -2.0, nz - 2.2, nx + 3.5, 0.24, nz + 2.2);

      // 门屋砖墙：石勒脚 + 青砖墙身，通高到檐下（不再做叠涩台阶状门头）
      for (const [bx0, bx1] of [[nx - halfBody, nx - halfFrame], [nx + halfFrame, nx + halfBody]]) {
        b.mBox(bx0, 0.24, nz - 1.30, bx1, 0.75, nz + 1.30, XY.STONE_D);
        b.mBox(bx0, 0.75, nz - 1.28, bx1, gateTop, nz + 1.28, XY.GRAY_BRICK);
        registerBox(collider, ox, 2, oz, bx0, 0.24, nz - 1.30, bx1, gateTop, nz + 1.30);
      }
      // 石门框：抱框 + 门楣（浅暖花岗岩），洞口净宽 2.5m、净高 2.76m
      for (const jx of [nx - halfFrame, nx + halfOpen]) {
        b.mBox(jx, 0.24, nz - 1.34, jx + (halfFrame - halfOpen), 3.00, nz + 1.34, XY.STONE);
      }
      b.mBox(nx - halfFrame, 3.00, nz - 1.34, nx + halfFrame, 3.18, nz + 1.34, XY.STONE);
      b.mBox(nx - halfFrame, 3.18, nz - 1.26, nx + halfFrame, gateTop, nz + 1.26, XY.GRAY_BRICK);

      // 墀头：门屋两山墙垛，把悬山瓦顶两端压在实体墙垛上（否则瓦顶只在中间一段砖墙上，看着悬空）
      for (const s of [-1, 1]) {
        const cxA = Math.min(nx + s * halfBody, nx + s * (halfBody + 0.16));
        const cxB = Math.max(nx + s * halfBody, nx + s * (halfBody + 0.16));
        b.mBox(cxA, 0.24, nz - 1.50, cxB, 3.72, nz + 1.50, XY.GRAY_BRICK);
        registerBox(collider, ox, 2, oz, cxA, 0.24, nz - 1.52, cxB, 3.72, nz + 1.52);
      }

      // 门屋两翼：粉墙黛瓦矮墙（与园墙齐）各 0.8m，压住门屋与园墙之间的缝
      for (const [wx0, wx1] of [[nx - 3.5, nx - halfBody], [nx + halfBody, nx + 3.5]]) {
        b.mBox(wx0, -0.6, nz - 0.18, wx1, 0.72, nz + 0.18, XY.GRAY_BRICK);
        b.mBox(wx0, 0.72, nz - 0.16, wx1, 2.55, nz + 0.16, XY.WALL_W);
        b.pitchedRoof({
          x0: wx0, z0: nz - 0.28, x1: wx1, z1: nz + 0.28,
          eaveY: 2.55, ridgeY: 2.90, axis: 'x',
          tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.ROOF_D, eaveTrimHex: null,
        });
        registerBox(collider, ox, 2, oz, wx0, 0, nz - 0.24, wx1, 2.95, nz + 0.24);
      }

      // 门屋两侧园墙上的方花窗（正面/背面各一），砖细边框 + 菱花格心
      for (const [wx, wspan] of [[-353.8, 0.95], [-338.7, 0.95]]) {
        for (const wz of [nz - 0.20, nz + 0.20]) {
          b.latticeWindow({
            x: wx - ox, z: wz, y0: 1.28, y1: 2.14, span: wspan,
            axis: 'x', frameHex: XY.STONE_D, muntinHex: XY.GRAY_BRICK_D,
          });
        }
      }

      // 小式悬山小青瓦顶：只压门屋，屋面约 30° 起坡、檐角起翘（硬山，两山不做叠涩台阶）
      b.pitchedRoof({
        x0: nx - 2.85, z0: nz - 1.52, x1: nx + 2.85, z1: nz + 1.52,
        eaveY: 3.72, ridgeY: 4.62, axis: 'x', hip: false,
        tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, gableHex: XY.ROOF,
        eaveTrimHex: XY.STONE_D, upturn: 0,
      });
      registerBox(collider, ox, 2, oz, nx - 2.85, 3.60, nz - 1.55, nx + 2.85, 4.82, nz + 1.55);
    }
    addGardenWall(-341.0, -336.5, 149);
    // 玉带河北出口水门拱顶（X=-336.5..-330.2，连续粉墙与黛瓦檐顶，绝无凸石板！）
    {
      const lx0 = -336.5 - ox, lx1 = -330.2 - ox, lz = 149 - oz;
      b.mBox(lx0, 1.35, lz - 0.18, lx1, 1.55, lz + 0.18, XY.STONE);
      b.mBox(lx0, 1.55, lz - 0.16, lx1, 2.55, lz + 0.16, XY.WALL_W);
      b.mBox(lx1 - 0.35, -1.5, lz - 0.22, lx1, 2.55, lz + 0.22, XY.GRAY_BRICK);
      b.pitchedRoof({
        x0: lx0, z0: lz - 0.28, x1: lx1, z1: lz + 0.28,
        eaveY: 2.55, ridgeY: 2.90, axis: 'x',
        tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.ROOF_D, eaveTrimHex: null,
      });
      registerBox(collider, ox, 2, oz, lx0, 1.35, lz - 0.24, lx1, 2.95, lz + 0.24);
    }

    // 南墙东西两段 + 中央月洞门拱顶（Z=247）
    addGardenWall(-398.2, -369.5, 247);
    addGardenWall(-364.5, -317, 247);
    {
      const lx0 = -369.5 - ox, lx1 = -364.5 - ox, lz = 247 - oz;
      b.mBox(lx0, 2.15, lz - 0.16, lx1, 2.55, lz + 0.16, XY.WALL_W);
      b.pitchedRoof({
        x0: lx0, z0: lz - 0.28, x1: lx1, z1: lz + 0.28,
        eaveY: 2.55, ridgeY: 2.90, axis: 'x',
        tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.ROOF_D, eaveTrimHex: null,
      });
      registerBox(collider, ox, 2, oz, lx0, 2.15, lz - 0.24, lx1, 2.95, lz + 0.24);
    }
    // 西南角闭环园墙（世界 X=-398.0, Z=[228, 247]，弥合金丝榭南端与南墙间缺口！）
    {
      const lx = -398.0 - ox, lz0 = 228.0 - oz, lz1 = 247.0 - oz;
      b.mBox(lx - 0.18, -0.6, lz0, lx + 0.18, 0.72, lz1, XY.GRAY_BRICK);
      b.mBox(lx - 0.16, 0.72, lz0, lx + 0.16, 2.55, lz1, XY.WALL_W);
      b.pitchedRoof({
        x0: lx - 0.28, z0: lz0, x1: lx + 0.28, z1: lz1,
        eaveY: 2.55, ridgeY: 2.90, axis: 'z',
        tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.ROOF_D, eaveTrimHex: null,
      });
      registerBox(collider, ox, 2, oz, lx - 0.24, 0, lz0, lx + 0.24, 2.95, lz1);
    }

    attachArch(b, g, ox, oz, 'xy-east-gate', (grp) => {
      const eastGateSign = createSignboard({
        title: '遐园', subtitle: '', width: 2.05, height: 0.78,
        bgColor: '#f2eee4', borderColor: '#6d231c', textColor: '#1a6542', seal: '',
      });
      eastGateSign.position.set(1.44, 3.68, 0.0);
      eastGateSign.rotation.y = Math.PI / 2;
      grp.add(eastGateSign);

      const steleSign = createSignboard({
        title: '遐园', subtitle: '宣统元年罗正钧石碣', width: 1.95, height: 0.92,
        bgColor: '#cdc7b9', borderColor: '#8d877a', textColor: '#25614a', seal: '',
      });
      steleSign.position.set(3.34, 0.94, -4.35);
      steleSign.rotation.y = Math.PI / 2;
      grp.add(steleSign);

      const corSign = createSignboard({ title: '遐东亭廊', width: 2.3, height: 0.88 });
      corSign.position.set(-1.42, 3.05, -17.0);
      corSign.rotation.y = -Math.PI / 2;
      grp.add(corSign);

      const northGateSign = createSignboard({
        title: '遐园', subtitle: '北门 · 临湖胜境', width: 1.72, height: 0.54,
        bgColor: '#f2eee4', borderColor: '#6d231c', textColor: '#1a6542', seal: '',
      });
      northGateSign.position.set(-31.5, 3.36, -46.42);
      northGateSign.rotation.y = Math.PI;
      grp.add(northGateSign);
    }, 2.45);
  }

  // =========================================================================
  // 7D) 金丝榭 28 间碑刻长廊 + 玉佩桥 + 中轴石桥 + 平拱桥 + 玉带河阶梯石岸
  // =========================================================================
  {
    const b = new FineVox(XY_UNIT);
    const g = new FineVox(XY_UNIT);
    const ox = -396, oz = 204;

    // 1) 金丝榭长廊（局部 x∈[-2.2, 1.0], z∈[-30, 24]）
    b.mBox(-2.25, -2.0, -30.0, 1.05, 0.12, 24.0, XY.STONE);
    registerBox(collider, ox, 2, oz, -2.25, -2.0, -30.0, 1.05, 0.12, 24.0);

    // 博艺月洞门区间 z∈[-3.1, 4.1]（保证 (-397.5, 3.1, 204.5) 畅通！）
    const addJinsiWestWall = (z0, z1) => {
      b.mBox(-2.16, 0.12, z0, -1.84, 0.92, z1, XY.GRAY_BRICK);
      b.mBox(-2.14, 0.92, z0, -1.86, 3.12, z1, XY.WALL_W);
      registerBox(collider, ox, 2, oz, -2.2, 0.12, z0, -1.8, 3.2, z1);
      // 浅墨青石碑刻镶框 + 镂空漏窗（彻底消除纯黑方块！）
      for (let wz = z0 + 2.6; wz < z1 - 2.0; wz += 6.2) {
        b.mBox(-1.90, 1.25, wz - 0.8, -1.78, 2.55, wz + 0.8, XY.STONE_D);
        b.mBox(-1.86, 1.38, wz - 0.65, -1.74, 2.42, wz + 0.65, XY.STELE_TEXT);
        b.mBox(-1.74, 1.75, wz - 0.45, -1.70, 2.10, wz + 0.45, 0x7b838c);
        if (wz + 3.1 < z1 - 1.2) {
          const lz = wz + 3.1;
          b.mBox(-2.16, 1.55, lz - 0.55, -1.84, 2.55, lz + 0.55, XY.WALL_W);
          b.latticeWindow({
            x: -2.0, z: lz, y0: 1.55, y1: 2.55, span: 1.1,
            axis: 'z', frameHex: XY.GRAY_BRICK_D, muntinHex: XY.STONE_D,
          });
        }
      }
    };
    addJinsiWestWall(-30.0, -3.1);
    addJinsiWestWall(4.1, 24.0);
    // 真实青砖圆形「风雅」月洞门：圆洞、石匾、两侧碑刻全部同轴（世界 X=-398.0 / Z=204.5，(-397.5, 3.1, 204.5) 畅通）
    // 落位校准于金丝榭中偏南（尼山书院红砖楼南侧、明漪舫北侧），与导览图/卫星图上的玉带河平拱石桥同轴
    {
      const cz = 0.5, cy = 1.48, R = 1.36;
      const iz0 = b.toIdx(cz - 3.6), iz1 = b.toIdx(cz + 3.6);   // 门段 7.2m 白墙，四周对称
      const iy0 = b.toIdx(0.12), iy1 = b.toIdx(3.55);   // 门段墙抬到 3.55m，给券顶以上留出实景那块石匾的位置
      const ix0 = b.toIdx(-2.14), ix1 = b.toIdx(-1.86);
      const ringIx0 = b.toIdx(-2.22), ringIx1 = b.toIdx(-1.78);
      for (let iz = iz0; iz <= iz1; iz++) {
        const wz = iz * b.unit;
        for (let iy = iy0; iy <= iy1; iy++) {
          const wy = iy * b.unit;
          const dist = Math.hypot(wz - cz, wy - cy);
          if (dist < R) continue;
          if (dist <= R + 0.30) {
            b.box(ringIx0, iy, iz, ringIx1, iy, iz, ((iy + iz) & 1) ? XY.GRAY_BRICK : XY.GRAY_BRICK_D);
          } else {
            b.box(ix0, iy, iz, ix1, iy, iz, wy < 0.85 ? XY.STONE_D : XY.WALL_W);
          }
        }
      }
      // 两侧碑刻：以洞口为轴镜像对称（±2.6m）
      for (const s of [-1, 1]) {
        const pz = cz + s * 2.6;
        b.mBox(-1.90, 1.18, pz - 0.80, -1.78, 2.58, pz + 0.80, XY.STONE_D);
        b.mBox(-1.86, 1.30, pz - 0.62, -1.74, 2.46, pz + 0.62, XY.STELE_TEXT);
      }
      // 洞上横石匾（青石条 + 匾面），「风雅」匾额压在正中
      b.mBox(-2.04, 2.90, cz - 0.74, -1.70, 3.50, cz + 0.74, XY.STONE_D);
      b.mBox(-1.71, 2.96, cz - 0.62, -1.65, 3.44, cz + 0.62, 0x7b838c);
      registerBox(collider, ox, 2, oz, -2.2, 0.12, cz - 3.6, -1.8, 3.50, cz - 1.0);
      registerBox(collider, ox, 2, oz, -2.2, 0.12, cz + 1.0, -1.8, 3.50, cz + 3.6);
      registerBox(collider, ox, 2, oz, -2.2, 2.70, cz - 1.0, -1.8, 3.50, cz + 1.0);
    }
    // 月洞门西侧青石板小院、中心太湖石假山与两侧登假山石阶（拉开 4.4m 前院进深，避开北侧尼山书院红砖楼）
    b.mBox(-6.6, -0.5, -3.1, -2.2, 0.12, 4.1, XY.STONE);
    registerBox(collider, ox, 2, oz, -6.6, -0.5, -3.1, -2.2, 0.12, 4.1);
    // 洞内假山左右各一跑登石阶（5 级，向西登至假山石台，实景照框景！）
    for (const [sz0, sz1] of [[-2.7, -1.3], [2.3, 3.7]]) {
      for (let k = 0; k < 5; k++) {
        const sx1 = -5.6 - 0.42 * k, sx0 = sx1 - 0.42;
        const top = 0.36 + 0.24 * k;
        b.mBox(sx0, 0.0, sz0, sx1, top, sz1, k % 2 ? XY.STONE : XY.STONE_D);
        registerBox(collider, ox, 2, oz, sx0, -0.5, sz0, sx1, top, sz1);
      }
    }
    // 假山后方高台
    b.mBox(-8.8, -0.5, -2.8, -7.7, 1.32, 3.8, XY.STONE_D);
    registerBox(collider, ox, 2, oz, -8.8, -0.5, -2.8, -7.7, 1.32, 3.8);
    b.taihuRockery([
      { x: -6.8, y0: 0.12, z: 0.5, rx: 1.15, rz: 1.25, h: 2.85 },
      { x: -6.1, y0: 0.12, z: -0.85, rx: 0.75, rz: 0.72, h: 1.45 },
      { x: -6.1, y0: 0.12, z: 1.85, rx: 0.75, rz: 0.72, h: 1.55 },
    ], TAIHU_PAL, 63);
    registerBox(collider, ox, 2, oz, -7.8, 0.12, -1.1, -5.8, 2.9, 2.1);

    const bayStep = 2.25;
    const bayCount = Math.round(54.0 / bayStep);
    for (let i = 0; i <= bayCount; i++) {
      const pz = -30.0 + (54.0 * i) / bayCount;
      b.mBox(0.68, 0.12, pz - 0.15, 0.96, 0.25, pz + 0.15, XY.STONE);
      b.mBox(0.72, 0.25, pz - 0.10, 0.92, 3.05, pz + 0.10, XY.RED);
      if (i < bayCount) {
        const nz = -30.0 + (54.0 * (i + 1)) / bayCount;
        const mz = (pz + nz) * 0.5;
        if (pz > -28.0 && (mz < -1.0 || mz > 2.0)) {
          b.mBox(0.60, 0.48, pz + 0.12, 1.04, 0.58, nz - 0.12, XY.STONE);
          b.mBox(0.68, 0.12, mz - 0.12, 0.96, 0.48, mz + 0.12, XY.STONE_D);
        }
      }
    }
    b.mBox(0.72, 2.86, -30.0, 0.94, 3.12, 24.0, XY.RED);
    b.mBox(0.77, 2.56, -30.0, 0.89, 2.86, 24.0, XY.JADE);
    b.pitchedRoof({
      x0: -2.45, z0: -30.2, x1: 1.35, z1: 24.2,
      eaveY: 3.14, ridgeY: 4.18, axis: 'z', juanpeng: true,
      tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, eaveTrimHex: XY.BLUE_EAVE,
    });
    registerBox(collider, ox, 2, oz, -2.18, 3.12, -30.2, 0.98, 4.25, 24.2);

    for (const [hz0, hz1] of [[-26.5, -2.2], [2.5, 16.5]]) {
      b.mBox(1.35, 0.0, hz0, 2.25, 0.52, hz1, XY.HEDGE);
      b.mBox(1.42, 0.52, hz0 + 0.08, 2.18, 0.68, hz1 - 0.08, XY.HEDGE_L);
    }

    // 2) 玉佩桥（单孔圆弧条石拱 + 浅石望柱 + 朱红木栏，局部 (8.5, -29.5)，测试拱顶 y=4.0）
    b.archBridge({
      cx: 8.5, cz: -29.5, span: 10.6, archSpan: 4.8, width: 2.55,
      baseY: 0.0, archRise: 2.35, deckApexY: 4.02, axis: 'x',
      stoneA: XY.STONE, stoneB: XY.STONE_D, capHex: XY.MARBLE,
      railHex: XY.RED, railHeight: 0.82, postStep: 2.0,
    });
    // 桥面碰撞：沿拱券余弦曲线切成 16 级台阶盒（级差 ≤0.30m，两端与河岸齐平可拾级而上）
    // 原 5 段粗盒最高 3.9m，等于在桥头砌了一堵墙，从岸上根本上不了桥
    {
      const x0 = 3.2, x1 = 13.8, nx = 16;
      for (let i = 0; i < nx; i++) {
        const lx0 = x0 + (x1 - x0) * i / nx;
        const lx1 = x0 + (x1 - x0) * (i + 1) / nx;
        const nd = Math.min(1, Math.abs((lx0 + lx1) / 2 - 8.5) / 5.3);
        const top = 4.02 * Math.cos(nd * Math.PI * 0.5);
        registerBox(collider, ox, 2, oz, lx0, -1.8, -30.8, lx1, top + 0.02, -28.2);
        // 朱红木栏只挡两侧，桥头留口
        registerBox(collider, ox, 2, oz, lx0, top, -30.8, lx1, top + 0.92, -30.55);
        registerBox(collider, ox, 2, oz, lx0, top, -28.45, lx1, top + 0.92, -28.2);
      }
    }

    // 3) 抱璧堂前中轴石桥（局部 (27.0, -37.5)，测试拱顶 y=3.0）
    b.archBridge({
      cx: 27.0, cz: -37.5, span: 7.4, archSpan: 4.2, width: 3.4,
      baseY: 0.0, archRise: 1.55, deckApexY: 3.02, axis: 'z',
      stoneA: XY.STONE, stoneB: XY.STONE_D, capHex: XY.MARBLE, railHex: null,
    });
    registerBox(collider, ox, 2, oz, 25.3, -1.8, -41.2, 28.7, 1.45, -39.5);
    registerBox(collider, ox, 2, oz, 25.3, 1.6, -39.6, 28.7, 3.02, -35.4);
    registerBox(collider, ox, 2, oz, 25.3, -1.8, -35.5, 28.7, 1.45, -33.8);

    // 4) 玉带河平拱石小桥（局部 (8.5, 0.5)＝世界 z204.5，正对风雅月洞门轴线与绿篱/园路留口：
    //    站桥上正对金丝榭廊口与风雅圆洞，洞内即青石板院、太湖石与两侧登阶）
    b.archBridge({
      cx: 8.5, cz: 0.5, span: 8.6, archSpan: 3.6, width: 2.45,
      baseY: 0.0, archRise: 0.72, deckApexY: 1.10, axis: 'x',
      stoneA: XY.STONE, stoneB: XY.STONE_D, capHex: XY.STONE, railHex: null,
    });
    // 桥西端与金丝榭廊口衔接青石板道
    b.mBox(1.05, -0.5, -0.85, 4.3, 0.12, 1.85, XY.STONE);
    registerBox(collider, ox, 2, oz, 1.05, -0.5, -0.85, 4.3, 0.12, 1.85);
    // 桥面碰撞：沿拱券余弦曲线 14 级台阶盒（级差 ≤0.30m），从两岸可拾级而上
    {
      const x0 = 4.2, x1 = 12.8, nx = 14;
      for (let i = 0; i < nx; i++) {
        const lx0 = x0 + (x1 - x0) * i / nx;
        const lx1 = x0 + (x1 - x0) * (i + 1) / nx;
        const nd = Math.min(1, Math.abs((lx0 + lx1) / 2 - 8.5) / 4.3);
        const top = 1.10 * Math.cos(nd * Math.PI * 0.5);
        registerBox(collider, ox, 2, oz, lx0, -1.8, -0.75, lx1, top + 0.02, 1.75);
        // 两侧石栏板只挡边，桥头留口
        registerBox(collider, ox, 2, oz, lx0, top, -0.75, lx1, top + 0.52, -0.55);
        registerBox(collider, ox, 2, oz, lx0, top, 1.55, lx1, top + 0.52, 1.75);
      }
    }

    // 5) 玉带河错落花岗岩阶梯驳岸（0.25m 自然条石叠阶 + 青苔石面，绝非深黑水泥沟槽！）
    for (const [rz0, rz1] of [[-26.5, -0.8], [1.8, 18.0]]) {
      b.mBox(5.25, -0.35, rz0, 6.15, 0.02, rz1, XY.STONE_D);
      b.mBox(5.20, 0.02, rz0, 5.95, 0.22, rz1, XY.STONE);
      b.mBox(6.15, -1.1, rz0, 6.45, -0.35, rz1, XY.STONE_MOSS);
      b.mBox(9.85, -0.35, rz0, 10.75, 0.02, rz1, XY.STONE_D);
      b.mBox(10.05, 0.02, rz0, 10.80, 0.22, rz1, XY.STONE);
      b.mBox(9.55, -1.1, rz0, 9.85, -0.35, rz1, XY.STONE_MOSS);
    }

    attachArch(b, g, ox, oz, 'xy-jinsixie', (grp) => {
      const jinsiSign = createSignboard({ title: '金丝榭', subtitle: '西长廊 · 历代碑刻', width: 2.6, height: 0.88 });
      jinsiSign.position.set(1.06, 2.86, -5.5);
      jinsiSign.rotation.y = Math.PI / 2;
      grp.add(jinsiSign);

      const fengyaSign = createSignboard({
        title: '风雅', subtitle: '', width: 1.08, height: 0.38,
        bgColor: '#9ea3a6', borderColor: '#5c6166', textColor: '#e8e2d2', seal: '',
      });
      fengyaSign.position.set(-1.60, 3.10, 0.5);
      fengyaSign.rotation.y = Math.PI / 2;
      grp.add(fengyaSign);
    }, 2.45);
  }

  // =========================================================================
  // 7E) 明漪舫（镂空汉白玉栏 + 三联石板桥 + 落地细红木玻璃长窗 + 翠绿挂落）+ 自然低矮太湖石荷塘岸 + 园路网
  // =========================================================================
  {
    const b = new FineVox(XY_UNIT);
    const g = new FineVox(XY_UNIT);
    const ox = -389, oz = 233;

    // 1) 明漪舫临水石台（局部 x∈[-5.0, 11.0], z∈[-5.0, 3.0]）
    b.mBox(-5.2, -2.1, -5.2, 11.2, 0.42, 3.2, XY.STONE_D);
    b.mBox(-5.22, 0.34, -5.22, 11.22, 0.50, 3.22, XY.STONE);
    registerBox(collider, ox, 2, oz, -5.2, -2.1, -5.2, 11.2, 0.48, 3.2);

    b.marbleBalustrade({
      x0: -4.9, z0: -5.0, x1: 10.9, z1: -5.0, baseY: 0.50, height: 0.72, postStep: 2.0,
      stoneHex: XY.MARBLE, darkHex: XY.STONE, gapRange: [0.305, 0.455],
    });
    b.marbleBalustrade({ x0: -5.0, z0: -5.0, x1: -5.0, z1: -3.2, baseY: 0.50, height: 0.72, postStep: 1.8, stoneHex: XY.MARBLE, darkHex: XY.STONE });
    b.marbleBalustrade({ x0: 11.0, z0: -5.0, x1: 11.0, z1: -3.2, baseY: 0.50, height: 0.72, postStep: 1.8, stoneHex: XY.MARBLE, darkHex: XY.STONE });
    registerBox(collider, ox, 2, oz, -5.0, 0.48, -5.15, -0.2, 1.25, -4.85);
    registerBox(collider, ox, 2, oz, 2.4, 0.48, -5.15, 11.0, 1.25, -4.85);

    // 跨北水池三联平直花岗岩石板桥
    for (const sx of [-0.05, 0.80, 1.65]) {
      b.mBox(sx, 0.24, -11.6, sx + 0.65, 0.48, -5.2, XY.STONE);
    }
    b.mBox(-0.2, -1.5, -12.3, 2.5, 0.42, -11.5, XY.STONE_D);
    registerBox(collider, ox, 2, oz, -0.1, 0.24, -12.3, 2.45, 0.48, -5.2);

    b.mBox(6.5, 0.48, -4.2, 9.5, 0.86, -3.5, XY.MARBLE);
    b.taihuRockery([
      { x: -3.5, y0: -1.0, z: -6.2, rx: 1.1, rz: 0.9, h: 1.8 },
      { x: 11.8, y0: -1.0, z: -4.8, rx: 1.0, rz: 0.9, h: 1.6 },
    ], TAIHU_PAL, 31);

    // 2) 明漪舫舫身（室内完全镂空保证 (-388.5, 4.1, 233.5) 畅通！）
    const addBoatBaseWall = (x0, z0, x1, z1) => {
      b.mBox(x0, 0.48, z0, x1, 1.32, z1, XY.GRAY_BRICK);
      b.mBox(x0 - 0.04, 1.32, z0 - 0.04, x1 + 0.04, 1.44, z1 + 0.04, XY.STONE);
    };
    addBoatBaseWall(-4.95, -3.05, -0.05, -2.75);
    addBoatBaseWall(2.25, -3.05, 10.95, -2.75);
    addBoatBaseWall(-4.95, 2.75, 10.95, 3.05);
    addBoatBaseWall(-4.95, -3.05, -4.65, 3.05);
    addBoatBaseWall(10.65, -3.05, 10.95, 3.05);

    const drawBoatWindowWall = (x0, z0, x1, z1, alongX, doorGap = null) => {
      const len = alongX ? (x1 - x0) : (z1 - z0);
      const step = 2.6;
      const bays = Math.max(1, Math.round(len / step));
      for (let i = 0; i <= bays; i++) {
        const p = (alongX ? x0 : z0) + (len * i) / bays;
        if (alongX) b.mBox(p - 0.10, 0.48, z0 - 0.10, p + 0.10, 3.92, z0 + 0.10, XY.RED);
        else b.mBox(x0 - 0.10, 0.48, p - 0.10, x0 + 0.10, 3.92, p + 0.10, XY.RED);
        if (i < bays) {
          const pNext = (alongX ? x0 : z0) + (len * (i + 1)) / bays;
          const mid = (p + pNext) * 0.5;
          if (doorGap && mid >= doorGap[0] && mid <= doorGap[1]) continue;
          if (alongX) {
            b.mBox(p + 0.10, 1.42, z0 - 0.04, pNext - 0.10, 3.45, z0 + 0.04, XY.CURTAIN);
            b.mBox(p + 0.10, 3.45, z0 - 0.06, pNext - 0.10, 3.88, z0 + 0.06, XY.JADE);
            b.mBox(p + 0.10, 3.84, z0 - 0.10, pNext - 0.10, 3.96, z0 + 0.10, XY.RED);
            b.mBox(p + 0.10, 1.42, z0 - 0.08, pNext - 0.10, 1.50, z0 + 0.08, XY.RED);
            b.mBox(p + 0.10, 3.38, z0 - 0.08, pNext - 0.10, 3.46, z0 + 0.08, XY.RED);
            b.mBox(p + 0.10, 2.86, z0 - 0.06, pNext - 0.10, 2.94, z0 + 0.06, XY.RED);
            for (const f of [0.33, 0.67]) {
              const mx = p + (pNext - p) * f;
              b.mBox(mx - 0.04, 1.42, z0 - 0.08, mx + 0.04, 3.46, z0 + 0.08, XY.RED);
            }
            g.mBox(p + 0.25, 1.7, z0 - 0.02, pNext - 0.25, 3.1, z0 + 0.02, C.GLOW_WARM);
          } else {
            b.mBox(x0 - 0.04, 1.42, p + 0.10, x0 + 0.04, 3.45, pNext - 0.10, XY.CURTAIN);
            b.mBox(x0 - 0.06, 3.45, p + 0.10, x0 + 0.06, 3.88, pNext - 0.10, XY.JADE);
            b.mBox(x0 - 0.10, 3.84, p + 0.10, x0 + 0.10, 3.96, pNext - 0.10, XY.RED);
            for (const f of [0.33, 0.67]) {
              const mz = p + (pNext - p) * f;
              b.mBox(x0 - 0.08, 1.42, mz - 0.04, x0 + 0.08, 3.46, mz + 0.04, XY.RED);
            }
            g.mBox(x0 - 0.02, 1.7, p + 0.25, x0 + 0.02, 3.1, pNext - 0.25, C.GLOW_WARM);
          }
        }
      }
    };
    drawBoatWindowWall(-4.8, -2.9, 10.8, -2.9, true, [-0.1, 2.3]);
    drawBoatWindowWall(-4.8, 2.9, 10.8, 2.9, true, null);
    drawBoatWindowWall(-4.8, -2.9, -4.8, 2.9, false, null);
    drawBoatWindowWall(10.8, -2.9, 10.8, 2.9, false, null);
    b.mBox(-0.05, 3.45, -2.96, 2.25, 3.90, -2.84, XY.JADE);
    b.mBox(-0.05, 3.84, -3.00, 2.25, 3.96, -2.80, XY.RED);
    b.pitchedRoof({
      x0: -5.55, z0: -3.75, x1: 11.55, z1: 3.75,
      eaveY: 4.02, ridgeY: 5.55, axis: 'x', hip: true,
      tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE,
      gableHex: XY.RED_D, eaveTrimHex: XY.BLUE_EAVE, upturn: 0.24,
    });
    registerBox(collider, ox, 2, oz, -5.0, 0.48, -3.1, -0.05, 3.95, -2.7);
    registerBox(collider, ox, 2, oz, 2.25, 0.48, -3.1, 11.0, 3.95, -2.7);
    registerBox(collider, ox, 2, oz, -5.0, 0.48, 2.7, 11.0, 3.95, 3.1);
    registerBox(collider, ox, 2, oz, -5.0, 0.48, -2.7, -4.6, 3.95, 2.7);
    registerBox(collider, ox, 2, oz, 10.6, 0.48, -2.7, 11.0, 3.95, 2.7);
    registerBox(collider, ox, 2, oz, -5.4, 3.92, -3.6, 11.4, 5.65, 3.6);

    // 3) 荷塘自然散石驳岸：不再是等高等宽的石块连成"石围墙"，改为低矮错落、大小不一的太湖石散置贴岸，
    //    石缝见水、岸线保留 2~3 块半没入水的贴岸石（实景：低石贴水，荷叶从石缝里长出来）
    const pondRocks = [];
    const scatter = (x, z, sd) => {
      const h = 0.52 + hash(x, z, sd) * 0.46;            // 0.52~0.98m：压到半人高以下，不再挡荷景
      const rx = 1.00 + hash(z, x, sd + 1) * 0.58;
      const rz = 0.95 + hash(x * 2, z, sd + 2) * 0.52;
      pondRocks.push({ x: x - ox, y0: -0.95, z: z - oz, rx, rz, h });
    };
    let pondSeed = 3;
    for (let wx = -373.0; wx <= -343.0; wx += 2.0) {     // 北岸
      if (wx >= -363.8 && wx <= -354.2) continue;        // 留出三联石板桥的岸口
      scatter(wx + (hash(wx, 215, 9) - 0.5) * 0.55, 215.4 + (hash(wx, 216, 11) - 0.5) * 0.9, pondSeed++);
    }
    for (let wx = -372.5; wx <= -349.5; wx += 2.0) {     // 南岸
      scatter(wx + (hash(wx, 230, 13) - 0.5) * 0.55, 229.9 + (hash(wx, 231, 15) - 0.5) * 0.8, pondSeed++);
    }
    for (let wz = 217.5; wz <= 228.5; wz += 2.0) {       // 东岸（贴玉带河）
      scatter(-342.2 + (hash(342, wz, 17) - 0.5) * 0.7, wz, pondSeed++);
    }
    for (let wz = 217.8; wz <= 228.0; wz += 2.2) {       // 西岸（明漪舫石台前留出台阶口）
      if (wz > 220.8 && wz < 224.6) continue;
      scatter(-372.6 + (hash(372, wz, 19) - 0.5) * 0.7, wz, pondSeed++);
    }
    for (const [sx, sz] of [[-366.6, 217.5], [-352.2, 217.6], [-350.6, 227.4]]) {
      pondRocks.push({ x: sx - ox, y0: -1.15, z: sz - oz, rx: 1.25, rz: 1.05, h: 1.30 });   // 半没入水的三块
    }
    b.taihuRockery(pondRocks, TAIHU_PAL, 47);
    b.mBox(-364 - ox, -2.0, 214.5 - oz, -354 - ox, 0.12, 216.8 - oz, XY.STONE);
    registerBox(collider, ox, 2, oz, -364 - ox, -2.0, 214.5 - oz, -354 - ox, 0.10, 216.8 - oz);

    // 4) 读书堂遗址圆形广场 + 方形坐凳树池 + 青石园路网络
    const paveRoad = (wx0, wz0, wx1, wz1) => {
      b.mBox(wx0 - ox, 0.0, wz0 - oz, wx1 - ox, 0.08, wz1 - oz, XY.STONE);
    };
    paveRoad(-370.5, 160.2, -367.5, 163.0);
    paveRoad(-345.8, 150.5, -343.2, 159.5);
    paveRoad(-367.5, 157.8, -343.2, 159.8);
    paveRoad(-370.5, 169.5, -367.5, 186.5);
    paveRoad(-370.5, 197.5, -367.5, 214.6);
    paveRoad(-320.5, 192.5, -314.5, 195.8);
    paveRoad(-320.5, 185.5, -317.8, 193.0);
    paveRoad(-363.5, 190.5, -319.0, 193.0);
    paveRoad(-383.5, 203.2, -370.5, 205.8);
    paveRoad(-372.0, 197.0, -370.0, 205.0);
    paveRoad(-384.0, 173.0, -370.0, 175.8);

    const dcx = -369 - ox, dcz = 192 - oz;
    b.mCylinder(dcx, 0.0, dcz, 6.2, 6.2, 0.16, XY.MARBLE, 8);
    b.mCylinder(dcx, 0.0, dcz, 5.4, 5.4, 0.22, XY.STONE, 8);
    b.mBox(dcx - 0.9, 0.09, dcz - 5.9, dcx + 0.9, 1.35, dcz - 5.4, XY.STONE_D);
    registerBox(collider, ox, 2, oz, dcx - 1.0, 0, dcz - 6.0, dcx + 1.0, 1.4, dcz - 5.3);

    for (const [bx, bz] of [[-374 - ox, 204 - oz], [-362 - ox, 204 - oz]]) {
      b.mBox(bx - 2.2, 0, bz - 2.2, bx + 2.2, 0.46, bz - 1.75, XY.MARBLE);
      b.mBox(bx - 2.2, 0, bz + 1.75, bx + 2.2, 0.46, bz + 2.2, XY.MARBLE);
      b.mBox(bx - 2.2, 0, bz - 1.75, bx - 1.75, 0.46, bz + 1.75, XY.MARBLE);
      b.mBox(bx + 1.75, 0, bz - 1.75, bx + 2.2, 0.46, bz + 1.75, XY.MARBLE);
    }

    attachArch(b, g, ox, oz, 'xy-mingyi', (grp) => {
      const fangSign = createSignboard({
        title: '明漪舫', subtitle: '', width: 2.35, height: 0.85,
        bgColor: '#1a1c1e', borderColor: '#d4af48', textColor: '#f3d062', seal: '', tilt: 0.14,
      });
      fangSign.position.set(1.1, 3.88, -3.14);
      fangSign.rotation.y = Math.PI;
      grp.add(fangSign);

      const coupletW = createSignboard({
        title: '在地竹阴清若水', width: 0.42, height: 2.05, vertical: true,
        bgColor: '#1a1c1e', borderColor: '#c8a647', textColor: '#f2d06b', seal: '',
      });
      coupletW.position.set(-0.32, 2.48, -3.14);
      coupletW.rotation.y = Math.PI;
      grp.add(coupletW);

      const coupletE = createSignboard({
        title: '向人山色古于天', width: 0.42, height: 2.05, vertical: true,
        bgColor: '#1a1c1e', borderColor: '#c8a647', textColor: '#f2d06b', seal: '',
      });
      coupletE.position.set(2.52, 2.48, -3.14);
      coupletE.rotation.y = Math.PI;
      grp.add(coupletE);

      const dushuSign = createSignboard({
        title: '读书堂旧址', subtitle: '清宣统元年圆形阅书室遗址', width: 2.1, height: 0.82,
        bgColor: '#2d3238', borderColor: '#cfc8b8', textColor: '#f2ece0', seal: '',
      });
      dushuSign.position.set(dcx, 1.58, dcz - 5.26);
      grp.add(dushuSign);
    }, 3.6);
  }

  return root;
}

// 7B-2) 奎虚书藏（0.25m 精细体素复刻：五段式红砖二层前脸 + 三翼陡坡红瓦顶 + 冬季屋顶积雪）
export function buildKuixu(solidMat, glowMat, collider, snowMeshes) {
  void snowMeshes;
  const KUIXU_OX = -444;
  const KUIXU_OZ = 173;
  const b = new FineVox(0.25);
  const g = new FineVox(0.25);

  const KX = {
    RED_BRICK: 0x9c402c,
    RED_BRICK_D: 0x7e3121,
    STONE: 0xd9d2c4,
    STONE_D: 0xb6afa0,
    MARBLE: 0xe9e4d9,
    ROOF_RED: 0xb84e30,
    ROOF_RED_D: 0x943b22,
    ROOF_FLAT: 0x5d646b,
    GLASS_GREEN: 0x244239,
    IRON: 0x262c30,
    WOOD: 0x5c3622,
  };

  // 1) 东侧五段式二层红砖平顶前脸
  b.mBox(9.0, -2.0, -24.0, 18.4, 1.35, 23.5, KX.STONE_D);
  b.mBox(9.0, 1.35, -24.0, 18.3, 8.65, 23.5, KX.RED_BRICK);
  for (const [pz0, pz1] of [[-24.0, -18.0], [-5.2, 5.2], [17.0, 23.5]]) {
    b.mBox(18.2, -2.0, pz0, 19.65, 1.35, pz1, KX.STONE);
    b.mBox(18.2, 1.35, pz0, 19.62, 8.75, pz1, KX.RED_BRICK);
  }
  b.mBox(18.18, 1.32, -24.05, 19.72, 1.50, 23.55, KX.MARBLE);
  b.mBox(18.15, 8.35, -24.08, 19.76, 8.85, 23.58, KX.MARBLE);
  for (const pz of [-23.8, -18.2, -5.0, 5.0, 17.2, 23.3]) {
    b.mBox(19.55, 7.2, pz - 0.18, 19.76, 8.5, pz + 0.18, KX.MARBLE);
  }
  b.mBox(9.0, 8.85, -24.0, 18.4, 9.45, -23.6, KX.STONE);
  b.mBox(9.0, 8.85, 23.1, 18.4, 9.45, 23.5, KX.STONE);
  b.mBox(9.0, 8.65, -23.6, 18.3, 8.95, 23.1, KX.ROOF_FLAT);
  b.mBox(18.1, 8.85, -24.0, 19.65, 9.55, -18.0, KX.MARBLE);
  b.mBox(18.1, 8.85, 17.0, 19.65, 9.55, 23.5, KX.MARBLE);
  b.mBox(18.1, 8.85, -5.2, 19.68, 9.85, 5.2, KX.MARBLE);
  b.mBox(18.4, 9.85, -3.2, 19.68, 10.45, 3.2, KX.MARBLE);
  for (const [az0, az1] of [[-17.8, -5.4], [5.4, 16.8]]) {
    b.mBox(18.12, 8.85, az0, 18.38, 9.08, az1, KX.MARBLE);
    b.mBox(18.12, 9.32, az0, 18.38, 9.55, az1, KX.MARBLE);
    for (let kz = az0; kz <= az1; kz += 0.55) {
      b.mBox(18.12, 9.08, kz - 0.12, 18.38, 9.32, kz + 0.12, KX.MARBLE);
    }
  }

  const eastWinSpec = [
    { z: -22.2, x: 19.64, w: 1.25 }, { z: -19.8, x: 19.64, w: 1.25 },
    { z: -15.4, x: 18.32, w: 1.35 }, { z: -12.6, x: 18.32, w: 1.35 }, { z: -9.8, x: 18.32, w: 1.35 }, { z: -7.0, x: 18.32, w: 1.35 },
    { z: -3.2, x: 19.64, w: 1.05 }, { z: 0.0, x: 19.64, w: 1.05, f2Only: true }, { z: 3.2, x: 19.64, w: 1.05 },
    { z: 7.0, x: 18.32, w: 1.35 }, { z: 9.8, x: 18.32, w: 1.35 }, { z: 12.6, x: 18.32, w: 1.35 }, { z: 15.4, x: 18.32, w: 1.35 },
    { z: 18.8, x: 19.64, w: 1.25 }, { z: 21.6, x: 19.64, w: 1.25 },
  ];
  for (const w of eastWinSpec) {
    for (const [wy, floor] of [[1.85, 1], [5.25, 2]]) {
      if (w.f2Only && floor === 1) continue;
      const hw = w.w * 0.5;
      b.mBox(w.x - 0.10, wy - 0.14, w.z - hw - 0.10, w.x + 0.16, wy, w.z + hw + 0.10, KX.MARBLE);
      b.mBox(w.x - 0.06, wy, w.z - hw, w.x + 0.08, wy + 2.30, w.z + hw, KX.GLASS_GREEN);
      b.mBox(w.x - 0.04, wy, w.z - 0.06, w.x + 0.10, wy + 2.30, w.z + 0.06, KX.IRON);
      b.mBox(w.x - 0.04, wy + 1.12, w.z - hw, w.x + 0.10, wy + 1.24, w.z + hw, KX.IRON);
      g.mBox(w.x, wy + 0.25, w.z - hw * 0.6, w.x + 0.06, wy + 2.0, w.z + hw * 0.6, C.GLOW_WARM);
    }
  }

  // 东向无柱悬挑白石门廊 + 双斜撑托梁 + 3级花岗岩宽踏步（保证 (-422.5, 3.05, 173.5) 可站立！）+ 一对石方尖墩
  b.mBox(19.60, 1.0, -1.35, 19.72, 3.95, 1.35, KX.IRON);
  b.mBox(19.64, 1.0, -1.15, 19.76, 3.65, 1.15, KX.WOOD);
  b.mBox(19.65, -2.0, -2.9, 22.05, 1.00, 2.9, KX.STONE);
  b.mBox(22.05, -2.0, -2.9, 22.65, 0.65, 2.9, KX.STONE_D);
  b.mBox(22.65, -2.0, -2.9, 23.25, 0.30, 2.9, KX.STONE);
  registerBox(collider, KUIXU_OX, 2, KUIXU_OZ, 19.6, -2.0, -2.9, 22.05, 1.00, 2.9);
  b.mBox(19.6, 4.35, -3.15, 22.05, 4.70, 3.15, KX.MARBLE);
  for (const sz of [-2.15, 2.15]) {
    b.mBeam([19.65, 3.35, sz], [21.65, 4.35, sz], 0.18, KX.MARBLE);
  }
  g.mBox(20.4, 4.25, -0.35, 20.8, 4.35, 0.35, C.GLOW_WARM);
  for (const sz of [-2.85, 2.85]) {
    b.mBox(21.75, 0.65, sz - 0.38, 22.55, 1.35, sz + 0.38, KX.STONE_D);
    b.mBox(21.85, 1.35, sz - 0.28, 22.45, 2.45, sz + 0.28, KX.STONE);
    b.mCylinder(22.15, 2.45, sz, 0.36, 0.05, 0.55, KX.MARBLE, 4);
    registerBox(collider, KUIXU_OX, 2, KUIXU_OZ, 21.75, 0.6, sz - 0.4, 22.55, 3.0, sz + 0.4);
  }
  registerBox(collider, KUIXU_OX, 2, KUIXU_OZ, 9.0, -2.0, -24.0, 19.68, 10.45, 23.5);

  // 2) 西侧三翼高耸红砖 + 陡坡红瓦双坡屋顶
  const addRedRoofWing = (x0, x1, z0, z1, wallTopY, ridgeY) => {
    b.mBox(x0, -2.0, z0, x1, 1.35, z1, KX.STONE_D);
    b.mBox(x0, 1.35, z0, x1, wallTopY, z1, KX.RED_BRICK);
    const zMid = (z0 + z1) * 0.5;
    for (const wy of (wallTopY >= 8.0 ? [1.9, 5.1] : [2.1, 4.7])) {
      for (let wx = x0 + 2.5; wx <= x1 - 2.5; wx += 3.6) {
        for (const wz of [z0 - 0.04, z1 + 0.04]) {
          b.mBox(wx - 0.55, wy, wz - 0.10, wx + 0.55, wy + 2.0, wz + 0.10, KX.GLASS_GREEN);
          g.mBox(wx - 0.35, wy + 0.3, wz - 0.04, wx + 0.35, wy + 1.7, wz + 0.04, C.GLOW_WARM);
        }
      }
    }
    b.pitchedRoof({
      x0: x0 - 0.2, z0: z0 - 0.35, x1: x1 + 0.2, z1: z1 + 0.35,
      eaveY: wallTopY, ridgeY, axis: 'x',
      tileA: KX.ROOF_RED, tileB: KX.ROOF_RED_D, ridgeHex: KX.STONE,
      gableHex: KX.RED_BRICK, eaveTrimHex: KX.STONE,
    });
    if (ridgeY > 14.0) {
      b.mBox(x1 - 0.08, wallTopY + 1.3, zMid - 1.15, x1 + 0.10, wallTopY + 2.4, zMid - 0.35, KX.GLASS_GREEN);
      b.mBox(x1 - 0.08, wallTopY + 1.3, zMid + 0.35, x1 + 0.10, wallTopY + 2.4, zMid + 1.15, KX.GLASS_GREEN);
    }
    registerBox(collider, KUIXU_OX, 2, KUIXU_OZ, x0, -2.0, z0, x1, ridgeY, z1);
  };
  addRedRoofWing(-9.0, 9.0, -23.0, -11.0, 7.4, 9.9);
  addRedRoofWing(-22.0, 9.0, -8.0, 8.0, 8.4, 11.0);
  addRedRoofWing(-7.0, 9.0, 11.0, 23.0, 7.4, 9.9);

  // 三翼间低矮红顶回廊连桥（保留西凹院 (-452.0, 8.0, 163.5) 畅通！）
  for (const [lz0, lz1] of [[-11.0, -8.0], [8.0, 11.0]]) {
    b.mBox(0.5, -1.5, lz0, 4.0, 1.35, lz1, KX.STONE_D);
    b.mBox(0.5, 1.35, lz0, 4.0, 4.8, lz1, KX.RED_BRICK);
    b.pitchedRoof({
      x0: 0.3, z0: lz0 - 0.1, x1: 4.2, z1: lz1 + 0.1,
      eaveY: 4.8, ridgeY: 6.1, axis: 'z',
      tileA: KX.ROOF_RED, tileB: KX.ROOF_RED_D, ridgeHex: KX.STONE,
    });
    registerBox(collider, KUIXU_OX, 2, KUIXU_OZ, 0.5, -1.5, lz0, 4.0, 6.1, lz1);
  }

  const kGrp = new THREE.Group();
  const kSm = b.mesh(solidMat, 0.015, null, 'kuixu-solid');
  if (kSm) kGrp.add(kSm);
  const kGm = g.mesh(glowMat, 0.0, null, 'kuixu-glow');
  if (kGm) kGrp.add(kGm);
  const kSnowVox = b.buildSnowVox(8.0, (hex) => (
    hex === KX.ROOF_RED || hex === KX.ROOF_RED_D || hex === KX.ROOF_FLAT || hex === KX.MARBLE || hex === KX.STONE
  ));
  const kSnm = kSnowVox.mesh(solidMat, 0.012, b, 'snow-cap-kuixu');
  if (kSnm) {
    kSnm.visible = false;
    kGrp.add(kSnm);
  }
  kGrp.position.set(KUIXU_OX, 2, KUIXU_OZ);

  const kuixuSign = createSignboard({
    title: '奎虚书藏', subtitle: '原山东省立图书馆藏书楼', width: 4.6, height: 1.35,
    bgColor: '#e8e3d6', borderColor: '#7b7468', textColor: '#262420', seal: '',
  });
  kuixuSign.position.set(19.74, 9.65, 0.0);
  kuixuSign.rotation.y = Math.PI / 2;
  kGrp.add(kuixuSign);

  const libSign = createSignboard({
    title: '山东战区受降旧址', subtitle: '第十一战区副司令长官司令部大礼堂', width: 3.8, height: 1.15,
    bgColor: '#23272c', borderColor: '#cfc8b8', textColor: '#f5efe0', seal: '',
  });
  libSign.position.set(22.10, 4.52, 0.0);
  libSign.rotation.y = Math.PI / 2;
  kGrp.add(libSign);

  return kGrp;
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
  if (!has('kuixu', '奎虚书藏')) scene.add(buildKuixu(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildEastExpansion(solidMat, glowMat, collider, snowMeshes, replacedIds));
  const updateBirds = buildBirds(scene);
  return {
    update(t, nightFactor) {
      glowMat.emissiveIntensity = 0.25 + nightFactor * 1.55;
      updateBirds(t);
    },
  };
}
