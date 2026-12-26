import * as THREE from 'three';
import { Vox } from '../../legacy/voxel/vox.js';
import { keepAliveGeo, keepAliveMat } from './boardHelpers';

interface NonIndexedGroupPart {
  geometry: THREE.BufferGeometry;
  materialIndex: number;
  vertexColorFn?: (x: number, y: number, z: number) => THREE.Color;
  fixedColor?: number;
}

/**
 * 将多个平滑几何体合并为单一 BufferGeometry（带多材质槽与顶点色），
 * 确保每张手牌、麻将牌与兽牌仍为单一 THREE.Mesh，100% 兼容 Raycaster 拾取与横划连选。
 */
function mergeMultiMatParts(parts: NonIndexedGroupPart[]): THREE.BufferGeometry {
  const prepared = parts.map((p) => {
    const g = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    return { ...p, geo: g };
  });

  let totalVerts = 0;
  for (const p of prepared) {
    totalVerts += p.geo.getAttribute('position').count;
  }

  const posArr = new Float32Array(totalVerts * 3);
  const norArr = new Float32Array(totalVerts * 3);
  const colArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);

  const merged = new THREE.BufferGeometry();
  const tmpCol = new THREE.Color();
  let offset = 0;

  for (const p of prepared) {
    const pos = p.geo.getAttribute('position') as THREE.BufferAttribute;
    const nor = p.geo.getAttribute('normal') as THREE.BufferAttribute;
    const uv = p.geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const count = pos.count;

    posArr.set(pos.array as Float32Array, offset * 3);
    norArr.set(nor.array as Float32Array, offset * 3);
    if (uv) {
      uvArr.set(uv.array as Float32Array, offset * 2);
    }

    if (p.vertexColorFn) {
      for (let i = 0; i < count; i++) {
        const c = p.vertexColorFn(pos.getX(i), pos.getY(i), pos.getZ(i));
        colArr[(offset + i) * 3] = c.r;
        colArr[(offset + i) * 3 + 1] = c.g;
        colArr[(offset + i) * 3 + 2] = c.b;
      }
    } else {
      tmpCol.setHex(p.fixedColor ?? 0xffffff);
      for (let i = 0; i < count; i++) {
        colArr[(offset + i) * 3] = tmpCol.r;
        colArr[(offset + i) * 3 + 1] = tmpCol.g;
        colArr[(offset + i) * 3 + 2] = tmpCol.b;
      }
    }

    merged.addGroup(offset, count, p.materialIndex);
    offset += count;
    p.geo.dispose();
  }

  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norArr, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return keepAliveGeo(merged);
}

/** 创建圆角矩形 2D 路径（用于真实平滑圆角麻将牌与扑克牌建模） */
function makeRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w / 2;
  const hh = h / 2;
  const rad = Math.min(r, hw * 0.45, hh * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + rad, -hh);
  s.lineTo(hw - rad, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + rad);
  s.lineTo(hw, hh - rad);
  s.quadraticCurveTo(hw, hh, hw - rad, hh);
  s.lineTo(-hw + rad, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - rad);
  s.lineTo(-hw, -hh + rad);
  s.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
  return s;
}

// ============================================================================
// 1. 现实高质感圆角麻将牌（温润象牙白面 + 翠竹/玉背双层圆滑倒角 + 真实立体骰子）
// ============================================================================

const COL_MJ_BACK = new THREE.Color(0x1b7a58);
const COL_MJ_SEAM = new THREE.Color(0xc89d4c);
const COL_MJ_IVORY = new THREE.Color(0xfcf8ef);

/**
 * 构建真实圆润倒角麻将牌：
 * - stackAxis = 'z'：立牌，-Z 为翠玉背，+Z 为温润象牙牌面
 * - stackAxis = 'y'：平放河牌/副露，-Y 为翠玉背，+Y 为象牙牌面
 */
