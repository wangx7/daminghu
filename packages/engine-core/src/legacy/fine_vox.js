// 0.25m 精细次体素建造器（带 12 邻域环境光遮蔽 AO 的 2D 贪心网格合并，100% 兼容引擎顶点色与 GLB 量化管线）
import * as THREE from 'three';
import { hash } from './voxel/vox.js';

const SHIFT = 512;
const STRIDE = 1024;
const STRIDE2 = STRIDE * STRIDE;
const keyOf = (ix, iy, iz) => (ix + SHIFT) + (iy + SHIFT) * STRIDE + (iz + SHIFT) * STRIDE2;

const AO = [0.46, 0.66, 0.84, 1.0];
const FACE_SHADE = [
  0.94, // +X
  0.90, // -X
  1.06, // +Y
  0.78, // -Y
  0.98, // +Z
  0.87, // -Z
];

const _col = new THREE.Color();

/**
 * 0.25m（可配置）精细次体素体表构造器。
 * 局部世界单位：1 格 = unit 米（默认 0.25m）。
 */
export class FineVox {
  constructor(unit = 0.25) {
    this.unit = unit;
    this.m = new Map();
  }

  /** 将米制长度转为整数体素坐标 */
  toIdx(meters) {
    return Math.round(meters / this.unit);
  }

  /** 整数格设值 */
  set(ix, iy, iz, hex) {
    if (ix < -SHIFT || ix >= SHIFT || iy < -SHIFT || iy >= SHIFT || iz < -SHIFT || iz >= SHIFT) return this;
    this.m.set(keyOf(ix, iy, iz), hex);
    return this;
  }

  del(ix, iy, iz) {
    this.m.delete(keyOf(ix, iy, iz));
    return this;
  }

  has(ix, iy, iz) {
    return this.m.has(keyOf(ix, iy, iz));
  }

  get(ix, iy, iz) {
    return this.m.get(keyOf(ix, iy, iz));
  }

  /** 整数格长方体填充（支持 hex 数字或 (ix,iy,iz)=>hex 回调） */
  box(x0, y0, z0, x1, y1, z1, hexOrFn) {
    const ax0 = Math.min(x0, x1), ax1 = Math.max(x0, x1);
    const ay0 = Math.min(y0, y1), ay1 = Math.max(y0, y1);
    const az0 = Math.min(z0, z1), az1 = Math.max(z0, z1);
    const isFn = typeof hexOrFn === 'function';
    for (let z = az0; z <= az1; z++) {
      for (let y = ay0; y <= ay1; y++) {
        for (let x = ax0; x <= ax1; x++) {
          const c = isFn ? hexOrFn(x, y, z) : hexOrFn;
          if (c != null) this.set(x, y, z, c);
        }
      }
    }
    return this;
  }

  /** 米制盒体填充：[x0..x1] × [y0..y1] × [z0..z1]（半开区间右端取 -1，确保零间隙拼接） */
  mBox(x0, y0, z0, x1, y1, z1, hexOrFn) {
    const ax0 = Math.min(x0, x1), ax1 = Math.max(x0, x1);
    const ay0 = Math.min(y0, y1), ay1 = Math.max(y0, y1);
    const az0 = Math.min(z0, z1), az1 = Math.max(z0, z1);
    const ix0 = this.toIdx(ax0);
    const ix1 = Math.max(ix0, this.toIdx(ax1) - 1);
    const iy0 = this.toIdx(ay0);
    const iy1 = Math.max(iy0, this.toIdx(ay1) - 1);
    const iz0 = this.toIdx(az0);
    const iz1 = Math.max(iz0, this.toIdx(az1) - 1);
    return this.box(ix0, iy0, iz0, ix1, iy1, iz1, hexOrFn);
  }

