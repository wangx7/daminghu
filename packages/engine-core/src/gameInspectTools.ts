import type * as THREE from 'three';
import { localToWgs84, type TimePeriodKey } from '@daminghu/shared';
import type { WorldCollider } from './legacy/collider.js';
import { LANDMARKS } from './legacy/map_data.js';
import { MINIMAP_ASPECT } from './minimapRenderer';
import type { PlatformAdapter } from './platformAdapter';

export interface SceneSnapshotOptions {
  title?: string;
  camPos?: [number, number, number];
  lookAt?: [number, number, number];
  playerPos?: [number, number];
  playerYaw?: number;
  timeMode?: TimePeriodKey | 'afternoon' | 'night';
  chaoranLit?: boolean;
  fov?: number;
}

export interface GameInspectContext {
  platform: PlatformAdapter;
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  director: { stopTour(): void };
  sky: {
    setMode(mode: string, opts?: Record<string, unknown>): unknown;
    setChaoranLit(lit: boolean): void;
    setFxBloomActive(active: boolean): void;
    invalidateShadow(): void;
    update(dt: number, focusPos: { x: number; y: number; z: number }): void;
    render(): void;
    nightFactor: number;
    lampFactor?: number;
    chaoranGlowVal?: number;
  };
  player: any;
  world: { primeAround(x: number, z: number, radius?: number): void; setNightFactor(n: number, lamp?: number): void };
  vegetation: { update(elapsed: number, camera: THREE.Camera, focusPos: THREE.Vector3): void };
  water: { update(elapsed: number, player: any, cruises: any, ripples: any): void };
  districts: any;
  coreRefs: any;
  living: any;
  minghuShow: { active?: boolean };
  chaoranFireworks: { active: boolean };
  surveyLandmarks: { updateLighting(lamp: number, chaoranGlow?: number): void } | null;
  collider: WorldCollider;
  replacedLandmarkIds: ReadonlySet<string>;
  getElapsed(): number;
  updateStaticBatchCulling(focusPos: { x: number; z: number }, force?: boolean): void;
  renderMinimap(canvas: HTMLCanvasElement, detailed?: boolean, highlightedLandmarkId?: string | null): void;
  triggerEAction(): void;
  emitHud(force?: boolean): void;
  onNotice?: (title: string, body: string) => void;
}

