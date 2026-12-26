import type { GuofengBgmEngine } from './bgmEngine';
import { getDefaultPlatformAdapter, type PlatformAdapter } from './platformAdapter';

export interface AudibleBusPoint {
  x: number;
  z: number;
  ringBell?: () => void;
}

const CAROUSEL_MELODY = [
  523.25, 659.25, 783.99, 1046.5, 880.0, 783.99, 659.25, 587.33,
  659.25, 783.99, 880.0, 783.99, 659.25, 587.33, 523.25, 0,
];

/**
 * 泉水叮铛车 & 西北游乐园 3D 近场音频引擎
 * 1. 「泉水叮铛，泉水叮铛响」双轨音频（预制 MP3 唱词 + Web Audio 黄铜铃铛/五声叮铛兜底）
 * 2. 3D 距离衰减（48m 内由远及近清晰可闻，远离自动静音，播放唱词时平滑闪避主 BGM）
 * 3. 游乐园设施专属趣味音效（旋转木马八音盒、过山车爬坡咔哒声、滑滑梯冲刺音效、蹦床弹跳声）
 */
export class DingdangAudioEngine {
  private platform: PlatformAdapter;
  private ctx: AudioContext | null = null;
  private globalMuted = false;
  private voiceEnabled = true;
  private jingleAudio: HTMLAudioElement | null = null;
  private jinglePlaying = false;
  private jingleCooldown = 1.6;
  private duckTimer = 0;
  private duckApplied = false;
  private lastBellAt = 0;
  private carouselAcc = 0;
  private carouselStep = 0;
  private coasterClackAcc = 0;
  private unbindVisibility: () => void;

  constructor(platform: PlatformAdapter = getDefaultPlatformAdapter()) {
    this.platform = platform;
    this.unbindVisibility = this.platform.onVisibilityChange((hidden) => {
      if (hidden) this.stopJingle();
    });
  }

  unlock(sharedCtx?: AudioContext | null) {
    if (sharedCtx && !this.ctx) {
      this.ctx = sharedCtx;
    }
    if (this.ctx && this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
    }
  }

  setGlobalMuted(muted: boolean) {
    this.globalMuted = muted;
    if (muted) this.stopJingle();
  }

  setVoiceEnabled(enabled: boolean) {
    this.voiceEnabled = enabled;
    if (!enabled) this.stopJingle();
  }

  toggleVoice(): boolean {
    this.setVoiceEnabled(!this.voiceEnabled);
    return this.voiceEnabled;
  }

  isVoiceEnabled(): boolean {
    return this.voiceEnabled;
  }

  private ensureAudioEl(): HTMLAudioElement | null {
    if (!this.jingleAudio) {
      const el = this.platform.createAudioElement?.('./assets/voice/quanshui_dingdang.mp3') ?? null;
      if (!el) return null;
      el.preload = 'auto';
      el.addEventListener('ended', () => {
        this.jinglePlaying = false;
      });
      el.addEventListener('error', () => {
        this.jinglePlaying = false;
      });
      this.jingleAudio = el;
    }
    return this.jingleAudio;
  }

  stopJingle() {
    this.jinglePlaying = false;
    this.duckTimer = 0;
    if (this.jingleAudio) {
      try {
        this.jingleAudio.pause();
        this.jingleAudio.currentTime = 0;
      } catch {
        // ignore
      }
    }
  }

  /** 清脆复古黄铜叮铛铃声（双声「叮—铛！」） */
  playTramBell(volume = 0.85, doubleRing = true) {
    if (this.globalMuted || !this.ctx || volume <= 0.02) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBellAt < 0.25) return;
    this.lastBellAt = now;

    const hits = doubleRing
      ? [
          { delay: 0, freq: 1174.66 },
          { delay: 0.19, freq: 880.0 },
        ]
      : [{ delay: 0, freq: 1174.66 }];