function buildRealisticMahjongTile(
  w: number,
  h: number,
  d: number,
  stackAxis: 'y' | 'z',
  withPlate: boolean,
): THREE.BufferGeometry {
  const faceW = w;
  const faceH = stackAxis === 'z' ? h : d;
  const thick = stackAxis === 'z' ? d : h;
  const bevel = Math.min(faceW, faceH, thick) * 0.14;
  const coreDepth = Math.max(0.004, thick - bevel * 2);

  const shape = makeRoundedRectShape(faceW - bevel * 2, faceH - bevel * 2, Math.min(faceW, faceH) * 0.12);
  const body = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  });
  body.translate(0, 0, -coreDepth / 2);
  if (stackAxis === 'y') {
    body.rotateX(-Math.PI / 2);
  }

  const backCutoff = -thick * 0.12;
  const seamCutoff = -thick * 0.02;
  const colorFn = (x: number, y: number, z: number) => {
    void x;
    const coord = stackAxis === 'z' ? z : y;
    if (coord < backCutoff) return COL_MJ_BACK;
    if (coord < seamCutoff) return COL_MJ_SEAM;
    return COL_MJ_IVORY;
  };

  const parts: NonIndexedGroupPart[] = [{ geometry: body, materialIndex: 0, vertexColorFn: colorFn }];

  let plate: THREE.PlaneGeometry | null = null;
  if (withPlate) {
    const pw = faceW - bevel * 1.45;
    const ph = faceH - bevel * 1.45;
    plate = new THREE.PlaneGeometry(pw, ph);
    if (stackAxis === 'z') {
      plate.translate(0, 0, thick / 2 + 0.0008);
    } else {
      plate.rotateX(-Math.PI / 2);
      plate.translate(0, thick / 2 + 0.0008, 0);
    }
    parts.push({ geometry: plate, materialIndex: 1, fixedColor: 0xffffff });
  }

  const merged = mergeMultiMatParts(parts);
  body.dispose();
  plate?.dispose();
  return merged;
}

/** 牌墙双层共用平滑倒角砖（顶面翠玉背、底面象牙白） */
function buildRealisticMahjongWallTile(w: number, h: number, d: number): THREE.BufferGeometry {
  const bevel = Math.min(w, h, d) * 0.14;
  const coreDepth = Math.max(0.004, h - bevel * 2);
  const shape = makeRoundedRectShape(w - bevel * 2, d - bevel * 2, Math.min(w, d) * 0.12);
  const body = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 6,
  });
  body.translate(0, 0, -coreDepth / 2);
  body.rotateX(-Math.PI / 2);

  const colorFn = (_x: number, y: number) => {
    if (y > h * 0.12) return COL_MJ_BACK;
    if (y > h * 0.02) return COL_MJ_SEAM;
    return COL_MJ_IVORY;
  };
  const merged = mergeMultiMatParts([{ geometry: body, materialIndex: 0, vertexColorFn: colorFn }]);
  body.dispose();
  return merged;
}

/** 9×9×9 削角真点数骰子（1/4 朱砂红点，2/3/5/6 玄墨点，对面之和为 7） */
function buildVoxelDiceGeometry(size: number): THREE.BufferGeometry {
  const n = 9;
  const v = new Vox();
  const ivoryPalette = [0xfbf7ed, 0xf7f1e3, 0xf2ead6];
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) {
      for (let z = 0; z < n; z++) {
        const edgeCnt = (x === 0 || x === n - 1 ? 1 : 0) + (y === 0 || y === n - 1 ? 1 : 0) + (z === 0 || z === n - 1 ? 1 : 0);
        if (edgeCnt >= 2) continue;
        v.set(x, y, z, ivoryPalette[Math.abs(x * 2 + y * 3 + z * 5) % ivoryPalette.length]);
      }
    }
  }
  const carvePip = (px: number, py: number, pz: number, dx: number, dy: number, dz: number, color: number) => {
    v.del(px, py, pz);
    v.set(px - dx, py - dy, pz - dz, color);
  };
  const RED = 0xdc2626;
  const INK = 0x1e293b;
  carvePip(4, 8, 4, 0, 1, 0, RED);
  for (const px of [2, 6]) for (const pz of [2, 4, 6]) carvePip(px, 0, pz, 0, -1, 0, INK);
  carvePip(2, 6, 8, 0, 0, 1, INK);
  carvePip(6, 2, 8, 0, 0, 1, INK);
  for (const [px, py] of [[2, 2], [6, 2], [4, 4], [2, 6], [6, 6]]) carvePip(px, py, 0, 0, 0, -1, INK);
  carvePip(8, 2, 2, 1, 0, 0, INK);
  carvePip(8, 4, 4, 1, 0, 0, INK);
  carvePip(8, 6, 6, 1, 0, 0, INK);
  for (const [py, pz] of [[2, 2], [6, 2], [2, 6], [6, 6]]) carvePip(0, py, pz, -1, 0, 0, RED);

  const geo: THREE.BufferGeometry = v.geometry(0.015);
  geo.translate(-n / 2, -n / 2, -n / 2);
  geo.scale(size / n, size / n, size / n);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return keepAliveGeo(geo);
}

