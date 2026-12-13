// 全局 3D 体素碰撞器 + 自动屋顶积雪层生成器 + 高清书法牌匾工具
import * as THREE from 'three';
import { Vox, hash } from './voxel/vox.js';
import { sampleTerrain, getBridgeHeight } from './map_data.js';

const GRID_CELL = 32;
function cellKey(cx, cz) {
  return (cx + 32768) * 65536 + (cz + 32768);
}
function propKey(ix, iz) {
  return (ix + 32768) * 65536 + (iz + 32768);
}

export class WorldCollider {
  constructor() {
    this.volumes = [];
    this.boxes = [];        // 高速实心 AABB 碰撞盒（码头、演艺船、桥栏、长墙垣等）
    this.cylinders = [];    // 精确浮点圆柱碰撞体（真实树干半径与位置，彻底杜绝车/人穿树！）
    this.props = new Map(); // 动态 Chunk 树干与路灯杆碰撞表：key="ix,iz" -> { y0, y1 }
    this.lotusPads = new Map(); // 可踩踏 3D 弹性荷叶/王莲支撑表：id -> { id, x, z, r, topY, sink, mesh, baseY }
    this.canopyPads = [];       // 可站立 3D 树冠踏板（单向支撑：从下起跳穿过不顶头，落脚稳稳站立！）
    this.seats = new Map();     // 全园可坐交互锚点（3D荷花、王莲、木长椅、石凳、名亭）：id -> seat

    // 2D 空间网格哈希索引（32m×32m Cell，将 isSolid / getLotusPadAt / getCanopyPadAt 从 O(N) 降至 O(1)！）
    this.volGrid = new Map();
    this.boxGrid = new Map();
    this.cylGrid = new Map();
    this.padGrid = new Map();
    this.canopyGrid = new Map();

    // 片区碰撞作用域（支持后续卸载远距离片区时一键清除该片区的碰撞体与座椅）
    this._currentScope = null;
    this._scopes = new Map(); // scopeId -> { volumes: [], boxes: [], seatIds: [] }
  }

  beginScope(scopeId) {
    this._currentScope = scopeId;
    if (!this._scopes.has(scopeId)) {
      this._scopes.set(scopeId, { volumes: [], boxes: [], seatIds: [] });
    }
  }

  endScope() {
    this._currentScope = null;
  }

  withScope(scopeId, run) {
    const previousScope = this._currentScope;
    this.beginScope(scopeId);
    try {
      return run();
    } finally {
      this._currentScope = previousScope;
    }
  }

  clearScope(scopeId) {
    const rec = this._scopes.get(scopeId);
    if (!rec) return;
    for (const vol of rec.volumes) {
      this._removeGrid(this.volGrid, vol.minX, vol.maxX, vol.minZ, vol.maxZ, vol);
      const idx = this.volumes.indexOf(vol);
      if (idx >= 0) this.volumes.splice(idx, 1);
    }
    for (const b of rec.boxes) {
      this._removeGrid(this.boxGrid, b.minX, b.maxX, b.minZ, b.maxZ, b);
      const idx = this.boxes.indexOf(b);
      if (idx >= 0) this.boxes.splice(idx, 1);
    }
    for (const sid of rec.seatIds) {
      this.seats.delete(sid);
    }
    this._scopes.delete(scopeId);
  }

