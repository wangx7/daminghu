import * as THREE from 'three';
import type { BoardGameKind } from '@daminghu/shared';
import { createPlatformCanvas } from '../platformAdapter';

function makeOrbitFaceMat(tex: THREE.CanvasTexture | null, fallbackHex: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial(tex ? { map: tex } : { color: fallbackHex });
}

export interface BuiltHuxinTheme {
  group: THREE.Group;
  orbiter: THREE.Group;
}

function tagProp(obj: THREE.Object3D, radialDist: number): THREE.Object3D {
  obj.userData.radialDist = radialDist;
  obj.userData.baseScale = obj.scale.clone();
  return obj;
}

function makeHoloTextPlane(
  text: string,
  width: number,
  height: number,
  bgHex: string,
  borderHex: string,
  textHex: string,
  subtitle = '',
): THREE.Sprite {
  let tex: THREE.CanvasTexture | null = null;
  const canvas = createPlatformCanvas(512, Math.max(192, Math.round((512 * height) / Math.max(0.5, width))));
  if (canvas) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = bgHex;
      ctx.fillRect(10, 10, canvas.width - 20, canvas.height - 20);
      ctx.strokeStyle = borderHex;
      ctx.lineWidth = 10;
      ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);

      ctx.fillStyle = textHex;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const mainSize = Math.round(canvas.height * (subtitle ? 0.36 : 0.48));
      ctx.font = `900 ${mainSize}px "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.fillText(text, canvas.width / 2, subtitle ? canvas.height * 0.42 : canvas.height * 0.52, canvas.width - 56);
      if (subtitle) {
        ctx.font = `700 ${Math.round(canvas.height * 0.16)}px "PingFang SC", "Microsoft YaHei", sans-serif`;
        ctx.fillStyle = '#fffbeb';
        ctx.fillText(subtitle, canvas.width / 2, canvas.height * 0.76, canvas.width - 64);
      }
      tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
    }
  }
  const mat = new THREE.SpriteMaterial({
    ...(tex ? { map: tex } : { color: new THREE.Color(borderHex) }),
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(width, height, 1);
  sprite.userData.noStaticBatch = true;
  return sprite;
}

function addFloorRing(parent: THREE.Group, rInner: number, rOuter: number, colorHex: number, y = -1.72) {
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const m = new THREE.Mesh(new THREE.RingGeometry(rInner, rOuter, 48), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  parent.add(tagProp(m, rOuter * 0.6));
}

function addCornerBeacons(parent: THREE.Group, colorA: number, colorB: number, height = 10.5) {
  const corners: Array<[number, number, number]> = [
    [-13.5, -11.5, colorA],
    [13.5, -11.5, colorB],
    [-13.5, 11.5, colorB],
    [13.5, 11.5, colorA],
  ];
  const pillarGeo = new THREE.CylinderGeometry(0.18, 0.55, height, 8, 1, true);
  const crystalGeo = new THREE.OctahedronGeometry(0.75, 0);
  const beamMatA = new THREE.MeshBasicMaterial({
    color: colorA,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beamMatB = new THREE.MeshBasicMaterial({
    color: colorB,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const crystalMatA = new THREE.MeshBasicMaterial({
    color: colorA,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
  });
  const crystalMatB = new THREE.MeshBasicMaterial({
    color: colorB,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
  });

  for (const [cx, cz, col] of corners) {
    const g = new THREE.Group();
    g.position.set(cx, -1.7, cz);
    const isA = col === colorA;
    const beam = new THREE.Mesh(pillarGeo, isA ? beamMatA : beamMatB);
    beam.position.y = height * 0.5;
    const crystal = new THREE.Mesh(crystalGeo, isA ? crystalMatA : crystalMatB);
    crystal.position.y = height + 0.9;
    g.add(beam, crystal);
    parent.add(tagProp(g, Math.hypot(cx, cz)));
  }
}

/**
 * 按需懒构建单套湖心岛 3D 全息主题奇观：
 * - 启动首屏零额外 Canvas2D 与显存占用，仅在首次切换到对应棋牌时按需生成并缓存复用。
 */
export function buildHuxinThemeGroup(kind: BoardGameKind): BuiltHuxinTheme {
  const tg = new THREE.Group();
  tg.visible = false;
  tg.userData.noStaticBatch = true;

  if (kind === 'jungle') {
    addFloorRing(tg, 12.2, 13.4, 0x22c55e);
    addFloorRing(tg, 16.5, 17.2, 0xfacc15);
    addCornerBeacons(tg, 0x22c55e, 0xfacc15, 10.5);
    const orb = new THREE.Group();
    orb.position.y = 10.8;
    tg.add(tagProp(orb, 12.5));
    // 按需异步加载狮虎兽高模与贴图，避免击穿棋牌首屏懒加载
    void Promise.all([
      import('./engines/jungleEngine'),
      import('./tabletop3d/boardTextures'),
      import('./tabletop3d/voxelCardGeo'),
    ]).then(([engineMod, texMod, geoMod]) => {
      if (!tg.parent) return;
      const ranks = [8, 7, 6, 5, 4, 3, 2, 1] as const;
      const backMat = makeOrbitFaceMat(texMod.getJungleMysteryBackTexture(), 0x0f172a);
      ranks.forEach((rk, idx) => {
        const ang = (idx / ranks.length) * Math.PI * 2;
        const side = idx % 2 === 0 ? 'red' : 'blue';
        const meta = engineMod.JUNGLE_NAMES[rk];
        const frontMat = makeOrbitFaceMat(texMod.getJunglePieceTexture(side, meta.name, rk), side === 'red' ? 0xdc2626 : 0x2563eb);
        const block = new THREE.Mesh(geoMod.VOX_JUNGLE_BLOCK_GEO, [geoMod.VOX_JUNGLE_SHELL_MAT, frontMat, backMat]);
        block.scale.setScalar(5.4);
        block.position.set(Math.cos(ang) * 12.5, Math.sin(idx * 1.4) * 1.1, Math.sin(ang) * 12.5);
        block.lookAt(0, block.position.y, 0);
        block.rotateX(Math.PI * 0.42);
        block.userData.noStaticBatch = true;
        orb.add(block);
      });
    }).catch(() => {});
    return { group: tg, orbiter: orb };
  }

  if (kind === 'xiangqi') {
    addFloorRing(tg, 11.8, 13.0, 0xef4444);
    addFloorRing(tg, 15.8, 16.8, 0x38bdf8);
    addCornerBeacons(tg, 0xef4444, 0x38bdf8, 11.5);
    const bannerF = makeHoloTextPlane('楚 河  ·  汉 界', 11.5, 3.1, 'rgba(69, 10, 10, 0.65)', '#fbbf24', '#fef08a', '星 河 点 将 台');
    bannerF.position.set(0, 14.5, 0);
    tg.add(tagProp(bannerF, 6.0));
    const orb = new THREE.Group();
    orb.position.y = 10.2;
    const pieces = ['帥', '車', '馬', '炮', '將', '象', '士', '兵'];
    pieces.forEach((ch, idx) => {
      const ang = (idx / pieces.length) * Math.PI * 2;
      const isRed = idx < 4;
      const p = makeHoloTextPlane(ch, 2.4, 2.4, isRed ? 'rgba(127, 29, 29, 0.72)' : 'rgba(12, 74, 110, 0.72)', isRed ? '#f87171' : '#38bdf8', '#fffbeb');
      p.position.set(Math.cos(ang) * 12.8, 0, Math.sin(ang) * 12.8);
      p.lookAt(0, 0, 0);
      orb.add(p);
    });
    tg.add(tagProp(orb, 12.8));
    return { group: tg, orbiter: orb };
  }

  if (kind === 'gomoku') {
    addFloorRing(tg, 11.5, 12.4, 0xf8fafc);
    addFloorRing(tg, 15.5, 16.2, 0xfbbf24);
    addCornerBeacons(tg, 0xe2e8f0, 0xfbbf24, 10.0);
    const orb = new THREE.Group();
    orb.position.y = 10.5;
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.9 });
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x64748b, emissiveIntensity: 0.45, roughness: 0.2 });
    const stoneGeo = new THREE.CylinderGeometry(1.15, 1.15, 0.45, 20);
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const st = new THREE.Mesh(stoneGeo, i % 2 === 0 ? whiteMat : blackMat);
      st.position.set(Math.cos(ang) * 12.2, Math.sin(ang * 2) * 1.4, Math.sin(ang) * 12.2);
      st.rotation.x = 0.4;
      orb.add(st);
    }
    tg.add(tagProp(orb, 12.2));
    return { group: tg, orbiter: orb };
  }

  if (kind === 'checkers') {
    const starMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const triGeo = new THREE.RingGeometry(13.8, 15.2, 3);
    const tri1 = new THREE.Mesh(triGeo, starMat);
    tri1.rotation.x = -Math.PI / 2;
    tri1.position.y = -1.7;
    const tri2 = new THREE.Mesh(triGeo, starMat);
    tri2.rotation.x = -Math.PI / 2;
    tri2.rotation.z = Math.PI;
    tri2.position.y = -1.68;
    tg.add(tagProp(tri1, 10), tagProp(tri2, 10));
    addCornerBeacons(tg, 0xa855f7, 0x38bdf8, 10.5);

    const orb = new THREE.Group();
    orb.position.y = 10.4;
    const cols = [0xef4444, 0xf97316, 0xfacc15, 0x22c55e, 0x38bdf8, 0xc084fc];
    const sphereGeo = new THREE.SphereGeometry(0.95, 16, 12);
    const haloGeo = new THREE.TorusGeometry(1.45, 0.08, 6, 24);
    haloGeo.rotateX(Math.PI * 0.42);
    cols.forEach((col, idx) => {
      const ang = (idx / cols.length) * Math.PI * 2;
      const planet = new THREE.Group();
      planet.position.set(Math.cos(ang) * 12.8, Math.sin(idx * 1.1) * 1.2, Math.sin(ang) * 12.8);
      planet.add(
        new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.92 })),
        new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending })),
      );
      orb.add(planet);
    });
    tg.add(tagProp(orb, 12.8));
    return { group: tg, orbiter: orb };
  }

  if (kind === 'doudizhu') {
    addFloorRing(tg, 12.0, 13.4, 0xf59e0b);
    addFloorRing(tg, 16.0, 17.0, 0xf43f5e);
    addCornerBeacons(tg, 0xf59e0b, 0xf43f5e, 11.0);
    const orb = new THREE.Group();
    orb.position.y = 10.6;
    tg.add(tagProp(orb, 12.6));
    void Promise.all([
      import('./tabletop3d/cardTextures'),
      import('./tabletop3d/voxelCardGeo'),
    ]).then(([texMod, geoMod]) => {
      if (!tg.parent) return;
      const showcaseCards = [
        { id: 53, rank: 17, suit: 'joker' as const, label: '大王', isRed: true },
        { id: 0, rank: 14, suit: '♠' as const, label: 'A', isRed: false },
        { id: 1, rank: 12, suit: '♥' as const, label: 'Q', isRed: true },
        { id: 52, rank: 16, suit: 'joker' as const, label: '小王', isRed: false },
        { id: 2, rank: 13, suit: '♦' as const, label: 'K', isRed: true },
        { id: 3, rank: 11, suit: '♣' as const, label: 'J', isRed: false },
      ];
      const backMat = makeOrbitFaceMat(texMod.getPokerBackTexture(), 0x1d4ed8);
      showcaseCards.forEach((card, idx) => {
        const ang = (idx / showcaseCards.length) * Math.PI * 2;
        const frontMat = makeOrbitFaceMat(texMod.getPokerCardTexture(card), 0xffffff);
        const mesh = new THREE.Mesh(geoMod.VOX_CARD_HERO_GEO, [geoMod.VOX_CARD_RIM_MAT, frontMat, backMat]);
        mesh.scale.setScalar(9.6);
        mesh.position.set(Math.cos(ang) * 12.6, Math.sin(idx * 1.5) * 1.1, Math.sin(ang) * 12.6);
        mesh.lookAt(0, mesh.position.y, 0);
        mesh.rotateY(0.24);
        mesh.userData.noStaticBatch = true;
        orb.add(mesh);
      });
    }).catch(() => {});
    return { group: tg, orbiter: orb };
  }

  if (kind === 'billiards') {
    addFloorRing(tg, 12.0, 13.2, 0x22d3ee);
    addFloorRing(tg, 16.0, 16.9, 0xa3e635);
    addCornerBeacons(tg, 0x22d3ee, 0xa3e635, 11.0);
    const orb = new THREE.Group();
    orb.position.y = 10.6;
    const ballCols = [0xfacc15, 0x2563eb, 0xef4444, 0x7c3aed, 0xf97316, 0x16a34a, 0x9f1239, 0x111827];
    const ballGeo = new THREE.SphereGeometry(0.95, 20, 14);
    ballCols.forEach((col, idx) => {
      const ang = (idx / ballCols.length) * Math.PI * 2;
      const b = new THREE.Mesh(ballGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.92 }));
      b.position.set(Math.cos(ang) * 12.6, Math.sin(idx * 1.3) * 1.2, Math.sin(ang) * 12.6);
      orb.add(b);
    });
    tg.add(tagProp(orb, 12.6));
    return { group: tg, orbiter: orb };
  }

  // mahjong：悬浮自转的巨型 3D 体素国标麻将（红中 / 发财 / 白板 / 一条 / 一筒 / 八万 / 東）
  addFloorRing(tg, 12.0, 13.4, 0x10b981);
  addFloorRing(tg, 16.0, 17.0, 0xfde047);
  addCornerBeacons(tg, 0x10b981, 0xfde047, 11.0);
  const orb = new THREE.Group();
  orb.position.y = 10.8;
  tg.add(tagProp(orb, 12.4));
  void Promise.all([
    import('./tabletop3d/mahjongTextures'),
    import('./tabletop3d/voxelCardGeo'),
  ]).then(([texMod, geoMod]) => {
    if (!tg.parent) return;
    const mjShowcaseTiles = [31, 32, 33, 9, 18, 7, 27];
    mjShowcaseTiles.forEach((tileId, idx) => {
      const ang = (idx / mjShowcaseTiles.length) * Math.PI * 2;
      const faceMat = makeOrbitFaceMat(texMod.getMahjongTileTexture(tileId), 0xfffdf7);
      const mesh = new THREE.Mesh(geoMod.VOX_MJ_HERO_GEO, [geoMod.VOX_MJ_SHELL_MAT, faceMat]);
      mesh.scale.setScalar(15.5);
      mesh.position.set(Math.cos(ang) * 12.4, Math.sin(idx * 1.2) * 0.9, Math.sin(ang) * 12.4);
      mesh.lookAt(0, mesh.position.y, 0);
      mesh.rotateY(0.32);
      mesh.userData.noStaticBatch = true;
      orb.add(mesh);
    });
  }).catch(() => {});
  return { group: tg, orbiter: orb };
}