/** 麻将听牌提示：精致鎏金浮标 */
function buildTingLanternGeo(): THREE.BufferGeometry {
  const geo = new THREE.OctahedronGeometry(0.028, 0);
  geo.scale(0.85, 1.35, 0.85);
  return keepAliveGeo(geo);
}

/** 牌河最新出牌倒悬金锥 */
function buildRiverBeaconGeo(): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(0.036, 0.09, 6);
  geo.rotateX(Math.PI);
  return keepAliveGeo(geo);
}

export const VOX_MJ_HERO_GEO = buildRealisticMahjongTile(0.204, 0.304, 0.096, 'z', true);
export const VOX_MJ_FLAT_GEO = buildRealisticMahjongTile(0.112, 0.064, 0.148, 'y', true);
export const VOX_MJ_AI_STAND_GEO = buildRealisticMahjongTile(0.126, 0.172, 0.072, 'z', false);
export const VOX_MJ_WALL_GEO = buildRealisticMahjongWallTile(0.105, 0.058, 0.138);
export const VOX_DICE_GEO = buildVoxelDiceGeometry(0.062);
export const VOX_TING_LANTERN_GEO = buildTingLanternGeo();
export const VOX_RIVER_BEACON_GEO = buildRiverBeaconGeo();

export const VOX_MJ_SHELL_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.18,
    metalness: 0.04,
  }),
);
export const VOX_MJ_HERO_SEL_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    color: 0xfffbeb,
    emissive: new THREE.Color(0xd97706),
    emissiveIntensity: 0.32,
    roughness: 0.16,
    metalness: 0.08,
  }),
);
export const VOX_DICE_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.22,
    metalness: 0.04,
  }),
);
export const VOX_TING_LANTERN_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 0.72,
    roughness: 0.2,
    metalness: 0.45,
  }),
);
export const VOX_RIVER_BEACON_MAT = keepAliveMat(
  new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.94,
  }),
);

// ============================================================================
// 2. 斗地主：现实平滑圆角厚卡（光滑纸边 + 清晰正反贴图，告别粗糙锯齿体素卡）
// ============================================================================

function buildRealisticPokerCard(
  w: number,
  h: number,
  d: number,
  stackAxis: 'y' | 'z',
): THREE.BufferGeometry {
  const faceW = w;
  const faceH = stackAxis === 'z' ? h : d;
  const thick = stackAxis === 'z' ? d : h;
  const cornerR = Math.min(faceW, faceH) * 0.075;

  const shape = makeRoundedRectShape(faceW, faceH, cornerR);
  const body = new THREE.ExtrudeGeometry(shape, {
    depth: thick,
    bevelEnabled: false,
    curveSegments: 8,
  });
  body.translate(0, 0, -thick / 2);
  if (stackAxis === 'y') {
    body.rotateX(-Math.PI / 2);
  }

  // 圆角贴图面（ShapeGeometry 配标准 [0..1] UV，贴图边角完全贴合圆角卡片无棱角溢出！）
  const makeRoundedPlate = () => {
    const g = new THREE.ShapeGeometry(shape, 8);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = (pos.getX(i) + faceW / 2) / faceW;
      uv[i * 2 + 1] = (pos.getY(i) + faceH / 2) / faceH;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
  };

  const pFront = makeRoundedPlate();
  const pBack = makeRoundedPlate();
  if (stackAxis === 'z') {
    pFront.translate(0, 0, thick / 2 + 0.0006);
    pBack.rotateY(Math.PI);
    pBack.translate(0, 0, -thick / 2 - 0.0006);
  } else {
    pFront.rotateX(-Math.PI / 2);
    pFront.translate(0, thick / 2 + 0.0006, 0);
    pBack.rotateX(Math.PI / 2);
    pBack.translate(0, -thick / 2 - 0.0006, 0);
  }

  const merged = mergeMultiMatParts([
    { geometry: body, materialIndex: 0, fixedColor: 0xf4efe4 },
    { geometry: pFront, materialIndex: 1, fixedColor: 0xffffff },
    { geometry: pBack, materialIndex: 2, fixedColor: 0xffffff },
  ]);
  body.dispose();
  pFront.dispose();
  pBack.dispose();
  return merged;
}

