import { wgs84ToLocal } from '@daminghu/shared';

export interface SurveyColliderBox {
  /** 模型局部坐标最小角点（米，乘 scale 之前） */
  min: [number, number, number];
  /** 模型局部坐标最大角点（米，乘 scale 之前） */
  max: [number, number, number];
}

export interface SurveyLandmarkEntry {
  id: string;
  name?: string;
  model: string;
  /** 生产构建生成的无损 gzip 模型副本。 */
  gzipModel?: string;
  lat?: number;
  lng?: number;
  x?: number;
  z?: number;
  y?: number;
  rotationYDeg?: number;
  scale?: number;
  colliders?: SurveyColliderBox[];
  autoCollider?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  enabled?: boolean;
  /** 是否自动跳过同名程序建筑及其旧碰撞体（默认 true；设 false 可同屏对比） */
  replaceProcedural?: boolean;
  /** 显式指定要替换的程序地标 ID（默认同时按 id 匹配） */
  replaceId?: string;
}

export interface ResolvedSurveyLandmark extends SurveyLandmarkEntry {
  x: number;
  z: number;
  y: number;
  rotationY: number;
  scale: number;
  castShadow: boolean;
  receiveShadow: boolean;
  replaceProcedural: boolean;
}

export interface SatelliteConfig {
  image: string;
  north: number;
  south: number;
  east: number;
  west: number;
  opacity?: number;
}

export interface WorldAabb {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isVec3(v: unknown): v is [number, number, number] {
  return Array.isArray(v) && v.length === 3 && isFiniteNum(v[0]) && isFiniteNum(v[1]) && isFiniteNum(v[2]);
}

function isValidColliderBox(v: unknown): v is SurveyColliderBox {
  if (!v || typeof v !== 'object') return false;
  const rec = v as Record<string, unknown>;
  return isVec3(rec.min) && isVec3(rec.max);
}

/**
 * 解析 landmarks.json 清单。支持顶层数组或 `{ landmarks: [...] }` 对象。
 */
export function parseLandmarkManifest(json: unknown): {
  landmarks: ResolvedSurveyLandmark[];
  warnings: string[];
} {
  const warnings: string[] = [];
  let rawItems: unknown[] | null = null;
  if (Array.isArray(json)) {
    rawItems = json;
  } else if (json && typeof json === 'object' && Array.isArray((json as Record<string, unknown>).landmarks)) {
    rawItems = (json as Record<string, unknown>).landmarks as unknown[];
  }

  if (!rawItems) {
    warnings.push('地标清单格式无效：期望 JSON 数组或包含 landmarks 数组的对象');
    return { landmarks: [], warnings };
  }

  const landmarks: ResolvedSurveyLandmark[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i];
    if (!raw || typeof raw !== 'object') {
      warnings.push(`第 ${i} 项格式无效，已跳过`);
      continue;
    }
    const item = raw as Record<string, unknown>;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const model = typeof item.model === 'string' ? item.model.trim() : '';
    if (!id || !model) {
      warnings.push(`第 ${i} 项缺少 id 或 model，已跳过`);
      continue;
    }
    if (item.enabled === false) {
      warnings.push(`地标 "${id}" 已禁用 (enabled: false)，已跳过`);
      continue;
    }
    if (seenIds.has(id)) {
      warnings.push(`地标 id "${id}" 重复，已跳过后续项`);
      continue;
    }

    const hasLatLng = isFiniteNum(item.lat) && isFiniteNum(item.lng);
    const hasXZ = isFiniteNum(item.x) && isFiniteNum(item.z);
    if (!hasLatLng && !hasXZ) {
      warnings.push(`地标 "${id}" 缺少有效坐标 (lat/lng 或 x/z)，已跳过`);
      continue;
    }

    seenIds.add(id);

    let x: number;
    let z: number;
    if (hasLatLng) {
      const local = wgs84ToLocal(item.lat as number, item.lng as number);
      x = local.x;
      z = local.z;
    } else {
      x = item.x as number;
      z = item.z as number;
    }

    const y = isFiniteNum(item.y) ? item.y : 0;
    const rotationYDeg = isFiniteNum(item.rotationYDeg) ? item.rotationYDeg : 0;
    const rotationY = (rotationYDeg * Math.PI) / 180;
    const scale = isFiniteNum(item.scale) && item.scale > 0 ? item.scale : 1;
    const castShadow = typeof item.castShadow === 'boolean' ? item.castShadow : true;
    const receiveShadow = typeof item.receiveShadow === 'boolean' ? item.receiveShadow : true;
    const replaceProcedural = typeof item.replaceProcedural === 'boolean' ? item.replaceProcedural : true;
    const replaceId = typeof item.replaceId === 'string' && item.replaceId.trim() ? item.replaceId.trim() : undefined;

    let colliders: SurveyColliderBox[] | undefined;
    if (Array.isArray(item.colliders)) {
      colliders = item.colliders.filter(isValidColliderBox).map((c) => ({
        min: [
          Math.min(c.min[0], c.max[0]),
          Math.min(c.min[1], c.max[1]),
          Math.min(c.min[2], c.max[2]),
        ],
        max: [
          Math.max(c.min[0], c.max[0]),
          Math.max(c.min[1], c.max[1]),
          Math.max(c.min[2], c.max[2]),
        ],
      }));
    }

    landmarks.push({
      id,
      name: typeof item.name === 'string' ? item.name : undefined,
      model,
      gzipModel: typeof item.gzipModel === 'string' && item.gzipModel.trim() ? item.gzipModel.trim() : undefined,
      lat: isFiniteNum(item.lat) ? item.lat : undefined,
      lng: isFiniteNum(item.lng) ? item.lng : undefined,
      x,
      z,
      y,
      rotationYDeg,
      rotationY,
      scale,
      colliders,
      autoCollider: typeof item.autoCollider === 'boolean' ? item.autoCollider : undefined,
      castShadow,
      receiveShadow,
      enabled: typeof item.enabled === 'boolean' ? item.enabled : undefined,
      replaceProcedural,
      replaceId,
    });
  }