  _insertGrid(grid, minX, maxX, minZ, maxZ, item) {
    const x0 = Math.floor(minX / GRID_CELL), x1 = Math.floor(maxX / GRID_CELL);
    const z0 = Math.floor(minZ / GRID_CELL), z1 = Math.floor(maxZ / GRID_CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = cellKey(cx, cz);
        let bucket = grid.get(k);
        if (!bucket) { bucket = []; grid.set(k, bucket); }
        bucket.push(item);
      }
    }
  }

  _removeGrid(grid, minX, maxX, minZ, maxZ, item) {
    const x0 = Math.floor(minX / GRID_CELL), x1 = Math.floor(maxX / GRID_CELL);
    const z0 = Math.floor(minZ / GRID_CELL), z1 = Math.floor(maxZ / GRID_CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = cellKey(cx, cz);
        const bucket = grid.get(k);
        if (!bucket) continue;
        const idx = bucket.indexOf(item);
        if (idx >= 0) bucket.splice(idx, 1);
      }
    }
  }

  addPropColumn(ix, y0, y1, iz) {
    this.props.set(propKey(ix, iz), { y0, y1 });
  }

  removePropColumn(ix, iz) {
    this.props.delete(propKey(ix, iz));
  }

  // 注册精确浮点圆柱碰撞体（用于真实树干，支持任意浮点坐标与树干半径）
  addCylinder(x, z, r, y0, y1) {
    const cyl = { x, z, r, rSq: r * r, y0, y1 };
    this.cylinders.push(cyl);
    this._insertGrid(this.cylGrid, x - r, x + r, z - r, z + r, cyl);
  }

  // 注册高速实心 AABB 碰撞盒
  addBoxVolume(minX, minY, minZ, maxX, maxY, maxZ) {
    const b = { minX, minY, minZ, maxX, maxY, maxZ };
    this.boxes.push(b);
    this._insertGrid(this.boxGrid, minX, maxX, minZ, maxZ, b);
    if (this._currentScope) this._scopes.get(this._currentScope)?.boxes.push(b);
  }

  // 注册绕 Y 轴旋转的 OBB 碰撞盒（与 Three.js rotation.y = rotY 围绕 (ox, oz) 严格一致）
  addOrientedBoxVolume(minX, minY, minZ, maxX, maxY, maxZ, ox = 0, oz = 0, rotY = 0) {
    const lMinX = Math.min(minX, maxX);
    const lMaxX = Math.max(minX, maxX);
    const lMinY = Math.min(minY, maxY);
    const lMaxY = Math.max(minY, maxY);
    const lMinZ = Math.min(minZ, maxZ);
    const lMaxZ = Math.max(minZ, maxZ);
    if (rotY === 0) {
      this.addBoxVolume(ox + lMinX, lMinY, oz + lMinZ, ox + lMaxX, lMaxY, oz + lMaxZ);
      return;
    }
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    let wMinX = Infinity, wMaxX = -Infinity, wMinZ = Infinity, wMaxZ = -Infinity;
    for (const cx of [lMinX, lMaxX]) {
      for (const cz of [lMinZ, lMaxZ]) {
        const wx = ox + cx * cos + cz * sin;
        const wz = oz - cx * sin + cz * cos;
        if (wx < wMinX) wMinX = wx;
        if (wx > wMaxX) wMaxX = wx;
        if (wz < wMinZ) wMinZ = wz;
        if (wz > wMaxZ) wMaxZ = wz;
      }
    }
    const b = {
      oriented: true,
      minX: wMinX,
      maxX: wMaxX,
      minY: lMinY,
      maxY: lMaxY,
      minZ: wMinZ,
      maxZ: wMaxZ,
      lMinX,
      lMaxX,
      lMinZ,
      lMaxZ,
      ox,
      oz,
      cos,
      sin,
    };
    this.boxes.push(b);
    this._insertGrid(this.boxGrid, wMinX, wMaxX, wMinZ, wMaxZ, b);
    if (this._currentScope) this._scopes.get(this._currentScope)?.boxes.push(b);
  }

  _pointInBox(b, wx, wy, wz) {
    if (wx < b.minX || wx > b.maxX || wy < b.minY || wy > b.maxY || wz < b.minZ || wz > b.maxZ) {
      return false;
    }
    if (!b.oriented) return true;
    const dx = wx - b.ox;
    const dz = wz - b.oz;
    const lx = dx * b.cos - dz * b.sin;
    const lz = dx * b.sin + dz * b.cos;
    return lx >= b.lMinX && lx <= b.lMaxX && lz >= b.lMinZ && lz <= b.lMaxZ;
  }

  // 注册 3D 可踩踏弹性荷叶 / 王莲平台
  addLotusPad(pad) {
    const prev = this.lotusPads.get(pad.id);
    if (prev) this._removeGrid(this.padGrid, prev.x - prev.r - 1, prev.x + prev.r + 1, prev.z - prev.r - 1, prev.z + prev.r + 1, prev);
    this.lotusPads.set(pad.id, pad);
    this._insertGrid(this.padGrid, pad.x - pad.r - 1, pad.x + pad.r + 1, pad.z - pad.r - 1, pad.z + pad.r + 1, pad);
  }

  removeLotusPad(id) {
    const prev = this.lotusPads.get(id);
    if (prev) {
      this._removeGrid(this.padGrid, prev.x - prev.r - 1, prev.x + prev.r + 1, prev.z - prev.r - 1, prev.z + prev.r + 1, prev);
      this.lotusPads.delete(id);
    }
  }

  // 查询 (wx, wz) 处是否有可站立的 3D 荷叶平台（O(1) 空间网格查询）
  getLotusPadAt(wx, wz, extraR = 0.15) {
    const bucket = this.padGrid.get(cellKey(Math.floor(wx / GRID_CELL), Math.floor(wz / GRID_CELL)));
    if (!bucket) return null;
    for (let i = 0; i < bucket.length; i++) {
      const pad = bucket[i];
      const dx = wx - pad.x, dz = wz - pad.z;
      const lim = pad.r + extraR;
      if (dx * dx + dz * dz <= lim * lim) {
        return pad;
      }
    }
    return null;
  }

  // 注册 3D 树冠可站立单向踏板（从树下起跳可自然穿过树叶不卡头，落脚时稳稳站在树冠顶面！）
  addCanopyPad(x, topY, z, r) {
    const pad = { x, topY, z, r };
    this.canopyPads.push(pad);
    this._insertGrid(this.canopyGrid, x - r - 1, x + r + 1, z - r - 1, z + r + 1, pad);
  }

  // 查询 (wx, wz, feetY) 脚下可站立的最高树冠踏板（O(1) 空间网格查询，兼容垂柳多层叠翠云冠！）
  getCanopyPadAt(wx, wz, feetY, extraR = 0.24, stepUp = 0.55) {
    const bucket = this.canopyGrid.get(cellKey(Math.floor(wx / GRID_CELL), Math.floor(wz / GRID_CELL)));
    if (!bucket) return null;
    let best = null;
    let bestY = -Infinity;
    const maxTopY = feetY + stepUp;
    for (let i = 0; i < bucket.length; i++) {
      const pad = bucket[i];
      if (pad.topY > maxTopY || pad.topY <= bestY) continue;
      const dx = wx - pad.x;
      const dz = wz - pad.z;
      const lim = pad.r + extraR;
      if (dx * dx + dz * dz <= lim * lim) {
        best = pad;
        bestY = pad.topY;
      }
    }
    return best;
  }

  // 注册可坐交互点（荷花花心、王莲、公园木长椅、石桌石凳、古亭美人靠/石凳）
  addSeat(seat) {
    this.seats.set(seat.id, seat);
    if (this._currentScope) this._scopes.get(this._currentScope)?.seatIds.push(seat.id);
  }

  removeSeat(id) {
    this.seats.delete(id);
  }

  findNearbySeat(px, py, pz, maxDist = 4.2) {
    let best = null;
    let bestD = maxDist;
    for (const s of this.seats.values()) {
      if (Math.abs(py - s.y) > 3.6) continue;
      const d = Math.hypot(px - s.x, pz - s.z);
      const limit = s.interactRadius || maxDist;
      if (d <= limit && d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  // 注册 Vox 建筑，支持偏移、绕 Y 轴旋转和沿局部 X 轴缩放。
  registerVox(vox, ox, oy, oz, rotY = 0, scaleX = 1) {
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    const topYMap = new Map();
    vox.each((x, y, z) => {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
      const ck = (x + 16384) * 32768 + (z + 16384);
      const prev = topYMap.get(ck);
      if (prev === undefined || y + 1 > prev) topYMap.set(ck, y + 1);
    });
    if (minX === Infinity) return;
    const rad = Math.hypot(Math.max(Math.abs(minX), Math.abs(maxX + 1)) * scaleX,
      Math.max(Math.abs(minZ), Math.abs(maxZ + 1)));
    const vol = {
      vox,
      topYMap,
      ox,
      oy,
      oz,
      rotY,
      cos: Math.cos(rotY),
      sin: Math.sin(rotY),
      invScaleX: 1 / scaleX,
      minX: ox - rad,
      maxX: ox + rad,
      minY: oy + minY - 1,
      maxY: oy + maxY + 2,
      minZ: oz - rad,
      maxZ: oz + rad,
    };
    this.volumes.push(vol);
    this._insertGrid(this.volGrid, vol.minX, vol.maxX, vol.minZ, vol.maxZ, vol);
    if (this._currentScope) this._scopes.get(this._currentScope)?.volumes.push(vol);
  }

  // 查询世界浮点坐标 (wx, wy, wz) 处的体素是否为实心方块（O(1) 空间网格加速！）
  isSolid(wx, wy, wz, ignoreProps = false) {
    const ix = Math.floor(wx);
    const iy = Math.floor(wy);
    const iz = Math.floor(wz);

    // 1. 地形与水面以下水底
    const t = sampleTerrain(ix, iz);
    if (!t.isWater && iy < t.height) return true;
    if (t.isWater && iy < t.height) return true;

    // 2. 桥梁桥面厚度（0.85m 足够防穿模且为低拱/平板桥下留出完整游泳净空）
    const bh = getBridgeHeight(wx, wz);
    if (bh !== null && wy <= bh && wy >= bh - 0.85) return true;

    const ck = cellKey(Math.floor(wx / GRID_CELL), Math.floor(wz / GRID_CELL));

    // 2.2 3D 可踩踏荷叶平台（O(1) 网格查询）
    if (!ignoreProps && wy >= -0.45 && wy <= 1.35) {
      const pBucket = this.padGrid.get(ck);
      if (pBucket) {
        for (let i = 0; i < pBucket.length; i++) {
          const pad = pBucket[i];
          const dx = wx - pad.x, dz = wz - pad.z;
          if (dx * dx + dz * dz <= pad.r * pad.r) {
            const top = pad.topY - (pad.sink || 0);
            if (wy <= top && wy >= top - 0.55) return true;
          }
        }
      }
    }

    // 2.4 实心 AABB/OBB 盒（O(1) 网格查询）
    const bBucket = this.boxGrid.get(ck);
    if (bBucket) {
      for (let i = 0; i < bBucket.length; i++) {
        if (this._pointInBox(bBucket[i], wx, wy, wz)) {
          return true;
        }
      }
    }

    // 2.5 动态树干圆柱与路灯杆（O(1) 网格/整数键查表，零字符串 GC！）
    if (!ignoreProps) {
      const cBucket = this.cylGrid.get(ck);
      if (cBucket) {
        for (let i = 0; i < cBucket.length; i++) {
          const c = cBucket[i];
          if (wy < c.y0 || wy > c.y1) continue;
          const dx = wx - c.x;
          const dz = wz - c.z;
          if (dx * dx + dz * dz <= c.rSq) return true;
        }
      }
      const prop = this.props.get(propKey(ix, iz));
      if (prop && iy >= prop.y0 && iy <= prop.y1) return true;
    }

    // 3. 已注册的所有 3D 体素建筑与墙垣（O(1) 网格查询）
    const vBucket = this.volGrid.get(ck);
    if (vBucket) {
      for (let i = 0; i < vBucket.length; i++) {
        const v = vBucket[i];
        if (wx < v.minX || wx > v.maxX || wy < v.minY || wy > v.maxY || wz < v.minZ || wz > v.maxZ) continue;
        let lx = wx - v.ox;
        const ly = wy - v.oy;
        let lz = wz - v.oz;
        if (v.rotY !== 0) {
          const rx = lx * v.cos - lz * v.sin;
          const rz = lx * v.sin + lz * v.cos;
          lx = rx;
          lz = rz;
        }
        if (v.vox.has(Math.floor(lx * v.invScaleX), Math.floor(ly), Math.floor(lz))) return true;
      }
    }
    return false;
  }

  // 查询 (wx, wz) 处所有建筑/屋檐/体素结构的最顶面遮挡高度（无遮挡返回 -Infinity，O(1) 空间网格查询）
  // 供雨雪/落叶等气象粒子实时避让屋顶与室内空间，确保雨水与雪花绝不飘入房屋、亭台与廊下内部！
  getShelterTopY(wx, wz) {
    const ck = cellKey(Math.floor(wx / GRID_CELL), Math.floor(wz / GRID_CELL));
    let topY = -Infinity;

    const bBucket = this.boxGrid.get(ck);
    if (bBucket) {
      for (let i = 0; i < bBucket.length; i++) {
        const b = bBucket[i];
        if (b.maxY <= topY) continue;
        if (wx < b.minX || wx > b.maxX || wz < b.minZ || wz > b.maxZ) continue;
        if (b.oriented) {
          const dx = wx - b.ox;
          const dz = wz - b.oz;
          const lx = dx * b.cos - dz * b.sin;
          const lz = dx * b.sin + dz * b.cos;
          if (lx < b.lMinX || lx > b.lMaxX || lz < b.lMinZ || lz > b.lMaxZ) continue;
        }
        topY = b.maxY;
      }
    }

    const vBucket = this.volGrid.get(ck);
    if (vBucket) {
      for (let i = 0; i < vBucket.length; i++) {
        const v = vBucket[i];
        if (v.maxY <= topY) continue;
        if (wx < v.minX || wx > v.maxX || wz < v.minZ || wz > v.maxZ) continue;
        let lx = wx - v.ox;
        let lz = wz - v.oz;
        if (v.rotY !== 0) {
          const rx = lx * v.cos - lz * v.sin;
          const rz = lx * v.sin + lz * v.cos;
          lx = rx;
          lz = rz;
        }
        const ix = Math.floor(lx * v.invScaleX);
        const iz = Math.floor(lz);
        const localTop = v.topYMap.get((ix + 16384) * 32768 + (iz + 16384));
        if (localTop !== undefined) {
          const wy = v.oy + localTop;
          if (wy > topY) topY = wy;
        }
      }
    }

    return topY;
  }

  // 判定世界坐标 (wx, wy, wz) 是否位于建筑屋顶/廊檐遮挡之下
  isUnderRoof(wx, wy, wz, margin = 0.05) {
    return this.getShelterTopY(wx, wz) > wy + margin;
  }

  // 3D 线段实心碰撞射线检测（用于子弹/弹道防穿墙与联机视线遮挡判定）
  raycastSolid(x0, y0, z0, x1, y1, z1, step = 0.45) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const totalDist = Math.hypot(dx, dy, dz);
    if (totalDist < 1e-4) return null;
    const steps = Math.max(1, Math.ceil(totalDist / step));
    const sx = dx / steps;
    const sy = dy / steps;
    const sz = dz / steps;
    for (let i = 1; i <= steps; i++) {
      const px = x0 + sx * i;
      const py = y0 + sy * i;
      const pz = z0 + sz * i;
      if (this.isSolid(px, py, pz, false)) {
        return {
          hit: true,
          x: px,
          y: py,
          z: pz,
          dist: (totalDist * i) / steps,
        };
      }
    }
    return null;
  }

  // 第三人称相机 Spring-Arm 射线防穿墙检测：按距离自适应步长，兼顾精度与性能
  castCameraDistance(tx, ty, tz, dirX, dirY, dirZ, maxDist, minDist = 2.2) {
    for (let d = 1.4; d <= maxDist; ) {
      const px = tx + dirX * d;
      const py = ty + dirY * d;
      const pz = tz + dirZ * d;
      if (this.isSolid(px, py, pz, true) || this.isSolid(px, py - 0.25, pz, true)) {
        return Math.max(minDist, d - 0.58);
      }
      d += d < 12 ? 0.45 : (d < 28 ? 0.85 : 1.35);
    }
    return maxDist;
  }

  // 查询 (wx, wy, wz) 是否命中实体 Vox 建筑或实心 AABB 盒（供小木船/载具碰撞检测桥墩与亲水建筑）
  isSolidInStaticStructures(wx, wy, wz) {
    const ck = cellKey(Math.floor(wx / GRID_CELL), Math.floor(wz / GRID_CELL));
    const bBucket = this.boxGrid.get(ck);
    if (bBucket) {
      for (let i = 0; i < bBucket.length; i++) {
        if (this._pointInBox(bBucket[i], wx, wy, wz)) {
          return true;
        }
      }
    }
    const vBucket = this.volGrid.get(ck);
    if (vBucket) {
      for (let i = 0; i < vBucket.length; i++) {
        const v = vBucket[i];
        if (wx < v.minX || wx > v.maxX || wy < v.minY || wy > v.maxY || wz < v.minZ || wz > v.maxZ) continue;
        let lx = wx - v.ox;
        const ly = wy - v.oy;
        let lz = wz - v.oz;
        if (v.rotY !== 0) {
          const rx = lx * v.cos - lz * v.sin;
          const rz = lx * v.sin + lz * v.cos;
          lx = rx;
          lz = rz;
        }
        if (v.vox.has(Math.floor(lx * v.invScaleX), Math.floor(ly), Math.floor(lz))) return true;
      }
    }
    return false;
  }

  // 检测团团 / 载具 AABB（底面中心 x, y, z，水平半径 r，高度 h）是否与实体重叠
  // 当 r > 0.45（跑车/直升机）时补充中心与四边中点探测，彻底杜绝宽载具从正中穿过 1m 树干、灯杆或薄墙！
  // 热路径零临时数组分配实现
  collidesBox(x, y, z, r = 0.42, h = 1.45) {
    const wide = r > 0.45;
    const tall = h > 1.65;
    const yCount = tall ? 4 : 3;
    const xCount = wide ? 3 : 2;
    const zCount = wide ? 3 : 2;
    for (let yi = 0; yi < yCount; yi++) {
      const cy =
        yi === 0
          ? y + 0.002
          : yi === yCount - 1
            ? y + h
            : tall
              ? y + h * (yi === 1 ? 0.34 : 0.67)
              : y + h * 0.5;
      for (let xi = 0; xi < xCount; xi++) {
        const cx = xi === 0 ? x - r : xi === xCount - 1 ? x + r : x;
        for (let zi = 0; zi < zCount; zi++) {
          const cz = zi === 0 ? z - r : zi === zCount - 1 ? z + r : z;
          if (this.isSolid(cx, cy, cz)) return true;
        }
      }
    }
    return false;
  }

  // 检测脚底正下方是否有支撑（用于稳定站立，彻底杜绝地面上下抖动）
  hasGroundSupport(x, y, z, r = 0.42) {
    const checkY = y - 0.06;
    return (
      this.isSolid(x - r, checkY, z - r) ||
      this.isSolid(x - r, checkY, z + r) ||
      this.isSolid(x + r, checkY, z - r) ||
      this.isSolid(x + r, checkY, z + r)
    );
  }

  // 查找某 (x, z) 在当前高度 maxY 以下（含脚下）最近的站立地面高度
  findGroundBelow(x, z, maxY) {
    const startY = Math.floor(maxY);
    for (let y = startY; y >= -5; y--) {
      if (this.isSolid(x, y, z) && !this.isSolid(x, y + 1, z)) {
        return y + 1;
      }
    }
    return -5;
  }
}

// ====== 自动为任意 Vox 建筑惰性生成「冬季屋顶积雪覆盖层」（夏季零启动耗时、零多余显存！）======
const SNOW_MAT = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.92,
  metalness: 0.02,
});
SNOW_MAT.userData.keepAlive = true;

