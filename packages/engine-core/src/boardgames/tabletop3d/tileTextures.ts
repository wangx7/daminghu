import * as THREE from 'three';
import type { DdzCard } from '../engines/doudizhuEngine';
import { MJ_TILE_META } from '../engines/mahjongEngine';

/**
 * 3D 棋牌共享纹理缓存池（按需生成、跨局复用、零重复绘制；Node 无 DOM 环境下安全回退）
 */
const textureCache = new Map<string, THREE.CanvasTexture>();

function getOrCreateTexture(
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture | null {
  const cached = textureCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  (tex.userData as { keepAlive?: boolean }).keepAlive = true;
  textureCache.set(key, tex);
  return tex;
}

/** 1. 狮虎兽（斗兽棋）3D 棋子顶面纹理 */
export function getJunglePieceTexture(side: 'red' | 'blue', icon: string, name: string, rank: number): THREE.CanvasTexture | null {
  return getOrCreateTexture(`jg:${side}:${rank}`, 192, 192, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const grad = ctx.createRadialGradient(cx - 18, cy - 20, 12, cx, cy, 90);
    if (side === 'red') {
      grad.addColorStop(0, '#ff6b6b');
      grad.addColorStop(0.65, '#c81e1e');
      grad.addColorStop(1, '#7f1d1d');
    } else {
      grad.addColorStop(0, '#60a5fa');
      grad.addColorStop(0.65, '#1d4ed8');
      grad.addColorStop(1, '#1e3a8a');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 92, 0, Math.PI * 2);
    ctx.fill();

    // 鎏金外环
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, 84, 0, Math.PI * 2);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '72px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
    ctx.fillText(icon, cx, cy - 18);

    ctx.fillStyle = '#fffbeb';
    ctx.font = '900 42px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(name, cx, cy + 44);
  });
}

/** 2. 中国象棋 3D 檀木棋盘顶面纹理（高清楚河汉界 + 九宫斜线 + 兵炮星位） */
export function getXiangqiBoardTexture(): THREE.CanvasTexture | null {
  return getOrCreateTexture('xq:board', 1024, 1152, (ctx, w, h) => {
    // 温润老花梨/楠木渐变底色 + 细腻木纹
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#efd39d');
    bg.addColorStop(0.5, '#e2bc7b');
    bg.addColorStop(1, '#d2a35d');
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

    // 雕花外框
    ctx.strokeStyle = '#5c3317';
    ctx.lineWidth = 10;
    ctx.strokeRect(padX - 24, padY - 24, w - padX * 2 + 48, h - padY * 2 + 48);
    ctx.lineWidth = 4;
    ctx.strokeRect(padX - 10, padY - 10, w - padX * 2 + 20, h - padY * 2 + 20);

    // 10 横线
    ctx.strokeStyle = '#4a2511';
    ctx.lineWidth = 4.2;
    for (let r = 0; r < 10; r++) {
      const y = padY + r * cellH;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(w - padX, y);
      ctx.stroke();
    }

    // 左右通天竖线
    ctx.beginPath();
    ctx.moveTo(padX, padY);
    ctx.lineTo(padX, h - padY);
    ctx.moveTo(w - padX, padY);
    ctx.lineTo(w - padX, h - padY);
    ctx.stroke();

    // 中间 7 竖线（楚河汉界断开）
    for (let c = 1; c <= 7; c++) {
      const x = padX + c * cellW;
      ctx.beginPath();
      ctx.moveTo(x, padY);
      ctx.lineTo(x, padY + 4 * cellH);
      ctx.moveTo(x, padY + 5 * cellH);
      ctx.lineTo(x, h - padY);
      ctx.stroke();
    }

    // 上下九宫斜线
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

    // 楚河 · 汉界书法大字
    ctx.fillStyle = '#5c2e14';
    ctx.font = '900 56px "STKaiti", "KaiTi", "PingFang SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const riverY = padY + 4.5 * cellH;
    ctx.fillText('楚  河', padX + 2 * cellW, riverY);
    ctx.fillText('汉  界', padX + 6 * cellW, riverY);
  });
}

/** 3. 中国象棋 3D 雕刻木棋子顶面纹理 */
export function getXiangqiPieceTexture(side: 'red' | 'black', label: string): THREE.CanvasTexture | null {
  return getOrCreateTexture(`xq:${side}:${label}`, 192, 192, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const grad = ctx.createRadialGradient(cx - 18, cy - 22, 10, cx, cy, 92);
    grad.addColorStop(0, '#fffaf0');
    grad.addColorStop(0.7, '#eed5a7');
    grad.addColorStop(1, '#c89e5d');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 94, 0, Math.PI * 2);
    ctx.fill();

    const ink = side === 'red' ? '#b91c1c' : '#111827';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(cx, cy, 78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 69, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = ink;
    ctx.font = '900 94px "STKaiti", "KaiTi", "PingFang SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + 5);
  });
}

