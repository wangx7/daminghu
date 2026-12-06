import * as THREE from 'three';
import { getDefaultPlatformAdapter, type PlatformAdapter } from './platformAdapter';

/** 超然楼真实中心与最佳观礼广场坐标 */
export const CHAORAN_FIREWORKS_CENTER = { x: 512, y: 54, z: -70 };
export const CHAORAN_FIREWORKS_VIEW = {
  x: 598,
  z: -70,
  yaw: -Math.PI / 2,
};

type HanabiStyle =
  | 'kamuro'
  | 'willow'
  | 'brocade_rain'
  | 'chrysanthemum'
  | 'double_core'
  | 'sky_rain';

interface Shell {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  style: HanabiStyle;
  colorA: THREE.Color;
  colorB: THREE.Color;
  scale: number;
  trailAcc: number;
  allowLowVy?: boolean;
}

/**
 * 主星体（带连续历史轨迹丝线的烟花核心星火）
 * 使用定长环缓冲记录历史坐标，渲染出真正丝滑不断裂的锦冠/垂柳金丝！
 */
const MAX_STARS = 3200;
const TRAIL_SAMPLES = 22; // 每颗星保留 22 个采样点 = 21 段连续长丝，真正拉出“星如雨”垂落金瀑！
const SEGMENTS_PER_STAR = TRAIL_SAMPLES - 1;
const TOTAL_LINE_VERTS = MAX_STARS * SEGMENTS_PER_STAR * 2;

// 预计算轨迹衰减与生命周期渐变查找表，消除每帧 ~180,000 次 Math.pow() 热点开销！
const TRAIL_SEG_FADE_LUT = Float32Array.from({ length: TRAIL_SAMPLES }, (_, seg) =>
  Math.pow(Math.max(0, 1 - seg / SEGMENTS_PER_STAR), 1.72),
);
const PROG_LUT_SIZE = 256;
const PROG_COOL_LUT = Float32Array.from({ length: PROG_LUT_SIZE + 1 }, (_, i) => Math.pow(i / PROG_LUT_SIZE, 0.82));
const PROG_HEAD_ALPHA_LUT = Float32Array.from({ length: PROG_LUT_SIZE + 1 }, (_, i) => Math.pow(1 - i / PROG_LUT_SIZE, 1.35));
const PROG_TRAIL_INT_LUT = Float32Array.from({ length: PROG_LUT_SIZE + 1 }, (_, i) => Math.pow(1 - i / PROG_LUT_SIZE, 1.25));
const PROG_SPARK_ALPHA_LUT = Float32Array.from({ length: PROG_LUT_SIZE + 1 }, (_, i) => Math.pow(1 - i / PROG_LUT_SIZE, 1.45));

/**
 * 炽亮星头 + 漫天微星雨粒子池（AdditiveBlending）
 */
const MAX_SPARKS = 24000;

interface Star {
  alive: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  // 初始炽热色与冷却余烬色（真实黑体降温曲线）
  r0: number;
  g0: number;
  b0: number;
  r1: number;
  g1: number;
  b1: number;
  age: number;
  life: number;
  size: number;
  drag: number;
  gravity: number;
  windFactor: number;
  twinkle: boolean;
  phase: number;
  // 连续轨迹历史采样
  sampleInterval: number;
  sampleAcc: number;
  histCount: number;
  histX: Float32Array;
  histY: Float32Array;
  histZ: Float32Array;
  // 沿途洒下的星雨微粒
  shedInterval: number;
  shedAcc: number;
  // 二次裂星（Time Rain / Crackle）
  crackleAt: number; // 0 表示无二次裂星，否则为触发比例 0..1
  crackled: boolean;
}

interface Spark {
  alive: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
  age: number;
  life: number;
  size: number;
  drag: number;
  gravity: number;
  windFactor: number;
  twinkle: boolean;
  phase: number;
}

/**
 * 国风盛世花火色板（高饱和宝石色调，避免淡白底色在 Additive + Bloom 下过曝泛白成“电灯泡”）
 * 每组 [主星炽色, 冷却余烬/内芯色]
 */
const HANABI_PALETTES: Array<[number, number]> = [
  [0xffc247, 0xc84f12], // 0: 盛世锦冠鎏金（琥珀鎏金 -> 深铜余烬）
  [0xf2ad38, 0xb54410], // 1: 黄金垂柳（暖金 -> 焦糖金红）
  [0x9ec5ff, 0x4c79d6], // 2: 月白银星雨（清月银蓝 -> 靛蓝余晖）
  [0xff5989, 0xd4245e], // 3: 绯樱霞光（绯樱粉 -> 绛玫红）
  [0x36b9f5, 0x1c65de], // 4: 琉璃青蓝（琉璃青 -> 宝蓝）
  [0xff4c3b, 0xd97824], // 5: 朱砂鎏金（朱砂红 -> 暖金）
  [0xb570ff, 0xe09030], // 6: 紫霞流金（紫霞 -> 琥珀金）
  [0xff8a2e, 0xc43616], // 7: 炽焰金瀑（橙金 -> 朱焰余烬）
];

interface ScheduledShot {
  at: number;
  ox: number;
  oz: number;
  targetY: number;
  style: HanabiStyle;
  scale: number;
  palette: number;
  launchTiltZ?: number;
}

/**
 * 构建 44 秒「东风夜放花千树 · 更吹落星如雨」全景大秀编排
 * 视野基准：观礼广场 (598, -70) 向西 (-X) 望超然楼 (503, -70) 及大明湖夜空
 * - ox: 沿 -X 纵深（-14 近景楼后，-55 中景湖岸，-105 远景大明湖穹顶）
 * - oz: 沿 Z 横向铺满视野（-145 左翼 ~ +145 右翼）
 */
