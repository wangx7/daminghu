// 大明湖西区 & 北区 1:1 导览图真实设施补全模块
// 依据：大明湖现场官方导览牌 (01_gateboard_east) + 高德底图 (09_amap_base)
// 西区：藕香榭、龙泉池(+跨渠石桥)、鸳鸯亭、湖西码头、王尽美旧居、扇面亭、铁公祠对联石壁与园门、遐园碑廊石壁
// 北区：北渚台(明湖宝鼎石坛)、曾巩画壁、济南战役临时指挥部旧址、南丰戏楼、闻韶驿
import * as THREE from 'three';
import { Vox } from './voxel/vox.js';
import { buildSnowCap, createSignboard } from './collider.js';
import { FineVox, registerBox } from './fine_vox.js';
import { OUXIANG_BRIDGE_PATH, OUXIANG_XIE_POSITION, sampleTerrain } from './map_data.js';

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
  ROOF: 0x56606b,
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

// 0.25m 精细次体素配色（与遐园/北岸实测建筑同一套材质语言）
const F = {
  STONE: 0xd2ccbf,
  STONE_D: 0xb2ab9e,
  MARBLE: 0xe8e4da,
  GRAY_BRICK: 0x626870,
  GRAY_BRICK_D: 0x4c5158,
  WALL_W: 0xede8dc,
  RED: 0xb0362c,
  RED_D: 0x8b2a22,
  JADE: 0x1a7254,
  BLUE_EAVE: 0x225285,
  ROOF: 0x3c444d,
  ROOF_D: 0x454e58,
  ROOF_G: 0x3d7d5b,
  ROOF_G_D: 0x2c5e46,
  RIDGE: 0xc5bfb3,
  WOOD: 0x6e472b,
  WOOD_L: 0x91623d,
  BAMBOO: 0x9d7b46,
  BAMBOO_D: 0x74582f,
  GLASS: 0x2f434a,
  PAPER: 0xefe0b0,
  GOLD: 0xf0c24b,
  LANTERN: 0xff4b2b,
  TAIHU: [0xc9c2b6, 0xb2aba0, 0x938d83],
};
const isGreenRoofHex = (hex) => hex === F.ROOF_G || hex === F.ROOF_G_D || hex === F.RIDGE;
const isGrayRoofHex = (hex) => hex === F.ROOF || hex === F.ROOF_D || hex === F.RIDGE;

/**
 * 将 0.25m 精细体素建筑挂到世界坐标，并登记轴对齐碰撞盒、雪帽与牌匾。
 */
function placeFine(solidMat, glowMat, b, g, ox, oz, collider, snowMeshes, {
  name,
  snowMinY = 3,
  snowAllow = isGrayRoofHex,
  rotateY = 0,
  decorate = null,
  colliders = [],
} = {}) {
  const grp = new THREE.Group();
  const solid = b.mesh(solidMat, 0.014, null, `${name}-solid`);
  if (solid) grp.add(solid);
  if (g && g.m.size > 0) {
    const glow = g.mesh(glowMat, 0.0, null, `${name}-glow`);
    if (glow) grp.add(glow);
  }
  if (snowMinY != null) {
    const snowVox = b.buildSnowVox(snowMinY, snowAllow);
    if (snowVox.m.size > 0) {
      const sm = snowVox.mesh(solidMat, 0.012, b, `snow-cap-${name}`);
      if (sm) {
        sm.visible = false;
        grp.add(sm);
        snowMeshes.push(sm);
      }
    }
  }
  if (decorate) decorate(grp);
  grp.position.set(ox, 2, oz);
  grp.rotation.y = rotateY;
  if (rotateY === 0) {
    for (const box of colliders) {
      registerBox(collider, ox, 2, oz, box[0], box[1], box[2], box[3], box[4], box[5]);
    }
  } else {
    // 旋转体按每个子盒做 2D 旋转变换（优先定向碰撞盒，降级为旋转外接 AABB），避免未旋转错位或封死门洞
    const cos = Math.cos(rotateY), sin = Math.sin(rotateY);
    for (const box of colliders) {
      const lx0 = Math.min(box[0], box[3]), lx1 = Math.max(box[0], box[3]);
      const ly0 = Math.min(box[1], box[4]), ly1 = Math.max(box[1], box[4]);
      const lz0 = Math.min(box[2], box[5]), lz1 = Math.max(box[2], box[5]);
      if (typeof collider.addOrientedBoxVolume === 'function') {
        collider.addOrientedBoxVolume(lx0, ly0 + 2, lz0, lx1, ly1 + 2, lz1, ox, oz, rotateY);
      } else {
        const corners = [[lx0, lz0], [lx0, lz1], [lx1, lz0], [lx1, lz1]];
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const [cx, cz] of corners) {
          const rx = cx * cos + cz * sin;
          const rz = -cx * sin + cz * cos;
          if (rx < minX) minX = rx;
          if (rx > maxX) maxX = rx;
          if (rz < minZ) minZ = rz;
          if (rz > maxZ) maxZ = rz;
        }
        registerBox(collider, ox, 2, oz, minX, ly0, minZ, maxX, ly1, maxZ);
      }
    }
  }
  return grp;
}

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

