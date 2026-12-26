// 大明湖全域补完建筑群（按导游图和 OSM 轮廓校准）：
// 1. 西北角：大明湖游乐园（旋转发光体素大摩天轮！）+ 大明湖海底世界
// 2. 北岸：网红「湖畔雨荷」巨型古风花灯 + 明湖楼 + 明湖宝鼎
// 3. 南岸 & 东岸：明湖居（老残游记古戏楼）+ 枕湖楼 + 雨荷厅 + 平远楼 + 博艺堂 + 贺胜斋 + 烟雨堂
// 4. 西南角：奎虚书藏（山东图书馆旧址）+ 晏公庙
// 5. 环湖 & 湖心十大名亭（天心水面亭、环波亭、浩然亭、九曲亭、百花亭、月下亭、水香亭、一竿亭、玉涵亭、悠然亭）
import * as THREE from 'three';
import { Vox, charMaterial } from './voxel/vox.js';
import { buildSnowCap, createLazySnowMesh, createSignboard } from './collider.js';
import { sampleTerrain, DOCKS, XIAODONGHU_BOARDWALKS } from './map_data.js';
import { buildDockEntrance } from './lakeside_fixtures.js';
import { buildNorthwestPlayground } from './playground.js';
import { buildOceanWorld } from './ocean_world.js';
import { buildRoofTiles } from './roof_tiles.js';
import { FineVox, DecorBuilder, registerBox } from './fine_vox.js';

const C = {
  STONE: 0xd8d2c5,
  STONE_D: 0xb5aea0,
  ROCK: 0x8d9296,
  MARBLE: 0xedeae2,
  BRICK: 0x6e737b,
  RED: 0xa82a24,
  RED_D: 0x7e1d19,
  WOOD: 0x6e472b,
  WOOD_L: 0x9c6b43,
  WOOD_D: 0x4b2f1b,
  ROOF: 0x56606b,
  ROOF_GREEN: 0x2f6b55,
  GOLD: 0xf0c24b,
  WALL_W: 0xebe5d8,
  BLUE: 0x2574a9,
  BLUE_L: 0x4fc3f7,
  BRONZE: 0x4b5c49,
  PINK: 0xff8fab,
  PINK_L: 0xffc2d1,
  SKIN: 0xffdfc4,
  HAIR: 0x221d24,
  LOTUS_G: 0x389e48,
  LANTERN: 0xff5a2b,
  GLOW_WARM: 0xffc952,
};

function placeVox(v, g, solidMat, glowMat, x, y, z, collider, snowMeshes, minSnowY = 5, rotY = 0, skipSkirt = false) {
  if (!skipSkirt) {
    const foot = [];
    v.each((vx, vy, vz) => { if (vy === 0) foot.push([vx, vz]); });
    for (const [fx, fz] of foot) v.set(fx, -1, fz, C.STONE_D).set(fx, -2, fz, C.STONE_D);
  }

  const grp = new THREE.Group();
  grp.add(v.mesh(solidMat, 0.03, g));
  if (g && g.m.size > 0) grp.add(g.mesh(glowMat, 0.01));
  const snow = buildSnowCap(v, minSnowY);
  grp.add(snow);
  snowMeshes.push(snow);
  grp.position.set(x, y, z);
  grp.rotation.y = rotY;
  collider.registerVox(v, x, y, z, rotY);
  return grp;
}

// 1. 西北角游乐园已独立模块化迁至 ./playground.js（摩天轮2.0 + 旋转木马2.0 + 过山车 + 滑滑梯 + 海盗船 + 秋千蹦床）

// 2. 大明湖海底世界 (-666, 2, -243，西北岸入水、亭阁朝北) 已独立模块化迁至 ./ocean_world.js（三重檐八角仿古亭阁入口 + 全量体素化两层室内外空间）
export { buildOceanWorld };

// 3. 北岸精雕「夏雨荷像 · 湖畔雨荷」主题网红打卡广场 (32, 2, -339)
// 参照「团团」圆角体素审美（superellipsoid 平滑 Q 版圆脸 + 暖桃杏肤色 + 萌系小巧笑眼 + 月白青绿国风襦裙 + 盛放粉莲座，零重面闪烁！）
export function buildHupanYuhe(solidMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  // 16×16 汉白玉雕栏荷花景观池与打卡台
  v.box(-8, 0, -8, 8, 1, 8, C.MARBLE);
  v.box(-7, 1, -7, 7, 1, 7, 0x2c8fb5); // 碧蓝景观水池
  for (let i = -8; i <= 8; i += 2) {
    v.set(i, 2, -8, C.MARBLE);
    if (Math.abs(i) > 2) v.set(i, 2, 8, C.MARBLE);
    v.set(-8, 2, i, C.MARBLE).set(8, 2, i, C.MARBLE);
  }
  // 池中发光粉荷与翠绿荷叶（位置错开，绝不重面）
  for (const [lx, lz] of [[-5, -5], [5, -5], [-5, 5], [5, 5], [-6, 0], [6, 0]]) {
    v.box(lx - 1, 2, lz, lx + 1, 2, lz, C.LOTUS_G);
    v.set(lx, 2, lz - 1, C.LOTUS_G).set(lx, 2, lz + 1, C.LOTUS_G);
    g.set(lx, 3, lz, C.PINK);
  }
  // 中心八角汉白玉莲花高台（y = 1..2）
  for (let x = -4; x <= 4; x++) {
    for (let z = -4; z <= 4; z++) {
      if (Math.abs(x) + Math.abs(z) <= 6) v.box(x, 1, z, x, 2, z, C.MARBLE);
    }
  }

  // 精细 0.25m 微体素萌系 Q 版「湖畔雨荷」花灯本体（sv=非发光精雕件，sg=柔光内透花灯件，严格去重零 Z-fighting！）
  const S = 0.25;
  const sv = new Vox();
  const sg = new Vox();
  const setGlow = (x, y, z, col) => {
    sg.set(x, y, z, col);
    sv.del(x, y, z);
  };
  const setSolid = (x, y, z, col) => {
    sv.set(x, y, z, col);
    sg.del(x, y, z);
  };

  const PAL = {
    PETAL_DEEP: 0xf4789f,
    PETAL_MID: 0xffa0be,
    PETAL_LIGHT: 0xffd2e2,
    PETAL_CREAM: 0xfff2f6,
    LEAF_DARK: 0x2f8f52,
    LEAF_MID: 0x45b568,
    JADE_DEEP: 0x48b099,
    JADE_MID: 0x6ecbb4,
    JADE_LIGHT: 0x9be2ce,
    IVORY: 0xfff8f0,
    COLLAR_PINK: 0xffa6c2,
    SASH_CORAL: 0xf56d8c,
    GOLD: 0xffcf56,
    GOLD_BRIGHT: 0xffea96,
    SKIN: 0xffd7bc,        // 温润健康桃杏暖肤色（绝不发惨白！）
    SKIN_SHADE: 0xf3bfa0,
    BLUSH: 0xffa6b4,       // 柔和浅桃腮红
    SMILE: 0xe27b8a,       // 浅珊温柔小嘴
    EYE: 0x352220,         // 温润深栗褐萌眼（绝不死黑！）
    EYE_SHINE: 0xfffdf8,
    HAIR: 0x3a2826,        // 暖茶褐乌发（温和典雅不生硬）
    HAIR_HI: 0x543c39,
  };

  // 1) 层叠盛放的粉白大莲座（microY = 0..6 -> 世界 y = 2.0..3.5m）
  for (let y = 0; y <= 6; y++) {
    const t = y / 6;
    const baseR = 13.0 - t * 2.4;
    for (let x = -16; x <= 16; x++) {
      for (let z = -16; z <= 16; z++) {
        const d = Math.hypot(x, z);
        const ang = Math.atan2(z, x);
        const petalWave = Math.pow(Math.abs(Math.cos(ang * 4)), 0.75);
        const outerR = baseR + petalWave * (3.8 - Math.abs(t - 0.5) * 4.0);
        if (d > outerR) continue;
        if (y === 0 && d > baseR + 1.0) {
          setSolid(x, y, z, (x + z) & 1 ? PAL.LEAF_DARK : PAL.LEAF_MID);
        } else if (d >= baseR - 1.5 || y >= 4) {
          const col = y >= 4 ? PAL.PETAL_CREAM : (y >= 2 ? PAL.PETAL_LIGHT : (petalWave > 0.55 ? PAL.PETAL_MID : PAL.PETAL_DEEP));
          setGlow(x, y, z, col);
        } else {
          setSolid(x, y, z, PAL.PETAL_MID);
        }
      }
    }
  }

  // 2) 大明湖经典配色：湖水青绿百褶长裙 + 月白粉领襦衫 + 暖金腰带（microY = 6..22）
  for (let y = 6; y <= 22; y++) {
    const t = (y - 6) / 16;
    const r = t < 0.74
      ? 11.4 - t * 6.8
      : 6.4 - (t - 0.74) * 2.2;
    const ri = Math.ceil(r) + 1;
    for (let x = -ri; x <= ri; x++) {
      for (let z = -ri; z <= ri; z++) {
        const d = Math.hypot(x, z * 1.06);
        if (d > r) continue;
        const ang = Math.atan2(z, x);
        const pleat = Math.sin(ang * 10) > 0;
        let col;
        let isGlowPart = d >= r - 1.5;
        if (y === 6 || y === 7) {
          // 裙底暖金云纹镶边 + 湖水青绿
          col = (y === 6 && pleat) ? PAL.GOLD_BRIGHT : (pleat ? PAL.JADE_MID : PAL.JADE_DEEP);
        } else if (y >= 17 && y <= 18) {
          // 齐胸粉金蝴蝶结丝带
          col = (z > 0 && Math.abs(x) <= 2) ? PAL.SASH_CORAL : PAL.GOLD;
        } else if (y >= 19) {
          // 月白素雅上襦 + 交领粉边
          const collar = z > 0 && Math.abs(Math.abs(x) - (y - 18)) <= 1;
          col = collar ? PAL.COLLAR_PINK : PAL.IVORY;
          isGlowPart = false; // 上身月白保持清爽柔光质感不过曝
        } else {
          // 湖水青绿渐变百褶裙摆
          col = t < 0.45
            ? (pleat ? PAL.JADE_MID : PAL.JADE_DEEP)
            : (pleat ? PAL.JADE_LIGHT : PAL.JADE_MID);
        }
        if (isGlowPart) setGlow(x, y, z, col);
        else setSolid(x, y, z, col);
      }
    }
  }

  // 优雅自然下垂的粉白水袖与捧在胸前的暖金粉莲花灯（紧凑贴身，无怪异外伸大圆环！）
  for (const sx of [-1, 1]) {
    for (let s = 0; s <= 8; s++) {
      const f = s / 8;
      const ax = Math.round(sx * (6.8 - f * 3.8));
      const ay = Math.round(20.5 - f * 2.6);
      const az = Math.round(1.5 + f * 5.8);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const sleeveCol = dy < 0 ? PAL.COLLAR_PINK : PAL.IVORY;
          setSolid(ax + dx, ay + dy, az, sleeveCol);
        }
      }
    }
    setSolid(sx * 3, 17, 7, PAL.SKIN);
    setSolid(sx * 3, 17, 8, PAL.SKIN);
  }

  // 双手轻捧的一朵发光暖金粉莲花灯（z = 7..12, y = 16..21）
  for (let y = 16; y <= 21; y++) {
    const r = y === 16 ? 2.0 : (y <= 19 ? 3.2 : 1.9);
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > r) continue;
        const col = (y >= 19 && d < 1.6) ? PAL.GOLD_BRIGHT : (d > r - 1.0 ? PAL.PETAL_MID : PAL.PETAL_CREAM);
        setGlow(dx, y, 9 + dz, col);
      }
    }
  }

  // 3) 团团同款圆润 Q 版萌脸（superellipsoid p=2.8 平滑正面与圆润下巴，彻底告别锯齿尖下巴和纸人感！）
  const headCy = 29.5;
  const rxH = 7.4, ryH = 6.5, rzH = 6.4;
  for (let x = -8; x <= 8; x++) {
    for (let y = 23; y <= 36; y++) {
      for (let z = -7; z <= 7; z++) {
        const d = Math.pow(Math.abs(x) / rxH, 2.8) + Math.pow(Math.abs(y - headCy) / ryH, 2.8) + Math.pow(Math.abs(z) / rzH, 2.8);
        if (d > 1.0) continue;
        // 顶部与后脑勺包裹柔顺暖茶褐秀发，前面留出完整平滑的暖桃杏圆脸
        const isHair = z <= -1 || y >= 34 || (y >= 32 && Math.abs(x) >= 4) || (Math.abs(x) >= 6 && z <= 3);
        if (isHair) {
          setSolid(x, y, z, ((x + y) & 3) === 0 ? PAL.HAIR_HI : PAL.HAIR);
        } else {
          setSolid(x, y, z, y <= 24 ? PAL.SKIN_SHADE : PAL.SKIN);
        }
      }
    }
  }

  // 额前圆润齐刘海（微弧空气感，柔和框住额头）
  for (let x = -6; x <= 6; x++) {
    const cutY = Math.abs(x) <= 2 ? 33 : (Math.abs(x) <= 4 ? 32 : 31);
    for (let y = cutY; y <= 35; y++) {
      if (sv.has(x, y, 6)) setSolid(x, y, 6, ((x + y) & 3) === 0 ? PAL.HAIR_HI : PAL.HAIR);
      if (sv.has(x, y, 5)) setSolid(x, y, 5, ((x + y) & 3) === 0 ? PAL.HAIR_HI : PAL.HAIR);
    }
  }

  // 甜美萌系 Q 版五官（直接雕在平滑正面 z = 6，采用团团同款 1×2 温润深栗褐豆豆眼，任意角度都自然可爱不斗鸡眼！）
  const faceZ = 6;
  for (const sx of [-1, 1]) {
    const ex = sx * 3;
    setSolid(ex, 28, faceZ, PAL.EYE);
    setSolid(ex, 29, faceZ, PAL.EYE);
    // 眼下柔和浅桃腮红（2 格柔光暖粉）
    setSolid(sx * 4, 27, faceZ, PAL.BLUSH);
    setSolid(sx * 5, 27, faceZ, PAL.BLUSH);
  }
  // 居中 1 格温柔甜美小微笑
  setSolid(0, 26, faceZ, PAL.SMILE);

  // 4) 可爱古风双圆发髻 + 碧叶粉荷花簪 + 精致小金簪（圆润甜美、不过高不怪异！）
  // 头顶柔和发包
  for (let x = -4; x <= 4; x++) {
    for (let y = 35; y <= 39; y++) {
      for (let z = -4; z <= 3; z++) {
        if (Math.hypot(x / 4.2, (y - 36.8) / 2.6, (z + 0.4) / 3.4) <= 1.0) {
          setSolid(x, y, z, ((x + y) & 2) === 0 ? PAL.HAIR : PAL.HAIR_HI);
        }
      }
    }
  }
  // 左右圆润双小丸子发髻 + 盛开粉荷花与翠叶发饰
  for (const sx of [-1, 1]) {
    for (let dx = -3; dx <= 3; dx++) {
      for (let dy = -3; dy <= 3; dy++) {
        for (let dz = -3; dz <= 3; dz++) {
          if (Math.hypot(dx, dy, dz) <= 2.8) {
            setSolid(sx * 7 + dx, 36 + dy, -1 + dz, ((dx + dy) & 2) === 0 ? PAL.HAIR : PAL.HAIR_HI);
          }
        }
      }
    }
    // 发髻前侧绽放的小粉荷花与翠绿荷叶
    setSolid(sx * 6, 35, 3, PAL.LEAF_MID);
    setGlow(sx * 5, 36, 3, PAL.PETAL_MID);
    setGlow(sx * 6, 36, 3, PAL.PETAL_LIGHT);
    setGlow(sx * 5, 37, 3, PAL.GOLD_BRIGHT);
    setGlow(sx * 4, 36, 3, PAL.PETAL_MID);
  }
  // 发顶精巧鎏金莲瓣小钗冠
  setGlow(-2, 39, 1, PAL.GOLD);
  setGlow(-1, 40, 1, PAL.GOLD_BRIGHT);
  setGlow(0, 40, 1, PAL.PETAL_LIGHT);
  setGlow(1, 40, 1, PAL.GOLD_BRIGHT);
  setGlow(2, 39, 1, PAL.GOLD);
  setGlow(0, 41, 1, PAL.GOLD_BRIGHT);

  const statueSolidMat = charMaterial(0.22);
  const yuheGlowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.45,
    metalness: 0.04,
    emissive: new THREE.Color(0xffb4c8),
    emissiveIntensity: 0.16,
  });

  const grp = placeVox(v, g, solidMat, yuheGlowMat, 32, 2, -336, collider, snowMeshes, 14);
  const statueGroup = new THREE.Group();
  statueGroup.position.set(0.5, 2.0, 0.5);
  statueGroup.scale.setScalar(S);
  const statueSolidMesh = sv.mesh(statueSolidMat, 0.01, sg);
  const statueGlowMesh = sg.mesh(yuheGlowMat, 0.008);
  statueGlowMesh.castShadow = false;
  statueGroup.add(statueSolidMesh, statueGlowMesh);
  grp.add(statueGroup);

  // 为微体素雕像主体补充居中碰撞盒（防人物穿模走进花灯里）
  collider.addBoxVolume(32 - 3.6, 4.0, -339 - 3.6, 32 + 4.6, 13.0, -339 + 4.6);

  const sign = createSignboard({ title: '湖畔雨荷', width: 4.6, height: 1.65, bgColor: '#4a192c' });
  sign.position.set(0.5, 2.35, 9.18);
  grp.add(sign);
  return { group: grp, glowMat: yuheGlowMat };
}

