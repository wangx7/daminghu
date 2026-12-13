import type { MinimapTargetDot } from '@daminghu/shared';
import { FORTUNE_NPC_POS } from './fortuneNpc';
import { createPlatformCanvas, getDefaultPlatformAdapter } from './platformAdapter';
import {
  BRIDGES,
  ISLAND_POLYS,
  LANDMARKS,
  ROAD_LINES,
  WATER_POLYS,
  XIAODONGHU_BOARDWALKS,
} from './legacy/map_data.js';

// 紧贴大明湖游览区与西/北/东三面护城河的等比取景框（保留全部湖面、洲岛、三面护城河与四门入口）
export const MINIMAP_BOUNDS = {
  MIN_X: -948,
  MAX_X: 988,
  MIN_Z: -468,
  MAX_Z: 348,
} as const;

export const MINIMAP_ASPECT =
  (MINIMAP_BOUNDS.MAX_X - MINIMAP_BOUNDS.MIN_X) / (MINIMAP_BOUNDS.MAX_Z - MINIMAP_BOUNDS.MIN_Z);

// 全景导览图优先展示的核心地标顺序（按重要度先放主景，其余全部地标自动补位避让防叠字）
const PRIORITY_LANDMARK_IDS: ReadonlyArray<string> = [
  'chaoran',
  'lixia',
  'huxin',
  'southgate',
  'beijige',
  'tiegongci',
  'ferris',
  'jiaxuan',
  'huibolou',
  'minghuju',
  'shuiyunju',
  'northgate',
  'eastgate',
  'qifeng',
  'xiayuan',
  'tianxin',
  'yuhe',
  'laoshe',
  'qiuliu',
  'ocean_world',
  'nanfengci',
  'quehua',
  'southwestgate',
  'southeastgate',
  'oldeastgate',
  'sijia',
  'kuixu',
  'minghulou',
  'zhenhulou',
  'pingyuanlou',
  'quehuaju',
  'mingchang',
  'minghu_ding',
  'mingchang_stele',
];

// 静态底图离屏缓存（避免 15~30Hz 重复绘制数百条 OSM 湖泊/岛屿/道路矢量路径！）
const BASEMAP_CACHE = new Map<string, HTMLCanvasElement>();

export function clearMinimapCache() {
  BASEMAP_CACHE.clear();
}
// Canvas CSS 尺寸缓存（通过 ResizeObserver 自动同步，消除每帧读取 clientWidth/clientHeight 导致的强制同步布局回流！）
const CANVAS_CSS_SIZE = new WeakMap<HTMLCanvasElement, { w: number; h: number }>();
const CANVAS_OBSERVED = new WeakSet<HTMLCanvasElement>();
const CANVAS_RESIZE_CB = new WeakMap<HTMLCanvasElement, () => void>();
const CANVAS_RESIZE_OBS =
  typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver((entries) => {
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          const el = entry.target as HTMLCanvasElement;
          const cr = entry.contentRect;
          if (cr.width > 0 && cr.height > 0) {
            const prev = CANVAS_CSS_SIZE.get(el);
            const changed = !prev || Math.abs(prev.w - cr.width) > 0.5 || Math.abs(prev.h - cr.height) > 0.5;
            CANVAS_CSS_SIZE.set(el, { w: cr.width, h: cr.height });
            if (changed) {
              CANVAS_RESIZE_CB.get(el)?.();
            }
          }
        }
      })
    : null;

export function bindMinimapResizeCallback(canvas: HTMLCanvasElement, cb: (() => void) | null) {
  if (cb) {
    CANVAS_RESIZE_CB.set(canvas, cb);
    if (CANVAS_RESIZE_OBS && typeof Element !== 'undefined' && canvas instanceof Element && !CANVAS_OBSERVED.has(canvas)) {
      CANVAS_OBSERVED.add(canvas);
      CANVAS_RESIZE_OBS.observe(canvas);
    }
  } else if (CANVAS_RESIZE_CB.delete(canvas)) {
    if (CANVAS_OBSERVED.delete(canvas)) CANVAS_RESIZE_OBS?.unobserve(canvas);
    CANVAS_CSS_SIZE.delete(canvas);
  }
}