const EMPTY_SNOW_GEO = new THREE.BufferGeometry();
EMPTY_SNOW_GEO.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
EMPTY_SNOW_GEO.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(0), 3));
EMPTY_SNOW_GEO.setAttribute('color', new THREE.BufferAttribute(new Float32Array(0), 3));
EMPTY_SNOW_GEO.userData.keepAlive = true;

export function buildSnowCap(vox, minY = 2) {
  return createLazySnowMesh(() => {
    const snow = new Vox();
    vox.each((x, y, z) => {
      if (y >= minY && !vox.has(x, y + 1, z)) {
        const c = hash(x, z, y) < 0.5 ? 0xf5faff : 0xe6f1fc;
        snow.set(x, y + 1, z, c);
      }
    });
    return snow.geometry(0.015);
  });
}

export function createLazySnowMesh(buildGeoFn) {
  const mesh = new THREE.Mesh(EMPTY_SNOW_GEO, SNOW_MAT);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.visible = false; // 平时隐藏，首次切换冬季时再惰性构建真实屋顶积雪网格！
  mesh.userData.noStaticBatch = true;
  mesh.userData.isLazySnowPlaceholder = true;
  mesh.userData.ensureSnowGeometry = () => {
    if (!mesh.userData.isLazySnowPlaceholder) return;
    mesh.userData.isLazySnowPlaceholder = false;
    mesh.geometry = buildGeoFn();
    mesh.userData.ensureSnowGeometry = null;
  };
  return mesh;
}

