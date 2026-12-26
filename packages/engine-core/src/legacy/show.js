// 「泉城夜宴 · 明湖秀」1:1 真实地理与舞美还原系统
// 真实位置：大明湖北岸 · 济南天然奇石馆前主湖水域（北极阁西侧、汇波楼西南）
// 观演看台：(75, 2, -322) 坐北朝南 | 主演出水面：150m × 60m 中心 (75, 0, -225)
// 组成：北岸观演看台 + 30m 可投影演艺主大船 + 东西 18m 副船 + 5 座荷形升降浮台
//      + 110m 级超高主喷泉与 21 组喷泉矩阵 + 12 道扇形摇摆喷泉 + 84m 雾化水幕 + 激光烟花
import * as THREE from 'three';
import { Vox, Bits } from './voxel/vox.js';
import { buildSnowCap, createSignboard } from './collider.js';

export const MINGHU_SHOW_VIEW = {
  x: 75,
  z: -324,
  yaw: 0, // 站在北岸观演看台最高排正中，面朝正南 (+Z) 无遮挡俯瞰 150m 宽明湖秀全景
};

const SHOW_CENTER = { x: 75, z: -225 };

export class MinghuShow {
  /**
   * @param {import('three').Scene} scene
   * @param {{ enabled: boolean } | null} [sound]
   * @param {import('three').Material | null} [solidMat]
   * @param {import('./collider.js').WorldCollider | null} [collider]
   * @param {import('three').Object3D[] | null} [snowMeshes]
   */
  constructor(scene, sound = null, solidMat = null, collider = null, snowMeshes = null) {
    this.scene = scene;
    this.sound = sound;
    this.solidMat = solidMat || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.05 });
    this.collider = collider;
    this.snowMeshes = snowMeshes;
    this.active = false;
    this.time = 0;
    this.liftProgress = 0;
    this.screenDrawAcc = 0;
    this._lastShowTime = 0;
    this._pausedByVisibility = false;
    this._onVisibilityChange = null;
    this.videoTex = null;

    // 常驻实体层（北岸观演看台 + 停泊在湖面的演艺主船与副船，白天夜晚均可见）
    this.permanentGroup = new THREE.Group();
    scene.add(this.permanentGroup);

    // 演出特效层（开启「明湖秀」时惰性构建：水幕、喷泉、荷形升降浮台、激光、烟花，首屏零开销！）
    this.group = new THREE.Group();
    this.group.position.set(SHOW_CENTER.x, 0, SHOW_CENTER.z);
    this.group.visible = false;
    scene.add(this.group);
    this._fxBuilt = false;
    this.bursts = [];
    this.fwBits = null;

    this._buildViewingStand();
    this._buildStageBoats();

    // 实景原声配音与交响伴奏（提取自泉城夜宴·明湖秀实拍视频，2分37秒完整同步！）
    this.showAudio = null;
    this.showAudioPlaying = false;
    if (typeof window !== 'undefined' && typeof Audio !== 'undefined') {
      const audio = new Audio('./assets/minghushow_audio.mp3');
      audio.loop = true;
      audio.preload = 'none';
      audio.volume = 0.92;
      audio.addEventListener('playing', () => {
        this.showAudioPlaying = true;
      });
      audio.addEventListener('pause', () => {
        this.showAudioPlaying = false;
      });
      this.showAudio = audio;
      if (typeof document !== 'undefined') {
        this._onVisibilityChange = () => {
          if (!this.showAudio) return;
          if (document.hidden) {
            if (!this.showAudio.paused) {
              this._pausedByVisibility = true;
              this.showAudio.pause();
            }
          } else if (this._pausedByVisibility && this.active) {
            this._pausedByVisibility = false;
            this.showAudio.play().catch(() => {});
          }
        };
        document.addEventListener('visibilitychange', this._onVisibilityChange);
      }
    }

    // Web Audio 古风五声音阶合成器（仅在实景原声不可用时作为兜底）
    this.audioCtx = null;
    this.nextNoteTime = 0;
    this.noteIdx = 0;
    // 预分配复用颜色缓存，消除演出每帧 ~32 次 new THREE.Color() 垃圾回收压力
    this._colL = new THREE.Color();
    this._colC = new THREE.Color();
    this._colR = new THREE.Color();
    this._colArch = new THREE.Color();
    this._colFinale = new THREE.Color(0xffd166);
  }

  // 1. 北岸奇石馆前「明湖秀」阶梯观演看台（坐北朝南，可真实走上观演）
  _buildViewingStand() {
    const v = new Vox();
    const STONE = 0xd6d0c4, STONE_D = 0xa8a196, MARBLE = 0xebe6dc, RED = 0x9e2a24, WOOD = 0x6e472b;

    // 3 级阶梯观演台（东西宽 44m，南北纵深 8m）
    v.box(-22, 0, -4, 22, 0, 3, (x, _y, z) => ((x + z) & 1) ? STONE : STONE_D);
    v.box(-20, 1, -4, 20, 1, 0, WOOD);
    v.box(-18, 2, -4, 18, 2, -2, WOOD);

    // 南侧临水汉白玉护栏（中央留出宽口方便上下看台）
    for (let x = -22; x <= 22; x += 2) {
      if (Math.abs(x) <= 4) continue;
      v.set(x, 1, 3, MARBLE);
    }
    // 东西两侧古风灯柱
    for (const sx of [-22, -12, 12, 22]) {
      v.box(sx, 1, 3, sx, 3, 3, RED);
    }

    const standGrp = new THREE.Group();
    const standMesh = v.mesh(this.solidMat, 0.02);
    standMesh.receiveShadow = true;
    standMesh.castShadow = true;
    standGrp.add(standMesh);

    // 荷型岸边景观灯（夜间泛柔和金粉光）
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xffc6d9,
      emissive: new THREE.Color(0xff8fab),
      emissiveIntensity: 0.9,
      roughness: 0.3,
    });
    const lampGeo = new THREE.OctahedronGeometry(0.55, 0);
    for (const sx of [-22, -12, 12, 22]) {
      const lm = new THREE.Mesh(lampGeo, lampMat);
      lm.position.set(sx + 0.5, 4.4, 3.5);
      standGrp.add(lm);
    }

    // 看台西侧入口指示牌匾（避开中央观众席背后相机轴线，首帧观演 100% 无遮挡！）
    const sign = createSignboard({
      title: '明湖秀观演台',
      subtitle: '泉城夜宴 · 北岸主看台',
      width: 9,
      height: 2.6,
      bgColor: '#1b1d36',
      borderColor: '#f0c24b',
      textColor: '#ffea9f',
      seal: '夜宴',
    });
    sign.position.set(-17, 5.4, -4.2);
    sign.rotation.y = Math.PI;
    standGrp.add(sign);

    if (this.snowMeshes) {
      const standSnow = buildSnowCap(v, 0);
      standGrp.add(standSnow);
      this.snowMeshes.push(standSnow);
    }

    standGrp.position.set(SHOW_CENTER.x, 2, -322);
    this.permanentGroup.add(standGrp);
    if (this.collider) {
      this.collider.registerVox(v, SHOW_CENTER.x, 2, -322);
    }
  }

  // 2. 30 米级可投影智能演艺主大船 + 东西两艘 18 米副演艺船（常驻停泊北岸水域）
  _buildStageBoats() {
    const buildHull = (halfLen, halfW, deckH, isMain) => {
      const v = new Vox();
      const HULL = 0x5c341d, HULL_D = 0x3b2012, RED = 0xa82a24, GOLD = 0xf0c24b, ROOF = 0x2d3748, DECK = 0x8f5b32;
      // 船底与船身（东西向横泊，面向正北看台）
      for (let x = -halfLen; x <= halfLen; x++) {
        const taper = Math.max(0, Math.abs(x) - (halfLen - 4));
        const zw = Math.max(1, halfW - taper);
        v.box(x, 0, -zw, x, 1, zw, (Math.abs(x) % 4 === 0) ? HULL_D : HULL);
        v.box(x, 2, -zw, x, 2, zw, DECK);
        // 船舷朱红雕栏
        if (Math.abs(x) % 2 === 0) {
          v.set(x, 3, -zw, RED).set(x, 3, zw, RED);
        }
      }
      // 船艏船艉翘首金饰
      v.box(-halfLen - 1, 2, -1, -halfLen - 1, 3, 1, GOLD);
      v.box(halfLen + 1, 2, -1, halfLen + 1, 3, 1, GOLD);

      // 船上双层仿古楼阁框架（北立面留出平整巨幅投影/LED屏安装面）
      const cabinX = halfLen - 4;
      const cabinZ = Math.max(2, halfW - 1);
      v.box(-cabinX, 3, -cabinZ + 1, cabinX, deckH, cabinZ, RED);
      // 飞檐屋顶与金脊
      v.box(-cabinX - 1, deckH + 1, -cabinZ, cabinX + 1, deckH + 1, cabinZ + 1, ROOF);
      v.box(-cabinX, deckH + 2, -cabinZ + 1, cabinX, deckH + 2, cabinZ, ROOF);
      v.box(-cabinX + 1, deckH + 3, 0, cabinX - 1, deckH + 3, 0, GOLD);
      if (isMain) {
        // 主大船顶层重檐阁楼
        v.box(-8, deckH + 3, -2, 8, deckH + 5, 2, RED);
        v.box(-9, deckH + 6, -3, 9, deckH + 6, 3, ROOF);
        v.box(-7, deckH + 7, 0, 7, deckH + 7, 0, GOLD);
      }
      const hullGroup = new THREE.Group();
      hullGroup.add(v.mesh(this.solidMat, 0.02));
      if (this.snowMeshes) {
        const boatSnow = buildSnowCap(v, deckH + 1);
        hullGroup.add(boatSnow);
        this.snowMeshes.push(boatSnow);
      }
      return hullGroup;
    };

    // 主演艺大船（长 32m，停泊在喷泉阵与水雾的南侧，作为中后景核心水上舞台）
    this.mainBoat = new THREE.Group();
    this.mainBoat.position.set(SHOW_CENTER.x, 0.1, SHOW_CENTER.z - 9);
    this.mainBoat.add(buildHull(15, 4, 9, true));

    // 主船北立面可投影光影幕（26m × 7.6m，自定义边缘羽化投影材质，优先支持 VideoTexture，否则播纯视觉光影画卷）
    this.boatCanvas = document.createElement('canvas');
    this.boatCanvas.width = 512;
    this.boatCanvas.height = 160;
    this.boatCtx = this.boatCanvas.getContext('2d');
    this.boatTex = new THREE.CanvasTexture(this.boatCanvas);
    this.boatTex.colorSpace = THREE.SRGBColorSpace;
    this.boatUniforms = {
      uMap: { value: this.boatTex },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    };
    this.boatScreenMat = new THREE.ShaderMaterial({
      uniforms: this.boatUniforms,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform sampler2D uMap;
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          // 边缘柔和羽化 + 轻微激光扫描质感，让投影光影贴合古船立面
          float edge = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x)
                     * smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
          float scan = 0.92 + 0.08 * sin(vUv.y * 120.0 - uTime * 8.0);
          float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
          float alpha = smoothstep(0.04, 0.28, luma) * edge * uOpacity;
          gl_FragColor = vec4(tex.rgb * scan * 1.25, alpha);
        }
      `,
    });
    const boatScreen = new THREE.Mesh(new THREE.PlaneGeometry(26, 7.6), this.boatScreenMat);
    boatScreen.position.set(0, 6.8, -3.65);
    boatScreen.rotation.y = Math.PI; // 面向正北看台 (-Z)
    this.mainBoat.add(boatScreen);

    // 主船船舷霓虹灯带（演出时亮起流光）
    this.boatTrimMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: new THREE.Color(0xffb703),
      emissiveIntensity: 0.15,
      roughness: 0.3,
    });
    const trim = new THREE.Mesh(new THREE.BoxGeometry(31, 0.4, 0.4), this.boatTrimMat);
    trim.position.set(0, 2.7, -4.2);
    this.mainBoat.add(trim);
    this.permanentGroup.add(this.mainBoat);
    if (this.collider) {
      this.collider.addBoxVolume(SHOW_CENTER.x - 15.8, -1.5, SHOW_CENTER.z - 13.5, SHOW_CENTER.x + 15.8, 12.5, SHOW_CENTER.z - 4.5);
      for (const [dx, dz] of [[-48, -5], [48, -5]]) {
        this.collider.addBoxVolume(SHOW_CENTER.x + dx - 9.8, -1.5, SHOW_CENTER.z + dz - 3.5, SHOW_CENTER.x + dx + 9.8, 9.5, SHOW_CENTER.z + dz + 3.5);
      }
    }

    // 东西两艘 18 米副演艺船（位于主船东西两侧，同样在喷泉阵南侧）
    this.sideBoats = [];
    for (const [dx, dz] of [[-48, -5], [48, -5]]) {
      const sb = new THREE.Group();
      sb.position.set(SHOW_CENTER.x + dx, 0.1, SHOW_CENTER.z + dz);
      sb.add(buildHull(9, 3, 6, false));
      const sTrim = new THREE.Mesh(new THREE.BoxGeometry(19, 0.35, 0.35), this.boatTrimMat);
      sTrim.position.set(0, 2.5, -3.2);
      sb.add(sTrim);
      this.permanentGroup.add(sb);
      this.sideBoats.push(sb);
    }
  }

  // 3. 5 座荷形升降浮台（平时潜藏水下，开启明湖秀后缓缓升出水面绽放发光！）
  _buildLotusPlatforms() {
    this.lotusPlatforms = [];
    const baseGeo = new THREE.CylinderGeometry(3.4, 3.8, 0.7, 8);
    const petalGeo = new THREE.BoxGeometry(1.4, 1.8, 0.45);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f8a3c, roughness: 0.7 });

    const offsets = [[-46, -46], [-24, -50], [0, -52], [24, -50], [46, -46]];
    for (let i = 0; i < offsets.length; i++) {
      const [ox, oz] = offsets[i];
      const grp = new THREE.Group();
      grp.position.set(ox, -2.8, oz);
      grp.add(new THREE.Mesh(baseGeo, leafMat));

      const petalMat = new THREE.MeshStandardMaterial({
        color: 0xff8fab,
        emissive: new THREE.Color(i % 2 === 0 ? 0xff4d88 : 0xffb703),
        emissiveIntensity: 1.4,
        roughness: 0.35,
      });
      const flower = new THREE.Group();
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        const p = new THREE.Mesh(petalGeo, petalMat);
        p.position.set(Math.cos(ang) * 2.1, 1.1, Math.sin(ang) * 2.1);
        p.rotation.y = -ang + Math.PI / 2;
        p.rotation.x = 0.42;
        flower.add(p);
      }
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.95, 0),
        new THREE.MeshBasicMaterial({ color: 0xffe566 }),
      );
      core.position.y = 1.4;
      flower.add(core);
      grp.add(flower);

      this.group.add(grp);
      this.lotusPlatforms.push({ grp, flower, i });
    }
  }

  // 4. 21 组动态喷泉矩阵 + 超高中心主喷泉（自定义 GLSL 羽化流光水柱，彻底告别硬方棍！）
  _buildFountains() {
    this.fountains = [];
    // 上细下粗的圆锥水柱外壳（无封口），配 GLSL 向上高速喷涌水雾纹理 + 顶部羽化消散
    const colGeo = new THREE.CylinderGeometry(0.45, 1.45, 1, 8, 1, true);
    colGeo.translate(0, 0.5, 0);

    const makePlumeMat = (colorHex, isHero) =>
      new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(colorHex) },
          uTime: { value: 0 },
          uIntensity: { value: isHero ? 1.35 : 1.05 },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */`
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewDir;
          void main() {
            vUv = uv;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vNormalView = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPos.xyz);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: /* glsl */`
          uniform vec3 uColor;
          uniform float uTime;
          uniform float uIntensity;
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewDir;

          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }
          float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
              mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
              f.y
            );
          }

          void main() {
            // 边缘柔和羽化（模拟圆柱形水雾厚度，从任何角度看都柔润不生硬）
            float fresnel = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.85);
            // 高速向上喷涌的水花丝缕
            float streak = noise(vec2(vUv.x * 14.0, vUv.y * 9.0 - uTime * 7.5));
            float foam = noise(vec2(vUv.x * 26.0, vUv.y * 16.0 - uTime * 11.0));
            // 底部喷口最亮、顶端柔和散成水雾
            float topFade = 1.0 - smoothstep(0.55, 1.0, vUv.y);
            float botFade = smoothstep(0.0, 0.08, vUv.y);
            float baseGlow = exp(-vUv.y * 2.8) * 0.55;
            float alpha = (0.28 + 0.52 * streak + 0.25 * foam + baseGlow) * fresnel * topFade * botFade;
            vec3 col = mix(uColor, vec3(1.0, 0.98, 0.92), baseGlow * 0.65 + foam * 0.25) * uIntensity;
            if (alpha < 0.015) discard;
            gl_FragColor = vec4(col, clamp(alpha * 0.78, 0.0, 0.92));
          }
        `,
      });

    for (let i = 0; i < 21; i++) {
      const norm = i - 10; // -10 .. +10
      const x = norm * 6.4;
      const z = -32 - Math.cos(norm * 0.16) * 6;
      const isHero = Math.abs(norm) <= 1;
      const mat = makePlumeMat(new THREE.Color().setHSL(i / 21, 0.9, 0.6).getHex(), isHero);
      const mesh = new THREE.Mesh(colGeo, mat);
      mesh.position.set(x, 0.1, z);
      if (isHero) {
        mesh.scale.x = norm === 0 ? 2.1 : 1.5;
        mesh.scale.z = norm === 0 ? 2.1 : 1.5;
      }
      this.group.add(mesh);
      this.fountains.push({ mesh, mat, i, norm, isHero });
    }
  }

  // 4B. 前景 36 柱细密律动水阵（羽化流光水柱，还原实景最前排灵动小喷泉）
  _buildForegroundJets() {
    this.fgJets = [];
    const geo = new THREE.CylinderGeometry(0.18, 0.65, 1, 6, 1, true);
    geo.translate(0, 0.5, 0);
    for (let i = 0; i < 36; i++) {
      const norm = (i - 17.5) / 17.5;
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(0x38bdf8) },
          uTime: { value: 0 },
          uAlpha: { value: 0.75 },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */`
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */`
          uniform vec3 uColor;
          uniform float uTime;
          uniform float uAlpha;
          varying vec2 vUv;
          void main() {
            float topFade = 1.0 - smoothstep(0.45, 1.0, vUv.y);
            float botGlow = exp(-vUv.y * 3.2);
            float shimmer = 0.72 + 0.28 * sin(vUv.y * 28.0 - uTime * 16.0);
            float a = (topFade * shimmer * 0.62 + botGlow * 0.45) * uAlpha;
            vec3 col = mix(uColor, vec3(1.0), botGlow * 0.4);
            gl_FragColor = vec4(col, a);
          }
        `,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(norm * 76, 0.12, -56 - Math.cos(norm * 1.1) * 4);
      this.group.add(mesh);
      this.fgJets.push({ mesh, mat, i, norm });
    }
  }

  // 4C. 左右对称抛物线水拱门（流动光珠水丝 Shader，还原实景两翼优雅水拱）
  _buildFlankArches() {
    this.flankArches = [];
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const span = 12 + k * 4.5;
        const height = 11 + k * 4.2;
        const baseX = side * (62 + k * 4.5);
        const baseZ = -40 + k * 3;
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(baseX - side * (span * 0.5), 0.2, baseZ),
          new THREE.Vector3(baseX, height, baseZ),
          new THREE.Vector3(baseX + side * (span * 0.5), 0.2, baseZ),
        );
        const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.36, 6, false);
        const mat = new THREE.ShaderMaterial({
          uniforms: {
            uColor: { value: new THREE.Color(0x38bdf8) },
            uTime: { value: 0 },
            uOpacity: { value: 0.78 },
          },
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          vertexShader: /* glsl */`
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: /* glsl */`
            uniform vec3 uColor;
            uniform float uTime;
            uniform float uOpacity;
            varying vec2 vUv;
            void main() {
              float flow = 0.55 + 0.45 * sin(vUv.x * 36.0 - uTime * 11.0);
              float endFade = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
              gl_FragColor = vec4(mix(uColor, vec3(1.0), flow * 0.28), flow * endFade * uOpacity);
            }
          `,
        });
        const mesh = new THREE.Mesh(tubeGeo, mat);
        this.group.add(mesh);
        this.flankArches.push({ mesh, mat, side, k });
      }
    }
  }

  // 5. 12 道扇形万向摇摆喷泉（柔和锥形水柱，在演艺大船左右两侧摇曳起舞）
  _buildSwingFountains() {
    this.swingFountains = [];
    const geo = new THREE.CylinderGeometry(0.16, 0.55, 1, 6, 1, true);
    geo.translate(0, 0.5, 0);
    for (let i = 0; i < 12; i++) {
      const side = i < 6 ? -1 : 1;
      const idx = i % 6;
      const mat = new THREE.MeshBasicMaterial({
        color: side < 0 ? 0x38bdf8 : 0xf472b6,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(side * (20 + idx * 5.2), 0.1, -41); // 位于大船北侧前景
      this.group.add(mesh);
      this.swingFountains.push({ mesh, mat, side, idx });
    }
  }

  // 6. 扇形高压水雾喷泉投影（无矩形边框！主幕播高清 5 幕水幕动画，副幕播对称光影装饰，斜交雾层纯做 3D 体积雾不重影）
  //    同时预留真实视频槽位：若存在 assets/minghushow.mp4 则自动切换 VideoTexture 投射
  _buildWaterScreen() {
    // 主幕高清画布（768×384）
    this.screenCanvas = document.createElement('canvas');
    this.screenCanvas.width = 768;
    this.screenCanvas.height = 384;
    this.screenCtx = this.screenCanvas.getContext('2d');
    this.screenTex = new THREE.CanvasTexture(this.screenCanvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;

    // 左右副幕专属装饰动画画布（384×256），绝不机械重复主幕内容
    this.sideCanvas = document.createElement('canvas');
    this.sideCanvas.width = 384;
    this.sideCanvas.height = 256;
    this.sideCtx = this.sideCanvas.getContext('2d');
    this.sideTex = new THREE.CanvasTexture(this.sideCanvas);
    this.sideTex.colorSpace = THREE.SRGBColorSpace;

    this.videoEl = null;
    this.videoReady = false;

    this.waterScreenUniforms = {
      uMap: { value: this.screenTex },
      uTime: { value: 0 },
      uOpacity: { value: 0.96 },
      uTint: { value: new THREE.Color(0xffbe55) },
    };

    const createMistMat = (uniforms, mistStrength = 0.62) =>
      new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        vertexShader: /* glsl */`
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */`
          uniform sampler2D uMap;
          uniform float uTime;
          uniform float uOpacity;
          uniform vec3 uTint;
          varying vec2 vUv;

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
            // 1. 真实半圆形高压雾化水幕穹顶轮廓（还原实景三座半圆水雾扇）
            vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y);
            float r = length(vec2(p.x * 0.96, p.y * 1.02));
            float fanMask = (1.0 - smoothstep(0.64, 1.0, r)) * smoothstep(0.0, 0.1, vUv.y);

            // 2. 高压雾化水幕翻涌扩散的丝缕质感
            float ang = atan(p.x, max(0.02, p.y));
            float sprayStreaks = vnoise(vec2(ang * 20.0, r * 12.0 - uTime * 4.8));
            float mistFlow = vnoise(vec2(vUv.x * 8.0, vUv.y * 6.0 - uTime * 2.2));
            float waterCurtain = (0.42 + 0.32 * sprayStreaks + 0.26 * mistFlow) * fanMask;

            // 3. 激光投影动画采样 + 柔和不抢戏的水雾底光（避免泛白过曝）
            vec2 distortUv = vUv + vec2((mistFlow - 0.5) * 0.008, (sprayStreaks - 0.5) * 0.007);
            vec3 proj = texture2D(uMap, clamp(distortUv, 0.0, 1.0)).rgb;

            float domeGlow = (0.18 + 0.24 * exp(-vUv.y * 2.8)) * waterCurtain;
            vec3 mistCol = uTint * domeGlow * ${mistStrength.toFixed(2)};

            float luma = dot(proj, vec3(0.299, 0.587, 0.114));
            vec3 col = mistCol + proj * (0.84 + 0.42 * waterCurtain);
            float alpha = clamp((smoothstep(0.025, 0.2, luma) * 0.95 + domeGlow * 0.72) * fanMask * uOpacity, 0.0, 1.0);

            if (alpha < 0.01) discard;
            gl_FragColor = vec4(col, alpha);
          }
        `,
      });

    // 纯体积雾层材质（无投影画面，用于斜交雾幕，确保高空/侧视立体饱满且绝不产生画面重影）
    const createPureMistVeilMat = (timeUniform, tintUniform, opacityVal) =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: timeUniform,
          uTint: tintUniform,
          uOpacity: { value: opacityVal },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        vertexShader: /* glsl */`
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */`
          uniform float uTime;
          uniform vec3 uTint;
          uniform float uOpacity;
          varying vec2 vUv;
          float hash21(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }
          float vnoise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
              mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
              f.y
            );
          }
          void main() {
            vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y);
            float r = length(vec2(p.x * 0.96, p.y * 1.02));
            float fanMask = (1.0 - smoothstep(0.58, 1.0, r)) * smoothstep(0.0, 0.14, vUv.y);
            float n1 = vnoise(vec2(vUv.x * 9.0, vUv.y * 7.0 - uTime * 2.8));
            float n2 = vnoise(vec2(vUv.x * 16.0, vUv.y * 12.0 - uTime * 4.5));
            float mist = (0.35 + 0.4 * n1 + 0.25 * n2) * fanMask * exp(-vUv.y * 1.6);
            float alpha = mist * uOpacity;
            if (alpha < 0.01) discard;
            gl_FragColor = vec4(uTint * 0.85, alpha);
          }
        `,
      });

    // 中央主水幕穹顶（96m × 44m 正面高清动画 + 纯水雾立体斜交层）
    const centerMat = createMistMat(this.waterScreenUniforms, 0.56);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(96, 44), centerMat);
    plane.position.set(0, 21.5, -26);
    plane.rotation.y = Math.PI;
    this.group.add(plane);
    this.screenMesh = plane;

    const centerVeilMat = createPureMistVeilMat(
      this.waterScreenUniforms.uTime,
      this.waterScreenUniforms.uTint,
      0.26,
    );
    for (const ang of [-0.62, 0.62]) {
      const veil = new THREE.Mesh(new THREE.PlaneGeometry(78, 38), centerVeilMat);
      veil.position.set(0, 18.5, -26);
      veil.rotation.y = Math.PI + ang;
      this.group.add(veil);
    }

    // 左右两座副雾化水幕穹顶（使用独立装饰动画画布 + 纯水雾立体斜交层，共 160 米宽立体三幕！）
    this.sideScreenUniforms = [];
    for (const side of [-1, 1]) {
      const u = {
        uMap: { value: this.sideTex },
        uTime: { value: 0 },
        uOpacity: { value: 0.82 },
        uTint: { value: new THREE.Color(side < 0 ? 0xe855c8 : 0x38bdf8) },
      };
      const sideMat = createMistMat(u, 0.62);
      const sidePlane = new THREE.Mesh(new THREE.PlaneGeometry(66, 34), sideMat);
      sidePlane.position.set(side * 54, 16.5, -21);
      sidePlane.rotation.y = Math.PI - side * 0.18;
      this.group.add(sidePlane);

      const sideVeilMat = createPureMistVeilMat(u.uTime, u.uTint, 0.24);
      const sideVeil = new THREE.Mesh(new THREE.PlaneGeometry(54, 30), sideVeilMat);
      sideVeil.position.set(side * 54, 15.0, -21);
      sideVeil.rotation.y = Math.PI + side * 0.75;
      this.group.add(sideVeil);

      this.sideScreenUniforms.push(u);
    }
  }

  // 6B. 湖面实时流光倒影层（将三幕水雾与喷泉的粉紫/暖金/蔚蓝倒映在深邃湖面！）
  _buildWaterReflection() {
    this.reflUniforms = {
      uTime: { value: 0 },
      uColorL: { value: new THREE.Color(0xe855c8) },
      uColorC: { value: new THREE.Color(0xffbe55) },
      uColorR: { value: new THREE.Color(0x38bdf8) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.reflUniforms,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uTime;
        uniform vec3 uColorL;
        uniform vec3 uColorC;
        uniform vec3 uColorR;
        varying vec2 vUv;
        void main() {
          float ripple = 0.55 + 0.45 * sin(vUv.y * 90.0 - uTime * 5.2 + sin(vUv.x * 24.0) * 1.5);
          float fadeX = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
          float fadeY = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.1, vUv.y);
          vec3 c = vUv.x < 0.5
            ? mix(uColorL, uColorC, smoothstep(0.18, 0.5, vUv.x))
            : mix(uColorC, uColorR, smoothstep(0.5, 0.82, vUv.x));
          float alpha = ripple * fadeX * fadeY * 0.36;
          gl_FragColor = vec4(c * 1.15, alpha);
        }
      `,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(168, 56), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, 0.22, -62);
    this.group.add(mesh);
  }

  // 预留真实视频直投接口：传入任意 MP4/WebM 地址即可实时投射到扇形水雾与演艺大船
  attachVideo(url) {
    const vid = document.createElement('video');
    vid.src = url;
    vid.loop = true;
    vid.muted = true;
    vid.playsInline = true;
    vid.crossOrigin = 'anonymous';
    vid.addEventListener('canplay', () => {
      this.videoTex?.dispose?.();
      const vTex = new THREE.VideoTexture(vid);
      vTex.colorSpace = THREE.SRGBColorSpace;
      this.videoTex = vTex;
      this.waterScreenUniforms.uMap.value = vTex;
      this.boatUniforms.uMap.value = vTex;
      this.videoReady = true;
    }, { once: true });
    this.videoEl = vid;
    if (this.active) vid.play().catch(() => {});
  }

  // 7. 8 道羽化大气激光光束（自定义边缘与高空渐隐 Shader，告别硬棍子感！）
  _buildLasers() {
    this.lasers = [];
    const geo = new THREE.CylinderGeometry(1.8, 0.28, 125, 8, 1, true);
    geo.translate(0, 62.5, 0);
    const colors = [0x00f5ff, 0xff4dff, 0xffd700, 0x00ff99, 0xff5577, 0x66aaff, 0xffb703, 0x38bdf8];
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(colors[i]) },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */`
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewDir;
          void main() {
            vUv = uv;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vNormalView = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPos.xyz);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: /* glsl */`
          uniform vec3 uColor;
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewDir;
          void main() {
            float edge = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.7);
            float heightFade = (1.0 - smoothstep(0.15, 1.0, vUv.y)) * smoothstep(0.0, 0.06, vUv.y);
            float alpha = edge * heightFade * 0.34;
            if (alpha < 0.005) discard;
            gl_FragColor = vec4(uColor * 1.3, alpha);
          }
        `,
      });
      const beam = new THREE.Mesh(geo, mat);
      beam.position.set((i - 3.5) * 18, 0.5, 10);
      this.group.add(beam);
      this.lasers.push({ beam, mat, i });
    }
  }

  // 8. 空中体素烟花系统（覆盖北岸 150m 主水域上空）
  _buildFireworks(scene) {
    this.fwBits = new Bits(420);
    scene.add(this.fwBits.mesh);
    this.bursts = [];
    this.nextBurst = 0;
  }

  _spawnFirework() {
    const cx = SHOW_CENTER.x + (Math.random() - 0.5) * 130;
    const cy = 58 + Math.random() * 32;
    const cz = SHOW_CENTER.z + 10 + (Math.random() - 0.5) * 50;
    const palette = [0xff4b6e, 0xffd166, 0x4ef2ff, 0xa86eff, 0x5eff96];
    const color = palette[Math.floor(Math.random() * palette.length)];
    const sparks = [];
    for (let i = 0; i < 42; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = 10 + Math.random() * 16;
      sparks.push({
        vx: Math.sin(phi) * Math.cos(theta) * spd,
        vy: Math.cos(phi) * spd,
        vz: Math.sin(phi) * Math.sin(theta) * spd,
      });
    }
    this.bursts.push({ cx, cy, cz, color, age: 0, life: 2.3, sparks });
  }

  // 古风五声音阶合成乐（宫商角徵羽：C D E G A，统一接入全局 SoundEngine 静音控制）
  _playPentatonicStep() {
    try {
      let ctx = null;
      let dest = null;
      if (this.sound) {
        if (!this.sound.enabled) return;
        this.sound.unlock();
        ctx = this.sound.ctx;
        dest = this.sound.master;
      } else {
        if (!this.audioCtx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          this.audioCtx = new AC();
        }
        ctx = this.audioCtx;
        dest = this.audioCtx.destination;
      }
      if (!ctx || !dest) return;
      if (ctx.state === 'suspended') ctx.resume();
      const melody = [523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33,
                      659.25, 783.99, 1046.5, 880.0, 783.99, 659.25, 587.33, 523.25];
      const freq = melody[this.noteIdx % melody.length];
      this.noteIdx++;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.11, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.55);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.6);
    } catch (_) {
      // 浏览器未授权自动播放时静默跳过
    }
  }

  // 按真实实拍明湖秀音轨（2分37秒）精准划分 5 个乐章：
  // 0: 0~26s  齐鲁名士（粉紫+暖金水雾 + 济南名士光影）
  // 1: 26~78s 泉水清韵（蔚蓝+翠绿+绯红流转 + 泉荷锦鲤）
  // 2: 78~102s 紫电蓝光→万丈金瀑（靛紫湛蓝渐变炽金）
  // 3: 102~144s 齐鲁雄风（赤红炽金激昂交响 + 奔腾浪涌）
  // 4: 144~158s 金色孔雀开屏终幕（暖金主喷扇形盛放 + 两侧冰蓝水拱）
  _getChapter(t) {
    const loopT = t % 157.6;
    if (loopT < 26) return { idx: 0, localT: loopT, cL: 0xe855c8, cC: 0xffbe55, cR: 0xf472b6, arch: 0x38bdf8 };
    if (loopT < 78) {
      const sub = Math.floor((loopT - 26) / 13) % 4;
      const combos = [
        [0x38bdf8, 0x67e8f9, 0xf472b6, 0x38bdf8],
        [0x34d399, 0xfde047, 0x38bdf8, 0xf472b6],
        [0xf472b6, 0xffbe55, 0xa855f7, 0xffb703],
        [0x38bdf8, 0xffbe55, 0x60a5fa, 0x67e8f9],
      ][sub];
      return { idx: 1, localT: loopT - 26, cL: combos[0], cC: combos[1], cR: combos[2], arch: combos[3] };
    }
    if (loopT < 102) {
      const goldPhase = loopT > 92;
      return {
        idx: 2,
        localT: loopT - 78,
        cL: goldPhase ? 0xffb703 : 0x3b82f6,
        cC: goldPhase ? 0xffe566 : 0x818cf8,
        cR: goldPhase ? 0xf59e0b : 0xc084fc,
        arch: goldPhase ? 0xfde047 : 0x38bdf8,
      };
    }
    if (loopT < 144) return { idx: 3, localT: loopT - 102, cL: 0xff4d4f, cC: 0xffae33, cR: 0xf97316, arch: 0xff6b6b };
    return { idx: 4, localT: loopT - 144, cL: 0xffcf56, cC: 0xfff0a8, cR: 0xffbe55, arch: 0x38bdf8 };
  }

  // 实时绘制与真实明湖秀 5 幕精准同频的高清水幕动画（纯视觉光影动画，告别干巴巴文字）
  _drawScreens(t) {
    if (this.videoReady) return;
    const ch = this._getChapter(t);
    const actIdx = ch.idx;
    const localT = ch.localT;

    // ====== A. 中央主水幕高清光影动画（768×384，纯黑底 -> Shader 自动透明化暗部）======
    const ctx = this.screenCtx;
    const W = 768, H = 384;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);

    // 辅助：绘制流光祥云带
    const drawCloudRibbon = (yBase, amp, speed, color, width, phase) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let x = 48; x <= W - 48; x += 14) {
        const y = yBase + Math.sin(x * 0.015 + t * speed + phase) * amp
                        + Math.cos(x * 0.032 - t * speed * 0.6 + phase) * (amp * 0.4);
        if (x === 48) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    };

    // 辅助：绘制多节摆尾流光锦鲤
    const drawAnimatedKoi = (cx, cy, ang, scale, bodyCol, finCol, phase) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.scale(scale, scale);
      const wag = Math.sin(t * 8.5 + phase);
      // 柔和背光
      ctx.shadowColor = bodyCol;
      ctx.shadowBlur = 14;
      // 胸鳍
      ctx.fillStyle = finCol;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(4, s * 10, 11, 4.5, s * (0.55 + wag * 0.14), 0, Math.PI * 2);
        ctx.fill();
      }
      // 灵动弯曲鱼身（3 段渐变椭圆）
      ctx.fillStyle = bodyCol;
      ctx.beginPath();
      ctx.ellipse(6, 0, 18, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(-10, wag * 3.5, 13, 6.2, wag * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(-22, wag * 7.5, 9, 4.0, wag * 0.3, 0, Math.PI * 2);
      ctx.fill();
      // 飘逸纱尾
      ctx.fillStyle = finCol;
      ctx.beginPath();
      ctx.moveTo(-26, wag * 8);
      ctx.quadraticCurveTo(-40, wag * 12 - 14, -50, wag * 15 - 10);
      ctx.quadraticCurveTo(-38, wag * 10, -50, wag * 15 + 10);
      ctx.quadraticCurveTo(-40, wag * 12 + 14, -26, wag * 8);
      ctx.fill();
      // 金色头冠斑点
      ctx.fillStyle = '#fff5cc';
      ctx.beginPath();
      ctx.arc(14, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    if (actIdx === 0) {
      // 第一幕（0~26s）：《金凤起舞 · 齐鲁画卷》—— 流动金色山岚 + 振翅金凤飞跃水幕 + 漫天孔明灯
      const bgGlow = ctx.createRadialGradient(W * 0.5, H * 0.65, 20, W * 0.5, H * 0.65, 310);
      bgGlow.addColorStop(0, 'rgba(255, 195, 95, 0.42)');
      bgGlow.addColorStop(0.55, 'rgba(232, 85, 200, 0.24)');
      bgGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = bgGlow;
      ctx.fillRect(0, 0, W, H);

      // 缓缓升起的水墨鎏金远山（齐鲁泰岳剪影）
      const rise = Math.min(1, localT / 3.5);
      const yShift = (1 - rise) * 70;
      const drawPeak = (fill, stroke, pts) => {
        ctx.save();
        ctx.fillStyle = fill;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(55, H - 18 + yShift);
        for (const [px, py] of pts) ctx.lineTo(px, py + yShift);
        ctx.lineTo(W - 55, H - 18 + yShift);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      };
      drawPeak('rgba(165, 48, 140, 0.36)', 'rgba(255, 210, 125, 0.85)', [[175, 245], [295, 192], [415, 232], [530, 178], [645, 250]]);
      drawPeak('rgba(95, 32, 110, 0.48)', 'rgba(255, 165, 225, 0.78)', [[130, 275], [240, 236], [384, 212], [510, 248], [625, 226]]);

      // 流光祥云丝带
      drawCloudRibbon(275, 14, 1.5, 'rgba(255, 212, 120, 0.58)', 4, 0);
      drawCloudRibbon(306, 11, 1.1, 'rgba(244, 114, 182, 0.52)', 3, 1.8);

      // 10 盏缓缓上升的暖金孔明灯
      for (let i = 0; i < 10; i++) {
        const lx = 115 + ((i * 67 + Math.sin(t * 0.7 + i) * 26) % (W - 230));
        const ly = H - 30 - ((t * (18 + (i % 3) * 6) + i * 39) % (H - 70));
        const sc = 0.7 + (i % 3) * 0.22;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.scale(sc, sc);
        const lg = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
        lg.addColorStop(0, 'rgba(255, 244, 190, 0.95)');
        lg.addColorStop(0.5, 'rgba(255, 160, 60, 0.45)');
        lg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffe599';
        ctx.beginPath();
        ctx.roundRect(-7, -10, 14, 17, 4);
        ctx.fill();
        ctx.restore();
      }

      // 主角动画：流光金凤沿优雅 8 字轨迹振翅飞舞 + 五彩凤尾流光丝带
      const pT = t * 0.72;
      const fx = W * 0.5 + Math.sin(pT) * 215;
      const fy = 158 + Math.sin(pT * 2) * 44;
      const vx = Math.cos(pT) * 215 * 0.72;
      const vy = Math.cos(pT * 2) * 44 * 1.44;
      const heading = Math.atan2(vy, vx);

      // 3 条飘逸凤尾流光尾迹
      for (let s = 0; s < 3; s++) {
        ctx.save();
        ctx.strokeStyle = s === 0 ? 'rgba(255, 232, 130, 0.92)' : s === 1 ? 'rgba(255, 130, 195, 0.8)' : 'rgba(110, 235, 255, 0.72)';
        ctx.lineWidth = s === 0 ? 5.5 : 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let k = 0; k <= 22; k++) {
          const bt = pT - k * 0.055;
          const bx = W * 0.5 + Math.sin(bt) * 215 + Math.sin(t * 7 + k * 0.5 + s * 2) * (k * 0.75);
          const by = 158 + Math.sin(bt * 2) * 44 + (s - 1) * k * 0.85 + Math.cos(t * 6 + k * 0.4) * (k * 0.5);
          if (k === 0) ctx.moveTo(bx, by);
          else ctx.lineTo(bx, by);
        }
        ctx.stroke();
        ctx.restore();
      }

      // 凤尾星尘火花
      for (let k = 1; k <= 14; k++) {
        const bt = pT - k * 0.07;
        const sx = W * 0.5 + Math.sin(bt) * 215 + Math.sin(k * 9.3 + t * 5) * 14;
        const sy = 158 + Math.sin(bt * 2) * 44 + Math.cos(k * 7.1 + t * 4) * 12;
        ctx.fillStyle = k % 2 === 0 ? '#fff3b0' : '#ff99cc';
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(1.2, 4.2 - k * 0.22), 0, Math.PI * 2);
        ctx.fill();
      }

      // 振翅金凤主体
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(heading);
      ctx.shadowColor = '#ffd166';
      ctx.shadowBlur = 22;
      const flap = Math.sin(t * 7.5);
      // 双翼分层翎羽
      for (const side of [-1, 1]) {
        ctx.fillStyle = 'rgba(255, 214, 102, 0.92)';
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.quadraticCurveTo(-8, side * (36 + flap * 24), -44, side * (56 + flap * 34));
        ctx.quadraticCurveTo(-24, side * (22 + flap * 12), -20, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 130, 195, 0.85)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(-14, side * (24 + flap * 18), -36, side * (38 + flap * 22));
        ctx.quadraticCurveTo(-18, side * (12 + flap * 6), -16, 0);
        ctx.closePath();
        ctx.fill();
      }
      // 凤身与修长凤颈
      ctx.fillStyle = '#fff5cc';
      ctx.beginPath();
      ctx.ellipse(0, 0, 22, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.quadraticCurveTo(32, -8, 38, -2);
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#ffe58f';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(38, -2, 6, 0, Math.PI * 2);
      ctx.fill();
      // 凤冠
      ctx.strokeStyle = '#ff85c0';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(36, -6);
      ctx.quadraticCurveTo(28, -20, 20, -16);
      ctx.stroke();
      ctx.restore();
    } else if (actIdx === 1) {
      // 第二幕（26~78s）：《泉涌荷韵 · 锦鲤戏莲》—— 趵突三股泉涌 + 层叠绽放荷花 + 6 尾摆尾锦鲤
      const cx = W * 0.5, cy = H * 0.64;
      const bloom = 0.78 + 0.22 * Math.sin(localT * 1.15);

      const glow = ctx.createRadialGradient(cx, cy - 16, 12, cx, cy - 16, 220);
      glow.addColorStop(0, 'rgba(255, 226, 140, 0.62)');
      glow.addColorStop(0.45, 'rgba(255, 100, 175, 0.34)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      // 底层三股泉涌水柱（趵突泉意象，两侧和中央向上翻涌水花）
      for (const sx of [cx - 190, cx, cx + 190]) {
        const surge = 0.72 + 0.28 * Math.sin(t * 4.2 + sx * 0.02);
        const sh = (sx === cx ? 135 : 95) * surge;
        const sg = ctx.createLinearGradient(sx, H - 15, sx, H - 15 - sh);
        sg.addColorStop(0, 'rgba(56, 189, 248, 0.78)');
        sg.addColorStop(0.6, 'rgba(186, 244, 255, 0.55)');
        sg.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.ellipse(sx, H - 15 - sh * 0.45, 24, sh * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();

        // 泉口飞溅晶莹水珠弧线
        for (let d = 0; d < 8; d++) {
          const u = ((t * 1.3 + d * 0.125 + sx * 0.003) % 1);
          const dir = d % 2 === 0 ? 1 : -1;
          const dx = sx + dir * u * (44 + (d % 3) * 16);
          const dy = (H - 25) - (4 * u * (1 - u)) * (sh + 22);
          ctx.fillStyle = `rgba(195, 248, 255, ${(1 - u) * 0.85})`;
          ctx.beginPath();
          ctx.arc(dx, dy, 2.5 + (1 - u) * 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 扩散的金色水波涟漪环
      for (let r = 0; r < 3; r++) {
        const prog = ((t * 0.42 + r * 0.33) % 1);
        ctx.strokeStyle = `rgba(120, 235, 255, ${(1 - prog) * 0.55})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(cx, cy + 48, 60 + prog * 230, 16 + prog * 42, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 三层绽放立体发光荷花
      for (let layer = 0; layer < 3; layer++) {
        const n = layer === 0 ? 11 : layer === 1 ? 9 : 7;
        for (let k = 0; k < n; k++) {
          const ang = -Math.PI + (k + 0.5) * (Math.PI / n) + Math.sin(t * 1.6 + k + layer) * 0.04;
          const dist = (layer === 0 ? 86 : layer === 1 ? 58 : 34) * bloom;
          const rx = layer === 0 ? 28 : layer === 1 ? 22 : 15;
          const ry = (layer === 0 ? 74 : layer === 1 ? 56 : 36) * bloom;
          ctx.save();
          ctx.translate(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist * 0.68);
          ctx.rotate(ang + Math.PI / 2);
          const pg = ctx.createLinearGradient(0, -ry, 0, ry);
          if (layer === 0) {
            pg.addColorStop(0, 'rgba(255, 185, 220, 0.92)');
            pg.addColorStop(1, 'rgba(232, 65, 145, 0.65)');
          } else if (layer === 1) {
            pg.addColorStop(0, 'rgba(255, 228, 170, 0.94)');
            pg.addColorStop(1, 'rgba(255, 115, 175, 0.72)');
          } else {
            pg.addColorStop(0, 'rgba(255, 250, 210, 0.98)');
            pg.addColorStop(1, 'rgba(255, 195, 85, 0.8)');
          }
          ctx.fillStyle = pg;
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // 6 条多节摆尾流光锦鲤绕莲畅游
      for (let f = 0; f < 6; f++) {
        const speed = 0.68 + (f % 3) * 0.14;
        const a = t * speed + f * (Math.PI / 3);
        const rx = 185 + (f % 2) * 62;
        const ry = 76 + (f % 3) * 18;
        const fx = cx + Math.cos(a) * rx;
        const fy = cy - 36 + Math.sin(a) * ry;
        const heading = Math.atan2(Math.cos(a) * ry, -Math.sin(a) * rx);
        const isGold = f % 2 === 0;
        drawAnimatedKoi(
          fx,
          fy,
          heading,
          0.95 + (f % 3) * 0.12,
          isGold ? '#ffb703' : '#ff5d47',
          isGold ? 'rgba(255, 238, 155, 0.85)' : 'rgba(255, 175, 145, 0.85)',
          f * 1.4,
        );
      }
    } else if (actIdx === 2) {
      // 第三幕（78~102s）：《鹊华烟雨 · 泛舟明月》—— 明月升起 + 鹊华双峰 + 摇橹乌篷舟 + 鸥鹭齐飞
      const mx = W * 0.5, my = 122 + Math.sin(t * 0.8) * 9;
      const mGlow = ctx.createRadialGradient(mx, my, 18, mx, my, 145);
      mGlow.addColorStop(0, 'rgba(255, 250, 218, 0.96)');
      mGlow.addColorStop(0.36, 'rgba(255, 205, 105, 0.55)');
      mGlow.addColorStop(0.7, 'rgba(129, 140, 248, 0.22)');
      mGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = mGlow;
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = '#fff8d6';
      ctx.beginPath();
      ctx.arc(mx, my, 40, 0, Math.PI * 2);
      ctx.fill();

      // 月下轻纱流云
      drawCloudRibbon(142, 9, 0.7, 'rgba(220, 238, 255, 0.45)', 5, 0.6);

      // 两层青绿鎏金「鹊山 · 华山」双峰
      const drawMountain = (color, stroke, yBase, peaks) => {
        ctx.save();
        ctx.fillStyle = color;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(50, yBase);
        for (const [px, py] of peaks) ctx.lineTo(px, py);
        ctx.lineTo(W - 50, yBase);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      };
      drawMountain('rgba(36, 138, 165, 0.44)', 'rgba(115, 242, 235, 0.92)', H - 56, [[195, 198], [320, 245], [495, 152], [635, 242]]);
      drawMountain('rgba(24, 96, 145, 0.58)', 'rgba(255, 215, 118, 0.88)', H - 40, [[155, 240], [285, 205], [410, 258], [545, 198], [665, 255]]);

      // 月光湖面碎金波纹
      for (let row = 0; row < 5; row++) {
        const wy = H - 38 + row * 7;
        const span = 120 - row * 14 + Math.sin(t * 3 + row) * 14;
        ctx.strokeStyle = `rgba(255, 224, 130, ${0.72 - row * 0.1})`;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(mx - span, wy);
        ctx.lineTo(mx + span, wy);
        ctx.stroke();
      }

      // 动画摇橹乌篷小舟（缓缓横渡湖面 + 船头摇曳红灯笼）
      const boatX = ((localT * 34 + 140) % (W - 220)) + 110;
      const boatY = H - 50 + Math.sin(t * 2.4) * 4;
      ctx.save();
      ctx.translate(boatX, boatY);
      ctx.rotate(Math.sin(t * 2.4) * 0.035);
      // 船身金边
      ctx.fillStyle = 'rgba(255, 210, 120, 0.92)';
      ctx.beginPath();
      ctx.moveTo(-42, 0);
      ctx.quadraticCurveTo(0, 16, 46, -2);
      ctx.lineTo(32, -8);
      ctx.lineTo(-32, -6);
      ctx.closePath();
      ctx.fill();
      // 乌篷船舱
      ctx.strokeStyle = '#93c5fd';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(-2, -6, 18, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
      // 船尾摇橹
      const oarAng = Math.sin(t * 3.8) * 0.35;
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-30, -8);
      ctx.lineTo(-44 + Math.sin(oarAng) * 10, 14);
      ctx.stroke();
      // 船头暖光小灯笼
      const lanSwing = Math.sin(t * 3.2) * 4;
      ctx.strokeStyle = '#ffd166';
      ctx.beginPath();
      ctx.moveTo(36, -6);
      ctx.lineTo(44, -22);
      ctx.lineTo(44 + lanSwing, -13);
      ctx.stroke();
      ctx.fillStyle = '#ff6b6b';
      ctx.shadowColor = '#ff8866';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(44 + lanSwing, -10, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 7 只发光白鹭振翅掠过明月
      ctx.strokeStyle = '#fff6d8';
      ctx.lineWidth = 3;
      for (let b = 0; b < 7; b++) {
        const bx = ((t * 54 + b * 96) % (W - 140)) + 70;
        const by = 88 + (b % 3) * 32 + Math.sin(t * 3.5 + b) * 8;
        const flap = Math.sin(t * 9.5 + b * 1.3) * 10;
        ctx.beginPath();
        ctx.moveTo(bx - 16, by + flap);
        ctx.quadraticCurveTo(bx - 7, by - 8, bx, by);
        ctx.quadraticCurveTo(bx + 7, by - 8, bx + 16, by + flap);
        ctx.stroke();
      }
    } else if (actIdx === 3) {
      // 第四幕（102~144s）：《游龙绕楼 · 璀璨超然》—— 超然楼逐层点亮 + 金色游龙盘旋 + 礼花齐放
      const cx = W * 0.5;

      // 背后绽放的礼花光环
      for (let f = 0; f < 3; f++) {
        const fx = cx + (f - 1) * 210;
        const fy = 125 + (f % 2) * 35;
        const prog = ((t * 0.55 + f * 0.34) % 1);
        const rad = 25 + prog * 115;
        const alpha = (1 - prog) * 0.85;
        for (let k = 0; k < 18; k++) {
          const ang = (k / 18) * Math.PI * 2 + f * 0.3;
          ctx.strokeStyle = k % 2 === 0 ? `rgba(255, 215, 95, ${alpha})` : `rgba(255, 110, 95, ${alpha})`;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(fx + Math.cos(ang) * (rad * 0.45), fy + Math.sin(ang) * (rad * 0.45));
          ctx.lineTo(fx + Math.cos(ang) * rad, fy + Math.sin(ang) * rad);
          ctx.stroke();
        }
      }

      // 超然楼七层飞檐剪影（自下而上逐层点亮金光！）
      const litFloors = Math.min(7, 1 + Math.floor((localT % 14) * 1.1));
      ctx.save();
      ctx.shadowColor = '#ffb703';
      ctx.shadowBlur = 16;
      for (let f = 0; f < 6; f++) {
        const isLit = f < litFloors;
        const w = 196 - f * 22;
        const y = H - 46 - f * 36;
        ctx.strokeStyle = isLit ? '#ffe066' : 'rgba(255, 180, 90, 0.35)';
        ctx.fillStyle = isLit ? 'rgba(255, 165, 45, 0.34)' : 'rgba(180, 70, 30, 0.14)';
        ctx.lineWidth = 3.2;
        ctx.fillRect(cx - w * 0.36, y - 24, w * 0.72, 24);
        ctx.strokeRect(cx - w * 0.36, y - 24, w * 0.72, 24);
        // 暖光灯窗
        if (isLit) {
          ctx.fillStyle = '#fff5bd';
          for (let win = -2; win <= 2; win++) {
            ctx.fillRect(cx + win * (w * 0.13) - 4, y - 17, 8, 10);
          }
        }
        // 飞檐翘角
        ctx.beginPath();
        ctx.moveTo(cx - w * 0.56, y - 20);
        ctx.quadraticCurveTo(cx - w * 0.42, y - 24, cx - w * 0.34, y - 34);
        ctx.lineTo(cx + w * 0.34, y - 34);
        ctx.quadraticCurveTo(cx + w * 0.42, y - 24, cx + w * 0.56, y - 20);
        ctx.stroke();
      }
      // 宝顶攒尖
      ctx.strokeStyle = '#ffea80';
      ctx.beginPath();
      ctx.moveTo(cx - 42, H - 260);
      ctx.lineTo(cx, H - 308);
      ctx.lineTo(cx + 42, H - 260);
      ctx.stroke();
      ctx.restore();

      // 绕超然楼盘旋飞舞的流光金龙（28 节光鳞龙身 + 龙头龙须）
      ctx.save();
      ctx.shadowColor = '#ff7b00';
      ctx.shadowBlur = 18;
      const segs = 28;
      let headX = cx, headY = 150, headAng = 0;
      for (let i = segs; i >= 0; i--) {
        const dtSeg = t * 1.75 - i * 0.085;
        const dx = cx + Math.sin(dtSeg) * 230;
        const dy = 195 + Math.cos(dtSeg * 1.5) * 95 - i * 1.1;
        const r = Math.max(3.5, 14 - i * 0.36);
        ctx.fillStyle = i % 2 === 0 ? '#ffd166' : '#ff6b35';
        ctx.beginPath();
        ctx.arc(dx, dy, r, 0, Math.PI * 2);
        ctx.fill();
        if (i === 0) {
          const dtPrev = t * 1.75 - 0.085;
          const px = cx + Math.sin(dtPrev) * 230;
          const py = 195 + Math.cos(dtPrev * 1.5) * 95 - 1.1;
          headX = dx;
          headY = dy;
          headAng = Math.atan2(dy - py, dx - px);
        }
      }
      // 威武龙头与飘逸龙须
      ctx.translate(headX, headY);
      ctx.rotate(headAng);
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath();
      ctx.ellipse(6, 0, 17, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffea80';
      ctx.lineWidth = 2.5;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(14, s * 5);
        ctx.quadraticCurveTo(28, s * (16 + Math.sin(t * 9) * 5), 38, s * 10);
        ctx.stroke();
        // 龙角
        ctx.beginPath();
        ctx.moveTo(-2, s * 8);
        ctx.lineTo(-14, s * 20);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      // 第五幕终幕（144~158s）：《金雀开屏 · 泉城夜宴》—— 19 翎金色孔雀华丽开屏 + 流星光环
      const cx = W * 0.5, cy = H * 0.78;
      const spread = 0.65 + 0.35 * Math.min(1, localT / 3.0);

      // 中心暖金光晕
      const g = ctx.createRadialGradient(cx, cy - 30, 18, cx, cy - 30, 290);
      g.addColorStop(0, 'rgba(255, 248, 195, 0.85)');
      g.addColorStop(0.5, 'rgba(255, 190, 60, 0.38)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);

      // 19 根孔雀尾羽扇形盛放（自带翡翠金瞳孔雀眼）
      const feathers = 19;
      for (let i = 0; i < feathers; i++) {
        const u = (i / (feathers - 1)) * 2 - 1; // -1 .. 1
        const ang = -Math.PI * 0.5 + u * (Math.PI * 0.46 * spread) + Math.sin(t * 2.5 + i * 0.4) * 0.025;
        const len = (245 - Math.abs(u) * 52) * (0.85 + 0.15 * Math.sin(t * 4.5 - Math.abs(u) * 3));
        const ex = cx + Math.cos(ang) * len;
        const ey = cy + Math.sin(ang) * len;

        // 鎏金羽轴与流光羽丝
        const fg = ctx.createLinearGradient(cx, cy, ex, ey);
        fg.addColorStop(0, 'rgba(255, 232, 130, 0.92)');
        fg.addColorStop(0.7, 'rgba(255, 190, 65, 0.78)');
        fg.addColorStop(1, 'rgba(56, 220, 200, 0.9)');
        ctx.strokeStyle = fg;
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // 孔雀眼（外金 + 中翠 + 亮白星心）
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(ang + Math.PI * 0.5);
        ctx.fillStyle = 'rgba(255, 215, 90, 0.92)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 12, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2dd4bf';
        ctx.beginPath();
        ctx.ellipse(0, 2, 7.5, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fffbe6';
        ctx.beginPath();
        ctx.arc(0, 4, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 孔雀优雅金身与凤冠
      ctx.save();
      ctx.shadowColor = '#ffe566';
      ctx.shadowBlur = 20;
      ctx.fillStyle = '#fff5cc';
      ctx.beginPath();
      ctx.ellipse(cx, cy - 18, 22, 42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy - 68, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 3;
      for (const a of [-0.35, 0, 0.35]) {
        ctx.beginPath();
        ctx.moveTo(cx, cy - 78);
        ctx.lineTo(cx + Math.sin(a) * 18, cy - 96);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 通用上升光影星点（增强光打在高压水雾上的灵动质感）
    for (let i = 0; i < 36; i++) {
      const px = ((i * 89.3 + Math.sin(t * 1.1 + i) * 32) % (W - 100)) + 50;
      const py = H - ((t * 48 + i * 37) % (H - 36));
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 236, 155, 0.82)' : 'rgba(130, 240, 255, 0.8)';
      ctx.beginPath();
      ctx.arc(px, py, 2 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
    this.screenTex.needsUpdate = true;

    // ====== A2. 左右两座副水幕专属伴舞光影动画（384×256，与主幕色彩同频但不重复主体）======
    const sctx = this.sideCtx;
    const SW = 384, SH = 256;
    sctx.fillStyle = '#000000';
    sctx.fillRect(0, 0, SW, SH);

    const palettes = [
      ['#e855c8', '#ffbe55', '#fde047'],
      ['#38bdf8', '#67e8f9', '#fb7185'],
      ['#6366f1', '#c084fc', '#fde047'],
      ['#ff5a36', '#ffb703', '#fef08a'],
      ['#f59e0b', '#fde047', '#38bdf8'],
    ];
    const [c1, c2, c3] = palettes[actIdx % palettes.length];

    // 副幕对称绽放光环与丝带波浪
    const scx = SW * 0.5, scy = SH * 0.62;
    for (let r = 0; r < 3; r++) {
      const prog = ((t * 0.5 + r * 0.33) % 1);
      sctx.strokeStyle = r % 2 === 0 ? c2 : c3;
      sctx.globalAlpha = (1 - prog) * 0.72;
      sctx.lineWidth = 3;
      sctx.beginPath();
      sctx.arc(scx, scy, 18 + prog * 135, Math.PI, Math.PI * 2);
      sctx.stroke();
    }
    sctx.globalAlpha = 1;

    // 副幕旋转发光莲瓣 / 羽扇纹样
    for (let k = 0; k < 7; k++) {
      const a = -Math.PI + (k + 0.5) * (Math.PI / 7) + Math.sin(t * 1.8 + k) * 0.08;
      const len = 68 + Math.sin(t * 3 + k) * 18;
      sctx.strokeStyle = k % 2 === 0 ? c1 : c3;
      sctx.lineWidth = 4;
      sctx.beginPath();
      sctx.moveTo(scx, scy + 24);
      sctx.quadraticCurveTo(
        scx + Math.cos(a) * (len * 0.6) + Math.sin(t * 2 + k) * 16,
        scy + Math.sin(a) * (len * 0.6),
        scx + Math.cos(a) * len,
        scy + Math.sin(a) * len,
      );
      sctx.stroke();
    }

    // 副幕上升流光星雨
    for (let i = 0; i < 20; i++) {
      const sx = ((i * 53 + Math.sin(t + i) * 20) % (SW - 60)) + 30;
      const sy = SH - ((t * 42 + i * 27) % (SH - 24));
      sctx.fillStyle = i % 2 === 0 ? c3 : c2;
      sctx.beginPath();
      sctx.arc(sx, sy, 2 + (i % 3), 0, Math.PI * 2);
      sctx.fill();
    }
    this.sideTex.needsUpdate = true;

    // ====== B. 演艺主大船船身纯视觉投影光影（波浪金光 + 荷影 + 流光线条）======
    const bctx = this.boatCtx;
    const BW = 512, BH = 160;
    bctx.fillStyle = '#000000';
    bctx.fillRect(0, 0, BW, BH);

    // 船身流动光影波浪
    for (let row = 0; row < 5; row++) {
      bctx.strokeStyle = row % 2 === 0 ? c1 : c2;
      bctx.lineWidth = 4 - row * 0.4;
      bctx.beginPath();
      for (let x = 0; x <= BW; x += 12) {
        const y = 34 + row * 24 + Math.sin(x * 0.025 + t * (3.2 + row * 0.4) + row) * 14;
        if (x === 0) bctx.moveTo(x, y);
        else bctx.lineTo(x, y);
      }
      bctx.stroke();
    }
    // 船身中央发光荷花 / 泉纹图腾
    const bcx = BW * 0.5, bcy = BH * 0.52;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + t * 0.6;
      bctx.fillStyle = k % 2 === 0 ? c3 : c2;
      bctx.beginPath();
      bctx.ellipse(bcx + Math.cos(a) * 28, bcy + Math.sin(a) * 20, 14, 7, a, 0, Math.PI * 2);
      bctx.fill();
    }
    // 船身两侧对称流光粒子
    for (let i = 0; i < 18; i++) {
      const lx = ((t * 95 + i * 31) % BW);
      const ly = 24 + ((i * 47) % (BH - 48));
      bctx.fillStyle = c3;
      bctx.beginPath();
      bctx.arc(lx, ly, 2.5, 0, Math.PI * 2);
      bctx.fill();
    }
    this.boatTex.needsUpdate = true;
  }

  _ensureShowFxBuilt() {
    if (this._fxBuilt) return;
    this._fxBuilt = true;
    this._buildLotusPlatforms();
    this._buildFountains();
    this._buildForegroundJets();
    this._buildFlankArches();
    this._buildSwingFountains();
    this._buildWaterScreen();
    this._buildWaterReflection();
    this._buildLasers();
    this._buildFireworks(this.scene);
  }

  toggle(forceState) {
    const next = typeof forceState === 'boolean' ? forceState : !this.active;
    if (next) this._ensureShowFxBuilt();
    this.active = next;
    this.group.visible = this.active;
    if (!this.active) {
      this.bursts = [];
      if (this.fwBits) {
        this.fwBits.begin();
        this.fwBits.end();
      }
      this.boatUniforms.uOpacity.value = 0;
      this.boatTrimMat.emissiveIntensity = 0.15;
      if (this.videoEl) this.videoEl.pause();
      if (this.showAudio) {
        this.showAudio.pause();
        this.showAudio.currentTime = 0;
      }
      this.showAudioPlaying = false;
    } else {
      this.time = 0;
      this._lastShowTime = 0;
      this.liftProgress = 0;
      this.nextNoteTime = 0;
      this.nextBurst = 0.6;
      this.screenDrawAcc = 0;
      this._pausedByVisibility = false;
      if (this.videoEl) this.videoEl.play().catch(() => {});
      if (this.showAudio) {
        this.showAudio.currentTime = 0;
        this.showAudio.muted = this.sound ? !this.sound.enabled : false;
        this.showAudio.play().catch(() => {
          this.showAudioPlaying = false;
        });
      }
      this._drawScreens(this.time);
    }
    return this.active;
  }

  update(dt, t, focusPos = null) {
    // 演艺主船与副船常驻湖面，随水波轻柔起伏
    const bob = Math.sin(t * 1.4) * 0.14;
    this.mainBoat.position.y = 0.1 + bob;
    this.sideBoats.forEach((sb, idx) => {
      sb.position.y = 0.1 + Math.sin(t * 1.6 + idx * 1.8) * 0.12;
    });

    if (!this.active) return;

    // 同步全局静音开关，并以实景原声音轨作为精准舞美主时钟
    const prevTime = this._lastShowTime;
    if (this.showAudio) {
      if (this.sound) this.showAudio.muted = !this.sound.enabled;
      if (this.showAudioPlaying && !this.showAudio.paused && Number.isFinite(this.showAudio.currentTime)) {
        this.time = this.showAudio.currentTime;
      } else {
        this.time += dt;
      }
    } else {
      this.time += dt;
    }
    // 音轨循环回绕至 0s 时重置烟花与合成音轨游标，防止二周目烟花停摆
    if (this.time + 1.0 < prevTime) {
      this.nextBurst = this.time + 0.6;
      this.nextNoteTime = this.time;
    }
    this._lastShowTime = this.time;

    const ch = this._getChapter(this.time);
    const isFinale = ch.idx === 4;
    this.liftProgress = Math.min(1, this.liftProgress + dt * 0.45);

    // 三座水雾穹顶 + 湖面倒影随实景乐章丝滑变色（复用预分配颜色对象，零 GC！）
    const lerpRate = Math.min(1, dt * 2.4);
    this._colL.set(ch.cL);
    this._colC.set(ch.cC);
    this._colR.set(ch.cR);
    this._colArch.set(ch.arch);

    this.waterScreenUniforms.uTime.value = this.time;
    this.waterScreenUniforms.uTint.value.lerp(this._colC, lerpRate);
    this.sideScreenUniforms[0].uTime.value = this.time;
    this.sideScreenUniforms[0].uTint.value.lerp(this._colL, lerpRate);
    this.sideScreenUniforms[1].uTime.value = this.time;
    this.sideScreenUniforms[1].uTint.value.lerp(this._colR, lerpRate);

    this.reflUniforms.uTime.value = this.time;
    this.reflUniforms.uColorL.value.lerp(this._colL, lerpRate);
    this.reflUniforms.uColorC.value.lerp(this._colC, lerpRate);
    this.reflUniforms.uColorR.value.lerp(this._colR, lerpRate);
    this.boatUniforms.uTime.value = this.time;

    // 1. 演艺大船投影幕渐亮与流光灯带
    this.boatUniforms.uOpacity.value = THREE.MathUtils.lerp(this.boatUniforms.uOpacity.value, 0.96, Math.min(1, dt * 4));
    this.boatTrimMat.emissiveIntensity = 1.1 + 0.5 * Math.sin(this.time * 4.0);

    // 2. 荷形升降浮台升出水面并缓缓旋转
    for (const lp of this.lotusPlatforms) {
      const targetY = -2.8 + this.liftProgress * 3.05 + Math.sin(this.time * 2.2 + lp.i) * 0.12;
      lp.grp.position.y = targetY;
      lp.flower.rotation.y = this.time * (0.45 + lp.i * 0.05);
    }

    // 3. 21 组羽化流光喷泉矩阵 + 终幕「金色孔雀开屏」巨型扇形喷泉！
    const mode = Math.floor(this.time / 5.5) % 3;
    for (const f of this.fountains) {
      let h;
      f.mat.uniforms.uTime.value = this.time;
      if (isFinale) {
        // 终幕 2:24~2:38：对称金色孔雀开屏！中间冲天，两侧梯级展开
        const fanShape = Math.cos((f.norm / 10.5) * (Math.PI * 0.46));
        const pulse = 0.88 + 0.12 * Math.sin(this.time * 6.5 - Math.abs(f.norm) * 0.45);
        h = (18 + fanShape * 72) * pulse;
        f.mesh.rotation.z = -f.norm * 0.045;
        f.mat.uniforms.uColor.value.lerp(this._colFinale, Math.min(1, dt * 4));
      } else {
        f.mesh.rotation.z *= 0.9;
        if (f.isHero) {
          const surge = 0.55 + 0.45 * Math.sin(this.time * 1.8 - Math.abs(f.norm) * 0.4);
          h = f.norm === 0 ? (32 + surge * 58) : (22 + surge * 40);
        } else if (mode === 0) {
          h = 6 + (0.5 + 0.5 * Math.sin(this.time * 4.2 + f.i * 0.5)) * 28;
        } else if (mode === 1) {
          const arch = 1 - Math.abs(f.norm) / 11;
          h = 8 + Math.abs(Math.sin(this.time * 2.8)) * arch * 36;
        } else {
          h = 5 + (0.5 + 0.5 * Math.cos(this.time * 3.6 - Math.abs(f.norm) * 0.65)) * 30;
        }
        const targetCol = f.norm < -3 ? this._colL : f.norm > 3 ? this._colR : this._colC;
        f.mat.uniforms.uColor.value.lerp(targetCol, lerpRate);
      }
      f.mesh.scale.y = h;
    }

    // 3B. 前景 36 柱细密律动水阵（随音轨波浪起舞）
    for (const jet of this.fgJets) {
      const wave = 0.5 + 0.5 * Math.sin(this.time * (isFinale ? 7.0 : 4.8) - Math.abs(jet.norm) * 6.5);
      jet.mesh.scale.y = (isFinale ? 5.5 : 3.2) + wave * (isFinale ? 11.5 : 8.5);
      jet.mat.uniforms.uTime.value = this.time;
      jet.mat.uniforms.uColor.value.copy(jet.i % 2 === 0 ? this._colL : this._colR);
      jet.mat.uniforms.uAlpha.value = 0.55 + wave * 0.4;
    }

    // 3C. 左右对称抛物线水拱门（流光水珠 Shader，终幕亮起标志性冰蓝电光！）
    for (const ar of this.flankArches) {
      const shimmer = 0.65 + 0.35 * Math.sin(this.time * 5.2 + ar.k * 1.1);
      ar.mat.uniforms.uTime.value = this.time;
      ar.mat.uniforms.uColor.value.lerp(this._colArch, lerpRate);
      ar.mat.uniforms.uOpacity.value = shimmer * (isFinale ? 0.95 : 0.78);
      ar.mesh.scale.y = 0.88 + shimmer * 0.22;
    }

    // 4. 扇形万向摇摆喷泉
    for (const sf of this.swingFountains) {
      sf.mesh.scale.y = 10 + (0.5 + 0.5 * Math.sin(this.time * 3.5 + sf.idx * 0.7)) * 12;
      sf.mesh.rotation.z = sf.side * (0.18 + Math.sin(this.time * 2.4 + sf.idx * 0.45) * 0.34);
      sf.mesh.rotation.x = Math.cos(this.time * 2.0 + sf.idx * 0.5) * 0.18;
    }

    // 5. 8 道羽化激光摇曳（随乐章主色联动）
    for (const l of this.lasers) {
      l.beam.rotation.z = Math.sin(this.time * 1.4 + l.i * 0.95) * 0.52;
      l.beam.rotation.x = Math.cos(this.time * 1.1 + l.i * 0.8) * 0.34;
      l.mat.uniforms.uColor.value.lerp(this._colC, lerpRate);
    }

    // 6. 水幕与大船投影屏实时绘制（使用独立累加器精准 15fps，避开音频时钟量化抖动；超 460m 距离暂停重绘）
    const withinDrawDist = !focusPos || Math.hypot(focusPos.x - SHOW_CENTER.x, focusPos.z - SHOW_CENTER.z) <= 460;
    this.screenDrawAcc += dt;
    if (this.screenDrawAcc >= 1 / 15) {
      this.screenDrawAcc %= (1 / 15);
      if (withinDrawDist) {
        this._drawScreens(this.time);
      }
    }

    // 7. 仅当实景原声未播放时，启用古风五声合成伴奏兜底
    if (!this.showAudioPlaying && this.time >= this.nextNoteTime) {
      this._playPentatonicStep();
      this.nextNoteTime = this.time + 0.42;
    }

    // 8. 空中体素烟花
    if (this.time >= this.nextBurst) {
      this._spawnFirework();
      this.nextBurst = this.time + 1.25;
    }

    this.fwBits.begin();
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      if (b.age >= b.life) {
        this.bursts.splice(i, 1);
        continue;
      }
      const p = b.age / b.life;
      const size = (1 - p) * 1.05;
      for (const sp of b.sparks) {
        const sx = b.cx + sp.vx * b.age;
        const sy = b.cy + sp.vy * b.age - 4.8 * b.age * b.age;
        const sz = b.cz + sp.vz * b.age;
        this.fwBits.add(sx, sy, sz, size, b.color, 1.45 * (1 - p * 0.45), b.age * 3);
      }
    }
    this.fwBits.end();
  }

  dispose() {
    this.active = false;
    if (this._onVisibilityChange && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisibilityChange);
      this._onVisibilityChange = null;
    }
    if (this.showAudio) {
      try {
        this.showAudio.pause();
        this.showAudio.src = '';
        this.showAudio.load?.();
      } catch (_) {}
      this.showAudio = null;
    }
    if (this.videoEl) {
      try {
        this.videoEl.pause();
        this.videoEl.src = '';
        this.videoEl.load?.();
      } catch (_) {}
      this.videoEl = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.boatTex?.dispose?.();
    this.screenTex?.dispose?.();
    this.sideTex?.dispose?.();
    this.videoTex?.dispose?.();
    this.scene.remove(this.group);
    this.scene.remove(this.permanentGroup);
    if (this.fwBits?.mesh) {
      this.scene.remove(this.fwBits.mesh);
      this.fwBits.mesh.dispose?.();
      this.fwBits.mesh.geometry?.dispose?.();
      this.fwBits.mesh.material?.dispose?.();
    }
    const disposedGeos = new Set();
    const disposedMats = new Set();
    for (const root of [this.group, this.permanentGroup]) {
      root.traverse((obj) => {
        if (obj.isMesh && obj.geometry && !disposedGeos.has(obj.geometry)) {
          disposedGeos.add(obj.geometry);
          obj.geometry.dispose();
        }
        if (obj.isMesh && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!m || m === this.solidMat || m.userData?.keepAlive || disposedMats.has(m)) continue;
            disposedMats.add(m);
            m.dispose();
          }
        }
      });
    }
  }
}
