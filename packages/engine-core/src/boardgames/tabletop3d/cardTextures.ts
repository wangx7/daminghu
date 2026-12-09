import type * as THREE from 'three';
import type { DdzCard, PokerSuit } from '../engines/doudizhuEngine';
import { getOrCreateTexture, roundRectPath } from './textureCanvas';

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
