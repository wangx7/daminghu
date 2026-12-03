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

/** 1. 狮虎兽（4×4 斗兽暗棋）3D 方牌正面浮雕纹理（红玛瑙 / 蓝青金 + 阶位角标） */
export function getJunglePieceTexture(side: 'red' | 'blue', icon: string, name: string, rank: number): THREE.CanvasTexture | null {
  return getOrCreateTexture(`jg2:${side}:${rank}`, 224, 224, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    if (side === 'red') {
      bg.addColorStop(0, '#991b1b');
      bg.addColorStop(0.5, '#dc2626');
      bg.addColorStop(1, '#7f1d1d');
    } else {
      bg.addColorStop(0, '#1e3a8a');
      bg.addColorStop(0.5, '#2563eb');
      bg.addColorStop(1, '#172554');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 雕花鎏金双边框与四角瑞纹折角
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 20, w - 40, h - 40);

    // 左上角战力阶位角标（1~8 一眼辨强弱；1阶鼠特标★克象！）
    ctx.fillStyle = '#fef08a';
    ctx.font = '900 28px "PingFang SC", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(rank === 1 ? '1★' : `${rank}`, 28, 24);

    // 中心神兽大图标 + 楷书大字
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '82px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
    ctx.fillText(icon, w / 2, h * 0.43);

    ctx.fillStyle = '#fffbeb';
    ctx.font = '900 46px "STKaiti", "KaiTi", "PingFang SC", serif';
    ctx.fillText(name, w / 2, h * 0.78);
  });
}

/** 1B. 狮虎兽（4×4 斗兽暗棋）未翻开乌木鎏金祥云牌背纹理 */
export function getJungleMysteryBackTexture(): THREE.CanvasTexture | null {
  return getOrCreateTexture('jg2:back', 224, 224, (ctx, w, h) => {
    const bg = ctx.createRadialGradient(w / 2, h / 2, 16, w / 2, h / 2, 140);
    bg.addColorStop(0, '#1e293b');
    bg.addColorStop(0.6, '#0f172a');
    bg.addColorStop(1, '#090d16');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 鎏金回纹双框
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(22, 22, w - 44, h - 44);

    // 中心瑞兽星盘圆环
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 62, 0, Math.PI * 2);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 4.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 48, 0, Math.PI * 2);
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#fde68a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 54px "STKaiti", "KaiTi", "PingFang SC", serif';
    ctx.fillText('兽', w / 2, h / 2 + 2);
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

/** 5. 斗地主高清 3D 扑克牌正面纹理（专为近景 3D 弧形立牌托架优化，超清角标秒识牌！） */
export function getPokerCardTexture(card: DdzCard): THREE.CanvasTexture | null {
  return getOrCreateTexture(`ddz2:${card.suit}:${card.rank}`, 224, 320, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (card.suit === 'joker') {
      grad.addColorStop(0, '#fefce8');
      grad.addColorStop(1, '#fef08a');
    } else {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(1, '#f8fafc');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = card.suit === 'joker' ? '#eab308' : '#cbd5e1';
    ctx.lineWidth = 8;
    ctx.strokeRect(5, 5, w - 10, h - 10);

    ctx.fillStyle = card.isRed ? '#dc2626' : '#0f172a';
    if (card.suit === 'joker') {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = '900 44px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText('J', 18, 16);
      ctx.fillText('O', 18, 60);
      ctx.fillText('K', 18, 104);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 68px "STKaiti", "PingFang SC", sans-serif';
      ctx.fillText(card.rank === 17 ? '大' : '小', w * 0.58, h * 0.36);
      ctx.fillText('王', w * 0.58, h * 0.64);
      ctx.font = '48px sans-serif';
      ctx.fillText('👑', w * 0.58, h * 0.86);
      return;
    }

    // 左上超清大角标（叠牌露出左侧 40% 时依然 100% 清晰可读！）
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = card.label === '10' ? '900 54px Arial, sans-serif' : '900 62px Arial, sans-serif';
    ctx.fillText(card.label, 16, 14);
    ctx.font = '50px sans-serif';
    ctx.fillText(card.suit, 18, 78);

    // 牌心大花色
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '116px sans-serif';
    ctx.fillText(card.suit, w * 0.56, h * 0.6);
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

/** 7. 大众国标麻将高清 3D 象牙牌面纹理（含左上角数字角标与温润凹刻边框，近景立牌架秒认！） */
export function getMahjongTileTexture(tile: number): THREE.CanvasTexture | null {
  return getOrCreateTexture(`mj2:${tile}`, 192, 256, (ctx, w, h) => {
    const meta = MJ_TILE_META[tile];
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#fffef9');
    grad.addColorStop(1, '#ede6d6');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#d4cbb8';
    ctx.lineWidth = 8;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.strokeStyle = 'rgba(180, 165, 140, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    ctx.fillStyle = meta.color;
    // 左上角阿拉伯数字角标（手机/3D视角一秒读牌！）
    if (meta.num > 0) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = '900 40px Arial, sans-serif';
      ctx.fillText(String(meta.num), 20, 16);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (meta.bottomText) {
      ctx.font = '900 88px "STKaiti", "KaiTi", "PingFang SC", serif';
      ctx.fillText(meta.topText, w / 2, h * 0.43);
      ctx.font = '900 58px "STKaiti", "PingFang SC", serif';
      ctx.fillText(meta.bottomText, w / 2, h * 0.78);
    } else {
      ctx.font = '900 112px "STKaiti", "KaiTi", "PingFang SC", serif';
      ctx.fillText(meta.topText, w / 2, h * 0.54);
    }
  });
}