export function captureGameSceneSnapshot(
  ctx: GameInspectContext,
  optsOrTitle?: string | SceneSnapshotOptions,
): string {
  const opts = typeof optsOrTitle === 'string' ? { title: optsOrTitle } : (optsOrTitle ?? {});
  const elapsed = ctx.getElapsed();
  ctx.director.stopTour();
  if (opts.timeMode) {
    ctx.sky.setMode(opts.timeMode);
  }
  if (typeof opts.chaoranLit === 'boolean') {
    ctx.sky.setChaoranLit(opts.chaoranLit);
  }
  if (opts.playerPos) {
    ctx.player.teleport(opts.playerPos[0], opts.playerPos[1], opts.playerYaw ?? 0);
    ctx.player._syncTransform?.(elapsed, 0.016, ctx.sky.nightFactor);
  }
  const prevFov = ctx.camera.fov;
  if (opts.fov) {
    ctx.camera.fov = opts.fov;
    ctx.camera.updateProjectionMatrix();
  }
  if (opts.camPos && opts.lookAt) {
    ctx.camera.position.set(opts.camPos[0], opts.camPos[1], opts.camPos[2]);
    ctx.camera.lookAt(opts.lookAt[0], opts.lookAt[1], opts.lookAt[2]);
    ctx.world.primeAround(opts.camPos[0], opts.camPos[2], 6);
    ctx.world.primeAround(opts.lookAt[0], opts.lookAt[2], 6);
  } else {
    ctx.player.updateCamera(ctx.camera, 0.5);
  }
  ctx.world.primeAround(ctx.player.pos.x, ctx.player.pos.z, 5);
  const focusPos = opts.camPos ? ctx.camera.position : ctx.player.pos;
  const snapLamp = ctx.sky.lampFactor ?? ctx.sky.nightFactor;
  ctx.world.setNightFactor(ctx.sky.nightFactor, snapLamp);
  ctx.updateStaticBatchCulling(focusPos, true);
  ctx.vegetation.update(elapsed, ctx.camera, focusPos);
  ctx.water.update(elapsed, ctx.player, ctx.coreRefs.cruises, ctx.living.rippleEvents);
  ctx.districts.update(0.5, elapsed, snapLamp, focusPos, false, ctx.sky.nightFactor);
  ctx.surveyLandmarks?.updateLighting(snapLamp, ctx.sky.chaoranGlowVal);
  ctx.sky.setFxBloomActive(!!ctx.minghuShow.active || ctx.chaoranFireworks.active);
  ctx.sky.invalidateShadow();
  ctx.sky.update(1.0, focusPos);
  ctx.renderer.info.reset();
  ctx.sky.render();

  const src = ctx.renderer.domElement;
  const w = src.width || 1280;
  const h = src.height || 720;
  const cvs = ctx.platform.createCanvas(w, h);
  cvs.width = w;
  cvs.height = h;
  const g = cvs.getContext('2d');
  if (g) {
    g.drawImage(src, 0, 0, w, h);
    // 叠印右上角 1:1 实时导览小地图与左上角地点角标，方便实机巡检核验
    const miniW = Math.round(Math.min(340, w * 0.23));
    const miniH = Math.round(miniW / MINIMAP_ASPECT);
    const miniCvs = ctx.platform.createCanvas(miniW, miniH);
    miniCvs.width = miniW;
    miniCvs.height = miniH;
    ctx.renderMinimap(miniCvs, false);
    const mx = w - miniW - 20;
    const my = 18;
    g.fillStyle = 'rgba(15, 23, 34, 0.84)';
    g.strokeStyle = 'rgba(234, 185, 73, 0.82)';
    g.lineWidth = 2;
    g.fillRect(mx - 4, my - 4, miniW + 8, miniH + 8);
    g.strokeRect(mx - 4, my - 4, miniW + 8, miniH + 8);
    g.drawImage(miniCvs, mx, my, miniW, miniH);
    if (opts.title) {
      const fontPx = Math.max(18, Math.round(w * 0.015));
      g.font = `bold ${fontPx}px "PingFang SC", "Microsoft YaHei", sans-serif`;
      const padX = Math.round(fontPx * 0.75);
      const boxH = Math.round(fontPx * 2.0);
      const tw = g.measureText(opts.title).width + padX * 2;
      g.fillStyle = 'rgba(15, 23, 34, 0.82)';
      g.fillRect(20, 18, tw, boxH);
      g.strokeRect(20, 18, tw, boxH);
      g.fillStyle = '#fde68a';
      g.textBaseline = 'middle';
      g.fillText(opts.title, 20 + padX, 18 + boxH / 2);
    }
  }
  if (opts.fov) {
    ctx.camera.fov = prevFov;
    ctx.camera.updateProjectionMatrix();
  }
  ctx.emitHud();
  return cvs.toDataURL('image/png');
}

export function setGameInspectPose(
  ctx: GameInspectContext,
  x: number,
  y: number,
  z: number,
  yaw: number,
  camPitch = 0.08,
  camDist = 15,
): void {
  ctx.director.stopTour();
  ctx.player._clearVehicles();
  ctx.player.swimming = false;
  ctx.player.pos.set(x, y, z);
  ctx.player.yaw = yaw;
  ctx.player.camYaw = yaw + Math.PI;
  ctx.player.camPitch = camPitch;
  ctx.player.camDist = camDist;
  ctx.player.smoothCamDist = camDist;
  ctx.player.velX = 0;
  ctx.player.velY = 0;
  ctx.player.velZ = 0;
  ctx.world.primeAround(x, z, 5);
  ctx.player.updateCamera(ctx.camera, 0.5);
  ctx.updateStaticBatchCulling(ctx.player.pos, true);
  ctx.vegetation.update(ctx.getElapsed(), ctx.camera, ctx.player.pos);
  ctx.sky.setFxBloomActive(!!ctx.minghuShow.active || ctx.chaoranFireworks.active);
  ctx.sky.invalidateShadow();
  ctx.sky.update(0.5, ctx.player.pos);
  ctx.renderer.info.reset();
  ctx.sky.render();
}

