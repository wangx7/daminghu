import type * as THREE from 'three';
import { MJ_TILE_META } from '../engines/mahjongEngine';
import { getOrCreateTexture, roundRectPath } from './textureCanvas';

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