function buildGrandChoreography(): ScheduledShot[] {
  const shots: ScheduledShot[] = [];
  const add = (
    at: number,
    ox: number,
    oz: number,
    targetY: number,
    style: HanabiStyle,
    scale: number,
    palette: number,
    launchTiltZ = 0,
  ) => {
    shots.push({ at, ox, oz, targetY, style, scale, palette, launchTiltZ });
  };

  // ================= 第一幕：东风起势（0.0s ~ 6.0s，开场即漫天金瀑！） =================
  // 首帧三连巨型锦冠在超然楼正上方与双翼腾空，直接铺满天幕
  add(0.0, -28, 0, 118, 'kamuro', 1.65, 0);
  add(0.18, -32, -56, 106, 'brocade_rain', 1.45, 1);
  add(0.18, -32, 56, 106, 'brocade_rain', 1.45, 1);
  // 紧接 7 发全景扇形扫射，瞬间拉开“花千树”全景天幕（鎏金为主、绯樱/琉璃/朱砂点缀）
  const fanPalettes = [7, 3, 0, 5, 0, 4, 7];
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const oz = -112 + t * 224;
    const archY = 86 + Math.sin(t * Math.PI) * 38;
    add(
      1.1 + i * 0.2,
      -22 - Math.sin(t * Math.PI) * 24,
      oz,
      archY,
      i % 2 === 0 ? 'willow' : 'kamuro',
      1.35,
      fanPalettes[i],
      (t - 0.5) * 16,
    );
  }
  // 高空两发巨型银金星雨铺底，星雨倾盆而下
  add(3.2, -52, -46, 132, 'sky_rain', 1.6, 2);
  add(3.4, -52, 46, 132, 'sky_rain', 1.6, 0);
  add(4.4, -38, 0, 128, 'kamuro', 1.75, 0);

  // ================= 第二幕：花千树 · 满天繁花齐放（6.0s ~ 17.5s） =================
  // 左→右波浪齐射（长冈凤凰式横向推进，朵朵相连）
  const waveZ = [-122, -82, -42, 0, 42, 82, 122];
  waveZ.forEach((oz, idx) => {
    const pal = [3, 0, 4, 5, 6, 0, 3][idx];
    const sty: HanabiStyle = idx === 3 ? 'kamuro' : idx % 2 === 0 ? 'double_core' : 'brocade_rain';
    add(6.0 + idx * 0.24, -30 - (idx % 2) * 18, oz, 96 + (idx % 3) * 16, sty, 1.4, pal);
  });

  // 对称双翼重瓣菊 + 中心三连巨型金柳垂幕
  add(9.0, -24, -76, 94, 'chrysanthemum', 1.38, 3);
  add(9.0, -24, 76, 94, 'chrysanthemum', 1.38, 4);
  add(9.3, -44, -38, 120, 'willow', 1.55, 1);
  add(9.3, -44, 38, 120, 'willow', 1.55, 1);
  add(9.6, -58, 0, 138, 'kamuro', 1.8, 0);

  // 右→左回扫 + 满天彩霞锦冠星雨
  for (let i = 0; i < 6; i++) {
    const oz = 112 - i * 45;
    const pal = [5, 0, 6, 2, 3, 7][i];
    add(12.2 + i * 0.26, -28 - (i % 2) * 24, oz, 98 + (i % 2) * 24, i % 2 === 0 ? 'brocade_rain' : 'double_core', 1.42, pal);
  }
  // 湖面上空高密三连巨型齐放
  add(15.0, -48, -62, 122, 'kamuro', 1.58, 7);
  add(15.1, -60, 0, 140, 'brocade_rain', 1.72, 0);
  add(15.2, -48, 62, 122, 'kamuro', 1.58, 7);

  // ================= 第三幕：更吹落，星如雨（17.2s ~ 29.5s，高密垂落金银星雨） =================
  // 第一波：超宽五连巨型锦冠金柳幕墙，整片天空化作金色雨帘
  [-120, -60, 0, 60, 120].forEach((oz, idx) => {
    const centerBoost = 1 - Math.abs(oz) / 150;
    add(
      17.4 + Math.abs(idx - 2) * 0.22,
      -42 - centerBoost * 20,
      oz,
      112 + centerBoost * 28,
      'kamuro',
      1.48 + centerBoost * 0.32,
      idx % 2 === 0 ? 0 : 1,
    );
  });
  // 第二波：高空漫天银金星雨（洋洋洒洒往下飘）
  [-100, -50, 0, 50, 100].forEach((oz, idx) => {
    add(20.0 + idx * 0.22, -58, oz, 132 + (idx % 2) * 14, 'sky_rain', 1.6, idx % 2 === 0 ? 2 : 0);
  });
  // 第三波：低空近景金色花束托底 + 中高空垂柳接力
  [-88, -44, 0, 44, 88].forEach((oz, idx) => {
    add(22.6 + idx * 0.16, -20, oz, 82 + (idx % 2) * 12, 'brocade_rain', 1.28, 7, (idx - 2) * 7);
  });
  add(24.0, -48, -70, 124, 'willow', 1.65, 1);
  add(24.1, -62, 0, 142, 'kamuro', 1.85, 0);
  add(24.2, -48, 70, 124, 'willow', 1.65, 1);
  add(25.8, -40, -36, 116, 'brocade_rain', 1.55, 2);
  add(25.9, -40, 36, 116, 'brocade_rain', 1.55, 0);
  add(27.0, -64, -84, 130, 'sky_rain', 1.58, 0);
  add(27.2, -64, 84, 130, 'sky_rain', 1.58, 2);

  // ================= 第四幕：长冈凤凰级满天高潮（29.5s ~ 39.5s） =================
  // 快速双翼向中心汇聚的 7 连齐射
  for (let i = 0; i < 4; i++) {
    const spread = 126 - i * 36;
    const t = 29.5 + i * 0.38;
    if (spread > 10) {
      add(t, -36 - i * 10, -spread, 98 + i * 12, i % 2 === 0 ? 'kamuro' : 'brocade_rain', 1.48 + i * 0.1, i === 1 ? 5 : 0);
      add(t, -36 - i * 10, spread, 98 + i * 12, i % 2 === 0 ? 'kamuro' : 'brocade_rain', 1.48 + i * 0.1, i === 1 ? 4 : 0);
    } else {
      add(t, -60, 0, 145, 'kamuro', 1.9, 0);
    }
  }

  // 压轴天幕齐放：9 发超大锦冠 + 星雨同时盛开，整片大明湖夜空化作金色暴雨！
  const finaleZ = [-136, -102, -68, -34, 0, 34, 68, 102, 136];
  finaleZ.forEach((oz, idx) => {
    const distNorm = Math.abs(oz) / 136;
    const delay = distNorm * 0.5;
    const style: HanabiStyle =
      idx === 4 ? 'kamuro' : idx % 3 === 0 ? 'willow' : idx % 3 === 1 ? 'brocade_rain' : 'kamuro';
    const pal = idx % 4 === 2 ? 2 : idx % 2 === 0 ? 0 : 7;
    add(
      32.8 + delay,
      -26 - (1 - distNorm) * 40,
      oz,
      100 + (1 - distNorm) * 48,
      style,
      1.45 + (1 - distNorm) * 0.48,
      pal,
    );
  });

  // 终曲余韵：三发超高空银金星雨缓缓垂落，留足时间欣赏满天星雨坠湖
  add(36.0, -60, -56, 140, 'sky_rain', 1.65, 2);
  add(36.2, -66, 0, 150, 'willow', 1.85, 0);
  add(36.4, -60, 56, 140, 'sky_rain', 1.65, 0);

  return shots.sort((a, b) => a.at - b.at);
}

const CYCLE_DURATION = 44.5;

export interface VirtualFireworkLight {
  position: THREE.Vector3;
  color: THREE.Color;
  intensity: number;
  distance: number;
  decay: number;
}

export class ChaoranFireworksShow {
  public active = false;

  private scene: THREE.Scene;
  private sound: { enabled?: boolean; ctx?: AudioContext | null; master?: GainNode | null; unlock?: () => void } | null;

  private group: THREE.Group;
  private initialized = false;

  // 图层 1：连续丝绒拖尾线（LineSegments，首次开启烟花秀时惰性分配 ~3.2MB 缓冲）
  private lineGeo!: THREE.BufferGeometry;
  private lineMat!: THREE.LineBasicMaterial;
  private linePositions!: Float32Array;
  private lineColors!: Float32Array;

  // 图层 2：星头 + 漫天微星雨（Points ShaderMaterial）
  private ptsGeo!: THREE.BufferGeometry;
  private ptsMat!: THREE.ShaderMaterial;
  private ptsPositions!: Float32Array;
  private ptsColors!: Float32Array;
  private ptsSizes!: Float32Array;

