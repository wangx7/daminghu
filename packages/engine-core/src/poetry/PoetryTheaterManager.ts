import * as THREE from 'three';
import {
  POETRY_CATALOG,
  POETRY_SHOW_MAP,
  type PoetryCameraMode,
  type PoetryPlaybackState,
  type PoetryShowMeta,
  type SeasonKey,
} from '@daminghu/shared';
import type { WorldCollider } from '../legacy/collider.js';
import { sampleTerrain } from '../legacy/map_data.js';
import { disposeObject3D } from '../threeDispose';
import { POETRY_SHOW_REGISTRY } from './registry';
import { buildPoetryStele } from './StageKit';

export interface PoetryEnvironmentBridge {
  getSeason(): SeasonKey;
  setSeason(season: SeasonKey): void;
  getTimeMode(): string;
  setTimeMode(mode: string): void;
  getChaoranLit(): boolean;
  setChaoranLit(lit: boolean): void;
  primeWorld(x: number, z: number): void;
  teleportPlayer(x: number, z: number, yaw: number): void;
  getPlayerPose(): { x: number; z: number; yaw: number };
}

export interface PoetryShowContext {
  scene: THREE.Scene;
  stageGroup: THREE.Group;
  solidMat: THREE.Material;
  meta: PoetryShowMeta;
  setCameraPose(pos: THREE.Vector3, lookAt: THREE.Vector3): void;
}

export interface PoetryShowPlugin {
  readonly id: string;
  mount(ctx: PoetryShowContext): void;
  update(elapsed: number, dt: number, ctx: PoetryShowContext): void;
  dispose?(ctx: PoetryShowContext): void;
}

interface MountedStele {
  meta: PoetryShowMeta;
  x: number;
  z: number;
  group: THREE.Group;
  orb: THREE.Mesh;
  nameplate: THREE.Sprite;
}

export class PoetryTheaterManager {
  private scene: THREE.Scene;
  private solidMat: THREE.Material;
  private env: PoetryEnvironmentBridge;
  private onStateChange?: (state: PoetryPlaybackState) => void;

  private steles: MountedStele[] = [];
  private activeMeta: PoetryShowMeta | null = null;
  private activePlugin: PoetryShowPlugin | null = null;
  private stageGroup: THREE.Group | null = null;
  private activeCtx: PoetryShowContext | null = null;

  private elapsed = 0;
  private cameraMode: PoetryCameraMode = 'cinematic';
  private voiceMuted = false;
  private voiceAudio: HTMLAudioElement | null = null;
  private lastSubtitleEmitKey = '';

  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private hasCamPose = false;

  // 开演前环境快照（散场无痕还原）
  private envSnapshot: {
    season: SeasonKey;
    timeMode: string;
    chaoranLit: boolean;
    playerPose: { x: number; z: number; yaw: number };
  } | null = null;

  constructor(options: {
    scene: THREE.Scene;
    solidMat: THREE.Material;
    collider: WorldCollider;
    env: PoetryEnvironmentBridge;
    onStateChange?: (state: PoetryPlaybackState) => void;
  }) {
    this.scene = options.scene;
    this.solidMat = options.solidMat;
    this.env = options.env;
    this.onStateChange = options.onStateChange;

    // 自动在实景地标旁树立所有已实装剧目的 3D「诗韵石碑」
    for (const meta of POETRY_CATALOG) {
      if (!meta.playable) continue;
      const t = sampleTerrain(meta.stele.x, meta.stele.z);
      const y = t.isWater ? 2 : t.height;
      const { group, orb, nameplate } = buildPoetryStele(meta, this.solidMat);
      group.position.set(meta.stele.x, y, meta.stele.z);
      group.rotation.y = meta.stele.yaw;
      this.scene.add(group);
      options.collider.addBoxVolume(
        meta.stele.x - 1.1,
        y,
        meta.stele.z - 0.9,
        meta.stele.x + 1.1,
        y + 3.2,
        meta.stele.z + 0.9,
      );
      this.steles.push({ meta, x: meta.stele.x, z: meta.stele.z, group, orb, nameplate });
    }
  }

  get active(): boolean {
    return this.activeMeta !== null && this.activePlugin !== null;
  }