// 4. 明湖宝鼎 (-58, 6, -368) —— 1:1 实景校准：鼎径 1.55m / 鼎高 2.35m（实测 1.5m×2.3m），莲瓣圆石座 + 三足双立耳圆形深青铜鼎（FineVox 0.15m）
export function buildMinghuDing(solidMat, glowMat, collider, snowMeshes) {
  const b = new FineVox(0.15);
  const g = new FineVox(0.15);
  const BRONZE_D = 0x3f2f21;
  const BRONZE_M = 0x523d2b;
  const BRONZE_L = 0x695039;
  const PED_TOP = 0xc5b8a2;
  const PED_PETAL = 0xa99474;

  // 1) 须弥方台芯（衔接北渚台顶面）+ 莲瓣圆形石座（径 2.3m，高 0.35m）
  b.mBox(-3.6, -0.5, -3.6, 3.6, 0.25, 3.6, 0xd4d0c7);
  for (let x = -1.2; x <= 1.2; x += 0.15) {
    for (let z = -1.2; z <= 1.2; z += 0.15) {
      const r = Math.hypot(x, z);
      if (r <= 1.15) {
        const isRim = r >= 0.92;
        const col = isRim ? ((((Math.atan2(z, x) * 16 / Math.PI) | 0) & 1) ? PED_PETAL : 0x8f7958) : PED_TOP;
        b.mBox(x, 0.25, z, x + 0.15, 0.60, z + 0.15, col);
      }
    }
  }

  // 2) 三条弧形兽足（120° 均布，与 09_明湖宝鼎_北渚台.jpg 一致）
  for (const deg of [90, 210, 330]) {
    const rad = (deg * Math.PI) / 180;
    for (let step = 0; step <= 5; step++) {
      const t = step / 5;
      const rr = 0.56 + Math.sin(t * Math.PI) * 0.12;
      const lx = Math.cos(rad) * rr;
      const lz = Math.sin(rad) * rr;
      const ly = 0.60 + t * 0.72;
      const half = 0.12 + (1 - t) * 0.04;
      b.mBox(lx - half, ly, lz - half, lx + half, ly + 0.18, lz + half, step % 2 === 0 ? BRONZE_D : BRONZE_M);
    }
  }

  // 3) 圆形鼓腹深青铜鼎身（外径 ~1.55m，铭文浮雕质感 + 卷沿口唇）
  for (let y = 1.20; y <= 2.40; y += 0.15) {
    const t = (y - 1.20) / 1.20; // 0..1
    const radOuter = t < 0.2 ? 0.58 + t * 0.85 : (t > 0.86 ? 0.80 : 0.75 + Math.sin(t * Math.PI) * 0.07);
    const radInner = y >= 2.15 ? 0.58 : 0;
    for (let x = -0.90; x <= 0.90; x += 0.15) {
      for (let z = -0.90; z <= 0.90; z += 0.15) {
        const r = Math.hypot(x, z);
        if (r <= radOuter && r >= radInner) {
          const band = (y >= 1.40 && y <= 2.10 && ((Math.round((Math.atan2(z, x) + Math.PI) * 8) + Math.round(y * 6)) & 1) === 0);
          const col = y >= 2.25 ? BRONZE_L : (band ? BRONZE_L : BRONZE_M);
          b.mBox(x, y, z, x + 0.15, y + 0.15, z + 0.15, col);
        }
      }
    }
  }

  // 4) 东西双立耳（镂空矩形环耳，耳顶 y=2.95，鼎本体高 2.35m）
  for (const sx of [-1, 1]) {
    const ex = sx * 0.66;
    b.mBox(ex - 0.10, 2.40, -0.30, ex + 0.10, 2.90, -0.15, BRONZE_M);
    b.mBox(ex - 0.10, 2.40, 0.15, ex + 0.10, 2.90, 0.30, BRONZE_M);
    b.mBox(ex - 0.10, 2.80, -0.30, ex + 0.10, 2.98, 0.30, BRONZE_L);
  }
  // 鼎内暖光夜灯
  g.mBox(-0.20, 2.15, -0.20, 0.20, 2.30, 0.20, C.GLOW_WARM);

  const grp = new THREE.Group();
  grp.add(b.mesh(solidMat, 0.015), g.mesh(glowMat, 0.01));
  grp.position.set(-58, 6, -368);
  registerBox(collider, -58, 6, -368, -3.6, -0.5, -3.6, 3.6, 0.25, 3.6);
  registerBox(collider, -58, 6, -368, -1.2, 0.25, -1.2, 1.2, 3.0, 1.2);

  const sign = createSignboard({ title: '明湖宝鼎', subtitle: '北渚台石坛', width: 2.8, height: 1.05, bgColor: '#2c2218' });
  sign.position.set(0.3, 0.85, 3.72);
  grp.add(sign);
  return grp;
}

// 5. 古风名楼工厂（支持按 OSM 真实轮廓长宽 rx/rz + 明湖居敞厅两层古戏楼 / 枕湖楼白墙黛瓦 / 明湖楼重檐歇山差异化生成）
export function buildClassicHall(name, x, z, rotY, twoStory, solidMat, glowMat, collider, snowMeshes, rxOverride, rzOverride) {
  const v = new Vox(), g = new Vox();
  const rx = rxOverride ?? (twoStory ? 10 : 8);
  const rz = rzOverride ?? (twoStory ? 6 : 5);
  const isMinghuju = name === '明湖居';
  const isZhenhulou = name === '枕湖楼';
  const isMinghulou = name === '明湖楼';
  const isPingyuanlou = name === '平远楼';
  const isYuheting = name === '雨荷厅';
  const isSiminlou = name === '思敏楼';

  v.box(-rx - 2, 0, -rz - 2, rx + 2, 1, rz + 2, C.STONE);
  // 明湖楼实景（05_明湖楼_正立面匾额.jpg）：1m 石砌台基外圈石栏 + 正南(+Z)宽石阶 + 阶侧双汉白玉侍女立像
  if (isMinghulou) {
    for (let bx = -rx - 2; bx <= rx + 2; bx++) {
      if (Math.abs(bx) > 5) {
        v.set(bx, 2, rz + 2, (bx % 3 === 0) ? C.MARBLE : C.STONE);
      }
      v.set(bx, 2, -rz - 2, (bx % 3 === 0) ? C.MARBLE : C.STONE);
    }
    for (let bz = -rz - 2; bz <= rz + 2; bz++) {
      v.set(-rx - 2, 2, bz, (bz % 3 === 0) ? C.MARBLE : C.STONE);
      v.set(rx + 2, 2, bz, (bz % 3 === 0) ? C.MARBLE : C.STONE);
    }
    // 正南迎客石阶（可登至台基）
    v.box(-5, 0, rz + 3, 5, 0, rz + 4, C.STONE);
    v.box(-5, 1, rz + 3, 5, 1, rz + 3, C.MARBLE);
    // 台阶两侧汉白玉侍女立像（高 2.5m）
    for (const sx of [-5, 5]) {
      v.box(sx, 2, rz + 2, sx, 4, rz + 2, C.MARBLE);
      v.set(sx, 3, rz + 2, C.RED); // 红披帛点缀
    }
  }
  // 明湖居（老残游记经典古戏楼茶社）：敞口大厅 + 室内北向抬高书场戏台 + 东西二层环绕木看台 + 正面二层挑台宫灯！
  if (isMinghuju) {
    const wx = Math.max(4, rx - 2);
    const wz = Math.max(4, rz - 2);
    // 1F 外围空心墙体（正前 +Z 朝湖开 7m 宽迎客大门，进深通透可步入听书！）
    for (let bx = -wx; bx <= wx; bx++) {
      for (let bz = -wz; bz <= wz; bz++) {
        const onWall = Math.abs(bx) === wx || Math.abs(bz) === wz;
        if (!onWall) continue;
        if (bz === wz && Math.abs(bx) <= 3) {
          v.set(bx, 7, bz, C.RED); // 门额横梁
          continue;
        }
        for (let by = 2; by <= 7; by++) {
          const isWin = by >= 3 && by <= 5 && ((bx + bz) % 4 === 0) && !(bz === wz && Math.abs(bx) <= 4);
          v.set(bx, by, bz, isWin ? C.WOOD : ((Math.abs(bx) === wx && Math.abs(bz) === wz) ? C.RED : C.WALL_W));
        }
      }
    }
    // 1F 室内茶座与南端 (-Z) 抬高评书/山东大鼓古戏台 + 朱红屏风 + 暖光台灯
    v.box(-7, 2, -wz + 1, 7, 3, -wz + 6, C.WOOD);
    v.box(-6, 4, -wz + 1, 6, 7, -wz + 1, (bx) => (Math.abs(bx) === 6 ? C.RED : C.GOLD));
    v.box(-7, 4, -wz + 6, -7, 7, -wz + 6, C.RED).box(7, 4, -wz + 6, 7, 7, -wz + 6, C.RED);
    g.set(-5, 6, -wz + 6, C.LANTERN).set(5, 6, -wz + 6, C.LANTERN);
    for (const tx of [-7, -2, 3, 8]) {
      for (const tz of [0, 5]) {
        v.set(tx, 2, tz, C.WOOD);
      }
    }
    // 东西两翼二层室内观演回廊看台 + 登楼木梯 + 一层外廊红柱
    for (const sx of [-1, 1]) {
      const gx0 = sx < 0 ? -wx + 1 : wx - 4;
      const gx1 = sx < 0 ? -wx + 4 : wx - 1;
      v.box(gx0, 8, -wz + 1, gx1, 8, wz - 1, C.WOOD);
      const railX = sx < 0 ? gx1 : gx0;
      for (let bz = -wz + 2; bz <= wz - 2; bz += 2) v.set(railX, 9, bz, C.RED);
      // 东西双侧登楼木梯 (bz = wz - 7 .. wz - 2)
      for (let st = 0; st < 6; st++) {
        v.box(sx < 0 ? gx0 : gx1 - 1, 2 + st, wz - 7 + st, sx < 0 ? gx0 + 1 : gx1, 2 + st, wz - 7 + st, C.WOOD);
      }
    }
    for (let bx = -rx; bx <= rx; bx += 4) v.box(bx, 2, -rz, bx, 7, -rz, C.RED).box(bx, 2, rz, bx, 7, rz, C.RED);
    for (let bz = -rz; bz <= rz; bz += 4) v.box(-rx, 2, bz, -rx, 7, bz, C.RED).box(rx, 2, bz, rx, 7, bz, C.RED);
    // 下层四周环挑腰檐（保留室内中庭挑空观演空间！）
    for (let bx = -rx - 2; bx <= rx + 2; bx++) {
      for (let bz = -rz - 2; bz <= rz + 2; bz++) {
        if (Math.abs(bx) >= wx || Math.abs(bz) >= wz) v.set(bx, 8, bz, C.ROOF);
      }
    }
    // 正面二层伸出古戏楼挑台与大红喜庆宫灯
    v.box(-6, 8, rz, 6, 8, rz + 3, C.WOOD);
    for (let bx = -6; bx <= 6; bx += 2) v.set(bx, 9, rz + 3, C.RED);
    v.box(-6, 9, rz + 3, -6, 12, rz + 3, C.RED).box(6, 9, rz + 3, 6, 12, rz + 3, C.RED);
    v.box(-7, 13, rz + 1, 7, 13, rz + 4, C.ROOF);
    v.box(-5, 14, rz + 2, 5, 14, rz + 3, C.ROOF);
    g.set(-6, 12, rz + 4, C.LANTERN).set(6, 12, rz + 4, C.LANTERN);
    g.set(-rx - 1, 7, rz + 1, C.LANTERN).set(rx + 1, 7, rz + 1, C.LANTERN);
    // G 区实景纠偏：明湖居为「回」字形四合院＋天井戏台（四周围二层曲廊、中间天井为曲艺大厅、灰瓦灰脊去亮金脊！）
    const TILE_GRAY = 0x4f5760;
    const RIDGE_GRAY = 0x9aa2ab;
    const ux = Math.max(4, rx - 3);
    const uz = Math.max(4, rz - 2);
    for (let bx = -rx; bx <= rx; bx += 2) v.set(bx, 9, -rz, C.RED_D).set(bx, 9, rz, C.RED_D);
    for (let bz = -rz; bz <= rz; bz += 2) v.set(-rx, 9, bz, C.RED_D).set(rx, 9, bz, C.RED_D);
    for (let bx = -ux; bx <= ux; bx++) {
      for (let bz = -uz; bz <= uz; bz++) {
        if (Math.abs(bx) !== ux && Math.abs(bz) !== uz) continue;
        for (let by = 9; by <= 13; by++) v.set(bx, by, bz, by === 13 ? 0x1d8a5e : C.RED_D);
      }
    }
    for (let bx = -ux + 2; bx <= ux - 2; bx += 4) g.box(bx, 10, uz, bx + 1, 12, uz, C.GLOW_WARM);
    // 四周围廊「回」字形青灰瓦顶（中央 bx∈[-5..5], bz∈[-4..4] 留出天井采光曲艺大厅！）
    for (let s = 0; s < 3; s++) {
      for (let bx = -ux - 1 + s; bx <= ux + 1 - s; bx++) {
        for (let bz = -uz - 1 + s; bz <= uz + 1 - s; bz++) {
          if (Math.abs(bx) <= 5 && Math.abs(bz) <= 4) continue; // 中央天井口
          v.set(bx, 14 + s, bz, TILE_GRAY);
        }
      }
    }
    // 四周回廊青灰正脊（无亮金脊）
    for (let bx = -ux + 2; bx <= ux - 2; bx++) {
      v.set(bx, 17, -uz + 2, RIDGE_GRAY).set(bx, 17, uz - 2, RIDGE_GRAY);
    }
    for (let bz = -uz + 2; bz <= uz - 2; bz++) {
      v.set(-ux + 2, 17, bz, RIDGE_GRAY).set(ux - 2, 17, bz, RIDGE_GRAY);
    }
    const grpM = placeVox(v, g, solidMat, glowMat, x, 2, z, collider, snowMeshes, 8, rotY);
    grpM.add(buildRoofTiles(
      v,
      solidMat,
      (color, y) => y >= 8 && (color === C.ROOF || color === TILE_GRAY),
      (lx, lz, ly) => {
        if (lz >= rz + 1) return true;
        if (ly >= 14) return Math.abs(lz - 0.5) + 1 >= Math.abs(lx - 0.5);
        return Math.abs(lz - 0.5) * rx >= Math.abs(lx - 0.5) * rz;
      },
    ));
    const signM = createSignboard({ title: name, subtitle: '曲山艺海 · 老残游记古戏楼', width: 5.4, height: 1.85 });
    signM.position.set(0.5, 11.85, rz + 4.18);
    const stageSign = createSignboard({ title: '曲山艺海', width: 4.2, height: 1.35, bgColor: '#2a1812', textColor: '#f5d26b' });
    stageSign.position.set(0.5, 6.8, -wz + 7.18);
    grpM.add(signM, stageSign);
    return grpM;
  }
  // 雨荷厅：三间四面环廊坐栏通透水榭（四面美人靠木栏 + 敞厅花格，可穿行凭栏赏荷）
  if (isYuheting) {
    for (let bx = -rx; bx <= rx; bx++) {
      if (Math.abs(bx) >= 2) v.set(bx, 2, -rz, C.WOOD).set(bx, 2, rz, C.WOOD);
    }
    for (let bz = -rz; bz <= rz; bz++) {
      if (Math.abs(bz) >= 2) v.set(-rx, 2, bz, C.WOOD).set(rx, 2, bz, C.WOOD);
    }
    for (const bx of [-rx, -3, 3, rx]) {
      v.box(bx, 2, -rz, bx, 7, -rz, C.RED).box(bx, 2, rz, bx, 7, rz, C.RED);
    }
    for (const bz of [-rz, 0, rz]) {
      v.box(-rx, 2, bz, -rx, 7, bz, C.RED).box(rx, 2, bz, rx, 7, bz, C.RED);
    }
    v.box(-rx - 2, 8, -rz - 2, rx + 2, 8, rz + 2, C.ROOF_GREEN);
    for (let s = 0; s < 3; s++) v.box(-rx - 1 + s, 9 + s, -rz - 1 + s, rx + 1 - s, 9 + s, rz + 1 - s, 0x4f5760);
    v.box(-3, 12, 0, 3, 12, 0, 0x9aa2ab);
    g.set(-rx - 1, 7, rz + 1, C.LANTERN).set(rx + 1, 7, rz + 1, C.LANTERN);
    const grpY = placeVox(v, g, solidMat, glowMat, x, 2, z, collider, snowMeshes, 8, rotY);
    const signYObj = createSignboard({ title: name, subtitle: '四面环水荷厅', width: 4.2, height: 1.55 });
    signYObj.position.set(0.5, 6.9, rz + 1.18);
    grpY.add(signYObj);
    return grpY;
  }

  // 退缩 2 格的墙身（思敏楼采用近代青砖学堂墙面立面）
  const wx = Math.max(3, rx - 2);
  const wz = Math.max(3, rz - 2);
  v.box(-wx, 2, -wz, wx, 7, wz, (bx, by, bz) => {
    const onWall = Math.abs(bx) === wx || Math.abs(bz) === wz;
    if (!onWall) return C.WALL_W;
    if (by >= 3 && by <= 5 && ((bx + bz) % 3 === 0)) return C.WOOD;
    if (isSiminlou) return C.BRICK;
    return (Math.abs(bx) === wx && Math.abs(bz) === wz) ? C.RED : C.WALL_W;
  });
  // 一层暖光花窗
  for (let bx = -wx + 2; bx <= wx - 2; bx += 4) {
    g.box(bx, 3, wz, bx + 1, 5, wz, C.GLOW_WARM);
    g.box(bx, 3, -wz, bx + 1, 5, -wz, C.GLOW_WARM);
  }
  // 外圈朱红廊柱
  for (let bx = -rx; bx <= rx; bx += 4) {
    v.box(bx, 2, -rz, bx, 7, -rz, C.RED).box(bx, 2, rz, bx, 7, rz, C.RED);
  }
  for (let bz = -rz; bz <= rz; bz += 4) {
    v.box(-rx, 2, bz, -rx, 7, bz, C.RED).box(rx, 2, bz, rx, 7, bz, C.RED);
  }
  const roofCol = isMinghulou ? 0x4a525b : C.ROOF;
  v.box(-rx - 2, 8, -rz - 2, rx + 2, 8, rz + 2, roofCol);
  g.set(-rx - 1, 7, rz + 1, C.LANTERN).set(rx + 1, 7, rz + 1, C.LANTERN);
  if (rx >= 14) g.set(-5, 7, rz + 1, C.LANTERN).set(5, 7, rz + 1, C.LANTERN);

  let signY = 6.9;
  let signZ = rz + 1.18;
  if (twoStory) {
    const ux = Math.max(3, rx - 3);
    const uz = Math.max(3, rz - 2);
    // 二层外廊护栏（枕湖楼采用素雅汉白玉/白墙风貌，其余用朱红木栏）
    const railCol = isZhenhulou ? C.MARBLE : C.RED_D;
    for (let bx = -rx; bx <= rx; bx += 2) v.set(bx, 9, -rz, railCol).set(bx, 9, rz, railCol);
    for (let bz = -rz; bz <= rz; bz += 2) v.set(-rx, 9, bz, railCol).set(rx, 9, bz, railCol);

    // 枕湖楼二层保持实景白墙灰瓦红柱；明湖楼二层红柱红隔扇+青绿彩画额枋
    v.box(-ux, 9, -uz, ux, 13, uz, (bx, by, bz) => {
      const corner = Math.abs(bx) === ux && Math.abs(bz) === uz;
      if (isZhenhulou) return corner ? C.RED : C.WALL_W;
      if (isMinghulou && by === 13 && (Math.abs(bx) === ux || Math.abs(bz) === uz)) return 0x2b7a68;
      return (Math.abs(bx) === ux || Math.abs(bz) === uz) ? (isMinghulou ? C.RED : C.RED_D) : C.WALL_W;
    });
    for (let bx = -ux + 2; bx <= ux - 2; bx += 4) {
      g.box(bx, 10, uz, bx + 1, 12, uz, C.GLOW_WARM);
      if (isMinghulou) g.box(bx, 10, -uz, bx + 1, 12, -uz, C.GLOW_WARM);
    }

    const steps = Math.min(5, Math.max(3, Math.min(ux, uz)));
    for (let s = 0; s < steps; s++) v.box(-ux - 1 + s, 14 + s, -uz - 1 + s, ux + 1 - s, 14 + s, uz + 1 - s, roofCol);
    const ridgeX = Math.max(1, ux - steps);
    v.box(-ridgeX, 14 + steps, 0, ridgeX, 14 + steps, 0, (isZhenhulou || isMinghulou || isPingyuanlou) ? 0x9aa2ab : C.GOLD);
    if (isMinghulou || name === '博艺堂') {
      signY = 12.65;
      signZ = uz + 1.18;
    }
  } else {
    const steps = Math.min(4, Math.max(2, Math.min(rx, rz)));
    for (let s = 0; s < steps; s++) v.box(-rx - 1 + s, 9 + s, -rz - 1 + s, rx + 1 - s, 9 + s, rz + 1 - s, C.ROOF);
    const ridgeX = Math.max(1, rx - steps);
    v.box(-ridgeX, 9 + steps, 0, ridgeX, 9 + steps, 0, C.GOLD);
  }

  const grp = placeVox(v, g, solidMat, glowMat, x, 2, z, collider, snowMeshes, 8, rotY);
  if (isZhenhulou || isMinghulou || isPingyuanlou) {
    grp.add(buildRoofTiles(
      v,
      solidMat,
      (color, y) => y >= 8 && color === C.ROOF,
      (lx, lz, ly) => ly >= 14
        ? Math.abs(lz - 0.5) + Math.max(1, rx - rz) >= Math.abs(lx - 0.5)
        : Math.abs(lz - 0.5) * rx >= Math.abs(lx - 0.5) * rz,
    ));
  }
  const sign = createSignboard({ title: name, width: 4.8, height: 1.75 });
  if (name === '博艺堂') {
    const lowerSign = createSignboard({ title: '名士阁', width: 4.2, height: 1.6 });
    lowerSign.position.set(0.5, 6.9, rz + 1.18);
    grp.add(lowerSign);
  }
  if (name === '烟雨堂') {
    // 导游图仅标示服务点，沿用临东南门的现有房屋，不假设另有独栋。
    const service = createSignboard({ title: '游客服务中心', width: 5.4, height: 1.45 });
    service.position.set(-7, 5.2, -rz - 0.18);
    service.rotation.y = Math.PI;
    grp.add(service);
  }
  sign.position.set(0.5, signY, signZ);
  grp.add(sign);
  return grp;
}