export function captureGamePanoramicMap(
  ctx: Pick<GameInspectContext, 'platform' | 'renderMinimap'>,
  title = '02 · 大明湖 1:1 等比例实景全景导览图（14座湖心洲岛 · 39座跨水古桥 · 全园古建轮廓）',
): string {
  const mapW = 1520;
  const mapH = Math.round(mapW / MINIMAP_ASPECT);
  const headH = 64;
  const cvs = ctx.platform.createCanvas(mapW, mapH + headH);
  cvs.width = mapW;
  cvs.height = mapH + headH;
  const g = cvs.getContext('2d');
  if (g) {
    g.fillStyle = '#0f1722';
    g.fillRect(0, 0, mapW, mapH + headH);
    g.strokeStyle = 'rgba(234, 185, 73, 0.85)';
    g.lineWidth = 2;
    g.strokeRect(2, 2, mapW - 4, mapH + headH - 4);
    g.font = 'bold 24px "PingFang SC", "Microsoft YaHei", sans-serif';
    g.fillStyle = '#fde68a';
    g.textBaseline = 'middle';
    g.fillText(title, 24, headH / 2);

    const sub = ctx.platform.createCanvas(mapW, mapH);
    sub.width = mapW;
    sub.height = mapH;
    ctx.renderMinimap(sub, true);
    g.drawImage(sub, 0, headH, mapW, mapH);
  }
  return cvs.toDataURL('image/png');
}

export function runGameInspectSelfCheck(ctx: GameInspectContext): { ok: boolean; summary: string } {
  ctx.director.stopTour();
  const failures: string[] = [];

  // 1. 验证超然楼 1F 抱厦平台 (527.5, 11.02, -69.5) <-> 7F 观景廊 (43.02) <-> 1F 抱厦廊 (11.02) 双向传送与防穿墙
  let elevatorSummary = 'chaoran_elevator=skipped(survey_replaced)';
  if (
    !ctx.replacedLandmarkIds.has('chaoran_tower') &&
    !ctx.replacedLandmarkIds.has('chaoran') &&
    !ctx.replacedLandmarkIds.has('超然楼')
  ) {
    ctx.player.teleport(527.5, -69.5, Math.PI, 11.02);
    ctx.triggerEAction();
    const topY = ctx.player.pos.y;
    const topBlocked = ctx.collider.collidesBox(ctx.player.pos.x, ctx.player.pos.y, ctx.player.pos.z, 0.42, 1.45);
    if (Math.abs(topY - 43.02) > 0.25 || topBlocked) {
      failures.push(`elevator_up(y=${topY.toFixed(2)},blocked=${topBlocked})`);
    }
    ctx.triggerEAction();
    const downY = ctx.player.pos.y;
    const downBlocked = ctx.collider.collidesBox(ctx.player.pos.x, ctx.player.pos.y, ctx.player.pos.z, 0.42, 1.45);
    if (Math.abs(downY - 11.02) > 0.25 || downBlocked) {
      failures.push(`elevator_down(y=${downY.toFixed(2)},blocked=${downBlocked})`);
    }
    elevatorSummary = `chaoran_elevator=1F(${downY.toFixed(2)})<->7F(${topY.toFixed(2)}) clear`;
  }

  // 2. 验证全园地标传送点全部位于坚实陆地/桥台，绝不落水
  for (const lm of LANDMARKS) {
    const tx = lm.spawnX ?? lm.x;
    const tz = lm.spawnZ ?? lm.z;
    ctx.player.teleport(tx, tz, lm.spawnYaw ?? 0);
    if (ctx.player.swimming || ctx.player.pos.y < 1.0) {
      failures.push(`wet_spawn(${lm.id}:${ctx.player.pos.y.toFixed(2)})`);
    }
  }

  // 恢复南门广场默认姿态与清晨光照
  ctx.sky.setMode('morning');
  ctx.sky.setChaoranLit(false);
  ctx.player.teleport(-217, 298, Math.PI);
  ctx.world.primeAround(-217, 298, 4);
  ctx.emitHud();

  return {
    ok: failures.length === 0,
    summary:
      failures.length === 0
        ? `PASS | landmarks=${LANDMARKS.length} dry | ${elevatorSummary}`
        : `FAIL | ${failures.join('; ')}`,
  };
}

export function sampleGameSurveyPoint(
  player: { pos: { x: number; y: number; z: number }; yaw?: number },
  onNotice?: (title: string, body: string) => void,
) {
  const x = Number(player.pos.x.toFixed(2));
  const y = Number(player.pos.y.toFixed(2));
  const z = Number(player.pos.z.toFixed(2));
  const rawDeg = ((player.yaw ?? 0) * 180) / Math.PI;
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
  onNotice?.(
    '实测采点',
    `本地 (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}) · WGS84 (${lat.toFixed(6)}, ${lng.toFixed(6)}) · 朝向 ${rotationYDeg.toFixed(1)}°（已复制 JSON）`,
  );
  return { ...entry, snippet };
}
