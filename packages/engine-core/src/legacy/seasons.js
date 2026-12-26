// 四季微生态 + 五档气象粒子 + 雷雨闪电 + 冬日不冻泉湖 3D 飘浮水汽系统：
// - 晴朗：春轻舞白柳絮与零星海棠瓣 | 夏夜流萤 | 秋金黄银杏与红枫落叶 | 冬晴清冽微霜
// - 特定天气：烟雨小雨（斜细雨丝） | 雷雨交加（暴雨倾盆 + 远空闪电柱 + 天空瞬闪 + 延迟滚雷）
//            | 微雪飘零（轻盈分层飘雪） | 鹅毛大雪（大片密集飞雪）
// - 冬日不冻泉湖热气：260 缕程序化卷曲 3D 立体升腾暖泉水汽柱（面向相机自动立面，岸边平视与高空俯瞰均袅袅升腾！）
import * as THREE from 'three';
import { Bits, hash, uploadInstanceRange } from './voxel/vox.js';
import { sampleTerrainInto } from './map_data.js';
const _tmpSteamTerrain = { isWater: false, height: 0, type: 0, edgeDist: 0 };

export function detectCurrentSeason(date = new Date()) {
  const month = date.getMonth() + 1;
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  if (month >= 9 && month <= 11) return 'autumn';
  return 'winter';
}

const MAX_BITS = 980;
const MAX_RAIN = 860;
const MAX_STEAM = 260;

const _dummyPos = new THREE.Vector3();
const _dummyQuat = new THREE.Quaternion();
const _dummyEuler = new THREE.Euler();
const _dummyScale = new THREE.Vector3();
const _dummyMat = new THREE.Matrix4();

export class SeasonWeather {
  /**
   * @param {THREE.Scene} scene
   * @param {string} [initialSeason]
   * @param {{ getShelterTopY?: (x: number, z: number) => number } | null} [collider]
   */
  constructor(scene, initialSeason = detectCurrentSeason(), collider = null) {
    this.scene = scene;
    this.collider = collider;
    this.count = MAX_BITS;
    this.bits = new Bits(this.count);
    scene.add(this.bits.mesh);

    this.season = initialSeason || detectCurrentSeason();
    this.weather = 'clear';
    this.quality = 'high';
    this.steamIntensity = 0.0;

    // 雷雨闪电与延迟滚雷回调（由 DamingLakeGame 绑定到 sky & sound）
    this.onLightningFlash = null;
    this.onThunderBoom = null;
    this._lightningCooldown = 3.5;
    this._boltLife = 0;
    this._pendingThunder = [];
    this._lastTime = 0;

    // 1. 通用粒子种子池（世界坐标取模环绕，飞机高速掠过时自然向后划过）
    this.particles = [];
    for (let i = 0; i < this.count; i++) {
      this.particles.push({
        ox: (hash(i, 1, 7) - 0.5) * 96,
        oy: hash(i, 2, 7) * 36,
        oz: (hash(i, 3, 7) - 0.5) * 96,
        spd: 0.72 + hash(i, 4, 7) * 1.35,
        ph: hash(i, 5, 7) * Math.PI * 2,
        cIdx: Math.floor(hash(i, 6, 7) * 3),
        sz: 0.75 + hash(i, 8, 7) * 0.75,
      });
    }

    // 2. 专用细长斜雨丝 InstancedMesh（晴雪天 visible=false 零 DrawCall）
    const rainGeo = new THREE.BoxGeometry(0.045, 1.55, 0.045);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xd4ebff,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, MAX_RAIN);
    this.rainMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rainMesh.count = 0;
    this.rainMesh.visible = false;
    this.rainMesh.frustumCulled = false;
    this.rainMesh.renderOrder = 4;
    scene.add(this.rainMesh);

    this.rainDrops = [];
    for (let i = 0; i < MAX_RAIN; i++) {
      this.rainDrops.push({
        ox: (hash(i, 11, 13) - 0.5) * 86,
        oy: hash(i, 12, 13) * 36,
        oz: (hash(i, 13, 13) - 0.5) * 86,
        spd: 18.0 + hash(i, 14, 13) * 10.0,
        len: 0.75 + hash(i, 15, 13) * 0.7,
      });
    }