    for (const h of hits) {
      const t0 = now + h.delay;
      const partials = [
        { mul: 1.0, amp: 0.14 * volume, dur: 0.65 },
        { mul: 2.0, amp: 0.06 * volume, dur: 0.42 },
        { mul: 2.76, amp: 0.03 * volume, dur: 0.28 },
      ];
      for (const p of partials) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(h.freq * p.mul, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, p.amp), t0 + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + p.dur);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(t0);
        osc.stop(t0 + p.dur + 0.04);
      }
    }
  }

  /** Web Audio 五声叮铛兜底旋律（若浏览器暂拦截 MP3 时自动接管） */
  private playFallbackDingdangMelody(volume: number) {
    if (this.globalMuted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [
      [0.0, 1174.66],
      [0.2, 880.0],
      [0.48, 783.99],
      [0.72, 880.0],
      [0.96, 1046.5],
      [1.24, 880.0],
      [1.62, 783.99],
      [1.86, 880.0],
      [2.1, 1046.5],
      [2.38, 1174.66],
    ];
    for (const [d, f] of notes) {
      const t0 = now + d;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.1 * volume), t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.46);
    }
  }

  /** 触发一次「泉水叮铛，泉水叮铛响」唱词播报 */
  triggerDingdangJingle(volume = 0.85) {
    if (this.globalMuted || !this.voiceEnabled || volume < 0.06) return;
    const el = this.ensureAudioEl();
    if (!el) {
      this.playFallbackDingdangMelody(volume);
      return;
    }
    try {
      el.volume = Math.max(0.05, Math.min(1, volume));
      el.currentTime = 0;
      this.jinglePlaying = true;
      this.duckTimer = 3.7;
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          this.jinglePlaying = false;
          this.playFallbackDingdangMelody(volume);
        });
      }
    } catch {
      this.jinglePlaying = false;
      this.playFallbackDingdangMelody(volume);
    }
  }

  /** 游乐园欢快音效：滑滑梯冲刺咻声 */
  playSlideWhoosh() {
    if (this.globalMuted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.35);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.55);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.11, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.62);
  }

  /** 游乐园欢快音效：蹦床高空弹跳声 */
  playTrampolineBoing() {
    if (this.globalMuted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(310, now + 0.34);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.16, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  /** 过山车爬坡链条咔哒声 / 发车清脆钟声 */
  playCoasterClack(isLaunch = false) {
    if (this.globalMuted || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (isLaunch) {
      this.playTramBell(0.75, true);
      return;
    }
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.045);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.06, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /**
   * 每帧更新 3D 距离衰减、泉水叮铛车循环唱词、旋转木马八音盒与过山车链条声
   */
  update(
    dt: number,
    playerX: number,
    playerZ: number,
    buses: AudibleBusPoint[],
    options: {
      ridingBus?: boolean;
      ridingCarousel?: boolean;
      coasterClimbing?: boolean;
      carouselPos?: { x: number; z: number };
      bgm?: GuofengBgmEngine | null;
    } = {},
  ) {
    // 1. BGM 闪避平滑恢复（仅状态边沿切换时下发，避免每帧重复调度 AudioParam）
    if (this.duckTimer > 0) {
      this.duckTimer = Math.max(0, this.duckTimer - dt);
      if (this.duckTimer > 0) {
        if (!this.duckApplied) {
          this.duckApplied = true;
          options.bgm?.setDuckFactor(0.56);
        }
      } else if (this.duckApplied) {
        this.duckApplied = false;
        options.bgm?.setDuckFactor(1.0);
      }
    } else if (this.duckApplied) {
      this.duckApplied = false;
      options.bgm?.setDuckFactor(1.0);
    }

    // 2. 泉水叮铛车 3D 近场音量与循环「泉水叮铛，泉水叮铛响」
    let nearestDist = Infinity;
    let nearestBus: AudibleBusPoint | null = null;
    for (let i = 0; i < buses.length; i++) {
      const b = buses[i];
      const d = Math.hypot(playerX - b.x, playerZ - b.z);
      if (d < nearestDist) {
        nearestDist = d;
        nearestBus = b;
      }
    }

    const audibleRange = 48;
    let targetVol = 0;
    if (options.ridingBus) {
      targetVol = 0.9;
    } else if (nearestDist < audibleRange) {
      const norm = 1 - nearestDist / audibleRange;
      targetVol = Math.pow(norm, 1.55) * 0.8;
    }

    if (this.jingleAudio && this.jinglePlaying) {
      if (targetVol <= 0.03 || this.globalMuted || !this.voiceEnabled) {
        this.stopJingle();
        options.bgm?.setDuckFactor(1.0);
      } else {
        this.jingleAudio.volume = Math.max(0.04, Math.min(1, targetVol));
      }
    }

    if (!this.globalMuted && this.voiceEnabled && targetVol >= 0.08) {
      this.jingleCooldown -= dt;
      if (this.jingleCooldown <= 0 && !this.jinglePlaying) {
        this.jingleCooldown = options.ridingBus ? 9.5 : 10.5;
        nearestBus?.ringBell?.();
        this.triggerDingdangJingle(targetVol);
      }
    } else if (targetVol < 0.05) {
      // 走出范围后重置较短冷却，下次叮铛车迎面驶来时立刻能听见标志性唱词！
      this.jingleCooldown = Math.min(this.jingleCooldown, 1.2);
    }

    // 3. 旋转木马轻柔八音盒旋律（骑乘或靠近 22m 内，且仅在 AudioContext 运行态发声）
    if (!this.globalMuted && this.ctx && this.ctx.state === 'running' && options.carouselPos) {
      const cd = Math.hypot(playerX - options.carouselPos.x, playerZ - options.carouselPos.z);
      const cVol = options.ridingCarousel ? 0.065 : cd < 22 ? Math.pow(1 - cd / 22, 1.5) * 0.045 : 0;
      if (cVol > 0.008) {
        this.carouselAcc += dt;
        if (this.carouselAcc >= 0.34) {
          this.carouselAcc = 0;
          const freq = CAROUSEL_MELODY[this.carouselStep++ % CAROUSEL_MELODY.length];
          if (freq > 0) {
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now);
            g.gain.setValueAtTime(0.0001, now);
            g.gain.exponentialRampToValueAtTime(cVol, now + 0.01);
            g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
            osc.connect(g);
            g.connect(this.ctx.destination);
            osc.start(now);
            osc.stop(now + 0.4);
          }
        }
      }
    }

    // 4. 过山车链条爬坡咔哒声
    if (options.coasterClimbing) {
      this.coasterClackAcc += dt;
      if (this.coasterClackAcc >= 0.24) {
        this.coasterClackAcc = 0;
        this.playCoasterClack(false);
      }
    } else {
      this.coasterClackAcc = 0;
    }
  }

  dispose() {
    this.unbindVisibility?.();
    this.stopJingle();
    if (this.jingleAudio) {
      try {
        this.jingleAudio.src = '';
      } catch {
        // ignore
      }
      this.jingleAudio = null;
    }
    this.ctx = null;
  }
}
