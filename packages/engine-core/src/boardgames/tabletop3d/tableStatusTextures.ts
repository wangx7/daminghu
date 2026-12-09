import * as THREE from 'three';
import { createPlatformCanvas } from '../../platformAdapter';
import type { TabletopSettlementSummary } from './types';
import { getOrCreateTexture, roundRectPath } from './textureCanvas';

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

/** 9. 3D 悬浮战报牌动态纹理（单局结束后创建，随舞台隐藏释放） */
export function createSettlementPlaqueTexture(
  s: TabletopSettlementSummary,
  accent: string,
): THREE.CanvasTexture | null {
  const canvas = createPlatformCanvas(1024, 640);
  if (!canvas) return null;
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
