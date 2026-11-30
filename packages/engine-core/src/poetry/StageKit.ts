import * as THREE from 'three';
import type { PoetryShowMeta } from '@daminghu/shared';
import { Vox } from '../legacy/voxel/vox.js';

export interface CameraKeyframe {
  time: number;
  pos: [number, number, number];
  lookAt: [number, number, number];
}

/** 平滑余弦关键帧运镜插值器 */
export function evalCameraTrack(
  keyframes: CameraKeyframe[],
  elapsed: number,
  outPos: THREE.Vector3,
  outLook: THREE.Vector3,
) {
  if (!keyframes.length) return;
  if (elapsed <= keyframes[0].time || keyframes.length === 1) {
    outPos.set(...keyframes[0].pos);
    outLook.set(...keyframes[0].lookAt);
    return;
  }
  const last = keyframes[keyframes.length - 1];
  if (elapsed >= last.time) {
    outPos.set(...last.pos);
    outLook.set(...last.lookAt);
    return;
  }
  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    if (elapsed >= a.time && elapsed <= b.time) {
      const rawT = (elapsed - a.time) / Math.max(1e-4, b.time - a.time);
      // 平滑 S 曲线
      const t = rawT * rawT * (3 - 2 * rawT);
      outPos.set(
        a.pos[0] + (b.pos[0] - a.pos[0]) * t,
        a.pos[1] + (b.pos[1] - a.pos[1]) * t,
        a.pos[2] + (b.pos[2] - a.pos[2]) * t,
      );
      outLook.set(
        a.lookAt[0] + (b.lookAt[0] - a.lookAt[0]) * t,
        a.lookAt[1] + (b.lookAt[1] - a.lookAt[1]) * t,
        a.lookAt[2] + (b.lookAt[2] - a.lookAt[2]) * t,
      );
      return;
    }
  }
}

/** 创建 3D 湖面上空悬浮的鎏金书法意境名句 Sprite */
export function createFloatingCalligraphy(text: string, sub = ''): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 1024, 256);

  // 淡金水墨光晕
  const grad = ctx.createRadialGradient(512, 120, 20, 512, 120, 440);
  grad.addColorStop(0, 'rgba(253, 230, 138, 0.22)');
  grad.addColorStop(1, 'rgba(253, 230, 138, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 256);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(20, 10, 0, 0.85)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 68px "LXGW WenKai", "Kaiti SC", "STKaiti", serif';
  ctx.fillText(text, 512, sub ? 105 : 128);

  if (sub) {
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#fde68a';
    ctx.font = '32px "LXGW WenKai", "Kaiti SC", serif';
    ctx.fillText(sub, 512, 184);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(28, 7, 1);
  return sprite;
}

/** 构建大明湖实景地标旁的 3D「诗韵石碑」交互入口 */
export function buildPoetryStele(meta: PoetryShowMeta, solidMat: THREE.Material): {
  group: THREE.Group;
  orb: THREE.Mesh;
  nameplate: THREE.Sprite;
} {
  const group = new THREE.Group();
  const v = new Vox();
  const STONE = 0x5c6670;
  const STONE_D = 0x424a52;
  const BASE = 0x7c858e;
  const GOLD = 0xe9c46a;
  const ROOF = 0x2c3e50;

  // 须弥石座 + 青石碑身 + 雕花碑额
  v.box(-5, 0, -3, 5, 2, 3, BASE);
  v.box(-4, 3, -2, 4, 3, 2, STONE_D);
  v.box(-3, 4, -1, 3, 15, 1, (x: number, y: number, z: number) =>
    z === 1 && Math.abs(x) <= 2 && y >= 6 && y <= 13 && y % 2 === 0 ? GOLD : STONE,
  );
  // 碑顶飞檐
  v.box(-5, 16, -2, 5, 16, 2, ROOF);
  v.box(-4, 17, -1, 4, 17, 1, ROOF);
  v.set(0, 18, 0, GOLD);

  const mesh = v.mesh(solidMat, 0.018);
  mesh.scale.setScalar(0.16);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  // 碑顶微光诗魂宝珠
  const orb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.22, 0),
    new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 0.75,
      roughness: 0.3,
    }),
  );
  orb.position.set(0, 3.25, 0);
  group.add(orb);

  // 悬浮古风铭牌
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(14, 21, 32, 0.84)';
  ctx.beginPath();
  ctx.roundRect(14, 20, 484, 88, 44);
  ctx.fill();
  ctx.strokeStyle = 'rgba(233, 196, 106, 0.85)';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 34px "LXGW WenKai", "PingFang SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`📜 诗碑 · ${meta.title.split('·')[0].trim()}`, 256, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const nameplate = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  nameplate.scale.set(4.6, 1.15, 1);
  nameplate.position.set(0, 4.15, 0);
  group.add(nameplate);

  return { group, orb, nameplate };
}
