import * as THREE from 'three';
import type { WorldCollider } from '../legacy/collider.js';
import { disposeObject3D } from '../threeDispose';
import type { SurveyLandmarkLoader } from './surveyLandmarks';
import { transformColliderBox, type ResolvedSurveyLandmark } from './surveyManifest';

// 首屏核心必装顺序：先大明湖南门（出生点正前方 20m + 巡游第一幕），再按五幕导演巡游出场顺序与中轴地标依次拉取，
// 保证无论正常入园还是默认巡游模式，镜头所见核心地标 100% 首帧就绪、零闪换。
export const STARTUP_LANDMARK_PRIORITY = [
  'southgate',       // 第一幕 · 大明湖南门牌坊（出生点正前方）
  'lixia_pavilion',  // 第二幕 · 历下亭
  'huanbo_pavilion', // 第三幕视野 · 湖心亭/环波亭（魔方棋牌主馆）
  'xiayuan',         // 第三幕视野 · 遐园（南门西侧紧邻）
  'chaoran_tower',   // 第四幕 · 超然楼
  'tiegongci',       // 第五幕 · 铁公祠
  'beijige',         // 湖心北望中轴天际线
  'sijia_paifang',   // 南门东侧紧邻视野
] as const;

const STARTUP_PRIORITY_INDEX = new Map<string, number>(
  STARTUP_LANDMARK_PRIORITY.map((id, idx) => [id, idx]),
);
const DEFAULT_SPAWN_POS = { x: -217, z: 298 };

// 其余能独立替换程序建筑与碰撞体的非首屏/远端地标，启动后按距当前视野焦点由近到远后台流式替换。
const STREAMED_LANDMARKS = new Set([
  // 5 座非南门外围园门
  'northgate', 'eastgate', 'southwestgate', 'southeastgate', 'oldeastgate',
  // 12 座环湖/东扩独立地标
  'jiaxuan', 'nanfengci', 'oushenci', 'huibolou', 'mingchang', 'mingchang_stele',
  'kuixu', 'quehua_paifang', 'shuiyunju', 'laoshe', 'qiuliu', 'quehuaju',
  // 8 座环湖名楼/节点
  'minghuju', 'zhenhulou', 'minghulou', 'pingyuanlou',
  'ocean_world', 'yuhe', 'minghu_ding', 'tianxin_pavilion',
]);
const CONCURRENCY = 2;
const SWAP_CLEARANCE = 8;

export function sortStartupSurveyLandmarks(
  entries: readonly ResolvedSurveyLandmark[],
  focusPos: { x: number; z: number } = DEFAULT_SPAWN_POS,
): ResolvedSurveyLandmark[] {
  return entries.slice().sort((a, b) => {
    const pa = STARTUP_PRIORITY_INDEX.get(a.id);
    const pb = STARTUP_PRIORITY_INDEX.get(b.id);
    if (pa !== undefined || pb !== undefined) {
      if (pa === undefined) return 1;
      if (pb === undefined) return -1;
      return pa - pb;
    }
    const da = (a.x - focusPos.x) ** 2 + (a.z - focusPos.z) ** 2;
    const db = (b.x - focusPos.x) ** 2 + (b.z - focusPos.z) ** 2;
    return da - db;
  });
}

export function canStreamSurveyLandmark(entry: ResolvedSurveyLandmark): boolean {
  return STREAMED_LANDMARKS.has(entry.id) &&
    entry.replaceProcedural && (!entry.replaceId || entry.replaceId === entry.id) &&
    Boolean(entry.colliders?.length) && !entry.autoCollider;
}

interface Position {
  x: number;
  z: number;
}

interface Fallback {
  group: THREE.Object3D;
  scope: string;
  snow: THREE.Object3D[];
  sharedMaterials: readonly THREE.Material[];
}

interface ReadyLandmark {
  entry: ResolvedSurveyLandmark;
  model: THREE.Object3D;
  fallback: Fallback;
  bounds: THREE.Box3;
}

export class SurveyLandmarkStreaming {
  private readonly unrequested: ResolvedSurveyLandmark[];
  private readonly deferredIds: Set<string>;
  private readonly fallbacks = new Map<string, Fallback>();
  private readonly ready: ReadyLandmark[] = [];
  private inFlight = 0;
  private disposed = false;

