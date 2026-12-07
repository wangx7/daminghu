// 四季微生态 + 五档气象粒子 + 雷雨闪电 + 冬日不冻泉湖 3D 飘浮水汽系统：
// - 晴朗：春轻舞白柳絮与零星海棠瓣 | 夏夜流萤 | 秋金黄银杏与红枫落叶 | 冬晴清冽微霜
// - 特定天气：烟雨小雨（斜细雨丝） | 雷雨交加（暴雨倾盆 + 远空闪电柱 + 天空瞬闪 + 延迟滚雷）
//            | 微雪飘零（轻盈分层飘雪） | 鹅毛大雪（大片密集飞雪）
// - 冬日不冻泉湖水汽：64 朵径向柔边 3D 半透明暖泉雾片贴近不冻水面袅袅升腾漂浮！
import * as THREE from 'three';
import { Bits, hash, uploadInstanceRange } from './voxel/vox.js';
import { sampleTerrain } from './map_data.js';

export function detectCurrentSeason(date = new Date()) {
  const month = date.getMonth() + 1;
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  if (month >= 9 && month <= 11) return 'autumn';
  return 'winter';
}

const MAX_BITS = 980;
const MAX_RAIN = 860;
const MAX_STEAM = 64;

const _dummyPos = new THREE.Vector3();
const _dummyQuat = new THREE.Quaternion();
const _dummyEuler = new THREE.Euler();
const _dummyScale = new THREE.Vector3();
const _dummyMat = new THREE.Matrix4();

export class SeasonWeather {
  /**
   * @param {THREE.Scene} scene
   * @param {string} [initialSeason]
   */
  constructor(scene, initialSeason = detectCurrentSeason()) {
    this.scene = scene;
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

    // 4. 冬日不冻泉湖 3D 飘浮水汽层（径向柔边 Shader，严格悬浮于开放水域上空 0.4~3.0m）
    const steamGeo = new THREE.PlaneGeometry(1, 1);
    steamGeo.rotateX(-Math.PI / 2);
    this.steamUniforms = {
      uColor: { value: new THREE.Color(0xeef6ff) },
      uOpacity: { value: 0.0 },
    };
    const steamMat = new THREE.ShaderMaterial({
      uniforms: this.steamUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */`
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float d2 = dot(p, p);
          if (d2 > 1.0) discard;
          float soft = pow(1.0 - d2, 2.2);
          gl_FragColor = vec4(uColor, soft * uOpacity);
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
        ox: (hash(i, 21, 29) - 0.5) * 130,
        oz: (hash(i, 22, 29) - 0.5) * 130,
        baseSize: 10.0 + hash(i, 23, 29) * 16.0,
        ph: hash(i, 24, 29) * Math.PI * 2,
        drift: 0.55 + hash(i, 25, 29) * 0.75,
      });
    }
  }

  setSeason(season) {
    this.season = season;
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

  update(t, playerPos, nightFactor) {
    const dt = this._lastTime > 0 ? Math.min(0.1, Math.max(0, t - this._lastTime)) : 0.016;
    this._lastTime = t;
    const px = playerPos.x, py = playerPos.y || 0, pz = playerPos.z;
    const qScale = this._qualityScale();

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

      for (let i = 0; i < rainCap; i++) {
        const d = this.rainDrops[i];
        const spd = d.spd * (isStorm ? 1.45 : 0.92);
        const y = Math.max(0.6, wrapAxis(d.oy - t * spd, yCenter, 36));
        const x = wrapAxis(d.ox - t * windX, px, 84);
        const z = wrapAxis(d.oz + t * (isStorm ? 1.8 : 0.4), pz, 84);
        _dummyPos.set(x, y, z);
        _dummyScale.set(isStorm ? 1.25 : 0.85, d.len * (isStorm ? 1.45 : 0.95), isStorm ? 1.25 : 0.85);
        _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
        this.rainMesh.setMatrixAt(i, _dummyMat);
      }
      this.rainMesh.count = rainCap;
      this.rainMesh.visible = rainCap > 0;
      uploadInstanceRange(this.rainMesh.instanceMatrix, rainCap * 16);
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

    // ===== 4. 冬日不冻泉湖 3D 飘浮水汽层（仅在水域低空袅袅飘散） =====
    if (this.steamIntensity > 0.02 && py < 95) {
      const altFade = py > 55 ? Math.max(0, 1 - (py - 55) / 40) : 1.0;
      const steamCap = Math.min(MAX_STEAM, Math.round(MAX_STEAM * qScale));
      const snowBoost = w === 'heavy_snow' ? 1.35 : (w === 'light_snow' ? 1.15 : 1.0);
      this.steamUniforms.uOpacity.value = Math.min(0.46, 0.24 * this.steamIntensity * snowBoost * altFade);
      // 夜间暖泉水汽柔和映出月蓝微光，白日呈清润素白
      const cR = 0.93 - nightFactor * 0.34;
      const cG = 0.96 - nightFactor * 0.26;
      const cB = 1.0 - nightFactor * 0.14;
      this.steamUniforms.uColor.value.setRGB(cR, cG, cB);

      let written = 0;
      for (let i = 0; i < steamCap; i++) {
        const sw = this.steamWisps[i];
        const x = wrapAxis(sw.ox + t * 1.15 * sw.drift + Math.sin(t * 0.25 + sw.ph) * 4.5, px, 136);
        const z = wrapAxis(sw.oz + t * 0.42 * sw.drift + Math.cos(t * 0.22 + sw.ph) * 3.8, pz, 136);
        // 严格只在不冻水面生成水汽，绝不飘进陆地建筑内部！
        if (!sampleTerrain(x, z).isWater) continue;
        const cycle = (t * 0.14 * sw.drift + sw.ph / (Math.PI * 2)) % 1;
        const y = 0.35 + cycle * 2.55;
        const pulseScale = sw.baseSize * (0.72 + cycle * 0.58) * (w === 'heavy_snow' ? 1.18 : 1.0);
        const fadeScale = Math.sin(cycle * Math.PI);
        if (fadeScale < 0.08) continue;
        _dummyPos.set(x, y, z);
        _dummyEuler.set(0, sw.ph + t * 0.08, 0);
        _dummyQuat.setFromEuler(_dummyEuler);
        _dummyScale.set(pulseScale, 1, pulseScale * 0.78);
        _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
        this.steamMesh.setMatrixAt(written++, _dummyMat);
      }
      this.steamMesh.count = written;
      this.steamMesh.visible = written > 0;
      if (written > 0) {
        uploadInstanceRange(this.steamMesh.instanceMatrix, written * 16);
      }
    } else if (this.steamMesh.visible) {
      this.steamMesh.count = 0;
      this.steamMesh.visible = false;
    }
  }

  dispose() {
    this.scene.remove(this.bits.mesh);
    this.bits.mesh.geometry.dispose();
    this.bits.mesh.material.dispose();

    this.scene.remove(this.rainMesh);
    this.rainMesh.geometry.dispose();
    this.rainMesh.material.dispose();

    this.scene.remove(this.boltGroup);
    this._boltSegGeo.dispose();
    this.boltMat.dispose();

    this.scene.remove(this.steamMesh);
    this.steamMesh.geometry.dispose();
    this.steamMesh.material.dispose();

    this.particles.length = 0;
    this.rainDrops.length = 0;
    this.steamWisps.length = 0;
    this._pendingThunder.length = 0;
  }
}