  get controlsCamera(): boolean {
    return this.active && this.cameraMode === 'cinematic' && this.hasCamPose;
  }

  getSteleApproachPose(showId: string): { x: number; z: number; yaw: number; title: string } | null {
    const meta = POETRY_SHOW_MAP[showId];
    if (!meta) return null;
    const dist = 4.2;
    const x = meta.stele.x + Math.sin(meta.stele.yaw) * dist;
    const z = meta.stele.z + Math.cos(meta.stele.yaw) * dist;
    return { x, z, yaw: meta.stele.yaw + Math.PI, title: meta.title };
  }

  findNearbyStele(px: number, pz: number, maxDist = 7.5): PoetryShowMeta | null {
    let best: PoetryShowMeta | null = null;
    let bestD = maxDist;
    for (const s of this.steles) {
      const d = Math.hypot(px - s.x, pz - s.z);
      if (d <= bestD) {
        bestD = d;
        best = s.meta;
      }
    }
    return best;
  }

  async startShow(showId: string): Promise<boolean> {
    const meta = POETRY_SHOW_MAP[showId];
    const loader = POETRY_SHOW_REGISTRY[showId];
    if (!meta || !meta.playable || !loader) return false;

    // 若已在演出，先温和收场（保留最初环境快照）
    const existingSnapshot = this.envSnapshot;
    this.cleanupActiveShow();

    if (!existingSnapshot) {
      this.envSnapshot = {
        season: this.env.getSeason(),
        timeMode: this.env.getTimeMode(),
        chaoranLit: this.env.getChaoranLit(),
        playerPose: this.env.getPlayerPose(),
      };
    } else {
      this.envSnapshot = existingSnapshot;
    }

    const plugin = await loader();

    // 1. 自动布景：切换契合诗词的季节、时辰，并将世界区块预热到演出地
    this.env.setSeason(meta.season);
    this.env.setTimeMode(meta.timeMode);
    this.env.setChaoranLit(meta.timeMode === 'sunset' || meta.timeMode === 'night');
    this.env.teleportPlayer(meta.viewerPos.x, meta.viewerPos.z, meta.viewerPos.yaw);
    this.env.primeWorld(meta.viewerPos.x, meta.viewerPos.z);

    // 2. 创建独立舞台容器（散场一键销毁）
    const stageGroup = new THREE.Group();
    stageGroup.name = `poetry_stage_${meta.id}`;
    this.scene.add(stageGroup);

    const ctx: PoetryShowContext = {
      scene: this.scene,
      stageGroup,
      solidMat: this.solidMat,
      meta,
      setCameraPose: (pos, lookAt) => {
        this.camPos.copy(pos);
        this.camLook.copy(lookAt);
        this.hasCamPose = true;
      },
    };

    this.activeMeta = meta;
    this.activePlugin = plugin;
    this.stageGroup = stageGroup;
    this.activeCtx = ctx;
    this.elapsed = 0;
    this.cameraMode = 'cinematic';
    this.hasCamPose = false;
    this.lastSubtitleEmitKey = '';

    plugin.mount(ctx);
    plugin.update(0, 0, ctx);

    // 3. 播放同步古风朗诵配音
    this.playVoice(meta.voiceUrl);
    this.emitState(true);
    return true;
  }

  replayShow() {
    if (!this.activeMeta) return;
    void this.startShow(this.activeMeta.id);
  }

  stopShow(restoreEnv = true) {
    this.cleanupActiveShow();
    if (restoreEnv && this.envSnapshot) {
      const snap = this.envSnapshot;
      this.envSnapshot = null;
      this.env.setSeason(snap.season);
      this.env.setTimeMode(snap.timeMode);
      this.env.setChaoranLit(snap.chaoranLit);
    } else {
      this.envSnapshot = null;
    }
    this.emitState(true);
  }

  toggleCameraMode(): PoetryCameraMode {
    this.cameraMode = this.cameraMode === 'cinematic' ? 'free' : 'cinematic';
    this.emitState(true);
    return this.cameraMode;
  }

  toggleVoiceMute(): boolean {
    this.voiceMuted = !this.voiceMuted;
    if (this.voiceAudio) {
      this.voiceAudio.muted = this.voiceMuted;
    }
    this.emitState(true);
    return this.voiceMuted;
  }

