import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { WorldCollider } from '../legacy/collider.js';
import { disposeObject3D } from '../threeDispose';
import {
  parseLandmarkManifest,
  transformColliderBox,
  type ResolvedSurveyLandmark,
} from './surveyManifest';
import { buildSurveyLandmarkSnowCap } from './surveySnowCap';

const DEFAULT_LOAD_CONCURRENCY = 6;

// 同时限制下载和不可中断的解码。超时后返回的场景由调用方释放。
async function withDeadline<T>(
  parent: AbortSignal, ms: number, run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  parent.throwIfAborted();
  const controller = new AbortController();
  const cancel = () => controller.abort(parent.reason);
  parent.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => controller.abort(new DOMException('地标加载超时', 'TimeoutError')), ms);
  const { signal } = controller;
  try {
    const aborted = new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    return await Promise.race([aborted, run(signal)]);
  } finally {
    clearTimeout(timer);
    parent.removeEventListener('abort', cancel);
  }
}
const LIXIA_DAY_WINDOW_COLOR = new THREE.Color(0x304242);
const CHAORAN_DAY_EAVE_COLOR = new THREE.Color(0x9a8974);
// 遐园 / 超然楼实测模型：注入昼夜自适应柔和漫反射环境补光（解决背光立面与超然楼全楼室内展厅暗成剪影的问题）
function refineAmbientFill(
  obj: THREE.Object3D,
  fillUniform: { value: number },
  cacheKey: string,
  minRoughness = 0.84,
): Array<[number, number, number, number, number, number]> {
  const seenMats = new Set<THREE.Material>();
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.name.startsWith('snow-cap') || mesh.name.includes('glow')) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || seenMats.has(mat)) continue;
      seenMats.add(mat);
      if (mat instanceof THREE.MeshStandardMaterial) {
        // 避免触碰自发光暖灯材质（仅对建筑漫反射/牌匾材质加柔和天光间接补光）
        const isPureGlow = !mat.map && mat.emissiveIntensity > 0.05 && mat.emissive.r > 0.5;
        if (isPureGlow) continue;
        mat.roughness = Math.max(mat.roughness, minRoughness);
        mat.metalness = Math.min(mat.metalness, 0.04);
        const prevCompile = mat.onBeforeCompile;
        mat.customProgramCacheKey = () => cacheKey;
        mat.onBeforeCompile = (shader, renderer) => {
          prevCompile?.call(mat, shader, renderer);
          shader.uniforms.uLandmarkFill = fillUniform;
          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              '#include <common>\nuniform float uLandmarkFill;',
            )
            .replace(
              '#include <emissivemap_fragment>',
              '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uLandmarkFill;',
            );
        };
        mat.needsUpdate = true;
      }
    }
  });
  return [];
}

