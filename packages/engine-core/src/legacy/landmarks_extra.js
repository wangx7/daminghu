// Phase 2 大明湖全景点建筑扩展库（2.0 升级：全建筑 3D 立体碰撞 + 屋顶冬季积雪层 + 高清中文牌匾/名联）
import * as THREE from 'three';
import { Vox, charMaterial, hash } from './voxel/vox.js';
import { bird } from './voxel/cast.js';
import { buildSnowCap, createSignboard } from './collider.js';
import { buildRoofTiles } from './roof_tiles.js';
import { FineVox, DecorBuilder, registerBox } from './fine_vox.js';

const C = {
  BRICK: 0x6e737b,
  BRICK_D: 0x545961,
  STONE: 0xd8d2c5,
  STONE_D: 0xb5aea0,
  MARBLE: 0xedeae2,
  RED: 0xa82a24,
  RED_D: 0x7e1d19,
  WOOD: 0x6e472b,
  ROOF: 0x56606b,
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
function addCourtyard(v, g, x0, z0, x1, z1, gateSide = 'south', southPassageX = null) {
  // 院内青石方砖地面
  v.box(x0, 0, z0, x1, 0, z1, (x, y, z) => ((x + z) & 1) ? C.STONE : C.STONE_D);
  const cx = Math.round((x0 + x1) / 2);
  const cz = Math.round((z0 + z1) / 2);

  // 四周粉墙黛瓦院墙（y = 1..4，顶覆黛青瓦 y = 5）
  for (let x = x0; x <= x1; x++) {
    const openN = gateSide === 'north' && Math.abs(x - cx) <= 2;
    const openS = (gateSide === 'south' && Math.abs(x - cx) <= 2) ||
      (southPassageX !== null && Math.abs(x - southPassageX) <= 2);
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
  // 柔和青灰条石镶土高台（去除规律黑斑）
  const PLATFORM_A = 0x8d8b84;
  const PLATFORM_B = 0x828079;
  v.box(-9, 0, -14, 9, 7, 14, (x, y, z) => (Math.floor((x + z) / 2) + y) & 1 ? PLATFORM_A : PLATFORM_B);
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
  v.box(-3, 20, -2, 3, 20, -2, C.ROOF_GREEN);
  v.set(-3, 21, -2, C.ROOF_GREEN_D).set(3, 21, -2, C.ROOF_GREEN_D);
  g.set(-8, 14, 7, C.LANTERN).set(8, 14, 7, C.LANTERN);

  // 高台南侧左右钟楼与鼓楼双小亭（绿瓦剪边青瓦顶）
  for (const sx of [-7, 7]) {
    for (const [px, pz] of [[sx - 1, 9], [sx + 1, 9], [sx - 1, 13], [sx + 1, 13]]) {
      v.box(px, 8, pz, px, 12, pz, C.RED);
    }
    v.box(sx - 2, 13, 8, sx + 2, 13, 14, C.ROOF_GREEN);
    v.box(sx - 1, 14, 9, sx + 1, 14, 13, C.ROOF_GREEN_D);
    v.set(sx, 15, 11, C.ROOF_GREEN);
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
  addCourtyard(v, g, -26, -13, 25, 7, 'south', -19);
  // 铁公祠正殿（实景青灰筒瓦歇山起脊 + 灰脊，无亮黄脊）
  const TILE_GRAY = 0x4f5760;
  const RIDGE_GRAY = 0x9aa2ab;
  v.box(-10, 0, -10, 10, 1, 3, C.STONE);
  v.box(-8, 2, -8, 8, 7, 1, (x, y, z) => (Math.abs(x) === 8 || Math.abs(z) === 1 || z === -8) ? C.RED : C.WALL_W);
  for (let s = 0; s < 5; s++) v.box(-10 + s, 8 + s, -10 + s, 10 - s, 8 + s, 3 - s, TILE_GRAY);
  v.box(-5, 13, -3, 5, 13, -3, RIDGE_GRAY);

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

  // 据《历下区志》，湖山一览楼在祠西，佛公祠在祠东。西楼前檐退出圆洞门通道。
  // 西院独立楼座，沿北侧屋脊布置，避开院中古侧柏与西皂角。
  const westX = -35, westZ = -16;
  v.box(westX - 6, 0, westZ - 6, westX + 6, 1, westZ + 5, C.STONE);
  for (const y of [2, 8]) {
    v.box(westX - 5, y, westZ - 5, westX + 5, y + 3, westZ + 3, C.WALL_W);
    v.box(westX - 5, y + 4, westZ - 5, westX + 5, y + 4, westZ + 3, C.RED_D);
    for (let x = westX - 5; x <= westX + 5; x += 2) {
      v.box(x, y, westZ + 4, x, y + 4, westZ + 4, C.RED);
      if (x < westX + 5) v.box(x + 1, y + 1, westZ + 3, x + 1, y + 3, westZ + 3, C.WOOD);
    }
  }
  v.box(westX - 6, 7, westZ - 6, westX + 6, 7, westZ + 5, TILE_GRAY);
  for (let i = 0; i < 4; i++) {
    v.box(westX - 6 + i, 13 + i, westZ - 6 + i, westX + 6 - i, 13 + i, westZ + 5 - i, TILE_GRAY);
  }
  v.box(westX - 3, 17, westZ - 1, westX + 3, 17, westZ, RIDGE_GRAY);
  g.set(westX - 5, 6, westZ + 5, C.LANTERN).set(westX + 5, 6, westZ + 5, C.LANTERN);

  // 佛公祠（明湖斋）三开间，中央留门，正面接东廊。
  v.box(12, 0, -11, 24, 1, 1, C.STONE);
  v.box(13, 2, -10, 23, 6, -10, C.WALL_W);
  for (const x of [13, 23]) v.box(x, 2, -10, x, 6, -1, C.WALL_W);
  for (const x of [13, 16, 20, 23]) v.box(x, 2, 0, x, 6, 0, C.RED);
  for (const x of [14, 21]) {
    v.box(x, 2, -1, x + 1, 6, -1, C.WALL_W);
    v.box(x, 3, -1, x + 1, 5, -1, C.WOOD);
  }
  v.box(13, 6, 0, 23, 6, 0, C.RED_D);
  v.box(17, 0, 2, 19, 0, 2, C.STONE);
  for (let i = 0; i < 4; i++) v.box(12 + i, 7 + i, -11 + i, 24 - i, 7 + i, 1 - i, TILE_GRAY);
  v.box(15, 11, -5, 21, 11, -5, RIDGE_GRAY);

  // 院内松竹梅意象与东侧曲廊
  for (const [bx, bz] of [[-25, -8], [-25, -7], [11, -10], [11, -9]]) v.box(bx, 1, bz, bx, 6, bz, C.BAMBOO);
  for (let z = 2; z <= 11; z++) {
    v.box(10, 0, z, 12, 0, z, C.STONE);
    if (z % 3 === 0) v.box(10, 1, z, 10, 5, z, C.RED).box(12, 1, z, 12, 5, z, C.RED);
    v.box(9, 6, z, 13, 6, z, C.ROOF);
  }

  // 临水「小沧浪亭」（灰瓦卷棚圆脊顶 + 临池美人靠 + 漏窗曲廊）
  // 亭西移后，保留南门到临水游廊的接引石台。
  v.box(0, 0, 8, 2, 1, 11, C.STONE);
  const pavilionX = -7;
  v.box(pavilionX - 6, 0, 8, pavilionX + 6, 1, 18, C.MARBLE);
  for (const [px, pz] of [[-5, 9], [5, 9], [-5, 17], [5, 17], [0, 9], [0, 17]]) v.box(pavilionX + px, 2, pz, pavilionX + px, 6, pz, C.RED);
  for (let x = -5; x <= 5; x++) if (Math.abs(x) >= 2) v.set(pavilionX + x, 2, 17, C.WOOD);
  // 卷棚硬山/歇山圆润双脊（青灰筒瓦，还原小沧浪标志性卷棚顶）
  v.box(pavilionX - 7, 7, 7, pavilionX + 7, 7, 19, TILE_GRAY);
  v.box(pavilionX - 6, 8, 9, pavilionX + 6, 8, 17, TILE_GRAY);
  v.box(pavilionX - 5, 9, 11, pavilionX + 5, 9, 15, TILE_GRAY);

  // 东西两侧临水赏荷曲廊（西连西廊洞门，东连得月亭）
  for (const [x0, x1] of [[-18, pavilionX - 7], [pavilionX + 7, 16]]) {
    v.box(x0, 0, 12, x1, 1, 15, C.STONE);
    for (let x = x0; x <= x1; x++) {
      v.set(x, 2, 15, C.MARBLE);
      if ((x - x0) % 4 === 0) {
        if (x !== 0) v.box(x, 2, 12, x, 5, 12, C.RED);
        v.box(x, 2, 15, x, 5, 15, C.RED);
      }
    }
    v.box(x0 - 1, 6, 11, x1 + 1, 6, 16, TILE_GRAY);
    v.box(x0, 7, 13, x1, 7, 14, TILE_GRAY);
  }

  // 小沧浪东邻「得月亭」（1929 年建：八角重檐青灰瓦攒尖顶红柱亭，高台石栏，局部中心 (21, 15)）
  {
    const dx0 = 21, dz0 = 15;
    const inOct = (px, pz, R) => Math.max(Math.abs(px), Math.abs(pz)) <= R && (Math.abs(px) + Math.abs(pz)) <= Math.round(R * 1.414);
    for (let px = -5; px <= 5; px++) for (let pz = -5; pz <= 5; pz++) {
      if (inOct(px, pz, 5)) v.box(dx0 + px, 0, dz0 + pz, dx0 + px, 1, dz0 + pz, C.MARBLE);
    }
    for (const [px, pz] of [[4, 1], [1, 4], [-1, 4], [-4, 1], [-4, -1], [-1, -4], [1, -4], [4, -1]]) {
      v.box(dx0 + px, 2, dz0 + pz, dx0 + px, 6, dz0 + pz, C.RED);
    }
    // 下层八角青灰筒瓦飞檐（取消违和绿檐，与 04_得月亭_八角重檐高台.jpg 一致）
    for (let s = 0; s < 2; s++) {
      const R = 6 - s;
      for (let px = -R; px <= R; px++) for (let pz = -R; pz <= R; pz++) {
        if (inOct(px, pz, R)) v.set(dx0 + px, 7 + s, dz0 + pz, TILE_GRAY);
      }
    }
    // 上层重檐攒尖顶（青灰筒瓦 + 灰白檐口）
    for (let s = 0; s < 4; s++) {
      const R = 4 - s;
      for (let px = -R; px <= R; px++) for (let pz = -R; pz <= R; pz++) {
        if (inOct(px, pz, R)) v.set(dx0 + px, 9 + s, dz0 + pz, s === 0 ? C.RED : TILE_GRAY);
      }
    }
    v.box(dx0, 13, dz0, dx0, 14, dz0, RIDGE_GRAY);
    g.set(dx0 - 4, 6, dz0 + 4, C.LANTERN).set(dx0 + 4, 6, dz0 + 4, C.LANTERN);
  }

  g.set(pavilionX - 6, 6, 18, C.LANTERN).set(pavilionX + 6, 6, 18, C.LANTERN);

  const grp = finalizeBuilding(v, g, solidMat, glowMat, -529, 2, -291, collider, snowMeshes, 6);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 6 && (color === C.ROOF || color === TILE_GRAY || color === C.ROOF_GREEN),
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
  signYilan.position.set(westX + 0.5, 12.1, westZ + 5.18);
  const signFogong = createSignboard({ title: '佛公祠', subtitle: '明湖斋', width: 3.6, height: 1.4 });
  signFogong.position.set(18.5, 6.1, 1.18);

  const sign2 = createSignboard({ title: '小沧浪亭', subtitle: '沧浪荷韵', width: 4.0, height: 1.45 });
  sign2.position.set(pavilionX + 0.5, 6.05, 18.18);
  // 小沧浪本亭柱联（垂柳荷池与佛山倒影意境，避免与西廊洞门名联重复）
  const xclU = createSignboard({ title: '环城喜溢千家雨', width: 0.88, height: 4.0, vertical: true });
  xclU.position.set(pavilionX + 5.5, 4.1, 18.16);
  const xclL = createSignboard({ title: '落日明生万井烟', width: 0.88, height: 4.0, vertical: true });
  xclL.position.set(pavilionX - 4.5, 4.1, 18.16);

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

  grp.add(sign, signYilan, signFogong, sign2, xclU, xclL, moonGateU, moonGateL, deyueSign);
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

// 4A. 南丰祠 (317, -316，曾巩祠：院落含北祠堂三楹、东侧五楹书画馆、西厢房，青瓦粉墙灰脊，院门朝西+南通戏楼)
export function buildNanfengciMain(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  const TILE_GRAY = 0x4f5760;
  const RIDGE_GRAY = 0x9aa2ab;
  const PAINT_GREEN = 0x1d8a5e;
  const PAINT_BLUE = 0x1e5c9e;
  addCourtyard(v, g, -19, -16, 19, 15, 'south');
  // 院门坐东朝西（西墙 x=-19, z=-2..2 开院门，保留南门直通南丰戏楼广场）
  for (let z = -2; z <= 2; z++) {
    for (let y = 1; y <= 4; y++) v.del(-19, y, z);
  }
  v.box(-19, 1, -3, -19, 5, -3, C.RED).box(-19, 1, 3, -19, 5, 3, C.RED);
  v.box(-20, 5, -3, -18, 5, 3, TILE_GRAY);
  v.box(-19, 6, -3, -19, 6, 3, RIDGE_GRAY);
  // 去掉南门顶亮黄帽改青灰瓦脊
  v.box(-4, 5, 15, 4, 5, 15, TILE_GRAY);
  v.box(-3, 6, 15, 3, 6, 15, RIDGE_GRAY);

  // 北侧南丰祠堂（三楹，南出厦、青瓦灰脊、檐下青绿彩画）
  v.box(-12, 0, -11, 12, 1, 2, C.STONE);
  for (let x = -10; x <= 10; x++) {
    for (let z = -9; z <= 0; z++) {
      const onWall = Math.abs(x) === 10 || z === -9 || z === 0;
      if (!onWall) continue;
      if (z === 0 && Math.abs(x) <= 2) {
        v.set(x, 7, z, (x & 1) ? PAINT_GREEN : PAINT_BLUE);
        continue;
      }
      for (let y = 2; y <= 7; y++) {
        if (y === 7 && z === 0) v.set(x, y, z, (x & 1) ? PAINT_GREEN : PAINT_BLUE);
        else v.set(x, y, z, (Math.abs(x) === 10 || (z === 0 && Math.abs(x) % 3 === 1)) ? C.RED : C.WALL_W);
      }
    }
  }
  // 殿内北宋文豪曾巩铜坐像
  v.box(-1, 2, -6, 1, 2, -5, C.MARBLE);
  v.box(0, 3, -6, 0, 5, -6, C.BRONZE).set(0, 6, -6, C.GOLD);
  for (let s = 0; s < 4; s++) v.box(-12 + s, 8 + s, -11 + s, 12 - s, 8 + s, 2 - s, TILE_GRAY);
  v.box(-7, 12, -5, 7, 12, -5, RIDGE_GRAY);
  // 东西厢房（东厢为五楹「孙墨佛·孙天牧父子书画馆」）
  for (const sx of [-1, 1]) {
    const x0 = sx < 0 ? -17 : 12, x1 = sx < 0 ? -12 : 17;
    v.box(x0, 0, -5, x1, 1, 10, C.STONE);
    v.box(x0 + 1, 2, -4, x1 - 1, 5, 9, (x, y, z) => (y === 5 ? PAINT_GREEN : ((z % 3 === 0) ? C.RED : C.WALL_W)));
    for (let s = 0; s < 3; s++) v.box(x0 + s, 6 + s, -5 + s, x1 - s, 6 + s, 10 - s, TILE_GRAY);
    v.box(sx < 0 ? -15 : 14, 9, -2, sx < 0 ? -14 : 15, 9, 7, RIDGE_GRAY);
  }
  g.set(-10, 7, 1, C.LANTERN).set(10, 7, 1, C.LANTERN);

  const grp = finalizeBuilding(v, g, solidMat, glowMat, 317, 2, -316, collider, snowMeshes, 6);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 6 && color === TILE_GRAY,
    (x, z) => !((x <= -11.5 || x >= 12) && z >= -5 && z <= 11),
  ));
  const sign1 = createSignboard({ title: '南丰祠', width: 4.5, height: 1.75 });
  sign1.position.set(0.5, 6.9, 1.18);
  const gateSign = createSignboard({ title: '南丰祠', width: 3.8, height: 1.15 });
  gateSign.position.set(0.5, 5.35, 16.18);
  const westGateSign = createSignboard({ title: '南丰祠', width: 3.6, height: 1.15 });
  westGateSign.position.set(-20.18, 5.35, 0.5);
  westGateSign.rotation.y = -Math.PI / 2;
  grp.add(sign1, gateSign, westGateSign);
  return grp;
}

// 4B. 藕神祠（李清照纪念祠，(373, -340)：实景为白墙小青瓦独立小院、院门朝北向汇波楼路南、墙开圆/方/扇透窗、祠堂青砖青瓦灰脊 + 内外楹联 + 藕神彩塑坐像）
export function buildOushenci(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  const TILE_GRAY = 0x4f5760;
  const RIDGE_GRAY = 0x9aa2ab;
  const COURT_STONE_A = 0xb4b0a4;
  const COURT_STONE_B = 0xa9a598;
  const PAINT_GREEN = 0x1d8a5e;

  // 柔和卵石/青石铺地（去黑白棋盘格）
  v.box(-7, 0, -7, 7, 0, 7, (x, y, z) => (Math.floor(x / 2) + Math.floor(z / 2)) & 1 ? COURT_STONE_A : COURT_STONE_B);
  // 洁白院墙覆小青瓦（院门朝北 z=-7，面向汇波楼下主路）
  for (let x = -7; x <= 7; x++) {
    for (const z of [-7, 7]) {
      if (z === -7 && Math.abs(x) <= 2) continue; // 北向院门洞
      v.box(x, 1, z, x, 3, z, (bx, by) => by === 1 ? C.STONE_D : C.WALL_W);
      v.set(x, 4, z, TILE_GRAY);
    }
  }
  for (let z = -7; z <= 7; z++) {
    for (const x of [-7, 7]) {
      v.box(x, 1, z, x, 3, z, (bx, by) => by === 1 ? C.STONE_D : C.WALL_W);
      v.set(x, 4, z, TILE_GRAY);
    }
  }
  // 院墙圆形/方形透窗（实景特色）
  for (const lz of [-3, 2]) { v.del(-7, 2, lz); v.del(7, 2, lz); }
  for (const lx of [-4, 4]) { v.del(lx, 2, 7); }
  // 北向院门门楼（小青瓦灰脊）
  v.box(-3, 1, -7, -3, 5, -7, C.RED).box(3, 1, -7, 3, 5, -7, C.RED);
  v.box(-4, 5, -8, 4, 5, -6, TILE_GRAY);
  v.box(-3, 6, -7, 3, 6, -7, RIDGE_GRAY);

  // 祠堂（坐南朝北，面向北向院门，前出厦、花槅扇、青砖青瓦灰脊）
  v.box(-5, 0, -1, 5, 1, 5, C.STONE);
  for (let x = -4; x <= 4; x++) {
    for (let z = 0; z <= 4; z++) {
      const onWall = Math.abs(x) === 4 || z === 0 || z === 4;
      if (!onWall) continue;
      if (z === 0 && Math.abs(x) <= 1) {
        v.set(x, 6, z, PAINT_GREEN);
        continue;
      }
      for (let y = 2; y <= 6; y++) {
        v.set(x, y, z, y === 6 ? PAINT_GREEN : ((Math.abs(x) === 4 || z === 0) ? C.RED_D : C.WALL_W));
      }
    }
  }
  // 前出厦红柱（朝北 z=-1）
  for (const px of [-4, -2, 2, 4]) v.box(px, 2, -1, px, 6, -1, C.RED);
  // 祠内宋代仕女藕神彩塑坐像（红披风 + 金冠 + 莲座）
  v.box(-1, 2, 2, 1, 2, 3, C.MARBLE);
  v.box(0, 3, 2, 0, 4, 2, 0xb8303b).set(0, 5, 2, C.GOLD);
  // 青灰小青瓦硬山顶 + 灰脊（去绿瓦金脊）
  for (let s = 0; s < 3; s++) v.box(-5 + s, 7 + s, -2 + s, 5 - s, 7 + s, 5 - s, TILE_GRAY);
  v.box(-3, 10, 2, 3, 10, 2, RIDGE_GRAY);
  g.set(-4, 6, -2, C.LANTERN).set(4, 6, -2, C.LANTERN);

  const grp = finalizeBuilding(v, g, solidMat, glowMat, 373, 2, -340, collider, snowMeshes, 6);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 5 && color === TILE_GRAY,
    () => true,
  ));
  const gateSign = createSignboard({ title: '藕神祠', width: 3.4, height: 1.15 });
  gateSign.position.set(0.5, 5.2, -8.18);
  gateSign.rotation.y = Math.PI;
  const sign2 = createSignboard({ title: '藕神祠', subtitle: '李清照纪念祠', width: 3.8, height: 1.45 });
  sign2.position.set(0.5, 6.0, -1.18);
  sign2.rotation.y = Math.PI;
  const oushenU = createSignboard({ title: '一盏寒泉荐秋菊', width: 0.78, height: 3.8, vertical: true });
  oushenU.position.set(-1.8, 4.0, -1.16);
  oushenU.rotation.y = Math.PI;
  const oushenL = createSignboard({ title: '三更画船穿藕花', width: 0.78, height: 3.8, vertical: true });
  oushenL.position.set(2.8, 4.0, -1.16);
  oushenL.rotation.y = Math.PI;
  grp.add(gateSign, sign2, oushenU, oushenL);
  return grp;
}

