import * as THREE from 'three';
import { createPlatformCanvas } from '../../platformAdapter';

/**
 * 3D 棋牌共享纹理缓存池（按需生成、跨局复用、零重复绘制；Node 无 DOM 环境下安全回退）
 */
const textureCache = new Map<string, THREE.CanvasTexture>();

export function getOrCreateTexture(
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture | null {
  const cached = textureCache.get(key);
  if (cached) return cached;

  const canvas = createPlatformCanvas(width, height);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  tex.userData.keepAlive = true;
  textureCache.set(key, tex);
  return tex;
}

export function disposeBoardTextureCache(prefix?: string): void {
  for (const [key, tex] of Array.from(textureCache.entries())) {
    if (prefix && !key.startsWith(prefix)) continue;
    const img = tex.image as { width?: number; height?: number } | undefined;
    tex.dispose();
    if (img && typeof img.width === 'number' && typeof img.height === 'number') {
      img.width = 0;
      img.height = 0;
    }
    textureCache.delete(key);
  }
}

export function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
