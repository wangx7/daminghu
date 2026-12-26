import * as THREE from 'three';

const SURVEY_SNOW_MAT = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.9,
  metalness: 0.02,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
});
SURVEY_SNOW_MAT.userData.keepAlive = true;

const FLAT_SNOW_THICKNESS = 0.34;
const SLOPE_SNOW_THICKNESS = 0.16;
const SNOW_SKIRT_DROP = 0.02;
const SNOW_LIFT_NORMAL = 0.02;
const MIN_UP_NORMAL_Y = 0.38;
const OCCLUDER_MIN_NORMAL_Y = 0.15;
const SKY_EXPOSURE_TOLERANCE = 0.72;
const DEFAULT_MIN_SNOW_Y = 0.35;
const MAX_HEIGHTMAP_CELLS = 65536;

interface LocalTriangle {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  cx: number;
  cy: number;
  cz: number;
  nx: number;
  ny: number;
  nz: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
}

interface BoundaryEdge {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  lift: number;
}

function hashCoord(x: number, y: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233 + y * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

function isSkippableMesh(mesh: THREE.Mesh): boolean {
  const name = mesh.name.toLowerCase();
  const parentName = mesh.parent?.name?.toLowerCase() ?? '';
  if (
    name.startsWith('snow-cap') ||
    parentName.startsWith('snow-cap') ||
    name.includes('glow') ||
    name.includes('interior') ||
    name.includes('water')
  ) {
    return true;
  }
  return false;
}

function isSkippableMaterial(mat: THREE.Material | undefined): boolean {
  if (!mat) return true;
  const std = mat as THREE.MeshStandardMaterial;
  // 跳过带贴图的书法牌匾/展板材质，确保冬日牌匾文字清晰不被雪糊住
  if (std.map) return true;
  // 跳过纯自发光灯笼/窗光/楼檐灯带材质
  if (std.emissive && std.emissiveIntensity > 0.05 && std.emissive.r > 0.5) return true;
  // 跳过半透明玻璃/水幕材质
  if (mat.transparent && mat.opacity < 0.85) return true;
  return false;
}

function liftForNormalY(ny: number): number {
  return ny >= 0.86 ? FLAT_SNOW_THICKNESS : SLOPE_SNOW_THICKNESS;
}

const VERT_KEY_BIAS = 1 << 19; // 支持坐标 [-26214, +26214]m × 20 量化精度
const VERT_KEY_MASK = (1n << 20n) - 1n;

function packVertexKey(x: number, y: number, z: number): bigint {
  const qx = BigInt((Math.round(x * 20) + VERT_KEY_BIAS)) & VERT_KEY_MASK;
  const qy = BigInt((Math.round(y * 20) + VERT_KEY_BIAS)) & VERT_KEY_MASK;
  const qz = BigInt((Math.round(z * 20) + VERT_KEY_BIAS)) & VERT_KEY_MASK;
  return (qx << 40n) | (qy << 20n) | qz;
}

function pushSnowVertex(
  positions: number[],
  normals: number[],
  colors: number[],
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  liftY: number,
  shade = 1.0,
): void {
  const liftX = nx * SNOW_LIFT_NORMAL;
  const liftZ = nz * SNOW_LIFT_NORMAL;
  positions.push(x + liftX, y + liftY, z + liftZ);
  normals.push(nx, ny, nz);

  // 清雅素雪微色差：平顶向阳偏雪白，坡檐与侧厚边带淡雅晴空冷蓝阴影
  const h = hashCoord(Math.floor(x * 2), Math.floor(y * 2), Math.floor(z * 2));
  const slopeCool = Math.max(0, 1 - Math.max(0, ny)) * 0.045;
  const tone = (h < 0.5 ? 0.98 : 0.94) * shade;
  colors.push(
    Math.max(0.76, tone - slopeCool * 1.15),
    Math.max(0.82, tone + 0.008 - slopeCool * 0.45),
    Math.min(1.0, tone + 0.032),
  );
}

function pushSideVertex(
  positions: number[],
  normals: number[],
  colors: number[],
  x: number,
  y: number,
  z: number,
  nx: number,
  nz: number,
  shade: number,
): void {
  positions.push(x, y, z);
  normals.push(nx, 0, nz);
  colors.push(0.88 * shade, 0.93 * shade, Math.min(1.0, 0.98 * shade));
}

/**
 * 为任意实测 GLB 地标按局部坐标自动生成「立体厚度穹顶露空积雪帽」网格：
 * - 通过 2D 顶视高度场判定露空表面，确保全部屋面、飞檐、筒瓦、室外露台、台阶压顶均被冬雪覆盖；
 * - 沿露空积雪外边界自动挤出 3D 积雪侧厚裙边（平顶体素屋面 0.34m / 曲坡琉璃瓦 0.16m），平视仰望同样雪层饱满清晰；
 * - 室内楼层、廊下地面与檐底完全被上层屋面遮挡，绝不向室内漏雪（例如超然楼七层室内展厅与历下亭室内）；
 * - 自动跳过牌匾贴图与自发光灯笼材质，兼顾体素导出 GLB 与精细雕刻 GLB（如历下亭、北极阁）。
 */
export function buildSurveyLandmarkSnowCap(
  root: THREE.Object3D,
  options?: { minSnowY?: number; cellSize?: number },
): THREE.Mesh | null {
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relMat = new THREE.Matrix4();
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const fn = new THREE.Vector3();

  const minSnowY = options?.minSnowY ?? DEFAULT_MIN_SNOW_Y;
  const occluders: LocalTriangle[] = [];
  const snowCandidates: LocalTriangle[] = [];

  let bMinX = Infinity;
  let bMaxX = -Infinity;
  let bMinZ = Infinity;
  let bMaxZ = -Infinity;

  const processRange = (
    posAttr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
    indexAttr: THREE.BufferAttribute | null,
    start: number,
    count: number,
    flipWinding: boolean,
  ) => {
    const end = start + count;
    for (let i = start; i + 2 < end; i += 3) {
      const i0 = indexAttr ? indexAttr.getX(i) : i;
      const i1 = indexAttr ? indexAttr.getX(flipWinding ? i + 2 : i + 1) : (flipWinding ? i + 2 : i + 1);
      const i2 = indexAttr ? indexAttr.getX(flipWinding ? i + 1 : i + 2) : (flipWinding ? i + 1 : i + 2);

      va.fromBufferAttribute(posAttr, i0).applyMatrix4(relMat);
      vb.fromBufferAttribute(posAttr, i1).applyMatrix4(relMat);
      vc.fromBufferAttribute(posAttr, i2).applyMatrix4(relMat);

      ab.subVectors(vb, va);
      ac.subVectors(vc, va);
      fn.crossVectors(ab, ac);
      const len = fn.length();
      if (len < 1e-6) continue;
      fn.divideScalar(len);

      if (fn.y <= OCCLUDER_MIN_NORMAL_Y) continue;

      const minX = Math.min(va.x, vb.x, vc.x);
      const maxX = Math.max(va.x, vb.x, vc.x);
      const minZ = Math.min(va.z, vb.z, vc.z);
      const maxZ = Math.max(va.z, vb.z, vc.z);
      const maxY = Math.max(va.y, vb.y, vc.y);

      if (minX < bMinX) bMinX = minX;
      if (maxX > bMaxX) bMaxX = maxX;
      if (minZ < bMinZ) bMinZ = minZ;
      if (maxZ > bMaxZ) bMaxZ = maxZ;

      const tri: LocalTriangle = {
        ax: va.x,
        ay: va.y,
        az: va.z,
        bx: vb.x,
        by: vb.y,
        bz: vb.z,
        cx: vc.x,
        cy: vc.y,
        cz: vc.z,
        nx: fn.x,
        ny: fn.y,
        nz: fn.z,
        minX,
        maxX,
        minZ,
        maxZ,
        maxY,
      };
      occluders.push(tri);
      if (fn.y >= MIN_UP_NORMAL_Y && maxY >= minSnowY) {
        snowCandidates.push(tri);
      }
    }
  };

  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (isSkippableMesh(mesh)) return;

    const geo = mesh.geometry;
    const posAttr = geo.attributes.position as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
    if (!posAttr || posAttr.count < 3) return;

    relMat.multiplyMatrices(invRoot, mesh.matrixWorld);
    const flipWinding = relMat.determinant() < 0;
    const indexAttr = geo.index;

    if (Array.isArray(mesh.material) && geo.groups.length > 0) {
      for (const grp of geo.groups) {
        const mat = mesh.material[grp.materialIndex ?? 0];
        if (isSkippableMaterial(mat) || grp.count <= 0) continue;
        processRange(posAttr, indexAttr, grp.start, grp.count, flipWinding);
      }
    } else {
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (isSkippableMaterial(mat)) return;
      const total = indexAttr ? indexAttr.count : posAttr.count;
      processRange(posAttr, indexAttr, 0, total, flipWinding);
    }
  });

  if (snowCandidates.length === 0 || !Number.isFinite(bMinX)) {
    return null;
  }

  const spanX = Math.max(1, bMaxX - bMinX);
  const spanZ = Math.max(1, bMaxZ - bMinZ);
  const baseCell = options?.cellSize ?? 0.45;
  const adaptiveCell = Math.sqrt((spanX * spanZ) / MAX_HEIGHTMAP_CELLS);
  const cellSize = Math.max(baseCell, Math.ceil(adaptiveCell * 20) / 20);
  const pad = cellSize;
  const originX = bMinX - pad;
  const originZ = bMinZ - pad;
  const gridW = Math.max(2, Math.ceil((spanX + pad * 2) / cellSize) + 1);
  const gridH = Math.max(2, Math.ceil((spanZ + pad * 2) / cellSize) + 1);
  const skyH = new Float32Array(gridW * gridH);
  skyH.fill(-1e9);

  const stampPoint = (x: number, y: number, z: number) => {
    const gx = Math.floor((x - originX) / cellSize);
    const gz = Math.floor((z - originZ) / cellSize);
    if (gx >= 0 && gx < gridW && gz >= 0 && gz < gridH) {
      const idx = gz * gridW + gx;
      if (y > skyH[idx]) skyH[idx] = y;
    }
  };

  // Pass 1: 栅格化所有朝上实体面至顶视露空高度图
  for (let ti = 0; ti < occluders.length; ti++) {
    const t = occluders[ti];
    stampPoint(t.ax, t.ay, t.az);
    stampPoint(t.bx, t.by, t.bz);
    stampPoint(t.cx, t.cy, t.cz);
    stampPoint((t.ax + t.bx + t.cx) / 3, (t.ay + t.by + t.cy) / 3, (t.az + t.bz + t.cz) / 3);

    const area = (t.bx - t.ax) * (t.cz - t.az) - (t.bz - t.az) * (t.cx - t.ax);
    if (Math.abs(area) < 1e-6) continue;
    const invArea = 1 / area;

    const gx0 = Math.max(0, Math.floor((t.minX - originX) / cellSize));
    const gx1 = Math.min(gridW - 1, Math.floor((t.maxX - originX) / cellSize));
    const gz0 = Math.max(0, Math.floor((t.minZ - originZ) / cellSize));
    const gz1 = Math.min(gridH - 1, Math.floor((t.maxZ - originZ) / cellSize));

    for (let gz = gz0; gz <= gz1; gz++) {
      const pz = originZ + (gz + 0.5) * cellSize;
      const rowOff = gz * gridW;
      for (let gx = gx0; gx <= gx1; gx++) {
        const px = originX + (gx + 0.5) * cellSize;
        const w0 = ((t.bx - px) * (t.cz - pz) - (t.bz - pz) * (t.cx - px)) * invArea;
        if (w0 < -0.05) continue;
        const w1 = ((t.cx - px) * (t.az - pz) - (t.cz - pz) * (t.ax - px)) * invArea;
        if (w1 < -0.05) continue;
        const w2 = 1 - w0 - w1;
        if (w2 < -0.05) continue;
        const py = w0 * t.ay + w1 * t.by + w2 * t.cy;
        const idx = rowOff + gx;
        if (py > skyH[idx]) skyH[idx] = py;
      }
    }
  }

  const isSkyExposed = (x: number, y: number, z: number): boolean => {
    const gx = Math.floor((x - originX) / cellSize);
    const gz = Math.floor((z - originZ) / cellSize);
    if (gx < 0 || gx >= gridW || gz < 0 || gz >= gridH) return true;
    const top = skyH[gz * gridW + gx];
    if (top < -1e8) return true;
    return y >= top - SKY_EXPOSURE_TOLERANCE;
  };

  // Pass 2: 仅为露空屋面/露台/压顶生成冬雪顶面，同时用 120-bit BigInt 键追踪有向边（零字符串 GC）
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const directedEdges = new Map<bigint, BoundaryEdge>();
  const edgeCounts = new Map<bigint, number>();
  const largeThreshold = cellSize * 2.2;

  const recordEdge = (
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    lift: number,
  ) => {
    const ka = packVertexKey(ax, ay, az);
    const kb = packVertexKey(bx, by, bz);
    if (ka === kb) return;
    const key = (ka << 60n) | kb;
    edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
    if (!directedEdges.has(key)) {
      directedEdges.set(key, { ax, ay, az, bx, by, bz, lift });
    }
  };

  const emitSnowTriangle = (
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    nx: number,
    ny: number,
    nz: number,
    trackEdges: boolean,
  ) => {
    const lift = liftForNormalY(ny);
    pushSnowVertex(positions, normals, colors, ax, ay, az, nx, ny, nz, lift);
    pushSnowVertex(positions, normals, colors, bx, by, bz, nx, ny, nz, lift);
    pushSnowVertex(positions, normals, colors, cx, cy, cz, nx, ny, nz, lift);
    if (trackEdges) {
      recordEdge(ax, ay, az, bx, by, bz, lift);
      recordEdge(bx, by, bz, cx, cy, cz, lift);
      recordEdge(cx, cy, cz, ax, ay, az, lift);
    }
  };

  for (let ti = 0; ti < snowCandidates.length; ti++) {
    const t = snowCandidates[ti];
    const triSpanX = t.maxX - t.minX;
    const triSpanZ = t.maxZ - t.minZ;

    if (triSpanX <= largeThreshold && triSpanZ <= largeThreshold) {
      const mx = (t.ax + t.bx + t.cx) / 3;
      const my = (t.ay + t.by + t.cz) / 3;
      const mz = (t.az + t.bz + t.cz) / 3;
      const exposed =
        isSkyExposed(mx, my, mz) ||
        (Number(isSkyExposed(t.ax, t.ay, t.az)) +
          Number(isSkyExposed(t.bx, t.by, t.bz)) +
          Number(isSkyExposed(t.cx, t.cy, t.cz)) >=
          2);
      if (!exposed) continue;
      emitSnowTriangle(
        t.ax, t.ay, t.az,
        t.bx, t.by, t.bz,
        t.cx, t.cy, t.cz,
        t.nx, t.ny, t.nz,
        true,
      );
      continue;
    }

    // 大三角形（如合批后的大平顶、露台或贯穿室内外的楼板）：检查全部内部采样单元
    const area = (t.bx - t.ax) * (t.cz - t.az) - (t.bz - t.az) * (t.cx - t.ax);
    if (Math.abs(area) < 1e-6) continue;
    const invArea = 1 / area;

    const gx0 = Math.max(0, Math.floor((t.minX - originX) / cellSize));
    const gx1 = Math.min(gridW - 1, Math.floor((t.maxX - originX) / cellSize));
    const gz0 = Math.max(0, Math.floor((t.minZ - originZ) / cellSize));
    const gz1 = Math.min(gridH - 1, Math.floor((t.maxZ - originZ) / cellSize));

    let totalCells = 0;
    let exposedCells = 0;
    const exposedCoords: Array<[number, number, number]> = [];

    for (let gz = gz0; gz <= gz1; gz++) {
      const pz = originZ + (gz + 0.5) * cellSize;
      for (let gx = gx0; gx <= gx1; gx++) {
        const px = originX + (gx + 0.5) * cellSize;
        const w0 = ((t.bx - px) * (t.cz - pz) - (t.bz - pz) * (t.cx - px)) * invArea;
        if (w0 < -0.02) continue;
        const w1 = ((t.cx - px) * (t.az - pz) - (t.cz - pz) * (t.ax - px)) * invArea;
        if (w1 < -0.02) continue;
        const w2 = 1 - w0 - w1;
        if (w2 < -0.02) continue;
        const py = w0 * t.ay + w1 * t.by + w2 * t.cy;
        if (py < minSnowY) continue;
        totalCells++;
        if (isSkyExposed(px, py, pz)) {
          exposedCells++;
          exposedCoords.push([px, py, pz]);
        }
      }
    }

    if (exposedCells === 0) continue;

    if (exposedCells === totalCells) {
      // 整块大三角形完全露空，直接沿用原三角形零细分增面并登记外边界
      emitSnowTriangle(
        t.ax, t.ay, t.az,
        t.bx, t.by, t.bz,
        t.cx, t.cy, t.cz,
        t.nx, t.ny, t.nz,
        true,
      );
    } else {
      // 仅对露空部分发射雪片，确保室外露台落雪而室内地板零积雪
      const half = cellSize * 0.5;
      const slopeX = Math.abs(t.ny) > 1e-4 ? -t.nx / t.ny : 0;
      const slopeZ = Math.abs(t.ny) > 1e-4 ? -t.nz / t.ny : 0;
      const lift = liftForNormalY(t.ny);
      for (let ci = 0; ci < exposedCoords.length; ci++) {
        const [px, py, pz] = exposedCoords[ci];
        const x0 = Math.max(t.minX, px - half);
        const x1 = Math.min(t.maxX, px + half);
        const z0 = Math.max(t.minZ, pz - half);
        const z1 = Math.min(t.maxZ, pz + half);
        if (x1 - x0 < 0.04 || z1 - z0 < 0.04) continue;
        const y00 = py + (x0 - px) * slopeX + (z0 - pz) * slopeZ;
        const y01 = py + (x0 - px) * slopeX + (z1 - pz) * slopeZ;
        const y11 = py + (x1 - px) * slopeX + (z1 - pz) * slopeZ;
        const y10 = py + (x1 - px) * slopeX + (z0 - pz) * slopeZ;
        // 逆时针朝上 (+Y) 绕序
        pushSnowVertex(positions, normals, colors, x0, y00, z0, t.nx, t.ny, t.nz, lift);
        pushSnowVertex(positions, normals, colors, x0, y01, z1, t.nx, t.ny, t.nz, lift);
        pushSnowVertex(positions, normals, colors, x1, y11, z1, t.nx, t.ny, t.nz, lift);

        pushSnowVertex(positions, normals, colors, x0, y00, z0, t.nx, t.ny, t.nz, lift);
        pushSnowVertex(positions, normals, colors, x1, y11, z1, t.nx, t.ny, t.nz, lift);
        pushSnowVertex(positions, normals, colors, x1, y10, z0, t.nx, t.ny, t.nz, lift);

        recordEdge(x0, y00, z0, x0, y01, z1, lift);
        recordEdge(x0, y01, z1, x1, y11, z1, lift);
        recordEdge(x1, y11, z1, x1, y10, z0, lift);
        recordEdge(x1, y10, z0, x0, y00, z0, lift);
      }
    }
  }

  // Pass 3: 沿所有未闭合外沿边挤出 3D 积雪侧厚裙边（使南门牌坊、超然楼等平顶重檐从平视视角同样清晰可见洁白厚雪！）
  const EDGE_HALF_MASK = (1n << 60n) - 1n;
  for (const [key, edge] of directedEdges.entries()) {
    const revKey = ((key & EDGE_HALF_MASK) << 60n) | (key >> 60n);
    if ((edgeCounts.get(revKey) ?? 0) > 0) continue;

    const dx = edge.bx - edge.ax;
    const dz = edge.bz - edge.az;
    const horizLen = Math.hypot(dx, dz);
    if (horizLen < 0.08) continue;

    // 对朝上 CCW 三角形边 A->B，外法线水平方向为 (-dz, 0, dx)
    const outNx = -dz / horizLen;
    const outNz = dx / horizLen;
    const shade = 0.90 + 0.08 * Math.max(0, outNz * 0.6 + outNx * 0.4);
    const aTopY = edge.ay + edge.lift;
    const aBotY = edge.ay - SNOW_SKIRT_DROP;
    const bTopY = edge.by + edge.lift;
    const bBotY = edge.by - SNOW_SKIRT_DROP;

    pushSideVertex(positions, normals, colors, edge.ax, aTopY, edge.az, outNx, outNz, shade);
    pushSideVertex(positions, normals, colors, edge.ax, aBotY, edge.az, outNx, outNz, shade * 0.95);
    pushSideVertex(positions, normals, colors, edge.bx, bBotY, edge.bz, outNx, outNz, shade * 0.95);

    pushSideVertex(positions, normals, colors, edge.ax, aTopY, edge.az, outNx, outNz, shade);
    pushSideVertex(positions, normals, colors, edge.bx, bBotY, edge.bz, outNx, outNz, shade * 0.95);
    pushSideVertex(positions, normals, colors, edge.bx, bTopY, edge.bz, outNx, outNz, shade);
  }

  if (positions.length === 0) {
    return null;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const snowMesh = new THREE.Mesh(geo, SURVEY_SNOW_MAT);
  snowMesh.name = 'snow-cap-auto';
  snowMesh.castShadow = false;
  snowMesh.receiveShadow = true;
  snowMesh.userData.noStaticBatch = true;
  return snowMesh;
}
