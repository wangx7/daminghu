import * as THREE from 'three';
import { CHECKERS_CORNER_META, CHECKERS_HOLES } from '../engines/checkersEngine';
import type { DdzCard, PokerSuit } from '../engines/doudizhuEngine';
import { MJ_TILE_META } from '../engines/mahjongEngine';
import type { TabletopSettlementSummary } from './types';

/**
 * 3D 棋牌共享纹理缓存池（按需生成、跨局复用、零重复绘制；Node 无 DOM 环境下安全回退）
 */
const textureCache = new Map<string, THREE.CanvasTexture>();

function getOrCreateTexture(
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  pixelArt = false,
): THREE.CanvasTexture | null {
  const cached = textureCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (pixelArt) {
    ctx.imageSmoothingEnabled = false;
  }

  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = pixelArt ? 8 : 4;
  if (pixelArt) {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  tex.needsUpdate = true;
  (tex.userData as { keepAlive?: boolean }).keepAlive = true;
  textureCache.set(key, tex);
  return tex;
}

// ============================================================================
// 整数网格像素微雕绘图工具（体素像素原语 + 阴刻书法像素量化）
// ============================================================================

const S = 6; // 每逻辑像素对应 6×6 Canvas 像素，兼顾颗粒感与斜视抗锯齿

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x) * S, Math.round(y) * S, Math.round(w) * S, Math.round(h) * S);
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  rows: readonly string[],
  palette: Record<string, string>,
  shadowColor?: string,
) {
  if (shadowColor) {
    ctx.fillStyle = shadowColor;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        if (ch !== '.' && ch !== ' ') {
          ctx.fillRect((ox + c) * S, (oy + r + 1) * S, S, S);
        }
      }
    }
  }
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      const col = palette[ch];
      if (col) {
        ctx.fillStyle = col;
        ctx.fillRect((ox + c) * S, (oy + r) * S, S, S);
      }
    }
  }
}

/** 将加粗楷体/宋体在离屏像素格量化为带阴刻槽影与高光棱的立体像素书法 */
function stampPixelCalligraphy(
  ctx: CanvasRenderingContext2D,
  char: string,
  ox: number,
  oy: number,
  gw: number,
  gh: number,
  fontPx: number,
  color: string,
  shadowColor: string,
  highlightColor?: string,
) {
  if (typeof document === 'undefined') return;
  const tmp = document.createElement('canvas');
  tmp.width = gw;
  tmp.height = gh;
  const tctx = tmp.getContext('2d');
  if (!tctx) return;
  tctx.clearRect(0, 0, gw, gh);
  tctx.fillStyle = '#000000';
  tctx.textAlign = 'center';
  tctx.textBaseline = 'middle';
  tctx.font = `900 ${fontPx}px "STKaiti", "KaiTi", "Songti SC", "PingFang SC", serif`;
  tctx.fillText(char, gw / 2, gh / 2 + 1, gw - 2);

  const img = tctx.getImageData(0, 0, gw, gh).data;
  const mask = new Uint8Array(gw * gh);
  let litCount = 0;
  for (let i = 0; i < gw * gh; i++) {
    if (img[i * 4 + 3] >= 96) {
      mask[i] = 1;
      litCount++;
    }
  }
  if (litCount < 4) {
    for (let i = 0; i < gw * gh; i++) {
      if (img[i * 4 + 3] >= 55) mask[i] = 1;
    }
  }

  // 1. 阴刻下移一格阴影
  ctx.fillStyle = shadowColor;
  for (let y = 0; y < gh - 1; y++) {
    for (let x = 0; x < gw; x++) {
      if (mask[y * gw + x] && !mask[(y + 1) * gw + x]) {
        ctx.fillRect((ox + x) * S, (oy + y + 1) * S, S, S);
      }
    }
  }
  // 2. 汉字像素本体
  ctx.fillStyle = color;
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      if (mask[y * gw + x]) {
        ctx.fillRect((ox + x) * S, (oy + y) * S, S, S);
      }
    }
  }
  // 3. 顶边高光棱（增强石刻/木雕质感）
  if (highlightColor) {
    ctx.fillStyle = highlightColor;
    for (let y = 1; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        if (mask[y * gw + x] && !mask[(y - 1) * gw + x]) {
          ctx.fillRect((ox + x) * S, (oy + y) * S, S, S);
        }
      }
    }
  }
}

/** 绘制像素风回纹角框（四角折角 + 细双框） */
function drawPixelFretFrame(
  ctx: CanvasRenderingContext2D,
  gw: number,
  gh: number,
  outerCol: string,
  innerCol: string,
  inset = 1,
) {
  const x0 = inset;
  const y0 = inset;
  const x1 = gw - 1 - inset;
  const y1 = gh - 1 - inset;

  // 外细框
  px(ctx, x0, y0, x1 - x0 + 1, 1, outerCol);
  px(ctx, x0, y1, x1 - x0 + 1, 1, outerCol);
  px(ctx, x0, y0, 1, y1 - y0 + 1, outerCol);
  px(ctx, x1, y0, 1, y1 - y0 + 1, outerCol);

  // 内框（四角留空做国风折角）
  const ix0 = x0 + 2;
  const iy0 = y0 + 2;
  const ix1 = x1 - 2;
  const iy1 = y1 - 2;
  px(ctx, ix0 + 2, iy0, ix1 - ix0 - 3, 1, innerCol);
  px(ctx, ix0 + 2, iy1, ix1 - ix0 - 3, 1, innerCol);
  px(ctx, ix0, iy0 + 2, 1, iy1 - iy0 - 3, innerCol);
  px(ctx, ix1, iy0 + 2, 1, iy1 - iy0 - 3, innerCol);

  // 四角小回纹点缀
  for (const [cx, cy] of [
    [x0 + 1, y0 + 1],
    [x1 - 2, y0 + 1],
    [x0 + 1, y1 - 2],
    [x1 - 2, y1 - 2],
  ]) {
    px(ctx, cx, cy, 2, 2, outerCol);
  }
}

// 5×8 高辨识度像素数字与字母（用于扑克角标 & 麻将/斗兽阶位）
const PIXEL_FONT_5X8: Record<string, readonly string[]> = {
  '1': ['.###.', '..##.', '.###.', '..##.', '..##.', '..##.', '..##.', '#####'],
  '2': ['.###.', '#...#', '....#', '..##.', '.#...', '#....', '#...#', '#####'],
  '3': ['.###.', '#...#', '....#', '..##.', '....#', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '#...#', '.###.'],
  '7': ['#####', '#...#', '....#', '...#.', '..#..', '..#..', '..#..', '..#..'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '...#.', '.##..'],
  A: ['..#..', '.#.#.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  J: ['..###', '....#', '....#', '....#', '....#', '#...#', '#...#', '.###.'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#....', '#####'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#', '#...#'],
  // 专版紧凑 '10'（7×8 宽，确保 20 张叠放时完全落在露出的 32% 左缘内！）
  '10': ['.#..##.', '##.#..#', '.#.#..#', '.#.#..#', '.#.#..#', '.#.#..#', '.#.#..#', '###.##.'],
  // 极简小号 4×6 数字（麻将左上角辅助角标）
  s1: ['.#..', '##..', '.#..', '.#..', '###.', '....'],
  s2: ['###.', '..#.', '###.', '#...', '###.', '....'],
  s3: ['###.', '..#.', '.##.', '..#.', '###.', '....'],
  s4: ['#.#.', '#.#.', '###.', '..#.', '..#.', '....'],
  s5: ['###.', '#...', '###.', '..#.', '###.', '....'],
  s6: ['###.', '#...', '###.', '#.#.', '###.', '....'],
  s7: ['###.', '..#.', '.#..', '.#..', '.#..', '....'],
  s8: ['###.', '#.#.', '###.', '#.#.', '###.', '....'],
  s9: ['###.', '#.#.', '###.', '..#.', '###.', '....'],
  '★': ['..#..', '..#..', '#####', '.###.', '.#.#.', '#...#'],
};

function drawPixelGlyph(
  ctx: CanvasRenderingContext2D,
  glyph: string,
  ox: number,
  oy: number,
  color: string,
  shadowColor?: string,
) {
  const rows = PIXEL_FONT_5X8[glyph];
  if (!rows) return;
  drawSprite(ctx, ox, oy, rows, { '#': color }, shadowColor);
}

// ============================================================================
// 1. 狮虎兽（4×4 斗兽暗棋）：朱砂/青花阶位浮雕明牌 & 乌檀鎏金「暗」字盲背
// ============================================================================

function drawOrnateCornerFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  outerCol: string,
  innerCol: string,
) {
  ctx.strokeStyle = outerCol;
  ctx.lineWidth = 7;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  ctx.strokeStyle = innerCol;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(21, 21, w - 42, h - 42);

  // 四角回纹金角
  const corner = 24;
  ctx.strokeStyle = outerCol;
  ctx.lineWidth = 4;
  for (const [cx, cy, sx, sy] of [
    [16, 16, 1, 1],
    [w - 16, 16, -1, 1],
    [16, h - 16, 1, -1],
    [w - 16, h - 16, -1, -1],
  ]) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + sy * corner);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + sx * corner, cy);
    ctx.stroke();
  }
}