export const VOX_CARD_HERO_GEO = buildRealisticPokerCard(0.304, 0.434, 0.005, 'z');
export const VOX_CARD_FLAT_GEO = buildRealisticPokerCard(0.244, 0.01, 0.346, 'y');
export const VOX_CARD_AI_GEO = buildRealisticPokerCard(0.19, 0.27, 0.009, 'z');

export const VOX_CARD_RIM_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.32,
    metalness: 0.04,
  }),
);
export const VOX_CARD_SEL_RIM_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    color: 0xfef08a,
    emissive: new THREE.Color(0xd97706),
    emissiveIntensity: 0.55,
    roughness: 0.2,
    metalness: 0.16,
  }),
);

// ============================================================================
// 3. 狮虎兽（4×4 盲翻斗兽暗棋）：温润圆角乌檀鎏金防窥方牌
// ============================================================================

function buildRealisticJungleBlock(sizeXZ: number, height: number): THREE.BufferGeometry {
  const bevel = Math.min(sizeXZ, height) * 0.16;
  const coreH = Math.max(0.006, height - bevel * 2);
  const shape = makeRoundedRectShape(sizeXZ - bevel * 2, sizeXZ - bevel * 2, sizeXZ * 0.1);
  const body = new THREE.ExtrudeGeometry(shape, {
    depth: coreH,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  });
  body.translate(0, 0, -coreH / 2);
  body.rotateX(-Math.PI / 2);

  const woodDark = new THREE.Color(0x2d1b11);
  const woodMid = new THREE.Color(0x3f2618);
  const goldTrim = new THREE.Color(0xd4a442);
  const colorFn = (x: number, y: number, z: number) => {
    const corner = Math.abs(x) > sizeXZ * 0.36 && Math.abs(z) > sizeXZ * 0.36;
    if (corner && Math.abs(y) > height * 0.18) return goldTrim;
    return Math.abs(y) < height * 0.14 ? woodMid : woodDark;
  };

  const pSize = sizeXZ - bevel * 1.45;
  // +Y 正面神兽纹理
  const pTop = new THREE.PlaneGeometry(pSize, pSize);
  pTop.rotateX(-Math.PI / 2);
  pTop.translate(0, height / 2 + 0.0008, 0);

  // -Y 盲牌背面：暗牌未翻开时 mesh.rotation.z = Math.PI 翻转 180°，
  // 需绕 Y 再转 180° 使经 rotation.z = PI 后纹章与「兽」印完全正立不镜像！
  const pBot = new THREE.PlaneGeometry(pSize, pSize);
  pBot.rotateX(Math.PI / 2);
  pBot.rotateY(Math.PI);
  pBot.translate(0, -height / 2 - 0.0008, 0);

  const merged = mergeMultiMatParts([
    { geometry: body, materialIndex: 0, vertexColorFn: colorFn },
    { geometry: pTop, materialIndex: 1, fixedColor: 0xffffff },
    { geometry: pBot, materialIndex: 2, fixedColor: 0xffffff },
  ]);
  body.dispose();
  pTop.dispose();
  pBot.dispose();
  return merged;
}