  mDel(x0, y0, z0, x1, y1, z1) {
    const ax0 = Math.min(x0, x1), ax1 = Math.max(x0, x1);
    const ay0 = Math.min(y0, y1), ay1 = Math.max(y0, y1);
    const az0 = Math.min(z0, z1), az1 = Math.max(z0, z1);
    const ix0 = this.toIdx(ax0);
    const ix1 = Math.max(ix0, this.toIdx(ax1) - 1);
    const iy0 = this.toIdx(ay0);
    const iy1 = Math.max(iy0, this.toIdx(ay1) - 1);
    const iz0 = this.toIdx(az0);
    const iz1 = Math.max(iz0, this.toIdx(az1) - 1);
    for (let z = iz0; z <= iz1; z++) {
      for (let y = iy0; y <= iy1; y++) {
        for (let x = ix0; x <= ix1; x++) {
          this.del(x, y, z);
        }
      }
    }
    return this;
  }

  /** 米制实心圆柱 / 多边形柱（sides=0 为圆形，sides=6 为六角形） */
  mCylinder(cx, y0, cz, rBot, rTop, h, hex, sides = 0) {
    const u = this.unit;
    const iy0 = this.toIdx(y0);
    const iy1 = Math.max(iy0, this.toIdx(y0 + h) - 1);
    const maxR = Math.max(rBot, rTop);
    const rCells = Math.ceil(maxR / u) + 1;
    const icx = this.toIdx(cx), icz = this.toIdx(cz);
    const steps = Math.max(1, iy1 - iy0 + 1);

    for (let iy = iy0; iy <= iy1; iy++) {
      const t = steps > 1 ? (iy - iy0) / (steps - 1) : 0;
      const r = rBot + (rTop - rBot) * t;
      for (let dx = -rCells; dx <= rCells; dx++) {
        for (let dz = -rCells; dz <= rCells; dz++) {
          const wx = dx * u, wz = dz * u;
          let inside = false;
          if (sides === 6) {
            inside = Math.max(Math.abs(wx) * 0.8660254 + Math.abs(wz) * 0.5, Math.abs(wz)) <= r + u * 0.15;
          } else if (sides === 8) {
            inside = Math.max(Math.abs(wx), Math.abs(wz), (Math.abs(wx) + Math.abs(wz)) * 0.7071) <= r + u * 0.12;
          } else {
            inside = Math.hypot(wx, wz) <= r + u * 0.12;
          }
          if (inside) this.set(icx + dx, iy, icz + dz, hex);
        }
      }
    }
    return this;
  }