  update(dt: number, worldElapsed: number, playerX: number, playerZ: number, camera: THREE.PerspectiveCamera) {
    // 1. 驱动所有地标诗碑的微光宝珠动画
    for (const s of this.steles) {
      s.orb.rotation.y = worldElapsed * 1.3;
      s.orb.position.y = 3.25 + Math.sin(worldElapsed * 2.2) * 0.1;
      const dist = Math.hypot(playerX - s.x, playerZ - s.z);
      s.nameplate.visible = !this.active && dist < 50;
    }

    if (!this.active || !this.activePlugin || !this.activeMeta || !this.activeCtx) return;

    this.elapsed += dt;
    this.activePlugin.update(this.elapsed, dt, this.activeCtx);

    // 2. 电影运镜模式下平滑接管相机
    if (this.cameraMode === 'cinematic' && this.hasCamPose) {
      camera.position.copy(this.camPos);
      camera.lookAt(this.camLook);
    }

    // 3. 定时同步字幕与进度条（避免每帧重复触发 Vue 响应）
    const cue = this.resolveCurrentCue(this.activeMeta, this.elapsed);
    const secBucket = Math.floor(this.elapsed * 4);
    const key = `${secBucket}_${cue?.line ?? ''}`;
    if (key !== this.lastSubtitleEmitKey) {
      this.lastSubtitleEmitKey = key;
      this.emitState(false);
    }

    // 4. 演出自然落幕
    if (this.elapsed >= this.activeMeta.durationSec) {
      this.stopShow(true);
    }
  }

  private resolveCurrentCue(meta: PoetryShowMeta, elapsed: number) {
    return meta.subtitles.find((c) => elapsed >= c.startSec && elapsed <= c.endSec) ?? null;
  }

  private playVoice(url?: string) {
    this.stopVoice();
    if (!url || typeof window === 'undefined' || typeof Audio === 'undefined') return;
    const audio = new Audio(url);
    audio.volume = 0.92;
    audio.muted = this.voiceMuted;
    this.voiceAudio = audio;
    audio.play().catch(() => {
      // 忽略自动播放策略限制
    });
  }

  private stopVoice() {
    if (this.voiceAudio) {
      try {
        this.voiceAudio.pause();
        this.voiceAudio.currentTime = 0;
      } catch {
        // ignore
      }
      this.voiceAudio = null;
    }
  }

  private cleanupActiveShow() {
    this.stopVoice();
    if (this.activePlugin && this.activeCtx) {
      this.activePlugin.dispose?.(this.activeCtx);
    }
    if (this.stageGroup) {
      this.stageGroup.parent?.remove(this.stageGroup);
      disposeObject3D(this.stageGroup, { disposeTextures: true });
      this.stageGroup = null;
    }
    this.activePlugin = null;
    this.activeMeta = null;
    this.activeCtx = null;
    this.hasCamPose = false;
    this.elapsed = 0;
  }

  private emitState(force: boolean) {
    if (!this.onStateChange) return;
    if (!this.active || !this.activeMeta) {
      if (force) {
        this.onStateChange({
          active: false,
          showId: null,
          title: '',
          authorLine: '',
          cameraMode: this.cameraMode,
          elapsedSec: 0,
          durationSec: 0,
          currentLine: '',
          currentNote: '',
          voiceMuted: this.voiceMuted,
        });
      }
      return;
    }
    const cue = this.resolveCurrentCue(this.activeMeta, this.elapsed);
    this.onStateChange({
      active: true,
      showId: this.activeMeta.id,
      title: this.activeMeta.title,
      authorLine: `${this.activeMeta.dynasty} · ${this.activeMeta.author}`,
      cameraMode: this.cameraMode,
      elapsedSec: Math.min(this.elapsed, this.activeMeta.durationSec),
      durationSec: this.activeMeta.durationSec,
      currentLine: cue?.line ?? '',
      currentNote: cue?.note ?? '',
      voiceMuted: this.voiceMuted,
    });
  }

  dispose() {
    this.cleanupActiveShow();
    for (const s of this.steles) {
      s.group.parent?.remove(s.group);
      disposeObject3D(s.group, { disposeTextures: true });
    }
    this.steles = [];
  }
}
