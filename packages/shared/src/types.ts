import type { MoonPhaseKey } from './astronomy';
import type { FestivalKey, TimePeriodKey, WeatherKey } from './environment';
import type {
  BgmScene,
  BoatStyle,
  EmoteId,
  EquippedFireworkId,
  EquippedWeaponId,
  GameMode,
  LandVehicleStyle,
  SeasonKey,
  SkinId,
  TeamId,
  VehicleMode,
  WeaponId,
} from './skins';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export interface LandmarkSummary {
  id: string;
  name: string;
  poem: string;
  x: number;
  z: number;
  yaw?: number;
  district?: string;
}

export interface CombatScoreboard {
  mode: GameMode;
  redScore: number;
  blueScore: number;
  playerKills: number;
  playerHits: number;
  birdsCaught: number;
  fishCaught: number;
  timeRemainingSec: number;
  activeTargets: number;
}

export interface KillFeedItem {
  id: number;
  text: string;
  team: TeamId;
  timestamp: number;
}

export interface HitFeedbackEvent {
  id: number;
  damage: number;
  eliminated: boolean;
  kind: 'bot' | 'player' | 'wildlife' | 'vehicle';
  timestamp: number;
}

export interface MinimapTargetDot {
  x: number;
  z: number;
  team: TeamId;
  alive: boolean;
}

export interface AimTargetInfo {
  kind: 'enemy' | 'wildlife';
  name: string;
  distance: number;
  hpRatio?: number;
}

export interface HudSnapshot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speedKmh: number;
  altitude: number;
  nitroRatio: number;
  carGear?: 'D' | 'R' | 'N';
  carDrifting?: boolean;
  carBoosting?: boolean;
  heliPitchDeg?: number;
  heliRollDeg?: number;
  heliAgl?: number;
  heliHoverBrake?: boolean;
  headingDeg?: number;
  vehicle: VehicleMode;
  boatStyle?: BoatStyle;
  landVehicleStyle?: LandVehicleStyle;
  isPassenger: boolean;
  passengerVehicle: VehicleMode | null;
  activeRideId?: string | null;
  activeRideName?: string;
  activeRideSeatLabel?: string;
  activeRideOccupants?: number;
  activeRideCapacity?: number;
  canSwitchRideSeat?: boolean;
  canToggleRideCamera?: boolean;
  rideFirstPerson?: boolean;
  firstPerson?: boolean;
  canRingDingdangBell?: boolean;
  canLaunchCoaster?: boolean;
  dingdangVoiceEnabled?: boolean;
  vehicleHp: number;
  vehicleMaxHp: number;
  statusText: string;
  nearPrompt: string;
  actionLabel: string;
  actionCanAct: boolean;
  actionCanSpectate?: boolean;
  hp: number;
  maxHp: number;
  skinId: SkinId;
  weaponId: EquippedWeaponId;
  lastWeaponId?: WeaponId;
  fireworkId: EquippedFireworkId;
  sittingAnywhere: boolean;
  activeEmote: EmoteId | null;
  isNightView: boolean;
  weaponCooldownRatio: number;
  aimTarget: AimTargetInfo | null;
  season: SeasonKey;
  seasonLabel: string;
  timePeriod?: TimePeriodKey;
  timeLabel: string;
  weather?: WeatherKey;
  weatherLabel?: string;
  festival?: FestivalKey;
  festivalLabel?: string;
  scenePresetId?: string | null;
  liveEnvironment?: boolean;
  manualMoonPhase?: MoonPhaseKey | null;
  moonPhaseKey?: MoonPhaseKey;
  moonPhaseLabel?: string;
  solarTerm?: string;
  dayLengthLabel?: string;
  chaoranLit: boolean;
  minghuShowActive: boolean;
  chaoranFireworksActive?: boolean;
  directorActive: boolean;
  bgmScene: BgmScene;
  bgmEnabled: boolean;
  sfxEnabled: boolean;
  quality: GraphicsQuality;
  visitedIds: string[];
  totalLandmarks: number;
  scoreboard: CombatScoreboard;
  targets: MinimapTargetDot[];
}

export interface PerfStats {
  fps: number;
  frameMs: number;
  p95Ms: number;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  quality: GraphicsQuality;
  bloomActive: boolean;
  visibleTrees: number;
  jsHeapMB: number | null;
}