function drawOctagonWatermark(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, stroke: string) {
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

export function getJunglePieceTexture(side: 'red' | 'blue', name: string, rank?: number) {
  return getOrCreateTexture(`jungle2:${side}:${name}:${rank ?? 0}`, 256, 256, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const bg = ctx.createRadialGradient(cx - 18, cy - 22, 16, cx, cy, 155);
    if (side === 'red') {
      bg.addColorStop(0, '#c8282b');
      bg.addColorStop(0.65, '#971c20');
      bg.addColorStop(1, '#5e0f14');
    } else {
      bg.addColorStop(0, '#2563c2');
      bg.addColorStop(0.65, '#16458c');
      bg.addColorStop(1, '#0d2654');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 淡雅八角印章暗纹
    drawOctagonWatermark(ctx, cx, cy + 4, 82, side === 'red' ? 'rgba(255, 224, 154, 0.22)' : 'rgba(186, 230, 253, 0.24)');
    drawOctagonWatermark(ctx, cx, cy + 4, 68, side === 'red' ? 'rgba(255, 224, 154, 0.13)' : 'rgba(186, 230, 253, 0.15)');

    drawOrnateCornerFrame(
      ctx,
      w,
      h,
      side === 'red' ? '#facc15' : '#93c5fd',
      side === 'red' ? 'rgba(254, 240, 138, 0.55)' : 'rgba(224, 242, 254, 0.6)',
    );

    // 左上角阶位徽章（8~1，一眼识别食物链大小）
    if (typeof rank === 'number' && rank >= 1 && rank <= 8) {
      ctx.save();
      ctx.fillStyle = side === 'red' ? 'rgba(69, 10, 10, 0.85)' : 'rgba(12, 30, 68, 0.88)';
      ctx.strokeStyle = side === 'red' ? '#fde047' : '#bae6fd';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(46, 46, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = side === 'red' ? '#fef08a' : '#e0f2fe';
      ctx.font = '900 28px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(rank), 46, 47);

      // 1 阶灵鼠右上角特标「克象」金印
      if (rank === 1) {
        roundRectPath(ctx, w - 92, 26, 66, 30, 10);
        ctx.fillStyle = 'rgba(234, 179, 8, 0.92)';
        ctx.fill();
        ctx.fillStyle = '#451a03';
        ctx.font = '900 20px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText('克象', w - 59, 42);
      }
      ctx.restore();
    }

    // 居中超大浮雕楷体汉字（带深槽阴影与亮金/玉白本体）
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 142px "STKaiti", "KaiTi", "Songti SC", "PingFang SC", serif';
    ctx.fillStyle = 'rgba(10, 8, 18, 0.55)';
    ctx.fillText(name, cx + 3, cy + 14);
    ctx.fillStyle = side === 'red' ? '#fff9e6' : '#f0f9ff';
    ctx.fillText(name, cx, cy + 9);
  });
}

export function getJungleMysteryBackTexture() {
  return getOrCreateTexture('jungle3:back:beast_emblem', 384, 384, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    // 深沉乌檀木纹底色
    const bg = ctx.createRadialGradient(cx, cy - 14, 18, cx, cy, 240);
    bg.addColorStop(0, '#3a291f');
    bg.addColorStop(0.58, '#261a14');
    bg.addColorStop(1, '#140d0a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 柔和国风祥云菱纹底饰
    ctx.strokeStyle = 'rgba(218, 175, 92, 0.14)';
    ctx.lineWidth = 2;
    for (let i = -w; i < w * 2; i += 34) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h, h);
      ctx.moveTo(i + h, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
    }

    // 外双框与四角鎏金祥云折角
    drawOrnateCornerFrame(ctx, w, h, '#dfb15b', 'rgba(244, 211, 134, 0.48)');

    // 八方位瑞兽花瓣放射纹章
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i / 8) * Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(0, -124);
      ctx.quadraticCurveTo(22, -104, 0, -82);
      ctx.quadraticCurveTo(-22, -104, 0, -124);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? 'rgba(234, 179, 8, 0.28)' : 'rgba(245, 158, 11, 0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // 中心雕金双环瑞兽印盘
    ctx.save();
    ctx.fillStyle = 'rgba(24, 14, 10, 0.86)';
    ctx.beginPath();
    ctx.arc(cx, cy, 88, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e5bd6c';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.45)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 独特花纹中的雅致鎏金「兽」字纹章
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 108px "STKaiti", "KaiTi", "Songti SC", "PingFang SC", serif';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
    ctx.fillText('兽', cx + 3, cy + 9);
    const goldGrad = ctx.createLinearGradient(cx, cy - 54, cx, cy + 54);
    goldGrad.addColorStop(0, '#fef9c3');
    goldGrad.addColorStop(0.5, '#facc15');
    goldGrad.addColorStop(1, '#c89128');
    ctx.fillStyle = goldGrad;
    ctx.fillText('兽', cx, cy + 5);
  });
}

/** 2B. 中国象棋「將」字立体悬浮光印纹理 */
export function getXiangqiCheckSealTexture(): THREE.CanvasTexture | null {
  return getOrCreateTexture('xq:check_seal', 192, 192, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, 90);
    g.addColorStop(0, 'rgba(239, 68, 68, 0.96)');
    g.addColorStop(0.65, 'rgba(185, 28, 28, 0.88)');
    g.addColorStop(1, 'rgba(127, 29, 29, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 92, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 70, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.font = '900 84px "STKaiti", "KaiTi", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('將', cx, cy + 4);
  });
}

/** 2. 中国象棋 3D 檀木棋盘顶面纹理（高清楚河汉界 + 九宫斜线 + 14 处兵炮星位 + 路数坐标） */
export function getXiangqiBoardTexture(): THREE.CanvasTexture | null {
  return getOrCreateTexture('xq:board2', 1024, 1152, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#f1d8a5');
    bg.addColorStop(0.5, '#e2bc7b');
    bg.addColorStop(1, '#d1a159');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(120, 72, 24, 0.08)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 42; i++) {
      const y = (i / 42) * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.35, y + Math.sin(i) * 14, w * 0.7, y - Math.cos(i) * 14, w, y);
      ctx.stroke();
    }

    const padX = w / 10;
    const padY = h / 11;
    const cellW = (w - padX * 2) / 8;
    const cellH = (h - padY * 2) / 9;

    // 淡雅水波楚河底带
    ctx.fillStyle = 'rgba(120, 72, 24, 0.065)';
    ctx.fillRect(padX, padY + 4 * cellH, w - padX * 2, cellH);

    ctx.strokeStyle = '#5c3317';
    ctx.lineWidth = 10;
    ctx.strokeRect(padX - 24, padY - 24, w - padX * 2 + 48, h - padY * 2 + 48);
    ctx.lineWidth = 4;
    ctx.strokeRect(padX - 10, padY - 10, w - padX * 2 + 20, h - padY * 2 + 20);

    ctx.strokeStyle = '#4a2511';
    ctx.lineWidth = 4.2;
    for (let r = 0; r < 10; r++) {
      const y = padY + r * cellH;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(w - padX, y);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(padX, padY);
    ctx.lineTo(padX, h - padY);
    ctx.moveTo(w - padX, padY);
    ctx.lineTo(w - padX, h - padY);
    ctx.stroke();

    for (let c = 1; c <= 7; c++) {
      const x = padX + c * cellW;
      ctx.beginPath();
      ctx.moveTo(x, padY);
      ctx.lineTo(x, padY + 4 * cellH);
      ctx.moveTo(x, padY + 5 * cellH);
      ctx.lineTo(x, h - padY);
      ctx.stroke();
    }

    const drawCross = (r0: number) => {
      const x0 = padX + 3 * cellW;
      const x1 = padX + 5 * cellW;
      const y0 = padY + r0 * cellH;
      const y1 = padY + (r0 + 2) * cellH;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.moveTo(x1, y0);
      ctx.lineTo(x0, y1);
      ctx.stroke();
    };
    drawCross(0);
    drawCross(7);

    // 14 处标准炮位 & 兵/卒位直角星标
    const drawStarMark = (r: number, c: number) => {
      const cx = padX + c * cellW;
      const cy = padY + r * cellH;
      const g = 9;
      const len = 18;
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = '#4a2511';
      for (const sx of [-1, 1]) {
        if (c === 0 && sx < 0) continue;
        if (c === 8 && sx > 0) continue;
        for (const sy of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(cx + sx * (g + len), cy + sy * g);
          ctx.lineTo(cx + sx * g, cy + sy * g);
          ctx.lineTo(cx + sx * g, cy + sy * (g + len));
          ctx.stroke();
        }
      }
    };
    for (const [r, c] of [
      [2, 1], [2, 7], [7, 1], [7, 7],
      [3, 0], [3, 2], [3, 4], [3, 6], [3, 8],
      [6, 0], [6, 2], [6, 4], [6, 6], [6, 8],
    ]) {
      drawStarMark(r, c);
    }

    // 楚河 · 汉界
    ctx.fillStyle = '#5c2e14';
    ctx.font = '900 58px "STKaiti", "KaiTi", "PingFang SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const riverY = padY + 4.5 * cellH;
    ctx.fillText('楚  河', padX + 2 * cellW, riverY);
    ctx.fillText('汉  界', padX + 6 * cellW, riverY);

    // 红黑路数坐标刻度（红方右起一~九，黑方左起1~9）
    const redFiles = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
    ctx.fillStyle = 'rgba(92, 46, 20, 0.72)';
    ctx.font = '700 26px "STKaiti", "KaiTi", "PingFang SC", serif';
    for (let c = 0; c < 9; c++) {
      const x = padX + c * cellW;
      ctx.fillText(String(c + 1), x, padY - 52);
      ctx.fillText(redFiles[c], x, h - padY + 54);
    }
  });
}

