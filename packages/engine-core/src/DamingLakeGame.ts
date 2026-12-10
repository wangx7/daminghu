import * as THREE from 'three';
import {
  BOARD_GAME_CATALOG,
  BOARD_GAME_MAP,
  FESTIVAL_LABELS,
  FESTIVAL_ORDER,
  FIREWORK_TOOLS,
  FIREWORK_TOOL_MAP,
  MOON_PHASE_LABELS,
  PLAYER_ACTION_MAP,
  ROOFTOP_VIEWPOINTS,
  SCENE_PRESETS,
  SEASON_LABELS,
  SEASON_ORDER,
  SKIN_MAP,
  TIME_PERIOD_LABELS,
  WEATHER_LABELS,
  WEATHER_ORDER,
  WEAPON_MAP,
  detectCurrentFestival,
  detectCurrentSeason,
  detectCurrentTimePeriod,
  formatDurationHM,
  getSkinForSeason,
  localToWgs84,
  normalizeTimePeriod,
  resolveLivingActivity,
  resolveSeasonForWeather,
  resolveWeatherForSeason,
  type AimTargetInfo,
  type BgmScene,
  type BoardGameKind,
  type BoatStyle,
  type ChatBubbleEvent,
  type EmoteId,
  type EquippedFireworkId,
  type EquippedWeaponId,
  type FestivalKey,
  type GameMode,
  type GraphicsQuality,
  type HitFeedbackEvent,
  type HudSnapshot,
  type JinanAstronomySnapshot,
  type KillFeedItem,
  type LandmarkSummary,
  type LivingActivityState,
  type MatchResultSummary,
  type MoonPhaseKey,
  type P2PNetworkOptions,
  type PerfStats,
  type PlayerActionId,
  type RoomConfig,
  type RoomSnapshot,
  type SeasonKey,
  type SkinId,
  type TeamId,
  type TimePeriodKey,
  type VehicleMode,
  type WeaponId,
  type WeatherKey,
  type WorldRidesSyncState,
} from '@daminghu/shared';
import { GuofengBgmEngine } from './bgmEngine';
import { computeBallisticAimDirection, selectBestAimTarget, type AimCandidate } from './combatBallistics';
import { ChaoranFireworksShow, CHAORAN_FIREWORKS_VIEW } from './chaoranFireworks';
import { CombatSystem } from './combatSystem';
import { DaoistVoiceEngine, type DaoistAudioMode, type DaoistVoiceClipId } from './daoistVoice';
import { DingdangAudioEngine } from './dingdangAudio';
import { FestivalOverlay } from './festivals';
import { FrameTimings } from './frameTimings';
import { FortuneTellerNpc } from './fortuneNpc';
import { HuxinMagicArena, HUXIN_ARENA_CENTER } from './boardgames/huxinMagicArena';
import type { TabletopHudSnapshot } from './boardgames/tabletop3d';
import { GameInputController } from './gameInputController';
import { HandheldFireworksSystem, createFireworkToolMesh } from './handheldFireworks';
import { MINIMAP_ASPECT, clearMinimapCache, renderDamingMinimap } from './minimapRenderer';
import { OverheadChatBubble } from './overheadChatBubble';
import { OverheadNameplate } from './overheadNameplate';
import { P2PRoomClient, type LocalPlayerNetState } from './p2pRoomClient';
import { createBrowserPlatformAdapter, type PlatformAdapter } from './platformAdapter';
import { RemotePlayerManager } from './remotePlayerManager';
import { RenderCadence } from './renderCadence';
import {
  PublicRideRegistry,
  createEmptySeatPose,
  rideKindToVehicleMode,
} from './rides/rideRegistry';
import { applySkinToPlayer } from './skinRenderer';
import { bakeSnowCapBatches, bakeStaticBatches, bakeStaticBatchesAsync } from './staticBatcher';
import { disposeObject3D } from './threeDispose';
import { SatelliteOverlay } from './survey/satelliteOverlay';
import { SurveyLandmarkLoader } from './survey/surveyLandmarks';
import { canStreamSurveyLandmark, SurveyLandmarkStreaming } from './survey/surveyStreaming';

import {
  WorldCollider,
  disposeSignboardCaches,
  ensureSnowMeshesBuilt,
  refreshSignboardsOnFontsReady,
} from './legacy/collider.js';
import { prepareTerrain } from './prepareTerrain';
import { ChunkWorld, SEASON_PALETTES } from './legacy/world.js';
import { VegetationSystem } from './legacy/vegetation.js';
import { createLakeWater } from './legacy/water.js';
import { DistrictManager } from './legacy/districts/index.js';
import { LivingWorld } from './legacy/living.js';
import { TuanPlayer } from './legacy/player.js';
import { SkyAndLighting } from './legacy/sky.js';
import { SeasonWeather } from './legacy/seasons.js';
import { MinghuShow, MINGHU_SHOW_VIEW } from './legacy/show.js';
import { SoundEngine } from './legacy/audio.js';
import { DirectorMode } from './legacy/director.js';
import { capturePostcard } from './legacy/postcard.js';
import { LANDMARKS } from './legacy/map_data.js';

export interface GameCallbacks {
  onHudUpdate?: (snapshot: HudSnapshot) => void;
  onNotice?: (title: string, body: string) => void;
  onKillFeed?: (item: KillFeedItem) => void;
  onHitFeedback?: (event: HitFeedbackEvent) => void;
  onPlayerDamaged?: (damage: number, remainingHp: number) => void;
  onWeaponSlotHotkey?: (slot: 1 | 2 | 3) => void;
  onRoomUpdate?: (snapshot: RoomSnapshot) => void;
  onChatBubble?: (event: ChatBubbleEvent) => void;
  onMatchEnd?: (result: MatchResultSummary) => void;
  onOpenDivination?: () => void;
  onCloseDivination?: () => void;
  onOpenMagicArena?: () => void;
  onCloseMagicArena?: () => void;
  onPostcardCaptured?: (postcard: { dataUrl: string; filename: string }) => void;
  onTabletopHudChange?: (snapshot: TabletopHudSnapshot) => void;
  onIslandThemeChanged?: (theme: BoardGameKind | null) => void;
}

export interface GameInitProgress {
  percent: number;
  label: string;
}

export interface DamingLakeGameOptions {
  platform?: PlatformAdapter;
  network?: P2PNetworkOptions;
  initialQuality?: GraphicsQuality;
  startHomeOrbit?: boolean;
  initialSeason?: SeasonKey;
  initialSkinId?: SkinId;
  initialTimePeriod?: TimePeriodKey;
  playerName?: string;
  initialVisitedIds?: string[];
  /** 实测卫星图与 glTF 地标资源目录（默认 ./assets/survey/） */
  surveyAssetBaseUrl?: string;
  /** 实测地标清单文件名（默认 landmarks.json） */
  surveyManifestFile?: string;
  /** 默认清单中支持独立替换的地标可在首帧之后加载。 */
  streamSurveyLandmarks?: boolean;
  /** 用于加载实测地标的 Basis Universal 转码器资源 */
  surveyBasisTranscoder?: { jsUrl: string; wasmUrl: string };
  /** 启动时自动开启卫星底图对齐模式 */
  surveyOverlayOnStart?: boolean;
  /** 显式指定要跳过程序生成的地标 ID（默认由实测清单自动注入） */
  replacedLandmarkIds?: Iterable<string>;
  /** 内部选项：配合 createAsync 分阶段异步初始化使用 */
  deferInit?: boolean;
}

const SEASONS: readonly SeasonKey[] = SEASON_ORDER;

function yieldToPaint(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => setTimeout(resolve, 0));
    } else {
      setTimeout(resolve, 0);
    }
  });
}

export class DamingLakeGame {
  private container: HTMLElement;
  private stageObserver?: ResizeObserver;
  private stageWidth = 0;
  private stageHeight = 0;
  private callbacks: GameCallbacks;
  private platform: PlatformAdapter;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private collider!: WorldCollider;
  private voxelMat!: THREE.MeshStandardMaterial;
  private snowMeshes: THREE.Object3D[] = [];
  private snowCapsBatched = false;
  private world!: ChunkWorld;
  private vegetation!: VegetationSystem;
  private water!: ReturnType<typeof createLakeWater>;
  private districts: any;
  private coreRefs: any;
  private living: any;
  private fortuneNpc!: FortuneTellerNpc;
  private daoistVoice!: DaoistVoiceEngine;
  private dingdangAudio!: DingdangAudioEngine;
  private rideRegistry!: PublicRideRegistry;
  private localRideId: string | null = null;
  private localRideSeatIndex = -1;
  private tmpRidePose = createEmptySeatPose();
  private simTime = 0;
  private remoteTargetSimTime: number | null = null;
  private player: any;
  private sky!: SkyAndLighting;
  private weather: any;
  private festivals!: FestivalOverlay;
  private sound!: SoundEngine;
  private bgm!: GuofengBgmEngine;
  private minghuShow!: MinghuShow;
  private chaoranFireworks!: ChaoranFireworksShow;
  private handheldFireworks!: HandheldFireworksSystem;
  private huxinArena!: HuxinMagicArena;
  private localChatBubble!: OverheadChatBubble;
  private localNameplate!: OverheadNameplate;
  private arenaSweepCamTimer = 0;
  private director!: DirectorMode;
  private combat!: CombatSystem;
  private remotePlayers!: RemotePlayerManager;
  private room!: P2PRoomClient;

  private fireworkId: EquippedFireworkId = null;
  private lastCombatWeaponId: WeaponId = 'spring_blaster';
  private wasInOnlineCombatMatch = false;
  private fireworkCooldown = 0;
  private sparklerBurnSec = 0;
  private fireworkCastSeq = 1;
  private localChatSeq = 1;
  private fireworkTipAnchor: THREE.Object3D | null = null;
  private _tmpFwTip = new THREE.Vector3();
  private _tmpSweepCam = new THREE.Vector3();

  private keys: Record<string, boolean> = {};
  private virtualInput = { moveX: 0, moveZ: 0 };
  private seasonIdx: number;
  private weatherKey: WeatherKey = 'clear';
  private festivalKey: FestivalKey = detectCurrentFestival();
  private manualMoonPhase: MoonPhaseKey | null = null;
  private activeScenePresetId: string | null = null;
  private liveEnvironment = true;
  private initialTimePeriod: TimePeriodKey | null = null;
  private skinId: SkinId;
  private quality: GraphicsQuality = 'high';
  private effectiveQuality: GraphicsQuality = 'high';
  private dynamicDprScale = 1.0;
  private dprGovernorAcc = 0;
  private lastInteractionAt = 0;
  private flightRenderingActive = false;
  private renderPaused = false;
  private inputBlocked = false;
  private visitedIds = new Set<string>();
  private rafId: number | null = null;
  private disposed = false;
  private clock = new THREE.Clock();
  private elapsed = 0;
  private hudEmitAcc = 0;
  private lastDriverFireTipAt = 0;
  private lastSpaceDown = 0;
  private aimSensitivity = 1;
  private virtualFire = false;
  private lastAimTargetId: string | null = null;
  private camShake = 0;
  private dialogueActive = false;
  private dialogueCamBlend = 0;
  private netHitSeq = 1;
  private _tmpCamDir = new THREE.Vector3();
  private _tmpAimTarget = new THREE.Vector3();
  private _tmpMuzzle = new THREE.Vector3();
  private _tmpAimDir = new THREE.Vector3();
  private _tmpDialogueLook = new THREE.Vector3();
  private readonly loopTimings = new FrameTimings();
  private readonly renderTimings = new FrameTimings();
  private readonly renderCadence = new RenderCadence();
  private visitedIdsCache: string[] = [];
  private lastHudKey = '';
  private autoSlideCooldown = 0;
  private startupFrames = 0;
  private homeOrbit = false;
  private staticBatchGroup: THREE.Group | null = null;
  private lastBatchCullX = 1e9;
  private lastBatchCullZ = 1e9;
  private lastBatchCullQuality: GraphicsQuality | '' = '';
  private surveyAssetBaseUrl: string;
  private surveyManifestFile: string;
  private surveyOverlayOnStart: boolean;
  private replacedLandmarkIds: Set<string>;
  private satelliteOverlay: SatelliteOverlay | null = null;
  private surveyLandmarks: SurveyLandmarkLoader | null = null;
  private surveyStreaming: SurveyLandmarkStreaming | null = null;
  private inputController: GameInputController | null = null;
  private loadingPreviewLights: THREE.Group | null = null;
  private loadingPreviewRafId: number | null = null;
  private loadingPreviewStartMs = 0;
  private loadingPreviewElapsed = 0;
  private loadingPreviewShotTime = 0;
  private loadingPreviewLastRenderMs = -Infinity;
  private loadingPreviewOnTick: (() => void) | null = null;

  private boundUnlockAudio = () => {
    const sharedCtx = this.bgm.unlock();
    this.sound.unlock(sharedCtx);
    this.daoistVoice.unlock(sharedCtx);
    this.dingdangAudio.unlock(sharedCtx);
  };

