// 历下亭岛（古亭岛）精细实景重构模块
// 严格对照济南大明湖历下亭岛实景测绘与航拍/平视照片：
// 1. 中心「历下亭」：低矮八角青石单级台基（无外栏杆）+ 内外双圈 16 根朱红圆柱（鼓形柱础）+ 内圈青绿雕花坐栏
//    + 苏式彩画额枋与飞椽 + 八角重檐攒尖起翘青瓦屋面（筒瓦垄 + 白灰垂脊 + 五脊兽 + 攒尖宝顶）+ 上层八角青绿鎏金花罩
//    + 乾隆御书「历下亭」南匾、「历亭千秋」北匾、龚易图抱柱名联 + 亭内石桌石鼓凳
// 2. 北侧「名士轩」+ 西耳房：三级青石台基与踏跺、五开间硬山出厦青瓦白灰脊、六朱红檐柱、青绿低栏、暗胡桃木花雕格扇门窗、
//    青砖粉墙、黑底金字「名士轩」匾与郭沫若楹联、轩内西壁李邕杜甫石刻与东壁何绍基诗碑
// 3. 南侧「海右古亭」歇山大门 + 东西游廊 + 门东「历下亭」卧碑 + 东廊「重修历下亭记」嵌墙石碑 + 门前南伸半圆形亲水石台
// 4. 西南「乾隆御碑亭」（四方攒尖青瓦顶 + 玻璃罩 1748 御制诗碑）与西南角「藕香品茗厅」
// 5. 西侧临湖「蔚蓝轩」（三开间四面出厦歇山顶 + 西向红博风抱厦 + 青砖槛墙大玻窗 + 欧阳中石题匾联）
// 6. 东侧临湖「临湖阁 / 杜公诗廊」与东南百年「寿星柳」雕花青石栏杆护围
// 7. 全岛浅灰石板铺装 + 庭院中轴淡粉红石带 + 西北开敞斜格彩砖码头广场 + 矩形青石树池与木格栅树篦子
import * as THREE from 'three';
import { Vox, hash } from './voxel/vox.js';
import { sampleTerrain } from './map_data.js';
import { createLazySnowMesh, createSignboard } from './collider.js';

const PAL = {
  // 地面铺装（实景浅灰大块花岗岩 + 西北码头/庭院轴线淡粉红彩石带）
  PAVE_L: 0xd8d3c8,
  PAVE_M: 0xcfc9bd,
  PAVE_D: 0xbcb6a9,
  PAVE_PINK: 0xc2877e,
  PAVE_PINK_D: 0xb0756c,
  SOIL: 0x5c5346,
  SHRUB: 0x3b6e3c,

  // 屋顶青瓦、白灰脊、脊兽与宝顶
  TILE_LIGHT: 0x566069,
  TILE_DARK: 0x414a52,
  TILE_EAVE_EDGE: 0x3b4248,
  TILE_SOFFIT: 0x6b3224,
  RIDGE_WHITE: 0xebe6db,
  RIDGE_BEAST: 0x697078,
  FINIAL_STONE: 0x7b8288,
  FINIAL_GOLD: 0xdca944,

  // 朱红木构、苏式彩画、雕花格扇与粉墙青砖
  RED: 0xb63228,
  RED_D: 0x8a231c,
  SUZHOU_BLUE: 0x265d78,
  SUZHOU_GREEN: 0x2b7556,
  RAIL_GREEN: 0x2a7052,
  GOLD: 0xe4b44a,
  WALL_WHITE: 0xf2ede2,
  BRICK_GREY: 0x868887,
  BRICK_DARK: 0x6b6e6d,
  WOOD_DARK: 0x6e2b20,
  WOOD_LATTICE: 0x8f2d22,
  WOOD_WARM: 0x99613c,
  GLASS_DARK: 0x2a353c,
  SCREEN_PAPER: 0x343f46,

  // 青石台基、柱础、石桌石鼓凳、石碑与护栏
  STONE_LIGHT: 0xcfcac0,
  STONE_MID: 0xb4afa4,
  STONE_DARK: 0x586068,
  STELE_BODY: 0x4b525a,
  STELE_BASE: 0x8f8c84,

  // 夜景暖光与宫灯
  LANTERN_RED: 0xff5a36,
  GLOW_WARM: 0xffd27a,
  GLOW_GOLD: 0xffb845,
};

const _tmpCol = new THREE.Color();