type EmissiveControlKind = 'chaoran' | 'chaoran_interior' | 'lixia_window' | 'yuhe' | 'generic';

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
  /** 整批下载和解码的等待上限，避免弱网下每批依次超时。 */
  budgetMs?: number;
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
  private pendingAutoSnowRoots: Array<{ id: string; root: THREE.Object3D }> = [];
  private xiayuanFillUniform = { value: 0.24 };
  private chaoranFillUniform = { value: 0.28 };
  private isWinter = false;
  private lastNightFactor = 0;
  private lastChaoranGlowVal = 0;
  private lastIsInsideChaoran = false;
  private disposed = false;
  private readonly requests = new AbortController();
  private readonly mountedIds = new Set<string>();
  private readonly mountedCullEntries: Array<{
    root: THREE.Object3D;
    cx: number;
    cz: number;
    radius: number;
    castMeshes: THREE.Mesh[];
  }> = [];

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

  async readManifest(): Promise<ReturnType<typeof parseLandmarkManifest>> {
    if (this.disposed) {
      return { landmarks: [], warnings: [] };
    }

    const manifestUrl = joinAssetUrl(this.assetBaseUrl, this.manifestFile);
    let rawJson: unknown;
    try {
      rawJson = await withDeadline(this.requests.signal, 4000, async (signal) => {
        const res = await fetch(manifestUrl, { cache: 'no-cache', signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      });
    } catch (err) {
      if (!this.disposed) {
        console.info(`[SurveyLandmarkLoader] 跳过实测地标加载 (${err instanceof Error ? err.message : String(err)})`);
      }
      return { landmarks: [], warnings: [] };
    }

    if (this.disposed) {
      return { landmarks: [], warnings: [] };
    }

    const { landmarks, warnings } = parseLandmarkManifest(rawJson);
    for (const w of warnings) {
      console.warn(`[SurveyLandmarkLoader] ${w}`);
    }

    return { landmarks, warnings };
  }

  async loadAll(options: SurveyLandmarkLoadOptions = {}): Promise<SurveyLandmarkLoadResult> {
    const { landmarks, warnings } = await this.readManifest();
    const result = await this.loadEntries(landmarks, options);
    return { ...result, warnings };
  }

  async loadEntries(
    landmarks: readonly ResolvedSurveyLandmark[],
    options: SurveyLandmarkLoadOptions = {},
  ): Promise<SurveyLandmarkLoadResult> {
    const loaded: string[] = [];
    const failed: string[] = [];
    const replacedSet = new Set<string>();
    const rawConcurrency = options.concurrency ?? DEFAULT_LOAD_CONCURRENCY;
    const concurrency = Math.max(
      1,
      Math.min(16, Math.floor(Number.isFinite(rawConcurrency) ? rawConcurrency : DEFAULT_LOAD_CONCURRENCY)),
    );
    const workerCount = Math.min(concurrency, landmarks.length);
    const results: Array<THREE.Object3D | null | undefined> =
      new Array(landmarks.length);
    let nextIndex = 0;
    let completed = 0;
    let loadedCount = 0;
    let failedCount = 0;

    const deadline = performance.now() + (options.budgetMs ?? Infinity);
    const runWorker = async () => {
      while (!this.disposed) {
        const idx = nextIndex++;
        if (idx >= landmarks.length) break;
        const entry = landmarks[idx];
        const remaining = deadline - performance.now();
        const obj = remaining > 0 ? await this.fetchLandmark(entry, Math.min(8000, remaining)) : null;
        if (this.disposed) {
          if (obj) disposeObject3D(obj, { disposeTextures: true });
          break;
        }
        results[idx] = obj;
        if (obj) loadedCount++;
        else failedCount++;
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
      for (const obj of results) {
        if (obj) disposeObject3D(obj, { disposeTextures: true });
      }
      return { loaded, failed, warnings: [], replacedIds: [] };
    }

    for (const [index, entry] of landmarks.entries()) {
      const obj = results[index];
      if (!obj || !this.mountLandmark(entry, obj)) {
        failed.push(entry.id);
        continue;
      }
      loaded.push(entry.id);
      if (entry.replaceProcedural) {
        replacedSet.add(entry.id);
        if (entry.replaceId) replacedSet.add(entry.replaceId);
      }
    }
    return { loaded, failed, warnings: [], replacedIds: Array.from(replacedSet) };
  }

  async fetchLandmark(entry: ResolvedSurveyLandmark, timeoutMs = 15000): Promise<THREE.Object3D | null> {
    if (this.disposed) return null;
    const modelUrl = joinAssetUrl(this.assetBaseUrl, entry.model);
    try {
      return await withDeadline(this.requests.signal, timeoutMs, async (signal) => {
        const { scene } = await this.loadModel(entry, modelUrl, signal);
        if (!signal.aborted && !this.disposed) return scene;
        disposeObject3D(scene, { disposeTextures: true });
        return null;
      });
    } catch (err) {
      if (!this.disposed) {
        console.warn(`[SurveyLandmarkLoader] 地标 "${entry.id}" (${modelUrl}) 加载失败:`, err);
      }
    }
    return null;
  }

  mountLandmark(entry: ResolvedSurveyLandmark, obj: THREE.Object3D): boolean {
    if (this.disposed || this.mountedIds.has(entry.id)) {
      disposeObject3D(obj, { disposeTextures: true });
      return false;
    }

    const snowCaps: THREE.Object3D[] = [];
    const castMeshes: THREE.Mesh[] = [];
    obj.name = `survey_${entry.id}`;
    obj.position.set(entry.x, entry.y, entry.z);
    obj.rotation.y = entry.rotationY;
    obj.scale.setScalar(entry.scale);
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = entry.castShadow;
        mesh.receiveShadow = entry.receiveShadow;
        if (entry.castShadow) castMeshes.push(mesh);
        if (mesh.name.startsWith('snow-cap') || child.parent?.name.startsWith('snow-cap')) {
          mesh.visible = this.isWinter;
          snowCaps.push(mesh);
        }
      }
    });
    obj.updateMatrixWorld(true);
    const extraColliders =
      entry.id === 'xiayuan'
        ? refineAmbientFill(obj, this.xiayuanFillUniform, 'xiayuan_ambient_fill_v1', 0.84)
        : entry.id === 'chaoran_tower'
          ? refineAmbientFill(obj, this.chaoranFillUniform, 'chaoran_ambient_fill_v1', 0.78)
          : [];

    const scope = `survey_landmark:${entry.id}`;
    try {
      this.collider.withScope(scope, () => {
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
      });
    } catch (err) {
      this.collider.clearScope(scope);
      disposeObject3D(obj, { disposeTextures: true });
      console.warn(`[SurveyLandmarkLoader] 地标 "${entry.id}" 碰撞体注册失败:`, err);
      return false;
    }
    this.mountedIds.add(entry.id);
    this.snowCapMeshes.push(...snowCaps);
    this.registerEmissiveMaterials(entry, obj);
    this.updateLighting(this.lastNightFactor, this.lastChaoranGlowVal, this.lastIsInsideChaoran);
    this.group.add(obj);
    obj.updateMatrixWorld(true);
    if (snowCaps.length === 0) {
      if (this.isWinter) {
        this.attachAutoSnowCap(entry.id, obj);
      } else {
        this.pendingAutoSnowRoots.push({ id: entry.id, root: obj });
      }
    }
    // 冻结全部静态实景 GLB 节点的矩阵更新，并缓存包围球用于与静态合批一致的远距剔除/阴影开关
    const worldBox = new THREE.Box3().setFromObject(obj);
    const sphere = new THREE.Sphere();
    if (!worldBox.isEmpty()) {
      worldBox.getBoundingSphere(sphere);
    } else {
      sphere.center.set(entry.x, entry.y, entry.z);
      sphere.radius = 24;
    }
    this.mountedCullEntries.push({
      root: obj,
      cx: sphere.center.x,
      cz: sphere.center.z,
      radius: sphere.radius,
      castMeshes,
    });
    obj.traverse((child) => {
      child.updateMatrix();
      child.matrixAutoUpdate = false;
    });
    return true;
  }

  private attachAutoSnowCap(id: string, root: THREE.Object3D): void {
    const autoSnow = buildSurveyLandmarkSnowCap(root);
    if (!autoSnow) return;
    autoSnow.name = `snow-cap-auto-${id}`;
    autoSnow.visible = this.isWinter;
    root.add(autoSnow);
    autoSnow.updateMatrix();
    autoSnow.updateMatrixWorld(true);
    autoSnow.matrixAutoUpdate = false;
    this.snowCapMeshes.push(autoSnow);
  }

  private async loadModel(entry: ResolvedSurveyLandmark, modelUrl: string, signal: AbortSignal) {
    if (entry.gzipModel && typeof DecompressionStream !== 'undefined') {
      try {
        const res = await fetch(joinAssetUrl(this.assetBaseUrl, entry.gzipModel), { signal });
        if (res.ok) {
          const raw = await res.arrayBuffer();
          signal.throwIfAborted();
          const head = new Uint8Array(raw, 0, Math.min(4, raw.byteLength));
          // 按魔数识别 gzip (1f 8b) 与已由浏览器解压的 GLB (glTF)，兼容 Vite 预览与 CDN 二次压缩。
          const isGzip = head.length >= 2 && head[0] === 0x1f && head[1] === 0x8b;
          const isGlb =
            head.length >= 4 && head[0] === 0x67 && head[1] === 0x6c && head[2] === 0x54 && head[3] === 0x46;
          if (isGzip || isGlb) {
            const buffer = isGzip
              ? await new Response(
                  new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'), { signal }),
                ).arrayBuffer()
              : raw;
            signal.throwIfAborted();
            const basePath = modelUrl.slice(0, modelUrl.lastIndexOf('/') + 1);
            return await this.loader.parseAsync(buffer, basePath);
          }
        }
      } catch {
        signal.throwIfAborted();
      }
    }
    const res = await fetch(modelUrl, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buffer = await res.arrayBuffer();
    signal.throwIfAborted();
    return this.loader.parseAsync(buffer, modelUrl.slice(0, modelUrl.lastIndexOf('/') + 1));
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
          const isChaoranInterior =
            kind === 'chaoran' &&
            (mesh.name === 'chaoran_interior_glow' ||
              mat.name === 'chaoran_interior_glow' ||
              mat.emissiveIntensity >= 0.55);
          const resolvedKind: EmissiveControlKind = isChaoranInterior ? 'chaoran_interior' : kind;
          this.emissiveControls.push({
            kind: resolvedKind,
            mat,
            baseColor: mat.color.clone(),
            dayColor:
              resolvedKind === 'lixia_window'
                ? LIXIA_DAY_WINDOW_COLOR.clone()
                : resolvedKind === 'chaoran'
                  ? CHAORAN_DAY_EAVE_COLOR.clone()
                  : undefined,
          });
        }
      }
    });
  }

  /**
   * 按昼夜与超然楼亮灯进度同步实测 glTF 地标中无贴图暖光材质的自发光强度。
   */
  updateLighting(nightFactor: number, chaoranGlowVal = 0, isInsideChaoran = false): void {
    this.lastNightFactor = nightFactor;
    this.lastChaoranGlowVal = chaoranGlowVal;
    this.lastIsInsideChaoran = isInsideChaoran;
    // 遐园与超然楼昼夜漫反射补光：
    // - 白天柔和抬亮背光古铜立面与六层室内展馆
    // - 夜晚楼外大幅收敛（仅留极微弱环境轮廓），凸显超然楼金色飞檐与华灯明暗对比；步入楼内时自动提亮保证展陈清晰
    const nf = Math.max(0, Math.min(1, nightFactor));
    this.xiayuanFillUniform.value = 0.26 * (1 - nf) + 0.03 * nf;
    const chaoranWeight = Math.max(0, chaoranGlowVal);
    const chaoranNightFill = isInsideChaoran ? 0.18 + 0.06 * chaoranWeight : 0.028 + 0.022 * chaoranWeight;
    this.chaoranFillUniform.value = 0.28 * (1 - nf) + chaoranNightFill * nf;
    if (this.disposed || this.emissiveControls.length === 0) return;

    const windowWeight = nightFactor > 0.05 ? Math.pow(nightFactor, 1.35) : 0;

    for (const ctrl of this.emissiveControls) {
      if (ctrl.kind === 'chaoran') {
        ctrl.mat.emissiveIntensity = 0.03 + chaoranWeight * 1.18;
        if (ctrl.dayColor) {
          ctrl.mat.color.copy(ctrl.dayColor).lerp(ctrl.baseColor, Math.min(1, chaoranWeight * 1.15));
        }
      } else if (ctrl.kind === 'chaoran_interior') {
        ctrl.mat.emissiveIntensity = 0.72 + Math.max(nf, chaoranWeight) * 0.28;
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
   * 按季节同步控制实测 GLB 地标内嵌及自动生成的冬雪帽网格（snow-cap*）的显隐。
   */
  setWinter(isWinter: boolean): void {
    this.isWinter = isWinter;
    if (this.disposed) return;
    if (isWinter && this.pendingAutoSnowRoots.length > 0) {
      const pending = this.pendingAutoSnowRoots.splice(0);
      for (const item of pending) {
        this.attachAutoSnowCap(item.id, item.root);
      }
    }
    for (const sm of this.snowCapMeshes) {
      sm.visible = isWinter;
    }
  }

  /**
   * 按与静态合批一致的雾距与太阳阴影半径剔除远距实景 GLB 并关闭超距投影，削减远岸三角形与阴影开销。
   */
  updateCulling(focusPos: { x: number; z: number }, maxDist: number, shadowDist: number): void {
    for (let i = 0; i < this.mountedCullEntries.length; i++) {
      const item = this.mountedCullEntries[i];
      const dist = Math.hypot(item.cx - focusPos.x, item.cz - focusPos.z) - item.radius;
      const vis = dist <= maxDist;
      item.root.visible = vis;
      const wantShadow = vis && dist <= shadowDist;
      const meshes = item.castMeshes;
      for (let m = 0; m < meshes.length; m++) {
        meshes[m].castShadow = wantShadow;
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.requests.abort();
    this.emissiveControls = [];
    this.snowCapMeshes = [];
    this.pendingAutoSnowRoots = [];
    this.mountedCullEntries.length = 0;
    this.textureLoader?.dispose();
    for (const id of this.mountedIds) this.collider.clearScope(`survey_landmark:${id}`);
    this.mountedIds.clear();
    disposeObject3D(this.group, { disposeTextures: true });
    this.scene.remove(this.group);
  }
}
