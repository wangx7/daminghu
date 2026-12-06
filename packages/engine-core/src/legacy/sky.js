// MC 顶级光影包风格天空与光照系统：
// - 6 大传统时辰自动同步当前真实时间
// - 自定义大气渐变天空穹顶 Shader（朝霞/蓝天/晚霞/星夜 + 太阳光晕 + 闪烁繁星）
// - 高空飘动的 45 朵体素立体白云（晨染粉金、午洁白、暮变火烧云，开直升机可穿云而过！）
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const TIME_ORDER = ['dawn', 'morning', 'noon', 'afternoon', 'sunset', 'night'];

export const TIME_PRESETS = {
  dawn: {
    name: '卯时 · 晨曦',
    skyTop: 0x4b6b9e, skyMid: 0xd9998c, skyHor: 0xffd5b0,
    fog: 0xf0c5b0,
    sunColor: 0xffc699, sunIntensity: 1.2, sunPos: [220, 58, -30],
    hemiSky: 0xffd5c2, hemiGround: 0x5c5b66, hemiIntensity: 0.74,
    waterShallow: 0x5b8f9c, waterDeep: 0x2f536e,
    cloudColor: 0xffdfd1, cloudOpacity: 0.82,
    nightFactor: 0.25, bloomStrength: 0.3,
  },
  morning: {
    name: '辰巳 · 清晨',
    skyTop: 0x2e88e6, skyMid: 0x82cdf9, skyHor: 0xd8f3ff,
    fog: 0xb8e5fc,
    sunColor: 0xfff8e6, sunIntensity: 1.68, sunPos: [180, 145, 65],
    hemiSky: 0xace0ff, hemiGround: 0x5d8556, hemiIntensity: 0.88,
    waterShallow: 0x12d4c2, waterDeep: 0x0b78b8,
    cloudColor: 0xffffff, cloudOpacity: 0.88,
    nightFactor: 0.0, bloomStrength: 0.18,
  },
  noon: {
    name: '午时 · 碧波',
    skyTop: 0x1e74da, skyMid: 0x64bcf7, skyHor: 0xc8ebff,
    fog: 0xa2d8fc,
    sunColor: 0xffffff, sunIntensity: 1.92, sunPos: [60, 245, 70],
    hemiSky: 0x9ed8ff, hemiGround: 0x567d4a, hemiIntensity: 0.9,
    waterShallow: 0x10cfc0, waterDeep: 0x0970b0,
    cloudColor: 0xffffff, cloudOpacity: 0.9,
    nightFactor: 0.0, bloomStrength: 0.16,
  },
  afternoon: {
    name: '申时 · 暖阳',
    skyTop: 0x4282c4, skyMid: 0x9ac6e8, skyHor: 0xfbe3ba,
    fog: 0xdfd6c0,
    sunColor: 0xffe0a8, sunIntensity: 1.64, sunPos: [-175, 118, 95],
    hemiSky: 0xffe2b8, hemiGround: 0x69644c, hemiIntensity: 0.82,
    waterShallow: 0x35b3ae, waterDeep: 0x1c6988,
    cloudColor: 0xfff0d4, cloudOpacity: 0.86,
    nightFactor: 0.12, bloomStrength: 0.24,
  },
  sunset: {
    name: '酉时 · 晚照',
    skyTop: 0x313866, skyMid: 0xc86452, skyHor: 0xffa657,
    fog: 0xd98462,
    sunColor: 0xff9a44, sunIntensity: 1.5, sunPos: [-230, 52, 35],
    hemiSky: 0xffb480, hemiGround: 0x4d3b4a, hemiIntensity: 0.7,
    waterShallow: 0x5e6a7a, waterDeep: 0x2d3c59,
    cloudColor: 0xffb380, cloudOpacity: 0.84,
    nightFactor: 0.58, bloomStrength: 0.34,
  },
  night: {
    name: '亥子 · 夜色',
    skyTop: 0x071026, skyMid: 0x122244, skyHor: 0x223863,
    fog: 0x1b3056,
    sunColor: 0xa6c4fa, sunIntensity: 0.92, sunPos: [-120, 180, -100],
    hemiSky: 0x5c7ec2, hemiGround: 0x2f4363, hemiIntensity: 1.02,
    waterShallow: 0x1d3c63, waterDeep: 0x0f223f,
    cloudColor: 0x354f82, cloudOpacity: 0.45,
    nightFactor: 1.0, bloomStrength: 0.32,
  },
};