/** 3. 中国象棋 3D 雕刻木棋子顶面纹理（双环阴刻 + 楷体浮雕） */
export function getXiangqiPieceTexture(side: 'red' | 'black', label: string): THREE.CanvasTexture | null {
  return getOrCreateTexture(`xq2:${side}:${label}`, 192, 192, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const grad = ctx.createRadialGradient(cx - 22, cy - 26, 8, cx, cy, 94);
    grad.addColorStop(0, '#fffdf5');
    grad.addColorStop(0.65, '#f0d9ad');
    grad.addColorStop(1, '#c69a57');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 94, 0, Math.PI * 2);
    ctx.fill();

    // 细腻木纹同心浅圈
    ctx.strokeStyle = 'rgba(130, 82, 32, 0.1)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.stroke();

    const ink = side === 'red' ? '#b91c1c' : '#111827';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 84, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, 74, 0, Math.PI * 2);
    ctx.stroke();

    // 浅刻槽高光 + 醒目楷体字
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 106px "STKaiti", "KaiTi", "Songti SC", "PingFang SC", serif';
    ctx.fillStyle = 'rgba(255, 250, 235, 0.85)';
    ctx.fillText(label, cx + 1.5, cy + 7.5);
    ctx.fillStyle = ink;
    ctx.fillText(label, cx, cy + 5);
  });
}

/** 4. 五子棋 3D 榧木棋盘 15×15 顶面纹理（带外粗框 + A-O / 1-15 淡墨坐标） */
export function getGomokuBoardTexture(): THREE.CanvasTexture | null {
  return getOrCreateTexture('gm:board2', 1024, 1024, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#efd08e');
    bg.addColorStop(0.5, '#e0b464');
    bg.addColorStop(1, '#c99646');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(110, 68, 22, 0.08)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 40; i++) {
      const y = (i / 40) * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.35, y + Math.sin(i * 0.7) * 10, w * 0.7, y - Math.cos(i * 0.5) * 10, w, y);
      ctx.stroke();
    }

    const pad = w / 16;
    const step = (w - pad * 2) / 14;
    ctx.strokeStyle = '#3b2410';
    for (let i = 0; i < 15; i++) {
      const p = pad + i * step;
      ctx.lineWidth = i === 0 || i === 14 ? 5 : 3;
      ctx.beginPath();
      ctx.moveTo(pad, p);
      ctx.lineTo(w - pad, p);
      ctx.moveTo(p, pad);
      ctx.lineTo(p, h - pad);
      ctx.stroke();
    }

    // 五星位（四角星 + 天元）
    ctx.fillStyle = '#2a1608';
    for (const [r, c] of [[3, 3], [3, 11], [7, 7], [11, 3], [11, 11]]) {
      ctx.beginPath();
      ctx.arc(pad + c * step, pad + r * step, r === 7 ? 9.5 : 8, 0, Math.PI * 2);
      ctx.fill();
    }

    // 外缘淡墨坐标（A..O & 15..1）
    ctx.fillStyle = 'rgba(59, 36, 16, 0.65)';
    ctx.font = '700 22px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 15; i++) {
      const p = pad + i * step;
      const colChar = String.fromCharCode(65 + i);
      const rowLabel = String(15 - i);
      ctx.fillText(colChar, p, pad * 0.42);
      ctx.fillText(colChar, p, h - pad * 0.42);
      ctx.fillText(rowLabel, pad * 0.42, p);
      ctx.fillText(rowLabel, w - pad * 0.42, p);
    }
  });
}

/** 4B. 中国跳棋 3D 六芒星盘顶面纹理（六色半透明三角阵营 + 121 孔六向连线网格 + 湖心莲徽） */
export function getCheckersBoardTexture(): THREE.CanvasTexture | null {
  return getOrCreateTexture('ck:board2', 1024, 1024, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const DISC_R = 1.66;
    const HEX_SCALE = 0.195;
    const toPx = (pxVal: number, pyVal: number): [number, number] => [
      cx + ((pxVal * HEX_SCALE) / DISC_R) * (w * 0.5),
      cy + ((pyVal * HEX_SCALE) / DISC_R) * (h * 0.5),
    ];

    // 深邃夜蓝星盘底色
    const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, w * 0.5);
    bg.addColorStop(0, '#1e2c4a');
    bg.addColorStop(0.62, '#141f36');
    bg.addColorStop(1, '#0c1324');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 外缘双圈鎏金刻度环
    ctx.strokeStyle = 'rgba(244, 196, 78, 0.45)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.482, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(244, 196, 78, 0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.458, 0, Math.PI * 2);
    ctx.stroke();

    // 六色星角三角形底色区域（根据各角 10 孔凸包顶点绘制）
    for (let corner = 0; corner < 6; corner++) {
      const choles = CHECKERS_HOLES.filter((hole) => hole.corner === corner);
      if (choles.length < 3) continue;
      // 找离中心最远的尖端与最靠近中心的两端角点
      const sorted = choles.slice().sort((a, b) => (b.px * b.px + b.py * b.py) - (a.px * a.px + a.py * a.py));
      const tip = sorted[0];
      const baseHoles = choles
        .slice()
        .sort((a, b) => (a.px * tip.px + a.py * tip.py) - (b.px * tip.px + b.py * tip.py))
        .slice(0, 4);
      let leftBase = baseHoles[0];
      let rightBase = baseHoles[0];
      let minCross = Infinity;
      let maxCross = -Infinity;
      for (const bh of baseHoles) {
        const cross = tip.px * bh.py - tip.py * bh.px;
        if (cross < minCross) {
          minCross = cross;
          leftBase = bh;
        }
        if (cross > maxCross) {
          maxCross = cross;
          rightBase = bh;
        }
      }

      const [tx, ty] = toPx(tip.px * 1.07, tip.py * 1.07);
      const [lx, ly] = toPx(leftBase.px * 1.04 - (tip.px - leftBase.px) * 0.1, leftBase.py * 1.04 - (tip.py - leftBase.py) * 0.1);
      const [rx, ry] = toPx(rightBase.px * 1.04 - (tip.px - rightBase.px) * 0.1, rightBase.py * 1.04 - (tip.py - rightBase.py) * 0.1);

      const meta = CHECKERS_CORNER_META[corner];
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(lx, ly);
      ctx.lineTo(rx, ry);
      ctx.closePath();
      ctx.fillStyle = `${meta.color}36`;
      ctx.fill();
      ctx.strokeStyle = `${meta.color}aa`;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();
    }

    // 中心六边形微光底纹 + 湖心莲花淡徽
    ctx.save();
    ctx.strokeStyle = 'rgba(244, 196, 78, 0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.11, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * 34, cy + Math.sin(a) * 34, 24, 11, a, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.16)';
      ctx.stroke();
    }
    ctx.restore();

    // 绘制 121 孔之间所有相邻 6 方向清晰连线（便于玩家一眼看清直线跳路！）
    const keyMap = new Map<string, number>();
    for (const hole of CHECKERS_HOLES) keyMap.set(`${hole.q},${hole.r}`, hole.id);
    const halfDirs: Array<[number, number]> = [[1, 0], [0, 1], [1, -1]];
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
    ctx.lineWidth = 2.6;
    for (const hole of CHECKERS_HOLES) {
      const [x0, y0] = toPx(hole.px, hole.py);
      for (const [dq, dr] of halfDirs) {
        const nid = keyMap.get(`${hole.q + dq},${hole.r + dr}`);
        if (nid === undefined) continue;
        const nb = CHECKERS_HOLES[nid];
        const [x1, y1] = toPx(nb.px, nb.py);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }
  });
}

// ============================================================================
// 5. 斗地主：大明湖国风像素扑克（四花色切面像素 + 少侠/荷仙/冕王 + 银蛟金龙 + 超然青花背）
// ============================================================================

const SUIT_SMALL_SPRITES: Record<Exclude<PokerSuit, 'joker'>, readonly string[]> = {
  '♠': [
    '....#....',
    '...###...',
    '..##L##..',
    '.##LLL##.',
    '#########',
    '###D#D###',
    '.#..#..#.',
    '...###...',
    '..#####..',
  ],
  '♥': [
    '.##...##.',
    '#LL#.#LL#',
    '#L#####L#',
    '#########',
    '####D####',
    '.#######.',
    '..#####..',
    '...###...',
    '....#....',
  ],
  '♣': [
    '...###...',
    '..##L##..',
    '..#####..',
    '.#..#..#.',
    '###D#D###',
    '#########',
    '.#..#..#.',
    '...###...',
    '..#####..',
  ],
  '♦': [
    '....#....',
    '...#L#...',
    '..##L##..',
    '.##LLL##.',
    '#########',
    '.##DDD##.',
    '..##D##..',
    '...#D#...',
    '....#....',
  ],
};