// 5. 汇波楼（7m 青石城台 + 北水门券洞与闸板 + 面阔七间上下回廊 13.6m 重檐绿琉璃瓦城楼 + 南「汇波楼」/西「汇波晚照」/南北「北水门」匾）
export function buildHuibolou(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  const STONE_WALL_A = 0x8f8d86;
  const STONE_WALL_B = 0x828079;
  const PAINT_GREEN = 0x1d8a5e;
  const PAINT_BLUE = 0x1e5c9e;
  const GREEN_RIDGE = 0x2a7a4f;

  // 青石城台柔和错缝条石（去深黑斑点）
  v.box(-15, 0, -8, 15, 8, 8, (x, y, z) => (Math.floor((x + z) / 2) + y) & 1 ? STONE_WALL_A : STONE_WALL_B);
  // 中央半圆石砌券洞水门（南北通水）
  for (let x = -3; x <= 3; x++) {
    const ax = Math.abs(x);
    const archTop = ax === 3 ? 3 : (ax === 2 ? 5 : 6);
    for (let y = 0; y <= archTop; y++) {
      for (let z = -8; z <= 8; z++) v.del(x, y, z);
    }
    v.set(x, archTop + 1, 8, C.STONE).set(x, archTop + 1, -8, C.STONE);
  }
  for (const sx of [-4, 4]) v.box(sx, -2, -9, sx, 4, 9, C.STONE_D);
  // 门内水利闸板与启闭横梁
  for (let x = -3; x <= 3; x += 2) v.set(x, 3, 0, C.BRONZE).set(x, 4, 0, C.WOOD);
  v.box(-3, 5, 0, 3, 5, 0, C.BRONZE);
  // 01/02 冬季航拍：女墙紧邻城楼，西侧登台。按约 60 米总跨度估算，
  // 两翼各 10 米，与主体共用旋转坐标系，城台之外留出绿地步道。
  for (const side of [-1, 1]) {
    v.box(side * 16, 0, -6, side * 25, 8, 6,
      (x, y, z) => ((Math.floor((x + z) / 2) + y) & 1) ? STONE_WALL_A : STONE_WALL_B);
    for (const z of [-6, 6]) v.box(side * 16, 9, z, side * 25, 9, z, C.STONE);
  }
  for (let i = 0; i < 9; i++) v.box(-26 - i, 0, -2, -26 - i, 8 - i, 2, C.STONE);
  for (const z of [-8, 8]) v.box(-15, 9, z, 15, 9, z, C.STONE);
  v.box(25, 9, -6, 25, 9, 6, C.STONE);
  v.box(-25, 9, -6, -25, 9, -3, C.STONE).box(-25, 9, 3, -25, 9, 6, C.STONE);

  // 汇波楼一层（面阔七间：红柱外廊 + 粉白墙裙 + 朱红隔扇门窗 + 檐下青绿彩画）
  v.box(-10, 9, -4, 10, 13, 4, (x, y, z) => {
    if (Math.abs(x) === 10 || Math.abs(z) === 4) {
      if (y === 13) return (x & 1) ? PAINT_GREEN : PAINT_BLUE;
      if (Math.abs(z) === 4 && Math.abs(x) <= 6 && y >= 10 && y <= 12) return C.RED;
      return C.WALL_W;
    }
    return C.RED;
  });
  for (let x = -12; x <= 12; x += 3) {
    v.box(x, 9, -6, x, 13, -6, C.RED).box(x, 9, 6, x, 13, 6, C.RED);
  }
  for (let z = -6; z <= 6; z += 3) {
    v.box(-12, 9, z, -12, 13, z, C.RED).box(12, 9, z, 12, 13, z, C.RED);
  }
  // 下层绿琉璃瓦回廊大檐
  v.box(-13, 14, -7, 13, 14, 7, C.ROOF_GREEN);
  v.box(-12, 15, -6, 12, 15, 6, C.ROOF_GREEN_D);

  // 二层（白墙裙 + 朱红回廊栏杆 + 满列朱红回廊柱 + 青绿彩画 + 绿琉璃瓦重檐歇山顶）
  v.box(-8, 16, -4, 8, 19, 4, (x, y, z) => (y === 19 ? ((x & 1) ? PAINT_BLUE : PAINT_GREEN) : C.RED_D));
  for (let x = -10; x <= 10; x++) {
    v.set(x, 16, -5, (x & 1) ? C.RED : C.WALL_W).set(x, 16, 5, (x & 1) ? C.RED : C.WALL_W);
  }
  for (let z = -5; z <= 5; z++) {
    v.set(-10, 16, z, (z & 1) ? C.RED : C.WALL_W).set(10, 16, z, (z & 1) ? C.RED : C.WALL_W);
  }
  for (let x = -10; x <= 10; x += 3) {
    v.box(x, 16, -5, x, 19, -5, C.RED).box(x, 16, 5, x, 19, 5, C.RED);
  }
  for (let z = -5; z <= 5; z += 3) {
    v.box(-10, 16, z, -10, 19, z, C.RED).box(10, 16, z, 10, 19, z, C.RED);
  }
  // 上层绿琉璃瓦重檐歇山顶 + 绿琉璃正脊与吻兽（去亮金脊）
  for (let s = 0; s < 3; s++) v.box(-11 + s, 20 + s, -6 + s, 11 - s, 20 + s, 6 - s, s % 2 ? C.ROOF_GREEN_D : C.ROOF_GREEN);
  v.box(-6, 23, 0, 6, 23, 0, GREEN_RIDGE);
  v.set(-6, 24, 0, GREEN_RIDGE).set(6, 24, 0, GREEN_RIDGE);
  g.set(-12, 13, 6, C.LANTERN).set(12, 13, 6, C.LANTERN);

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
    (color, y) => y >= 14 && (color === C.ROOF_GREEN || color === C.ROOF_GREEN_D),
    (x, z, y) => y >= 20
      ? Math.abs(z - 0.5) + 4 >= Math.abs(x - 0.5)
      : Math.abs(z - 0.5) * 12 >= Math.abs(x - 0.5) * 7,
  ));

  // 南面二层檐下悬黎雄才题「汇波楼」匾，西面二层檐下悬刘海粟题「汇波晚照」匾，南北券门顶均刻「北水门」石匾
  const signSouth = createSignboard({ title: '汇波楼', width: 5.0, height: 1.75, bgColor: '#1b1a18', tilt: 0.06 });
  signSouth.position.set(0.5, 18.7, 6.18);
  const signWest = createSignboard({ title: '汇波晚照', width: 4.6, height: 1.65, bgColor: '#1b1a18', tilt: 0.06 });
  signWest.position.set(-10.28, 18.7, 0.5);
  signWest.rotation.y = -Math.PI / 2;
  const waterGateSignS = createSignboard({ title: '北水门', width: 4.2, height: 1.45, bgColor: '#4a4e54', textColor: '#e9e4d8', seal: '' });
  waterGateSignS.position.set(0.5, 7.6, 9.18);
  const waterGateSignN = createSignboard({ title: '北水门', width: 4.2, height: 1.45, bgColor: '#4a4e54', textColor: '#e9e4d8', seal: '' });
  waterGateSignN.position.set(0.5, 7.6, -8.18);
  waterGateSignN.rotation.y = Math.PI;
  grp.add(signSouth, signWest, waterGateSignS, waterGateSignN);
  return grp;
}

// 6A. 明昌钟亭与晏公台（(355, -331)：晏公台青石高台+南/西可步行登台石阶 + 四角重檐八柱（外四内四）+ 灰瓦绿剪边宝顶 + 檐下青绿彩画 + 龙钮八卦金代明昌大铁钟）
export function buildMingchangPavilion(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  const TILE_GRAY = 0x4f5760;
  const RIDGE_GRAY = 0x9aa2ab;
  const PAINT_BLUE = 0x1e5c9e;
  const PAINT_GREEN = 0x1d8a5e;

  // 晏公台台基（y=0..2，高 3m 阶梯式青石台基，南侧 z=8..10 与西侧 x=-10..-8 设可步行石阶，彻底可登台观钟！）
  v.box(-7, 0, -7, 7, 2, 7, (x, y, z) => (y === 2 ? C.STONE : C.STONE_D));
  // 南侧登台石阶（3 级缓阶，每级跨 1m、高 1m，玩家可顺畅步行登台）
  v.box(-3, 0, 8, 3, 1, 8, C.STONE);
  v.box(-3, 0, 9, 3, 0, 9, C.STONE);
  // 西侧登台石阶
  v.box(-8, 0, -3, -8, 1, 3, C.STONE);
  v.box(-9, 0, -3, -9, 0, 3, C.STONE);
  // 台顶四角石栏望柱（留出四面正中通道）
  for (const [rx, rz] of [[-7, -7], [7, -7], [-7, 7], [7, 7], [-5, 7], [5, 7], [-7, -5], [-7, 5]]) {
    v.set(rx, 3, rz, C.MARBLE);
  }

  // 四面八柱（外四角 [-6,±6] + 内四柱 [-3,±3] 实景八柱布局，四面正中畅通无阻）
  for (const [px, pz] of [[-6, -6], [6, -6], [-6, 6], [6, 6], [-3, -3], [3, -3], [-3, 3], [3, 3]]) {
    v.set(px, 3, pz, C.MARBLE);
    v.box(px, 4, pz, px, 8, pz, C.RED);
  }
  // 亭内挂钟横梁（挑高至 y=8 不挡视线）
  v.box(-3, 8, 0, 3, 8, 0, C.WOOD);

  // 檐下浓烈青绿/宝蓝苏式彩画额枋
  for (let x = -6; x <= 6; x++) {
    const col = (x & 1) ? PAINT_GREEN : PAINT_BLUE;
    v.set(x, 8, -6, col).set(x, 8, 6, col);
  }
  for (let z = -6; z <= 6; z++) {
    const col = (z & 1) ? PAINT_BLUE : PAINT_GREEN;
    v.set(-6, 8, z, col).set(6, 8, z, col);
  }

  // 下层重檐裙顶（绿琉璃剪边 + 青灰瓦）
  v.box(-8, 9, -8, 8, 9, 8, C.ROOF_GREEN);
  v.box(-7, 10, -7, 7, 10, 7, TILE_GRAY);
  // 上层四角重檐攒尖顶（绿琉璃剪边 + 青灰瓦 + 灰脊宝顶，去亮金大十字）
  v.box(-5, 11, -5, 5, 11, 5, (x, y, z) => (Math.abs(x) === 5 || Math.abs(z) === 5) ? PAINT_GREEN : C.RED_D);
  v.box(-6, 12, -6, 6, 12, 6, C.ROOF_GREEN);
  v.box(-5, 13, -5, 5, 13, 5, TILE_GRAY);
  v.box(-3, 14, -3, 3, 14, 3, TILE_GRAY);
  v.box(-1, 15, -1, 1, 15, 1, RIDGE_GRAY);
  v.set(0, 16, 0, C.GOLD); // 宝顶
  g.set(-6, 8, 7, C.LANTERN).set(6, 8, 7, C.LANTERN);

  const grp = finalizeBuilding(v, g, solidMat, glowMat, 355, 2, -331, collider, snowMeshes, 9);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 9 && (color === C.ROOF_GREEN || color === TILE_GRAY),
    (x, z) => Math.abs(z - 0.5) >= Math.abs(x - 0.5),
  ));

  // 真实比例金代明昌大铁钟（高 2.4m、口径 1.8m：青铜铸铁色 + 蒲牢双龙钟钮 + 金色八卦纹腰带 + 覆莲侈口裙边）
  const bellMat = new THREE.MeshStandardMaterial({ color: 0x566353, roughness: 0.48, metalness: 0.46 });
  const rimGoldMat = new THREE.MeshStandardMaterial({ color: 0xc8a44d, roughness: 0.42, metalness: 0.55 });
  const bellUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.78, 1.45, 16), bellMat);
  bellUpper.position.set(0.5, 6.25, 0.5);
  const bellSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.94, 0.78, 16, 1, true), bellMat);
  bellSkirt.position.set(0.5, 5.15, 0.5);
  const bellBaguaBand1 = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.055, 8, 8), rimGoldMat);
  bellBaguaBand1.rotation.x = Math.PI / 2;
  bellBaguaBand1.position.set(0.5, 5.95, 0.5);
  const bellBaguaBand2 = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.055, 8, 8), rimGoldMat);
  bellBaguaBand2.rotation.x = Math.PI / 2;
  bellBaguaBand2.position.set(0.5, 5.25, 0.5);
  const bellCrown = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.09, 8, 12), rimGoldMat);
  bellCrown.position.set(0.5, 7.15, 0.5);
  grp.add(bellUpper, bellSkirt, bellBaguaBand1, bellBaguaBand2, bellCrown);
  collider.addBoxVolume(355 - 0.5, 5.5, -331 - 0.5, 355 + 1.5, 9.2, -331 + 1.5);

  // 魏启后题「明昌钟亭」红底金匾（挂于上层檐下正南，外露于 z=5 体素前缘）
  const sign = createSignboard({ title: '明昌钟亭', subtitle: '金代明昌铁钟', width: 4.6, height: 1.65, bgColor: '#7a1f1b', textColor: '#f5d26b' });
  sign.position.set(0.5, 11.4, 6.22);
  grp.add(sign);
  return grp;
}

// 6B. 南岸 (165, 212) 明代钟楼寺钟楼台基遗址（G 区 P0 核心纠偏：非古碑，实为 6.38m 高上窄下宽「金字塔」收分包砖夯土方台，底 17×17.56m/顶 15×15.5m，顶面 32 柱础 + 南侧明代「济南新迁钟楼记」碑 + 北侧 2019 复原登台台阶与门楼！）
export function buildMingchangStele(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  const BRICK_A = 0x6e7175;
  const BRICK_B = 0x62656a;
  const BRICK_C = 0x77797e;
  const PAVE_TOP = 0x5c6066;
  const TILE_GRAY = 0x4f5760;

  // 1) 上窄下宽「金字塔」和缓收分青灰老砖高台（墙体 5.88m / 总高 6.38m：y=0..5）
  // 底部 y=0..2: x∈[-8..8], z∈[-9..8] (17×18m)；上部 y=3..5: 收分至 x∈[-7..7], z∈[-8..7] (15×16m)
  v.box(-8, 0, -9, 8, 2, 8, (x, y, z) => {
    const h = (x * 7 + y * 13 + z * 5) & 3;
    return h === 0 ? BRICK_B : (h === 1 ? BRICK_C : BRICK_A);
  });
  v.box(-7, 3, -8, 7, 5, 7, (x, y, z) => {
    if (y === 5 && Math.abs(x) <= 6 && z >= -7 && z <= 6) return PAVE_TOP;
    const h = (x * 5 + y * 11 + z * 7) & 3;
    return h === 0 ? BRICK_B : (h === 1 ? BRICK_C : BRICK_A);
  });

  // 2) 顶面女儿墙（y=6，北侧西偏留登台门楼口 x∈[-6..-4], z=-8）与白石压顶
  for (let x = -7; x <= 7; x++) {
    v.set(x, 6, 7, C.STONE);
    if (x < -6 || x > -4) v.set(x, 6, -8, C.STONE);
  }
  for (let z = -8; z <= 7; z++) {
    v.set(-7, 6, z, C.STONE).set(7, 6, z, C.STONE);
  }
  // 顶面原钟楼白石柱网地坪框 + 32 个柱础（外圈 20 个 + 内圈 12 个，还原航拍实景！）
  for (const px of [-5, -3, -1, 1, 3, 5]) {
    v.set(px, 5, -6, C.MARBLE).set(px, 5, 5, C.MARBLE);
  }
  for (const pz of [-4, -2, 1, 3]) {
    v.set(-5, 5, pz, C.MARBLE).set(5, 5, pz, C.MARBLE);
  }
  for (const px of [-3, -1, 1, 3]) {
    v.set(px, 5, -3, C.MARBLE).set(px, 5, 2, C.MARBLE);
  }
  for (const pz of [-1, 1]) {
    v.set(-3, 5, pz, C.MARBLE).set(3, 5, pz, C.MARBLE);
  }

  // 3) 台顶南侧中央明代「济南新迁钟楼记」古石碑（z=3..4，坐北朝南）
  v.box(-1, 6, 3, 1, 6, 4, C.STONE_D);
  v.box(0, 7, 3, 0, 9, 3, 0x454950);

  // 4) 北侧 2019 复原登台石阶（东往西上：x=2..-5, z=-10..-9）与台口青砖小门楼
  for (let i = 0; i < 6; i++) {
    const sx = 2 - i;
    v.box(sx, 0, -10, sx, i, -9, C.STONE);
    v.set(sx, i + 1, -11, C.BRICK); // 外侧矮砖栏墙
  }
  // 阶顶西端转折平台与登台小门楼（x=-6..-4, z=-10..-8）
  v.box(-6, 0, -10, -4, 5, -9, C.BRICK);
  v.box(-6, 6, -9, -6, 8, -9, C.BRICK).box(-4, 6, -9, -4, 8, -9, C.BRICK);
  v.box(-7, 9, -10, -3, 9, -8, TILE_GRAY);
  v.box(-6, 10, -9, -4, 10, -9, C.STONE);

  const st = finalizeBuilding(v, g, solidMat, glowMat, 165, 2, 212, collider, snowMeshes, 6);
  const sb = createSignboard({ title: '钟楼台基遗址', subtitle: '明代钟楼寺 · 济南新迁钟楼记', width: 5.2, height: 1.65, bgColor: '#2e2b27', textColor: '#ebe4d5', seal: '' });
  sb.position.set(5.8, 4.2, -8.18);
  sb.rotation.y = Math.PI;
  const steleSign = createSignboard({ title: '济南新迁钟楼记', width: 2.6, height: 0.95, bgColor: '#35383e', textColor: '#dcd8ce', seal: '' });
  steleSign.position.set(0.5, 8.2, 4.18);
  st.add(sb, steleSign);
  return st;
}

