// 大明湖天象与光照系统（济南 36.67°N, 117.02°E 真实天文历法 + 物理月相 + 6 大精华时相）：
// - 锚定济南当日真实日出日落与昼夜长短（夏至 14h40m 高悬短影 / 冬至 9h39m 斜暖长影）
// - 独立太阳与月球轨迹：Shader 球面法线 N·L 物理渲染阴晴圆缺（蛾眉/上弦/满月/下弦/残月）+ 月海纹 + 湖面月华倒影
// - 将夜晚拆分为「戌亥 · 华灯（热闹夜市、超然楼亮灯）」与「子丑 · 星河（深夜归寝、繁星月华）」
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  MOON_PHASE_LABELS,
  TIME_PERIOD_ORDER,
  TIME_PERIOD_LABELS,
  detectCurrentSeason,
  detectCurrentTimePeriod as sharedDetectCurrentTimePeriod,
  normalizeTimePeriod,
  computeJinanAstronomy,
  toJinanClockDate,
  buildShowcaseMoonVectors,
  getRepresentativeDateForSeason,
  getRepresentativeHourForPeriod,
} from '@daminghu/shared';

export const TIME_ORDER = [...TIME_PERIOD_ORDER];

export const TIME_PRESETS = {
  dawn: {
    name: TIME_PERIOD_LABELS.dawn,
    skyTop: 0x3f6196, skyMid: 0xdc9888, skyHor: 0xffd6ae,
    fog: 0xf0c5b0,
    sunColor: 0xffc796, sunIntensity: 1.24, sunPos: [220, 58, -28],
    hemiSky: 0xffd7c4, hemiGround: 0x5c5b66, hemiIntensity: 0.76,
    waterShallow: 0x22b5b2, waterDeep: 0x11648c,
    cloudColor: 0xffdfd1, cloudOpacity: 0.82,
    nightFactor: 0.24, lampFactor: 0.24, starBoost: 0.25, bloomStrength: 0.3,
  },
  morning: {
    name: TIME_PERIOD_LABELS.morning,
    skyTop: 0x2884e3, skyMid: 0x7dcbf8, skyHor: 0xd8f3ff,
    fog: 0xb8e5fc,
    sunColor: 0xfff8e6, sunIntensity: 1.72, sunPos: [176, 148, 72],
    hemiSky: 0xace0ff, hemiGround: 0x5d8556, hemiIntensity: 0.88,
    waterShallow: 0x12d4c2, waterDeep: 0x0b78b8,
    cloudColor: 0xffffff, cloudOpacity: 0.88,
    nightFactor: 0.0, lampFactor: 0.0, starBoost: 0.0, bloomStrength: 0.18,
  },
  noon: {
    name: TIME_PERIOD_LABELS.noon,
    skyTop: 0x1b70d8, skyMid: 0x60baf7, skyHor: 0xc6ebff,
    fog: 0xa2d8fc,
    sunColor: 0xffffff, sunIntensity: 1.94, sunPos: [42, 240, 88],
    hemiSky: 0x9ed8ff, hemiGround: 0x567d4a, hemiIntensity: 0.9,
    waterShallow: 0x10cfc0, waterDeep: 0x0970b0,
    cloudColor: 0xffffff, cloudOpacity: 0.9,
    nightFactor: 0.0, lampFactor: 0.0, starBoost: 0.0, bloomStrength: 0.16,
  },
  sunset: {
    name: TIME_PERIOD_LABELS.sunset,
    skyTop: 0x2c3666, skyMid: 0xca6250, skyHor: 0xffa452,
    fog: 0xd98462,
    sunColor: 0xff9a44, sunIntensity: 1.54, sunPos: [-228, 52, 42],
    hemiSky: 0xffb480, hemiGround: 0x4d3b4a, hemiIntensity: 0.72,
    waterShallow: 0x25979e, waterDeep: 0x165278,
    cloudColor: 0xffb380, cloudOpacity: 0.84,
    nightFactor: 0.56, lampFactor: 0.48, starBoost: 0.35, bloomStrength: 0.35,
  },
  evening: {
    name: TIME_PERIOD_LABELS.evening,
    skyTop: 0x061028, skyMid: 0x102248, skyHor: 0x223b6c,
    fog: 0x182d54,
    sunColor: 0xb2cdfc, sunIntensity: 0.96, sunPos: [-110, 175, 110],
    hemiSky: 0x6288d2, hemiGround: 0x395074, hemiIntensity: 1.02,
    waterShallow: 0x1b3b62, waterDeep: 0x0d213d,
    cloudColor: 0x344e82, cloudOpacity: 0.36,
    nightFactor: 0.94, lampFactor: 1.0, starBoost: 1.08, bloomStrength: 0.42,
  },
  midnight: {
    name: TIME_PERIOD_LABELS.midnight,
    skyTop: 0x030816, skyMid: 0x09142d, skyHor: 0x16274a,
    fog: 0x10203e,
    sunColor: 0x98bdf7, sunIntensity: 0.78, sunPos: [-85, 185, 130],
    hemiSky: 0x5275b8, hemiGround: 0x2f4668, hemiIntensity: 0.9,
    waterShallow: 0x132b4a, waterDeep: 0x09172e,
    cloudColor: 0x243860, cloudOpacity: 0.26,
    nightFactor: 1.0, lampFactor: 0.22, starBoost: 1.45, bloomStrength: 0.3,
  },
};

export function detectCurrentTimePeriod(date = new Date()) {
  return sharedDetectCurrentTimePeriod(date);
}

