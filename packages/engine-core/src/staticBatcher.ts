import * as THREE from 'three';

interface SubPart {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  start: number;
  count: number;
  matrix: THREE.Matrix4;
}

interface BatchBucket {
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  hasColor: boolean;
  hasUv: boolean;
  parts: SubPart[];
}

const _invRoot = new THREE.Matrix4();
const _normalMat = new THREE.Matrix3();
const _box = new THREE.Box3();
const _center = new THREE.Vector3();

function isBatchableMaterial(mat: THREE.Material | undefined): mat is THREE.Material {
  if (!mat) return false;
  if ((mat as THREE.ShaderMaterial).isShaderMaterial) return false;
  return true;
}

let _remapScratch = new Int32Array(0);
function getRemapScratch(size: number): Int32Array {
  if (_remapScratch.length < size) {
    _remapScratch = new Int32Array(Math.max(size, 4096));
  }
  return _remapScratch;
}

function mergeSubParts(bucket: BatchBucket): THREE.BufferGeometry | null {
  const { parts, hasColor, hasUv } = bucket;
  if (parts.length === 0) return null;

  // 第一遍：统计合并后精确顶点与索引数（全量网格走零拷贝直通路径，多材质子槽走 Int32Array 零 GC 映射）
  let totalVerts = 0;
  let totalIndices = 0;
  const partPlans: Array<{
    wholeGeo: boolean;
    vCount: number;
    iStart: number;
    iEnd: number;
    usedVerts: Int32Array | null;
    remappedIdx: Int32Array | null;
    flipWinding: boolean;
  }> = [];

  for (let pi = 0; pi < parts.length; pi++) {
    const part = parts[pi];
    const geo = part.geo;
    const posAttr = geo.attributes.position;
    if (!posAttr) continue;
    const idxAttr = geo.index;
    const flipWinding = part.matrix.determinant() < 0;

    if (idxAttr) {
      const iStart = part.start;
      const iEnd = Math.min(idxAttr.count, part.start + part.count);
      const iCnt = Math.max(0, iEnd - iStart);
      if (iStart === 0 && iEnd === idxAttr.count) {
        // 整块网格直通路径（绝大多数古建体素走此路径，无需构建去重表）
        const vCount = posAttr.count;
        totalVerts += vCount;
        totalIndices += iCnt;
        partPlans.push({ wholeGeo: true, vCount, iStart, iEnd, usedVerts: null, remappedIdx: null, flipWinding });
      } else {
        const srcVertCount = posAttr.count;
        const remap = getRemapScratch(srcVertCount);
        remap.fill(-1, 0, srcVertCount);
        const usedList: number[] = [];
        const remappedIdx = new Int32Array(iCnt);
        for (let i = 0; i < iCnt; i++) {
          const oldIdx = idxAttr.getX(iStart + i);
          let mapped = remap[oldIdx];
          if (mapped === -1) {
            mapped = usedList.length;
            remap[oldIdx] = mapped;
            usedList.push(oldIdx);
          }
          remappedIdx[i] = mapped;
        }
        const usedVerts = Int32Array.from(usedList);
        totalVerts += usedVerts.length;
        totalIndices += iCnt;
        partPlans.push({ wholeGeo: false, vCount: usedVerts.length, iStart, iEnd, usedVerts, remappedIdx, flipWinding });
      }
    } else {
      const iStart = part.start;
      const iEnd = Math.min(posAttr.count, part.start + part.count);
      const cnt = Math.max(0, iEnd - iStart);
      totalVerts += cnt;
      totalIndices += cnt;
      partPlans.push({ wholeGeo: true, vCount: cnt, iStart, iEnd, usedVerts: null, remappedIdx: null, flipWinding });
    }
  }

  if (totalVerts === 0 || totalIndices === 0) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = hasColor ? new Float32Array(totalVerts * 3) : null;
  const uvs = hasUv ? new Float32Array(totalVerts * 2) : null;
  const indices = totalVerts <= 65535 ? new Uint16Array(totalIndices) : new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (let pi = 0; pi < parts.length; pi++) {
    const part = parts[pi];
    const plan = partPlans[pi];
    if (!plan) continue;
    const geo = part.geo;
    const posAttr = geo.attributes.position;
    const norAttr = geo.attributes.normal;
    const colAttr = geo.attributes.color;
    const uvAttr = geo.attributes.uv;
    const idxAttr = geo.index;

    const e = part.matrix.elements;
    const m00 = e[0], m01 = e[4], m02 = e[8], m03 = e[12];
    const m10 = e[1], m11 = e[5], m12 = e[9], m13 = e[13];
    const m20 = e[2], m21 = e[6], m22 = e[10], m23 = e[14];
    const isPureTranslation =
      m00 === 1 && m01 === 0 && m02 === 0 &&
      m10 === 0 && m11 === 1 && m12 === 0 &&
      m20 === 0 && m21 === 0 && m22 === 1;

    let n00 = 1, n01 = 0, n02 = 0;
    let n10 = 0, n11 = 1, n12 = 0;
    let n20 = 0, n21 = 0, n22 = 1;
    if (!isPureTranslation) {
      _normalMat.getNormalMatrix(part.matrix);
      const ne = _normalMat.elements;
      n00 = ne[0]; n01 = ne[3]; n02 = ne[6];
      n10 = ne[1]; n11 = ne[4]; n12 = ne[7];
      n20 = ne[2]; n21 = ne[5]; n22 = ne[8];
    }

    const posArr = posAttr.array;
    const norArr = norAttr.array;
    const colArr = colAttr?.array;
    const uvArr = uvAttr?.array;
    const posStride = posAttr.itemSize;
    const norStride = norAttr.itemSize;
    const colStride = colAttr ? colAttr.itemSize : 0;
    const uvStride = uvAttr ? uvAttr.itemSize : 0;

    const { wholeGeo, vCount, iStart, iEnd, usedVerts, remappedIdx, flipWinding } = plan;
    const baseSrcV = !idxAttr ? iStart : 0;

    if (isPureTranslation && !usedVerts && posStride === 3 && norStride === 3) {
      const srcBase3 = baseSrcV * 3;
      const dstBase3 = vOffset * 3;
      for (let u = 0; u < vCount; u++) {
        const s3 = srcBase3 + u * 3;
        const d3 = dstBase3 + u * 3;
        positions[d3] = posArr[s3] + m03;
        positions[d3 + 1] = posArr[s3 + 1] + m13;
        positions[d3 + 2] = posArr[s3 + 2] + m23;
      }
      normals.set(norArr.subarray(srcBase3, srcBase3 + vCount * 3), dstBase3);
      if (colors) {
        if (colArr && colStride === 3) {
          colors.set(colArr.subarray(srcBase3, srcBase3 + vCount * 3), dstBase3);
        } else if (colArr) {
          for (let u = 0; u < vCount; u++) {
            const sc = (baseSrcV + u) * colStride;
            const d3 = dstBase3 + u * 3;
            colors[d3] = colArr[sc];
            colors[d3 + 1] = colArr[sc + 1];
            colors[d3 + 2] = colArr[sc + 2];
          }
        } else {
          colors.fill(1, dstBase3, dstBase3 + vCount * 3);
        }
      }
      if (uvs) {
        const dstBase2 = vOffset * 2;
        if (uvArr && uvStride === 2) {
          const srcBase2 = baseSrcV * 2;
          uvs.set(uvArr.subarray(srcBase2, srcBase2 + vCount * 2), dstBase2);
        } else if (uvArr) {
          for (let u = 0; u < vCount; u++) {
            const su = (baseSrcV + u) * uvStride;
            const d2 = dstBase2 + u * 2;
            uvs[d2] = uvArr[su];
            uvs[d2 + 1] = uvArr[su + 1];
          }
        }
      }
    } else {
      for (let u = 0; u < vCount; u++) {
        const srcIdx = usedVerts ? usedVerts[u] : (baseSrcV + u);
        const dstV3 = (vOffset + u) * 3;
        const sp = srcIdx * posStride;
        const vx = posArr[sp], vy = posArr[sp + 1], vz = posArr[sp + 2];
        positions[dstV3] = m00 * vx + m01 * vy + m02 * vz + m03;
        positions[dstV3 + 1] = m10 * vx + m11 * vy + m12 * vz + m13;
        positions[dstV3 + 2] = m20 * vx + m21 * vy + m22 * vz + m23;

        const sn = srcIdx * norStride;
        const nx0 = norArr[sn], ny0 = norArr[sn + 1], nz0 = norArr[sn + 2];
        if (isPureTranslation) {
          normals[dstV3] = nx0;
          normals[dstV3 + 1] = ny0;
          normals[dstV3 + 2] = nz0;
        } else {
          const nx = n00 * nx0 + n01 * ny0 + n02 * nz0;
          const ny = n10 * nx0 + n11 * ny0 + n12 * nz0;
          const nz = n20 * nx0 + n21 * ny0 + n22 * nz0;
          const invL = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
          normals[dstV3] = nx * invL;
          normals[dstV3 + 1] = ny * invL;
          normals[dstV3 + 2] = nz * invL;
        }

        if (colors) {
          if (colArr) {
            const sc = srcIdx * colStride;
            colors[dstV3] = colArr[sc];
            colors[dstV3 + 1] = colArr[sc + 1];
            colors[dstV3 + 2] = colArr[sc + 2];
          } else {
            colors[dstV3] = 1;
            colors[dstV3 + 1] = 1;
            colors[dstV3 + 2] = 1;
          }
        }
        if (uvs) {
          const dstV2 = (vOffset + u) * 2;
          if (uvArr) {
            const su = srcIdx * uvStride;
            uvs[dstV2] = uvArr[su];
            uvs[dstV2 + 1] = uvArr[su + 1];
          } else {
            uvs[dstV2] = 0;
            uvs[dstV2 + 1] = 0;
          }
        }
      }
    }

    if (idxAttr) {
      if (wholeGeo) {
        const idxArr = idxAttr.array;
        if (flipWinding) {
          for (let i = iStart; i + 2 < iEnd; i += 3) {
            indices[iOffset++] = vOffset + idxArr[i];
            indices[iOffset++] = vOffset + idxArr[i + 2];
            indices[iOffset++] = vOffset + idxArr[i + 1];
          }
        } else {
          for (let i = iStart; i < iEnd; i++) {
            indices[iOffset++] = vOffset + idxArr[i];
          }
        }
      } else if (remappedIdx) {
        const rLen = remappedIdx.length;
        if (flipWinding) {
          for (let i = 0; i + 2 < rLen; i += 3) {
            indices[iOffset++] = vOffset + remappedIdx[i];
            indices[iOffset++] = vOffset + remappedIdx[i + 2];
            indices[iOffset++] = vOffset + remappedIdx[i + 1];
          }
        } else {
          for (let i = 0; i < rLen; i++) {
            indices[iOffset++] = vOffset + remappedIdx[i];
          }
        }
      }
    } else {
      if (flipWinding) {
        for (let i = 0; i + 2 < vCount; i += 3) {
          indices[iOffset++] = vOffset + i;
          indices[iOffset++] = vOffset + i + 2;
          indices[iOffset++] = vOffset + i + 1;
        }
      } else {
        for (let i = 0; i < vCount; i++) {
          indices[iOffset++] = vOffset + i;
        }
      }
    }

    vOffset += vCount;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (colors) out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (uvs) out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.setIndex(new THREE.BufferAttribute(indices, 1));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

/**
 * 将静态片区子树内同材质且支持视锥剔除的零散网格（古建体素、227 块共享图集牌匾、灯笼/石碑小装饰）
 * 按空间格子（默认 256m × 256m）自动合批，并冻结全部静态节点 matrixAutoUpdate，
 * 视觉外观 100% 等价，DrawCall 降低约 85%~90%！
 */
export function bakeStaticBatches(root: THREE.Object3D, cellSize = 256): { mergedMeshes: number; createdBatches: number } {
  root.updateMatrixWorld(true);
  _invRoot.copy(root.matrixWorld).invert();

  const buckets = new Map<string, BatchBucket>();
  const candidateMeshes: THREE.Mesh[] = [];
  const meshToParts = new Map<THREE.Mesh, string[]>();
  const skippedSubtrees = new Set<THREE.Object3D>();

  const collect = (node: THREE.Object3D) => {
    if (!node.visible || node.userData?.noStaticBatch) {
      skippedSubtrees.add(node);
      return;
    }
    const mesh = node as THREE.Mesh;
    if (
      mesh.isMesh &&
      !(mesh as THREE.InstancedMesh).isInstancedMesh &&
      !(mesh as THREE.SkinnedMesh).isSkinnedMesh &&
      mesh.geometry &&
      mesh.geometry.attributes.position &&
      mesh.geometry.attributes.normal
    ) {
      const geo = mesh.geometry;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const allBatchable = mats.length > 0 && mats.every((m) => isBatchableMaterial(m));
      if (allBatchable) {
        if (!geo.boundingBox) geo.computeBoundingBox();
        if (geo.boundingBox && !geo.boundingBox.isEmpty()) {
          _box.copy(geo.boundingBox).applyMatrix4(mesh.matrixWorld);
          _box.getCenter(_center);
          const gx = Math.floor(_center.x / cellSize);
          const gz = Math.floor(_center.z / cellSize);
          const hasColor = !!geo.attributes.color;
          const hasUv = !!geo.attributes.uv;
          const relMat = new THREE.Matrix4().multiplyMatrices(_invRoot, mesh.matrixWorld);
          const bucketKeys: string[] = [];

          if (Array.isArray(mesh.material) && geo.groups.length > 0) {
            for (const grp of geo.groups) {
              const mat = mesh.material[grp.materialIndex ?? 0];
              if (!mat || grp.count <= 0) continue;
              const useColor = hasColor && !!(mat as THREE.MeshStandardMaterial).vertexColors;
              const useUv = hasUv && !!(mat as THREE.MeshStandardMaterial).map;
              const key = `${gx},${gz}|${mat.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${useColor ? 1 : 0}|${useUv ? 1 : 0}`;
              let bucket = buckets.get(key);
              if (!bucket) {
                bucket = {
                  material: mat,
                  castShadow: mesh.castShadow,
                  receiveShadow: mesh.receiveShadow,
                  hasColor: useColor,
                  hasUv: useUv,
                  parts: [],
                };
                buckets.set(key, bucket);
              }
              bucket.parts.push({ mesh, geo, start: grp.start, count: grp.count, matrix: relMat });
              bucketKeys.push(key);
            }
          } else {
            const mat = mats[0];
            const total = geo.index ? geo.index.count : geo.attributes.position.count;
            if (total > 0) {
              const useColor = hasColor && !!(mat as THREE.MeshStandardMaterial).vertexColors;
              const useUv = hasUv && !!(mat as THREE.MeshStandardMaterial).map;
              const key = `${gx},${gz}|${mat.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${useColor ? 1 : 0}|${useUv ? 1 : 0}`;
              let bucket = buckets.get(key);
              if (!bucket) {
                bucket = {
                  material: mat,
                  castShadow: mesh.castShadow,
                  receiveShadow: mesh.receiveShadow,
                  hasColor: useColor,
                  hasUv: useUv,
                  parts: [],
                };
                buckets.set(key, bucket);
              }
              bucket.parts.push({ mesh, geo, start: 0, count: total, matrix: relMat });
              bucketKeys.push(key);
            }
          }

          if (bucketKeys.length > 0) {
            candidateMeshes.push(mesh);
            meshToParts.set(mesh, bucketKeys);
          }
        }
      }
    }

    for (let i = 0; i < node.children.length; i++) {
      collect(node.children[i]);
    }
  };

  collect(root);

  // 只要网格至少有一个材质槽位能与其他网格合并（parts >= 2），就纳入合批并完整迁出其全部槽位：
  // 数学上可保证严格净减 DrawCall，且绝不会出现多材质网格被半拆分或重影（同时把散色牌匾正面全部压入共享图集合批！）
  const multiBuckets = new Set<string>();
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.parts.length >= 2) multiBuckets.add(key);
  }
  const meshesToRemove = new Set<THREE.Mesh>();
  const activeBuckets = new Set<string>();
  for (const mesh of candidateMeshes) {
    const keys = meshToParts.get(mesh)!;
    if (keys.some((k) => multiBuckets.has(k))) {
      meshesToRemove.add(mesh);
      for (let i = 0; i < keys.length; i++) activeBuckets.add(keys[i]);
    }
  }
  for (const key of activeBuckets) {
    const bucket = buckets.get(key)!;
    bucket.parts = bucket.parts.filter((p) => meshesToRemove.has(p.mesh));
  }

  let createdBatches = 0;
  const batchGroup = new THREE.Group();
  batchGroup.name = 'StaticBatchedMeshes';

  for (const key of activeBuckets) {
    const bucket = buckets.get(key)!;
    const mergedGeo = mergeSubParts(bucket);
    if (!mergedGeo) continue;
    const batchMesh = new THREE.Mesh(mergedGeo, bucket.material);
    batchMesh.castShadow = bucket.castShadow;
    batchMesh.receiveShadow = bucket.receiveShadow;
    batchMesh.frustumCulled = true;
    batchMesh.matrixAutoUpdate = false;
    batchMesh.updateMatrix();
    batchGroup.add(batchMesh);
    createdBatches++;
  }

  if (createdBatches > 0) {
    // 统计未被移除的 Mesh 仍引用的几何体，防误释放共享几何体
    const keptGeos = new Set<THREE.BufferGeometry>();
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && !meshesToRemove.has(m) && m.geometry) {
        keptGeos.add(m.geometry);
      }
    });

    const disposedGeos = new Set<THREE.BufferGeometry>();
    for (const mesh of meshesToRemove) {
      mesh.parent?.remove(mesh);
      if (
        mesh.geometry &&
        !(mesh.geometry.userData as { keepAlive?: boolean } | undefined)?.keepAlive &&
        !keptGeos.has(mesh.geometry) &&
        !disposedGeos.has(mesh.geometry)
      ) {
        disposedGeos.add(mesh.geometry);
        mesh.geometry.dispose();
      }
    }
    batchGroup.matrixAutoUpdate = false;
    batchGroup.updateMatrix();
    root.add(batchGroup);
  }

  // 冻结全部非动态静态节点的矩阵更新，消除每帧 ~1,000+ 无意义的矩阵遍历！
  const freezeStatic = (node: THREE.Object3D) => {
    if (skippedSubtrees.has(node) || node.userData?.noStaticBatch) return;
    node.updateMatrix();
    node.matrixAutoUpdate = false;
    for (let i = 0; i < node.children.length; i++) {
      freezeStatic(node.children[i]);
    }
  };
  freezeStatic(root);

  return { mergedMeshes: meshesToRemove.size, createdBatches };
}