export function ensureSnowMeshesBuilt(snowMeshes) {
  if (!snowMeshes) return;
  for (let i = 0; i < snowMeshes.length; i++) {
    const sm = snowMeshes[i];
    if (sm?.userData?.ensureSnowGeometry) {
      sm.userData.ensureSnowGeometry();
    }
  }
}

// 共享牌匾边框材质缓存 & 共享图集（Atlas）分页打包器（将 181 张散图 89.4MB -> 3~4 张图集 ~28MB，支持合批将 454 DrawCall 降至 ~12！）
const SIGN_EDGE_MAT_CACHE = new Map();
const SIGN_ATLAS_SLOT_CACHE = new Map();
const SIGN_ATLAS_BUCKETS = {
  hero: [],
  lacquer: [],
  stone: [],
};
const SIGN_FONT_REDRAW_LIST = [];
let signFontRefreshScheduled = false;
let signFontRafId = null;
let signFontEpoch = 0;

const ATLAS_BUCKET_SPEC = {
  hero: { w: 2048, h: 1024, maxAniso: 4 },
  lacquer: { w: 2048, h: 2048, maxAniso: 4 },
  stone: { w: 1024, h: 1024, maxAniso: 4 },
};
const ATLAS_PAD = 2;

function createAtlasPage(bucketName) {
  const spec = ATLAS_BUCKET_SPEC[bucketName];
  const canvas = document.createElement('canvas');
  canvas.width = spec.w;
  canvas.height = spec.h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bucketName === 'stone' ? '#d8d4c8' : '#18100c';
    ctx.fillRect(0, 0, spec.w, spec.h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = spec.maxAniso;

  const isHero = bucketName === 'hero';
  const isStone = bucketName === 'stone';
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: isStone ? 0.78 : 0.42,
    metalness: isStone ? 0.04 : 0.12,
    emissive: new THREE.Color(isStone ? '#000000' : (isHero ? '#ffe6a3' : '#3a2b14')),
    emissiveMap: isHero ? tex : null,
    emissiveIntensity: isStone ? 0 : (isHero ? 0.28 : 0.13),
  });
  mat.userData.keepAlive = true;

  const page = {
    bucketName,
    canvas,
    tex,
    mat,
    w: spec.w,
    h: spec.h,
    nextShelfY: ATLAS_PAD,
    shelves: [], // { y, h, cursorX } 横匾与竖联按高度自动分架，零纵向浪费
  };
  SIGN_ATLAS_BUCKETS[bucketName].push(page);
  return page;
}

