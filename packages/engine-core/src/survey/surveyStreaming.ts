import * as THREE from 'three';
import type { WorldCollider } from '../legacy/collider.js';
import { disposeObject3D } from '../threeDispose';
import type { SurveyLandmarkLoader } from './surveyLandmarks';
import { transformColliderBox, type ResolvedSurveyLandmark } from './surveyManifest';

// 只延后能独立替换程序建筑与碰撞体的地标。
const STREAMED_LANDMARKS = new Set([
  'jiaxuan', 'tiegongci', 'shuiyunju', 'quehuaju',
  'minghuju', 'zhenhulou', 'minghulou', 'pingyuanlou',
]);
const CONCURRENCY = 2;
const SWAP_CLEARANCE = 8;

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

  update(player: Position, getOtherPlayers: () => readonly Position[]): boolean {
    while (this.inFlight < CONCURRENCY && this.unrequested.length > 0) {
      let nearest = 0;
      let distance = Infinity;
      for (const [index, entry] of this.unrequested.entries()) {
        const d = (entry.x - player.x) ** 2 + (entry.z - player.z) ** 2;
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