// 统一顶点色精准建筑网格构造器（直接复用全局 solidMat / glowMat / SNOW_MAT，自动进入 StaticBatcher 合批！）
class ArchMeshKit {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.idx = [];
    this.n = 0;
  }

  _rgb(hex, shade = 1.0) {
    _tmpCol.set(hex);
    const s = Math.max(0.38, Math.min(1.16, shade));
    return [_tmpCol.r * s, _tmpCol.g * s, _tmpCol.b * s];
  }

  pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, hex, shade = 1.0, expectN = null) {
    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    let nx = aby * acz - abz * acy;
    let ny = abz * acx - abx * acz;
    let nz = abx * acy - aby * acx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-7) return;
    nx /= len; ny /= len; nz /= len;
    let flip = false;
    if (expectN && (nx * expectN[0] + ny * expectN[1] + nz * expectN[2]) < 0) {
      nx = -nx; ny = -ny; nz = -nz;
      flip = true;
    }
    const [r, g, b] = this._rgb(hex, shade);
    const base = this.n;
    if (!flip) {
      this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    } else {
      this.pos.push(ax, ay, az, cx, cy, cz, bx, by, bz);
    }
    for (let i = 0; i < 3; i++) {
      this.nor.push(nx, ny, nz);
      this.col.push(r, g, b);
    }
    this.idx.push(base, base + 1, base + 2);
    this.n += 3;
  }

  pushQuad(p0, p1, p2, p3, hex, shade = 1.0, expectN = null) {
    const abx = p1[0] - p0[0], aby = p1[1] - p0[1], abz = p1[2] - p0[2];
    const acx = p2[0] - p0[0], acy = p2[1] - p0[1], acz = p2[2] - p0[2];
    let nx = aby * acz - abz * acy;
    let ny = abz * acx - abx * acz;
    let nz = abx * acy - aby * acx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-7) return;
    nx /= len; ny /= len; nz /= len;
    let flip = false;
    if (expectN && (nx * expectN[0] + ny * expectN[1] + nz * expectN[2]) < 0) {
      nx = -nx; ny = -ny; nz = -nz;
      flip = true;
    }
    const [r, g, b] = this._rgb(hex, shade);
    const base = this.n;
    this.pos.push(
      p0[0], p0[1], p0[2],
      p1[0], p1[1], p1[2],
      p2[0], p2[1], p2[2],
      p3[0], p3[1], p3[2],
    );
    for (let i = 0; i < 4; i++) {
      this.nor.push(nx, ny, nz);
      this.col.push(r, g, b);
    }
    if (!flip) {
      this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    } else {
      this.idx.push(base, base + 3, base + 2, base, base + 2, base + 1);
    }
    this.n += 4;
  }

  // 中心在 (cx, y0 + h/2, cz)、底面在 y0 的精准长方体（可绕 Y 轴旋转）
  addBox(cx, y0, cz, w, h, d, hex, rotY = 0, shadeBase = 1.0) {
    const hw = w * 0.5, hd = d * 0.5, y1 = y0 + h;
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const pt = (lx, ly, lz) => [cx + lx * c + lz * s, ly, cz - lx * s + lz * c];
    const b0 = pt(-hw, y0, -hd), b1 = pt(hw, y0, -hd), b2 = pt(hw, y0, hd), b3 = pt(-hw, y0, hd);
    const t0 = pt(-hw, y1, -hd), t1 = pt(hw, y1, -hd), t2 = pt(hw, y1, hd), t3 = pt(-hw, y1, hd);
    // 6 个面各自带柔和方向性明暗
    this.pushQuad(t0, t3, t2, t1, hex, shadeBase * 1.03, [0, 1, 0]);
    this.pushQuad(b0, b1, b2, b3, hex, shadeBase * 0.72, [0, -1, 0]);
    this.pushQuad(b3, b2, t2, t3, hex, shadeBase * 0.94, [s, 0, c]);
    this.pushQuad(b1, b0, t0, t1, hex, shadeBase * 0.86, [-s, 0, -c]);
    this.pushQuad(b2, b1, t1, t2, hex, shadeBase * 0.97, [c, 0, -s]);
    this.pushQuad(b0, b3, t3, t0, hex, shadeBase * 0.88, [-c, 0, s]);
  }

  // 沿水平线段 (x0,z0)->(x1,z1) 放置精准矩形条/墙/横枋
  addSpanBox(x0, z0, x1, z1, y0, h, thickness, hex, shadeBase = 1.0) {
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return;
    const rotY = -Math.atan2(dz, dx);
    this.addBox((x0 + x1) * 0.5, y0, (z0 + z1) * 0.5, len, h, thickness, hex, rotY, shadeBase);
  }

  // 底面在 y0、高 h 的光滑圆柱/多棱台（红柱、石柱础、石鼓凳、八角台基、宝顶）
  addCylinder(cx, y0, cz, rTop, rBot, h, segs, hex, rotOffset = 0, shadeBase = 1.0, capTop = true, capBot = true) {
    const y1 = y0 + h;
    for (let i = 0; i < segs; i++) {
      const a0 = rotOffset + (i / segs) * Math.PI * 2;
      const a1 = rotOffset + ((i + 1) / segs) * Math.PI * 2;
      const ca0 = Math.cos(a0), sa0 = Math.sin(a0);
      const ca1 = Math.cos(a1), sa1 = Math.sin(a1);
      const p0 = [cx + ca0 * rBot, y0, cz + sa0 * rBot];
      const p1 = [cx + ca1 * rBot, y0, cz + sa1 * rBot];
      const p2 = [cx + ca1 * rTop, y1, cz + sa1 * rTop];
      const p3 = [cx + ca0 * rTop, y1, cz + sa0 * rTop];
      const midA = (a0 + a1) * 0.5;
      const outN = [Math.cos(midA), 0, Math.sin(midA)];
      const dirShade = shadeBase * (0.87 + 0.13 * Math.cos(midA - 0.6));
      this.pushQuad(p0, p3, p2, p1, hex, dirShade, outN);
      if (capTop && rTop > 1e-4) {
        this.pushTri(cx, y1, cz, p3[0], p3[1], p3[2], p2[0], p2[1], p2[2], hex, shadeBase * 1.03, [0, 1, 0]);
      }
      if (capBot && rBot > 1e-4) {
        this.pushTri(cx, y0, cz, p1[0], p1[1], p1[2], p0[0], p0[1], p0[2], hex, shadeBase * 0.72, [0, -1, 0]);
      }
    }
  }

  // 带石柱础的朱红圆柱
  addPillar(x, yBase, z, height, r = 0.22, hasPlinthDrum = true) {
    const drumH = hasPlinthDrum ? 0.26 : 0;
    if (hasPlinthDrum) {
      // 下方方垫 + 鼓形汉白玉/青石柱础
      this.addBox(x, yBase, z, r * 2.75, 0.09, r * 2.75, PAL.STONE_MID);
      this.addCylinder(x, yBase + 0.08, z, r * 1.08, r * 1.38, drumH - 0.08, 10, PAL.STONE_LIGHT);
    }
    this.addCylinder(x, yBase + drumH, z, r * 0.94, r, height - drumH, 10, PAL.RED);
    // 柱头金箍与暗红承托斗垫
    this.addCylinder(x, yBase + height - 0.14, z, r * 1.04, r * 1.04, 0.09, 10, PAL.GOLD);
  }

  // 苏式彩画额枋（朱红底枋 + 青绿/靛蓝苏式彩绘包袱心 + 鎏金边线 + 檐下斗拱块）
  addSuzhouBeam(x0, z0, x1, z1, yBottom, height = 0.62, thickness = 0.34, withBrackets = true) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.2) return;
    // 下枋朱红
    this.addSpanBox(x0, z0, x1, z1, yBottom, height * 0.28, thickness * 0.92, PAL.RED_D);
    // 鎏金下线
    this.addSpanBox(x0, z0, x1, z1, yBottom + height * 0.28, height * 0.09, thickness * 1.04, PAL.GOLD);
    // 中段青蓝/翠绿苏式彩画（分段间隔，模拟苏式包袱彩画层次）
    const segs = Math.max(3, Math.round(len / 0.85));
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs;
      const sx0 = x0 + (x1 - x0) * t0, sz0 = z0 + (z1 - z0) * t0;
      const sx1 = x0 + (x1 - x0) * t1, sz1 = z0 + (z1 - z0) * t1;
      const col = (i === Math.floor(segs / 2))
        ? PAL.GOLD
        : ((i & 1) === 0 ? PAL.SUZHOU_GREEN : PAL.SUZHOU_BLUE);
      this.addSpanBox(sx0, sz0, sx1, sz1, yBottom + height * 0.37, height * 0.38, thickness, col);
    }
    // 上枋暗红 + 金线
    this.addSpanBox(x0, z0, x1, z1, yBottom + height * 0.75, height * 0.09, thickness * 1.04, PAL.GOLD);
    this.addSpanBox(x0, z0, x1, z1, yBottom + height * 0.84, height * 0.18, thickness * 1.08, PAL.RED_D);

    // 檐下斗拱（均匀节奏排布）
    if (withBrackets) {
      const count = Math.max(2, Math.floor(len / 1.15));
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const bx = x0 + (x1 - x0) * t;
        const bz = z0 + (z1 - z0) * t;
        const rotY = -Math.atan2(z1 - z0, x1 - x0);
        this.addBox(bx, yBottom + height * 0.92, bz, 0.24, 0.16, thickness * 1.45, PAL.SUZHOU_BLUE, rotY);
        this.addBox(bx, yBottom + height * 1.04, bz, 0.30, 0.13, thickness * 1.78, PAL.RED_D, rotY);
      }
    }
  }

  // 传统低矮雕花坐栏 / 美人靠 / 绿木栏杆
  addWoodRailing(x0, z0, x1, z1, yBase, height = 0.78, color = PAL.RAIL_GREEN, frameColor = PAL.RED_D) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.25) return;
    // 下槛、上扶手
    this.addSpanBox(x0, z0, x1, z1, yBase + 0.08, 0.10, 0.14, frameColor);
    this.addSpanBox(x0, z0, x1, z1, yBase + height - 0.10, 0.10, 0.18, frameColor);
    // 中间冰裂/万字透格栏板
    const panels = Math.max(2, Math.round(len / 0.75));
    for (let i = 0; i <= panels; i++) {
      const t = i / panels;
      const px = x0 + (x1 - x0) * t;
      const pz = z0 + (z1 - z0) * t;
      this.addBox(px, yBase + 0.12, pz, 0.09, height - 0.22, 0.10, frameColor);
      if (i < panels) {
        const tm = (i + 0.5) / panels;
        const mx = x0 + (x1 - x0) * tm;
        const mz = z0 + (z1 - z0) * tm;
        const dx = (x1 - x0) / panels;
        const dz = (z1 - z0) / panels;
        this.addSpanBox(mx - dx * 0.42, mz - dz * 0.42, mx + dx * 0.42, mz + dz * 0.42, yBase + height * 0.42, 0.09, 0.08, color);
        this.addBox(mx, yBase + 0.18, mz, 0.08, height - 0.34, 0.08, color);
      }
    }
  }

  // 宫灯（灯体进入 glowKit，顶盖、底托、吊杆进入 solidKit）
  addPalaceLantern(glowKit, x, y, z, scale = 1.0) {
    const r = 0.20 * scale, h = 0.36 * scale;
    // 吊绳与顶底漆木托
    this.addCylinder(x, y + h, z, 0.025 * scale, 0.025 * scale, 0.24 * scale, 6, PAL.WOOD_DARK);
    this.addCylinder(x, y + h - 0.03 * scale, z, r * 0.78, r * 1.15, 0.08 * scale, 6, PAL.WOOD_DARK);
    this.addCylinder(x, y - 0.04 * scale, z, r * 1.05, r * 0.72, 0.07 * scale, 6, PAL.WOOD_DARK);
    // 穗子
    this.addCylinder(x, y - 0.22 * scale, z, 0.03 * scale, 0.055 * scale, 0.18 * scale, 6, PAL.RED);
    // 暖红灯笼身
    glowKit.addCylinder(x, y + 0.02 * scale, z, r * 0.96, r * 0.96, h - 0.05 * scale, 6, PAL.LANTERN_RED, 0, 1.05);
  }

  // 雕花格扇门窗壁面（下部青砖槛墙或暗红裙板 + 上部朱栗木格扇棂条 + 暗青窗芯 + 夜景微暖内透光）
  addLatticeWall(windowKit, x0, z0, x1, z1, yBase, height, opts = {}) {
    const {
      waistH = 1.05,
      waistColor = PAL.BRICK_GREY,
      frameColor = PAL.WOOD_LATTICE,
      paneColor = PAL.SCREEN_PAPER,
      bays = 3,
      hasWarmGlow = true,
    } = opts;
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.3) return;
    const rotY = -Math.atan2(z1 - z0, x1 - x0);
    // 下部青砖槛墙 / 实木裙板
    if (waistH > 0.05) {
      this.addSpanBox(x0, z0, x1, z1, yBase, waistH, 0.28, waistColor);
      // 槛墙顶青石压条 / 木窗台
      this.addSpanBox(x0, z0, x1, z1, yBase + waistH, 0.09, 0.34, PAL.STONE_LIGHT);
    }
    const winY0 = yBase + waistH + (waistH > 0.05 ? 0.09 : 0);
    const winH = Math.max(0.4, height - (winY0 - yBase));
    // 窗框顶底横梁与内衬暗青窗芯（白昼呈沉稳中式暗窗玻璃，入夜由 windowGlowMat 透出暖灯）
    this.addSpanBox(x0, z0, x1, z1, winY0, 0.11, 0.26, frameColor);
    this.addSpanBox(x0, z0, x1, z1, winY0 + winH - 0.13, 0.13, 0.26, frameColor);
    if (hasWarmGlow && windowKit) {
      windowKit.addSpanBox(x0, z0, x1, z1, winY0 + 0.08, winH - 0.18, 0.10, paneColor, 0.92);
    } else {
      this.addSpanBox(x0, z0, x1, z1, winY0 + 0.08, winH - 0.18, 0.10, paneColor, 0.96);
    }

    // 纵向木格扇竖梃 + 细棂条（按墙体朝向 rotY 旋转，法向厚度 > 窗芯厚度 0.10m，确保南北向墙体清晰包覆）
    const cols = Math.max(2, bays * 2);
    for (let i = 0; i <= cols; i++) {
      const t = i / cols;
      const px = x0 + (x1 - x0) * t;
      const pz = z0 + (z1 - z0) * t;
      const thick = (i % 2 === 0) ? 0.15 : 0.085;
      this.addBox(px, winY0, pz, thick, winH, 0.22, frameColor, rotY);
      if (i < cols) {
        const tm = (i + 0.5) / cols;
        const mx = x0 + (x1 - x0) * tm;
        const mz = z0 + (z1 - z0) * tm;
        this.addBox(mx, winY0, mz, 0.055, winH, 0.18, frameColor, rotY);
      }
    }
    // 四道横向格扇棂条（清晰展现传统中式花雕扇扉格栅层次）
    this.addSpanBox(x0, z0, x1, z1, winY0 + winH * 0.20, 0.06, 0.19, frameColor);
    this.addSpanBox(x0, z0, x1, z1, winY0 + winH * 0.44, 0.06, 0.19, frameColor);
    this.addSpanBox(x0, z0, x1, z1, winY0 + winH * 0.68, 0.06, 0.19, frameColor);
    this.addSpanBox(x0, z0, x1, z1, winY0 + winH * 0.86, 0.06, 0.19, frameColor);
  }

  // 精准正八角举折飞檐青瓦屋面（带筒瓦垄明暗、白灰垂脊、每脊 5 只脊兽 + 垂兽、暗红飞椽檐底 + 冬季积雪收集）
  addOctagonalCurvedRoof(snowRecords, cx, cz, yBase, yTop, rOuter, rInner, cornerLift = 0.58, withBeasts = true) {
    const sides = 8;
    const radialSteps = 6;
    const angSteps = 12;
    const baseAngle = Math.PI / 8; // 使 8 条平边正对南北东西与四隅

    const evalPoint = (sideIdx, u, t) => {
      const a0 = baseAngle + sideIdx * (Math.PI / 4);
      const a1 = baseAngle + (sideIdx + 1) * (Math.PI / 4);
      const r = rOuter + (rInner - rOuter) * t;
      const x0 = Math.cos(a0) * r, z0 = Math.sin(a0) * r;
      const x1 = Math.cos(a1) * r, z1 = Math.sin(a1) * r;
      const x = cx + x0 + (x1 - x0) * u;
      const z = cz + z0 + (z1 - z0) * u;
      // 中式屋面举折弧线 + 八角翼角起翘
      const edgeFactor = Math.abs(u - 0.5) * 2; // 中间 0，两脊角 1
      const lift = cornerLift * Math.pow(1 - t, 2.15) * Math.pow(edgeFactor, 1.9);
      const y = yBase + (yTop - yBase) * Math.pow(t, 1.38) + lift;
      return [x, y, z];
    };

    for (let s = 0; s < sides; s++) {
      const midA = baseAngle + (s + 0.5) * (Math.PI / 4);
      const upN = [Math.cos(midA) * 0.45, 0.9, Math.sin(midA) * 0.45];
      const downN = [-Math.cos(midA) * 0.3, -0.95, -Math.sin(midA) * 0.3];
      const sunFactor = 0.92 + 0.10 * Math.cos(midA - 0.8);

      for (let ri = 0; ri < radialSteps; ri++) {
        const t0 = ri / radialSteps;
        const t1 = (ri + 1) / radialSteps;
        for (let ai = 0; ai < angSteps; ai++) {
          const u0 = ai / angSteps;
          const u1 = (ai + 1) / angSteps;
          const p00 = evalPoint(s, u0, t0);
          const p10 = evalPoint(s, u1, t0);
          const p11 = evalPoint(s, u1, t1);
          const p01 = evalPoint(s, u0, t1);
          // 相邻筒瓦在瓦沟相接；内圈逐渐收薄，给攒尖脊线留出净空。
          const midU = (u0 + u1) * 0.5;
          const crown0 = evalPoint(s, midU, t0);
          const crown1 = evalPoint(s, midU, t1);
          crown0[1] += 0.074 * (1 - 0.55 * t0);
          crown1[1] += 0.074 * (1 - 0.55 * t1);
          const tileShade = sunFactor * (0.92 + 0.09 * t1 + 0.10 * hash(s, ai, ri));
          this.pushQuad(p00, crown0, crown1, p01, PAL.TILE_LIGHT, tileShade, upN);
          this.pushQuad(crown0, p10, p11, crown1, PAL.TILE_DARK, tileShade, upN);

          // 檐口下缘厚边与暗红木飞椽底面（仰视零穿帮）
          if (ri === 0) {
            const drop = 0.20;
            const b00 = [p00[0], p00[1] - drop, p00[2]];
            const b10 = [p10[0], p10[1] - drop, p10[2]];
            this.pushQuad(b00, b10, p10, p00, PAL.TILE_EAVE_EDGE, 0.95, [Math.cos(midA), -0.1, Math.sin(midA)]);
          }
          if (ri <= 2) {
            const drop = 0.18;
            const b00 = [p00[0], p00[1] - drop, p00[2]];
            const b10 = [p10[0], p10[1] - drop, p10[2]];
            const b11 = [p11[0], p11[1] - drop, p11[2]];
            const b01 = [p01[0], p01[1] - drop, p01[2]];
            this.pushQuad(b00, b01, b11, b10, PAL.TILE_SOFFIT, 0.85, downN);
          }

          // 记录冬季屋面积雪薄片
          if (snowRecords) {
            const off = 0.09;
            snowRecords.push([
              [p00[0], p00[1] + off, p00[2]],
              [p10[0], p10[1] + off, p10[2]],
              [p11[0], p11[1] + off, p11[2]],
              [p01[0], p01[1] + off, p01[2]],
              upN,
            ]);
          }
        }
      }

      // 8 条清晰白灰垂脊（济南古建最具辨识度的白灰脊线！）
      const ridgeA = baseAngle + s * (Math.PI / 4);
      for (let ri = 0; ri < radialSteps; ri++) {
        const t0 = ri / radialSteps, t1 = (ri + 1) / radialSteps;
        const a = evalPoint(s, 0, t0);
        const b = evalPoint(s, 0, t1);
        const mx = (a[0] + b[0]) * 0.5, my = (a[1] + b[1]) * 0.5, mz = (a[2] + b[2]) * 0.5;
        const segLen = Math.hypot(b[0] - a[0], b[2] - a[2]) + 0.12;
        this.addBox(mx, my - 0.03, mz, segLen, 0.24, 0.22, PAL.RIDGE_WHITE, -ridgeA, 1.03);
      }

      // 每条垂脊前段 5 只递减脊兽 + 飞檐端头垂兽
      if (withBeasts) {
        const beastTs = [0.04, 0.11, 0.17, 0.23, 0.29, 0.35];
        for (let bi = 0; bi < beastTs.length; bi++) {
          const bp = evalPoint(s, 0, beastTs[bi]);
          const isLead = bi === 0;
          const bh = isLead ? 0.38 : 0.26 - bi * 0.018;
          const bw = isLead ? 0.24 : 0.16;
          this.addBox(bp[0], bp[1] + 0.16, bp[2], bw, bh, bw, PAL.RIDGE_BEAST, -ridgeA, 1.0);
        }
      }
    }
  }

  // 精准中式矩形举折屋面：支持 歇山顶(xieshan) / 硬山出厦(yingshan) / 四方攒尖(pyramid)
  // ridgeAxis: 'x'（东西向正脊，南北坡）或 'z'（南北向正脊，东西坡）
  addRectCurvedRoof(snowRecords, cx, cz, yBase, halfX, halfZ, ridgeH, opts = {}) {
    const {
      style = 'xieshan',
      ridgeAxis = 'x',
      cornerLift = 0.42,
      withBeasts = true,
      redBargeboard = false,
      ridgeRatio = 0.56, // 歇山正脊占总长比例
    } = opts;

    const stepsU = 6;
    const stepsT = 5;

    if (style === 'pyramid') {
      // 四方攒尖顶（如乾隆御碑亭）
      const corners = [
        [cx - halfX, cz + halfZ],
        [cx + halfX, cz + halfZ],
        [cx + halfX, cz - halfZ],
        [cx - halfX, cz - halfZ],
      ];
      const evalPy = (si, u, t) => {
        const c0 = corners[si], c1 = corners[(si + 1) % 4];
        const ex = c0[0] + (c1[0] - c0[0]) * u;
        const ez = c0[1] + (c1[1] - c0[1]) * u;
        const x = ex + (cx - ex) * t;
        const z = ez + (cz - ez) * t;
        const ef = Math.abs(u - 0.5) * 2;
        const lift = cornerLift * Math.pow(1 - t, 2.1) * Math.pow(ef, 1.9);
        const y = yBase + ridgeH * Math.pow(t, 1.36) + lift;
        return [x, y, z];
      };
      const faceNormals = [[0, 0.85, 0.52], [0.52, 0.85, 0], [0, 0.85, -0.52], [-0.52, 0.85, 0]];
      for (let si = 0; si < 4; si++) {
        const upN = faceNormals[si];
        const downN = [-upN[0] * 0.3, -0.95, -upN[2] * 0.3];
        for (let ri = 0; ri < stepsT; ri++) {
          const t0 = ri / stepsT, t1 = (ri + 1) / stepsT;
          for (let ui = 0; ui < stepsU; ui++) {
            const u0 = ui / stepsU, u1 = (ui + 1) / stepsU;
            const p00 = evalPy(si, u0, t0), p10 = evalPy(si, u1, t0);
            const p11 = evalPy(si, u1, t1), p01 = evalPy(si, u0, t1);
            this.pushQuad(p00, p10, p11, p01, (ui & 1) ? PAL.TILE_DARK : PAL.TILE_LIGHT, 0.94 + 0.08 * t1, upN);
            if (ri === 0) {
              this.pushQuad([p00[0], p00[1] - 0.16, p00[2]], [p10[0], p10[1] - 0.16, p10[2]], p10, p00, PAL.TILE_EAVE_EDGE, 0.92, [upN[0], -0.1, upN[2]]);
            }
            if (ri <= 1) {
              this.pushQuad([p00[0], p00[1] - 0.16, p00[2]], [p01[0], p01[1] - 0.16, p01[2]], [p11[0], p11[1] - 0.16, p11[2]], [p10[0], p10[1] - 0.16, p10[2]], PAL.TILE_SOFFIT, 0.84, downN);
            }
            if (snowRecords) {
              const o = 0.08;
              snowRecords.push([[p00[0], p00[1] + o, p00[2]], [p10[0], p10[1] + o, p10[2]], [p11[0], p11[1] + o, p11[2]], [p01[0], p01[1] + o, p01[2]], upN]);
            }
          }
        }
        // 四条白灰垂脊 + 脊兽
        const c0 = corners[si];
        const rAng = Math.atan2(cz - c0[1], cx - c0[0]);
        for (let ri = 0; ri < stepsT; ri++) {
          const a = evalPy(si, 0, ri / stepsT);
          const b = evalPy(si, 0, (ri + 1) / stepsT);
          this.addBox((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5 - 0.02, (a[2] + b[2]) * 0.5, Math.hypot(b[0] - a[0], b[2] - a[2]) + 0.12, 0.22, 0.20, PAL.RIDGE_WHITE, -rAng, 1.03);
        }
        if (withBeasts) {
          for (let bi = 0; bi < 4; bi++) {
            const bp = evalPy(si, 0, 0.06 + bi * 0.085);
            this.addBox(bp[0], bp[1] + 0.14, bp[2], bi === 0 ? 0.20 : 0.14, bi === 0 ? 0.30 : 0.20, bi === 0 ? 0.20 : 0.14, PAL.RIDGE_BEAST, -rAng);
          }
        }
      }
      // 攒尖青石宝顶
      this.addCylinder(cx, yBase + ridgeH - 0.05, cz, 0.26, 0.42, 0.28, 8, PAL.RIDGE_WHITE);
      this.addCylinder(cx, yBase + ridgeH + 0.20, cz, 0.16, 0.28, 0.32, 8, PAL.FINIAL_STONE);
      this.addCylinder(cx, yBase + ridgeH + 0.50, cz, 0.04, 0.18, 0.32, 8, PAL.FINIAL_STONE);
      return;
    }

    // 统一在局部坐标系构造（沿局部 X 轴为正脊方向，局部 Z 轴为坡面进深），再按 ridgeAxis 旋转映射
    const swap = ridgeAxis === 'z';
    const L = swap ? halfZ : halfX; // 正脊方向半长
    const W = swap ? halfX : halfZ; // 坡面方向半宽
    const toW = (lx, ly, lz) => swap ? [cx + lz, ly, cz + lx] : [cx + lx, ly, cz + lz];
    const toN = (nx, ny, nz) => swap ? [nz, ny, nx] : [nx, ny, nz];

    const ridgeHalf = style === 'xieshan' ? L * ridgeRatio : L;
    const tileCols = Math.max(6, Math.round(L * 1.4));

    // 前后两大举折青瓦坡面 (sz = ±1)
    for (const sz of [-1, 1]) {
      const upN = toN(0, 0.85, sz * 0.52);
      const downN = toN(0, -0.94, -sz * 0.28);
      for (let ri = 0; ri < stepsT; ri++) {
        const t0 = ri / stepsT, t1 = (ri + 1) / stepsT;
        for (let ci = 0; ci < tileCols; ci++) {
          const u0 = ci / tileCols, u1 = (ci + 1) / tileCols;
          const evalSlope = (u, t) => {
            const spanHalf = L + (ridgeHalf - L) * (style === 'xieshan' ? Math.pow(t, 1.15) : 0);
            const lx = -spanHalf + 2 * spanHalf * u;
            const lz = sz * W * (1 - t);
            const ef = Math.abs(u - 0.5) * 2;
            const lift = cornerLift * Math.pow(1 - t, 2.2) * Math.pow(ef, 2.1);
            const ly = yBase + ridgeH * Math.pow(t, 1.35) + lift;
            return toW(lx, ly, lz);
          };
          const p00 = evalSlope(u0, t0), p10 = evalSlope(u1, t0);
          const p11 = evalSlope(u1, t1), p01 = evalSlope(u0, t1);
          const ribHex = (ci & 1) === 0 ? PAL.TILE_LIGHT : PAL.TILE_DARK;
          this.pushQuad(p00, p10, p11, p01, ribHex, (sz > 0 ? 0.98 : 0.90) + 0.06 * t1, upN);
          if (ri === 0) {
            this.pushQuad([p00[0], p00[1] - 0.16, p00[2]], [p10[0], p10[1] - 0.16, p10[2]], p10, p00, PAL.TILE_EAVE_EDGE, 0.92, toN(0, -0.1, sz));
          }
          if (ri <= 1) {
            this.pushQuad([p00[0], p00[1] - 0.16, p00[2]], [p01[0], p01[1] - 0.16, p01[2]], [p11[0], p11[1] - 0.16, p11[2]], [p10[0], p10[1] - 0.16, p10[2]], PAL.TILE_SOFFIT, 0.84, downN);
          }
          if (snowRecords) {
            const o = 0.08;
            snowRecords.push([[p00[0], p00[1] + o, p00[2]], [p10[0], p10[1] + o, p10[2]], [p11[0], p11[1] + o, p11[2]], [p01[0], p01[1] + o, p01[2]], upN]);
          }
        }
      }
    }

    if (style === 'xieshan') {
      // 歇山顶左右山面下坡（翼角四面出挑）+ 山花三角博风
      const sideCols = Math.max(4, Math.round(W * 1.2));
      for (const sx of [-1, 1]) {
        const upN = toN(sx * 0.62, 0.78, 0);
        const downN = toN(-sx * 0.3, -0.94, 0);
        for (let ri = 0; ri < stepsT; ri++) {
          const t0 = ri / stepsT, t1 = (ri + 1) / stepsT;
          // 歇山下坡仅占下半段 0..0.68，上部收束为竖直山花墙
          const tt0 = t0 * 0.68, tt1 = t1 * 0.68;
          for (let ci = 0; ci < sideCols; ci++) {
            const u0 = ci / sideCols, u1 = (ci + 1) / sideCols;
            const evalSide = (u, t) => {
              const wHalf = W * (1 - t);
              const lz = -wHalf + 2 * wHalf * u;
              const lx = sx * (L + (ridgeHalf - L) * Math.pow(t, 1.15));
              const ef = Math.abs(u - 0.5) * 2;
              const lift = cornerLift * Math.pow(1 - t, 2.2) * Math.pow(ef, 2.1);
              const ly = yBase + ridgeH * Math.pow(t, 1.35) + lift;
              return toW(lx, ly, lz);
            };
            const p00 = evalSide(u0, tt0), p10 = evalSide(u1, tt0);
            const p11 = evalSide(u1, tt1), p01 = evalSide(u0, tt1);
            this.pushQuad(p00, p10, p11, p01, (ci & 1) ? PAL.TILE_DARK : PAL.TILE_LIGHT, 0.94 + 0.06 * tt1, upN);
            if (ri === 0) {
              this.pushQuad([p00[0], p00[1] - 0.16, p00[2]], [p10[0], p10[1] - 0.16, p10[2]], p10, p00, PAL.TILE_EAVE_EDGE, 0.92, toN(sx, -0.1, 0));
            }
            if (ri <= 1) {
              this.pushQuad([p00[0], p00[1] - 0.16, p00[2]], [p01[0], p01[1] - 0.16, p01[2]], [p11[0], p11[1] - 0.16, p11[2]], [p10[0], p10[1] - 0.16, p10[2]], PAL.TILE_SOFFIT, 0.84, downN);
            }
            if (snowRecords) {
              const o = 0.08;
              snowRecords.push([[p00[0], p00[1] + o, p00[2]], [p10[0], p10[1] + o, p10[2]], [p11[0], p11[1] + o, p11[2]], [p01[0], p01[1] + o, p01[2]], upN]);
            }
          }
        }
        // 上部山花三角墙（粉白山花 + 红/白博风板）
        const gx = sx * ridgeHalf;
        const gw = W * (1 - 0.68);
        const gy0 = yBase + ridgeH * Math.pow(0.68, 1.35);
        const gTop = yBase + ridgeH;
        const a = toW(gx, gy0, -gw);
        const b = toW(gx, gy0, gw);
        const c = toW(gx, gTop, 0);
        this.pushTri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], PAL.WALL_WHITE, 0.96, toN(sx, 0, 0));
        // 山花双斜白灰/红博风条
        const vergeCol = redBargeboard ? PAL.RED : PAL.RIDGE_WHITE;
        this.addSpanBox(a[0], a[2], c[0], c[2], (gy0 + gTop) * 0.5 - 0.08, 0.22, 0.20, vergeCol);
        this.addSpanBox(b[0], b[2], c[0], c[2], (gy0 + gTop) * 0.5 - 0.08, 0.22, 0.20, vergeCol);

        // 四角斜向白灰戗脊 + 脊兽
        for (const sz of [-1, 1]) {
          for (let ri = 0; ri < 4; ri++) {
            const t0 = (ri / 4) * 0.68, t1 = ((ri + 1) / 4) * 0.68;
            const pA = toW(sx * (L + (ridgeHalf - L) * Math.pow(t0, 1.15)), yBase + ridgeH * Math.pow(t0, 1.35) + cornerLift * Math.pow(1 - t0, 2.2), sz * W * (1 - t0));
            const pB = toW(sx * (L + (ridgeHalf - L) * Math.pow(t1, 1.15)), yBase + ridgeH * Math.pow(t1, 1.35) + cornerLift * Math.pow(1 - t1, 2.2), sz * W * (1 - t1));
            this.addSpanBox(pA[0], pA[2], pB[0], pB[2], (pA[1] + pB[1]) * 0.5 - 0.03, 0.22, 0.20, PAL.RIDGE_WHITE, 1.02);
          }
          if (withBeasts) {
            for (let bi = 0; bi < 4; bi++) {
              const t = 0.05 + bi * 0.095;
              const bp = toW(sx * (L + (ridgeHalf - L) * Math.pow(t, 1.15)), yBase + ridgeH * Math.pow(t, 1.35) + cornerLift * Math.pow(1 - t, 2.2), sz * W * (1 - t));
              const szB = bi === 0 ? 0.20 : 0.14;
              this.addBox(bp[0], bp[1] + 0.14, bp[2], szB, bi === 0 ? 0.30 : 0.20, szB, PAL.RIDGE_BEAST);
            }
          }
        }
      }
    } else {
      // 硬山顶左右实心举折山墙（多段严密贴合举折屋面并向下延伸 0.25m 封堵，彻底杜绝山墙漏天缝！）+ 白灰/红博风缘
      const vergeCol = redBargeboard ? PAL.RED : PAL.RIDGE_WHITE;
      // 屋底平顶封板，防止任何低仰角透过檐下看到天空
      const botA = toW(-L + 0.25, yBase - 0.06, -W + 0.35);
      const botB = toW(L - 0.25, yBase - 0.06, -W + 0.35);
      const botC = toW(L - 0.25, yBase - 0.06, W - 0.35);
      const botD = toW(-L + 0.25, yBase - 0.06, W - 0.35);
      this.pushQuad(botA, botB, botC, botD, PAL.TILE_SOFFIT, 0.78, [0, -1, 0]);
      for (const sx of [-1, 1]) {
        const gx = sx * L;
        const wallX = sx * Math.max(0.1, L - 0.28);
        const yFloor = yBase - 0.24;
        // 双面贴合举折弧面的实心青砖山墙（分段梯形片，严丝合缝无三角缝隙）
        for (const sz of [-1, 1]) {
          for (let ri = 0; ri < 5; ri++) {
            const t0 = ri / 5, t1 = (ri + 1) / 5;
            const z0 = sz * W * (1 - t0);
            const z1 = sz * W * (1 - t1);
            const y0 = yBase + ridgeH * Math.pow(t0, 1.35) + cornerLift * Math.pow(1 - t0, 2.2) + 0.02;
            const y1 = yBase + ridgeH * Math.pow(t1, 1.35) + cornerLift * Math.pow(1 - t1, 2.2) + 0.02;
            const b0 = toW(wallX, yFloor, z0), b1 = toW(wallX, yFloor, z1);
            const top0 = toW(wallX, y0, z0), top1 = toW(wallX, y1, z1);
            this.pushQuad(b0, b1, top1, top0, PAL.WALL_WHITE, 0.94, toN(sx, 0, 0));
            this.pushQuad(b1, b0, top0, top1, PAL.BRICK_DARK, 0.80, toN(-sx, 0, 0));
          }
          // 山面外缘斜脊白灰/红博风条
          for (let ri = 0; ri < 4; ri++) {
            const t0 = ri / 4, t1 = (ri + 1) / 4;
            const pA = toW(gx, yBase + ridgeH * Math.pow(t0, 1.35) + cornerLift * Math.pow(1 - t0, 2.2), sz * W * (1 - t0));
            const pB = toW(gx, yBase + ridgeH * Math.pow(t1, 1.35) + cornerLift * Math.pow(1 - t1, 2.2), sz * W * (1 - t1));
            this.addSpanBox(pA[0], pA[2], pB[0], pB[2], (pA[1] + pB[1]) * 0.5 - 0.02, 0.24, 0.24, vergeCol, 1.02);
          }
        }
      }
    }

    // 清晰白灰正脊 + 两端正吻鸱吻
    const r0 = toW(-ridgeHalf, yBase + ridgeH - 0.04, 0);
    const r1 = toW(ridgeHalf, yBase + ridgeH - 0.04, 0);
    this.addSpanBox(r0[0], r0[2], r1[0], r1[2], yBase + ridgeH - 0.06, 0.34, 0.28, PAL.RIDGE_WHITE, 1.04);
    this.addSpanBox(r0[0], r0[2], r1[0], r1[2], yBase + ridgeH + 0.26, 0.10, 0.34, PAL.RIDGE_BEAST, 1.0);
    for (const sx of [-1, 1]) {
      const wp = toW(sx * (ridgeHalf - 0.15), yBase + ridgeH + 0.22, 0);
      this.addBox(wp[0], wp[1], wp[2], 0.32, 0.52, 0.26, PAL.RIDGE_BEAST, 0, 1.02);
      this.addBox(wp[0] + (swap ? 0 : sx * 0.10), wp[1] + 0.42, wp[2] + (swap ? sx * 0.10 : 0), 0.24, 0.22, 0.22, PAL.RIDGE_WHITE, 0, 1.04);
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3));
    const IndexArr = this.n <= 65535 ? Uint16Array : Uint32Array;
    g.setIndex(new THREE.BufferAttribute(new IndexArr(this.idx), 1));
    g.computeBoundingSphere();
    return g;
  }
}