// 1. 西区 · 藕香榭（仿《红楼梦》大观园“盖在池中”的水榭：四面开窗、左右曲廊、曲折竹桥接岸）
function buildOuxiangXie(solidMat, glowMat, collider, snowMeshes) {
  const [ox, oz] = OUXIANG_XIE_POSITION;
  const b = new FineVox(0.25);
  const g = new FineVox(0.25);

  // A) 临湖石台（条石叠砌，汉白玉压顶与四角望柱）
  b.mBox(-5.7, -2.5, -5.7, 5.7, 0.36, 5.7, (x, y) => ((y >> 1) & 1) ? F.STONE_D : 0xc0b9ac);
  b.mBox(-5.5, 0.36, -5.5, 5.5, 0.48, 5.5, (x, y, z) => (((x >> 3) + (z >> 3)) & 1) ? F.STONE : 0xc8c2b4);
  b.mBox(-5.55, 0.30, -5.55, 5.55, 0.36, 5.55, F.STONE);
  b.mBox(-5.65, 0.36, -5.65, 5.65, 0.56, -5.35, F.MARBLE);
  b.mBox(-5.65, 0.36, 5.35, 5.65, 0.56, 5.65, F.MARBLE);
  b.mBox(-5.65, 0.36, -5.65, -5.35, 0.56, 5.65, F.MARBLE);
  b.mBox(5.35, 0.36, -5.65, 5.65, 0.56, 5.65, F.MARBLE);
  for (const [cx, cz] of [[-5.5, -5.5], [5.5, -5.5], [-5.5, 5.5], [5.5, 5.5]]) {
    b.mBox(cx - 0.2, 0.48, cz - 0.2, cx + 0.2, 1.0, cz + 0.2, F.MARBLE);
  }

  // B) 榭身台明与十二根朱红檐柱（三开间四面开窗）
  b.mBox(-4.3, 0.48, -4.3, 4.3, 0.86, 4.3, F.STONE);
  b.mBox(-4.35, 0.48, -4.35, 4.35, 0.58, 4.35, F.STONE_D);
  const colX = [-3.7, -1.23, 1.23, 3.7];
  const cols = [];
  for (const x of colX) { cols.push([x, -3.7], [x, 3.7]); }
  for (const z of [-1.23, 1.23]) { cols.push([-3.7, z], [3.7, z]); }
  for (const [cx, cz] of cols) {
    b.mBox(cx - 0.2, 0.86, cz - 0.2, cx + 0.2, 1.02, cz + 0.2, F.STONE_D);
    b.mBox(cx - 0.14, 1.02, cz - 0.14, cx + 0.14, 4.28, cz + 0.14, F.RED);
  }

  // 四面花格窗（朱红窗框 + 暗青玻璃 + 细密步步锦棂条）
  const winX = (x0, x1, z, doorGap = false) => {
    const y0 = 1.02, y1 = 3.42;
    b.mBox(x0 + 0.17, y0 - 0.06, z - 0.10, x1 - 0.17, y0 + 0.12, z + 0.10, F.RED_D);
    b.mBox(x0 + 0.17, y1 - 0.04, z - 0.10, x1 - 0.17, y1 + 0.12, z + 0.10, F.RED_D);
    if (!doorGap) g.mBox(x0 + 0.17, y0 + 0.10, z - 0.03, x1 - 0.17, y1 - 0.04, z + 0.03, F.PAPER);
    for (let x = x0 + 0.32; x < x1 - 0.26; x += 0.44) {
      b.mBox(x - 0.035, y0 + (doorGap ? 1.55 : 0.1), z - 0.085, x + 0.035, y1 - 0.06, z + 0.085, F.RED);
    }
    const yStart = y0 + (doorGap ? 1.55 : 0.6);
    for (let y = yStart; y < y1 - 0.1; y += 0.5) {
      b.mBox(x0 + 0.17, y - 0.03, z - 0.085, x1 - 0.17, y + 0.03, z + 0.085, F.RED);
    }
  };
  const winZ = (z0, z1, x, doorGap = false) => {
    const y0 = 1.02, y1 = 3.42;
    b.mBox(x - 0.10, y0 - 0.06, z0 + 0.17, x + 0.10, y0 + 0.12, z1 - 0.17, F.RED_D);
    b.mBox(x - 0.10, y1 - 0.04, z0 + 0.17, x + 0.10, y1 + 0.12, z1 - 0.17, F.RED_D);
    if (!doorGap) g.mBox(x - 0.03, y0 + 0.10, z0 + 0.17, x + 0.03, y1 - 0.04, z1 - 0.17, F.PAPER);
    for (let z = z0 + 0.32; z < z1 - 0.26; z += 0.44) {
      b.mBox(x - 0.085, y0 + (doorGap ? 1.62 : 0.1), z - 0.035, x + 0.085, y1 - 0.06, z + 0.035, F.RED);
    }
    for (let y = y0 + (doorGap ? 1.62 : 0.6); y < y1 - 0.1; y += 0.5) {
      b.mBox(x - 0.085, y - 0.03, z0 + 0.17, x + 0.085, y + 0.03, z1 - 0.17, F.RED);
    }
  };
  const baysX = [[-3.7, -1.23], [-1.23, 1.23], [1.23, 3.7]];
  for (const [x0, x1] of baysX) winX(x0, x1, -3.7);
  for (const [x0, x1] of baysX) winX(x0, x1, 3.7);
  for (const [z0, z1] of baysX) winZ(z0, z1, 3.7);
  for (const [z0, z1] of [baysX[0], baysX[2]]) winZ(z0, z1, -3.7);
  // 西面中央开间为门洞（门楣以上仍做花格）
  winZ(-1.23, 1.23, -3.7, true);
  b.mBox(-1.30, 2.58, -3.86, 1.30, 2.72, -3.62, F.RED);
  b.mBox(-1.30, 2.48, -3.80, 1.30, 2.58, -3.66, F.RED_D);

  // 额枋、翠绿挂落与青蓝檐头彩画
  for (const side of [-1, 1]) {
    b.mBox(-3.86, 3.42, side * 3.56 - 0.16, 3.86, 3.58, side * 3.56 + 0.16, F.RED_D);
    b.mBox(-3.70, 3.58, side * 3.56 - 0.14, 3.70, 3.98, side * 3.56 + 0.14, F.RED);
    b.mBox(-3.70, 3.98, side * 3.56 - 0.16, 3.70, 4.10, side * 3.56 + 0.16, F.BLUE_EAVE);
  }
  for (const side of [-1, 1]) {
    b.mBox(side * 3.56 - 0.16, 3.42, -3.86, side * 3.56 + 0.16, 3.58, 3.86, F.RED_D);
    b.mBox(side * 3.56 - 0.14, 3.58, -3.70, side * 3.56 + 0.14, 3.98, 3.70, F.RED);
    b.mBox(side * 3.56 - 0.16, 3.98, -3.70, side * 3.56 + 0.16, 4.10, 3.70, F.BLUE_EAVE);
  }
  // 朱红挂落下的翠绿镂空花牙子（间隔布置，避免整圈糊死）
  for (let x = -3.4; x <= 3.4; x += 1.1) {
    b.mBox(x - 0.18, 3.30, -3.62, x + 0.18, 3.42, -3.50, F.JADE);
    b.mBox(x - 0.18, 3.30, 3.50, x + 0.18, 3.42, 3.62, F.JADE);
  }

  // C) 翠绿琉璃瓦歇山大顶（0.25m 起翘瓦垄）
  b.pitchedRoof({
    x0: -4.9, z0: -4.9, x1: 4.9, z1: 4.9,
    eaveY: 4.10, ridgeY: 5.95, axis: 'x', hip: true, upturn: 0.32,
    tileA: F.ROOF_G, tileB: F.ROOF_G_D, ridgeHex: F.RIDGE, eaveTrimHex: F.BLUE_EAVE,
  });
  // 正脊两端鸱吻
  for (const s of [-1, 1]) {
    b.mBox(s * 0.55 - 0.14, 5.95, -0.3, s * 0.55 + 0.14, 6.35, 0.3, F.RIDGE);
  }

  // D) 左右曲廊（北、南各一进，卷棚绿瓦，临水一侧设矮石栏）
  for (const side of [-1, 1]) {
    const zIn = side * 4.3, zOut = side * 6.6;
    const z0 = Math.min(zIn, zOut), z1 = Math.max(zIn, zOut);
    b.mBox(-4.9, 0.48, z0, 4.9, 0.86, z1, F.STONE);
    b.mBox(-4.95, 0.42, z0 - 0.05, 4.95, 0.52, z0 + 0.05, F.STONE_D);
    for (const x of [-4.6, -1.5, 1.5, 4.6]) {
      b.mBox(x - 0.13, 0.86, z0 + 0.14, x + 0.13, 3.05, z0 + 0.40, F.RED);
      b.mBox(x - 0.13, 0.86, z1 - 0.40, x + 0.13, 3.05, z1 - 0.14, F.RED);
      b.mBox(x - 0.16, 0.70, z0 + 0.10, x + 0.16, 0.90, z0 + 0.44, F.STONE_D);
      b.mBox(x - 0.16, 0.70, z1 - 0.44, x + 0.16, 0.90, z1 - 0.10, F.STONE_D);
    }
    b.mBox(-4.9, 3.05, z0 + 0.14, 4.9, 3.22, z0 + 0.40, F.RED_D);
    b.mBox(-4.9, 3.05, z1 - 0.40, 4.9, 3.22, z1 - 0.14, F.RED_D);
    b.mBox(-4.9, 2.98, z0 + 0.14, 4.9, 3.08, z1 - 0.14, F.JADE);
    b.pitchedRoof({
      x0: -5.1, z0: z0 - 0.25, x1: 5.1, z1: z1 + 0.25,
      eaveY: 3.22, ridgeY: 3.86, axis: 'x', juanpeng: true,
      tileA: F.ROOF_G, tileB: F.ROOF_G_D, ridgeHex: F.RIDGE, eaveTrimHex: F.BLUE_EAVE,
    });
    // 临水石栏（沿曲廊外侧，望柱 2m 一根）
    if (side > 0) {
      b.marbleBalustrade({ x0: -4.85, z0: 6.45, x1: 4.85, z1: 6.45, baseY: 0.52, height: 0.62, postStep: 2.0, stoneHex: F.STONE, darkHex: F.STONE_D });
    } else {
      b.marbleBalustrade({ x0: -4.85, z0: -6.45, x1: 4.85, z1: -6.45, baseY: 0.52, height: 0.62, postStep: 2.0, stoneHex: F.STONE, darkHex: F.STONE_D });
    }
    // 曲廊入水石墩
    for (const x of [-3.6, 0, 3.6]) {
      b.mBox(x - 0.35, -2.3, side * 6.1 - 0.35, x + 0.35, 0.5, side * 6.1 + 0.35, F.STONE_D);
    }
  }

  // E) 廊榭曲桥（原“藕香榭曲折竹桥”）：实景是连接花架廊与藕香榭的曲折石桥，青石桥面 + 石望柱栏板
  const path = OUXIANG_BRIDGE_PATH.map(([wx, wz]) => [wx - ox, wz - oz]);
  if (path[path.length - 1][0] < -5.4) path.push([-5.4, 0]);
  const deckBoxes = [];
  for (let i = 1; i < path.length; i++) {
    const [x0, z0] = path[i - 1];
    const [x1, z1] = path[i];
    const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
    const minX = Math.min(x0, x1) - 0.9;
    const maxX = Math.max(x0, x1) + 0.9;
    const minZ = Math.min(z0, z1) - 0.9;
    const maxZ = Math.max(z0, z1) + 0.9;
    b.mBox(minX, 0.04, minZ, maxX, 0.30, maxZ, (x, y, z) => (((alongX ? x : z) >> 2) & 1) ? F.STONE : F.STONE_D);
    deckBoxes.push([minX, -0.1, minZ, maxX, 0.30, maxZ]);
    // 两侧石望柱 + 栏板
    const railSides = alongX ? [[minZ + 0.08, 0], [maxZ - 0.08, 0]] : [[minX + 0.08, 1], [maxX - 0.08, 1]];
    for (const [railPos, vert] of railSides) {
      if (vert === 1) {
        b.mBox(railPos - 0.09, 0.30, minZ, railPos + 0.09, 1.02, minZ + 0.09, F.STONE_D);
        b.mBox(railPos - 0.09, 0.30, maxZ - 0.09, railPos + 0.09, 1.02, maxZ, F.STONE_D);
        const from = Math.min(z0, z1), to = Math.max(z0, z1);
        const steps = Math.max(1, Math.round((to - from) / 1.8));
        for (let s = 0; s <= steps; s++) {
          const zz = from + ((to - from) * s) / steps;
          b.mBox(railPos - 0.09, 0.96, zz - 0.09, railPos + 0.09, 1.10, zz + 0.09, F.STONE);
        }
        b.mBox(railPos - 0.06, 0.86, from, railPos + 0.06, 0.96, to, F.STONE);
        b.mBox(railPos - 0.05, 0.52, from, railPos + 0.05, 0.64, to, F.STONE);
      } else {
        b.mBox(minX, 0.30, railPos - 0.09, minX + 0.09, 1.02, railPos + 0.09, F.STONE_D);
        b.mBox(maxX - 0.09, 0.30, railPos - 0.09, maxX, 1.02, railPos + 0.09, F.STONE_D);
        const from = Math.min(x0, x1), to = Math.max(x0, x1);
        const steps = Math.max(1, Math.round((to - from) / 1.8));
        for (let s = 0; s <= steps; s++) {
          const xx = from + ((to - from) * s) / steps;
          b.mBox(xx - 0.09, 0.96, railPos - 0.09, xx + 0.09, 1.10, railPos + 0.09, F.STONE);
        }
        b.mBox(from, 0.86, railPos - 0.06, to, 0.96, railPos + 0.06, F.STONE);
        b.mBox(from, 0.52, railPos - 0.05, to, 0.64, railPos + 0.05, F.STONE);
      }
    }
    // 入水石桥墩（替换竹桩）
    const span = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
    const posts = Math.max(1, Math.round(span / 2.6));
    for (let s = 0; s <= posts; s++) {
      const t = s / posts;
      const px = x0 + (x1 - x0) * t;
      const pz = z0 + (z1 - z0) * t;
      for (const off of [-0.62, 0.62]) {
        const sx = alongX ? px : px + off;
        const sz = alongX ? pz + off : pz;
        b.mBox(sx - 0.14, -2.2, sz - 0.14, sx + 0.14, 0.10, sz + 0.14, F.STONE_D);
      }
    }
  }
  // 岸端登桥青石踏步
  b.mBox(-35.4, -0.2, 10.4, -33.0, 0.34, 13.6, F.STONE);
  b.mBox(-35.4, 0.34, 10.4, -34.4, 0.6, 13.6, F.STONE_D);

  // F) 匾额「藕香榭」与曲廊「涵清」匾
  const grp = placeFine(solidMat, glowMat, b, g, ox, oz, collider, snowMeshes, {
    name: 'ouxiang-xie',
    snowMinY: 3.1,
    snowAllow: isGreenRoofHex,
    decorate: (root) => {
      const mainSign = createSignboard({
        title: '藕香榭', width: 2.5, height: 0.9,
        bgColor: '#132a4a', borderColor: '#c9a24a', textColor: '#f4d97e', seal: '',
      });
      mainSign.position.set(-3.92, 3.98, 0);
      mainSign.rotation.y = -Math.PI / 2;
      const hanQing = createSignboard({
        title: '涵清', width: 1.75, height: 0.72,
        bgColor: '#3a1410', borderColor: '#c9a24a', textColor: '#f2d789', seal: '',
      });
      hanQing.position.set(0.4, 3.42, 6.78);
      root.add(mainSign, hanQing);
      // 檐下四盏暖光宫灯
      for (const [cx, cz] of cols) {
        const lamp = new THREE.Mesh(
          new THREE.BoxGeometry(0.26, 0.34, 0.26),
          new THREE.MeshStandardMaterial({ color: '#c62f20', emissive: '#ff7a38', emissiveIntensity: 0.75, roughness: 0.6 }),
        );
        lamp.position.set(cx * 0.92, 3.24, cz * 0.92);
        root.add(lamp);
      }
    },
    colliders: [
      [-5.7, -2.5, -5.7, 5.7, 0.48, 5.7],
      [-4.3, 0.48, -4.0, 4.3, 4.35, -3.4],
      [-4.3, 0.48, 3.4, 4.3, 4.35, 4.0],
      [3.4, 0.48, -4.0, 4.3, 4.35, 4.0],
      [-4.3, 0.48, -4.0, -3.4, 4.35, -1.3],
      [-4.3, 0.48, 1.3, -3.4, 4.35, 4.0],
      [-5.0, 4.1, -5.0, 5.0, 6.1, 5.0],
      [-4.9, 0.48, -6.7, 4.9, 3.3, -4.2],
      [-4.9, 0.48, 4.2, 4.9, 3.3, 6.7],
      ...deckBoxes,
    ],
  });
  return grp;
}