export function invalidateMinimapCanvasSize(canvas?: HTMLCanvasElement | null) {
  if (canvas) CANVAS_CSS_SIZE.delete(canvas);
}

// 启动时裁剪伸出景区围界外的断头道路，南界延至 z<=306 完整保留正南门入口主干道
const SCENIC_ROAD_LINES: number[][][] = (() => {
  const out: number[][][] = [];
  const inPark = (x: number, z: number) =>
    x >= -940 && x <= 980 && z >= -460 && z <= 330 && !(x > 380 && z > 205);

  for (const line of ROAD_LINES as number[][][]) {
    if (!line || line.length < 2) continue;
    let seg: number[][] = [];
    for (let i = 0; i < line.length; i++) {
      const pt = line[i];
      if (inPark(pt[0], pt[1])) {
        seg.push(pt);
      } else {
        if (seg.length >= 2) out.push(seg);
        seg = [];
      }
    }
    if (seg.length >= 2) out.push(seg);
  }
  return out;
})();

export function getMinimapTransform(w: number, h: number) {
  const spanX = MINIMAP_BOUNDS.MAX_X - MINIMAP_BOUNDS.MIN_X;
  const spanZ = MINIMAP_BOUNDS.MAX_Z - MINIMAP_BOUNDS.MIN_Z;
  const scale = Math.min(w / spanX, h / spanZ);
  const offsetX = (w - spanX * scale) * 0.5;
  const offsetY = (h - spanZ * scale) * 0.5;
  return {
    scale,
    offsetX,
    offsetY,
    toX: (x: number) => offsetX + (x - MINIMAP_BOUNDS.MIN_X) * scale,
    toY: (z: number) => offsetY + (z - MINIMAP_BOUNDS.MIN_Z) * scale,
    toWorldX: (px: number) => (px - offsetX) / scale + MINIMAP_BOUNDS.MIN_X,
    toWorldZ: (py: number) => (py - offsetY) / scale + MINIMAP_BOUNDS.MIN_Z,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawVoxelBasemap(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isDetailed: boolean,
  toX: (x: number) => number,
  toY: (z: number) => number,
) {
  // 统一国风 2.5D 体素舆图底图（右上角小舆图用 2px 精巧体素格，全屏大舆图用 4px 清晰体素块）
  const cell = isDetailed ? 4 : 2;
  const gw = Math.max(36, Math.round(w / cell));
  const gh = Math.max(16, Math.round(h / cell));
  const lowCanvas = createPlatformCanvas(gw, gh);
  const lowCtx = lowCanvas?.getContext('2d');
  if (!lowCanvas || !lowCtx) return;

  const sx = gw / Math.max(1, w);
  const sy = gh / Math.max(1, h);
  const gx = (wx: number) => Math.round(toX(wx) * sx);
  const gy = (wz: number) => Math.round(toY(wz) * sy);

  lowCtx.imageSmoothingEnabled = false;
  lowCtx.lineJoin = 'miter';
  lowCtx.lineCap = 'butt';

  // 1. 晴朗青绿草坪底色 + 柔和草坪区块层次与点状树冠体素（清爽不杂乱）
  lowCtx.fillStyle = '#82ca78';
  lowCtx.fillRect(0, 0, gw, gh);

  // 轻柔大块草地明暗色块（避免细密棋盘噪点）
  lowCtx.fillStyle = '#75bf6d';
  for (let y = 0; y < gh; y += 2) {
    for (let x = 0; x < gw; x += 2) {
      const hVal = ((x * 73 + y * 151) ^ (x * 19 - y * 37)) & 15;
      if (hVal < 4) {
        lowCtx.fillRect(x, y, 2, 2);
      }
    }
  }
  // 零星林荫深绿体素树丛点缀
  lowCtx.fillStyle = '#5da95a';
  for (let y = 1; y < gh - 1; y += 3) {
    for (let x = 1; x < gw - 1; x += 3) {
      const hVal = ((x * 131 + y * 257) ^ (x * 43 + y * 17)) & 31;
      if (hVal === 3 || hVal === 17) {
        lowCtx.fillRect(x, y, isDetailed ? 2 : 1, isDetailed ? 2 : 1);
      }
    }
  }

  // 2. 暖石驳岸外缘（1 体素宽，凸显体素岸线轮廓）
  for (const poly of WATER_POLYS) {
    if (!poly.length) continue;
    lowCtx.beginPath();
    lowCtx.moveTo(gx(poly[0][0]), gy(poly[0][1]));
    for (let i = 1; i < poly.length; i++) lowCtx.lineTo(gx(poly[i][0]), gy(poly[i][1]));
    lowCtx.closePath();
    lowCtx.lineWidth = isDetailed ? 3 : 2;
    lowCtx.strokeStyle = '#e7dec6';
    lowCtx.stroke();
  }

  // 3. 大明湖三层体素水色（浅水青碧边缘 + 晴空湖蓝主体 + 2.5D 北岸水下投影）
  for (const poly of WATER_POLYS) {
    if (!poly.length) continue;
    lowCtx.beginPath();
    lowCtx.moveTo(gx(poly[0][0]), gy(poly[0][1]));
    for (let i = 1; i < poly.length; i++) lowCtx.lineTo(gx(poly[i][0]), gy(poly[i][1]));
    lowCtx.closePath();
    lowCtx.fillStyle = '#3da6cc';
    lowCtx.fill();
    lowCtx.lineWidth = isDetailed ? 1.6 : 1.1;
    lowCtx.strokeStyle = '#73d3e6';
    lowCtx.stroke();
  }

  // 轻盈体素水波高光条（仅在开阔湖心点缀）
  lowCtx.fillStyle = 'rgba(204, 245, 255, 0.52)';
  for (let y = 3; y < gh - 3; y += isDetailed ? 5 : 4) {
    for (let x = 4; x < gw - 6; x += isDetailed ? 9 : 7) {
      const hVal = ((x * 97 + y * 61) ^ (x * 13)) & 15;
      if (hVal === 2) {
        const pxData = lowCtx.getImageData(x, y, 1, 1).data;
        // 仅落在湖蓝水体区域内绘制水波高光
        if (pxData[2] > 180 && pxData[1] > 140 && pxData[0] < 100) {
          lowCtx.fillRect(x, y, isDetailed ? 3 : 2, 1);
        }
      }
    }
  }

  // 4. 14 座 2.5D 立体体素湖心洲岛（南缘深水投影 + 深绿侧面厚度 + 翠绿顶面）
  for (const poly of ISLAND_POLYS) {
    if (!poly.length) continue;
    // 2.5D 底部水影（向南偏移 1 格）
    lowCtx.beginPath();
    lowCtx.moveTo(gx(poly[0][0]), gy(poly[0][1]) + 1);
    for (let i = 1; i < poly.length; i++) lowCtx.lineTo(gx(poly[i][0]), gy(poly[i][1]) + 1);
    lowCtx.closePath();
    lowCtx.fillStyle = '#247999';
    lowCtx.fill();

    // 岛屿本体
    lowCtx.beginPath();
    lowCtx.moveTo(gx(poly[0][0]), gy(poly[0][1]));
    for (let i = 1; i < poly.length; i++) lowCtx.lineTo(gx(poly[i][0]), gy(poly[i][1]));
    lowCtx.closePath();
    lowCtx.fillStyle = '#92d682';
    lowCtx.fill();
    lowCtx.strokeStyle = '#4f9653';
    lowCtx.lineWidth = 1;
    lowCtx.stroke();
  }

  // 5. 暖青石环湖路与园内步道
  lowCtx.strokeStyle = '#efe7d2';
  lowCtx.lineWidth = isDetailed ? 1.4 : 1;
  for (const line of SCENIC_ROAD_LINES) {
    lowCtx.beginPath();
    lowCtx.moveTo(gx(line[0][0]), gy(line[0][1]));
    for (let i = 1; i < line.length; i++) lowCtx.lineTo(gx(line[i][0]), gy(line[i][1]));
    lowCtx.stroke();
  }

  // 6. 跨水古桥与小东湖木栈桥（暖金体素桥板 + 深棕描边，在湖面上清晰醒目）
  for (const b of BRIDGES) {
    const x1 = gx(b.x1), y1 = gy(b.z1), x2 = gx(b.x2), y2 = gy(b.z2);
    lowCtx.beginPath();
    lowCtx.moveTo(x1, y1);
    lowCtx.lineTo(x2, y2);
    lowCtx.strokeStyle = '#6e4722';
    lowCtx.lineWidth = isDetailed ? 2.6 : 1.8;
    lowCtx.stroke();
    lowCtx.strokeStyle = '#f8cf6a';
    lowCtx.lineWidth = isDetailed ? 1.4 : 1;
    lowCtx.stroke();
  }
  for (const [x1, z1, x2, z2] of XIAODONGHU_BOARDWALKS) {
    lowCtx.beginPath();
    lowCtx.moveTo(gx(x1), gy(z1));
    lowCtx.lineTo(gx(x2), gy(z2));
    lowCtx.strokeStyle = '#d99a54';
    lowCtx.lineWidth = isDetailed ? 1.4 : 1;
    lowCtx.stroke();
  }

  // 临近插值放大至目标画布，呈现干净锐利的国风体素方块轮廓
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(lowCanvas, 0, 0, gw, gh, 0, 0, w, h);

  // 仅全屏大舆图叠加极淡体素经纬方格（4% 透明度，精致不抢眼）
  if (isDetailed) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.045)';
    const gridStep = cell * 4;
    for (let x = gridStep; x < w; x += gridStep) ctx.fillRect(x, 0, 1, h);
    for (let y = gridStep; y < h; y += gridStep) ctx.fillRect(0, y, w, 1);
  }
  ctx.restore();
}