  constructor(
    entries: ResolvedSurveyLandmark[],
    private readonly loader: SurveyLandmarkLoader,
    private readonly collider: WorldCollider,
    private readonly snowMeshes: THREE.Object3D[],
  ) {
    this.unrequested = entries.slice();
    this.deferredIds = new Set(entries.map((entry) => entry.id));
  }

  addFallback = (
    parent: THREE.Object3D,
    id: string,
    build: (snow: THREE.Object3D[]) => THREE.Object3D,
    sharedMaterials: readonly THREE.Material[],
  ) => {
    if (!this.deferredIds.has(id)) {
      parent.add(build(this.snowMeshes));
      return;
    }
    const snow: THREE.Object3D[] = [];
    const scope = `survey_fallback:${id}`;
    const group = this.collider.withScope(scope, () => build(snow));
    // 合批后的几何体无法随单栋建筑移除，积雪层也必须保留在同一子树中。
    group.userData.noStaticBatch = true;
    parent.add(group);
    this.snowMeshes.push(...snow);
    this.fallbacks.set(id, { group, scope, snow, sharedMaterials });
  };

  private async prepare(entry: ResolvedSurveyLandmark): Promise<void> {
    const fallback = this.fallbacks.get(entry.id);
    if (!fallback) {
      console.warn(`[SurveyLandmarkStreaming] 未找到地标 "${entry.id}" 的程序化回退建筑，跳过流式替换`);
      return;
    }
    const model = await this.loader.fetchLandmark(entry);
    if (!model) return;
    if (this.disposed) {
      disposeObject3D(model, { disposeTextures: true });
      return;
    }
    try {
      fallback.group.updateWorldMatrix(true, true);
      const bounds = new THREE.Box3().setFromObject(fallback.group);
      for (const box of entry.colliders ?? []) {
        const aabb = transformColliderBox(box, entry);
        bounds.expandByPoint(new THREE.Vector3(aabb.minX, aabb.minY, aabb.minZ));
        bounds.expandByPoint(new THREE.Vector3(aabb.maxX, aabb.maxY, aabb.maxZ));
      }
      bounds.expandByScalar(SWAP_CLEARANCE);
      this.ready.push({ entry, model, fallback, bounds });
    } catch (err) {
      disposeObject3D(model, { disposeTextures: true });
      throw err;
    }
  }

  update(
    player: Position,
    getOtherPlayers: () => readonly Position[],
    priorityFocus: Position = player,
  ): boolean {
    while (this.inFlight < CONCURRENCY && this.unrequested.length > 0) {
      let nearest = 0;
      let distance = Infinity;
      for (const [index, entry] of this.unrequested.entries()) {
        const d = (entry.x - priorityFocus.x) ** 2 + (entry.z - priorityFocus.z) ** 2;
        if (d < distance) {
          nearest = index;
          distance = d;
        }
      }
      const [entry] = this.unrequested.splice(nearest, 1);
      this.inFlight++;
      void this.prepare(entry)
        .catch((err) => console.warn(`[SurveyLandmarkStreaming] 地标 "${entry.id}" 准备失败:`, err))
        .finally(() => { this.inFlight--; });
    }

    if (this.ready.length === 0) return false;
    const occupants = [player, ...getOtherPlayers()];
    const index = this.ready.findIndex(({ bounds }) => occupants.every(({ x, z }) =>
      x < bounds.min.x || x > bounds.max.x || z < bounds.min.z || z > bounds.max.z,
    ));
    if (index === -1) return false;

    const [{ entry, model, fallback }] = this.ready.splice(index, 1);
    if (!this.loader.mountLandmark(entry, model)) return false;

    this.collider.clearScope(fallback.scope);
    for (const snow of fallback.snow) {
      const snowIndex = this.snowMeshes.indexOf(snow);
      if (snowIndex !== -1) this.snowMeshes.splice(snowIndex, 1);
    }
    fallback.group.removeFromParent();
    disposeObject3D(fallback.group, { disposeTextures: true, sharedMaterials: fallback.sharedMaterials });
    this.fallbacks.delete(entry.id);
    return true;
  }

  dispose() {
    this.disposed = true;
    this.unrequested.length = 0;
    for (const { model } of this.ready) disposeObject3D(model, { disposeTextures: true });
    this.ready.length = 0;
    this.fallbacks.clear();
  }
}
