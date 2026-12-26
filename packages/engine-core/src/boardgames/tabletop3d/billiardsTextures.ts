import type * as THREE from 'three';
import { getOrCreateTexture } from './textureCanvas';

const BILLIARD_COLORS = ['#f8fafc', '#facc15', '#2563eb', '#ef4444', '#7c3aed', '#f97316', '#16a34a', '#9f1239', '#0b0f19'];

/** 8. 台球彩球贴图：实心 / 花色条纹 / 黑八 / 母球（256×128 紧凑尺寸，显存从 ~44.7MB 降至 ~2.8MB，球体清晰度无损） */
export function getBilliardBallTexture(id: number): THREE.CanvasTexture | null {
  const tex = getOrCreateTexture(`bl:${id}`, 256, 128, (ctx, w, h) => {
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
        ctx.arc(cx, h / 2, h * 0.04, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    for (const cx of [w * 0.25, w * 0.75]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, h / 2, h * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.font = `900 ${Math.round(h * 0.22)}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(id), cx, h / 2 + h * 0.012);
    }
  });
  if (tex) tex.anisotropy = 4;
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