  return { landmarks, warnings };
}

/**
 * 解析并校验 satellite.json 配置。
 */
export function parseSatelliteConfig(json: unknown): SatelliteConfig | null {
  if (!json || typeof json !== 'object') return null;
  const rec = json as Record<string, unknown>;
  const image = typeof rec.image === 'string' ? rec.image.trim() : '';
  if (!image) return null;
  if (!isFiniteNum(rec.north) || !isFiniteNum(rec.south) || !isFiniteNum(rec.east) || !isFiniteNum(rec.west)) {
    return null;
  }
  if (rec.north <= rec.south || rec.east <= rec.west) {
    return null;
  }
  const opacity = isFiniteNum(rec.opacity) ? Math.min(1, Math.max(0, rec.opacity)) : undefined;
  return {
    image,
    north: rec.north,
    south: rec.south,
    east: rec.east,
    west: rec.west,
    opacity,
  };
}

/**
 * 将模型局部坐标系的碰撞盒经过缩放、绕 Y 轴旋转与平移后，转换为世界坐标 AABB。
 * 旋转方向与 Three.js Object3D.rotation.y 保持一致：
 * x' = x * cos(θ) + z * sin(θ), z' = -x * sin(θ) + z * cos(θ)
 */
export function transformColliderBox(
  box: SurveyColliderBox,
  entry: Pick<ResolvedSurveyLandmark, 'x' | 'y' | 'z' | 'rotationY' | 'scale'>,
): WorldAabb {
  const cos = Math.cos(entry.rotationY);
  const sin = Math.sin(entry.rotationY);
  const s = entry.scale;

  const xs = [box.min[0] * s, box.max[0] * s];
  const ys = [box.min[1] * s, box.max[1] * s];
  const zs = [box.min[2] * s, box.max[2] * s];

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (const lx of xs) {
    for (const ly of ys) {
      for (const lz of zs) {
        const wx = lx * cos + lz * sin + entry.x;
        const wy = ly + entry.y;
        const wz = -lx * sin + lz * cos + entry.z;
        if (wx < minX) minX = wx;
        if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy;
        if (wy > maxY) maxY = wy;
        if (wz < minZ) minZ = wz;
        if (wz > maxZ) maxZ = wz;
      }
    }
  }

  return { minX, minY, minZ, maxX, maxY, maxZ };
}
