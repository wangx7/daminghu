/**
 * 济南大明湖实测地理坐标换算与纠偏工具（纯 TS，无浏览器/Three 依赖）。
 *
 * 坐标系约定（与 packages/engine-core/src/legacy/map_data.js 保持一致）：
 * - 原点 (0, 0) = 历下亭真实 WGS84 坐标 (36.67419°N, 117.02029°E)
 * - 1 世界单位 = 1 米
 * - +X 为正东，+Z 为正南，+Y 为竖直向上
 */

export const GEO_ORIGIN = {
  lat: 36.67419,
  lng: 117.02029,
} as const;

const EARTH_RADIUS_M = 6378137;
const DEG_TO_RAD = Math.PI / 180;
const M_PER_DEG_LAT = DEG_TO_RAD * EARTH_RADIUS_M;
const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos(GEO_ORIGIN.lat * DEG_TO_RAD);

// 火星坐标系 (GCJ-02) 椭球参数（Krasovsky 1940）
const GCJ_A = 6378245.0;
const GCJ_EE = 0.00669342162296594323;
const X_PI = (Math.PI * 3000.0) / 180.0;

export interface LatLng {
  lat: number;
  lng: number;
}

export interface LocalXZ {
  x: number;
  z: number;
}

export interface GeoBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface LocalRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
}

/**
 * 将 WGS84 经纬度转换为场景本地 XZ 坐标（米）。
 */
export function wgs84ToLocal(lat: number, lng: number): LocalXZ {
  const x = (lng - GEO_ORIGIN.lng) * M_PER_DEG_LNG;
  const z = -(lat - GEO_ORIGIN.lat) * M_PER_DEG_LAT;
  return {
    x: x === 0 ? 0 : x,
    z: z === 0 ? 0 : z,
  };
}

/**
 * 将场景本地 XZ 坐标（米）逆变换为 WGS84 经纬度。
 */
export function localToWgs84(x: number, z: number): LatLng {
  return {
    lat: GEO_ORIGIN.lat - z / M_PER_DEG_LAT,
    lng: GEO_ORIGIN.lng + x / M_PER_DEG_LNG,
  };
}

/**
 * 将 WGS84 四至矩形转换为场景本地矩形范围（北边对应 minZ）。
 */
export function geoBoundsToLocalRect(bounds: GeoBounds): LocalRect {
  const nw = wgs84ToLocal(bounds.north, bounds.west);
  const se = wgs84ToLocal(bounds.south, bounds.east);
  const minX = Math.min(nw.x, se.x);
  const maxX = Math.max(nw.x, se.x);
  const minZ = Math.min(nw.z, se.z);
  const maxZ = Math.max(nw.z, se.z);
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    centerX: (minX + maxX) * 0.5,
    centerZ: (minZ + maxZ) * 0.5,
    width: maxX - minX,
    depth: maxZ - minZ,
  };
}

function outOfChina(lat: number, lng: number): boolean {
  return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

function transformLat(x: number, y: number): number {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin((y / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function transformLng(x: number, y: number): number {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin((x / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * Math.PI) + 300.0 * Math.sin((x / 30.0) * Math.PI)) * 2.0) / 3.0;
  return ret;
}

function gcjDelta(lat: number, lng: number): LatLng {
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * Math.PI;
  let magic = Math.sin(radLat);
  magic = 1 - GCJ_EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((GCJ_A * (1 - GCJ_EE)) / (magic * sqrtMagic)) * Math.PI);
  dLng = (dLng * 180.0) / ((GCJ_A / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return { lat: dLat, lng: dLng };
}

/**
 * WGS84 → GCJ-02（高德/腾讯/国内火星坐标）。
 */
export function wgs84ToGcj02(lat: number, lng: number): LatLng {
  if (outOfChina(lat, lng)) return { lat, lng };
  const d = gcjDelta(lat, lng);
  return { lat: lat + d.lat, lng: lng + d.lng };
}

/**
 * GCJ-02 → WGS84（迭代求逆，最多 10 次，收敛阈值 < 1e-7°）。
 */
export function gcj02ToWgs84(lat: number, lng: number): LatLng {
  if (outOfChina(lat, lng)) return { lat, lng };
  let wgsLat = lat;
  let wgsLng = lng;
  for (let i = 0; i < 10; i++) {
    const gcj = wgs84ToGcj02(wgsLat, wgsLng);
    const dLat = gcj.lat - lat;
    const dLng = gcj.lng - lng;
    wgsLat -= dLat;
    wgsLng -= dLng;
    if (Math.abs(dLat) < 1e-7 && Math.abs(dLng) < 1e-7) break;
  }
  return { lat: wgsLat, lng: wgsLng };
}

/**
 * BD-09（百度坐标）→ GCJ-02。
 */
export function bd09ToGcj02(lat: number, lng: number): LatLng {
  const x = lng - 0.0065;
  const y = lat - 0.006;
  const z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin(y * X_PI);
  const theta = Math.atan2(y, x) - 0.000003 * Math.cos(x * X_PI);
  return {
    lat: z * Math.sin(theta),
    lng: z * Math.cos(theta),
  };
}

/**
 * BD-09（百度坐标）→ WGS84。
 */
export function bd09ToWgs84(lat: number, lng: number): LatLng {
  const gcj = bd09ToGcj02(lat, lng);
  return gcj02ToWgs84(gcj.lat, gcj.lng);
}