// 7. 遐园（“济南第一庭院”：精细体素骨架 + 轻量厘米级精装细件混合管线，对照 01–18 实景照精装升级！
//    含：步步锦透空花窗东门 + 雀替木扉 + 1909 罗正钧石碣 + 遐东敞廊（镂空挂落/露明木椽/宫灯/悬挑石凳）
//    + 迎门瘦透太湖石假山与竹石花境 + 玉佩单孔石拱纤细红栏桥 + 金丝榭 28 间碑刻拓片与异形漏窗长廊（含风雅月洞门）
//    + 明漪舫细红木落地玻璃格扇、镂空挂落、雕花汉白玉栏与室内书案 + 国学讲堂抱璧堂清水青砖凹廊
//    + 读书堂放射青石中庭与石灯笼夜游氛围 + 尼山书院红砖楼 + 冬季屋顶覆雪层！）
export function buildXiayuan(solidMat, glowMat, collider, snowMeshes) {
  void snowMeshes;
  const XIAYUAN_OX = -368;
  const XIAYUAN_OZ = 198;
  const XY_UNIT = 0.35;
  const root = new THREE.Group();
  root.position.set(XIAYUAN_OX, 2, XIAYUAN_OZ);

  // 现实清丽暖雅园林色系（配合昼夜自适应天光补光，背光不发黑、不惨白，1:1 还原 01–18 实景清润质感）
  const XY = {
    WALL_W: 0xf4eee0,       // 温润象牙暖白粉墙
    WALL_W_D: 0xe8e0cf,     // 粉墙暖灰肌理
    GRAY_BRICK: 0x7b838c,   // 通透暖青灰小砖勒脚（告别炭黑带）
    GRAY_BRICK_L: 0x8d959e, // 浅青灰砖面
    GRAY_BRICK_D: 0x626a73, // 深青灰砖缝/框边
    STONE: 0xd8d0c0,        // 温润暖灰花岗岩条石
    STONE_L: 0xe4ddd0,      // 浅花岗岩错缝石板
    STONE_D: 0xb5ada0,      // 深花岗岩压边/基石
    STONE_COL: 0x9c9589,    // 东门/北门实景素雅青石方柱
    STONE_MOSS: 0x8b9682,   // 临水青苔风化石
    MARBLE: 0xeee8dc,       // 温润汉白玉栏杆/压顶
    STELE_STONE: 0xd2cab9,  // 罗正钧石碣温润石灰岩
    STELE_TEXT: 0x454e57,   // 碑刻青墨石底
    WOOD_DARK: 0x5c3824,    // 暖栗木大门/露明椽木
    RED: 0xb83026,          // 明润古典正朱红柱/窗框（还原 07/08/11 实景亮朱红！）
    RED_D: 0x8c221b,        // 暖枣红额枋/雀替
    JADE: 0x268964,         // 清雅明翠挂落（还原明漪舫与长廊翠绿花格）
    BLUE_EAVE: 0x2e649c,    // 通透青蓝椽头点彩
    ROOF: 0x5d6875,         // 通透青蓝灰小青瓦（告别煤炭黑顶！）
    ROOF_D: 0x4a5460,       // 小青瓦阴瓦垄
    RIDGE: 0xb5b0a5,        // 柔和浅暖灰屋脊
    BAOBI: 0x9da3aa,        // 抱璧堂暖青灰清水砖
    BAOBI_L: 0xadb3ba,      // 抱璧堂浅砖
    BAOBI_D: 0x838a91,      // 抱璧堂深砖缝
    IRON: 0x3b444d,         // 抱璧堂深铁艺竖格栅
    CURTAIN: 0xf5eddc,      // 明漪舫温润米白纱帘
    CURTAIN_D: 0xe7dec9,    // 纱帘微皱暗纹
    GLASS_DARK: 0x3b5862,   // 清透蓝绿玻璃反光
    RED_BRICK: 0x9c4534,    // 尼山书院温润红砖
    RED_BRICK_L: 0xae5340,  // 红砖亮面
    RED_BRICK_D: 0x7e3426,  // 红砖暗面/勾缝
    HEDGE: 0x3b7d42,        // 修剪绿篱苍翠
    HEDGE_L: 0x529b55,      // 绿篱向阳亮翠
  };
  // 真实暖米白/象牙灰太湖石色板（对照 02/05/14 实景假山照，彻底告别黑煤渣方块！）
  const TAIHU_PAL = [0xe4ddd0, 0xd2cabd, 0xbdb5a7];

  // 100% 保贪心合并的高质砖石底色（配合精细压顶线脚、路缘石与 FineVox 12 邻域平滑 AO，省 8000+ 碎片三角面！）
  const brickTex = XY.GRAY_BRICK;
  const baobiBrickTex = XY.BAOBI;
  const redBrickTex = XY.RED_BRICK;
  const slabTex = XY.STONE;
  const wallTex = XY.WALL_W;

  const isSnowRoofHex = (hex) => (
    hex === XY.ROOF || hex === XY.ROOF_D || hex === XY.RIDGE
  );

  // 统一的分区挂载器：体素骨架 + 精装细件（solid） + 夜光件（glow） + 冬雪帽 + 牌匾/碑刻
  const attachArch = (solid, glow, ox, oz, name, buildExtras = null, snowMinY = 2.45, decor = null, glowDecor = null) => {
    const grp = new THREE.Group();
    const sm = solid.mesh(solidMat, 0.015, null, `${name}-solid`);
    if (sm) grp.add(sm);
    if (decor) {
      const dm = decor.mesh(solidMat, `${name}-decor`);
      if (dm) grp.add(dm);
    }
    if (glow) {
      const gm = glow.mesh(glowMat, 0.0, null, `${name}-glow`);
      if (gm) grp.add(gm);
    }
    if (glowDecor) {
      const gdm = glowDecor.mesh(glowMat, `${name}-glow-decor`);
      if (gdm) {
        gdm.castShadow = false;
        gdm.receiveShadow = false;
        grp.add(gdm);
      }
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

  // 屋檐蓝绿点彩椽头生成器（单盒紧凑表达，保留实景照 07/11 檐口极具辨识度的蓝绿交替椽头细节）
  const addPaintedRafters = (d, { x0, z0, x1, z1, y, axis = 'z', step = 0.76, out = 0.30, onlyFront = null }) => {
    const len = axis === 'z' ? Math.abs(z1 - z0) : Math.abs(x1 - x0);
    const start = axis === 'z' ? Math.min(z0, z1) : Math.min(x0, x1);
    const n = Math.max(2, Math.floor(len / step));
    for (let i = 0; i <= n; i++) {
      const u = start + (len * i) / n;
      const tipHex = (i & 1) ? XY.JADE : XY.BLUE_EAVE;
      if (axis === 'z') {
        if (onlyFront !== '-x') d.box(x1 + out - 0.14, y - 0.06, u - 0.045, x1 + out + 0.02, y + 0.02, u + 0.045, tipHex);
        if (onlyFront !== '+x') d.box(x0 - out - 0.02, y - 0.06, u - 0.045, x0 - out + 0.14, y + 0.02, u + 0.045, tipHex);
      } else {
        if (onlyFront !== '-z') d.box(u - 0.045, y - 0.06, z1 + out - 0.14, u + 0.045, y + 0.02, z1 + out + 0.02, tipHex);
        if (onlyFront !== '+z') d.box(u - 0.045, y - 0.06, z0 - out - 0.02, u + 0.045, y + 0.02, z0 - out + 0.14, tipHex);
      }
    }
  };

  // 升级版精装游廊生成器：错缝青石廊地 + 细挺廊柱与雕花柱础 + 悬挑石条凳与韵律竖腿 + 镂空几何挂落 + 露明木椽 + 精致宫灯
  const addGallerySegment = (b, d, gd, colliderOx, colliderOz, {
    x0, z0, x1, z1,
    openSide = 'east',
    colHex = XY.RED,
    beamHex = null,
    trimHex = XY.JADE,
    floorFn = slabTex,
    postStep = 2.4,
    bench = true,
    eaveY = 3.15,
    ridgeY = 4.05,
    wallLeft = true,
    registerCol = true,
    lanterns = false,
  }) => {
    const alongZ = Math.abs(z1 - z0) >= Math.abs(x1 - x0);
    const len = alongZ ? (z1 - z0) : (x1 - x0);
    const isBoth = openSide === 'both';
    const useWall = wallLeft && !isBoth;
    const topBeamHex = beamHex ?? (isBoth ? XY.RED_D : colHex);
    const floorTop = isBoth ? 0.22 : 0.08;
    b.mBox(x0, -0.7, z0, x1, floorTop, z1, floorFn);
    if (registerCol) registerBox(collider, colliderOx, 2, colliderOz, x0, -0.7, z0, x1, floorTop, z1);

    const posts = Math.max(1, Math.round(len / postStep));
    const isStoneCol = colHex === XY.STONE_D || colHex === XY.STONE;

    if (alongZ) {
      const wallX = openSide === 'east' ? x0 + 0.16 : x1 - 0.16;
      const postCols = isBoth
        ? [x0 + 0.18, x1 - 0.18]
        : [openSide === 'east' ? x1 - 0.18 : x0 + 0.18];
      if (useWall) {
        b.mBox(wallX - 0.14, 0.08, z0, wallX + 0.14, 0.85, z1, brickTex);
        b.mBox(wallX - 0.12, 0.85, z0, wallX + 0.12, eaveY - 0.1, z1, wallTex);
        if (registerCol) registerBox(collider, colliderOx, 2, colliderOz, wallX - 0.22, 0.08, z0, wallX + 0.22, ridgeY, z1);
      }
      for (const postX of postCols) {
        const benchZ0 = (isBoth && posts >= 3) ? z0 + len / posts : z0;
        const benchZ1 = (isBoth && posts >= 3) ? z1 - len / posts : z1;
        if (bench && benchZ1 - benchZ0 > 0.4) {
          // 通长轻薄悬挑青石条凳（整段仅 1 盒！）
          d.box(postX - 0.21, 0.45, benchZ0 + 0.10, postX + 0.21, 0.53, benchZ1 - 0.10, XY.STONE_L);
        }
        for (let i = 0; i <= posts; i++) {
          const pz = z0 + (len * i) / posts;
          d.box(postX - 0.095, floorTop, pz - 0.095, postX + 0.095, eaveY - 0.08, pz + 0.095, isStoneCol ? XY.STONE : colHex);
          const skipEndGap = isBoth && posts >= 3 && (i === 0 || i === posts - 1);
          if (bench && i < posts && !skipEndGap && (i % 2 === 0)) {
            const mz = pz + len / (posts * 2);
            d.box(postX - 0.13, floorTop, mz - 0.06, postX + 0.13, 0.45, mz + 0.06, XY.STONE_D);
          }
        }
        d.box(postX - 0.09, eaveY - 0.22, z0, postX + 0.09, eaveY - 0.04, z1, topBeamHex);
        d.gualuo({
          x0: postX, z0, x1: postX, z1, y0: eaveY - 0.52, y1: eaveY - 0.22,
          axis: 'z', frameHex: XY.RED_D, accentHex: trimHex, bayStep: len / posts,
        });
      }
      // 廊内露明木桁条与穿梁 + 精致仿古红木宫灯
      const cx = (x0 + x1) * 0.5;
      for (let i = 0; i < posts; i++) {
        const pz = z0 + (len * i) / posts;
        const mz = pz + len / (posts * 2);
        if (i % 2 === 0) d.box(x0 + 0.14, eaveY - 0.14, pz - 0.055, x1 - 0.14, eaveY - 0.02, pz + 0.055, XY.WOOD_DARK);
        if (lanterns && (i % 4 === 1)) {
          d.palaceLantern(cx, eaveY - 0.06, mz, gd);
        }
      }
      d.box(cx - 0.06, eaveY + 0.02, z0, cx + 0.06, eaveY + 0.14, z1, XY.WOOD_DARK);
      b.pitchedRoof({
        x0: x0 - 0.35, z0: z0 - 0.15, x1: x1 + 0.35, z1: z1 + 0.15,
        eaveY, ridgeY, axis: 'z', juanpeng: true,
        tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, eaveTrimHex: null,
      });
      if (registerCol) registerBox(collider, colliderOx, 2, colliderOz, x0, eaveY - 0.05, z0, x1, ridgeY + 0.2, z1);
    } else {
      const wallZ = openSide === 'south' ? z0 + 0.16 : z1 - 0.16;
      const postRows = isBoth
        ? [z0 + 0.18, z1 - 0.18]
        : [openSide === 'south' ? z1 - 0.18 : z0 + 0.18];
      if (useWall) {
        b.mBox(x0, 0.08, wallZ - 0.14, x1, 0.85, wallZ + 0.14, brickTex);
        b.mBox(x0, 0.85, wallZ - 0.12, x1, eaveY - 0.1, wallZ + 0.12, wallTex);
        if (registerCol) registerBox(collider, colliderOx, 2, colliderOz, x0, 0.08, wallZ - 0.22, x1, ridgeY, wallZ + 0.22);
      }
      for (const postZ of postRows) {
        const benchX0 = (isBoth && posts >= 3) ? x0 + len / posts : x0;
        const benchX1 = (isBoth && posts >= 3) ? x1 - len / posts : x1;
        if (bench && benchX1 - benchX0 > 0.4) {
          d.box(benchX0 + 0.10, 0.45, postZ - 0.21, benchX1 - 0.10, 0.53, postZ + 0.21, XY.STONE_L);
        }
        for (let i = 0; i <= posts; i++) {
          const px = x0 + (len * i) / posts;
          d.box(px - 0.095, floorTop, postZ - 0.095, px + 0.095, eaveY - 0.08, postZ + 0.095, isStoneCol ? XY.STONE : colHex);
          const skipEndGap = isBoth && posts >= 3 && (i === 0 || i === posts - 1);
          if (bench && i < posts && !skipEndGap && (i % 2 === 0)) {
            const mx = px + len / (posts * 2);
            d.box(mx - 0.06, floorTop, postZ - 0.13, mx + 0.06, 0.45, postZ + 0.13, XY.STONE_D);
          }
        }
        d.box(x0, eaveY - 0.22, postZ - 0.09, x1, eaveY - 0.04, postZ + 0.09, topBeamHex);
        d.gualuo({
          x0, z0: postZ, x1, z1: postZ, y0: eaveY - 0.52, y1: eaveY - 0.22,
          axis: 'x', frameHex: XY.RED_D, accentHex: trimHex, bayStep: len / posts,
        });
      }
      const cz = (z0 + z1) * 0.5;
      for (let i = 0; i < posts; i++) {
        const px = x0 + (len * i) / posts;
        const mx = px + len / (posts * 2);
        if (i % 2 === 0) d.box(px - 0.055, eaveY - 0.14, z0 + 0.14, px + 0.055, eaveY - 0.02, z1 - 0.14, XY.WOOD_DARK);
        if (lanterns && (i % 4 === 1)) {
          d.palaceLantern(mx, eaveY - 0.06, cz, gd);
        }
      }
      d.box(x0, eaveY + 0.02, cz - 0.06, x1, eaveY + 0.14, cz + 0.06, XY.WOOD_DARK);
      b.pitchedRoof({
        x0: x0 - 0.15, z0: z0 - 0.35, x1: x1 + 0.15, z1: z1 + 0.35,
        eaveY, ridgeY, axis: 'x', juanpeng: true,
        tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, eaveTrimHex: null,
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
    const d = new DecorBuilder();
    const gd = new DecorBuilder();
    const ox = -406, oz = 190;

    // 1) 尼山书院红砖二层配楼（世界 X=[-411.5,-400.5], Z=[184.5,195.5] -> 局部 [-5.5, 5.5]）
    b.mBox(-5.5, -2.0, -5.5, 5.5, 0.9, 5.5, XY.STONE_D);
    b.mBox(-5.6, 0.9, -5.6, 5.6, 1.15, 5.6, XY.STONE);
    b.mBox(-5.5, 1.15, -5.5, 5.5, 7.25, 5.5, redBrickTex);
    for (const sx of [-5.55, 4.95]) {
      for (const sz of [-5.55, 4.95]) {
        b.mBox(sx, 1.15, sz, sx + 0.6, 7.6, sz + 0.6, XY.RED_BRICK_D);
      }
    }
    // 精细石腰线与檐口线脚
    d.box(-5.66, 4.32, -5.66, 5.66, 4.54, 5.66, XY.STONE_L);
    d.box(-5.72, 7.14, -5.72, 5.72, 7.44, 5.72, XY.STONE_L);
    b.mBox(-5.5, 7.45, -5.5, 5.5, 8.15, -5.1, XY.RED_BRICK_D);
    b.mBox(-5.5, 7.45, 5.1, 5.5, 8.15, 5.5, XY.RED_BRICK_D);
    b.mBox(-5.5, 7.45, -5.5, -5.1, 8.15, 5.5, XY.RED_BRICK_D);
    b.mBox(5.1, 7.45, -5.5, 5.5, 8.15, 5.5, XY.RED_BRICK_D);
    d.box(-5.58, 8.14, -5.58, 5.58, 8.32, 5.58, XY.STONE);
    b.mBox(-5.1, 7.45, -5.1, 5.1, 7.75, 5.1, XY.GRAY_BRICK);

    // 精致双层民国竖格栅钢窗（紧凑 4 盒表达，清晰耐看且极省三角面）
    const drawRedBrickWin = (wx, wy, wz, onX) => {
      if (onX) {
        const s = wx > 0 ? 1 : -1;
        d.box(wx - 0.08, wy - 0.11, wz - 0.68, wx + s * 0.14, wy, wz + 0.68, XY.STONE_L);
        d.box(wx - 0.05, wy, wz - 0.58, wx + s * 0.06, wy + 1.85, wz + 0.58, XY.GLASS_DARK);
        d.box(wx - 0.05, wy, wz - 0.03, wx + s * 0.09, wy + 1.85, wz + 0.03, XY.IRON);
        d.box(wx - 0.05, wy + 0.88, wz - 0.58, wx + s * 0.09, wy + 0.94, wz + 0.58, XY.IRON);
        gd.box(wx + s * 0.02, wy + 0.18, wz - 0.44, wx + s * 0.05, wy + 1.68, wz + 0.44, 0xffd27a);
      } else {
        const s = wz > 0 ? 1 : -1;
        d.box(wx - 0.68, wy - 0.11, wz - 0.08, wx + 0.68, wy, wz + s * 0.14, XY.STONE_L);
        d.box(wx - 0.58, wy, wz - 0.05, wx + 0.58, wy + 1.85, wz + s * 0.06, XY.GLASS_DARK);
        d.box(wx - 0.03, wy, wz - 0.05, wx + 0.03, wy + 1.85, wz + s * 0.09, XY.IRON);
        d.box(wx - 0.58, wy + 0.88, wz - 0.05, wx + 0.58, wy + 0.94, wz + s * 0.09, XY.IRON);
        gd.box(wx - 0.44, wy + 0.18, wz + s * 0.02, wx + 0.44, wy + 1.68, wz + s * 0.05, 0xffd27a);
      }
    };
    for (const wy of [1.75, 5.05]) {
      for (const wz of [-3.2, 3.2]) {
        drawRedBrickWin(-5.52, wy, wz, true);
        drawRedBrickWin(5.52, wy, wz, true);
      }
      for (const wx of [-3.2, 3.2]) {
        drawRedBrickWin(wx, wy, -5.52, false);
        drawRedBrickWin(wx, wy, 5.52, false);
      }
    }
    // 西向正门与石平顶门廊
    d.box(-5.60, 1.15, -1.22, -5.44, 3.92, 1.22, XY.WOOD_DARK);
    d.box(-5.63, 1.35, -0.04, -5.56, 3.80, 0.04, XY.RED_D);
    b.mBox(-7.5, -2.0, -2.3, -5.5, 0.35, 2.3, slabTex);
    b.mBox(-7.8, -2.0, -1.9, -7.5, 0.18, 1.9, XY.STONE_D);
    d.cylinder(-7.10, 0.35, -1.90, 0.17, 0.15, 3.60, XY.STONE_L, 8);
    d.cylinder(-7.10, 0.35, 1.90, 0.17, 0.15, 3.60, XY.STONE_L, 8);
    d.box(-7.58, 3.94, -2.38, -5.5, 4.30, 2.38, XY.MARBLE);
    registerBox(collider, ox, 2, oz, -5.5, -2.0, -5.5, 5.5, 8.32, 5.5);
    registerBox(collider, ox, 2, oz, -7.8, -2.0, -2.3, -5.5, 0.35, 2.3);

    // 2) 前院精致石长凳与石灯笼
    for (const bz of [-16.5, -4.5]) {
      d.box(-13.32, 0.42, bz - 1.65, -12.68, 0.50, bz + 1.65, XY.MARBLE);
      d.box(-13.20, 0.0, bz - 1.2, -12.80, 0.42, bz - 0.96, XY.STONE_D);
      d.box(-13.20, 0.0, bz + 0.96, -12.80, 0.42, bz + 1.2, XY.STONE_D);
    }

    // 3) 西北国学展廊 + 「山东省图书馆」东向红柱歇山廊门（门洞 Z=[-26.5,-20.5] -> 畅通测试点 x=-12, z=-23.5）
    addGallerySegment(b, d, gd, ox, oz, {
      x0: -13.4, z0: -34.0, x1: -10.6, z1: -26.5, openSide: 'east',
      colHex: XY.RED, trimHex: XY.JADE, eaveY: 3.25, ridgeY: 4.2, lanterns: true,
    });
    addGallerySegment(b, d, gd, ox, oz, {
      x0: -13.4, z0: -20.5, x1: -10.6, z1: -13.0, openSide: 'east',
      colHex: XY.RED, trimHex: XY.JADE, eaveY: 3.25, ridgeY: 4.2, lanterns: true,
    });
    b.mBox(-13.6, -2.0, -26.5, -10.2, 0.12, -20.5, slabTex);
    registerBox(collider, ox, 2, oz, -13.6, -2.0, -26.5, -10.2, 0.12, -20.5);
    for (const pz of [-26.2, -25.1, -21.9, -20.8]) {
      d.box(-10.88, 0.12, pz - 0.16, -10.52, 0.28, pz + 0.16, XY.STONE_D);
      d.cylinder(-10.70, 0.28, pz, 0.12, 0.11, 3.55, XY.RED, 8);
      registerBox(collider, ox, 2, oz, -10.9, 0.12, pz - 0.18, -10.5, 3.85, pz + 0.18);
    }
    for (const pz of [-26.2, -20.8]) {
      d.box(-13.38, 0.12, pz - 0.16, -13.02, 0.28, pz + 0.16, XY.STONE_D);
      d.cylinder(-13.20, 0.28, pz, 0.12, 0.11, 3.55, XY.RED, 8);
      registerBox(collider, ox, 2, oz, -13.4, 0.12, pz - 0.18, -13.0, 3.85, pz + 0.18);
    }
    d.box(-13.35, 3.60, -26.4, -10.55, 3.88, -20.6, XY.RED_D);
    d.gualuo({
      x0: -10.70, z0: -26.2, x1: -10.70, z1: -20.8, y0: 3.22, y1: 3.60,
      axis: 'z', frameHex: XY.RED_D, accentHex: XY.JADE, bayStep: 2.7,
    });
    d.stoneLantern(-9.4, 0.0, -26.2, gd, 0.88);
    d.stoneLantern(-9.4, 0.0, -20.8, gd, 0.88);
    b.pitchedRoof({
      x0: -14.1, z0: -26.9, x1: -9.9, z1: -20.1,
      eaveY: 3.95, ridgeY: 5.55, axis: 'z', hip: true,
      tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, gableHex: XY.RED_D, upturn: 0.25,
    });
    registerBox(collider, ox, 2, oz, -14.0, 3.5, -26.8, -10.2, 5.6, -20.2);

    // 4) 南侧东西向连廊（通行口 x∈[-3.2, 0.2]，畅通测试点 x=-1.5, z=-15.5）
    addGallerySegment(b, d, gd, ox, oz, {
      x0: -10.6, z0: -16.2, x1: -3.2, z1: -13.6, openSide: 'south',
      colHex: XY.RED, trimHex: XY.JADE, eaveY: 3.15, ridgeY: 4.05, lanterns: true,
    });
    addGallerySegment(b, d, gd, ox, oz, {
      x0: 0.2, z0: -16.2, x1: 5.5, z1: -13.6, openSide: 'south',
      colHex: XY.RED, trimHex: XY.JADE, eaveY: 3.15, ridgeY: 4.05, lanterns: true,
    });
    b.mBox(-3.2, -2.0, -16.2, 0.2, 0.08, -13.6, slabTex);
    registerBox(collider, ox, 2, oz, -3.2, -2.0, -16.2, 0.2, 0.08, -13.6);
    b.pitchedRoof({
      x0: -3.2, z0: -16.55, x1: 0.2, z1: -13.25,
      eaveY: 3.15, ridgeY: 4.05, axis: 'x', juanpeng: true,
      tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, eaveTrimHex: null,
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
    }, 3.1, d, gd);
  }

  // =========================================================================
  // 7B) 国学讲堂 / 抱璧堂（对照 15_国学讲堂_抱璧堂.jpg：五间民国清水青砖 + 凹廊细竖格栅 + 三段砖雕山花顶）
  // =========================================================================
  {
    const b = new FineVox(XY_UNIT);
    const g = new FineVox(XY_UNIT);
    const d = new DecorBuilder();
    const gd = new DecorBuilder();
    const ox = -369, oz = 154;

    // 1) 花岗岩石砌台基与宽阔 5 级青石阶（满足 (-369.0, 3.05, 159.5) 踏步支撑）
    b.mBox(-9.4, -2.0, -4.3, 9.4, 0.95, 3.3, XY.STONE_D);
    b.mBox(-9.45, 0.88, -4.35, 9.45, 1.06, 3.35, slabTex);
    b.mBox(-2.4, -2.0, 3.3, 2.4, 1.06, 4.4, slabTex);
    registerBox(collider, ox, 2, oz, -9.4, -2.0, -4.3, 9.4, 1.06, 3.3);
    registerBox(collider, ox, 2, oz, -2.4, -2.0, 3.3, 2.4, 1.06, 4.4);
    for (let st = 0; st < 5; st++) {
      const sz0 = 4.4 + st * 0.36;
      const sz1 = sz0 + 0.38;
      const sy = Math.max(0.18, 1.02 - st * 0.19);
      b.mBox(-2.25, -0.5, sz0, 2.25, sy, sz1, st % 2 === 0 ? XY.STONE_L : XY.STONE);
      registerBox(collider, ox, 2, oz, -2.25, -0.5, sz0, 2.25, st <= 2 ? 1.0 : sy, sz1);
    }
    // 阶侧低石垂带与一对庭院石灯笼 + 门前竹石花境
    for (const s of [-1, 1]) {
      d.box(s * 2.22 - 0.14, 0.0, 4.35, s * 2.22 + 0.14, 0.56, 6.22, XY.STONE_D);
      d.stoneLantern(s * 3.15, 0.0, 5.75, gd, 0.9);
      d.shrubBall(s * 4.8, 0.0, 4.4, 0.72, 0.62, 0.72, XY.HEDGE, XY.HEDGE_L);
      d.shrubBall(s * 6.5, 0.0, 4.2, 0.58, 0.52, 0.58, XY.HEDGE, XY.HEDGE_L);
    }
    d.bambooClump(-8.6, 0.0, 4.1, 71, 2, 4.2);
    d.bambooClump(8.6, 0.0, 4.1, 79, 2, 4.1);

    // 2) 主体民国清水青砖墙体（满足 (-369.0, 5.5, 153.5) 实心）+ 临湖精美北立面高窗（告别大仓库死灰背墙！）
    b.mBox(-9.1, 1.06, -4.0, 9.1, 4.25, 1.2, baobiBrickTex);
    // 抱璧堂北立面（面朝大明湖 z=-4.0）：4 扇民国竖格栅高窗（带浅石贴脸与清晰窗棂）+ 3 根带柱头青砖壁柱 + 墙根绿篱翠竹
    for (const wx of [-5.8, -2.0, 2.0, 5.8]) {
      d.box(wx - 0.80, 1.96, -4.18, wx + 0.80, 2.12, -3.96, XY.STONE_L);
      d.box(wx - 0.78, 3.66, -4.18, wx + 0.78, 3.80, -3.96, XY.STONE_L);
      d.box(wx - 0.74, 2.12, -4.14, wx - 0.64, 3.66, -3.98, XY.STONE);
      d.box(wx + 0.64, 2.12, -4.14, wx + 0.74, 3.66, -3.98, XY.STONE);
      d.box(wx - 0.64, 2.12, -4.08, wx + 0.64, 3.66, -3.98, XY.GLASS_DARK);
      d.box(wx - 0.035, 2.12, -4.14, wx + 0.035, 3.66, -4.02, XY.STONE_L);
      d.box(wx - 0.64, 2.85, -4.14, wx + 0.64, 2.93, -4.02, XY.STONE_L);
      gd.box(wx - 0.48, 2.26, -4.06, wx + 0.48, 3.50, -4.00, 0xffd178);
    }
    for (const px of [-3.9, 0.0, 3.9]) {
      d.box(px - 0.18, 1.06, -4.20, px + 0.18, 4.18, -3.98, XY.BAOBI_D);
      d.box(px - 0.24, 4.02, -4.24, px + 0.24, 4.24, -3.98, XY.STONE_L);
    }
    for (const sx of [-7.8, -3.9, 0.0, 3.9, 7.8]) {
      d.shrubBall(sx, 0.0, -4.85, 0.78, 0.62, 0.68, XY.HEDGE, XY.HEDGE_L);
    }
    d.bambooClump(-9.2, 0.0, -4.7, 93, 2, 4.3);
    d.bambooClump(9.2, 0.0, -4.7, 97, 2, 4.2);
    for (const sx of [-1, 1]) {
      const wx0 = sx < 0 ? -9.1 : 6.5;
      const wx1 = sx < 0 ? -6.5 : 9.1;
      b.mBox(wx0, 1.06, 1.2, wx1, 4.25, 3.0, baobiBrickTex);
      // 清水青砖檐口叠涩线脚
      d.box(wx0 - 0.12, 4.10, -4.12, wx1 + 0.12, 4.22, 3.12, XY.BAOBI_D);
      d.box(wx0 - 0.18, 4.22, -4.18, wx1 + 0.18, 4.36, 3.18, XY.STONE);
      const cx = (wx0 + wx1) * 0.5;
      // 精致铁艺细格栅窗（替代 0.35m 厚窗块）
      d.box(cx - 0.74, 2.02, 2.98, cx + 0.74, 2.15, 3.16, XY.STONE_L);
      d.box(cx - 0.72, 3.65, 2.98, cx + 0.72, 3.76, 3.14, XY.STONE);
      d.box(cx - 0.62, 2.15, 3.00, cx + 0.62, 3.65, 3.07, XY.GLASS_DARK);
      for (let gx = -0.60; gx <= 0.61; gx += 0.24) {
        d.box(cx + gx - 0.02, 2.15, 3.04, cx + gx + 0.02, 3.65, 3.12, XY.IRON);
      }
      for (const gy of [2.16, 2.65, 3.15, 3.64]) {
        d.box(cx - 0.62, gy - 0.022, 3.04, cx + 0.62, gy + 0.022, 3.12, XY.IRON);
      }
      gd.box(cx - 0.45, 2.30, 3.02, cx + 0.45, 3.45, 3.06, 0xffd178);
    }
    // 中央前凸门厅（x∈[-2.2, 2.2], z∈[1.2, 4.0]）+ 细密竖铁艺格栅门
    b.mBox(-2.2, 1.06, 1.2, 2.2, 4.35, 4.0, baobiBrickTex);
    d.box(-2.34, 4.14, 1.15, 2.34, 4.28, 4.14, XY.BAOBI_D);
    d.box(-2.42, 4.28, 1.10, 2.42, 4.42, 4.20, XY.STONE_L);
    // 门框青石贴脸 + 细密竖铁艺双开门
    d.box(-1.26, 1.06, 3.96, -1.12, 3.46, 4.12, XY.STONE_L);
    d.box(1.12, 1.06, 3.96, 1.26, 3.46, 4.12, XY.STONE_L);
    d.box(-1.26, 3.40, 3.96, 1.26, 3.54, 4.14, XY.STONE_L);
    d.box(-1.12, 1.08, 3.98, 1.12, 3.40, 4.05, XY.GLASS_DARK);
    for (let gx = -1.04; gx <= 1.05; gx += 0.26) {
      d.box(gx - 0.022, 1.08, 4.03, gx + 0.022, 3.40, 4.11, XY.IRON);
    }
    for (const gy of [1.10, 1.95, 2.78, 3.38]) {
      d.box(-1.12, gy - 0.028, 4.03, 1.12, gy + 0.028, 4.11, XY.IRON);
    }
    gd.box(-0.78, 1.35, 4.00, 0.78, 2.95, 4.04, 0xffd178);

    // 3) 两侧内凹外廊（x∈[-6.5, -2.2] 与 [2.2, 6.5]，清水砖方柱 + 细密竖格栅长窗）
    for (const side of [-1, 1]) {
      const gx0 = side < 0 ? -6.5 : 2.2;
      const gx1 = side < 0 ? -2.2 : 6.5;
      const postX = side < 0 ? -4.35 : 4.35;
      d.box(postX - 0.22, 1.06, 2.74, postX + 0.22, 1.28, 3.12, XY.STONE);
      d.box(postX - 0.17, 1.28, 2.78, postX + 0.17, 4.12, 3.08, XY.BAOBI_D);
      d.box(gx0, 4.08, 2.82, gx1, 4.32, 3.12, XY.STONE);
      // 廊前低石槛 + 廊内细密铁艺竖格栅（还原 15 实景照深邃凹廊）
      d.box(gx0, 1.06, 2.84, gx1, 1.38, 3.04, XY.STONE_D);
      for (let rx = gx0 + 0.34; rx <= gx1 - 0.30; rx += 0.44) {
        if (Math.abs(rx - postX) < 0.24) continue;
        d.box(rx - 0.018, 1.38, 2.92, rx + 0.018, 4.08, 2.98, XY.IRON);
      }
      d.box(gx0 + 0.12, 1.56, 1.22, gx1 - 0.12, 3.78, 1.28, XY.GLASS_DARK);
      for (let rx = gx0 + 0.65; rx <= gx1 - 0.55; rx += 0.90) {
        d.box(rx - 0.025, 1.56, 1.25, rx + 0.025, 3.78, 1.33, XY.IRON);
      }
      gd.box(gx0 + 0.55, 1.95, 1.24, gx1 - 0.55, 3.35, 1.27, 0xffcf72);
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
        bgColor: '#6d231a', borderColor: '#d9b552', textColor: '#f8df81', seal: '',
      });
      hallSign.position.set(0.0, 3.82, 4.18);
      grp.add(hallSign);
    }, 4.2, d, gd);
  }

  // =========================================================================
  // 7C) 东门三开间粉墙步步锦花窗门屋 + 1909 罗正钧石碣 + 遐东临湖敞廊 + 迎门竹石假山 + 北门与闭环园墙
  // =========================================================================
  {
    const b = new FineVox(XY_UNIT);
    const g = new FineVox(XY_UNIT);
    const d = new DecorBuilder();
    const gd = new DecorBuilder();
    const ox = -313, oz = 194;

    // 1) 东门三开间门屋（局部 x∈[-1.5, 1.5], z∈[-10.5, 10.5]，加高净空至 3.75m 防第三人称相机穿顶黑屏！）
    b.mBox(-1.55, -2.0, -10.5, 1.55, 0.28, 10.5, slabTex);
    b.mBox(1.55, -2.0, -2.6, 2.25, 0.22, 2.6, XY.STONE_D);
    b.mBox(2.25, -2.0, -2.6, 2.75, 0.12, 2.6, slabTex);
    // 门前精致青石踏步过渡（收窄至门前与石碣区，两侧还绿于草坪，不铺成大白板！）
    b.mBox(2.75, -0.4, -5.8, 4.1, 0.06, 5.4, slabTex);
    registerBox(collider, ox, 2, oz, -1.55, -2.0, -10.5, 2.75, 0.28, 10.5);

    // 左右门墙各两开间（z∈[-10.5,-2.1] 和 [2.1,10.5]）：错缝青砖勒脚 + 温润粉白墙 + 精致透空步步锦红木花窗
    for (const [zStart, zEnd] of [[-10.5, -2.1], [2.1, 10.5]]) {
      const segs = 2;
      for (let i = 0; i <= segs; i++) {
        const pz = zStart + ((zEnd - zStart) * i) / segs;
        d.box(-1.32, 0.28, pz - 0.14, -1.04, 0.42, pz + 0.14, XY.STONE_D);
        d.box(-1.26, 0.42, pz - 0.10, -1.10, 3.68, pz + 0.10, XY.STONE);
      }
      // 廊内悬挑石条坐凳（带韵律竖石腿）
      d.box(-1.38, 0.62, zStart + 0.12, -0.96, 0.72, zEnd - 0.12, XY.STONE_L);
      for (let k = 1; k <= 4; k++) {
        const lz = zStart + ((zEnd - zStart) * k) / 5;
        d.box(-1.28, 0.28, lz - 0.06, -1.06, 0.62, lz + 0.06, XY.STONE_D);
      }

      b.mBox(0.95, 0.28, zStart, 1.35, 0.62, zEnd, XY.STONE_D);
      b.mBox(0.96, 0.62, zStart, 1.34, 1.44, zEnd, brickTex);
      // 勒脚青石压顶线脚
      d.box(0.94, 1.39, zStart, 1.40, 1.48, zEnd, XY.STONE);
      b.mBox(0.98, 2.95, zStart, 1.32, 3.72, zEnd, wallTex);
      d.box(0.98, 3.48, zStart, 1.36, 3.72, zEnd, XY.RED_D);
      d.box(-1.28, 3.48, zStart, -1.00, 3.72, zEnd, XY.RED_D);
      // 内侧游廊精致镂空挂落与露明木桁
      d.gualuo({
        x0: -1.18, z0: zStart, x1: -1.18, z1: zEnd, y0: 3.16, y1: 3.48,
        axis: 'z', frameHex: XY.RED_D, accentHex: XY.JADE, bayStep: (zEnd - zStart) * 0.5,
      });

      const midZ = (zStart + zEnd) * 0.5;
      const c1 = zStart + (zEnd - zStart) * 0.27;
      const c2 = zStart + (zEnd - zStart) * 0.73;
      const hw = 0.96;
      b.mBox(0.98, 1.44, zStart, 1.32, 2.95, c1 - hw, wallTex);
      b.mBox(0.98, 1.44, c1 + hw, 1.32, 2.95, c2 - hw, wallTex);
      b.mBox(0.98, 1.44, c2 + hw, 1.32, 2.95, zEnd, wallTex);
      // 墙面浅凸青砖壁柱分割线（还原 01 实景照粉墙立面竖向柱影）
      d.box(1.18, 0.28, midZ - 0.08, 1.38, 3.54, midZ + 0.08, XY.WOOD_DARK);
      // 实景 01/02 暗枣红木步步锦镂空花窗（配青砖折角窗框，清雅沉稳）
      for (const wc of [c1, c2]) {
        d.stepWindow({
          x: 1.15, z: wc, y0: 1.48, y1: 2.90, span: hw * 2 - 0.06,
          axis: 'z', frameHex: XY.GRAY_BRICK_D, muntinHex: XY.RED_D, depth: 0.34, muntinThick: 0.065,
        });
      }
      registerBox(collider, ox, 2, oz, 0.85, 0.28, zStart, 1.42, 3.75, zEnd);
    }

    // 中央门洞（z∈[-2.1, 2.1]，1:1 还原 01/02 东门实景：四根素雅青石方柱 + 全敞口通透门洞 + 暗枣红额枋与镂空花格，不加宫灯/门扇！）
    for (const px of [-1.18, 1.18]) {
      for (const pz of [-1.96, 1.96]) {
        // 素雅青石小柱础 + 细长青石方柱（还原 01_东门正面_金棻匾与石碣.jpg）
        d.box(px - 0.17, 0.28, pz - 0.17, px + 0.17, 0.46, pz + 0.17, XY.STONE_D);
        d.box(px - 0.13, 0.46, pz - 0.13, px + 0.13, 4.46, pz + 0.13, XY.STONE_COL);
        registerBox(collider, ox, 2, oz, px - 0.16, 0.28, pz - 0.16, px + 0.16, 4.45, pz + 0.16);
      }
      // 门楼暗枣红额枋 + 两侧精致镂空步步锦花格与雀替
      d.box(px - 0.10, 3.56, -1.84, px + 0.10, 3.72, 1.84, XY.RED_D);
      d.box(px - 0.10, 4.26, -1.84, px + 0.10, 4.46, 1.84, XY.RED_D);
      for (const zc of [-1.42, 1.42]) {
        d.box(px - 0.035, 3.72, zc - 0.36, px + 0.035, 4.26, zc - 0.30, XY.RED_D);
        d.box(px - 0.035, 3.72, zc + 0.30, px + 0.035, 4.26, zc + 0.36, XY.RED_D);
        d.box(px - 0.035, 3.96, zc - 0.36, px + 0.035, 4.02, zc + 0.36, XY.RED_D);
        d.box(px - 0.035, 3.72, zc - 0.03, px + 0.035, 4.26, zc + 0.03, XY.RED_D);
      }
      d.box(px - 0.055, 3.30, -1.82, px + 0.055, 3.56, -1.38, XY.RED_D);
      d.box(px - 0.055, 3.30, 1.38, px + 0.055, 3.56, 1.82, XY.RED_D);
    }
    // 东门内侧顶梁中央镂空红木花格（还原 02_东门内侧_假山障景.jpg 透过门洞望见假山的精巧层次）
    d.box(-1.22, 3.36, -0.95, -1.14, 3.56, -0.89, XY.RED_D);
    d.box(-1.22, 3.36, 0.89, -1.14, 3.56, 0.95, XY.RED_D);
    d.box(-1.22, 3.36, -0.95, -1.14, 3.42, 0.95, XY.RED_D);
    d.box(-1.22, 3.36, -0.03, -1.14, 3.56, 0.03, XY.RED_D);

    // 东门屋顶 + 外侧蓝绿点彩椽头
    addPaintedRafters(d, { x0: -1.45, z0: -10.3, x1: 1.45, z1: -2.2, y: 3.74, axis: 'z', step: 1.38, out: 0.34, onlyFront: '+x' });
    addPaintedRafters(d, { x0: -1.45, z0: 2.2, x1: 1.45, z1: 10.3, y: 3.74, axis: 'z', step: 1.38, out: 0.34, onlyFront: '+x' });
    addPaintedRafters(d, { x0: -1.65, z0: -2.1, x1: 1.65, z1: 2.1, y: 4.46, axis: 'z', step: 1.05, out: 0.40, onlyFront: '+x' });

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

    // 2) 门外北侧 1909 罗正钧篆书「遐园」卧式石碣 + 南侧深褐斜面景区导览牌 + 门外两侧低矮花境
    d.box(2.74, 0.06, -5.42, 3.24, 0.38, -4.90, XY.STONE_D);
    d.box(2.74, 0.06, -3.80, 3.24, 0.38, -3.28, XY.STONE_D);
    d.box(2.70, 0.38, -5.58, 3.28, 1.50, -3.12, XY.STELE_STONE);
    d.box(2.67, 1.50, -5.62, 3.31, 1.60, -3.08, XY.STONE_L);
    registerBox(collider, ox, 2, oz, 2.7, 0.0, -5.65, 3.28, 1.65, -3.05);

    // 景区深褐木质斜面导览牌（还原 01 实景门外左侧解说牌）
    d.box(2.58, 0.06, 3.76, 2.94, 0.88, 5.04, 0x3b241d);
    d.box(2.52, 0.88, 3.66, 3.06, 1.44, 5.14, 0x4b2f26);
    d.box(2.96, 0.94, 3.74, 3.09, 1.38, 5.06, 0xe2d4ba);
    // 东门外石灯笼与绿篱灌木球
    d.stoneLantern(3.85, 0.06, -6.4, gd, 0.95);
    d.stoneLantern(3.85, 0.06, 6.4, gd, 0.95);
    d.shrubBall(2.2, 0.06, -7.8, 0.72, 0.56, 0.72, XY.HEDGE, XY.HEDGE_L);
    d.shrubBall(2.2, 0.06, 7.8, 0.68, 0.54, 0.68, XY.HEDGE, XY.HEDGE_L);

    // 3) 遐东临湖敞廊（朱红廊柱 + 镂空雅翠挂落 + 悬挑暖石条凳 + 沿廊宫灯，彻底告别灰水泥柱！）
    addGallerySegment(b, d, gd, ox, oz, {
      x0: -1.35, z0: 151.2 - oz, x1: 1.35, z1: -10.5, openSide: 'both', wallLeft: false,
      postStep: 3.0, colHex: XY.RED, beamHex: XY.RED_D, trimHex: XY.JADE, floorFn: slabTex,
      eaveY: 3.18, ridgeY: 4.05, bench: true, lanterns: true,
    });
    // 东北拐角临湖敞廊（在浩然亭 Z=151.2..153.9 处折向西，直通浩然亭东台阶！）
    addGallerySegment(b, d, gd, ox, oz, {
      x0: -320.2 - ox, z0: 151.2 - oz, x1: -1.35, z1: 153.9 - oz, openSide: 'both', wallLeft: false,
      postStep: 3.0, colHex: XY.RED, beamHex: XY.RED_D, trimHex: XY.JADE, floorFn: slabTex,
      eaveY: 3.18, ridgeY: 4.05, bench: true, lanterns: true,
    });
    b.mBox(-321.5 - ox, -0.4, 151.2 - oz, -319.8 - ox, 0.22, 153.9 - oz, slabTex);
    registerBox(collider, ox, 2, oz, -321.5 - ox, -0.4, 151.2 - oz, -319.8 - ox, 0.22, 153.9 - oz);

    addGallerySegment(b, d, gd, ox, oz, {
      x0: -1.35, z0: 10.5, x1: 1.35, z1: 223 - oz, openSide: 'both', wallLeft: false,
      postStep: 3.0, colHex: XY.RED, beamHex: XY.RED_D, trimHex: XY.JADE, floorFn: slabTex,
      eaveY: 3.18, ridgeY: 4.05, bench: true, lanterns: true,
    });
    addGallerySegment(b, d, gd, ox, oz, {
      x0: -7.5, z0: 223 - oz, x1: -4.9, z1: 246 - oz, openSide: 'west',
      colHex: XY.RED, trimHex: XY.JADE, eaveY: 3.18, ridgeY: 4.05, bench: true, lanterns: true,
    });
    addGallerySegment(b, d, gd, ox, oz, {
      x0: -4.9, z0: 223 - oz, x1: 1.35, z1: 225.6 - oz, openSide: 'south',
      colHex: XY.RED, trimHex: XY.JADE, eaveY: 3.18, ridgeY: 4.05, bench: false,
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

    // 4) 迎门瘦透太湖石主假山（暖象牙石灰岩多峰叠翠，进门藏幽障景，左右曲径绕山入园，满足 (-324.5, 5.0, 194.5) 实心！）
    b.taihuRockery([
      { x: -11.5, y0: 0, z: 0.5, rx: 2.0, rz: 1.9, h: 5.2 },
      { x: -10.0, y0: 0, z: -1.6, rx: 1.35, rz: 1.25, h: 3.7 },
      { x: -13.0, y0: 0, z: -3.0, rx: 1.55, rz: 1.45, h: 4.1 },
      { x: -10.2, y0: 0, z: 3.3, rx: 1.5, rz: 1.4, h: 3.9 },
      { x: -12.8, y0: 0, z: 5.4, rx: 1.4, rz: 1.3, h: 3.2 },
      { x: -17.5, y0: 0, z: 18.0, rx: 2.6, rz: 2.5, h: 3.1 },
    ], TAIHU_PAL, 17);
    // 门内假山群翠竹掩映 + 假山石缝苍翠灌木球 + 庭院石灯笼（进门即见“竹影叠翠奇石”！）
    d.bambooClump(-8.4, 0.0, -4.0, 13, 3, 4.6);
    d.bambooClump(-8.6, 0.0, 5.2, 29, 3, 4.4);
    d.bambooClump(-15.2, 0.0, -1.6, 43, 3, 4.8);
    d.bambooClump(-15.5, 0.0, 4.8, 47, 3, 4.2);
    for (const [sx, sy, sz, r] of [
      [-8.5, 0.0, -2.0, 0.78], [-8.4, 0.0, 3.2, 0.72], [-12.2, 2.2, -2.6, 0.65],
      [-12.0, 1.8, 4.4, 0.68], [-15.8, 0.0, 15.2, 0.92], [-19.5, 0.6, 19.8, 0.85],
    ]) {
      d.shrubBall(sx, sy, sz, r, r * 0.78, r, XY.HEDGE, XY.HEDGE_L);
    }
    d.stoneLantern(-4.2, 0.0, -2.8, gd, 0.88);
    d.stoneLantern(-4.2, 0.0, 2.9, gd, 0.88);
    registerBox(collider, ox, 2, oz, -13.6, 0, -3.8, -9.2, 4.3, 4.2);
    registerBox(collider, ox, 2, oz, -21.0, 0, 14.0, -14.0, 2.3, 22.5);

    // 5) 粉墙黛瓦北墙（水门瓦顶补齐并在 X=-330.2 自然收尾让出浩然亭山麓）+ 南墙月洞门 + 西南角闭环墙
    const addGardenWall = (wx0, wx1, wz) => {
      const lx0 = wx0 - ox, lx1 = wx1 - ox, lz = wz - oz;
      b.mBox(lx0, -0.6, lz - 0.18, lx1, 0.72, lz + 0.18, brickTex);
      b.mBox(lx0, 0.72, lz - 0.16, lx1, 2.55, lz + 0.16, wallTex);
      b.pitchedRoof({
        x0: lx0, z0: lz - 0.28, x1: lx1, z1: lz + 0.28,
        eaveY: 2.55, ridgeY: 2.90, axis: 'x',
        tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.ROOF_D, eaveTrimHex: null,
      });
      registerBox(collider, ox, 2, oz, lx0, 0, lz - 0.24, lx1, 2.95, lz + 0.24);
    };
    // 北墙西段闭合（X=-418.2..-378.4 贴合抱璧堂西山墙 + 3 扇真掏洞暗枣红步步锦花窗 + 墙根翠灌）
    addGardenWall(-418.2, -378.4, 149);
    for (const wx of [-408.0, -398.0, -388.0]) {
      const lx = wx - ox, lz = 149 - oz;
      b.mDel(lx - 0.62, 1.24, lz - 0.30, lx + 0.62, 2.18, lz + 0.30);
      d.stepWindow({
        x: lx, z: lz, y0: 1.24, y1: 2.18, span: 1.22,
        axis: 'x', frameHex: XY.GRAY_BRICK_D, muntinHex: XY.RED_D, depth: 0.38, muntinThick: 0.062,
      });
      d.shrubBall(lx + 2.6, 0.0, lz - 0.95, 0.68, 0.54, 0.62, XY.HEDGE, XY.HEDGE_L);
    }
    {
      const lx = -418.0 - ox, lz0 = 149.0 - oz, lz1 = 156.4 - oz;
      b.mBox(lx - 0.18, -0.6, lz0, lx + 0.18, 0.72, lz1, brickTex);
      b.mBox(lx - 0.16, 0.72, lz0, lx + 0.16, 2.55, lz1, wallTex);
      b.pitchedRoof({
        x0: lx - 0.28, z0: lz0, x1: lx + 0.28, z1: lz1,
        eaveY: 2.55, ridgeY: 2.90, axis: 'z',
        tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.ROOF_D, eaveTrimHex: null,
      });
      registerBox(collider, ox, 2, oz, lx - 0.24, 0, lz0, lx + 0.24, 2.95, lz1);
    }
    // 遐园北门两侧粉墙黛瓦翼墙（直抵北门亭柱，与东门同款勒脚青石压顶线脚 + 真掏洞暗枣红步步锦花窗）
    addGardenWall(-359.6, -346.3, 149);
    addGardenWall(-342.7, -336.5, 149);
    // 遐园北门（世界中心 X=-344.5, Z=149.0 -> 局部 nx=-31.5, nz=-45.0，按实景东门同款形制重塑：
    //   起脊单间小门亭 + 四根素雅青石方柱 + 全敞口通透门洞 + 暗枣红额枋镂空花格 + 蓝绿点彩椽头 + 白底绿字「遐园」匾！）
    {
      const nx = -31.5, nz = -45.0;
      const halfCol = 1.72;
      const halfDepth = 1.08;

      // 门台石基 + 南北青石踏步
      b.mBox(nx - 2.25, -2.0, nz - 1.35, nx + 2.25, 0.24, nz + 1.35, slabTex);
      b.mBox(nx - 2.05, -2.0, nz - 2.05, nx + 2.05, 0.14, nz - 1.35, XY.STONE_D);
      b.mBox(nx - 2.05, -2.0, nz + 1.35, nx + 2.05, 0.14, nz + 2.05, XY.STONE_D);
      registerBox(collider, ox, 2, oz, nx - 2.25, -2.0, nz - 2.05, nx + 2.25, 0.24, nz + 2.05);

      // 四根素雅青石方柱 + 暗枣红额枋与两侧步步锦花格（与东门完全统一，门洞净宽 3.16m、净高 3.3m 全敞通透！）
      for (const pz of [nz - halfDepth, nz + halfDepth]) {
        for (const px of [nx - halfCol, nx + halfCol]) {
          d.box(px - 0.17, 0.24, pz - 0.17, px + 0.17, 0.44, pz + 0.17, XY.STONE_D);
          d.box(px - 0.13, 0.44, pz - 0.13, px + 0.13, 4.14, pz + 0.13, XY.STONE_COL);
          registerBox(collider, ox, 2, oz, px - 0.16, 0.24, pz - 0.16, px + 0.16, 4.14, pz + 0.16);
        }
        // 上下暗枣红额枋
        d.box(nx - halfCol + 0.10, 3.30, pz - 0.10, nx + halfCol - 0.10, 3.46, pz + 0.10, XY.RED_D);
        d.box(nx - halfCol + 0.10, 3.96, pz - 0.10, nx + halfCol - 0.10, 4.14, pz + 0.10, XY.RED_D);
        // 匾额左右暗枣红镂空步步锦花格
        for (const xc of [nx - 1.28, nx + 1.28]) {
          d.box(xc - 0.34, 3.46, pz - 0.035, xc - 0.28, 3.96, pz + 0.035, XY.RED_D);
          d.box(xc + 0.28, 3.46, pz - 0.035, xc + 0.34, 3.96, pz + 0.035, XY.RED_D);
          d.box(xc - 0.34, 3.68, pz - 0.035, xc + 0.34, 3.74, pz + 0.035, XY.RED_D);
          d.box(xc - 0.03, 3.46, pz - 0.035, xc + 0.03, 3.96, pz + 0.035, XY.RED_D);
        }
        // 门柱内侧暗枣红雀替
        d.box(nx - halfCol + 0.12, 3.06, pz - 0.055, nx - halfCol + 0.54, 3.30, pz + 0.055, XY.RED_D);
        d.box(nx + halfCol - 0.54, 3.06, pz - 0.055, nx + halfCol - 0.12, 3.30, pz + 0.055, XY.RED_D);
      }
      // 门亭两侧穿枋连接南北石柱 + 内侧中央镂空小花格
      for (const s of [-1, 1]) {
        const px = nx + s * halfCol;
        d.box(px - 0.09, 3.86, nz - halfDepth, px + 0.09, 4.08, nz + halfDepth, XY.RED_D);
      }
      d.box(nx - 0.90, 3.12, nz + halfDepth - 0.03, nx - 0.84, 3.30, nz + halfDepth + 0.03, XY.RED_D);
      d.box(nx + 0.84, 3.12, nz + halfDepth - 0.03, nx + 0.90, 3.30, nz + halfDepth + 0.03, XY.RED_D);
      d.box(nx - 0.90, 3.12, nz + halfDepth - 0.03, nx + 0.90, 3.18, nz + halfDepth + 0.03, XY.RED_D);
      d.box(nx - 0.03, 3.12, nz + halfDepth - 0.03, nx + 0.03, 3.30, nz + halfDepth + 0.03, XY.RED_D);

      // 檐口蓝绿点彩椽头（南北两面，呼应东门实景 03 檐口细节！）
      addPaintedRafters(d, { x0: nx - 1.95, z0: nz - 1.25, x1: nx + 1.95, z1: nz + 1.25, y: 4.14, axis: 'x', step: 0.78, out: 0.32 });

      // 翼墙勒脚青石压顶线脚 + 墙面竖向壁柱分割（与东门三开间粉墙如出一辙）
      d.box(-359.6 - ox, 0.70, nz - 0.22, -346.3 - ox, 0.78, nz + 0.22, XY.STONE);
      d.box(-342.7 - ox, 0.70, nz - 0.22, -336.5 - ox, 0.78, nz + 0.22, XY.STONE);
      d.box(-353.2 - ox - 0.07, 0.10, nz - 0.22, -353.2 - ox + 0.07, 2.52, nz + 0.22, XY.WOOD_DARK);

      // 门屋两侧粉墙上的真掏洞暗枣红步步锦花窗（东翼 1 扇 + 西翼 2 扇，与东门同制同色！）
      for (const [wx, wspan] of [[-355.8, 1.32], [-350.6, 1.32], [-339.6, 1.32]]) {
        const lx = wx - ox;
        b.mDel(lx - wspan * 0.5, 1.18, nz - 0.32, lx + wspan * 0.5, 2.18, nz + 0.32);
        d.stepWindow({
          x: lx, z: nz, y0: 1.18, y1: 2.18, span: wspan,
          axis: 'x', frameHex: XY.GRAY_BRICK_D, muntinHex: XY.RED_D, depth: 0.40, muntinThick: 0.065,
        });
      }
      // 墙根修剪灌木球与临湖翠竹（不放红灯笼/石灯笼，保持东门同款清雅书院气韵）
      for (const lx of [nx - 5.2, nx - 10.6, nx + 5.0]) {
        d.shrubBall(lx, 0.0, nz - 0.95, 0.72, 0.56, 0.65, XY.HEDGE, XY.HEDGE_L);
      }
      d.bambooClump(nx - 7.8, 0.0, nz - 1.0, 101, 2, 3.9);
      d.bambooClump(nx + 7.2, 0.0, nz - 1.0, 107, 2, 3.8);

      // 单间起脊小青瓦悬山门亭顶（高于两翼矮墙，飞檐微翘，与东门门屋轮廓一致！）
      b.pitchedRoof({
        x0: nx - 2.35, z0: nz - 1.65, x1: nx + 2.35, z1: nz + 1.65,
        eaveY: 4.16, ridgeY: 5.26, axis: 'x', hip: false,
        tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, gableHex: XY.RED_D,
        eaveTrimHex: null, upturn: 0.24,
      });
      registerBox(collider, ox, 2, oz, nx - 2.25, 3.95, nz - 1.55, nx + 2.25, 5.26, nz + 1.55);
    }
    // 玉带河北出口真正圆拱青砖水门（彻底告别悬空矩形断墙！半圆石拱券 + 两侧厚实砖垛 + 拱券勾边 + 岸边翠灌）
    {
      const lx0 = -336.5 - ox, lx1 = -330.2 - ox, lz = 149 - oz;
      const cxA = (lx0 + lx1) * 0.5; // 拱心
      const archR = 1.68;
      const ix0 = b.toIdx(lx0), ix1 = b.toIdx(lx1);
      const iy0 = b.toIdx(-0.8), iy1 = b.toIdx(2.55);
      const iz0 = b.toIdx(lz - 0.20), iz1 = b.toIdx(lz + 0.20);
      for (let ix = ix0; ix <= ix1; ix++) {
        const wx = ix * b.unit;
        for (let iy = iy0; iy <= iy1; iy++) {
          const wy = iy * b.unit;
          const inArchHole = wy < 1.68 && Math.hypot(wx - cxA, wy - 0.05) < archR;
          if (inArchHole) continue;
          const isRing = wy < 2.05 && Math.hypot(wx - cxA, wy - 0.05) <= archR + 0.34;
          const hex = isRing ? XY.STONE_D : (wy < 0.72 ? XY.GRAY_BRICK : XY.WALL_W);
          b.box(ix, iy, iz0, ix, iy, iz1, hex);
        }
      }
      // 精致半圆拱券石勾边 + 两侧青砖端柱垛
      for (let k = 0; k < 8; k++) {
        const a0 = (k / 8) * Math.PI, a1 = ((k + 1) / 8) * Math.PI;
        const p0 = [cxA - Math.cos(a0) * (archR + 0.05), 0.08 + Math.sin(a0) * (archR + 0.05), lz - 0.22];
        const p1 = [cxA - Math.cos(a1) * (archR + 0.05), 0.08 + Math.sin(a1) * (archR + 0.05), lz - 0.22];
        d.rod(p0, p1, 0.065, (k & 1) ? XY.STONE_L : XY.STONE_D, 4);
      }
      d.box(lx1 - 0.42, -0.6, lz - 0.28, lx1 + 0.06, 2.60, lz + 0.28, XY.GRAY_BRICK);
      d.shrubBall(lx1 - 0.35, 0.0, lz - 0.95, 0.72, 0.58, 0.65, XY.HEDGE, XY.HEDGE_L);
      b.pitchedRoof({
        x0: lx0, z0: lz - 0.28, x1: lx1 + 0.08, z1: lz + 0.28,
        eaveY: 2.55, ridgeY: 2.90, axis: 'x',
        tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.ROOF_D, eaveTrimHex: null,
      });
      registerBox(collider, ox, 2, oz, lx0, 1.55, lz - 0.24, lx1, 2.95, lz + 0.24);
    }

    // 南墙东西两段 + 中央月洞门拱顶（Z=247）
    addGardenWall(-398.2, -369.5, 247);
    addGardenWall(-364.5, -317, 247);
    {
      const lx0 = -369.5 - ox, lx1 = -364.5 - ox, lz = 247 - oz;
      b.mBox(lx0, 2.15, lz - 0.16, lx1, 2.55, lz + 0.16, wallTex);
      b.pitchedRoof({
        x0: lx0, z0: lz - 0.28, x1: lx1, z1: lz + 0.28,
        eaveY: 2.55, ridgeY: 2.90, axis: 'x',
        tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.ROOF_D, eaveTrimHex: null,
      });
      registerBox(collider, ox, 2, oz, lx0, 2.15, lz - 0.24, lx1, 2.95, lz + 0.24);
    }
    // 西南角闭环园墙（世界 X=-398.0, Z=[228, 247]）
    {
      const lx = -398.0 - ox, lz0 = 228.0 - oz, lz1 = 247.0 - oz;
      b.mBox(lx - 0.18, -0.6, lz0, lx + 0.18, 0.72, lz1, brickTex);
      b.mBox(lx - 0.16, 0.72, lz0, lx + 0.16, 2.55, lz1, wallTex);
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
      eastGateSign.position.set(1.44, 3.98, 0.0);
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
        title: '遐园', subtitle: '', width: 1.88, height: 0.72,
        bgColor: '#f2eee4', borderColor: '#6d231c', textColor: '#1a6542', seal: '',
      });
      northGateSign.position.set(-31.5, 3.71, -46.22);
      northGateSign.rotation.y = Math.PI;
      grp.add(northGateSign);
    }, 2.45, d, gd);
  }

  // =========================================================================
  // 7D) 金丝榭 28 间碑刻拓片长廊 + 玉佩纤细红栏拱桥 + 中轴石桥 + 平拱桥 + 玉带河阶梯石岸
  // =========================================================================
  {
    const b = new FineVox(XY_UNIT);
    const g = new FineVox(XY_UNIT);
    const d = new DecorBuilder();
    const gd = new DecorBuilder();
    const ox = -396, oz = 204;

    // 1) 金丝榭长廊（局部 x∈[-2.2, 1.0], z∈[-30, 24]）
    b.mBox(-2.25, -2.0, -30.0, 1.05, 0.12, 24.0, slabTex);
    registerBox(collider, ox, 2, oz, -2.25, -2.0, -30.0, 1.05, 0.12, 24.0);

    // 收集碑刻点位（随后挂高清青墨石书法拓片碑，告别死灰方块）
    const steleSpots = [];
    const windowShapes = ['octagon', 'begonia', 'fan'];
    let winIdx = 0;

    // 博艺/风雅月洞门区间 z∈[-3.1, 4.1]（保证 (-397.5, 3.1, 204.5) 畅通！）
    const addJinsiWestWall = (z0, z1) => {
      b.mBox(-2.16, 0.12, z0, -1.84, 0.92, z1, brickTex);
      // 勒脚青石压顶线脚
      d.box(-2.20, 0.88, z0, -1.80, 0.96, z1, XY.STONE);
      b.mBox(-2.14, 0.92, z0, -1.86, 3.12, z1, wallTex);
      registerBox(collider, ox, 2, oz, -2.2, 0.12, z0, -1.8, 3.2, z1);

      // 青石精雕碑框 + 异形漏窗（海棠/八角/扇形）交替排布
      for (let wz = z0 + 3.2; wz < z1 - 2.4; wz += 6.6) {
        // 碑框青石贴边（凹槽待挂高清碑刻拓片）
        d.box(-1.87, 1.18, wz - 0.86, -1.78, 2.52, wz + 0.86, XY.STONE_D);
        d.box(-1.82, 1.24, wz - 0.80, -1.75, 2.46, wz + 0.80, XY.STELE_TEXT);
        steleSpots.push(wz);
        if (wz + 3.3 < z1 - 1.4 && (winIdx % 2 === 0)) {
          const lz = wz + 3.3;
          b.mDel(-2.20, 1.56, lz - 0.44, -1.80, 2.44, lz + 0.44);
          d.ornateWindow({
            x: -1.96, z: lz, cy: 2.02, r: 0.48, axis: 'z',
            frameHex: XY.GRAY_BRICK_D, innerHex: XY.STONE_D,
            shape: windowShapes[(winIdx >> 1) % windowShapes.length],
          });
        }
        winIdx++;
      }
    };
    addJinsiWestWall(-30.0, -3.1);
    addJinsiWestWall(4.1, 24.0);

    // 真实青砖圆形「风雅」月洞门：圆洞、石匾、两侧碑刻全部同轴（世界 X=-398.0 / Z=204.5，(-397.5, 3.1, 204.5) 畅通）
    {
      const cz = 0.5, cy = 1.48, R = 1.36;
      const iz0 = b.toIdx(cz - 3.6), iz1 = b.toIdx(cz + 3.6);
      const iy0 = b.toIdx(0.12), iy1 = b.toIdx(3.55);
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
      // 精细立砌青砖圆券线脚（12 段弧线描边，圆润雅致且轻量）
      const arcSegs = 12;
      for (let i = 0; i < arcSegs; i++) {
        const a0 = -Math.PI * 0.62 + (i / arcSegs) * Math.PI * 1.24;
        const a1 = -Math.PI * 0.62 + ((i + 1) / arcSegs) * Math.PI * 1.24;
        const p0 = [-1.80, cy + Math.cos(a0) * (R + 0.04), cz + Math.sin(a0) * (R + 0.04)];
        const p1 = [-1.80, cy + Math.cos(a1) * (R + 0.04), cz + Math.sin(a1) * (R + 0.04)];
        d.rod(p0, p1, 0.06, (i & 1) ? XY.GRAY_BRICK_D : XY.STONE_D, 4);
      }
      // 两侧对称精雕石碑框
      for (const s of [-1, 1]) {
        const pz = cz + s * 2.6;
        d.box(-1.88, 1.16, pz - 0.84, -1.78, 2.56, pz + 0.84, XY.STONE_D);
        d.box(-1.83, 1.24, pz - 0.76, -1.75, 2.48, pz + 0.76, XY.STELE_TEXT);
      }
      // 洞上青石匾框
      d.box(-2.02, 2.86, cz - 0.76, -1.68, 3.48, cz + 0.76, XY.STONE_D);
      registerBox(collider, ox, 2, oz, -2.2, 0.12, cz - 3.6, -1.8, 3.50, cz - 1.0);
      registerBox(collider, ox, 2, oz, -2.2, 0.12, cz + 1.0, -1.8, 3.50, cz + 3.6);
      registerBox(collider, ox, 2, oz, -2.2, 2.70, cz - 1.0, -1.8, 3.50, cz + 1.0);
    }
    // 月洞门西侧青石板小院、中心太湖石假山与两侧登阶（拉满“移步换景”框景诗意！）
    b.mBox(-6.6, -0.5, -3.1, -2.2, 0.12, 4.1, slabTex);
    registerBox(collider, ox, 2, oz, -6.6, -0.5, -3.1, -2.2, 0.12, 4.1);
    for (const [sz0, sz1] of [[-2.7, -1.3], [2.3, 3.7]]) {
      for (let k = 0; k < 5; k++) {
        const sx1 = -5.6 - 0.42 * k, sx0 = sx1 - 0.42;
        const top = 0.36 + 0.24 * k;
        b.mBox(sx0, 0.0, sz0, sx1, top, sz1, k % 2 ? XY.STONE_L : XY.STONE_D);
        registerBox(collider, ox, 2, oz, sx0, -0.5, sz0, sx1, top, sz1);
      }
    }
    b.mBox(-8.8, -0.5, -2.8, -7.7, 1.32, 3.8, XY.STONE_D);
    registerBox(collider, ox, 2, oz, -8.8, -0.5, -2.8, -7.7, 1.32, 3.8);
    b.taihuRockery([
      { x: -6.8, y0: 0.12, z: 0.5, rx: 1.15, rz: 1.25, h: 2.85 },
      { x: -6.1, y0: 0.12, z: -0.85, rx: 0.75, rz: 0.72, h: 1.45 },
      { x: -6.1, y0: 0.12, z: 1.85, rx: 0.75, rz: 0.72, h: 1.55 },
    ], TAIHU_PAL, 63);
    // 风雅洞内院翠竹 + 石灯笼 + 假山灌木球
    d.bambooClump(-7.6, 0.12, -2.1, 83, 2, 3.6);
    d.bambooClump(-7.6, 0.12, 3.1, 89, 2, 3.5);
    d.shrubBall(-5.4, 0.12, -1.5, 0.46, 0.40, 0.46, XY.HEDGE, XY.HEDGE_L);
    d.shrubBall(-5.4, 0.12, 2.5, 0.46, 0.40, 0.46, XY.HEDGE, XY.HEDGE_L);
    d.stoneLantern(-4.6, 0.12, -2.3, gd, 0.78);
    registerBox(collider, ox, 2, oz, -7.8, 0.12, -1.1, -5.8, 2.9, 2.1);

    // 金丝榭东侧：纤细暗朱廊柱 + 镂空雅绿挂落 + 通长悬挑青石条凳（配竖石腿！）+ 露明木椽 + 红木宫灯
    const bayStep = 2.25;
    const bayCount = Math.round(54.0 / bayStep);
    // 悬挑青石长凳分南北两段通长铺设（避开风雅月洞门轴口 z∈[-1.0, 2.0]，仅 2 盒极省面！）
    d.box(0.58, 0.46, -28.0, 1.04, 0.54, -1.1, XY.STONE_L);
    d.box(0.58, 0.46, 2.1, 1.04, 0.54, 23.8, XY.STONE_L);
    for (let i = 0; i <= bayCount; i++) {
      const pz = -30.0 + (54.0 * i) / bayCount;
      d.box(0.69, 0.12, pz - 0.13, 0.95, 0.24, pz + 0.13, XY.STONE_D);
      d.box(0.73, 0.24, pz - 0.09, 0.91, 3.06, pz + 0.09, XY.RED);
      if (i < bayCount) {
        const nz = -30.0 + (54.0 * (i + 1)) / bayCount;
        const mz = (pz + nz) * 0.5;
        if (i % 2 === 0) d.box(-1.88, 2.96, pz - 0.05, 0.86, 3.08, pz + 0.05, XY.WOOD_DARK);
        if (i % 4 === 1 && (mz < -2.2 || mz > 3.2)) {
          d.palaceLantern(-0.55, 3.04, mz, gd);
        }
        if (pz > -28.0 && (mz < -1.0 || mz > 2.0)) {
          d.box(0.70, 0.12, mz - 0.06, 0.94, 0.46, mz + 0.06, XY.STONE_D);
        }
      }
    }
    d.box(0.74, 2.88, -30.0, 0.90, 3.10, 24.0, XY.RED_D);
    d.gualuo({
      x0: 0.82, z0: -30.0, x1: 0.82, z1: 24.0, y0: 2.54, y1: 2.88,
      axis: 'z', frameHex: XY.RED_D, accentHex: XY.JADE, bayStep,
    });
    b.pitchedRoof({
      x0: -2.45, z0: -30.2, x1: 1.35, z1: 24.2,
      eaveY: 3.14, ridgeY: 4.18, axis: 'z', juanpeng: true,
      tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE, eaveTrimHex: null,
    });
    registerBox(collider, ox, 2, oz, -2.18, 3.12, -30.2, 0.98, 4.25, 24.2);

    // 廊外层次绿篱 + 圆润灌木球 + 临溪翠竹点缀（还原 11 实景廊外绿意）
    for (const [hz0, hz1] of [[-26.5, -2.2], [2.5, 16.5]]) {
      b.mBox(1.35, 0.0, hz0, 2.25, 0.46, hz1, XY.HEDGE);
      b.mBox(1.42, 0.46, hz0 + 0.08, 2.18, 0.62, hz1 - 0.08, XY.HEDGE_L);
    }
    for (const sz of [-24.0, -10.0, 4.0, 15.5]) {
      d.shrubBall(2.45, 0.0, sz, 0.52, 0.44, 0.52, XY.HEDGE, XY.HEDGE_L);
    }
    d.bambooClump(2.6, 0.0, -14.2, 53, 2, 3.9);
    d.bambooClump(2.6, 0.0, 8.8, 59, 2, 3.8);

    // 2) 玉佩桥（单孔圆弧条石拱 + 精细放射拱券勾边 + 极纤细朱红三横杆木栏 + 雕花石望柱，测试拱顶 y=4.0）
    b.archBridge({
      cx: 8.5, cz: -29.5, span: 10.6, archSpan: 4.8, width: 2.55,
      baseY: 0.0, archRise: 2.35, deckApexY: 4.02, axis: 'x',
      stoneA: XY.STONE, stoneB: XY.STONE_D, capHex: XY.STONE_L,
      railHex: null,
    });
    // 用 DecorBuilder 沿精确拱券弧线精雕：浅花岗岩望柱 + 纤细 3cm 三横杆朱红木栏 + 券石线条（还原 09 实景照！）
    {
      const cxB = 8.5, czB = -29.5, halfSp = 5.3, halfW = 1.24, apex = 4.02;
      const deckY = (x) => apex * Math.cos(Math.min(1, Math.abs(x - cxB) / halfSp) * Math.PI * 0.5);
      // 桥两侧圆弧拱券石压边（8 段精致放射券石）
      const archR = 2.42;
      for (const s of [-1, 1]) {
        const rz = czB + s * (halfW + 0.06);
        for (let k = 0; k < 8; k++) {
          const a0 = (k / 8) * Math.PI, a1 = ((k + 1) / 8) * Math.PI;
          const p0 = [cxB - Math.cos(a0) * archR, Math.sin(a0) * 2.38, rz];
          const p1 = [cxB - Math.cos(a1) * archR, Math.sin(a1) * 2.38, rz];
          d.rod(p0, p1, 0.075, (k & 1) ? XY.STONE_L : XY.STONE_D, 4);
        }
      }
      // 两侧精雕石望柱（6 根/侧）+ 三道极纤巧朱红横木栏（8 段平滑折线，极省面且丝毫不减纤巧感）
      const postXs = [-5.1, -3.1, -1.05, 1.05, 3.1, 5.1].map((dx) => cxB + dx);
      for (const s of [-1, 1]) {
        const rz = czB + s * halfW;
        for (const px of postXs) {
          const py = deckY(px);
          d.box(px - 0.095, py - 0.04, rz - 0.095, px + 0.095, py + 0.86, rz + 0.095, XY.STONE_L);
          d.box(px - 0.07, py + 0.86, rz - 0.07, px + 0.07, py + 0.96, rz + 0.07, XY.MARBLE);
        }
        const segs = 8;
        for (let k = 0; k < segs; k++) {
          const xA = cxB - 5.1 + (10.2 * k) / segs;
          const xB = cxB - 5.1 + (10.2 * (k + 1)) / segs;
          const yA = deckY(xA), yB = deckY(xB);
          for (const hOff of [0.24, 0.50, 0.76]) {
            d.rod([xA, yA + hOff, rz], [xB, yB + hOff, rz], 0.028, XY.RED, 4);
          }
        }
      }
      // 桥头石灯笼点亮水面倒影
      d.stoneLantern(14.5, 0.0, -31.2, gd, 0.82);
    }
    // 桥面碰撞：沿拱券余弦曲线切成 16 级台阶盒（级差 ≤0.30m，保持与测试点 (-387.5, 6.05, 174.5) 严格一致；拱洞下方按真实半圆券掏空供游泳/行舟穿行）
    {
      const x0 = 3.2, x1 = 13.8, nx = 16;
      for (let i = 0; i < nx; i++) {
        const lx0 = x0 + (x1 - x0) * i / nx;
        const lx1 = x0 + (x1 - x0) * (i + 1) / nx;
        const midX = (lx0 + lx1) * 0.5;
        const nd = Math.min(1, Math.abs(midX - 8.5) / 5.3);
        const top = 4.02 * Math.cos(nd * Math.PI * 0.5);
        const archRatio = Math.abs(midX - 8.5) / 2.4;
        const botY = archRatio < 1
          ? Math.min(top - 0.35, 2.35 * Math.sqrt(Math.max(0, 1 - archRatio * archRatio)))
          : -1.8;
        registerBox(collider, ox, 2, oz, lx0, botY, -30.8, lx1, top + 0.02, -28.2);
        registerBox(collider, ox, 2, oz, lx0, top, -30.8, lx1, top + 0.92, -30.55);
        registerBox(collider, ox, 2, oz, lx0, top, -28.45, lx1, top + 0.92, -28.2);
      }
    }

    // 3) 抱璧堂前中轴石桥（局部 (27.0, -37.5)，青灰花岗岩条石 + 精细望柱低石栏，测试拱顶 y=3.0）
    b.archBridge({
      cx: 27.0, cz: -37.5, span: 7.4, archSpan: 4.2, width: 3.4,
      baseY: 0.0, archRise: 1.55, deckApexY: 3.02, axis: 'z',
      stoneA: XY.STONE, stoneB: XY.STONE_D, capHex: XY.STONE_L, railHex: null,
    });
    {
      const cxB = 27.0, czB = -37.5, halfSp = 3.7, halfW = 1.66, apex = 3.02;
      const deckY = (z) => apex * Math.cos(Math.min(1, Math.abs(z - czB) / halfSp) * Math.PI * 0.5);
      for (const s of [-1, 1]) {
        const rx = cxB + s * halfW;
        for (const dz of [-3.4, -1.7, 0, 1.7, 3.4]) {
          const pz = czB + dz, py = deckY(pz);
          d.box(rx - 0.11, py - 0.04, pz - 0.11, rx + 0.11, py + 0.72, pz + 0.11, XY.STONE_L);
          d.box(rx - 0.08, py + 0.72, pz - 0.08, rx + 0.08, py + 0.82, pz + 0.08, XY.MARBLE);
        }
        for (let k = 0; k < 4; k++) {
          const zA = czB - 3.4 + (6.8 * k) / 4;
          const zB = czB - 3.4 + (6.8 * (k + 1)) / 4;
          d.rod([rx, deckY(zA) + 0.54, zA], [rx, deckY(zB) + 0.54, zB], 0.055, XY.STONE, 4);
        }
      }
    }
    registerBox(collider, ox, 2, oz, 25.3, -1.8, -41.2, 28.7, 1.45, -39.5);
    registerBox(collider, ox, 2, oz, 25.3, 1.6, -39.6, 28.7, 3.02, -35.4);
    registerBox(collider, ox, 2, oz, 25.3, -1.8, -35.5, 28.7, 1.45, -33.8);

    // 4) 玉带河平拱石小桥（局部 (8.5, 0.5)＝世界 z204.5，正对风雅月洞门轴线）
    b.archBridge({
      cx: 8.5, cz: 0.5, span: 8.6, archSpan: 3.6, width: 2.45,
      baseY: 0.0, archRise: 0.72, deckApexY: 1.10, axis: 'x',
      stoneA: XY.STONE, stoneB: XY.STONE_D, capHex: XY.STONE_L, railHex: null,
    });
    // 平拱桥精细青石低栏与望柱
    {
      const cxB = 8.5, czB = 0.5, halfSp = 4.3, halfW = 1.18, apex = 1.10;
      const deckY = (x) => apex * Math.cos(Math.min(1, Math.abs(x - cxB) / halfSp) * Math.PI * 0.5);
      for (const s of [-1, 1]) {
        const rz = czB + s * halfW;
        for (const dx of [-3.9, -1.95, 0, 1.95, 3.9]) {
          const px = cxB + dx, py = deckY(px);
          d.box(px - 0.09, py - 0.04, rz - 0.09, px + 0.09, py + 0.56, rz + 0.09, XY.STONE_L);
          d.box(px - 0.065, py + 0.56, rz - 0.065, px + 0.065, py + 0.64, rz + 0.065, XY.MARBLE);
        }
        for (let k = 0; k < 4; k++) {
          const xA = cxB - 3.9 + (7.8 * k) / 4;
          const xB = cxB - 3.9 + (7.8 * (k + 1)) / 4;
          d.rod([xA, deckY(xA) + 0.42, rz], [xB, deckY(xB) + 0.42, rz], 0.045, XY.STONE, 4);
        }
      }
    }
    b.mBox(1.05, -0.5, -0.85, 4.3, 0.12, 1.85, slabTex);
    registerBox(collider, ox, 2, oz, 1.05, -0.5, -0.85, 4.3, 0.12, 1.85);
    {
      const x0 = 4.2, x1 = 12.8, nx = 14;
      for (let i = 0; i < nx; i++) {
        const lx0 = x0 + (x1 - x0) * i / nx;
        const lx1 = x0 + (x1 - x0) * (i + 1) / nx;
        const midX = (lx0 + lx1) * 0.5;
        const nd = Math.min(1, Math.abs(midX - 8.5) / 4.3);
        const top = 1.10 * Math.cos(nd * Math.PI * 0.5);
        const archRatio = Math.abs(midX - 8.5) / 1.8;
        const botY = archRatio < 1
          ? Math.min(top - 0.30, 0.72 * Math.sqrt(Math.max(0, 1 - archRatio * archRatio)))
          : -1.8;
        registerBox(collider, ox, 2, oz, lx0, botY, -0.75, lx1, top + 0.02, 1.75);
        registerBox(collider, ox, 2, oz, lx0, top, -0.75, lx1, top + 0.52, -0.55);
        registerBox(collider, ox, 2, oz, lx0, top, 1.55, lx1, top + 0.52, 1.75);
      }
    }

    // 5) 玉带河错落花岗岩阶梯驳岸（条石错缝压顶 + 青苔风化下沿）
    for (const [rz0, rz1] of [[-26.5, -0.8], [1.8, 18.0]]) {
      b.mBox(5.25, -0.35, rz0, 6.15, 0.02, rz1, XY.STONE_D);
      b.mBox(5.20, 0.02, rz0, 5.95, 0.22, rz1, slabTex);
      b.mBox(6.15, -1.1, rz0, 6.45, -0.35, rz1, XY.STONE_MOSS);
      b.mBox(9.85, -0.35, rz0, 10.75, 0.02, rz1, XY.STONE_D);
      b.mBox(10.05, 0.02, rz0, 10.80, 0.22, rz1, slabTex);
      b.mBox(9.55, -1.1, rz0, 9.85, -0.35, rz1, XY.STONE_MOSS);
    }

    const steleCatalog = [
      { title: '前出师表', subtitle: '先帝创业未半而中道崩殂今天下三分益州疲弊此诚危急存亡之秋也然侍卫之臣不懈于内忠志之士忘身于外' },
      { title: '后出师表', subtitle: '先帝虑汉贼不两立王业不偏安故托臣以讨贼也以先帝之明量臣之才固知臣伐贼才弱敌强也' },
      { title: '遐园记', subtitle: '宣统元年罗正钧构筑山东图书馆于大明湖畔引泉入池叠石为山廊榭相望号济南第一庭院' },
      { title: '明湖诗刻', subtitle: '四面荷花三面柳一城山色半城湖清波照影亭台古玉带绕廊竹影疏' },
      { title: '山左金石', subtitle: '齐鲁文脉源远流长泰山刻石历下遗墨藏诸奎虚陈于金丝榭壁以贻后学' },
      { title: '济南名士', subtitle: '历下此亭古济南名士多海右风雅地泉声入清波书香漫明漪' },
    ];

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

      // 挂上真实的青墨石书法碑刻拓片（精选 4 方经典名碑，画质锐利且 GLB 轻盈）
      steleSpots.slice(0, 4).forEach((wz, idx) => {
        const meta = steleCatalog[idx % steleCatalog.length];
        const st = createSignboard({
          title: meta.title,
          subtitle: meta.subtitle,
          width: 1.52,
          height: 1.16,
          craft: 'stele',
          seal: '',
          emissiveIntensity: 0.04,
        });
        st.position.set(-1.72, 1.85, wz);
        st.rotation.y = Math.PI / 2;
        grp.add(st);
      });
    }, 2.45, d, gd);
  }

  // =========================================================================
  // 7E) 明漪舫（雕花汉白玉栏 + 细红木落地玻璃格扇 + 镂空翠绿挂落 + 室内书案）+ 荷塘石岸 + 读书堂放射青石中庭
  // =========================================================================
  {
    const b = new FineVox(XY_UNIT);
    const g = new FineVox(XY_UNIT);
    const d = new DecorBuilder();
    const gd = new DecorBuilder();
    const ox = -389, oz = 233;

    // 1) 明漪舫临水石台（局部 x∈[-5.0, 11.0], z∈[-5.0, 3.0]，错缝青石台面 + 精致雕花汉白玉栏）
    b.mBox(-5.2, -2.1, -5.2, 11.2, 0.42, 3.2, XY.STONE_D);
    b.mBox(-5.22, 0.34, -5.22, 11.22, 0.50, 3.22, slabTex);
    registerBox(collider, ox, 2, oz, -5.2, -2.1, -5.2, 11.2, 0.48, 3.2);

    // 精致镂空雕花汉白玉栏杆（彻底告别 35cm 粗白方砖，还原 07/08 实景！）
    d.marbleRail({
      x0: -4.95, z0: -5.0, x1: 10.95, z1: -5.0, y0: 0.50, height: 0.72, postStep: 2.0,
      stoneHex: XY.MARBLE, shadowHex: XY.STONE, gapRange: [0.305, 0.455],
    });
    d.marbleRail({ x0: -5.0, z0: -5.0, x1: -5.0, z1: -3.2, y0: 0.50, height: 0.72, postStep: 1.8, stoneHex: XY.MARBLE, shadowHex: XY.STONE });
    d.marbleRail({ x0: 11.0, z0: -5.0, x1: 11.0, z1: -3.2, y0: 0.50, height: 0.72, postStep: 1.8, stoneHex: XY.MARBLE, shadowHex: XY.STONE });
    registerBox(collider, ox, 2, oz, -5.0, 0.48, -5.15, -0.2, 1.25, -4.85);
    registerBox(collider, ox, 2, oz, 2.4, 0.48, -5.15, 11.0, 1.25, -4.85);

    // 跨北水池三联平直花岗岩石板桥
    for (const sx of [-0.05, 0.80, 1.65]) {
      b.mBox(sx, 0.24, -11.6, sx + 0.65, 0.48, -5.2, slabTex);
    }
    b.mBox(-0.2, -1.5, -12.3, 2.5, 0.42, -11.5, XY.STONE_D);
    registerBox(collider, ox, 2, oz, -0.1, 0.24, -12.3, 2.45, 0.48, -5.2);

    // 临水石台精雕汉白玉长条石凳（还原 07 实景左下石凳！）+ 角落庭院石灯笼 + 竹石点景
    d.box(6.4, 0.84, -4.35, 9.5, 0.94, -3.55, XY.MARBLE);
    d.box(6.65, 0.50, -4.22, 6.95, 0.84, -3.68, XY.STONE);
    d.box(9.05, 0.50, -4.22, 9.35, 0.84, -3.68, XY.STONE);
    d.stoneLantern(-4.5, 0.50, -4.45, gd, 0.82);
    d.stoneLantern(10.5, 0.50, -4.45, gd, 0.82);
    b.taihuRockery([
      { x: -3.5, y0: -1.0, z: -6.2, rx: 1.1, rz: 0.9, h: 1.8 },
      { x: 11.8, y0: -1.0, z: -4.8, rx: 1.0, rz: 0.9, h: 1.6 },
    ], TAIHU_PAL, 31);
    d.bambooClump(-5.8, 0.0, -3.2, 37, 2, 4.3);
    d.shrubBall(-3.8, 0.5, -5.7, 0.55, 0.44, 0.55, XY.HEDGE, XY.HEDGE_L);
    d.shrubBall(11.6, 0.4, -4.3, 0.58, 0.46, 0.58, XY.HEDGE, XY.HEDGE_L);

    // 2) 明漪舫舫身（细密青砖矮墙 + 纤巧朱红落地玻璃格扇 + 镂空翠绿几何挂落 + 蓝绿椽头 + 室内书案！）
    const addBoatBaseWall = (x0, z0, x1, z1) => {
      b.mBox(x0, 0.48, z0, x1, 1.32, z1, brickTex);
      d.box(x0 - 0.05, 1.30, z0 - 0.05, x1 + 0.05, 1.42, z1 + 0.05, XY.STONE_L);
    };
    addBoatBaseWall(-4.95, -3.05, -0.05, -2.75);
    addBoatBaseWall(2.25, -3.05, 10.95, -2.75);
    addBoatBaseWall(-4.95, 2.75, 10.95, 3.05);
    addBoatBaseWall(-4.95, -3.05, -4.65, 3.05);
    addBoatBaseWall(10.65, -3.05, 10.95, 3.05);

    // 纤巧落地红木玻璃格扇窗生成器（整面通长纱帘与横框 + 厘米级细红木竖棂 + 镂空翠绿挂落，省面且更平整！）
    const drawBoatWindowWall = (x0, z0, x1, z1, alongX, doorGap = null) => {
      const len = alongX ? (x1 - x0) : (z1 - z0);
      const step = 2.6;
      const bays = Math.max(1, Math.round(len / step));
      const putSpan = (a, c) => {
        if (c - a < 0.2) return;
        if (alongX) {
          d.box(a, 1.42, z0 - 0.02, c, 3.44, z0 + 0.02, XY.CURTAIN);
          gd.box(a + 0.16, 1.62, z0 - 0.032, c - 0.16, 3.24, z0 + 0.032, 0xffd785);
          d.box(a, 1.42, z0 - 0.055, c, 1.49, z0 + 0.055, XY.RED);
          d.box(a, 3.38, z0 - 0.055, c, 3.46, z0 + 0.055, XY.RED);
          d.box(a, 2.86, z0 - 0.045, c, 2.92, z0 + 0.045, XY.RED);
        } else {
          d.box(x0 - 0.02, 1.42, a, x0 + 0.02, 3.44, c, XY.CURTAIN);
          gd.box(x0 - 0.032, 1.62, a + 0.16, x0 + 0.032, 3.24, c - 0.16, 0xffd785);
          d.box(x0 - 0.055, 1.42, a, x0 + 0.055, 1.49, c, XY.RED);
          d.box(x0 - 0.055, 3.38, a, x0 + 0.055, 3.46, c, XY.RED);
          d.box(x0 - 0.045, 2.86, a, x0 + 0.045, 2.92, c, XY.RED);
        }
      };
      if (alongX) {
        d.box(x0, 3.84, z0 - 0.085, x1, 3.96, z0 + 0.085, XY.RED_D);
        if (doorGap) { putSpan(x0 + 0.08, doorGap[0] + 0.05); putSpan(doorGap[1] - 0.05, x1 - 0.08); }
        else putSpan(x0 + 0.08, x1 - 0.08);
      } else {
        d.box(x0 - 0.085, 3.84, z0, x0 + 0.085, 3.96, z1, XY.RED_D);
        putSpan(z0 + 0.08, z1 - 0.08);
      }
      for (let i = 0; i <= bays; i++) {
        const p = (alongX ? x0 : z0) + (len * i) / bays;
        if (alongX) d.box(p - 0.085, 0.50, z0 - 0.085, p + 0.085, 3.96, z0 + 0.085, XY.RED);
        else d.box(x0 - 0.085, 0.50, p - 0.085, x0 + 0.085, 3.96, p + 0.085, XY.RED);
        if (i < bays) {
          const pNext = (alongX ? x0 : z0) + (len * (i + 1)) / bays;
          const mid = (p + pNext) * 0.5;
          if (doorGap && mid >= doorGap[0] && mid <= doorGap[1]) continue;
          for (const f of [0.33, 0.67]) {
            const m = p + (pNext - p) * f;
            if (alongX) d.box(m - 0.024, 1.44, z0 - 0.052, m + 0.024, 3.44, z0 + 0.052, XY.RED);
            else d.box(x0 - 0.052, 1.44, m - 0.024, x0 + 0.052, 3.44, m + 0.024, XY.RED);
          }
        }
      }
      d.gualuo({
        x0, z0, x1, z1, y0: 3.46, y1: 3.84,
        axis: alongX ? 'x' : 'z', frameHex: XY.RED_D, accentHex: XY.JADE, bayStep: len / bays,
      });
    };
    drawBoatWindowWall(-4.8, -2.9, 10.8, -2.9, true, [-0.1, 2.3]);
    drawBoatWindowWall(-4.8, 2.9, 10.8, 2.9, true, null);
    drawBoatWindowWall(-4.8, -2.9, -4.8, 2.9, false, null);
    drawBoatWindowWall(10.8, -2.9, 10.8, 2.9, false, null);

    // 正门敞开朱红玻璃双开门扉（贴门洞内侧敞开，既精致又确保 (-388.5, 4.1, 233.5) 完全畅通！）
    for (const [dx, side] of [[-0.02, 1], [2.22, -1]]) {
      const z0 = -2.85, z1 = -1.92;
      d.box(dx - 0.035, 0.52, z0, dx + 0.035, 1.25, z1, XY.RED);
      d.box(dx - 0.035, 1.25, z0, dx + 0.035, 3.36, z0 + 0.08, XY.RED);
      d.box(dx - 0.035, 1.25, z1 - 0.08, dx + 0.035, 3.36, z1, XY.RED);
      d.box(dx - 0.035, 3.28, z0, dx + 0.035, 3.36, z1, XY.RED);
      d.box(dx - 0.015, 1.25, z0 + 0.08, dx + 0.015, 3.28, z1 - 0.08, XY.CURTAIN);
      void side;
    }
    // 正门上沿亮子细窗棂
    d.box(-0.05, 3.38, -2.94, 2.25, 3.46, -2.86, XY.RED);
    d.box(-0.05, 3.84, -2.98, 2.25, 3.96, -2.82, XY.RED_D);
    // 室内书院雅致陈设（置东西两侧，避开中央步入区 x∈[-1.2, 3.5]）：红木画案、长案与圆凳 + 室内宫灯
    for (const tx of [-3.2, 6.8]) {
      d.box(tx - 1.05, 1.22, -0.75, tx + 1.05, 1.30, 0.75, XY.WOOD_DARK);
      for (const [lx, lz] of [[-0.92, -0.62], [0.92, -0.62], [-0.92, 0.62], [0.92, 0.62]]) {
        d.box(tx + lx - 0.05, 0.50, lz - 0.05, tx + lx + 0.05, 1.22, lz + 0.05, XY.WOOD_DARK);
      }
      // 案上宣纸卷轴与笔架点缀
      d.box(tx - 0.45, 1.30, -0.25, tx + 0.45, 1.33, 0.25, 0xf2ece0);
      d.cylinder(tx - 0.65, 0.50, 1.22, 0.22, 0.20, 0.45, XY.RED_D, 8);
      d.cylinder(tx + 0.65, 0.50, 1.22, 0.22, 0.20, 0.45, XY.RED_D, 8);
      d.palaceLantern(tx, 3.95, 0.0, gd);
    }
    d.palaceLantern(1.1, 3.95, 0.0, gd);

    // 明漪舫临水面蓝绿点彩檐椽 + 歇山灰瓦大屋顶
    addPaintedRafters(d, { x0: -4.9, z0: -3.0, x1: 10.9, z1: 3.0, y: 3.98, axis: 'x', step: 1.40, out: 0.36, onlyFront: '-z' });
    addPaintedRafters(d, { x0: -4.9, z0: -3.0, x1: 10.9, z1: 3.0, y: 3.98, axis: 'z', step: 1.50, out: 0.36, onlyFront: '+x' });
    b.pitchedRoof({
      x0: -5.55, z0: -3.75, x1: 11.55, z1: 3.75,
      eaveY: 4.02, ridgeY: 5.55, axis: 'x', hip: true,
      tileA: XY.ROOF, tileB: XY.ROOF_D, ridgeHex: XY.RIDGE,
      gableHex: XY.RED_D, eaveTrimHex: null, upturn: 0.24,
    });
    registerBox(collider, ox, 2, oz, -5.0, 0.48, -3.1, -0.05, 3.95, -2.7);
    registerBox(collider, ox, 2, oz, 2.25, 0.48, -3.1, 11.0, 3.95, -2.7);
    registerBox(collider, ox, 2, oz, -5.0, 0.48, 2.7, 11.0, 3.95, 3.1);
    registerBox(collider, ox, 2, oz, -5.0, 0.48, -2.7, -4.6, 3.95, 2.7);
    registerBox(collider, ox, 2, oz, 10.6, 0.48, -2.7, 11.0, 3.95, 2.7);
    registerBox(collider, ox, 2, oz, -5.4, 3.92, -3.6, 11.4, 5.65, 3.6);

    // 3) 荷塘环池叠翠太湖石假山（对照 14_荷塘北望假山与亭.jpg：北岸低石亲水见荷，东南岸叠石成崖连苍碧亭，山缝翠灌掩映！）
    const pondRocks = [];
    const scatter = (x, z, sd, hMin = 0.62, hSpan = 0.52) => {
      const h = hMin + hash(x, z, sd) * hSpan;
      const rx = 1.00 + hash(z, x, sd + 1) * 0.45;
      const rz = 0.95 + hash(x * 2, z, sd + 2) * 0.42;
      pondRocks.push({ x: x - ox, y0: -0.95, z: z - oz, rx, rz, h });
    };
    let pondSeed = 3;
    for (let wx = -373.0; wx <= -343.0; wx += 4.2) {
      if (wx >= -363.8 && wx <= -354.2) continue;
      scatter(wx + (hash(wx, 215, 9) - 0.5) * 0.55, 215.4 + (hash(wx, 216, 11) - 0.5) * 0.9, pondSeed++, 0.62, 0.46);
    }
    // 荷塘南岸 & 东岸高低起伏叠石山崖（1.2~2.7m，营造 14 实景照那种池岸叠翠假山氛围！）
    for (let wx = -372.5; wx <= -349.5; wx += 4.0) {
      scatter(wx + (hash(wx, 230, 13) - 0.5) * 0.55, 230.2 + (hash(wx, 231, 15) - 0.5) * 0.8, pondSeed++, 1.30, 1.15);
    }
    for (let wz = 217.5; wz <= 228.5; wz += 4.2) {
      scatter(-342.2 + (hash(342, wz, 17) - 0.5) * 0.7, wz, pondSeed++, 1.40, 1.25);
    }
    for (let wz = 217.8; wz <= 228.0; wz += 4.4) {
      if (wz > 220.8 && wz < 224.6) continue;
      scatter(-372.6 + (hash(372, wz, 19) - 0.5) * 0.7, wz, pondSeed++, 0.72, 0.55);
    }
    // 亲水半没入水景石 + 两处突出叠峰
    for (const [sx, sz, h] of [[-366.6, 217.5, 1.30], [-352.2, 217.6, 1.35], [-344.2, 224.2, 2.75], [-361.5, 232.2, 2.50]]) {
      pondRocks.push({ x: sx - ox, y0: -1.10, z: sz - oz, rx: 1.30, rz: 1.15, h });
    }
    b.taihuRockery(pondRocks, TAIHU_PAL, 47);
    b.mBox(-364 - ox, -2.0, 214.5 - oz, -354 - ox, 0.12, 216.8 - oz, slabTex);
    // 荷塘叠崖石缝茂密常绿灌木球 + 亲水石灯笼 + 岸边翠竹（彻底告别光秃假山！）
    for (const [sx, sy, sz, r] of [
      [-344.5, 0.4, 215.2, 0.82], [-371.5, 0.2, 214.8, 0.74],
      [-351.0, 0.8, 230.6, 0.88], [-362.0, 0.9, 231.5, 0.92],
      [-368.5, 0.6, 230.5, 0.80], [-342.5, 1.0, 222.5, 0.90],
      [-348.0, 0.2, 214.4, 0.72], [-367.0, 0.2, 214.2, 0.68],
    ]) {
      d.shrubBall(sx - ox, sy, sz - oz, r, r * 0.75, r, XY.HEDGE, XY.HEDGE_L);
    }
    d.bambooClump(-341.0 - ox, 0.0, 219.0 - oz, 67, 3, 4.2);
    d.bambooClump(-369.5 - ox, 0.0, 231.5 - oz, 73, 3, 4.0);
    d.stoneLantern(-353.8 - ox, 0.12, 215.2 - oz, gd, 0.82);
    d.stoneLantern(-364.2 - ox, 0.12, 215.2 - oz, gd, 0.82);
    registerBox(collider, ox, 2, oz, -364 - ox, -2.0, 214.5 - oz, -354 - ox, 0.10, 216.8 - oz);

    // 4) 读书堂精致圆形小庭院（地面大水泥坪已改还翠绿草地 + 蜿蜒曲径，此处收束为雅致圆坛 + 双法桐树池与竹石花境！）
    const dcx = -369 - ox, dcz = 192 - oz;
    b.mCylinder(dcx, 0.0, dcz, 5.1, 5.1, 0.14, XY.STONE_D, 16);
    b.mCylinder(dcx, 0.0, dcz, 4.6, 4.6, 0.20, slabTex, 16);
    d.cylinder(dcx, 0.19, dcz, 1.25, 1.25, 0.03, XY.STONE_D, 8);
    d.cylinder(dcx, 0.20, dcz, 0.86, 0.86, 0.03, XY.MARBLE, 8);
    d.box(dcx - 4.4, 0.19, dcz - 0.06, dcx + 4.4, 0.22, dcz + 0.06, XY.STONE_D);
    d.box(dcx - 0.06, 0.19, dcz - 4.4, dcx + 0.06, 0.22, dcz + 4.4, XY.STONE_D);
    // 读书堂遗址石碑座（精雕底座 + 碑帽）
    d.box(dcx - 1.05, 0.18, dcz - 5.95, dcx + 1.05, 0.40, dcz - 5.25, XY.STONE_D);
    d.box(dcx - 0.92, 0.40, dcz - 5.82, dcx + 0.92, 1.36, dcz - 5.38, XY.GRAY_BRICK_D);
    d.box(dcx - 1.02, 1.36, dcz - 5.88, dcx + 1.02, 1.46, dcz - 5.32, XY.STONE_L);
    registerBox(collider, ox, 2, oz, dcx - 1.0, 0, dcz - 6.0, dcx + 1.0, 1.4, dcz - 5.3);

    // 圆形广场四角石灯笼 + 矮石凳 + 周边修剪花境灌木球（柔化圆坛边缘融入绿草！）
    for (const [sx, sz] of [[-4.1, -3.9], [4.1, -3.9], [-4.1, 3.9], [4.1, 3.9]]) {
      d.stoneLantern(dcx + sx, 0.0, dcz + sz, gd, 0.86);
      d.shrubBall(dcx + sx * 1.24, 0.0, dcz + sz * 1.18, 0.62, 0.50, 0.62, XY.HEDGE, XY.HEDGE_L);
    }
    for (const [sx, sz] of [[-4.75, 0], [4.75, 0]]) {
      const lx = dcx + sx, lz = dcz + sz;
      d.box(lx - 0.28, 0.42, lz - 0.9, lx + 0.28, 0.50, lz + 0.9, XY.MARBLE);
      d.box(lx - 0.20, 0.14, lz - 0.65, lx + 0.20, 0.42, lz - 0.45, XY.STONE_D);
      d.box(lx - 0.20, 0.14, lz + 0.45, lx + 0.20, 0.42, lz + 0.65, XY.STONE_D);
    }

    // 双法桐树池：青灰条石池壁 + 温润暖石坐凳压顶 + 池角灌木点缀（融入草地不再显得突兀孤立）
    for (const [bx, bz] of [[-374 - ox, 204 - oz], [-362 - ox, 204 - oz]]) {
      b.mBox(bx - 2.05, 0, bz - 2.05, bx + 2.05, 0.36, bz - 1.68, brickTex);
      b.mBox(bx - 2.05, 0, bz + 1.68, bx + 2.05, 0.36, bz + 2.05, brickTex);
      b.mBox(bx - 2.05, 0, bz - 1.68, bx - 1.68, 0.36, bz + 1.68, brickTex);
      b.mBox(bx + 1.68, 0, bz - 1.68, bx + 2.05, 0.36, bz + 1.68, brickTex);
      d.box(bx - 2.16, 0.36, bz - 2.16, bx + 2.16, 0.46, bz - 1.62, XY.STONE_L);
      d.box(bx - 2.16, 0.36, bz + 1.62, bx + 2.16, 0.46, bz + 2.16, XY.STONE_L);
      d.box(bx - 2.16, 0.36, bz - 1.62, bx - 1.62, 0.46, bz + 1.62, XY.STONE_L);
      d.box(bx + 1.62, 0.36, bz - 1.62, bx + 2.16, 0.46, bz + 1.62, XY.STONE_L);
      d.shrubBall(bx - 1.15, 0.06, bz + 1.15, 0.56, 0.46, 0.56, XY.HEDGE, XY.HEDGE_L);
      d.shrubBall(bx + 1.15, 0.06, bz - 1.15, 0.56, 0.46, 0.56, XY.HEDGE, XY.HEDGE_L);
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
    }, 3.6, d, gd);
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
// 8B. 司家码头牌楼（(2, 2, 152)：G 区实景纠偏——吴泽浩题「水木明瑟」匾 + 邓石如集字联「北渚横苍色；南山印翠痕」+ 青灰瓦灰脊）
export function buildSijiaPaifang(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  const TILE_GRAY = 0x4f5760;
  const RIDGE_GRAY = 0x9aa2ab;
  for (const px of [-5, 5]) v.box(px, 0, -1, px, 8, 1, C.RED);
  v.box(-7, 8, -2, 7, 8, 2, TILE_GRAY);
  v.box(-5, 9, -1, 5, 9, 1, TILE_GRAY);
  v.box(-3, 10, 0, 3, 10, 0, RIDGE_GRAY);
  g.set(-5, 7, -2, C.LANTERN).set(5, 7, -2, C.LANTERN);
  const grp = finalizeBuilding(v, g, solidMat, glowMat, 2, 2, 148, collider, snowMeshes, 6);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 8 && color === TILE_GRAY,
    () => true,
  ));
  const signN = createSignboard({ title: '水木明瑟', subtitle: '司家码头', width: 5.2, height: 1.85 });
  signN.position.set(0.5, 6.9, -1.18);
  signN.rotation.y = Math.PI;
  const signS = createSignboard({ title: '水木明瑟', subtitle: '司家码头', width: 5.2, height: 1.85 });
  signS.position.set(0.5, 6.9, 2.18);
  const coupletR = createSignboard({ title: '北渚横苍色', width: 0.72, height: 3.4, vertical: true });
  coupletR.position.set(-4.5, 4.2, -1.18);
  coupletR.rotation.y = Math.PI;
  const coupletL = createSignboard({ title: '南山印翠痕', width: 0.72, height: 3.4, vertical: true });
  coupletL.position.set(5.5, 4.2, -1.18);
  coupletL.rotation.y = Math.PI;
  grp.add(signN, signS, coupletR, coupletL);
  return grp;
}

