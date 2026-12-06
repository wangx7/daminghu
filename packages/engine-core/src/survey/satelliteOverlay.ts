import * as THREE from 'three';
import { geoBoundsToLocalRect } from '@daminghu/shared';
import { WORLD } from '../legacy/map_data.js';
import { parseSatelliteConfig, type SatelliteConfig } from './surveyManifest';

export type SatelliteOverlayMode = 'off' | 'xray' | 'ground';

function normalizeBaseUrl(baseUrl: string): string {
  if (!baseUrl) return './';
  return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
}

function joinAssetUrl(baseUrl: string, path: string): string {
  if (/^(https?:)?\/\/|^data:|^blob:|^\//.test(path)) return path;
  return `${baseUrl}${path.replace(/^\.\//, '')}`;
}

/**
 * 卫星底图调试叠加层：用于在场景中 1:1 校验湖岸线、岛屿、桥与地标建筑的位置对齐。
 * 直接挂载到 scene 根节点（不进入静态合批组）。
 */
export class SatelliteOverlay {
  public lastError: string | null = null;

  private scene: THREE.Scene;
  private assetBaseUrl: string;
  private config: SatelliteConfig | null = null;
  private mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
  private texture: THREE.Texture | null = null;
  private mode: SatelliteOverlayMode = 'off';
  private customOpacity: number | null = null;
  private centerX = 0;
  private centerZ = 0;
  private loadingPromise: Promise<boolean> | null = null;
  private disposed = false;

  constructor(scene: THREE.Scene, assetBaseUrl = './assets/survey/') {
    this.scene = scene;
    this.assetBaseUrl = normalizeBaseUrl(assetBaseUrl);
  }

  getMode(): SatelliteOverlayMode {
    return this.mode;
  }

  async ensureLoaded(): Promise<boolean> {
    if (this.disposed) return false;
    if (this.mesh) return true;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = this.loadInternal().finally(() => {
      this.loadingPromise = null;
    });
    return this.loadingPromise;
  }

  private async loadInternal(): Promise<boolean> {
    this.lastError = null;
    const configUrl = joinAssetUrl(this.assetBaseUrl, 'satellite.json');
    let rawJson: unknown;
    try {
      const res = await fetch(configUrl, { cache: 'no-cache' });
      if (!res.ok) {
        this.lastError = `HTTP ${res.status} (${configUrl})`;
        return false;
      }
      rawJson = await res.json();
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      return false;
    }

    if (this.disposed) return false;

    const cfg = parseSatelliteConfig(rawJson);
    if (!cfg) {
      this.lastError = 'satellite.json 格式无效（需要 image 及 north > south, east > west）';
      return false;
    }

    const imageUrl = joinAssetUrl(this.assetBaseUrl, cfg.image);
    let tex: THREE.Texture;
    try {
      const loader = new THREE.TextureLoader();
      tex = await loader.loadAsync(imageUrl);
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      return false;
    }

    if (this.disposed) {
      tex.dispose();
      return false;
    }

    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;

    const rect = geoBoundsToLocalRect(cfg);
    const geo = new THREE.PlaneGeometry(rect.width, rect.depth);
    // 旋转 -90° 后，纹理顶部 (v=1) 朝向 -Z（正北），底部朝向 +Z（正南），法线朝 +Y
    geo.rotateX(-Math.PI / 2);

    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: this.customOpacity ?? cfg.opacity ?? 0.5,
      fog: false,
      toneMapped: false,
      depthWrite: false,
      depthTest: false,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'SatelliteOverlay';
    mesh.visible = false;
    mesh.matrixAutoUpdate = false;
    this.centerX = rect.centerX;
    this.centerZ = rect.centerZ;
    mesh.position.set(this.centerX, 60, this.centerZ);
    mesh.updateMatrix();

    this.scene.add(mesh);
    mesh.updateMatrixWorld(true);

    this.config = cfg;
    this.texture = tex;
    this.mesh = mesh;
    return true;
  }

  async cycleMode(): Promise<SatelliteOverlayMode | 'missing'> {
    const ok = await this.ensureLoaded();
    if (!ok || !this.mesh) {
      return 'missing';
    }

    const nextMode: SatelliteOverlayMode =
      this.mode === 'off' ? 'xray' : this.mode === 'xray' ? 'ground' : 'off';
    this.applyMode(nextMode);
    return nextMode;
  }

  private applyMode(nextMode: SatelliteOverlayMode): void {
    this.mode = nextMode;
    if (!this.mesh) return;
    const mat = this.mesh.material;

    if (nextMode === 'off') {
      this.mesh.visible = false;
      return;
    }

    this.mesh.visible = true;
    if (nextMode === 'xray') {
      mat.depthTest = false;
      this.mesh.renderOrder = 999;
      mat.opacity = this.customOpacity ?? this.config?.opacity ?? 0.5;
      this.mesh.position.set(this.centerX, 60, this.centerZ);
    } else {
      mat.depthTest = true;
      this.mesh.renderOrder = 10;
      mat.opacity = this.customOpacity ?? 0.85;
      this.mesh.position.set(this.centerX, WORLD.WATER_Y + 0.3, this.centerZ);
    }
    this.mesh.updateMatrix();
    this.mesh.updateMatrixWorld(true);
  }

  setOpacity(opacity: number): void {
    const clamped = Math.min(1, Math.max(0, opacity));
    this.customOpacity = clamped;
    if (this.mesh && this.mode !== 'off') {
      this.mesh.material.opacity = clamped;
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.mesh) {
      this.scene.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.mesh = null;
    }
    if (this.texture) {
      this.texture.dispose();
      this.texture = null;
    }
    this.config = null;
    this.mode = 'off';
  }
}
