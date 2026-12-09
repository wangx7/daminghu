import type * as THREE from 'three';
import { CHECKERS_CORNER_META, CHECKERS_HOLES } from '../engines/checkersEngine';
import { getOrCreateTexture, roundRectPath } from './textureCanvas';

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