// 2. 西区 · 龙泉池 (-795, 108) + 跨渠小石桥 (-795, 38)
function buildLongquanPool(solidMat, glowMat, collider, snowMeshes) {
  const root = new THREE.Group();
  // 龙泉池：自然的太湖石涌泉池（替换“棋盘格泳池 + 4m 方块假山”）
  const b = new FineVox(0.25);
  const g = new FineVox(0.25);
  const inside = (x, z, k = 1) => Math.pow(Math.abs(x) / (5.8 * k), 4) + Math.pow(Math.abs(z) / (4.4 * k), 4) <= 1;
  for (let ix = -28; ix <= 28; ix++) {
    for (let iz = -22; iz <= 22; iz++) {
      const x = ix * 0.25, z = iz * 0.25;
      if (inside(x, z)) {
        // 池底青石 + 分层的泉水（中央浅、边缘深，不再是黑白棋盘）
        const r = Math.pow(Math.abs(x) / 5.8, 4) + Math.pow(Math.abs(z) / 4.4, 4);
        for (let iy = -3; iy <= -2; iy++) b.set(ix, iy, iz, (iy & 1) ? F.STONE_D : F.GRAY_BRICK_D);
        // 水面比池沿低一格，读得出“池”而不是浮在水上的圆盘
        b.set(ix, -1, iz, r < 0.35 ? 0x8fdfe9 : (r < 0.7 ? 0x4fb8cc : 0x2f8fa8));
      } else if (inside(x, z, 1.09)) {
        // 池沿压顶青石：低矮一圈，不喧宾夺主
        b.set(ix, 0, iz, F.STONE);
        b.set(ix, 1, iz, 0xc7c0b3);
        if (((ix * 7 + iz * 13) % 11) === 0) b.set(ix, 2, iz, F.STONE_D);
      } else if (inside(x, z, 1.32)) {
        // 外围缓坡草地边的自然石
        if (((ix * 5 + iz * 11) % 7) === 0) {
          b.set(ix, 0, iz, F.STONE_D);
          b.set(ix, 1, iz, 0xb9b2a5);
        }
      }
    }
  }
  // 三处涌泉（白色水花 + 微光）
  for (const [sx, sz] of [[-1.8, 0.2], [1.6, -1.4], [0.4, 2.0]]) {
    b.mBox(sx - 0.35, 0.2, sz - 0.35, sx + 0.35, 0.5, sz + 0.35, 0xdff6ff);
    b.mBox(sx - 0.18, 0.5, sz - 0.18, sx + 0.18, 0.75, sz + 0.18, 0xffffff);
    g.mBox(sx - 0.3, 0.3, sz - 0.3, sx + 0.3, 0.35, sz + 0.3, 0x7fe9ff);
  }
  // 西侧涌泉叠石与出水口
  b.taihuRockery([
    { x: -5.6, z: 2.6, rx: 1.1, rz: 1.0, h: 2.2 },
    { x: -5.0, z: -1.8, rx: 1.0, rz: 1.2, h: 2.8 },
    { x: 5.2, z: 1.2, rx: 1.2, rz: 1.0, h: 1.9 },
    { x: 3.6, z: -3.6, rx: 1.0, rz: 0.9, h: 2.0 },
    { x: -2.6, z: -3.9, rx: 1.3, rz: 0.9, h: 2.4 },
  ], F.TAIHU, 33);
  // 出水石渠（池南接龙泉溪）
  b.mBox(-0.9, 0.0, 4.2, 0.9, 0.35, 5.4, F.STONE_D);
  b.mBox(-0.7, 0.1, 4.2, 0.7, 0.28, 5.4, 0x4fb8cc);
  // 池畔石碑与石灯
  b.mBox(6.6, 0, 3.4, 7.6, 0.4, 4.9, F.STONE);
  b.mBox(6.8, 0.4, 3.5, 7.4, 2.2, 4.8, F.STONE_D);
  b.mBox(6.95, 2.1, 3.55, 7.25, 2.35, 4.75, F.STONE);
  // 石灯
  b.mBox(6.0, 0, -3.9, 6.6, 0.3, -3.3, F.STONE_D);
  b.mBox(6.15, 0.3, -3.75, 6.45, 1.15, -3.45, F.STONE);
  b.mBox(5.9, 1.15, -4.0, 6.7, 1.55, -3.2, F.STONE_D);
  g.mBox(6.1, 1.2, -3.8, 6.5, 1.5, -3.4, 0xffd27f);

  const grp = placeFine(solidMat, glowMat, b, g, -845, 108, collider, snowMeshes, {
    name: 'longquan-pool', snowMinY: 1.6, snowAllow: isGrayRoofHex,
    colliders: [
      [-6.4, 0, -5.0, 6.4, 0.6, 5.0],
      [6.4, 0, 3.3, 7.7, 2.4, 5.0],
    ],
    decorate: (rt) => {
      const sign = createSignboard({
        title: '龙泉池', subtitle: '引五龙潭清泉入湖', width: 1.7, height: 2.0, vertical: true,
        bgColor: '#1f3644', borderColor: '#c9a24a', textColor: '#f0d27a', seal: '',
      });
      sign.position.set(7.35, 1.35, -1.0);
      sign.rotation.y = Math.PI / 2;
      rt.add(sign);
    },
  });
  grp.position.set(-845, 2, 108);
  root.add(grp);

  // 2b) 柳岸桥西侧锦鲤水湾：自然太湖石叠石驳岸 + 龙泉池东出跌水口 + 锦鲤群 + 桥西北「大明湖」立碑 + 双头古风路灯
  // 对照实景图 A区 04_柳岸桥_水湾叠石宽幅.jpg / 06_柳岸桥_夜景圆月倒影_齐鲁壹点.jpg
  {
    const wb = new FineVox(0.25);
    const wg = new FineVox(0.25);

    // 1) 西端衔接龙泉池的叠石跌水口（水湾西岸 x≈-5.5, z≈-2.5 相对 (-833, 116)）
    wb.taihuRockery([
      { x: -5.4, z: -3.4, rx: 1.35, rz: 1.15, h: 1.85 },
      { x: -5.8, z: -0.6, rx: 1.25, rz: 1.1, h: 1.45 },
      { x: -4.2, z: -4.6, rx: 1.4, rz: 1.0, h: 1.25 },
      // 北岸自然湖石驳岸（沿 z≈-4.6..-4.2 向东延伸，留出立碑前观景净空避免遮挡「大明湖」碑字）
      { x: -1.8, z: -4.8, rx: 1.35, rz: 0.95, h: 0.95 },
      { x: 0.6, z: -4.7, rx: 1.25, rz: 0.9, h: 0.85 },
      { x: 2.1, z: -4.65, rx: 0.9, rz: 0.75, h: 0.55 },
      // 南岸自然湖石驳岸（沿 z≈+4.5..+4.8 向东延伸至柳岸桥西南桥头）
      { x: -4.5, z: 3.6, rx: 1.3, rz: 1.05, h: 1.1 },
      { x: -2.0, z: 4.7, rx: 1.4, rz: 0.95, h: 0.95 },
      { x: 0.6, z: 4.8, rx: 1.35, rz: 0.95, h: 0.85 },
      { x: 3.2, z: 4.7, rx: 1.25, rz: 0.9, h: 0.95 },
    ], F.TAIHU, 67);

    // 跌水白沫（自西端叠石落入锦鲤湾）
    wb.mBox(-5.0, -0.45, -2.4, -4.1, 0.25, -1.6, 0xdff6ff);
    wb.mBox(-4.6, -0.55, -2.2, -3.7, -0.15, -1.7, 0xffffff);
    wg.mBox(-4.8, -0.35, -2.3, -4.0, -0.2, -1.7, 0x7fe9ff);

    // 2) 北岸临水青石压顶石矶平台（供游人观桥倒影与立碑）
    wb.mBox(0.6, -0.8, -5.8, 5.2, 0.12, -4.4, F.STONE);
    wb.mBox(0.6, 0.12, -4.65, 5.2, 0.22, -4.35, F.STONE_D);

    // 3) 锦鲤水湾游鱼（潜于水面以下 y≈1.22..1.30 即相对 -0.78..-0.70，细小灵动不浮出水面）
    const koiSpots = [
      [-1.8, -0.8, 0xe84822], [-1.2, 0.6, 0xf27b26], [-0.4, -0.3, 0xf4f0e8],
      [0.3, 1.1, 0xe84822], [1.1, -0.6, 0xf27b26], [1.8, 0.4, 0xe84822],
      [2.4, -0.9, 0xf27b26], [2.9, 0.8, 0xf4f0e8], [0.8, 0.2, 0xe84822],
      [-2.5, 1.2, 0xf27b26], [-0.6, 1.7, 0xe84822], [1.6, 1.5, 0xf27b26],
    ];
    for (const [kx, kz, kc] of koiSpots) {
      wb.mBox(kx - 0.18, -0.78, kz - 0.06, kx + 0.18, -0.70, kz + 0.06, kc);
      wb.mBox(kx + 0.16, -0.77, kz - 0.04, kx + 0.28, -0.71, kz + 0.04, 0xf5c89a);
    }

    // 4) 桥西北侧「大明湖」立碑（对照 06 图：石基座 + 竖式厚青石碑 + 碑底暖金地灯）
    wb.mBox(2.4, 0.0, -6.3, 4.1, 0.38, -5.3, F.STONE_D);
    wb.mBox(2.65, 0.38, -6.05, 3.85, 2.35, -5.55, 0x8f887b);
    wb.mBox(2.58, 2.32, -6.10, 3.92, 2.48, -5.50, F.STONE);
    wg.mBox(2.85, 0.40, -5.45, 3.65, 0.52, -5.30, 0xffbe55); // 碑前夜间洗墙地灯

    // 5) 桥西侧南北双头古风路灯（对照 04 / 06 图）
    for (const [lx, lz] of [[4.7, -5.2], [4.7, 5.2]]) {
      wb.mBox(lx - 0.18, 0.0, lz - 0.18, lx + 0.18, 0.35, lz + 0.18, F.STONE_D);
      wb.mBox(lx - 0.08, 0.35, lz - 0.08, lx + 0.08, 3.25, lz + 0.08, 0x3a2f2a);
      wb.mBox(lx - 0.58, 2.98, lz - 0.06, lx + 0.58, 3.12, lz + 0.06, 0x3a2f2a);
      for (const sx of [-0.46, 0.46]) {
        wb.mBox(lx + sx - 0.14, 3.10, lz - 0.14, lx + sx + 0.14, 3.20, lz + 0.14, 0x3a2f2a);
        wg.mBox(lx + sx - 0.11, 3.20, lz - 0.11, lx + sx + 0.11, 3.62, lz + 0.11, 0xffd573);
        wb.mBox(lx + sx - 0.16, 3.62, lz - 0.16, lx + sx + 0.16, 3.74, lz + 0.16, 0x3a2f2a);
      }
    }

    const bayGrp = placeFine(solidMat, glowMat, wb, wg, -833, 116, collider, snowMeshes, {
      name: 'liuan-west-bay',
      snowMinY: 1.5,
      snowAllow: isGrayRoofHex,
      colliders: [
        [2.3, 0, -6.4, 4.2, 2.5, -5.45], // 大明湖石碑碰撞盒
      ],
      decorate: (rt) => {
        const steleSign = createSignboard({
          title: '大明湖',
          width: 1.05,
          height: 1.75,
          vertical: true,
          bgColor: '#7d7568',
          borderColor: '#b5aa98',
          textColor: '#d9532f',
          seal: '',
        });
        steleSign.position.set(3.25, 1.38, -5.35);
        rt.add(steleSign);
      },
    });
    bayGrp.position.set(-833, 2, 116);
    root.add(bayGrp);
  }

  return root;
}