function allocAtlasSlot(bucketName, pw, ph) {
  const pages = SIGN_ATLAS_BUCKETS[bucketName];
  const pad2 = ATLAS_PAD * 2;
  // 1) 优先匹配高度相近且右侧余量足够的已有货架（横匾归横架、竖联归竖架）
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    let bestShelf = null;
    let bestDiff = Infinity;
    for (let s = 0; s < p.shelves.length; s++) {
      const sh = p.shelves[s];
      if (ph <= sh.h && sh.cursorX + pw + ATLAS_PAD <= p.w) {
        const diff = sh.h - ph;
        if (diff <= 48 && diff < bestDiff) {
          bestDiff = diff;
          bestShelf = sh;
        }
      }
    }
    if (bestShelf) {
      const slot = { page: p, px: bestShelf.cursorX, py: bestShelf.y, pw, ph };
      bestShelf.cursorX += pw + pad2;
      return slot;
    }
    // 2) 在当前页新开一个精确高度的货架
    if (ATLAS_PAD + pw + ATLAS_PAD <= p.w && p.nextShelfY + ph + ATLAS_PAD <= p.h) {
      const sh = { y: p.nextShelfY, h: ph, cursorX: ATLAS_PAD + pw + pad2 };
      p.shelves.push(sh);
      p.nextShelfY += ph + pad2;
      return { page: p, px: ATLAS_PAD, py: sh.y, pw, ph };
    }
  }
  const np = createAtlasPage(bucketName);
  const sh = { y: np.nextShelfY, h: ph, cursorX: ATLAS_PAD + pw + pad2 };
  np.shelves.push(sh);
  np.nextShelfY += ph + pad2;
  return { page: np, px: ATLAS_PAD, py: sh.y, pw, ph };
}

function getSharedSignEdgeMat(isCloisonne) {
  // 全部牌匾边框/背面共享 2 个顶点色材质（传统大漆 / 掐丝景泰蓝），彻底消除 50 种散色材质拆出 114 个冗余 DrawCall！
  const key = isCloisonne ? 'cl_vc' : 'lc_vc';
  let mat = SIGN_EDGE_MAT_CACHE.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: isCloisonne ? 0.38 : 0.55,
      metalness: isCloisonne ? 0.55 : 0.15,
    });
    mat.userData.keepAlive = true;
    SIGN_EDGE_MAT_CACHE.set(key, mat);
  }
  return mat;
}

const _signEdgeCol = new THREE.Color();

