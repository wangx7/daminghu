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

  /** 米制实心圆柱 / 多边形柱（sides=0 为圆形，sides=6 为六角形，支持 hex 或 (ix,iy,iz)=>hex 回调） */
  mCylinder(cx, y0, cz, rBot, rTop, h, hexOrFn, sides = 0) {
    const u = this.unit;
    const iy0 = this.toIdx(y0);
    const iy1 = Math.max(iy0, this.toIdx(y0 + h) - 1);
    const maxR = Math.max(rBot, rTop);
    const rCells = Math.ceil(maxR / u) + 1;
    const icx = this.toIdx(cx), icz = this.toIdx(cz);
    const steps = Math.max(1, iy1 - iy0 + 1);
    const isFn = typeof hexOrFn === 'function';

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
          if (inside) {
            const c = isFn ? hexOrFn(icx + dx, iy, icz + dz) : hexOrFn;
            if (c != null) this.set(icx + dx, iy, icz + dz, c);
          }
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
    tileA = 0x56606b,
    tileB = 0x454e58,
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
    tileA = 0x56606b,
    tileB = 0x454e58,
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
 * 轻量精细装饰几何合并器（精确米制/厘米级细件，100% 兼容引擎顶点色、GLB 量化管线与静态合批）
 * 专用于 0.25~0.35m 体素无法表达的纤巧构件：步步锦花窗棂条、镂空几何挂落、雀替、细红木桥栏、
 * 落地玻璃格扇、异形漏窗、石灯笼、廊下宫灯、竹丛与修剪灌木球。
 */
export class DecorBuilder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.idx = [];
    this.vc = 0;
    this._colorCache = new Map();
  }

  _rgb(hex) {
    let rgb = this._colorCache.get(hex);
    if (!rgb) {
      _col.setHex(hex);
      rgb = [_col.r, _col.g, _col.b];
      this._colorCache.set(hex, rgb);
    }
    return rgb;
  }

  /** 添加一个带方向面明暗的精细轴对齐长方体（默认剔除底面 -Y，悬空件可通过 withBottom=true 保留） */
  box(x0, y0, z0, x1, y1, z1, hex, jitter = 0.0, withBottom = false) {
    const ax0 = Math.min(x0, x1), ax1 = Math.max(x0, x1);
    const ay0 = Math.min(y0, y1), ay1 = Math.max(y0, y1);
    const az0 = Math.min(z0, z1), az1 = Math.max(z0, z1);
    if (ax1 - ax0 < 1e-4 || ay1 - ay0 < 1e-4 || az1 - az0 < 1e-4) return this;
    const rgb = this._rgb(hex);
    const j = jitter > 0 ? 1 + (hash(ax0 * 11.3 + ay0 * 5.7, az0 * 13.1) - 0.5) * 2 * jitter : 1;
    const faces = [
      // +X
      [[ax1, ay0, az1], [ax1, ay0, az0], [ax1, ay1, az0], [ax1, ay1, az1], 1, 0, 0, FACE_SHADE[0]],
      // -X
      [[ax0, ay0, az0], [ax0, ay0, az1], [ax0, ay1, az1], [ax0, ay1, az0], -1, 0, 0, FACE_SHADE[1]],
      // +Y
      [[ax0, ay1, az1], [ax1, ay1, az1], [ax1, ay1, az0], [ax0, ay1, az0], 0, 1, 0, FACE_SHADE[2]],
      // +Z
      [[ax0, ay0, az1], [ax1, ay0, az1], [ax1, ay1, az1], [ax0, ay1, az1], 0, 0, 1, FACE_SHADE[4]],
      // -Z
      [[ax1, ay0, az0], [ax0, ay0, az0], [ax0, ay1, az0], [ax1, ay1, az0], 0, 0, -1, FACE_SHADE[5]],
    ];
    if (withBottom) {
      faces.push([[ax0, ay0, az0], [ax1, ay0, az0], [ax1, ay0, az1], [ax0, ay0, az1], 0, -1, 0, FACE_SHADE[3]]);
    }
    for (const f of faces) {
      const base = this.vc;
      const gain = f[7] * j;
      const r = Math.min(1, rgb[0] * gain);
      const g = Math.min(1, rgb[1] * gain);
      const b = Math.min(1, rgb[2] * gain);
      for (let i = 0; i < 4; i++) {
        const p = f[i];
        this.pos.push(p[0], p[1], p[2]);
        this.nor.push(f[4], f[5], f[6]);
        this.col.push(r, g, b);
      }
      this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      this.vc += 4;
    }
    return this;
  }

  /** 添加任意两点间的棱柱细杆（超细杆自动 3 棱省 25% 顶点，粗杆保持 4 棱） */
  rod(p0, p1, radius, hex, sides = 4) {
    const useSides = (radius <= 0.048 && sides >= 4) ? 3 : sides;
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return this;
    const ux = dx / len, uy = dy / len, uz = dz / len;
    let ax = 0, ay = 1, az = 0;
    if (Math.abs(uy) > 0.92) { ax = 1; ay = 0; az = 0; }
    let vx = uy * az - uz * ay, vy = uz * ax - ux * az, vz = ux * ay - uy * ax;
    const vl = Math.hypot(vx, vy, vz) || 1;
    vx /= vl; vy /= vl; vz /= vl;
    const wx = uy * vz - uz * vy, wy = uz * vx - ux * vz, wz = ux * vy - uy * vx;

    const rgb = this._rgb(hex);
    const ring0 = [], ring1 = [];
    for (let i = 0; i < useSides; i++) {
      const a = (i / useSides) * Math.PI * 2 + Math.PI / useSides;
      const ca = Math.cos(a) * radius, sa = Math.sin(a) * radius;
      const ox = vx * ca + wx * sa, oy = vy * ca + wy * sa, oz = vz * ca + wz * sa;
      ring0.push([p0[0] + ox, p0[1] + oy, p0[2] + oz]);
      ring1.push([p1[0] + ox, p1[1] + oy, p1[2] + oz]);
    }
    for (let i = 0; i < useSides; i++) {
      const j = (i + 1) % useSides;
      const a0 = ring0[i], a1 = ring0[j], b1 = ring1[j], b0 = ring1[i];
      const e1x = a1[0] - a0[0], e1y = a1[1] - a0[1], e1z = a1[2] - a0[2];
      const e2x = b0[0] - a0[0], e2y = b0[1] - a0[1], e2z = b0[2] - a0[2];
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const shade = 0.88 + 0.14 * Math.max(0, ny) + 0.04 * nx;
      const base = this.vc;
      for (const p of [a0, a1, b1, b0]) {
        this.pos.push(p[0], p[1], p[2]);
        this.nor.push(nx, ny, nz);
        this.col.push(
          Math.min(1, rgb[0] * shade),
          Math.min(1, rgb[1] * shade),
          Math.min(1, rgb[2] * shade),
        );
      }
      this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      this.vc += 4;
    }
    return this;
  }

  /** 添加竖直多棱圆柱/圆台（用于纤细廊柱、石柱础、石灯笼、宝顶） */
  cylinder(cx, y0, cz, rBot, rTop, h, hex, sides = 8) {
    if (h < 1e-4) return this;
    const rgb = this._rgb(hex);
    const y1 = y0 + h;
    const bot = [], top = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      bot.push([cx + ca * rBot, y0, cz + sa * rBot]);
      top.push([cx + ca * rTop, y1, cz + sa * rTop]);
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const a0 = bot[i], a1 = bot[j], b1 = top[j], b0 = top[i];
      const midA = ((i + 0.5) / sides) * Math.PI * 2;
      const nx = Math.cos(midA), nz = Math.sin(midA);
      const shade = 0.90 + 0.06 * nx + 0.05 * nz;
      const base = this.vc;
      for (const p of [a0, a1, b1, b0]) {
        this.pos.push(p[0], p[1], p[2]);
        this.nor.push(nx, 0, nz);
        this.col.push(
          Math.min(1, rgb[0] * shade),
          Math.min(1, rgb[1] * shade),
          Math.min(1, rgb[2] * shade),
        );
      }
      this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      this.vc += 4;
    }
    // 顶盖
    if (rTop > 1e-3) {
      const cIdx = this.vc;
      const sTop = FACE_SHADE[2];
      this.pos.push(cx, y1, cz);
      this.nor.push(0, 1, 0);
      this.col.push(Math.min(1, rgb[0] * sTop), Math.min(1, rgb[1] * sTop), Math.min(1, rgb[2] * sTop));
      this.vc++;
      for (let i = 0; i < sides; i++) {
        this.pos.push(top[i][0], top[i][1], top[i][2]);
        this.nor.push(0, 1, 0);
        this.col.push(Math.min(1, rgb[0] * sTop), Math.min(1, rgb[1] * sTop), Math.min(1, rgb[2] * sTop));
        this.vc++;
      }
      for (let i = 0; i < sides; i++) {
        this.idx.push(cIdx, cIdx + 1 + ((i + 1) % sides), cIdx + 1 + i);
      }
    }
    return this;
  }

  /**
   * 精致透空步步锦红木花窗（对照东门 01/02 实景：折角青砖外框 + 纤细 3.5cm 红木回字步步锦棂条）
   */
  stepWindow({
    x, z, y0, y1, span,
    axis = 'z',
    frameHex = 0x5d646b,
    muntinHex = 0x7e211c,
    depth = 0.24,
    muntinThick = 0.058,
  }) {
    const half = span * 0.5;
    const h = y1 - y0;
    const cy = (y0 + y1) * 0.5;
    const ft = 0.095;             // 青砖外框宽度
    const mt = muntinThick;       // 清晰可读的朱红木棂厚度（不再细成黑丝）
    const md = Math.max(0.08, depth * 0.42); // 红木棂条进深，正侧面都能显色
    const put = (u0, v0, u1, v1, thickD, hex) => {
      if (axis === 'z') {
        this.box(x - thickD * 0.5, v0, z + u0, x + thickD * 0.5, v1, z + u1, hex);
      } else {
        this.box(x + u0, v0, z - thickD * 0.5, x + u1, v1, z + thickD * 0.5, hex);
      }
    };
    // 四边青砖外框（精准紧凑，省去多余角块）
    put(-half, y0, half, y0 + ft, depth, frameHex);
    put(-half, y1 - ft, half, y1, depth, frameHex);
    put(-half, y0, -half + ft, y1, depth, frameHex);
    put(half - ft, y0, half, y1, depth, frameHex);
    // 内圈红木套框
    const iu = half - ft - 0.02;
    const iy0 = y0 + ft + 0.02;
    const iy1 = y1 - ft - 0.02;
    put(-iu, iy0, iu, iy0 + mt, md, muntinHex);
    put(-iu, iy1 - mt, iu, iy1, md, muntinHex);
    put(-iu, iy0, -iu + mt, iy1, md, muntinHex);
    put(iu - mt, iy0, iu, iy1, md, muntinHex);
    // 步步锦纵横主棂（三竖两横，清晰通透且仅 13 盒/窗）
    const uStep = iu * 0.46;
    const vStep = (iy1 - iy0) * 0.28;
    for (const u of [-uStep, 0, uStep]) {
      put(u - mt * 0.5, iy0, u + mt * 0.5, iy1, md, muntinHex);
    }
    for (const v of [cy - vStep, cy + vStep]) {
      put(-iu, v - mt * 0.5, iu, v + mt * 0.5, md, muntinHex);
    }
    void h;
    return this;
  }

  /**
   * 镂空几何挂落 + 柱头雀替（通长横框 + 按开间镂空细竖棂，极省三角面且透空感十足）
   */
  gualuo({
    x0, z0, x1, z1, y0, y1,
    axis = 'z',
    frameHex = 0x761e19,
    accentHex = 0x267458,
    bayStep = 2.4,
    skipFn = null,
  }) {
    const len = axis === 'z' ? Math.abs(z1 - z0) : Math.abs(x1 - x0);
    const start = axis === 'z' ? Math.min(z0, z1) : Math.min(x0, x1);
    const end = start + len;
    const fixed = axis === 'z' ? (x0 + x1) * 0.5 : (z0 + z1) * 0.5;
    const bays = Math.max(1, Math.round(len / bayStep));
    const t = 0.036;
    const d = 0.055;
    const put = (u0, v0, u1, v1, hex) => {
      if (axis === 'z') this.box(fixed - d * 0.5, v0, u0, fixed + d * 0.5, v1, u1, hex);
      else this.box(u0, v0, fixed - d * 0.5, u1, v1, fixed + d * 0.5, hex);
    };
    const my = (y0 + y1) * 0.5;
    if (!skipFn) {
      put(start + 0.08, y1 - t, end - 0.08, y1, frameHex);
      put(start + 0.08, y0, end - 0.08, y0 + t, accentHex);
      put(start + 0.08, my - t * 0.45, end - 0.08, my + t * 0.45, accentHex);
    }
    for (let i = 0; i < bays; i++) {
      const a = start + (len * i) / bays + 0.10;
      const b = start + (len * (i + 1)) / bays - 0.10;
      const mid = (a + b) * 0.5;
      if (skipFn && skipFn(mid)) continue;
      if (b - a < 0.25) continue;
      if (skipFn) {
        put(a, y1 - t, b, y1, frameHex);
        put(a, y0, b, y0 + t, accentHex);
        put(a + 0.06, my - t * 0.45, b - 0.06, my + t * 0.45, accentHex);
      }
      // 每开间居中细竖棂（与通长上下框、中横筋组成疏朗优雅的镂空花格）
      put(mid - t * 0.45, y0, mid + t * 0.45, y1, accentHex);
    }
    return this;
  }

  /**
   * 精致镂空汉白玉雕花栏杆（地栿 + 寻杖 + 柱头方望柱 + 镂空卡子花）
   */
  marbleRail({
    x0, z0, x1, z1, y0,
    height = 0.72,
    postStep = 2.0,
    stoneHex = 0xe8e3d8,
    shadowHex = 0xc9c2b4,
    gapRange = null,
  }) {
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) return this;
    const ux = dx / len, uz = dz / len;
    const bays = Math.max(1, Math.round(len / postStep));
    for (let i = 0; i <= bays; i++) {
      const t = i / bays;
      if (gapRange && t > gapRange[0] + 0.01 && t < gapRange[1] - 0.01) continue;
      const px = x0 + dx * t, pz = z0 + dz * t;
      // 望柱柱身 + 柱头
      this.box(px - 0.085, y0, pz - 0.085, px + 0.085, y0 + height + 0.08, pz + 0.085, stoneHex);
      this.box(px - 0.07, y0 + height + 0.08, pz - 0.07, px + 0.07, y0 + height + 0.18, pz + 0.07, shadowHex);
    }
    for (let i = 0; i < bays; i++) {
      const t0 = i / bays, t1 = (i + 1) / bays;
      const tm = (t0 + t1) * 0.5;
      if (gapRange && tm >= gapRange[0] && tm <= gapRange[1]) continue;
      const ax = x0 + dx * t0 + ux * 0.08, az = z0 + dz * t0 + uz * 0.08;
      const bx = x0 + dx * t1 - ux * 0.08, bz = z0 + dz * t1 - uz * 0.08;
      // 地栿 + 寻杖扶手 + 中腰横枋
      this.rod([ax, y0 + 0.07, az], [bx, y0 + 0.07, bz], 0.052, shadowHex, 4);
      this.rod([ax, y0 + height - 0.03, az], [bx, y0 + height - 0.03, bz], 0.048, stoneHex, 4);
      this.rod([ax, y0 + height * 0.50, az], [bx, y0 + height * 0.50, bz], 0.028, stoneHex, 4);
      // 对称镂空竖棂
      for (const f of [0.33, 0.67]) {
        const sx = ax + (bx - ax) * f, sz = az + (bz - az) * f;
        this.box(sx - 0.03, y0 + 0.08, sz - 0.03, sx + 0.03, y0 + height - 0.04, sz + 0.03, stoneHex);
      }
    }
    return this;
  }

  /**
   * 异形粉墙漏窗（紧凑六角/海棠/扇形青砖花框 + 十字细石棂，用于金丝榭西墙）
   */
  ornateWindow({ x, z, cy, r = 0.46, axis = 'z', frameHex = 0x565c63, innerHex = 0x878d94, shape = 'octagon' }) {
    const segs = shape === 'fan' ? 5 : 6;
    const pts = [];
    for (let i = 0; i < segs; i++) {
      const a = shape === 'fan'
        ? (-Math.PI * 0.12 + (i / (segs - 1)) * Math.PI * 1.24)
        : ((i / segs) * Math.PI * 2 + Math.PI / segs);
      const rad = shape === 'begonia' ? r * (0.86 + 0.16 * Math.cos(4 * a)) : r;
      const du = Math.cos(a) * rad, dv = Math.sin(a) * rad * 0.88;
      pts.push(axis === 'z' ? [x, cy + dv, z + du] : [x + du, cy + dv, z]);
    }
    const loopCount = shape === 'fan' ? segs - 1 : segs;
    for (let i = 0; i < loopCount; i++) {
      this.rod(pts[i], pts[(i + 1) % segs], 0.042, frameHex, 4);
    }
    // 十字中心石棂（仅 2 杆，清晰雅致）
    if (axis === 'z') {
      this.rod([x, cy - r * 0.72, z], [x, cy + r * 0.72, z], 0.022, innerHex, 4);
      this.rod([x, cy, z - r * 0.72], [x, cy, z + r * 0.72], 0.022, innerHex, 4);
    } else {
      this.rod([x, cy - r * 0.72, z], [x, cy + r * 0.72, z], 0.022, innerHex, 4);
      this.rod([x - r * 0.72, cy, z], [x + r * 0.72, cy, z], 0.022, innerHex, 4);
    }
    return this;
  }

  /** 古雅青石庭院石灯笼（紧凑 5 盒 + 夜游暖灯芯） */
  stoneLantern(cx, y0, cz, glowDecor = null, scale = 1.0) {
    const s = scale;
    this.box(cx - 0.25 * s, y0, cz - 0.25 * s, cx + 0.25 * s, y0 + 0.16 * s, cz + 0.25 * s, 0x8d887c);
    this.box(cx - 0.10 * s, y0 + 0.16 * s, cz - 0.10 * s, cx + 0.10 * s, y0 + 0.92 * s, cz + 0.10 * s, 0xa8a194);
    this.box(cx - 0.23 * s, y0 + 0.92 * s, cz - 0.23 * s, cx + 0.23 * s, y0 + 1.03 * s, cz + 0.23 * s, 0x9b9588);
    if (glowDecor) {
      glowDecor.box(cx - 0.11 * s, y0 + 1.04 * s, cz - 0.11 * s, cx + 0.11 * s, y0 + 1.35 * s, cz + 0.11 * s, 0xffd27d);
    }
    this.cylinder(cx, y0 + 1.36 * s, cz, 0.35 * s, 0.06 * s, 0.26 * s, 0x7e796e, 4);
    return this;
  }

  /** 廊下精致红木仿古宫灯（紧凑 4 盒 + 暖金灯芯） */
  palaceLantern(cx, yTop, cz, glowDecor = null) {
    this.box(cx - 0.02, yTop - 0.24, cz - 0.02, cx + 0.02, yTop, cz + 0.02, 0x4a241b);
    this.box(cx - 0.17, yTop - 0.30, cz - 0.17, cx + 0.17, yTop - 0.24, cz + 0.17, 0x6e1e18);
    this.box(cx - 0.15, yTop - 0.68, cz - 0.15, cx + 0.15, yTop - 0.62, cz + 0.15, 0x6e1e18);
    if (glowDecor) {
      glowDecor.box(cx - 0.11, yTop - 0.62, cz - 0.11, cx + 0.11, yTop - 0.30, cz + 0.11, 0xffd06e);
    }
    this.box(cx - 0.025, yTop - 0.82, cz - 0.025, cx + 0.025, yTop - 0.68, cz + 0.025, 0x9b241d);
    return this;
  }

  /** 优雅翠竹丛（3 根微倾细竹竿 + 2 簇竹叶，极轻省面） */
  bambooClump(cx, y0, cz, seed = 11, count = 3, maxH = 3.8) {
    const stemPal = [0x4c7c3e, 0x5c8f48, 0x3f6b35];
    const leafPal = [0x3d7a3b, 0x4f9147, 0x2f6430];
    const n = Math.min(count, 3);
    for (let i = 0; i < n; i++) {
      const a = hash(cx + i * 3.1, cz, seed) * Math.PI * 2;
      const dist = 0.15 + hash(cz, cx + i * 7.3, seed + 1) * 0.65;
      const bx = cx + Math.cos(a) * dist;
      const bz = cz + Math.sin(a) * dist;
      const h = maxH * (0.65 + hash(i, cx + cz, seed + 2) * 0.42);
      const leanX = Math.cos(a) * (0.28 + hash(i, seed, 3) * 0.42);
      const leanZ = Math.sin(a) * (0.28 + hash(i, seed, 4) * 0.42);
      this.rod([bx, y0, bz], [bx + leanX, y0 + h, bz + leanZ], 0.032, stemPal[i % stemPal.length], 4);
      for (let k = 0; k < 2; k++) {
        const f = 0.58 + k * 0.32;
        const lx = bx + leanX * f + (hash(i, k, seed + 5) - 0.5) * 0.34;
        const ly = y0 + h * f + (hash(k, i, seed + 6) - 0.5) * 0.16;
        const lz = bz + leanZ * f + (hash(i + k, seed, 7) - 0.5) * 0.34;
        const lr = 0.30 + hash(i * 2, k, seed + 8) * 0.16;
        this.box(lx - lr, ly - 0.08, lz - lr * 0.78, lx + lr, ly + 0.08, lz + lr * 0.78, leafPal[(i + k) % leafPal.length], 0.04);
      }
    }
    return this;
  }

  /** 修剪圆润的园林灌木球 / 假山缝隙绿植（紧凑 2 盒叠加，造型自然） */
  shrubBall(cx, y0, cz, rx = 0.55, ry = 0.48, rz = 0.55, hexA = 0x356c38, hexB = 0x4a8749) {
    this.box(cx - rx * 0.85, y0, cz - rz * 0.85, cx + rx * 0.85, y0 + ry * 0.62, cz + rz * 0.85, hexA);
    this.box(cx - rx * 0.58, y0 + ry * 0.58, cz - rz * 0.58, cx + rx * 0.58, y0 + ry, cz + rz * 0.58, hexB);
    return this;
  }

  geometry() {
    if (this.vc === 0) return null;
    const gOut = new THREE.BufferGeometry();
    gOut.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    gOut.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    gOut.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const idxOut = this.vc <= 65535 ? new Uint16Array(this.idx) : new Uint32Array(this.idx);
    gOut.setIndex(new THREE.BufferAttribute(idxOut, 1));
    gOut.computeBoundingSphere();
    return gOut;
  }

  mesh(material, name = 'decor-mesh') {
    const geo = this.geometry();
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