// 3. 西区 · 鸳鸯亭 (-798, -62) + 湖西码头 (-790, -48，西接陆岸 x=-795、东挑深水 x=-782)
function buildYuanyangAndHuxiDock(solidMat, glowMat, collider, snowMeshes) {
  const root = new THREE.Group();

  // A) 鸳鸯亭：两座方亭以一角对角相接（此前两亭台基/屋顶各重叠 2m，糊成一座大棚，是西岸最刺眼的错误之一）
  {
    const b = new FineVox(0.25);
    const g = new FineVox(0.25);
    const centers = [[-3.38, -3.38], [3.38, 3.38]];
    const boxes = [];
    for (const [cx, cz] of centers) {
      // 青石台基
      b.mBox(cx - 3.3, -1.2, cz - 3.3, cx + 3.3, 0.40, cz + 3.3, (x, y) => ((y >> 1) & 1) ? F.STONE_D : F.STONE);
      b.mBox(cx - 3.1, 0.40, cz - 3.1, cx + 3.1, 0.52, cz + 3.1, F.STONE);
      // 四根青石方柱 + 木额枋
      for (const [dx, dz] of [[-2.65, -2.65], [2.65, -2.65], [-2.65, 2.65], [2.65, 2.65]]) {
        b.mBox(cx + dx - 0.22, 0.52, cz + dz - 0.22, cx + dx + 0.22, 0.78, cz + dz + 0.22, F.STONE_D);
        b.mBox(cx + dx - 0.16, 0.78, cz + dz - 0.16, cx + dx + 0.16, 3.95, cz + dz + 0.16, F.RED_D);
      }
      for (const s2 of [-1, 1]) {
        b.mBox(cx - 2.85, 3.72, cz + s2 * 2.65 - 0.14, cx + 2.85, 3.98, cz + s2 * 2.65 + 0.14, F.WOOD);
        b.mBox(cx + s2 * 2.65 - 0.14, 3.72, cz - 2.85, cx + s2 * 2.65 + 0.14, 3.98, cz + 2.85, F.WOOD);
      }
      // 美人靠（北、东两面整段美人靠；南、西两面居中留 2.0m 净宽入口并配单级青石踏步，确保可顺畅进亭）
      b.mBox(cx - 2.5, 0.52, cz - 2.55 - 0.16, cx + 2.5, 1.02, cz - 2.55 + 0.16, F.WOOD_L); // 北面整段
      b.mBox(cx + 2.55 - 0.16, 0.52, cz - 2.5, cx + 2.55 + 0.16, 1.02, cz + 2.5, F.WOOD_L); // 东面整段
      // 南面（+z）留中段 [-1.0, +1.0] 入口
      b.mBox(cx - 2.5, 0.52, cz + 2.55 - 0.16, cx - 1.0, 1.02, cz + 2.55 + 0.16, F.WOOD_L);
      b.mBox(cx + 1.0, 0.52, cz + 2.55 - 0.16, cx + 2.5, 1.02, cz + 2.55 + 0.16, F.WOOD_L);
      // 西面（-x）留中段 [-1.0, +1.0] 入口
      b.mBox(cx - 2.55 - 0.16, 0.52, cz - 2.5, cx - 2.55 + 0.16, 1.02, cz - 1.0, F.WOOD_L);
      b.mBox(cx - 2.55 - 0.16, 0.52, cz + 1.0, cx - 2.55 + 0.16, 1.02, cz + 2.5, F.WOOD_L);
      // 南、西两处入口青石踏步（高 0.26m，衔接地坪与 0.52m 台基）
      b.mBox(cx - 1.0, -0.2, cz + 3.3, cx + 1.0, 0.26, cz + 3.9, F.STONE);
      b.mBox(cx - 3.9, -0.2, cz - 1.0, cx - 3.3, 0.26, cz + 1.0, F.STONE);
      // 灰瓦四角攒尖顶（凹曲屋面 + 垂脊 + 宝顶）
      b.pitchedRoof({
        x0: cx - 3.55, z0: cz - 3.55, x1: cx + 3.55, z1: cz + 3.55,
        eaveY: 3.98, ridgeY: 5.72, axis: 'z', hip: true,
        tileA: 0x565e67, tileB: 0x4d555e, ridgeHex: 0x9aa2ab, eaveTrimHex: 0x9aa2ab,
      });
      g.mBox(cx - 0.5, 3.2, cz - 0.5, cx - 0.25, 3.55, cz - 0.25, F.LANTERN);
      // 碰撞：台基只压到台面高度，柱/美人靠各自成盒且南/西留 2.0m 净口，亭内净空留通
      boxes.push([cx - 3.3, -1.2, cz - 3.3, cx + 3.3, 0.52, cz + 3.3]);                     // 台基
      boxes.push([cx - 1.0, -0.2, cz + 3.3, cx + 1.0, 0.26, cz + 3.9]);                     // 南入口踏步
      boxes.push([cx - 3.9, -0.2, cz - 1.0, cx - 3.3, 0.26, cz + 1.0]);                     // 西入口踏步
      for (const [dx, dz] of [[-2.65, -2.65], [2.65, -2.65], [-2.65, 2.65], [2.65, 2.65]]) {
        boxes.push([cx + dx - 0.22, 0.52, cz + dz - 0.22, cx + dx + 0.22, 3.98, cz + dz + 0.22]);  // 四柱
      }
      boxes.push([cx - 2.5, 0.52, cz - 2.55 - 0.16, cx + 2.5, 1.02, cz - 2.55 + 0.16]);     // 北美人靠
      boxes.push([cx + 2.55 - 0.16, 0.52, cz - 2.5, cx + 2.55 + 0.16, 1.02, cz + 2.5]);     // 东美人靠
      boxes.push([cx - 2.5, 0.52, cz + 2.55 - 0.16, cx - 1.0, 1.02, cz + 2.55 + 0.16]);     // 南美人靠左段
      boxes.push([cx + 1.0, 0.52, cz + 2.55 - 0.16, cx + 2.5, 1.02, cz + 2.55 + 0.16]);     // 南美人靠右段
      boxes.push([cx - 2.55 - 0.16, 0.52, cz - 2.5, cx - 2.55 + 0.16, 1.02, cz - 1.0]);     // 西美人靠北段
      boxes.push([cx - 2.55 - 0.16, 0.52, cz + 1.0, cx - 2.55 + 0.16, 1.02, cz + 2.5]);     // 西美人靠南段
      boxes.push([cx - 3.5, 3.9, cz - 3.5, cx + 3.5, 6.0, cz + 3.5]);                       // 屋面（高于头顶，不挡通行）
    }
    // 亭畔太湖石与竖题
    b.taihuRockery([{ x: -4.9, z: 5.6, rx: 1.15, rz: 1.0, h: 2.3 }], undefined, 21);
    const grp = placeFine(solidMat, glowMat, b, g, -798, -62, collider, snowMeshes, {
      name: 'yuanyang-ting', snowMinY: 3.9, snowAllow: isGrayRoofHex, colliders: boxes,
      decorate: (rt) => {
        const sign = createSignboard({
          title: '鸳鸯亭', width: 2.5, height: 0.95,
          bgColor: '#2f2d2a', borderColor: '#c9a24a', textColor: '#f1d98a', seal: '',
        });
        sign.position.set(-3.3, 3.0, -6.98);
        sign.rotation.y = Math.PI;
        const rockSign = createSignboard({
          title: '鸳鸯亭', width: 0.9, height: 1.8, vertical: true,
          bgColor: '#5c5850', borderColor: '#8d877c', textColor: '#c92a2a', seal: '',
        });
        rockSign.position.set(4.55, 1.6, -4.35);
        rockSign.rotation.y = 0.4;
        rt.add(sign, rockSign);
      },
    });
    grp.position.set(-798, 2, -62);
    root.add(grp);
  }

  // B) 湖西码头：低平石埠头 + 候船雨棚 + 系船桩（原“黑漆牌楼 + 棋盘格甲板”完全不是码头形制）
  {
    const b = new FineVox(0.25);
    const g = new FineVox(0.25);
    // 石砌埠头：西侧接岸、东侧入水
    b.mBox(-7.2, -2.4, -6.6, 8.0, 0.34, 6.6, F.STONE_D);
    b.mBox(-7.0, 0.34, -6.4, 7.8, 0.50, 6.4, (x, y, z) => (((x + z) >> 2) & 1) ? F.WOOD_L : 0x7d5334);
    // 三面压檐石 + 木质防撞护舷
    b.mBox(7.55, 0.30, -6.5, 7.95, 0.58, 6.5, F.MARBLE);
    b.mBox(-7.2, 0.30, -6.6, 7.95, 0.58, -6.2, F.MARBLE);
    b.mBox(-7.2, 0.30, 6.2, 7.95, 0.58, 6.6, F.MARBLE);
    b.mBox(7.95, -0.4, -6.4, 8.18, 0.42, 6.4, F.WOOD);
    // 系船桩（东端两只、南北各两只）
    for (const [px, pz] of [[7.0, -5.4], [7.0, 5.4], [-1.0, -5.4], [-1.0, 5.4]]) {
      b.mCylinder(px, 0.45, pz, 0.28, 0.22, 1.15, F.WOOD);
      b.mCylinder(px, 1.55, pz, 0.34, 0.30, 0.12, F.WOOD_L);
    }
    // 候船雨棚（西侧，卷棚灰瓦，四柱，开敞）
    for (const [px, pz] of [[-6.2, -3.6], [-6.2, 3.6], [-1.4, -3.6], [-1.4, 3.6]]) {
      b.mBox(px - 0.14, 0.50, pz - 0.14, px + 0.14, 3.05, pz + 0.14, F.RED);
    }
    b.mBox(-6.4, 3.05, -3.8, -1.2, 3.22, -3.5, F.RED_D);
    b.mBox(-6.4, 3.05, 3.5, -1.2, 3.22, 3.8, F.RED_D);
    b.pitchedRoof({
      x0: -6.7, z0: -4.1, x1: -0.9, z1: 4.1,
      eaveY: 3.22, ridgeY: 3.95, axis: 'z', juanpeng: true,
      tileA: 0x59616a, tileB: 0x515962, ridgeHex: 0x9aa2ab, eaveTrimHex: F.RED_D,
    });
    // 候船长凳与两只救生圈
    b.mBox(-5.6, 0.50, -1.2, -4.6, 1.00, 1.2, F.WOOD_L);
    for (const pz of [-2.2, 2.2]) {
      b.mBox(6.15, 1.55, pz - 0.55, 6.4, 2.65, pz + 0.55, 0xdd4a1e);
      b.mBox(6.4, 1.55, pz - 0.55, 6.65, 2.65, pz + 0.55, 0xdd4a1e);
      b.mBox(6.15, 1.55, pz - 0.55, 6.65, 1.8, pz + 0.55, 0xdd4a1e);
      b.mBox(6.15, 2.4, pz - 0.55, 6.65, 2.65, pz + 0.55, 0xdd4a1e);
    }
    // 岸侧上埠台阶
    b.mBox(-7.6, -0.2, -1.1, -6.9, 0.46, 1.1, F.STONE);
    b.mBox(-8.1, -0.2, -1.1, -7.6, 0.28, 1.1, F.STONE_D);

    const grp = placeFine(solidMat, glowMat, b, g, -790, -48, collider, snowMeshes, {
      name: 'huxi-dock', snowMinY: 3.1, snowAllow: isGrayRoofHex,
      colliders: [
        [-7.2, -2.4, -6.6, 8.0, 0.5, 6.6],
        [-6.7, 3.1, -4.0, -0.9, 4.0, 4.0],
      ],
      decorate: (rt) => {
        const sign = createSignboard({
          title: '湖西码头', subtitle: '大明湖西岸游船', width: 2.9, height: 1.15,
          bgColor: '#162d54', borderColor: '#c9a24a', textColor: '#f1d98a', seal: '',
        });
        sign.position.set(-2.6, 2.55, 3.86);
        rt.add(sign);
        for (const pz of [-3.6, 3.6]) {
          const lamp = new THREE.Mesh(
            new THREE.BoxGeometry(0.3, 0.4, 0.3),
            new THREE.MeshStandardMaterial({ color: '#c62f20', emissive: '#ff7a38', emissiveIntensity: 0.7, roughness: 0.6 }),
          );
          lamp.position.set(-1.4, 3.3, pz);
          rt.add(lamp);
        }
      },
    });
    grp.position.set(-790, 2, -48);
    root.add(grp);
  }

  return root;
}