// 8C. 水云居（尚泉茶韵，(766, 2, -155)：实景面西临水二层仿古茶楼，一层通高玻璃幕墙+深褐炭化木柱，二层白色石栏大挑台+灰瓦歇山顶+南北临水游廊小亭）
export function buildShuiyunju(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  const TILE_GRAY = 0x4f5760;
  const RIDGE_GRAY = 0x9aa2ab;
  const DARK_WOOD = 0x45372d;
  const GLASS_BLUE = 0x5c7d8c;
  const PAINT_GREEN = 0x1d8a5e;
  const PLAT_A = 0xb8b4a8;
  const PLAT_B = 0xada99d;

  // 临水开阔白石平台与低矮汉白玉望柱石栏（去高围墙，完全面西临湖敞开！）
  v.box(-18, 0, -21, 16, 1, 21, (x, y, z) => (Math.floor(x / 2) + Math.floor(z / 2)) & 1 ? PLAT_A : PLAT_B);
  for (let z = -21; z <= 21; z += 2) {
    if (Math.abs(z) > 3) v.set(-18, 2, z, C.MARBLE);
  }
  for (let x = -18; x <= 16; x += 2) {
    v.set(x, 2, -21, C.MARBLE).set(x, 2, 21, C.MARBLE);
  }

  // 一层主体（x=-11..10, z=-11..11）：深褐炭化木柱框 + 通高玻璃幕墙 + 暖光内透
  v.box(-10, 2, -10, 9, 6, 10, (x, y, z) => {
    const onWall = Math.abs(x + 0.5) >= 9 || Math.abs(z) === 10;
    if (!onWall) return C.WALL_W;
    if (y === 6) return DARK_WOOD;
    if (x === -10 || x === 9) {
      return (Math.abs(z) % 4 === 0) ? DARK_WOOD : GLASS_BLUE;
    }
    return (Math.abs(x) % 4 === 0) ? DARK_WOOD : GLASS_BLUE;
  });
  for (let z = -10; z <= 10; z += 4) {
    v.box(-11, 2, z, -11, 6, z, DARK_WOOD).box(10, 2, z, 10, 6, z, DARK_WOOD);
  }
  for (let z = -8; z <= 8; z += 4) {
    g.box(-10, 3, z, -10, 5, z + 1, C.GLOW_WARM);
  }

  // 二层标志性白色汉白玉石栏大挑台（露台外挑至 x=-14，三面汉白玉栏杆！）
  v.box(-14, 7, -12, 11, 7, 12, C.MARBLE);
  for (let z = -12; z <= 12; z += 2) {
    v.set(-14, 8, z, C.MARBLE).set(11, 8, z, C.MARBLE);
  }
  for (let x = -14; x <= 11; x += 2) {
    v.set(x, 8, -12, C.MARBLE).set(x, 8, 12, C.MARBLE);
  }

  // 二层退缩茶楼主体（x=-8..8, z=-9..9）：深褐炭化木柱 + 通高玻璃窗 + 檐下青绿彩画 + 典雅灰瓦歇山顶
  v.box(-8, 8, -9, 8, 12, 9, (x, y, z) => {
    const onWall = Math.abs(x) === 8 || Math.abs(z) === 9;
    if (!onWall) return C.WALL_W;
    if (y === 12) return ((x + z) & 1) ? PAINT_GREEN : DARK_WOOD;
    if (Math.abs(x) === 8) return (Math.abs(z) % 3 === 0) ? DARK_WOOD : GLASS_BLUE;
    return (Math.abs(x) % 3 === 0) ? DARK_WOOD : GLASS_BLUE;
  });
  for (let z = -6; z <= 6; z += 4) {
    g.box(-8, 9, z, -8, 11, z + 1, C.GLOW_WARM);
  }
  // 灰瓦歇山坡屋顶 + 灰脊（去绿瓦金脊）
  for (let s = 0; s < 4; s++) {
    v.box(-10 + s, 13 + s, -11 + s, 10 - s, 13 + s, 11 - s, TILE_GRAY);
  }
  v.box(0, 17, -6, 0, 17, 6, RIDGE_GRAY);

  // 南北两侧临水灰瓦游廊与观景小亭（还原实景长卷立面）
  for (const sz of [-1, 1]) {
    const z0 = sz < 0 ? -20 : 12, z1 = sz < 0 ? -12 : 20;
    for (const [px, pz] of [[-12, z0 + 1], [-12, z1 - 1], [-4, z0 + 1], [-4, z1 - 1]]) {
      v.box(px, 2, pz, px, 6, pz, DARK_WOOD);
    }
    v.box(-13, 7, z0, -3, 7, z1, TILE_GRAY);
    v.box(-11, 8, z0 + 1, -5, 8, z1 - 1, TILE_GRAY);
    v.box(-8, 9, z0 + 2, -8, 9, z1 - 2, RIDGE_GRAY);
  }
  g.set(-11, 6, -10, C.LANTERN).set(-11, 6, 10, C.LANTERN).set(-9, 12, -8, C.LANTERN).set(-9, 12, 8, C.LANTERN);

  const grp = finalizeBuilding(v, g, solidMat, glowMat, 766, 2, -155, collider, snowMeshes, 6, -0.62);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 7 && color === TILE_GRAY,
    () => false,
  ));
  const sign = createSignboard({ title: '水云居', subtitle: '尚泉茶韵', width: 5.2, height: 1.85, bgColor: '#231b15', textColor: '#f4d98a' });
  sign.position.set(-11.18, 6.4, 0.5);
  sign.rotation.y = -Math.PI / 2;
  grp.add(sign);
  return grp;
}

