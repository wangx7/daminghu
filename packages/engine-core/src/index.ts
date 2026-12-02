export { DamingLakeGame, type DamingLakeGameOptions, type GameCallbacks } from './DamingLakeGame';
export { type DaoistAudioMode, type DaoistVoiceClipId } from './daoistVoice';
export { GuofengBgmEngine } from './bgmEngine';
export { CombatSystem, buildWeaponMesh } from './combatSystem';
export {
  computeSplashFalloff,
  resolveBallisticSegment,
  segmentSphereIntersectT,
  selectBestAimTarget,
  traceAuthoritativeBallistic,
  type AimCandidate,
  type AimSelectionResult,
  type BallisticSplashHit,
  type BallisticTarget,
  type BallisticTraceResult,
} from './combatBallistics';
export { buildSeasonalTuanMesh, applySkinToPlayer } from './skinRenderer';
export {
  renderDamingMinimap,
  getMinimapTransform,
  bindMinimapResizeCallback,
  invalidateMinimapCanvasSize,
  MINIMAP_BOUNDS,
  MINIMAP_ASPECT,
} from './minimapRenderer';
export { P2PRoomClient, compute3DRayHit } from './p2pRoomClient';
export { RemotePlayerManager, computeSeatWorldPos, computeVehicleSeatOffset } from './remotePlayerManager';
export {
  PublicRideRegistry,
  createEmptySeatPose,
  rideKindToVehicleMode,
  type PublicRideKind,
  type PublicRideProvider,
  type RideInteractMatch,
  type RideSeatPose,
} from './rides/rideRegistry';
export { createBrowserPlatformAdapter, type PlatformAdapter } from './platformAdapter';
export { disposeObject3D } from './threeDispose';