// 4. 西区 · 扇面亭 (-435, 209)（校准移至奎虚书藏南翼以南、扇面泉西侧绿地，避开实测奎虚书藏北翼！）
function buildShanmianPavilion(solidMat, glowMat, collider, snowMeshes) {
  // 真·扇形平面（60° 折扇扇面，扇轴朝南、扇弧朝北临湖），替换此前“长方形黑棚”
  const b = new FineVox(0.25);
  const g = new FineVox(0.25);
  const R = 6.8;
  const HALF = Math.PI / 3;
  const AX = 0, AZ = 2.2;
  const u = 0.25;
  const isRidge = (ang, r) => {
    const near = [-Math.PI / 3, -Math.PI / 6, 0, Math.PI / 6, Math.PI / 3];
    return near.some((a) => Math.abs(ang - a) * r < 0.16);
  };
  for (let ix = -Math.ceil((R + 0.6) / u); ix <= Math.ceil((R + 0.6) / u); ix++) {
    for (let iz = -Math.ceil((R + 0.6) / u); iz <= Math.ceil((R + 0.6) / u); iz++) {
      const x = ix * u, z = iz * u;
      const dz = z - AZ;
      const r = Math.hypot(x, dz);
      const ang = Math.atan2(x, -dz);
      if (r > R + 0.15 || Math.abs(ang) > HALF + 0.02) continue;
      // 石台（扫掠扇面）
      b.set(ix, b.toIdx(0.0), iz, ((ix >> 2) + (iz >> 2)) & 1 ? F.STONE : 0xc3bcae);
      for (let iy = 0; iy <= 5; iy++) b.set(ix, iy, iz, ((iy >> 1) & 1) ? F.STONE_D : 0xc7c0b3);
      b.set(ix, 6, iz, F.STONE);
      // 檐口压顶
      if (r > R - 0.35) b.set(ix, 7, iz, F.MARBLE);
      // 扇形屋面：由扇轴向扇弧缓降，0.25m 瓦垄 + 五道垂脊
      const t = Math.min(1, r / R);
      const hM = 4.05 + 1.45 * Math.pow(1 - t, 1.15);
      const iyS = b.toIdx(hM);
      const ridge = isRidge(ang, r);
      const iyEave = b.toIdx(4.0);
      for (let iy = iyEave; iy < iyS; iy++) b.set(ix, iy, iz, F.ROOF_D);
      b.set(ix, iyS, iz, ridge ? 0x7f8891 : (((ix + iz) & 1) ? 0x4b535c : 0x535b64));
      if (r > R - 0.3) b.set(ix, iyEave, iz, F.BLUE_EAVE);
      if (ridge) b.set(ix, iyS + 1, iz, 0x6d7680);
    }
  }
  // 扇弧五根朱红檐柱 + 柱间矮栏
  const colAng = [-HALF + 0.06, -Math.PI / 6, 0, Math.PI / 6, HALF - 0.06];
  for (const a of colAng) {
    const px = Math.sin(a) * (R - 0.55);
    const pz = AZ - Math.cos(a) * (R - 0.55);
    b.mBox(px - 0.16, 0.15, pz - 0.16, px + 0.16, 4.05, pz + 0.16, F.RED);
    b.mBox(px - 0.2, 0.15, pz - 0.2, px + 0.2, 0.4, pz + 0.2, F.STONE_D);
  }
  for (let a = -HALF + 0.1; a <= HALF - 0.1; a += 0.06) {
    const px = Math.sin(a) * (R - 0.5);
    const pz = AZ - Math.cos(a) * (R - 0.5);
    b.mBox(px - 0.05, 0.4, pz - 0.05, px + 0.05, 0.95, pz + 0.05, F.STONE_D);
    b.mBox(px - 0.04, 0.9, pz - 0.04, px + 0.04, 0.98, pz + 0.04, F.MARBLE);
  }
  // 扇轴一端：短墙挂匾
  b.mBox(-1.0, 0.35, AZ - 0.45, 1.0, 3.55, AZ - 0.1, F.WALL_W);
  b.mBox(-0.4, 0.35, AZ - 0.2, 0.4, 3.55, AZ + 0.02, F.RED);
  // 东南翼 5 级登台石阶（宽 2.0m、每级高 0.30m / 踏面 0.40m，使玩家可从地面 y=2.0 顺畅登上 1.5m 高石台进入亭内）
  const stairX0 = 2.4, stairX1 = 4.4;
  for (let s = 0; s < 5; s++) {
    const syTop = 1.5 - s * 0.3;
    const sz0 = -0.15 + s * 0.4;
    const sz1 = 0.55 + s * 0.4;
    b.mBox(stairX0, 0, sz0, stairX1, syTop, sz1, (s & 1) ? F.STONE : F.STONE_D);
  }
  // 碰撞：按扇形扫掠分带（台基 0..1.5、压顶环 1.5..2.0、五柱、弧栏），此前的 14×7.4 矩形既高出台面 1.4m 又伸出扇面外
  const shanColliders = [];
  for (let z = AZ - R; z < AZ - 0.05; z += 0.85) {
    const z1 = Math.min(AZ - 0.05, z + 0.85);
    const halfW = Math.min((AZ - z1) * Math.tan(HALF), Math.sqrt(Math.max(0.04, R * R - (AZ - z) * (AZ - z))));
    if (halfW < 0.12) continue;
    shanColliders.push([-halfW, 0, z, halfW, 1.5, z1]);              // 台基（台面 1.5，对应世界 y≈3.5）
  }
  for (let s = 0; s < 5; s++) {
    const syTop = 1.5 - s * 0.3;
    const sz0 = -0.15 + s * 0.4;
    const sz1 = 0.55 + s * 0.4;
    shanColliders.push([stairX0, 0, sz0, stairX1, syTop, sz1]);      // 东南翼 5 级登台石阶碰撞盒
  }
  for (const a of [-HALF + 0.15, -HALF / 2, 0, HALF / 2, HALF - 0.15]) {
    const cx2 = Math.sin(a) * (R - 0.55), cz2 = AZ - Math.cos(a) * (R - 0.55);
    shanColliders.push([cx2 - 0.2, 0.15, cz2 - 0.2, cx2 + 0.2, 4.05, cz2 + 0.2]);   // 五根朱红檐柱
    const ex2 = Math.sin(a) * (R - 0.2), ez2 = AZ - Math.cos(a) * (R - 0.2);
    shanColliders.push([ex2 - 0.3, 1.5, ez2 - 0.3, ex2 + 0.3, 2.0, ez2 + 0.3]);     // 檐口压顶
  }
  for (let a = -HALF + 0.1; a <= HALF - 0.1; a += Math.PI / 12) {
    const rx = Math.sin(a) * (R - 0.5), rz = AZ - Math.cos(a) * (R - 0.5);
    const w = 0.45;
    shanColliders.push([rx - w, 0.4, rz - w, rx + w, 0.98, rz + w]);                // 柱间矮栏
  }
  shanColliders.push([-1.0, 0.35, AZ - 0.45, 1.0, 3.6, AZ - 0.1]);                  // 扇轴短墙
  shanColliders.push([-5.9, 4.05, AZ - R, 5.9, 5.9, AZ - 0.4]);                     // 扇形屋面（高于头顶）
  const grp = placeFine(solidMat, glowMat, b, g, -435, 209, collider, snowMeshes, {
    name: 'shanmian-ting', snowMinY: 4.0, snowAllow: isGrayRoofHex,
    colliders: shanColliders,
    decorate: (rt) => {
      const sign = createSignboard({
        title: '扇面亭', width: 2.1, height: 0.9,
        bgColor: '#162d54', borderColor: '#c9a24a', textColor: '#f2d789', seal: '',
      });
      sign.position.set(0, 3.0, 2.26);
      rt.add(sign);
      const lamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.38, 0.28),
        new THREE.MeshStandardMaterial({ color: '#c62f20', emissive: '#ff7a38', emissiveIntensity: 0.7, roughness: 0.6 }),
      );
      lamp.position.set(-3.2, 3.55, 0.4);
      rt.add(lamp);
    },
  });
  grp.position.set(-435, 2, 209);
  return grp;
}