// 8D. 老舍纪念馆（(235, 2, 142)：G 区实景纠偏——传统民居四合院尺度 136㎡，青砖灰瓦硬山小瓦 + 柔和方砖院地 + 舒乙题「老舍纪念馆」匾）
export function buildLaoshe(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  const TILE_GRAY = 0x4f5760;
  const RIDGE_GRAY = 0x9aa2ab;
  const COURT_A = 0xb4b0a4;
  const COURT_B = 0xa9a598;
  // 民居四合院柔和方砖地与青砖院墙（南向院门）
  v.box(-10, 0, -9, 10, 0, 9, (x, y, z) => (Math.floor(x / 2) + Math.floor(z / 2)) & 1 ? COURT_A : COURT_B);
  for (let x = -10; x <= 10; x++) {
    v.box(x, 1, -9, x, 3, -9, C.BRICK).set(x, 4, -9, TILE_GRAY);
    if (Math.abs(x) > 2) v.box(x, 1, 9, x, 3, 9, C.BRICK).set(x, 4, 9, TILE_GRAY);
  }
  for (let z = -9; z <= 9; z++) {
    v.box(-10, 1, z, -10, 3, z, C.BRICK).set(-10, 4, z, TILE_GRAY);
    v.box(10, 1, z, 10, 3, z, C.BRICK).set(10, 4, z, TILE_GRAY);
  }
  v.box(-3, 1, 9, -3, 4, 9, C.RED).box(3, 1, 9, 3, 4, 9, C.RED);
  v.box(-4, 5, 8, 4, 5, 10, TILE_GRAY);
  // 民居尺度北正房三间（青砖灰瓦硬山小瓦）
  v.box(-7, 1, -7, 7, 5, -2, (x, y, z) => (Math.abs(x) === 7 || z === -7 || z === -2) ? ((y === 5 || Math.abs(x) === 7) ? C.BRICK : C.WALL_W) : C.WALL_W);
  for (const px of [-6, -2, 2, 6]) v.box(px, 1, -1, px, 5, -1, C.RED);
  for (let s = 0; s < 3; s++) v.box(-8 + s, 6 + s, -8 + s, 8 - s, 6 + s, -1 - s, TILE_GRAY);
  v.box(-5, 9, -5, 5, 9, -5, RIDGE_GRAY);
  // 东西小厢房
  for (const sx of [-1, 1]) {
    const x0 = sx < 0 ? -9 : 6, x1 = sx < 0 ? -6 : 9;
    v.box(x0, 1, 0, x1, 4, 6, C.BRICK);
    v.box(x0, 5, 0, x1, 5, 6, TILE_GRAY);
  }
  g.set(-5, 5, -1, C.LANTERN).set(5, 5, -1, C.LANTERN);
  const grp = finalizeBuilding(v, g, solidMat, glowMat, 235, 2, 142, collider, snowMeshes, 5);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 5 && color === TILE_GRAY,
    () => true,
  ));
  const sign = createSignboard({ title: '老舍纪念馆', subtitle: '老舍与济南陈列馆', width: 5.2, height: 1.7 });
  sign.position.set(0.5, 5.2, 0.18);
  const gateSign = createSignboard({ title: '老舍纪念馆', width: 3.9, height: 1.15 });
  gateSign.position.set(0.5, 4.9, 10.18);
  grp.add(sign, gateSign);
  return grp;
}