// 6. 环湖 & 湖心名亭工厂（5 种实景差异化古亭形制：临水石台八角亭 / 四角重檐大方亭 / 临水歇山亭榭 / 六角曲亭 / 精巧四角攒尖亭）
export function buildScenicPavilion(name, x, z, style, solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox(), g = new Vox();
  let signY = 6.8, signZ = 4.4;

  if (style === 'grand_square') {
    // 升级版高挑通透全景双层「湖心亭」（14m×14m、一层挑高 7m 四面 11m 无遮挡湖景大开间、可飞行登二层 360° 露台、总高 20m！）
    v.box(-7, 0, -7, 7, 1, 7, (px, py, pz) => ((px + pz) & 1) ? C.STONE : C.MARBLE);
    // 汉白玉一层临水低栏（四面各留 5m 宽敞入口，不挡坐姿看湖视野）
    for (let k = -7; k <= 7; k++) {
      if (Math.abs(k) >= 3) {
        v.set(k, 2, -7, C.MARBLE).set(k, 2, 7, C.MARBLE);
        v.set(-7, 2, k, C.MARBLE).set(7, 2, k, C.MARBLE);
      }
    }
    // 4 根 7m 高朱红通天角柱 + 檐下鎏金雀替（撤除四面中柱，呈现 11m 巨幅全景大明湖画框！）
    for (const [px, pz] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) {
      v.box(px, 2, pz, px, 8, pz, C.RED);
      const sx = px > 0 ? -1 : 1;
      const sz = pz > 0 ? -1 : 1;
      v.set(px + sx, 8, pz, C.GOLD).set(px, 8, pz + sz, C.GOLD);
    }
    // 下层出厦飞檐 + 二层 360° 全景汉白玉观景大露台（y=9，预留 x=-5..-4, z=-5..3 垂直飞行通道）
    v.box(-8, 9, -8, 8, 9, 8, (px, py, pz) => (Math.abs(px) <= 5 && Math.abs(pz) <= 5 ? C.MARBLE : C.ROOF));
    for (let sz = -5; sz <= 3; sz++) {
      v.del(-5, 9, sz);
      v.del(-4, 9, sz);
    }
    for (const [cx, cz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) {
      v.set(cx, 10, cz, C.GOLD);
    }
    // 二层临湖汉白玉护栏 + 8 根上层朱红亭柱（y=10..14）
    for (let k = -5; k <= 5; k++) {
      if (Math.abs(k) >= 2) {
        v.set(k, 10, -5, C.MARBLE).set(k, 10, 5, C.MARBLE);
        v.set(-5, 10, k, C.MARBLE).set(5, 10, k, C.MARBLE);
      }
    }
    for (const [px, pz] of [[-5, -5], [5, -5], [-5, 5], [5, 5], [0, -5], [0, 5], [-5, 0], [5, 0]]) {
      v.box(px, 10, pz, px, 14, pz, C.RED);
    }
    // 二层重檐攒尖高顶（y=15..19 + 鎏金宝顶 y=20，亭顶大气挺拔！）
    for (let s = 0; s < 5; s++) {
      const r = 6 - s;
      v.box(-r, 15 + s, -r, r, 15 + s, r, s === 0 ? C.ROOF_GREEN : C.ROOF);
    }
    v.set(0, 20, 0, C.GOLD);
    // 檐角外宫灯 + 一层亭内四角暖金宫灯 + 亭顶藻井暖灯（营造温馨浪漫临湖夜弈氛围！）
    g.set(-6, 8, 7, C.LANTERN).set(6, 8, 7, C.LANTERN).set(-6, 8, -7, C.LANTERN).set(6, 8, -7, C.LANTERN);
    g.set(-5, 7, 5, C.LANTERN).set(5, 7, 5, C.LANTERN).set(-5, 7, -5, C.LANTERN).set(5, 7, -5, C.LANTERN);
    g.set(0, 8, 0, C.GLOW_WARM);
    g.set(-5, 14, 5, C.GLOW_WARM).set(5, 14, 5, C.GLOW_WARM).set(-5, 14, -5, C.GLOW_WARM).set(5, 14, -5, C.GLOW_WARM);
    signY = 8.15; signZ = 7.35;
  } else if (style === 'stone_hex_double') {
    // 六角石质双层檐古亭（灰山亭实景：高约 9m，立于灰山奇石之上，青石六柱、双层灰瓦飞檐、南北双面题匾）
    for (let px = -5; px <= 5; px++) for (let pz = -5; pz <= 5; pz++) {
      if (Math.hypot(px, pz) <= 5.3) v.box(px, 0, pz, px, 1, pz, ((px + pz) & 1) ? C.STONE_D : C.BRICK);
    }
    for (const [px, pz] of [[4, 0], [-4, 0], [2, 3], [-2, 3], [2, -3], [-2, -3]]) {
      v.box(px, 2, pz, px, 5, pz, C.MARBLE);
    }
    v.set(0, 2, 0, C.STONE);
    // 下层六角石檐
    for (let px = -5; px <= 5; px++) for (let pz = -5; pz <= 5; pz++) {
      if (Math.abs(px) * 0.85 + Math.abs(pz) <= 6.2) v.set(px, 6, pz, C.ROOF);
    }
    // 上层双檐收分攒尖（总高约 9.5m，贴合实景 9m）
    for (let px = -3; px <= 3; px++) for (let pz = -3; pz <= 3; pz++) {
      if (Math.abs(px) * 0.85 + Math.abs(pz) <= 3.8) v.set(px, 7, pz, C.STONE_D);
    }
    for (let s = 0; s < 3; s++) {
      const r = 4 - s;
      for (let px = -r; px <= r; px++) for (let pz = -r; pz <= r; pz++) {
        if (Math.abs(px) * 0.85 + Math.abs(pz) <= r * 1.2) v.set(px, 8 + s, pz, C.ROOF);
      }
    }
    v.set(0, 11, 0, C.STONE);
    signY = 5.2; signZ = 4.18;
  } else if (style === 'haoran_rockery') {
    // 遐园东北角假山之巅「浩然亭」（0.25m 体素骨架 + 精细彩画额枋、镂空金挂落、鹅颈美人靠与竹石点景！）
    const b = new FineVox(0.25);
    const g = new FineVox(0.25);
    const d = new DecorBuilder();
    const gd = new DecorBuilder();
    const TAIHU = [0xe4ddd0, 0xd2cabd, 0xbdb5a7];
    b.taihuRockery([
      { x: 0.2, y0: -1.5, z: 0, rx: 3.3, rz: 3.4, h: 4.1 },
      { x: -1.6, y0: -1.5, z: -1.6, rx: 1.8, rz: 1.8, h: 3.4 },
      { x: 2.3, y0: -1.5, z: -1.5, rx: 1.9, rz: 1.8, h: 3.3 },
      { x: -1.6, y0: -1.5, z: 1.7, rx: 1.8, rz: 1.9, h: 3.1 },
      { x: 2.4, y0: -1.5, z: 1.8, rx: 1.9, rz: 1.8, h: 3.0 },
      { x: 0.2, y0: -1.5, z: -2.6, rx: 1.9, rz: 1.6, h: 3.2 },
    ], TAIHU, 41);
    for (let st = 0; st < 6; st++) {
      const sz = 2.45 + st * 0.48;
      const sy = 3.0 - st * 0.48;
      b.mBox(-1.05, -0.5, sz, 1.05, sy, sz + 0.52, st % 2 === 0 ? 0xd8d2c6 : 0xbdb7aa);
      registerBox(collider, x, 2, z, -1.05, -0.5, sz, 1.05, sy, sz + 0.52);
    }
    // 东侧衔接东北临湖敞廊拐弯石台阶（世界 X=-322.0..-319.75, Z=151.65..153.75）
    for (let st = 0; st < 5; st++) {
      const sx = 2.0 + st * 0.45;
      const sy = 2.95 - st * 0.52;
      b.mBox(sx, -0.5, -0.35, sx + 0.50, sy, 1.75, st % 2 === 0 ? 0xd8d2c6 : 0xbdb7aa);
      registerBox(collider, x, 2, z, sx, -0.5, -0.35, sx + 0.50, sy, 1.75);
    }
    b.mCylinder(0, 1.8, 0, 3.05, 3.05, 1.15, (ix, iy, iz) => (((ix + iz + (iy & 1)) & 3) === 0 ? 0x565d65 : 0x6c737b), 6);
    b.mCylinder(0, 2.95, 0, 3.12, 3.12, 0.18, 0xe5e0d5, 6);
    registerBox(collider, x, 2, z, -2.8, 0, -2.8, 2.8, 3.12, 2.8);

    // 亭内精雕圆石桌与 4 张小石鼓凳 + 中心垂吊宫灯
    d.cylinder(0, 3.13, 0, 0.20, 0.17, 0.56, 0x9c968a, 8);
    d.cylinder(0, 3.69, 0, 0.58, 0.58, 0.10, 0xe8e3d8, 12);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      d.cylinder(Math.cos(a) * 0.92, 3.13, Math.sin(a) * 0.92, 0.19, 0.18, 0.42, 0xd8d2c6, 8);
    }
    d.palaceLantern(0, 6.46, 0, gd);

    // 六根纤挺暗朱漆圆柱 + 精雕石柱础 + 鹅颈美人靠 + 苏式彩画额枋与镂空金回字挂落（对照 04 实景照！）
    const R = 2.42;
    const cols = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = Math.cos(a) * R, pz = Math.sin(a) * R;
      cols.push([px, pz]);
      d.cylinder(px, 3.13, pz, 0.21, 0.17, 0.18, 0xe2ddd2, 10);
      d.cylinder(px, 3.31, pz, 0.125, 0.115, 3.16, 0xb83026, 10);
      registerBox(collider, x, 2, z, px - 0.16, 3.12, pz - 0.16, px + 0.16, 6.5, pz + 0.16);
    }
    const friezeEdges = [];
    for (let i = 0; i < 6; i++) {
      const p0 = cols[i], p1 = cols[(i + 1) % 6];
      const mx = (p0[0] + p1[0]) * 0.5, mz = (p0[1] + p1[1]) * 0.5;
      const edgeYaw = Math.atan2(p0[0] - p1[0], p0[1] - p1[1]) + Math.PI / 2;
      const isFront = mz > 1.8;
      // 上额枋 + 蓝绿金苏式彩画贴板 + 下挂镂空金黄冰裂挂落
      d.rod([p0[0], 6.38, p0[1]], [p1[0], 6.38, p1[1]], 0.11, 0x6b1c17, 4);
      d.rod([p0[0], 6.18, p0[1]], [p1[0], 6.18, p1[1]], 0.10, 0x1e538c, 4);
      d.rod([p0[0], 5.88, p0[1]], [p1[0], 5.88, p1[1]], 0.032, 0xc9a34c, 4);
      d.rod([p0[0], 5.66, p0[1]], [p1[0], 5.66, p1[1]], 0.028, 0xc9a34c, 4);
      // 镂空金挂落竖棂与角雀替
      for (let k = 1; k <= 5; k++) {
        const f = k / 6;
        const ux = p0[0] + (p1[0] - p0[0]) * f, uz = p0[1] + (p1[1] - p0[1]) * f;
        d.rod([ux, 5.66, uz], [ux, 6.08, uz], 0.022, 0xc9a34c, 4);
      }
      if (!isFront) {
        friezeEdges.push({ x: mx * 1.04, z: mz * 1.04, yaw: edgeYaw });
      }
      // 柱间精致弧形鹅颈美人靠（除南入口与东入口两面）
      if (mz < 1.8 && i !== 0) {
        const seatY = 3.56;
        const ox0 = p0[0] * 0.96, oz0 = p0[1] * 0.96;
        const ox1 = p1[0] * 0.96, oz1 = p1[1] * 0.96;
        d.rod([ox0, seatY, oz0], [ox1, seatY, oz1], 0.12, 0xd8d2c6, 4);
        d.rod([p0[0] * 1.08, seatY + 0.44, p0[1] * 1.08], [p1[0] * 1.08, seatY + 0.44, p1[1] * 1.08], 0.055, 0xe8e3d8, 4);
        d.rod([p0[0] * 1.03, seatY + 0.22, p0[1] * 1.03], [p1[0] * 1.03, seatY + 0.22, p1[1] * 1.03], 0.032, 0xbdb7aa, 4);
        for (let k = 1; k <= 7; k++) {
          const f = k / 8;
          const bx = p0[0] + (p1[0] - p0[0]) * f;
          const bz = p0[1] + (p1[1] - p0[1]) * f;
          d.rod([bx * 0.98, seatY + 0.04, bz * 0.98], [bx * 1.08, seatY + 0.44, bz * 1.08], 0.024, 0xcac4b8, 4);
        }
      }
    }
    // 假山麓绿植融合
    d.shrubBall(-2.6, 0.2, 2.2, 0.72, 0.56, 0.72, 0x326939, 0x458049);
    d.shrubBall(2.6, 0.2, 2.2, 0.68, 0.54, 0.68, 0x326939, 0x458049);
    d.bambooClump(-2.8, 0.0, -2.4, 91, 5, 3.8);

    b.polygonRoof({
      cx: 0, cz: 0, eaveY: 6.50, apexY: 9.10, rEave: 3.35, sides: 6, rotOffset: 0,
      tileA: 0x5d6875, tileB: 0x4a5460, ridgeHex: 0xb5b0a5, finialHex: 0xe3cf9a, upturn: 0.36,
    });
    registerBox(collider, x, 2, z, -3.2, 6.45, -3.2, 3.2, 9.8, 3.2);

    const grp = new THREE.Group();
    const pavMat = charMaterial(0.20);
    const sm = b.mesh(pavMat, 0.015, null, 'haoran-solid');
    if (sm) grp.add(sm);
    const dm = d.mesh(pavMat, 'haoran-decor');
    if (dm) grp.add(dm);
    const gm = g.mesh(glowMat, 0.0, null, 'haoran-glow');
    if (gm) grp.add(gm);
    const gdm = gd.mesh(glowMat, 'haoran-glow-decor');
    if (gdm) { gdm.castShadow = false; gdm.receiveShadow = false; grp.add(gdm); }
    if (snowMeshes) {
      const snMesh = createLazySnowMesh(() => b.buildSnowVox(2.2, (hex) => (
        hex === 0x5d6875 || hex === 0x4a5460 || hex === 0xb5b0a5 || TAIHU.includes(hex)
      )).geometry(0.012, b));
      grp.add(snMesh);
      snowMeshes.push(snMesh);
    }
    grp.position.set(x, 2, z);

    collider.addSeat({
      id: `seat_pav_${name}`,
      type: 'stool',
      label: `🍵 按 E 键在「${name}」亭内石凳坐下赏景`,
      x, y: 5.55, z: z - 1.5, yaw: 0, interactRadius: 5.5,
    });
    const sign = createSignboard({
      title: '浩然亭', width: 2.05, height: 0.65,
      bgColor: '#1d2733', borderColor: '#d9b552', textColor: '#f5d873', seal: '',
    });
    sign.position.set(0.0, 6.26, 2.28);
    grp.add(sign);
    // 其余五面挂上蓝绿金苏式彩画额枋
    for (const fe of friezeEdges) {
      const fr = createSignboard({
        title: '', width: 2.15, height: 0.42, craft: 'frieze', seal: '', emissiveIntensity: 0.05,
      });
      fr.position.set(fe.x, 6.24, fe.z);
      fr.rotation.y = fe.yaw;
      grp.add(fr);
    }
    return grp;
  } else if (style === 'cangbi_square') {
    // 遐园南部假山朝爽台「苍碧亭」（0.25m 体素叠山 + 精细雕花石栏、苍劲石方柱、楹联牌与常绿灌木融合！）
    const b = new FineVox(0.25);
    const g = new FineVox(0.25);
    const d = new DecorBuilder();
    const gd = new DecorBuilder();
    const TAIHU = [0xe4ddd0, 0xd2cabd, 0xbdb5a7];
    b.taihuRockery([
      { x: 0, y0: -1.5, z: 0, rx: 3.7, rz: 3.7, h: 3.6 },
      { x: -2.4, y0: -1.5, z: 2.1, rx: 2.1, rz: 2.0, h: 3.1 },
      { x: 2.5, y0: -1.5, z: 2.0, rx: 2.0, rz: 2.1, h: 3.0 },
      { x: -2.3, y0: -1.5, z: -2.1, rx: 1.8, rz: 1.8, h: 2.7 },
      { x: 2.4, y0: -1.5, z: -2.0, rx: 1.8, rz: 1.8, h: 2.7 },
    ], TAIHU, 51);
    for (let st = 0; st < 5; st++) {
      const sz = -2.65 - st * 0.48;
      const sy = 2.95 - st * 0.52;
      b.mBox(-1.0, -0.5, sz - 0.50, 1.0, sy, sz, st % 2 === 0 ? 0xd8d2c6 : 0xbdb7aa);
      registerBox(collider, x, 2, z, -1.0, -0.5, sz - 0.50, 1.0, sy, sz);
    }
    // 朝爽台错缝条石基台
    b.mBox(-2.6, 1.8, -2.6, 2.6, 2.95, 2.6, (ix, iy, iz) => (((ix + iz + (iy & 1)) & 3) === 0 ? 0x9b9588 : 0xb5aea0));
    b.mBox(-2.68, 2.95, -2.68, 2.68, 3.15, 2.68, 0xd4cec2);
    registerBox(collider, x, 2, z, -2.65, 0, -2.65, 2.65, 3.15, 2.65);

    // 精致镂空石栏杆（替代粗块）
    d.marbleRail({ x0: -2.45, z0: -2.45, x1: 2.45, z1: -2.45, y0: 3.15, height: 0.56, postStep: 1.6, stoneHex: 0xd8d2c6, shadowHex: 0xa6a094, gapRange: [0.32, 0.68] });
    d.marbleRail({ x0: -2.45, z0: 2.45, x1: 2.45, z1: 2.45, y0: 3.15, height: 0.56, postStep: 1.6, stoneHex: 0xd8d2c6, shadowHex: 0xa6a094 });
    d.marbleRail({ x0: -2.45, z0: -2.45, x1: -2.45, z1: 2.45, y0: 3.15, height: 0.56, postStep: 1.6, stoneHex: 0xd8d2c6, shadowHex: 0xa6a094 });
    d.marbleRail({ x0: 2.45, z0: -2.45, x1: 2.45, z1: 2.45, y0: 3.15, height: 0.56, postStep: 1.6, stoneHex: 0xd8d2c6, shadowHex: 0xa6a094 });
    // 亭内石桌 + 四石鼓凳 + 中心宫灯
    d.cylinder(0, 3.15, 0, 0.22, 0.19, 0.58, 0x9b9588, 8);
    d.cylinder(0, 3.73, 0, 0.62, 0.62, 0.11, 0xe2ddd2, 10);
    for (const [sx, sz] of [[-0.86, 0], [0.86, 0], [0, -0.86], [0, 0.86]]) {
      d.cylinder(sx, 3.15, sz, 0.18, 0.17, 0.42, 0xcbc5b9, 8);
    }
    d.palaceLantern(0, 5.96, 0, gd);

    // 四根苍劲花岗岩方石柱 + 雕花柱础 + 深木额枋与镂空雀替
    for (const [px, pz] of [[-1.85, -1.85], [1.85, -1.85], [-1.85, 1.85], [1.85, 1.85]]) {
      d.box(px - 0.18, 3.15, pz - 0.18, px + 0.18, 3.34, pz + 0.18, 0x9b9588);
      d.box(px - 0.135, 3.34, pz - 0.135, px + 0.135, 5.96, pz + 0.135, 0xcbc5b9);
      registerBox(collider, x, 2, z, px - 0.16, 3.15, pz - 0.16, px + 0.16, 6.0, pz + 0.16);
    }
    d.box(-1.95, 5.76, -1.94, 1.95, 5.98, -1.78, 0x563522);
    d.box(-1.95, 5.76, 1.78, 1.95, 5.98, 1.94, 0x563522);
    d.box(-1.94, 5.76, -1.95, -1.78, 5.98, 1.95, 0x563522);
    d.box(1.78, 5.76, -1.95, 1.94, 5.98, 1.95, 0x563522);
    // 假山与朝爽台周边常绿灌木球 + 石灯笼
    d.shrubBall(-3.2, 0.1, -2.5, 0.85, 0.66, 0.85, 0x326939, 0x458049);
    d.shrubBall(3.2, 0.1, -2.5, 0.82, 0.62, 0.82, 0x326939, 0x458049);
    d.shrubBall(-3.0, 0.1, 2.8, 0.78, 0.60, 0.78, 0x326939, 0x458049);
    d.stoneLantern(-2.1, 0.0, -4.8, gd, 0.82);

    b.polygonRoof({
      cx: 0, cz: 0, eaveY: 6.02, apexY: 8.30, rEave: 3.45, sides: 4, rotOffset: Math.PI / 4,
      tileA: 0x5d6875, tileB: 0x4a5460, ridgeHex: 0xb5b0a5, finialHex: 0xd8d2c5, upturn: 0.24,
    });
    registerBox(collider, x, 2, z, -3.1, 5.98, -3.1, 3.1, 8.8, 3.1);

    const grp = new THREE.Group();
    const pavMat = charMaterial(0.20);
    const sm = b.mesh(pavMat, 0.015, null, 'cangbi-solid');
    if (sm) grp.add(sm);
    const dm = d.mesh(pavMat, 'cangbi-decor');
    if (dm) grp.add(dm);
    const gm = g.mesh(glowMat, 0.0, null, 'cangbi-glow');
    if (gm) grp.add(gm);
    const gdm = gd.mesh(glowMat, 'cangbi-glow-decor');
    if (gdm) { gdm.castShadow = false; gdm.receiveShadow = false; grp.add(gdm); }
    if (snowMeshes) {
      const snMesh = createLazySnowMesh(() => b.buildSnowVox(2.2, (hex) => (
        hex === 0x5d6875 || hex === 0x4a5460 || hex === 0xb5b0a5 || TAIHU.includes(hex)
      )).geometry(0.012, b));
      grp.add(snMesh);
      snowMeshes.push(snMesh);
    }
    grp.position.set(x, 2, z);

    collider.addSeat({
      id: `seat_pav_${name}`,
      type: 'stool',
      label: `🍵 按 E 键在「${name}」亭内石凳坐下赏景`,
      x, y: 5.55, z: z - 1.2, yaw: 0, interactRadius: 5.5,
    });
    const sign = createSignboard({
      title: '苍碧亭', width: 1.75, height: 0.56,
      bgColor: '#24272b', borderColor: '#cbb06a', textColor: '#f3d87a', seal: '',
    });
    sign.position.set(0.0, 5.76, -1.98);
    sign.rotation.y = Math.PI;
    grp.add(sign);
    // 北侧双石柱挂雅致暗红楹联牌（还原 06 实景照石柱红联）
    const cbLeft = createSignboard({
      title: '山色翠涵湖上月', width: 0.28, height: 1.56, vertical: true,
      bgColor: '#5d1d18', borderColor: '#c9a654', textColor: '#f2d98c', seal: '',
    });
    cbLeft.position.set(1.85, 4.65, -2.02);
    cbLeft.rotation.y = Math.PI;
    grp.add(cbLeft);
    const cbRight = createSignboard({
      title: '泉声碧绕竹间风', width: 0.28, height: 1.56, vertical: true,
      bgColor: '#5d1d18', borderColor: '#c9a654', textColor: '#f2d98c', seal: '',
    });
    cbRight.position.set(-1.85, 4.65, -2.02);
    cbRight.rotation.y = Math.PI;
    grp.add(cbRight);
    return grp;
  } else if (style === 'juanpeng_xie') {
    // 临水卷棚顶水榭（水香亭实景：圆润双脊卷棚青瓦顶，无尖耸正脊）
    v.box(-5, 0, -4, 5, 1, 4, C.STONE);
    for (const [px, pz] of [[-4, -3], [4, -3], [-4, 3], [4, 3], [0, -3], [0, 3]]) v.box(px, 2, pz, px, 6, pz, C.RED);
    for (let px = -4; px <= 4; px++) {
      v.set(px, 2, -3, C.WOOD);
      if (Math.abs(px) >= 2) v.set(px, 2, 3, C.WOOD);
    }
    v.box(-6, 7, -5, 6, 7, 5, C.ROOF);
    v.box(-5, 8, -3, 5, 8, 3, C.ROOF);
    v.box(-5, 9, -2, 5, 9, -1, C.ROOF).box(-5, 9, 1, 5, 9, 2, C.ROOF);
    v.box(-5, 9, 0, 5, 9, 0, C.STONE_D); // 卷棚圆脊沟槽意象
    g.set(-5, 6, 4, C.LANTERN).set(5, 6, 4, C.LANTERN);
    signY = 6.12; signZ = 4.18;
  } else if (style === 'xieshan_pav') {
    // 歇山顶古亭（悠然亭实景：东西长脊带山花博风歇山顶，区别于四角攒尖亭）
    v.box(-5, 0, -4, 5, 1, 4, C.MARBLE);
    for (const [px, pz] of [[-4, -3], [4, -3], [-4, 3], [4, 3]]) v.box(px, 2, pz, px, 6, pz, C.RED);
    v.box(-1, 2, -1, 1, 2, 1, C.STONE);
    v.box(-6, 7, -5, 6, 7, 5, C.ROOF_GREEN);
    v.box(-5, 8, -4, 5, 8, 4, C.ROOF);
    v.box(-4, 9, -2, 4, 9, 2, C.ROOF);
    v.box(-3, 10, 0, 3, 10, 0, C.GOLD);
    g.set(-4, 6, 4, C.LANTERN).set(4, 6, 4, C.LANTERN);
    signY = 6.12; signZ = 4.18;
  } else if (style === 'bamboo_pav') {
    // 竹港清风竹构凉亭（一竿亭实景：苍翠修竹环抱中的仿竹/竹节立柱、竹编矮栏与竹笠飞檐小亭！）
    const BAMBOO_COL = 0x5c8a3c;
    const BAMBOO_JOINT = 0x9ab858;
    const THATCH_GOLD = 0x8f7b45;
    v.box(-4, 0, -4, 4, 1, 4, C.STONE);
    for (const [px, pz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
      for (let py = 2; py <= 6; py++) {
        v.set(px, py, pz, py % 2 === 0 ? BAMBOO_JOINT : BAMBOO_COL);
      }
    }
    for (let k = -3; k <= 3; k++) {
      if (Math.abs(k) >= 2) {
        v.set(k, 2, -3, BAMBOO_COL).set(k, 2, 3, BAMBOO_COL);
        v.set(-3, 2, k, BAMBOO_COL).set(3, 2, k, BAMBOO_COL);
      }
    }
    for (let s = 0; s < 4; s++) {
      const r = 5 - s;
      v.box(-r, 7 + s, -r, r, 7 + s, r, s === 0 ? C.ROOF_GREEN : THATCH_GOLD);
    }
    v.set(0, 11, 0, BAMBOO_JOINT);
    // 亭畔簇拥高挑修竹林（「竹港清风」意境）
    for (const [bx, bz, bh] of [[-6, -4, 8], [-5, -5, 9], [6, -4, 8], [5, -5, 7], [-6, 3, 8], [6, 3, 9]]) {
      for (let by = 0; by <= bh; by++) v.set(bx, by, bz, by % 2 === 0 ? BAMBOO_JOINT : BAMBOO_COL);
      v.box(bx - 1, bh, bz, bx + 1, bh + 1, bz, C.LOTUS_G);
    }
    g.set(-3, 6, 4, C.GLOW_WARM).set(3, 6, 4, C.GLOW_WARM);
    signY = 6.12; signZ = 4.18;
  } else if (style === 'water_xie') {
    // 临水歇山亭榭（问山亭等）
    v.box(-5, 0, -4, 5, 1, 4, C.STONE);
    for (const [px, pz] of [[-4, -3], [4, -3], [-4, 3], [4, 3], [0, -3], [0, 3]]) v.box(px, 2, pz, px, 6, pz, C.RED);
    // 美人靠木栏杆（正前留出入口）
    for (let px = -4; px <= 4; px++) {
      v.set(px, 2, -3, C.WOOD);
      if (Math.abs(px) >= 2) v.set(px, 2, 3, C.WOOD);
    }
    for (let pz = -3; pz <= 3; pz++) v.set(-4, 2, pz, C.WOOD).set(4, 2, pz, C.WOOD);
    v.box(-1, 2, -1, 1, 2, 1, C.MARBLE);
    for (let s = 0; s < 4; s++) v.box(-6 + s, 7 + s, -5 + s, 6 - s, 7 + s, 5 - s, s === 0 ? C.ROOF_GREEN : C.ROOF);
    v.box(-3, 11, 0, 3, 11, 0, C.GOLD);
    g.set(-5, 6, 4, C.LANTERN).set(5, 6, 4, C.LANTERN);
    signY = 6.12; signZ = 4.18;
  } else if (style === 'hex_curve') {
    // 六角青瓦攒尖亭（天心水面亭、九曲亭、月下亭、苍碧亭；天心水面亭外带临水汉白玉方台）
    if (name === '天心水面亭') {
      v.box(-7, 0, -7, 7, 0, 7, (px, py, pz) => ((px + pz) & 1) ? C.STONE : C.STONE_D);
      for (let k = -7; k <= 7; k++) {
        if (Math.abs(k) >= 2) {
          v.set(k, 1, -7, C.MARBLE).set(k, 1, 7, C.MARBLE);
          v.set(-7, 1, k, C.MARBLE).set(7, 1, k, C.MARBLE);
        }
      }
    }
    if (name === '九曲亭') {
      // 九曲亭：底面与七曲石桥桥面（y=3.0）严格齐平，6 根红柱旋转对齐东南桥轴（29.7°）使入亭口完全敞开零挡柱！
      for (let px = -4; px <= 4; px++) for (let pz = -4; pz <= 4; pz++) {
        if (Math.abs(px) * 0.85 + Math.abs(pz) <= 5.2) {
          v.box(px, -4, pz, px, -1, pz, C.STONE_D);
          v.set(px, 0, pz, ((px + pz) & 1) ? C.MARBLE : C.STONE);
        }
      }
      // 柱位顺桥轴旋转 30°：东南入桥口 (0,4)~(4,2) 之间净宽敞开，绝不挡路
      for (const [px, pz] of [[0, 4], [4, 2], [4, -2], [0, -4], [-4, -2], [-4, 2]]) {
        v.box(px, 1, pz, px, 5, pz, C.RED);
      }
      // 仅在中心与西北侧设石桌石凳，东南入亭通道完全留空
      v.set(0, 1, 0, C.STONE).set(-2, 1, 0, C.MARBLE).set(0, 1, -2, C.MARBLE);
      for (let s = 0; s < 5; s++) {
        const r = 5 - s;
        for (let px = -r; px <= r; px++) for (let pz = -r; pz <= r; pz++) {
          if (Math.abs(px) * 0.85 + Math.abs(pz) <= r * 1.25) v.set(px, 6 + s, pz, C.ROOF);
        }
      }
      v.set(0, 11, 0, C.GOLD);
      g.set(-3, 5, 2, C.LANTERN).set(3, 5, 2, C.LANTERN);
      signY = 5.55; signZ = 5.18;
    } else {
      for (let px = -4; px <= 4; px++) for (let pz = -4; pz <= 4; pz++) {
        if (Math.abs(px) * 0.85 + Math.abs(pz) <= 5.2) {
          v.box(px, 0, pz, px, 1, pz, C.MARBLE);
        }
      }
      for (const [px, pz] of [[4, 0], [-4, 0], [2, 3], [-2, 3], [2, -3], [-2, -3]]) v.box(px, 2, pz, px, 6, pz, C.RED);
      v.set(0, 2, 0, C.STONE).set(0, 2, 2, C.MARBLE).set(0, 2, -2, C.MARBLE);
      for (let s = 0; s < 5; s++) {
        const r = 5 - s;
        for (let px = -r; px <= r; px++) for (let pz = -r; pz <= r; pz++) {
          if (Math.abs(px) * 0.85 + Math.abs(pz) <= r * 1.25) v.set(px, 7 + s, pz, C.ROOF);
        }
      }
      v.set(0, 12, 0, C.GOLD);
      g.set(-3, 6, 3, C.LANTERN).set(3, 6, 3, C.LANTERN);
      signY = 6.12; signZ = 4.18;
    }
  } else {
    // 精巧四角攒尖亭（真实尺度 7×7m：百花亭、玉涵亭、悠然亭）
    v.box(-4, 0, -4, 4, 1, 4, C.MARBLE);
    for (const [px, pz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) v.box(px, 2, pz, px, 6, pz, C.RED);
    v.box(-1, 2, -1, 1, 2, 1, C.STONE);
    v.set(0, 2, 2, C.MARBLE).set(0, 2, -2, C.MARBLE).set(2, 2, 0, C.MARBLE).set(-2, 2, 0, C.MARBLE);
    for (let s = 0; s < 5; s++) {
      const r = 5 - s;
      v.box(-r, 7 + s, -r, r, 7 + s, r, s === 0 ? C.ROOF_GREEN : C.ROOF);
    }
    v.set(-5, 8, -5, C.GOLD).set(5, 8, -5, C.GOLD).set(-5, 8, 5, C.GOLD).set(5, 8, 5, C.GOLD);
    v.box(0, 12, 0, 0, 13, 0, C.GOLD);
    g.set(-4, 6, 4, C.LANTERN).set(4, 6, 4, C.LANTERN);
    signY = 6.12; signZ = 4.18;
  }

  const grp = placeVox(v, g, solidMat, glowMat, x, 2, z, collider, snowMeshes, 7);
  if (name === '天心水面亭') {
    grp.add(buildRoofTiles(
      v,
      solidMat,
      (color, y) => y >= 7 && color === C.ROOF,
      (lx, lz) => Math.abs(lz - 0.5) >= Math.abs(lx - 0.5),
    ));
  } else if (style === 'grand_square') {
    grp.add(buildRoofTiles(
      v,
      solidMat,
      (color, y) => (y === 9 && color === C.ROOF) || (y >= 15 && (color === C.ROOF || color === C.ROOF_GREEN)),
      (lx, lz) => Math.abs(lz - 0.5) >= Math.abs(lx - 0.5),
    ));
  }
  const seatBaseY = style === 'haoran_rockery' ? 6.55 : style === 'cangbi_square' ? 6.55 : style === 'grand_square' ? 12.02 : 4.85;
  const seatOffZ = style === 'haoran_rockery' ? 1.2 : style === 'cangbi_square' ? -1.2 : style === 'grand_square' ? 3.2 : 2.2;
  collider.addSeat({
    id: `seat_pav_${name}`,
    type: 'stool',
    label: style === 'grand_square' ? `🌌 按 E 键在「${name}」二层观景露台坐下赏全湖` : `🍵 按 E 键在「${name}」亭内石凳坐下赏景`,
    x,
    y: seatBaseY,
    z: z + seatOffZ,
    yaw: 0,
    interactRadius: 5.5,
  });
  const sign = createSignboard({ title: name, width: 3.6, height: 1.35 });
  sign.position.set(0.5, signY, signZ);
  if (signZ < 0) sign.rotation.y = Math.PI;
  grp.add(sign);
  if (style === 'grand_square') {
    const signBack = createSignboard({ title: '环波亭', subtitle: '宋环波亭旧址', width: 3.6, height: 1.35 });
    signBack.position.set(0.5, signY, -7.35);
    signBack.rotation.y = Math.PI;
    grp.add(signBack);
  } else if (style === 'stone_hex_double') {
    const signNorth = createSignboard({ title: '灰山亭', width: 3.2, height: 1.2 });
    signNorth.position.set(0.5, signY, -3.18);
    signNorth.rotation.y = Math.PI;
    grp.add(signNorth);
  } else if (name === '天心水面亭') {
    // 实景记录天心水面亭多匾柱联：增补北向「湖山佳境」匾与邵雍名句柱联
    const jiajingSign = createSignboard({ title: '湖山佳境', width: 3.4, height: 1.25 });
    jiajingSign.position.set(0.5, signY, -3.18);
    jiajingSign.rotation.y = Math.PI;
    const txU = createSignboard({ title: '月到天心处', width: 0.78, height: 3.5, vertical: true });
    txU.position.set(2.5, 4.1, 4.16);
    const txL = createSignboard({ title: '风来水面时', width: 0.78, height: 3.5, vertical: true });
    txL.position.set(-1.5, 4.1, 4.16);
    grp.add(jiajingSign, txU, txL);
  }
  return grp;
}

// 7. OSM 真实景名与全湖岛屿石碑标识（补齐曾堤、秋柳园、明瑟园、明湖新景与核心湖心岛群标识）
function buildOsmScenicSteles(solidMat, collider, snowMeshes) {
  const grp = new THREE.Group();
  const steles = [
    ['曾堤',     395, -338, '北岸长堤'],
    ['曾堤萦水', 421, -236, '明湖新景'],
    ['秋柳园',   144,   37, '渔洋诗园'],
    ['秋柳含烟', 183,   28, '明湖新景'],
    ['明瑟园',    91, -368, '北岸名园'],
    ['竹港清风', 575, -283, '明湖新景'],
    ['鸟啼绿荫', 737, -153, '明湖新景'],
    ['稼轩悠韵',-517,  179, '明湖新景'],
    ['超然致远', 541,  -78, '明湖新景'],
    ['生态鸟岛', 371, -275, '白鹭栖息地'],
    ['葭芦洲',   434, -289, '曾堤东洲'],
    ['北洋洲',  -180, -220, '湖心古洲'],
    ['小南岛',  -138,  164, '翠荷芳洲'],
    ['鸥鹭洲',   652,  -11, '小东湖洲'],
  ];
  for (const [title, x, z, subtitle] of steles) {
    const v = new Vox();
    v.box(-1, 0, -1, 1, 0, 1, C.STONE_D);
    v.box(-1, 1, 0, 1, 4, 0, C.STONE);
    v.box(-1, 5, 0, 1, 5, 0, C.ROOF);
    const sg = placeVox(v, null, solidMat, null, x, 2, z, collider, snowMeshes, 5);
    // Vox(-1..1, 1..4, 0..0) 实际几何中心为 x=0.5, z∈[0,1]；双面外贴且宽度 2.8m 严丝合缝不穿模
    const frontBoard = createSignboard({ title, subtitle, width: 2.8, height: 1.3, bgColor: '#2c2520' });
    frontBoard.position.set(0.5, 3.2, 1.15);
    const backBoard = createSignboard({ title, subtitle, width: 2.8, height: 1.3, bgColor: '#2c2520' });
    backBoard.position.set(0.5, 3.2, -0.15);
    backBoard.rotation.y = Math.PI;
    sg.add(frontBoard, backBoard);
    grp.add(sg);
  }
  return grp;
}

// 8. 秋柳园半壁廊与花笑廊 (398, -10) —— OSM 真实坐标特色遗址与花架长廊
function buildOsmSpecialSites(solidMat, glowMat, collider, snowMeshes) {
  const grp = new THREE.Group();

  // 8A) 秋柳园半壁廊。沿诗社与秋柳人家之间的东西步道布置，
  // 北面临湖敞开，南面漏窗。两端与南北支路留出交叉口。
  {
    const v = new Vox(), g = new Vox();
    const end = 45;
    v.box(0, -1, -2, end, -1, 2, C.STONE);
    for (let x = 0; x <= end; x++) {
      const bay = x % 5;
      if (bay === 0) {
        for (const z of [-2, 2]) {
          v.set(x, 0, z, C.MARBLE).box(x, 1, z, x, 4, z, C.RED);
        }
        v.box(x, 4, -2, x, 4, 2, C.WOOD);
      } else {
        v.set(x, 0, 2, C.BRICK).set(x, 3, 2, C.WALL_W);
        if (bay === 1 || bay === 4) v.box(x, 1, 2, x, 2, 2, C.WALL_W);
        if (bay === 2 && x % 10 === 2) g.set(x, 3, -2, C.LANTERN);
      }
    }
    for (const z of [-2, 2]) v.box(0, 4, z, end, 4, z, C.RED_D);
    v.box(-1, 5, -3, end + 1, 5, 3, C.ROOF);
    v.box(0, 6, -1, end, 6, 1, C.ROOF);
    v.box(0, 7, 0, end, 7, 0, C.BRICK);
    const corridor = placeVox(v, g, solidMat, glowMat, 195, 2, -5, collider, snowMeshes, 5);
    const plaque = createSignboard({ title: '半壁廊', width: 3.4, height: 1.1 });
    plaque.position.set(-0.18, 4.4, 0.5);
    plaque.rotation.y = -Math.PI / 2;
    corridor.add(plaque);
    grp.add(corridor);
  }

  // 8B) 花笑廊（OSM (398, -10) 临水花架长廊，紫藤翠叶与暖灯笼）
  {
    const v = new Vox(), g = new Vox();
    v.box(-14, 0, -3, 14, 0, 3, C.STONE);
    for (let x = -14; x <= 14; x += 4) {
      v.box(x, 1, -3, x, 5, -3, C.RED).box(x, 1, 3, x, 5, 3, C.RED);
      v.box(x, 6, -4, x, 6, 4, C.WOOD);
      if (x % 8 === 0) g.set(x, 5, 0, C.LANTERN);
    }
    for (let x = -15; x <= 15; x++) {
      v.set(x, 6, -3, C.WOOD).set(x, 6, 0, C.WOOD).set(x, 6, 3, C.WOOD);
      // 廊顶翠叶与粉花点缀
      if ((x & 1) === 0) {
        v.set(x, 7, -2, C.LOTUS_G).set(x, 7, 2, C.LOTUS_G);
        if (x % 4 === 0) v.set(x, 7, 0, C.PINK);
      }
    }
    const fg = placeVox(v, g, solidMat, glowMat, 398, 2, -10, collider, snowMeshes, 6);
    const sign = createSignboard({ title: '花笑廊', width: 3.8, height: 1.4 });
    sign.position.set(0.5, 5.15, 4.18);
    fg.add(sign);
    grp.add(fg);
  }

  // 8C) 济南天然奇石馆（OSM (43, -376) 大型中式展馆，位于明湖秀观演台正后方，填补原 >42m 阈值遗漏！）
  {
    const v = new Vox(), g = new Vox();
    // 72×34m 气派阶梯石台基 + 中央主展厅 + 东西双展翼
    v.box(-35, 0, -16, 35, 1, 16, C.STONE);
    // 中央两层主馆
    v.box(-14, 2, -13, 14, 9, 13, (x, y, z) => (Math.abs(x) === 14 || Math.abs(z) === 13) ? C.BRICK : C.WALL_W);
    v.box(-16, 10, -15, 16, 10, 15, C.ROOF);
    v.box(-10, 11, -9, 10, 15, 9, C.WALL_W);
    for (let s = 0; s < 4; s++) v.box(-12 + s, 16 + s, -11 + s, 12 - s, 16 + s, 11 - s, C.ROOF);
    v.box(-6, 20, 0, 6, 20, 0, C.GOLD);
    // 东西两翼展厅（退进形成前庭院）
    for (const sx of [-1, 1]) {
      const x0 = sx < 0 ? -33 : 15, x1 = sx < 0 ? -15 : 33;
      v.box(x0, 2, -12, x1, 7, 10, (x, y, z) => (x === x0 || x === x1 || Math.abs(z) === 10 || z === -12) ? C.BRICK : C.WALL_W);
      for (let s = 0; s < 3; s++) v.box(x0 - 1 + s, 8 + s, -13 + s, x1 + 1 - s, 8 + s, 11 - s, C.ROOF);
      g.set(sx * 24, 7, 11, C.LANTERN);
    }
    // 馆前太湖奇石景观石雕
    v.box(-22, 2, 13, -20, 5, 14, C.STONE_D).box(20, 2, 13, 22, 5, 14, C.STONE_D);
    g.set(-14, 8, 14, C.LANTERN).set(14, 8, 14, C.LANTERN);

    const qg = placeVox(v, g, solidMat, glowMat, 45, 2, -379, collider, snowMeshes, 8);
    const qSign = createSignboard({ title: '济南天然奇石馆', width: 7.4, height: 2.2, bgColor: '#1f2937' });
    qSign.position.set(0.5, 8.65, 14.18);
    qg.add(qSign);
    grp.add(qg);
  }

  // 8D) 秋柳诗社（归位渔洋诗园内池北岸半岛 (142, 7)，南临池水与拱桥，零压桥零重叠！）
  {
    const v = new Vox(), g = new Vox();
    v.box(-15, 0, -10, 15, 1, 10, C.STONE);
    // 坐北朝南，一层清远堂，二层秋柳诗社。
    const tile = 0x4f5760;
    for (const [y, rx, rz] of [[2, 11, 6], [9, 9, 5]]) {
      v.box(-rx, y, -rz, rx, y + 4, rz, C.WALL_W);
      for (let x = -rx + 1; x <= rx - 1; x += 4) {
        v.box(x, y, rz + 1, x, y + 4, rz + 1, C.RED_D);
        if (x + 3 < rx) v.box(x + 1, y + 1, rz, x + 3, y + 3, rz, C.WOOD);
      }
      v.box(-rx, y + 4, rz + 1, rx, y + 4, rz + 1, C.RED_D);
      v.box(-rx - 1, y + 5, -rz - 1, rx + 1, y + 5, rz + 2, tile);
    }
    v.box(-10, 8, -6, 10, 8, 7, C.STONE);
    for (let i = 0; i < 4; i++) v.box(-10 + i, 15 + i, -6 + i, 10 - i, 15 + i, 6 - i, tile);
    v.box(-6, 19, 0, 6, 19, 0, C.BRICK);
    // 两侧临水游廊挑台
    for (const sx of [-1, 1]) {
      const x0 = sx < 0 ? -14 : 12, x1 = sx < 0 ? -12 : 14;
      for (const pz of [-5, 0, 5]) v.box(x0, 2, pz, x0, 6, pz, C.RED).box(x1, 2, pz, x1, 6, pz, C.RED);
      v.box(x0 - 1, 7, -6, x1 + 1, 7, 6, C.ROOF);
    }
    g.set(-10, 7, -8, C.LANTERN).set(10, 7, -8, C.LANTERN);

    const qsg = placeVox(v, g, solidMat, glowMat, 142, 2, 7, collider, snowMeshes, 7);
    for (const [title, y, z] of [['清远堂', 6.05, 8.18], ['秋柳诗社', 13.05, 7.18]]) {
      const sign = createSignboard({ title, width: 4.6, height: 1.65 });
      sign.position.set(0.5, y, z);
      qsg.add(sign);
    }
    grp.add(qsg);
  }

  // 8E) 水街（OSM (337, 111) 七桥风月滨水古风商街群，3 栋错落临水灰瓦骑楼！）
  {
    const v = new Vox(), g = new Vox();
    const shops = [[-14, -4, 7, 6], [0, 2, 7, 7], [14, -3, 7, 6]];
    for (const [sx, sz, rx, rz] of shops) {
      v.box(sx - rx - 1, 0, sz - rz - 1, sx + rx + 1, 1, sz + rz + 1, C.STONE);
      v.box(sx - rx, 2, sz - rz, sx + rx, 7, sz + rz, (x, y, z) => (Math.abs(x - sx) === rx || Math.abs(z - sz) === rz) ? C.BRICK : C.WALL_W);
      for (let s = 0; s < 4; s++) v.box(sx - rx - 1 + s, 8 + s, sz - rz - 1 + s, sx + rx + 1 - s, 8 + s, sz + rz + 1 - s, C.ROOF);
      g.set(sx - rx + 1, 6, sz - rz - 1, C.LANTERN).set(sx + rx - 1, 6, sz - rz - 1, C.LANTERN);
    }
    const sjg = placeVox(v, g, solidMat, glowMat, 337, 2, 111, collider, snowMeshes, 7);
    const sjSign = createSignboard({ title: '明湖水街', width: 4.8, height: 1.75, bgColor: '#3a1410' });
    sjSign.position.set(0.5, 6.85, -5.18);
    sjSign.rotation.y = Math.PI;
    sjg.add(sjSign);
    grp.add(sjg);
  }

  // 阁子前街 15 号院：按水街东侧 OSM #28 的范围建四合院，
  // 北房、东西厢房、南门倒座围合，中间留出穿行庭院。
  {
    const v = new Vox(), g = new Vox();
    const tile = 0x4f5760;
    v.box(-8, -1, -17, 8, -1, 16, C.STONE);
    for (const side of [-1, 1]) {
      const x = side * 8;
      v.box(x, 0, -17, x, 4, 16, C.BRICK);
      v.box(x, 5, -17, x, 5, 16, tile);
      for (let z = -7; z <= 8; z++) {
        const post = (z + 7) % 5 === 0;
        v.box(side * 5, 0, z, side * 5, 4, z, post ? C.RED_D : C.WALL_W);
        if (!post) v.box(side * 5, 1, z, side * 5, 3, z, C.WOOD);
      }
      for (const z of [-7, 8]) v.box(side * 5, 0, z, side * 8, 4, z, C.WALL_W);
      for (let i = 0; i < 3; i++) v.box(side * (4 + i), 5 + i, -8, side * (9 - i), 5 + i, 9, tile);
      const left = side < 0 ? -8 : 3;
      v.box(left, 0, 12, left + 5, 4, 16, C.BRICK);
      v.box(side * 2, 0, 15, side * 2, 4, 15, C.RED_D);
      g.set(side * 3, 3, 17, C.LANTERN);
    }
    for (let i = 0; i < 3; i++) v.box(-9, 5 + i, 11 + i, 9, 5 + i, 17 - i, tile);
    v.box(-8, 0, -17, 8, 5, -17, C.BRICK);
    for (let x = -8; x <= 8; x++) {
      if (Math.abs(x) <= 1) continue;
      const post = Math.abs(x) === 2 || Math.abs(x) === 5 || Math.abs(x) === 8;
      v.box(x, 0, -11, x, 5, -11, post ? C.RED_D : C.WALL_W);
      if (!post) v.box(x, 1, -11, x, 3, -11, C.WOOD);
    }
    for (let i = 0; i < 4; i++) v.box(-9, 6 + i, -18 + i, 9, 6 + i, -10 - i, tile);
    v.box(-9, 10, -14, 9, 10, -14, C.BRICK);
    const yard = placeVox(v, g, solidMat, glowMat, 413, 2, 90, collider, snowMeshes, 5);
    const sign = createSignboard({ title: '阁子前街十五号院', width: 5.2, height: 1.15 });
    sign.position.set(0.5, 4.35, 17.18);
    yard.add(sign);
    grp.add(yard);
  }

  // 8F) 佛山倒影观景台（铁公祠前临水 (-520, -262)，明湖八景之一）
  {
    const v = new Vox(), g = new Vox();
    v.box(-7, 0, -4, 7, 0, 4, (x, y, z) => ((x + z) & 1) ? C.STONE : C.STONE_D);
    for (let x = -7; x <= 7; x += 2) v.set(x, 1, 4, C.MARBLE);
    v.box(4, 1, -3, 6, 4, -3, C.STONE);
    g.set(-7, 2, 4, C.LANTERN).set(7, 2, 4, C.LANTERN);
    const fg = placeVox(v, g, solidMat, glowMat, -520, 2, -262, collider, snowMeshes, 4);
    const fSign = createSignboard({ title: '佛山倒影', subtitle: '明湖八景 · 最佳观景点', width: 4.4, height: 1.55, bgColor: '#1f2937' });
    fSign.position.set(5.5, 3.1, -1.82);
    fg.add(fSign);
    grp.add(fg);
  }

  // 8G) 天香园（西北岸 (-571, -349)，北移 4m 留出环湖车道净空，牡丹与花架园林骨架）
  {
    const v = new Vox(), g = new Vox();
    v.box(-10, 0, -8, 10, 0, 8, (x, y, z) => (Math.abs(x) <= 2 || Math.abs(z) <= 2) ? C.STONE : C.STONE_D);
    for (const [fx, fz] of [[-6, -5], [6, -5], [-6, 5], [6, 5]]) {
      v.box(fx - 2, 1, fz - 2, fx + 2, 1, fz + 2, C.MARBLE);
      v.box(fx - 1, 2, fz - 1, fx + 1, 2, fz + 1, (x, y, z) => ((x + z) & 1) ? C.PINK : C.LOTUS_G);
    }
    for (const px of [-4, 4]) {
      v.box(px, 1, -7, px, 5, -7, C.RED);
      v.box(px, 1, 7, px, 5, 7, C.RED);
    }
    v.box(-5, 6, -8, 5, 6, -6, C.WOOD).box(-5, 6, 6, 5, 6, 8, C.WOOD);
    g.set(0, 5, -7, C.LANTERN).set(0, 5, 7, C.LANTERN);
    const tg = placeVox(v, g, solidMat, glowMat, -571, 2, -349, collider, snowMeshes, 5);
    const tSign = createSignboard({ title: '天香园', subtitle: '西北牡丹名园', width: 4.0, height: 1.45, bgColor: '#3a1410' });
    tSign.position.set(0.5, 5.05, 8.18);
    tg.add(tSign);
    grp.add(tg);
  }

  // 8H) 北水门已与 buildHuibolou(384, -380) 合并为一体城楼券洞，此处不再重复建模避免挡路

  // 8I) 明瑟园（北岸 (91, -380)，粉墙假山小亭园林骨架）
  {
    const v = new Vox(), g = new Vox();
    v.box(-10, 0, -8, 10, 0, 8, C.STONE);
    // 园墙与南向月洞门入口
    v.box(-10, 1, -8, 10, 4, -8, C.WALL_W);
    v.box(-10, 1, -8, -10, 4, 8, C.WALL_W);
    v.box(10, 1, -8, 10, 4, 8, C.WALL_W);
    v.box(-10, 1, 8, -3, 4, 8, C.WALL_W);
    v.box(3, 1, 8, 10, 4, 8, C.WALL_W);
    v.box(-10, 5, -8, 10, 5, -8, C.ROOF);
    // 院内太湖石假山与四角小亭
    v.box(-7, 1, -5, -4, 4, -2, C.STONE_D).box(-6, 5, -4, -5, 6, -3, C.STONE);
    for (const [px, pz] of [[2, -4], [7, -4], [2, 1], [7, 1]]) v.box(px, 1, pz, px, 5, pz, C.RED);
    v.box(1, 6, -5, 8, 6, 2, C.ROOF).box(3, 7, -3, 6, 7, 0, C.ROOF);
    g.set(4, 5, -1, C.LANTERN);
    const mg = placeVox(v, g, solidMat, glowMat, 91, 2, -380, collider, snowMeshes, 5);
    const mSign = createSignboard({ title: '明瑟园', width: 3.6, height: 1.35, bgColor: '#162d54' });
    mSign.position.set(0.5, 4.2, 9.18);
    mg.add(mSign);
    grp.add(mg);
  }

  // 8J) 自然广场（北岸 (225, -354)，石砌圆心广场与坐凳）
  {
    const v = new Vox(), g = new Vox();
    v.box(-9, 0, -7, 9, 0, 7, (x, y, z) => ((x + z) & 1) ? C.STONE : C.MARBLE);
    for (const [sx, sz] of [[-7, -5], [7, -5], [-7, 5], [7, 5]]) {
      v.box(sx - 1, 1, sz, sx + 1, 1, sz, C.WOOD);
      v.box(sx, 1, sz + (sz < 0 ? -1 : 1), sx, 4, sz + (sz < 0 ? -1 : 1), C.STONE_D);
      g.set(sx, 5, sz + (sz < 0 ? -1 : 1), C.LANTERN);
    }
    const zg = placeVox(v, g, solidMat, glowMat, 225, 2, -354, collider, snowMeshes, 4);
    grp.add(zg);
  }

  return grp;
}

// 全湖岛屿垂柳点位单源表（共 37 株，与历下亭岛 6 株一起移交 vegetation.js 精细次体素 InstancedMesh 四季动态渲染！）
export const ISLAND_WILLOW_SPOTS = [
  // 翠柳屏岛（四棵柳岛）
  { x: -396, z: 65, h: 8, leanX: -1, leanZ: -1 },
  { x: -369, z: 65, h: 7, leanX: 1, leanZ: -1 },
  { x: -369, z: 80, h: 8, leanX: 1, leanZ: 1 },
  { x: -396, z: 80, h: 7, leanX: -1, leanZ: 1 },
  // 湖心岛
  { x: -258, z: -81, h: 8, leanX: -1, leanZ: -1 },
  { x: -227, z: -81, h: 8, leanX: 1, leanZ: -1 },
  { x: -257, z: -59, h: 7, leanX: -1, leanZ: 1 },
  { x: -227, z: -59, h: 7, leanX: 1, leanZ: 1 },
  // 汇泉岛
  { x: 204, z: -134, h: 8, leanX: -1, leanZ: -1 },
  { x: 206, z: -108, h: 7, leanX: -1, leanZ: 1 },
  { x: 236, z: -135, h: 8, leanX: 1, leanZ: -1 },
  { x: 256, z: -112, h: 8, leanX: 1, leanZ: 1 },
  { x: 258, z: -132, h: 7, leanX: 1, leanZ: -1 },
  // 北洋洲
  { x: -198, z: -231, h: 8, leanX: -1, leanZ: -1 },
  { x: -186, z: -234, h: 7, leanX: 0, leanZ: -1 },
  { x: -164, z: -233, h: 8, leanX: 1, leanZ: -1 },
  { x: -192, z: -218, h: 7, leanX: -1, leanZ: 1 },
  { x: -172, z: -217, h: 7, leanX: 1, leanZ: 1 },
  // 小南岛
  { x: -141, z: 154, h: 8, leanX: -1, leanZ: -1 },
  { x: -121, z: 153, h: 8, leanX: 1, leanZ: -1 },
  { x: -142, z: 169, h: 7, leanX: -1, leanZ: 1 },
  // 生态鸟岛
  { x: 366, z: -282, h: 7, leanX: -1, leanZ: -1 },
  { x: 376, z: -269, h: 7, leanX: 1, leanZ: 1 },
  // 葭芦洲
  { x: 424, z: -293, h: 8, leanX: -1, leanZ: -1 },
  { x: 443, z: -286, h: 7, leanX: 1, leanZ: 1 },
  // 鸥鹭洲
  { x: 647, z: -30, h: 8, leanX: -1, leanZ: -1 },
  { x: 659, z: -23, h: 7, leanX: 1, leanZ: 0 },
  { x: 648, z: -9, h: 8, leanX: -1, leanZ: 1 },
  // 小东湖三联芳洲（#10 东北洲 / #11 西北洲 / #12 南洲）
  { x: 755, z: -77, h: 8, leanX: -1, leanZ: -1 },
  { x: 756, z: -59, h: 7, leanX: -1, leanZ: 0 },
  { x: 759, z: -49, h: 8, leanX: 0, leanZ: 1 },
  { x: 789, z: -83, h: 8, leanX: 1, leanZ: -1 },
  { x: 793, z: -69, h: 7, leanX: 1, leanZ: 1 },
  { x: 774, z: -38, h: 8, leanX: -1, leanZ: 1 },
  { x: 802, z: -35, h: 8, leanX: 1, leanZ: 1 },
  // 司家荷塘小岛 & 稼轩南池小岛
  { x: 41, z: 108, h: 7, leanX: 1, leanZ: 1 },
  { x: -565, z: 225, h: 7, leanX: 1, leanZ: 0 },
];

// 9. 五大湖心古岛 1:1 真实风貌精装（翠柳屏岛 / 汇泉岛 / 北洋洲 / 小离岛 / 生态岛）
function buildLakeIslandLandscapes(solidMat, glowMat, collider, snowMeshes) {
  const grp = new THREE.Group();
  const WILLOW_MID = 0x4ba346;
  const WILLOW_DARK = 0x2f7a38;
  const REED_G = 0x5d8c42;
  const REED_TIP = 0xd8c38a;

  const isLand = (wx, wz) => {
    const t = sampleTerrain(wx, wz);
    return !!t && !t.isWater;
  };

  // 古风暖光石灯笼
  const stampStoneLantern = (v, g, ox, oz, lx, lz) => {
    if (!isLand(ox + lx, oz + lz)) return;
    v.set(lx, 0, lz, C.STONE_D).set(lx, 1, lz, C.STONE).set(lx, 2, lz, C.STONE);
    g.set(lx, 3, lz, C.GLOW_WARM);
    v.set(lx, 4, lz, C.ROOF);
  };

  // 太湖石假山景石 + 翠竹/粉花点缀
  const stampTaihuRock = (v, ox, oz, lx, lz, height = 4) => {
    if (!isLand(ox + lx, oz + lz)) return;
    for (let dx = -1; dx <= 2; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (!isLand(ox + lx + dx, oz + lz + dz)) continue;
        const h = Math.max(1, height - Math.abs(dx) - Math.abs(dz));
        for (let y = 0; y < h; y++) {
          // 留出太湖石“透漏”石孔
          if (y === 1 && dx === 0 && dz === 0 && height >= 4) continue;
          v.set(lx + dx, y, lz + dz, ((dx + y + dz) & 1) ? C.STONE : C.STONE_D);
        }
      }
    }
    if (isLand(ox + lx + 2, oz + lz + 1)) {
      v.set(lx + 2, 0, lz + 1, WILLOW_DARK).set(lx + 2, 1, lz + 1, WILLOW_MID).set(lx + 2, 2, lz + 1, C.PINK);
    }
  };

  // 湿地芦苇蒲草丛
  const stampReeds = (v, ox, oz, spots) => {
    for (const [lx, lz] of spots) {
      if (!isLand(ox + lx, oz + lz)) continue;
      const h = 2 + (Math.abs(lx * 7 + lz * 11) % 2);
      for (let y = 0; y < h; y++) v.set(lx, y, lz, REED_G);
      v.set(lx, h, lz, REED_TIP);
    }
  };

  // 岛内青石游步道（自动裁剪在真实岛屿陆地内）
  const stampPath = (v, ox, oz, x0, z0, x1, z1, halfW = 1) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = Math.round(x0 + (x1 - x0) * t);
      const cz = Math.round(z0 + (z1 - z0) * t);
      for (let dx = -halfW; dx <= halfW; dx++) {
        for (let dz = -halfW; dz <= halfW; dz++) {
          if (isLand(ox + cx + dx, oz + cz + dz)) {
            v.set(cx + dx, 0, cz + dz, ((cx + cz + dx + dz) & 1) ? C.STONE : C.STONE_D);
          }
        }
      }
    }
  };

  // 9A) 翠柳屏岛 (-383, 72) —— 校准后对齐玉带三孔桥东桥头，全岛平整台面 + 十字花街广场 + 东北角灰瓦亭廊 + 四棵标志高柳
  {
    const ox = -383, oz = 72;
    const v = new Vox(), g = new Vox();

    // 0. 整岛统一平整台面（y=0 -> 世界顶面 y=3.0，与玉带桥落桥口齐平，彻底消除园路/广场/栈台之间 1m 高差沟壑！）
    for (let dx = -21; dx <= 18; dx++) {
      for (let dz = -13; dz <= 13; dz++) {
        const tCell = sampleTerrain(ox + dx, oz + dz);
        if (tCell && !tCell.isWater && tCell.height >= 2) {
          v.set(dx, 0, dz, ((dx + dz) & 1) ? C.STONE_D : C.STONE);
        }
      }
    }

    // 1. 西侧玉带桥落桥口 (-19, 5) -> 十字花街广场 (-2, 2) -> 东西贯通至 (14, 2)，南北步道 (-2, -10) <-> (-2, 11)
    stampPath(v, ox, oz, -19, 5, -2, 2, 1);
    stampPath(v, ox, oz, -2, 2, 14, 2, 1);
    stampPath(v, ox, oz, -2, -10, -2, 11, 1);
    for (let dx = -7; dx <= 3; dx++) {
      for (let dz = -2; dz <= 5; dz++) {
        if (isLand(ox + dx, oz + dz)) {
          v.set(dx, 0, dz, ((dx + dz) & 1) ? C.STONE : C.MARBLE);
        }
      }
    }

    // 2. 东北侧临水角亭(tx=9, tz=-4 -> 世界 (-374, 68))
    const tx = 9, tz = -4;
    if (isLand(ox + tx, oz + tz)) {
      v.box(tx - 3, 0, tz - 3, tx + 3, 0, tz + 3, (x, y, z) => ((x + z) & 1) ? C.STONE : C.MARBLE);
      for (let k = -3; k <= 3; k++) {
        if (Math.abs(k) > 1) {
          v.set(tx + k, 1, tz - 3, C.MARBLE).set(tx + k, 1, tz + 3, C.MARBLE);
          v.set(tx - 3, 1, tz + k, C.MARBLE).set(tx + 3, 1, tz + k, C.MARBLE);
        }
      }
      for (const [px, pz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
        v.box(tx + px, 1, tz + pz, tx + px, 5, tz + pz, C.RED);
      }
      // 航拍以西侧上岛桥为参照。灰瓦角亭向西接短廊，再向南折回广场。
      const tile = 0x626970;
      for (let i = 0; i < 4; i++) {
        v.box(tx - 4 + i, 6 + i, tz - 4 + i, tx + 4 - i, 6 + i, tz + 4 - i, tile);
      }
      v.box(tx - 3, 9, tz, tx + 3, 9, tz, C.BRICK);
      for (const z of [tz - 3, tz + 3]) v.box(tx - 3, 5, z, tx + 3, 5, z, C.RED_D);
      for (const dx of [-4, 4]) for (const dz of [-4, 4]) v.set(tx + dx, 7, tz + dz, tile);
      g.set(tx, 5, tz, C.LANTERN);
      v.box(-4, 0, -6, 5, 0, -4, C.STONE).box(-4, 0, -4, -2, 0, -1, C.STONE);
      for (const x of [-4, 0, 4]) {
        for (const z of [-6, -4]) {
          if (x !== -4 || z !== -4) v.box(x, 1, z, x, 4, z, C.RED_D);
        }
      }
      for (const x of [-4, -2]) v.box(x, 1, -1, x, 4, -1, C.RED_D);
      v.box(-5, 5, -7, 5, 5, -3, tile).box(-5, 5, -4, -1, 5, 0, tile);
      v.box(-4, 6, -6, 5, 6, -4, tile).box(-4, 6, -4, -2, 6, -1, tile);
      v.box(-3, 7, -5, 5, 7, -5, C.BRICK).box(-3, 7, -4, -3, 7, -1, C.BRICK);
    }

    // 3. 四棵标志高柳由 vegetation.js 统一接管四季动态渲染

    // 4. 南侧亲水观荷木栈台 + 太湖石屏 + 暖光石灯笼
    for (let dx = -2; dx <= 6; dx++) {
      for (let dz = 6; dz <= 10; dz++) {
        if (isLand(ox + dx, oz + dz)) v.set(dx, 0, dz, C.WOOD);
      }
    }
    stampPath(v, ox, oz, 1, 2, 2, 6, 1);
    stampTaihuRock(v, ox, oz, -6, -5, 4);
    for (const [lx, lz] of [[-13, 4], [-6, 4], [2, 4], [10, 4]]) {
      stampStoneLantern(v, g, ox, oz, lx, lz);
    }
    stampReeds(v, ox, oz, [[-17, -3], [16, 8], [-1, 11]]);

    const islandGrp = placeVox(v, g, solidMat, glowMat, ox, 2, oz, collider, snowMeshes, 5);
    grp.add(islandGrp);
  }

  // 9B) 湖心岛 · 环波亭岛 (-242, -70)
  // 还原真实“方正石砌护栏小岛 + 十字汉白玉花街广场 + 海棠花坛 + 西岸登船石埠”格局（岛正中心由 pavilions 构建重檐大方亭「环波亭」）
  {
    const ox = -242, oz = -70;
    const v = new Vox(), g = new Vox();

    // 1. 岛心十字对称青石与汉白玉花街铺装（中央 [-7..7] 留空避让升级版 14m×14m 双层湖心亭石台基，彻底消除体素重叠！）
    for (let dx = -12; dx <= 12; dx++) {
      for (let dz = -10; dz <= 10; dz++) {
        if (!isLand(ox + dx, oz + dz)) continue;
        if (Math.abs(dx) <= 7 && Math.abs(dz) <= 7) continue;
        if (Math.abs(dx) <= 9 && Math.abs(dz) <= 9) {
          v.set(dx, 0, dz, ((dx + dz) & 1) ? C.MARBLE : C.STONE);
        }
      }
    }
    stampPath(v, ox, oz, -19, 0, -9, 0, 1);
    stampPath(v, ox, oz, 9, 0, 18, 0, 1);
    stampPath(v, ox, oz, 0, -15, 0, -9, 1);
    stampPath(v, ox, oz, 0, 9, 0, 16, 1);

    // 2. 环岛水际汉白玉莲花望柱栏杆（还原实景湖心岛标志性一圈白玉石栏，四面正中留 5m 亲水登岛阶梯口！）
    for (let dx = -21; dx <= 21; dx++) {
      for (let dz = -17; dz <= 18; dz++) {
        if (!isLand(ox + dx, oz + dz)) continue;
        const nearEdge =
          !isLand(ox + dx + 1, oz + dz) || !isLand(ox + dx - 1, oz + dz) ||
          !isLand(ox + dx, oz + dz + 1) || !isLand(ox + dx, oz + dz - 1);
        if (!nearEdge) continue;
        if (Math.abs(dx) <= 2 || Math.abs(dz) <= 2) continue; // 四向登岛步口留空
        v.set(dx, 1, dz, C.MARBLE);
        if (((dx + dz) & 3) === 0) v.set(dx, 2, dz, C.STONE);
      }
    }
    // 西侧亲水登岛画舫石埠（对齐天地图影像西岸大码头）
    for (let dz = -3; dz <= 3; dz++) {
      v.box(-22, -1, dz, -19, 0, dz, C.STONE);
    }
    v.box(-22, -2, -3, -22, 2, -3, C.WOOD).box(-22, -2, 3, -22, 2, 3, C.WOOD);

    // 3. 四角古典海棠牡丹石砌花台（「湖心百花园」传统意象）+ 4 棵高挑垂柳 + 石灯笼
    for (const [fx, fz] of [[-11, -10], [11, -10], [-11, 10], [11, 10]]) {
      if (!isLand(ox + fx, oz + fz)) continue;
      v.box(fx - 1, 1, fz - 1, fx + 1, 1, fz + 1, C.MARBLE);
      v.set(fx, 2, fz, C.PINK).set(fx - 1, 2, fz, C.LOTUS_G).set(fx + 1, 2, fz, C.LOTUS_G);
    }
    for (const [lx, lz] of [[-4, 14], [4, 14], [-14, 0], [14, 0]]) {
      stampStoneLantern(v, g, ox, oz, lx, lz);
    }
    grp.add(placeVox(v, g, solidMat, glowMat, ox, 2, oz, collider, snowMeshes, 5));
  }

  // 9C) 汇泉岛 (230, -122)
  // 对照正射影像校准全岛格局：西岸入水画舫木码头 + 中北侧「枕泉赏荷亭」与叠石 + 东半部白墙灰瓦「汇泉堂」四合院
  {
    const ox = 230, oz = -122;
    const v = new Vox(), g = new Vox();

    // 1. 岛东半部白墙灰瓦传统院落「汇泉堂」(hx=14, hz=2 -> 世界 (244, -120))
    const hx = 14, hz = 2;
    if (isLand(ox + hx, oz + hz)) {
      v.box(hx - 8, 0, hz - 5, hx + 8, 0, hz + 6, (x, y, z) => ((x + z) & 1) ? C.STONE : C.STONE_D);
      v.box(hx - 7, 1, hz - 4, hx + 7, 5, hz + 1, C.WALL_W);
      v.box(hx - 6, 1, hz - 3, hx + 6, 4, hz, 0);
      for (const px of [hx - 7, hx - 2, hx + 2, hx + 7]) {
        v.box(px, 1, hz + 1, px, 5, hz + 1, C.RED);
      }
      for (const wx of [hx - 4, hx + 4]) {
        g.box(wx - 1, 2, hz + 1, wx, 4, hz + 1, C.GLOW_WARM);
      }
      for (let s = 0; s < 4; s++) {
        v.box(hx - 8 + s, 6 + s, hz - 5 + s, hx + 8 - s, 6 + s, hz + 2 - s, C.ROOF);
      }
      v.box(hx - 4, 10, hz - 2, hx + 4, 10, hz - 2, C.GOLD);
      // 粉墙黛瓦前院墙（南侧留 5m 宽院门）
      for (let kx = hx - 8; kx <= hx + 8; kx++) {
        if (Math.abs(kx - hx) >= 3) {
          v.box(kx, 1, hz + 6, kx, 3, hz + 6, C.WALL_W);
          v.set(kx, 4, hz + 6, C.ROOF);
        }
      }
      for (let kz = hz + 1; kz <= hz + 6; kz++) {
        v.box(hx - 8, 1, kz, hx - 8, 3, kz, C.WALL_W).set(hx - 8, 4, kz, C.ROOF);
        v.box(hx + 8, 1, kz, hx + 8, 3, kz, C.WALL_W).set(hx + 8, 4, kz, C.ROOF);
      }
      g.set(hx - 3, 4, hz + 6, C.LANTERN).set(hx + 3, 4, hz + 6, C.LANTERN);
    }

    // 2. 中北侧敞亭与叠石 (kx=-8, kz=-5 -> 世界 (222, -127))
    const kx = -8, kz = -5;
    if (isLand(ox + kx, oz + kz)) {
      v.box(kx - 3, 0, kz - 3, kx + 3, 0, kz + 3, (x, y, z) => ((x + z) & 1) ? C.STONE : C.MARBLE);
      for (const [px, pz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
        v.box(kx + px, 1, kz + pz, kx + px, 5, kz + pz, C.RED);
      }
      for (let s = 0; s <= 3; s++) {
        const r = 4 - s;
        v.box(kx - r, 6 + s, kz - r, kx + r, 6 + s, kz + r, s === 0 ? C.ROOF_GREEN : C.ROOF);
      }
      v.set(kx, 10, kz, C.GOLD);
      g.set(kx, 5, kz, C.LANTERN);
      stampTaihuRock(v, ox, oz, -16, -8, 4);
      stampTaihuRock(v, ox, oz, -16, 8, 3);
    }

    // 3. 西岸真正跨水画舫木码头（对照天地图影像置于岛西水际 dx=-36..-29, dz=2..8）
    for (let dx = -36; dx <= -29; dx++) {
      for (let dz = 2; dz <= 8; dz++) {
        v.set(dx, 0, dz, C.WOOD);
      }
    }
    for (const [px, pz] of [[-36, 2], [-36, 5], [-36, 8], [-32, 2], [-32, 8]]) {
      v.box(px, -3, pz, px, 2, pz, C.WOOD);
      v.set(px, 3, pz, C.GOLD);
    }
    v.box(-30, 1, 2, -30, 5, 2, C.RED).box(-30, 1, 8, -30, 5, 8, C.RED);
    v.box(-31, 6, 1, -29, 6, 9, C.ROOF);
    g.set(-30, 5, 3, C.LANTERN).set(-30, 5, 7, C.LANTERN);

    // 东西全岛贯通青石游步道（西码头 (-29,5) -> 中北亭南 (-8,1) -> 汇泉堂南门外 (14,9)）
    stampPath(v, ox, oz, -29, 5, -8, 1, 1);
    stampPath(v, ox, oz, -8, 1, 14, 9, 1);

    for (const [lx, lz] of [[-24, 3], [-14, 3], [0, 5], [10, 9], [18, 9]]) {
      stampStoneLantern(v, g, ox, oz, lx, lz);
    }
    stampReeds(v, ox, oz, [[-28, -12], [-18, -18], [16, -18], [14, 17], [-12, 16]]);

    const hqGrp = placeVox(v, g, solidMat, glowMat, ox, 2, oz, collider, snowMeshes, 5);
    const hqSign = createSignboard({ title: '汇泉堂', width: 4.0, height: 1.45 });
    hqSign.position.set(14.5, 5.2, 4.18);
    hqGrp.add(hqSign);
    grp.add(hqGrp);
  }

  // 9D) 北洋洲 (-180, -225) —— 东西贯通古柳芳洲 + 西钓台 + 东望湖汉白玉台
  {
    const ox = -180, oz = -225;
    const v = new Vox(), g = new Vox();

    // 东侧望湖石台（北望明湖秀主舞台、南眺历下亭）与西侧亲水木栈台
    for (let dx = 10; dx <= 18; dx++) {
      for (let dz = -4; dz <= 4; dz++) {
        if (isLand(ox + dx, oz + dz)) v.set(dx, 0, dz, ((dx + dz) & 1) ? C.STONE : C.MARBLE);
      }
    }
    for (let dx = -21; dx <= -15; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        if (isLand(ox + dx, oz + dz)) v.set(dx, 0, dz, C.WOOD);
      }
    }
    stampPath(v, ox, oz, -15, 0, 12, 0, 1);

    stampTaihuRock(v, ox, oz, -5, -4, 4);
    for (const [lx, lz] of [[-12, 3], [-2, 3], [9, 3], [16, -3], [16, 3]]) {
      stampStoneLantern(v, g, ox, oz, lx, lz);
    }
    stampReeds(v, ox, oz, [[-23, -1], [-12, -12], [0, -12], [13, -11], [21, 0], [11, 10], [-9, 10]]);
    grp.add(placeVox(v, g, solidMat, glowMat, ox, 2, oz, collider, snowMeshes, 5));
  }

  // 9E) 小南岛 (-132, 160) —— 落叶航拍可见林木步道
  {
    const ox = -132, oz = 160;
    const v = new Vox(), g = new Vox();

    // 05 落叶航拍未见独立亭顶或栈台，步道顺岛形向西南延伸。
    stampPath(v, ox, oz, 4, -8, 2, -1, 1);
    stampPath(v, ox, oz, 2, -1, -3, 8, 1);
    stampTaihuRock(v, ox, oz, -5, 1, 3);
    stampStoneLantern(v, g, ox, oz, -4, 7);
    stampStoneLantern(v, g, ox, oz, 4, 7);
    stampReeds(v, ox, oz, [[-12, -2], [-6, -12], [7, -14], [14, -4], [11, 8], [-11, 12]]);
    grp.add(placeVox(v, g, solidMat, glowMat, ox, 2, oz, collider, snowMeshes, 5));
  }

  // 9F) 曾堤西 · 生态鸟岛 (371, -275) & 曾堤东 · 葭芦洲 (434, -289) —— 双生态原木围堰湿地鸟岛 + 栖桩白鹭
  const buildEcoBirdIsland = (ox, oz, rxSpan, rzSpan) => {
    const v = new Vox();
    for (let dx = -rxSpan; dx <= rxSpan; dx += 2) {
      for (let dz = -rzSpan; dz <= rzSpan; dz += 2) {
        const landHere = isLand(ox + dx, oz + dz);
        const nearWater =
          !isLand(ox + dx + 2, oz + dz) || !isLand(ox + dx - 2, oz + dz) ||
          !isLand(ox + dx, oz + dz + 2) || !isLand(ox + dx, oz + dz - 2);
        if (landHere && nearWater) {
          const pileH = 1 + (Math.abs(dx * 3 + dz * 7) % 2);
          v.box(dx, -2, dz, dx, pileH, dz, C.WOOD);
          // 部分木桩顶端停驻纯白体素白鹭水鸟意象
          if ((dx + dz) % 8 === 0) {
            v.set(dx, pileH + 1, dz, 0xfafcff).set(dx, pileH + 2, dz, 0xffffff);
          }
        }
      }
    }
    const reedSpots = [];
    for (let dx = -rxSpan + 3; dx <= rxSpan - 3; dx += 2) {
      for (let dz = -rzSpan + 3; dz <= rzSpan - 3; dz += 2) {
        if (Math.abs(dx) <= 3 && Math.abs(dz) <= 3) continue;
        if (((dx * 5 + dz * 3) & 3) !== 0) reedSpots.push([dx, dz]);
      }
    }
    stampReeds(v, ox, oz, reedSpots);
    grp.add(placeVox(v, null, solidMat, null, ox, 2, oz, collider, snowMeshes, 5));
  };
  buildEcoBirdIsland(371, -275, 13, 16);
  buildEcoBirdIsland(434, -289, 20, 14);

  // 9G) 小东湖心 · 鸥鹭洲 (652, -19)
  {
    const ox = 652, oz = -19;
    const v = new Vox(), g = new Vox();
    // 岛心汉白玉观景圆台（西仰超然楼七层铜瓦全貌，东眺水云居！）
    for (let dx = -5; dx <= 5; dx++) {
      for (let dz = -5; dz <= 5; dz++) {
        if (Math.hypot(dx, dz) <= 5.2 && isLand(ox + dx, oz + dz)) {
          v.set(dx, 0, dz, ((dx + dz) & 1) ? C.MARBLE : C.STONE);
        }
      }
    }
    // 西向亲水赏楼木挑台
    for (let dx = -11; dx <= -6; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        if (isLand(ox + dx, oz + dz)) v.set(dx, 0, dz, C.WOOD);
      }
    }
    stampTaihuRock(v, ox, oz, 3, -7, 4);
    for (const [lx, lz] of [[-5, -3], [-5, 3], [4, 4]]) {
      stampStoneLantern(v, g, ox, oz, lx, lz);
    }
    stampReeds(v, ox, oz, [[0, -16], [9, -9], [4, 14], [-8, 12]]);
    grp.add(placeVox(v, g, solidMat, glowMat, ox, 2, oz, collider, snowMeshes, 5));
  }

  // 9H) 小东湖东湾「鸟啼绿荫 · 三联生态芳洲岛链」（+Z 为正南：#10 东北洲 (789,-74)、#11 西北洲 (755,-65)、#12 南洲 (787,-36)）
  // 用三座原木平桥串联东岸 (811,-80) -> 东北洲 (#10) -> 西北洲 (#11) -> 南洲 (#12)，桥面置于 y=-1（世界顶面 Y=2.0 与岸地齐平零绊脚！）
  {
    const ox = 780, oz = -60;
    const v = new Vox(), g = new Vox();

    // 跨水道原木栈桥构建器（桥面 y=-1 与岸顶 Y=2.0 无缝齐平，实木桥桩直插水底 y=-4，双侧原木矮栏 y=0）
    const addWoodBridge = (wx0, wz0, wx1, wz1) => {
      const steps = Math.max(1, Math.ceil(Math.hypot(wx1 - wx0, wz1 - wz0)));
      const alongX = Math.abs(wx1 - wx0) >= Math.abs(wz1 - wz0);
      for (let i = 0; i <= steps; i++) {
        const cx = Math.round(wx0 + ((wx1 - wx0) * i) / steps) - ox;
        const cz = Math.round(wz0 + ((wz1 - wz0) * i) / steps) - oz;
        for (let w = -2; w <= 2; w++) {
          const bx = alongX ? cx : cx + w;
          const bz = alongX ? cz + w : cz;
          v.set(bx, -1, bz, C.WOOD);
          if (Math.abs(w) === 2 && i > 1 && i < steps - 1) {
            v.set(bx, 0, bz, C.RED_D);
            if (i % 4 === 0) v.box(bx, -4, bz, bx, 0, bz, C.WOOD);
          }
        }
      }
    };
    for (const [wx0, wz0, wx1, wz1] of XIAODONGHU_BOARDWALKS) {
      addWoodBridge(wx0, wz0, wx1, wz1);
    }

    // 岛内串联青石小径 + #12 南洲中心四角翠瓦「观鹭亭」((788, -36) -> 局部 (8, 24))
    stampPath(v, ox, oz, 17, -20, -6, -19, 1);
    stampPath(v, ox, oz, -16, -19, -21, 13, 1);
    stampPath(v, ox, oz, -12, 20, 16, 24, 1);

    const bx = 8, bz = 24;
    if (isLand(ox + bx, oz + bz)) {
      v.box(bx - 3, 0, bz - 3, bx + 3, 0, bz + 3, C.STONE);
      for (const [px, pz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
        v.box(bx + px, 1, bz + pz, bx + px, 5, bz + pz, C.RED);
      }
      for (let s = 0; s <= 3; s++) {
        const r = 4 - s;
        v.box(bx - r, 6 + s, bz - r, bx + r, 6 + s, bz + r, C.ROOF_GREEN);
      }
      v.set(bx, 10, bz, C.GOLD);
      g.set(bx, 5, bz, C.LANTERN);
    }

    // 三岛太湖石滩、石灯笼与湿地芦苇丛（#10 东北洲 / #11 西北洲 / #12 南洲 7 株垂柳已归入 vegetation.js）
    stampTaihuRock(v, ox, oz, 6, -14, 4);
    stampTaihuRock(v, ox, oz, -21, -8, 3);
    for (const [lx, lz] of [[14, -18], [-12, -18], [-19, 4], [2, 24], [14, 24]]) {
      stampStoneLantern(v, g, ox, oz, lx, lz);
    }
    stampReeds(v, ox, oz, [
      [-28, -10], [-25, 6], [-16, -28], [4, -28], [18, -12], [10, -2], [-8, 28], [28, 30], [34, 28],
    ]);

    const triGrp = placeVox(v, g, solidMat, glowMat, ox, 2, oz, collider, snowMeshes, 5);
    // 06 树冠遮挡，保留暂定亭桥，撤下未经证实的名称。
    grp.add(triGrp);
  }

  // 9I) 司家荷塘 · 芙蕖小洲 (38, 107) & 稼轩南池 · 听荷小洲 (-569, 225) —— 补齐全部 14 座真实岛屿最后两块拼图！
  {
    // #7 司家荷塘小岛 (38, 107)
    const v1 = new Vox(), g1 = new Vox();
    stampTaihuRock(v1, 38, 107, -2, -1, 4);
    stampStoneLantern(v1, g1, 38, 107, 0, 4);
    stampReeds(v1, 38, 107, [[-6, 0], [0, -6], [6, -3], [4, 6], [-4, 5]]);
    grp.add(placeVox(v1, g1, solidMat, glowMat, 38, 2, 107, collider, snowMeshes, 4));

    // #13 稼轩南池小岛 (-569, 225)
    const v2 = new Vox(), g2 = new Vox();
    stampTaihuRock(v2, -569, 225, -4, 0, 4);
    stampStoneLantern(v2, g2, -569, 225, 0, -2);
    stampReeds(v2, -569, 225, [[-9, 0], [9, 1], [-2, 4], [5, -3]]);
    grp.add(placeVox(v2, g2, solidMat, glowMat, -569, 2, 225, collider, snowMeshes, 4));
  }

  return grp;
}