const SUIT_LARGE_SPRITES: Record<Exclude<PokerSuit, 'joker'>, readonly string[]> = {
  '♠': [
    '.......#.......',
    '......###......',
    '.....##L##.....',
    '....##LLL##....',
    '...##LLLLL##...',
    '..####LLL####..',
    '.#############.',
    '###############',
    '######DDD######',
    '.#####.#.#####.',
    '..###..#..###..',
    '......###......',
    '.....#####.....',
    '....#######....',
  ],
  '♥': [
    '..###.....###..',
    '.#LLL#...#LLL#.',
    '#LLLLL#.#LLLLL#',
    '#LLLL#####LLLL#',
    '###############',
    '#######D#######',
    '.#############.',
    '..###########..',
    '...#########...',
    '....#######....',
    '.....#####.....',
    '......###......',
    '.......#.......',
    '...............',
  ],
  '♣': [
    '.....#####.....',
    '....##LLL##....',
    '....#######....',
    '.....#####.....',
    '.###...#...###.',
    '#LLL#######LLL#',
    '#######D#######',
    '###############',
    '.###...#...###.',
    '......###......',
    '.....#####.....',
    '....#######....',
    '...............',
    '...............',
  ],
  '♦': [
    '.......#.......',
    '......#L#......',
    '.....##L##.....',
    '....##LLL##....',
    '...##LLLLL##...',
    '..##LLLLLLL##..',
    '.#############.',
    '..##DDDDDDD##..',
    '...##DDDDD##...',
    '....##DDD##....',
    '.....##D##.....',
    '......#D#......',
    '.......#.......',
    '...............',
  ],
};

function getSuitPalette(suit: Exclude<PokerSuit, 'joker'>): Record<string, string> {
  if (suit === '♥') return { '#': '#dc2626', L: '#fca5a5', D: '#991b1b' };
  if (suit === '♦') return { '#': '#e11d48', L: '#fda4af', D: '#9f1239' };
  if (suit === '♣') return { '#': '#0f172a', L: '#475569', D: '#020617' };
  return { '#': '#111827', L: '#64748b', D: '#020617' };
}

// 国风宫廷人物半身像素立绘（15×22 精灵矩阵，以 2× 像素块绘于右侧宫廷框内！）
const COURT_J_SPRITE: readonly string[] = [
  '.....#####.....',
  '....#HHHHH#....',
  '...#RRRRRRR#...',
  '...#HHHHHHH#...',
  '...#SSSSSSS#...',
  '...#SE###ES#...',
  '...#SSSSSSS#...',
  '....#SSMSS#....',
  '.....#####.....',
  '...##CCGCC##...',
  '..#CCCCGCCCC#..',
  '.#CCGGCCCGGCC#.',
  '.#CCC#GGG#CCC#.',
  '.#CCC#####CCC#.',
  '..#GG#####GG#..',
  '..#CCCCCCCCC#..',
  '..#GGGGGGGGG#..',
  '...#CCCCCCC#...',
  '...#CCCCCCC#...',
  '....#######....',
  '...............',
  '...............',
];

const COURT_Q_SPRITE: readonly string[] = [
  '....##GGG##....',
  '..##HHHHHHH##..',
  '.#HH##HHH##HH#.',
  '.#H##SSSSS##H#.',
  '.#H#SE###ES#H#.',
  '..##SSSSSSS##..',
  '....#SSMSS#....',
  '.....#####.....',
  '...##PPWPP##...',
  '..#PPPWWWPPP#..',
  '.#PPGGWWWGGPP#.',
  '.#PP#PWWWP#PP#.',
  '.#PP#PPWPP#PP#.',
  '..#PP#PPP#PP#..',
  '..#GG#PPP#GG#..',
  '..#PPPPPPPPP#..',
  '...#GGGGGGG#...',
  '...#PPPPPPP#...',
  '....#######....',
  '...............',
  '...............',
  '...............',
];

const COURT_K_SPRITE: readonly string[] = [
  '.GGGGGGGGGGGGG.',
  '.G.G.G.G.G.G.G.',
  '..###########..',
  '...#HHHHHHH#...',
  '...#SSSSSSS#...',
  '...#SE###ES#...',
  '...#SSSSSSS#...',
  '....#SSMSS#....',
  '....#MMMMM#....',
  '..###RRRRR###..',
  '.#RRGGGGGGGRR#.',
  '.#RG#RRRRR#GR#.',
  '.#RR#RGWGR#RR#.',
  '.#RR#RRGRR#RR#.',
  '..#GGGGGGGGG#..',
  '..#RRRRRRRRR#..',
  '..#GGGGGGGGG#..',
  '...#RRRRRRR#...',
  '...#RRRRRRR#...',
  '....#######....',
  '...............',
  '...............',
];

// 大小王全幅国风神兽像素画（17×24 矩阵，以 2× 绘制于 x=15..49, y=10..58）
const JOKER_DRAGON_SPRITE: readonly string[] = [
  '....GG.......GG..',
  '...G##G.....G##G.',
  '....####...####..',
  '...#LLLL#######..',
  '..#LL#EE#LLLLLL#.',
  '..#LLLLLLLLWWWW#.',
  '...#LLLDDDD###...',
  '....###GGG#......',
  '.....#LLLLL#..GG.',
  '..GG.#LLGGLL##WW#',
  '.#WW##LLGLLL#WW#.',
  '..###LLLLLLL###..',
  '....#LLGGGG#.....',
  '...#LLLGGGLL#....',
  '..#LLGGGGGGLL#...',
  '..#LLL####LLL#...',
  '...#LL#..#LL#....',
  '....###..####....',
  '..WWWW....WWWW...',
  '.WWWWWW..WWWWWW..',
  'WWWWWWWWWWWWWWWW.',
  '.BBBBBBBBBBBBBB..',
  '..BBBBBBBBBBBB...',
  '.................',
];

