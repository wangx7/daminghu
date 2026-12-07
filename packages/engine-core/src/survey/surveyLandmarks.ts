import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { WorldCollider } from '../legacy/collider.js';
import { disposeObject3D } from '../threeDispose';
import { FineVox } from '../legacy/fine_vox.js';
import {
  parseLandmarkManifest,
  transformColliderBox,
  type ResolvedSurveyLandmark,
} from './surveyManifest';

const SURVEY_COLLIDER_SCOPE = 'survey_landmarks';
const DEFAULT_LOAD_CONCURRENCY = 6;
const LIXIA_DAY_WINDOW_COLOR = new THREE.Color(0x304242);
// 遐园实测模型：提亮烘焙过暗的瓦面/青砖、将讲堂前石桥与玉佩桥的纯白高光调回青石，并补足望柱与石凳
function refineXiayuan(obj: THREE.Object3D): Array<[number, number, number, number, number, number]> {
  const extraColliders: Array<[number, number, number, number, number, number]> = [];
  obj.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  const toObj = new THREE.Matrix4();
  const v = new THREE.Vector3();
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geo = mesh.geometry as THREE.BufferGeometry;
    const col = geo?.attributes?.color as THREE.BufferAttribute | undefined;
    const pos = geo?.attributes?.position as THREE.BufferAttribute | undefined;
    if (!col || !pos) return;
    // 雪帽与自发光窗纸不动
    if (mesh.name.startsWith('snow-cap') || mesh.name.includes('glow')) return;
    toObj.copy(inv).multiply(mesh.matrixWorld);
    let changed = 0;
    for (let i = 0; i < col.count; i++) {
      const r = col.getX(i), g = col.getY(i), b = col.getZ(i);
      // 只处理模型里烘死成近黑的屋面/墙体，换成灰瓦、青砖可读的明度
      if (Math.max(r, g, b) >= 0.16) continue;
      v.fromBufferAttribute(pos, i).applyMatrix4(toObj);
      const n = 0.28 + (((Math.floor(v.x * 2) + Math.floor(v.z * 2)) & 3) * 0.01);
      col.setXYZ(i, n, n + 0.01, n + 0.03);
      changed++;
    }
    if (changed > 0) col.needsUpdate = true;
  });

  // 讲堂前宽阶与玉佩桥：模型烘成纯白，远看像扶梯/塑料；改青石并补望柱、石凳
  const stone = new THREE.Color(0x8f897e);
  const boxes: Array<[number, number, number, number, number, number]> = [
    [-373.6, 2.2, 161, -365.4, 6.4, 172.6],  // 讲堂前中轴石桥（跨玉带河，两端踏步）
    [-396, 1.9, 164, -380, 6.6, 176],        // 玉佩桥
  ];
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geo = mesh.geometry as THREE.BufferGeometry;
    const col = geo?.attributes?.color as THREE.BufferAttribute | undefined;
    const pos = geo?.attributes?.position as THREE.BufferAttribute | undefined;
    if (!col || !pos || mesh.name.startsWith('snow-cap')) return;
    toObj.copy(inv).multiply(mesh.matrixWorld);
    for (let i = 0; i < col.count; i++) {
      if (Math.max(col.getX(i), col.getY(i), col.getZ(i)) < 0.45) continue;
      v.fromBufferAttribute(pos, i).applyMatrix4(toObj);
      const wx = v.x + obj.position.x;
      const wy = v.y + obj.position.y;
      const wz = v.z + obj.position.z;
      for (const b of boxes) {
        if (wx > b[0] && wx < b[3] && wy > b[1] && wy < b[4] && wz > b[2] && wz < b[5]) {
          col.setXYZ(i, stone.r, stone.g, stone.b);
          break;
        }
      }
    }
    col.needsUpdate = true;
  });

  // 望柱与抱鼓石（体素）
  const stoneMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  const v2 = new FineVox(0.25);
  const ox = obj.position.x, oy = obj.position.y, oz = obj.position.z;
  const post = (wx: number, wz: number, y0: number, h: number) => {
    const lx = wx - ox, lz = wz - oz;
    v2.mBox(lx - 0.16, y0 - oy, lz - 0.16, lx + 0.16, y0 - oy + h, lz + 0.16, 0x7f7a70);
    extraColliders.push([wx - 0.16, y0, wz - 0.16, wx + 0.16, y0 + h, wz + 0.16]);
  };
  post(-375.2, 158.6, 5.2, 1.0); post(-362.8, 158.6, 5.2, 1.0);
  post(-375.2, 172.2, 2.0, 1.0); post(-362.8, 172.2, 2.0, 1.0);
  for (const [wx, wz] of [[-375.2, 172.2], [-362.8, 172.2]]) {
    const lx = wx - ox, lz = wz - oz;
    v2.mBox(lx - 0.45, 2.0 - oy, lz - 0.3, lx + 0.45, 2.72 - oy, lz + 0.3, 0x827d73);
    extraColliders.push([wx - 0.45, 2.0, wz - 0.3, wx + 0.45, 2.72, wz + 0.3]);
  }
  // 读书堂遗址四周石凳
  const bench = (cx: number, cz: number, alongX: boolean) => {
    const lx = cx - ox, lz = cz - oz;
    const half = 0.85, dep = 0.28;
    const x0 = alongX ? lx - half : lx - dep, x1 = alongX ? lx + half : lx + dep;
    const z0 = alongX ? lz - dep : lz - half, z1 = alongX ? lz + dep : lz + half;
    v2.mBox(x0, 2.0 - oy, z0, x1, 2.42 - oy, z1, 0xa39b8d);
    v2.mBox(x0 + 0.15, 2.0 - oy, z0 + 0.1, x0 + 0.35, 2.0 - oy + 0.42, z1 - 0.1, 0x8d887c);
    v2.mBox(x1 - 0.35, 2.0 - oy, z0 + 0.1, x1 - 0.15, 2.0 - oy + 0.42, z1 - 0.1, 0x8d887c);
    extraColliders.push([x0 + ox, 2.0, z0 + oz, x1 + ox, 2.42, z1 + oz]);
  };
  bench(-365, 175.2, true); bench(-365, 186.8, true);
  bench(-358.8, 181, false); bench(-371.2, 181, false);

  const bm = v2.mesh(stoneMat, 0.01, null, 'xiayuan-stone');
  if (bm) { bm.castShadow = true; bm.receiveShadow = true; obj.add(bm); }

  return extraColliders;
}