export const VOX_JUNGLE_BLOCK_GEO = buildRealisticJungleBlock(0.45, 0.102);
export const VOX_JUNGLE_DEAD_GEO = buildRealisticJungleBlock(0.24, 0.06);

export const VOX_JUNGLE_SHELL_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.28,
    metalness: 0.2,
  }),
);

// ============================================================================
// 4. 精致紫檀实木立牌尺 & 斗地主青玉底牌托匣（纤细不遮挡手牌底缘！）
// ============================================================================

const RACK_WOOD_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    color: 0x4a2513,
    roughness: 0.34,
    metalness: 0.12,
  }),
);
const RACK_GOLD_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    color: 0xd9a94e,
    roughness: 0.24,
    metalness: 0.72,
  }),
);
const KITTY_FELT_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    color: 0x134e3a,
    roughness: 0.72,
    metalness: 0.04,
  }),
);

let cachedRackBaseGeo: THREE.BufferGeometry | null = null;
let cachedRackLipGeo: THREE.BufferGeometry | null = null;
let cachedRackCapGeo: THREE.BufferGeometry | null = null;

/** 创建纤细典雅的紫檀实木立牌槽（绝不挡住牌面底边！） */
export function buildVoxelRackMesh(length: number): THREE.Group {
  if (!cachedRackBaseGeo) {
    cachedRackBaseGeo = keepAliveGeo(new THREE.BoxGeometry(1, 0.028, 0.11));
    cachedRackLipGeo = keepAliveGeo(new THREE.BoxGeometry(1, 0.012, 0.014));
    cachedRackCapGeo = keepAliveGeo(new THREE.BoxGeometry(0.036, 0.038, 0.122));
  }
  const g = new THREE.Group();
  const base = new THREE.Mesh(cachedRackBaseGeo, RACK_WOOD_MAT);
  base.scale.x = length;
  base.position.y = -0.008;

  // 低矮细金压条，视觉精致且完全不挡牌面！
  const lip = new THREE.Mesh(cachedRackLipGeo!, RACK_GOLD_MAT);
  lip.scale.x = length;
  lip.position.set(0, 0.008, 0.052);

  const leftCap = new THREE.Mesh(cachedRackCapGeo!, RACK_GOLD_MAT);
  leftCap.position.set(-length / 2 - 0.018, -0.002, 0);
  const rightCap = new THREE.Mesh(cachedRackCapGeo!, RACK_GOLD_MAT);
  rightCap.position.set(length / 2 + 0.018, -0.002, 0);

  g.add(base, lip, leftCap, rightCap);
  return g;
}

let cachedKittyFrameGeo: THREE.BoxGeometry | null = null;
let cachedKittyFeltGeo: THREE.BoxGeometry | null = null;
let cachedKittyTrimGeo: THREE.BoxGeometry | null = null;

/** 斗地主桌面正北 3 张地主底牌的紫檀鎏金浅托盘（复用共享 keepAlive 几何体，杜绝每回合 GPU 泄漏） */
export function buildVoxelKittyTrayMesh(): THREE.Group {
  if (!cachedKittyFrameGeo) {
    cachedKittyFrameGeo = new THREE.BoxGeometry(0.98, 0.024, 0.42);
    cachedKittyFrameGeo.userData.keepAlive = true;
    cachedKittyFeltGeo = new THREE.BoxGeometry(0.92, 0.012, 0.36);
    cachedKittyFeltGeo.userData.keepAlive = true;
    cachedKittyTrimGeo = new THREE.BoxGeometry(0.96, 0.006, 0.4);
    cachedKittyTrimGeo.userData.keepAlive = true;
  }
  const g = new THREE.Group();
  const frame = new THREE.Mesh(cachedKittyFrameGeo, RACK_WOOD_MAT);
  const felt = new THREE.Mesh(cachedKittyFeltGeo!, KITTY_FELT_MAT);
  felt.position.y = 0.01;
  const trim = new THREE.Mesh(cachedKittyTrimGeo!, RACK_GOLD_MAT);
  trim.position.y = 0.011;
  g.add(frame, trim, felt);
  return g;
}