  /**
   * 分阶段异步初始化入口：在各重型场景构建步骤之间让出主线程，避免启动黑屏卡死并实时驱动进度动画
   */
  static async createAsync(
    container: HTMLElement,
    callbacks: GameCallbacks = {},
    options: DamingLakeGameOptions = {},
    onProgress?: (progress: GameInitProgress) => void,
    signal?: AbortSignal,
  ): Promise<DamingLakeGame> {
    signal?.throwIfAborted();
    const game = new DamingLakeGame(container, callbacks, { ...options, deferInit: true });
    const onAbort = () => {
      queueMicrotask(() => game.disposeAfterInitFailure());
    };
    const startStage = async (percent: number, label: string) => {
      signal?.throwIfAborted();
      onProgress?.({ percent, label });
      await yieldToPaint();
      signal?.throwIfAborted();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const terrain = prepareTerrain(SEASONS[game.seasonIdx], signal);
      let preparedTerrain: Awaited<typeof terrain> | null = null;
      let macroBuilt = false;
      void terrain.then((data) => {
        preparedTerrain = data;
      }).catch(() => {});
      const flushMacroTerrainIfReady = () => {
        if (game.disposed || macroBuilt || !preparedTerrain) return;
        game.world._buildMacroTerrain(preparedTerrain);
        macroBuilt = true;
      };

      await startStage(16, '点燃光影画卷，铺展明湖碧波…');
      await game.initStageRendererAndTerrainAsync(startStage);
      flushMacroTerrainIfReady();
      game.startLoadingPreviewLoop(flushMacroTerrainIfReady);
      await game.initStageSurveyPreload(options, onProgress, signal);
      signal?.throwIfAborted();
      flushMacroTerrainIfReady();
      game.renderLoadingPreview();

      await startStage(35, '筑起超然楼、历下亭与古城地标…');
      await game.initStageDistrictsAsync(startStage);
      if (!macroBuilt) {
        const prepared = await terrain;
        signal?.throwIfAborted();
        game.world._buildMacroTerrain(prepared);
        macroBuilt = true;
      }
      game.renderLoadingPreview();
      await startStage(57, '合批建筑网格，优化全湖光影…');
      await game.initStageStaticBatchesAsync(onProgress, signal);

      await startStage(73, '唤醒游乐场、叮铛车与满湖垂柳…');
      await game.initStageWorldEntitiesAsync(startStage);
      game.renderLoadingPreview();

      await startStage(86, '请出团团与烟花天光、湖心棋牌…');
      // 在创建 SkyAndLighting 之前停止预览循环，避免在 compileAsync 之前提前触发 sky.render() 引发主线程同步着色器编译
      game.stopLoadingPreviewLoop();
      game.initStagePlayerAndSystems(options);

      await startStage(93, '铺就脚下荷塘，渲染首帧画卷…');
      game.initStageFinalize(options, false);
      await startStage(97, '点亮湖面光影，预热首帧画卷…');
      // 首帧直接使用首页的相机和光照，精准承接加载预览的运镜位置与水面时间，零跳变自然完成加载。
      if (options.startHomeOrbit) {
        game.setHomeOrbit(true);
        game.director.shotTime = game.loadingPreviewShotTime;
        game.director.update(0);
      }
      game.elapsed = game.loadingPreviewElapsed;
      // 只预热最终合批和光照状态，等待驱动异步编译，避免首次绘制同步等待。
      await game.renderer.compileAsync(game.scene, game.camera);
      signal?.throwIfAborted();
      game.sky.render();
      game.renderer.domElement.style.visibility = '';

      await startStage(100, '大明湖画卷已启，欢迎游览！');
      game.startLoop();
      return game;
    } catch (err) {
      game.disposeAfterInitFailure();
      throw err;
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }

  constructor(container: HTMLElement, callbacks: GameCallbacks = {}, options: DamingLakeGameOptions = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.platform = options.platform ?? createBrowserPlatformAdapter();
    this.surveyAssetBaseUrl = options.surveyAssetBaseUrl ?? './assets/survey/';
    this.surveyManifestFile = options.surveyManifestFile ?? 'landmarks.json';
    this.surveyOverlayOnStart = Boolean(options.surveyOverlayOnStart);
    this.replacedLandmarkIds = new Set(options.replacedLandmarkIds ?? []);
    this.quality =
      options.initialQuality ??
      (this.platform.detectRecommendedQuality?.() ?? (this.platform.isMobileViewport() ? 'medium' : 'high'));
    const initialSeason =
      options.initialSeason && SEASONS.includes(options.initialSeason)
        ? options.initialSeason
        : detectCurrentSeason();
    this.seasonIdx = SEASONS.indexOf(initialSeason);
    this.skinId = options.initialSkinId ?? getSkinForSeason(initialSeason);
    this.initialTimePeriod = options.initialTimePeriod ?? null;
    this.lastInteractionAt = this.platform.now();
    if (options.initialVisitedIds?.length) {
      for (const id of options.initialVisitedIds) {
        this.visitedIds.add(id);
      }
      this.visitedIdsCache = Array.from(this.visitedIds);
    }

    if (!options.deferInit) {
      try {
        this.initStageRendererAndTerrain();
        this.initStageDistricts();
        this.initStageStaticBatches();
        this.initStageWorldEntities();
        this.initStagePlayerAndSystems(options);
        this.initStageFinalize(options);
      } catch (err) {
        this.disposeAfterInitFailure();
        throw err;
      }
    }
  }

  private initStageRendererAndTerrain() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: this.quality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(
      Math.min(this.platform.getDevicePixelRatio(), this.getPixelRatioCap(this.quality, false)),
    );
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.quality === 'low' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.info.autoReset = false;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    // 场景根节点始终为单位矩阵，避免每帧强制刷新整棵静态子树的世界矩阵。
    this.scene.matrixAutoUpdate = false;
    this.camera = new THREE.PerspectiveCamera(56, 1, 0.5, 2600);

    const voxelMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.05,
    });
    voxelMat.userData.keepAlive = true;
    this.voxelMat = voxelMat;

    this.collider = new WorldCollider();
    const initialSeason = SEASONS[this.seasonIdx];
    this.world = new ChunkWorld(this.scene, voxelMat, this.collider, initialSeason);
    this.water = createLakeWater(this.scene);
  }

  private async initStageRendererAndTerrainAsync(
    startStage: (percent: number, label: string) => Promise<void>,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: this.quality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(
      Math.min(this.platform.getDevicePixelRatio(), this.getPixelRatioCap(this.quality, false)),
    );
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.quality === 'low' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.info.autoReset = false;
    this.renderer.domElement.style.visibility = 'hidden';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.matrixAutoUpdate = false;
    this.camera = new THREE.PerspectiveCamera(56, 1, 0.5, 2600);

    const voxelMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.05,
    });
    voxelMat.userData.keepAlive = true;
    this.voxelMat = voxelMat;

    this.collider = new WorldCollider();
    await startStage(16.5, '构建明湖地形与远山画卷…');
    const initialSeason = SEASONS[this.seasonIdx];
    this.world = new ChunkWorld(this.scene, voxelMat, this.collider, initialSeason, true);
    await startStage(17.5, '铺展大明湖碧波与远山天际…');
    this.water = createLakeWater(this.scene);
  }

  private startLoadingPreviewLoop(onTick?: () => void) {
    this.stopLoadingPreviewLoop();
    this.loadingPreviewStartMs = this.platform.now();
    this.loadingPreviewElapsed = 0;
    this.loadingPreviewShotTime = 0;
    this.loadingPreviewLastRenderMs = -Infinity;
    this.loadingPreviewOnTick = onTick ?? null;
    this.renderLoadingPreview();

    const step = () => {
      if (this.disposed || this.loadingPreviewRafId === null) return;
      this.loadingPreviewRafId = this.platform.requestAnimationFrame(step);
      const now = this.platform.now();
      if (now - this.loadingPreviewLastRenderMs < 33) return;
      this.loadingPreviewLastRenderMs = now;
      this.loadingPreviewOnTick?.();
      this.loadingPreviewElapsed = Math.max(0, (now - this.loadingPreviewStartMs) * 0.001);
      this.renderLoadingPreview();
    };
    this.loadingPreviewRafId = this.platform.requestAnimationFrame(step);
  }

  private stopLoadingPreviewLoop() {
    if (this.loadingPreviewRafId !== null) {
      this.platform.cancelAnimationFrame(this.loadingPreviewRafId);
      this.loadingPreviewRafId = null;
    }
    this.loadingPreviewOnTick = null;
  }

  private renderLoadingPreview() {
    if (this.disposed || !this.renderer || !this.scene || !this.camera) return;
    const vp = this.platform.getViewportSize?.();
    const w = this.container.clientWidth || vp?.width || 1280;
    const h = this.container.clientHeight || vp?.height || 720;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.sky?.resize?.(w, h);
    if (!this.sky && !this.loadingPreviewLights) {
      this.scene.background = new THREE.Color(0x9ecce8);
      this.scene.fog = new THREE.FogExp2(0xcde2ee, 0.0014);
      const group = new THREE.Group();
      group.name = 'LoadingPreviewLights';
      const hemi = new THREE.HemisphereLight(0xe4f3ff, 0x7c8e6c, 1.25);
      const sun = new THREE.DirectionalLight(0xfff5e4, 1.1);
      sun.position.set(140, 200, 110);
      group.add(hemi, sun);
      this.scene.add(group);
      this.loadingPreviewLights = group;
    }
    // 驱动加载期湖面波光流动与单向柔和推镜，严格沿首页第一幕轨道推进，加载完成零跳变无缝衔接
    const elapsed = this.loadingPreviewElapsed;
    if (this.water?.uniforms?.uTime) {
      this.water.uniforms.uTime.value = elapsed;
    }
    const shotTime = 6.2 * (1 - Math.exp(-elapsed / 7.0));
    this.loadingPreviewShotTime = shotTime;
    const u = Math.min(1, shotTime / 7.0);
    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    this.camera.position.set(
      -217,
      THREE.MathUtils.lerp(15, 9, e),
      THREE.MathUtils.lerp(316, 294, e),
    );
    this.camera.lookAt(-217, 7, 278);
    if (this.sky) {
      this.sky.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    // 首帧绘出后再显示画布，既避免初始化黑屏，又在 17.5% 即可透出流动的大明湖碧波
    this.renderer.domElement.style.visibility = '';
  }

  private clearLoadingPreviewLights() {
    if (!this.loadingPreviewLights) return;
    this.scene?.remove(this.loadingPreviewLights);
    this.loadingPreviewLights = null;
  }

  private initSky(period = this.initialTimePeriod) {
    this.clearLoadingPreviewLights();
    this.sky = new SkyAndLighting(
      this.scene,
      this.renderer,
      this.camera,
      this.water.uniforms,
      this.coreRefs.chaoran,
      this.quality,
      period,
    );
    this.sky.syncAstronomy({ season: SEASONS[this.seasonIdx] });
  }

  private async initStageSurveyPreload(
    options: DamingLakeGameOptions,
    onProgress?: (progress: GameInitProgress) => void,
    signal?: AbortSignal,
  ) {
    this.satelliteOverlay = new SatelliteOverlay(this.scene, this.surveyAssetBaseUrl);
    const transcoder = options.surveyBasisTranscoder;
    this.surveyLandmarks = new SurveyLandmarkLoader(
      this.scene,
      this.collider,
      this.surveyAssetBaseUrl,
      transcoder && { ...transcoder, renderer: this.renderer },
      this.surveyManifestFile,
    );
    const { landmarks } = await this.surveyLandmarks.readManifest();
    signal?.throwIfAborted();
    if (this.disposed) return;
    const deferred = options.streamSurveyLandmarks && this.surveyManifestFile === 'landmarks.json' &&
      this.replacedLandmarkIds.size === 0 && landmarks.every((entry) => !entry.replaceId || entry.replaceId === entry.id)
      ? landmarks.filter(canStreamSurveyLandmark)
      : [];
    if (deferred.length > 0) {
      this.surveyStreaming = new SurveyLandmarkStreaming(deferred, this.surveyLandmarks, this.collider, this.snowMeshes);
    }
    const deferredEntries = new Set(deferred);
    const res = await this.surveyLandmarks.loadEntries(landmarks.filter((entry) => !deferredEntries.has(entry)), {
      budgetMs: 10000,
      onProgress: (p) => {
        const pct = p.total > 0 ? 18 + Math.round((p.completed / p.total) * 15) : 33;
        const shortName = p.currentName ? p.currentName.replace(/（.*?）$/, '') : p.currentId;
        onProgress?.({
          percent: pct,
          label: `正在绘制明湖地标 (${p.completed}/${p.total})：${shortName}…`,
        });
      },
    });
    signal?.throwIfAborted();
    if (this.disposed) return;
    for (const id of res.replacedIds) {
      this.replacedLandmarkIds.add(id);
    }
    this.surveyLandmarks.setWinter(SEASONS[this.seasonIdx] === 'winter');
  }

  private initStageDistricts() {
    const voxelMat = this.voxelMat;
    this.districts = new DistrictManager({
      scene: this.scene,
      voxelMat,
      collider: this.collider,
      snowMeshes: this.snowMeshes,
      replacedLandmarkIds: this.replacedLandmarkIds,
      addSurveyFallback: this.surveyStreaming?.addFallback,
    });
    this.coreRefs = this.districts.mountCore();
  }

  private async initStageDistrictsAsync(
    startStage: (percent: number, label: string) => Promise<void>,
  ) {
    const voxelMat = this.voxelMat;
    this.districts = new DistrictManager({
      scene: this.scene,
      voxelMat,
      collider: this.collider,
      snowMeshes: this.snowMeshes,
      replacedLandmarkIds: this.replacedLandmarkIds,
      addSurveyFallback: this.surveyStreaming?.addFallback,
    });
    this.coreRefs = await this.districts.mountCoreAsync(async (step: number, total: number) => {
      const pct = 35 + Math.round((step / total) * 21);
      await startStage(pct, '筑起超然楼、历下亭与古城地标…');
    });
  }

  private initStageStaticBatches() {
    if (this.coreRefs?.districtGroup) {
      // 128m 空间合批格子与 ±120m 太阳阴影视锥对齐，大幅提升视锥与阴影双裁剪效率
      bakeStaticBatches(this.coreRefs.districtGroup, 128);
      this.staticBatchGroup =
        (this.coreRefs.districtGroup.getObjectByName('StaticBatchedMeshes') as THREE.Group | null) ?? null;
    }
    this.water.setWaterPosts(this.coreRefs.waterPosts);
  }

  private async initStageStaticBatchesAsync(
    onProgress?: (progress: GameInitProgress) => void,
    signal?: AbortSignal,
  ) {
    if (this.coreRefs?.districtGroup) {
      await bakeStaticBatchesAsync(
        this.coreRefs.districtGroup,
        128,
        async () => {
          signal?.throwIfAborted();
          await yieldToPaint();
          signal?.throwIfAborted();
        },
        (fraction) => {
          if (signal?.aborted) return;
          const pct = 57 + Math.round(fraction * 15);
          onProgress?.({ percent: pct, label: '合批建筑网格，优化全湖光影…' });
        },
      );
      this.staticBatchGroup =
        (this.coreRefs.districtGroup.getObjectByName('StaticBatchedMeshes') as THREE.Group | null) ?? null;
    }
    this.water.setWaterPosts(this.coreRefs.waterPosts);
  }

  private initStageWorldEntities() {
    const voxelMat = this.voxelMat;
    this.living = new LivingWorld(this.scene, voxelMat, this.collider);
    this.fortuneNpc = new FortuneTellerNpc(this.scene, voxelMat, this.collider, this.platform);
    this.daoistVoice = new DaoistVoiceEngine(this.platform);
    this.dingdangAudio = new DingdangAudioEngine(this.platform);
    this.rideRegistry = new PublicRideRegistry();
    this.coreRefs.playground?.registerRides?.(this.rideRegistry);
    for (const c of this.coreRefs.cruises || []) {
      c.registerRide?.(this.rideRegistry, this.collider);
    }
    this.living.registerRides?.(this.rideRegistry, this.collider);
    this.living.onBusYieldBell = (bus: { x: number; z: number }) => {
      const d = Math.hypot(this.player.pos.x - bus.x, this.player.pos.z - bus.z);
      if (d < 45) {
        const vol = Math.pow(Math.max(0, 1 - d / 45), 1.4) * 0.78;
        this.dingdangAudio.playTramBell(vol, true);
      }
    };
    // 在全部建筑与明湖秀看台注册碰撞后再构建全域植被，确保 0 树穿屋、0 树挡道！
    this.sound = new SoundEngine();
    this.bgm = new GuofengBgmEngine(this.platform);
    this.minghuShow = new MinghuShow(this.scene, this.sound, voxelMat, this.collider);
    this.vegetation = new VegetationSystem(this.scene, this.collider, SEASONS[this.seasonIdx]);
  }

  private async initStageWorldEntitiesAsync(
    startStage: (percent: number, label: string) => Promise<void>,
  ) {
    const voxelMat = this.voxelMat;
    this.living = new LivingWorld(this.scene, voxelMat, this.collider);
    this.fortuneNpc = new FortuneTellerNpc(this.scene, voxelMat, this.collider, this.platform);
    this.daoistVoice = new DaoistVoiceEngine(this.platform);
    this.dingdangAudio = new DingdangAudioEngine(this.platform);
    this.rideRegistry = new PublicRideRegistry();
    this.coreRefs.playground?.registerRides?.(this.rideRegistry);
    for (const c of this.coreRefs.cruises || []) {
      c.registerRide?.(this.rideRegistry, this.collider);
    }
    this.living.registerRides?.(this.rideRegistry, this.collider);
    this.living.onBusYieldBell = (bus: { x: number; z: number }) => {
      const d = Math.hypot(this.player.pos.x - bus.x, this.player.pos.z - bus.z);
      if (d < 45) {
        const vol = Math.pow(Math.max(0, 1 - d / 45), 1.4) * 0.78;
        this.dingdangAudio.playTramBell(vol, true);
      }
    };
    this.sound = new SoundEngine();
    this.bgm = new GuofengBgmEngine(this.platform);
    this.minghuShow = new MinghuShow(this.scene, this.sound, voxelMat, this.collider);
    await startStage(79, '栽种满岸垂柳与湖畔荷塘…');
    this.vegetation = new VegetationSystem(this.scene, this.collider, SEASONS[this.seasonIdx]);
  }

  private initStagePlayerAndSystems(options: DamingLakeGameOptions) {
    const voxelMat = this.voxelMat;
    this.player = new TuanPlayer(this.scene, voxelMat, this.collider);
    this.localChatBubble = new OverheadChatBubble();
    this.player.chatBubble = this.localChatBubble;
    this.player.root.add(this.localChatBubble.sprite);
    this.localNameplate = new OverheadNameplate();
    this.player.nameplate = this.localNameplate;
    this.player.root.add(this.localNameplate.sprite);
    this.player.ferrisRef = this.coreRefs.ferris;
    this.player.cruiseRef = this.coreRefs.cruise;
    this.player.cruisesRef = this.coreRefs.cruises;
    this.player.trampolines = this.coreRefs.playground?.trampolines || [];
    this.player.playgroundRef = this.coreRefs.playground || null;
    this.player.onTrampolineBounce = () => {
      this.boundUnlockAudio();
      this.dingdangAudio.playTrampolineBoing();
    };

    this.initSky(options.startHomeOrbit ? 'morning' : this.initialTimePeriod);
    this.weather = new SeasonWeather(this.scene, SEASONS[this.seasonIdx]);
    this.weather.setQuality(this.quality);
    this.weather.onLightningFlash = (strength: number) => {
      this.sky.triggerLightningFlash(strength);
    };
    this.weather.onThunderBoom = (strength: number) => {
      this.sound.playThunder(strength);
    };
    this.festivals = new FestivalOverlay(this.scene);
    this.applyFestivalMoonAndOverlay(this.festivalKey);
    this.syncSpringLakeSteam();
    const initLamp = this.sky.lampFactor ?? this.sky.nightFactor;
    this.surveyLandmarks?.updateLighting(initLamp, this.sky.chaoranGlowVal);
    this.chaoranFireworks = new ChaoranFireworksShow(this.scene, this.sound, this.platform);
    this.handheldFireworks = new HandheldFireworksSystem(this.scene, this.chaoranFireworks);
    this.huxinArena = new HuxinMagicArena(this.scene, this.sound, this.collider);
    this.huxinArena.onHudUpdated = (snap) => {
      this.syncBgmScene();
      this.callbacks.onTabletopHudChange?.(snap);
    };
    this.huxinArena.onBanter = (txt) => {
      if (this.huxinArena.stage !== 'idle') {
        this.sendChatMessage(txt);
      }
    };
    this.huxinArena.onPlaySfx = (kind, stepIdx) => {
      if (this.huxinArena.stage !== 'idle') {
        this.bgm.playBoardSfx(kind, stepIdx);
      }
    };
    this.huxinArena.onRequestLaunchGame = (kind) => {
      this.launchMagicArenaGame(kind);
    };
    // 一局打完 3D 结算展示结束后自动结束，回到选局水晶
    this.huxinArena.onRequestAutoReturn = () => {
      if (this.huxinArena.stage === 'playing') {
        this.openMagicCubeSelector();
      }
    };
    this.sky.registerDynamicLight(this.player.car?.headLight);
    this.sky.registerDynamicLight(this.fortuneNpc.lanternLight);
    for (const fl of this.chaoranFireworks.getVirtualLights()) {
      this.sky.registerDynamicLight(fl);
    }
    this.director = new DirectorMode({
      camera: this.camera,
      world: this.world,
      sky: this.sky,
      onStateChange: () => this.emitHud(),
      onCaptionChange: (title: string, subtitle: string) => {
        if (!this.homeOrbit) this.callbacks.onNotice?.(title, subtitle);
      },
    });

    // 挂载武器与默认皮肤（传入全局 3D 碰撞器，确保子弹与 AI 绝不穿墙/穿模）
    this.combat = new CombatSystem(this.scene, this.bgm, this.collider);
    if (options.playerName) this.combat.setPlayerName(options.playerName);
    this.combat.onKillFeed = (item) => this.callbacks.onKillFeed?.(item);
    this.combat.onHitFeedback = (evt) => {
      this.platform.vibrate?.(evt.eliminated ? [16, 22, 26] : 12);
      this.callbacks.onHitFeedback?.(evt);
    };
    this.combat.onPlayerDamaged = (dmg, hp) => this.callbacks.onPlayerDamaged?.(dmg, hp);
    this.combat.onPracticeMatchEnd = (sb) => {
      const localName = this.combat.getPlayerName();
      const winnerTeam: TeamId | 'draw' =
        sb.redScore > sb.blueScore
          ? 'red'
          : sb.blueScore > sb.redScore
            ? 'blue'
            : sb.mode === 'practice_team'
              ? 'draw'
              : 'red';
      this.callbacks.onMatchEnd?.({
        mode: sb.mode === 'practice_team' ? 'team' : 'ffa',
        winnerTeam,
        redScore: sb.redScore,
        blueScore: sb.blueScore,
        mvpName: localName,
        rankings: [
          {
            id: 'local_practice',
            name: localName,
            isBot: false,
            team: 'red',
            kills: sb.playerKills,
            deaths: sb.mode === 'practice_solo' ? sb.blueScore : 0,
          },
        ],
      });
      this.emitHud();
    };
    applySkinToPlayer(this.player, SKIN_MAP[this.skinId]);
    this.combat.mountWeaponToPlayer(this.player.root);

    // 挂载 WebRTC P2P 多人联机系统与 3D 远端角色管理器（传入碰撞器防子弹/角色穿模）
    this.remotePlayers = new RemotePlayerManager(this.scene, this.collider, this.platform);
    this.room = new P2PRoomClient({
      onRoomUpdate: (snap) => {
        if (snap.status === 'disconnected' || snap.status === 'error') {
          this.huxinArena.setMultiplayerContext(null);
          if (this.huxinArena.stage === 'idle' && this.huxinArena.hasActiveTableGame) {
            this.huxinArena.clearTableGame();
          }
        }
        const inOnlineCombat = snap.status === 'connected' && snap.phase === 'playing' && snap.config.mode !== 'coop_roam';
        if (snap.phase === 'playing' && this.combat.mode !== 'roam') {
          this.combat.setMode('roam', this.player.pos.x, this.player.pos.z);
        }
        if (inOnlineCombat && (!this.wasInOnlineCombatMatch || this.combat.weaponId === null || this.fireworkId !== null)) {
          this.prepareModeTransition(true);
        }
        this.wasInOnlineCombatMatch = inOnlineCombat;
        this.syncBgmScene();
        this.callbacks.onRoomUpdate?.(snap);
        this.emitHud();
      },
      onWorldSnapshot: (entities, localPlayerId) => {
        this.remotePlayers.syncEntities(entities, localPlayerId);
      },
      onWorldRidesSync: (worldRides) => {
        if (!this.room.isHostAuthority) {
          this.remoteTargetSimTime = worldRides.simTime;
          if (worldRides.buses) this.living.applySyncedBusStates?.(worldRides.buses);
          if (worldRides.coaster) this.coreRefs.playground?.coaster?.applySyncedState?.(worldRides.coaster);
        }
      },
      onRideSync: (info) => {
        this.applyLocalRideState(info.rideId, info.seatIndex);
      },
      onRideEvent: (evt) => {
        if (evt.action === 'bell') {
          const bus = this.living.buses?.find((b: any) => b.rideId === evt.rideId);
          if (bus) {
            bus.ringBell?.();
            const d = Math.hypot(this.player.pos.x - bus.x, this.player.pos.z - bus.z);
            if (d < 50 || this.localRideId === evt.rideId) {
              this.dingdangAudio.playTramBell(this.localRideId === evt.rideId ? 0.95 : Math.max(0.2, 1 - d / 50), true);
            }
          }
        } else if (evt.action === 'launch' && evt.rideId === 'coaster_nw') {
          this.dingdangAudio.playCoasterClack(true);
          if (this.localRideId === 'coaster_nw') {
            this.callbacks.onNotice?.('过山车发车！', `${evt.actorName ? `${evt.actorName} 触发发车，` : ''}泉城飞龙全速出发！`);
          }
        }
      },
      onProjectileFx: (shooterId, x, y, z, yaw, weaponId, pitch) => {
        this.remotePlayers.spawnProjectileFx(x, y, z, yaw, weaponId, pitch ?? 0, shooterId);
      },
      onLocalRespawn: (x, z, yaw) => {
        this.player.teleport(x, z, yaw);
        this.world.primeAround(x, z, 2);
      },
      onPassengerSync: (info) => {
        if (info.driverId) {
          this.clearLocalRideSilent();
          this.player._clearVehicles();
          this.player.swimming = false;
          const vLabel = info.driverVehicle === 'car' ? '敞篷跑车副驾' : info.driverVehicle === 'heli' ? '直升机舱位' : '四人游湖船乘客座';
          this.callbacks.onNotice?.('同乘成功', `已坐上${vLabel}，可 360° 自由赏景/开火！`);
        } else {
          this.player._clearVehicles();
          if (info.autoParachute && this.player.pos.y > 4.5) {
            this.player.parachuting = true;
            this.player.parachute.visible = true;
            this.player.velY = -4.0;
          }
        }
        this.emitHud();
      },
      onForceExitVehicle: (autoParachute, reason) => {
        this.player._clearVehicles();
        if (autoParachute && this.player.pos.y > 4.5) {
          this.player.parachuting = true;
          this.player.parachute.visible = true;
          this.player.velY = -4.0;
        }
        this.callbacks.onNotice?.('载具击毁', reason);
        this.emitHud();
      },
      onKillFeed: (item) => this.callbacks.onKillFeed?.(item),
      onChatBubble: (evt) => {
        if (evt.senderId === this.room.currentPlayerId) {
          this.localChatBubble.push(evt.text);
        } else {
          this.remotePlayers.showChatBubble(evt.senderId, evt.text);
        }
        this.callbacks.onChatBubble?.(evt);
      },
      onFireworkCast: (_casterId, tool, x, y, z, dx, dy, dz, seed) => {
        const dist = Math.hypot(x - this.player.pos.x, z - this.player.pos.z);
        this.handheldFireworks.cast(tool, x, y, z, dx, dy, dz, seed, dist < 90);
      },
      onIslandThemeSync: (theme, actorName) => {
        this.huxinArena.triggerTransform(theme, true);
        this.callbacks.onIslandThemeChanged?.(theme);
        if (theme) {
          const meta = BOARD_GAME_MAP[theme];
          this.callbacks.onNotice?.(
            `✨ 湖心岛魔法变身 · ${meta.themeTitle}`,
            `${actorName ? `${actorName} 激活了「${meta.name}」，` : ''}一道流光横扫整座湖心岛！`,
          );
        } else {
          this.callbacks.onNotice?.('湖心岛', '流光回扫，湖心岛恢复静谧原貌');
        }
      },
      onTableStateSync: (sync) => {
        const myId = this.room.currentPlayerId;
        const myOcc = sync.seats.find((s) => s.playerId === myId);
        const mySeat = myOcc ? myOcc.seat : -1;
        const seatNames: Record<number, string> = {};
        for (const s of sync.seats) {
          seatNames[s.seat] = s.playerName;
        }
        const mpCtx = {
          enabled: true,
          isHost: this.room.isHostAuthority,
          mySeat,
          humanSeats: sync.seats.map((s) => s.seat),
          seatNames,
          onPushState: (rawState: unknown) =>
            this.room.pushHostTableState(rawState, this.huxinArena.getActiveGame3D()?.kind ?? null),
          onSendAction: (move: unknown) => this.room.sendTableGameMove(move),
        };

        // 若本地玩家已认领到真实座位，将物理坐姿精准对齐到该席对应的外圈红木圆凳，让全场好友看见你端坐其上！
        if (mySeat >= 0 && (this.huxinArena.stage === 'playing' || this.huxinArena.stage === 'cube' || this.huxinArena.stage === 'transforming')) {
          const seatPose = this.huxinArena.getGameSeatWorldPose(sync.game, mySeat, this.huxinArena.getCheckersPlayerCount());
          this.player.pos.set(seatPose.x, seatPose.y, seatPose.z);
          this.player.yaw = seatPose.yaw;
          this.player.sittingSeat = {
            id: `huxin_arena_seat_${mySeat}`,
            type: 'rooftop',
            label: '湖心亭星核雅座',
            x: seatPose.x,
            y: seatPose.y,
            z: seatPose.z,
            yaw: seatPose.yaw,
          };
        } else if (mySeat < 0 && (this.huxinArena.stage === 'playing' || this.huxinArena.stage === 'spectating')) {
          // 席位已满时清除预占位坐姿并退回外侧围观位，避免角色与 0 号位重影！
          if (this.player.sittingSeat?.id?.startsWith?.('huxin_arena_seat_')) {
            this.player.sittingSeat = null;
            this.player.pos.set(HUXIN_ARENA_CENTER.x - 5.1, HUXIN_ARENA_CENTER.y, HUXIN_ARENA_CENTER.z + 1.8);
            this.player.yaw = Math.atan2(5.1, -1.8);
          }
          if (this.huxinArena.stage === 'playing') {
            this.huxinArena.enterSpectatorSession(this.camera.position);
            this.callbacks.onNotice?.('👀 已进入围观席', '本桌对弈席位已满，可自由环视看棋并发送头顶冒泡弹幕！');
          }
        }

        if (this.room.isHostAuthority) {
          if (!sync.game && sync.seats.length === 0) {
            this.huxinArena.clearTableGame();
          } else {
            this.huxinArena.setMultiplayerContext(mpCtx);
          }
        } else {
          this.huxinArena.syncRemoteTableGame(sync.game, sync.state, mpCtx);
        }
      },
      onTableLaunchFromGuest: (game, actorName) => {
        const backgroundOnly = this.huxinArena.stage === 'idle';
        this.huxinArena.launchGameOnTable(game, backgroundOnly);
        this.callbacks.onIslandThemeChanged?.(game);
        const meta = BOARD_GAME_MAP[game];
        this.callbacks.onNotice?.(`✨ ${actorName} 开启了「${meta.name}」`, meta.themeSubtitle);
      },
      onTableMoveFromGuest: (_playerId, seat, move) => {
        this.huxinArena.getActiveGame3D()?.applyRemoteMove?.(seat, move);
      },
      onMatchEnd: (result) => this.callbacks.onMatchEnd?.(result),
      onNotice: (title, body) => this.callbacks.onNotice?.(title, body),
      onLocalHit: (damage, eliminated, kind) => {
        this.bgm.playHit(eliminated);
        this.callbacks.onHitFeedback?.({
          id: 100000 + this.netHitSeq++,
          damage,
          eliminated,
          kind,
          timestamp: Date.now(),
        });
      },
      onLocalDamaged: (damage, remainingHp) => {
        this.bgm.playPlayerHurt();
        this.callbacks.onPlayerDamaged?.(damage, remainingHp);
      },
    }, this.collider, this.platform, options.network);
    this.room.setRideHooks(this.rideRegistry, (): WorldRidesSyncState => ({
      simTime: Number(this.simTime.toFixed(3)),
      buses: this.living.getSyncedBusStates?.(),
      coaster: this.coreRefs.playground?.coaster?.getSyncedState?.(),
    }));
  }

  private initStageFinalize(options: DamingLakeGameOptions, startLoop = true) {
    this.applyQualitySettings(this.quality);
    this.applySeasonSnow(SEASONS[this.seasonIdx]);
    // 远景由 MacroTerrainLOD 无缝兜底，首屏仅同步构建脚下 3×3 核心区块，外圈由主循环平滑流式补齐，显著降低开屏阻塞！
    this.world.primeAround(this.player.pos.x, this.player.pos.z, 1);
    refreshSignboardsOnFontsReady();

    if (!this.satelliteOverlay) {
      this.satelliteOverlay = new SatelliteOverlay(this.scene, this.surveyAssetBaseUrl);
    }
    if (!this.surveyLandmarks) {
      const transcoder = options.surveyBasisTranscoder;
      this.surveyLandmarks = new SurveyLandmarkLoader(
        this.scene,
        this.collider,
        this.surveyAssetBaseUrl,
        transcoder && { ...transcoder, renderer: this.renderer },
        this.surveyManifestFile,
      );
      void this.surveyLandmarks
        .loadAll()
        .then(() => {
          if (this.disposed) return;
          this.surveyLandmarks?.setWinter(SEASONS[this.seasonIdx] === 'winter');
        })
        .catch(() => {});
    }
    if (this.surveyOverlayOnStart) {
      void this.toggleSatelliteOverlay();
    }

    // 键鼠/触控/棋牌桌面交互与窗口尺寸监听（统一经 PlatformAdapter 管理生命周期）
    this.inputController = new GameInputController({
      canvas: this.renderer.domElement,
      platform: this.platform,
      camera: this.camera,
      huxinArena: this.huxinArena,
      isInputBlocked: () => this.inputBlocked,
      isArmed: () => this.combat.weaponId !== null,
      hasFireworkTool: () => this.fireworkId !== null,
      onUnlockAudio: this.boundUnlockAudio,
      onKeyDown: (e) => this.handleKeyDown(e),
      onKeyUp: (e) => {
        this.keys[e.code] = false;
      },
      onRotateCamera: (dx, dy) => this.rotateCamera(dx, dy),
      onManualLook: () => {
        this.player.manualLookCooldown = 1.6;
      },
      onZoomCamera: (delta) => this.zoomCamera(delta),
      onFireWeapon: () => this.fireWeapon(),
      onFireHandheldFirework: () => this.fireHandheldFirework(),
      onClearVirtualInputs: () => this.clearVirtualInputs(),
      onResize: () => this.syncStageSize(),
    });
    // 手机旋转时 window.resize 可能早于 100dvh 布局稳定，最终以容器尺寸为准。
    if (typeof ResizeObserver !== 'undefined') {
      this.stageObserver = new ResizeObserver(() => this.syncStageSize());
      this.stageObserver.observe(this.container);
    }
    this.player.updateCamera(this.camera, 0.5);
    this.updateStaticBatchCulling(this.player.pos, true);
    this.vegetation.update(0, this.camera, this.player.pos);
    this.syncBgmScene();
    this.emitHud();
    if (startLoop) this.startLoop();
  }

  // 异步初始化在首帧预热完成后再启动循环，避免同一帧重复绘制。
  private startLoop() {
    this.clock.getDelta();
    this.rafId = this.platform.requestAnimationFrame(this.loop);
  }

  getLandmarks(): LandmarkSummary[] {
    return LANDMARKS.map((lm) => ({
      id: lm.id,
      name: lm.name,
      poem: lm.poem || '',
      x: lm.x,
      z: lm.z,
      yaw: lm.spawnYaw,
    }));
  }

  private syncStageSize() {
    if (this.disposed) return;
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h || (w === this.stageWidth && h === this.stageHeight)) return;
    this.resize();
  }

  resize() {
    const vp = this.platform.getViewportSize?.();
    const w = this.container.clientWidth || vp?.width || 1280;
    const h = this.container.clientHeight || vp?.height || 720;
    if (this.stageWidth && (this.stageWidth > this.stageHeight) !== (w > h)) {
      // 旧触点坐标属于旋转前的屏幕，不能用来计算新方向上的镜头位移。
      this.inputController?.resetTransient();
      this.huxinArena.cancelPointerCardDrag();
    }
    this.stageWidth = w;
    this.stageHeight = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // CSS 负责即时铺满容器，Three.js 只同步绘图缓冲区。
    this.renderer.setSize(w, h, false);
    this.sky.resize(w, h);
    this.chaoranFireworks.setViewport(h, this.renderer.getPixelRatio());
  }

  setAimSensitivity(multiplier: number) {
    if (Number.isFinite(multiplier)) this.aimSensitivity = THREE.MathUtils.clamp(multiplier, 0.4, 2.4);
  }

  rotateCamera(dx: number, dy: number) {
    this.lastInteractionAt = this.platform.now();
    if (this.localRideId && this.player.activeRideKind === 'coaster' && this.player.rideFirstPerson) {
      this.player.fpLookYaw = THREE.MathUtils.clamp((this.player.fpLookYaw ?? 0) - dx * 0.0048, -1.85, 1.85);
      this.player.fpLookPitch = THREE.MathUtils.clamp((this.player.fpLookPitch ?? 0) + dy * 0.0038, -0.68, 0.72);
      return;
    }
    const armed = this.combat.weaponId !== null;
    const gain = armed ? this.aimSensitivity : 1;
    const minPitch = armed || this.fireworkId !== null ? -1.25 : -1.08;
    this.player.camYaw = (this.player.camYaw ?? this.player.yaw) - dx * 0.0055 * gain;
    this.player.camPitch = THREE.MathUtils.clamp((this.player.camPitch ?? 0.14) + dy * 0.004 * gain, minPitch, 1.08);
  }

  zoomCamera(delta: number) {
    this.lastInteractionAt = this.platform.now();
    this.player.camDist = THREE.MathUtils.clamp((this.player.camDist ?? 14) + delta, 6, 62);
  }

  setVirtualFire(active: boolean) {
    this.lastInteractionAt = this.platform.now();
    this.virtualFire = active;
    if (active && !this.inputBlocked) {
      if (this.fireworkId !== null) {
        this.fireHandheldFirework();
      } else {
        this.fireWeapon();
      }
    }
  }

  setVirtualJoystick(moveX: number, moveZ: number) {
    if (Math.abs(moveX) > 0.02 || Math.abs(moveZ) > 0.02) {
      this.lastInteractionAt = this.platform.now();
    }
    this.virtualInput.moveX = moveX;
    this.virtualInput.moveZ = moveZ;
    if (this.director.active && (Math.abs(moveX) > 0.15 || Math.abs(moveZ) > 0.15)) {
      this.director.stopTour();
    }
  }

  setVirtualKey(code: string, pressed: boolean) {
    this.keys[code] = pressed;
  }

  clearVirtualInputs() {
    this.virtualInput.moveX = 0;
    this.virtualInput.moveZ = 0;
    this.virtualFire = false;
    for (const k of Object.keys(this.keys)) {
      this.keys[k] = false;
    }
  }

  setPlayerName(name: string) {
    this.combat.setPlayerName(name);
    this.room.setPlayerName(name);
    this.syncLocalNameplate();
  }

  private syncLocalNameplate() {
    if (!this.localNameplate) return;
    const inCombatMode =
      this.room.isCombatMatch ||
      this.combat.mode === 'practice_solo' ||
      this.combat.mode === 'practice_team';
    const visible =
      inCombatMode &&
      !this.homeOrbit &&
      !this.director.active &&
      !(this.room.isCombatMatch && !this.room.currentAlive);
    this.localNameplate.setVisible(visible);
    if (visible) {
      const hp = this.room.isCombatMatch
        ? Math.round(this.room.currentHp)
        : Math.round(this.combat.playerHp);
      const team = this.room.isCombatMatch ? this.room.localTeam : this.combat.playerTeam;
      this.localNameplate.updateState(
        this.combat.getPlayerName(),
        team,
        hp,
        this.combat.playerMaxHp,
      );
    }
  }

  setRenderPaused(paused: boolean) {
    if (paused && !this.renderPaused) {
      this.loopTimings.resetSampleClock();
      this.renderTimings.resetSampleClock();
    }
    this.renderPaused = paused;
  }

  /** 按雾距剔除远超 540m 雾限的远岸静态建筑合批单元，并同步按太阳阴影半径关闭远距网格 castShadow，视觉零损削减 >60% 阴影三角形 */
  private updateStaticBatchCulling(focusPos: { x: number; z: number }, force = false) {
    const grp = this.staticBatchGroup;
    if (!grp) return;
    const level = this.effectiveQuality;
    if (!force && this.lastBatchCullQuality === level) {
      const dx = focusPos.x - this.lastBatchCullX;
      const dz = focusPos.z - this.lastBatchCullZ;
      if (dx * dx + dz * dz < 100) return;
    }
    this.lastBatchCullX = focusPos.x;
    this.lastBatchCullZ = focusPos.z;
    this.lastBatchCullQuality = level;
    const maxDist = level === 'low' ? 420 : level === 'medium' ? 500 : level === 'ultra' ? 585 : 545;
    const shadowDist = level === 'low' ? 78 : level === 'medium' ? 104 : level === 'ultra' ? 142 : 128;
    const children = grp.children;
    for (let i = 0; i < children.length; i++) {
      const mesh = children[i] as THREE.Mesh;
      const bs = mesh.geometry?.boundingSphere;
      if (!bs) continue;
      if (mesh.userData._origCastShadow === undefined) {
        mesh.userData._origCastShadow = mesh.castShadow;
      }
      const dist = Math.hypot(bs.center.x - focusPos.x, bs.center.z - focusPos.z) - bs.radius;
      const vis = dist <= maxDist;
      mesh.visible = vis;
      mesh.castShadow = vis && !!mesh.userData._origCastShadow && dist <= shadowDist;
    }
  }

  private getChunkBuildBudget(): { max: number; budgetMs: number } {
    // 开屏前 3 帧让出给首帧着色器预热与首屏绘制；步行/静止时每 2 帧在奇数帧静默构建 1 块（避开 6 帧周期的阴影刷新帧！）
    if (this.startupFrames < 3) return { max: 0, budgetMs: 0 };
    if (this.player.flying) return { max: 2, budgetMs: 3.0 };
    if (this.player.inCar) return { max: 2, budgetMs: 3.0 };
    if ((this.startupFrames & 1) === 0) return { max: 0, budgetMs: 0 };
    return { max: 1, budgetMs: 2.5 };
  }

  private getRenderIntervalMs(now: number): number {
    if (this.homeOrbit) return 1000 / 30;
    const recentlyInteracted = now - this.lastInteractionAt < 4500;
    if (this.player.flying || this.room.currentPassengerVehicle === 'heli') {
      return this.quality === 'high' || this.quality === 'ultra' ? 1000 / 60 : 1000 / 48;
    }
    const activeEffects =
      recentlyInteracted ||
      Boolean(this.inputController?.hasActiveLookPointer()) ||
      this.minghuShow.active ||
      this.chaoranFireworks.hasActiveFx() ||
      this.handheldFireworks.getActiveFountainCount() > 0 ||
      this.combat.weaponId !== null ||
      this.fireworkId !== null ||
      this.virtualFire ||
      Boolean(this.inputController?.isMouseAutoFire()) ||
      this.dialogueActive ||
      this.director.active ||
      this.huxinArena.stage !== 'idle';
    if (activeEffects || (this.player.speed || 0) > 0.35 || this.localRideId) return 1000 / 60;
    return 1000 / 30;
  }

  /** 暂停主循环时（如打开景观设置面板）立即刷新单帧背景预览 */
  renderSingleFrame() {
    const lampFactor = this.sky.lampFactor ?? this.sky.nightFactor;
    this.world.setNightFactor(this.sky.nightFactor, lampFactor);
    this.surveyLandmarks?.updateLighting(lampFactor, this.sky.chaoranGlowVal);
    this.updateStaticBatchCulling(this.player.pos, true);
    this.vegetation.update(this.elapsed, this.camera, this.player.pos);
    this.sky.setFxBloomActive(!!this.minghuShow.active || this.chaoranFireworks.active);
    this.sky.invalidateShadow();
    this.sky.update(0.016, this.player.pos);
    this.renderer.info.reset();
    this.sky.render();
  }

  getPerfStats(): PerfStats {
    const avgMs = this.renderTimings.averageMs;
    const mem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory;
    const vegStats = this.vegetation?.getStats?.();
    return {
      fps: avgMs > 0.1 ? Math.round(1000 / avgMs) : 0,
      frameMs: +avgMs.toFixed(1),
      p95Ms: +this.renderTimings.getP95Ms().toFixed(1),
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      programs: this.renderer.info.programs?.length ?? 0,
      quality: this.quality,
      bloomActive: !!(this.sky as unknown as { isBloomActive?: () => boolean }).isBloomActive?.(),
      visibleTrees: vegStats?.visibleTrees ?? vegStats?.totalTrees ?? 0,
      jsHeapMB: mem?.usedJSHeapSize ? +(mem.usedJSHeapSize / (1024 * 1024)).toFixed(1) : null,
    };
  }

  private releasePointerLock() {
    if (this.renderer && this.platform.isPointerLocked?.(this.renderer.domElement)) {
      this.platform.exitPointerLock?.();
    }
  }

  setInputBlocked(blocked: boolean) {
    this.inputBlocked = blocked;
    if (blocked) {
      this.inputController?.resetTransient();
      this.clearVirtualInputs();
      this.releasePointerLock();
    }
  }

  setQuality(level: GraphicsQuality) {
    this.quality = level;
    this.dynamicDprScale = 1.0;
    this.dprGovernorAcc = 0;
    this.applyQualitySettings(level);
    this.bgm.playUiClick();
    const label =
      level === 'low'
        ? '流畅节能'
        : level === 'medium'
          ? '均衡高清'
          : level === 'ultra'
            ? '极致原画'
            : '臻享超清';
    this.callbacks.onNotice?.('画质切换', `已切换至「${label}」画质`);
    this.emitHud();
  }

  private isFlightRenderingActive() {
    return !!(
      !!this.player?.flying ||
      this.room?.currentPassengerVehicle === 'heli'
    );
  }

  private getPixelRatioCap(level: GraphicsQuality, isFlying: boolean) {
    const base = !isFlying
      ? level === 'low'
        ? 1.15
        : level === 'medium'
          ? 1.55
          : level === 'ultra'
            ? 2.5
            : 2.0
      : level === 'low'
        ? 1.0
        : level === 'medium'
          ? 1.3
          : level === 'ultra'
            ? 2.0
            : 1.65;
    const scaled = level === 'low' ? base : Math.max(1.25, base * this.dynamicDprScale);
    return Number(scaled.toFixed(2));
  }

  private syncFlightQuality(forceApplyDpr = false) {
    const isFlying = this.isFlightRenderingActive();
    if (!forceApplyDpr && isFlying === this.flightRenderingActive) return;
    this.flightRenderingActive = isFlying;
    this.renderer.setPixelRatio(Math.min(
      this.platform.getDevicePixelRatio(),
      this.getPixelRatioCap(this.quality, isFlying),
    ));
    this.resize();
  }

  private updateDynamicQualityGovernor(dt: number, now: number) {
    if (this.quality === 'low' || this.loopTimings.sampleCount < 24) return;
    this.dprGovernorAcc += dt;
    if (this.dprGovernorAcc < 1.6) return;
    this.dprGovernorAcc = 0;
    const avgMs = this.loopTimings.averageMs;
    let nextScale = this.dynamicDprScale;
    // 若仅在静默待机降帧（30fps）期间则不触发画质缩放
    if (this.getRenderIntervalMs(now) > 20) return;
    if (avgMs > 23.5 && this.dynamicDprScale > 0.84) {
      nextScale = Math.max(0.84, Number((this.dynamicDprScale - 0.08).toFixed(2)));
    } else if (avgMs < 15.6 && this.dynamicDprScale < 1.0) {
      nextScale = Math.min(1.0, Number((this.dynamicDprScale + 0.08).toFixed(2)));
    }
    if (nextScale !== this.dynamicDprScale) {
      this.dynamicDprScale = nextScale;
      this.syncFlightQuality(true);
    }
  }

  private applyQualitySettings(level: GraphicsQuality) {
    this.effectiveQuality = level;
    this.flightRenderingActive = this.isFlightRenderingActive();
    const maxDpr = this.getPixelRatioCap(level, this.flightRenderingActive);
    this.renderer.setPixelRatio(Math.min(this.platform.getDevicePixelRatio(), maxDpr));
    this.world.viewRadius = level === 'low' ? 3 : level === 'medium' ? 4 : level === 'ultra' ? 6 : 5;
    this.vegetation.setQuality(level);
    this.water.setQuality?.(level);
    this.sky.setQuality?.(level);
    this.weather?.setQuality?.(level);
    this.updateStaticBatchCulling(this.player.pos, true);
    this.resize();
  }

  setSkin(skinId: SkinId) {
    this.skinId = skinId;
    applySkinToPlayer(this.player, SKIN_MAP[skinId]);
    this.bgm.playUiClick();
    this.callbacks.onNotice?.('换装成功', `已穿戴「${SKIN_MAP[skinId].name}」`);
    this.emitHud();
  }

  private syncArmedCameraState() {
    const isArmed = this.combat.weaponId !== null;
    const wasArmed = !!this.player.armed;
    this.player.armed = isArmed;
    // 刚拔枪（或从放烟花仰视切入对战）时自动将俯角/大仰角回正到平视水平线，方便即刻锁敌开火！
    if (isArmed && !wasArmed) {
      const pitch = this.player.camPitch ?? 0;
      if (pitch > 0.14 || pitch < -0.16) {
        this.player.camPitch = 0.04;
      }
    }
  }

  /**
   * 统一跨玩法状态切换协调器：确保棋牌桌、巡游镜头、闲坐、随身烟花与对战武器之间切换零残留、来去自如
   */
  private prepareModeTransition(enteringCombat: boolean) {
    if (this.huxinArena.stage !== 'idle') {
      this.leaveHuxinMagicArena();
      this.callbacks.onCloseMagicArena?.();
    }
    if (this.director.active) {
      this.director.stopTour();
    }
    if (this.dialogueActive) {
      this.dialogueActive = false;
      this.callbacks.onCloseDivination?.();
    }
    if (enteringCombat) {
      if (this.fireworkId !== null) {
        this.setFireworkTool(null, true);
      }
      if (this.player.sittingSeat) {
        if (typeof this.player._standUpFromSeat === 'function') {
          this.player._standUpFromSeat(false);
        } else {
          this.player.sittingSeat = null;
        }
      }
      if (this.player.activeEmote) {
        this.player.activeEmote = null;
        this.player.emoteTimer = 0;
      }
      const targetWeapon = this.combat.weaponId ?? this.lastCombatWeaponId ?? 'spring_blaster';
      this.setWeapon(targetWeapon, true);
      const pitch = this.player.camPitch ?? 0;
      if (pitch > 0.14 || pitch < -0.16) {
        this.player.camPitch = 0.04;
      }
    }
  }

  setWeapon(weaponId: EquippedWeaponId, silent = false) {
    if (weaponId !== null) {
      this.lastCombatWeaponId = weaponId;
    }
    this.combat.setWeapon(weaponId);
    if (weaponId !== null && this.fireworkId !== null) {
      this.setFireworkTool(null, true);
    }
    if (weaponId === null) {
      this.inputController?.clearMouseAutoFire();
      this.virtualFire = false;
      this.lastAimTargetId = null;
      this.releasePointerLock();
    }
    this.syncArmedCameraState();
    if (!silent) {
      this.bgm.playUiClick();
    }
    this.emitHud(true);
  }

  /** 一键拔出上次使用的趁手兵器（在游乐场、自由漫游或放烟花时皆可秒切进入战斗态） */
  equipPreferredWeapon(): WeaponId {
    this.boundUnlockAudio();
    if (this.fireworkId !== null) {
      this.setFireworkTool(null, true);
    }
    const target = this.combat.weaponId ?? this.lastCombatWeaponId ?? 'spring_blaster';
    this.setWeapon(target);
    return target;
  }

  /** 循环秒切已解锁武器列表（单手轮盘快捷切枪） */
  cycleWeapon(unlockedList?: readonly WeaponId[]): WeaponId {
    this.boundUnlockAudio();
    const pool: readonly WeaponId[] =
      unlockedList && unlockedList.length > 0
        ? unlockedList
        : (['spring_blaster', 'lotus_mortar', 'quehua_bow'] as const);
    if (this.combat.weaponId === null) {
      const preferred = pool.includes(this.lastCombatWeaponId) ? this.lastCombatWeaponId : pool[0];
      this.setWeapon(preferred);
      return preferred;
    }
    const curIdx = pool.indexOf(this.combat.weaponId);
    const next = pool[(curIdx + 1) % pool.length];
    this.setWeapon(next);
    return next;
  }

  /**
   * 装备或收起随身烟花道具（加特林 / 仙女棒 / 高空礼花筒 / 地面喷泉），独立于战斗武器
   */
  setFireworkTool(toolId: EquippedFireworkId, silent = false) {
    const prevTool = this.fireworkId;
    if (toolId !== null) {
      if (this.combat.weaponId !== null) {
        this.combat.setWeapon(null);
        this.syncArmedCameraState();
        this.releasePointerLock();
      }
      // 初次拿出烟花时自动温和抬高仰角，方便直接欣赏升空与绽放夜空
      if (prevTool === null && (this.player.camPitch ?? 0.14) > -0.24) {
        this.player.camPitch = toolId === 'fountain' ? -0.14 : -0.36;
      }
    } else if (prevTool !== null && (this.player.camPitch ?? 0) < -0.25) {
      this.player.camPitch = 0.08;
    }
    this.fireworkId = toolId;
    this.player.fireworkId = toolId;
    this.fireworkCooldown = 0;
    if (toolId === null) {
      this.inputController?.clearMouseAutoFire();
      this.virtualFire = false;
      this.player.fireworkFiring = false;
      this.sparklerBurnSec = 0;
    }

    // 替换角色右手挂点 3D 烟花模型并缓存枪口/尖端节点（避免每帧 getObjectByName 遍历）
    this.fireworkTipAnchor = null;
    const holder = this.player.fireworkHolder;
    if (holder) {
      while (holder.children.length > 0) {
        holder.remove(holder.children[0]);
      }
      if (toolId) {
        const mesh = createFireworkToolMesh(toolId);
        holder.add(mesh);
        this.fireworkTipAnchor = (mesh.userData.tipAnchor as THREE.Object3D | undefined) ?? mesh.getObjectByName('tipAnchor') ?? null;
      }
    }

    if (toolId === 'sparkler') {
      this.sparklerBurnSec = 18.0;
    }

    if (!silent) {
      this.bgm.playUiClick();
      if (toolId) {
        const cfg = FIREWORK_TOOL_MAP[toolId];
        this.callbacks.onNotice?.(`${cfg.icon} 已手持「${cfg.name}」`, cfg.description);
      } else {
        this.callbacks.onNotice?.('随身烟花', '已收起手持烟花');
      }
    }
    this.emitHud(true);
  }

  /** 循环切换 4 款随身烟花（未装备时直接拿出加特林烟花！） */
  cycleFireworkTool(allowStow = false) {
    this.boundUnlockAudio();
    const ids = FIREWORK_TOOLS.map((t) => t.id);
    if (!this.fireworkId) {
      this.setFireworkTool(ids[0]);
      return;
    }
    const idx = ids.indexOf(this.fireworkId);
    if (allowStow && idx === ids.length - 1) {
      this.setFireworkTool(null);
      return;
    }
    this.setFireworkTool(ids[(idx + 1) % ids.length]);
  }

  /** 触发当前手持烟花（全图任意楼顶/湖畔/船上/草地皆可自由燃放，并同步广播给联机好友） */
  fireHandheldFirework() {
    if (!this.fireworkId) return;
    const cfg = FIREWORK_TOOL_MAP[this.fireworkId];
    if (this.fireworkCooldown > 0) return;
    this.boundUnlockAudio();
    this.fireworkCooldown = cfg.cooldownSec;

    this.camera.getWorldDirection(this._tmpCamDir);
    let dx = this._tmpCamDir.x;
    let dy = this._tmpCamDir.y;
    let dz = this._tmpCamDir.z;
    // 略微朝向天空抬高，确保无论平视还是仰望都能落入视野正上方最佳绽放区
    if (this.fireworkId === 'gatling' || this.fireworkId === 'mortar') {
      dy = Math.max(0.2, dy + 0.12);
    }

    // 步行或坐着放烟花时面向瞄准方向
    if (!this.player.inCar && !this.player.inHeli && !this.player.ridingBus && !this.player.ridingCruise && !this.localRideId) {
      const aimYaw = Math.atan2(dx, dz);
      this.player.yaw = aimYaw;
      this.player.root.rotation.y = aimYaw;
      this.player.root.updateMatrixWorld(true);
    }

    let ox = this.player.pos.x;
    let oy = this.player.pos.y + 1.35;
    let oz = this.player.pos.z;
    const tipObj = this.fireworkTipAnchor;
    if (tipObj && this.player.fireworkHolder?.visible) {
      tipObj.getWorldPosition(this._tmpFwTip);
      ox = this._tmpFwTip.x;
      oy = this._tmpFwTip.y;
      oz = this._tmpFwTip.z;
    }

    if (this.fireworkId === 'fountain') {
      // 在脚前方 1.6m 放置地面/楼顶喷泉礼花
      const fx = Math.sin(this.player.yaw);
      const fz = Math.cos(this.player.yaw);
      ox = this.player.pos.x + fx * 1.6;
      oy = this.player.pos.y;
      oz = this.player.pos.z + fz * 1.6;
      dx = 0;
      dy = 1;
      dz = 0;
    } else if (this.fireworkId === 'sparkler') {
      this.sparklerBurnSec = 18.0;
    }

    const seed = (this.fireworkCastSeq++ * 17 + ((this.elapsed * 100) | 0)) & 0xffff;
    this.handheldFireworks.cast(this.fireworkId, ox, oy, oz, dx, dy, dz, seed, true);
    if (this.room.active) {
      this.room.sendFireworkCast(this.fireworkId, ox, oy, oz, dx, dy, dz, seed);
    }
    if (this.fireworkId === 'gatling') {
      this.camShake = Math.max(this.camShake, 0.032);
      this.platform.vibrate?.(6);
    } else if (this.fireworkId === 'mortar') {
      this.camShake = Math.max(this.camShake, 0.09);
      this.platform.vibrate?.(14);
    }
  }

  /** 随处坐下/起身（任意楼顶、亭台、桥面或草地皆可原地坐下看风景、聊天、放烟花！） */
  toggleSitAnywhere() {
    this.boundUnlockAudio();
    if (this.player.inCar) {
      this.resetCar();
      return;
    }
    const wasSitting = !!this.player.sittingSeat;
    const sat = this.player.toggleSitAnywhere?.();
    if (!wasSitting && !sat) {
      this.callbacks.onNotice?.('当前不可坐下', '请先回到陆地步行状态再席地而坐');
      return;
    }
    this.bgm.playUiClick();
    if (sat) {
      this.callbacks.onNotice?.('随处赏景', '已席地而坐，可继续发头顶聊天或放随身烟花！');
    }
    this.emitHud(true);
  }

  /** 触发动作道具面板中的姿态与互动动作（坐下 / 挥手 / 欢呼 / 鼓掌 / 静心打坐） */
  triggerPlayerAction(actionId: PlayerActionId) {
    this.boundUnlockAudio();
    if (actionId === 'sit') {
      this.toggleSitAnywhere();
      return;
    }
    const wasSame = this.player.activeEmote === actionId;
    const active: EmoteId | null = this.player.triggerEmote?.(actionId) ?? null;
    if (!wasSame && !active) {
      this.callbacks.onNotice?.('当前不可做动作', '请先回到陆地步行状态再使用社交动作');
      return;
    }
    this.bgm.playUiClick();
    const meta = PLAYER_ACTION_MAP[actionId];
    if (active && meta) {
      this.callbacks.onNotice?.(`${meta.icon} ${meta.name}`, meta.description);
    }
    this.emitHud(true);
  }

  /** 一键传送到精选楼顶/高台观景机位 */
  teleportToRooftop(viewpointId: string) {
    const vp = ROOFTOP_VIEWPOINTS.find((v) => v.id === viewpointId);
    if (!vp) return;
    if (this.localRideId) this.leavePublicRide();
    this.director.stopTour();
    this.player._clearVehicles?.();
    this.player.sittingSeat = null;
    this.player.swimming = false;
    this.player.velX = 0;
    this.player.velY = 0;
    this.player.velZ = 0;
    this.player.pos.set(vp.x, vp.y, vp.z);
    this.player.yaw = vp.yaw;
    this.player.camYaw = vp.yaw + Math.PI;
    this.player.camPitch = 0.08;
    this.world.primeAround(vp.x, vp.z, 2);
    this.bgm.playUiClick();
    this.callbacks.onNotice?.(`🌌 已登顶「${vp.name}」`, `${vp.subtitle} · 切出烟花或坐下聊聊天吧！`);
    this.emitHud(true);
  }

  /** 靠近湖心亭星核玉台或通过快捷入口一键入座，直接切入「湖心亭 3D 桌面全景赏景对弈视角」 */
  enterHuxinMagicArena(autoTeleport = false) {
    this.boundUnlockAudio();
    if (this.localRideId) this.leavePublicRide();
    this.director.stopTour();
    if (this.combat.weaponId !== null) {
      this.setWeapon(null);
    }
    if (this.fireworkId !== null) {
      this.setFireworkTool(null, true);
    }
    if (autoTeleport) {
      this.player._clearVehicles?.();
      this.player.swimming = false;
      this.world.primeAround(HUXIN_ARENA_CENTER.x, HUXIN_ARENA_CENTER.z, 2);
    }
    const seatIdx = 0;
    const seat = this.huxinArena.getSeatPose(seatIdx);
    this.player.velX = 0;
    this.player.velY = 0;
    this.player.velZ = 0;
    this.player.pos.set(seat.x, seat.y, seat.z);
    this.player.yaw = seat.yaw;
    this.player.camYaw = seat.yaw + Math.PI;
    this.player.camPitch = 0.16;
    this.player.sittingSeat = {
      id: `huxin_arena_seat_${seatIdx}`,
      type: 'rooftop',
      label: '湖心亭星核雅座',
      x: seat.x,
      y: seat.y,
      z: seat.z,
      yaw: seat.yaw,
    };
    this.player.sitGraceTimer = 0.4;
    if (this.player.root) this.player.root.visible = true;
    this.huxinArena.enterTableSession(this.camera.position);
    if (this.room.active) {
      this.room.claimTableSeat();
    } else {
      this.huxinArena.setMultiplayerContext(null);
    }
    if (this.player.tuanMesh) {
      this.player.tuanMesh.visible = !this.huxinArena.shouldHideLocalAvatarBody();
    }
    this.bgm.playUiClick();
    this.callbacks.onOpenMagicArena?.();
    this.emitHud(true);
  }

  /** 不入座自由近景围观湖心亭正在进行的 3D 棋局（所有圆凳角色完整可见，支持发头顶冒泡弹幕！） */
  enterHuxinSpectator() {
    if (!this.huxinArena.hasActiveTableGame) {
      this.enterHuxinMagicArena(false);
      return;
    }
    this.boundUnlockAudio();
    this.director.stopTour();
    if (this.player.root) this.player.root.visible = true;
    if (this.player.tuanMesh) this.player.tuanMesh.visible = true;
    this.huxinArena.enterSpectatorSession(this.camera.position);
    this.bgm.playUiClick();
    this.callbacks.onOpenMagicArena?.();
    this.emitHud(true);
  }

  leaveHuxinMagicArena() {
    if (this.player.root) this.player.root.visible = true;
    if (this.player.tuanMesh) this.player.tuanMesh.visible = true;
    this.huxinArena.cancelPointerCardDrag();
    this.renderer.domElement.style.cursor = '';
    this.inputController?.resetTabletopGesture();
    if (this.room.active) {
      this.room.leaveTableSeat();
    }
    this.huxinArena.leaveTableSession(this.room.active);
    if (this.player.sittingSeat?.id?.startsWith?.('huxin_arena_seat_')) {
      this.player.sittingSeat = null;
      this.player.velY = 3.2;
      this.player.onGround = false;
    }
    this.arenaSweepCamTimer = 0;
    this.emitHud(true);
  }

  selectMagicCubeGame(kind: BoardGameKind) {
    this.boundUnlockAudio();
    this.bgm.playUiClick();
    this.huxinArena.selectCubeGame(kind);
  }

  launchMagicArenaGame(kind: BoardGameKind) {
    this.boundUnlockAudio();
    if (this.room.active && !this.room.isHostAuthority) {
      this.huxinArena.selectCubeGame(kind);
      this.room.requestTableLaunch(kind);
      return;
    }
    this.huxinArena.launchGameOnTable(kind);
    this.callbacks.onIslandThemeChanged?.(kind);
    if (this.room.active) {
      this.room.requestTableLaunch(kind);
      this.room.requestIslandTheme(kind);
    }
    const meta = BOARD_GAME_MAP[kind];
    this.callbacks.onNotice?.(`✨ 湖心岛流光变身 · ${meta.themeTitle}`, meta.themeSubtitle);
  }

  openMagicCubeSelector() {
    this.boundUnlockAudio();
    this.bgm.playUiClick();
    this.huxinArena.openCubeSelector();
    if (this.room.active && this.room.isHostAuthority) {
      this.room.pushHostTableState(null, null);
    }
  }

  useTabletopCameraControl() {
    this.boundUnlockAudio();
    this.bgm.playUiClick();
    this.huxinArena.useTabletopCameraControl();
  }

  toggleTabletopSettlement() {
    this.boundUnlockAudio();
    this.bgm.playUiClick();
    this.huxinArena.toggleSettlementPlaque();
  }

  performTabletopAction(action: string, payload?: unknown) {
    this.boundUnlockAudio();
    this.bgm.playUiClick();
    this.huxinArena.performGameAction(action, payload);
  }

  getTabletopHudSnapshot(): TabletopHudSnapshot {
    return this.huxinArena.getHudSnapshot();
  }

  /** 触发湖心岛全岛 3D 流光扫过魔法变身（同时广播给联机全房间） */
  triggerIslandMagicTransform(theme: BoardGameKind | null) {
    this.boundUnlockAudio();
    this.huxinArena.triggerTransform(theme, true);
    if (this.huxinArena.stage === 'idle') {
      this.arenaSweepCamTimer = 1.45;
    }
    this.callbacks.onIslandThemeChanged?.(theme);
    if (this.room.active) {
      this.room.requestIslandTheme(theme);
    }
    if (theme) {
      const meta = BOARD_GAME_MAP[theme];
      this.callbacks.onNotice?.(`✨ 湖心岛流光变身 · ${meta.themeTitle}`, meta.themeSubtitle);
    } else {
      this.callbacks.onNotice?.('湖心岛', '星辉回扫，湖心岛恢复静谧湖心亭原景');
    }
  }

  getActiveIslandTheme(): BoardGameKind | null {
    return this.huxinArena.activeTheme;
  }

  /** 一键切换至浪漫星夜模式（方便白日放烟花时一键赏夜空） */
  switchToNightView() {
    this.boundUnlockAudio();
    this.sky.setMode('evening');
    this.sky.setChaoranLit(true);
    this.syncSpringLakeSteam();
    this.syncBgmScene();
    this.bgm.playUiClick();
    this.callbacks.onNotice?.('夜游大明湖', '已切换至戌亥华灯，快放一场璀璨烟花吧！');
    this.emitHud(true);
  }

  /** 计算屏幕正中央准星射线落点及实时锁定的目标信息（供开火与 HUD 动态准星共用） */
  private resolveAimRaycast(): { point: THREE.Vector3; target: AimTargetInfo | null } | null {
    if (this.combat.weaponId === null) return null;
    const weapon = WEAPON_MAP[this.combat.weaponId];
    this.camera.getWorldDirection(this._tmpCamDir);
    const camPos = this.camera.position;
    let aimDist = weapon.maxRange;
    const endX = camPos.x + this._tmpCamDir.x * aimDist;
    const endY = camPos.y + this._tmpCamDir.y * aimDist;
    const endZ = camPos.z + this._tmpCamDir.z * aimDist;

    const wallHit = this.collider.raycastSolid(camPos.x, camPos.y, camPos.z, endX, endY, endZ, 0.55);
    // 越肩视角下忽略位于相机与主角之间的近距离遮挡，防止准星反向锁死到主角身后！
    const minAimHitDist = camPos.distanceTo(this.player.pos) + 0.85;
    if (wallHit && wallHit.dist > minAimHitDist) {
      aimDist = Math.min(aimDist, wallHit.dist);
    }
    this._tmpAimTarget.copy(camPos).addScaledVector(this._tmpCamDir, aimDist);

    const candidates: AimCandidate[] = this.combat.getAimCandidates();
    if (this.room.active && (this.room.isCombatMatch || this.combat.weaponId !== null)) {
      const netCandidates = this.remotePlayers.getAimCandidates(
        this.room.localTeam,
        this.room.currentRoomMode,
        this.combat.weaponId !== null,
      );
      for (let i = 0; i < netCandidates.length; i++) {
        candidates.push(netCandidates[i]);
      }
    }

    const locked = selectBestAimTarget({
      rayOrigin: camPos,
      rayDir: this._tmpCamDir,
      maxRange: aimDist,
      candidates,
      mode: this.combat.mode,
      isMultiplayerCombat: this.room.isCombatMatch || (this.room.active && this.combat.weaponId !== null),
      isTouch: this.inputController?.getLastPointerType() === 'touch' || this.platform.isMobileViewport(),
      previousTargetId: this.lastAimTargetId,
      collider: this.collider,
    });
    this.lastAimTargetId = locked?.id ?? null;

    if (locked) {
      this._tmpAimTarget.set(locked.x, locked.y, locked.z);
      return {
        point: this._tmpAimTarget,
        target: {
          kind: locked.kind,
          name: locked.name,
          distance: Math.round(this.player.pos.distanceTo(this._tmpAimTarget)),
          hpRatio: locked.hpRatio,
        },
      };
    }
    return { point: this._tmpAimTarget, target: null };
  }

  fireWeapon() {
    if (this.combat.weaponId === null) return;
    if (this.room.isCombatMatch && !this.room.currentAlive) return;
    // 对战模式下主驾专心驾驶不可开枪；副驾/舱门乘客可 360° 自由开火！
    const isDriver = !this.room.currentPassengerOf && (this.player.inCar || this.player.inHeli || this.player.inBoat);
    if (this.room.isCombatMatch && isDriver) {
      const now = performance.now();
      if (now - this.lastDriverFireTipAt > 2500) {
        this.lastDriverFireTipAt = now;
        this.callbacks.onNotice?.('载具分工', '对战中主驾需专心驾驶，副驾/乘客可 360° 自由开火！');
      }
      return;
    }
    if (this.combat.cooldown > 0) return;
    this.boundUnlockAudio();

    const weapon = WEAPON_MAP[this.combat.weaponId];
    const aimResult = this.resolveAimRaycast();
    if (!aimResult) return;

    // 先确定真实枪口位置，再求低抛弹道，避免近距离目标出现视差与重力补偿偏移。
    const provisional = computeBallisticAimDirection({
      origin: { x: this.player.pos.x, y: this.player.pos.y + 1.45, z: this.player.pos.z },
      target: this._tmpAimTarget,
      projectileSpeed: weapon.projectileSpeed,
      gravity: 0,
    });
    const provisionalYaw = Math.atan2(provisional.x, provisional.z);
    this._tmpMuzzle.set(
      this.player.pos.x + Math.sin(provisionalYaw) * 0.55,
      this.player.pos.y + 1.42,
      this.player.pos.z + Math.cos(provisionalYaw) * 0.55,
    );
    const launchDir = computeBallisticAimDirection({
      origin: this._tmpMuzzle,
      target: this._tmpAimTarget,
      projectileSpeed: weapon.projectileSpeed,
      gravity: weapon.gravity,
    });
    this._tmpAimDir.set(launchDir.x, launchDir.y, launchDir.z).normalize();
    const fireYaw = Math.atan2(this._tmpAimDir.x, this._tmpAimDir.z);
    const firePitch = Math.asin(THREE.MathUtils.clamp(this._tmpAimDir.y, -0.92, 0.92));

    // 步行/游泳/划船/跳伞开火时自动面向准星方向（不再往侧面盲射）
    if (!this.player.inCar && !this.player.inHeli && !this.player.ridingBus && !this.player.ridingCruise && !this.localRideId) {
      this.player.yaw = fireYaw;
      this.player.root.rotation.y = fireYaw;
    }

    const fired = this.combat.firePlayer(this.player.pos, fireYaw, firePitch, this._tmpAimDir);
    if (fired) {
      this.camShake = Math.max(
        this.camShake,
        weapon.id === 'lotus_mortar' ? 0.14 : weapon.id === 'quehua_bow' ? 0.08 : 0.04,
      );
      this.platform.vibrate?.(weapon.id === 'lotus_mortar' ? 16 : 8);
      if (this.room.active && this.combat.weaponId) {
        this.room.sendFire(this.player.pos.x, this.player.pos.y, this.player.pos.z, fireYaw, this.combat.weaponId, firePitch);
      }
    }
  }

  private getLocalNetState(): LocalPlayerNetState {
    return {
      x: this.player.pos.x,
      y: this.player.pos.y,
      z: this.player.pos.z,
      yaw: this.player.yaw,
      vehicle: this.getVehicleMode(),
      boatStyle: this.player.boatStyle ?? 'rowboat',
      skinId: this.skinId,
      weaponId: this.combat.weaponId,
      lastWeaponId: this.lastCombatWeaponId,
      fireworkId: this.fireworkId,
      sitting: !!this.player.sittingSeat,
      emote: (this.player.activeEmote as EmoteId | null) ?? null,
    };
  }

  createMultiplayerRoom(hostName: string) {
    this.boundUnlockAudio();
    this.room.createRoom(hostName, this.getLocalNetState());
  }

  joinMultiplayerRoom(roomCode: string, playerName: string) {
    this.boundUnlockAudio();
    this.room.joinRoom(roomCode, playerName, this.getLocalNetState());
  }

  leaveMultiplayerRoom() {
    this.remoteTargetSimTime = null;
    this.room.leaveRoom(true);
    this.huxinArena.setMultiplayerContext(null);
    if (this.huxinArena.stage === 'idle' && this.huxinArena.hasActiveTableGame) {
      this.huxinArena.clearTableGame();
    }
    this.remotePlayers.clear();
    this.syncBgmScene();
    this.emitHud(true);
  }

  updateRoomConfig(patch: Partial<RoomConfig>) {
    this.room.updateConfig(patch);
  }

  switchRoomTeam(team: TeamId) {
    this.room.switchTeam(team);
  }

  startMultiplayerMatch() {
    this.boundUnlockAudio();
    this.room.startMatch();
  }

  /**
   * 统一自由文字聊天入口（单机 & 联机通用）：
   * - 发送后立即从自己角色头顶冒出 3D 气泡
   * - 联机时自动通过 P2P 广播给房间内全员头顶同步显示！
   */
  sendChatMessage(text: string, senderName = '我') {
    const clean = text.trim().slice(0, 36);
    if (!clean) return;
    this.boundUnlockAudio();
    this.bgm.playUiClick();
    if (this.room.active) {
      this.room.sendQuickChat(clean);
      return;
    }
    this.localChatBubble.push(clean);
    this.callbacks.onChatBubble?.({
      id: 900000 + this.localChatSeq++,
      senderId: 'local_solo',
      senderName: senderName.trim() || '我',
      text: clean,
      team: 'none',
      timestamp: Date.now(),
    });
  }

  sendQuickChat(text: string, senderName = '我') {
    this.sendChatMessage(text, senderName);
  }

  teleportToPlayer(playerId: string) {
    if (this.room.isCombatMatch) {
      this.callbacks.onNotice?.('对战公平', '联机对战进行中不可瞬移传送，请徒步或驾车驰援！');
      return;
    }
    const pos = this.remotePlayers.getPlayerPosition(playerId);
    if (!pos) return;
    if (this.localRideId) this.leavePublicRide();
    this.director.stopTour();
    this.player.teleport(pos.x + 3.2, pos.z + 3.2, this.player.yaw);
    this.world.primeAround(pos.x, pos.z, 2);
    this.bgm.playUiClick();
    this.callbacks.onNotice?.('好友传送', '已瞬间闪现到好友身边！');
  }

  setGameMode(mode: GameMode) {
    this.boundUnlockAudio();
    this.lastInteractionAt = this.platform.now();
    this.combat.setMode(mode, this.player.pos.x, this.player.pos.z);
    if (mode !== 'roam') {
      this.prepareModeTransition(true);
    } else {
      this.prepareModeTransition(false);
      this.setWeapon(null, true);
    }
    this.syncBgmScene();
    const modeName =
      mode === 'roam'
        ? '自由漫游（随时可拔枪切磋或赏景）'
        : mode === 'hunt'
          ? '趣味打鸟抓鱼'
          : mode === 'practice_solo'
            ? '单排觉醒试炼（6名游侠靶）'
            : '4v4 阵营团战演练';
    this.callbacks.onNotice?.('模式切换', `当前模式：${modeName}`);
    this.emitHud();
  }

  private getLivingActivity(): LivingActivityState {
    const period = normalizeTimePeriod(this.sky?.mode) ?? 'morning';
    return resolveLivingActivity(period, this.weatherKey);
  }

  private applyFestivalMoonAndOverlay(festival: FestivalKey) {
    this.festivalKey = festival;
    this.festivals?.setFestival(festival);
    const isMidAutumn = festival === 'mid_autumn';
    this.sky?.syncAstronomy({
      season: SEASONS[this.seasonIdx],
      liveAstronomy: this.liveEnvironment && !this.manualMoonPhase && !isMidAutumn,
      manualMoonPhase: isMidAutumn ? 'full' : this.manualMoonPhase,
      moonScaleBoost: isMidAutumn ? 1.55 : 1.0,
      moonWarmTint: isMidAutumn ? 0.72 : 0.0,
    });
  }

  /**
   * 济南大明湖恒温泉水冬季不结冰，仅随冬日昼夜与降雪温差在湖面低空升腾漂浮氤氲水汽
   */
  private syncSpringLakeSteam() {
    if (!this.water?.uniforms) return;
    const season = SEASONS[this.seasonIdx];
    const mode = normalizeTimePeriod(this.sky?.mode) ?? 'morning';
    let steam = 0.0;
    if (season === 'winter') {
      const byMode: Record<TimePeriodKey, number> = {
        dawn: 0.85,
        morning: 0.48,
        noon: 0.26,
        sunset: 0.56,
        evening: 0.68,
        midnight: 0.76,
      };
      steam = byMode[mode];
      if (this.weatherKey === 'light_snow') steam = Math.min(1.0, steam + 0.18);
      else if (this.weatherKey === 'heavy_snow') steam = Math.min(1.0, steam + 0.34);
    } else if (season === 'spring' && (mode === 'dawn' || this.weatherKey === 'light_rain')) {
      steam = 0.26;
    }
    this.water.uniforms.uSteamFactor.value = steam;
    this.weather?.setSteamIntensity?.(steam);
  }

  private applySeasonSnow(season: SeasonKey) {
    const isWinter = season === 'winter';
    // 大明湖由众泉汇流，四季永不结冰，只为冬季岸上古建披雪与开启湖面暖泉水汽
    this.syncSpringLakeSteam();
    if (isWinter) {
      ensureSnowMeshesBuilt(this.snowMeshes);
      if (!this.snowCapsBatched && this.coreRefs?.districtGroup) {
        this.snowCapsBatched = true;
        bakeSnowCapBatches(this.coreRefs.districtGroup, this.snowMeshes, 256);
      }
    }
    for (const sm of this.snowMeshes) sm.visible = isWinter;
    this.surveyLandmarks?.setWinter(isWinter);
  }

  setSeason(season: SeasonKey, opts?: { keepPreset?: boolean; keepWeather?: boolean }): SeasonKey {
    const idx = SEASONS.indexOf(season);
    if (idx < 0) return SEASONS[this.seasonIdx];
    this.seasonIdx = idx;
    if (!opts?.keepPreset) {
      this.activeScenePresetId = null;
      this.liveEnvironment = false;
    }
    if (!opts?.keepWeather) {
      const coerced = resolveWeatherForSeason(season, this.weatherKey);
      if (coerced !== this.weatherKey) {
        this.weatherKey = coerced;
        this.weather.setWeather(coerced);
        this.sky.setWeather(coerced);
        this.sound.setWeather(coerced);
      }
    }
    const palette = SEASON_PALETTES[season];
    if (!palette?.showLotus && this.player.sittingSeat?.type === 'lotus') {
      this.player.sittingSeat = null;
      this.player.velY = 4.2;
      this.player.onGround = false;
    }
    this.world.setSeason(season, this.player.pos.x, this.player.pos.z);
    this.vegetation.setSeason(season);
    this.weather.setSeason(season);
    this.sky.syncAstronomy({ season, liveAstronomy: this.liveEnvironment });
    this.applySeasonSnow(season);
    this.sky.invalidateShadow();
    if (this.renderPaused) this.renderSingleFrame();
    this.emitHud();
    return season;
  }

  cycleSeason(): SeasonKey {
    const nextKey = SEASONS[(this.seasonIdx + 1) % SEASONS.length];
    this.setSeason(nextKey);
    this.bgm.playUiClick();
    return nextKey;
  }

  setTimeMode(mode: TimePeriodKey, opts?: { keepPreset?: boolean }): string {
    if (!opts?.keepPreset) {
      this.activeScenePresetId = null;
      this.liveEnvironment = false;
    }
    this.sky.setMode(mode, { season: SEASONS[this.seasonIdx], preserveLive: this.liveEnvironment });
    const activity = this.getLivingActivity();
    if (!this.chaoranFireworks.active && !this.minghuShow.active) {
      this.sky.setChaoranLit(activity.defaultChaoranLit);
    }
    this.syncSpringLakeSteam();
    this.syncBgmScene();
    if (this.renderPaused) this.renderSingleFrame();
    this.emitHud();
    return this.sky.getModeName();
  }

  cycleTime(): string {
    this.activeScenePresetId = null;
    this.liveEnvironment = false;
    const label = this.sky.cycleMode();
    const activity = this.getLivingActivity();
    if (!this.chaoranFireworks.active && !this.minghuShow.active) {
      this.sky.setChaoranLit(activity.defaultChaoranLit);
    }
    this.syncSpringLakeSteam();
    this.syncBgmScene();
    this.bgm.playUiClick();
    if (this.renderPaused) this.renderSingleFrame();
    this.emitHud();
    return label;
  }

  setWeather(weather: WeatherKey, opts?: { keepPreset?: boolean }): WeatherKey {
    if (!opts?.keepPreset) {
      this.activeScenePresetId = null;
      this.liveEnvironment = false;
    }
    const targetSeason = resolveSeasonForWeather(SEASONS[this.seasonIdx], weather);
    if (targetSeason !== SEASONS[this.seasonIdx]) {
      this.setSeason(targetSeason, { keepPreset: true, keepWeather: true });
    }
    this.weatherKey = weather;
    this.weather.setWeather(weather);
    this.sky.setWeather(weather);
    this.sound.setWeather(weather);
    // 雷雨交加时自然收起烟花秀与明湖秀，贴合真实景区安全规律
    if (weather === 'thunderstorm') {
      if (this.chaoranFireworks.active) this.chaoranFireworks.toggle();
      if (this.minghuShow.active) this.minghuShow.toggle();
    }
    // 湿润青石地面微调（雨天粗糙度微降，增强湿润反光）
    if (this.voxelMat) {
      this.voxelMat.roughness = weather === 'thunderstorm' ? 0.62 : (weather === 'light_rain' ? 0.72 : 0.88);
    }
    this.syncSpringLakeSteam();
    if (this.renderPaused) this.renderSingleFrame();
    this.emitHud();
    return weather;
  }

  cycleWeather(): WeatherKey {
    const idx = WEATHER_ORDER.indexOf(this.weatherKey);
    const next = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
    this.setWeather(next);
    this.bgm.playUiClick();
    return next;
  }

  setFestival(festival: FestivalKey, opts?: { keepPreset?: boolean }): FestivalKey {
    if (!opts?.keepPreset) {
      this.activeScenePresetId = null;
      this.liveEnvironment = false;
    }
    this.applyFestivalMoonAndOverlay(festival);
    if (this.renderPaused) this.renderSingleFrame();
    this.emitHud();
    return festival;
  }

  cycleFestival(): FestivalKey {
    const idx = FESTIVAL_ORDER.indexOf(this.festivalKey);
    const next = FESTIVAL_ORDER[(idx + 1) % FESTIVAL_ORDER.length];
    this.setFestival(next);
    this.bgm.playUiClick();
    return next;
  }

  setMoonPhase(phase: MoonPhaseKey | null, opts?: { keepPreset?: boolean }): void {
    if (!opts?.keepPreset) {
      this.activeScenePresetId = null;
      this.liveEnvironment = false;
    }
    this.manualMoonPhase = phase;
    this.applyFestivalMoonAndOverlay(this.festivalKey);
    if (this.renderPaused) this.renderSingleFrame();
    this.emitHud();
  }

  /** 一键切换「大明湖八景」精华组合预设 */
  applyScenePreset(presetId: string): boolean {
    const preset = SCENE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return false;
    this.activeScenePresetId = preset.id;
    this.liveEnvironment = false;
    this.manualMoonPhase = preset.moonPhase ?? null;

    this.setSeason(preset.season, { keepPreset: true, keepWeather: true });
    this.setTimeMode(preset.timePeriod, { keepPreset: true });
    this.setWeather(preset.weather, { keepPreset: true });
    this.applyFestivalMoonAndOverlay(preset.festival);
    this.sky.setChaoranLit(preset.chaoranLit);
    this.syncSpringLakeSteam();
    this.syncBgmScene();
    this.bgm.playUiClick();
    if (this.renderPaused) this.renderSingleFrame();
    this.callbacks.onNotice?.(`明湖八景 · ${preset.name}`, preset.subtitle);
    this.emitHud(true);
    return true;
  }

  /** 恢复默认「此刻大明湖（Live）」：完全跟随现实日期、济南天文昼夜与真实月相节庆 */
  resetToLiveEnvironment(): void {
    const now = new Date();
    this.activeScenePresetId = null;
    this.liveEnvironment = true;
    this.manualMoonPhase = null;
    const liveSeason = detectCurrentSeason(now);
    const livePeriod = detectCurrentTimePeriod(now);
    const liveFestival = detectCurrentFestival(now);

    this.setSeason(liveSeason, { keepPreset: true, keepWeather: true });
    this.weatherKey = 'clear';
    this.weather.setWeather('clear');
    this.sky.setWeather('clear');
    this.sound.setWeather('clear');
    if (this.voxelMat) this.voxelMat.roughness = 0.88;
    this.sky.setMode(livePeriod, { preserveLive: true, season: liveSeason, date: now });
    this.applyFestivalMoonAndOverlay(liveFestival);
    const activity = this.getLivingActivity();
    this.sky.setChaoranLit(activity.defaultChaoranLit);
    this.syncSpringLakeSteam();
    this.syncBgmScene();
    this.bgm.playUiClick();
    if (this.renderPaused) this.renderSingleFrame();
    this.callbacks.onNotice?.('此刻大明湖', '已同步济南实时天象、月相与四季节气');
    this.emitHud(true);
  }

  getAstronomySnapshot(): JinanAstronomySnapshot | null {
    return (this.sky?.astronomy as JinanAstronomySnapshot | undefined) ?? null;
  }

  toggleChaoranLight(): boolean {
    const next = !this.sky.chaoranLit;
    if (next && this.sky.mode !== 'evening' && this.sky.mode !== 'midnight') {
      this.sky.setMode('evening', { season: SEASONS[this.seasonIdx] });
    }
    this.sky.setChaoranLit(next);
    this.syncSpringLakeSteam();
    this.syncBgmScene();
    this.bgm.playUiClick();
    if (this.renderPaused) this.renderSingleFrame();
    this.callbacks.onNotice?.('超然楼', next ? '华灯初上，超然楼已点亮！' : '已关闭超然楼夜景灯光');
    this.emitHud();
    return next;
  }

  toggleChaoranFireworks(): boolean {
    if (this.room.isCombatMatch && !this.chaoranFireworks.active) {
      this.callbacks.onNotice?.('对战公平', '联机对战进行中不可触发烟花秀瞬移！');
      return false;
    }
    this.boundUnlockAudio();
    const active = this.chaoranFireworks.toggle();
    if (active) {
      this.sky.setMode('evening', { season: SEASONS[this.seasonIdx] });
      this.sky.setChaoranLit(true);
      this.syncSpringLakeSteam();
      if (
        Math.hypot(this.player.pos.x - CHAORAN_FIREWORKS_VIEW.x, this.player.pos.z - CHAORAN_FIREWORKS_VIEW.z) > 150
      ) {
        this.player.teleport(CHAORAN_FIREWORKS_VIEW.x, CHAORAN_FIREWORKS_VIEW.z, CHAORAN_FIREWORKS_VIEW.yaw);
        this.world.primeAround(512, -70, 3);
      }
      // 自动微微仰视并略微拉远镜距，首帧即可把七层超然楼全貌、540无人机大字与高空烟花尽收眼底
      this.player.camPitch = -0.34;
      if (typeof this.player.camDist === 'number') {
        this.player.camDist = Math.max(this.player.camDist, 14);
      }
      this.callbacks.onNotice?.('🎆 东风夜放花千树 · 大明湖烟花秀', '星夜华灯已点亮，更吹落、星如雨！（按 K 开关）');
    }
    this.syncBgmScene();
    this.emitHud();
    return active;
  }

  toggleMinghuShow(): boolean {
    if (this.room.isCombatMatch && !this.minghuShow.active) {
      this.callbacks.onNotice?.('对战公平', '联机对战进行中不可触发明湖秀瞬移！');
      return false;
    }
    const active = this.minghuShow.toggle();
    if (active) {
      this.sky.setMode('evening', { season: SEASONS[this.seasonIdx] });
      this.sky.setChaoranLit(true);
      this.syncSpringLakeSteam();
      if (Math.hypot(this.player.pos.x - MINGHU_SHOW_VIEW.x, this.player.pos.z - MINGHU_SHOW_VIEW.z) > 160) {
        this.player.teleport(MINGHU_SHOW_VIEW.x, MINGHU_SHOW_VIEW.z, MINGHU_SHOW_VIEW.yaw);
        this.world.primeAround(MINGHU_SHOW_VIEW.x, MINGHU_SHOW_VIEW.z + 50, 3);
      }
    }
    this.syncBgmScene();
    this.emitHud();
    return active;
  }

  toggleDirector(): boolean {
    if (this.room.isCombatMatch && !this.director.active) {
      this.callbacks.onNotice?.('对战公平', '联机对战进行中不可开启巡航镜头！');
      return false;
    }
    const active = this.director.toggleTour();
    this.emitHud();
    return active;
  }

  setHomeOrbit(active: boolean) {
    if (active === this.homeOrbit) return;
    this.homeOrbit = active;
    if (active) {
      if (!this.director.active && !this.room.isCombatMatch) {
        this.director.toggleTour();
        this.emitHud();
      }
    } else {
      if (this.director.active) {
        this.director.stopTour();
      }
      if (this.liveEnvironment && !this.initialTimePeriod) {
        const now = new Date();
        const livePeriod = detectCurrentTimePeriod(now);
        this.sky.setMode(livePeriod, { preserveLive: true, season: SEASONS[this.seasonIdx], date: now });
        this.applyFestivalMoonAndOverlay(this.festivalKey);
        const activity = this.getLivingActivity();
        this.sky.setChaoranLit(activity.defaultChaoranLit);
        this.syncSpringLakeSteam();
        this.syncBgmScene();
        this.sky.invalidateShadow();
      } else if (this.initialTimePeriod) {
        this.sky.setMode(this.initialTimePeriod, { season: SEASONS[this.seasonIdx] });
        const activity = this.getLivingActivity();
        this.sky.setChaoranLit(activity.defaultChaoranLit);
        this.syncSpringLakeSteam();
        this.syncBgmScene();
        this.sky.invalidateShadow();
      }
      this.emitHud(true);
    }
  }

  feedFish() {
    this.boundUnlockAudio();
    const res = this.living.dropFood(this.player.pos.x, this.player.pos.z, this.player.yaw);
    if (res.ok) this.sound.playSplash();
    this.callbacks.onNotice?.(res.ok ? '湖畔投喂' : '提示', res.msg);
  }

  capturePostcardImage(): { dataUrl: string; filename: string } {
    this.boundUnlockAudio();
    const dataUrl = capturePostcard({
      renderer: this.renderer,
      renderScene: () => this.sky.render(),
      player: this.player,
      sky: this.sky,
      sound: this.sound,
      createCanvas: (w: number, h: number) => this.platform.createCanvas(w, h),
    });
    const now = new Date();
    const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    return { dataUrl, filename: `大明湖明信片_${dateStr}.png` };
  }

  private clearLocalRideSilent() {
    if (this.localRideId) {
      const localKey = this.room.active ? this.room.currentPlayerId : 'local_solo';
      this.rideRegistry.removeRider(localKey);
      this.localRideId = null;
      this.localRideSeatIndex = -1;
      this.player.clearActiveRide();
    }
  }

  private applyLocalRideState(rideId: string | null, seatIndex: number) {
    if (!rideId || seatIndex < 0) {
      const prevId = this.localRideId;
      const prevSeat = this.localRideSeatIndex;
      this.localRideId = null;
      this.localRideSeatIndex = -1;
      this.player.clearActiveRide();
      if (prevId) {
        const ride = this.rideRegistry.get(prevId);
        if (ride) {
          const exit = ride.getExitPos(Math.max(0, prevSeat), {
            x: this.player.pos.x,
            y: this.player.pos.y,
            z: this.player.pos.z,
          });
          this.player.pos.set(exit.x, exit.y, exit.z);
          if (typeof exit.yaw === 'number') this.player.yaw = exit.yaw;
          this.player.swimming = !!exit.swimming;
          this.player.velX = this.player.velY = this.player.velZ = 0;
        }
      }
      this.emitHud();
      return;
    }
    const ride = this.rideRegistry.get(rideId);
    if (!ride) return;
    const isNewRide = this.localRideId !== rideId;
    this.localRideId = rideId;
    this.localRideSeatIndex = seatIndex;
    this.player.setActiveRide(ride.id, ride.kind, ride.name, seatIndex);
    if (ride.getSeatPose(seatIndex, this.tmpRidePose)) {
      this.player.applyRidePose(this.tmpRidePose, ride.getSpeed?.() ?? 0, this.simTime, 0.016, this.camera, this.sky.nightFactor);
      this.world.primeAround(this.tmpRidePose.x, this.tmpRidePose.z, 2);
    }
    if (isNewRide) {
      if (ride.kind === 'ferris') {
        // 摩天轮默认斜向全景机位，避开塔架立柱俯瞰整片大明湖
        this.player.camYaw = 0.62;
      }
      if (ride.kind === 'slide') {
        this.dingdangAudio.playSlideWhoosh();
      } else if (ride.kind === 'bus') {
        this.dingdangAudio.playTramBell(0.85, true);
        this.dingdangAudio.triggerDingdangJingle(0.9);
      } else {
        this.bgm.playUiClick();
      }
      const seatName = ride.getSeatLabel?.(seatIndex);
      this.callbacks.onNotice?.(
        `已乘坐 · ${ride.name}`,
        seatName ? `当前座位：${seatName}${ride.supportsSeatSwitch ? '（按 Tab 可换座）' : ''}` : '祝你游玩愉快！',
      );
    }
    this.emitHud();
  }

  boardPublicRide(rideId: string, preferredSeat?: number) {
    this.boundUnlockAudio();
    this.director.stopTour();
    if (this.room.active) {
      this.room.requestBoardRide(rideId, preferredSeat);
      return;
    }
    const res = this.rideRegistry.assignRider(
      'local_solo',
      rideId,
      this.player.pos.x,
      this.player.pos.y,
      this.player.pos.z,
      preferredSeat,
    );
    if (!res.ok) {
      this.callbacks.onNotice?.('提示', res.reason);
      return;
    }
    this.applyLocalRideState(rideId, res.seatIndex);
  }

  switchRideSeat() {
    this.boundUnlockAudio();
    if (!this.localRideId) return;
    if (this.room.active) {
      this.room.requestSwitchRideSeat(this.localRideId);
      return;
    }
    const res = this.rideRegistry.switchSeat('local_solo');
    if (!res.ok) {
      this.callbacks.onNotice?.('换座提示', res.reason);
      return;
    }
    this.localRideSeatIndex = res.seatIndex;
    this.player.activeRideSeatIndex = res.seatIndex;
    this.player.fpLookYaw = 0;
    this.player.fpLookPitch = 0;
    this.player._fpQuatInit = false;
    const ride = this.rideRegistry.get(res.rideId);
    const label = ride?.getSeatLabel?.(res.seatIndex) || `${res.seatIndex + 1}号座`;
    this.bgm.playUiClick();
    this.callbacks.onNotice?.('已换座', `切换至「${label}」`);
    this.emitHud();
  }

  leavePublicRide(celebrateSlide = false) {
    if (!this.localRideId) return;
    const prevRideId = this.localRideId;
    if (celebrateSlide) {
      this.sound.playChime();
      for (let k = 0; k < 14; k++) {
        this.player._spawnFx(this.player.pos.x, this.player.pos.y + 0.5, this.player.pos.z, k % 2 ? 0xffd166 : 0xff8fab, 3.0, 0.32);
      }
    }
    if (this.room.active) {
      this.room.requestLeaveRide();
      return;
    }
    this.rideRegistry.removeRider('local_solo');
    this.applyLocalRideState(null, -1);
    if (prevRideId === 'slide_nw') {
      this.autoSlideCooldown = 1.6;
      if (celebrateSlide) {
        this.callbacks.onNotice?.('彩虹滑滑梯', '稳稳滑落软垫，太好玩啦！');
      }
    }
  }

  toggleRideCamera() {
    if (!this.localRideId || this.player.activeRideKind !== 'coaster') return;
    this.player.rideFirstPerson = !this.player.rideFirstPerson;
    this.player.fpLookYaw = 0;
    this.player.fpLookPitch = 0;
    this.player._fpQuatInit = false;
    this.bgm.playUiClick();
    this.callbacks.onNotice?.(
      '过山车视角',
      this.player.rideFirstPerson ? '已切换至【刺激第一人称前排视角】（拖动鼠标可自由环顾！）' : '已切换至【360° 全景追尾视角】',
    );
    this.emitHud();
  }

  ringDingdangBell() {
    this.boundUnlockAudio();
    const targetRideId =
      this.localRideId && this.rideRegistry.get(this.localRideId)?.kind === 'bus'
        ? this.localRideId
        : this.living.findNearbyBus(this.player.pos.x, this.player.pos.z, 25)?.rideId;
    if (!targetRideId) return;
    if (this.room.active) {
      this.room.requestRideAction(targetRideId, 'bell');
    } else {
      this.rideRegistry.get(targetRideId)?.onRideAction?.('bell');
      this.dingdangAudio.playTramBell(0.95, true);
      this.dingdangAudio.triggerDingdangJingle(0.92);
    }
    this.callbacks.onNotice?.('🔔 叮铛摇铃', '泉水叮铛，泉水叮铛响~');
  }

  launchRollerCoaster() {
    this.boundUnlockAudio();
    if (this.localRideId !== 'coaster_nw') return;
    if (this.room.active) {
      this.room.requestRideAction('coaster_nw', 'launch');
    } else {
      this.rideRegistry.get('coaster_nw')?.onRideAction?.('launch');
      this.dingdangAudio.playCoasterClack(true);
      this.callbacks.onNotice?.('过山车发车！', '泉城飞龙全速出发，扶好坐稳！');
    }
  }

  toggleDingdangVoice(): boolean {
    this.boundUnlockAudio();
    const enabled = this.dingdangAudio.toggleVoice();
    this.callbacks.onNotice?.('泉水叮铛车播报', enabled ? '已开启「泉水叮铛，泉水叮铛响」近场唱词' : '已静音叮铛车唱词（保留铜铃）');
    this.emitHud();
    return enabled;
  }

  setBoatStyle(style: BoatStyle) {
    this.player.setBoatStyle(style);
    this.bgm.playUiClick();
    this.callbacks.onNotice?.(
      '游湖船型切换',
      style === 'swan' ? '已切换为【4人白天鹅脚踏船】（可邀 3 位好友同乘！）' : '已切换为【4人古风小木船】（可邀 3 位好友同乘！）',
    );
    this.emitHud();
  }

  toggleBoatStyle(): BoatStyle {
    const next: BoatStyle = this.player.boatStyle === 'swan' ? 'rowboat' : 'swan';
    this.setBoatStyle(next);
    return next;
  }

  toggleCar() {
    if (this.localRideId) {
      this.leavePublicRide();
      return;
    }
    if (this.room.currentPassengerOf) {
      this.room.requestLeaveVehicle(false);
      return;
    }
    const wasInCar = !!this.player.inCar;
    const entered = this.player.toggleCar();
    if (!wasInCar && !entered) {
      this.callbacks.onNotice?.('暂不可召唤跑车', '请先回到陆地步行状态再召唤敞篷跑车');
    }
    this.emitHud();
  }

  toggleHeli() {
    if (this.localRideId) {
      this.leavePublicRide();
      return;
    }
    if (this.room.currentPassengerOf) {
      this.room.requestLeaveVehicle(true);
      return;
    }
    const wasAir = !!(this.player.inHeli || this.player.parachuting);
    const entered = this.player.toggleHelicopter();
    if (!wasAir && !entered) {
      this.callbacks.onNotice?.('暂不可起飞', '当前位于室内或屋檐下，请移步至开阔空地再召唤直升机');
    }
    this.emitHud();
  }

  toggleBus() {
    if (this.localRideId && this.rideRegistry.get(this.localRideId)?.kind === 'bus') {
      this.leavePublicRide();
      return;
    }
    if (this.localRideId) {
      this.leavePublicRide();
    }
    let target = this.living.findNearbyBus(this.player.pos.x, this.player.pos.z, 24);
    if (!target) {
      let bestD = Infinity;
      for (const b of this.living.buses) {
        const d = Math.hypot(this.player.pos.x - b.x, this.player.pos.z - b.z);
        if (d < bestD) {
          bestD = d;
          target = b;
        }
      }
    }
    if (!target) return;
    this.boardPublicRide(target.rideId);
  }

  triggerEAction() {
    this.boundUnlockAudio();
    // 0. 公共设施/叮铛车/画舫同乘状态：按 E 键安全离开
    if (this.localRideId) {
      this.leavePublicRide();
      return;
    }
    // 1. 乘客状态：按 E / 点互动键下车或高空跳伞
    if (this.room.currentPassengerOf) {
      this.room.requestLeaveVehicle(this.room.currentPassengerVehicle === 'heli');
      this.emitHud();
      return;
    }
    // 1.5 若正坐在椅子/石凳/荷花上，按 E 或点击提示优先安全起身，避免被附近设施或 NPC 抢占
    if (this.player.sittingSeat) {
      this.player.triggerEAction();
      this.emitHud();
      return;
    }
    // 2. 联机靠近好友/队友载具：一键上副驾 / 登飞机 / 同乘四人船
    if (this.room.active && !this.player.inCar && !this.player.inHeli && !this.player.inBoat) {
      const boardable = this.remotePlayers.findNearbyBoardableVehicle(
        this.player.pos.x,
        this.player.pos.y,
        this.player.pos.z,
        this.room.localTeam,
        this.room.currentRoomMode,
        this.room.inPlayingMatch,
      );
      if (boardable) {
        this.room.requestBoardVehicle(boardable.driverId);
        this.emitHud();
        return;
      }
    }
    // 2.2 靠近湖心岛 · 湖心亭中央「万象星核玉台」：按 E 入座并呼出 3D 星核魔方选择 6 大棋牌！
    if (this.canInteractWithHuxinArena()) {
      this.enterHuxinMagicArena(false);
      return;
    }
    if (this.canInteractWithFortuneNpc()) {
      this.sound.playChime();
      this.callbacks.onOpenDivination?.();
      this.emitHud();
      return;
    }
    // 3. 靠近任意多人公共游乐设施、双层画舫或泉水叮铛车 -> 统一多人分配座位登乘！
    if (!this.player.inCar && !this.player.inHeli && !this.player.parachuting) {
      const nearRide = this.rideRegistry.findNearestInteractable(
        this.player.pos.x,
        this.player.pos.y,
        this.player.pos.z,
      );
      if (nearRide && (!this.player.inBoat || nearRide.ride.kind === 'cruise')) {
        this.boardPublicRide(nearRide.ride.id, nearRide.preferredSeat);
        return;
      }
    }
    this.player.triggerEAction();
    this.emitHud();
  }

  triggerJump() {
    this.boundUnlockAudio();
    if (this.localRideId === 'coaster_nw') {
      this.launchRollerCoaster();
      return;
    }
    if (!this.player.inCar && !this.player.inHeli && !this.player.parachuting && !this.localRideId) {
      this.player.triggerJump();
    }
  }

  resetCar() {
    if (this.player.inCar) this.player.resetCarPosition();
  }

  async teleportTo(landmarkId: string) {
    if (this.room.isCombatMatch) {
      this.callbacks.onNotice?.('对战公平', '联机对战进行中不可使用地标瞬移传送！');
      return;
    }
    const lm = LANDMARKS.find((item) => item.id === landmarkId);
    if (!lm) return;
    if (this.localRideId) this.leavePublicRide();
    this.director.stopTour();
    const targetX = lm.spawnX ?? lm.x;
    const targetZ = lm.spawnZ ?? lm.z;
    this.player.teleport(targetX, targetZ, lm.spawnYaw ?? 0);
    this.world.primeAround(targetX, targetZ, 2);
    this.bgm.playUiClick();
    this.callbacks.onNotice?.(`传送至 · ${lm.name}`, lm.poem || '四面荷花三面柳，一城山色半城湖。');
    this.emitHud();
  }

  toggleBgm(): boolean {
    this.boundUnlockAudio();
    const enabled = this.bgm.toggleBgm();
    this.emitHud(true);
    return enabled;
  }

  toggleSfx(): boolean {
    this.boundUnlockAudio();
    const enabled = this.bgm.toggleSfx();
    if (this.sound.enabled !== enabled) this.sound.toggleMute();
    this.daoistVoice.setGlobalMuted(!enabled);
    this.dingdangAudio.setGlobalMuted(!enabled);
    this.emitHud(true);
    return enabled;
  }

  setBgmScene(scene: BgmScene) {
    this.boundUnlockAudio();
    this.bgm.setScene(scene);
    this.emitHud(true);
  }

  setBgmVolume(vol: number) {
    this.bgm.setBgmVolume(vol);
  }

  captureSceneSnapshot(
    optsOrTitle?:
      | string
      | {
          title?: string;
          camPos?: [number, number, number];
          lookAt?: [number, number, number];
          playerPos?: [number, number];
          playerYaw?: number;
          timeMode?: TimePeriodKey | 'afternoon' | 'night';
          chaoranLit?: boolean;
          fov?: number;
        },
  ): string {
    const opts = typeof optsOrTitle === 'string' ? { title: optsOrTitle } : (optsOrTitle ?? {});
    this.director.stopTour();
    if (opts.timeMode) {
      this.sky.setMode(opts.timeMode);
    }
    if (typeof opts.chaoranLit === 'boolean') {
      this.sky.setChaoranLit(opts.chaoranLit);
    }
    if (opts.playerPos) {
      this.player.teleport(opts.playerPos[0], opts.playerPos[1], opts.playerYaw ?? 0);
      this.player._syncTransform?.(this.elapsed, 0.016, this.sky.nightFactor);
    }
    const prevFov = this.camera.fov;
    if (opts.fov) {
      this.camera.fov = opts.fov;
      this.camera.updateProjectionMatrix();
    }
    if (opts.camPos && opts.lookAt) {
      this.camera.position.set(opts.camPos[0], opts.camPos[1], opts.camPos[2]);
      this.camera.lookAt(opts.lookAt[0], opts.lookAt[1], opts.lookAt[2]);
      this.world.primeAround(opts.camPos[0], opts.camPos[2], 6);
      this.world.primeAround(opts.lookAt[0], opts.lookAt[2], 6);
    } else {
      this.player.updateCamera(this.camera, 0.5);
    }
    this.world.primeAround(this.player.pos.x, this.player.pos.z, 5);
    const focusPos = opts.camPos ? this.camera.position : this.player.pos;
    const snapLamp = this.sky.lampFactor ?? this.sky.nightFactor;
    this.world.setNightFactor(this.sky.nightFactor, snapLamp);
    this.updateStaticBatchCulling(focusPos, true);
    this.vegetation.update(this.elapsed, this.camera, focusPos);
    this.water.update(this.elapsed, this.player, this.coreRefs.cruises, this.living.rippleEvents);
    this.districts.update(0.5, this.elapsed, snapLamp, focusPos, false, this.sky.nightFactor);
    this.surveyLandmarks?.updateLighting(snapLamp, this.sky.chaoranGlowVal);
    this.sky.setFxBloomActive(!!this.minghuShow.active || this.chaoranFireworks.active);
    this.sky.invalidateShadow();
    this.sky.update(1.0, focusPos);
    this.renderer.info.reset();
    this.sky.render();

    const src = this.renderer.domElement;
    const w = src.width || 1280;
    const h = src.height || 720;
    const cvs = this.platform.createCanvas(w, h);
    cvs.width = w;
    cvs.height = h;
    const ctx = cvs.getContext('2d');
    if (ctx) {
      ctx.drawImage(src, 0, 0, w, h);
      // 叠印右上角 1:1 实时导览小地图与左上角地点角标，方便实机巡检核验
      const miniW = Math.round(Math.min(340, w * 0.23));
      const miniH = Math.round(miniW / MINIMAP_ASPECT);
      const miniCvs = this.platform.createCanvas(miniW, miniH);
      miniCvs.width = miniW;
      miniCvs.height = miniH;
      this.renderMinimap(miniCvs, false);
      const mx = w - miniW - 20;
      const my = 18;
      ctx.fillStyle = 'rgba(15, 23, 34, 0.84)';
      ctx.strokeStyle = 'rgba(234, 185, 73, 0.82)';
      ctx.lineWidth = 2;
      ctx.fillRect(mx - 4, my - 4, miniW + 8, miniH + 8);
      ctx.strokeRect(mx - 4, my - 4, miniW + 8, miniH + 8);
      ctx.drawImage(miniCvs, mx, my, miniW, miniH);
      if (opts.title) {
        const fontPx = Math.max(18, Math.round(w * 0.015));
        ctx.font = `bold ${fontPx}px "PingFang SC", "Microsoft YaHei", sans-serif`;
        const padX = Math.round(fontPx * 0.75);
        const boxH = Math.round(fontPx * 2.0);
        const tw = ctx.measureText(opts.title).width + padX * 2;
        ctx.fillStyle = 'rgba(15, 23, 34, 0.82)';
        ctx.fillRect(20, 18, tw, boxH);
        ctx.strokeRect(20, 18, tw, boxH);
        ctx.fillStyle = '#fde68a';
        ctx.textBaseline = 'middle';
        ctx.fillText(opts.title, 20 + padX, 18 + boxH / 2);
      }
    }
    if (opts.fov) {
      this.camera.fov = prevFov;
      this.camera.updateProjectionMatrix();
    }
    this.emitHud();
    return cvs.toDataURL('image/png');
  }

  setInspectPose(x: number, y: number, z: number, yaw: number, camPitch = 0.08, camDist = 15) {
    this.director.stopTour();
    this.player._clearVehicles();
    this.player.swimming = false;
    this.player.pos.set(x, y, z);
    this.player.yaw = yaw;
    this.player.camYaw = yaw + Math.PI;
    this.player.camPitch = camPitch;
    this.player.camDist = camDist;
    this.player.smoothCamDist = camDist;
    this.player.velX = 0;
    this.player.velY = 0;
    this.player.velZ = 0;
    this.world.primeAround(x, z, 5);
    this.player.updateCamera(this.camera, 0.5);
    this.updateStaticBatchCulling(this.player.pos, true);
    this.vegetation.update(this.elapsed, this.camera, this.player.pos);
    this.sky.setFxBloomActive(!!this.minghuShow.active || this.chaoranFireworks.active);
    this.sky.invalidateShadow();
    this.sky.update(0.5, this.player.pos);
    this.renderer.info.reset();
    this.sky.render();
  }

  capturePanoramicMapSnapshot(title = '02 · 大明湖 1:1 等比例实景全景导览图（14座湖心洲岛 · 39座跨水古桥 · 全园古建轮廓）'): string {
    const mapW = 1520;
    const mapH = Math.round(mapW / MINIMAP_ASPECT);
    const headH = 64;
    const cvs = this.platform.createCanvas(mapW, mapH + headH);
    cvs.width = mapW;
    cvs.height = mapH + headH;
    const ctx = cvs.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f1722';
      ctx.fillRect(0, 0, mapW, mapH + headH);
      ctx.strokeStyle = 'rgba(234, 185, 73, 0.85)';
      ctx.lineWidth = 2;
      ctx.strokeRect(2, 2, mapW - 4, mapH + headH - 4);
      ctx.font = 'bold 24px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#fde68a';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, 24, headH / 2);

      const sub = this.platform.createCanvas(mapW, mapH);
      sub.width = mapW;
      sub.height = mapH;
      this.renderMinimap(sub, true);
      ctx.drawImage(sub, 0, headH, mapW, mapH);
    }
    return cvs.toDataURL('image/png');
  }

  runInspectSelfCheck(): { ok: boolean; summary: string } {
    this.director.stopTour();
    const failures: string[] = [];

    // 1. 验证超然楼 1F 抱厦平台 (527.5, 11.02, -69.5) <-> 7F 观景廊 (43.02) <-> 1F 抱厦廊 (11.02) 双向传送与防穿墙
    let elevatorSummary = 'chaoran_elevator=skipped(survey_replaced)';
    if (
      !this.replacedLandmarkIds.has('chaoran_tower') &&
      !this.replacedLandmarkIds.has('chaoran') &&
      !this.replacedLandmarkIds.has('超然楼')
    ) {
      this.player.teleport(527.5, -69.5, Math.PI, 11.02);
      this.triggerEAction();
      const topY = this.player.pos.y;
      const topBlocked = this.collider.collidesBox(this.player.pos.x, this.player.pos.y, this.player.pos.z, 0.42, 1.45);
      if (Math.abs(topY - 43.02) > 0.25 || topBlocked) {
        failures.push(`elevator_up(y=${topY.toFixed(2)},blocked=${topBlocked})`);
      }
      this.triggerEAction();
      const downY = this.player.pos.y;
      const downBlocked = this.collider.collidesBox(this.player.pos.x, this.player.pos.y, this.player.pos.z, 0.42, 1.45);
      if (Math.abs(downY - 11.02) > 0.25 || downBlocked) {
        failures.push(`elevator_down(y=${downY.toFixed(2)},blocked=${downBlocked})`);
      }
      elevatorSummary = `chaoran_elevator=1F(${downY.toFixed(2)})<->7F(${topY.toFixed(2)}) clear`;
    }

    // 2. 验证全园地标传送点全部位于坚实陆地/桥台，绝不落水
    for (const lm of LANDMARKS) {
      const tx = lm.spawnX ?? lm.x;
      const tz = lm.spawnZ ?? lm.z;
      this.player.teleport(tx, tz, lm.spawnYaw ?? 0);
      if (this.player.swimming || this.player.pos.y < 1.0) {
        failures.push(`wet_spawn(${lm.id}:${this.player.pos.y.toFixed(2)})`);
      }
    }

    // 恢复南门广场默认姿态与清晨光照
    this.sky.setMode('morning');
    this.sky.setChaoranLit(false);
    this.player.teleport(-217, 298, Math.PI);
    this.world.primeAround(-217, 298, 4);
    this.emitHud();

    return {
      ok: failures.length === 0,
      summary:
        failures.length === 0
          ? `PASS | landmarks=${LANDMARKS.length} dry | ${elevatorSummary}`
          : `FAIL | ${failures.join('; ')}`,
    };
  }

  renderMinimap(canvas: HTMLCanvasElement, detailed?: boolean, highlightedLandmarkId?: string | null) {
    const mergedTargets = [...this.combat.getMinimapTargets(), ...this.remotePlayers.getMinimapDots()];
    renderDamingMinimap(
      canvas,
      this.player.pos.x,
      this.player.pos.z,
      this.player.yaw,
      this.visitedIds,
      mergedTargets,
      detailed,
      highlightedLandmarkId,
    );
  }

  private syncBgmScene() {
    const arenaBgm = this.huxinArena.getDesiredBgmScene();
    if (arenaBgm) {
      this.bgm.setScene(arenaBgm);
      return;
    }
    if (this.room.isCombatMatch || this.combat.mode === 'practice_solo' || this.combat.mode === 'practice_team') {
      this.bgm.setScene('battle');
    } else {
      this.bgm.setScene('day');
    }
  }

  private handleKeyDown(e: KeyboardEvent) {
    this.lastInteractionAt = this.platform.now();
    // 弹窗/车库打开或输入框/下拉框/可编辑区打字时拦截游戏快捷键
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
    if (!e.repeat && e.code === 'KeyP' && !this.inputBlocked) {
      if (this.surveyOverlayOnStart && e.shiftKey) {
        void this.toggleSatelliteOverlay();
      } else if (!e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const card = this.capturePostcardImage();
        this.callbacks.onPostcardCaptured?.(card);
      }
      return;
    }
    if (!e.repeat && e.code === 'KeyO' && !this.inputBlocked && this.surveyOverlayOnStart) {
      this.sampleSurveyPoint();
      return;
    }
    // 对局内快捷键：V 视角、Space/Enter 确认或出牌/击球、Z 悔棋、H 支招、方向键切晶石/台球微调、Esc 取消选中
    if (this.inputBlocked) {
      if (this.huxinArena.stage !== 'idle') {
        const snap = this.huxinArena.getHudSnapshot();
        if (!e.repeat && e.code === 'KeyV') {
          this.useTabletopCameraControl();
        } else if (!e.repeat && e.code === 'KeyZ' && snap.canUndo) {
          this.performTabletopAction('undo');
        } else if (!e.repeat && e.code === 'KeyH' && snap.canHint) {
          this.performTabletopAction('hint');
        } else if (!e.repeat && (e.code === 'Space' || e.code === 'Enter')) {
          e.preventDefault();
          if (snap.stage === 'cube') {
            this.launchMagicArenaGame(snap.selectedCubeGame);
          } else if (snap.confirmLabel) {
            this.performTabletopAction('confirm');
          } else if (snap.ddz?.isMyPlay && snap.ddz.canPlaySelected) {
            this.performTabletopAction('play');
          } else if (snap.mj?.isMyTurn && snap.mj.selectedIdx !== null) {
            this.performTabletopAction('discardSelected');
          }
        } else if (!e.repeat && e.code === 'Escape') {
          if (snap.ddz && snap.ddz.selectedCount > 0) {
            e.preventDefault();
            this.performTabletopAction('clearSelection');
          }
        } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
          const dir = e.code === 'ArrowLeft' ? -1 : 1;
          if (!e.repeat && snap.stage === 'cube') {
            const idx = BOARD_GAME_CATALOG.findIndex((g) => g.id === snap.selectedCubeGame);
            const next = BOARD_GAME_CATALOG[(idx + dir + BOARD_GAME_CATALOG.length) % BOARD_GAME_CATALOG.length];
            this.selectMagicCubeGame(next.id);
          } else if (snap.activeGame === 'billiards' && snap.billiards?.isMyShot) {
            this.performTabletopAction('aimNudge', dir);
          }
        } else if ((e.code === 'ArrowUp' || e.code === 'ArrowDown') && snap.activeGame === 'billiards' && snap.billiards?.isMyShot) {
          const delta = e.code === 'ArrowUp' ? 0.04 : -0.04;
          this.performTabletopAction('setPower', Math.min(1, Math.max(0.1, snap.billiards.power + delta)));
        }
      }
      return;
    }

    if (!e.repeat && e.code === 'Space') {
      const now = performance.now();
      if (now - this.lastSpaceDown < 260 && (this.player.inHeli || this.player.parachuting)) {
        this.player.toggleHelicopter();
        this.lastSpaceDown = 0;
      } else {
        this.lastSpaceDown = now;
        this.triggerJump();
      }
    }

    this.keys[e.code] = true;
    if (e.repeat) return;

    if (e.code === 'Tab' && this.localRideId) {
      e.preventDefault();
      this.switchRideSeat();
      return;
    }
    if (e.code === 'KeyJ') {
      if (this.fireworkId !== null) this.fireHandheldFirework();
      else this.fireWeapon();
    }
    if (e.code === 'Digit0') {
      this.setWeapon(null);
      if (this.fireworkId !== null) this.setFireworkTool(null);
    }
    if (e.code === 'Digit1') this.callbacks.onWeaponSlotHotkey?.(1);
    if (e.code === 'Digit2') this.callbacks.onWeaponSlotHotkey?.(2);
    if (e.code === 'Digit3') this.callbacks.onWeaponSlotHotkey?.(3);
    if (e.code === 'KeyE') this.triggerEAction();
    if (e.code === 'KeyG') this.toggleHeli();
    if (e.code === 'KeyR') this.toggleCar();
    if (e.code === 'KeyF') this.toggleBus();
    if (e.code === 'KeyB') {
      if (this.localRideId && this.rideRegistry.get(this.localRideId)?.kind === 'bus') {
        const modeText = this.living.toggleBusSpeed();
        this.callbacks.onNotice?.('泉水叮铛车车速', `已切换为「${modeText}」`);
      } else if (this.player.inBoat) {
        this.toggleBoatStyle();
      } else if (this.fireworkId !== null) {
        this.cycleFireworkTool(false);
      }
    }
    if (e.code === 'KeyX') {
      if (this.player.inCar) this.resetCar();
      else this.toggleSitAnywhere();
    }
    if (e.code === 'KeyT') this.cycleTime();
    if (e.code === 'KeyM') this.toggleMinghuShow();
    if (e.code === 'KeyK') this.toggleChaoranFireworks();
    if (e.code === 'KeyL') this.toggleChaoranLight();
    if (e.code === 'KeyH') {
      if (this.localRideId && this.rideRegistry.get(this.localRideId)?.kind === 'bus') {
        this.ringDingdangBell();
      } else {
        this.feedFish();
      }
    }
    if (e.code === 'KeyV') {
      if (this.localRideId === 'coaster_nw') {
        this.toggleRideCamera();
      } else if (this.huxinArena.stage === 'idle' && this.canInteractWithHuxinArena() && this.huxinArena.hasActiveTableGame) {
        this.enterHuxinSpectator();
      } else if (this.huxinArena.stage !== 'idle') {
        if (!e.repeat) this.useTabletopCameraControl();
      } else {
        this.toggleDirector();
      }
    }
    if (e.code === 'Escape') {
      this.director.stopTour();
    }
    if (this.director.active && ['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
      this.director.stopTour();
    }
  }

  private getVehicleMode(): VehicleMode {
    if (this.localRideId) {
      const ride = this.rideRegistry.get(this.localRideId);
      if (ride) return rideKindToVehicleMode(ride.kind);
    }
    if (this.player.inCar) return 'car';
    if (this.player.inHeli) return 'heli';
    if (this.player.parachuting) return 'parachute';
    if (this.player.inBoat) return 'boat';
    if (this.player.ridingBus) return 'bus';
    if (this.player.ridingFerrisCabin >= 0) return 'ferris';
    if (this.player.ridingCruise) return 'cruise';
    if (this.player.swimming) return 'swim';
    return 'foot';
  }

  private checkLandmarkDiscovery() {
    for (const lm of LANDMARKS) {
      if (this.visitedIds.has(lm.id)) continue;
      if (Math.hypot(this.player.pos.x - lm.x, this.player.pos.z - lm.z) < 28) {
        this.visitedIds.add(lm.id);
        this.visitedIdsCache = Array.from(this.visitedIds);
        this.sound.playChime();
        this.callbacks.onNotice?.(`打卡印章 · ${lm.name}`, lm.poem || '四面荷花三面柳，一城山色半城湖。');
      }
    }
  }

  playDivinationChime() {
    this.boundUnlockAudio();
    this.daoistVoice.playDaoistBell();
    this.fortuneNpc.triggerCastGesture();
  }

  playDivinationSfx(kind: 'coin' | 'bell' | 'wood') {
    this.boundUnlockAudio();
    this.fortuneNpc.triggerCastGesture();
    if (kind === 'coin') this.daoistVoice.playCoinToss();
    else if (kind === 'wood') this.daoistVoice.playWoodTap();
    else this.daoistVoice.playDaoistBell();
  }

  playDaoistDialogueCue(clipId: DaoistVoiceClipId) {
    this.boundUnlockAudio();
    this.daoistVoice.playDialogueCue(clipId);
  }

  stopDaoistVoice() {
    this.daoistVoice.stopVoice();
  }

  setDaoistAudioMode(mode: DaoistAudioMode) {
    this.daoistVoice.setMode(mode);
  }

  getDaoistAudioMode(): DaoistAudioMode {
    return this.daoistVoice.getMode();
  }

  setDialogueCamera(active: boolean) {
    this.dialogueActive = active;
    if (active) {
      this.platform.exitPointerLock?.();
      this.daoistVoice.playDaoistBell();
    }
  }

  private canInteractWithHuxinArena(): boolean {
    if (
      this.localRideId ||
      this.player.inCar ||
      this.player.inHeli ||
      this.player.parachuting ||
      this.player.inBoat ||
      this.player.ridingBus ||
      this.player.ridingCruise ||
      this.player.ridingFerrisCabin >= 0
    ) {
      return false;
    }
    return this.huxinArena.isPlayerNear(this.player.pos.x, this.player.pos.y, this.player.pos.z);
  }

  private canInteractWithFortuneNpc(): boolean {
    if (
      this.localRideId ||
      this.player.inCar ||
      this.player.inHeli ||
      this.player.parachuting ||
      this.player.inBoat ||
      this.player.ridingBus ||
      this.player.ridingCruise ||
      this.player.ridingFerrisCabin >= 0
    ) {
      return false;
    }
    return this.fortuneNpc.isPlayerNear(this.player.pos.x, this.player.pos.z, 7.5);
  }

  private resolveActionInfo(): { nearPrompt: string; actionLabel: string; actionCanAct: boolean; actionCanSpectate?: boolean } {
    if (this.localRideId) {
      const ride = this.rideRegistry.get(this.localRideId);
      if (ride) {
        const occ = this.rideRegistry.getOccupantCount(ride.id);
        const seatLabel = ride.getSeatLabel?.(this.localRideSeatIndex);
        const detail = ride.getStatusDetail?.(this.localRideSeatIndex);
        const extras: string[] = [];
        if (detail) extras.push(detail);
        if (ride.supportsSeatSwitch) extras.push('Tab 换座');
        if (ride.supportsBell) extras.push('H 摇铃 · B 切车速');
        const extraStr = extras.length ? ` · ${extras.join(' · ')}` : '';
        return {
          nearPrompt: `正在乘坐「${ride.name}」${seatLabel ? `(${seatLabel})` : ''} [${occ}/${ride.seatCount}人]${extraStr} · 按 E 离开`,
          actionLabel: '下来',
          actionCanAct: true,
        };
      }
    }
    if (this.room.currentPassengerOf) {
      const isHeliHigh = this.room.currentPassengerVehicle === 'heli' && this.player.pos.y > 5.5;
      return {
        nearPrompt: isHeliHigh
          ? '正在搭乘直升机（可 360° 开火）· 按 E / G 或点「跳伞」高空空降！'
          : '正在同乘好友载具（可 360° 自由开火）· 按 E 或点「下车」离开',
        actionLabel: isHeliHigh ? '跳伞' : '下车',
        actionCanAct: true,
      };
    }
    if (this.player.sittingSeat) {
      const hint = this.player.getActionHint?.() || { type: 'seat_exit', canAct: true, label: '正在惬意赏景 · 按 E 或跳跃键起身' };
      return {
        nearPrompt: hint.label || '正在惬意赏景 · 按 E 或跳跃键起身',
        actionLabel: '起身',
        actionCanAct: true,
      };
    }
    if (this.room.active && !this.player.inCar && !this.player.inHeli && !this.player.inBoat) {
      const boardable = this.remotePlayers.findNearbyBoardableVehicle(
        this.player.pos.x,
        this.player.pos.y,
        this.player.pos.z,
        this.room.localTeam,
        this.room.currentRoomMode,
        this.room.inPlayingMatch,
      );
      if (boardable) {
        return {
          nearPrompt: boardable.promptLabel,
          actionLabel: boardable.actionLabel,
          actionCanAct: true,
        };
      }
    }
    if (this.canInteractWithHuxinArena()) {
      if (this.huxinArena.hasActiveTableGame) {
        return {
          nearPrompt: '🎲 桌上棋局进行中 · 按 E 入座同玩，或按 V 近景围观看棋聊天！',
          actionLabel: '入座同玩',
          actionCanAct: true,
          actionCanSpectate: true,
        };
      }
      return {
        nearPrompt: '🧊 按 E 键入座「湖心亭 · 星核魔方」（狮虎兽/象棋/五子棋/跳棋/斗地主/麻将/台球）',
        actionLabel: '入座魔方',
        actionCanAct: true,
      };
    }
    if (this.canInteractWithFortuneNpc()) {
      return {
        nearPrompt: '靠近青云道长 · 按 E 或点击此处对话问卦',
        actionLabel: '对话问卦',
        actionCanAct: true,
      };
    }
    if (!this.player.inCar && !this.player.inHeli && !this.player.parachuting) {
      const nearRide = this.rideRegistry.findNearestInteractable(
        this.player.pos.x,
        this.player.pos.y,
        this.player.pos.z,
      );
      if (nearRide && (!this.player.inBoat || nearRide.ride.kind === 'cruise')) {
        return {
          nearPrompt: nearRide.promptLabel,
          actionLabel: nearRide.actionLabel,
          actionCanAct: true,
        };
      }
    }
    const hint = this.player.getActionHint?.() || { type: null, canAct: false, label: '' };
    let actionLabel = '';
    if (hint.canAct) {
      switch (hint.type) {
        case 'bus':
          actionLabel = '下车';
          break;
        case 'cruise_enter':
          actionLabel = '登画舫';
          break;
        case 'cruise_exit':
          actionLabel = '下画舫';
          break;
        case 'ferris_enter':
          actionLabel = '坐摩天轮';
          break;
        case 'ferris_exit':
          actionLabel = '下摩天轮';
          break;
        case 'elevator_up':
          actionLabel = '登7楼';
          break;
        case 'elevator_down':
          actionLabel = '回1楼';
          break;
        case 'seat_enter':
          actionLabel = hint.seat?.type === 'lotus' ? '坐荷花' : '坐下';
          break;
        case 'seat_exit':
          actionLabel = '起身';
          break;
        case 'boat':
          actionLabel = this.player.inBoat ? '上岸' : '划船';
          break;
        default:
          actionLabel = '互动';
      }
    }
    return {
      nearPrompt: hint.label || '',
      actionLabel,
      actionCanAct: !!hint.canAct,
    };
  }

  private emitHud(force = true) {
    if (!this.callbacks.onHudUpdate) return;
    const seasonKey = SEASONS[this.seasonIdx];
    const palette = SEASON_PALETTES[seasonKey];
    const actionInfo = this.resolveActionInfo();
    const mergedTargets = [...this.combat.getMinimapTargets(), ...this.remotePlayers.getMinimapDots()];
    const aimTarget = !this.director.active ? (this.resolveAimRaycast()?.target ?? null) : null;

    const rx = Math.round(this.player.pos.x);
    const ry = Math.round(this.player.pos.y);
    const rz = Math.round(this.player.pos.z);
    const yawQ = Math.round(this.player.yaw * 20);
    const speedKmh = Math.round((this.player.speed || 0) * 3.6);
    const altitude = Math.max(0, ry);
    const nitroQ = Math.round(this.player.nitro ?? 75);
    const vehicle = this.getVehicleMode();
    const activeRide = this.localRideId ? this.rideRegistry.get(this.localRideId) : undefined;
    const isPersonalBoat = !activeRide && vehicle === 'boat' && !this.room.currentPassengerOf;
    const activeRideOccupants = activeRide
      ? this.rideRegistry.getOccupantCount(activeRide.id)
      : isPersonalBoat
        ? 1 + (this.room.active ? this.remotePlayers.getPassengerCountFor(this.room.currentPlayerId) : 0)
        : 0;
    const activeRideCapacity = activeRide ? activeRide.seatCount : isPersonalBoat ? 4 : 0;
    const activeRideSeatLabel = activeRide && this.localRideSeatIndex >= 0 ? activeRide.getSeatLabel?.(this.localRideSeatIndex) ?? '' : '';
    const canLaunchCoaster = !!activeRide?.supportsLaunch && (activeRide.canLaunchNow ? activeRide.canLaunchNow() : activeRide.id === 'coaster_nw');
    const boatStyle: BoatStyle = this.player.boatStyle === 'swan' ? 'swan' : 'rowboat';
    const statusText = this.room.currentPassengerOf ? '🤝 同乘好友载具中' : this.player.getStatusText?.() || '🐾 漫步中';
    const hp = this.room.isCombatMatch ? Math.round(this.room.currentHp) : Math.round(this.combat.playerHp);
    const cdQ = Math.round(this.combat.getCooldownRatio() * 50);
    const hasMovingTargets = mergedTargets.length > 0 || this.combat.mode === 'practice_solo' || this.combat.mode === 'practice_team' || this.room.inPlayingMatch || !!activeRide;

    // 静止且无移动目标/对局计时时跳过冗余 Vue 推送与小地图重绘（15Hz -> 0Hz，零体验变化！）
    const hudKey = `${rx},${ry},${rz},${yawQ},${speedKmh},${nitroQ},${vehicle},${boatStyle},${this.localRideId ?? ''},${this.localRideSeatIndex},${activeRideOccupants},${canLaunchCoaster ? 1 : 0},${this.player.rideFirstPerson ? 1 : 0},${this.dingdangAudio.isVoiceEnabled() ? 1 : 0},${this.bgm.bgmEnabled ? 1 : 0},${this.bgm.sfxEnabled ? 1 : 0},${this.bgm.scene},${hp},${cdQ},${statusText},${actionInfo.nearPrompt},${actionInfo.actionCanAct ? 1 : 0},${actionInfo.actionCanSpectate ? 1 : 0},${aimTarget ? `${aimTarget.name}:${aimTarget.distance}:${Math.round((aimTarget.hpRatio ?? 0) * 20)}` : ''},${seasonKey},${this.sky.mode},${this.weatherKey},${this.festivalKey},${this.activeScenePresetId ?? ''},${this.liveEnvironment ? 1 : 0},${this.manualMoonPhase ?? 'auto'},${this.sky.chaoranLit ? 1 : 0},${this.minghuShow.active ? 1 : 0},${this.chaoranFireworks.active ? 1 : 0},${this.director.active ? 1 : 0},${this.combat.weaponId ?? ''},${this.fireworkId ?? ''},${this.player.sittingSeat ? 1 : 0},${this.player.activeEmote ?? ''},${this.skinId},${this.quality},${this.visitedIdsCache.length},${this.combat.scoreboard.birdsCaught},${this.combat.scoreboard.fishCaught},${this.combat.scoreboard.playerKills}`;
    if (!force && !hasMovingTargets && hudKey === this.lastHudKey) {
      return;
    }
    this.lastHudKey = hudKey;

    this.callbacks.onHudUpdate?.({
      x: rx,
      y: ry,
      z: rz,
      yaw: this.player.yaw,
      speedKmh,
      altitude,
      nitroRatio: (this.player.nitro ?? 75) / 100,
      vehicle,
      boatStyle,
      isPassenger: !!this.room.currentPassengerOf,
      passengerVehicle: this.room.currentPassengerVehicle,
      activeRideId: this.localRideId,
      activeRideName: activeRide?.name ?? '',
      activeRideSeatLabel,
      activeRideOccupants,
      activeRideCapacity,
      canSwitchRideSeat: !!activeRide?.supportsSeatSwitch,
      canToggleRideCamera: !!activeRide?.supportsFirstPerson,
      rideFirstPerson: !!this.player.rideFirstPerson,
      canRingDingdangBell: !!activeRide?.supportsBell,
      canLaunchCoaster,
      dingdangVoiceEnabled: this.dingdangAudio.isVoiceEnabled(),
      vehicleHp: this.room.currentVehicleHp,
      vehicleMaxHp: this.room.currentVehicleMaxHp,
      statusText,
      nearPrompt: actionInfo.nearPrompt,
      actionLabel: actionInfo.actionLabel,
      actionCanAct: actionInfo.actionCanAct,
      actionCanSpectate: !!actionInfo.actionCanSpectate,
      hp,
      maxHp: this.combat.playerMaxHp,
      skinId: this.skinId,
      weaponId: this.combat.weaponId,
      lastWeaponId: this.lastCombatWeaponId,
      fireworkId: this.fireworkId,
      sittingAnywhere: !!this.player.sittingSeat,
      activeEmote: (this.player.activeEmote as EmoteId | null) ?? null,
      isNightView:
        this.sky.mode === 'evening' ||
        this.sky.mode === 'midnight' ||
        (this.sky.nightFactor ?? 0) > 0.45,
      weaponCooldownRatio: this.combat.getCooldownRatio(),
      aimTarget,
      season: seasonKey,
      seasonLabel: palette?.name || SEASON_LABELS[seasonKey],
      timePeriod: this.sky.mode,
      timeLabel: this.sky.getModeName?.() || TIME_PERIOD_LABELS[detectCurrentTimePeriod()],
      weather: this.weatherKey,
      weatherLabel: WEATHER_LABELS[this.weatherKey],
      festival: this.festivalKey,
      festivalLabel: FESTIVAL_LABELS[this.festivalKey],
      scenePresetId: this.activeScenePresetId,
      liveEnvironment: this.liveEnvironment,
      manualMoonPhase: this.festivalKey === 'mid_autumn' ? 'full' : this.manualMoonPhase,
      moonPhaseKey: this.festivalKey === 'mid_autumn' ? 'full' : (this.manualMoonPhase ?? this.sky.astronomy?.moonPhaseKey),
      moonPhaseLabel:
        this.festivalKey === 'mid_autumn'
          ? '满月'
          : (this.manualMoonPhase ? MOON_PHASE_LABELS[this.manualMoonPhase] : this.sky.astronomy?.moonPhaseLabel),
      solarTerm: this.sky.astronomy?.solarTerm,
      dayLengthLabel: this.sky.astronomy ? formatDurationHM(this.sky.astronomy.dayLengthHours) : undefined,
      chaoranLit: !!this.sky.chaoranLit,
      minghuShowActive: !!this.minghuShow.active,
      chaoranFireworksActive: this.chaoranFireworks.active,
      directorActive: !!this.director.active,
      bgmScene: this.bgm.scene,
      bgmEnabled: this.bgm.bgmEnabled,
      sfxEnabled: this.bgm.sfxEnabled,
      quality: this.quality,
      visitedIds: this.visitedIdsCache,
      totalLandmarks: LANDMARKS.length,
      scoreboard: { ...this.combat.scoreboard },
      targets: mergedTargets,
    });
  }

  private updateCameraEffects(dt: number) {
    // 轻微开火震屏衰减
    if (this.camShake > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * this.camShake;
      this.camera.position.y += (Math.random() - 0.5) * this.camShake;
      this.camShake = Math.max(0, this.camShake - dt * 1.4);
    } else {
      this.camShake = 0;
    }

    // RPG 对话特写镜头平滑过渡（与北极阁算卦道长对话时推近至案几前）
    const targetBlend = this.dialogueActive ? 1 : 0;
    this.dialogueCamBlend += (targetBlend - this.dialogueCamBlend) * Math.min(1, dt * 6.5);
    if (this.dialogueCamBlend > 0.004) {
      const pose = this.fortuneNpc.getDialogueCameraPose();
      const t = this.dialogueCamBlend * this.dialogueCamBlend * (3 - 2 * this.dialogueCamBlend);
      this.camera.position.lerp(pose.pos, t);
      this._tmpDialogueLook.set(this.player.pos.x, this.player.pos.y + 1.4, this.player.pos.z);
      this._tmpDialogueLook.lerp(pose.lookAt, t);
      this.camera.lookAt(this._tmpDialogueLook);
    }

    // 湖心岛魔法流光变身特写拉远运镜（仅当玩家未入座时使用；入座时由 huxinArena.updateTabletopCamera 平滑接管）
    if (this.arenaSweepCamTimer > 0 && this.huxinArena.stage === 'idle') {
      this.arenaSweepCamTimer = Math.max(0, this.arenaSweepCamTimer - dt);
      const p = 1 - this.arenaSweepCamTimer / 1.45;
      const env = Math.sin(Math.min(1, p) * Math.PI);
      this._tmpSweepCam.set(
        HUXIN_ARENA_CENTER.x + Math.sin(p * 0.9) * 18,
        HUXIN_ARENA_CENTER.y + 15.5,
        HUXIN_ARENA_CENTER.z + 24,
      );
      this.camera.position.lerp(this._tmpSweepCam, env * 0.78);
      this.camera.lookAt(HUXIN_ARENA_CENTER.x, HUXIN_ARENA_CENTER.y + 3.2, HUXIN_ARENA_CENTER.z);
    }
  }

  private updateFiring(dt: number) {
    // PC 端长按 J 键/左键 或 移动端长按开火键：武器冷却一好即刻连发 / 随身烟花连发扫射！
    if (this.fireworkCooldown > 0) this.fireworkCooldown = Math.max(0, this.fireworkCooldown - dt);
    const holdingFire = !this.inputBlocked && (this.keys['KeyJ'] || Boolean(this.inputController?.isMouseAutoFire()) || this.virtualFire);
    this.player.fireworkFiring = !!(this.fireworkId !== null && holdingFire);
    if (holdingFire) {
      if (this.fireworkId !== null) {
        if (FIREWORK_TOOL_MAP[this.fireworkId].holdToFire) {
          this.fireHandheldFirework();
        }
      } else if (this.combat.weaponId !== null) {
        this.fireWeapon();
      }
    }

    // 手持星光仙女棒持续拖出金星尾迹（走动/跳跃/坐楼顶都能在夜空画出星光！）
    if (this.fireworkId === 'sparkler' && this.sparklerBurnSec > 0) {
      this.sparklerBurnSec = Math.max(0, this.sparklerBurnSec - dt);
      const tipObj = this.fireworkTipAnchor;
      if (tipObj && this.player.fireworkHolder?.visible) {
        tipObj.getWorldPosition(this._tmpFwTip);
        this.handheldFireworks.emitSparklerTrail(this._tmpFwTip.x, this._tmpFwTip.y, this._tmpFwTip.z, dt, true);
      }
    }
  }

  private loop = () => {
    if (this.disposed) return;
    this.rafId = this.platform.requestAnimationFrame(this.loop);
    const now = this.platform.now();
    // 首页同步降低模拟频率，跳过的时间由下一次 getDelta 累计；联机仍按原频率同步。
    const throttleHome = this.homeOrbit && !this.renderPaused && !this.room.active;
    if (throttleHome && !this.renderCadence.shouldRender(now, this.getRenderIntervalMs(now))) return;
    if (!this.renderPaused) this.loopTimings.record(now);
    const dt = Math.min(0.05, this.clock.getDelta());
    this.elapsed += dt;
    const isGuestSynced = this.room.active && !this.room.isHostAuthority;
    if (isGuestSynced && this.remoteTargetSimTime !== null) {
      const targetNext = this.remoteTargetSimTime + dt;
      const diff = targetNext - this.simTime;
      this.simTime = Math.abs(diff) > 2.5 ? targetNext : this.simTime + dt + diff * Math.min(1, dt * 6);
      this.remoteTargetSimTime = targetNext;
    } else {
      this.simTime += dt;
    }

    // 3D 车库展台开启时暂停主场景重渲染（但保持联机房间心跳与同步不断线）
    if (this.renderPaused) {
      this.room.update(dt, this.getLocalNetState());
      return;
    }

    if (this.startupFrames >= 4 && this.surveyStreaming?.update(
      this.player.pos,
      () => this.room.active ? this.remotePlayers.getMinimapDots().filter((player) => player.alive) : [],
    )) {
      this.sky.invalidateShadow();
    }

    // 先推进叮铛车、画舫与西北游乐园运动体，并按时相作息控制行人密度、叮铛车休眠与景观灯亮度
    const livingActivity = this.getLivingActivity();
    const lampFactor = this.sky.lampFactor ?? this.sky.nightFactor;
    this.living.update(
      dt,
      this.simTime,
      this.player,
      !!this.world.palette.showLotus,
      this.sky.nightFactor ?? 0,
      isGuestSynced,
      livingActivity,
    );
    this.districts.update(dt, this.simTime, lampFactor, this.player.pos, isGuestSynced, this.sky.nightFactor);
    this.surveyLandmarks?.updateLighting(lampFactor, this.sky.chaoranGlowVal);
    this.fortuneNpc.update(
      this.elapsed,
      dt,
      this.player.pos.x,
      this.player.pos.z,
      this.sky.nightFactor ?? 0,
      this.dialogueActive,
    );
    const inDirector = this.director.update(dt);
    let remoteUpdatedThisFrame = false;
    if (!inDirector) {
      const passengerDriverId = this.room.currentPassengerOf;
      if (this.localRideId) {
        const ride = this.rideRegistry.get(this.localRideId);
        if (ride && ride.isSeatFinished?.(this.localRideSeatIndex)) {
          this.leavePublicRide(ride.kind === 'slide');
        } else if (ride && ride.getSeatPose(this.localRideSeatIndex, this.tmpRidePose)) {
          this.player.applyRidePose(
            this.tmpRidePose,
            ride.getSpeed?.() ?? 0,
            this.simTime,
            dt,
            this.camera,
            this.sky.nightFactor,
          );
        }
        this.player.updateCamera(this.camera, dt);
      } else if (passengerDriverId) {
        // 本地为乘客时先推进远端司机插值，再将自身与相机对齐到当帧车体座位，消除 1 帧滞后错位
        this.remotePlayers.update(dt, this.simTime, null, this.rideRegistry);
        remoteUpdatedThisFrame = true;
        const seat = this.remotePlayers.getDriverSeatWorldPos(passengerDriverId, this.room.currentSeatIndex);
        if (seat) {
          this.player.pos.set(seat.x, seat.y, seat.z);
          this.player.yaw = this.player.camYaw + Math.PI;
          this.player.root.position.copy(this.player.pos);
          this.player.root.rotation.set(0, this.player.yaw, 0);
        }
        this.player.updateCamera(this.camera, dt);
        this.localChatBubble?.update(dt);
        this.player._updateFx?.(dt);
      } else {
        this.player.update(dt, this.keys, this.elapsed, this.camera, this.sky.nightFactor, {
          joyX: this.virtualInput.moveX,
          joyY: this.virtualInput.moveZ,
        });

        // 步行爬上彩虹滑滑梯城堡顶台后，走进/跳进任意滑道口自动触发对应滑道一冲而下（无需按 E！）
        if (this.autoSlideCooldown > 0) this.autoSlideCooldown = Math.max(0, this.autoSlideCooldown - dt);
        if (
          this.autoSlideCooldown <= 0 &&
          !this.player.inCar &&
          !this.player.inHeli &&
          !this.player.inBoat &&
          !this.player.sittingSeat &&
          !this.player.swimming &&
          !this.player.ridingBus &&
          !this.player.ridingCruise &&
          this.player.ridingFerrisCabin < 0
        ) {
          const autoLane = this.coreRefs.playground?.findAutoSlideLane?.(
            this.player.pos.x,
            this.player.pos.y,
            this.player.pos.z,
          ) ?? -1;
          if (autoLane >= 0) {
            this.autoSlideCooldown = 1.8;
            this.boardPublicRide('slide_nw', autoLane * 2);
          }
        }
      }
    }

    // 先推进联机状态、远端角色插值与本地 AI 对战步进，再做零滞后防穿模推离与相机结算！
    const localNetState = this.getLocalNetState();
    this.room.update(dt, localNetState);
    if (!remoteUpdatedThisFrame) {
      this.remotePlayers.update(
        dt,
        this.simTime,
        this.room.active
          ? {
              id: this.room.currentPlayerId,
              x: localNetState.x,
              y: localNetState.y,
              z: localNetState.z,
              yaw: localNetState.yaw,
              vehicle: localNetState.vehicle,
            }
          : null,
        this.rideRegistry,
      );
    }

    const remoteBallisticTargets =
      this.room.active &&
      this.combat.hasActiveProjectiles() &&
      (this.room.isCombatMatch || this.combat.weaponId !== null)
        ? this.remotePlayers.getBallisticTargets(
            this.room.localTeam,
            this.room.currentRoomMode,
            this.combat.weaponId !== null,
          )
        : undefined;
    this.combat.update(dt, this.elapsed, this.player.pos, this.camera, remoteBallisticTargets);
    this.syncLocalNameplate();

    if (inDirector) {
      this.localChatBubble?.update(dt);
    }
    if (!inDirector) {
      const chunkBudget = this.getChunkBuildBudget();
      // 人与人 / 人与 AI 实体零滞后防穿模推离（步行 1.95m / 跑车游船 2.85m，两轮迭代 + 法向速度消解，彻底消除贴脸穿模！）
      if (
        !this.localRideId &&
        !this.room.currentPassengerOf &&
        !this.player.sittingSeat &&
        !this.player.ridingBus &&
        !this.player.ridingCruise &&
        this.player.ridingFerrisCabin < 0 &&
        !this.player.inHeli
      ) {
        const minSep = this.player.inCar || this.player.inBoat ? 2.85 : 1.95;
        const colR = this.player.inCar ? 0.72 : 0.38;
        let movedAny = false;
        for (let iter = 0; iter < 2; iter++) {
          const p1 = this.combat.resolvePlayerPushOut(this.player.pos.x, this.player.pos.y, this.player.pos.z, minSep);
          const p2 = this.remotePlayers.resolvePlayerPushOut(
            this.player.pos.x,
            this.player.pos.y,
            this.player.pos.z,
            minSep,
            this.room.currentPassengerOf,
            this.room.currentPlayerId,
          );
          const totalDx = p1.dx + p2.dx;
          const totalDz = p1.dz + p2.dz;
          const pushLen = Math.hypot(totalDx, totalDz);
          if (pushLen <= 1e-4) break;
          if (
            Math.abs(totalDx) > 1e-4 &&
            !this.collider.collidesBox(this.player.pos.x + totalDx, this.player.pos.y, this.player.pos.z, colR, 1.4)
          ) {
            this.player.pos.x += totalDx;
            movedAny = true;
          }
          if (
            Math.abs(totalDz) > 1e-4 &&
            !this.collider.collidesBox(this.player.pos.x, this.player.pos.y, this.player.pos.z + totalDz, colR, 1.4)
          ) {
            this.player.pos.z += totalDz;
            movedAny = true;
          }
          // 消解朝向对手内部的水平残余速度分量，使贴身走位顺滑绕行不顶模
          const nx = totalDx / pushLen;
          const nz = totalDz / pushLen;
          const inward = (this.player.velX || 0) * nx + (this.player.velZ || 0) * nz;
          if (inward < 0) {
            this.player.velX -= inward * nx;
            this.player.velZ -= inward * nz;
          }
        }
        if (movedAny) {
          this.player.root.position.copy(this.player.pos);
        }
      }

      if (!this.localRideId && !this.room.currentPassengerOf) {
        if (this.huxinArena.stage !== 'idle') {
          const vh = this.container.clientHeight || this.platform.getViewportSize?.().height || 900;
          this.huxinArena.updateTabletopCamera(this.camera, dt, this.camera.aspect, vh);
          if (this.player.tuanMesh) {
            this.player.tuanMesh.visible = !this.huxinArena.shouldHideLocalAvatarBody();
          }
        } else {
          this.huxinArena.releaseCamera(this.camera);
          if (this.camera.fov !== 56 && (this.player.speed || 0) < 0.2) {
            this.camera.fov = 56;
            this.camera.updateProjectionMatrix();
          }
          if (this.player.tuanMesh && !this.player.tuanMesh.visible) {
            this.player.tuanMesh.visible = true;
          }
          this.player.updateCamera(this.camera, dt);
        }
      }
      this.syncFlightQuality();
      this.updateDynamicQualityGovernor(dt, now);
      this.world.update(this.player.pos.x, this.player.pos.z, chunkBudget.max, chunkBudget.budgetMs);
      this.updateCameraEffects(dt);
      this.updateFiring(dt);
    }
    this.world.updateHeroLotuses(this.elapsed, dt, this.player);
    this.world.setNightFactor(this.sky.nightFactor, lampFactor);
    const focusPos = inDirector ? this.camera.position : this.player.pos;
    this.updateStaticBatchCulling(focusPos);
    this.vegetation.update(this.elapsed, this.camera, focusPos);
    this.water.update(this.elapsed, this.player, this.coreRefs.cruises, this.living.rippleEvents);
    this.weather.update(this.elapsed, focusPos, this.sky.nightFactor);
    this.festivals?.update(dt, this.elapsed, lampFactor);
    this.minghuShow.update(dt, this.elapsed);
    this.huxinArena.update(dt, this.elapsed, focusPos.x, focusPos.z);
    this.handheldFireworks.update(dt, this.player.pos.x, this.player.pos.z);
    this.chaoranFireworks.update(dt);
    this.sky.setFxBloomActive(
      !!this.minghuShow.active ||
        this.chaoranFireworks.hasActiveFx() ||
        this.huxinArena.shouldEnableBloom(focusPos.x, focusPos.z),
    );
    this.sky.update(dt, focusPos);
    this.sound.update(this.player);
    this.dingdangAudio.update(dt, this.player.pos.x, this.player.pos.z, this.living.buses || [], {
      ridingBus: !!(this.localRideId && this.rideRegistry.get(this.localRideId)?.kind === 'bus'),
      ridingCarousel: this.localRideId === 'carousel_nw',
      coasterClimbing: this.localRideId === 'coaster_nw' && !!this.coreRefs.playground?.coaster?.isClimbing?.(),
      carouselPos: this.coreRefs.playground?.carousel?.center,
      bgm: this.bgm,
    });
    this.checkLandmarkDiscovery();

    this.hudEmitAcc += dt;
    if (this.hudEmitAcc >= 0.066) {
      this.hudEmitAcc = 0;
      this.emitHud(false);
    }

    this.startupFrames++;
    if (throttleHome || this.renderCadence.shouldRender(now, this.getRenderIntervalMs(now))) {
      this.renderer.info.reset();
      this.sky.render();
      this.renderTimings.record(now);
    }
  };

  sampleSurveyPoint() {
    const x = Number(this.player.pos.x.toFixed(2));
    const y = Number(this.player.pos.y.toFixed(2));
    const z = Number(this.player.pos.z.toFixed(2));
    const rawDeg = ((this.player.yaw ?? 0) * 180) / Math.PI;
    const normDeg = (((rawDeg % 360) + 540) % 360) - 180;
    const rotationYDeg = Number(normDeg.toFixed(1));
    const wgs = localToWgs84(x, z);
    const lat = Number(wgs.lat.toFixed(6));
    const lng = Number(wgs.lng.toFixed(6));

    const entry = {
      id: 'sampled_landmark',
      model: 'models/your_model.glb',
      lat,
      lng,
      x,
      y,
      z,
      rotationYDeg,
      scale: 1,
    };
    const snippet = JSON.stringify(entry, null, 2);
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(snippet).catch(() => {});
    }
    this.callbacks.onNotice?.(
      '实测采点',
      `本地 (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}) · WGS84 (${lat.toFixed(6)}, ${lng.toFixed(6)}) · 朝向 ${rotationYDeg.toFixed(1)}°（已复制 JSON）`,
    );
    return { ...entry, snippet };
  }

  async toggleSatelliteOverlay() {
    if (!this.satelliteOverlay) return 'missing' as const;
    const mode = await this.satelliteOverlay.cycleMode();
    if (mode === 'off') {
      this.callbacks.onNotice?.('卫星底图', '卫星底图：已关闭');
    } else if (mode === 'xray') {
      this.callbacks.onNotice?.('卫星底图', '卫星底图：透视对齐模式（按 O 采点复制坐标，按 Shift+P 切换）');
    } else if (mode === 'ground') {
      this.callbacks.onNotice?.('卫星底图', '卫星底图：水面贴地模式');
    } else {
      this.callbacks.onNotice?.(
        '卫星底图',
        '卫星底图：未找到 assets/survey/satellite.json，见 docs/实测数据接入指南.md',
      );
    }
    return mode;
  }

  private disposeAfterInitFailure() {
    try {
      this.dispose();
    } catch {
      // 保留原始初始化错误。
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.callbacks = {};
    const release = [
      () => this.stopLoadingPreviewLoop(),
      () => {
        if (this.rafId !== null) this.platform.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      },
      () => this.releasePointerLock(),
      () => this.director?.stopTour(),
      () => this.stageObserver?.disconnect(),
      () => this.inputController?.dispose(),
      () => this.room?.dispose(),
      () => this.remotePlayers?.dispose(),
      () => this.rideRegistry?.clear(),
      () => this.combat?.dispose(),
      () => this.fortuneNpc?.dispose(),
      () => this.daoistVoice?.dispose(),
      () => this.dingdangAudio?.dispose(),
      () => this.minghuShow?.dispose?.(),
      () => this.huxinArena?.dispose(),
      () => this.handheldFireworks?.dispose(),
      () => this.localChatBubble?.dispose(),
      () => this.localNameplate?.dispose(),
      () => this.chaoranFireworks?.dispose(),
      () => this.festivals?.dispose(),
      () => this.weather?.dispose(),
      () => this.vegetation?.dispose(),
      () => this.world?.dispose(),
      () => this.sound?.dispose?.(),
      () => this.bgm?.dispose(),
      () => this.sky?.dispose?.(),
      () => this.satelliteOverlay?.dispose(),
      () => this.surveyStreaming?.dispose(),
      () => this.surveyLandmarks?.dispose(),
      () => disposeObject3D(this.scene, { disposeTextures: true }),
      disposeSignboardCaches,
      () => this.voxelMat?.dispose(),
      clearMinimapCache,
      () => this.renderer?.dispose(),
      () => this.renderer?.forceContextLoss?.(),
      () => this.renderer?.domElement.remove(),
    ];
    const errors: unknown[] = [];
    for (const cleanup of release) {
      try {
        cleanup();
      } catch (err) {
        errors.push(err);
      }
    }
    this.inputController = null;
    this.satelliteOverlay = null;
    this.surveyStreaming = null;
    this.surveyLandmarks = null;
    if (errors.length > 0) throw new AggregateError(errors, 'Failed to dispose game resources');
  }
}