function drawCompassBadge(ctx: CanvasRenderingContext2D, cx: number, cy: number, detailed: boolean) {
  ctx.save();
  if (!detailed) {
    // 右上角体素小舆图：精致迷你体素指北块
    const s = 11;
    const x0 = Math.round(cx - s * 0.5);
    const y0 = Math.round(cy - s * 0.5);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x0 - 1, y0 - 1, s + 2, s + 3);
    ctx.fillStyle = '#fffdf7';
    ctx.fillRect(x0, y0, s, s);
    // 红北蓝南体素像素针
    ctx.fillStyle = '#e04f44';
    ctx.fillRect(x0 + 4, y0 + 2, 3, 3);
    ctx.fillRect(x0 + 5, y0 + 1, 1, 1);
    ctx.fillStyle = '#334155';
    ctx.fillRect(x0 + 4, y0 + 6, 3, 3);
    ctx.restore();
    return;
  }

  // 全屏体素大舆图：硬朗国风体素指北印章
  const s = 22;
  const x0 = Math.round(cx - s * 0.5);
  const y0 = Math.round(cy - s * 0.5);
  drawRoundedRect(ctx, x0, y0 + 2, s, s, 4);
  ctx.fillStyle = '#1e293b';
  ctx.fill();
  drawRoundedRect(ctx, x0, y0, s, s, 4);
  ctx.fillStyle = '#fffdf7';
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // 北针（朱砂）
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(cx, y0 + 3.5);
  ctx.lineTo(cx + 3.8, cy);
  ctx.lineTo(cx - 3.8, cy);
  ctx.closePath();
  ctx.fill();

  // 南针（墨青）
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.moveTo(cx, y0 + s - 3.5);
  ctx.lineTo(cx + 3.4, cy);
  ctx.lineTo(cx - 3.4, cy);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#1e293b';
  ctx.font = '800 10px WK, "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('北', cx, y0 + s + 4);
  ctx.restore();
}