// 10. 核心画舫游船码头精装（历下亭码头 / 超然楼码头 / 南门码头；司家码头已有独立专设牌楼 (2,152)，不再在 10m 内叠套第二道迎宾牌楼！）
function buildFeaturedDocks(solidMat, glowMat, collider, snowMeshes) {
  const grp = new THREE.Group();
  const featuredIds = new Set(['lixia_dock', 'chaoran_dock', 'south_dock']);

  for (const dk of DOCKS) {
    if (!featuredIds.has(dk.id)) continue;
    const dx = dk.boatX - dk.x;
    const dz = dk.boatZ - dk.z;
    const rotY = Math.atan2(dx, dz);

    if (dk.id === 'lixia_dock') {
      const v = new Vox(), g = new Vox();
      // 实景历下亭码头：贴水平整青石过渡 + 亲水木栈登船台 + 精细圆柱拴船桩（无牌楼、无粗笨大方柱）
      for (let x = -3; x <= 3; x++) {
        for (let z = -1; z <= 7; z++) {
          v.set(x, -1, z, z <= 1 ? C.STONE : C.WOOD_L);
        }
      }
      const dg = placeVox(v, g, solidMat, glowMat, dk.x, 3, dk.z, collider, snowMeshes, 6, rotY);
      const bollardGeo = new THREE.CylinderGeometry(0.18, 0.21, 1.05, 8);
      const bollardMat = new THREE.MeshStandardMaterial({ color: C.WOOD_D, roughness: 0.78 });
      const ropeGeo = new THREE.TorusGeometry(0.21, 0.045, 6, 12);
      ropeGeo.rotateX(Math.PI / 2);
      const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc9a063, roughness: 0.8 });
      for (const bx of [-2.85, 3.85]) {
        for (const bz of [3.5, 7.2]) {
          const post = new THREE.Mesh(bollardGeo, bollardMat);
          post.position.set(bx, 0.52, bz);
          post.castShadow = true;
          post.receiveShadow = true;
          dg.add(post);
          const rope = new THREE.Mesh(ropeGeo, ropeMat);
          rope.position.set(bx, 0.76, bz);
          dg.add(rope);
        }
      }
      grp.add(dg);
      continue;
    }

    grp.add(buildDockEntrance(dk, rotY, collider, solidMat, snowMeshes));
  }

  return grp;
}

