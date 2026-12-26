import type * as THREE from 'three';
import type { GraphicsQuality } from '@daminghu/shared';
import type { GuofengBgmEngine } from './bgmEngine';
import type { FrameTimings } from './frameTimings';
import type { P2PRoomClient } from './p2pRoomClient';
import type { PlatformAdapter } from './platformAdapter';

export interface GameQualityHost {
  readonly isMobileDevice: boolean;
  readonly platform: PlatformAdapter;
  readonly renderer: THREE.WebGLRenderer;
  readonly player: { flying?: boolean; pos: THREE.Vector3 };
  readonly room?: P2PRoomClient;
  readonly world: { viewRadius: number };
  readonly vegetation: { setQuality(level: GraphicsQuality): void };
  readonly water: { setQuality?(level: GraphicsQuality): void };
  readonly sky: {
    setQuality?(level: GraphicsQuality): void;
    setGovernorPerfThrottle?(shadowSkip: boolean, bloomOff: boolean): void;
  };
  readonly weather?: { setQuality?(level: GraphicsQuality): void };
  readonly bgm: GuofengBgmEngine;
  readonly renderTimings: FrameTimings;
  readonly loopTimings: FrameTimings;
  getRenderIntervalMs(now: number): number;
  updateStaticBatchCulling(focusPos: { x: number; z: number }, force?: boolean): void;
  resize(): void;
  emitHud(force?: boolean): void;
  onNotice?(title: string, body: string): void;
}

/**
 * 统一管理画质档位、像素比封顶、飞行期动态降分辨率与帧时动态调控器。
 */
export class GameQualityManager {
  public quality: GraphicsQuality;
  public effectiveQuality: GraphicsQuality;
  public dynamicDprScale = 1.0;
  public flightRenderingActive = false;
  private dprGovernorAcc = 0;

  constructor(initialQuality: GraphicsQuality) {
    this.quality = initialQuality;
    this.effectiveQuality = initialQuality;
  }

  setQuality(host: GameQualityHost, level: GraphicsQuality) {
    this.quality = level;
    this.dynamicDprScale = 1.0;
    this.dprGovernorAcc = 0;
    this.applyQualitySettings(host, level);
    host.bgm.playUiClick();
    const label =
      level === 'low'
        ? '流畅节能'
        : level === 'medium'
          ? '均衡高清'
          : level === 'ultra'
            ? '极致原画'
            : '臻享超清';
    host.onNotice?.('画质切换', `已切换至「${label}」画质`);
    host.emitHud();
  }

  isFlightRenderingActive(host: Pick<GameQualityHost, 'player' | 'room'>): boolean {
    return !!(
      !!host.player?.flying ||
      host.room?.currentPassengerVehicle === 'heli'
    );
  }

  getPixelRatioCap(isMobileDevice: boolean, level: GraphicsQuality, isFlying: boolean): number {
    const base = isMobileDevice
      ? !isFlying
        ? level === 'low'
          ? 1.0
          : level === 'medium'
            ? 1.25
            : level === 'ultra'
              ? 1.85
              : 1.5
        : level === 'low'
          ? 0.95
          : level === 'medium'
            ? 1.1
            : level === 'ultra'
              ? 1.6
              : 1.35
      : !isFlying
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
    const minDpr = isMobileDevice ? 0.95 : 1.25;
    const scaled = level === 'low' ? base : Math.max(minDpr, base * this.dynamicDprScale);
    return Number(scaled.toFixed(2));
  }

  syncFlightQuality(host: GameQualityHost, forceApplyDpr = false) {
    const isFlying = this.isFlightRenderingActive(host);
    if (!forceApplyDpr && isFlying === this.flightRenderingActive) return;
    this.flightRenderingActive = isFlying;
    host.renderer.setPixelRatio(
      Math.min(
        host.platform.getDevicePixelRatio(),
        this.getPixelRatioCap(host.isMobileDevice, this.quality, isFlying),
      ),
    );
    host.resize();
  }

  updateDynamicQualityGovernor(host: GameQualityHost, dt: number, now: number) {
    if (this.quality === 'low' || (host.renderTimings.sampleCount < 24 && host.loopTimings.sampleCount < 24)) return;
    this.dprGovernorAcc += dt;
    if (this.dprGovernorAcc < 1.6) return;
    this.dprGovernorAcc = 0;
    const avgMs = host.renderTimings.sampleCount >= 24 ? host.renderTimings.averageMs : host.loopTimings.averageMs;
    let nextScale = this.dynamicDprScale;
    const minScale = host.isMobileDevice ? 0.72 : 0.84;
    // 仅在静默待机降帧（30fps，interval >= 30ms）期间跳过画质缩放，保留中画质飞行（48fps = 20.83ms）动态降质能力
    if (host.getRenderIntervalMs(now) >= 30) return;
    if (avgMs > 24.5 && this.dynamicDprScale > minScale) {
      nextScale = Math.max(minScale, Number((this.dynamicDprScale - 0.08).toFixed(2)));
    } else if (avgMs < 16.5 && this.dynamicDprScale < 1.0) {
      nextScale = Math.min(1.0, Number((this.dynamicDprScale + 0.08).toFixed(2)));
    }
    if (host.isMobileDevice) {
      host.sky.setGovernorPerfThrottle?.(avgMs > 28, avgMs > 24.5);
    }
    if (nextScale !== this.dynamicDprScale) {
      this.dynamicDprScale = nextScale;
      this.syncFlightQuality(host, true);
    }
  }

  applyQualitySettings(host: GameQualityHost, level: GraphicsQuality) {
    this.effectiveQuality = level;
    this.flightRenderingActive = this.isFlightRenderingActive(host);
    const maxDpr = this.getPixelRatioCap(host.isMobileDevice, level, this.flightRenderingActive);
    host.renderer.setPixelRatio(Math.min(host.platform.getDevicePixelRatio(), maxDpr));
    host.world.viewRadius = host.isMobileDevice
      ? (level === 'low' ? 2 : level === 'medium' ? 3 : level === 'ultra' ? 5 : 4)
      : (level === 'low' ? 3 : level === 'medium' ? 4 : level === 'ultra' ? 6 : 5);
    host.vegetation.setQuality(level);
    host.water.setQuality?.(level);
    host.sky.setQuality?.(level);
    host.weather?.setQuality?.(level);
    host.updateStaticBatchCulling(host.player.pos, true);
    host.resize();
  }
}