// 构造精雕青石莲花头望柱栏杆（用于东南百年「寿星柳」护围）
function addCarvedStoneBalustrade(kit, points, yBase, height = 0.92) {
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    // 莲花头望柱
    kit.addBox(a[0], yBase, a[1], 0.24, 0.14, 0.24, PAL.STONE_MID);
    kit.addBox(a[0], yBase + 0.14, a[1], 0.18, height - 0.14, 0.18, PAL.STONE_LIGHT);
    kit.addCylinder(a[0], yBase + height, a[1], 0.06, 0.11, 0.18, 6, PAL.STONE_LIGHT);
    // 栏板与寻杖
    kit.addSpanBox(a[0], a[1], b[0], b[1], yBase, 0.14, 0.18, PAL.STONE_MID);
    kit.addSpanBox(a[0], a[1], b[0], b[1], yBase + 0.16, height - 0.34, 0.09, PAL.STONE_LIGHT);
    kit.addSpanBox(a[0], a[1], b[0], b[1], yBase + height - 0.14, 0.11, 0.16, PAL.STONE_LIGHT);
  }
}

// 构造精细传统石灯笼
function addStoneGardenLantern(kit, glowKit, x, yBase, z) {
  kit.addCylinder(x, yBase, z, 0.34, 0.42, 0.22, 6, PAL.STONE_MID);
  kit.addCylinder(x, yBase + 0.22, z, 0.16, 0.20, 1.35, 6, PAL.STONE_LIGHT);
  kit.addCylinder(x, yBase + 1.57, z, 0.36, 0.24, 0.16, 6, PAL.STONE_MID);
  // 六角透光灯室
  glowKit.addCylinder(x, yBase + 1.73, z, 0.22, 0.22, 0.44, 6, PAL.GLOW_WARM, 0, 1.0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    kit.addBox(x + Math.cos(a) * 0.25, yBase + 1.73, z + Math.sin(a) * 0.25, 0.05, 0.44, 0.05, PAL.STONE_DARK);
  }
  // 六角攒尖石亭顶
  kit.addCylinder(x, yBase + 2.17, z, 0.06, 0.48, 0.32, 6, PAL.TILE_DARK);
  kit.addCylinder(x, yBase + 2.49, z, 0.02, 0.09, 0.14, 6, PAL.STONE_LIGHT);
}