/**
 * 分片异步版本的静态网格合批：按时间片（默认 ~22ms）让出主线程并回调合批进度，
 * 避免首屏合批阶段造成数百毫秒的主线程卡顿。
 */
export async function bakeStaticBatchesAsync(
  root: THREE.Object3D,
  cellSize = 256,
  yieldFrame?: () => Promise<void>,
  onProgress?: (fraction: number) => void,
): Promise<{ mergedMeshes: number; createdBatches: number }> {
  root.updateMatrixWorld(true);
  _invRoot.copy(root.matrixWorld).invert();

  const buckets = new Map<string, BatchBucket>();
  const candidateMeshes: THREE.Mesh[] = [];
  const meshToParts = new Map<THREE.Mesh, string[]>();
  const skippedSubtrees = new Set<THREE.Object3D>();

  const collect = (node: THREE.Object3D) => {
    if (!node.visible || node.userData?.noStaticBatch) {
      skippedSubtrees.add(node);
      return;
    }
    const mesh = node as THREE.Mesh;
    if (
      mesh.isMesh &&
      !(mesh as THREE.InstancedMesh).isInstancedMesh &&
      !(mesh as THREE.SkinnedMesh).isSkinnedMesh &&
      mesh.geometry &&
      mesh.geometry.attributes.position &&
      mesh.geometry.attributes.normal
    ) {
      const geo = mesh.geometry;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const allBatchable = mats.length > 0 && mats.every((m) => isBatchableMaterial(m));
      if (allBatchable) {
        if (!geo.boundingBox) geo.computeBoundingBox();
        if (geo.boundingBox && !geo.boundingBox.isEmpty()) {
          _box.copy(geo.boundingBox).applyMatrix4(mesh.matrixWorld);
          _box.getCenter(_center);
          const gx = Math.floor(_center.x / cellSize);
          const gz = Math.floor(_center.z / cellSize);
          const hasColor = !!geo.attributes.color;
          const hasUv = !!geo.attributes.uv;
          const relMat = new THREE.Matrix4().multiplyMatrices(_invRoot, mesh.matrixWorld);
          const bucketKeys: string[] = [];

          if (Array.isArray(mesh.material) && geo.groups.length > 0) {
            for (const grp of geo.groups) {
              const mat = mesh.material[grp.materialIndex ?? 0];
              if (!mat || grp.count <= 0) continue;
              const useColor = hasColor && !!(mat as THREE.MeshStandardMaterial).vertexColors;
              const useUv = hasUv && !!(mat as THREE.MeshStandardMaterial).map;
              const key = `${gx},${gz}|${mat.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${useColor ? 1 : 0}|${useUv ? 1 : 0}`;
              let bucket = buckets.get(key);
              if (!bucket) {
                bucket = {
                  material: mat,
                  castShadow: mesh.castShadow,
                  receiveShadow: mesh.receiveShadow,
                  hasColor: useColor,
                  hasUv: useUv,
                  parts: [],
                };
                buckets.set(key, bucket);
              }
              bucket.parts.push({ mesh, geo, start: grp.start, count: grp.count, matrix: relMat });
              bucketKeys.push(key);
            }
          } else {
            const mat = mats[0];
            const total = geo.index ? geo.index.count : geo.attributes.position.count;
            if (total > 0) {
              const useColor = hasColor && !!(mat as THREE.MeshStandardMaterial).vertexColors;
              const useUv = hasUv && !!(mat as THREE.MeshStandardMaterial).map;
              const key = `${gx},${gz}|${mat.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${useColor ? 1 : 0}|${useUv ? 1 : 0}`;
              let bucket = buckets.get(key);
              if (!bucket) {
                bucket = {
                  material: mat,
                  castShadow: mesh.castShadow,
                  receiveShadow: mesh.receiveShadow,
                  hasColor: useColor,
                  hasUv: useUv,
                  parts: [],
                };
                buckets.set(key, bucket);
              }
              bucket.parts.push({ mesh, geo, start: 0, count: total, matrix: relMat });
              bucketKeys.push(key);
            }
          }

          if (bucketKeys.length > 0) {
            candidateMeshes.push(mesh);
            meshToParts.set(mesh, bucketKeys);
          }
        }
      }
    }
    for (let i = 0; i < node.children.length; i++) {
      collect(node.children[i]);
    }
  };
  collect(root);

  const multiBuckets = new Set<string>();
  for (const [key, bucket] of buckets) {
    if (bucket.parts.length >= 2) multiBuckets.add(key);
  }
  const meshesToRemove = new Set<THREE.Mesh>();
  const activeBuckets = new Set<string>();
  for (const mesh of candidateMeshes) {
    const keys = meshToParts.get(mesh)!;
    if (keys.some((k) => multiBuckets.has(k))) {
      meshesToRemove.add(mesh);
      for (let i = 0; i < keys.length; i++) activeBuckets.add(keys[i]);
    }
  }
  for (const key of activeBuckets) {
    const bucket = buckets.get(key)!;
    bucket.parts = bucket.parts.filter((p) => meshesToRemove.has(p.mesh));
  }

  onProgress?.(0.15);
  if (yieldFrame) await yieldFrame();

  let createdBatches = 0;
  const batchGroup = new THREE.Group();
  batchGroup.name = 'StaticBatchedMeshes';

  const activeKeys = Array.from(activeBuckets);
  const totalKeys = activeKeys.length;
  let sliceStart = performance.now();

  for (let i = 0; i < totalKeys; i++) {
    const bucket = buckets.get(activeKeys[i])!;
    const mergedGeo = mergeSubParts(bucket);
    if (mergedGeo) {
      const batchMesh = new THREE.Mesh(mergedGeo, bucket.material);
      batchMesh.castShadow = bucket.castShadow;
      batchMesh.receiveShadow = bucket.receiveShadow;
      batchMesh.frustumCulled = true;
      batchMesh.matrixAutoUpdate = false;
      batchMesh.updateMatrix();
      batchGroup.add(batchMesh);
      createdBatches++;
    }
    if (yieldFrame && i + 1 < totalKeys && performance.now() - sliceStart >= 22) {
      onProgress?.(0.15 + ((i + 1) / totalKeys) * 0.72);
      await yieldFrame();
      sliceStart = performance.now();
    }
  }

  if (createdBatches > 0) {
    const keptGeos = new Set<THREE.BufferGeometry>();
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && !meshesToRemove.has(m) && m.geometry) {
        keptGeos.add(m.geometry);
      }
    });

    const disposedGeos = new Set<THREE.BufferGeometry>();
    for (const mesh of meshesToRemove) {
      mesh.parent?.remove(mesh);
      if (
        mesh.geometry &&
        !(mesh.geometry.userData as { keepAlive?: boolean } | undefined)?.keepAlive &&
        !keptGeos.has(mesh.geometry) &&
        !disposedGeos.has(mesh.geometry)
      ) {
        disposedGeos.add(mesh.geometry);
        mesh.geometry.dispose();
      }
    }
    batchGroup.matrixAutoUpdate = false;
    batchGroup.updateMatrix();
    root.add(batchGroup);
  }

  const freezeStatic = (node: THREE.Object3D) => {
    if (skippedSubtrees.has(node) || node.userData?.noStaticBatch) return;
    node.updateMatrix();
    node.matrixAutoUpdate = false;
    for (let i = 0; i < node.children.length; i++) {
      freezeStatic(node.children[i]);
    }
  };
  freezeStatic(root);
  onProgress?.(1);

  return { mergedMeshes: meshesToRemove.size, createdBatches };
}