export function buildFullLakeBuildings(...args) {
  const steps = buildFullLakeBuildingSteps(...args);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

// 同步入口一次执行完；异步启动可在各组建筑之间绘制进度并处理输入。
export function* buildFullLakeBuildingSteps(scene, solidMat, collider, snowMeshes, replacedIds = null, addSurveyFallback) {
  const has = (...keys) => !!(replacedIds && keys.some((k) => replacedIds.has(k)));
  const glowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: new THREE.Color(0xff9933),
    emissiveIntensity: 0.3,
  });

  // 1. 西北角「大明湖欢乐游乐园」（摩天轮2.0 + 旋转木马2.0 + 高空过山车 + 彩虹滑滑梯城堡 + 海盗船 + 秋千蹦床 + 叮铛车站）+ 海底世界
  const playground = buildNorthwestPlayground(scene, solidMat, glowMat, collider, snowMeshes);
  const ferris = playground.ferris;
  if (!has('ocean_world', '海底世界')) {
    const build = (snow) => buildOceanWorld(solidMat, glowMat, collider, snow);
    if (addSurveyFallback) addSurveyFallback(scene, 'ocean_world', build, [solidMat, glowMat]);
    else scene.add(build(snowMeshes));
  }

  yield 0.25;
  // 2. 北岸网红「湖畔雨荷」+ 明湖宝鼎
  let yuhe = { group: new THREE.Group(), glowMat: new THREE.MeshStandardMaterial() };
  if (!has('yuhe', '湖畔雨荷')) {
    const buildYuhe = (snow) => {
      yuhe = buildHupanYuhe(solidMat, collider, snow);
      return yuhe.group;
    };
    if (addSurveyFallback) addSurveyFallback(scene, 'yuhe', buildYuhe, [solidMat]);
    else scene.add(buildYuhe(snowMeshes));
  }
  if (!has('minghu_ding', '明湖宝鼎')) {
    const build = (snow) => buildMinghuDing(solidMat, glowMat, collider, snow);
    if (addSurveyFallback) addSurveyFallback(scene, 'minghu_ding', build, [solidMat, glowMat]);
    else scene.add(build(snowMeshes));
  }

  // 3. 全园名楼与文化古建（按真实 OSM 坐标、1:1 逼近轮廓比例与朝向，零重叠校准）
  const HALL_ALIASES = {
    明湖居: 'minghuju',
    枕湖楼: 'zhenhulou',
    明湖楼: 'minghulou',
    平远楼: 'pingyuanlou',
  };
  const halls = [
    ['明湖居',   154,  156, Math.PI - 0.11, true,  18, 16],
    ['枕湖楼',  -105,  228, Math.PI + 0.12, true,  22, 17],
    ['明湖楼',  -116, -361, 0,              true,  24, 14],
    ['平远楼',   498, -327, 0,              true,  25, 15],
    ['雨荷厅',   350, -301, 0,            false,  8,  5],
    ['博艺堂',   540, -109, 0,            true,  11,  8],
    ['贺胜斋',   542,  -30, Math.PI,      true,  11,  7],
    ['烟雨堂',   566,  107, Math.PI,      false, 13, 12],
    ['晏公庙',  -572,  197, Math.PI,      false, 10,  5],
    ['柳茗居',   310,   24, Math.PI,      true,  13, 11],
    ['朗园',     458,   94, -Math.PI / 2, false,  9, 11],
    ['司家院',    97,  197, Math.PI,      false,  7,  7],
    ['二郎庙',   327,   76, 0,            false,  5,  5],
    ['江西会馆',  73,  285, Math.PI,      false, 10,  8],
    ['思敏楼',    90,  217, Math.PI,      true,  10,  5],
    ['玉斌府',   533,  110, Math.PI,      false,  9,  8],
  ];
  for (const [name, x, z, rotY, two, rx, rz] of halls) {
    const alias = HALL_ALIASES[name];
    if (has(name, ...(alias ? [alias] : []))) continue;
    const build = (snow) => buildClassicHall(name, x, z, rotY, two, solidMat, glowMat, collider, snow, rx, rz);
    if (addSurveyFallback && alias) addSurveyFallback(scene, alias, build, [solidMat, glowMat]);
    else scene.add(build(snowMeshes));
  }

  yield 0.6;
  // 4. 湖心 & 环湖 14 座名亭（按真实形制差异化构建）
  const PAVILION_ALIASES = {
    天心水面亭: ['tianxin_pavilion'],
    湖心亭: ['huanbo_pavilion', '环波亭', 'huxinting'],
  };
  const pavilions = [
    ['天心水面亭',  117,  -15, 'hex_curve'],
    ['湖心亭',     -242,  -70, 'grand_square'],
    ['浩然亭',     -324,  152, 'haoran_rockery'],
    ['九曲亭',     -522,   52, 'hex_curve'],
    ['百花亭',      399,  144, 'square'],
    ['月下亭',      130, -351, 'hex_curve'],
    ['水香亭',      311,  -38, 'juanpeng_xie'],
    ['一竿亭',      516, -203, 'bamboo_pav'],
    ['玉涵亭',     -619,  142, 'square'],
    ['悠然亭',      364,  147, 'xieshan_pav'],
    ['苍碧亭',     -344,  232, 'cangbi_square'],
    ['灰山亭',      428,  137, 'stone_hex_double'],
    ['闹春亭',     -637,  171, 'square'],
    ['问山亭',      -59,  344, 'water_xie'],
  ];
  for (const [name, x, z, style] of pavilions) {
    const aliases = PAVILION_ALIASES[name] || [];
    if (has(name, ...aliases)) continue;
    const primaryId = aliases[0];
    const build = (snow) => buildScenicPavilion(name, x, z, style, solidMat, glowMat, collider, snow);
    if (addSurveyFallback && primaryId) addSurveyFallback(scene, primaryId, build, [solidMat, glowMat]);
    else scene.add(build(snowMeshes));
  }

  yield 0.85;
  // 5. OSM 真实景名与湖心岛标识碑 + 半壁廊与花笑廊 + 五大湖心古岛精装 + 码头入口
  scene.add(buildOsmScenicSteles(solidMat, collider, snowMeshes));
  scene.add(buildOsmSpecialSites(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildLakeIslandLandscapes(solidMat, glowMat, collider, snowMeshes));
  scene.add(buildFeaturedDocks(solidMat, glowMat, collider, snowMeshes));

  return {
    ferris,
    playground,
    update(t, nightFactor, dt = 0.016, remoteCoasterSynced = false, focusPos = null) {
      playground.update(dt, t, nightFactor, remoteCoasterSynced, focusPos);
      glowMat.emissiveIntensity = 0.25 + nightFactor * 1.6;
      yuhe.glowMat.emissiveIntensity = 0.14 + nightFactor * 0.88;
    },
  };
}