// 构造玻璃保护罩内的乾隆御碑（龙纹碑座 + 碑身 + 六龙碑额 + 透明玻璃护罩）
function addGlassCasedStele(kit, glassGroup, glassMat, cx, yBase, cz, height = 3.24, rotY = 0) {
  const s = height / 3.24;
  // 须弥座 / 龙纹石碑座
  kit.addBox(cx, yBase, cz, 1.48 * s, 0.24 * s, 0.78 * s, PAL.STONE_MID, rotY);
  kit.addBox(cx, yBase + 0.24 * s, cz, 1.26 * s, 0.36 * s, 0.62 * s, PAL.STELE_BASE, rotY);
  // 青石碑身
  kit.addBox(cx, yBase + 0.60 * s, cz, 1.04 * s, 1.98 * s, 0.32 * s, PAL.STELE_BODY, rotY);
  // 浮雕云龙碑额（弧形顶）
  kit.addBox(cx, yBase + 2.58 * s, cz, 1.16 * s, 0.42 * s, 0.40 * s, PAL.STELE_BASE, rotY);
  kit.addBox(cx, yBase + 3.00 * s, cz, 0.88 * s, 0.24 * s, 0.36 * s, PAL.STELE_BASE, rotY);

  // 纤细古铜色保护罩角框 + 透明玻璃罩（还原实景 2022 复刻碑保护罩）
  const gw = 1.62 * s, gh = 3.36 * s, gd = 0.94 * s;
  const c = Math.cos(rotY), sn = Math.sin(rotY);
  const pt = (lx, lz) => [cx + lx * c + lz * sn, cz - lx * sn + lz * c];
  for (const sx of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) {
    const [px, pz] = pt(sx * gw, sz * gd);
    kit.addBox(px, yBase, pz, 0.055, gh, 0.055, PAL.WOOD_DARK, rotY);
  }
  kit.addBox(cx, yBase + gh - 0.05, cz, gw + 0.06, 0.06, gd + 0.06, PAL.WOOD_DARK, rotY);
  const glassMesh = new THREE.Mesh(new THREE.BoxGeometry(gw - 0.02, gh - 0.08, gd - 0.02), glassMat);
  glassMesh.position.set(cx, yBase + gh * 0.5, cz);
  glassMesh.rotation.y = rotY;
  glassMesh.castShadow = false;
  glassMesh.receiveShadow = false;
  glassGroup.add(glassMesh);
}

function addMainPavilion(kit, glowKit, snowRecords, group, addSolidBox, windowKit = glowKit) {
  const cx = 0.5, cz = 0.5;
  const baseAngle = Math.PI / 8; // 使南(+Z)、北(-Z)、东(+X)、西(-X)为平直开间

  // 1A) 低矮优雅的正八角青石单级台基（高 0.46m，无多余外栏杆，八面通透！）
  kit.addCylinder(cx, 0, cz, 7.65, 7.82, 0.22, 8, PAL.STONE_MID, baseAngle);
  kit.addCylinder(cx, 0.22, cz, 7.32, 7.45, 0.24, 8, PAL.STONE_LIGHT, baseAngle);
  // 亭内深色磨光青石地坪（与外廊浅青石形成精致色阶）
  kit.addCylinder(cx, 0.455, cz, 4.42, 4.48, 0.04, 8, PAL.STONE_DARK, baseAngle);
  // 四向宽敞单级入口青石踏步
  kit.addBox(cx, 0, cz + 7.45, 3.8, 0.24, 0.85, PAL.STONE_LIGHT);
  kit.addBox(cx, 0, cz - 7.45, 3.8, 0.24, 0.85, PAL.STONE_LIGHT);
  kit.addBox(cx + 7.45, 0, cz, 0.85, 0.24, 3.8, PAL.STONE_LIGHT);
  kit.addBox(cx - 7.45, 0, cz, 0.85, 0.24, 3.8, PAL.STONE_LIGHT);
  // 台基碰撞（玩家直接平滑踏上 y = 3.46）
  addSolidBox(cx - 5.4, 0, cz - 5.4, cx + 5.4, 0.46, cz + 5.4);
  addSolidBox(cx - 7.1, 0, cz - 3.0, cx + 7.1, 0.46, cz + 3.0);
  addSolidBox(cx - 3.0, 0, cz - 7.1, cx + 3.0, 0.46, cz + 7.1);

  // 1B) 外圈 8 根朱红檐柱 + 内圈 8 根朱红金柱（实景正八角十六柱规制）
  const rOut = 6.35, rIn = 4.05;
  const outPts = [];
  const inPts = [];
  for (let i = 0; i < 8; i++) {
    const a = baseAngle + i * (Math.PI / 4);
    const ox = cx + Math.cos(a) * rOut, oz = cz + Math.sin(a) * rOut;
    const ix = cx + Math.cos(a) * rIn, iz = cz + Math.sin(a) * rIn;
    outPts.push([ox, oz]);
    inPts.push([ix, iz]);
    kit.addPillar(ox, 0.46, oz, 4.15, 0.24, true);
    kit.addPillar(ix, 0.48, iz, 6.75, 0.23, true);
    // 外圈柱实心碰撞（避开匾额与楹联安装面）
    addSolidBox(ox - 0.24, 0.46, oz - 0.24, ox + 0.24, 4.6, oz + 0.24);
    addSolidBox(ix - 0.22, 0.48, iz - 0.22, ix + 0.22, 7.2, iz + 0.22);
  }

  // 1C) 内圈柱间青绿红框雕花低坐栏（南北入口开间留空通畅，其余 6 面设坐栏，还原实景！）
  // i=1 对应 +Z(南) 开间，i=5 对应 -Z(北) 开间，i=3 对应 -X(西) 开间，i=7 对应 +X(东) 开间
  for (let i = 0; i < 8; i++) {
    const p0 = inPts[i], p1 = inPts[(i + 1) % 8];
    // 外圈檐柱苏式彩画额枋与斗拱
    kit.addSuzhouBeam(outPts[i][0], outPts[i][1], outPts[(i + 1) % 8][0], outPts[(i + 1) % 8][1], 4.18, 0.64, 0.34, true);
    // 檐角悬红宫灯
    const cornerA = baseAngle + i * (Math.PI / 4);
    kit.addPalaceLantern(glowKit, cx + Math.cos(cornerA) * (rOut + 0.85), 3.72, cz + Math.sin(cornerA) * (rOut + 0.85), 0.95);

    // 内圈柱间低坐栏（南北西三向留出宽阔通道，其余五向设雕花坐栏）
    if (i !== 1 && i !== 3 && i !== 5) {
      kit.addWoodRailing(p0[0], p0[1], p1[0], p1[1], 0.48, 0.72, PAL.RAIL_GREEN, PAL.RED_D);
    }
    // 内圈连接下檐的穿插红枋
    kit.addSpanBox(p0[0], p0[1], p1[0], p1[1], 4.55, 0.28, 0.22, PAL.RED_D);
    // 内外柱之间的斜向穿插拉梁
    kit.addSpanBox(outPts[i][0], outPts[i][1], inPts[i][0], inPts[i][1], 4.42, 0.24, 0.20, PAL.RED_D);
  }

  // 1D) 下层正八角举折飞檐青瓦屋面（y = 4.68..7.05）
  kit.addOctagonalCurvedRoof(snowRecords, cx, cz, 4.68, 7.05, 8.35, 4.35, 0.62, true);
  addSolidBox(cx - 5.2, 4.8, cz - 5.2, cx + 5.2, 7.0, cz + 5.2);

  // 1E) 上层正八角明间亭身（青绿底鎏金框雕花窗罩 + 八根朱红角柱 + 第二重苏式彩画额枋，令“重檐”轮廓清朗挺拔！）
  const rUpper = 4.18;
  const upPts = [];
  for (let i = 0; i < 8; i++) {
    const a = baseAngle + i * (Math.PI / 4);
    const ux = cx + Math.cos(a) * rUpper, uz = cz + Math.sin(a) * rUpper;
    upPts.push([ux, uz]);
    kit.addCylinder(ux, 6.85, uz, 0.20, 0.22, 1.75, 8, PAL.RED);
  }
  for (let i = 0; i < 8; i++) {
    const p0 = upPts[i], p1 = upPts[(i + 1) % 8];
    // 上层八角青绿鎏金花罩窗板 + 内透暖光芯（入夜亭身上层通透辉映，白昼青绿典雅！）
    kit.addSpanBox(p0[0], p0[1], p1[0], p1[1], 7.02, 0.24, 0.24, PAL.SUZHOU_GREEN);
    kit.addSpanBox(p0[0], p0[1], p1[0], p1[1], 7.80, 0.24, 0.24, PAL.SUZHOU_GREEN);
    windowKit.addSpanBox(p0[0], p0[1], p1[0], p1[1], 7.26, 0.54, 0.16, PAL.SCREEN_PAPER, 0.86);
    kit.addSpanBox(p0[0], p0[1], p1[0], p1[1], 7.02, 0.09, 0.30, PAL.GOLD);
    kit.addSpanBox(p0[0], p0[1], p1[0], p1[1], 7.95, 0.09, 0.30, PAL.GOLD);
    // 窗格内鎏金直棂
    const mullionRotY = -Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
    for (const t of [0.25, 0.5, 0.75]) {
      const mx = p0[0] + (p1[0] - p0[0]) * t, mz = p0[1] + (p1[1] - p0[1]) * t;
      kit.addBox(mx, 7.08, mz, 0.09, 0.88, 0.28, PAL.GOLD, mullionRotY);
    }
    // 上层苏式彩画额枋与斗拱
    kit.addSuzhouBeam(p0[0], p0[1], p1[0], p1[1], 8.05, 0.56, 0.30, true);
  }

  // 1F) 上层正八角举折攒尖顶（y = 8.48..11.85）+ 莲花座石质葫芦宝顶（y = 11.85..13.35）
  kit.addOctagonalCurvedRoof(snowRecords, cx, cz, 8.48, 11.85, 5.95, 0.22, 0.56, true);
  addSolidBox(cx - 3.6, 7.0, cz - 3.6, cx + 3.6, 11.8, cz + 3.6);
  // 攒尖宝顶（实景青石/琉璃葫芦宝顶 + 金色宝颈束腰）
  kit.addCylinder(cx, 11.78, cz, 0.42, 0.62, 0.26, 8, PAL.RIDGE_WHITE);
  kit.addCylinder(cx, 12.04, cz, 0.34, 0.44, 0.36, 10, PAL.FINIAL_STONE);
  kit.addCylinder(cx, 12.40, cz, 0.22, 0.32, 0.22, 10, PAL.FINIAL_GOLD);
  kit.addCylinder(cx, 12.62, cz, 0.24, 0.22, 0.26, 10, PAL.FINIAL_STONE);
  kit.addCylinder(cx, 12.88, cz, 0.04, 0.20, 0.44, 10, PAL.FINIAL_GOLD);
  glowKit.addCylinder(cx, 13.28, cz, 0.06, 0.09, 0.14, 8, PAL.GLOW_GOLD);

  // 1G) 亭内南半部：石桌茶具 + 三只深青石鼓凳（保留 E 键品茗坐席！）
  kit.addCylinder(cx, 0.48, 1.15, 0.46, 0.56, 0.66, 8, PAL.STONE_DARK);
  kit.addCylinder(cx, 1.14, 1.15, 0.88, 0.84, 0.14, 8, PAL.STONE_MID);
  // 桌上紫砂茶壶与青瓷茶杯
  kit.addCylinder(cx, 1.28, 1.15, 0.13, 0.17, 0.22, 8, PAL.WOOD_WARM);
  kit.addCylinder(cx + 0.34, 1.28, 1.32, 0.06, 0.05, 0.09, 6, PAL.WALL_WHITE);
  kit.addCylinder(cx - 0.32, 1.28, 1.25, 0.06, 0.05, 0.09, 6, PAL.WALL_WHITE);
  // 三只石鼓凳（南凳位于 (0, 3.0) 与交互坐席精准对齐）
  for (const [sx, sz] of [[0.0, 3.0], [-1.75, 1.35], [2.65, 1.35]]) {
    kit.addCylinder(sx, 0.48, sz, 0.34, 0.30, 0.22, 8, PAL.STONE_DARK);
    kit.addCylinder(sx, 0.70, sz, 0.31, 0.35, 0.26, 8, PAL.STONE_DARK);
    kit.addCylinder(sx, 0.96, sz, 0.33, 0.33, 0.05, 8, PAL.STONE_MID);
  }

  // 1H) 历下亭正匾与名联：南檐乾隆御书红底金字「历下亭」、北檐「历亭千秋」、南前柱龚易图红底金字抱柱联
  const signSouth = createSignboard({
    title: '历下亭', width: 3.8, height: 1.38,
    bgColor: '#8d1c18', borderColor: '#f0c24b', textColor: '#ffeb99', seal: '乾隆', tilt: 0.12,
  });
  signSouth.position.set(cx, 4.38, cz + 6.26);
  group.add(signSouth);

  const signNorth = createSignboard({
    title: '历亭千秋', width: 3.6, height: 1.28,
    bgColor: '#8d1c18', borderColor: '#f0c24b', textColor: '#ffeb99', seal: '', tilt: 0.12,
  });
  signNorth.position.set(cx, 4.38, cz - 6.26);
  signNorth.rotation.y = Math.PI;
  group.add(signNorth);

  const pavCoupletR = createSignboard({
    title: '李北海亦豪哉杯酒相邀', width: 0.56, height: 2.95, vertical: true,
    bgColor: '#861915', borderColor: '#e8b948', textColor: '#ffe794',
  });
  pavCoupletR.position.set(cx + 2.45, 2.38, cz + 6.18);
  const pavCoupletL = createSignboard({
    title: '杜少陵已往矣湖山如昨', width: 0.56, height: 2.95, vertical: true,
    bgColor: '#861915', borderColor: '#e8b948', textColor: '#ffe794',
  });
  pavCoupletL.position.set(cx - 2.45, 2.38, cz + 6.18);
  group.add(pavCoupletR, pavCoupletL);
}