function drawStaticBasemap(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isDetailed: boolean,
  toX: (x: number) => number,
  toY: (z: number) => number,
) {
  // 0. 青绿园林底色（取代死黑空洞，让环湖绿地与水色自然相融）
  const landGrad = ctx.createLinearGradient(0, 0, w, h);
  landGrad.addColorStop(0, '#193531');
  landGrad.addColorStop(0.5, '#1d3d37');
  landGrad.addColorStop(1, '#152e2c');
  ctx.fillStyle = landGrad;
  ctx.fillRect(0, 0, w, h);

  const auraGrad = ctx.createRadialGradient(w * 0.48, h * 0.46, h * 0.08, w * 0.48, h * 0.5, w * 0.62);
  auraGrad.addColorStop(0, 'rgba(72, 168, 154, 0.2)');
  auraGrad.addColorStop(0.7, 'rgba(32, 92, 88, 0.08)');
  auraGrad.addColorStop(1, 'rgba(10, 22, 24, 0.34)');
  ctx.fillStyle = auraGrad;
  ctx.fillRect(0, 0, w, h);

  // 1. 大明湖水体
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = isDetailed ? 'rgba(165, 232, 226, 0.28)' : 'rgba(150, 224, 220, 0.22)';
  ctx.lineWidth = isDetailed ? 5.5 : 2.6;
  for (const poly of WATER_POLYS) {
    if (!poly.length) continue;
    ctx.beginPath();
    ctx.moveTo(toX(poly[0][0]), toY(poly[0][1]));
    for (let i = 1; i < poly.length; i++) ctx.lineTo(toX(poly[i][0]), toY(poly[i][1]));
    ctx.closePath();
    ctx.stroke();
  }

  const waterGrad = ctx.createLinearGradient(0, 0, 0, h);
  waterGrad.addColorStop(0, '#2a85a1');
  waterGrad.addColorStop(0.55, '#21718c');
  waterGrad.addColorStop(1, '#1a5b75');
  ctx.fillStyle = waterGrad;
  for (const poly of WATER_POLYS) {
    if (!poly.length) continue;
    ctx.beginPath();
    ctx.moveTo(toX(poly[0][0]), toY(poly[0][1]));
    for (let i = 1; i < poly.length; i++) ctx.lineTo(toX(poly[i][0]), toY(poly[i][1]));
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = isDetailed ? 'rgba(176, 238, 244, 0.45)' : 'rgba(160, 228, 236, 0.3)';
  ctx.lineWidth = isDetailed ? 1.15 : 0.7;
  for (const poly of WATER_POLYS) {
    if (!poly.length) continue;
    ctx.beginPath();
    ctx.moveTo(toX(poly[0][0]), toY(poly[0][1]));
    for (let i = 1; i < poly.length; i++) ctx.lineTo(toX(poly[i][0]), toY(poly[i][1]));
    ctx.closePath();
    ctx.stroke();
  }

  // 2. 14 座湖心洲岛
  const islandGrad = ctx.createLinearGradient(0, 0, 0, h);
  islandGrad.addColorStop(0, '#3e996b');
  islandGrad.addColorStop(1, '#2d7654');
  ctx.fillStyle = islandGrad;
  ctx.strokeStyle = isDetailed ? 'rgba(228, 242, 214, 0.56)' : 'rgba(210, 236, 198, 0.3)';
  ctx.lineWidth = isDetailed ? 1.1 : 0.6;
  for (const poly of ISLAND_POLYS) {
    if (!poly.length) continue;
    ctx.beginPath();
    ctx.moveTo(toX(poly[0][0]), toY(poly[0][1]));
    for (let i = 1; i < poly.length; i++) ctx.lineTo(toX(poly[i][0]), toY(poly[i][1]));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // 3. 园内游步道与环湖路
  ctx.strokeStyle = isDetailed ? 'rgba(236, 222, 186, 0.32)' : 'rgba(236, 222, 186, 0.22)';
  ctx.lineWidth = isDetailed ? 1.2 : 0.75;
  for (const line of SCENIC_ROAD_LINES) {
    ctx.beginPath();
    ctx.moveTo(toX(line[0][0]), toY(line[0][1]));
    for (let i = 1; i < line.length; i++) ctx.lineTo(toX(line[i][0]), toY(line[i][1]));
    ctx.stroke();
  }

  // 4. 跨水古桥与小东湖木栈桥（单源引用 XIAODONGHU_BOARDWALKS）
  ctx.strokeStyle = isDetailed ? '#f5dca0' : 'rgba(245, 220, 160, 0.76)';
  ctx.lineWidth = isDetailed ? 1.9 : 1.05;
  for (const b of BRIDGES) {
    ctx.beginPath();
    ctx.moveTo(toX(b.x1), toY(b.z1));
    ctx.lineTo(toX(b.x2), toY(b.z2));
    ctx.stroke();
  }
  ctx.strokeStyle = isDetailed ? '#dda96b' : 'rgba(221, 169, 107, 0.68)';
  ctx.lineWidth = isDetailed ? 1.5 : 0.85;
  for (const [x1, z1, x2, z2] of XIAODONGHU_BOARDWALKS) {
    ctx.beginPath();
    ctx.moveTo(toX(x1), toY(z1));
    ctx.lineTo(toX(x2), toY(z2));
    ctx.stroke();
  }
}

export function renderDamingMinimap(
  canvas: HTMLCanvasElement,
  playerX: number,
  playerZ: number,
  playerYaw: number,
  visitedIds: Set<string>,
  targets: MinimapTargetDot[],
  detailed?: boolean,
  highlightedLandmarkId?: string | null,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // 自适应 Retina 高分屏 DPR（优先读 ResizeObserver 缓存，避免 15Hz 强制同步布局回流）
  const dpr = Math.min(getDefaultPlatformAdapter().getDevicePixelRatio() || 1, 2.5);
  const observed = CANVAS_OBSERVED.has(canvas);
  let cachedCss = observed ? CANVAS_CSS_SIZE.get(canvas) : undefined;
  if (!cachedCss) {
    const rawW = (canvas as { clientWidth?: number }).clientWidth ?? 0;
    const rawH = (canvas as { clientHeight?: number }).clientHeight ?? 0;
    if (rawW > 0 && rawH > 0) {
      cachedCss = { w: rawW, h: rawH };
      if (observed) CANVAS_CSS_SIZE.set(canvas, cachedCss);
    }
  }
  const cssW = cachedCss?.w ?? 0;
  const cssH = cachedCss?.h ?? 0;
  let w: number;
  let h: number;
  let effectiveDpr = 1;
  if (cssW > 0 && cssH > 0) {
    const targetW = Math.max(1, Math.round(cssW * dpr));
    const targetH = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    w = cssW;
    h = cssH;
    effectiveDpr = dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  } else {
    w = canvas.width;
    h = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  const isDetailed = detailed ?? w >= 420;
  const { toX, toY } = getMinimapTransform(w, h);

  // 优先命中静态离屏底图缓存，大幅削减实时重绘 CPU 开销
  if (canvas.width > 0 && canvas.height > 0) {
    const cacheKey = `${canvas.width}x${canvas.height}_${effectiveDpr.toFixed(2)}_${isDetailed ? 1 : 0}`;
    let cached = BASEMAP_CACHE.get(cacheKey);
    if (!cached) {
      if (BASEMAP_CACHE.size >= 4) BASEMAP_CACHE.clear();
      const created = createPlatformCanvas(canvas.width, canvas.height);
      if (created) {
        const bctx = created.getContext('2d');
        if (bctx) {
          bctx.setTransform(effectiveDpr, 0, 0, effectiveDpr, 0, 0);
          drawVoxelBasemap(bctx, w, h, isDetailed, toX, toY);
          BASEMAP_CACHE.set(cacheKey, created);
          cached = created;
        }
      }
    }
    if (cached) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(cached, 0, 0, w, h);
      ctx.restore();
    } else {
      drawVoxelBasemap(ctx, w, h, isDetailed, toX, toY);
    }
  } else {
    drawVoxelBasemap(ctx, w, h, isDetailed, toX, toY);
  }

  // 5. 景点体素标记（右上小舆图清爽精巧点位不遮湖面，全屏舆图用 2.5D 立体方块标）
  for (const lm of LANDMARKS) {
    const visited = visitedIds.has(lm.id);
    const isHovered = isDetailed && highlightedLandmarkId === lm.id;
    const lx = toX(lm.x);
    const ly = toY(lm.z);

    if (!isDetailed) {
      // 小舆图仅用干净克制的 2.5~3px 方块标 + 极细底影，让湖面与洲岛主体清晰呼吸
      const sz = visited ? 3 : 2;
      const rx = Math.round(lx - sz * 0.5);
      const ry = Math.round(ly - sz * 0.5);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.fillRect(rx, ry + 1, sz, sz);
      ctx.fillStyle = visited ? '#f59e0b' : 'rgba(255, 253, 247, 0.88)';
      ctx.fillRect(rx, ry, sz, sz);
      continue;
    }

    if (isHovered) {
      const hs = 14;
      const hx = Math.round(lx - hs * 0.5);
      const hy = Math.round(ly - hs * 0.5);
      ctx.fillStyle = 'rgba(254, 240, 138, 0.42)';
      ctx.fillRect(hx, hy, hs, hs);
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(hx + 0.5, hy + 0.5, hs - 1, hs - 1);
    }

    const sz = isHovered ? 8 : visited ? 7 : 5.5;
    const rx = Math.round(lx - sz * 0.5);
    const ry = Math.round(ly - sz * 0.5);
    // 2.5D 硬投影 + 深墨边框 + 鎏金/暖白方块
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(rx - 1, ry - 1, sz + 2, sz + 3);
    ctx.fillStyle = isHovered ? '#fef08a' : visited ? '#f59e0b' : '#fffdf7';
    ctx.fillRect(rx, ry, sz, sz);
    if (visited && !isHovered) {
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(rx + 1, ry + 1, 2, 2);
    }
  }

  // 6. 全景导览模式：精选核心景点胶囊铭牌（清爽通透，不叠字不杂乱）
  if (isDetailed) {
    const lmById = new Map(LANDMARKS.map((lm) => [lm.id, lm]));
    const compact = w < 540;
    const fontPx = compact ? 9.5 : 10.5;
    const placed: Array<[number, number, number, number]> = [];
    const canPlace = (x0: number, y0: number, x1: number, y1: number) => {
      for (let i = 0; i < placed.length; i++) {
        const b = placed[i];
        if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) return false;
      }
      placed.push([x0, y0, x1, y1]);
      return true;
    };

    // 预留左上指北针与「卦」标位置
    const fxReserve = toX(FORTUNE_NPC_POS.x);
    const fyReserve = toY(FORTUNE_NPC_POS.z);
    placed.push([fxReserve - 8, fyReserve - 8, fxReserve + 8, fyReserve + 8]);
    placed.push([4, 4, 38, 42]);

    ctx.save();
    ctx.font = `600 ${fontPx}px WK, "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const drawPillLabel = (
      label: string,
      cx: number,
      cy: number,
      visited: boolean,
      hovered: boolean,
      force = false,
    ) => {
      const textW = ctx.measureText(label).width;
      const padX = hovered ? 6.5 : 5;
      const pillW = textW + padX * 2;
      const pillH = fontPx + (hovered ? 6 : 4.5);
      const halfW = pillW * 0.5;
      const halfH = pillH * 0.5;
      const clampedX = Math.max(halfW + 6, Math.min(w - halfW - 6, cx));
      const clampedY = Math.max(halfH + 6, Math.min(h - halfH - 6, cy));

      if (!force && !canPlace(clampedX - halfW - 2, clampedY - halfH - 2, clampedX + halfW + 2, clampedY + halfH + 2)) {
        return false;
      }

      const px0 = Math.round(clampedX - halfW);
      const py0 = Math.round(clampedY - halfH);
      const pw = Math.round(pillW);
      const ph = Math.round(pillH);

      // 体素风硬朗方角铭牌（浅奶白 / 暖金 / 朱砂悬停 + 深墨硬底影，与大厅体素卡片完全一致！）
      drawRoundedRect(ctx, px0, py0 + 2, pw, ph, 4);
      ctx.fillStyle = '#1e293b';
      ctx.fill();

      drawRoundedRect(ctx, px0, py0, pw, ph, 4);
      ctx.fillStyle = hovered ? '#dc2626' : visited ? '#fef3c7' : 'rgba(255, 253, 247, 0.94)';
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = hovered ? 1.6 : 1.25;
      ctx.stroke();

      ctx.fillStyle = hovered ? '#fffbeb' : visited ? '#92400e' : '#1e293b';
      ctx.fillText(label, clampedX, clampedY + 0.4);
      return true;
    };

    const orderedIds: string[] = [];
    const seenIds = new Set<string>();
    for (const id of PRIORITY_LANDMARK_IDS) {
      if (lmById.has(id) && !seenIds.has(id)) {
        seenIds.add(id);
        orderedIds.push(id);
      }
    }
    for (const lm of LANDMARKS) {
      if (!seenIds.has(lm.id)) {
        seenIds.add(lm.id);
        orderedIds.push(lm.id);
      }
    }

    for (const id of orderedIds) {
      if (id === highlightedLandmarkId) continue;
      const lm = lmById.get(id);
      if (!lm) continue;
      const label = lm.name.split(' · ')[0].replace(/^大明湖/, '');
      const lx = toX(lm.x);
      const ly = toY(lm.z);
      const offsetY = fontPx * 0.5 + 9.5;
      const textHalfW = ctx.measureText(label).width * 0.5 + 8;
      const preferTop =
        id === 'beijige' ||
        id === 'northgate' ||
        id === 'huibolou' ||
        id === 'eastgate' ||
        id === 'minghulou' ||
        id === 'pingyuanlou' ||
        id === 'ocean_world';
      const candidates: Array<[number, number]> = preferTop
        ? [
            [lx, ly - offsetY],
            [lx, ly + offsetY],
            [lx + textHalfW + 4, ly],
            [lx - textHalfW - 4, ly],
          ]
        : [
            [lx, ly + offsetY],
            [lx, ly - offsetY],
            [lx + textHalfW + 4, ly],
            [lx - textHalfW - 4, ly],
          ];
      for (const [cx, cy] of candidates) {
        if (drawPillLabel(label, cx, cy, visitedIds.has(lm.id), false)) break;
      }
    }

    // 悬停或列表高亮的地标：始终最顶层醒目显示完整名称
    if (highlightedLandmarkId) {
      const hlm = lmById.get(highlightedLandmarkId);
      if (hlm) {
        const lx = toX(hlm.x);
        const ly = toY(hlm.z);
        const preferBelow = ly < 28;
        drawPillLabel(hlm.name, lx, preferBelow ? ly + 17 : ly - 17, visitedIds.has(hlm.id), true, true);
      }
    }
    ctx.restore();
  }

  // 7. 北极阁算卦道长标记（统一国风体素朱砂方印）
  const fx = toX(FORTUNE_NPC_POS.x);
  const fy = toY(FORTUNE_NPC_POS.z);
  ctx.save();
  if (!isDetailed) {
    const rx = Math.round(fx - 2.5);
    const ry = Math.round(fy - 2.5);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(rx - 1, ry - 1, 7, 8);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(rx, ry, 5, 5);
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(rx + 2, ry + 2, 1, 1);
  } else {
    const s = 13;
    const rx = Math.round(fx - s * 0.5);
    const ry = Math.round(fy - s * 0.5);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(rx - 1, ry - 1, s + 2, s + 3);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(rx, ry, s, s);
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 1;
    ctx.strokeRect(rx + 1, ry + 1, s - 2, s - 2);
    ctx.fillStyle = '#fef9c3';
    ctx.font = '800 8.5px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('卦', fx, fy + 0.4);
  }
  ctx.restore();

  // 8. AI 靶子 / 红蓝队员点位
  for (const t of targets) {
    if (!t.alive) continue;
    const tx = toX(t.x);
    const ty = toY(t.z);
    const fill = t.team === 'red' ? '#ff4d6d' : t.team === 'blue' ? '#38bdf8' : '#fbbf24';
    if (!isDetailed) {
      const rx = Math.round(tx - 2);
      const ry = Math.round(ty - 2);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(rx - 1, ry - 1, 6, 6);
      ctx.fillStyle = fill;
      ctx.fillRect(rx, ry, 4, 4);
    } else {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(tx, ty, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 9. 玩家扇形视野光锥 + 鎏金导航箭头
  const px = toX(playerX);
  const py = toY(playerZ);
  const arrowScale = isDetailed ? 1.2 : 0.94;
  const coneRadius = isDetailed ? 22 : 15;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-playerYaw + Math.PI);

  const coneGrad = ctx.createRadialGradient(0, 0, 1.5, 0, 0, coneRadius);
  coneGrad.addColorStop(0, 'rgba(253, 224, 71, 0.34)');
  coneGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, coneRadius, -Math.PI * 0.5 - 0.48, -Math.PI * 0.5 + 0.48);
  ctx.closePath();
  ctx.fill();

  ctx.scale(arrowScale, arrowScale);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 3;
  ctx.fillStyle = '#fde047';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -5.5);
  ctx.lineTo(4.1, 4.4);
  ctx.lineTo(0, 2.1);
  ctx.lineTo(-4.1, 4.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 10. 左上角朱砂指北针
  drawCompassBadge(ctx, isDetailed ? 20 : 9.5, isDetailed ? 18 : 9.5, isDetailed);
}