// 8E. 秋柳园 · 秋柳人家 (274, 18) 三进民俗院落。西侧诗社另由 buildOsmSpecialSites 构建。
export function buildQiuliu(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  const TILE_GRAY = 0x4f5760;
  const RIDGE_GRAY = 0x9aa2ab;
  const PAINT_GREEN = 0x1d8a5e;
  const PAINT_BLUE = 0x1e5c9e;
  addCourtyard(v, g, -15, -11, 15, 11, 'west');
  // 西侧垂花彩画大门（青绿蓝彩画额枋 + 灰瓦灰脊）+ 门前王士禛青铜立像
  v.box(-15, 5, -3, -15, 5, 3, (x, y, z) => (z & 1) ? PAINT_GREEN : PAINT_BLUE);
  v.box(-16, 6, -4, -14, 6, 4, TILE_GRAY);
  v.box(-15, 7, -3, -15, 7, 3, RIDGE_GRAY);
  // 门前北侧王士禛青铜立像（石座 + 铜身）
  v.box(-17, 0, -6, -16, 1, -5, C.STONE);
  v.box(-17, 2, -6, -17, 4, -6, C.BRONZE);

  // 第一进南北两侧碑廊（嵌王士禛诗刻与《秋柳园记》）+ 分隔月亮门花墙 (x=-6)
  for (let z = -10; z <= 10; z++) {
    if (Math.abs(z) >= 3) v.box(-6, 1, z, -6, 4, z, C.WALL_W).set(-6, 5, z, TILE_GRAY);
  }
  for (const sz of [-1, 1]) {
    const z0 = sz < 0 ? -10 : 7, z1 = sz < 0 ? -7 : 10;
    v.box(-13, 1, z0, -7, 4, z1, (x, y, z) => (y === 2 || y === 3) && Math.abs(z) === 8 ? 0x3f434a : C.WALL_W);
    v.box(-13, 5, z0, -7, 5, z1, TILE_GRAY);
  }

  // 第二进穿堂厅（正中 z∈[-2,2] 留贯通门廊供游客步入第三进）
  v.box(-3, 0, -7, 2, 1, 7, C.STONE);
  for (const sz of [-1, 1]) {
    const z0 = sz < 0 ? -6 : 2, z1 = sz < 0 ? -2 : 6;
    v.box(-2, 2, z0, 1, 6, z1, (x, y, z) => (x === -2 || x === 1 || Math.abs(z) === 6) ? C.RED_D : C.WALL_W);
  }
  v.box(-3, 7, -7, 2, 7, 7, TILE_GRAY);
  v.box(-2, 8, -5, 1, 8, 5, TILE_GRAY);

  // 第三进青砖民居，灰瓦硬山顶，西向木格窗。
  v.box(6, 0, -8, 13, 1, 8, C.STONE);
  v.box(7, 2, -7, 12, 6, 7, C.BRICK);
  for (const z of [-6, -3, 0, 3, 6]) {
    v.box(6, 2, z, 6, 6, z, C.WOOD);
    if (z !== 0) v.box(7, 3, z - 1, 7, 5, z + 1, C.WOOD);
  }
  for (let i = 0; i < 4; i++) v.box(5 + i, 7 + i, -9, 14 - i, 7 + i, 9, TILE_GRAY);
  v.box(9, 11, -9, 10, 11, 9, RIDGE_GRAY);

  g.set(-3, 6, -3, C.LANTERN).set(-3, 6, 3, C.LANTERN).set(6, 6, -4, C.LANTERN).set(6, 6, 4, C.LANTERN);
  const grp = finalizeBuilding(v, g, solidMat, glowMat, 274, 2, 18, collider, snowMeshes, 6);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 5 && color === TILE_GRAY,
    (lx, lz) => (lx >= -4 && lx <= 3) || (lx <= -7)
      ? Math.abs(lx - 0.5) >= Math.abs(lz - 0.5) * 0.4
      : Math.abs(lx - 9.5) >= Math.abs(lz - 0.5) * 0.4,
  ));
  const gateSign = createSignboard({ title: '秋柳人家', width: 4.0, height: 1.25 });
  gateSign.position.set(-16.18, 5.4, 0.5);
  gateSign.rotation.y = -Math.PI / 2;
  grp.add(gateSign);
  return grp;
}