const _tmpLightPos = new THREE.Vector3();
const _CHAORAN_DAY_COLOR = new THREE.Color(0x9a7c4c);
const _CHAORAN_LIT_COLOR = new THREE.Color(0xffffff);
const _MOON_GOLD_COLOR = new THREE.Color(0xffe7b8);
const _MOON_SILVER_COLOR = new THREE.Color(0xdfebff);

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
  constructor(scene, renderer, camera, waterUniforms, chaoran, initialQuality = 'high', initialMode = null, isMobile = false) {
    this.scene = scene;
    this.renderer = renderer;
    this.camera = camera;
    this.waterUniforms = waterUniforms;
    this.chaoran = chaoran;
    this.quality = initialQuality;
    this.isMobile = !!isMobile;
    this.fxBloomActive = false;
    this.governorBloomSuppressed = false;
    this.governorShadowSlowdown = false;
    this._dynamicLights = [];
    this._shadowFrame = 0;
    this._lastSunX = 1e9;
    this._lastSunY = 1e9;
    this._lastSunZ = 1e9;
    this._lastPlayerX = 1e9;
    this._lastPlayerZ = 1e9;
    this._forceShadowUpdate = true;

    this.season = detectCurrentSeason();
    this.weather = 'clear';
    this._lightningFlash = 0.0;
    this.liveAstronomy = !initialMode;
    this.manualMoonPhase = null;
    this.moonScaleBoost = 1.0;
    this.moonWarmTint = 0.0;
    this.astronomy = computeJinanAstronomy(new Date());

    scene.background = new THREE.Color(TIME_PRESETS.morning.skyMid);
    scene.fog = new THREE.Fog(TIME_PRESETS.morning.fog, 180, 540);

    // 1. 大气渐变天空穹顶 + 真实物理月相圆缺 + 柔和星河与繁星 Shader
    this.skyUniforms = {
      uTop: { value: new THREE.Color(0x3b8ce2) },
      uMid: { value: new THREE.Color(0x8cccf7) },
      uHor: { value: new THREE.Color(0xd6f0ff) },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3).normalize() },
      uSunColor: { value: new THREE.Color(0xfff8e6) },
      uSunVisible: { value: 1.0 },
      uMoonDir: { value: new THREE.Vector3(-0.3, 0.5, 0.8).normalize() },
      uMoonLightDir: { value: new THREE.Vector3(0.3, -0.5, -0.8).normalize() },
      uMoonColor: { value: new THREE.Color(0xdfebff) },
      uMoonScale: { value: 1.0 },
      uMoonIllum: { value: 0.5 },
      uMoonVisible: { value: 1.0 },
      uNight: { value: 0.0 },
      uStarBoost: { value: 0.0 },
      uWeatherDim: { value: 0.0 },
      uLightning: { value: 0.0 },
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
        uniform vec3 uMoonDir, uMoonLightDir, uMoonColor;
        uniform float uSunVisible, uMoonScale, uMoonIllum, uMoonVisible;
        uniform float uNight, uStarBoost, uWeatherDim, uLightning, uTime;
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

          // 柔和大气卷云/轻纱薄云（随风缓缓流动，自动染朝霞与晚霞）
          if (h > 0.04) {
            vec2 cuv = (d.xz / (h + 0.18)) * 0.9 + vec2(uTime * 0.008, uTime * 0.003);
            float n = fbmCloud(cuv);
            float cloudMask = smoothstep(0.54, 0.78, n) * smoothstep(0.04, 0.22, h) * (1.0 - smoothstep(0.65, 0.95, h));
            vec3 cloudCol = mix(vec3(1.0, 0.98, 0.96), uHor * 1.15, 0.35);
            cloudCol = mix(cloudCol, vec3(0.11, 0.18, 0.34), uNight * 0.90);
            col = mix(col, cloudCol, cloudMask * (0.56 - uNight * 0.40));
          }

          // 太阳光盘与丁达尔柔和光晕（仅白昼/晨昏显现，雨雪厚云时自动柔化隐去）
          float skyClarity = 1.0 - uWeatherDim * 0.92;
          if (uSunVisible * skyClarity > 0.01) {
            vec3 sDir = normalize(uSunDir);
            float sd = max(dot(d, sDir), 0.0);
            float halo = pow(sd, 10.0) * 0.38 + pow(sd, 90.0) * 0.65;
            float disc = smoothstep(0.9982, 0.9994, sd);
            col += uSunColor * (halo + disc * 1.15) * uSunVisible * skyClarity;
          }

          // 夜晚/深夜柔光星河带（雨雪阴云遮挡星空；晴夜与微雪夜均可见柔和星汉，清晰繁星由独立 Points 星穹呈现）
          float starClarity = 1.0 - smoothstep(0.45, 0.96, uWeatherDim) * 0.88;
          float starPresence = smoothstep(0.28, 0.88, uNight) * max(0.35, uStarBoost) * (1.16 - uMoonIllum * 0.24 * uMoonVisible) * starClarity;
          if (starPresence > 0.05 && h > 0.04) {
            float mwPlane = abs(dot(d, normalize(vec3(0.58, 0.36, -0.73))));
            float mwBand = exp(-mwPlane * mwPlane * 14.0) * smoothstep(0.06, 0.34, h);
            float mwTex = fbmCloud(d.xz * 2.8 + vec2(3.1, 7.4));
            col += vec3(0.18, 0.28, 0.52) * mwBand * (0.35 + 0.65 * mwTex) * starPresence * 0.46;
          }

          // 物理月相渲染：用球面法线 N·uMoonLightDir 精确呈现蛾眉/上弦/凸月/满月/下弦/残月，绝不画反！
          if (uMoonVisible > 0.01 && h > 0.0) {
            vec3 mDir = normalize(uMoonDir);
            float md = dot(d, mDir);
            if (md > 0.6) {
              // 柔和月晕（新月 uMoonIllum≈0 或厚云雨雪时彻底归零，绝不残留空心光晕）
              float moonPresent = smoothstep(0.03, 0.16, uMoonIllum);
              float moonHalo = (pow(max(md, 0.0), 36.0) * 0.22 + pow(max(md, 0.0), 220.0) * 0.42)
                             * uMoonIllum * moonPresent * smoothstep(0.18, 0.85, uNight) * skyClarity;
              col += uMoonColor * moonHalo * uMoonVisible * smoothstep(0.0, 0.12, h);

              // 解析月球圆盘与明暗交界线
              float moonRadius = 0.028 * uMoonScale;
              vec3 mUp = abs(mDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
              vec3 mRight = normalize(cross(mDir, mUp));
              vec3 mOrthoUp = cross(mRight, mDir);
              vec3 delta = d - mDir * md;
              vec2 discUv = vec2(dot(delta, mRight), dot(delta, mOrthoUp)) / moonRadius;
              float r2 = dot(discUv, discUv);
              if (r2 < 1.0 && moonPresent > 0.01) {
                float zSurf = sqrt(max(0.0, 1.0 - r2));
                vec3 moonNormal = normalize(-mDir * zSurf + mRight * discUv.x + mOrthoUp * discUv.y);
                float ndl = dot(moonNormal, normalize(uMoonLightDir));
                // 柔和明暗交界线（物理真实但保留国风温润质感）
                float lit = smoothstep(-0.04, 0.14, ndl) * (0.72 + 0.28 * clamp(ndl, 0.0, 1.0));
                // 程序化淡雅月海纹理（零贴图包体）
                float maria = vnoise2(discUv * 3.1 + vec2(2.4, -1.7)) * 0.65
                            + vnoise2(discUv * 6.8 + vec2(-4.1, 3.2)) * 0.35;
                float albedo = mix(0.76, 1.04, smoothstep(0.32, 0.72, maria));
                float limbEdge = smoothstep(1.0, 0.86, r2);
                // 暗面微微泛青蓝地球反照灰光（仅夜幕且非新月时可见）
                float earthshine = 0.045 * smoothstep(0.45, 0.95, uNight) * moonPresent;
                vec3 moonSurf = uMoonColor * albedo * (lit * 1.18 + earthshine);
                // 白昼淡月：晴朗午后/清晨仅亮部柔和透出，避免在蓝天上糊出黑圈
                float dayVis = smoothstep(0.08, 0.45, lit) * 0.42;
                float blendAlpha = limbEdge * mix(dayVis, 0.98, smoothstep(0.15, 0.65, uNight)) * uMoonVisible * moonPresent * smoothstep(0.0, 0.08, h) * skyClarity;
                col = mix(col, max(col, moonSurf), blendAlpha);
              }
            }
          }

          // 雷雨交加天空瞬时电闪照亮
          if (uLightning > 0.005) {
            col += vec3(0.68, 0.80, 1.0) * uLightning * (0.35 + 0.65 * smoothstep(0.0, 0.65, h));
          }

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(2200, 32, 20), skyMat);
    // 置于不透明几何之后、透明水面之前渲染，配合 pos.xyww 与 LessEqualDepth 硬件 Early-Z 跳过被建筑/地形遮挡的片元计算！
    this.skyDome.renderOrder = 1;
    this.skyDome.frustumCulled = false;
    scene.add(this.skyDome);

    // 1b. 独立清晰璀璨星穹（1050 颗多星等闪烁繁星，屏幕像素级圆润星芒 + 无限远深度，绝不穿透建筑且白昼零 DrawCall）
    this._initStarField(scene);

    // 2. 主光源与柔和环境光
    this.hemi = new THREE.HemisphereLight(0xa6dcff, 0x5d7d52, 0.84);
    scene.add(this.hemi);

    const initShadowSize = initialQuality === 'low' ? 512 : initialQuality === 'medium' ? 1024 : (this.isMobile ? 1024 : 2048);
    const initShadowD = initialQuality === 'low' ? 68 : initialQuality === 'medium' ? (this.isMobile ? 84 : 100) : initialQuality === 'ultra' ? 138 : (this.isMobile ? 104 : 120);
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

    // 全局 2 盏共享常驻动态 PointLight 池（零 Shader 重编译且控制移动端带宽）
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

    const normalizedInit = normalizeTimePeriod(initialMode);
    this.mode = normalizedInit && TIME_PRESETS[normalizedInit] ? normalizedInit : detectCurrentTimePeriod();
    this.nightFactor = 0;
    this.lampFactor = 0;
    this.chaoranLit = this.mode === 'evening';
    this.chaoranGlowVal = this.chaoranLit ? 1.0 : 0.0;

    const isWebGL2 = !!renderer.capabilities?.isWebGL2;
    const maxHwSamples = renderer.capabilities?.maxSamples ?? 2;
    // 移动端 TBDR GPU 对 4× MSAA HalfFloat 带宽敏感，low/medium 降为 0，high/ultra 最高 2
    const wantSamples = !isWebGL2 || initialQuality === 'low'
      ? 0
      : this.isMobile
        ? (initialQuality === 'high' || initialQuality === 'ultra' ? 2 : 0)
        : (initialQuality === 'high' || initialQuality === 'ultra' ? 4 : 2);
    this._rtSamples = Math.min(maxHwSamples, wantSamples);
    this._buildComposer(this._rtSamples);

    this.setMode(this.mode, { preserveLive: this.liveAstronomy });
  }

  _computeBloomSize(w, h) {
    const pr = this._getComposerPixelRatio();
    const bufW = Math.max(1, Math.round(w * pr));
    const bufH = Math.max(1, Math.round(h * pr));
    const maxBloomH = this.isMobile
      ? (this.quality === 'ultra' ? 380 : this.quality === 'high' ? 320 : 260)
      : (this.quality === 'ultra' ? 680 : this.quality === 'high' ? 560 : 440);
    const scale = bufH > maxBloomH ? maxBloomH / bufH : 1;
    return {
      bw: Math.max(1, Math.round(bufW * scale)),
      bh: Math.max(1, Math.round(bufH * scale)),
    };
  }

  _initStarField(scene) {
    const STAR_COUNT = 1550;
    const RADIUS = 1800;
    const positions = new Float32Array(STAR_COUNT * 3);
    const sizes = new Float32Array(STAR_COUNT);
    const colors = new Float32Array(STAR_COUNT * 3);
    const seeds = new Float32Array(STAR_COUNT);

    // 确定性伪随机，保证每次打开星空星座分布一致且美观
    let rngState = 20260517;
    const rand = () => {
      rngState = (rngState * 1664525 + 1013904223) >>> 0;
      return rngState / 4294967296;
    };

    // 银河平面法向（与 skyDome 银河带对齐）与正交基
    const mwNormal = new THREE.Vector3(0.58, 0.36, -0.73).normalize();
    const mwU = new THREE.Vector3(0, 1, 0).cross(mwNormal).normalize();
    const mwV = new THREE.Vector3().crossVectors(mwNormal, mwU).normalize();
    const dir = new THREE.Vector3();

    // 4 种自然天文星色（银白、微蓝、暖金、淡琥珀）
    const palette = [
      [0.96, 0.98, 1.0],
      [0.78, 0.89, 1.0],
      [1.0, 0.93, 0.76],
      [1.0, 0.84, 0.68],
    ];

    for (let i = 0; i < STAR_COUNT; i++) {
      if (i < 420) {
        // 银河带加密星群（始终保证地平线以上 y >= 0.045）
        for (let tries = 0; tries < 8; tries++) {
          const ang = rand() * Math.PI * 2;
          const spread = (rand() + rand() - 1.0) * 0.24;
          dir
            .copy(mwU)
            .multiplyScalar(Math.cos(ang))
            .addScaledVector(mwV, Math.sin(ang))
            .addScaledVector(mwNormal, spread)
            .normalize();
          if (dir.y >= 0.045) break;
          dir.y = Math.abs(dir.y) + 0.05;
          dir.normalize();
        }
      } else {
        // 全天穹均匀散布（含低空地平线以上至天顶，确保平视古楼时背景夜空星光点点）
        const y = 0.04 + Math.pow(rand(), 1.15) * 0.95;
        const rHor = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = rand() * Math.PI * 2;
        dir.set(Math.cos(theta) * rHor, y, Math.sin(theta) * rHor);
      }

      positions[i * 3] = dir.x * RADIUS;
      positions[i * 3 + 1] = dir.y * RADIUS;
      positions[i * 3 + 2] = dir.z * RADIUS;

      // 三档星等尺寸：约 95 颗一等亮星 + 420 颗二等星座星 + 1035 颗细碎星辰
      const tier = rand();
      if (tier > 0.938) {
        sizes[i] = 6.2 + rand() * 3.0;
      } else if (tier > 0.66) {
        sizes[i] = 3.4 + rand() * 2.1;
      } else {
        sizes[i] = 1.8 + rand() * 1.4;
      }

      const cIdx = tier > 0.92 ? (rand() > 0.48 ? 2 : 1) : Math.floor(rand() * palette.length);
      const col = palette[cIdx];
      colors[i * 3] = col[0];
      colors[i * 3 + 1] = col[1];
      colors[i * 3 + 2] = col[2];
      seeds[i] = rand();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    this.starUniforms = {
      uTime: { value: 0.0 },
      uOpacity: { value: 0.0 },
      uPixelRatio: { value: this._getComposerPixelRatio() },
    };

    const starMat = new THREE.ShaderMaterial({
      uniforms: this.starUniforms,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      depthFunc: THREE.LessEqualDepth,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */`
        attribute float aSize;
        attribute vec3 aColor;
        attribute float aSeed;
        uniform float uTime;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vTwinkle;
        varying float vSize;
        varying float vHorizon;
        void main() {
          vec3 dir = normalize(position);
          vHorizon = smoothstep(0.035, 0.16, dir.y);
          float speed = 1.4 + aSeed * 2.4;
          float wave = sin(uTime * speed + aSeed * 62.8318);
          vTwinkle = 0.68 + 0.32 * wave;
          vColor = aColor;
          vSize = aSize;
          vec4 pos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = pos.xyww;
          gl_PointSize = aSize * uPixelRatio * (0.9 + 0.16 * wave);
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uOpacity;
        varying vec3 vColor;
        varying float vTwinkle;
        varying float vSize;
        varying float vHorizon;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float r = length(p) * 2.0;
          if (r > 1.0) discard;
          // 锐利星核 + 柔和星晕 + 亮星十字微芒
          float core = exp(-r * r * 14.0);
          float halo = exp(-r * r * 3.8) * 0.48;
          float crossRay = 0.0;
          if (vSize > 4.8) {
            float ax = exp(-abs(p.y) * 26.0) * exp(-abs(p.x) * 4.8);
            float ay = exp(-abs(p.x) * 26.0) * exp(-abs(p.y) * 4.8);
            crossRay = (ax + ay) * 0.42;
          }
          float intensity = (core + halo + crossRay) * vTwinkle * vHorizon * uOpacity;
          if (intensity < 0.008) discard;
          // 一等亮星轻微过曝以触发夜间柔和星芒 Bloom
          float heroBoost = vSize > 5.0 ? 1.28 : 1.0;
          gl_FragColor = vec4(vColor * heroBoost * intensity, clamp(intensity, 0.0, 1.0));
        }
      `,
    });

    this.starField = new THREE.Points(geo, starMat);
    this.starField.name = 'NightStarField';
    this.starField.renderOrder = 2;
    this.starField.frustumCulled = false;
    this.starField.visible = false;
    scene.add(this.starField);
  }

  _syncStarFieldOpacity() {
    if (!this.starUniforms || !this.starField) return;
    const uNight = this.skyUniforms.uNight.value;
    const uStarBoost = this.skyUniforms.uStarBoost.value;
    const uWeatherDim = this.skyUniforms.uWeatherDim.value;
    const uMoonIllum = this.skyUniforms.uMoonIllum.value;
    const uMoonVisible = this.skyUniforms.uMoonVisible.value;

    // 仅在厚云大雨/暴雪天气强遮挡；晴夜与微雪清夜仍可见清晰繁星
    const weatherClear = 1.0 - Math.max(0, (uWeatherDim - 0.35) / 0.65) * 0.88;
    const nightWeight = Math.max(0, Math.min(1, (uNight - 0.22) / 0.64));
    const moonSoften = 1.0 - uMoonIllum * uMoonVisible * 0.18;
    const opacity = Math.min(1.25, nightWeight * Math.max(0.35, uStarBoost) * weatherClear * moonSoften);

    this.starUniforms.uOpacity.value = opacity;
    this.starUniforms.uPixelRatio.value = this._getComposerPixelRatio();
    this.starField.visible = opacity > 0.01;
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
    if (this.outputPass) this.outputPass.dispose();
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
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
    this._rtSamples = rtSamples;
  }

  _getComposerPixelRatio() {
    const cap = this.quality === 'ultra' ? 2.35 : this.quality === 'high' ? 1.9 : this.quality === 'medium' ? 1.45 : 1.0;
    return Math.min(this.renderer?.getPixelRatio?.() ?? 1, cap);
  }

  registerDynamicLight(source) {
    if (source && !this._dynamicLights.includes(source)) {
      this._dynamicLights.push(source);
    }
  }

  setFxBloomActive(active) {
    this.fxBloomActive = !!active;
  }

  setGovernorPerfThrottle(suppressBloom, slowShadows) {
    this.governorBloomSuppressed = !!suppressBloom;
    this.governorShadowSlowdown = !!slowShadows;
  }

  invalidateShadow() {
    this._forceShadowUpdate = true;
  }

  isBloomActive() {
    if (!this.bloomEnabled) return false;
    if (this.fxBloomActive) return true;
    if (this.governorBloomSuppressed) return false;
    // 移动端 medium 档常规夜晚/晨昏走单 Pass 直出渲染（保留自发光、星穹与月光），仅放烟花/明湖秀/魔方变身时按需启用低分辨率 Bloom，彻底消除夜晚卡顿！
    if (this.isMobile && this.quality === 'medium') return false;
    if (this.chaoranLit || this.chaoranGlowVal > 0.02) return true;
    return this.mode === 'dawn' || this.mode === 'sunset' || this.mode === 'evening' || this.mode === 'midnight';
  }

  resize(w, h) {
    this._viewportH = h;
    this.composer.setPixelRatio(this._getComposerPixelRatio());
    this.composer.setSize(w, h);
    const { bw, bh } = this._computeBloomSize(w, h);
    this.bloomPass.setSize(bw, bh);
    this._syncBloomStrength();
    if (this.starUniforms) {
      this.starUniforms.uPixelRatio.value = this._getComposerPixelRatio();
    }
  }

  getModeName() {
    return (TIME_PRESETS[this.mode] || TIME_PRESETS.morning).name;
  }

  getMoonPhaseLabel() {
    if (this.manualMoonPhase && MOON_PHASE_LABELS[this.manualMoonPhase]) {
      return MOON_PHASE_LABELS[this.manualMoonPhase];
    }
    return this.astronomy?.moonPhaseLabel || '';
  }

  /**
   * 同步济南真实天文方位（太阳高度角/方位角、昼夜长短、物理月相圆缺与湖面月华倒影）
   * @param {{ season?: string; date?: Date; liveAstronomy?: boolean; manualMoonPhase?: string | null; moonScaleBoost?: number; moonWarmTint?: number }} [opts]
   */
  syncAstronomy(opts = {}) {
    if (opts.season) this.season = opts.season;
    if (opts.liveAstronomy !== undefined) this.liveAstronomy = !!opts.liveAstronomy;
    if (opts.manualMoonPhase !== undefined) this.manualMoonPhase = opts.manualMoonPhase;
    if (opts.moonScaleBoost !== undefined) this.moonScaleBoost = opts.moonScaleBoost;
    if (opts.moonWarmTint !== undefined) this.moonWarmTint = opts.moonWarmTint;

    const now = opts.date instanceof Date ? opts.date : new Date();
    const isNightMode = this.mode === 'evening' || this.mode === 'midnight';

    let astro;
    if (this.liveAstronomy) {
      // 未显式传入日期时将实时 UTC 换算为济南北京时间（UTC+8），消除海外时区偏移
      const liveDate = opts.date instanceof Date ? opts.date : toJinanClockDate(now);
      astro = computeJinanAstronomy(liveDate);
    } else {
      const repDate = getRepresentativeDateForSeason(this.season, now.getFullYear());
      const repHour = getRepresentativeHourForPeriod(this.mode, repDate);
      astro = computeJinanAstronomy(repDate, repHour);
    }
    this.astronomy = astro;

    // 1. 太阳方向：白昼按济南真实经纬度太阳高度/方位驱动（冬至斜暖长影 vs 夏至高悬短影）
    const p = TIME_PRESETS[this.mode] || TIME_PRESETS.morning;
    let sunX = astro.sunDir[0];
    let sunY = astro.sunDir[1];
    let sunZ = astro.sunDir[2];
    const sunVisible = isNightMode ? 0.0 : Math.min(1, Math.max(0, (astro.sunAltitudeDeg + 6) / 14));

    // 确保白昼方向光阴影不会因极低高度角无限拉长
    let lightDirX = sunX;
    let lightDirY = sunY;
    let lightDirZ = sunZ;
    if (!isNightMode) {
      const minSinAlt = this.mode === 'dawn' || this.mode === 'sunset' ? 0.21 : 0.32;
      if (lightDirY < minSinAlt) {
        const horiz = Math.hypot(lightDirX, lightDirZ) || 1;
        const targetHoriz = Math.sqrt(Math.max(0.01, 1 - minSinAlt * minSinAlt));
        lightDirX = (lightDirX / horiz) * targetHoriz;
        lightDirZ = (lightDirZ / horiz) * targetHoriz;
        lightDirY = minSinAlt;
      }
    }

    // 2. 月球方向与物理月相光照方向
    let moonDirArr = astro.moonDir;
    let moonLightArr = astro.sunDir;
    let moonIllum = astro.moonIllumination;
    let moonVisible = astro.isMoonUp ? 1.0 : 0.0;

    if (this.manualMoonPhase) {
      const showcase = buildShowcaseMoonVectors(this.manualMoonPhase);
      moonDirArr = showcase.moonDir;
      moonLightArr = showcase.moonLightDir;
      moonIllum = showcase.illumination;
      moonVisible = 1.0;
    }

    if (isNightMode) {
      // 夜间主光沿月光方向（无月时用柔和星夜高角度，保证建筑剪影与立体感清晰可读）
      if (moonVisible > 0.5 && moonDirArr[1] > 0.16 && moonIllum > 0.12) {
        lightDirX = moonDirArr[0];
        lightDirY = Math.max(0.32, moonDirArr[1]);
        lightDirZ = moonDirArr[2];
      } else {
        const fallback = new THREE.Vector3(...p.sunPos).normalize();
        lightDirX = fallback.x;
        lightDirY = fallback.y;
        lightDirZ = fallback.z;
      }
    }

    const lightNorm = Math.hypot(lightDirX, lightDirY, lightDirZ) || 1;
    this.sunOffset = new THREE.Vector3(
      (lightDirX / lightNorm) * 240,
      (lightDirY / lightNorm) * 240,
      (lightDirZ / lightNorm) * 240,
    );

    // 夜间月光亮度根据月相盈亏细腻调制，并叠加上当前天气缩放
    const wSunScale = this._weatherSunScale ?? 1.0;
    const wHemiScale = this._weatherHemiScale ?? 1.0;
    if (isNightMode) {
      const moonBoost = moonVisible * moonIllum;
      this._baseSunIntensity = p.sunIntensity * wSunScale * (0.74 + 0.42 * moonBoost);
      this._baseHemiIntensity = p.hemiIntensity * wHemiScale * (0.86 + 0.22 * moonBoost);
    } else {
      this._baseSunIntensity = p.sunIntensity * wSunScale;
      this._baseHemiIntensity = p.hemiIntensity * wHemiScale;
    }
    this.sun.intensity = this._baseSunIntensity;
    this.hemi.intensity = this._baseHemiIntensity;

    const moonColor = _MOON_SILVER_COLOR.clone().lerp(_MOON_GOLD_COLOR, Math.max(0, Math.min(1, this.moonWarmTint)));
    this.skyUniforms.uSunDir.value.set(sunX, sunY, sunZ).normalize();
    this.skyUniforms.uSunVisible.value = sunVisible;
    this.skyUniforms.uMoonDir.value.set(moonDirArr[0], moonDirArr[1], moonDirArr[2]).normalize();
    this.skyUniforms.uMoonLightDir.value.set(moonLightArr[0], moonLightArr[1], moonLightArr[2]).normalize();
    this.skyUniforms.uMoonColor.value.copy(moonColor);
    this.skyUniforms.uMoonScale.value = this.moonScaleBoost;
    this.skyUniforms.uMoonIllum.value = moonIllum;
    this.skyUniforms.uMoonVisible.value = moonVisible;

    this.waterUniforms.uSunDir.value.copy(this.sunOffset).normalize();
    if (this.waterUniforms.uMoonDir) {
      this.waterUniforms.uMoonDir.value.set(moonDirArr[0], moonDirArr[1], moonDirArr[2]).normalize();
      this.waterUniforms.uMoonColor.value.copy(moonColor);
      const waterMoonStrength = isNightMode
        ? moonVisible * (0.14 + 0.86 * moonIllum) * (this.mode === 'midnight' ? 1.05 : 0.88)
        : 0.0;
      this.waterUniforms.uMoonStrength.value = waterMoonStrength;
    }

    this._forceShadowUpdate = true;
    this._syncStarFieldOpacity();
    return astro;
  }

  /**
   * 设置当前气象档位，平滑叠加大明湖烟雨青黛 / 骤雨乌云 / 瑞雪雾霭天色与雾距
   * @param {string} weather
   */
  setWeather(weather) {
    this.weather = weather || 'clear';
    this._applyPaletteWithWeather();
  }

  triggerLightningFlash(strength = 1.0) {
    this._lightningFlash = Math.max(this._lightningFlash, Math.min(1.35, strength));
  }

  _applyPaletteWithWeather() {
    const p = TIME_PRESETS[this.mode] || TIME_PRESETS.morning;
    const w = this.weather || 'clear';
    const isNight = this.mode === 'evening' || this.mode === 'midnight';

    const cTop = new THREE.Color(p.skyTop);
    const cMid = new THREE.Color(p.skyMid);
    const cHor = new THREE.Color(p.skyHor);
    const cFog = new THREE.Color(p.fog);
    const cSun = new THREE.Color(p.sunColor);
    const cHemiSky = new THREE.Color(p.hemiSky);
    const cHemiGnd = new THREE.Color(p.hemiGround);
    const cShallow = new THREE.Color(p.waterShallow);
    const cDeep = new THREE.Color(p.waterDeep);

    let fogNear = 180;
    let fogFar = 540;
    let sunScale = 1.0;
    let hemiScale = 1.0;
    let weatherDim = 0.0;

    if (w === 'light_rain') {
      // 烟雨明湖：青黛水墨调（绝不脏灰），轻雾收近
      const tintTop = new THREE.Color(isNight ? 0x101d32 : 0x5c7990);
      const tintMid = new THREE.Color(isNight ? 0x182a44 : 0x809eb2);
      const tintHor = new THREE.Color(isNight ? 0x223857 : 0xb2c9d8);
      cTop.lerp(tintTop, 0.62);
      cMid.lerp(tintMid, 0.65);
      cHor.lerp(tintHor, 0.68);
      cFog.lerp(tintHor, 0.72);
      cSun.lerp(new THREE.Color(0xcce2f4), 0.55);
      cHemiSky.lerp(tintMid, 0.5);
      cShallow.lerp(new THREE.Color(isNight ? 0x1c3a52 : 0x3a8d96), 0.45);
      cDeep.lerp(new THREE.Color(isNight ? 0x0e2036 : 0x1f5674), 0.45);
      fogNear = 95;
      fogFar = 330;
      sunScale = 0.62;
      hemiScale = 0.94;
      weatherDim = 0.65;
    } else if (w === 'thunderstorm') {
      // 雷雨交加：厚重靛蓝暴雨云压顶 + 紧张压迫感但保持层次可读
      const tintTop = new THREE.Color(isNight ? 0x070e1c : 0x263549);
      const tintMid = new THREE.Color(isNight ? 0x0e1a2e : 0x3c4f66);
      const tintHor = new THREE.Color(isNight ? 0x172742 : 0x5d728a);
      cTop.lerp(tintTop, 0.82);
      cMid.lerp(tintMid, 0.84);
      cHor.lerp(tintHor, 0.85);
      cFog.lerp(tintHor, 0.86);
      cSun.lerp(new THREE.Color(0x9fb8d4), 0.75);
      cHemiSky.lerp(tintMid, 0.72);
      cHemiGnd.lerp(new THREE.Color(0x283645), 0.55);
      cShallow.lerp(new THREE.Color(isNight ? 0x112438 : 0x255a6c), 0.65);
      cDeep.lerp(new THREE.Color(isNight ? 0x081322 : 0x12334a), 0.65);
      fogNear = 70;
      fogFar = 265;
      sunScale = 0.38;
      hemiScale = 0.78;
      weatherDim = 0.96;
    } else if (w === 'light_snow') {
      // 微雪寻梅：清冽浅银蓝冬雾
      const tintTop = new THREE.Color(isNight ? 0x122240 : 0x89a9c8);
      const tintMid = new THREE.Color(isNight ? 0x1d335a : 0xb5cce2);
      const tintHor = new THREE.Color(isNight ? 0x28416c : 0xdbe8f5);
      cTop.lerp(tintTop, 0.45);
      cMid.lerp(tintMid, 0.5);
      cHor.lerp(tintHor, 0.55);
      cFog.lerp(tintHor, 0.62);
      fogNear = 115;
      fogFar = 370;
      sunScale = 0.78;
      hemiScale = 1.04;
      weatherDim = 0.48;
    } else if (w === 'heavy_snow') {
      // 鹅毛大雪：宋画留白雪雾，远岸若隐若现
      const tintTop = new THREE.Color(isNight ? 0x182b4d : 0xa9c0d8);
      const tintMid = new THREE.Color(isNight ? 0x243b66 : 0xcadbed);
      const tintHor = new THREE.Color(isNight ? 0x314d7c : 0xe8f1fa);
      cTop.lerp(tintTop, 0.72);
      cMid.lerp(tintMid, 0.78);
      cHor.lerp(tintHor, 0.82);
      cFog.lerp(tintHor, 0.86);
      fogNear = 58;
      fogFar = 225;
      sunScale = 0.56;
      hemiScale = 1.12;
      weatherDim = 0.88;
    }

    this._baseSunIntensity = p.sunIntensity * sunScale;
    this._baseHemiIntensity = p.hemiIntensity * hemiScale;
    this._weatherSunScale = sunScale;
    this._weatherHemiScale = hemiScale;

    this.scene.background.copy(cMid);
    this.scene.fog.color.copy(cFog);
    this.scene.fog.near = fogNear;
    this.scene.fog.far = fogFar;
    this.sun.color.copy(cSun);
    this.hemi.color.copy(cHemiSky);
    this.hemi.groundColor.copy(cHemiGnd);

    this.skyUniforms.uTop.value.copy(cTop);
    this.skyUniforms.uMid.value.copy(cMid);
    this.skyUniforms.uHor.value.copy(cHor);
    this.skyUniforms.uSunColor.value.copy(cSun);
    this.skyUniforms.uNight.value = p.nightFactor;
    this.skyUniforms.uStarBoost.value = p.starBoost;
    this.skyUniforms.uWeatherDim.value = weatherDim;
    this._syncStarFieldOpacity();

    this.waterUniforms.uSkyColor.value.copy(cFog);
    this.waterUniforms.uSunColor.value.copy(cSun);
    this.waterUniforms.uShallowColor.value.copy(cShallow);
    this.waterUniforms.uDeepColor.value.copy(cDeep);
    if (this.waterUniforms.uRainIntensity) {
      this.waterUniforms.uRainIntensity.value = w === 'thunderstorm' ? 1.0 : (w === 'light_rain' ? 0.55 : 0.0);
    }
    if (this.waterUniforms.uStormFactor) {
      this.waterUniforms.uStormFactor.value = w === 'thunderstorm' ? 1.0 : (w === 'light_rain' ? 0.25 : 0.0);
    }

    this.syncAstronomy({
      season: this.season,
      liveAstronomy: this.liveAstronomy,
    });
    this._syncBloomStrength();
  }

  /**
   * @param {string} mode
   * @param {{ preserveLive?: boolean; season?: string; date?: Date }} [opts]
   */
  setMode(mode, opts = {}) {
    const normalized = normalizeTimePeriod(mode) || 'morning';
    const p = TIME_PRESETS[normalized] || TIME_PRESETS.morning;
    this.mode = normalized;
    this.nightFactor = p.nightFactor;
    this.lampFactor = p.lampFactor;
    if (!opts.preserveLive) {
      this.liveAstronomy = false;
    }
    if (opts.season) this.season = opts.season;

    this._applyPaletteWithWeather();
    if (opts.date) {
      this.syncAstronomy({ season: this.season, date: opts.date, liveAstronomy: this.liveAstronomy });
    }
  }

  cycleMode() {
    const idx = TIME_ORDER.indexOf(this.mode);
    const next = TIME_ORDER[(idx + 1 + TIME_ORDER.length) % TIME_ORDER.length];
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
    if (this.starField) {
      this.starField.position.copy(playerPos);
      this.starUniforms.uTime.value = this.skyUniforms.uTime.value;
    }

    const snapStep = this.isMobile ? 4 : 2;
    const sx = Math.round(playerPos.x / snapStep) * snapStep;
    const sy = Math.round(playerPos.y / snapStep) * snapStep;
    const sz = Math.round(playerPos.z / snapStep) * snapStep;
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

    this._shadowFrame++;
    const baseMoveInterval = this.isMobile
      ? (this.quality === 'low' ? 7 : this.quality === 'medium' ? 5 : 4)
      : (this.quality === 'low' ? 4 : this.quality === 'medium' ? 3 : 2);
    const interval = playerMoved
      ? (this.governorShadowSlowdown ? baseMoveInterval + 3 : baseMoveInterval)
      : (this.isMobile ? 16 : 8);
    if (this._forceShadowUpdate || this._shadowFrame >= interval) {
      this._forceShadowUpdate = false;
      this._shadowFrame = 0;
      this.renderer.shadowMap.needsUpdate = true;
    }

    // 雷雨瞬时闪电衰减与主光闪亮
    if (this._lightningFlash > 0.002) {
      this._lightningFlash = Math.max(0, this._lightningFlash - dt * 5.2);
      this.skyUniforms.uLightning.value = this._lightningFlash;
      this.sun.intensity = (this._baseSunIntensity ?? this.sun.intensity) + this._lightningFlash * 2.4;
      this.hemi.intensity = (this._baseHemiIntensity ?? this.hemi.intensity) + this._lightningFlash * 0.85;
    } else if (this.skyUniforms.uLightning.value > 0) {
      this.skyUniforms.uLightning.value = 0;
      if (this._baseSunIntensity !== undefined) this.sun.intensity = this._baseSunIntensity;
      if (this._baseHemiIntensity !== undefined) this.hemi.intensity = this._baseHemiIntensity;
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
    const shadowSize = level === 'low' ? 512 : level === 'medium' ? 1024 : (this.isMobile ? 1024 : 2048);
    const shadowD = level === 'low' ? 68 : level === 'medium' ? (this.isMobile ? 84 : 100) : level === 'ultra' ? 138 : (this.isMobile ? 104 : 120);
    const enableBloom = level !== 'low';
    const isWebGL2 = !!this.renderer.capabilities?.isWebGL2;
    const maxHwSamples = this.renderer.capabilities?.maxSamples ?? 2;
    const wantSamples = !isWebGL2 || level === 'low'
      ? 0
      : this.isMobile
        ? (level === 'high' || level === 'ultra' ? 2 : 0)
        : (level === 'high' || level === 'ultra' ? 4 : 2);
    const targetSamples = Math.min(maxHwSamples, wantSamples);

    this.bloomEnabled = enableBloom;
    if (targetSamples !== this._rtSamples && enableBloom) {
      this._buildComposer(targetSamples);
    } else {
      this.bloomPass.enabled = enableBloom;
      this.composer.setPixelRatio(this._getComposerPixelRatio());
    }

    const targetShadowType = level === 'low' || (this.isMobile && level === 'medium') ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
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
    this.outputPass?.dispose?.();
    this.composer?.dispose?.();
    this.skyDome?.geometry?.dispose?.();
    this.skyDome?.material?.dispose?.();
    if (this.starField) {
      this.scene.remove(this.starField);
      this.starField.geometry?.dispose?.();
      this.starField.material?.dispose?.();
    }
    this.sun?.shadow?.map?.dispose?.();
    if (this.poolLights) {
      for (const pl of this.poolLights) this.scene.remove(pl);
    }
  }
}