  // 三点虚拟动态暖光：由 SkyAndLighting 全局 2 盏动态 PointLight 池接管，避免常驻 3 盏闲置 PointLight 污染全场景 PBR Shader！
  private flashLights: VirtualFireworkLight[] = [];
  private flashIntensities: number[] = [0, 0, 0];

  private stars: Star[] = [];
  private starCursor = 0;

  private sparks: Spark[] = [];
  private sparkCursor = 0;

  private shells: Shell[] = [];

  private schedule: ScheduledShot[] = [];
  private scheduleIdx = 0;
  private cycleTime = 0;
  private totalTime = 0;
  private customActivitySec = 0;
  private lastHandheldAudioAt = 0;

  private audioCtx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastCrackleAudioAt = 0;
  private _tmpColorA = new THREE.Color();
  private _tmpColorB = new THREE.Color();
  private platform: PlatformAdapter;
  private viewportHeight = 720;
  private viewportPixelRatio = 1;

  constructor(scene: THREE.Scene, sound: any = null, platform: PlatformAdapter = getDefaultPlatformAdapter()) {
    this.scene = scene;
    this.sound = sound;
    this.platform = platform;
    const vp = platform.getViewportSize?.();
    if (vp) this.viewportHeight = vp.height || 720;
    this.viewportPixelRatio = Math.min(platform.getDevicePixelRatio() || 1, 2);

    this.group = new THREE.Group();
    this.group.visible = false;
    this.scene.add(this.group);

    // 虚拟三点暖光（零 scene PointLight，开演时由 SkyAndLighting 动态点光源池自动接管）
    const lightOffsets: Array<[number, number, number]> = [
      [CHAORAN_FIREWORKS_CENTER.x - 10, 88, CHAORAN_FIREWORKS_CENTER.z - 60],
      [CHAORAN_FIREWORKS_CENTER.x - 5, 96, CHAORAN_FIREWORKS_CENTER.z],
      [CHAORAN_FIREWORKS_CENTER.x - 10, 88, CHAORAN_FIREWORKS_CENTER.z + 60],
    ];
    for (const [lx, ly, lz] of lightOffsets) {
      this.flashLights.push({
        position: new THREE.Vector3(lx, ly, lz),
        color: new THREE.Color(0xffd28a),
        intensity: 0,
        distance: 280,
        decay: 1.4,
      });
    }
  }

  getVirtualLights(): VirtualFireworkLight[] {
    return this.flashLights;
  }

  public hasActiveFx(): boolean {
    return this.active || this.customActivitySec > 0 || this.shells.length > 0;
  }

  /**
   * 同步渲染画布高度与实际 DPR：
   * 让粒子点径随真实绘制高度按物理透视等比缩放，同时对手机横屏低画布高度补偿线/点叠加密度，
   * 避免手机端烟花粒子相对球径放大、叠白刺眼。
   */
  setViewport(cssHeight: number, pixelRatio: number) {
    if (Number.isFinite(cssHeight) && cssHeight > 0) this.viewportHeight = cssHeight;
    if (Number.isFinite(pixelRatio) && pixelRatio > 0) this.viewportPixelRatio = pixelRatio;
    this.syncViewportUniforms();
  }

  private syncViewportUniforms() {
    if (!this.initialized) return;
    const drawingHeight = Math.max(240, this.viewportHeight * this.viewportPixelRatio);
    // 1px WebGL LineSegments 在低画布高度上相对烟花球径更粗、重叠度更高，按画布高度自适应柔化线透明度
    const lineDensity = THREE.MathUtils.clamp(drawingHeight / 1080, 0.44, 1.0);
    // 紧致屏幕（手机横屏等）略微压低单粒子叠加能量，防止多发同屏触发 Bloom 过曝
    const energyScale = THREE.MathUtils.clamp(0.72 + 0.28 * (drawingHeight / 1080), 0.74, 1.0);
    this.lineMat.opacity = 0.52 * lineDensity;
    this.ptsMat.uniforms.uDrawingHeight.value = drawingHeight;
    this.ptsMat.uniforms.uEnergyScale.value = energyScale;
  }