// 8F. 鹊华居滨水园林院落 (680, 2, 92)
// 8F. 鹊华居（(680, 2, 92)：F 区实景重建——横向展开开放式二层仿古餐饮楼，青砖白墙+深色木构玻璃窗+二层垂柱挑台+两坡悬山与盝顶混合青灰瓦顶+北侧抱厦门头）
export function buildQuehuaju(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  const TILE_GRAY = 0x4f5760;
  const RIDGE_GRAY = 0x9aa2ab;
  const DARK_WOOD = 0x45372d;
  const GLASS_DARK = 0x3b505c;
  const PLAZA_A = 0xc2beb2;
  const PLAZA_B = 0xb8b4a8;

  // 开放式入口广场铺装（去封闭高围墙）
  v.box(-20, 0, -17, 20, 0, 17, (x, y, z) => (Math.floor(x / 2) + Math.floor(z / 2)) & 1 ? PLAZA_A : PLAZA_B);
  v.box(-17, 1, -12, 17, 1, 12, C.STONE);

  // 一层横向展开主体（青砖勒脚+白粉墙+大面积落地玻璃窗+深色木构廊柱）
  v.box(-16, 2, -10, 16, 6, 10, (x, y, z) => {
    const onWall = Math.abs(x) === 16 || Math.abs(z) === 10;
    if (!onWall) return C.WALL_W;
    if (y === 2) return C.BRICK;
    if (y === 6) return DARK_WOOD;
    const corner = Math.abs(x) >= 14 && Math.abs(z) >= 8;
    if (corner) return C.BRICK;
    if (Math.abs(z) === 10) return (Math.abs(x) % 4 === 0) ? DARK_WOOD : GLASS_DARK;
    return (Math.abs(z) % 4 === 0) ? DARK_WOOD : GLASS_DARK;
  });
  for (let x = -14; x <= 14; x += 6) {
    g.box(x, 3, -10, x + 1, 5, -10, C.GLOW_WARM);
    g.box(x, 3, 10, x + 1, 5, 10, C.GLOW_WARM);
  }
  // 北侧主入口前出悬山小抱厦门头（z=-14..-11）
  for (const px of [-4, 4]) v.box(px, 2, -13, px, 6, -13, C.RED);
  v.box(-5, 7, -14, 5, 7, -10, TILE_GRAY);
  v.box(-4, 8, -13, 4, 8, -11, TILE_GRAY);
  v.box(-3, 9, -12, 3, 9, -12, RIDGE_GRAY);

  // 一层宽大青灰瓦挑檐 + 二层外廊垂柱挑台（实景识别特征）
  v.box(-18, 7, -12, 18, 7, 12, TILE_GRAY);
  v.box(-15, 8, -9, 15, 12, 9, (x, y, z) => {
    const onWall = Math.abs(x) === 15 || Math.abs(z) === 9;
    if (!onWall) return C.WALL_W;
    if (y === 12) return C.RED_D;
    if (Math.abs(x) >= 13 && Math.abs(z) >= 7) return C.BRICK;
    if (Math.abs(z) === 9) return (Math.abs(x) % 4 === 0) ? DARK_WOOD : GLASS_DARK;
    return (Math.abs(z) % 4 === 0) ? DARK_WOOD : GLASS_DARK;
  });
  // 二层四角垂柱与飞檐挑台
  for (const sx of [-16, 16]) {
    for (const sz of [-10, 10]) {
      v.box(sx, 8, sz, sx, 12, sz, C.RED);
    }
  }
  for (let x = -12; x <= 12; x += 6) {
    g.box(x, 9, -9, x + 1, 11, -9, C.GLOW_WARM);
  }

  // 两坡悬山 + 中央盝顶（平顶收口）混合青灰瓦大顶（去亮金脊！）
  v.box(-17, 13, -11, 17, 13, 11, TILE_GRAY);
  v.box(-16, 14, -10, 16, 14, 10, TILE_GRAY);
  // 中央盝顶平台（x=-7..7, z=-6..6）
  v.box(-14, 15, -8, 14, 15, 8, TILE_GRAY);
  v.box(-12, 16, -6, 12, 16, 6, RIDGE_GRAY);
  // 东西两翼两坡悬山起脊（形成实景丰富的悬山+盝顶天际线）
  for (const sx of [-1, 1]) {
    const x0 = sx < 0 ? -15 : 8;
    const x1 = sx < 0 ? -8 : 15;
    v.box(x0, 16, -4, x1, 16, 4, TILE_GRAY);
    v.box(x0, 17, -2, x1, 17, 2, TILE_GRAY);
    v.box(x0, 18, 0, x1, 18, 0, RIDGE_GRAY);
  }
  g.set(-5, 6, -14, C.LANTERN).set(5, 6, -14, C.LANTERN).set(-16, 12, -11, C.LANTERN).set(16, 12, -11, C.LANTERN);

  const grp = finalizeBuilding(v, g, solidMat, glowMat, 680, 2, 92, collider, snowMeshes, 7);
  grp.add(buildRoofTiles(
    v,
    solidMat,
    (color, y) => y >= 7 && color === TILE_GRAY,
    () => true,
  ));
  const signN = createSignboard({ title: '鹊华居', width: 5.2, height: 1.8, bgColor: '#3a1612', textColor: '#f5d26b' });
  signN.position.set(0.5, 6.8, -14.22);
  signN.rotation.y = Math.PI;
  const signW = createSignboard({ title: '鹊华居', width: 4.8, height: 1.7, bgColor: '#3a1612', textColor: '#f5d26b' });
  signW.position.set(-16.22, 6.8, 0.5);
  signW.rotation.y = -Math.PI / 2;
  grp.add(signN, signW);
  return grp;
}

