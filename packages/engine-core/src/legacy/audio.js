// 沉浸式程序化环境与载具音效引擎（纯 Web Audio API，零外部音频体积！）
// 包含：柔和湖畔微风波声、跑车实时引擎声、直升机旋翼声、古筝打卡琶音、拍照快门、喂鱼水花声
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.ownsCtx = false;
    this.enabled = true;
    this.started = false;
    this.master = null;
    this.noiseSource = null;
    this.engineOsc = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.heliOsc = null;
    this.heliLfo = null;
    this.heliFilter = null;
    this.heliGain = null;
    this.heliOutGain = null;
    this.windGain = null;
    this.rainSource = null;
    this.rainFilter = null;
    this.rainGain = null;
    this.weather = 'clear';
    this._thunderBuf = null;
    this._lastEngFreq = -1;
    this._lastEngFilter = -1;
    this._lastEngGain = -1;
    this._lastHeliLfo = -1;
    this._lastHeliFilter = -1;
    this._lastHeliGain = -1;
    this._lastWindVol = -1;
    this._lastRainVol = -1;
  }

  // 首次用户点击或按键时解锁音频上下文（优先复用外部共享的 AudioContext，避免多实例功耗与 iOS 兼容问题）
  /** @param {AudioContext | null} [sharedCtx] */
  unlock(sharedCtx = null) {
    if (this.started) {
      if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      if (sharedCtx) {
        this.ctx = sharedCtx;
        this.ownsCtx = false;
      } else {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.ownsCtx = true;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.45 : 0;
      this.master.connect(this.ctx.destination);

      // 1. 柔和湖风微浪白噪（低通滤波）
      const bufLen = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < bufLen; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (last + 0.03 * white) / 1.03;
        last = data[i];
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      this.noiseSource = noise;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 380;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.09;
      noise.connect(lp);
      lp.connect(this.windGain);
      this.windGain.connect(this.master);
      noise.start();

      // 1.5 程序化细雨/暴雨白噪层（带通滤波，晴雪天静音零底噪）
      const rainBuf = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
      const rData = rainBuf.getChannelData(0);
      for (let i = 0; i < rData.length; i++) {
        rData[i] = (Math.random() * 2 - 1) * 0.65;
      }
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = rainBuf;
      rainSrc.loop = true;
      this.rainSource = rainSrc;
      this.rainFilter = this.ctx.createBiquadFilter();
      this.rainFilter.type = 'bandpass';
      this.rainFilter.frequency.value = 1450;
      this.rainFilter.Q.value = 0.7;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainSrc.connect(this.rainFilter);
      this.rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.master);
      rainSrc.start();

      // 2. 跑车引擎声（低通锯齿波，音调与滤频随速度/第一视角座舱实时变化）
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 260;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engineOsc.start();

      // 3. 直升机旋翼呼呼声（低频振荡 + LFO 脉冲调制 + 座舱低通滤波 + 独立输出门控）
      this.heliOsc = this.ctx.createOscillator();
      this.heliOsc.type = 'triangle';
      this.heliOsc.frequency.value = 46;
      this.heliFilter = this.ctx.createBiquadFilter();
      this.heliFilter.type = 'lowpass';
      this.heliFilter.frequency.value = 340;
      this.heliGain = this.ctx.createGain();
      this.heliGain.gain.value = 0.5;
      this.heliLfo = this.ctx.createOscillator();
      this.heliLfo.frequency.value = 11;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 0.35;
      this.heliLfo.connect(lfoGain);
      lfoGain.connect(this.heliGain.gain);
      this.heliOutGain = this.ctx.createGain();
      this.heliOutGain.gain.value = 0;
      this.heliOsc.connect(this.heliFilter);
      this.heliFilter.connect(this.heliGain);
      this.heliGain.connect(this.heliOutGain);
      this.heliOutGain.connect(this.master);
      this.heliOsc.start();
      this.heliLfo.start();

      this.started = true;
    } catch (_) {}
  }

  toggleMute() {
    this.enabled = !this.enabled;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.enabled ? 0.45 : 0, this.ctx.currentTime, 0.06);
    }
    return this.enabled;
  }

  // 景点打卡清脆古筝五声琶音
  playChime() {
    if (!this.enabled || !this.ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const now = this.ctx.currentTime;
    notes.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.08);
      g.gain.setValueAtTime(0.001, now + idx * 0.08);
      g.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.08 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.65);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.7);
    });
  }

  // 拍照快门清脆声
  playShutter() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.06);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  setWeather(weather) {
    this.weather = weather || 'clear';
    if (!this.started || !this.ctx || !this.rainGain || !this.rainFilter) return;
    const now = this.ctx.currentTime;
    if (this.weather === 'light_rain') {
      this.rainFilter.frequency.setTargetAtTime(1650, now, 0.25);
      this.rainGain.gain.setTargetAtTime(0.11, now, 0.35);
    } else if (this.weather === 'thunderstorm') {
      this.rainFilter.frequency.setTargetAtTime(1150, now, 0.2);
      this.rainGain.gain.setTargetAtTime(0.24, now, 0.25);
    } else {
      this.rainGain.gain.setTargetAtTime(0, now, 0.35);
    }
  }

  // 程序化远空低沉滚雷（零外部音频体积）
  playThunder(intensity = 1.0) {
    if (!this.enabled || !this.ctx || !this.master || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime;
      const dur = 2.6;
      if (!this._thunderBuf || this._thunderBuf.sampleRate !== this.ctx.sampleRate) {
        const len = Math.floor(this.ctx.sampleRate * dur);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          last = (last + 0.04 * white) / 1.04;
          data[i] = last * 3.5;
        }
        this._thunderBuf = buf;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = this._thunderBuf;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(190, now);
      lp.frequency.exponentialRampToValueAtTime(52, now + dur);
      const g = this.ctx.createGain();
      const peak = Math.min(0.62, 0.36 * intensity);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.09);
      g.gain.exponentialRampToValueAtTime(peak * 0.42, now + 0.75);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(lp);
      lp.connect(g);
      g.connect(this.master);
      src.start(now);
      src.stop(now + dur + 0.05);
    } catch (_) {}
  }

  // 撒鱼食落水叮咚声
  playSplash() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    [340, 480].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.09);
      osc.frequency.exponentialRampToValueAtTime(f * 1.45, now + i * 0.09 + 0.12);
      g.gain.setValueAtTime(0.12, now + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.16);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.18);
    });
  }

  // 跑车碰撞低沉闷响（按撞击力度动态缩放）
  playCarBump(intensity = 0.6) {
    if (!this.enabled || !this.ctx || !this.master) return;
    try {
      const now = this.ctx.currentTime;
      const clamped = Math.max(0.15, Math.min(1, intensity));
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(115 + clamped * 45, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.16 + clamped * 0.18, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.2);
    } catch (_) {}
  }

  update(player) {
    if (!this.started || !this.ctx || !this.enabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const isFp = !!player.firstPerson;
    // 跑车/摩托引擎随速度与氮气变调（加变化阈值避免 60Hz 轰炸 AudioParam 队列）
    if (player.inCar) {
      const isMoto = !!player.inMoto;
      const boostPitch = (player.nitroTimer > 0 || player.miniBoostTimer > 0) ? (isMoto ? 38 : 26) : 0;
      const freq = (isMoto ? 82 : 52) + player.speed * (isMoto ? 4.8 : 3.6) + boostPitch;
      if (Math.abs(freq - this._lastEngFreq) > 0.6) {
        this._lastEngFreq = freq;
        this.engineOsc.frequency.setTargetAtTime(freq, now, 0.05);
      }
      if (this.engineFilter) {
        const ef = (isMoto ? (isFp ? 320 : 420) : (isFp ? 210 : 280)) + player.speed * (isMoto ? 6.8 : 5.2) + boostPitch * 3.5;
        if (Math.abs(ef - this._lastEngFilter) > 2.0) {
          this._lastEngFilter = ef;
          this.engineFilter.frequency.setTargetAtTime(ef, now, 0.08);
        }
      }
      const eg = (isMoto ? 0.085 : 0.1) + Math.min(0.12, player.speed * 0.0038);
      if (Math.abs(eg - this._lastEngGain) > 0.004) {
        this._lastEngGain = eg;
        this.engineGain.gain.setTargetAtTime(eg, now, 0.08);
      }
    } else if (this._lastEngGain !== 0) {
      this._lastEngGain = 0;
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
    }
    // 直升机旋翼随速度与爬升加快频率（第一视角座舱低通更浑厚不刺耳）
    if (player.inHeli) {
      const climbBonus = Math.abs(player.velY || 0) * 0.08;
      const hl = 10 + player.speed * 0.14 + climbBonus;
      if (Math.abs(hl - this._lastHeliLfo) > 0.15) {
        this._lastHeliLfo = hl;
        this.heliLfo.frequency.setTargetAtTime(hl, now, 0.08);
      }
      if (this.heliFilter) {
        const hf = isFp ? 195 : 360;
        if (hf !== this._lastHeliFilter) {
          this._lastHeliFilter = hf;
          this.heliFilter.frequency.setTargetAtTime(hf, now, 0.12);
        }
      }
      const hg = isFp ? 0.24 : 0.28;
      if (hg !== this._lastHeliGain) {
        this._lastHeliGain = hg;
        this.heliOutGain.gain.setTargetAtTime(hg, now, 0.1);
      }
    } else if (this._lastHeliGain !== 0) {
      this._lastHeliGain = 0;
      this.heliOutGain.gain.setTargetAtTime(0, now, 0.1);
    }
    // 湖风底噪在高空或大雪/雷雨时微增
    const weatherWind = this.weather === 'thunderstorm' ? 0.11 : (this.weather === 'heavy_snow' ? 0.09 : 0);
    const windVol = (player.pos.y > 20 ? 0.16 : 0.08) + weatherWind;
    if (Math.abs(windVol - this._lastWindVol) > 0.004) {
      this._lastWindVol = windVol;
      this.windGain.gain.setTargetAtTime(windVol, now, 0.2);
    }
    if (this.rainGain) {
      const targetRain = this.weather === 'thunderstorm' ? 0.24 : (this.weather === 'light_rain' ? 0.11 : 0);
      if (Math.abs(targetRain - this._lastRainVol) > 0.004) {
        this._lastRainVol = targetRain;
        this.rainGain.gain.setTargetAtTime(targetRain, now, 0.25);
      }
    }
  }

  dispose() {
    const safe = (fn) => { try { fn(); } catch (_) {} };
    safe(() => this.noiseSource?.stop());
    safe(() => this.rainSource?.stop());
    safe(() => this.engineOsc?.stop());
    safe(() => this.heliOsc?.stop());
    safe(() => this.heliLfo?.stop());
    safe(() => this.master?.disconnect());
    if (this.ownsCtx && this.ctx) {
      safe(() => this.ctx.close().catch(() => {}));
    }
    this.started = false;
    this.ctx = null;
    this.master = null;
  }
}
