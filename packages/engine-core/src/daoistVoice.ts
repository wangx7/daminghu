import { getDefaultPlatformAdapter, type PlatformAdapter } from './platformAdapter';

export type DaoistAudioMode = 'neural_voice' | 'guqin_only' | 'muted';

export type DaoistVoiceClipId =
  | 'greet_day'
  | 'greet_night'
  | 'greet_dawn'
  | 'method_liuyao'
  | 'method_meihua'
  | 'method_xlr'
  | 'method_cezi'
  | 'method_bazi'
  | 'cast_ready'
  | 'yao_normal'
  | 'yao_moving'
  | 'yao_inner'
  | 'result_good'
  | 'result_mid'
  | 'result_turn'
  | 'followup'
  | 'history'
  | 'farewell_cast'
  | 'farewell_walk';

/**
 * 仙风道骨双模式音频引擎（零浏览器机械 TTS）：
 * 1. neural_voice：播放预生成的高拟真神经网络道长配音 MP3 + 古风法器音效
 * 2. guqin_only：纯 Web Audio 五声古琴泛音韵律 + 道观清磬 / 铜钱 / 木鱼音效
 * 3. muted：完全静音
 */
export class DaoistVoiceEngine {
  private platform: PlatformAdapter;
  private mode: DaoistAudioMode = 'neural_voice';
  private globalMuted = false;
  private audioCtx: AudioContext | null = null;
  private ownsCtx = false;
  private activeAudio: HTMLAudioElement | null = null;
  private audioCache = new Map<DaoistVoiceClipId, HTMLAudioElement>();

  private unbindVisibility: () => void;

  constructor(platform: PlatformAdapter = getDefaultPlatformAdapter()) {
    this.platform = platform;
    this.unbindVisibility = this.platform.onVisibilityChange((hidden) => {
      if (hidden) this.stopVoice();
    });
  }

  /** 复用主引擎共享 AudioContext，避免多实例与移动端后台音频冲突 */
  unlock(sharedCtx?: AudioContext | null) {
    if (sharedCtx && !this.audioCtx) {
      this.audioCtx = sharedCtx;
      this.ownsCtx = false;
    }
    if (this.audioCtx && this.audioCtx.state !== 'running') {
      this.audioCtx.resume().catch(() => {});
    }
  }

  /** 联动主界面全局音效静音开关 */
  setGlobalMuted(muted: boolean) {
    this.globalMuted = muted;
    if (muted) {
      this.stopVoice();
    }
  }

  private ensureAudioCtx(): AudioContext | null {
    if (!this.audioCtx) {
      const ctx = this.platform.createAudioContext();
      if (!ctx) return null;
      this.audioCtx = ctx;
      this.ownsCtx = true;
    }
    if (this.audioCtx.state !== 'running') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  setMode(mode: DaoistAudioMode) {
    this.mode = mode;
    if (mode !== 'neural_voice') {
      this.stopVoice();
    }
  }

  getMode(): DaoistAudioMode {
    return this.mode;
  }

  /** 对话台词发声：neural_voice 播预录高拟真 MP3，guqin_only 拨一段清雅古琴五声泛音 */
  playDialogueCue(clipId: DaoistVoiceClipId) {
    if (this.globalMuted || this.mode === 'muted') return;
    if (this.mode === 'guqin_only') {
      this.playGuqinPhrase(clipId);
      return;
    }
    this.playNeuralClip(clipId);
  }

  private playNeuralClip(clipId: DaoistVoiceClipId) {
    this.stopVoice();

    let el = this.audioCache.get(clipId);
    if (!el) {
      const created = this.platform.createAudioElement?.(`./assets/voice/${clipId}.mp3`) ?? null;
      if (!created) return;
      el = created;
      el.preload = 'auto';
      el.volume = 0.92;
      this.audioCache.set(clipId, el);
    }

    try {
      el.currentTime = 0;
      this.activeAudio = el;
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          // 若 MP3 暂不可用或被浏览器策略拦截，柔和回退到古琴泛音
          this.playGuqinPhrase(clipId);
        });
      }
    } catch {
      this.playGuqinPhrase(clipId);
    }
  }

  stopVoice() {
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.currentTime = 0;
      } catch {
        // ignore
      }
      this.activeAudio = null;
    }
  }

  /** 纯 Web Audio 五声古琴清雅泛音短句（宫商角徵羽：D4 E4 F#4 A4 B4 D5） */
  playGuqinPhrase(seed = 'default') {
    if (this.globalMuted || this.mode === 'muted') return;
    const ctx = this.ensureAudioCtx();
    if (!ctx) return;

    const scale = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33];
    let hash = 0;
    for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;

    // 3~4 个错落有致的拨弦泛音，带轻微泛音衰减，宛如古琴轻拂
    const noteCount = 3 + (hash % 2);
    const now = ctx.currentTime;
    for (let i = 0; i < noteCount; i++) {
      const freq = scale[(hash + i * 2) % scale.length];
      const t0 = now + i * 0.16;

      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      overtone.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      overtone.frequency.setValueAtTime(freq * 2, t0);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1600, t0);
      filter.frequency.exponentialRampToValueAtTime(520, t0 + 0.9);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.095 / (1 + i * 0.12), t0 + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.05);

      osc.connect(filter);
      overtone.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start(t0);
      overtone.start(t0);
      osc.stop(t0 + 1.1);
      overtone.stop(t0 + 1.1);
    }
  }

  /** 法器音效 1：三枚铜钱叮当落盘声 */
  playCoinToss() {
    if (this.globalMuted || this.mode === 'muted') return;
    const ctx = this.ensureAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const drops = [0, 0.065, 0.145, 0.21];
    drops.forEach((delay, idx) => {
      const baseFreq = 2350 + idx * 310 + Math.random() * 180;
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc2.type = 'triangle';
      osc.frequency.setValueAtTime(baseFreq, now + delay);
      osc2.frequency.setValueAtTime(baseFreq * 1.48, now + delay);
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.11 / (1 + idx * 0.25), now + delay + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.18);
      osc.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + delay);
      osc2.start(now + delay);
      osc.stop(now + delay + 0.19);
      osc2.stop(now + delay + 0.19);
    });
  }

  /** 法器音效 2：道观清磬 / 古琴泛音（入场与成卦） */
  playDaoistBell() {
    if (this.globalMuted || this.mode === 'muted') return;
    const ctx = this.ensureAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const partials = [
      { freq: 293.66, amp: 0.11, dur: 1.65 },
      { freq: 440.0, amp: 0.065, dur: 1.35 },
      { freq: 587.33, amp: 0.045, dur: 1.05 },
      { freq: 880.0, amp: 0.022, dur: 0.75 },
    ];
    for (const p of partials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(p.amp, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + p.dur + 0.05);
    }
  }

  /** 法器音效 3：清脆木鱼 / 掐指轻响 */
  playWoodTap() {
    if (this.globalMuted || this.mode === 'muted') return;
    const ctx = this.ensureAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.075);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.13, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  dispose() {
    this.unbindVisibility?.();
    this.stopVoice();
    for (const el of this.audioCache.values()) {
      try {
        el.pause();
        el.src = '';
      } catch {
        // ignore
      }
    }
    this.audioCache.clear();
    if (this.ownsCtx && this.audioCtx) {
      this.audioCtx.close().catch(() => {});
    }
    this.audioCtx = null;
    this.ownsCtx = false;
  }
}