  private ensureInitialized() {
    if (this.initialized) return;
    this.initialized = true;
    this.schedule = buildGrandChoreography();

    // ---- 1. 连续历史轨迹丝线层 ----
    this.linePositions = new Float32Array(TOTAL_LINE_VERTS * 3);
    this.lineColors = new Float32Array(TOTAL_LINE_VERTS * 3);
    this.lineGeo = new THREE.BufferGeometry();
    const linePosAttr = new THREE.BufferAttribute(this.linePositions, 3);
    linePosAttr.setUsage(THREE.DynamicDrawUsage);
    const lineColAttr = new THREE.BufferAttribute(this.lineColors, 3);
    lineColAttr.setUsage(THREE.DynamicDrawUsage);
    this.lineGeo.setAttribute('position', linePosAttr);
    this.lineGeo.setAttribute('color', lineColAttr);
    this.lineGeo.setDrawRange(0, 0);
    this.lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lines = new THREE.LineSegments(this.lineGeo, this.lineMat);
    lines.frustumCulled = false;
    this.group.add(lines);

    // ---- 2. 星头与漫天星雨粒子层 ----
    const totalPoints = MAX_STARS + MAX_SPARKS;
    this.ptsPositions = new Float32Array(totalPoints * 3);
    this.ptsColors = new Float32Array(totalPoints * 3);
    this.ptsSizes = new Float32Array(totalPoints);

    this.ptsGeo = new THREE.BufferGeometry();
    const ptsPosAttr = new THREE.BufferAttribute(this.ptsPositions, 3);
    ptsPosAttr.setUsage(THREE.DynamicDrawUsage);
    const ptsColAttr = new THREE.BufferAttribute(this.ptsColors, 3);
    ptsColAttr.setUsage(THREE.DynamicDrawUsage);
    const ptsSizeAttr = new THREE.BufferAttribute(this.ptsSizes, 1);
    ptsSizeAttr.setUsage(THREE.DynamicDrawUsage);
    this.ptsGeo.setAttribute('position', ptsPosAttr);
    this.ptsGeo.setAttribute('aColor', ptsColAttr);
    this.ptsGeo.setAttribute('aSize', ptsSizeAttr);
    this.ptsGeo.setDrawRange(0, 0);

    this.ptsMat = new THREE.ShaderMaterial({
      uniforms: {
        uDrawingHeight: { value: Math.max(240, this.viewportHeight * this.viewportPixelRatio) },
        uEnergyScale: { value: 1.0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        uniform float uDrawingHeight;
        varying vec3 vColor;
        void main() {
          vColor = aColor;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          float dist = max(24.0, -mvPos.z);
          float pxPerMeter = (uDrawingHeight * 0.5) * projectionMatrix[1][1] / dist;
          float maxPx = clamp(uDrawingHeight * 0.0115, 5.2, 16.0);
          gl_PointSize = aSize > 0.001 ? clamp(aSize * pxPerMeter, 1.4, maxPx) : 0.0;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uEnergyScale;
        varying vec3 vColor;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float r2 = dot(uv, uv) * 4.0;
          if (r2 > 1.0) discard;
          // 锐利针尖星核 + 克制纯色光晕：保留高饱和色彩层次，杜绝大光球叠加发白刺眼
          float core = exp(-r2 * 18.0);
          float halo = exp(-r2 * 5.2) * 0.22;
          float edge = 1.0 - smoothstep(0.62, 1.0, r2);
          float luma = max(vColor.r, max(vColor.g, vColor.b));
          vec3 col = (vColor * (core * 0.88 + halo) + vec3(core * 0.07 * luma)) * edge * uEnergyScale;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.syncViewportUniforms();

    const pts = new THREE.Points(this.ptsGeo, this.ptsMat);
    pts.frustumCulled = false;
    this.group.add(pts);

    // 初始化对象池
    for (let i = 0; i < MAX_STARS; i++) {
      this.stars.push({
        alive: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        r0: 1,
        g0: 0.9,
        b0: 0.7,
        r1: 1,
        g1: 0.5,
        b1: 0.2,
        age: 0,
        life: 1,
        size: 0,
        drag: 0.94,
        gravity: 9,
        windFactor: 1,
        twinkle: false,
        phase: 0,
        sampleInterval: 0.04,
        sampleAcc: 0,
        histCount: 0,
        histX: new Float32Array(TRAIL_SAMPLES),
        histY: new Float32Array(TRAIL_SAMPLES),
        histZ: new Float32Array(TRAIL_SAMPLES),
        shedInterval: 0.14,
        shedAcc: 0,
        crackleAt: 0,
        crackled: false,
      });
    }

    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparks.push({
        alive: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        r: 1,
        g: 1,
        b: 1,
        age: 0,
        life: 1,
        size: 0,
        drag: 0.95,
        gravity: 5,
        windFactor: 1,
        twinkle: true,
        phase: 0,
      });
    }
  }

  toggle(forceState?: boolean): boolean {
    const next = typeof forceState === 'boolean' ? forceState : !this.active;
    if (next) this.ensureInitialized();
    this.active = next;
    this.group.visible = this.active;
    if (this.active) {
      this.cycleTime = 0;
      this.totalTime = 0;
      this.scheduleIdx = 0;
      this.shells = [];
      this.flashIntensities.fill(0);
      // 立即清空残留，确保开场干净利落
      this.clearBuffers();
      // 立即触发 t = 0 的首批升空礼花
      this.drainSchedule();
    } else {
      if (this.customActivitySec <= 0) {
        this.shells = [];
        this.flashIntensities.fill(0);
        for (const fl of this.flashLights) fl.intensity = 0;
        if (this.initialized) this.clearBuffers();
      } else {
        this.group.visible = true;
      }
    }
    return this.active;
  }

  /**
   * 随时随地随身烟花通用接口：直接复用电影级 Additive+Bloom 星丝粒子池，零额外 WebGL DrawCall！
   */
  public launchCustomShell(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxAge: number,
    style: HanabiStyle = 'chrysanthemum',
    scale = 0.72,
    paletteIdx = 0,
    allowLowVy = false,
  ) {
    this.ensureInitialized();
    this.group.visible = true;
    this.customActivitySec = Math.max(this.customActivitySec, 9.5);
    const pal = HANABI_PALETTES[((paletteIdx % HANABI_PALETTES.length) + HANABI_PALETTES.length) % HANABI_PALETTES.length];
    this.shells.push({
      x,
      y,
      z,
      vx,
      vy,
      vz,
      age: 0,
      maxAge,
      style,
      colorA: new THREE.Color(pal[0]),
      colorB: new THREE.Color(pal[1]),
      scale,
      trailAcc: 0,
      allowLowVy,
    });
  }

  public emitCustomSpark(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    life: number,
    size: number,
    drag = 0.94,
    gravity = 9.5,
    twinkle = true,
  ) {
    this.ensureInitialized();
    this.group.visible = true;
    this.customActivitySec = Math.max(this.customActivitySec, life + 0.6);
    this.spawnSpark(x, y, z, vx, vy, vz, r, g, b, life, size, drag, gravity, 0.45, twinkle);
  }

  /** 随身烟花专属 WebAudio 音效（加特林连发噗噗声 / 礼花发射闷响 / 仙女棒与喷泉滋滋声） */
  public playHandheldAudio(kind: 'gatling' | 'sparkler' | 'mortar' | 'fountain') {
    const minGap = kind === 'gatling' ? 0.085 : kind === 'sparkler' || kind === 'fountain' ? 0.16 : 0.12;
    if (this.totalTime - this.lastHandheldAudioAt < minGap) return;
    this.lastHandheldAudioAt = this.totalTime;
    const audio = this.getAudioCtx();
    if (!audio) return;
    const { ctx, dest } = audio;
    const now = ctx.currentTime;

    if (kind === 'gatling') {
      // 轻脆有力的加特林烟花筒出膛“噗-啪”声
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240 + Math.random() * 80, now);
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.09);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.085, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.11);
    } else if (kind === 'mortar') {
      // 礼花升空浑厚“咚咻”声
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.24);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.3);
    } else {
      // 仙女棒 / 地面喷泉细碎滋滋火花声
      const src = ctx.createBufferSource();
      src.buffer = this.ensureBrownNoise(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(kind === 'fountain' ? 1900 + Math.random() * 900 : 3200 + Math.random() * 1400, now);
      bp.Q.setValueAtTime(1.8, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(kind === 'fountain' ? 0.036 : 0.018, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(dest);
      src.start(now, Math.random() * 0.7, 0.16);
    }
  }

  private clearBuffers() {
    for (const s of this.stars) {
      s.alive = false;
      s.histCount = 0;
    }
    for (const p of this.sparks) p.alive = false;
    this.lineColors.fill(0);
    this.ptsSizes.fill(0);
    (this.lineGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (this.ptsGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
  }

  private spawnStar(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r0: number,
    g0: number,
    b0: number,
    r1: number,
    g1: number,
    b1: number,
    life: number,
    size: number,
    drag: number,
    gravity: number,
    windFactor: number,
    sampleInterval: number,
    shedInterval: number,
    twinkle: boolean,
    crackleAt = 0,
  ) {
    const s = this.stars[this.starCursor];
    this.starCursor = (this.starCursor + 1) % MAX_STARS;
    s.alive = true;
    s.x = x;
    s.y = y;
    s.z = z;
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;
    s.r0 = r0;
    s.g0 = g0;
    s.b0 = b0;
    s.r1 = r1;
    s.g1 = g1;
    s.b1 = b1;
    s.age = 0;
    s.life = life;
    s.size = size;
    s.drag = drag;
    s.gravity = gravity;
    s.windFactor = windFactor;
    s.twinkle = twinkle;
    s.phase = Math.random() * Math.PI * 2;
    s.sampleInterval = sampleInterval;
    s.sampleAcc = 0;
    s.histCount = 1;
    s.histX[0] = x;
    s.histY[0] = y;
    s.histZ[0] = z;
    s.shedInterval = shedInterval;
    s.shedAcc = Math.random() * shedInterval;
    s.crackleAt = crackleAt;
    s.crackled = false;
  }

  private spawnSpark(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    life: number,
    size: number,
    drag: number,
    gravity: number,
    windFactor = 1.15,
    twinkle = true,
  ) {
    const p = this.sparks[this.sparkCursor];
    this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;
    p.alive = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.r = r;
    p.g = g;
    p.b = b;
    p.age = 0;
    p.life = life;
    p.size = size;
    p.drag = drag;
    p.gravity = gravity;
    p.windFactor = windFactor;
    p.twinkle = twinkle;
    p.phase = Math.random() * Math.PI * 2;
  }

  private launchShell(shot: ScheduledShot) {
    const pal = HANABI_PALETTES[shot.palette % HANABI_PALETTES.length];
    const startX = CHAORAN_FIREWORKS_CENTER.x + shot.ox;
    const startZ = CHAORAN_FIREWORKS_CENTER.z + shot.oz;
    const launchY = 8;
    const flightSec = 1.05 + Math.random() * 0.25 + (shot.targetY - 85) * 0.005;
    const gravity = 16;
    const vy = (shot.targetY - launchY + 0.5 * gravity * flightSec * flightSec) / flightSec;
    const tiltZ = shot.launchTiltZ ?? 0;

    this.shells.push({
      x: startX,
      y: launchY,
      z: startZ - tiltZ * 0.45,
      vx: ((Math.random() - 0.5) * 5) / flightSec,
      vy,
      vz: (tiltZ + (Math.random() - 0.5) * 5) / flightSec,
      age: 0,
      maxAge: flightSec,
      style: shot.style,
      colorA: new THREE.Color(pal[0]),
      colorB: new THREE.Color(pal[1]),
      scale: shot.scale,
      trailAcc: 0,
    });
  }

  private detonate(sh: Shell) {
    const { x: cx, y: cy, z: cz, scale: sc, colorA, colorB } = sh;

    // 触发对应方位的动态暖光映照超然楼与大明湖
    const relZ = cz - CHAORAN_FIREWORKS_CENTER.z;
    const lightIdx = relZ < -32 ? 0 : relZ > 32 ? 2 : 1;
    this.flashLights[lightIdx].position.set(
      Math.max(CHAORAN_FIREWORKS_CENTER.x - 45, cx),
      Math.min(115, cy),
      CHAORAN_FIREWORKS_CENTER.z + THREE.MathUtils.clamp(relZ * 0.65, -80, 80),
    );
    this.flashLights[lightIdx].color.copy(colorA);
    this.flashIntensities[lightIdx] = Math.min(5.2, this.flashIntensities[lightIdx] + 2.8 * sc);

    // 远景闷响（距离越远延迟微长）
    const dist = Math.hypot(cx - CHAORAN_FIREWORKS_VIEW.x, cy - 12, cz - CHAORAN_FIREWORKS_VIEW.z);
    this.playSoftDistantBoom(sc, Math.min(0.28, dist / 950));

    const tmpA = this._tmpColorA;
    const tmpB = this._tmpColorB;

    // 克制的爆心点火微光（避免 18 颗纯白大球叠在一起炸出电灯泡眩光）
    tmpA.copy(colorA).lerp(tmpB.setRGB(1, 0.95, 0.85), 0.18);
    for (let k = 0; k < 8; k++) {
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(2 * Math.random() - 1);
      const dx = Math.sin(b) * Math.cos(a);
      const dy = Math.cos(b);
      const dz = Math.sin(b) * Math.sin(a);
      const sp = (4 + Math.random() * 11) * sc;
      const spread = 0.8 + Math.random() * 1.4;
      this.spawnSpark(
        cx + dx * spread,
        cy + dy * spread,
        cz + dz * spread,
        dx * sp,
        dy * sp,
        dz * sp,
        tmpA.r * 0.65,
        tmpA.g * 0.65,
        tmpA.b * 0.65,
        0.18 + Math.random() * 0.14,
        0.88 * sc,
        0.9,
        3.0,
        0.4,
        false,
      );
    }

    if (sh.style === 'kamuro') {
      // 锦冠垂柳（Kamuro）：宏大穹顶爆开 -> 空气阻力迅速刹停水平速度 -> 化作漫天垂落金丝瀑布！
      const n = Math.round(115 * sc);
      for (let i = 0; i < n; i++) {
        const y = 1 - (i / (n - 1)) * 2;
        const radius = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = i * 2.3999632 + (Math.random() - 0.5) * 0.16;
        const spd = (38 + Math.random() * 11) * sc;
        const vx = Math.cos(theta) * radius * spd;
        const vy = y * spd * 0.9 + 8.0;
        const vz = Math.sin(theta) * radius * spd;
        const pre = 0.03 + Math.random() * 0.025;
        tmpA.copy(colorA);
        tmpB.copy(colorB).offsetHSL(0, 0.06, -0.05);
        this.spawnStar(
          cx + vx * pre,
          cy + vy * pre,
          cz + vz * pre,
          vx,
          vy,
          vz,
          tmpA.r,
          tmpA.g,
          tmpA.b,
          tmpB.r,
          tmpB.g,
          tmpB.b,
          5.6 + Math.random() * 2.1,
          1.05 * sc,
          0.934, // 强空气阻力，撑开宏大锦冠后直接化作垂直垂落金雨
          14.8,
          1.25,
          0.068, // 21段 * 0.068s ≈ 1.43s 超长丝滑金瀑拖尾！
          0.11, // 密集洒下金色星雨
          true,
          Math.random() < 0.34 ? 0.58 + Math.random() * 0.2 : 0,
        );
      }
      // 同步洒下漫天落雨微星，让“像下雨一样落下来”的雨幕感立竿见影
      const rainCount = Math.round(58 * sc);
      for (let i = 0; i < rainCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const b = Math.acos(2 * Math.random() - 1);
        const sp = (16 + Math.random() * 34) * sc;
        const vx = Math.sin(b) * Math.cos(a) * sp;
        const vy = Math.cos(b) * sp * 0.7 + 6;
        const vz = Math.sin(b) * Math.sin(a) * sp;
        const pre = 0.05 + Math.random() * 0.06;
        this.spawnSpark(
          cx + vx * pre,
          cy + vy * pre,
          cz + vz * pre,
          vx,
          vy,
          vz,
          colorA.r,
          colorA.g,
          colorA.b,
          4.8 + Math.random() * 2.2,
          0.72 * sc,
          0.935,
          12.5,
          1.45,
          true,
        );
      }
    } else if (sh.style === 'willow') {
      // 长丝金柳（Willow）：超长 6.2~8.4s 滞空，纤细柔和地一路垂落到超然楼檐角与湖面
      const n = Math.round(105 * sc);
      for (let i = 0; i < n; i++) {
        const y = 1 - (i / (n - 1)) * 2;
        const radius = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = i * 2.3999632 + (Math.random() - 0.5) * 0.18;
        const spd = (32 + Math.random() * 9) * sc;
        const vx = Math.cos(theta) * radius * spd;
        const vy = y * spd * 0.85 + 9.0;
        const vz = Math.sin(theta) * radius * spd;
        const pre = 0.03 + Math.random() * 0.025;
        tmpA.copy(colorA);
        tmpB.copy(colorB);
        this.spawnStar(
          cx + vx * pre,
          cy + vy * pre,
          cz + vz * pre,
          vx,
          vy,
          vz,
          tmpA.r,
          tmpA.g,
          tmpA.b,
          tmpB.r,
          tmpB.g,
          tmpB.b,
          6.2 + Math.random() * 2.2,
          0.96 * sc,
          0.942,
          13.6,
          1.45, // 东风轻吹，金柳斜斜垂落
          0.075, // 1.55s 极长垂柳金丝！
          0.125,
          true,
          0,
        );
      }
    } else if (sh.style === 'brocade_rain') {
      // 金冠星雨（Brocade Crown + Time Rain）：爆开成宏大锦冠，中后段大面积二次裂星，银金星雨满天！
      const n = Math.round(110 * sc);
      for (let i = 0; i < n; i++) {
        const y = 1 - (i / (n - 1)) * 2;
        const radius = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = i * 2.3999632 + (Math.random() - 0.5) * 0.15;
        const spd = (35 + Math.random() * 10) * sc;
        const vx = Math.cos(theta) * radius * spd;
        const vy = y * spd * 0.9 + 6.5;
        const vz = Math.sin(theta) * radius * spd;
        const pre = 0.03 + Math.random() * 0.025;
        tmpA.copy(colorA);
        tmpB.copy(colorB);
        this.spawnStar(
          cx + vx * pre,
          cy + vy * pre,
          cz + vz * pre,
          vx,
          vy,
          vz,
          tmpA.r,
          tmpA.g,
          tmpA.b,
          tmpB.r,
          tmpB.g,
          tmpB.b,
          4.8 + Math.random() * 1.6,
          0.98 * sc,
          0.938,
          13.2,
          1.2,
          0.062,
          0.115,
          true,
          Math.random() < 0.68 ? 0.52 + Math.random() * 0.24 : 0, // 高概率二次裂星！
        );
      }
    } else if (sh.style === 'sky_rain') {
      // 更吹落、星如雨（Sky Rain）：高空大面积洒开成片银金星雨，像流星雨般倾泻整片夜空
      const nStars = Math.round(70 * sc);
      for (let i = 0; i < nStars; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const spd = (20 + Math.random() * 34) * sc;
        const vx = Math.sin(phi) * Math.cos(theta) * spd;
        const vy = Math.cos(phi) * spd * 0.65 + 8;
        const vz = Math.sin(phi) * Math.sin(theta) * spd;
        const pre = 0.04 + Math.random() * 0.04;
        tmpA.copy(colorA).lerp(colorB, Math.random() * 0.45);
        tmpB.copy(colorB);
        this.spawnStar(
          cx + vx * pre,
          cy + vy * pre,
          cz + vz * pre,
          vx,
          vy,
          vz,
          tmpA.r,
          tmpA.g,
          tmpA.b,
          tmpB.r,
          tmpB.g,
          tmpB.b,
          5.4 + Math.random() * 2.0,
          0.92 * sc,
          0.932,
          10.8,
          1.65,
          0.062,
          0.095,
          true,
          Math.random() < 0.5 ? 0.48 + Math.random() * 0.28 : 0,
        );
      }
      // 同步洒下海量轻盈漫天星尘，直接形成“星如雨”密集雨幕
      const nRain = Math.round(180 * sc);
      for (let i = 0; i < nRain; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const spd = (12 + Math.random() * 42) * sc;
        const vx = Math.sin(phi) * Math.cos(theta) * spd;
        const vy = Math.cos(phi) * spd * 0.58 + 7;
        const vz = Math.sin(phi) * Math.sin(theta) * spd;
        const pre = 0.06 + Math.random() * 0.1;
        tmpA.copy(colorA).lerp(colorB, Math.random());
        this.spawnSpark(
          cx + vx * pre,
          cy + vy * pre,
          cz + vz * pre,
          vx,
          vy,
          vz,
          tmpA.r,
          tmpA.g,
          tmpA.b,
          5.0 + Math.random() * 2.6,
          0.78 * sc,
          0.934,
          10.2,
          1.7,
          true,
        );
      }
    } else if (sh.style === 'double_core') {
      // 重瓣双芯菊：外层饱和国风大球 + 内层炽亮暖金/月白星芯
      for (const layer of [0, 1]) {
        const n = Math.round((layer === 0 ? 94 : 46) * sc);
        const spdBase = (layer === 0 ? 40 : 21) * sc;
        const col = layer === 0 ? colorA : colorB;
        for (let i = 0; i < n; i++) {
          const y = 1 - (i / (n - 1)) * 2;
          const radius = Math.sqrt(Math.max(0, 1 - y * y));
          const theta = i * 2.3999632 + (Math.random() - 0.5) * 0.12;
          const spd = spdBase * (0.93 + Math.random() * 0.14);
          const vx = Math.cos(theta) * radius * spd;
          const vy = y * spd + 4;
          const vz = Math.sin(theta) * radius * spd;
          const pre = 0.03 + Math.random() * 0.02;
          this.spawnStar(
            cx + vx * pre,
            cy + vy * pre,
            cz + vz * pre,
            vx,
            vy,
            vz,
            col.r,
            col.g,
            col.b,
            col.r * 0.68,
            col.g * 0.54,
            col.b * 0.42,
            (layer === 0 ? 3.8 : 2.8) + Math.random() * 0.6,
            (layer === 0 ? 0.96 : 0.78) * sc,
            0.946,
            10.5,
            0.95,
            0.052,
            0.19,
            layer === 1,
            layer === 0 && Math.random() < 0.28 ? 0.68 : 0,
          );
        }
      }
    } else {
      // 经典饱满国风菊花弹
      const n = Math.round(100 * sc);
      for (let i = 0; i < n; i++) {
        const y = 1 - (i / (n - 1)) * 2;
        const radius = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = i * 2.3999632 + (Math.random() - 0.5) * 0.14;
        const spd = (36 + Math.random() * 7) * sc;
        const vx = Math.cos(theta) * radius * spd;
        const vy = y * spd + 4;
        const vz = Math.sin(theta) * radius * spd;
        const pre = 0.03 + Math.random() * 0.02;
        const col = i % 4 === 0 ? colorB : colorA;
        this.spawnStar(
          cx + vx * pre,
          cy + vy * pre,
          cz + vz * pre,
          vx,
          vy,
          vz,
          col.r,
          col.g,
          col.b,
          col.r * 0.68,
          col.g * 0.52,
          col.b * 0.38,
          3.8 + Math.random() * 0.7,
          0.94 * sc,
          0.948,
          10.8,
          1.0,
          0.052,
          0.19,
          false,
          0,
        );
      }
    }
  }

  /** 二次裂星（Time Rain / Crackle）：主星下落中炸出数颗闪烁银金星雨 */
  private triggerCrackle(s: Star) {
    const count = 4 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(2 * Math.random() - 1);
      const sp = 5 + Math.random() * 9;
      const isSilver = Math.random() < 0.45;
      this.spawnSpark(
        s.x,
        s.y,
        s.z,
        s.vx * 0.35 + Math.sin(b) * Math.cos(a) * sp,
        s.vy * 0.35 + Math.cos(b) * sp * 0.7,
        s.vz * 0.35 + Math.sin(b) * Math.sin(a) * sp,
        isSilver ? 0.84 : 0.98,
        isSilver ? 0.9 : 0.78,
        isSilver ? 1.0 : 0.46,
        1.4 + Math.random() * 1.1,
        0.78,
        0.935,
        6.5,
        1.5,
        true,
      );
    }
    this.playSoftCrackle();
  }

  private getAudioCtx(): { ctx: AudioContext; dest: AudioNode } | null {
    if (this.sound && this.sound.enabled === false) return null;
    if (this.sound?.ctx && this.sound?.master) {
      this.sound.unlock?.();
      return { ctx: this.sound.ctx, dest: this.sound.master };
    }
    if (!this.audioCtx) {
      const ctx = this.platform.createAudioContext();
      if (!ctx) return null;
      this.audioCtx = ctx;
    }
    if (this.audioCtx.state === 'suspended') this.audioCtx.resume().catch(() => {});
    return { ctx: this.audioCtx, dest: this.audioCtx.destination };
  }

  private ensureBrownNoise(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) return this.noiseBuffer;
    const len = ctx.sampleRate * 1.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.05 * (Math.random() * 2 - 1)) / 1.05;
      data[i] = last * 3.2;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  /** 远景烟花低沉闷响（按距离加声速微延迟，浑厚不刺耳） */
  private playSoftDistantBoom(scale = 1, delaySec = 0.08) {
    const audio = this.getAudioCtx();
    if (!audio) return;
    const { ctx, dest } = audio;
    const now = ctx.currentTime + delaySec;

    const src = ctx.createBufferSource();
    src.buffer = this.ensureBrownNoise(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(195, now);
    lp.frequency.exponentialRampToValueAtTime(58, now + 0.9);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.min(0.15, 0.095 * scale), now + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.0);
    src.connect(lp);
    lp.connect(gain);
    gain.connect(dest);
    src.start(now);
    src.stop(now + 1.05);
  }

  /** 细密轻柔的星雨噼啪声（严格节流，营造“星如雨”质感而不喧宾夺主） */
  private playSoftCrackle() {
    if (this.totalTime - this.lastCrackleAudioAt < 0.14) return;
    this.lastCrackleAudioAt = this.totalTime;
    const audio = this.getAudioCtx();
    if (!audio) return;
    const { ctx, dest } = audio;
    const now = ctx.currentTime + 0.05;

    const src = ctx.createBufferSource();
    src.buffer = this.ensureBrownNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400 + Math.random() * 1200, now);
    bp.Q.setValueAtTime(2.2, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.022, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(dest);
    src.start(now, Math.random() * 0.8, 0.08);
  }

  private drainSchedule() {
    while (this.scheduleIdx < this.schedule.length && this.cycleTime >= this.schedule[this.scheduleIdx].at) {
      this.launchShell(this.schedule[this.scheduleIdx]);
      this.scheduleIdx++;
    }
  }

  update(dt: number) {
    if (!this.active && this.customActivitySec <= 0) return;
    const safeDt = Math.min(dt, 0.05);
    this.totalTime += safeDt;

    if (this.active) {
      this.cycleTime += safeDt;
      // 1. 盛大循环编排（44.5s 一幕完整起承转合，无缝循环）
      if (this.cycleTime >= CYCLE_DURATION) {
        this.cycleTime -= CYCLE_DURATION;
        this.scheduleIdx = 0;
      }
      this.drainSchedule();
    } else {
      this.customActivitySec = Math.max(0, this.customActivitySec - safeDt);
      if (this.customActivitySec <= 0 && this.shells.length === 0) {
        this.group.visible = false;
        return;
      }
    }

    // 温柔的“东风”侧向风场（随时间缓慢起伏，让星雨斜斜飘落）
    const windZ = 2.6 + Math.sin(this.totalTime * 0.45) * 1.1;
    const windX = -0.9 + Math.cos(this.totalTime * 0.32) * 0.5;
    const dragPow = safeDt * 60;

    // 2. 更新升空礼花弹（纤细炽热的上升金尾）
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i];
      sh.age += safeDt;
      sh.vy -= 16 * safeDt;
      sh.x += sh.vx * safeDt;
      sh.y += sh.vy * safeDt;
      sh.z += sh.vz * safeDt;
      sh.trailAcc += safeDt;

      if (sh.trailAcc >= 0.018) {
        sh.trailAcc = 0;
        this.spawnSpark(
          sh.x,
          sh.y,
          sh.z,
          (Math.random() - 0.5) * 1.8,
          -3.2,
          (Math.random() - 0.5) * 1.8,
          1.0,
          0.74,
          0.34,
          0.48,
          0.68,
          0.92,
          4.2,
          0.5,
          false,
        );
      }

      if (sh.age >= sh.maxAge || (!sh.allowLowVy && sh.vy <= 1.5)) {
        this.detonate(sh);
        this.shells.splice(i, 1);
      }
    }

    // 3. 更新主星体 + 写入连续丝绒拖尾（LineSegments）+ 写入星头点（Points 前 MAX_STARS 位）
    let maxActiveLineVert = 0;
    let maxActivePt = 0;
    for (let i = 0; i < MAX_STARS; i++) {
      const s = this.stars[i];
      const baseVert = i * SEGMENTS_PER_STAR * 2;
      const ptIdx = i;
      const ptIdx3 = ptIdx * 3;

      if (!s.alive) {
        this.ptsSizes[ptIdx] = 0;
        if (this.lineColors[baseVert * 3] !== 0 || this.lineColors[baseVert * 3 + 1] !== 0) {
          const end = (baseVert + SEGMENTS_PER_STAR * 2) * 3;
          this.lineColors.fill(0, baseVert * 3, end);
        }
        continue;
      }

      s.age += safeDt;
      if (s.age >= s.life || s.y <= 1.5) {
        s.alive = false;
        this.ptsSizes[ptIdx] = 0;
        const end = (baseVert + SEGMENTS_PER_STAR * 2) * 3;
        this.lineColors.fill(0, baseVert * 3, end);
        continue;
      }

      const d = Math.pow(s.drag, dragPow);
      s.vx = s.vx * d + windX * s.windFactor * safeDt;
      s.vy = s.vy * d - s.gravity * safeDt;
      s.vz = s.vz * d + windZ * s.windFactor * safeDt;
      s.x += s.vx * safeDt;
      s.y += s.vy * safeDt;
      s.z += s.vz * safeDt;

      const prog = Math.min(1, s.age / s.life);
      const lutIdx = Math.min(PROG_LUT_SIZE, Math.max(0, (prog * PROG_LUT_SIZE) | 0));

      // 历史轨迹采样：每次移动头部位置，按采样间隔推入新节点
      s.sampleAcc += safeDt;
      if (s.sampleAcc >= s.sampleInterval) {
        s.sampleAcc = 0;
        const limit = Math.min(s.histCount, TRAIL_SAMPLES - 1);
        for (let k = limit; k >= 1; k--) {
          s.histX[k] = s.histX[k - 1];
          s.histY[k] = s.histY[k - 1];
          s.histZ[k] = s.histZ[k - 1];
        }
        if (s.histCount < TRAIL_SAMPLES) s.histCount++;
      }
      s.histX[0] = s.x;
      s.histY[0] = s.y;
      s.histZ[0] = s.z;

      // 黑体降温变色（查表零 Math.pow 开销）
      const cool = PROG_COOL_LUT[lutIdx];
      const cr = s.r0 + (s.r1 - s.r0) * cool;
      const cg = s.g0 + (s.g1 - s.g0) * cool;
      const cb = s.b0 + (s.b1 - s.b0) * cool;

      // 沿途洒下轻盈的星雨微尘
      if (prog > 0.08 && prog < 0.82) {
        s.shedAcc += safeDt;
        if (s.shedAcc >= s.shedInterval) {
          s.shedAcc = 0;
          this.spawnSpark(
            s.x,
            s.y,
            s.z,
            s.vx * 0.12 + (Math.random() - 0.5) * 2.2,
            s.vy * 0.12 - 0.8,
            s.vz * 0.12 + (Math.random() - 0.5) * 2.2,
            cr,
            cg,
            cb,
            1.1 + Math.random() * 0.9,
            0.58,
            0.94,
            5.2,
            1.4,
            true,
          );
        }
      }

      // 二次裂星（Time Rain / Crackle）
      if (s.crackleAt > 0 && !s.crackled && prog >= s.crackleAt) {
        s.crackled = true;
        this.triggerCrackle(s);
      }

      let headAlpha = PROG_HEAD_ALPHA_LUT[lutIdx];
      if (s.twinkle && prog > 0.38) {
        headAlpha *= 0.35 + 0.65 * Math.abs(Math.sin(s.age * 20 + s.phase));
      }
      // 炸开初段（0~0.28s）百余星火高度聚合在爆心，渐入衰减可彻底消除“电灯泡式白爆”
      const starBirth = 0.24 + 0.76 * Math.min(1, s.age / 0.28);
      const headGain = headAlpha * starBirth * 0.95;

      // 写入星头 Points
      this.ptsPositions[ptIdx3] = s.x;
      this.ptsPositions[ptIdx3 + 1] = s.y;
      this.ptsPositions[ptIdx3 + 2] = s.z;
      this.ptsColors[ptIdx3] = cr * headGain;
      this.ptsColors[ptIdx3 + 1] = cg * headGain;
      this.ptsColors[ptIdx3 + 2] = cb * headGain;
      this.ptsSizes[ptIdx] = s.size * (0.48 + 0.52 * headAlpha);
      maxActivePt = ptIdx + 1;

      // 写入连续丝绒拖尾 LineSegments（查表零 Math.pow，初段柔缓渐显避免球心汇成白团）
      const activeSegs = Math.max(0, s.histCount - 1);
      if (activeSegs > 0) {
        maxActiveLineVert = baseVert + activeSegs * 2;
      }
      const trailBirth = Math.min(1, s.age / 0.32);
      const trailIntensity = PROG_TRAIL_INT_LUT[lutIdx] * 0.56 * trailBirth;
      for (let seg = 0; seg < SEGMENTS_PER_STAR; seg++) {
        const v0 = (baseVert + seg * 2) * 3;
        const v1 = v0 + 3;
        if (seg < activeSegs) {
          this.linePositions[v0] = s.histX[seg];
          this.linePositions[v0 + 1] = s.histY[seg];
          this.linePositions[v0 + 2] = s.histZ[seg];
          this.linePositions[v1] = s.histX[seg + 1];
          this.linePositions[v1 + 1] = s.histY[seg + 1];
          this.linePositions[v1 + 2] = s.histZ[seg + 1];

          const a0 = TRAIL_SEG_FADE_LUT[seg] * trailIntensity;
          const a1 = TRAIL_SEG_FADE_LUT[seg + 1] * trailIntensity;

          this.lineColors[v0] = cr * a0;
          this.lineColors[v0 + 1] = cg * a0;
          this.lineColors[v0 + 2] = cb * a0;
          this.lineColors[v1] = s.r1 * a1;
          this.lineColors[v1 + 1] = s.g1 * a1;
          this.lineColors[v1 + 2] = s.b1 * a1;
        } else {
          this.lineColors[v0] = 0;
          this.lineColors[v0 + 1] = 0;
          this.lineColors[v0 + 2] = 0;
          this.lineColors[v1] = 0;
          this.lineColors[v1 + 1] = 0;
          this.lineColors[v1 + 2] = 0;
        }
      }
    }

    // 4. 更新漫天星雨微粒（写入 Points 后 MAX_SPARKS 位，缓存常用阻尼并查表消除每帧上万次 Math.pow）
    const drag94 = Math.pow(0.94, dragPow);
    const drag95 = Math.pow(0.95, dragPow);
    for (let i = 0; i < MAX_SPARKS; i++) {
      const p = this.sparks[i];
      const ptIdx = MAX_STARS + i;
      if (!p.alive) {
        this.ptsSizes[ptIdx] = 0;
        continue;
      }

      p.age += safeDt;
      if (p.age >= p.life || p.y <= 1.2) {
        p.alive = false;
        this.ptsSizes[ptIdx] = 0;
        continue;
      }

      const d = p.drag === 0.94 ? drag94 : p.drag === 0.95 ? drag95 : Math.pow(p.drag, dragPow);
      p.vx = p.vx * d + windX * p.windFactor * safeDt;
      p.vy = p.vy * d - p.gravity * safeDt;
      p.vz = p.vz * d + windZ * p.windFactor * safeDt;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.z += p.vz * safeDt;

      const prog = Math.min(1, p.age / p.life);
      const lutIdx = Math.min(PROG_LUT_SIZE, Math.max(0, (prog * PROG_LUT_SIZE) | 0));
      let alpha = PROG_SPARK_ALPHA_LUT[lutIdx];
      if (p.twinkle && prog > 0.22) {
        alpha *= 0.25 + 0.75 * Math.abs(Math.sin(p.age * 22 + p.phase));
      }

      const sparkBirth = 0.22 + 0.78 * Math.min(1, p.age / 0.24);
      const sparkGain = alpha * sparkBirth * 0.68;

      const ptIdx3 = ptIdx * 3;
      this.ptsPositions[ptIdx3] = p.x;
      this.ptsPositions[ptIdx3 + 1] = p.y;
      this.ptsPositions[ptIdx3 + 2] = p.z;
      this.ptsColors[ptIdx3] = p.r * sparkGain;
      this.ptsColors[ptIdx3 + 1] = p.g * sparkGain;
      this.ptsColors[ptIdx3 + 2] = p.b * sparkGain;
      this.ptsSizes[ptIdx] = p.size * (0.45 + 0.55 * alpha);
      maxActivePt = ptIdx + 1;
    }

    this.lineGeo.setDrawRange(0, maxActiveLineVert);
    this.ptsGeo.setDrawRange(0, maxActivePt);
    const uploadAttr = (attr: THREE.BufferAttribute, count: number) => {
      if (count <= 0) return;
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, count);
      attr.needsUpdate = true;
    };
    uploadAttr(this.lineGeo.attributes.position as THREE.BufferAttribute, maxActiveLineVert * 3);
    uploadAttr(this.lineGeo.attributes.color as THREE.BufferAttribute, maxActiveLineVert * 3);
    uploadAttr(this.ptsGeo.attributes.position as THREE.BufferAttribute, maxActivePt * 3);
    uploadAttr(this.ptsGeo.attributes.aColor as THREE.BufferAttribute, maxActivePt * 3);
    uploadAttr(this.ptsGeo.attributes.aSize as THREE.BufferAttribute, maxActivePt);

    // 5. 三点高空暖光衰减
    const lightDecay = Math.pow(0.87, dragPow);
    for (let i = 0; i < this.flashLights.length; i++) {
      if (this.flashIntensities[i] > 0.04) {
        this.flashIntensities[i] *= lightDecay;
        this.flashLights[i].intensity = this.flashIntensities[i];
      } else {
        this.flashIntensities[i] = 0;
        this.flashLights[i].intensity = 0;
      }
    }
  }

  dispose() {
    this.group.parent?.remove(this.group);
    this.flashLights.length = 0;
    if (this.initialized) {
      this.lineGeo.dispose();
      this.lineMat.dispose();
      this.ptsGeo.dispose();
      this.ptsMat.dispose();
      this.initialized = false;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }
}