export function detectCurrentTimePeriod(date = new Date()) {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= 5.5 && h < 7.5) return 'dawn';
  if (h >= 7.5 && h < 11.0) return 'morning';
  if (h >= 11.0 && h < 14.5) return 'noon';
  if (h >= 14.5 && h < 17.5) return 'afternoon';
  if (h >= 17.5 && h < 19.5) return 'sunset';
  return 'night';
}

const _tmpLightPos = new THREE.Vector3();
const _CHAORAN_DAY_COLOR = new THREE.Color(0x9a7c4c);
const _CHAORAN_LIT_COLOR = new THREE.Color(0xffffff);

export class SkyAndLighting {
  /**
   * @param {THREE.Scene} scene
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.Camera} camera
   * @param {any} waterUniforms
   * @param {any} chaoran
   * @param {string} [initialQuality]
   * @param {string | null} [initialMode]
   */
  constructor(scene, renderer, camera, waterUniforms, chaoran, initialQuality = 'high', initialMode = null) {
    this.scene = scene;
    this.waterUniforms = waterUniforms;
    this.chaoran = chaoran;
    this.quality = initialQuality;
    this.fxBloomActive = false;
    this._dynamicLights = [];
    this._shadowFrame = 0;
    this._lastSunX = 1e9;
    this._lastSunY = 1e9;
    this._lastSunZ = 1e9;
    this._lastPlayerX = 1e9;
    this._lastPlayerZ = 1e9;
    this._forceShadowUpdate = true;

    scene.background = new THREE.Color(TIME_PRESETS.morning.skyMid);
    scene.fog = new THREE.Fog(TIME_PRESETS.morning.fog, 180, 540);

    // 1. 大气渐变天空穹顶 + 太阳/月亮光晕 + 闪烁繁星 Shader
    this.skyUniforms = {
      uTop: { value: new THREE.Color(0x3b8ce2) },
      uMid: { value: new THREE.Color(0x8cccf7) },
      uHor: { value: new THREE.Color(0xd6f0ff) },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3).normalize() },
      uSunColor: { value: new THREE.Color(0xfff8e6) },
      uNight: { value: 0.0 },
      uTime: { value: 0.0 },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthTest: true,
      depthWrite: false,
      depthFunc: THREE.LessEqualDepth,
      fog: false,
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 pos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = pos.xyww;
        }
      `,
      fragmentShader: /* glsl */`
        uniform vec3 uTop, uMid, uHor, uSunDir, uSunColor;
        uniform float uNight, uTime;
        varying vec3 vDir;
        float hash31(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }
        float vnoise2(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
          float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
          float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
          float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        float fbmCloud(vec2 p) {
          float s = 0.0, a = 0.5;
          for (int i = 0; i < 4; i++) {
            s += a * vnoise2(p);
            p = p * 2.05 + vec2(17.1, 31.7);
            a *= 0.5;
          }
          return s;
        }
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(uHor, uMid, smoothstep(0.0, 0.28, h));
          col = mix(col, uTop, smoothstep(0.22, 0.85, h));

          // 柔和大气卷云/轻纱薄云（取代硬方块云，随风缓缓流动，自动染朝霞与晚霞！）
          if (h > 0.04) {
            vec2 cuv = (d.xz / (h + 0.18)) * 0.9 + vec2(uTime * 0.008, uTime * 0.003);
            float n = fbmCloud(cuv);
            float cloudMask = smoothstep(0.54, 0.78, n) * smoothstep(0.04, 0.22, h) * (1.0 - smoothstep(0.65, 0.95, h));
            vec3 cloudCol = mix(vec3(1.0, 0.98, 0.96), uHor * 1.15, 0.35);
            cloudCol = mix(cloudCol, vec3(0.18, 0.26, 0.42), uNight * 0.85);
            col = mix(col, cloudCol, cloudMask * (0.58 - uNight * 0.28));
          }

          // 太阳 / 明月光盘与丁达尔柔和光晕
          float sd = max(dot(d, normalize(uSunDir)), 0.0);
          float halo = pow(sd, 10.0) * 0.38 + pow(sd, 90.0) * 0.65;
          float disc = smoothstep(0.9982, 0.9994, sd);
          col += uSunColor * (halo * (1.0 - uNight * 0.55) + disc * 1.15);

          // 夜间细腻圆点繁星闪烁（用单元内径向距离画柔光星点，告别大块矩形白块）
          if (uNight > 0.35 && h > 0.06) {
            vec3 starGrid = d * 240.0;
            vec3 cell = floor(starGrid);
            vec3 local = fract(starGrid) - 0.5;
            float r = hash31(cell);
            if (r > 0.986) {
              vec3 jitter = vec3(hash31(cell + 7.1), hash31(cell + 13.7), hash31(cell + 29.3)) - 0.5;
              float dist = length(local - jitter * 0.45);
              float starRadius = mix(0.10, 0.22, fract(r * 137.5));
              float dotGlow = smoothstep(starRadius, 0.0, dist);
              float tw = 0.58 + 0.42 * sin(uTime * (2.2 + fract(r * 53.0) * 2.5) + r * 900.0);
              vec3 starCol = mix(vec3(0.84, 0.92, 1.0), vec3(1.0, 0.93, 0.78), fract(r * 97.3));
              col += starCol * dotGlow * tw * smoothstep(0.35, 0.9, uNight) * smoothstep(0.06, 0.24, h);
            }
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(2200, 32, 20), skyMat);
    // 置于不透明几何之后、透明水面之前渲染，配合 pos.xyww 与 LessEqualDepth 硬件 Early-Z 跳过被建筑/地形遮挡的 4 层 FBM 云朵计算！
    this.skyDome.renderOrder = 1;
    this.skyDome.frustumCulled = false;
    scene.add(this.skyDome);

    // 2. 主光源与柔和环境光
    this.hemi = new THREE.HemisphereLight(0xa6dcff, 0x5d7d52, 0.84);
    scene.add(this.hemi);

    const initShadowSize = initialQuality === 'low' ? 512 : initialQuality === 'medium' ? 1024 : 2048;
    const initShadowD = initialQuality === 'low' ? 72 : initialQuality === 'medium' ? 100 : initialQuality === 'ultra' ? 138 : 120;
    this.sun = new THREE.DirectionalLight(0xfff8e6, 1.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(initShadowSize, initShadowSize);
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 420;
    this.sun.shadow.camera.left = -initShadowD;
    this.sun.shadow.camera.right = initShadowD;
    this.sun.shadow.camera.top = initShadowD;
    this.sun.shadow.camera.bottom = -initShadowD;
    this.sun.shadow.bias = -0.00035;
    this.sun.shadow.normalBias = 0.024;
    scene.add(this.sun);
    scene.add(this.sun.target);

    // 全局 2 盏共享常驻动态 PointLight 池（取代原 6 盏常驻点光，零 Shader 重编译且 PBR 每像素点光计算降 67%！）
    const pl0 = new THREE.PointLight(0xffb84d, 0, 175, 1.35);
    const pl1 = new THREE.PointLight(0xfff0b0, 0, 28, 1.4);
    scene.add(pl0, pl1);
    this.poolLights = [pl0, pl1];
    if (chaoran?.light) {
      this.registerDynamicLight(chaoran.light);
    }

    this.renderer = renderer;
    this.camera = camera;
    this.bloomEnabled = initialQuality !== 'low';
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;

    this.mode = initialMode && TIME_PRESETS[initialMode] ? initialMode : detectCurrentTimePeriod();
    this.nightFactor = 0;
    this.chaoranLit = this.mode === 'night';
    this.chaoranGlowVal = this.chaoranLit ? 1.0 : 0.0;

    const isWebGL2 = !!renderer.capabilities?.isWebGL2;
    const maxHwSamples = renderer.capabilities?.maxSamples ?? 2;
    const wantSamples = !isWebGL2 || initialQuality === 'low' ? 0 : (initialQuality === 'high' || initialQuality === 'ultra' ? 4 : 2);
    this._rtSamples = Math.min(maxHwSamples, wantSamples);
    this._buildComposer(this._rtSamples);

    this.setMode(this.mode);
  }

  _computeBloomSize(w, h) {
    const pr = this._getComposerPixelRatio();
    // UnrealBloomPass 内部会自动按 1/2 ~ 1/32 生成 5 级 mip；
    // 主场景 RenderTarget 保持 2K 视网膜级锐利度，仅对 Bloom 辉光金字塔限高，兼顾极致清晰与移动端低功耗！
    const bufW = Math.max(1, Math.round(w * pr));
    const bufH = Math.max(1, Math.round(h * pr));
    const maxBloomH = this.quality === 'ultra' ? 680 : this.quality === 'high' ? 560 : 440;
    const scale = bufH > maxBloomH ? maxBloomH / bufH : 1;
    return {
      bw: Math.max(1, Math.round(bufW * scale)),
      bh: Math.max(1, Math.round(bufH * scale)),
    };
  }

  _syncBloomStrength() {
    if (!this.bloomPass) return;
    const base = TIME_PRESETS[this.mode]?.bloomStrength ?? 0.2;
    const compactScale = this._viewportH && this._viewportH < 520 ? 0.84 : 1.0;
    this.bloomPass.strength = base * compactScale;
  }

  _buildComposer(rtSamples) {
    const initSize = new THREE.Vector2();
    this.renderer.getSize(initSize);
    const fullW = Math.max(1, Math.floor(initSize.x || 1280));
    const fullH = Math.max(1, Math.floor(initSize.y || 720));
    this._viewportH = fullH;
    const { bw, bh } = this._computeBloomSize(fullW, fullH);

    if (this.bloomPass) this.bloomPass.dispose();
    if (this.composer) this.composer.dispose();

    const renderTarget = new THREE.WebGLRenderTarget(fullW, fullH, {
      type: THREE.HalfFloatType,
      samples: rtSamples,
    });
    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.composer.setPixelRatio(this._getComposerPixelRatio());
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(bw, bh),
      TIME_PRESETS[this.mode]?.bloomStrength ?? 0.2,
      0.38,
      0.86,
    );
    this._syncBloomStrength();
    this.bloomPass.enabled = this.bloomEnabled;
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    this._rtSamples = rtSamples;
  }

  _getComposerPixelRatio() {
    // 彻底修复此前 0.9x/1.0x CSS 分辨率上限导致 iPhone 12PM 等 3x Retina 屏幕夜景/晚霞/烟花模糊糊成马赛克的问题！
    const cap = this.quality === 'ultra' ? 2.35 : this.quality === 'high' ? 1.9 : this.quality === 'medium' ? 1.45 : 1.0;
    return Math.min(this.renderer.getPixelRatio(), cap);
  }

  registerDynamicLight(source) {
    if (source && !this._dynamicLights.includes(source)) {
      this._dynamicLights.push(source);
    }
  }

  setFxBloomActive(active) {
    this.fxBloomActive = !!active;
  }

  invalidateShadow() {
    this._forceShadowUpdate = true;
  }

  isBloomActive() {
    if (!this.bloomEnabled) return false;
    // 晨曦/晚照/夜景，或超然楼亮灯/明湖秀/烟花秀时启用 Bloom；晴朗白天无夜景特效时旁路后处理直出（画面更锐利、带宽减半）
    if (this.fxBloomActive || this.chaoranLit || this.chaoranGlowVal > 0.02) return true;
    return this.mode === 'dawn' || this.mode === 'sunset' || this.mode === 'night';
  }

  resize(w, h) {
    this._viewportH = h;
    this.composer.setPixelRatio(this._getComposerPixelRatio());
    this.composer.setSize(w, h);
    const { bw, bh } = this._computeBloomSize(w, h);
    this.bloomPass.setSize(bw, bh);
    this._syncBloomStrength();
  }

  getModeName() {
    return (TIME_PRESETS[this.mode] || TIME_PRESETS.morning).name;
  }

  setMode(mode) {
    const p = TIME_PRESETS[mode] || TIME_PRESETS.morning;
    this.mode = mode;
    this.nightFactor = p.nightFactor;

    this.scene.background.setHex(p.skyMid);
    this.scene.fog.color.setHex(p.fog);
    this.sun.color.setHex(p.sunColor);
    this.sun.intensity = p.sunIntensity;
    this.sunOffset = new THREE.Vector3(...p.sunPos);
    this.hemi.color.setHex(p.hemiSky);
    this.hemi.groundColor.setHex(p.hemiGround);
    this.hemi.intensity = p.hemiIntensity;

    this.skyUniforms.uTop.value.setHex(p.skyTop);
    this.skyUniforms.uMid.value.setHex(p.skyMid);
    this.skyUniforms.uHor.value.setHex(p.skyHor);
    this.skyUniforms.uSunColor.value.setHex(p.sunColor);
    this.skyUniforms.uSunDir.value.copy(this.sunOffset).normalize();
    this.skyUniforms.uNight.value = p.nightFactor;

    this.waterUniforms.uSkyColor.value.setHex(p.fog);
    this.waterUniforms.uSunColor.value.setHex(p.sunColor);
    this.waterUniforms.uSunDir.value.copy(this.sunOffset).normalize();
    this.waterUniforms.uShallowColor.value.setHex(p.waterShallow);
    this.waterUniforms.uDeepColor.value.setHex(p.waterDeep);

    this._syncBloomStrength();
    this._forceShadowUpdate = true;
  }

  cycleMode() {
    const next = TIME_ORDER[(TIME_ORDER.indexOf(this.mode) + 1) % TIME_ORDER.length];
    this.setMode(next);
    return TIME_PRESETS[next].name;
  }

  setChaoranLit(lit) {
    this.chaoranLit = lit;
  }

  _syncDynamicPointLights(focusPos) {
    let best0 = null;
    let score0 = 0;
    let best1 = null;
    let score1 = 0;

    const fx = focusPos ? focusPos.x : 0;
    const fy = focusPos ? focusPos.y : 0;
    const fz = focusPos ? focusPos.z : 0;

    for (let i = 0; i < this._dynamicLights.length; i++) {
      const src = this._dynamicLights[i];
      if (!src || src.intensity <= 0.02) continue;
      if (src.anchor) {
        src.anchor.getWorldPosition(_tmpLightPos);
      } else if (src.position) {
        _tmpLightPos.copy(src.position);
      } else {
        continue;
      }
      const dx = _tmpLightPos.x - fx;
      const dy = _tmpLightPos.y - fy;
      const dz = _tmpLightPos.z - fz;
      const dist = Math.hypot(dx, dy, dz);
      const reach = (src.distance || 40) + 140;
      if (dist > reach) continue;
      const score = src.intensity / (1 + dist * 0.05);
      if (score > score0) {
        best1 = best0;
        score1 = score0;
        best0 = src;
        score0 = score;
      } else if (score > score1) {
        best1 = src;
        score1 = score;
      }
    }

    for (let k = 0; k < 2; k++) {
      const pl = this.poolLights[k];
      const src = k === 0 ? best0 : best1;
      if (!src) {
        pl.intensity = 0;
        continue;
      }
      if (src.anchor) {
        src.anchor.getWorldPosition(pl.position);
      } else {
        pl.position.copy(src.position);
      }
      pl.color.copy(src.color);
      pl.intensity = src.intensity;
      pl.distance = src.distance;
      pl.decay = src.decay;
    }
  }

  update(dt, playerPos) {
    this.skyUniforms.uTime.value += dt;
    this.skyDome.position.copy(playerPos);

    const sx = Math.round(playerPos.x * 0.5) * 2;
    const sy = Math.round(playerPos.y * 0.5) * 2;
    const sz = Math.round(playerPos.z * 0.5) * 2;
    const sunMoved = sx !== this._lastSunX || sy !== this._lastSunY || sz !== this._lastSunZ;
    if (sunMoved) {
      this._lastSunX = sx;
      this._lastSunY = sy;
      this._lastSunZ = sz;
      this.sun.target.position.set(sx, sy, sz);
      this.sun.position.set(sx, sy, sz).add(this.sunOffset);
    }

    const playerMoved =
      (playerPos.x - this._lastPlayerX) * (playerPos.x - this._lastPlayerX) +
        (playerPos.z - this._lastPlayerZ) * (playerPos.z - this._lastPlayerZ) >
      0.01;
    this._lastPlayerX = playerPos.x;
    this._lastPlayerZ = playerPos.z;

    // 阴影不必与主画面逐帧同步；移动时降频刷新，静止时进一步省电。
    this._shadowFrame++;
    const interval = this.quality === 'low'
      ? (playerMoved ? 4 : 8)
      : (this.quality === 'medium' ? (playerMoved ? 3 : 8) : (playerMoved ? 2 : 8));
    if (this._forceShadowUpdate || this._shadowFrame >= interval) {
      this._forceShadowUpdate = false;
      this._shadowFrame = 0;
      this.renderer.shadowMap.needsUpdate = true;
    }

    const targetGlow = this.chaoranLit ? 1.0 : 0.0;
    this.chaoranGlowVal = THREE.MathUtils.lerp(this.chaoranGlowVal, targetGlow, Math.min(1, dt * 6));
    this.chaoran.glowMat.color.copy(_CHAORAN_DAY_COLOR).lerp(_CHAORAN_LIT_COLOR, this.chaoranGlowVal);
    this.chaoran.glowMat.emissiveIntensity = 0.03 + this.chaoranGlowVal * 0.69;
    this.chaoran.light.intensity = this.chaoranGlowVal * 135;
    this.waterUniforms.uChaoranGlow.value = this.chaoranGlowVal;

    this._syncDynamicPointLights(playerPos);
  }

  setQuality(level) {
    this.quality = level;
    const shadowSize = level === 'low' ? 512 : level === 'medium' ? 1024 : 2048;
    const shadowD = level === 'low' ? 72 : level === 'medium' ? 100 : level === 'ultra' ? 138 : 120;
    const enableBloom = level !== 'low';
    const isWebGL2 = !!this.renderer.capabilities?.isWebGL2;
    const maxHwSamples = this.renderer.capabilities?.maxSamples ?? 2;
    const wantSamples = !isWebGL2 || level === 'low' ? 0 : (level === 'high' || level === 'ultra' ? 4 : 2);
    const targetSamples = Math.min(maxHwSamples, wantSamples);

    this.bloomEnabled = enableBloom;
    if (targetSamples !== this._rtSamples && enableBloom) {
      this._buildComposer(targetSamples);
    } else {
      this.bloomPass.enabled = enableBloom;
      this.composer.setPixelRatio(this._getComposerPixelRatio());
    }

    const targetShadowType = level === 'low' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    if (this.renderer.shadowMap.type !== targetShadowType) {
      this.renderer.shadowMap.type = targetShadowType;
    }

    if (this.sun.shadow.camera.right !== shadowD) {
      this.sun.shadow.camera.left = -shadowD;
      this.sun.shadow.camera.right = shadowD;
      this.sun.shadow.camera.top = shadowD;
      this.sun.shadow.camera.bottom = -shadowD;
      this.sun.shadow.camera.updateProjectionMatrix();
    }

    if (this.sun.shadow.mapSize.x !== shadowSize) {
      this.sun.shadow.mapSize.set(shadowSize, shadowSize);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
      this.sun.shadow.needsUpdate = true;
    }
    this._forceShadowUpdate = true;
  }

  render() {
    if (this.isBloomActive()) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose() {
    this.bloomPass?.dispose?.();
    this.composer?.dispose?.();
    this.skyDome?.geometry?.dispose?.();
    this.skyDome?.material?.dispose?.();
    this.sun?.shadow?.map?.dispose?.();
    if (this.poolLights) {
      for (const pl of this.poolLights) this.scene.remove(pl);
    }
  }
}