// 8. 东扩新区六大地标（超然楼以东一直到黑虎泉北路东门！）
function buildEastExpansion(solidMat, glowMat, collider, snowMeshes, replacedIds, addLandmark) {
  const all = new THREE.Group();
  const has = (...keys) => !!(replacedIds && keys.some((k) => replacedIds.has(k)));

  // A) 众泉汇流 · 鹊华烟雨冲天式汉白玉大石牌坊 (612, 2, 94)
  if (!has('quehua_paifang', '众泉汇流', '鹊华烟雨')) {
    addLandmark(all, 'quehua_paifang', (snow) => buildQuehuaPaifang(solidMat, glowMat, collider, snow));
  }

  // B) 司家码头牌楼 (2, 2, 152)
  if (!has('sijia_paifang', '司家码头')) {
    addLandmark(all, 'sijia_paifang', (snow) => buildSijiaPaifang(solidMat, glowMat, collider, snow));
  }

  // C) 水云居滨水大庭院 (766, 2, -155)
  if (!has('shuiyunju', '水云居')) {
    addLandmark(all, 'shuiyunju', (snow) => buildShuiyunju(solidMat, glowMat, collider, snow));
  }

  // D) 老舍与济南陈列馆 · 老舍纪念馆 (235, 2, 142)
  if (!has('laoshe', '老舍纪念馆')) {
    addLandmark(all, 'laoshe', (snow) => buildLaoshe(solidMat, glowMat, collider, snow));
  }

  // E) 秋柳人家 (274, 2, 18)
  if (!has('qiuliu', '秋柳人家')) {
    addLandmark(all, 'qiuliu', (snow) => buildQiuliu(solidMat, glowMat, collider, snow));
  }

  // F) 鹊华居滨水园林院落 (680, 2, 92)
  if (!has('quehuaju', '鹊华居')) {
    addLandmark(all, 'quehuaju', (snow) => buildQuehuaju(solidMat, glowMat, collider, snow));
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

export function buildExtraLandmarks(scene, solidMat, collider, snowMeshes, replacedIds = null, addSurveyFallback) {
  const glowMat = makeGlowMat();
  const addLandmark = (parent, id, build) => {
    if (addSurveyFallback) addSurveyFallback(parent, id, build, [solidMat, glowMat]);
    else parent.add(build(snowMeshes));
  };
  const has = (...keys) => !!(replacedIds && keys.some((k) => replacedIds.has(k)));
  if (!has('beijige', '北极阁')) addLandmark(scene, 'beijige', (snow) => buildBeijige(solidMat, glowMat, collider, snow));
  if (!has('tiegongci', '铁公祠')) addLandmark(scene, 'tiegongci', (snow) => buildTiegongci(solidMat, glowMat, collider, snow));
  if (!has('jiaxuan', '稼轩祠')) addLandmark(scene, 'jiaxuan', (snow) => buildJiaxuan(solidMat, glowMat, collider, snow));
  if (!has('nanfengci', '南丰祠')) addLandmark(scene, 'nanfengci', (snow) => buildNanfengciMain(solidMat, glowMat, collider, snow));
  if (!has('oushenci', '藕神祠')) addLandmark(scene, 'oushenci', (snow) => buildOushenci(solidMat, glowMat, collider, snow));
  if (!has('huibolou', '汇波楼')) addLandmark(scene, 'huibolou', (snow) => buildHuibolou(solidMat, glowMat, collider, snow));
  if (!has('mingchang', '明昌钟亭')) addLandmark(scene, 'mingchang', (snow) => buildMingchangPavilion(solidMat, glowMat, collider, snow));
  if (!has('mingchang_stele', '明昌晨钟')) addLandmark(scene, 'mingchang_stele', (snow) => buildMingchangStele(solidMat, glowMat, collider, snow));
  if (!has('xiayuan', '遐园')) addLandmark(scene, 'xiayuan', (snow) => buildXiayuan(solidMat, glowMat, collider, snow));
  if (!has('kuixu', '奎虚书藏')) addLandmark(scene, 'kuixu', (snow) => buildKuixu(solidMat, glowMat, collider, snow));
  scene.add(buildEastExpansion(solidMat, glowMat, collider, snowMeshes, replacedIds, addLandmark));
  const updateBirds = buildBirds(scene);
  return {
    update(t, nightFactor) {
      glowMat.emissiveIntensity = 0.25 + nightFactor * 1.55;
      updateBirds(t);
    },
  };
}