  /** 连接米制两点的细杆（用于斜撑、栏杆、垂脊） */
  mBeam(p0, p1, halfThickM, hex) {
    const dist = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    const steps = Math.max(2, Math.ceil(dist / (this.unit * 0.65)));
    const rad = Math.max(0, Math.round(halfThickM / this.unit) - 1);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ix = this.toIdx(p0[0] + (p1[0] - p0[0]) * t);
      const iy = this.toIdx(p0[1] + (p1[1] - p0[1]) * t);
      const iz = this.toIdx(p0[2] + (p1[2] - p0[2]) * t);
      if (rad <= 0) this.set(ix, iy, iz, hex);
      else this.box(ix - rad, iy - rad, iz - rad, ix + rad, iy + rad, iz + rad, hex);
    }
    return this;
  }

  /**
   * 0.25m 精细体素双坡屋面（含筒瓦垄凹凸、浅灰正脊/垂脊、硬山或歇山收坡）
   */
  pitchedRoof({
    x0, z0, x1, z1,
    eaveY, ridgeY,
    axis = 'x',
    tileA = 0x3b444d,
    tileB = 0x2d353d,
    ridgeHex = 0xc5bfb3,
    gableHex = null,
    eaveTrimHex = 0x234e41,
    hip = false,
    juanpeng = false,
    upturn = 0,
  }) {
    const u = this.unit;
    const ix0 = this.toIdx(x0), ix1 = Math.max(ix0, this.toIdx(x1) - 1);
    const iz0 = this.toIdx(z0), iz1 = Math.max(iz0, this.toIdx(z1) - 1);
    const iyEave = this.toIdx(eaveY);
    const iyRidge = Math.max(iyEave + 1, this.toIdx(ridgeY));
    const rise = iyRidge - iyEave;
    const cx = (ix0 + ix1) * 0.5;
    const cz = (iz0 + iz1) * 0.5;
    const halfSpan = axis === 'x' ? (iz1 - iz0) * 0.5 : (ix1 - ix0) * 0.5;
    const halfLen = axis === 'x' ? (ix1 - ix0) * 0.5 : (iz1 - iz0) * 0.5;

    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const dSpan = axis === 'x' ? Math.abs(iz - cz) : Math.abs(ix - cx);
        const dLen = axis === 'x' ? Math.abs(ix - cx) : Math.abs(iz - cz);
        const tSpan = Math.min(1, dSpan / Math.max(1, halfSpan));
        let h = rise * (1 - tSpan);
        if (hip) {
          const hipMargin = Math.max(2, halfSpan * 0.72);
          const dEnd = Math.max(0, dLen - (halfLen - hipMargin));
          if (dEnd > 0) {
            const hEnd = rise * Math.max(0, 1 - dEnd / hipMargin);
            h = Math.min(h, hEnd);
          }
        }
        if (juanpeng && h > rise - 1.5) {
          h = rise - 1.2;
        }
        const iySurf = iyEave + Math.round(h);
        const isRidge = !juanpeng && dSpan < 0.75 && (!hip || dLen <= Math.max(1, halfLen - halfSpan * 0.72));
        const isEndVerge = !hip && (axis === 'x' ? (ix === ix0 || ix === ix1) : (iz === iz0 || iz === iz1));
        const isTileBand = (iySurf & 1) === 0;

        // 实心底瓦衬板 1 格 + 按阶梯层高交替瓦色（沿屋脊整条贪心合并，兼顾 0.25m 体素质感与紧凑三角数）
        this.set(ix, iySurf, iz, isEndVerge ? ridgeHex : (isTileBand ? tileA : tileB));
        if (iySurf > iyEave) this.set(ix, iySurf - 1, iz, tileB);
        if (isRidge) {
          this.set(ix, iySurf + 1, iz, ridgeHex);
          if (upturn > 0 && dLen > halfLen - 1.5) {
            this.set(ix, iySurf + 2, iz, ridgeHex);
          }
        }
        // 檐口椽头彩画装饰条
        if (eaveTrimHex != null && dSpan >= halfSpan - 1.0 && iySurf >= iyEave) {
          this.set(ix, iyEave - 1, iz, eaveTrimHex);
        }
        // 硬山山花三角砖墙填充
        if (gableHex != null && !hip && (axis === 'x' ? (ix === ix0 + 1 || ix === ix1 - 1) : (iz === iz0 + 1 || iz === iz1 - 1))) {
          for (let gy = iyEave; gy < iySurf; gy++) {
            this.set(ix, gy, iz, gableHex);
          }
        }
      }
    }
    void u;
    return this;
  }

  /**
   * 0.25m 精细体素攒尖亭凹曲瓦顶（sides=4 四角，sides=6 六角，含垂脊、翘角与葫芦宝顶）
   */
  polygonRoof({
    cx, cz, eaveY, apexY, rEave,
    sides = 6,
    rotOffset = 0,
    tileA = 0x3b444d,
    tileB = 0x2c333b,
    ridgeHex = 0xc5bfb3,
    finialHex = 0xdfd8ca,
    upturn = 0.3,
  }) {
    const u = this.unit;
    const icx = this.toIdx(cx), icz = this.toIdx(cz);
    const iyEave = this.toIdx(eaveY);
    const iyApex = Math.max(iyEave + 2, this.toIdx(apexY));
    const rise = iyApex - iyEave;
    const rCells = Math.ceil(rEave / u) + 1;
    const upCells = Math.round(upturn / u);

    for (let dx = -rCells; dx <= rCells; dx++) {
      for (let dz = -rCells; dz <= rCells; dz++) {
        const wx = dx * u, wz = dz * u;
        const dist = Math.hypot(wx, wz);
        let ang = Math.atan2(wz, wx) - rotOffset;
        while (ang < 0) ang += Math.PI * 2;
        const sector = (Math.PI * 2) / sides;
        const halfSec = sector * 0.5;
        const localAng = (ang % sector) - halfSec;
        const apothem = rEave * Math.cos(halfSec);
        const edgeDist = dist * Math.cos(localAng);
        if (edgeDist > apothem + u * 0.2) continue;

        const t = Math.min(1, edgeDist / Math.max(0.2, apothem)); // 0=中心, 1=檐边
        const s = 1 - t; // 0=檐边, 1=顶心
        // 凹曲古建屋脊曲线 + 角部轻微起翘
        const cornerFactor = Math.pow(Math.abs(localAng) / halfSec, 2);
        const cornerLift = upCells * cornerFactor * (t > 0.65 ? (t - 0.65) / 0.35 : 0);
        const iySurf = iyEave + Math.round(rise * (s * s * 0.48 + s * 0.52) + cornerLift);

        const isHipRidge = Math.abs(Math.abs(localAng) - halfSec) * dist < u * 0.85;
        const isRib = (Math.round((localAng * dist) / u) & 1) === 0;
        const hex = isHipRidge ? ridgeHex : (isRib ? tileA : tileB);
        this.set(icx + dx, iySurf, icz + dz, hex);
        if (iySurf > iyEave) this.set(icx + dx, iySurf - 1, icz + dz, tileB);
        if (isHipRidge) {
          this.set(icx + dx, iySurf + 1, icz + dz, ridgeHex);
          if (t > 0.88 && upCells > 0) this.set(icx + dx, iySurf + 2, icz + dz, ridgeHex);
        }
      }
    }
    // 葫芦宝顶
    this.mCylinder(cx, apexY, cz, 0.34, 0.24, 0.26, finialHex);
    this.mCylinder(cx, apexY + 0.26, cz, 0.24, 0.08, 0.42, finialHex);
    this.mCylinder(cx, apexY + 0.68, cz, 0.12, 0.05, 0.22, finialHex);
    return this;
  }

  /**
   * 0.25m 精细体素单孔圆弧条石拱桥（拱下完全镂空见活水，含拱券石与细木栏杆）
   */
  archBridge({
    cx, cz, span, archSpan, width,
    baseY = 0, archRise = 1.8, deckApexY = 3.0,
    axis = 'x',
    stoneA = 0xd2cbc0,
    stoneB = 0xb5aea0,
    capHex = 0xe8e4da,
    railHex = null,
    railHeight = 0.78,
    postStep = 2.0,
  }) {
    const u = this.unit;
    const icx = this.toIdx(cx), icz = this.toIdx(cz);
    const halfSpan = Math.round((span * 0.5) / u);
    const halfArch = Math.round((archSpan * 0.5) / u);
    const halfW = Math.round((width * 0.5) / u);
    const iyBase = this.toIdx(baseY);
    const iyBot = this.toIdx(baseY - 1.8);
    const iyApex = this.toIdx(deckApexY);
    const riseCells = Math.round(archRise / u);

    for (let d = -halfSpan; d <= halfSpan; d++) {
      const nd = Math.abs(d) / Math.max(1, halfSpan);
      const iyDeck = iyBase + Math.round((iyApex - iyBase) * Math.cos(nd * Math.PI * 0.5));
      const inArch = Math.abs(d) <= halfArch;
      const archRatio = Math.min(1, Math.abs(d) / Math.max(1, halfArch));
      const iyArch = inArch
        ? iyBase + Math.round(riseCells * Math.sqrt(Math.max(0, 1 - archRatio * archRatio)))
        : iyBot;

      for (let w = -halfW; w <= halfW; w++) {
        const ix = axis === 'x' ? icx + d : icx + w;
        const iz = axis === 'x' ? icz + w : icz + d;
        const isSide = Math.abs(w) === halfW;
        for (let iy = iyArch; iy <= iyDeck; iy++) {
          let hex = ((Math.abs(d) >> 1) & 1) ? stoneA : stoneB;
          if (iy === iyDeck) hex = capHex;
          else if (inArch && isSide && iy <= iyArch + 1) hex = ((Math.abs(d) & 1) ? capHex : stoneB);
          this.set(ix, iy, iz, hex);
        }
        // 低石沿（无栏杆时）
        if (railHex == null && isSide) {
          this.set(ix, iyDeck + 1, iz, capHex);
        }
      }
    }

    // 石望柱 + 细朱红木栏杆
    if (railHex != null) {
      const postGap = Math.max(4, Math.round(postStep / u));
      const railCells = Math.max(2, Math.round(railHeight / u));
      const r1 = Math.max(1, Math.round(railCells * 0.45));
      const r2 = railCells;
      for (const s of [-1, 1]) {
        const rw = s * halfW;
        for (let d = -halfSpan; d <= halfSpan; d++) {
          const nd = Math.abs(d) / Math.max(1, halfSpan);
          const iyDeck = iyBase + Math.round((iyApex - iyBase) * Math.cos(nd * Math.PI * 0.5));
          const ix = axis === 'x' ? icx + d : icx + rw;
          const iz = axis === 'x' ? icz + rw : icz + d;
          const isPost = Math.abs(d) === halfSpan || ((d + halfSpan) % postGap === 0);
          if (isPost) {
            this.box(ix, iyDeck + 1, iz, ix, iyDeck + railCells + 1, iz, capHex);
          } else {
            this.set(ix, iyDeck + r1, iz, railHex);
            this.set(ix, iyDeck + r2, iz, railHex);
          }
        }
      }
    }
    return this;
  }

  /**
   * 0.25m 精细体素瘦透太湖石叠山（三维扰动 + 真实掏孔挑崖，绝非平板块！）
   */
  taihuRockery(peaks, palette = [0xc4beb2, 0xa8a296, 0x898379], seed = 17) {
    const u = this.unit;
    for (const p of peaks) {
      const cx = this.toIdx(p.x);
      const cz = this.toIdx(p.z);
      const iy0 = this.toIdx(p.y0 ?? 0);
      const rx = Math.max(2, Math.round(p.rx / u));
      const rz = Math.max(2, Math.round(p.rz / u));
      const h = Math.max(3, Math.round(p.h / u));

      for (let dx = -rx; dx <= rx; dx++) {
        for (let dz = -rz; dz <= rz; dz++) {
          const d = Math.hypot(dx / rx, dz / rz);
          if (d > 1.05) continue;
          const flute = Math.sin(dx * 0.85 + seed) * 0.16 + Math.cos(dz * 0.9 - seed) * 0.16;
          const n = (hash(cx + dx, cz + dz, seed) - 0.5) * 0.35;
          const colH = Math.round(h * Math.max(0, 1 - d * 0.76 + flute + n));
          if (colH <= 0) continue;

          for (let dy = 0; dy <= colH; dy++) {
            // 瘦透太湖石平滑雕琢外腰孔窍（避免内部孤立碎空腔导致网格碎片化）
            if (dy >= 3 && dy < colH - 2 && d > 0.42) {
              const carve = Math.sin(dx * 0.9 + dy * 0.5 + seed) + Math.cos(dz * 0.9 - dy * 0.4);
              if (carve > 1.35) continue;
            }
            const band = Math.floor(dy / 3);
            const hex = palette[band % palette.length];
            this.set(cx + dx, iy0 + dy, cz + dz, hex);
          }
        }
      }
    }
    return this;
  }

  /**
   * 0.25m 精细体素透空步步锦红木花窗（青灰石框 + 错落红木棂条）
   */
  latticeWindow({
    x, z, y0, y1, span,
    axis = 'z',
    frameHex = 0x565c63,
    muntinHex = 0x7c1f1b,
  }) {
    const ix = this.toIdx(x);
    const iz = this.toIdx(z);
    const iy0 = this.toIdx(y0);
    const iy1 = Math.max(iy0 + 3, this.toIdx(y1) - 1);
    const half = Math.max(2, Math.round((span * 0.5) / this.unit));

    if (axis === 'z') {
      const z0 = iz - half, z1 = iz + half;
      this.box(ix, iy0, z0, ix, iy0, z1, frameHex);
      this.box(ix, iy1, z0, ix, iy1, z1, frameHex);
      this.box(ix, iy0, z0, ix, iy1, z0, frameHex);
      this.box(ix, iy0, z1, ix, iy1, z1, frameHex);
      const my = Math.round((iy0 + iy1) * 0.5);
      for (let gz = z0 + 1; gz <= z1 - 1; gz++) {
        for (let gy = iy0 + 1; gy <= iy1 - 1; gy++) {
          const isOuterRing = gy === iy0 + 1 || gy === iy1 - 1 || gz === z0 + 1 || gz === z1 - 1;
          const isCross = gy === my || gz === iz;
          if (isOuterRing || isCross) this.set(ix, gy, gz, muntinHex);
        }
      }
    } else {
      const x0 = ix - half, x1 = ix + half;
      this.box(x0, iy0, iz, x1, iy0, iz, frameHex);
      this.box(x0, iy1, iz, x1, iy1, iz, frameHex);
      this.box(x0, iy0, iz, x0, iy1, iz, frameHex);
      this.box(x1, iy0, iz, x1, iy1, iz, frameHex);
      const my = Math.round((iy0 + iy1) * 0.5);
      for (let gx = x0 + 1; gx <= x1 - 1; gx++) {
        for (let gy = iy0 + 1; gy <= iy1 - 1; gy++) {
          const isOuterRing = gy === iy0 + 1 || gy === iy1 - 1 || gx === x0 + 1 || gx === x1 - 1;
          const isCross = gy === my || gx === ix;
          if (isOuterRing || isCross) this.set(gx, gy, iz, muntinHex);
        }
      }
    }
    return this;
  }

  /**
   * 0.25m 精细体素镂空汉白玉石栏杆（地栿 + 间隔方望柱 + 寻杖横栏）
   */
  marbleBalustrade({
    x0, z0, x1, z1, baseY,
    height = 0.75,
    postStep = 2.0,
    stoneHex = 0xe8e4da,
    darkHex = 0xcfc9bd,
    gapRange = null,
  }) {
    const u = this.unit;
    const iyBase = this.toIdx(baseY);
    const hCells = Math.max(2, Math.round(height / u));
    const len = Math.hypot(x1 - x0, z1 - z0);
    const totalSteps = Math.max(1, Math.round(len / u));
    const postEvery = Math.max(3, Math.round(postStep / u));

    for (let s = 0; s <= totalSteps; s++) {
      const t = s / totalSteps;
      if (gapRange && t >= gapRange[0] && t <= gapRange[1]) continue;
      const ix = this.toIdx(x0 + (x1 - x0) * t);
      const iz = this.toIdx(z0 + (z1 - z0) * t);
      const isPost = s === 0 || s === totalSteps || (s % postEvery === 0);
      if (isPost) {
        this.box(ix, iyBase, iz, ix, iyBase + hCells, iz, stoneHex);
      } else {
        this.set(ix, iyBase, iz, darkHex);
        this.set(ix, iyBase + hCells - 1, iz, stoneHex);
      }
    }
    return this;
  }

  /**
   * 生成配套 0.25m 精细体素冬雪帽（覆盖 minMetersY 以上朝天屋顶/太湖石面）
   */
  buildSnowVox(minMetersY = 1.0, allowFn = null, snowHex = 0xf0f6fc) {
    const snow = new FineVox(this.unit);
    const minIy = this.toIdx(minMetersY);
    for (const [k, hex] of this.m) {
      const ix = (k % STRIDE) - SHIFT;
      const iy = (Math.floor(k / STRIDE) % STRIDE) - SHIFT;
      const iz = Math.floor(k / STRIDE2) - SHIFT;
      if (iy < minIy) continue;
      if (this.has(ix, iy + 1, iz)) continue;
      if (allowFn && !allowFn(hex, ix, iy, iz)) continue;
      snow.set(ix, iy + 1, iz, snowHex);
    }
    return snow;
  }

  /**
   * 保留 12 邻域平滑 AO 的 2D 贪心网格合并，生成紧凑 BufferGeometry
   */
  geometry(jitter = 0.015, excludeVox = null) {
    const count = this.m.size;
    if (count === 0) return null;

    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    for (const k of this.m.keys()) {
      const x = (k % STRIDE) - SHIFT;
      const y = (Math.floor(k / STRIDE) % STRIDE) - SHIFT;
      const z = Math.floor(k / STRIDE2) - SHIFT;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }

    const px = maxX - minX + 3;
    const py = maxY - minY + 3;
    const pz = maxZ - minZ + 3;
    const pxy = px * py;
    const vol = px * py * pz;
    const ox = 1 - minX;
    const oy = 1 - minY;
    const oz = 1 - minZ;

    // 紧致三维数组（存 hex + 1，0 代表空），支持极速 6 邻域 + 12 角 AO 查询
    const grid = new Uint32Array(vol);
    const skip = excludeVox && excludeVox.m.size > 0 ? new Uint8Array(vol) : null;
    for (const [k, hex] of this.m) {
      const x = (k % STRIDE) - SHIFT;
      const y = (Math.floor(k / STRIDE) % STRIDE) - SHIFT;
      const z = Math.floor(k / STRIDE2) - SHIFT;
      const idx = (x + ox) + (y + oy) * px + (z + oz) * pxy;
      grid[idx] = (hex >>> 0) + 1;
      if (skip && excludeVox.has(x, y, z)) skip[idx] = 1;
    }

    const pos = [];
    const nor = [];
    const col = [];
    const indices = [];
    let vertCount = 0;

    const u = this.unit;
    const colCache = new Map();
    const getRgb = (hex) => {
      let rgb = colCache.get(hex);
      if (!rgb) {
        _col.setHex(hex);
        rgb = [_col.r, _col.g, _col.b];
        colCache.set(hex, rgb);
      }
      return rgb;
    };

    const dims = [px, py, pz];
    const strides = [1, px, pxy];
    const mins = [minX - 1, minY - 1, minZ - 1];

    // 对 6 个朝向逐切片做保 AO 贪心合并
    for (let axis = 0; axis < 3; axis++) {
      const uAxis = axis === 0 ? 1 : (axis === 1 ? 2 : 0);
      const vAxis = axis === 0 ? 2 : (axis === 1 ? 0 : 1);
      const sA = strides[axis], sU = strides[uAxis], sV = strides[vAxis];
      const nA = dims[axis], nU = dims[uAxis], nV = dims[vAxis];
      const sliceSize = nU * nV;

      const maskHex = new Uint32Array(sliceSize);
      const maskAo = new Uint16Array(sliceSize);
      const maskFlip = new Uint8Array(sliceSize);

      for (const dir of [1, -1]) {
        const shade = FACE_SHADE[axis * 2 + (dir > 0 ? 0 : 1)];
        const nrx = axis === 0 ? dir : 0;
        const nry = axis === 1 ? dir : 0;
        const nrz = axis === 2 ? dir : 0;

        for (let a = 1; a < nA - 1; a++) {
          const sliceCoord = (mins[axis] + a + (dir > 0 ? 1 : 0)) * u;
          if (axis === 1 && dir === -1 && (sliceCoord <= -0.5 || excludeVox != null)) continue;
          maskHex.fill(0);
          let hasAny = false;
          const sliceOff = a * sA;
          const qOff = dir > 0 ? sA : -sA;

          for (let iv = 1; iv < nV - 1; iv++) {
            const vOff = sliceOff + iv * sV;
            for (let iu = 1; iu < nU - 1; iu++) {
              const idx = vOff + iu * sU;
              const val = grid[idx];
              if (val === 0 || (skip && skip[idx] === 1)) continue;
              const qIdx = idx + qOff;
              if (grid[qIdx] !== 0) continue;

              // 计算该露面 4 个角点对应的 AO 等级（0..3）
              let aoPack = 0;
              let aoSum02 = 0, aoSum13 = 0;
              for (let c = 0; c < 4; c++) {
                const du = (c === 1 || c === 2) ? 1 : -1;
                const dv = (c === 2 || c === 3) ? 1 : -1;
                const s1 = grid[qIdx + du * sU] !== 0 ? 1 : 0;
                const s2 = grid[qIdx + dv * sV] !== 0 ? 1 : 0;
                const s3 = grid[qIdx + du * sU + dv * sV] !== 0 ? 1 : 0;
                const k = (s1 && s2) ? 0 : 3 - (s1 + s2 + s3);
                aoPack |= (k << (c * 2));
                if (c === 0 || c === 2) aoSum02 += k;
                else aoSum13 += k;
              }
              const mIdx = iv * nU + iu;
              maskHex[mIdx] = val;
              maskAo[mIdx] = aoPack;
              maskFlip[mIdx] = aoSum02 < aoSum13 ? 1 : 0;
              hasAny = true;
            }
          }

          if (!hasAny) continue;

          // 2D 贪心扩展合并矩形
          for (let iv = 1; iv < nV - 1; iv++) {
            for (let iu = 1; iu < nU - 1; iu++) {
              const mIdx = iv * nU + iu;
              const val = maskHex[mIdx];
              if (val === 0) continue;
              const ao = maskAo[mIdx];
              const flip = maskFlip[mIdx];

              let w = 1;
              while (iu + w < nU - 1 && maskHex[mIdx + w] === val && maskAo[mIdx + w] === ao) w++;

              let h = 1;
              outer: while (iv + h < nV - 1) {
                const rowBase = (iv + h) * nU + iu;
                for (let k = 0; k < w; k++) {
                  if (maskHex[rowBase + k] !== val || maskAo[rowBase + k] !== ao) break outer;
                }
                h++;
              }

              // 清空已合并区域
              for (let dh = 0; dh < h; dh++) {
                const rowBase = (iv + dh) * nU + iu;
                for (let k = 0; k < w; k++) maskHex[rowBase + k] = 0;
              }

              // 输出该合并矩形的 4 个顶点（沿 u, v, a 计算精确世界米制坐标）
              const hex = val - 1;
              const rgb = getRgb(hex);
              const coordA = (mins[axis] + a + (dir > 0 ? 1 : 0)) * u;
              const coordU0 = (mins[uAxis] + iu) * u;
              const coordU1 = (mins[uAxis] + iu + w) * u;
              const coordV0 = (mins[vAxis] + iv) * u;
              const coordV1 = (mins[vAxis] + iv + h) * u;
              const j = jitter > 0 ? 1 + (hash(coordU0 * 3.1 + coordA * 7.7, coordV0 * 5.3) - 0.5) * 2 * jitter : 1;

              const base = vertCount;
              const cornersUV = [
                [coordU0, coordV0],
                [coordU1, coordV0],
                [coordU1, coordV1],
                [coordU0, coordV1],
              ];
              for (let c = 0; c < 4; c++) {
                const cu = cornersUV[c][0], cv = cornersUV[c][1];
                let pxOut, pyOut, pzOut;
                if (axis === 0) { pxOut = coordA; pyOut = cu; pzOut = cv; }
                else if (axis === 1) { pxOut = cv; pyOut = coordA; pzOut = cu; }
                else { pxOut = cu; pyOut = cv; pzOut = coordA; }

                const mAo = AO[(ao >> (c * 2)) & 3];
                const gain = shade * j * mAo;
                pos.push(pxOut, pyOut, pzOut);
                nor.push(nrx, nry, nrz);
                col.push(
                  Math.min(1, rgb[0] * gain),
                  Math.min(1, rgb[1] * (gain * 0.97 + 0.03 * mAo)),
                  Math.min(1, rgb[2] * (gain * 0.90 + 0.10 * mAo)),
                );
              }
              if (dir > 0) {
                if (flip) indices.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
                else indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
              } else {
                if (flip) indices.push(base, base + 3, base + 1, base + 3, base + 2, base + 1);
                else indices.push(base + 3, base + 2, base, base + 2, base + 1, base);
              }
              vertCount += 4;
            }
          }
        }
      }
    }

    if (vertCount === 0) return null;
    const gOut = new THREE.BufferGeometry();
    gOut.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    gOut.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    gOut.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const idxOut = vertCount <= 65535 ? new Uint16Array(indices) : new Uint32Array(indices);
    gOut.setIndex(new THREE.BufferAttribute(idxOut, 1));
    gOut.computeBoundingSphere();
    return gOut;
  }

  mesh(material, jitter = 0.015, excludeVox = null, name = 'fine-vox') {
    const geo = this.geometry(jitter, excludeVox);
    if (!geo) return null;
    const m = new THREE.Mesh(geo, material);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
}

/**
 * 以局部坐标注册世界轴对齐碰撞盒（(ox, oy, oz) 为子组世界基准原点）
 */
export function registerBox(collider, ox, oy, oz, x0, y0, z0, x1, y1, z1) {
  collider.addBoxVolume(
    ox + Math.min(x0, x1),
    oy + Math.min(y0, y1),
    oz + Math.min(z0, z1),
    ox + Math.max(x0, x1),
    oy + Math.max(y0, y1),
    oz + Math.max(z0, z1),
  );
}
