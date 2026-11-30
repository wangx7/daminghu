// 「泉城夜宴 · 明湖秀」1:1 真实地理与舞美还原系统
// 真实位置：大明湖北岸 · 济南天然奇石馆前主湖水域（北极阁西侧、汇波楼西南）
// 观演看台：(75, 2, -322) 坐北朝南 | 主演出水面：150m × 60m 中心 (75, 0, -225)
// 组成：北岸观演看台 + 30m 可投影演艺主大船 + 东西 18m 副船 + 5 座荷形升降浮台
//      + 110m 级超高主喷泉与 21 组喷泉矩阵 + 12 道扇形摇摆喷泉 + 84m 雾化水幕 + 激光烟花
import * as THREE from 'three';
import { Vox, Bits } from './voxel/vox.js';
import { createSignboard } from './collider.js';

export const MINGHU_SHOW_VIEW = {
  x: 75,
  z: -324,
  yaw: 0, // 站在北岸观演看台最高排正中，面朝正南 (+Z) 无遮挡俯瞰 150m 宽明湖秀全景
};

const SHOW_CENTER = { x: 75, z: -225 };

export class MinghuShow {
  constructor(scene, sound = null, solidMat = null, collider = null) {
    this.scene = scene;
    this.sound = sound;
    this.solidMat = solidMat || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.05 });
    this.collider = collider;
    this.active = false;
    this.time = 0;
    this.liftProgress = 0;

    // 常驻实体层（北岸观演看台 + 停泊在湖面的演艺主船与副船，白天夜晚均可见）
    this.permanentGroup = new THREE.Group();
    scene.add(this.permanentGroup);

    // 演出特效层（开启「明湖秀」时启动：水幕、喷泉、荷形升降浮台、激光、烟花）
    this.group = new THREE.Group();
    this.group.position.set(SHOW_CENTER.x, 0, SHOW_CENTER.z);
    this.group.visible = false;
    scene.add(this.group);

    this._buildViewingStand();
    this._buildStageBoats();
    this._buildLotusPlatforms();
    this._buildFountains();
    this._buildForegroundJets();
    this._buildFlankArches();
    this._buildSwingFountains();
    this._buildWaterScreen();
    this._buildWaterReflection();
    this._buildLasers();
    this._buildFireworks(scene);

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
    }

    // Web Audio 古风五声音阶合成器（仅在实景原声不可用时作为兜底）
    this.audioCtx = null;
    this.nextNoteTime = 0;
    this.noteIdx = 0;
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
      return v.mesh(this.solidMat, 0.02);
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

  // 6. 扇形高压水雾喷泉投影（无矩形边框！光打在向上喷涌的半透明扇形水雾上浮现影像）
  //    同时预留真实视频槽位：若存在 assets/minghushow.mp4 则自动切换 VideoTexture 投射
  _buildWaterScreen() {
    this.screenCanvas = document.createElement('canvas');
    this.screenCanvas.width = 512;
    this.screenCanvas.height = 256;
    this.screenCtx = this.screenCanvas.getContext('2d');
    this.screenTex = new THREE.CanvasTexture(this.screenCanvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;

    this.videoEl = null;
    this.videoReady = false;

    this.waterScreenUniforms = {
      uMap: { value: this.screenTex },
      uTime: { value: 0 },
      uOpacity: { value: 0.96 },
      uTint: { value: new THREE.Color(0xffbe55) },
    };

    const createMistMat = (uniforms) =>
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
            float fanMask = (1.0 - smoothstep(0.62, 1.0, r)) * smoothstep(0.0, 0.12, vUv.y);

            // 2. 高压雾化水幕翻涌扩散的丝缕质感
            float ang = atan(p.x, max(0.02, p.y));
            float sprayStreaks = vnoise(vec2(ang * 20.0, r * 12.0 - uTime * 4.8));
            float mistFlow = vnoise(vec2(vUv.x * 8.0, vUv.y * 6.0 - uTime * 2.2));
            float waterCurtain = (0.45 + 0.35 * sprayStreaks + 0.28 * mistFlow) * fanMask;

            // 3. 激光投影影像采样 + 随乐章动态变色的水雾底光
            vec2 distortUv = vUv + vec2((mistFlow - 0.5) * 0.012, (sprayStreaks - 0.5) * 0.01);
            vec3 proj = texture2D(uMap, clamp(distortUv, 0.0, 1.0)).rgb;

            float domeGlow = (0.28 + 0.34 * exp(-vUv.y * 2.6)) * waterCurtain;
            vec3 mistCol = uTint * domeGlow * 1.15;

            float luma = dot(proj, vec3(0.299, 0.587, 0.114));
            vec3 col = mistCol + proj * (0.72 + 0.62 * waterCurtain);
            float alpha = clamp((smoothstep(0.03, 0.24, luma) * 0.9 + domeGlow * 0.95) * fanMask * uOpacity, 0.0, 1.0);

            if (alpha < 0.01) discard;
            gl_FragColor = vec4(col, alpha);
          }
        `,
      });

    // 中央主水幕穹顶（96m × 44m + 立体交叉水雾层，侧面/直升机高空视角同样立体饱满！）
    const centerMat = createMistMat(this.waterScreenUniforms);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(96, 44), centerMat);
    plane.position.set(0, 21.5, -26);
    plane.rotation.y = Math.PI;
    this.group.add(plane);
    this.screenMesh = plane;

    // 中央立体斜交雾幕（消除侧面纸片感，让高空/侧视看到翻涌 3D 彩色水雾团）
    const crossMat = createMistMat({
      uMap: this.waterScreenUniforms.uMap,
      uTime: this.waterScreenUniforms.uTime,
      uOpacity: { value: 0.45 },
      uTint: this.waterScreenUniforms.uTint,
    });
    for (const ang of [-0.62, 0.62]) {
      const veil = new THREE.Mesh(new THREE.PlaneGeometry(78, 38), crossMat);
      veil.position.set(0, 18.5, -26);
      veil.rotation.y = Math.PI + ang;
      this.group.add(veil);
    }

    // 左右两座副雾化水幕穹顶（各配正面 + 立体斜交水雾层，共 160 米宽立体三幕！）
    this.sideScreenUniforms = [];
    for (const side of [-1, 1]) {
      const u = {
        uMap: { value: this.screenTex },
        uTime: { value: 0 },
        uOpacity: { value: 0.78 },
        uTint: { value: new THREE.Color(side < 0 ? 0xe855c8 : 0x38bdf8) },
      };
      const sideMat = createMistMat(u);
      const sidePlane = new THREE.Mesh(new THREE.PlaneGeometry(66, 34), sideMat);
      sidePlane.position.set(side * 54, 16.5, -21);
      sidePlane.rotation.y = Math.PI - side * 0.18;
      this.group.add(sidePlane);

      const sideVeil = new THREE.Mesh(new THREE.PlaneGeometry(54, 30), sideMat);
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
      const vTex = new THREE.VideoTexture(vid);
      vTex.colorSpace = THREE.SRGBColorSpace;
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

  // 实时绘制与真实明湖秀 5 幕精准同频的光影画卷
  _drawScreens(t) {
    if (this.videoReady) return;
    const ch = this._getChapter(t);
    const actIdx = ch.idx;
    const localT = ch.localT;

    // ====== A. 扇形喷泉水雾激光投影（512×256，纯黑底 -> Shader 自动透明化暗部）======
    const ctx = this.screenCtx;
    const W = 512, H = 256;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);

    if (actIdx === 0) {
      // 第一幕（0~26s）：齐鲁名士 · 名士之城（粉紫暖金霞光 + 随实景旁白浮现济南名士鎏金字！）
      const glow = ctx.createRadialGradient(W * 0.5, H * 0.68, 12, W * 0.5, H * 0.68, 210);
      glow.addColorStop(0, 'rgba(255, 224, 140, 0.92)');
      glow.addColorStop(0.5, 'rgba(232, 85, 200, 0.42)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      // 随真实旁白节奏依次浮现名士剪影与鎏金书法
      let title = '济南 · 名士之城';
      let sub = '齐鲁文化重镇 · 湖山水土';
      if (localT >= 8 && localT < 14) {
        title = '大舜 · 管仲 · 孔丘 · 孙武';
        sub = '海右此亭古 · 齐鲁文脉长';
      } else if (localT >= 14 && localT < 20) {
        title = '李清照 · 蒲松龄 · 老舍 · 季羡林';
        sub = '世代文化 · 群星璀璨';
      } else if (localT >= 20) {
        title = '人物风雅 · 安得不盛';
        sub = '泉城夜宴 · 明湖秀';
      }
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(255, 190, 85, 0.9)';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#fff5d1';
      ctx.font = 'bold 34px "LXGW WenKai", "Kaiti SC", serif';
      ctx.fillText(title, W * 0.5, H * 0.48 + Math.sin(t * 1.4) * 3);
      ctx.fillStyle = 'rgba(255, 214, 138, 0.88)';
      ctx.font = '20px "LXGW WenKai", "Kaiti SC", serif';
      ctx.fillText(sub, W * 0.5, H * 0.66);
      ctx.restore();
    } else if (actIdx === 1) {
      // 第二幕：荷韵明湖（巨型粉金光影莲花层叠绽放 + 游动发光锦鲤群）
      const cx = W * 0.5, cy = H * 0.62;
      const bloom = 0.75 + 0.25 * Math.sin(localT * 1.1);
      // 柔和金粉光晕底
      const glow = ctx.createRadialGradient(cx, cy - 10, 8, cx, cy - 10, 145);
      glow.addColorStop(0, 'rgba(255, 220, 120, 0.85)');
      glow.addColorStop(0.45, 'rgba(255, 95, 165, 0.45)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      // 外层与内层发光莲花瓣
      for (let layer = 0; layer < 2; layer++) {
        const n = layer === 0 ? 9 : 7;
        for (let k = 0; k < n; k++) {
          const ang = -Math.PI + (k + 0.5) * (Math.PI / n) + Math.sin(t * 1.6 + k) * 0.04;
          const dist = (layer === 0 ? 58 : 34) * bloom;
          const rx = layer === 0 ? 22 : 16;
          const ry = (layer === 0 ? 54 : 38) * bloom;
          ctx.fillStyle = layer === 0 ? 'rgba(255, 110, 175, 0.82)' : 'rgba(255, 215, 130, 0.9)';
          ctx.beginPath();
          ctx.ellipse(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist * 0.72, rx, ry, ang + Math.PI / 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // 4 条发光流光锦鲤绕莲游动
      for (let f = 0; f < 4; f++) {
        const a = t * (0.9 + f * 0.15) + f * 1.57;
        const fx = cx + Math.cos(a) * (125 + f * 12);
        const fy = cy + Math.sin(a) * 48 - 18;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = f % 2 === 0 ? '#ff6b35' : '#ffd166';
        ctx.beginPath();
        ctx.ellipse(0, 0, 18, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.lineTo(-28, -9 + Math.sin(t * 10 + f) * 4);
        ctx.lineTo(-28, 9 + Math.sin(t * 10 + f) * 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else if (actIdx === 2) {
      // 第三幕：鹊华烟雨（青绿鎏金光影山峦 + 升起明月 + 鸥鹭齐飞）
      // 鎏金明月
      const mx = W * 0.5, my = 86 + Math.sin(t * 0.8) * 6;
      const mGlow = ctx.createRadialGradient(mx, my, 12, mx, my, 92);
      mGlow.addColorStop(0, 'rgba(255, 248, 210, 1.0)');
      mGlow.addColorStop(0.38, 'rgba(255, 200, 95, 0.65)');
      mGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = mGlow;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff6cc';
      ctx.beginPath();
      ctx.arc(mx, my, 26, 0, Math.PI * 2);
      ctx.fill();

      // 两层青绿流光山峦（鹊山、华山双峰意象）
      const drawMountain = (color, stroke, yBase, peaks) => {
        ctx.fillStyle = color;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(40, yBase);
        for (const [px, py] of peaks) ctx.lineTo(px, py);
        ctx.lineTo(W - 40, yBase);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      };
      drawMountain('rgba(32, 130, 145, 0.45)', 'rgba(110, 240, 230, 0.9)', H - 28, [[145, 132], [220, 168], [330, 108], [415, 166]]);
      drawMountain('rgba(20, 95, 125, 0.55)', 'rgba(255, 214, 110, 0.85)', H - 18, [[110, 164], [195, 142], [275, 178], [365, 138], [435, 175]]);

      // 6 只发光鸥鹭展翅飞过
      ctx.strokeStyle = '#fff5d6';
      ctx.lineWidth = 2.8;
      for (let b = 0; b < 6; b++) {
        const bx = ((t * 42 + b * 76) % (W - 120)) + 60;
        const by = 68 + (b % 3) * 24 + Math.sin(t * 4 + b) * 6;
        const flap = Math.sin(t * 9 + b * 1.4) * 7;
        ctx.beginPath();
        ctx.moveTo(bx - 12, by + flap);
        ctx.quadraticCurveTo(bx - 5, by - 6, bx, by);
        ctx.quadraticCurveTo(bx + 5, by - 6, bx + 12, by + flap);
        ctx.stroke();
      }
    } else {
      // 第四幕：流金泉城（超然楼激光金色重檐剪影 + 礼花光环）
      const cx = W * 0.5;
      // 背后绽放的礼花光束
      for (let k = 0; k < 24; k++) {
        const ang = (k / 24) * Math.PI * 2 + t * 0.25;
        const len = 85 + Math.sin(t * 4 + k) * 28;
        ctx.strokeStyle = k % 2 === 0 ? 'rgba(255, 210, 90, 0.72)' : 'rgba(90, 230, 255, 0.62)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(cx, 132);
        ctx.lineTo(cx + Math.cos(ang) * len, 132 + Math.sin(ang) * len * 0.72);
        ctx.stroke();
      }
      // 激光金色勾勒七层超然楼剪影
      ctx.strokeStyle = '#ffdf73';
      ctx.fillStyle = 'rgba(255, 180, 45, 0.28)';
      ctx.lineWidth = 3;
      for (let f = 0; f < 6; f++) {
        const w = 136 - f * 16;
        const y = H - 36 - f * 24;
        ctx.fillRect(cx - w * 0.38, y - 16, w * 0.76, 16);
        ctx.strokeRect(cx - w * 0.38, y - 16, w * 0.76, 16);
        // 飞檐翘角
        ctx.beginPath();
        ctx.moveTo(cx - w * 0.54, y - 14);
        ctx.lineTo(cx - w * 0.35, y - 22);
        ctx.lineTo(cx + w * 0.35, y - 22);
        ctx.lineTo(cx + w * 0.54, y - 14);
        ctx.stroke();
      }
      // 宝顶
      ctx.beginPath();
      ctx.moveTo(cx - 28, H - 178);
      ctx.lineTo(cx, H - 208);
      ctx.lineTo(cx + 28, H - 178);
      ctx.stroke();
    }

    // 通用上升光影粒子点缀（增强光打在水雾上的灵动感）
    for (let i = 0; i < 28; i++) {
      const px = ((i * 73.7 + Math.sin(t + i) * 24) % (W - 80)) + 40;
      const py = H - ((t * 36 + i * 29) % (H - 30));
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 232, 145, 0.85)' : 'rgba(120, 240, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(px, py, 2 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
    this.screenTex.needsUpdate = true;

    // ====== B. 演艺主大船船身纯视觉投影光影（波浪金光 + 荷影 + 流光线条）======
    const bctx = this.boatCtx;
    const BW = 512, BH = 160;
    bctx.fillStyle = '#000000';
    bctx.fillRect(0, 0, BW, BH);

    const palettes = [
      ['#e855c8', '#ffbe55', '#fde047'],
      ['#0ea5e9', '#67e8f9', '#fb7185'],
      ['#6366f1', '#c084fc', '#fde047'],
      ['#ef4444', '#fb923c', '#fef08a'],
      ['#f59e0b', '#fde047', '#fffbeb'],
    ];
    const [c1, c2, c3] = palettes[actIdx % palettes.length];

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

  toggle(forceState) {
    this.active = typeof forceState === 'boolean' ? forceState : !this.active;
    this.group.visible = this.active;
    if (!this.active) {
      this.bursts = [];
      this.fwBits.begin();
      this.fwBits.end();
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

  update(dt, t) {
    // 演艺主船与副船常驻湖面，随水波轻柔起伏
    const bob = Math.sin(t * 1.4) * 0.14;
    this.mainBoat.position.y = 0.1 + bob;
    this.sideBoats.forEach((sb, idx) => {
      sb.position.y = 0.1 + Math.sin(t * 1.6 + idx * 1.8) * 0.12;
    });

    if (!this.active) return;

    // 同步全局静音开关，并以实景原声音轨作为精准舞美主时钟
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

    const ch = this._getChapter(this.time);
    const isFinale = ch.idx === 4;
    this.liftProgress = Math.min(1, this.liftProgress + dt * 0.45);

    // 三座水雾穹顶 + 湖面倒影随实景乐章丝滑变色
    const lerpRate = Math.min(1, dt * 2.4);
    this.waterScreenUniforms.uTime.value = this.time;
    this.waterScreenUniforms.uTint.value.lerp(new THREE.Color(ch.cC), lerpRate);
    this.sideScreenUniforms[0].uTime.value = this.time;
    this.sideScreenUniforms[0].uTint.value.lerp(new THREE.Color(ch.cL), lerpRate);
    this.sideScreenUniforms[1].uTime.value = this.time;
    this.sideScreenUniforms[1].uTint.value.lerp(new THREE.Color(ch.cR), lerpRate);

    this.reflUniforms.uTime.value = this.time;
    this.reflUniforms.uColorL.value.lerp(new THREE.Color(ch.cL), lerpRate);
    this.reflUniforms.uColorC.value.lerp(new THREE.Color(ch.cC), lerpRate);
    this.reflUniforms.uColorR.value.lerp(new THREE.Color(ch.cR), lerpRate);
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
    const finaleColor = new THREE.Color(0xffd166);
    for (const f of this.fountains) {
      let h;
      f.mat.uniforms.uTime.value = this.time;
      if (isFinale) {
        // 终幕 2:24~2:38：对称金色孔雀开屏！中间冲天，两侧梯级展开
        const fanShape = Math.cos((f.norm / 10.5) * (Math.PI * 0.46));
        const pulse = 0.88 + 0.12 * Math.sin(this.time * 6.5 - Math.abs(f.norm) * 0.45);
        h = (18 + fanShape * 72) * pulse;
        f.mesh.rotation.z = -f.norm * 0.045;
        f.mat.uniforms.uColor.value.lerp(finaleColor, Math.min(1, dt * 4));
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
        const targetCol = new THREE.Color(f.norm < -3 ? ch.cL : f.norm > 3 ? ch.cR : ch.cC);
        f.mat.uniforms.uColor.value.lerp(targetCol, lerpRate);
      }
      f.mesh.scale.y = h;
    }

    // 3B. 前景 36 柱细密律动水阵（随音轨波浪起舞）
    const fgColorA = new THREE.Color(ch.cL);
    const fgColorB = new THREE.Color(ch.cR);
    for (const jet of this.fgJets) {
      const wave = 0.5 + 0.5 * Math.sin(this.time * (isFinale ? 7.0 : 4.8) - Math.abs(jet.norm) * 6.5);
      jet.mesh.scale.y = (isFinale ? 5.5 : 3.2) + wave * (isFinale ? 11.5 : 8.5);
      jet.mat.uniforms.uTime.value = this.time;
      jet.mat.uniforms.uColor.value.copy(jet.i % 2 === 0 ? fgColorA : fgColorB);
      jet.mat.uniforms.uAlpha.value = 0.55 + wave * 0.4;
    }

    // 3C. 左右对称抛物线水拱门（流光水珠 Shader，终幕亮起标志性冰蓝电光！）
    const archCol = new THREE.Color(ch.arch);
    for (const ar of this.flankArches) {
      const shimmer = 0.65 + 0.35 * Math.sin(this.time * 5.2 + ar.k * 1.1);
      ar.mat.uniforms.uTime.value = this.time;
      ar.mat.uniforms.uColor.value.lerp(archCol, lerpRate);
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
    const laserCol = new THREE.Color(ch.cC);
    for (const l of this.lasers) {
      l.beam.rotation.z = Math.sin(this.time * 1.4 + l.i * 0.95) * 0.52;
      l.beam.rotation.x = Math.cos(this.time * 1.1 + l.i * 0.8) * 0.34;
      l.mat.uniforms.uColor.value.lerp(laserCol, lerpRate);
    }

    // 6. 水幕与大船投影屏实时绘制（15fps 兼顾丝滑与低开销）
    if (Math.floor(this.time * 15) !== Math.floor((this.time - dt) * 15)) {
      this._drawScreens(this.time);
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
        this.fwBits.add(sx, sy, sz, size, b.color, 2.3 * (1 - p * 0.5), b.age * 3);
      }
    }
    this.fwBits.end();
  }
}