function drawVectorSuit(
  ctx: CanvasRenderingContext2D,
  suit: Exclude<PokerSuit, 'joker'>,
  cx: number,
  cy: number,
  size: number,
  color: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.round(size)}px "Segoe UI Symbol", "Apple Symbols", "PingFang SC", Arial, sans-serif`;
  ctx.fillText(suit, 0, size * 0.04);
  ctx.restore();
}

function drawRoyalCrown(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number, gold: string, accent: string) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(-w * 0.44, h * 0.36);
  ctx.lineTo(-w * 0.5, -h * 0.25);
  ctx.lineTo(-w * 0.22, h * 0.04);
  ctx.lineTo(0, -h * 0.46);
  ctx.lineTo(w * 0.22, h * 0.04);
  ctx.lineTo(w * 0.5, -h * 0.25);
  ctx.lineTo(w * 0.44, h * 0.36);
  ctx.closePath();
  ctx.fillStyle = gold;
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.stroke();
  // 底座宝石条
  ctx.fillStyle = accent;
  ctx.fillRect(-w * 0.42, h * 0.24, w * 0.84, h * 0.14);
  for (const bx of [-w * 0.25, 0, w * 0.25]) {
    ctx.beginPath();
    ctx.arc(bx, h * 0.31, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#fffbeb';
    ctx.fill();
  }
  ctx.restore();
}

/** 5. 斗地主现实级高清矢量扑克牌正面纹理（告别粗糙像素风，清爽高级、20张叠放一眼认清！） */
export function getPokerCardTexture(card: DdzCard): THREE.CanvasTexture | null {
  const tex = getOrCreateTexture(
    `ddz5:${card.suit}:${card.rank}`,
    384,
    540,
    (ctx, w, h) => {
      const ink = card.isRed ? '#c81e2b' : '#111827';
      const accentGold = '#c89b3c';

      // 高级象牙亚麻扑克纸底
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#ffffff');
      bg.addColorStop(0.6, '#fdfbf7');
      bg.addColorStop(1, '#f4efe4');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 细腻圆角外框
      roundRectPath(ctx, 8, 8, w - 16, h - 16, 22);
      ctx.strokeStyle = '#d6ccbc';
      ctx.lineWidth = 3;
      ctx.stroke();

      // 左侧 33% 叠牌速识列（超大锐利点数 + 饱满花色，20张地主手牌零遮挡）
      const colX = 64;
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (card.suit === 'joker') {
        const isBig = card.rank === 17;
        const jInk = isBig ? '#c81e2b' : '#1d4ed8';
        ctx.fillStyle = jInk;
        ctx.font = '900 78px "STKaiti", "KaiTi", "PingFang SC", serif';
        ctx.fillText(isBig ? '大' : '小', colX, 88);
        ctx.fillText('王', colX, 178);

        // 右侧典雅皇家大小王纹章框
        const fx = 136;
        const fy = 40;
        const fw = w - fx - 26;
        const fh = h - fy * 2;
        roundRectPath(ctx, fx, fy, fw, fh, 18);
        const fBg = ctx.createLinearGradient(fx, fy, fx + fw, fy + fh);
        if (isBig) {
          fBg.addColorStop(0, '#991b1b');
          fBg.addColorStop(1, '#450a0a');
        } else {
          fBg.addColorStop(0, '#1e3a8a');
          fBg.addColorStop(1, '#0f172a');
        }
        ctx.fillStyle = fBg;
        ctx.fill();
        ctx.strokeStyle = isBig ? '#facc15' : '#93c5fd';
        ctx.lineWidth = 5;
        ctx.stroke();

        roundRectPath(ctx, fx + 12, fy + 12, fw - 24, fh - 24, 12);
        ctx.strokeStyle = isBig ? 'rgba(254, 240, 138, 0.5)' : 'rgba(186, 230, 253, 0.5)';
        ctx.lineWidth = 2;
        ctx.stroke();

        const rcx = fx + fw / 2;
        const rcy = fy + fh / 2;
        drawRoyalCrown(ctx, rcx, rcy - 92, 118, 72, isBig ? '#facc15' : '#e2e8f0', isBig ? '#b45309' : '#38bdf8');
        ctx.fillStyle = isBig ? '#fef08a' : '#e0f2fe';
        ctx.font = '900 92px "STKaiti", "KaiTi", "PingFang SC", serif';
        ctx.fillText(isBig ? '大' : '小', rcx, rcy + 10);
        ctx.fillText('王', rcx, rcy + 114);
        return;
      }

      // 普通牌左侧点数 + 花色
      const label = card.label;
      ctx.font = label === '10' ? '900 84px Arial, sans-serif' : '900 94px Arial, sans-serif';
      ctx.fillText(label, colX, 82, 102);
      drawVectorSuit(ctx, card.suit, colX, 178, 86, ink);

      // 细微纵向分隔淡线，视觉清爽利落
      ctx.strokeStyle = 'rgba(180, 165, 140, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(126, 44);
      ctx.lineTo(126, h - 44);
      ctx.stroke();

      const suit = card.suit;
      const rx0 = 136;
      const rw = w - rx0 - 24;
      const rcx = rx0 + rw / 2;
      const rcy = h / 2;

      // J / Q / K：典雅皇家鎏金纹章画框（高级大气，告别粗糙像素脸！）
      if (card.rank >= 11 && card.rank <= 13) {
        roundRectPath(ctx, rx0, 38, rw, h - 76, 16);
        const bgGrad = ctx.createLinearGradient(rx0, 38, rx0 + rw, h - 38);
        if (card.isRed) {
          bgGrad.addColorStop(0, '#fff5f5');
          bgGrad.addColorStop(1, '#fee2e2');
        } else {
          bgGrad.addColorStop(0, '#f8fafc');
          bgGrad.addColorStop(1, '#e2e8f0');
        }
        ctx.fillStyle = bgGrad;
        ctx.fill();
        ctx.strokeStyle = accentGold;
        ctx.lineWidth = 4;
        ctx.stroke();

        roundRectPath(ctx, rx0 + 10, 48, rw - 20, h - 96, 11);
        ctx.strokeStyle = card.isRed ? 'rgba(200, 30, 43, 0.35)' : 'rgba(17, 24, 39, 0.28)';
        ctx.lineWidth = 2;
        ctx.stroke();

        // 顶部皇冠 / 徽章
        drawRoyalCrown(
          ctx,
          rcx,
          144,
          card.rank === 13 ? 116 : card.rank === 12 ? 98 : 84,
          64,
          card.rank === 11 ? '#94a3b8' : '#eab308',
          card.isRed ? '#b91c1c' : '#1e293b',
        );

        // 居中超大清晰花色与典雅衬线字母徽章
        drawVectorSuit(ctx, suit, rcx, rcy + 16, 134, ink);
        ctx.fillStyle = accentGold;
        ctx.font = '900 44px Georgia, "Times New Roman", serif';
        ctx.fillText(card.rank === 13 ? 'KING' : card.rank === 12 ? 'QUEEN' : 'JACK', rcx, h - 102);
        return;
      }

      // A / 2：中心大气经典花色徽章
      if (card.rank === 14 || card.rank === 15) {
        if (card.rank === 14) {
          // 经典 A：居中超大精美花色 + 金色环饰
          ctx.save();
          ctx.strokeStyle = 'rgba(200, 155, 60, 0.55)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(rcx, rcy, 88, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          drawVectorSuit(ctx, suit, rcx, rcy, 152, ink);
        } else {
          // 经典 2：上下双大花色
          drawVectorSuit(ctx, suit, rcx, 154, 118, ink);
          drawVectorSuit(ctx, suit, rcx, h - 154, 118, ink);
        }
        return;
      }

      // 3..10：右区经典对称高清矢量花色阵列
      const colL = rx0 + rw * 0.28;
      const colM = rcx;
      const colR = rx0 + rw * 0.72;
      const pipLayouts: Record<number, Array<[number, number]>> = {
        3: [[colM, 118], [colM, 270], [colM, 422]],
        4: [[colL, 128], [colR, 128], [colL, 412], [colR, 412]],
        5: [[colL, 118], [colR, 118], [colM, 270], [colL, 422], [colR, 422]],
        6: [[colL, 112], [colR, 112], [colL, 270], [colR, 270], [colL, 428], [colR, 428]],
        7: [[colL, 108], [colR, 108], [colM, 188], [colL, 270], [colR, 270], [colL, 432], [colR, 432]],
        8: [[colL, 102], [colR, 102], [colL, 214], [colR, 214], [colL, 326], [colR, 326], [colL, 438], [colR, 438]],
        9: [[colL, 98], [colR, 98], [colL, 206], [colR, 206], [colM, 270], [colL, 334], [colR, 334], [colL, 442], [colR, 442]],
        10: [[colL, 92], [colR, 92], [colM, 152], [colL, 214], [colR, 214], [colL, 326], [colR, 326], [colM, 388], [colL, 448], [colR, 448]],
      };
      const pipSize = card.rank >= 8 ? 72 : 84;
      for (const [pxPos, pyPos] of pipLayouts[card.rank] ?? []) {
        drawVectorSuit(ctx, suit, pxPos, pyPos, pipSize, ink);
      }
    },
    false,
  );
  if (tex) tex.anisotropy = 16;
  return tex;
}

/** 6. 扑克牌现实级皇家青花鎏金牌背纹理 */
export function getPokerBackTexture(): THREE.CanvasTexture | null {
  const tex = getOrCreateTexture(
    'ddz5:back',
    384,
    540,
    (ctx, w, h) => {
      ctx.fillStyle = '#fdfbf7';
      ctx.fillRect(0, 0, w, h);

      roundRectPath(ctx, 18, 18, w - 36, h - 36, 18);
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#1e3a8a');
      bg.addColorStop(0.5, '#1d4ed8');
      bg.addColorStop(1, '#172554');
      ctx.fillStyle = bg;
      ctx.fill();

      // 细腻鎏金菱格丝绸织锦底纹
      ctx.save();
      roundRectPath(ctx, 26, 26, w - 52, h - 52, 12);
      ctx.clip();
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.22)';
      ctx.lineWidth = 1.6;
      for (let i = -h; i < w + h; i += 24) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + h, h);
        ctx.moveTo(i + h, 0);
        ctx.lineTo(i, h);
        ctx.stroke();
      }
      ctx.restore();

      roundRectPath(ctx, 26, 26, w - 52, h - 52, 12);
      ctx.strokeStyle = '#f4c44e';
      ctx.lineWidth = 4;
      ctx.stroke();
      roundRectPath(ctx, 36, 36, w - 72, h - 72, 8);
      ctx.strokeStyle = 'rgba(191, 219, 254, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 中心明湖菱形金徽
      const cx = w / 2;
      const cy = h / 2;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy - 108);
      ctx.lineTo(cx + 82, cy);
      ctx.lineTo(cx, cy + 108);
      ctx.lineTo(cx - 82, cy);
      ctx.closePath();
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#fde68a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 58px "STKaiti", "KaiTi", "PingFang SC", serif';
      ctx.fillText('明', cx, cy - 34);
      ctx.fillText('湖', cx, cy + 36);
    },
    false,
  );
  if (tex) tex.anisotropy = 8;
  return tex;
}

/** 6B. 斗地主高级祖母绿丝绒桌垫纹理（柔和聚光渐变 + 细织纹 + 八角鎏金镶线） */
export function getCardTableFeltTexture(): THREE.CanvasTexture | null {
  const tex = getOrCreateTexture('ddz:felt2', 1024, 1024, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, w * 0.52);
    bg.addColorStop(0, '#176645');
    bg.addColorStop(0.68, '#104e34');
    bg.addColorStop(1, '#082c1d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 柔和织布微纹
    ctx.fillStyle = 'rgba(255, 255, 255, 0.022)';
    for (let y = 0; y < h; y += 5) {
      for (let x = (y % 10) / 2; x < w; x += 8) {
        ctx.fillRect(x, y, 2, 1);
      }
    }

    // 淡雅金线圆环与中心出牌微光框
    ctx.strokeStyle = 'rgba(244, 196, 78, 0.34)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.43, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(244, 196, 78, 0.18)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.25, 0, Math.PI * 2);
    ctx.stroke();
  });
  if (tex) tex.anisotropy = 8;
  return tex;
}

// ============================================================================
// 7. 大众国标麻将：国风像素微雕牌面（荷间翠鸟一条 + 竹节 + 玉璧花筒 + 碑拓汉字）
// ============================================================================

const TONG_LAYOUTS: Record<number, Array<[number, number]>> = {
  1: [[0.5, 0.5]],
  2: [
    [0.5, 0.3],
    [0.5, 0.7],
  ],
  3: [
    [0.28, 0.24],
    [0.5, 0.5],
    [0.72, 0.76],
  ],
  4: [
    [0.3, 0.3],
    [0.7, 0.3],
    [0.3, 0.7],
    [0.7, 0.7],
  ],
  5: [
    [0.3, 0.26],
    [0.7, 0.26],
    [0.5, 0.5],
    [0.3, 0.74],
    [0.7, 0.74],
  ],
  6: [
    [0.3, 0.22],
    [0.7, 0.22],
    [0.3, 0.5],
    [0.7, 0.5],
    [0.3, 0.78],
    [0.7, 0.78],
  ],
  7: [
    [0.24, 0.16],
    [0.5, 0.28],
    [0.76, 0.4],
    [0.3, 0.64],
    [0.7, 0.64],
    [0.3, 0.86],
    [0.7, 0.86],
  ],
  8: [
    [0.3, 0.16],
    [0.7, 0.16],
    [0.3, 0.39],
    [0.7, 0.39],
    [0.3, 0.62],
    [0.7, 0.62],
    [0.3, 0.85],
    [0.7, 0.85],
  ],
  9: [
    [0.24, 0.2],
    [0.5, 0.2],
    [0.76, 0.2],
    [0.24, 0.5],
    [0.5, 0.5],
    [0.76, 0.5],
    [0.24, 0.8],
    [0.5, 0.8],
    [0.76, 0.8],
  ],
};

const TONG_COLORS: Record<number, string[]> = {
  1: ['#15803d'],
  2: ['#15803d', '#dc2626'],
  3: ['#1d4ed8', '#dc2626', '#15803d'],
  4: ['#15803d', '#1d4ed8', '#1d4ed8', '#15803d'],
  5: ['#15803d', '#1d4ed8', '#dc2626', '#1d4ed8', '#15803d'],
  6: ['#15803d', '#15803d', '#dc2626', '#dc2626', '#dc2626', '#dc2626'],
  7: ['#15803d', '#15803d', '#15803d', '#dc2626', '#dc2626', '#dc2626', '#dc2626'],
  8: ['#1d4ed8', '#1d4ed8', '#1d4ed8', '#1d4ed8', '#1d4ed8', '#1d4ed8', '#1d4ed8', '#1d4ed8'],
  9: ['#15803d', '#15803d', '#15803d', '#dc2626', '#dc2626', '#dc2626', '#1d4ed8', '#1d4ed8', '#1d4ed8'],
};

const TIAO_LAYOUTS: Record<number, Array<[number, number]>> = {
  2: [
    [0.5, 0.3],
    [0.5, 0.7],
  ],
  3: [
    [0.5, 0.28],
    [0.32, 0.72],
    [0.68, 0.72],
  ],
  4: [
    [0.3, 0.3],
    [0.7, 0.3],
    [0.3, 0.7],
    [0.7, 0.7],
  ],
  5: [
    [0.28, 0.28],
    [0.72, 0.28],
    [0.5, 0.5],
    [0.28, 0.72],
    [0.72, 0.72],
  ],
  6: [
    [0.24, 0.3],
    [0.5, 0.3],
    [0.76, 0.3],
    [0.24, 0.7],
    [0.5, 0.7],
    [0.76, 0.7],
  ],
  7: [
    [0.5, 0.18],
    [0.24, 0.52],
    [0.5, 0.52],
    [0.76, 0.52],
    [0.24, 0.84],
    [0.5, 0.84],
    [0.76, 0.84],
  ],
  8: [
    [0.2, 0.3],
    [0.4, 0.3],
    [0.6, 0.3],
    [0.8, 0.3],
    [0.2, 0.7],
    [0.4, 0.7],
    [0.6, 0.7],
    [0.8, 0.7],
  ],
  9: [
    [0.24, 0.2],
    [0.5, 0.2],
    [0.76, 0.2],
    [0.24, 0.5],
    [0.5, 0.5],
    [0.76, 0.5],
    [0.24, 0.8],
    [0.5, 0.8],
    [0.76, 0.8],
  ],
};

// 一条：原创「大明湖荷间翠鸟」20×26 像素图（彻底取代 Emoji 🦚！）
const KINGFISHER_SPRITE: readonly string[] = [
  '.........GGGG.......',
  '........GCCCC#......',
  '.......GCCEW#RRR....',
  '......GCCCCCC#RRRR..',
  '......GCCCCC#.......',
  '.....GCCCCCRR#......',
  '....GCCCCCRRRR#.....',
  '...GCCCCBCRRRR#.....',
  '..GCCCCBBCRRRR#.....',
  '.#CCCCBBBCRRR#......',
  '#CCCCCBBCCRR#...PP..',
  '..#CCCCCCB#....PPPP.',
  '...##CCCC#.....PPPP.',
  '.....#CC#.......GG..',
  '......##........G...',
  '..GGGGGGGGGGGGGGG...',
  '.GDGGGGGGGGGGGGGGD..',
  '......##........G...',
  '.....G..G.......G...',
  '....G...G.......G...',
  '...G....G...........',
  '..G.................',
];

const KINGFISHER_PAL: Record<string, string> = {
  '#': '#0f172a',
  C: '#0891b2',
  B: '#0e7490',
  G: '#15803d',
  D: '#064e3b',
  R: '#dc2626',
  E: '#ffffff',
  P: '#f472b6',
};

function drawPixelTong(ctx: CanvasRenderingContext2D, cx: number, cy: number, rad: number, color: string) {
  const light = color === '#dc2626' ? '#fca5a5' : color === '#1d4ed8' ? '#93c5fd' : '#86efac';
  const dark = color === '#dc2626' ? '#991b1b' : color === '#1d4ed8' ? '#1e3a8a' : '#065f46';

  for (let dy = -rad; dy <= rad; dy++) {
    for (let dx = -rad; dx <= rad; dx++) {
      const d = Math.hypot(dx, dy);
      if (d <= rad + 0.35) {
        if (d > rad - 1.2) {
          px(ctx, cx + dx, cy + dy, 1, 1, dark);
        } else if (d > rad * 0.56) {
          px(ctx, cx + dx, cy + dy, 1, 1, color);
        } else if (d > rad * 0.25) {
          px(ctx, cx + dx, cy + dy, 1, 1, '#fffdf6');
        } else {
          px(ctx, cx + dx, cy + dy, 1, 1, color);
        }
      }
    }
  }
  // 顶左高光点
  px(ctx, cx - Math.max(1, Math.floor(rad * 0.45)), cy - Math.max(1, Math.floor(rad * 0.55)), 2, 1, light);
  px(ctx, cx, cy, 1, 1, '#fffdf6');
}

function drawPixelBamboo(ctx: CanvasRenderingContext2D, cx: number, cy: number, bw: number, bh: number, isRed: boolean) {
  const x0 = Math.round(cx - bw / 2);
  const y0 = Math.round(cy - bh / 2);
  const body = isRed ? '#dc2626' : '#15803d';
  const hi = isRed ? '#fca5a5' : '#4ade80';
  const dark = isRed ? '#7f1d1d' : '#064e3b';

  // 阴影底
  px(ctx, x0 + 1, y0 + 1, bw, bh, 'rgba(15, 23, 42, 0.16)');
  // 主竹竿
  px(ctx, x0, y0, bw, bh, body);
  // 左侧高光棱
  px(ctx, x0, y0 + 1, 1, bh - 2, hi);
  // 右侧暗棱
  px(ctx, x0 + bw - 1, y0 + 1, 1, bh - 2, dark);
  // 上下与中部竹节凸起
  for (const ky of [y0, y0 + Math.floor(bh * 0.48), y0 + bh - 1]) {
    px(ctx, x0 - 1, ky, bw + 2, 1, dark);
  }
}

function drawVectorTong(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  const dark = color === '#dc2626' ? '#991b1b' : color === '#1d4ed8' ? '#1e3a8a' : '#065f46';
  const light = color === '#dc2626' ? '#fca5a5' : color === '#1d4ed8' ? '#93c5fd' : '#86efac';

  // 外彩瓷圆环
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = dark;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.86, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  // 内白瓷圈
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2);
  ctx.fillStyle = '#fffdf8';
  ctx.fill();

  // 雕花花瓣细点
  ctx.fillStyle = color;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r * 0.36, cy + Math.sin(a) * r * 0.36, Math.max(2, r * 0.11), 0, Math.PI * 2);
    ctx.fill();
  }

  // 中心点与高光
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.18, 0, Math.PI * 2);
  ctx.fillStyle = dark;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx - r * 0.28, cy - r * 0.3, Math.max(2, r * 0.13), 0, Math.PI * 2);
  ctx.fillStyle = light;
  ctx.fill();
}

function drawVectorBamboo(ctx: CanvasRenderingContext2D, cx: number, cy: number, bw: number, bh: number, isRed: boolean) {
  const x = cx - bw / 2;
  const y = cy - bh / 2;
  const grad = ctx.createLinearGradient(x, cy, x + bw, cy);
  if (isRed) {
    grad.addColorStop(0, '#ef4444');
    grad.addColorStop(0.45, '#dc2626');
    grad.addColorStop(1, '#7f1d1d');
  } else {
    grad.addColorStop(0, '#22c55e');
    grad.addColorStop(0.45, '#15803d');
    grad.addColorStop(1, '#064e3b');
  }

  // 圆润竹竿本体
  roundRectPath(ctx, x, y, bw, bh, bw * 0.45);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = isRed ? '#7f1d1d' : '#052e16';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // 上下与中部立体竹节
  ctx.fillStyle = isRed ? '#991b1b' : '#064e3b';
  for (const ky of [y + bh * 0.06, cy - 2, y + bh * 0.94 - 4]) {
    roundRectPath(ctx, x - 3, ky, bw + 6, 5, 2.5);
    ctx.fill();
  }
  // 左侧白釉高光条
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  roundRectPath(ctx, x + bw * 0.2, y + bh * 0.14, Math.max(2.5, bw * 0.18), bh * 0.72, 2);
  ctx.fill();
}

function drawVectorOneTiaoBird(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);
  // 翠枝与红梅点缀
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-104, 88);
  ctx.quadraticCurveTo(0, 62, 108, 76);
  ctx.stroke();

  // 孔雀/幺鸡翠绿尾羽
  const tailCols = ['#15803d', '#0d9488', '#16a34a', '#dc2626', '#15803d'];
  tailCols.forEach((col, i) => {
    const a = -0.55 + i * 0.28;
    ctx.save();
    ctx.translate(0, 30);
    ctx.rotate(a);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(0, 58, 13, 44, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(0, 74, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // 鸟身
  const bodyGrad = ctx.createLinearGradient(-40, -60, 40, 40);
  bodyGrad.addColorStop(0, '#0ea5e9');
  bodyGrad.addColorStop(0.55, '#15803d');
  bodyGrad.addColorStop(1, '#065f46');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(-6, 4, 48, 62, -0.18, 0, Math.PI * 2);
  ctx.fill();

  // 朱红胸羽
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.ellipse(16, 12, 24, 38, 0.15, 0, Math.PI * 2);
  ctx.fill();

  // 鸟首与冠羽
  ctx.fillStyle = '#0f766e';
  ctx.beginPath();
  ctx.arc(8, -76, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(32, -82);
  ctx.lineTo(66, -70);
  ctx.lineTo(32, -62);
  ctx.closePath();
  ctx.fill();

  // 灵动眼眸
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(18, -80, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(20, -80, 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 7. 大众国标麻将：现实高清晰象牙雕刻牌面纹理（384×512 抗锯齿矢量，彻底清晰！） */
export function getMahjongTileTexture(tile: number): THREE.CanvasTexture | null {
  const tex = getOrCreateTexture(
    `mj5:${tile}`,
    384,
    512,
    (ctx, w, h) => {
      const meta = MJ_TILE_META[tile];

      // 温润象牙白瓷底
      const bg = ctx.createRadialGradient(w * 0.42, h * 0.35, 24, w * 0.5, h * 0.5, h * 0.65);
      bg.addColorStop(0, '#fffefb');
      bg.addColorStop(0.7, '#faf4e6');
      bg.addColorStop(1, '#ede3cc');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 细腻内凹倒角浅线
      roundRectPath(ctx, 10, 10, w - 20, h - 20, 24);
      ctx.strokeStyle = 'rgba(180, 158, 122, 0.55)';
      ctx.lineWidth = 4;
      ctx.stroke();

      // 序数牌左上角清晰小数字速识标（1..9）
      if (meta.num > 0) {
        ctx.fillStyle = meta.color;
        ctx.font = '900 44px Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(String(meta.num), 26, 22);
      }

      const ax = 46;
      const ay = 52;
      const aw = w - ax * 2;
      const ah = h - ay * 2;

      if (meta.suit === 'tong') {
        const n = meta.num;
        if (n === 1) {
          // 一筒：经典彩瓷大花筒
          drawVectorTong(ctx, w / 2, h / 2 + 6, 126, '#15803d');
          drawVectorTong(ctx, w / 2, h / 2 + 6, 72, '#dc2626');
          drawVectorTong(ctx, w / 2, h / 2 + 6, 32, '#1d4ed8');
          return;
        }
        const pts = TONG_LAYOUTS[n];
        const cols = TONG_COLORS[n];
        const rad = n <= 3 ? 58 : n <= 6 ? 48 : 40;
        pts.forEach(([ppx, ppy], i) => {
          drawVectorTong(ctx, ax + ppx * aw, ay + ppy * ah, rad, cols[i]);
        });
        return;
      }

      if (meta.suit === 'tiao') {
        const n = meta.num;
        if (n === 1) {
          drawVectorOneTiaoBird(ctx, w / 2, h / 2 + 12);
          return;
        }
        const pts = TIAO_LAYOUTS[n];
        const cols5 = n === 5 ? [0, 0, 1, 0, 0] : n === 7 ? [1, 0, 0, 0, 0, 0, 0] : [];
        const bw = n >= 8 ? 34 : n >= 6 ? 40 : 48;
        const bh = n >= 8 ? 116 : n >= 6 ? 114 : n === 2 ? 142 : 122;
        pts.forEach(([ppx, ppy], i) => {
          const isRed = cols5[i] === 1 || (n === 9 && i % 3 === 1);
          drawVectorBamboo(ctx, ax + ppx * aw, ay + ppy * ah, bw, bh, isRed);
        });
        return;
      }

      if (meta.suit === 'wan') {
        // 超大高清真麻将楷体：上黑数字 + 下朱红「萬」
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 186px "STKaiti", "KaiTi", "Songti SC", "PingFang SC", serif';
        ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
        ctx.fillText(meta.topText, w / 2 + 3, h * 0.3 + 5);
        ctx.fillStyle = '#0f172a';
        ctx.fillText(meta.topText, w / 2, h * 0.3);

        ctx.font = '900 194px "STKaiti", "KaiTi", "Songti SC", "PingFang SC", serif';
        ctx.fillStyle = 'rgba(153, 27, 27, 0.16)';
        ctx.fillText('萬', w / 2 + 3, h * 0.72 + 5);
        ctx.fillStyle = '#c81e1e';
        ctx.fillText('萬', w / 2, h * 0.72);
        return;
      }

      if (meta.suit === 'dragon' && tile === 33) {
        // 白板：经典青花双层浮雕框
        roundRectPath(ctx, 48, 56, w - 96, h - 112, 20);
        ctx.strokeStyle = '#1d4ed8';
        ctx.lineWidth = 14;
        ctx.stroke();
        roundRectPath(ctx, 72, 80, w - 144, h - 160, 12);
        ctx.strokeStyle = '#60a5fa';
        ctx.lineWidth = 5;
        ctx.stroke();
        return;
      }

      // 東南西北 & 中發：超大饱满楷体阴刻
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 264px "STKaiti", "KaiTi", "Songti SC", "PingFang SC", serif';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.15)';
      ctx.fillText(meta.topText, w / 2 + 4, h / 2 + 12);
      ctx.fillStyle = meta.color;
      ctx.fillText(meta.topText, w / 2, h / 2 + 6);
    },
    false,
  );
  if (tex) tex.anisotropy = 16;
  return tex;
}

/** 7B. 现实实木雕花红木/花梨木麻将桌桌面纹理（温润木纹 + 紫檀镶框 + 淡金中式回纹） */
export function getMahjongWoodTableTexture(): THREE.CanvasTexture | null {
  const tex = getOrCreateTexture('mj:wood_table', 1024, 1024, (ctx, w, h) => {
    // 温润花梨胡桃木实木渐变底
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 60, w * 0.5, h * 0.5, w * 0.68);
    bg.addColorStop(0, '#9a6840');
    bg.addColorStop(0.58, '#7c4f2e');
    bg.addColorStop(1, '#58331c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 细腻自然木纹肌理
    for (let i = 0; i < 86; i++) {
      const y = (i / 86) * h;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(42, 20, 8, 0.14)' : 'rgba(245, 210, 165, 0.06)';
      ctx.lineWidth = i % 5 === 0 ? 4 : 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(
        w * 0.33,
        y + Math.sin(i * 0.45) * 16,
        w * 0.66,
        y - Math.cos(i * 0.38) * 14,
        w,
        y + Math.sin(i * 0.25) * 8,
      );
      ctx.stroke();
    }

    // 柔和四周暗角提升桌心聚光感
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.28, w * 0.5, h * 0.5, w * 0.65);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(20, 9, 4, 0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    // 中式紫檀与淡金镶嵌内框线
    ctx.strokeStyle = 'rgba(244, 196, 78, 0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(42, 42, w - 84, h - 84);
    ctx.strokeStyle = 'rgba(244, 196, 78, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(62, 62, w - 124, h - 124);

    // 四角雅致铜纹折角
    ctx.strokeStyle = 'rgba(244, 196, 78, 0.58)';
    ctx.lineWidth = 5;
    const cl = 38;
    for (const [cx, cy, sx, sy] of [
      [52, 52, 1, 1],
      [w - 52, 52, -1, 1],
      [52, h - 52, 1, -1],
      [w - 52, h - 52, -1, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + sy * cl);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + sx * cl, cy);
      ctx.stroke();
    }
  });
  if (tex) tex.anisotropy = 8;
  return tex;
}

const BILLIARD_COLORS = ['#f8fafc', '#facc15', '#2563eb', '#ef4444', '#7c3aed', '#f97316', '#16a34a', '#9f1239', '#0b0f19'];

/** 8. 台球彩球贴图：实心 / 花色条纹 / 黑八 / 母球（球面等距展开，两面各一枚号码圆片） */
export function getBilliardBallTexture(id: number): THREE.CanvasTexture | null {
  const tex = getOrCreateTexture(`bl:${id}`, 1024, 512, (ctx, w, h) => {
    const colorIdx = id === 0 ? 0 : id === 8 ? 8 : id < 8 ? id : id - 8;
    const col = BILLIARD_COLORS[colorIdx];
    const isStripe = id > 8;
    ctx.fillStyle = isStripe || id === 0 ? '#f8fafc' : col;
    ctx.fillRect(0, 0, w, h);
    if (isStripe) {
      ctx.fillStyle = col;
      ctx.fillRect(0, h * 0.26, w, h * 0.48);
    }
    if (id === 0) {
      ctx.fillStyle = '#ef4444';
      for (const cx of [w * 0.25, w * 0.75]) {
        ctx.beginPath();
        ctx.arc(cx, h / 2, 20, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    for (const cx of [w * 0.25, w * 0.75]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, h / 2, 92, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 112px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(id), cx, h / 2 + 6);
    }
  });
  if (tex) tex.anisotropy = 8;
  return tex;
}

/** 8B. 台球精致绿绒台面纹理（织物微肌理 + 白色开球线 + 库边自然暗角） */
export function getBilliardsFeltTexture(): THREE.CanvasTexture | null {
  return getOrCreateTexture('bl:felt2', 1024, 512, (ctx, w, h) => {
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, w * 0.58);
    bg.addColorStop(0, '#169259');
    bg.addColorStop(0.7, '#117c4c');
    bg.addColorStop(1, '#0b5a36');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 细密斜纹台泥质感
    ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
    for (let y = 0; y < h; y += 4) {
      for (let x = (y % 8) / 2; x < w; x += 6) {
        ctx.fillRect(x, y, 2, 1);
      }
    }

    // 库边柔和环境暗影
    const topSh = ctx.createLinearGradient(0, 0, 0, 32);
    topSh.addColorStop(0, 'rgba(0,0,0,0.32)');
    topSh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topSh;
    ctx.fillRect(0, 0, w, 32);

    const botSh = ctx.createLinearGradient(0, h - 32, 0, h);
    botSh.addColorStop(0, 'rgba(0,0,0,0)');
    botSh.addColorStop(1, 'rgba(0,0,0,0.32)');
    ctx.fillStyle = botSh;
    ctx.fillRect(0, h - 32, w, 32);

    // 白色开球线（x = -L/2 对应 u = 0.25）+ 开球半圆（D 区）
    const baulkX = w * 0.25;
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.42)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(baulkX, 16);
    ctx.lineTo(baulkX, h - 16);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(baulkX, h * 0.5, h * 0.16, Math.PI * 0.5, Math.PI * 1.5);
    ctx.stroke();
  });
}

/** 8C. 麻将桌心青玉鎏金「東南西北」风位罗盘贴图 */
export function getMahjongCompassBaseTexture(): THREE.CanvasTexture | null {
  return getOrCreateTexture('mj:compass_base', 256, 256, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = '#0c1a2e';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#d4a652';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.strokeStyle = 'rgba(212, 166, 82, 0.38)';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, w - 40, h - 40);

    // 内圆玉盘
    const cg = ctx.createRadialGradient(cx, cy, 8, cx, cy, 70);
    cg.addColorStop(0, '#134e4a');
    cg.addColorStop(1, '#092228');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(cx, cy, 68, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.stroke();

    // 四面风位字：+Z(下)=南(主位), +X(右)=東, -Z(上)=北, -X(左)=西
    ctx.fillStyle = '#fde68a';
    ctx.font = '900 32px "STKaiti", "KaiTi", "PingFang SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labels: Array<[string, number, number, number]> = [
      ['南', cx, h - 34, 0],
      ['東', w - 34, cy, -Math.PI / 2],
      ['北', cx, 34, Math.PI],
      ['西', 34, cy, Math.PI / 2],
    ];
    for (const [ch, lx, ly, rot] of labels) {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.fillText(ch, 0, 1);
      ctx.restore();
    }
  });
}

/** 8D. 通用 3D 桌面悬浮状态牌 / 印章贴图（如斗地主「不要/2分」、狮虎兽「吃/兑」、麻将「碰/杠/胡」） */
export function getTableBadgeTexture(
  text: string,
  bgHex: string,
  borderHex: string,
  textHex: string,
): THREE.CanvasTexture | null {
  return getOrCreateTexture(`badge:${text}:${bgHex}:${borderHex}:${textHex}`, 256, 112, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    roundRectPath(ctx, 10, 10, w - 20, h - 20, 36);
    ctx.fillStyle = bgHex;
    ctx.fill();
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.fillStyle = textHex;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 50px "STKaiti", "KaiTi", "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(text, w / 2, h / 2 + 2, w - 44);
  });
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 9. 3D 悬浮战报牌动态纹理（单局结束后创建，随舞台隐藏释放） */
export function createSettlementPlaqueTexture(
  s: TabletopSettlementSummary,
  accent: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const bg = ctx.createLinearGradient(0, 0, 1024, 640);
  bg.addColorStop(0, 'rgba(6, 12, 28, 0.94)');
  bg.addColorStop(1, 'rgba(14, 28, 56, 0.94)');
  roundRectPath(ctx, 16, 16, 992, 608, 44);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = accent;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 24;
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
  ctx.lineWidth = 2;
  for (let y = 40; y < 610; y += 14) {
    ctx.beginPath();
    ctx.moveTo(34, y);
    ctx.lineTo(990, y);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(150, 150);
  ctx.rotate(-0.16);
  ctx.strokeStyle = accent;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 8;
  roundRectPath(ctx, -92, -92, 184, 184, 26);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 84px "STKaiti","KaiTi","PingFang SC",serif';
  ctx.fillText(s.stamp.slice(0, 2), 0, 6, 160);
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 62px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText(s.title.replace(/^[^\p{L}\p{N}]+/u, ''), 280, 112, 570);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 34px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText(s.subtitle, 282, 170, 560);

  const up = s.scoreDelta >= 0;
  ctx.textAlign = 'right';
  ctx.fillStyle = up ? '#a3e635' : '#fb7185';
  ctx.font = '900 96px Arial, sans-serif';
  ctx.fillText(up ? `+${s.scoreDelta}` : `${s.scoreDelta}`, 980, 134);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 28px "PingFang SC",sans-serif';
  ctx.fillText('雅弈分', 980, 176);

  ctx.textAlign = 'left';
  let bx = 54;
  ctx.font = '800 32px "PingFang SC","Apple Color Emoji",sans-serif';
  for (const b of s.badges.slice(0, 4)) {
    const w = Math.min(330, ctx.measureText(b).width + 44);
    if (bx + w > 980) break;
    roundRectPath(ctx, bx, 262, w, 58, 29);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#fde68a';
    ctx.fillText(b, bx + 22, 292, w - 30);
    bx += w + 16;
  }

  const stats = s.stats.slice(0, 4);
  const cw = 226;
  stats.forEach((st, i) => {
    const x = 54 + i * (cw + 12);
    roundRectPath(ctx, x, 360, cw, 170, 26);
    ctx.fillStyle = st.highlight ? 'rgba(34, 211, 238, 0.14)' : 'rgba(148, 163, 184, 0.10)';
    ctx.fill();
    ctx.strokeStyle = st.highlight ? accent : 'rgba(148,163,184,0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 28px "PingFang SC",sans-serif';
    ctx.fillText(st.label, x + cw / 2, 410, cw - 20);
    ctx.fillStyle = st.highlight ? '#67e8f9' : '#f1f5f9';
    ctx.font = '900 44px "PingFang SC",Arial,sans-serif';
    ctx.fillText(st.value, x + cw / 2, 478, cw - 20);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(203, 213, 225, 0.88)';
  ctx.font = '700 28px "PingFang SC",sans-serif';
  ctx.fillText('本局已结束 · 点击下方「再来一局」或「查看终局」', 512, 584);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
