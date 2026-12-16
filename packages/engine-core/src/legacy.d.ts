declare module './legacy/collider.js' {
  export interface RaycastHit {
    hit: true;
    x: number;
    y: number;
    z: number;
    dist: number;
  }

  export class WorldCollider {
    beginScope(scopeId: string): void;
    endScope(): void;
    withScope<T>(scopeId: string, run: () => T): T;
    clearScope(scopeId: string): void;
    addBoxVolume(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): void;
    addOrientedBoxVolume?(
      minX: number,
      minY: number,
      minZ: number,
      maxX: number,
      maxY: number,
      maxZ: number,
      ox?: number,
      oz?: number,
      rotY?: number,
    ): void;
    addPropColumn(ix: number, y0: number, y1: number, iz: number): void;
    removePropColumn(ix: number, iz: number): void;
    isSolid(wx: number, wy: number, wz: number, ignoreProps?: boolean): boolean;
    isSolidInStaticStructures(wx: number, wy: number, wz: number): boolean;
    collidesBox(cx: number, cy: number, cz: number, r: number, h: number): boolean;
    findGroundBelow(wx: number, wz: number, maxY?: number): number;
    raycastSolid(
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number,
      step?: number,
    ): RaycastHit | null;
    castCameraDistance(
      tx: number,
      ty: number,
      tz: number,
      dirX: number,
      dirY: number,
      dirZ: number,
      maxDist: number,
      minDist?: number,
    ): number;
  }

  export function refreshSignboardsOnFontsReady(): void;
  export function disposeSignboardCaches(): void;
  export function ensureSnowMeshesBuilt(snowMeshes: unknown[]): void;
}

declare module './legacy/world.js' {
  import type * as THREE from 'three';
  import type { WorldCollider } from './legacy/collider.js';

  export interface SeasonPalette {
    name: string;
    icon: string;
    showLotus: boolean;
    snow: boolean;
  }

  export const SEASON_PALETTES: Record<string, SeasonPalette>;

  export class ChunkWorld {
    viewRadius: number;
    palette: SeasonPalette;
    season: string;
    disposed: boolean;
    static generateTerrain(seasonKey: string, macroGrid?: unknown): unknown;
    constructor(
      scene: THREE.Scene,
      mat: THREE.Material,
      collider?: WorldCollider | null,
      initialSeason?: string,
      deferTerrain?: boolean,
    );
    _buildMacroTerrain(data?: unknown): void;
    setSeason(seasonKey: string, px: number, pz: number): void;
    update(px: number, pz: number, maxBuildPerFrame?: number, budgetMs?: number): void;
    primeAround(px: number, pz: number, radius?: number): void;
    updateHeroLotuses(elapsed: number, dt: number, player: unknown): void;
    setNightFactor(nightFactor: number, lampFactor?: number): void;
    dispose(): void;
  }
}

declare module './legacy/vegetation.js' {
  import type * as THREE from 'three';
  import type { WorldCollider } from './legacy/collider.js';

  export interface AncientTreeRecord {
    id: string;
    name: string;
    species: string;
    x: number;
    z: number;
    height: number;
    yaw: number;
  }

  export const ANCIENT_TREES: AncientTreeRecord[];

  export class VegetationSystem {
    constructor(scene: THREE.Scene, collider?: WorldCollider | null, initialSeason?: string);
    setSeason(seasonKey: string): void;
    setMobileMode?(isMobile: boolean): void;
    setQuality(level: 'low' | 'medium' | 'high' | 'ultra'): void;
    update(elapsed: number, camera?: THREE.Camera | null, focusPos?: THREE.Vector3 | null): void;
    getStats(): {
      totalTrees: number;
      visibleTrees?: number;
      ancientTrees: number;
      islandWillows: number;
      drawCalls: number;
    };
    dispose(): void;
  }
}

declare module './legacy/water.js' {
  import type * as THREE from 'three';

  export interface LakeWaterHandle {
    uniforms: Record<string, { value: any }>;
    setQuality?(level: 'low' | 'medium' | 'high'): void;
    setWaterPosts(posts: unknown): void;
    update(elapsed: number, player: unknown, cruises: unknown, rippleEvents: unknown): void;
  }

  export function createLakeWater(scene: THREE.Scene): LakeWaterHandle;
}

declare module './legacy/sky.js' {
  import type * as THREE from 'three';

  export function detectCurrentTimePeriod(date?: Date): string;