    // 3. 远空折线体素闪电柱（仅雷雨闪电瞬间显现）
    this.boltGroup = new THREE.Group();
    this.boltGroup.visible = false;
    this.boltMat = new THREE.MeshBasicMaterial({
      color: 0xe6f3ff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const segGeo = new THREE.BoxGeometry(1.1, 12, 1.1);
    for (let s = 0; s < 9; s++) {
      const m = new THREE.Mesh(segGeo, this.boltMat);
      m.position.set(Math.sin(s * 1.7) * 3.8, 108 - s * 11.5, Math.cos(s * 1.3) * 2.5);
      m.rotation.z = (s % 2 === 0 ? 1 : -1) * 0.24;
      this.boltGroup.add(m);
    }
    this._boltSegGeo = segGeo;
    scene.add(this.boltGroup);

    // 4. 冬日不冻泉湖 3D 升腾“热气”水汽柱（立面半公告牌 + 卷曲上涌噪声 Shader，贴水柔入、袅袅升腾至 4~7m）
    const steamGeo = new THREE.PlaneGeometry(1, 1);
    steamGeo.translate(0, 0.5, 0); // 底部对齐 y=0 水面，向上自然升腾
    this.steamMetaArray = new Float32Array(MAX_STEAM * 3); // [alphaWeight, seed, riseSpeed]
    this.steamMetaAttr = new THREE.InstancedBufferAttribute(this.steamMetaArray, 3);
    this.steamMetaAttr.setUsage(THREE.DynamicDrawUsage);
    steamGeo.setAttribute('aSteamMeta', this.steamMetaAttr);

    this.steamUniforms = {
      uTime: { value: 0.0 },
      uColor: { value: new THREE.Color(0xf2f8ff) },
      uOpacity: { value: 0.0 },
    };
    const steamMat = new THREE.ShaderMaterial({
      uniforms: this.steamUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */`
        attribute vec3 aSteamMeta;
        varying vec2 vUv;
        varying vec3 vMeta;
        varying float vCamDist;
        void main() {
          vUv = uv;
          vMeta = aSteamMeta;
          vec3 center = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float width = length(instanceMatrix[0].xyz);
          float height = length(instanceMatrix[1].xyz);

          // 圆柱公告牌向右轴 + 兼顾平视立面与高空俯瞰的柔和倾角上轴，彻底杜绝平视成薄片消失！
          vec3 rawRight = vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]);
          float rLen = length(rawRight);
          vec3 camRight = rLen > 0.001 ? (rawRight / rLen) : vec3(1.0, 0.0, 0.0);
          vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 upAxis = normalize(mix(vec3(0.0, 1.0, 0.0), camUp, 0.34));

          vec3 worldPos = center + camRight * (position.x * width) + upAxis * (position.y * height);
          vCamDist = length(cameraPosition - worldPos);
          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vMeta;
        varying float vCamDist;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        void main() {
          float seed = vMeta.y;
          float riseSpd = vMeta.z;
          // 柔和横向卷曲摆动，模拟暖泉热气在寒风中袅袅升腾
          float curl = sin(vUv.y * 4.4 - uTime * 1.15 * riseSpd + seed) * 0.14 * vUv.y;
          float x = (vUv.x - 0.5 + curl) * 2.0;
          // 底部宽润贴水、上部微散化雾的优雅水汽羽轮廓
          float halfWidth = mix(0.86, 1.05, vUv.y);
          float nx = x / halfWidth;
          float horizMask = pow(max(0.0, 1.0 - nx * nx), 1.85);
          float vertMask = smoothstep(0.0, 0.24, vUv.y) * smoothstep(1.0, 0.22, vUv.y);

          // 双层向上滚动程序化云雾纹理（零外部贴图）
          vec2 nUv1 = vec2(vUv.x * 2.1 + seed * 0.37, vUv.y * 1.9 - uTime * 0.45 * riseSpd);
          vec2 nUv2 = vec2(vUv.x * 4.2 - seed * 0.51 + uTime * 0.09, vUv.y * 3.5 - uTime * 0.72 * riseSpd);
          float wisp = vnoise(nUv1) * 0.65 + vnoise(nUv2) * 0.35;
          float density = smoothstep(0.16, 0.72, wisp) * horizMask * vertMask;

          // 近身柔隐防穿脸 + 远景柔融防断层
          float distFade = smoothstep(3.5, 11.0, vCamDist) * (1.0 - smoothstep(130.0, 200.0, vCamDist));
          float alpha = density * vMeta.x * uOpacity * distFade;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });
    this.steamMesh = new THREE.InstancedMesh(steamGeo, steamMat, MAX_STEAM);
    this.steamMesh.count = 0;
    this.steamMesh.visible = false;
    this.steamMesh.frustumCulled = false;
    this.steamMesh.renderOrder = 3;
    scene.add(this.steamMesh);

    this.steamWisps = [];
    for (let i = 0; i < MAX_STEAM; i++) {
      this.steamWisps.push({
        ox: (hash(i, 21, 29) - 0.5) * 172,
        oz: (hash(i, 22, 29) - 0.5) * 172,
        baseWidth: 6.8 + hash(i, 23, 29) * 8.4,
        baseHeight: 4.2 + hash(i, 26, 29) * 4.4,
        ph: hash(i, 24, 29) * Math.PI * 2,
        drift: 0.55 + hash(i, 25, 29) * 0.75,
        seed: hash(i, 27, 29) * 40.0,
      });
    }
  }

  setSeason(season) {
    this.season = season;
  }

  setCollider(collider) {
    this.collider = collider || null;
  }

  setWeather(weather) {
    this.weather = weather || 'clear';
    if (this.weather !== 'thunderstorm') {
      this._boltLife = 0;
      this.boltGroup.visible = false;
      this._pendingThunder.length = 0;
    } else {
      // 刚切入雷雨时 1.6s 内先打一记惊雷，立刻拉满沉浸感
      this._lightningCooldown = 1.4;
    }
  }

  setSteamIntensity(intensity) {
    this.steamIntensity = Math.max(0, Math.min(1, intensity || 0));
  }

  setQuality(level) {
    this.quality = level || 'high';
  }

  _qualityScale() {
    if (this.quality === 'low') return 0.45;
    if (this.quality === 'medium') return 0.72;
    if (this.quality === 'ultra') return 1.0;
    return 0.88;
  }

  update(t, playerPos, nightFactor, sunColor = null) {
    const dt = this._lastTime > 0 ? Math.min(0.1, Math.max(0, t - this._lastTime)) : 0.016;
    this._lastTime = t;
    const px = playerPos.x, py = playerPos.y || 0, pz = playerPos.z;
    const qScale = this._qualityScale();
    const collider = this.collider && typeof this.collider.getShelterTopY === 'function' ? this.collider : null;

    const wrapAxis = (worldCoord, center, span) => {
      const half = span * 0.5;
      return center + ((((worldCoord - center + half) % span) + span) % span) - half;
    };

    // ===== 1. 四季粒子 / 飘雪 / 鹅毛大雪 =====
    this.bits.begin();
    const s = this.season;
    const w = this.weather;

    if (w === 'light_snow' || w === 'heavy_snow') {
      const isHeavy = w === 'heavy_snow';
      const cap = Math.min(this.count, Math.round((isHeavy ? 960 : 440) * qScale));
      const fallSpd = isHeavy ? 4.4 : 2.3;
      const windX = isHeavy ? 2.4 : 0.65;
      const windZ = isHeavy ? 1.1 : 0.35;
      const yCenter = Math.max(17.5, py);
      for (let i = 0; i < cap; i++) {
        const p = this.particles[i];
        const y = Math.max(0.4, wrapAxis(p.oy - t * fallSpd * p.spd, yCenter, 35));
        const x = wrapAxis(p.ox + Math.sin(t * (isHeavy ? 1.3 : 0.75) + p.ph) * (isHeavy ? 4.2 : 2.8) + t * windX, px, 96);
        const z = wrapAxis(p.oz + Math.cos(t * 0.65 + p.ph) * 2.4 + t * windZ, pz, 96);
        const size = (isHeavy ? 0.34 : 0.22) * p.sz;
        if (collider && y - size * 0.65 < collider.getShelterTopY(x, z)) continue;
        const col = p.cIdx === 0 ? 0xffffff : (p.cIdx === 1 ? 0xedf5ff : 0xdceafb);
        this.bits.add(x, y, z, size, col, 1.15, t * (isHeavy ? 1.8 : 0.9) + p.ph);
      }
    } else if (w === 'clear') {
      // 晴朗天气保留真实济南四季微生态（春白柳絮+零星花瓣 / 夏夜流萤 / 秋金黄银杏落叶）
      let altFade = 1.0;
      if (s === 'summer') {
        if (nightFactor < 0.35 || py >= 26) altFade = 0;
        else if (py > 14) altFade = 1.0 - (py - 14) / 12;
      } else if (s === 'spring' || s === 'autumn') {
        // 深夜（枕水星河）万籁俱寂，停歇白日飘絮落叶让夜空更澄澈静谧
        if (py >= 38 || nightFactor >= 0.96) altFade = 0;
        else if (py > 24) altFade = 1.0 - (py - 24) / 14;
      } else {
        // 冬晴“雪后初晴”空气清冽通透，不漫天乱飘雪
        altFade = 0;
      }

      if (altFade > 0.01) {
        if (s === 'spring') {
          const cap = Math.round(210 * qScale);
          for (let i = 0; i < cap; i++) {
            const p = this.particles[i];
            const y = ((p.oy - t * 1.1 * p.spd) % 30 + 30) % 30 + 1;
            const x = wrapAxis(p.ox + Math.sin(t * 0.85 + p.ph) * 4.8 + t * 0.55, px, 90);
            const z = wrapAxis(p.oz + Math.cos(t * 0.65 + p.ph) * 4.2, pz, 90);
            if (collider && y - 0.35 < collider.getShelterTopY(x, z)) continue;
            // 济南暮春以轻盈白柳絮为主，仅零星夹带淡粉海棠/嫩黄连翘花瓣
            const col = p.cIdx === 0 ? 0xffffff : (p.cIdx === 1 ? 0xf6f9f2 : 0xffd6e4);
            this.bits.add(x, y, z, 0.21 * altFade, col, 1.0, t * 1.8 + p.ph, 0.09);
          }
        } else if (s === 'summer') {
          const cap = Math.round(140 * qScale);
          for (let i = 0; i < cap; i++) {
            const p = this.particles[i];
            const y = 1.5 + (p.oy % 9) + Math.sin(t * 2.1 + p.ph) * 0.9;
            const x = wrapAxis(p.ox * 0.8 + Math.sin(t * 0.6 + p.ph) * 3, px, 72);
            const z = wrapAxis(p.oz * 0.8 + Math.cos(t * 0.5 + p.ph) * 3, pz, 72);
            if (collider && y - 0.35 < collider.getShelterTopY(x, z)) continue;
            const pulse = 0.7 + 0.6 * Math.sin(t * 4.2 + p.ph);
            this.bits.add(x, y, z, 0.22 * altFade, 0xd8ff66, 1.6 * pulse, t + p.ph);
          }
        } else if (s === 'autumn') {
          const cap = Math.round(220 * qScale);
          for (let i = 0; i < cap; i++) {
            const p = this.particles[i];
            const y = ((p.oy - t * 1.9 * p.spd) % 30 + 30) % 30 + 1;
            const x = wrapAxis(p.ox + Math.sin(t * 1.05 + p.ph) * 5 + t * 0.55, px, 90);
            const z = wrapAxis(p.oz + Math.cos(t * 0.8 + p.ph) * 3, pz, 90);
            if (collider && y - 0.35 < collider.getShelterTopY(x, z)) continue;
            const col = p.cIdx === 0 ? 0xf5b82e : (p.cIdx === 1 ? 0xe0642b : 0xffd452);
            this.bits.add(x, y, z, 0.28 * altFade, col, 1.0, t * 2.4 + p.ph, 0.08);
          }
        }
      }
    }
    this.bits.end();

    // ===== 2. 小雨 / 雷雨交加斜雨丝 =====
    if (w === 'light_rain' || w === 'thunderstorm') {
      const isStorm = w === 'thunderstorm';
      const rainCap = Math.min(MAX_RAIN, Math.round((isStorm ? 840 : 340) * qScale));
      const tiltZ = isStorm ? 0.24 : 0.09;
      const windX = isStorm ? 7.8 : 2.1;
      const yCenter = Math.max(17.5, py);
      _dummyEuler.set(0, 0, tiltZ);
      _dummyQuat.setFromEuler(_dummyEuler);
      this.rainMesh.material.opacity = isStorm ? (0.58 - nightFactor * 0.12) : (0.42 - nightFactor * 0.1);

      const sinTilt = Math.sin(tiltZ);
      let written = 0;
      for (let i = 0; i < rainCap; i++) {
        const d = this.rainDrops[i];
        const spd = d.spd * (isStorm ? 1.45 : 0.92);
        const y = Math.max(0.6, wrapAxis(d.oy - t * spd, yCenter, 36));
        const x = wrapAxis(d.ox - t * windX, px, 84);
        const z = wrapAxis(d.oz + t * (isStorm ? 1.8 : 0.4), pz, 84);
        const scaleY = d.len * (isStorm ? 1.45 : 0.95);
        if (collider) {
          const halfLen = 0.775 * scaleY;
          const tipX = x + sinTilt * halfLen;
          const shelterY = Math.max(
            collider.getShelterTopY(x, z),
            collider.getShelterTopY(tipX, z),
          );
          if (y - halfLen - 0.12 < shelterY) continue;
        }
        _dummyPos.set(x, y, z);
        _dummyScale.set(isStorm ? 1.25 : 0.85, scaleY, isStorm ? 1.25 : 0.85);
        _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
        this.rainMesh.setMatrixAt(written, _dummyMat);
        written++;
      }
      this.rainMesh.count = written;
      this.rainMesh.visible = written > 0;
      if (written > 0) {
        uploadInstanceRange(this.rainMesh.instanceMatrix, written * 16);
      }
    } else if (this.rainMesh.visible) {
      this.rainMesh.count = 0;
      this.rainMesh.visible = false;
    }

    // ===== 3. 雷雨交加闪电与延迟滚雷 =====
    if (w === 'thunderstorm') {
      this._lightningCooldown -= dt;
      if (this._lightningCooldown <= 0) {
        this._lightningCooldown = 4.2 + Math.random() * 6.8;
        this._boltLife = 0.26;
        const angle = Math.random() * Math.PI * 2;
        const dist = 145 + Math.random() * 110;
        this.boltGroup.position.set(px + Math.cos(angle) * dist, 0, pz + Math.sin(angle) * dist);
        this.boltGroup.rotation.y = Math.random() * Math.PI * 2;
        this.boltGroup.visible = true;
        this.boltMat.opacity = 0.96;
        const intensity = 0.75 + Math.random() * 0.45;
        this.onLightningFlash?.(intensity);
        // 真实声光延迟：150~260m 距离延迟 ~0.8~2.1s 后响起低沉滚雷
        this._pendingThunder.push({ delay: 0.75 + (dist - 140) / 110 * 1.25, intensity });
      }
      if (this._boltLife > 0) {
        this._boltLife -= dt;
        const flicker = this._boltLife > 0.14 || (this._boltLife > 0.04 && this._boltLife < 0.09);
        this.boltGroup.visible = flicker;
        this.boltMat.opacity = Math.max(0, Math.min(1, this._boltLife * 4.2));
      } else if (this.boltGroup.visible) {
        this.boltGroup.visible = false;
      }
      for (let i = this._pendingThunder.length - 1; i >= 0; i--) {
        this._pendingThunder[i].delay -= dt;
        if (this._pendingThunder[i].delay <= 0) {
          this.onThunderBoom?.(this._pendingThunder[i].intensity);
          this._pendingThunder.splice(i, 1);
        }
      }
    }

    // ===== 4. 冬日不冻泉湖 3D 升腾“热气”水汽柱（仅在开放水面袅袅上涌） =====
    if (this.steamIntensity > 0.02 && py < 145) {
      const altFade = py > 95 ? Math.max(0, 1 - (py - 95) / 50) : 1.0;
      const steamCap = Math.min(MAX_STEAM, Math.round(MAX_STEAM * qScale));
      const snowBoost = w === 'heavy_snow' ? 1.24 : (w === 'light_snow' ? 1.12 : 1.0);
      this.steamUniforms.uTime.value = t;
      this.steamUniforms.uOpacity.value = Math.min(0.68, 0.54 * this.steamIntensity * snowBoost * altFade);

      // 晨昏暖阳微染淡金，白日清润素白，夜间柔和映出月蓝微光
      let cR = 0.94 - nightFactor * 0.36;
      let cG = 0.97 - nightFactor * 0.28;
      let cB = 1.0 - nightFactor * 0.14;
      if (sunColor && nightFactor < 0.72) {
        const sunMix = 0.28 * (1 - nightFactor);
        cR = cR * (1 - sunMix) + Math.min(1, sunColor.r * 1.05) * sunMix;
        cG = cG * (1 - sunMix) + Math.min(1, sunColor.g * 1.04) * sunMix;
        cB = cB * (1 - sunMix) + Math.min(1, sunColor.b * 1.03) * sunMix;
      }
      this.steamUniforms.uColor.value.setRGB(cR, cG, cB);

      let written = 0;
      _dummyQuat.identity();
      for (let i = 0; i < steamCap; i++) {
        const sw = this.steamWisps[i];
        const x = wrapAxis(sw.ox + t * 0.95 * sw.drift + Math.sin(t * 0.24 + sw.ph) * 4.2, px, 172);
        const z = wrapAxis(sw.oz + t * 0.36 * sw.drift + Math.cos(t * 0.21 + sw.ph) * 3.6, pz, 172);
        // 严格只在不冻水面生成热气，绝不飘进陆地建筑内部（零分配采样）！
        if (!sampleTerrainInto(x, z, _tmpSteamTerrain).isWater) continue;
        const cycle = (t * 0.12 * sw.drift + sw.ph / (Math.PI * 2)) % 1;
        const fadeWeight = Math.sin(cycle * Math.PI);
        if (fadeWeight < 0.06) continue;
        // 贴水面微抬 0.05m~0.9m 持续上涌，随生命周期轻盈舒展升高
        const y = 0.05 + cycle * 1.1;
        const wScale = sw.baseWidth * (0.78 + cycle * 0.42) * (w === 'heavy_snow' ? 1.15 : 1.0);
        const hScale = sw.baseHeight * (0.74 + cycle * 0.56) * (w === 'heavy_snow' ? 1.18 : 1.0);
        _dummyPos.set(x, y, z);
        _dummyScale.set(wScale, hScale, 1);
        _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
        this.steamMesh.setMatrixAt(written, _dummyMat);
        const mo = written * 3;
        this.steamMetaArray[mo] = fadeWeight;
        this.steamMetaArray[mo + 1] = sw.seed;
        this.steamMetaArray[mo + 2] = sw.drift;
        written++;
      }
      this.steamMesh.count = written;
      this.steamMesh.visible = written > 0;
      if (written > 0) {
        uploadInstanceRange(this.steamMesh.instanceMatrix, written * 16);
        uploadInstanceRange(this.steamMetaAttr, written * 3);
      }
    } else if (this.steamMesh.visible) {
      this.steamMesh.count = 0;
      this.steamMesh.visible = false;
    }
  }

  dispose() {
    this.scene.remove(this.bits.mesh);
    this.bits.mesh.dispose?.();
    this.bits.mesh.geometry.dispose();
    this.bits.mesh.material.dispose();

    this.scene.remove(this.rainMesh);
    this.rainMesh.dispose?.();
    this.rainMesh.geometry.dispose();
    this.rainMesh.material.dispose();

    this.scene.remove(this.boltGroup);
    this._boltSegGeo.dispose();
    this.boltMat.dispose();

    this.scene.remove(this.steamMesh);
    this.steamMesh.dispose?.();
    this.steamMesh.geometry.dispose();
    this.steamMesh.material.dispose();

    this.particles.length = 0;
    this.rainDrops.length = 0;
    this.steamWisps.length = 0;
    this._pendingThunder.length = 0;
  }
}