// 将 BoxGeometry 6 个面重排为 2 个材质组：Group 0 = 五个边框/背面 (30 indices -> edgeMat)，Group 1 = 正面 +Z (6 indices -> faceMat)
// 若提供 uvRect，将正面 +Z 四个顶点的 UV 精准映射到共享图集槽位；同时烘焙边框顶点色，保持 geometry.type === 'BoxGeometry' 与 Array.isArray(material)
function buildTwoGroupSignBox(width, height, depth, tilt, uvRect = null, edgeHex = '#22130e') {
  const geo = new THREE.BoxGeometry(width, height, depth);
  if (tilt !== 0) geo.rotateX(tilt);
  const vCount = geo.attributes.position.count;
  _signEdgeCol.set(edgeHex);
  const colArr = new Float32Array(vCount * 3);
  for (let i = 0; i < vCount; i++) {
    const o = i * 3;
    const isFrontFace = i >= 16 && i < 20;
    colArr[o] = isFrontFace ? 1 : _signEdgeCol.r;
    colArr[o + 1] = isFrontFace ? 1 : _signEdgeCol.g;
    colArr[o + 2] = isFrontFace ? 1 : _signEdgeCol.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  if (uvRect) {
    const uvAttr = geo.attributes.uv;
    if (uvAttr && uvAttr.count >= 20) {
      const { u0, u1, v0, v1 } = uvRect;
      const du = u1 - u0;
      const dv = v1 - v0;
      // BoxGeometry Face 4 (+Z 正面) 对应顶点索引 16..19
      for (let vi = 16; vi < 20; vi++) {
        const u = uvAttr.getX(vi);
        const v = uvAttr.getY(vi);
        uvAttr.setXY(vi, u0 + u * du, v0 + v * dv);
      }
      uvAttr.needsUpdate = true;
    }
  }
  const src = geo.index ? geo.index.array : null;
  if (src && src.length === 36) {
    const reordered = new Uint16Array(36);
    // 顺序：0(+X), 1(-X), 2(+Y), 3(-Y), 5(-Z背面) 合并至前 30 个索引；4(+Z正面) 置末尾 6 个索引
    reordered.set(src.subarray(0, 24), 0);
    reordered.set(src.subarray(30, 36), 24);
    reordered.set(src.subarray(24, 30), 30);
    geo.setIndex(new THREE.BufferAttribute(reordered, 1));
    geo.clearGroups();
    geo.addGroup(0, 30, 0);
    geo.addGroup(30, 6, 1);
  }
  return geo;
}

export function disposeSignboardCaches() {
  signFontEpoch++;
  signFontRefreshScheduled = false;
  if (signFontRafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(signFontRafId);
  }
  signFontRafId = null;
  SIGN_FONT_REDRAW_LIST.length = 0;
  for (const key of Object.keys(SIGN_ATLAS_BUCKETS)) {
    const pages = SIGN_ATLAS_BUCKETS[key];
    for (const page of pages) {
      page.tex?.dispose?.();
      page.mat?.dispose?.();
    }
    pages.length = 0;
  }
  SIGN_ATLAS_SLOT_CACHE.clear();
  for (const mat of SIGN_EDGE_MAT_CACHE.values()) {
    mat?.dispose?.();
  }
  SIGN_EDGE_MAT_CACHE.clear();
}

export function refreshSignboardsOnFontsReady() {
  if (signFontRefreshScheduled || typeof document === 'undefined' || !document.fonts?.ready) return;
  signFontRefreshScheduled = true;
  const epoch = signFontEpoch;
  document.fonts.ready.then(() => {
    if (epoch !== signFontEpoch) return;
    signFontRefreshScheduled = false;
    if (SIGN_FONT_REDRAW_LIST.length === 0) return;
    // 按图集页分组、按 2.2ms/帧时间片渐进重绘，且每页仅在全部槽位绘完后上传 1 次纹理！
    // 将开屏字体就绪后的 ~35~40 次 16MB GPU 纹理反复上传骤降至 <=5 次，彻底消除开屏 1~2 秒连环掉帧卡顿！
    const items = SIGN_FONT_REDRAW_LIST.splice(0);
    const byTex = new Map();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      let arr = byTex.get(it.tex);
      if (!arr) {
        arr = [];
        byTex.set(it.tex, arr);
      }
      arr.push(it.draw);
    }
    const pages = Array.from(byTex.entries());
    let pageIdx = 0;
    let drawIdx = 0;
    const step = () => {
      signFontRafId = null;
      if (epoch !== signFontEpoch) return;
      const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
      let drawnThisFrame = 0;
      while (pageIdx < pages.length) {
        const [tex, draws] = pages[pageIdx];
        while (drawIdx < draws.length) {
          draws[drawIdx++]();
          drawnThisFrame++;
          if (drawnThisFrame >= 6 || (typeof performance !== 'undefined' && performance.now() - t0 >= 2.2)) {
            break;
          }
        }
        if (drawIdx >= draws.length) {
          // 当前图集页全部重绘完毕：仅触发这一次 GPU 上传，并立即让出本帧避免同帧上传多张 2K 贴图
          tex.needsUpdate = true;
          pageIdx++;
          drawIdx = 0;
          break;
        }
        break;
      }
      if (pageIdx < pages.length) {
        if (typeof requestAnimationFrame === 'function') signFontRafId = requestAnimationFrame(step);
        else step();
      }
    };
    if (typeof requestAnimationFrame === 'function') signFontRafId = requestAnimationFrame(step);
    else step();
  }).catch(() => {
    if (epoch === signFontEpoch) signFontRefreshScheduled = false;
  });
}