  export class SkyAndLighting {
    mode: string;
    nightFactor: number;
    lampFactor: number;
    chaoranLit: boolean;
    chaoranGlowVal: number;
    season: string;
    liveAstronomy: boolean;
    astronomy: any;
    constructor(
      scene: THREE.Scene,
      renderer: THREE.WebGLRenderer,
      camera: THREE.Camera,
      waterUniforms: Record<string, { value: any }>,
      chaoran: unknown,
      initialQuality?: 'low' | 'medium' | 'high' | 'ultra',
      initialMode?: string | null,
      isMobile?: boolean,
    );
    resize(w: number, h: number): void;
    getModeName(): string;
    getMoonPhaseLabel(): string;
    syncAstronomy(opts?: {
      season?: string;
      date?: Date;
      liveAstronomy?: boolean;
      manualMoonPhase?: string | null;
      moonScaleBoost?: number;
      moonWarmTint?: number;
    }): any;
    setMode(mode: string, opts?: { preserveLive?: boolean; season?: string; date?: Date }): void;
    setWeather(weather: string): void;
    triggerLightningFlash(strength?: number): void;
    cycleMode(): string;
    setChaoranLit(lit: boolean): void;
    setQuality(level: 'low' | 'medium' | 'high' | 'ultra'): void;
    registerDynamicLight(source: unknown): void;
    setFxBloomActive(active: boolean): void;
    setGovernorPerfThrottle?(suppressBloom: boolean, slowShadows: boolean): void;
    invalidateShadow(): void;
    isBloomActive(): boolean;
    update(dt: number, focusPos: THREE.Vector3): void;
    render(): void;
    dispose(): void;
  }
}

declare module './legacy/audio.js' {
  export class SoundEngine {
    enabled: boolean;
    unlock(sharedCtx?: AudioContext | null): void;
    toggleMute(): boolean;
    setWeather(weather: string): void;
    playThunder(intensity?: number): void;
    playChime(): void;
    playShutter(): void;
    playSplash(): void;
    update(player: unknown): void;
    dispose(): void;
  }
}

declare module './legacy/director.js' {
  import type * as THREE from 'three';

  export interface TourShot {
    title: string;
    subtitle: string;
    track?: 'cruise';
    from: [number, number, number];
    to: [number, number, number];
    lookFrom: [number, number, number];
    lookTo: [number, number, number];
    duration: number;
    timeMode: string;
    chaoranLit: boolean;
  }

  export const TOUR_SHOTS: readonly TourShot[];

  export interface DirectorOptions {
    camera: THREE.Camera;
    world: unknown;
    sky: unknown;
    getCruise?: () => { x: number; z: number; yaw: number } | null;
    onStateChange?: (active: boolean) => void;
    onCaptionChange?: (title: string, subtitle: string) => void;
  }

  export class DirectorMode {
    active: boolean;
    shotIdx: number;
    shotTime: number;
    constructor(options: DirectorOptions);
    toggleTour(): boolean;
    stopTour(): void;
    jumpToShot(shotIdx: number, shotTime?: number): void;
    getFocusPosition(): { x: number; z: number } | null;
    update(dt: number): boolean;
  }
}

declare module './legacy/postcard.js' {
  import type * as THREE from 'three';

  export interface CapturePostcardOptions {
    renderer: THREE.WebGLRenderer;
    renderScene: () => void;
    player: { pos: THREE.Vector3 };
    sky: { getModeName?: () => string };
    sound?: { playShutter?: () => void };
    createCanvas?: (w: number, h: number) => HTMLCanvasElement;
  }

  export function capturePostcard(options: CapturePostcardOptions): string;
}

declare module './legacy/map_data.js' {
  export interface TerrainSample {
    height: number;
    isWater: boolean;
    type: number;
  }

  export interface RawLandmark {
    id: string;
    name: string;
    tag?: string;
    poem?: string;
    x: number;
    z: number;
    spawnX?: number;
    spawnZ?: number;
    spawnYaw?: number;
    built?: boolean;
  }

  export interface RawBridge {
    name: string;
    style?: string;
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    width: number;
    arch: number;
  }

  export const LANDMARKS: RawLandmark[];
  export const WATER_POLYS: number[][][];
  export const ISLAND_POLYS: number[][][];
  export const ROAD_LINES: number[][][];
  export const BUILDING_POLYS: number[][][];
  export const BRIDGES: RawBridge[];
  export const XIAODONGHU_BOARDWALKS: Array<[number, number, number, number]>;
  export const WORLD: { MIN_X: number; MAX_X: number; MIN_Z: number; MAX_Z: number; WATER_Y: number; CHUNK_SIZE: number };
  export function sampleTerrain(x: number, z: number): TerrainSample;
  export function getWaterSignedDist(x: number, z: number): number;
}

declare module './legacy/*.js' {
  const mod: any;
  export default mod;
  export const LivingWorld: any;
  export const TuanPlayer: any;
  export const SeasonWeather: any;
  export const MinghuShow: any;
  export const MINGHU_SHOW_VIEW: { x: number; z: number; yaw: number };
}

declare module './legacy/*/*.js' {
  const mod: any;
  export default mod;
  export const DistrictManager: any;
  export const Vox: any;
  export const charMaterial: any;
}
