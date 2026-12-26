import * as THREE from 'three';
import {
  BOARD_GAME_CATALOG,
  BOARD_GAME_MAP,
  PLAYER_ACTION_MAP,
  ROOFTOP_VIEWPOINTS,
  SEASON_ORDER,
  SKIN_MAP,
  detectCurrentFestival,
  detectCurrentSeason,
  detectCurrentTimePeriod,
  getSkinForSeason,
  normalizeTimePeriod,
  resolveLivingActivity,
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
  type LandVehicleStyle,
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
import { ChaoranFireworksShow } from './chaoranFireworks';
import { GameCombatController, type GameCombatHost } from './gameCombatController';
import {
  applyEnvFestivalMoonAndOverlay,
  applyEnvScenePreset,
  applyEnvSeasonSnow,
  cycleEnvFestival,
  cycleEnvTime,
  cycleEnvWeather,
  resetEnvToLive,
  setEnvFestival,
  setEnvMoonPhase,
  setEnvSeason,
  setEnvTimeMode,
  setEnvWeather,
  syncEnvSpringLakeSteam,
  toggleEnvChaoranFireworks,
  toggleEnvChaoranLight,
  toggleEnvMinghuShow,
  type GameEnvironmentHost,
} from './gameEnvironmentController';
import {
  captureGamePanoramicMap,
  captureGameSceneSnapshot,
  runGameInspectSelfCheck,
  sampleGameSurveyPoint,
  setGameInspectPose,
  type GameInspectContext,
  type SceneSnapshotOptions,
} from './gameInspectTools';
import { buildHudSnapshotIfChanged, type HudSnapshotContext } from './hudSnapshotBuilder';
import { CombatSystem } from './combatSystem';
import { DaoistVoiceEngine, type DaoistAudioMode, type DaoistVoiceClipId } from './daoistVoice';
import { DingdangAudioEngine } from './dingdangAudio';
import { FestivalOverlay } from './festivals';
import { FrameTimings } from './frameTimings';
import { FortuneTellerNpc } from './fortuneNpc';
import { HuxinMagicArena, HUXIN_ARENA_CENTER } from './boardgames/huxinMagicArena';
import { disposeBoardTextureCache } from './boardgames/tabletop3d/textureCanvas';
import type { TabletopHudSnapshot } from './boardgames/tabletop3d';
import { GameInputController } from './gameInputController';
import { GameQualityManager, type GameQualityHost } from './gameQualityManager';
import { GameRideController, type GameRideHost } from './gameRideController';
import { GameTabletopController, type GameTabletopHost } from './gameTabletopController';
import { HandheldFireworksSystem } from './handheldFireworks';
import { clearMinimapCache, renderDamingMinimap } from './minimapRenderer';
import { OverheadChatBubble } from './overheadChatBubble';
import { OverheadNameplate } from './overheadNameplate';
import { P2PRoomClient, type LocalPlayerNetState } from './p2pRoomClient';
import { createBrowserPlatformAdapter, type PlatformAdapter } from './platformAdapter';
import { RemotePlayerManager } from './remotePlayerManager';
import { RenderCadence } from './renderCadence';
import {
  PublicRideRegistry,
  rideKindToVehicleMode,
} from './rides/rideRegistry';
import { applySkinToPlayer } from './skinRenderer';
import { bakeStaticBatches, bakeStaticBatchesAsync } from './staticBatcher';
import { disposeObject3D } from './threeDispose';
import { SatelliteOverlay } from './survey/satelliteOverlay';
import { SurveyLandmarkLoader } from './survey/surveyLandmarks';
import { canStreamSurveyLandmark, sortStartupSurveyLandmarks, SurveyLandmarkStreaming } from './survey/surveyStreaming';

import {
  WorldCollider,
  disposeSignboardCaches,
  refreshSignboardsOnFontsReady,
} from './legacy/collider.js';
import { prepareTerrain } from './prepareTerrain';
import { ChunkWorld } from './legacy/world.js';
import { VegetationSystem } from './legacy/vegetation.js';
import { createLakeWater } from './legacy/water.js';
import { DistrictManager } from './legacy/districts/index.js';
import { LivingWorld } from './legacy/living.js';
import { TuanPlayer } from './legacy/player.js';
import { SkyAndLighting } from './legacy/sky.js';
import { SeasonWeather } from './legacy/seasons.js';
import { MinghuShow } from './legacy/show.js';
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
  private readonly qualityManager: GameQualityManager;
  private readonly rideController = new GameRideController();
  private readonly tabletopController = new GameTabletopController();
  private readonly combatController = new GameCombatController();
  private qualityHost: GameQualityHost | null = null;
  private rideHost: GameRideHost | null = null;
  private tabletopHost: GameTabletopHost | null = null;
  private combatHost: GameCombatHost | null = null;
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
  private director!: DirectorMode;
  private combat!: CombatSystem;
  private remotePlayers!: RemotePlayerManager;
  private room!: P2PRoomClient;

  private wasInOnlineCombatMatch = false;
  private localChatSeq = 1;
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
  private lastInteractionAt = 0;
  private renderPaused = false;
  private inputBlocked = false;
  private tabletopBlocked = false;
  private cachedLivingActivityKey = '';
  private cachedLivingActivity: LivingActivityState | null = null;
  private visitedIds = new Set<string>();
  private rafId: number | null = null;
  private disposed = false;
  private clock = new THREE.Clock();
  private elapsed = 0;
  private hudEmitAcc = 0;
  private lastSpaceDown = 0;
  private aimSensitivity = 1;
  private virtualFire = false;
  private camShake = 0;
  private dialogueActive = false;
  private dialogueCamBlend = 0;
  private netHitSeq = 1;
  private _tmpDialogueLook = new THREE.Vector3();
  private readonly loopTimings = new FrameTimings();
  private readonly renderTimings = new FrameTimings();
  private readonly renderCadence = new RenderCadence();
  private visitedIdsCache: string[] = [];
  private lastHudKey = '';
  private envHost: GameEnvironmentHost | null = null;
  private hudCtx: HudSnapshotContext | null = null;
  private startupFrames = 0;
  private homeOrbit = false;
  private staticBatchGroup: THREE.Group | null = null;
  private lastBatchCullX = 1e9;
  private lastBatchCullZ = 1e9;
  private lastBatchCullQuality: GraphicsQuality | '' = '';
  private lastWorldNightKey = '';
  private lastSurveyLightKey = '';
  private isMobileDevice = false;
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
  private lastPreviewWidth = 0;
  private lastPreviewHeight = 0;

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
    this.isMobileDevice = this.platform.isMobileViewport();
    this.surveyAssetBaseUrl = options.surveyAssetBaseUrl ?? './assets/survey/';
    this.surveyManifestFile = options.surveyManifestFile ?? 'landmarks.json';
    this.surveyOverlayOnStart = Boolean(options.surveyOverlayOnStart);
    this.replacedLandmarkIds = new Set(options.replacedLandmarkIds ?? []);
    const initialQuality: GraphicsQuality =
      options.initialQuality ??
      (this.platform.detectRecommendedQuality?.() ?? (this.platform.isMobileViewport() ? 'medium' : 'high'));
    this.qualityManager = new GameQualityManager(initialQuality);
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
    this.renderer.shadowMap.type =
      this.quality === 'low' || (this.isMobileDevice && this.quality === 'medium')
        ? THREE.PCFShadowMap
        : THREE.PCFSoftShadowMap;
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
    this.renderer.shadowMap.type =
      this.quality === 'low' || (this.isMobileDevice && this.quality === 'medium')
        ? THREE.PCFShadowMap
        : THREE.PCFSoftShadowMap;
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
    if (w !== this.lastPreviewWidth || h !== this.lastPreviewHeight) {
      this.lastPreviewWidth = w;
      this.lastPreviewHeight = h;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      this.sky?.resize?.(w, h);
    }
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
      this.isMobileDevice,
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
    const startupLandmarks = sortStartupSurveyLandmarks(
      landmarks.filter((entry) => !deferredEntries.has(entry)),
    );
    const res = await this.surveyLandmarks.loadEntries(startupLandmarks, {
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
    this.living.setMobileMode?.(this.isMobileDevice);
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
    this.minghuShow = new MinghuShow(this.scene, this.sound, voxelMat, this.collider, this.snowMeshes);
    this.vegetation = new VegetationSystem(this.scene, this.collider, SEASONS[this.seasonIdx]);
    this.vegetation.setMobileMode?.(this.isMobileDevice);
  }

  private async initStageWorldEntitiesAsync(
    startStage: (percent: number, label: string) => Promise<void>,
  ) {
    const voxelMat = this.voxelMat;
    this.living = new LivingWorld(this.scene, voxelMat, this.collider);
    this.living.setMobileMode?.(this.isMobileDevice);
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
    this.minghuShow = new MinghuShow(this.scene, this.sound, voxelMat, this.collider, this.snowMeshes);
    await startStage(79, '栽种满岸垂柳与湖畔荷塘…');
    this.vegetation = new VegetationSystem(this.scene, this.collider, SEASONS[this.seasonIdx]);
    this.vegetation.setMobileMode?.(this.isMobileDevice);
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
    this.weather = new SeasonWeather(this.scene, SEASONS[this.seasonIdx], this.collider);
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
    this.sky.registerDynamicLight(this.huxinArena.getVirtualLight());
    this.sky.registerDynamicLight(this.fortuneNpc.lanternLight);
    for (const fl of this.chaoranFireworks.getVirtualLights()) {
      this.sky.registerDynamicLight(fl);
    }
    this.director = new DirectorMode({
      camera: this.camera,
      world: this.world,
      sky: this.sky,
      getCruise: () => this.coreRefs?.cruise ?? null,
      onStateChange: (active: boolean) => {
        if (!active) {
          this.syncSpringLakeSteam();
          this.syncBgmScene();
        }
        this.emitHud();
      },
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
    // 注册跑车动态障碍回调：精确拦截泉水叮铛车（OBB）、环湖行人、AI 对手及联机好友/载具，彻底防穿人穿车
    this.player.dynamicObstacleAt = (wx: number, wy: number, wz: number): string | null => {
      const buses = this.living?.buses;
      if (buses) {
        for (let i = 0; i < buses.length; i++) {
          const b = buses[i];
          if (wy < b.y - 0.4 || wy > b.y + 3.6) continue;
          const dx = wx - b.x;
          const dz = wz - b.z;
          if (dx * dx + dz * dz > 26) continue;
          const cos = Math.cos(b.yaw);
          const sin = Math.sin(b.yaw);
          const lx = dx * cos - dz * sin;
          const lz = dx * sin + dz * cos;
          if (Math.abs(lx) <= 1.52 && Math.abs(lz) <= 3.72) {
            b.ringBell?.();
            return 'bus';
          }
        }
      }
      const peds = this.living?.pedestrians;
      if (peds) {
        for (let i = 0; i < peds.length; i++) {
          const p = peds[i];
          if (wy < p.y - 0.3 || wy > p.y + 1.95) continue;
          const dx = wx - p.x;
          const dz = wz - p.z;
          if (dx * dx + dz * dz <= 0.58 * 0.58) {
            p.yielding = true;
            return 'ped';
          }
        }
      }
      if (this.combat?.hitsBotPoint(wx, wy, wz, 0.65)) return 'bot';
      if (this.remotePlayers?.hitsRemotePoint(wx, wy, wz, this.room?.currentPassengerOf ?? null, this.room?.currentPlayerId ?? '')) {
        return 'remote';
      }
      return null;
    };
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
          const vLabel =
            info.driverVehicle === 'car'
              ? '敞篷跑车副驾'
              : info.driverVehicle === 'moto'
                ? '体素摩托后座'
                : info.driverVehicle === 'heli'
                  ? '直升机舱位'
                  : '四人游湖船乘客座';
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

        if (this.room.isHostAuthority) {
          if (!sync.game && sync.seats.length === 0) {
            this.huxinArena.clearTableGame();
          } else {
            this.huxinArena.setMultiplayerContext(mpCtx);
          }
        } else {
          this.huxinArena.syncRemoteTableGame(sync.game, sync.state, mpCtx);
        }

        // 先同步远程桌游状态（含跳棋玩家人数），再计算真实物理圆凳坐姿，防止客机跳棋坐姿按旧人数错位！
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
      isTabletopBlocked: () => this.tabletopBlocked,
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
    if (this.player) {
      const isMobileLandscape =
        w > h &&
        h <= 520 &&
        (Boolean(this.platform.isCoarsePointer?.()) || this.platform.isMobileViewport());
      // 手机横屏适当拉近第三人称视角，让角色、车体与近景道路在窄高屏下更饱满易判断
      this.player.mobileLandscapeCamScale = isMobileLandscape ? 0.68 : 1.0;
    }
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
    if (this.localRideId && this.player.isCoasterFirstPerson?.()) {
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

  isFirstPerson(): boolean {
    return !!this.player?.firstPerson;
  }

  toggleFirstPerson(force?: boolean, options?: { silent?: boolean }): boolean {
    if (!this.player) return false;
    const next = typeof force === 'boolean' ? force : !this.player.firstPerson;
    if (next && this.director?.active && !options?.silent) {
      this.director.stopTour();
    }
    this.player.firstPerson = next;
    // 在过山车上显式切换全局视角时同步清除临时覆盖，确保与用户操作一致
    if (this.player.activeRideKind === 'coaster') {
      this.player.coasterViewOverride = null;
      this.player.rideFirstPerson = next;
    }
    if (next) {
      if (
        this.player.inCar ||
        this.player.inHeli ||
        this.player.inBoat ||
        this.player.activeRideId ||
        this.player.ridingBus ||
        this.player.ridingCruise ||
        this.player.sittingSeat
      ) {
        this.player.camYaw = this.player.yaw + Math.PI;
      }
      this.player.camPitch = THREE.MathUtils.clamp(this.player.camPitch ?? 0.06, -0.35, 0.22);
      this.player.fpLookYaw = 0;
      this.player.fpLookPitch = 0;
      this.player._fpQuatInit = false;
      this.player.manualLookCooldown = 0;
    } else if (this.player.tuanMesh) {
      const keepHidden = !!this.player.isCoasterFirstPerson?.();
      this.player.tuanMesh.visible = !keepHidden;
    }
    if (this.camera && !this.director?.active && this.huxinArena?.stage === 'idle') {
      this.player.updateCamera(this.camera, 0.016);
    }
    this.emitHud(true);
    if (!options?.silent) {
      this.callbacks.onNotice?.(
        next ? '第一视角模式' : '第三视角模式',
        next ? '已开启沉浸第一视角（按 V 或在「设置」中切换）' : '已恢复第三人称跟拍视角',
      );
    }
    return next;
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
    if (this.inputBlocked && (moveX !== 0 || moveZ !== 0)) {
      this.virtualInput.moveX = 0;
      this.virtualInput.moveZ = 0;
      return;
    }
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
    if (pressed && this.inputBlocked) return;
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
    const inCoopSparring =
      this.room.active && (this.combat.weaponId !== null || this.room.currentHp < 100 || !this.room.currentAlive);
    const inCombatMode =
      this.room.isCombatMatch ||
      inCoopSparring ||
      this.combat.mode === 'practice_solo' ||
      this.combat.mode === 'practice_team';
    const visible =
      inCombatMode &&
      !this.homeOrbit &&
      !this.director.active &&
      !this.player?.firstPerson &&
      !((this.room.isCombatMatch || inCoopSparring) && !this.room.currentAlive);
    this.localNameplate.setVisible(visible);
    if (visible) {
      const hp =
        this.room.isCombatMatch || inCoopSparring
          ? Math.round(this.room.currentHp)
          : Math.round(this.combat.playerHp);
      const team = this.room.isCombatMatch || inCoopSparring ? this.room.localTeam : this.combat.playerTeam;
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
    const maxDist = this.isMobileDevice
      ? (level === 'low' ? 350 : level === 'medium' ? 435 : level === 'ultra' ? 540 : 495)
      : (level === 'low' ? 420 : level === 'medium' ? 500 : level === 'ultra' ? 585 : 545);
    const shadowDist = this.isMobileDevice
      ? (level === 'low' ? 68 : level === 'medium' ? 84 : level === 'ultra' ? 120 : 104)
      : (level === 'low' ? 78 : level === 'medium' ? 104 : level === 'ultra' ? 142 : 128);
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
    this.surveyLandmarks?.updateCulling(focusPos, maxDist, shadowDist);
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
    const worldNightKey = `${Math.round((this.sky.nightFactor ?? 0) * 50)}_${Math.round(lampFactor * 50)}`;
    if (worldNightKey !== this.lastWorldNightKey) {
      this.lastWorldNightKey = worldNightKey;
      this.world.setNightFactor(this.sky.nightFactor, lampFactor);
    }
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

  setTabletopBlocked(blocked: boolean) {
    this.tabletopBlocked = blocked;
  }

  private get quality(): GraphicsQuality {
    return this.qualityManager.quality;
  }

  private get effectiveQuality(): GraphicsQuality {
    return this.qualityManager.effectiveQuality;
  }

  private get localRideId(): string | null {
    return this.rideController.localRideId;
  }

  private get localRideSeatIndex(): number {
    return this.rideController.localRideSeatIndex;
  }

  private get tmpRidePose() {
    return this.rideController.tmpRidePose;
  }

  private get autoSlideCooldown(): number {
    return this.rideController.autoSlideCooldown;
  }

  private set autoSlideCooldown(v: number) {
    this.rideController.autoSlideCooldown = v;
  }

  private get arenaSweepCamTimer(): number {
    return this.tabletopController.arenaSweepCamTimer;
  }

  private set arenaSweepCamTimer(v: number) {
    this.tabletopController.arenaSweepCamTimer = v;
  }

  private get fireworkId(): EquippedFireworkId {
    return this.combatController.fireworkId;
  }

  private get lastCombatWeaponId(): WeaponId {
    return this.combatController.lastCombatWeaponId;
  }

  private getQualityHost(): GameQualityHost {
    if (!this.qualityHost) {
      const self = this;
      this.qualityHost = {
        get isMobileDevice() { return self.isMobileDevice; },
        get platform() { return self.platform; },
        get renderer() { return self.renderer; },
        get player() { return self.player; },
        get room() { return self.room; },
        get world() { return self.world; },
        get vegetation() { return self.vegetation; },
        get water() { return self.water; },
        get sky() { return self.sky; },
        get weather() { return self.weather; },
        get bgm() { return self.bgm; },
        get renderTimings() { return self.renderTimings; },
        get loopTimings() { return self.loopTimings; },
        getRenderIntervalMs: (now) => self.getRenderIntervalMs(now),
        updateStaticBatchCulling: (focusPos, force) => self.updateStaticBatchCulling(focusPos, force),
        resize: () => self.resize(),
        emitHud: (force) => self.emitHud(force),
        onNotice: (title, body) => self.callbacks.onNotice?.(title, body),
      };
    }
    return this.qualityHost;
  }

  private getRideHost(): GameRideHost {
    if (!this.rideHost) {
      const self = this;
      this.rideHost = {
        get player() { return self.player; },
        get world() { return self.world; },
        get living() { return self.living; },
        get camera() { return self.camera; },
        get sky() { return self.sky; },
        get sound() { return self.sound; },
        get bgm() { return self.bgm; },
        get dingdangAudio() { return self.dingdangAudio; },
        get director() { return self.director; },
        get room() { return self.room; },
        get rideRegistry() { return self.rideRegistry; },
        get simTime() { return self.simTime; },
        unlockAudio: () => self.boundUnlockAudio(),
        emitHud: (force) => self.emitHud(force),
        onNotice: (title, body) => self.callbacks.onNotice?.(title, body),
      };
    }
    return this.rideHost;
  }

  private getTabletopHost(): GameTabletopHost {
    if (!this.tabletopHost) {
      const self = this;
      this.tabletopHost = {
        get player() { return self.player; },
        get world() { return self.world; },
        get camera() { return self.camera; },
        get renderer() { return self.renderer; },
        get director() { return self.director; },
        get huxinArena() { return self.huxinArena; },
        get inputController() { return self.inputController; },
        get room() { return self.room; },
        get bgm() { return self.bgm; },
        get hasActiveWeapon() { return self.combat.weaponId !== null; },
        get hasActiveFirework() { return self.combatController.fireworkId !== null; },
        unlockAudio: () => self.boundUnlockAudio(),
        prepareForTeleport: () => self.prepareForTeleport(),
        stowWeapon: () => self.setWeapon(null),
        stowFirework: () => self.setFireworkTool(null, true),
        emitHud: (force) => self.emitHud(force),
        onOpenMagicArena: () => self.callbacks.onOpenMagicArena?.(),
        onIslandThemeChanged: (theme) => self.callbacks.onIslandThemeChanged?.(theme),
        onNotice: (title, body) => self.callbacks.onNotice?.(title, body),
      };
    }
    return this.tabletopHost;
  }

  private getCombatHost(): GameCombatHost {
    if (!this.combatHost) {
      const self = this;
      this.combatHost = {
        get player() { return self.player; },
        get camera() { return self.camera; },
        get collider() { return self.collider; },
        get combat() { return self.combat; },
        get handheldFireworks() { return self.handheldFireworks; },
        get remotePlayers() { return self.remotePlayers; },
        get room() { return self.room; },
        get bgm() { return self.bgm; },
        get platform() { return self.platform; },
        get inputController() { return self.inputController; },
        get keys() { return self.keys; },
        get inputBlocked() { return self.inputBlocked; },
        get virtualFire() { return self.virtualFire; },
        get localRideId() { return self.rideController.localRideId; },
        get elapsed() { return self.elapsed; },
        clearVirtualFire: () => { self.virtualFire = false; },
        releasePointerLock: () => self.releasePointerLock(),
        unlockAudio: () => self.boundUnlockAudio(),
        addCameraShake: (amount) => { self.camShake = Math.max(self.camShake, amount); },
        emitHud: (force) => self.emitHud(force),
        onNotice: (title, body) => self.callbacks.onNotice?.(title, body),
      };
    }
    return this.combatHost;
  }

  setQuality(level: GraphicsQuality) {
    this.qualityManager.setQuality(this.getQualityHost(), level);
  }

  private isFlightRenderingActive() {
    return this.qualityManager.isFlightRenderingActive({ player: this.player, room: this.room });
  }

  private getPixelRatioCap(level: GraphicsQuality, isFlying: boolean) {
    return this.qualityManager.getPixelRatioCap(this.isMobileDevice, level, isFlying);
  }

  private syncFlightQuality(forceApplyDpr = false) {
    this.qualityManager.syncFlightQuality(this.getQualityHost(), forceApplyDpr);
  }

  private updateDynamicQualityGovernor(dt: number, now: number) {
    this.qualityManager.updateDynamicQualityGovernor(this.getQualityHost(), dt, now);
  }

  private applyQualitySettings(level: GraphicsQuality) {
    this.qualityManager.applyQualitySettings(this.getQualityHost(), level);
  }

  setSkin(skinId: SkinId) {
    this.skinId = skinId;
    applySkinToPlayer(this.player, SKIN_MAP[skinId]);
    this.bgm.playUiClick();
    this.callbacks.onNotice?.('换装成功', `已穿戴「${SKIN_MAP[skinId].name}」`);
    this.emitHud();
  }

  private syncArmedCameraState() {
    this.combatController.syncArmedCameraState({ combat: this.combat, player: this.player });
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
    this.combatController.setWeapon(this.getCombatHost(), weaponId, silent);
  }

  /** 一键拔出上次使用的趁手兵器（在游乐场、自由漫游或放烟花时皆可秒切进入战斗态） */
  equipPreferredWeapon(): WeaponId {
    return this.combatController.equipPreferredWeapon(this.getCombatHost());
  }

  /** 循环秒切已解锁武器列表（单手轮盘快捷切枪） */
  cycleWeapon(unlockedList?: readonly WeaponId[]): WeaponId {
    return this.combatController.cycleWeapon(this.getCombatHost(), unlockedList);
  }

  /** 装备或收起随身烟花道具（加特林 / 仙女棒 / 高空礼花筒 / 地面喷泉），独立于战斗武器 */
  setFireworkTool(toolId: EquippedFireworkId, silent = false) {
    this.combatController.setFireworkTool(this.getCombatHost(), toolId, silent);
  }

  /** 循环切换 4 款随身烟花（未装备时直接拿出加特林烟花！） */
  cycleFireworkTool(allowStow = false) {
    this.combatController.cycleFireworkTool(this.getCombatHost(), allowStow);
  }

  /** 触发当前手持烟花（全图任意楼顶/湖畔/船上/草地皆可自由燃放，并同步广播给联机好友） */
  fireHandheldFirework() {
    this.combatController.fireHandheldFirework(this.getCombatHost());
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

  /** 统一退出公共设施、联机副驾乘客与全景巡游态，防止瞬移/大秀/入座棋牌后下一帧被拉回 */
  private prepareForTeleport() {
    if (this.localRideId) this.leavePublicRide();
    if (this.room.currentPassengerOf) this.room.requestLeaveVehicle(false);
    if (this.director.active) this.director.stopTour();
  }

  /** 一键传送到精选楼顶/高台观景机位 */
  teleportToRooftop(viewpointId: string) {
    if (this.room.isCombatMatch) {
      this.callbacks.onNotice?.('对战公平', '联机对战进行中不可使用楼顶瞬移传送！');
      return;
    }
    const vp = ROOFTOP_VIEWPOINTS.find((v) => v.id === viewpointId);
    if (!vp) return;
    this.prepareForTeleport();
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
    this.tabletopController.enterHuxinMagicArena(this.getTabletopHost(), autoTeleport);
  }

  /** 不入座自由近景围观湖心亭正在进行的 3D 棋局（所有圆凳角色完整可见，支持发头顶冒泡弹幕！） */
  enterHuxinSpectator() {
    this.tabletopController.enterHuxinSpectator(this.getTabletopHost());
  }

  leaveHuxinMagicArena() {
    this.tabletopController.leaveHuxinMagicArena(this.getTabletopHost());
  }

  selectMagicCubeGame(kind: BoardGameKind) {
    this.tabletopController.selectMagicCubeGame(this.getTabletopHost(), kind);
  }

  launchMagicArenaGame(kind: BoardGameKind) {
    this.tabletopController.launchMagicArenaGame(this.getTabletopHost(), kind);
  }

  openMagicCubeSelector() {
    this.tabletopController.openMagicCubeSelector(this.getTabletopHost());
  }

  useTabletopCameraControl() {
    this.tabletopController.useTabletopCameraControl(this.getTabletopHost());
  }

  toggleTabletopSettlement() {
    this.tabletopController.toggleTabletopSettlement(this.getTabletopHost());
  }

  performTabletopAction(action: string, payload?: unknown) {
    this.tabletopController.performTabletopAction(this.getTabletopHost(), action, payload);
  }

  getTabletopHudSnapshot(): TabletopHudSnapshot {
    return this.tabletopController.getTabletopHudSnapshot({ huxinArena: this.huxinArena });
  }

  /** 触发湖心岛全岛 3D 流光扫过魔法变身（同时广播给联机全房间） */
  triggerIslandMagicTransform(theme: BoardGameKind | null) {
    this.tabletopController.triggerIslandMagicTransform(this.getTabletopHost(), theme);
  }

  getActiveIslandTheme(): BoardGameKind | null {
    return this.tabletopController.getActiveIslandTheme({ huxinArena: this.huxinArena });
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
    return this.combatController.resolveAimRaycast(this.getCombatHost());
  }

  fireWeapon() {
    this.combatController.fireWeapon(this.getCombatHost());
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

  cancelMultiplayerConnect() {
    this.room.cancelConnection();
  }

  reconnectMultiplayerSignaling() {
    this.room.reconnectSignaling();
  }

  setP2PNetworkOptions(options: import('@daminghu/shared').P2PNetworkOptions) {
    this.room.setNetworkOptions(options);
  }

  getP2PNetworkOptions(): import('@daminghu/shared').P2PNetworkOptions {
    return this.room.getNetworkOptions();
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
    this.prepareForTeleport();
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

  private getEnvHost(): GameEnvironmentHost {
    if (this.envHost) return this.envHost;
    const self = this;
    this.envHost = {
      get seasonIdx() { return self.seasonIdx; },
      set seasonIdx(v) { self.seasonIdx = v; },
      get weatherKey() { return self.weatherKey; },
      set weatherKey(v) { self.weatherKey = v; },
      get festivalKey() { return self.festivalKey; },
      set festivalKey(v) { self.festivalKey = v; },
      get activeScenePresetId() { return self.activeScenePresetId; },
      set activeScenePresetId(v) { self.activeScenePresetId = v; },
      get liveEnvironment() { return self.liveEnvironment; },
      set liveEnvironment(v) { self.liveEnvironment = v; },
      get manualMoonPhase() { return self.manualMoonPhase; },
      set manualMoonPhase(v) { self.manualMoonPhase = v; },
      get snowCapsBatched() { return self.snowCapsBatched; },
      set snowCapsBatched(v) { self.snowCapsBatched = v; },
      get renderPaused() { return self.renderPaused; },
      get snowMeshes() { return self.snowMeshes; },
      get voxelMat() { return self.voxelMat; },
      get coreRefs() { return self.coreRefs; },
      get player() { return self.player; },
      get world() { return self.world; },
      get vegetation() { return self.vegetation; },
      get water() { return self.water; },
      get weather() { return self.weather; },
      get sky() { return self.sky; },
      get sound() { return self.sound; },
      get bgm() { return self.bgm; },
      get festivals() { return self.festivals; },
      get surveyLandmarks() { return self.surveyLandmarks; },
      get chaoranFireworks() { return self.chaoranFireworks; },
      get minghuShow() { return self.minghuShow; },
      get room() { return self.room; },
      boundUnlockAudio: () => this.boundUnlockAudio(),
      syncBgmScene: () => this.syncBgmScene(),
      prepareForTeleport: () => this.prepareForTeleport(),
      renderSingleFrame: () => this.renderSingleFrame(),
      emitHud: (force?: boolean) => this.emitHud(force),
      onNotice: this.callbacks.onNotice,
    };
    return this.envHost;
  }

  private getLivingActivity(): LivingActivityState {
    const period = normalizeTimePeriod(this.sky?.mode) ?? 'morning';
    const key = `${period}|${this.weatherKey}`;
    if (this.cachedLivingActivity && this.cachedLivingActivityKey === key) {
      return this.cachedLivingActivity;
    }
    this.cachedLivingActivityKey = key;
    this.cachedLivingActivity = resolveLivingActivity(period, this.weatherKey);
    return this.cachedLivingActivity;
  }

  private applyFestivalMoonAndOverlay(festival: FestivalKey) {
    applyEnvFestivalMoonAndOverlay(this.getEnvHost(), festival);
  }

  private syncSpringLakeSteam() {
    syncEnvSpringLakeSteam(this.getEnvHost());
  }

  private applySeasonSnow(season: SeasonKey) {
    applyEnvSeasonSnow(this.getEnvHost(), season);
  }

  setSeason(season: SeasonKey, opts?: { keepPreset?: boolean; keepWeather?: boolean }): SeasonKey {
    return setEnvSeason(this.getEnvHost(), season, opts);
  }

  cycleSeason(): SeasonKey {
    const nextKey = SEASONS[(this.seasonIdx + 1) % SEASONS.length];
    this.setSeason(nextKey);
    this.bgm.playUiClick();
    return nextKey;
  }

  setTimeMode(mode: TimePeriodKey, opts?: { keepPreset?: boolean }): string {
    return setEnvTimeMode(this.getEnvHost(), mode, opts);
  }

  cycleTime(): string {
    return cycleEnvTime(this.getEnvHost());
  }

  setWeather(weather: WeatherKey, opts?: { keepPreset?: boolean }): WeatherKey {
    return setEnvWeather(this.getEnvHost(), weather, opts);
  }

  cycleWeather(): WeatherKey {
    return cycleEnvWeather(this.getEnvHost());
  }

  setFestival(festival: FestivalKey, opts?: { keepPreset?: boolean }): FestivalKey {
    return setEnvFestival(this.getEnvHost(), festival, opts);
  }

  cycleFestival(): FestivalKey {
    return cycleEnvFestival(this.getEnvHost());
  }

  setMoonPhase(phase: MoonPhaseKey | null, opts?: { keepPreset?: boolean }): void {
    setEnvMoonPhase(this.getEnvHost(), phase, opts);
  }

  /** 一键切换「大明湖八景」精华组合预设 */
  applyScenePreset(presetId: string): boolean {
    return applyEnvScenePreset(this.getEnvHost(), presetId);
  }

  /** 恢复默认「此刻大明湖（Live）」：完全跟随现实日期、济南天文昼夜与真实月相节庆 */
  resetToLiveEnvironment(): void {
    resetEnvToLive(this.getEnvHost());
  }

  getAstronomySnapshot(): JinanAstronomySnapshot | null {
    return (this.sky?.astronomy as JinanAstronomySnapshot | undefined) ?? null;
  }

  toggleChaoranLight(): boolean {
    return toggleEnvChaoranLight(this.getEnvHost());
  }

  toggleChaoranFireworks(): boolean {
    return toggleEnvChaoranFireworks(this.getEnvHost());
  }

  toggleMinghuShow(): boolean {
    return toggleEnvMinghuShow(this.getEnvHost());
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
    this.rideController.clearLocalRideSilent({
      room: this.room,
      rideRegistry: this.rideRegistry,
      player: this.player,
    });
  }

  private applyLocalRideState(rideId: string | null, seatIndex: number) {
    this.rideController.applyLocalRideState(this.getRideHost(), rideId, seatIndex);
  }

  boardPublicRide(rideId: string, preferredSeat?: number) {
    this.rideController.boardPublicRide(this.getRideHost(), rideId, preferredSeat);
  }

  switchRideSeat() {
    this.rideController.switchRideSeat(this.getRideHost());
  }

  leavePublicRide(celebrateSlide = false) {
    this.rideController.leavePublicRide(this.getRideHost(), celebrateSlide);
  }

  toggleRideCamera() {
    this.rideController.toggleRideCamera(this.getRideHost());
  }

  ringDingdangBell() {
    this.rideController.ringDingdangBell(this.getRideHost());
  }

  launchRollerCoaster() {
    this.rideController.launchRollerCoaster(this.getRideHost());
  }

  toggleDingdangVoice(): boolean {
    return this.rideController.toggleDingdangVoice(this.getRideHost());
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

  setLandVehicleStyle(style: LandVehicleStyle, options?: { silent?: boolean }) {
    const ok = this.player.setLandVehicleStyle?.(style) ?? false;
    if (!ok) {
      if (!options?.silent) {
        this.callbacks.onNotice?.('空间偏窄', '当前道路较窄，请驶向稍宽路面再切换为敞篷跑车');
      }
      return false;
    }
    if (!options?.silent) {
      this.bgm.playUiClick();
      this.callbacks.onNotice?.(
        '切换座驾',
        style === 'moto'
          ? '已切换为「体素摩托」（窄身穿小径、过弯自动压弯！）'
          : '已切换为「敞篷跑车」（双人兜风、环湖漂移甩尾！）',
      );
    }
    this.emitHud(true);
    return true;
  }

  toggleLandVehicleStyle(): LandVehicleStyle {
    const next: LandVehicleStyle = this.player.landVehicleStyle === 'moto' ? 'car' : 'moto';
    this.setLandVehicleStyle(next);
    return this.player.landVehicleStyle === 'moto' ? 'moto' : 'car';
  }

  toggleCar() {
    if (this.inputBlocked) return;
    if (this.room.isCombatMatch && !this.room.currentAlive) return;
    if (this.director.active) this.director.stopTour();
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
      this.callbacks.onNotice?.(
        '暂不可召唤座驾',
        '请先回到开阔陆地步行状态再召唤跑车或摩托',
      );
    }
    this.emitHud(true);
  }

  toggleHeli() {
    if (this.inputBlocked) return;
    if (this.room.isCombatMatch && !this.room.currentAlive) return;
    if (this.director.active) this.director.stopTour();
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
    if (this.inputBlocked) return;
    if (this.director.active) this.director.stopTour();
    if (this.room.currentPassengerOf) this.room.requestLeaveVehicle(false);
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
    if (this.inputBlocked) return;
    this.boundUnlockAudio();
    if (this.director.active) this.director.stopTour();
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
    if (this.inputBlocked) return;
    this.boundUnlockAudio();
    if (this.director.active) this.director.stopTour();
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
    this.prepareForTeleport();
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

  private getInspectContext(): GameInspectContext {
    return {
      platform: this.platform,
      renderer: this.renderer,
      camera: this.camera,
      director: this.director,
      sky: this.sky,
      player: this.player,
      world: this.world,
      vegetation: this.vegetation,
      water: this.water,
      districts: this.districts,
      coreRefs: this.coreRefs,
      living: this.living,
      minghuShow: this.minghuShow,
      chaoranFireworks: this.chaoranFireworks,
      surveyLandmarks: this.surveyLandmarks,
      collider: this.collider,
      replacedLandmarkIds: this.replacedLandmarkIds,
      getElapsed: () => this.elapsed,
      updateStaticBatchCulling: (focusPos, force) => this.updateStaticBatchCulling(focusPos, force),
      renderMinimap: (canvas, detailed, highlightedLandmarkId) =>
        this.renderMinimap(canvas, detailed, highlightedLandmarkId),
      triggerEAction: () => this.triggerEAction(),
      emitHud: (force) => this.emitHud(force),
      onNotice: this.callbacks.onNotice,
    };
  }

  captureSceneSnapshot(optsOrTitle?: string | SceneSnapshotOptions): string {
    return captureGameSceneSnapshot(this.getInspectContext(), optsOrTitle);
  }

  setInspectPose(x: number, y: number, z: number, yaw: number, camPitch = 0.08, camDist = 15) {
    setGameInspectPose(this.getInspectContext(), x, y, z, yaw, camPitch, camDist);
  }

  capturePanoramicMapSnapshot(title?: string): string {
    return captureGamePanoramicMap(this.getInspectContext(), title);
  }

  runInspectSelfCheck(): { ok: boolean; summary: string } {
    return runGameInspectSelfCheck(this.getInspectContext());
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
      if (this.huxinArena.stage !== 'idle' && !this.tabletopBlocked) {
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
      } else if (this.player.inCar) {
        this.toggleLandVehicleStyle();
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
        this.toggleFirstPerson();
      }
    }
    if (e.code === 'Escape' && this.director.active) {
      e.preventDefault();
      this.director.stopTour();
      return;
    }
    if (
      this.director.active &&
      ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)
    ) {
      this.director.stopTour();
    }
  }

  private getVehicleMode(): VehicleMode {
    if (this.localRideId) {
      const ride = this.rideRegistry.get(this.localRideId);
      if (ride) return rideKindToVehicleMode(ride.kind);
    }
    if (this.player.inCar) return this.player.landVehicleStyle === 'moto' ? 'moto' : 'car';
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
    if (this.dialogueActive === active) return;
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

  private emitHud(force = true) {
    if (!this.callbacks.onHudUpdate) return;
    const ctx = this.hudCtx ?? (this.hudCtx = {
      seasonKey: SEASONS[this.seasonIdx],
      weatherKey: this.weatherKey,
      festivalKey: this.festivalKey,
      activeScenePresetId: this.activeScenePresetId,
      liveEnvironment: this.liveEnvironment,
      manualMoonPhase: this.manualMoonPhase,
      skinId: this.skinId,
      quality: this.quality,
      lastCombatWeaponId: this.lastCombatWeaponId,
      fireworkId: this.fireworkId,
      localRideId: this.localRideId,
      localRideSeatIndex: this.localRideSeatIndex,
      visitedIdsCache: this.visitedIdsCache,
      player: this.player,
      sky: this.sky,
      director: this.director,
      minghuShow: this.minghuShow,
      chaoranFireworks: this.chaoranFireworks,
      room: this.room,
      remotePlayers: this.remotePlayers,
      rideRegistry: this.rideRegistry,
      combat: this.combat,
      bgm: this.bgm,
      dingdangAudio: this.dingdangAudio,
      huxinArena: this.huxinArena,
      getVehicleMode: () => this.getVehicleMode(),
      canInteractWithHuxinArena: () => this.canInteractWithHuxinArena(),
      canInteractWithFortuneNpc: () => this.canInteractWithFortuneNpc(),
      resolveAimTarget: () => this.resolveAimRaycast()?.target ?? null,
    });
    ctx.seasonKey = SEASONS[this.seasonIdx];
    ctx.weatherKey = this.weatherKey;
    ctx.festivalKey = this.festivalKey;
    ctx.activeScenePresetId = this.activeScenePresetId;
    ctx.liveEnvironment = this.liveEnvironment;
    ctx.manualMoonPhase = this.manualMoonPhase;
    ctx.skinId = this.skinId;
    ctx.quality = this.quality;
    ctx.lastCombatWeaponId = this.lastCombatWeaponId;
    ctx.fireworkId = this.fireworkId;
    ctx.localRideId = this.localRideId;
    ctx.localRideSeatIndex = this.localRideSeatIndex;
    ctx.visitedIdsCache = this.visitedIdsCache;
    const next = buildHudSnapshotIfChanged(ctx, this.lastHudKey, force);
    if (!next) return;
    this.lastHudKey = next.hudKey;
    this.callbacks.onHudUpdate(next.snapshot);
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
    this.combatController.updateFiring(this.getCombatHost(), dt);
  }

  private loop = () => {
    if (this.disposed) return;
    this.rafId = this.platform.requestAnimationFrame(this.loop);
    const now = this.platform.now();
    // 首页同步降低模拟频率，跳过的时间由下一次 getDelta 累计；联机仍按原频率同步。
    const throttleHome = this.homeOrbit && !this.renderPaused && !this.room.active;
    if (throttleHome && !this.renderCadence.shouldRender(now, this.getRenderIntervalMs(now))) return;
    if (!this.renderPaused) this.loopTimings.record(now);
    const rawDt = this.clock.getDelta();
    const dt = Math.min(0.05, rawDt);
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
      this.director.getFocusPosition() ?? this.player.pos,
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
    const districtFocus = this.director.active
      ? (this.director.getFocusPosition() ?? this.camera.position)
      : this.player.pos;
    this.districts.update(dt, this.simTime, lampFactor, districtFocus, isGuestSynced, this.sky.nightFactor);
    const chaoranViewer = this.director.active ? this.camera.position : this.player.pos;
    const isInsideChaoran =
      !this.director.active &&
      Math.abs(chaoranViewer.x - 513) < 22 &&
      Math.abs(chaoranViewer.z + 69.5) < 22;
    const surveyLightKey = `${Math.round(lampFactor * 50)}_${Math.round((this.sky.chaoranGlowVal ?? 0) * 50)}_${isInsideChaoran ? 1 : 0}`;
    if (surveyLightKey !== this.lastSurveyLightKey) {
      this.lastSurveyLightKey = surveyLightKey;
      this.surveyLandmarks?.updateLighting(lampFactor, this.sky.chaoranGlowVal, isInsideChaoran);
    }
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
      if (this.camera.near !== 0.5) {
        this.camera.near = 0.5;
        this.camera.updateProjectionMatrix();
      }
      if (this.player.tuanMesh && !this.player.tuanMesh.visible) {
        this.player.tuanMesh.visible = true;
      }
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
        const minSep = this.player.inMoto ? 2.15 : (this.player.inCar || this.player.inBoat ? 2.85 : 1.95);
        const colR = this.player.inMoto ? 0.48 : (this.player.inCar ? 0.72 : 0.38);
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
          // 消解朝向对手内部的水平残余速度分量，使贴身走位顺滑绕行不顶模（开车时同步衰减 carSpeed）
          const nx = totalDx / pushLen;
          const nz = totalDz / pushLen;
          const inward = (this.player.velX || 0) * nx + (this.player.velZ || 0) * nz;
          if (inward < 0) {
            this.player.velX -= inward * nx;
            this.player.velZ -= inward * nz;
          }
          if (this.player.inCar) {
            const carDirX = Math.sin(this.player.yaw);
            const carDirZ = Math.cos(this.player.yaw);
            const carInward = (carDirX * nx + carDirZ * nz) * (this.player.carSpeed || 0);
            if (carInward < 0) {
              this.player.carSpeed *= 0.25;
            }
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
          if (this.player.tuanMesh) {
            const hideForFp =
              !this.dialogueActive &&
              !!(
                this.player.activeRideId && this.player.activeRideKind === 'coaster'
                  ? this.player.isCoasterFirstPerson?.()
                  : this.player.firstPerson
              );
            if (this.player.tuanMesh.visible === hideForFp) {
              this.player.tuanMesh.visible = !hideForFp;
            }
          }
          this.player.updateCamera(this.camera, dt);
        }
      }
      this.syncFlightQuality();
      this.updateDynamicQualityGovernor(dt, now);
      this.world.update(this.player.pos.x, this.player.pos.z, chunkBudget.max, chunkBudget.budgetMs);
      const vehicleImpact = this.player.consumeVehicleImpact?.();
      if (vehicleImpact) {
        this.camShake = Math.max(this.camShake, vehicleImpact.shake);
        if (vehicleImpact.intensity > 0) {
          this.sound.playCarBump?.(vehicleImpact.intensity);
          this.platform.vibrate?.(Math.round(8 + vehicleImpact.intensity * 14));
        }
      }
      this.updateCameraEffects(dt);
      this.updateFiring(dt);
    }
    this.world.updateHeroLotuses(this.elapsed, dt, this.player);
    const worldNightKey = `${Math.round((this.sky.nightFactor ?? 0) * 50)}_${Math.round(lampFactor * 50)}`;
    if (worldNightKey !== this.lastWorldNightKey) {
      this.lastWorldNightKey = worldNightKey;
      this.world.setNightFactor(this.sky.nightFactor, lampFactor);
    }
    const focusPos = inDirector ? this.camera.position : this.player.pos;
    this.updateStaticBatchCulling(focusPos);
    this.vegetation.update(this.elapsed, this.camera, focusPos);
    this.water.update(this.elapsed, this.player, this.coreRefs.cruises, this.living.rippleEvents);
    this.weather.update(this.elapsed, focusPos, this.sky.nightFactor, this.sky.sun?.color);
    this.festivals?.update(dt, this.elapsed, lampFactor);
    this.minghuShow.update(dt, this.elapsed, focusPos);
    this.huxinArena.update(dt, this.elapsed, focusPos.x, focusPos.z, rawDt);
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
    return sampleGameSurveyPoint(this.player, this.callbacks.onNotice);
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
      () => disposeBoardTextureCache(),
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