/** 4. 五子棋 3D 榧木棋盘 15×15 顶面纹理 */
export function getGomokuBoardTexture(): THREE.CanvasTexture | null {
  return getOrCreateTexture('gm:board', 1024, 1024, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#ecc882');
    bg.addColorStop(0.5, '#dfb363');
    bg.addColorStop(1, '#c99748');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(110, 68, 22, 0.08)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 36; i++) {
      const y = (i / 36) * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + Math.sin(i * 0.7) * 10);
      ctx.stroke();
    }

    const pad = w / 16;
    const step = (w - pad * 2) / 14;
    ctx.strokeStyle = '#3b2410';
    ctx.lineWidth = 3.2;
    for (let i = 0; i < 15; i++) {
      const p = pad + i * step;
      ctx.beginPath();
      ctx.moveTo(pad, p);
      ctx.lineTo(w - pad, p);
      ctx.moveTo(p, pad);
      ctx.lineTo(p, h - pad);
      ctx.stroke();
    }

    // 5 个星位（天元 + 四角星）
    ctx.fillStyle = '#2d1a0a';
    for (const [r, c] of [[3, 3], [3, 11], [7, 7], [11, 3], [11, 11]]) {
      ctx.beginPath();
      ctx.arc(pad + c * step, pad + r * step, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** 5. 斗地主 3D 扑克牌正面纹理 */
export function getPokerCardTexture(card: DdzCard): THREE.CanvasTexture | null {
  return getOrCreateTexture(`ddz:${card.suit}:${card.rank}`, 160, 224, (ctx, w, h) => {
    ctx.fillStyle = card.suit === 'joker' ? '#fefce8' : '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = card.suit === 'joker' ? '#eab308' : '#cbd5e1';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    ctx.fillStyle = card.isRed ? '#dc2626' : '#0f172a';
    if (card.suit === 'joker') {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 44px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(card.rank === 17 ? '大' : '小', w / 2, h * 0.34);
      ctx.fillText('王', w / 2, h * 0.62);
      ctx.font = '32px sans-serif';
      ctx.fillText('👑', w / 2, h * 0.84);
      return;
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '900 42px "PingFang SC", Arial, sans-serif';
    ctx.fillText(card.label, 14, 12);
    ctx.font = '34px sans-serif';
    ctx.fillText(card.suit, 16, 56);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '82px sans-serif';
    ctx.fillText(card.suit, w / 2 + 6, h * 0.62);
  });
}

/** 6. 扑克牌精美青花瓷牌背纹理 */
export function getPokerBackTexture(): THREE.CanvasTexture | null {
  return getOrCreateTexture('ddz:back', 160, 224, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    const grad = ctx.createLinearGradient(12, 12, w - 12, h - 12);
    grad.addColorStop(0, '#1e3a8a');
    grad.addColorStop(1, '#1d4ed8');
    ctx.fillStyle = grad;
    ctx.fillRect(12, 12, w - 24, h - 24);
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.fillStyle = '#fde68a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 44px "STKaiti", serif';
    ctx.fillText('明湖', w / 2, h / 2);
  });
}

/** 7. 大众国标麻将 3D 象牙牌面纹理（含左上角数字角标，远看秒认！） */
export function getMahjongTileTexture(tile: number): THREE.CanvasTexture | null {
  return getOrCreateTexture(`mj:${tile}`, 144, 192, (ctx, w, h) => {
    const meta = MJ_TILE_META[tile];
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#fffdf7');
    grad.addColorStop(1, '#ede8dc');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#d6cfc2';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    ctx.fillStyle = meta.color;
    // 左上角阿拉伯数字角标（手机/3D视角一秒读牌！）
    if (meta.num > 0) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = '900 32px Arial, sans-serif';
      ctx.fillText(String(meta.num), 14, 10);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (meta.bottomText) {
      ctx.font = '900 66px "STKaiti", "PingFang SC", serif';
      ctx.fillText(meta.topText, w / 2, h * 0.44);
      ctx.font = '900 42px "PingFang SC", serif';
      ctx.fillText(meta.bottomText, w / 2, h * 0.78);
    } else {
      ctx.font = '900 84px "STKaiti", "PingFang SC", serif';
      ctx.fillText(meta.topText, w / 2, h * 0.54);
    }
  });
}