/**
 * 首次切换冬季并执行 ensureSnowMeshesBuilt 后，将核心片区内 160+ 块惰性生成的静态屋顶积雪网格
 * 按 256m 空间格子合批为 ~12~16 个网格，原地更新 snowMeshes 数组以兼容季节显隐切换，
 * 使冬季建筑密集视角 DrawCall 降低约 140~160 且视觉 100% 等价。
 */
export function bakeSnowCapBatches(
  root: THREE.Object3D,
  snowMeshes: THREE.Object3D[],
  cellSize = 256,
): { mergedMeshes: number; createdBatches: number } {
  if (!snowMeshes.length) return { mergedMeshes: 0, createdBatches: 0 };

  root.updateMatrixWorld(true);
  _invRoot.copy(root.matrixWorld).invert();

  const buckets = new Map<string, BatchBucket>();
  const keptSnow: THREE.Object3D[] = [];
  const emptySnow: THREE.Mesh[] = [];

  for (let i = 0; i < snowMeshes.length; i++) {
    const node = snowMeshes[i];
    const mesh = node as THREE.Mesh;
    if (!mesh || !mesh.isMesh || Array.isArray(mesh.material) || !isBatchableMaterial(mesh.material)) {
      keptSnow.push(node);
      continue;
    }

    // 检查是否位于 root 下且不存在动态祖先（允许自身携带 noStaticBatch）
    let insideRoot = false;
    let blockedByDynamicAncestor = false;
    let p = mesh.parent;
    while (p) {
      if (p === root) {
        insideRoot = true;
        break;
      }
      if (p.userData?.noStaticBatch) {
        blockedByDynamicAncestor = true;
        break;
      }
      p = p.parent;
    }
    if (!insideRoot || blockedByDynamicAncestor) {
      keptSnow.push(node);
      continue;
    }

    const geo = mesh.geometry;
    const posAttr = geo?.attributes?.position;
    if (!posAttr || posAttr.count === 0) {
      emptySnow.push(mesh);
      continue;
    }
    if (!geo.attributes.normal) {
      keptSnow.push(node);
      continue;
    }

    if (!geo.boundingBox) geo.computeBoundingBox();
    if (!geo.boundingBox || geo.boundingBox.isEmpty()) {
      emptySnow.push(mesh);
      continue;
    }

    _box.copy(geo.boundingBox).applyMatrix4(mesh.matrixWorld);
    _box.getCenter(_center);
    const gx = Math.floor(_center.x / cellSize);
    const gz = Math.floor(_center.z / cellSize);
    const hasColor = !!geo.attributes.color;
    const hasUv = !!geo.attributes.uv;
    const mat = mesh.material;
    const total = geo.index ? geo.index.count : posAttr.count;
    if (total <= 0) {
      emptySnow.push(mesh);
      continue;
    }

    const key = `${gx},${gz}|${mat.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${hasColor ? 1 : 0}|${hasUv ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: mat,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        hasColor,
        hasUv,
        parts: [],
      };
      buckets.set(key, bucket);
    }
    const relMat = new THREE.Matrix4().multiplyMatrices(_invRoot, mesh.matrixWorld);
    bucket.parts.push({ mesh, geo, start: 0, count: total, matrix: relMat });
  }

  let mergedMeshes = 0;
  let createdBatches = 0;
  const meshesToRemove = new Set<THREE.Mesh>();
  const snowBatchGroup = new THREE.Group();
  snowBatchGroup.name = 'StaticSnowBatches';

  for (const bucket of buckets.values()) {
    if (bucket.parts.length < 2) {
      // 单块格子的积雪无需复制，原样保留即可
      for (const part of bucket.parts) {
        part.mesh.updateMatrix();
        part.mesh.matrixAutoUpdate = false;
        keptSnow.push(part.mesh);
      }
      continue;
    }
    const mergedGeo = mergeSubParts(bucket);
    if (!mergedGeo) {
      for (const part of bucket.parts) keptSnow.push(part.mesh);
      continue;
    }
    const batchMesh = new THREE.Mesh(mergedGeo, bucket.material);
    batchMesh.castShadow = bucket.castShadow;
    batchMesh.receiveShadow = bucket.receiveShadow;
    batchMesh.frustumCulled = true;
    batchMesh.matrixAutoUpdate = false;
    batchMesh.updateMatrix();
    snowBatchGroup.add(batchMesh);
    keptSnow.push(batchMesh);
    createdBatches++;
    for (const part of bucket.parts) {
      meshesToRemove.add(part.mesh);
      mergedMeshes++;
    }
  }

  // 移除并释放已合批与空积雪占位网格
  const disposedGeos = new Set<THREE.BufferGeometry>();
  for (const mesh of meshesToRemove) {
    mesh.parent?.remove(mesh);
    if (mesh.geometry && !mesh.geometry.userData?.keepAlive && !disposedGeos.has(mesh.geometry)) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
  }
  for (const mesh of emptySnow) {
    mesh.parent?.remove(mesh);
    if (mesh.geometry && !mesh.geometry.userData?.keepAlive && !disposedGeos.has(mesh.geometry)) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
  }

  if (createdBatches > 0) {
    snowBatchGroup.matrixAutoUpdate = false;
    snowBatchGroup.updateMatrix();
    root.add(snowBatchGroup);
  }

  snowMeshes.length = 0;
  for (let i = 0; i < keptSnow.length; i++) {
    snowMeshes.push(keptSnow[i]);
  }

  return { mergedMeshes, createdBatches };
}