type EmissiveControlKind = 'chaoran' | 'lixia_window' | 'yuhe' | 'generic';

interface EmissiveControl {
  kind: EmissiveControlKind;
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  dayColor?: THREE.Color;
}

export interface SurveyLandmarkLoadProgress {
  completed: number;
  total: number;
  loaded: number;
  failed: number;
  currentId: string;
  currentName?: string;
}

export interface SurveyLandmarkLoadOptions {
  /** 最大并发加载数（默认 6，自动钳位到 [1, 16]） */
  concurrency?: number;
  /** 每完成一个地标（成功或失败）时回调 */
  onProgress?: (progress: SurveyLandmarkLoadProgress) => void;
}

export interface SurveyLandmarkLoadResult {
  loaded: string[];
  failed: string[];
  warnings: string[];
  replacedIds: string[];
}

function normalizeBaseUrl(baseUrl: string): string {
  if (!baseUrl) return './';
  return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
}

function joinAssetUrl(baseUrl: string, path: string): string {
  if (/^(https?:)?\/\/|^data:|^blob:|^\//.test(path)) return path;
  return `${baseUrl}${path.replace(/^\.\//, '')}`;
}

/**
 * 实测 glTF/glb 地标加载器（支持 Meshopt 压缩）。
 * 负责加载 landmarks.json 中启用的实测模型并向 WorldCollider 注册精确碰撞盒。
 */
export class SurveyLandmarkLoader {
  public readonly group: THREE.Group;

  private scene: THREE.Scene;
  private collider: WorldCollider;
  private assetBaseUrl: string;
  private loader: GLTFLoader;
  private textureLoader?: KTX2Loader;
  private manifestFile: string;
  private emissiveControls: EmissiveControl[] = [];
  private snowCapMeshes: THREE.Object3D[] = [];
  private isWinter = false;
  private lastNightFactor = 0;
  private lastChaoranGlowVal = 0;
  private disposed = false;

  constructor(
    scene: THREE.Scene,
    collider: WorldCollider,
    assetBaseUrl = './assets/survey/',
    textureOptions?: { renderer: THREE.WebGLRenderer; jsUrl: string; wasmUrl: string },
    manifestFile = 'landmarks.json',
  ) {
    this.scene = scene;
    this.collider = collider;
    this.assetBaseUrl = normalizeBaseUrl(assetBaseUrl);
    this.manifestFile = manifestFile || 'landmarks.json';

    this.group = new THREE.Group();
    this.group.name = 'SurveyLandmarks';
    this.scene.add(this.group);

    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    if (textureOptions) {
      const manager = new THREE.LoadingManager();
      manager.setURLModifier((url) => {
        if (url === 'basis_transcoder.js') return textureOptions.jsUrl;
        if (url === 'basis_transcoder.wasm') return textureOptions.wasmUrl;
        return url;
      });
      this.textureLoader = new KTX2Loader(manager).detectSupport(textureOptions.renderer);
      this.loader.setKTX2Loader(this.textureLoader);
    }
  }

  async loadAll(options: SurveyLandmarkLoadOptions = {}): Promise<SurveyLandmarkLoadResult> {
    if (this.disposed) {
      return { loaded: [], failed: [], warnings: [], replacedIds: [] };
    }

    const manifestUrl = joinAssetUrl(this.assetBaseUrl, this.manifestFile);
    let rawJson: unknown;
    try {
      const res = await fetch(manifestUrl, { cache: 'no-cache' });
      if (!res.ok) {
        if (res.status === 404) {
          console.info(`[SurveyLandmarkLoader] 未检测到 ${manifestUrl}，跳过实测地标加载`);
        } else {
          console.warn(`[SurveyLandmarkLoader] 读取 ${manifestUrl} 失败: HTTP ${res.status}`);
        }
        return { loaded: [], failed: [], warnings: [], replacedIds: [] };
      }
      rawJson = await res.json();
    } catch (err) {
      console.info(`[SurveyLandmarkLoader] 跳过实测地标加载 (${err instanceof Error ? err.message : String(err)})`);
      return { loaded: [], failed: [], warnings: [], replacedIds: [] };
    }

    if (this.disposed) {
      return { loaded: [], failed: [], warnings: [], replacedIds: [] };
    }

    const { landmarks, warnings } = parseLandmarkManifest(rawJson);
    for (const w of warnings) {
      console.warn(`[SurveyLandmarkLoader] ${w}`);
    }

    const loaded: string[] = [];
    const failed: string[] = [];
    const replacedSet = new Set<string>();
    const mountedEntries: Array<{
      entry: ResolvedSurveyLandmark;
      obj: THREE.Object3D;
      extraColliders: Array<[number, number, number, number, number, number]>;
    }> = [];

    if (landmarks.length === 0) {
      return { loaded, failed, warnings, replacedIds: [] };
    }

    const rawConcurrency = options.concurrency ?? DEFAULT_LOAD_CONCURRENCY;
    const concurrency = Math.max(
      1,
      Math.min(16, Math.floor(Number.isFinite(rawConcurrency) ? rawConcurrency : DEFAULT_LOAD_CONCURRENCY)),
    );
    const workerCount = Math.min(concurrency, landmarks.length);
    const results: Array<{ entry: ResolvedSurveyLandmark; obj?: THREE.Object3D; error?: unknown } | undefined> =
      new Array(landmarks.length);
    let nextIndex = 0;
    let completed = 0;
    let loadedCount = 0;
    let failedCount = 0;

    const runWorker = async () => {
      while (!this.disposed) {
        const idx = nextIndex++;
        if (idx >= landmarks.length) break;
        const entry = landmarks[idx];
        const modelUrl = joinAssetUrl(this.assetBaseUrl, entry.model);
        try {
          const gltf = await this.loader.loadAsync(modelUrl);
          if (this.disposed) {
            disposeObject3D(gltf.scene, { disposeTextures: true });
            break;
          }
          results[idx] = { entry, obj: gltf.scene };
          loadedCount++;
        } catch (err) {
          if (this.disposed) break;
          results[idx] = { entry, error: err };
          failedCount++;
          console.warn(`[SurveyLandmarkLoader] 地标 "${entry.id}" (${modelUrl}) 加载失败:`, err);
        }
        completed++;
        if (!this.disposed) {
          options.onProgress?.({
            completed,
            total: landmarks.length,
            loaded: loadedCount,
            failed: failedCount,
            currentId: entry.id,
            currentName: entry.name,
          });
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

    if (this.disposed) {
      for (const item of results) {
        if (item?.obj) {
          disposeObject3D(item.obj, { disposeTextures: true });
        }
      }
      return { loaded: [], failed: [], warnings, replacedIds: [] };
    }

    for (const item of results) {
      if (!item) continue;
      const { entry, obj } = item;
      if (!obj) {
        failed.push(entry.id);
        continue;
      }
      obj.name = `survey_${entry.id}`;
      obj.position.set(entry.x, entry.y, entry.z);
      obj.rotation.y = entry.rotationY;
      obj.scale.setScalar(entry.scale);
      obj.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = entry.castShadow;
          mesh.receiveShadow = entry.receiveShadow;
          if (mesh.name.startsWith('snow-cap') || child.parent?.name.startsWith('snow-cap')) {
            mesh.visible = this.isWinter;
            this.snowCapMeshes.push(mesh);
          }
        }
      });
      obj.updateMatrixWorld(true);
      const extraColliders = entry.id === 'xiayuan' ? refineXiayuan(obj) : [];
      this.registerEmissiveMaterials(entry, obj);
      this.group.add(obj);
      obj.updateMatrixWorld(true);
      mountedEntries.push({ entry, obj, extraColliders });
      loaded.push(entry.id);
      if (entry.replaceProcedural !== false) {
        replacedSet.add(entry.id);
        if (entry.replaceId) {
          replacedSet.add(entry.replaceId);
        }
      }
    }

    if (!this.disposed && mountedEntries.length > 0) {
      this.updateLighting(this.lastNightFactor, this.lastChaoranGlowVal);
      this.collider.clearScope?.(SURVEY_COLLIDER_SCOPE);
      this.collider.beginScope?.(SURVEY_COLLIDER_SCOPE);
      try {
        for (const { entry, obj, extraColliders } of mountedEntries) {
          if (entry.colliders) {
            for (const box of entry.colliders) {
              if (entry.rotationY !== 0 && typeof this.collider.addOrientedBoxVolume === 'function') {
                const s = entry.scale;
                this.collider.addOrientedBoxVolume(
                  box.min[0] * s,
                  box.min[1] * s + entry.y,
                  box.min[2] * s,
                  box.max[0] * s,
                  box.max[1] * s + entry.y,
                  box.max[2] * s,
                  entry.x,
                  entry.z,
                  entry.rotationY,
                );
              } else {
                const aabb = transformColliderBox(box, entry);
                this.collider.addBoxVolume(aabb.minX, aabb.minY, aabb.minZ, aabb.maxX, aabb.maxY, aabb.maxZ);
              }
            }
          }
          for (const [x0, y0, z0, x1, y1, z1] of extraColliders) {
            this.collider.addBoxVolume(x0, y0, z0, x1, y1, z1);
          }
          if (entry.autoCollider) {
            const bounds = new THREE.Box3().setFromObject(obj);
            if (!bounds.isEmpty()) {
              this.collider.addBoxVolume(
                bounds.min.x,
                bounds.min.y,
                bounds.min.z,
                bounds.max.x,
                bounds.max.y,
                bounds.max.z,
              );
            }
          }
        }
      } finally {
        this.collider.endScope?.();
      }
    }

    return { loaded, failed, warnings, replacedIds: Array.from(replacedSet) };
  }

  registerEmissiveMaterials(
    entry: Pick<ResolvedSurveyLandmark, 'id' | 'replaceId'>,
    obj: THREE.Object3D,
  ): void {
    const kind: EmissiveControlKind =
      entry.id === 'chaoran_tower' || entry.replaceId === 'chaoran_tower'
        ? 'chaoran'
        : entry.id === 'lixia_pavilion' || entry.replaceId === 'lixia_pavilion'
          ? 'lixia_window'
          : entry.id === 'yuhe' || entry.replaceId === 'yuhe'
            ? 'yuhe'
            : 'generic';
    const seen = new Set<THREE.Material>();
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (seen.has(mat)) continue;
        seen.add(mat);
        if (
          mat instanceof THREE.MeshStandardMaterial &&
          !mat.map &&
          mat.emissiveIntensity > 0 &&
          mat.emissive.r > 0.5
        ) {
          this.emissiveControls.push({
            kind,
            mat,
            baseColor: mat.color.clone(),
            dayColor: kind === 'lixia_window' ? LIXIA_DAY_WINDOW_COLOR.clone() : undefined,
          });
        }
      }
    });
  }

  /**
   * 按昼夜与超然楼亮灯进度同步实测 glTF 地标中无贴图暖光材质的自发光强度。
   */
  updateLighting(nightFactor: number, chaoranGlowVal = 0): void {
    this.lastNightFactor = nightFactor;
    this.lastChaoranGlowVal = chaoranGlowVal;
    if (this.disposed || this.emissiveControls.length === 0) return;

    const windowWeight = nightFactor > 0.05 ? Math.pow(nightFactor, 1.35) : 0;
    const chaoranWeight = Math.max(0, chaoranGlowVal);

    for (const ctrl of this.emissiveControls) {
      if (ctrl.kind === 'chaoran') {
        ctrl.mat.emissiveIntensity = 0.03 + chaoranWeight * 0.85;
      } else if (ctrl.kind === 'lixia_window') {
        ctrl.mat.emissiveIntensity = windowWeight * 1.1;
        if (ctrl.dayColor) {
          ctrl.mat.color.copy(ctrl.dayColor).lerp(ctrl.baseColor, windowWeight);
        }
      } else if (ctrl.kind === 'yuhe') {
        ctrl.mat.emissiveIntensity = 0.14 + Math.max(0, nightFactor) * 0.88;
      } else {
        ctrl.mat.emissiveIntensity = windowWeight * 1.1;
      }
    }
  }

  /**
   * 按季节同步控制实测 GLB 地标内嵌冬雪帽网格（snow-cap*）的显隐。
   */
  setWinter(isWinter: boolean): void {
    this.isWinter = isWinter;
    if (this.disposed) return;
    for (const sm of this.snowCapMeshes) {
      sm.visible = isWinter;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.emissiveControls = [];
    this.snowCapMeshes = [];
    this.textureLoader?.dispose();
    this.collider.clearScope?.(SURVEY_COLLIDER_SCOPE);
    disposeObject3D(this.group, { disposeTextures: true });
    this.scene.remove(this.group);
  }
}