// 5. 西区 · 铁公祠对联石壁 & 园门 (-518, -280) + 遐园碑廊石壁 (-408, 192)
function buildWestRockWalls(solidMat, glowMat, collider, snowMeshes) {
  const root = new THREE.Group();

  // A) 铁公祠东门锁壳式垂花门楼 (-496, -284)（FineVox 0.25m 实景重建：3 级石阶 + 朱红门柱 + 绿金蓝彩画额枋 + 双垂莲柱 + 灰瓦歇山顶 + 两侧青砖异形漏窗院墙）
  {
    const b = new FineVox(0.25);
    const g = new FineVox(0.25);
    const BRICK_DARK = 0x3b4046;
    const BRICK_MID = 0x494f56;
    const STONE_DADO = 0x9b9890;
    const PAINT_GREEN = 0x1f8058;
    const PAINT_BLUE = 0x264b8a;
    // 门前 3 级青石台阶 + 台基（净宽 3.5m 畅通门洞）
    b.mBox(-4.2, -0.5, -2.0, 4.2, 0.25, 2.2, 0xa8a59c);
    b.mBox(-3.6, 0.25, -1.6, 3.6, 0.50, 1.8, 0xb6b3aa);
    b.mBox(-3.2, 0.50, -1.2, 3.2, 0.72, 1.4, 0xc2bfb6);
    // 门框青石柱础 + 朱红双门柱
    for (const sx of [-1, 1]) {
      b.mBox(sx * 1.85 - 0.35, 0.72, -0.45, sx * 1.85 + 0.35, 1.45, 0.45, STONE_DADO);
      b.mBox(sx * 1.85 - 0.26, 1.45, -0.32, sx * 1.85 + 0.26, 4.35, 0.32, F.RED);
      // 垂花门金色莲瓣垂珠
      b.mBox(sx * 2.15 - 0.18, 3.65, 0.45, sx * 2.15 + 0.18, 4.35, 0.82, 0xd4a448);
    }
    // 彩画雀替 + 绿金蓝三层彩画额枋（净高 3.35m，行人自由穿过）
    b.mBox(-2.4, 4.05, -0.42, 2.4, 4.50, 0.42, PAINT_GREEN);
    b.mBox(-2.5, 4.50, -0.48, 2.5, 4.92, 0.48, PAINT_BLUE);
    b.mBox(-2.6, 4.92, -0.52, 2.6, 5.18, 0.52, F.RED);
    // 灰瓦歇山起翘门楼顶（无金脊，还原青灰筒瓦+灰脊）
    b.pitchedRoof({
      x0: -3.2, z0: -1.45, x1: 3.2, z1: 1.45,
      eaveY: 5.18, ridgeY: 6.45, axis: 'x', hip: true,
      tileA: 0x565e67, tileB: 0x4b525a, ridgeHex: 0x9aa2ab, eaveTrimHex: 0x9aa2ab,
    });
    // 东西两侧青砖院墙（下石裙 + 上青砖 + 十字形/圆形漏窗 + 灰瓦墙顶）
    for (const sx of [-1, 1]) {
      const wx0 = sx < 0 ? -6.2 : 2.2;
      const wx1 = sx < 0 ? -2.2 : 6.2;
      b.mBox(wx0, -0.2, -0.38, wx1, 1.35, 0.38, STONE_DADO);
      // 墙身留中间十字漏窗
      const cx = (wx0 + wx1) * 0.5;
      for (let x = wx0; x < wx1; x += 0.25) {
        for (let y = 1.35; y < 3.45; y += 0.25) {
          const dx = Math.abs(x + 0.125 - cx), dy = Math.abs(y + 0.125 - 2.35);
          const inCross = (dx < 0.22 && dy < 0.62) || (dy < 0.22 && dx < 0.62);
          if (inCross) continue;
          const isFrame = (dx < 0.36 && dy < 0.76) || (dy < 0.36 && dx < 0.76);
          b.mBox(x, y, -0.32, x + 0.25, y + 0.25, 0.32, isFrame ? 0xc2bfb6 : (((Math.round(x * 4) + Math.round(y * 4)) & 1) ? BRICK_DARK : BRICK_MID));
        }
      }
      b.mBox(wx0 - 0.15, 3.45, -0.58, wx1 + 0.15, 3.82, 0.58, 0x525a63);
    }
    g.mBox(-2.1, 3.35, 0.45, -1.75, 3.65, 0.78, F.LANTERN);
    g.mBox(1.75, 3.35, 0.45, 2.1, 3.65, 0.78, F.LANTERN);

    const wg = placeFine(solidMat, glowMat, b, g, -496, -284, collider, snowMeshes, {
      name: 'tiegong-east-gate', rotY: 0.35, snowMinY: 5.1, snowAllow: isGrayRoofHex,
      colliders: [
        [-4.2, -0.5, -2.0, 4.2, 0.72, 2.2],     // 台基踏步（可登）
        [-6.2, -0.2, -0.4, -1.6, 4.2, 0.4],     // 左翼院墙与门柱
        [1.6, -0.2, -0.4, 6.2, 4.2, 0.4],       // 右翼院墙与门柱
        [-3.2, 4.05, -1.45, 3.2, 6.5, 1.45],    // 门额与屋顶（高于头顶，门洞畅通）
      ],
      signs: [
        { title: '铁公祠', subtitle: '东园门', width: 3.0, height: 1.05, bgColor: '#2c2520', pos: [0, 4.72, 0.58] },
      ],
    });
    root.add(wg);
  }

  // B) 原独立「遐园碑廊石壁 (-407, 152)」已移除：实景历代碑刻嵌于遐园西长廊「金丝榭」白墙内壁，消除北缘冗余双碑廊冲突。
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
  root.add((() => {
    // 王尽美旧居：济南民居四合院（青砖白墙、硬山灰瓦、朱红街门），替换此前的“黑色方盒子+金脊”
    const b = new FineVox(0.25);
    const g = new FineVox(0.25);
    const boxes = [];
    const wallSeg = (x0, z0, x1, z1) => {
      b.mBox(x0, 0, z0, x1, 0.62, z1, (x, y) => ((y >> 1) & 1) ? F.GRAY_BRICK : F.GRAY_BRICK_D);
      b.mBox(x0 + 0.04, 0.62, z0 + 0.04, x1 - 0.04, 2.05, z1 - 0.04, F.WALL_W);
      b.mBox(x0, 2.05, z0, x1, 2.32, z1, F.ROOF);
      b.mBox(x0 - 0.06, 2.24, z0 - 0.06, x1 + 0.06, 2.38, z1 + 0.06, F.RIDGE);
      boxes.push([x0, 0, z0, x1, 2.4, z1]);
    };
    // 院墙 20x15，南面留 3.6m 门洞
    wallSeg(-10.0, -7.6, 10.0, -7.2);
    wallSeg(-10.0, 7.2, -1.8, 7.6);
    wallSeg(1.8, 7.2, 10.0, 7.6);
    wallSeg(-10.0, -7.6, -9.6, 7.6);
    wallSeg(9.6, -7.6, 10.0, 7.6);
    // 院内青砖铺地
    b.mBox(-9.55, 0.0, -0.6, 9.55, 0.10, 7.15, (x, y, z) => (((x >> 2) + (z >> 2)) & 1) ? 0xbdb6aa : F.STONE_D);
    // 正房（北，硬山灰瓦，前檐朱红格扇门）
    b.mBox(-6.9, 0, -7.2, 6.9, 0.34, -0.9, F.STONE);
    b.mBox(-6.6, 0.34, -7.0, 6.6, 1.15, -1.1, (x, y) => ((y >> 1) & 1) ? F.GRAY_BRICK : F.GRAY_BRICK_D);
    b.mBox(-6.6, 1.15, -7.0, 6.6, 3.45, -1.1, F.WALL_W);
    for (const px of [-6.4, 6.4]) b.mBox(px - 0.2, 0.34, -7.0, px + 0.2, 3.45, -1.1, F.GRAY_BRICK);
    b.mBox(-6.6, 3.45, -7.02, 6.6, 3.65, -1.08, F.RED_D);
    // 正房前檐：明间朱红大门 + 两次间槛窗
    b.mBox(-1.25, 0.34, -1.16, 1.25, 2.55, -1.02, F.RED);
    b.mBox(-0.1, 0.34, -1.02, 0.1, 2.55, -0.92, F.GOLD);
    for (const sx of [-1, 1]) {
      g.mBox(sx * 2.0, 0.9, -1.14, sx * 4.4, 2.55, -1.02, F.PAPER);
      for (let x = 2.0; x <= 4.4; x += 0.6) {
        b.mBox(sx * x - 0.05, 0.9, -1.16, sx * x + 0.05, 2.55, -0.98, F.RED_D);
      }
      b.mBox(sx * 2.0, 1.6, -1.16, sx * 4.4, 1.7, -0.98, F.RED_D);
    }
    b.pitchedRoof({
      x0: -7.2, z0: -7.25, x1: 7.2, z1: -0.85,
      eaveY: 3.65, ridgeY: 5.05, axis: 'x', hip: false, gableHex: F.GRAY_BRICK,
      tileA: F.ROOF, tileB: 0x39414a, ridgeHex: F.RIDGE, eaveTrimHex: F.ROOF_D, upturn: 0.28,
    });
    boxes.push([-6.7, 0.34, -7.0, 6.7, 3.7, -1.0]);
    boxes.push([-7.2, 3.6, -7.3, 7.2, 5.2, -0.8]);
    // 东西厢房（各三间，卷棚灰瓦）
    for (const sx of [-1, 1]) {
      const x0 = sx < 0 ? -9.4 : 5.7;
      const x1 = sx < 0 ? -5.7 : 9.4;
      b.mBox(x0, 0, 1.2, x1, 0.3, 6.6, F.STONE);
      b.mBox(x0, 0.3, 1.4, x1, 2.1, 6.4, (x, y, z) => (((x + z) >> 2) & 1) ? F.GRAY_BRICK : F.WALL_W);
      b.pitchedRoof({
        x0: x0 - 0.3, z0: 1.1, x1: x1 + 0.3, z1: 6.7,
        eaveY: 2.1, ridgeY: 3.15, axis: 'z', juanpeng: true,
        tileA: F.ROOF, tileB: 0x39414a, ridgeHex: F.RIDGE, eaveTrimHex: F.ROOF_D,
      });
      boxes.push([x0, 0.3, 1.4, x1, 2.2, 6.4]);
      boxes.push([x0 - 0.3, 2.1, 1.1, x1 + 0.3, 3.2, 6.7]);
    }
    // 南面街门门楼（灰瓦小屋面 + 朱红大门）
    b.mBox(-2.2, 0, 6.7, 2.2, 0.35, 7.9, F.STONE);
    b.mBox(-2.1, 0.35, 6.75, 2.1, 2.75, 7.85, (x, y, z) => (Math.abs(x) > 1.3 ? F.GRAY_BRICK : F.RED));
    b.pitchedRoof({
      x0: -2.5, z0: 6.55, x1: 2.5, z1: 8.0,
      eaveY: 2.75, ridgeY: 3.85, axis: 'x', hip: true,
      tileA: F.ROOF, tileB: 0x39414a, ridgeHex: F.RIDGE, eaveTrimHex: F.ROOF_D, upturn: 0.3,
    });
    // 门前石阶与门墩
    b.mBox(-1.8, -0.25, 8.0, 1.8, 0.18, 8.9, F.STONE);
    b.mBox(-1.8, 0.18, 8.0, -1.2, 0.55, 8.45, F.STONE_D);
    b.mBox(1.2, 0.18, 8.0, 1.8, 0.55, 8.45, F.STONE_D);
    boxes.push([-2.2, 0, 6.7, 2.2, 2.8, 7.9]);
    const grp = placeFine(solidMat, glowMat, b, g, -605, 118, collider, snowMeshes, {
      name: 'wang-jinmei-house', snowMinY: 2.3, snowAllow: isGrayRoofHex,
      colliders: boxes,
      decorate: (rt) => {
        const sign = createSignboard({
          title: '王尽美旧居', subtitle: '中共一大代表纪念地', width: 3.4, height: 1.25,
          bgColor: '#241d18', borderColor: '#c9a24a', textColor: '#f2d789', seal: '',
        });
        sign.position.set(0, 3.15, 8.02);
        rt.add(sign);
        for (const sx of [-1.9, 1.9]) {
          const lamp = new THREE.Mesh(
            new THREE.BoxGeometry(0.3, 0.42, 0.3),
            new THREE.MeshStandardMaterial({ color: '#c62f20', emissive: '#ff7a38', emissiveIntensity: 0.7, roughness: 0.6 }),
          );
          lamp.position.set(sx, 2.35, 7.95);
          rt.add(lamp);
        }
      },
    });
    return grp;
  })());

  // 西南门内迎门词碑影壁 (-842, 188)：1:1 复刻实景纯黑光面大理石毛泽东手书《采桑子·重阳》流金草书巨碑 + 外露浅灰花岗岩须弥台座 + 碑后翠竹绿篱
  {
    const v = new Vox(), g = new Vox();
    // 外露浅灰条石须弥台座（不再被整圈绿块糊住）
    v.box(-6, 0, -1, 6, 0, 1, (x, y, z) => ((x + z) & 1) ? C.STONE : C.STONE_D);
    // 碑后与两侧外缘点缀低矮修剪绿篱（不遮挡正面与两侧条石台座）
    v.box(-7, 0, -2, 7, 0, -2, 0x3b8c3f);
    v.box(-7, 0, -1, -7, 0, 0, 0x3b8c3f);
    v.box(7, 0, -1, 7, 0, 0, 0x3b8c3f);
    // 碑后左右翠竹衬景
    for (const bx of [-6, 6]) {
      for (let by = 1; by <= 4; by++) v.set(bx, by, -2, (by & 1) ? 0x3f8f45 : 0x52a856);
      v.box(bx - 1, 4, -2, bx + 1, 5, -2, 0x4ca14e);
    }
    // 10m 宽 × 4m 高纯黑光面大理石整碑（紧座于条石须弥座顶 y=1..4）
    v.box(-5, 1, 0, 5, 4, 0, 0x14171c);
    const sg = place(v, g, solidMat, glowMat, -842, 2, 188, collider, snowMeshes, 5, -0.35);

    // 专属高分辨率竖排全文黑金行草《采桑子·重阳》碑面贴图（从右至左 11 列鎏金书法 + 左侧大号落款「毛泽东」）
    const buildMaoCalligraphyFace = () => {
      if (typeof document === 'undefined') return null;
      const canvas = document.createElement('canvas');
      canvas.width = 1400;
      canvas.height = 460;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      // 抛光黑大理石微纹理底色
      const bg = ctx.createLinearGradient(0, 0, 1400, 460);
      bg.addColorStop(0, '#12151a');
      bg.addColorStop(0.5, '#191d24');
      bg.addColorStop(1, '#101318');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1400, 460);

      // 鎏金流光文字渐变
      const gold = ctx.createLinearGradient(0, 20, 0, 440);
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
        '人生易老天难老',
        '岁岁重阳',
        '今又重阳',
        '战地黄花分外香',
        '一年一度秋风劲',
        '不似春光',
        '胜似春光',
        '寥廓江天万里霜',
      ];
      const rightX = 1290;
      const colGap = 148;
      ctx.font = 'italic bold 58px "STKaiti", "KaiTi", "STSong", serif';
      cols.forEach((colText, ci) => {
        const cx = rightX - ci * colGap;
        const chars = [...colText];
        const stepY = chars.length > 5 ? 48 : 54;
        const startY = 62;
        chars.forEach((ch, ri) => {
          ctx.fillText(ch, cx + Math.sin(ri * 1.2 + ci * 0.7) * 2, startY + ri * stepY);
        });
      });

      // 最左侧奔放落款「毛泽东」
      ctx.font = 'italic bold 74px "STKaiti", "KaiTi", serif';
      const sig = ['毛', '泽', '东'];
      sig.forEach((ch, idx) => {
        ctx.fillText(ch, 72 + (idx === 1 ? -6 : 4), 120 + idx * 96);
      });

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        toneMapped: false,
      });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 3.2), mat);
      plane.position.set(0.5, 3.0, 1.02);
      return plane;
    };

    const calligFace = buildMaoCalligraphyFace();
    if (calligFace) {
      sg.add(calligFace);
    } else {
      const frontPoem = createSignboard({
        title: '人生易老天难老 岁岁重阳',
        subtitle: '毛泽东手书《采桑子·重阳》词碑',
        width: 8.0,
        height: 2.2,
        bgColor: '#16191e',
        borderColor: '#b9994c',
        textColor: '#f5d77f',
        seal: '',
      });
      frontPoem.position.set(0.5, 3.0, 1.04);
      sg.add(frontPoem);
    }
    // 实景背面保持素雅抛光黑大理石整面，不额外挂自编横匾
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
    // 第一层石坛基座 (22×22m，柔和条石铺装去棋盘格)
    v.box(-11, 0, -11, 11, 1, 11, (x, y, z) => (((x >> 1) + (z >> 1)) & 1) ? 0xc8c5bc : 0xbdbab0);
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

  // B) 曾巩画壁 (-58, -338)（实景校准：25.8m × 6.2m，须弥座 + 白色花岗岩浮雕墙面 + 绿琉璃筒瓦坡顶）
  {
    const b = new FineVox(0.25);
    const g = new FineVox(0.25);
    const GREEN_A = 0x22663f;
    const GREEN_B = 0x1b5434;
    const GREEN_RIDGE = 0x3a8c5c;
    // 须弥石座（25.6m × 2.0m × 1.1m）
    b.mBox(-12.8, -0.5, -1.0, 12.8, 0.35, 1.0, 0xaba79d);
    b.mBox(-12.5, 0.35, -0.82, 12.5, 0.85, 0.82, 0xc8c5bc);
    b.mBox(-12.7, 0.85, -0.95, 12.7, 1.15, 0.95, 0xd6d3ca);
    // 白色花岗岩浮雕主墙体 + 两端楹联石柱
    b.mBox(-12.2, 1.15, -0.55, 12.2, 4.95, 0.55, (x, y) => {
      const relief = (((x >> 1) + (y >> 1)) % 5 === 0) ? 0xd2cfc6 : 0xdedbd2;
      return relief;
    });
    for (const sx of [-1, 1]) {
      b.mBox(sx * 12.0 - 0.45, 1.15, -0.72, sx * 12.0 + 0.45, 4.95, 0.72, 0x8f8c83);
    }
    // 绿琉璃筒瓦歇山坡顶（总高 6.2m）
    b.pitchedRoof({
      x0: -13.1, z0: -1.35, x1: 13.1, z1: 1.35,
      eaveY: 4.95, ridgeY: 6.20, axis: 'x', hip: true,
      tileA: GREEN_A, tileB: GREEN_B, ridgeHex: GREEN_RIDGE, eaveTrimHex: GREEN_RIDGE,
    });
    // 两侧暖光壁灯
    g.mBox(-11.4, 3.6, 0.60, -11.0, 4.05, 0.88, F.LANTERN);
    g.mBox(11.0, 3.6, 0.60, 11.4, 4.05, 0.88, F.LANTERN);
    g.mBox(-11.4, 3.6, -0.88, -11.0, 4.05, -0.60, F.LANTERN);
    g.mBox(11.0, 3.6, -0.88, 11.4, 4.05, -0.60, F.LANTERN);
    const mg = placeFine(solidMat, glowMat, b, g, -58, -338, collider, snowMeshes, {
      name: 'zenggong-mural', snowMinY: 4.9,
      colliders: [[-12.8, -0.5, -1.0, 12.8, 6.2, 1.0]],
      signs: [
        { title: '曾巩画壁', subtitle: '北宋齐州知州治水长卷', width: 5.8, height: 1.7, bgColor: '#243028', pos: [0, 3.4, 0.66] },
      ],
    });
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
    // 檐下青绿苏式彩画与青灰筒瓦灰脊（去亮金脊，还原清末古戏楼青瓦粉墙雕梁画栋）
    const TILE_GRAY = 0x4f5760;
    const RIDGE_GRAY = 0x9aa2ab;
    const PAINT_GREEN = 0x1d8a5e;
    const PAINT_BLUE = 0x1e5c9e;
    for (let x = -5; x <= 5; x++) {
      v.set(x, 7, -5, (x & 1) ? PAINT_GREEN : PAINT_BLUE);
      v.set(x, 11, -5, (x & 1) ? PAINT_BLUE : PAINT_GREEN);
    }
    // 下层外挑腰檐（仅沿四周出檐，中央完全挑空留给二层看台通透视线！）
    for (let x = -7; x <= 7; x++) {
      for (let z = -7; z <= 7; z++) {
        if (Math.abs(x) >= 6 || Math.abs(z) >= 6) v.set(x, 8, z, TILE_GRAY);
      }
    }
    for (let s = 0; s < 3; s++) v.box(-6 + s, 12 + s, -6 + s, 6 - s, 12 + s, 6 - s, TILE_GRAY);
    v.box(-3, 15, 0, 3, 15, 0, RIDGE_GRAY);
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

// 4b. 西岸通航渠闸首「进水闸」(-851, 30)：条石双闸墩 + 半开木闸板 + 启闭绞关 + 挡水墙
//     位于湖西桥西侧 12m 渠首，与湖西桥、烟波桥成「一闸两桥」格局，示意西护城河进水通航口。
function buildWestSluice(solidMat, glowMat, collider, snowMeshes) {
  const root = new THREE.Group();
  const b = new FineVox(0.25);
  const g = new FineVox(0.25);

  // 双闸墩：压在两渠口岸线上（世界 z 24.4~26.4 / 33.6~35.6），条石逐层错缝
  for (const zc of [-4.4, 4.4]) {
    for (let y = -1.25; y < 2.75; y += 0.25) {
      const k = Math.round((y + 1.25) / 0.25);
      b.mBox(-1.6, y, zc - 1.0, 1.6, y + 0.25, zc + 1.0, (k % 2) ? F.STONE_D : 0xbdb6a9);
    }
    // 压顶石与抱鼓
    b.mBox(-1.75, 2.75, zc - 1.15, 1.75, 3.1, zc + 1.15, F.MARBLE);
    b.mBox(-1.85, 3.1, zc - 0.45, 1.85, 3.55, zc + 0.45, F.MARBLE);
    // 闸槽凹口（深色内衬，读得出闸板落槽）
    b.mBox(-0.85, -1.0, zc - 0.32, 0.85, 2.75, zc + 0.32, F.GRAY_BRICK_D);
  }

  // 闸板：五块横板半悬在槽内（下缘高出水面约 1.4m，船可通行）
  for (let i = 0; i < 5; i++) {
    const y = 1.35 + i * 0.30;
    b.mBox(-0.45, y, -3.25, 0.45, y + 0.24, 3.25, (i % 2) ? F.WOOD_L : F.WOOD);
  }
  // 竖向铁箍（穿过五块闸板）
  for (const zz of [-2.4, -1.2, 0, 1.2, 2.4]) {
    b.mBox(-0.51, 1.3, zz - 0.11, 0.51, 2.86, zz + 0.11, F.GRAY_BRICK_D);
  }
  // 闸板两侧竖向铁导轨（落槽导槽）
  for (const zz of [-3.45, 3.15]) {
    b.mBox(-0.82, -1.0, zz, -0.55, 2.75, zz + 0.3, F.GRAY_BRICK_D);
    b.mBox(0.55, -1.0, zz, 0.82, 2.75, zz + 0.3, F.GRAY_BRICK_D);
  }

  // 两岸翼墙（顺岸外伸护闸首，条石砌筑）
  for (const [z0, z1] of [[-5.3, -4.2], [4.2, 5.3]]) {
    for (let x = -4.6; x < -1.6; x += 0.5) {
      const k = Math.round((x + 4.6) / 0.5);
      b.mBox(x, -1.2, z0, x + 0.5, 1.45, z1, (k % 2) ? F.STONE : 0xc6bfb2);
    }
    b.mBox(-4.75, 1.45, z0 - 0.12, -1.45, 1.72, z1 + 0.12, F.STONE_D);
  }

  // 启闭架：四柱 + 顺渠大梁 + 绞盘筒 + 绞杆（木构）
  for (const [px, pz] of [[-1.15, -4.7], [1.15, -4.7], [-1.15, 4.7], [1.15, 4.7]]) {
    b.mBox(px - 0.17, 3.55, pz - 0.17, px + 0.17, 5.15, pz + 0.17, F.WOOD);
    b.mBox(px - 0.24, 5.15, pz - 0.24, px + 0.24, 5.4, pz + 0.24, F.WOOD_D);
  }
  b.mBox(-1.15, 5.4, -4.9, 1.15, 5.62, -4.55, F.WOOD_D);
  b.mBox(-1.15, 5.4, 4.55, 1.15, 5.62, 4.9, F.WOOD_D);
  b.mBox(-0.30, 4.55, -4.45, 0.30, 4.95, 4.45, F.WOOD_L); // 绞盘筒
  b.mBox(-0.36, 4.45, -4.6, 0.36, 5.05, -4.3, F.WOOD_D);
  b.mBox(-0.36, 4.45, 4.3, 0.36, 5.05, 4.6, F.WOOD_D);
  for (const sx of [-0.42, 0.42]) {
    b.mBox(sx - 0.07, 4.6, -5.4, sx + 0.07, 4.9, -4.6, F.WOOD_D); // 绞杆
  }

  // 闸后挡水墙（渠首封口，青砖 + 条石压顶，免得渠水直抵草坪断在半空）
  for (let z = -5.6; z < 5.6; z += 0.5) {
    const k = Math.round((z + 5.6) / 0.5);
    b.mBox(-7.0, -1.4, z, -6.4, 2.15, z + 0.5, (k % 2) ? F.GRAY_BRICK_D : F.GRAY_BRICK);
  }
  b.mBox(-7.2, 2.15, -5.9, -6.2, 2.45, 5.9, F.STONE_D);
  // 垛口式压顶（读得出是闸首封墙而不是草坡）
  for (let z = -5.4; z < 5.4; z += 1.2) {
    b.mBox(-7.1, 2.45, z, -6.3, 2.75, z + 0.7, F.STONE);
  }

  // 闸首白石水尺（北墩旁，读水位）
  b.mBox(1.9, 1.6, -6.0, 2.2, 3.4, -5.7, F.MARBLE);
  for (let y = 1.8; y < 3.3; y += 0.35) {
    b.mBox(1.88, y, -6.02, 2.22, y + 0.06, -5.68, F.GRAY_BRICK_D);
  }

  const grp = placeFine(solidMat, glowMat, b, g, -851, 30, collider, snowMeshes, {
    name: 'west-sluice', snowMinY: 3.4, snowAllow: () => true,
    colliders: [
      [-1.7, -1.4, -5.6, 1.7, 3.1, -3.4],
      [-1.7, -1.4, 3.4, 1.7, 3.1, 5.6],
      [-4.6, -1.2, -5.3, -1.6, 1.8, -4.2],
      [-4.6, -1.2, 4.2, -1.6, 1.8, 5.3],
      [-7.2, -1.4, -5.9, -6.2, 2.75, 5.9],
    ],
    decorate: (rt) => {
      const sign = createSignboard({
        title: '进水闸', subtitle: '引西护城河水入湖 · 通航', width: 1.9, height: 1.1,
        bgColor: '#2a3138', borderColor: '#c9a24a', textColor: '#efe3c2', seal: '',
      });
      sign.position.set(2.05, 2.6, -5.85);
      rt.add(sign);
    },
  });
  root.add(grp);
  return root;
}

// 5. H 区：百花洲 · 曲水亭街历史文化街区（位于大明湖南门牌坊 (-217, 278) 正南 z=306..346）
//    含：百花洲亲水荷池与青石驳岸 + 复建白雪楼 + 水中架空木构敞厅「曲水亭」+ 曲水河与两道青石板小桥 + 沿街青砖灰瓦老济南民居
function buildBaihuazhouQushuiting(solidMat, glowMat, collider, snowMeshes) {
  const root = new THREE.Group();
  const TILE_GRAY = 0x4f5760;
  const RIDGE_GRAY = 0x9aa2ab;
  const WATER_TEAL = 0x2b889c;
  const PAVE_A = 0xb8b4a8;
  const PAVE_B = 0xada99d;

  // A) 曲水亭（水中架空木构敞厅，立于曲水河面 (-222, 2, 324)，下立红柱+四面回廊+花格透窗+青灰瓦顶）+ 曲水河与南北两道石板小桥
  {
    const v = new Vox(), g = new Vox();
    // 曲水河石砌驳岸与碧绿泉水（x=-5..5, z=-18..18）
    v.box(-6, 0, -18, 6, 0, 18, (x, y, z) => Math.abs(x) <= 4 ? WATER_TEAL : C.STONE_D);
    // 南北两道青石板小桥（z=-12..-10 与 z=10..12，与「三椽茅屋，两道小桥」呼应）
    for (const bz of [-11, 11]) {
      v.box(-5, 1, bz - 1, 5, 1, bz + 1, PAVE_A);
      v.set(-5, 2, bz - 1, C.MARBLE).set(5, 2, bz - 1, C.MARBLE);
      v.set(-5, 2, bz + 1, C.MARBLE).set(5, 2, bz + 1, C.MARBLE);
    }
    // 曲水亭水中架空敞厅（x=-4..4, z=-5..5，下立红柱，四面回廊通透，花格窗）
    v.box(-4, 1, -5, 4, 1, 5, C.WOOD_L);
    for (const [px, pz] of [[-4, -5], [4, -5], [-4, 5], [4, 5], [-4, 0], [4, 0], [0, -5], [0, 5]]) {
      v.box(px, 1, pz, px, 5, pz, C.RED);
    }
    // 四面美人靠低栏（东西留入口直通岸边小木桥）
    v.box(-4, 2, -5, 4, 2, -5, C.WOOD).box(-4, 2, 5, 4, 2, 5, C.WOOD);
    v.box(-6, 1, -1, -5, 1, 1, C.WOOD_L).box(5, 1, -1, 6, 1, 1, C.WOOD_L); // 东西入亭小木桥
    // 青灰瓦歇山顶 + 灰脊
    for (let s = 0; s < 3; s++) v.box(-5 + s, 6 + s, -6 + s, 5 - s, 6 + s, 6 - s, TILE_GRAY);
    v.box(0, 9, -3, 0, 9, 3, RIDGE_GRAY);
    g.set(-4, 5, -5, C.LANTERN).set(4, 5, -5, C.LANTERN).set(-4, 5, 5, C.LANTERN).set(4, 5, 5, C.LANTERN);

    const qt = place(v, g, solidMat, glowMat, -222, 2, 324, collider, snowMeshes, 6);
    const sign = createSignboard({ title: '曲水亭', subtitle: '曲水流觞 · 泉城名亭', width: 4.2, height: 1.45, bgColor: '#2a241e', textColor: '#f2dba0' });
    sign.position.set(0.5, 5.4, -6.18);
    sign.rotation.y = Math.PI;
    const coupletR = createSignboard({ title: '三椽茅屋两道小桥', width: 0.65, height: 3.1, vertical: true });
    coupletR.position.set(-3.5, 3.4, -5.22);
    coupletR.rotation.y = Math.PI;
    const coupletL = createSignboard({ title: '几株垂柳一湾流水', width: 0.65, height: 3.1, vertical: true });
    coupletL.position.set(4.5, 3.4, -5.22);
    coupletL.rotation.y = Math.PI;
    qt.add(sign, coupletR, coupletL);
    root.add(qt);
  }

  // B) 百花洲亲水池与复建「白雪楼」（(-198, 2, 324)：西半碧绿泉池荷叶+石驳岸，东半二层青砖灰瓦白雪楼）
  {
    const v = new Vox(), g = new Vox();
    // 百花洲亲水泉池与石驳岸（x=-12..10, z=-16..16）
    v.box(-12, 0, -16, 10, 0, 16, (x, y, z) => (x >= -10 && x <= 1 && Math.abs(z) <= 14) ? WATER_TEAL : PAVE_A);
    // 池中荷叶点缀
    for (const [lx, lz] of [[-7, -9], [-3, -4], [-8, 3], [-2, 8], [-6, 11]]) {
      v.box(lx - 1, 1, lz, lx + 1, 1, lz, C.LEAF);
    }
    // 东岸复建「白雪楼」（李攀龙故址：二层青砖灰瓦白墙临水楼，x=2..9, z=-9..9）
    v.box(2, 1, -9, 9, 1, 9, C.STONE);
    v.box(3, 2, -8, 8, 6, 8, (x, y, z) => (x === 3 || Math.abs(z) === 8) ? ((y === 2) ? C.BRICK : C.WALL_W) : C.WALL_W);
    for (const pz of [-8, -4, 0, 4, 8]) v.box(2, 2, pz, 2, 6, pz, C.RED_D);
    v.box(1, 7, -10, 10, 7, 10, TILE_GRAY);
    v.box(3, 8, -7, 8, 11, 7, (x, y, z) => (x === 3 || Math.abs(z) === 7) ? C.WALL_W : C.WALL_W);
    for (let s = 0; s < 3; s++) v.box(2 + s, 12 + s, -9 + s, 9 - s, 12 + s, 9 - s, TILE_GRAY);
    v.box(5, 15, -5, 6, 15, 5, RIDGE_GRAY);
    g.set(2, 6, -8, C.LANTERN).set(2, 6, 8, C.LANTERN);

    const bhz = place(v, g, solidMat, glowMat, -198, 2, 324, collider, snowMeshes, 7);
    const sign = createSignboard({ title: '白雪楼', subtitle: '百花洲 · 明代李攀龙旧址', width: 4.8, height: 1.55, bgColor: '#232830', textColor: '#f2e8d2' });
    sign.position.set(1.82, 6.4, 0.5);
    sign.rotation.y = -Math.PI / 2;
    bhz.add(sign);
    root.add(bhz);
  }

  // C) 曲水亭街西侧沿街老济南青砖灰瓦民居群（(-238, 2, 324)：白墙黛瓦硬山民居+赭红木门+青石窄巷）
  {
    const v = new Vox(), g = new Vox();
    v.box(-6, 0, -16, 7, 0, 16, (x, y, z) => (Math.floor(x / 2) + Math.floor(z / 2)) & 1 ? PAVE_A : PAVE_B);
    for (const cz of [-10, 0, 10]) {
      v.box(-5, 1, cz - 4, 3, 4, cz + 4, (x, y, z) => {
        if (x === 3 && Math.abs(z - cz) <= 1 && y <= 3) return C.RED_D; // 赭红木门板
        return (y === 1 || Math.abs(z - cz) === 4) ? C.BRICK : C.WALL_W;
      });
      v.box(-6, 5, cz - 4, 4, 5, cz + 4, TILE_GRAY);
      v.box(-4, 6, cz - 4, 2, 6, cz + 4, TILE_GRAY);
      v.box(-2, 7, cz - 4, 0, 7, cz + 4, RIDGE_GRAY);
      g.set(4, 4, cz - 2, C.LANTERN);
    }
    const street = place(v, g, solidMat, glowMat, -238, 2, 324, collider, snowMeshes, 5);
    const sign = createSignboard({ title: '曲水亭街', subtitle: '家家泉水 · 户户垂杨', width: 4.4, height: 1.45, bgColor: '#2e2b27', textColor: '#f2e6cc' });
    sign.position.set(4.18, 4.4, -10.5);
    sign.rotation.y = Math.PI / 2;
    street.add(sign);
    root.add(street);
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
  // Phase 1 护城河平水直通、不建船闸；西岸通航渠已按 OSM 实景返工归位至 z≈0（旧 z=30 进水闸移除）
  scene.add(buildYuanyangAndHuxiDock(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildShanmianPavilion(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildWestRockWalls(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildWestHistoricBuildings(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildBeizhuAltarAndMural(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildNorthExtraLandmarks(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildBaihuazhouQushuiting(solidMat, glowMat, collider, snowMeshes));

  return {
    update(nightFactor) {
      glowMat.emissiveIntensity = 0.25 + nightFactor * 1.65;
    },
  };
}