// 导出单体时复用游戏中的主亭网格、宫灯及自绘牌匾，不包含岛上庭院。
export function buildLixiaPavilionModel(solidMat) {
  const group = new THREE.Group();
  const kit = new ArchMeshKit();
  const glowKit = new ArchMeshKit();
  const windowKit = new ArchMeshKit();
  addMainPavilion(kit, glowKit, null, group, () => {});
  const glowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: 0xff9f38,
    emissiveIntensity: 0.35,
    roughness: 0.35,
    metalness: 0.08,
  });
  group.add(new THREE.Mesh(kit.geometry(), solidMat), new THREE.Mesh(glowKit.geometry(), glowMat));
  return group;
}

// 历下亭岛内建筑群随真实岛体自然偏转的统一平面变换（保持岛面铺装与寿星柳护栏处于世界坐标系）
export const LIXIA_COURTYARD_TRANSFORM = { ox: -4.0, oz: 1.0, rotY: 0.22 };

export function buildLixiaPavilionIsland(solidMat, collider, snowMeshes, replacedIds = null) {
  const skipMainPavilion = !!(replacedIds && (replacedIds.has('lixia_pavilion') || replacedIds.has('lixia') || replacedIds.has('历下亭')));
  const groundVox = new Vox();
  const groundKit = new ArchMeshKit();
  const kit = new ArchMeshKit();
  const glowKit = new ArchMeshKit();
  const windowKit = new ArchMeshKit();
  const snowRecords = [];
  const groundSnowCells = [];
  const rootGroup = new THREE.Group();
  const group = new THREE.Group();
  group.position.set(LIXIA_COURTYARD_TRANSFORM.ox, 0, LIXIA_COURTYARD_TRANSFORM.oz);
  group.rotation.y = LIXIA_COURTYARD_TRANSFORM.rotY;
  rootGroup.add(group);
  const glassGroup = new THREE.Group();

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xdbeeff,
    roughness: 0.12,
    metalness: 0.18,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });

  // 碰撞辅助（本地 y 对应世界 y + 3.0：建筑庭院统一走 OBB 旋转体，寿星柳护栏保留世界坐标）
  const addWorldSolidBox = (x0, y0, z0, x1, y1, z1) => {
    collider.addBoxVolume(
      Math.min(x0, x1), 3.0 + Math.min(y0, y1), Math.min(z0, z1),
      Math.max(x0, x1), 3.0 + Math.max(y0, y1), Math.max(z0, z1),
    );
  };
  const addSolidBox = (x0, y0, z0, x1, y1, z1) => {
    collider.addOrientedBoxVolume(
      x0, 3.0 + y0, z0,
      x1, 3.0 + y1, z1,
      LIXIA_COURTYARD_TRANSFORM.ox,
      LIXIA_COURTYARD_TRANSFORM.oz,
      LIXIA_COURTYARD_TRANSFORM.rotY,
    );
  };

  // =========================================================================
  // 0. 全岛实景地面铺装：浅灰石板大广场 + 西北斜格淡粉红彩砖码头广场 + 庭院中轴粉红石带 + 树池
  // =========================================================================
  const perimeterTreeBeds = [
    [-36, -2],  // 西岸垂柳
    [-26, 16],  // 西南岸垂柳
    [18, -12],  // 东北岸垂柳
    [22, 10],   // 东岸垂柳
    [18, 15],   // 东南百年「寿星柳」
  ];
  const courtyardGrateTrees = [
    [8, -19],   // 名士轩东侧庭院树（让开名士轩正门与郭沫若抱柱联正面视线）
    [-20, 6],   // 一级古国槐 AO-0002
  ];

  // 使用薄石板面渲染全岛地面铺装（高 0.05m，无 1m 垂直体素侧壁与岸坡共面，彻底根除南岸/西岸驳岸 Z-fighting！），
  // 同时仍将地面范围写入 groundVox 注册到 WorldCollider 保证全岛步履踏实。
  const isIslandTop = (qx, qz) => {
    const t = sampleTerrain(qx, qz);
    return !t.isWater && t.height === 3;
  };
  const emitGroundSlab = (x, z, col) => {
    // 顶部石板铺面（y = 0，随 rootGroup.position.y = 3.04 恰高于地形 3.0 顶面 0.04m）
    const j = 0.985 + (hash(x * 3.1, z * 5.3, 1) * 0.03);
    groundKit.pushQuad([x, 0, z], [x, 0, z + 1], [x + 1, 0, z + 1], [x + 1, 0, z], col, j, [0, 1, 0]);
    groundSnowCells.push([x, z]);
    // 仅在临岸外沿增加 0.06m 矮花岗岩压顶边线（不伸入下方地形立面，0 Z-fighting！）
    const edgeDrop = -0.055;
    if (!isIslandTop(x - 1, z)) groundKit.pushQuad([x, edgeDrop, z], [x, edgeDrop, z + 1], [x, 0, z + 1], [x, 0, z], PAL.STONE_MID, 0.88, [-1, 0, 0]);
    if (!isIslandTop(x + 1, z)) groundKit.pushQuad([x + 1, edgeDrop, z + 1], [x + 1, edgeDrop, z], [x + 1, 0, z], [x + 1, 0, z + 1], PAL.STONE_MID, 0.94, [1, 0, 0]);
    if (!isIslandTop(x, z - 1)) groundKit.pushQuad([x + 1, edgeDrop, z], [x, edgeDrop, z], [x, 0, z], [x + 1, 0, z], PAL.STONE_MID, 0.86, [0, 0, -1]);
    if (!isIslandTop(x, z + 1)) groundKit.pushQuad([x, edgeDrop, z + 1], [x + 1, edgeDrop, z + 1], [x + 1, 0, z + 1], [x, 0, z + 1], PAL.STONE_MID, 0.92, [0, 0, 1]);
  };

  for (let x = -48; x <= 26; x++) {
    for (let z = -36; z <= 33; z++) {
      if (!isIslandTop(x, z)) continue;
      // 避开西侧历下亭码头碰撞注册范围（保留无重叠碰撞体，同时视觉石板可无缝延伸至码头边消除绿草洞！）
      const inDockColliderBox = Math.abs(x + 38) <= 5 && Math.abs(z - 14) <= 5;
      if (!inDockColliderBox) {
        groundVox.set(x, -1, z, PAL.PAVE_M);
      }

      // 岸边树池保留沃土色，外围由青石条围边
      if (perimeterTreeBeds.some(([tx, tz]) => Math.abs(x - tx) <= 1 && Math.abs(z - tz) <= 1)) {
        emitGroundSlab(x, z, PAL.SOIL);
        continue;
      }

      // 1) 西北角开敞码头广场（实景航拍最醒目的淡粉红×浅灰斜向菱格彩砖）
      if (x <= -22 && z <= -17) {
        const diagA = ((x + z) % 4 + 4) % 4 === 0;
        const diagB = ((x - z) % 4 + 4) % 4 === 0;
        const col = (diagA || diagB)
          ? (((x + z) & 1) ? PAL.PAVE_PINK : PAL.PAVE_PINK_D)
          : (((Math.floor(x / 2) + Math.floor(z / 2)) & 1) ? PAL.PAVE_L : PAL.PAVE_M);
        emitGroundSlab(x, z, col);
        continue;
      }

      // 2) 南门外半圆形亲水石台（严格内缩于高地内缘，不垂挂出南岸边坡）
      const distSouthTerrace = Math.hypot(x - 0.5, z - 22.0);
      const southSafe = isIslandTop(x, z + 1) && isIslandTop(x, z + 2);
      if (z >= 21 && distSouthTerrace <= 7.2) {
        const rim = southSafe && distSouthTerrace >= 6.0;
        emitGroundSlab(x, z, rim ? PAL.PAVE_PINK : (((x + z) & 1) ? PAL.PAVE_L : PAL.PAVE_M));
        continue;
      }

      // 3) 庭院中轴线与历下亭四周粉红花岗岩镶边石带
      const distPav = Math.hypot(x - 0.5, z - 0.5);
      const isOctRing = distPav >= 8.2 && distPav <= 9.3;
      const isNSBand = (Math.abs(x + 2) <= 0 || Math.abs(x - 3) <= 0) && z >= -22 && z <= 17 && distPav > 9.0;
      const isEWBand = (Math.abs(z + 2) <= 0 || Math.abs(z - 3) <= 0) && x >= -24 && x <= 12 && distPav > 9.0;
      if (isOctRing || isNSBand || isEWBand) {
        emitGroundSlab(x, z, PAL.PAVE_PINK);
        continue;
      }

      // 4) 全岛整洁大块浅灰青石板（低对比度柔和拼缝）
      const slab = ((Math.floor(x / 3) + Math.floor(z / 3)) & 1) ? PAL.PAVE_L : PAL.PAVE_M;
      emitGroundSlab(x, z, slab);
    }
  }

  // 矩形青石树池压边（实景西/东/南岸的整齐花坛树池）与庭院齐平木格栅树篦子
  for (const [tx, tz] of perimeterTreeBeds) {
    if (tx === 18 && tz === 15) continue; // 寿星柳用雕花青石栏杆单独护围
    const r = 1.95;
    groundKit.addSpanBox(tx - r, tz - r, tx + r, tz - r, 0, 0.24, 0.24, PAL.STONE_LIGHT);
    groundKit.addSpanBox(tx + r, tz - r, tx + r, tz + r, 0, 0.24, 0.24, PAL.STONE_LIGHT);
    groundKit.addSpanBox(tx + r, tz + r, tx - r, tz + r, 0, 0.24, 0.24, PAL.STONE_LIGHT);
    groundKit.addSpanBox(tx - r, tz + r, tx - r, tz - r, 0, 0.24, 0.24, PAL.STONE_LIGHT);
  }
  for (const [tx, tz] of courtyardGrateTrees) {
    const r = 1.55;
    // 齐平石框 + 深木色漏空树篦子格栅
    groundKit.addSpanBox(tx - r, tz - r, tx + r, tz - r, 0, 0.08, 0.18, PAL.STONE_MID);
    groundKit.addSpanBox(tx + r, tz - r, tx + r, tz + r, 0, 0.08, 0.18, PAL.STONE_MID);
    groundKit.addSpanBox(tx + r, tz + r, tx - r, tz + r, 0, 0.08, 0.18, PAL.STONE_MID);
    groundKit.addSpanBox(tx - r, tz + r, tx - r, tz - r, 0, 0.08, 0.18, PAL.STONE_MID);
    for (let s = -1.2; s <= 1.21; s += 0.4) {
      if (Math.abs(s) < 0.35) continue;
      groundKit.addBox(tx + s, 0.01, tz, 0.10, 0.05, r * 1.9, PAL.WOOD_DARK);
      groundKit.addBox(tx, 0.01, tz + s, r * 1.9, 0.05, 0.10, PAL.WOOD_DARK);
    }
  }

  if (!skipMainPavilion) {
    addMainPavilion(kit, glowKit, snowRecords, group, addSolidBox, windowKit);
  }

  // =========================================================================
  // 2. 北侧主殿：名士轩（五开间硬山出厦 + 三级青石踏步 + 绿木低栏 + 花雕格扇 + 郭沫若名联 + 西耳房）
  // =========================================================================
  {
    const cx = 0.5;
    const yPlinth = 0.95;
    // 主殿三级青石台基（x ∈ [-10.0, 11.0], z ∈ [-33.0, -24.2]）
    kit.addBox(cx, 0, -28.6, 21.4, 0.32, 9.2, PAL.STONE_MID);
    kit.addBox(cx, 0.32, -28.6, 21.0, 0.32, 8.8, PAL.STONE_LIGHT);
    kit.addBox(cx, 0.64, -28.6, 20.6, 0.31, 8.4, PAL.STONE_LIGHT);
    addSolidBox(-10.0, 0, -33.0, 11.0, yPlinth, -24.2);

    // 正南三级宽敞青石踏步与斜石礓礤（z = -24.2..-22.1，确保 (0.5, 3.5, -22.5) 碰撞踏实！）
    kit.addBox(cx, 0, -22.55, 6.4, 0.55, 1.1, PAL.STONE_LIGHT);
    kit.addBox(cx, 0, -23.45, 6.4, 0.72, 1.0, PAL.STONE_LIGHT);
    kit.addBox(cx, 0, -24.10, 6.4, 0.90, 0.6, PAL.STONE_LIGHT);
    kit.addBox(cx - 3.35, 0, -23.15, 0.36, 0.82, 2.1, PAL.STONE_MID);
    kit.addBox(cx + 3.35, 0, -23.15, 0.36, 0.82, 2.1, PAL.STONE_MID);
    addSolidBox(-2.8, 0, -24.2, 3.8, 0.60, -22.1);

    // 六根朱红前廊柱（z = -24.6）+ 外侧开间青绿低木栏杆
    const frontXs = [-9.5, -5.5, -2.0, 3.0, 6.5, 10.5];
    for (const px of frontXs) {
      kit.addPillar(px, yPlinth, -24.6, 4.1, 0.22, true);
      addSolidBox(px - 0.22, yPlinth, -24.82, px + 0.22, yPlinth + 4.1, -24.38);
    }
    kit.addWoodRailing(-9.5, -24.6, -5.5, -24.6, yPlinth, 0.76, PAL.RAIL_GREEN, PAL.RED_D);
    kit.addWoodRailing(-5.5, -24.6, -2.0, -24.6, yPlinth, 0.76, PAL.RAIL_GREEN, PAL.RED_D);
    kit.addWoodRailing(3.0, -24.6, 6.5, -24.6, yPlinth, 0.76, PAL.RAIL_GREEN, PAL.RED_D);
    kit.addWoodRailing(6.5, -24.6, 10.5, -24.6, yPlinth, 0.76, PAL.RAIL_GREEN, PAL.RED_D);
    // 前廊苏式彩画额枋
    kit.addSuzhouBeam(-9.5, -24.6, 10.5, -24.6, yPlinth + 3.55, 0.58, 0.30, true);
    // 前廊两盏红宫灯
    kit.addPalaceLantern(glowKit, -5.5, yPlinth + 3.05, -24.0, 0.9);
    kit.addPalaceLantern(glowKit, 6.5, yPlinth + 3.05, -24.0, 0.9);

    // 主殿后墙、东西青砖山墙（彻底修复旧版 WALL_W undefined 变黑墙 bug！）
    // 后墙 z = -32.4
    kit.addBox(cx, yPlinth, -32.4, 20.0, 1.35, 0.42, PAL.BRICK_GREY);
    kit.addBox(cx, yPlinth + 1.35, -32.4, 20.0, 2.75, 0.40, PAL.WALL_WHITE);
    addSolidBox(-9.5, yPlinth, -32.65, 10.5, yPlinth + 4.2, -32.15);
    // 西山墙 x = -9.5、东山墙 x = 10.5（青砖墙体 + 粉白上缘 + 室内敞亮）
    for (const wx of [-9.5, 10.5]) {
      kit.addBox(wx, yPlinth, -29.2, 0.44, 2.2, 6.4, PAL.BRICK_GREY);
      kit.addBox(wx, yPlinth + 2.2, -29.2, 0.42, 1.9, 6.4, PAL.WALL_WHITE);
      addSolidBox(wx - 0.24, yPlinth, -32.5, wx + 0.24, yPlinth + 4.2, -25.9);
    }

    // 南立面全高暗胡桃木花雕格扇门窗（z = -26.0，正中 x ∈ [-1.9, 2.9] 敞开大门让玩家步入瞻仰李邕/杜甫像！）
    kit.addLatticeWall(windowKit, -9.3, -26.0, -2.0, -26.0, yPlinth, 4.05, {
      waistH: 0.95, waistColor: PAL.WOOD_DARK, bays: 3, insetNormal: [0, -1],
    });
    kit.addLatticeWall(windowKit, 3.0, -26.0, 10.3, -26.0, yPlinth, 4.05, {
      waistH: 0.95, waistColor: PAL.WOOD_DARK, bays: 3, insetNormal: [0, -1],
    });
    // 敞开大门两侧红漆门框与门楣（z = -26.0, y = yPlinth + 3.45..4.10，门洞高 3.45m 畅通无阻！）
    kit.addBox(-2.0, yPlinth, -26.0, 0.26, 4.05, 0.30, PAL.RED);
    kit.addBox(3.0, yPlinth, -26.0, 0.26, 4.05, 0.30, PAL.RED);
    kit.addBox(cx, yPlinth + 3.55, -26.0, 5.2, 0.52, 0.32, PAL.RED_D);
    addSolidBox(-9.5, yPlinth, -26.25, -2.0, yPlinth + 4.2, -25.75);
    addSolidBox(3.0, yPlinth, -26.25, 10.5, yPlinth + 4.2, -25.75);
    // 轩内地面铺深青石 + 室内顶部暖光微亮
    kit.addBox(cx, yPlinth - 0.02, -29.2, 19.6, 0.05, 6.2, PAL.STONE_DARK);

    // 五开间硬山出厦举折青瓦屋顶（白灰正脊 + 两端鸱吻）
    kit.addRectCurvedRoof(snowRecords, cx, -28.5, yPlinth + 4.05, 11.4, 5.15, 3.15, {
      style: 'yingshan', ridgeAxis: 'x', cornerLift: 0.32, withBeasts: false,
    });
    addSolidBox(-10.8, yPlinth + 4.2, -33.4, 11.8, yPlinth + 7.2, -23.6);

    // 西侧紧邻西北码头广场的低矮附建「西耳房」（x ∈ [-14.2, -9.8], z ∈ [-32.2, -26.4]，严格还原航拍布局！）
    kit.addBox(-12.0, 0, -29.3, 4.6, 0.55, 6.0, PAL.STONE_MID);
    kit.addBox(-14.1, 0.55, -29.3, 0.36, 3.2, 5.6, PAL.BRICK_GREY);
    kit.addBox(-12.0, 0.55, -32.0, 4.4, 3.2, 0.36, PAL.BRICK_GREY);
    kit.addLatticeWall(windowKit, -14.0, -26.6, -9.8, -26.6, 0.55, 3.15, {
      waistH: 1.0, waistColor: PAL.BRICK_GREY, bays: 2, insetNormal: [0, -1],
    });
    kit.addRectCurvedRoof(snowRecords, -12.0, -29.3, 3.72, 2.75, 3.45, 1.75, {
      style: 'yingshan', ridgeAxis: 'x', cornerLift: 0.20, withBeasts: false,
    });
    addSolidBox(-14.3, 0, -32.3, -9.7, 5.4, -26.3);

    // 名士轩黑底金字主匾（精准悬于前廊额枋下缘，上沿彻底避让硬山檐口零穿插！）+ 郭沫若楹联 + 轩内东西两壁名士石刻
    const mingshiSign = createSignboard({
      title: '名士轩', width: 4.0, height: 1.26,
      bgColor: '#1a1816', borderColor: '#e6b84c', textColor: '#ffea9c', seal: '', tilt: 0.08,
    });
    mingshiSign.position.set(cx, yPlinth + 3.28, -24.16);
    group.add(mingshiSign);

    const msCoupletR = createSignboard({
      title: '杨柳春风万方极乐', width: 0.54, height: 2.85, vertical: true,
      bgColor: '#1a1816', borderColor: '#e6b84c', textColor: '#ffea9c',
    });
    msCoupletR.position.set(3.0, yPlinth + 2.02, -24.22);
    const msCoupletL = createSignboard({
      title: '芙蕖秋月一片大明', width: 0.54, height: 2.85, vertical: true,
      bgColor: '#1a1816', borderColor: '#e6b84c', textColor: '#ffea9c',
    });
    msCoupletL.position.set(-2.0, yPlinth + 2.02, -24.22);
    group.add(msCoupletR, msCoupletL);

    const liDuCarving = createSignboard({
      title: '李邕 · 杜甫像', subtitle: '名士轩西壁石刻', width: 2.5, height: 1.48,
      bgColor: '#2f3437', borderColor: '#8d887c', textColor: '#e7e1d3', seal: '',
    });
    liDuCarving.position.set(-8.98, yPlinth + 2.25, -29.2);
    liDuCarving.rotation.y = Math.PI / 2;

    const heShaojiStele = createSignboard({
      title: '何绍基诗碑', subtitle: '名士轩东壁刻石', width: 2.5, height: 1.48,
      bgColor: '#2f3437', borderColor: '#8d887c', textColor: '#e7e1d3', seal: '',
    });
    heShaojiStele.position.set(9.98, yPlinth + 2.25, -29.2);
    heShaojiStele.rotation.y = -Math.PI / 2;
    group.add(liDuCarving, heShaojiStele);
  }

  // =========================================================================
  // 3. 南侧迎宾大门「海右古亭」（歇山顶）+ 东西游廊 + 门东「历下亭」卧碑 + 东廊嵌碑墙
  // =========================================================================
  {
    const cx = 0.5;
    const gz = 19.0;
    const yGateBase = 0.62;

    // 3A) 门楼石台基 + 南侧三级带斜石礓礤踏步 + 北侧院内踏步（中轴敞通穿行）
    kit.addBox(cx, 0, gz, 10.8, yGateBase, 4.0, PAL.STONE_LIGHT);
    // 南向门外踏步（z = 21.0..22.1，止步于 x ∈ [-2.4, 3.4]，留空 (8, 22) 开敞前场）
    kit.addBox(cx, 0, 21.35, 5.2, 0.42, 0.72, PAL.STONE_LIGHT);
    kit.addBox(cx, 0, 21.95, 5.2, 0.22, 0.55, PAL.STONE_LIGHT);
    kit.addBox(cx - 2.75, 0, 21.62, 0.34, 0.54, 1.25, PAL.STONE_MID);
    kit.addBox(cx + 2.75, 0, 21.62, 0.34, 0.54, 1.25, PAL.STONE_MID);
    // 北向院内踏步（z = 16.2..17.0）
    kit.addBox(cx, 0, 16.65, 5.2, 0.38, 0.72, PAL.STONE_LIGHT);
    addSolidBox(-4.9, 0, 17.0, 5.9, yGateBase, 21.0);

    // 4 对朱红门楼柱（石柱础），中央 x ∈ [-2.0, 3.0] 敞通门洞，两侧粉白上墙+青砖下槛
    for (const px of [-4.6, -2.1, 3.1, 5.6]) {
      kit.addPillar(px, yGateBase, 17.35, 4.25, 0.22, true);
      kit.addPillar(px, yGateBase, 20.65, 4.25, 0.22, true);
      addSolidBox(px - 0.22, yGateBase, 17.15, px + 0.22, yGateBase + 4.3, 17.55);
      addSolidBox(px - 0.22, yGateBase, 20.45, px + 0.22, yGateBase + 4.3, 20.85);
    }
    // 门洞两侧次间白墙青砖裙墙（还原实景南门左右粉墙）
    for (const [wx0, wx1] of [[-4.5, -2.15], [3.15, 5.5]]) {
      const mx = (wx0 + wx1) * 0.5, mw = wx1 - wx0;
      kit.addBox(mx, yGateBase, gz, mw, 1.25, 0.42, PAL.BRICK_GREY);
      kit.addBox(mx, yGateBase + 1.25, gz, mw, 2.45, 0.40, PAL.WALL_WHITE);
      addSolidBox(wx0, yGateBase, gz - 0.24, wx1, yGateBase + 3.8, gz + 0.24);
    }
    // 门楼前后苏式彩画额枋与挂落花板
    kit.addSuzhouBeam(-4.6, 20.65, 5.6, 20.65, yGateBase + 3.65, 0.62, 0.32, true);
    kit.addSuzhouBeam(-4.6, 17.35, 5.6, 17.35, yGateBase + 3.65, 0.62, 0.32, true);
    kit.addPalaceLantern(glowKit, -4.6, yGateBase + 3.10, 21.15, 0.95);
    kit.addPalaceLantern(glowKit, 5.6, yGateBase + 3.10, 21.15, 0.95);

    // 抬高的单檐歇山顶青瓦屋面（明显高于两侧游廊，呈现主次分明的礼仪门楼轮廓！）
    kit.addRectCurvedRoof(snowRecords, cx, gz, yGateBase + 4.18, 6.45, 3.05, 2.55, {
      style: 'xieshan', ridgeAxis: 'x', cornerLift: 0.44, withBeasts: true, ridgeRatio: 0.54,
    });
    addSolidBox(-5.6, yGateBase + 4.2, 16.4, 6.6, yGateBase + 6.7, 21.6);

    // 南门外柱何绍基墨绿/靛青底金字杜甫名联「海右此亭古 / 济南名士多」
    const gateCoupletR = createSignboard({
      title: '海右此亭古', width: 0.62, height: 3.15, vertical: true,
      bgColor: '#143d47', borderColor: '#e8b948', textColor: '#ffe99a',
    });
    gateCoupletR.position.set(3.1, yGateBase + 1.95, 21.02);
    const gateCoupletL = createSignboard({
      title: '济南名士多', width: 0.62, height: 3.15, vertical: true,
      bgColor: '#143d47', borderColor: '#e8b948', textColor: '#ffe99a',
    });
    gateCoupletL.position.set(-2.1, yGateBase + 1.95, 21.02);

    // 南门内外红底金字「海右古亭」主匾
    const southGateSignOut = createSignboard({
      title: '海右古亭', width: 4.0, height: 1.32,
      bgColor: '#8d1c18', borderColor: '#f0c24b', textColor: '#ffeb99', seal: '', tilt: 0.08,
    });
    southGateSignOut.position.set(cx, yGateBase + 4.02, 21.08);

    const southGateSignIn = createSignboard({
      title: '海右古亭', width: 3.8, height: 1.28,
      bgColor: '#8d1c18', borderColor: '#f0c24b', textColor: '#ffeb99', seal: '', tilt: 0.08,
    });
    southGateSignIn.position.set(cx, yGateBase + 4.02, 16.92);
    southGateSignIn.rotation.y = Math.PI;
    group.add(gateCoupletR, gateCoupletL, southGateSignOut, southGateSignIn);

    // 3B) 门东侧独立青石底座「历下亭」横式卧碑（实景位于南大门东侧外缘，两块青石墩托起米青石碑！）
    const wx = 8.4, wz = 20.55;
    kit.addBox(wx - 0.85, 0, wz, 0.42, 0.56, 0.58, PAL.STONE_MID);
    kit.addBox(wx + 0.85, 0, wz, 0.42, 0.56, 0.58, PAL.STONE_MID);
    kit.addBox(wx, 0.56, wz, 2.55, 1.12, 0.34, PAL.STONE_LIGHT);
    addSolidBox(wx - 1.3, 0, wz - 0.22, wx + 1.3, 1.72, wz + 0.22);
    const wobieSign = createSignboard({
      title: '历下亭记卧碑', width: 2.35, height: 0.96,
      bgColor: '#d4cfc3', borderColor: '#8d877a', textColor: '#234a46', seal: '',
    });
    wobieSign.position.set(wx, 1.12, wz + 0.34);
    group.add(wobieSign);

    // 3C) 西游廊（x ∈ [-13.4, -4.8], z ∈ [17.5, 20.3]，红柱 + 南侧红色低木美人靠栏杆 + 低于大门的青瓦双坡顶）
    const wcY = 0.42;
    kit.addBox(-9.1, 0, 18.9, 8.8, wcY, 2.8, PAL.STONE_LIGHT);
    addSolidBox(-13.5, 0, 17.5, -4.7, wcY, 20.3);
    for (const px of [-13.2, -10.4, -7.6, -4.8]) {
      kit.addPillar(px, wcY, 17.7, 3.25, 0.17, true);
      kit.addPillar(px, wcY, 20.1, 3.25, 0.17, true);
      addSolidBox(px - 0.17, wcY, 17.55, px + 0.17, wcY + 3.25, 17.85);
      addSolidBox(px - 0.17, wcY, 19.95, px + 0.17, wcY + 3.25, 20.25);
    }
    kit.addWoodRailing(-13.2, 20.1, -4.8, 20.1, wcY, 0.72, PAL.RED, PAL.RED_D);
    kit.addSuzhouBeam(-13.2, 17.7, -4.8, 17.7, wcY + 2.75, 0.46, 0.24, false);
    kit.addSuzhouBeam(-13.2, 20.1, -4.8, 20.1, wcY + 2.75, 0.46, 0.24, false);
    kit.addRectCurvedRoof(snowRecords, -9.1, 18.9, wcY + 3.20, 4.7, 1.95, 1.38, {
      style: 'yingshan', ridgeAxis: 'x', cornerLift: 0.16, withBeasts: false,
    });
    addSolidBox(-13.6, wcY + 3.2, 17.1, -4.6, wcY + 4.6, 20.7);

    // 3D) 东游廊（x ∈ [5.8, 13.0], z ∈ [17.5, 20.3]，后壁青砖碑墙嵌《重修历下亭记》石刻）
    kit.addBox(9.4, 0, 18.9, 7.4, wcY, 2.8, PAL.STONE_LIGHT);
    addSolidBox(5.7, 0, 17.5, 13.1, wcY, 20.3);
    for (const px of [5.8, 8.2, 10.6, 13.0]) {
      kit.addPillar(px, wcY, 17.7, 3.25, 0.17, true);
      kit.addPillar(px, wcY, 20.1, 3.25, 0.17, true);
      addSolidBox(px - 0.17, wcY, 17.55, px + 0.17, wcY + 3.25, 17.85);
    }
    // 东游廊南侧青砖实心碑墙（实景嵌碑墙）
    kit.addBox(9.4, wcY, 20.05, 7.2, 3.15, 0.34, PAL.BRICK_GREY);
    addSolidBox(5.8, wcY, 19.85, 13.0, wcY + 3.2, 20.25);
    kit.addSuzhouBeam(5.8, 17.7, 13.0, 17.7, wcY + 2.75, 0.46, 0.24, false);
    kit.addRectCurvedRoof(snowRecords, 9.4, 18.9, wcY + 3.20, 4.0, 1.95, 1.38, {
      style: 'yingshan', ridgeAxis: 'x', cornerLift: 0.16, withBeasts: false,
    });
    addSolidBox(5.6, wcY + 3.2, 17.1, 13.3, wcY + 4.6, 20.7);

    const eastCorridorStele = createSignboard({
      title: '重修历下亭记', subtitle: '东廊嵌墙石刻', width: 2.3, height: 1.05,
      bgColor: '#2e3338', borderColor: '#9b968a', textColor: '#e5dfd1', seal: '',
    });
    eastCorridorStele.position.set(9.4, wcY + 1.65, 19.65);
    eastCorridorStele.rotation.y = Math.PI;
    group.add(eastCorridorStele);
  }

  // =========================================================================
  // 4. 西南侧：乾隆御碑亭（四方攒尖青瓦顶 + 苏式彩画 + 玻璃罩 1748 御制大明湖诗碑）
  //    中心 (-12.0, 11.8)，北距历下亭开阔、南距西游廊留足净空 (z = 16.2 完全无遮挡！)
  // =========================================================================
  {
    const cx = -12.0, cz = 11.8;
    const yBase = 0.44;
    kit.addBox(cx, 0, cz, 6.2, yBase, 6.2, PAL.STONE_MID);
    kit.addBox(cx, yBase - 0.16, cz, 5.8, 0.16, 5.8, PAL.STONE_LIGHT);
    addSolidBox(cx - 3.1, 0, cz - 3.1, cx + 3.1, yBase, cz + 3.1);

    const pOff = 2.25;
    const corners = [
      [cx - pOff, cz + pOff],
      [cx + pOff, cz + pOff],
      [cx + pOff, cz - pOff],
      [cx - pOff, cz - pOff],
    ];
    for (let i = 0; i < 4; i++) {
      const a = corners[i], b = corners[(i + 1) % 4];
      kit.addPillar(a[0], yBase, a[1], 3.75, 0.21, true);
      addSolidBox(a[0] - 0.21, yBase, a[1] - 0.21, a[0] + 0.21, yBase + 3.75, a[1] + 0.21);
      kit.addSuzhouBeam(a[0], a[1], b[0], b[1], yBase + 3.20, 0.54, 0.28, true);
    }
    // 优雅四方攒尖举折青瓦屋顶（实景四角攒尖，取代旧版平塌方盒！）
    kit.addRectCurvedRoof(snowRecords, cx, cz, yBase + 3.72, 3.65, 3.65, 2.55, {
      style: 'pyramid', cornerLift: 0.48, withBeasts: true,
    });
    addSolidBox(cx - 3.1, yBase + 3.8, cz - 3.1, cx + 3.1, yBase + 6.4, cz + 3.1);

    // 亭内 1748 乾隆戊辰御题诗碑 + 透明玻璃护罩
    addGlassCasedStele(kit, glassGroup, glassMat, cx, yBase, cz, 2.85, Math.PI / 2);
    addSolidBox(cx - 0.45, yBase, cz - 0.72, cx + 0.45, yBase + 3.0, cz + 0.72);

    const stelePavSign = createSignboard({
      title: '御碑亭', width: 2.85, height: 1.08,
      bgColor: '#241814', borderColor: '#e8b948', textColor: '#ffea9c', seal: '', tilt: 0.08,
    });
    stelePavSign.position.set(cx + 2.58, yBase + 3.48, cz);
    stelePavSign.rotation.y = Math.PI / 2;
    group.add(stelePavSign);
  }

  // =========================================================================
  // 5. 西侧临湖厅堂：蔚蓝轩（三开间四面出厦歇山顶 + 西向红博风抱厦 + 青砖槛墙大玻窗 + 欧阳中石题匾联）
  //    中心 (-24.0, -15.3)，与西岸垂柳 (-30, -10) 和西北码头广场留足舒朗间距
  // =========================================================================
  {
    const cx = -24.0, cz = -15.3;
    const yBase = 0.68;
    // 二级青石台基
    kit.addBox(cx, 0, cz, 8.2, 0.34, 9.0, PAL.STONE_MID);
    kit.addBox(cx, 0.34, cz, 7.7, 0.34, 8.5, PAL.STONE_LIGHT);
    // 东向庭院青石踏步
    kit.addBox(cx + 4.35, 0, cz, 0.85, 0.38, 3.2, PAL.STONE_LIGHT);
    addSolidBox(cx - 4.1, 0, cz - 4.5, cx + 4.1, yBase, cz + 4.5);

    // 外圈四面出厦回廊朱红柱
    const xs = [cx - 3.55, cx + 3.55];
    const zs = [cz - 3.85, cz - 1.35, cz + 1.35, cz + 3.85];
    for (const px of xs) {
      for (const pz of zs) {
        kit.addPillar(px, yBase, pz, 3.85, 0.20, true);
        addSolidBox(px - 0.20, yBase, pz - 0.20, px + 0.20, yBase + 3.85, pz + 0.20);
      }
    }
    // 东西南北回廊苏式彩画额枋
    kit.addSuzhouBeam(cx + 3.55, cz - 3.85, cx + 3.55, cz + 3.85, yBase + 3.30, 0.54, 0.28, true);
    kit.addSuzhouBeam(cx - 3.55, cz - 3.85, cx - 3.55, cz + 3.85, yBase + 3.30, 0.54, 0.28, true);
    kit.addSuzhouBeam(cx - 3.55, cz - 3.85, cx + 3.55, cz - 3.85, yBase + 3.30, 0.54, 0.28, true);
    kit.addSuzhouBeam(cx - 3.55, cz + 3.85, cx + 3.55, cz + 3.85, yBase + 3.30, 0.54, 0.28, true);

    // 内殿墙体：青砖下槛墙 + 大面深框落地观湖玻窗（东西面通透明亮，南北青砖粉墙）
    kit.addLatticeWall(windowKit, cx + 2.45, cz - 3.0, cx + 2.45, cz + 3.0, yBase, 3.75, {
      waistH: 1.05, waistColor: PAL.BRICK_GREY, bays: 3, insetNormal: [-1, 0],
    });
    kit.addLatticeWall(windowKit, cx - 2.45, cz - 3.0, cx - 2.45, cz + 3.0, yBase, 3.75, {
      waistH: 1.05, waistColor: PAL.BRICK_GREY, bays: 3, insetNormal: [1, 0],
    });
    for (const wz of [cz - 3.0, cz + 3.0]) {
      kit.addBox(cx, yBase, wz, 5.1, 1.25, 0.36, PAL.BRICK_GREY);
      kit.addBox(cx, yBase + 1.25, wz, 5.1, 2.5, 0.34, PAL.WALL_WHITE);
    }
    addSolidBox(cx - 2.6, yBase, cz - 3.15, cx + 2.6, yBase + 3.9, cz + 3.15);

    // 主殿南北脊歇山顶青瓦屋面
    kit.addRectCurvedRoof(snowRecords, cx, cz, yBase + 3.80, 4.75, 5.15, 2.65, {
      style: 'xieshan', ridgeAxis: 'z', cornerLift: 0.40, withBeasts: true, ridgeRatio: 0.52,
    });
    addSolidBox(cx - 4.4, yBase + 3.8, cz - 4.8, cx + 4.4, yBase + 6.5, cz + 4.8);

    // 实景标志性「西向临湖抱厦」（带鲜明朱红博风板，正对西面辽阔湖天！）
    const bx = cx - 4.75;
    kit.addBox(bx, 0, cz, 2.2, yBase, 4.2, PAL.STONE_LIGHT);
    kit.addPillar(bx - 0.85, yBase, cz - 1.75, 3.45, 0.18, true);
    kit.addPillar(bx - 0.85, yBase, cz + 1.75, 3.45, 0.18, true);
    kit.addWoodRailing(bx - 0.85, cz - 1.75, bx + 1.0, cz - 1.75, yBase, 0.72, PAL.RED, PAL.RED_D);
    kit.addWoodRailing(bx - 0.85, cz + 1.75, bx + 1.0, cz + 1.75, yBase, 0.72, PAL.RED, PAL.RED_D);
    kit.addSuzhouBeam(bx - 0.85, cz - 1.75, bx - 0.85, cz + 1.75, yBase + 2.95, 0.48, 0.24, false);
    kit.addRectCurvedRoof(snowRecords, bx - 0.1, cz, yBase + 3.40, 1.55, 2.45, 1.48, {
      style: 'yingshan', ridgeAxis: 'x', cornerLift: 0.28, withBeasts: false, redBargeboard: true,
    });
    addSolidBox(bx - 1.1, 0, cz - 2.1, bx + 1.1, yBase + 4.8, cz + 2.1);

    // 东廊宫灯移至南北转角开间（cz ± 3.65），彻底避开中间欧阳中石抱柱名联！
    kit.addPalaceLantern(glowKit, cx + 4.0, yBase + 2.85, cz - 3.65, 0.88);
    kit.addPalaceLantern(glowKit, cx + 4.0, yBase + 2.85, cz + 3.65, 0.88);

    // 东西双面「蔚蓝轩」匾 + 欧阳中石东廊抱柱楹联
    const weilanEastSign = createSignboard({
      title: '蔚蓝轩', width: 3.6, height: 1.28,
      bgColor: '#1a232e', borderColor: '#e8b948', textColor: '#ffea9c', seal: '', tilt: 0.08,
    });
    weilanEastSign.position.set(cx + 3.92, yBase + 3.55, cz);
    weilanEastSign.rotation.y = Math.PI / 2;

    const weilanWestSign = createSignboard({
      title: '蔚蓝轩', width: 3.2, height: 1.15,
      bgColor: '#1a232e', borderColor: '#e8b948', textColor: '#ffea9c', seal: '', tilt: 0.08,
    });
    weilanWestSign.position.set(bx - 1.26, yBase + 3.16, cz);
    weilanWestSign.rotation.y = -Math.PI / 2;

    const wlCoupletR = createSignboard({
      title: '蔚秀依栏凭水色', width: 0.50, height: 2.65, vertical: true,
      bgColor: '#1a232e', borderColor: '#e8b948', textColor: '#ffea9c',
    });
    wlCoupletR.position.set(cx + 3.90, yBase + 1.85, cz - 1.35);
    wlCoupletR.rotation.y = Math.PI / 2;

    const wlCoupletL = createSignboard({
      title: '蓝荫对镜鉴天光', width: 0.50, height: 2.65, vertical: true,
      bgColor: '#1a232e', borderColor: '#e8b948', textColor: '#ffea9c',
    });
    wlCoupletL.position.set(cx + 3.90, yBase + 1.85, cz + 1.35);
    wlCoupletL.rotation.y = Math.PI / 2;
    group.add(weilanEastSign, weilanWestSign, wlCoupletR, wlCoupletL);
  }

  // =========================================================================
  // 6. 东侧临湖敞轩「临湖阁 / 杜公诗廊」（x ∈ [12.5, 18.2], z ∈ [-4.8, 5.8]）
  //    清雅青砖槛墙 + 宽幅观湖玻窗 + 朱红敞廊 + 歇山青瓦飞檐（远离东南寿星柳与东岸垂柳）
  // =========================================================================
  {
    const cx = 15.3, cz = 0.5;
    const yBase = 0.58;
    kit.addBox(cx, 0, cz, 5.8, yBase, 10.6, PAL.STONE_LIGHT);
    kit.addBox(cx - 3.15, 0, cz, 0.72, 0.30, 3.0, PAL.STONE_LIGHT);
    addSolidBox(cx - 2.9, 0, cz - 5.3, cx + 2.9, yBase, cz + 5.3);

    // 东面与西面朱红柱廊
    for (const pz of [cz - 4.7, cz - 1.6, cz + 1.6, cz + 4.7]) {
      kit.addPillar(cx - 2.55, yBase, pz, 3.65, 0.19, true);
      kit.addPillar(cx + 2.55, yBase, pz, 3.65, 0.19, true);
      addSolidBox(cx - 2.75, yBase, pz - 0.19, cx - 2.35, yBase + 3.65, pz + 0.19);
      addSolidBox(cx + 2.35, yBase, pz - 0.19, cx + 2.75, yBase + 3.65, pz + 0.19);
    }
    kit.addSuzhouBeam(cx - 2.55, cz - 4.7, cx - 2.55, cz + 4.7, yBase + 3.12, 0.52, 0.26, true);
    kit.addSuzhouBeam(cx + 2.55, cz - 4.7, cx + 2.55, cz + 4.7, yBase + 3.12, 0.52, 0.26, true);
    kit.addSuzhouBeam(cx - 2.55, cz - 4.7, cx + 2.55, cz - 4.7, yBase + 3.12, 0.52, 0.26, false);
    kit.addSuzhouBeam(cx - 2.55, cz + 4.7, cx + 2.55, cz + 4.7, yBase + 3.12, 0.52, 0.26, false);

    // 东侧临湖落地观景窗 + 南北青砖山墙 + 西向半敞开美人靠
    kit.addLatticeWall(windowKit, cx + 1.95, cz - 4.2, cx + 1.95, cz + 4.2, yBase, 3.55, {
      waistH: 0.95, waistColor: PAL.BRICK_GREY, bays: 3, insetNormal: [-1, 0],
    });
    for (const wz of [cz - 4.2, cz + 4.2]) {
      kit.addBox(cx + 0.2, yBase, wz, 3.6, 1.15, 0.34, PAL.BRICK_GREY);
      kit.addBox(cx + 0.2, yBase + 1.15, wz, 3.6, 2.40, 0.32, PAL.WALL_WHITE);
    }
    kit.addWoodRailing(cx - 2.55, cz - 4.7, cx - 2.55, cz - 1.6, yBase, 0.72, PAL.RAIL_GREEN, PAL.RED_D);
    kit.addWoodRailing(cx - 2.55, cz + 1.6, cx - 2.55, cz + 4.7, yBase, 0.72, PAL.RAIL_GREEN, PAL.RED_D);
    addSolidBox(cx + 1.6, yBase, cz - 4.4, cx + 2.3, yBase + 3.7, cz + 4.4);

    // 歇山青瓦顶
    kit.addRectCurvedRoof(snowRecords, cx, cz, yBase + 3.60, 3.65, 6.05, 2.30, {
      style: 'xieshan', ridgeAxis: 'z', cornerLift: 0.36, withBeasts: true, ridgeRatio: 0.55,
    });
    addSolidBox(cx - 3.3, yBase + 3.6, cz - 5.6, cx + 3.3, yBase + 5.9, cz + 5.6);

    kit.addPalaceLantern(glowKit, cx - 2.95, yBase + 2.75, cz - 1.6, 0.85);
    kit.addPalaceLantern(glowKit, cx - 2.95, yBase + 2.75, cz + 1.6, 0.85);

    const linhuSign = createSignboard({
      title: '临湖阁', subtitle: '杜公诗廊', width: 3.4, height: 1.28,
      bgColor: '#221712', borderColor: '#e8b948', textColor: '#ffea9c', seal: '', tilt: 0.08,
    });
    linhuSign.position.set(cx - 2.92, yBase + 3.36, cz);
    linhuSign.rotation.y = -Math.PI / 2;
    group.add(linhuSign);
  }

  // =========================================================================
  // 7. 西南角配殿「藕香品茗厅」（x ∈ [-22.4, -16.4], z ∈ [16.2, 20.2]）
  //    实景西向青砖山墙带红框门窗 + 角部红柱品茗敞廊，完善西南岸完整院落天际线
  // =========================================================================
  {
    const cx = -19.4, cz = 18.2;
    const yBase = 0.48;
    kit.addBox(cx, 0, cz, 6.2, yBase, 4.2, PAL.STONE_LIGHT);
    addSolidBox(cx - 3.1, 0, cz - 2.1, cx + 3.1, yBase, cz + 2.1);

    // 西向实景青砖山墙（配朱红窗框与门框）
    kit.addBox(cx - 2.8, yBase, cz, 0.38, 3.3, 3.8, PAL.BRICK_GREY);
    kit.addBox(cx - 2.98, yBase + 1.2, cz, 0.08, 1.15, 1.25, PAL.RED);
    kit.addBox(cx - 3.01, yBase + 1.32, cz, 0.06, 0.90, 0.98, PAL.GLASS_DARK);
    // 南侧青砖背墙
    kit.addBox(cx, yBase, cz + 1.85, 5.8, 3.3, 0.36, PAL.BRICK_GREY);
    // 北侧与东侧朱红柱廊 + 格扇茶室窗
    for (const [px, pz] of [[cx - 2.6, cz - 1.8], [cx, cz - 1.8], [cx + 2.7, cz - 1.8], [cx + 2.7, cz + 1.8]]) {
      kit.addPillar(px, yBase, pz, 3.35, 0.18, true);
    }
    kit.addLatticeWall(windowKit, cx - 2.4, cz - 1.5, cx + 2.4, cz - 1.5, yBase, 3.25, {
      waistH: 0.92, waistColor: PAL.BRICK_GREY, bays: 2, insetNormal: [0, 1],
    });
    kit.addSuzhouBeam(cx - 2.6, cz - 1.8, cx + 2.7, cz - 1.8, yBase + 2.86, 0.48, 0.24, false);
    kit.addRectCurvedRoof(snowRecords, cx, cz, yBase + 3.32, 3.65, 2.65, 1.85, {
      style: 'yingshan', ridgeAxis: 'x', cornerLift: 0.26, withBeasts: false,
    });
    addSolidBox(cx - 3.0, yBase, cz - 1.9, cx + 2.9, yBase + 5.1, cz + 2.0);

    const ouxiangSign = createSignboard({
      title: '藕香品茗厅', width: 3.1, height: 1.12,
      bgColor: '#241814', borderColor: '#e8b948', textColor: '#ffea9c', seal: '', tilt: 0.08,
    });
    ouxiangSign.position.set(cx, yBase + 3.05, cz - 2.18);
    ouxiangSign.rotation.y = Math.PI;
    group.add(ouxiangSign);
  }

  // =========================================================================
  // 8. 东南百年「寿星柳」雕花青石栏杆护围 + 古树保护铭牌 + 庭院石灯笼
  // =========================================================================
  {
    const sx = 18, sz = 15, sr = 2.65;
    const fencePts = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      fencePts.push([sx + Math.cos(a) * sr, sz + Math.sin(a) * sr]);
    }
    addCarvedStoneBalustrade(groundKit, fencePts, 0, 0.90);
    // 栏杆轻度周边围挡碰撞（中心树干 y=5.5 处完全净空，符合古树检测！）
    addWorldSolidBox(sx - sr - 0.15, 0, sz - sr - 0.15, sx + sr + 0.15, 0.95, sz - sr + 0.15);
    addWorldSolidBox(sx - sr - 0.15, 0, sz + sr - 0.15, sx + sr + 0.15, 0.95, sz + sr + 0.15);

    const shouxingSign = createSignboard({
      title: '寿星柳', subtitle: '古树 37010200556', width: 2.2, height: 0.95,
      bgColor: '#1d3b2a', borderColor: '#b59d5c', textColor: '#f2f0e4', seal: '',
    });
    shouxingSign.position.set(sx - sr - 0.32, 1.38, sz);
    shouxingSign.rotation.y = -Math.PI / 2;
    rootGroup.add(shouxingSign);
  }

  // 典雅庭院六角青石灯笼（点缀西渡口、南门前与名士轩前，白昼古朴、入夜生辉）
  const lanternSpots = [
    [-29.5, 11.2], [-29.5, 17.2], // 西码头入口引路
    [-16.5, -2.5], [-16.5, 3.5],  // 西向望历下亭中轴
    [-4.8, 14.5],  [5.8, 14.5],   // 历下亭南庭院
    [-4.6, -21.5], [5.6, -21.5],  // 名士轩前广场
  ];
  for (const [lx, lz] of lanternSpots) {
    addStoneGardenLantern(kit, glowKit, lx, 0, lz);
    addSolidBox(lx - 0.35, 0, lz - 0.35, lx + 0.35, 2.5, lz + 0.35);
  }

  // =========================================================================
  // 9. 组装网格、惰性冬季屋面积雪层、碰撞注册与品茗坐席
  // =========================================================================
  const groundMesh = new THREE.Mesh(groundKit.geometry(), solidMat);
  groundMesh.castShadow = false;
  groundMesh.receiveShadow = true;
  rootGroup.add(groundMesh);

  const archMesh = new THREE.Mesh(kit.geometry(), solidMat);
  archMesh.castShadow = true;
  archMesh.receiveShadow = true;
  group.add(archMesh);

  const glowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.35,
    metalness: 0.08,
    emissive: new THREE.Color(0xff9f38),
    emissiveIntensity: 0.10,
  });
  const glowMesh = new THREE.Mesh(glowKit.geometry(), glowMat);
  glowMesh.castShadow = false;
  glowMesh.receiveShadow = false;
  group.add(glowMesh);

  const windowGlowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.28,
    metalness: 0.12,
    emissive: new THREE.Color(0xffb44c),
    emissiveIntensity: 0,
  });
  const windowMesh = new THREE.Mesh(windowKit.geometry(), windowGlowMat);
  windowMesh.castShadow = false;
  windowMesh.receiveShadow = true;
  group.add(windowMesh);

  group.add(glassGroup);

  // 惰性冬季屋面积雪（严格贴合所有举折弧面青瓦屋顶，共享 SNOW_MAT 自动合批！）
  const snowMesh = createLazySnowMesh(() => {
    const sk = new ArchMeshKit();
    for (let i = 0; i < snowRecords.length; i++) {
      const [p0, p1, p2, p3, upN] = snowRecords[i];
      const c = hash(p0[0] * 1.7 + p0[2] * 2.3, i, 7) < 0.5 ? 0xf6faff : 0xe9f2fc;
      sk.pushQuad(p0, p1, p2, p3, c, 1.0, upN);
    }
    return sk.geometry();
  });
  group.add(snowMesh);
  snowMeshes.push(snowMesh);

  // 历下亭全岛露天庭院石板与码头冬季积雪覆盖层（避开建筑内部地坪，与全湖雪景融为一体）
  const groundSnowMesh = createLazySnowMesh(() => {
    const gsk = new ArchMeshKit();
    const { ox, oz, rotY } = LIXIA_COURTYARD_TRANSFORM;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    for (let i = 0; i < groundSnowCells.length; i++) {
      const [x, z] = groundSnowCells[i];
      const dx = x + 0.5 - ox;
      const dz = z + 0.5 - oz;
      const lx = dx * cosR - dz * sinR;
      const lz = dx * sinR + dz * cosR;
      // 避开历下亭八角亭心、名士轩、蔚蓝轩与御碑亭室内地坪，仅覆盖露天庭院与石阶岸畔
      const inMainPavilion = Math.hypot(lx, lz) < 5.6;
      const inMingshi = lx >= -9.8 && lx <= 9.8 && lz >= -25.2 && lz <= -16.8;
      const inWeilan = lx >= -24.5 && lx <= -16.5 && lz >= -15.5 && lz <= 6.5;
      const inStele = Math.hypot(lx + 10.5, lz - 13.0) < 4.5;
      if (inMainPavilion || inMingshi || inWeilan || inStele) continue;
      const c = hash(x * 1.9, z * 2.3, 11) < 0.5 ? 0xf2f8ff : 0xe3eef9;
      gsk.pushQuad([x, 0.045, z], [x, 0.045, z + 1], [x + 1, 0.045, z + 1], [x + 1, 0.045, z], c, 1.0, [0, 1, 0]);
    }
    return gsk.geometry();
  });
  rootGroup.add(groundSnowMesh);
  snowMeshes.push(groundSnowMesh);

  // 视觉微抬 +0.04m 消除岛面铺装与 ISLAND 草地顶面 (y=3.0) 的共面深度闪烁
  rootGroup.position.set(0, 3.04, 0);
  collider.registerVox(groundVox, 0, 3, 0);

  // 保留历下亭内南侧石鼓凳 E 键品茗观湖交互点（精确贴合石鼓凳顶面，零卡模！）
  if (!skipMainPavilion) {
    const { ox, oz, rotY } = LIXIA_COURTYARD_TRANSFORM;
    collider.addSeat({
      id: 'seat_lixia_pavilion',
      type: 'stool',
      label: '🍵 按 E 键在「历下亭」古石凳坐下品茗观湖',
      x: ox + 3.0 * Math.sin(rotY),
      y: 4.08,
      z: oz + 3.0 * Math.cos(rotY),
      yaw: rotY,
      interactRadius: 5.8,
    });
  }

  return { group: rootGroup, glowMat, windowGlowMat };
}