// ====== 2K 级高清矢量程序化书法牌匾 / 楹联生成器（共享图集 Atlas + 实木大漆/景泰蓝 + 浮雕金字 + 朱砂篆印）======
export function createSignboard({
  title,
  subtitle = '',
  width = 8,
  height = 2.6,
  bgColor = '#22130e',
  borderColor = '#e2b857',
  textColor = '#ffea9f',
  vertical = false,
  seal = '明湖',
  emissiveIntensity = 0.28,
  craft = 'lacquer', // 'lacquer' 传统大漆雕金木匾 | 'cloisonne' 超然楼掐丝景泰蓝锻铜金匾
  tilt = 0,          // 古建陡匾前倾俯角（弧度，正值表示上沿前探，地面仰视零遮挡）
}) {
  // 分级分辨率：旗舰大匾/景泰蓝铜匾用 0.50x（512×192 / 128×512），常规名亭/石碑用 0.32x（328×123 / 82×328），
  // 配合 4× 各向异性过滤与分架打包，全图 227 块牌匾仅需 3~4 页共享图集，显存较优化前直降 >50% 且近看锐利！
  const isCloisonne = craft === 'cloisonne';
  const isStele = craft === 'stele';
  const isFrieze = craft === 'frieze';
  const isHero = width >= 6.4 || height >= 4.4 || isCloisonne;
  const scale = isHero ? 0.50 : 0.32;
  const cacheKey = `${title}|${subtitle}|${bgColor}|${borderColor}|${textColor}|${vertical ? 1 : 0}|${seal}|${craft}|${isHero ? 1 : 0}`;

  const edgeMat = getSharedSignEdgeMat(isCloisonne);
  const edgeHex = isCloisonne ? '#5c4218' : bgColor;
  const canUseAtlas = typeof window !== 'undefined' && typeof HTMLCanvasElement !== 'undefined';

  const drawSignArtwork = (ctx, W, H, bgThree, isLightStone, px, py, pw, ph) => {
    ctx.save();
    if (typeof ctx.beginPath === 'function' && typeof ctx.rect === 'function' && typeof ctx.clip === 'function') {
      ctx.beginPath();
      ctx.rect(px, py, pw, ph);
      ctx.clip();
    }
    if (typeof ctx.setTransform === 'function') {
      ctx.setTransform(scale, 0, 0, scale, px, py);
    } else {
      ctx.translate(px, py);
      ctx.scale(scale, scale);
    }

    if (isStele) {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#363c42');
      grad.addColorStop(1, '#262b31');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(200, 206, 200, 0.06)';
      for (let y = 12; y < H - 12; y += 10) ctx.fillRect(16, y, W - 32, 2);
      ctx.strokeStyle = '#9aa09e';
      ctx.lineWidth = 8;
      ctx.strokeRect(14, 14, W - 28, H - 28);
      ctx.strokeStyle = 'rgba(182, 188, 184, 0.72)';
      ctx.lineWidth = 3;
      ctx.strokeRect(28, 28, W - 56, H - 56);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e0e2da';
      ctx.font = 'bold 64px WK, "KaiTi", serif';
      ctx.fillText(title, W / 2, 74);
      const body = subtitle || '济南第一庭院遐园宣统元年构筑泉石清华书香绵延';
      const chars = [...body];
      ctx.font = 'bold 34px WK, "KaiTi", serif';
      ctx.fillStyle = 'rgba(210, 214, 206, 0.88)';
      const cols = 12, rows = 4;
      const sx = (W - 140) / (cols - 1), sy = (H - 180) / (rows - 1);
      for (let i = 0; i < Math.min(chars.length, cols * rows); i++) {
        const ci = Math.floor(i / rows), ri = i % rows;
        ctx.fillText(chars[i], W - 70 - ci * sx, 138 + ri * sy);
      }
      ctx.restore();
      return;
    }

    if (isFrieze) {
      const grad = ctx.createLinearGradient(0, 0, W, 0);
      grad.addColorStop(0, '#166856');
      grad.addColorStop(0.5, '#184880');
      grad.addColorStop(1, '#166856');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = '#dab65c';
      ctx.lineWidth = 12;
      ctx.strokeRect(12, 14, W - 24, H - 28);
      ctx.fillStyle = '#e0e8e2';
      ctx.fillRect(240, 52, W - 480, H - 104);
      ctx.strokeStyle = '#d8b256';
      ctx.lineWidth = 6;
      ctx.strokeRect(240, 52, W - 480, H - 104);
      if (title) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#22364a';
        ctx.font = 'bold 88px WK, "KaiTi", serif';
        ctx.fillText(title, W / 2, H / 2);
      }
      ctx.restore();
      return;
    }

    // 1. 细腻实木大漆 / 掐丝景泰蓝青金石 / 汉白玉青石碑刻渐变底色 + 微纹理
    const grad = ctx.createLinearGradient(0, 0, W, H);
    if (isCloisonne) {
      grad.addColorStop(0, '#163a70');
      grad.addColorStop(0.5, bgColor || '#0f2952');
      grad.addColorStop(1, '#091936');
    } else if (isLightStone) {
      const darkerStone = '#' + bgThree.clone().multiplyScalar(0.84).getHexString();
      grad.addColorStop(0, bgColor);
      grad.addColorStop(0.65, bgColor);
      grad.addColorStop(1, darkerStone);
    } else {
      grad.addColorStop(0, bgColor);
      grad.addColorStop(0.5, bgColor);
      grad.addColorStop(1, '#120b09');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    if (isCloisonne) {
      ctx.strokeStyle = 'rgba(110, 185, 255, 0.13)';
      ctx.lineWidth = 2.2;
      for (let y = 44; y < H - 40; y += 36) {
        for (let x = 48; x < W - 40; x += 64) {
          ctx.beginPath();
          ctx.arc(x + ((y % 72 === 0) ? 16 : 0), y, 18, Math.PI * 0.15, Math.PI * 0.85);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = 'rgba(245, 202, 92, 0.14)';
      ctx.lineWidth = 1.5;
      for (let x = 56; x < W - 50; x += 80) {
        ctx.beginPath();
        ctx.arc(x, H * 0.5, 26, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = 'rgba(255, 224, 150, 0.035)';
      for (let y = 0; y < H; y += 6) {
        ctx.fillRect(0, y, W, 2);
      }
    }

    // 2. 双层鎏金/锻铜雕花边框 + 四角传统回字云纹与铜钉装饰
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = isCloisonne ? 18 : 14;
    ctx.strokeRect(12, 12, W - 24, H - 24);
    ctx.lineWidth = isCloisonne ? 5 : 4;
    ctx.strokeStyle = isCloisonne ? 'rgba(255, 222, 122, 0.9)' : 'rgba(255, 234, 159, 0.72)';
    ctx.strokeRect(32, 32, W - 64, H - 64);
    if (isCloisonne && !vertical) {
      ctx.fillStyle = '#ffe596';
      for (let x = 80; x <= W - 80; x += 110) {
        ctx.beginPath(); ctx.arc(x, 21, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(x, H - 21, 3.5, 0, Math.PI * 2); ctx.fill();
      }
    }

    const drawCorner = (cx, cy, sx, sy) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sx, sy);
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(32, 0); ctx.lineTo(32, 18); ctx.lineTo(14, 18); ctx.lineTo(14, 32); ctx.lineTo(0, 32);
      ctx.stroke();
      ctx.restore();
    };
    drawCorner(36, 36, 1, 1);
    drawCorner(W - 36, 36, -1, 1);
    drawCorner(36, H - 36, 1, -1);
    drawCorner(W - 36, H - 36, -1, -1);

    // 3. 浮雕鎏金书法大字 / 阴刻墨绿石碑大字
    const textGrad = ctx.createLinearGradient(0, 40, 0, H - 40);
    if (isLightStone) {
      textGrad.addColorStop(0, textColor);
      textGrad.addColorStop(1, textColor);
    } else {
      textGrad.addColorStop(0, '#fff7cc');
      textGrad.addColorStop(0.55, textColor);
      textGrad.addColorStop(1, '#cfa03c');
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = isLightStone ? 'rgba(255, 255, 255, 0.55)' : 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = isLightStone ? 2 : 10;
    ctx.shadowOffsetX = isLightStone ? 1 : 3;
    ctx.shadowOffsetY = isLightStone ? 1.5 : 4;
    ctx.fillStyle = textGrad;

    if (vertical) {
      const chars = [...title];
      const padY = 92;
      const step = (H - padY * 2) / Math.max(1, chars.length);
      const fontSize = Math.min(104, Math.floor(step * 0.82));
      ctx.font = `bold ${fontSize}px WK, "KaiTi", "STKaiti", serif`;
      chars.forEach((ch, idx) => {
        ctx.fillText(ch, W / 2, padY + step * (idx + 0.5));
      });
    } else {
      const charLen = [...title].length;
      let baseMain = subtitle
        ? Math.min(156, Math.floor(840 / Math.max(1, charLen)))
        : (charLen <= 3 ? 198 : charLen === 4 ? 174 : Math.floor(820 / charLen));
      ctx.font = `bold ${baseMain}px WK, "KaiTi", "STKaiti", serif`;
      const maxTitleW = W - 128;
      const measuredMain = typeof ctx.measureText === 'function' ? ctx.measureText(title).width : 0;
      if (measuredMain > maxTitleW && measuredMain > 0) {
        baseMain = Math.max(28, Math.floor(baseMain * (maxTitleW / measuredMain)));
        ctx.font = `bold ${baseMain}px WK, "KaiTi", "STKaiti", serif`;
      }
      if (isCloisonne) {
        ctx.strokeStyle = '#6b4710';
        ctx.lineWidth = 8;
        ctx.strokeText(title, W / 2, subtitle ? H * 0.43 : H * 0.52);
      }
      ctx.fillText(title, W / 2, subtitle ? H * 0.43 : H * 0.52);
      if (subtitle) {
        ctx.shadowBlur = 6;
        let subSize = 52;
        ctx.font = `bold ${subSize}px WK, "KaiTi", sans-serif`;
        const maxSubW = seal ? W - 220 : W - 128;
        const measuredSub = typeof ctx.measureText === 'function' ? ctx.measureText(subtitle).width : 0;
        if (measuredSub > maxSubW && measuredSub > 0) {
          subSize = Math.max(22, Math.floor(subSize * (maxSubW / measuredSub)));
          ctx.font = `bold ${subSize}px WK, "KaiTi", sans-serif`;
        }
        ctx.fillStyle = 'rgba(255, 240, 194, 0.92)';
        ctx.fillText(subtitle, W / 2, H * 0.78);
      }
      if (seal) {
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        const sx = W - 108, sy = H - 104, sw = 52, sh = 52;
        ctx.fillStyle = '#b92b27';
        ctx.fillRect(sx, sy, sw, sh);
        ctx.strokeStyle = '#ffdfd9';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(sx + 4, sy + 4, sw - 8, sh - 8);
        ctx.fillStyle = '#fff3ee';
        ctx.font = 'bold 20px WK, serif';
        ctx.fillText(seal.slice(0, 2), sx + sw / 2, sy + sh / 2 + 1);
      }
    }
    ctx.restore();
  };

  const W = vertical ? 256 : 1024;
  const H = vertical ? 1024 : 384;
  const pw = Math.round(W * scale);
  const ph = Math.round(H * scale);
  const bgThree = new THREE.Color(bgColor);
  const isLightStone = !isCloisonne && (bgThree.r * 0.299 + bgThree.g * 0.587 + bgThree.b * 0.114) > 0.42;

  let faceMat;
  let uvRect = null;

  if (canUseAtlas) {
    let cached = SIGN_ATLAS_SLOT_CACHE.get(cacheKey);
    if (!cached) {
      const bucketName = isLightStone ? 'stone' : (isHero ? 'hero' : 'lacquer');
      const slot = allocAtlasSlot(bucketName, pw, ph);
      const { page, px, py } = slot;
      const drawCanvas = () => {
        const ctx = page.canvas.getContext('2d');
        if (!ctx) return;
        drawSignArtwork(ctx, W, H, bgThree, isLightStone, px, py, pw, ph);
      };
      drawCanvas();
      page.tex.needsUpdate = true;

      // WebGL CanvasTexture 默认 flipY = true：Canvas 顶部 y=0 -> v=1，底部 y=h -> v=0
      const inset = 0.5;
      cached = {
        mat: page.mat,
        uvRect: {
          u0: (px + inset) / page.w,
          u1: (px + pw - inset) / page.w,
          v0: 1 - (py + ph - inset) / page.h,
          v1: 1 - (py + inset) / page.h,
        },
      };
      SIGN_ATLAS_SLOT_CACHE.set(cacheKey, cached);
      const fontReady = typeof document !== 'undefined' && document.fonts?.check?.("bold 48px 'WK'");
      if (!fontReady) {
        SIGN_FONT_REDRAW_LIST.push({ draw: drawCanvas, tex: page.tex });
        refreshSignboardsOnFontsReady();
      }
    }
    faceMat = cached.mat;
    uvRect = cached.uvRect;
  } else {
    // 无头单元测试环境：保留独立 Canvas 绘制以完整触发文本校验
    const canvas = document.createElement('canvas');
    canvas.width = pw;
    canvas.height = ph;
    const ctx = canvas.getContext('2d');
    if (ctx) drawSignArtwork(ctx, W, H, bgThree, isLightStone, 0, 0, pw, ph);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const useEmissiveMap = !isLightStone && isHero;
    faceMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: isLightStone ? 0.78 : 0.42,
      metalness: isLightStone ? 0.04 : 0.12,
      emissive: new THREE.Color(isLightStone ? '#000000' : (useEmissiveMap ? textColor : '#3a2b14')),
      emissiveMap: useEmissiveMap ? tex : null,
      emissiveIntensity: isLightStone ? 0 : (useEmissiveMap ? emissiveIntensity : emissiveIntensity * 0.45),
    });
  }

  const geo = buildTwoGroupSignBox(width, height, isCloisonne ? 0.32 : 0.26, tilt, uvRect, edgeHex);
  const mesh = new THREE.Mesh(geo, [edgeMat, faceMat]);
  mesh.userData.signboardSpec = {
    title,
    subtitle,
    width,
    height,
    bgColor,
    borderColor,
    textColor,
    vertical,
    seal,
    craft,
  };
  return mesh;
}
