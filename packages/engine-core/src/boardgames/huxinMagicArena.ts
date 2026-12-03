import * as THREE from 'three';
import { BOARD_GAME_CATALOG, BOARD_GAME_MAP, type BoardGameKind } from '@daminghu/shared';
import { disposeObject3D } from '../threeDispose';
import { buildHuxinThemeGroup } from './huxinThemes';

/** 湖心岛 · 湖心亭万象星核玉台世界坐标（一层宽敞通透中心略偏东，避让西侧木阶梯） */
export const HUXIN_ARENA_CENTER = { x: -237.4, y: 4.02, z: -70.0 };
export const HUXIN_ARENA_INTERACT_RADIUS = 8.8;

export interface ArenaSeatPose {
  seatIndex: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

function makeCubeFaceMaterial(icon: string, label: string, glowHex: string): THREE.MeshStandardMaterial {
  let tex: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 140);
      grad.addColorStop(0, '#1e293b');
      grad.addColorStop(1, '#0b1120');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);

      ctx.strokeStyle = glowHex;
      ctx.lineWidth = 14;
      ctx.strokeRect(12, 12, 232, 232);
      ctx.strokeStyle = 'rgba(255, 250, 230, 0.55)';
      ctx.lineWidth = 3;
      ctx.strokeRect(26, 26, 204, 204);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '86px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
      ctx.fillText(icon, 128, 108);

      ctx.fillStyle = '#fffbeb';
      ctx.font = '900 34px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(label, 128, 196, 196);

      tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
    }
  }
  const col = new THREE.Color(glowHex);
  return new THREE.MeshStandardMaterial({
    ...(tex ? { map: tex } : { color: col }),
    emissive: col,
    emissiveIntensity: 0.42,
    roughness: 0.22,
    metalness: 0.45,
  });
}

/**
 * 湖心岛「万象星核玉台 + 3D 星核魔方 + 全岛流光扫过魔法变身」系统：
 * - 湖心亭一层仅保留 1 座国风科幻星核玉台与 6 席宽敞环绕雅座，绝不人挤人
 * - 入座选定玩法后，一道 3D 全息流光能量冲击波从亭心以 1.45s 横扫整座 43m 湖心岛
 * - 6 套全息主题采用按需懒构建（启动首屏 0 额外纹理开销），释放时完整回收全部显存
 */
export class HuxinMagicArena {
  public readonly group: THREE.Group;
  public readonly seats: ArenaSeatPose[] = [];
  public activeTheme: BoardGameKind | null = null;
  public transforming = false;

  private cubeGroup: THREE.Group;
  private orbitRingA: THREE.Mesh;
  private orbitRingB: THREE.Mesh;
  private tableAuraMat: THREE.MeshBasicMaterial;
  private tableBeamMat: THREE.MeshBasicMaterial;

  // 全岛流光扫过冲击波层（水平扫描光环 + 垂直流光光幕 + 天穹光罩）
  private sweepGroup: THREE.Group;
  private sweepTorus: THREE.Mesh;
  private sweepTorusMat: THREE.MeshBasicMaterial;
  private sweepCurtain: THREE.Mesh;
  private sweepCurtainMat: THREE.MeshBasicMaterial;
  private sweepDome: THREE.Mesh;
  private sweepDomeMat: THREE.MeshBasicMaterial;
  private sweepAge = 0;
  private sweepDuration = 1.45;
  private sweepTargetTheme: BoardGameKind | null = null;

  // 6 大主题按需懒加载缓存（首次选择某游戏时才创建对应 CanvasTexture 与 Mesh）
  private themeGroups = new Map<BoardGameKind, THREE.Group>();
  private themeOrbiters = new Map<BoardGameKind, THREE.Group>();
  private sound: { ctx?: AudioContext | null; master?: GainNode | null; enabled?: boolean } | null;

  constructor(scene: THREE.Scene, sound: any = null) {
    this.sound = sound;
    this.group = new THREE.Group();
    this.group.name = 'huxin_magic_arena';
    this.group.position.set(HUXIN_ARENA_CENTER.x, HUXIN_ARENA_CENTER.y, HUXIN_ARENA_CENTER.z);
    this.group.userData.noStaticBatch = true;

    // 1. 中心国风科幻「万象星核玉台」（八角汉白玉底座 + 鎏金星环 + 柔光桌面）
    const jadeMat = new THREE.MeshStandardMaterial({ color: 0xe6f2ee, roughness: 0.25, metalness: 0.18 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.28, metalness: 0.68 });
    const darkCoreMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: new THREE.Color(0x1d4ed8),
      emissiveIntensity: 0.35,
      roughness: 0.2,
      metalness: 0.65,
    });

    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.45, 0.72, 8), jadeMat);
    pedestal.position.y = 0.36;
    const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 1.75, 0.24, 8), darkCoreMat);
    tableTop.position.y = 0.84;
    const goldRim = new THREE.Mesh(new THREE.TorusGeometry(1.92, 0.08, 8, 24), goldMat);
    goldRim.rotation.x = Math.PI / 2;
    goldRim.position.y = 0.94;
    this.group.add(pedestal, tableTop, goldRim);

    // 桌面发光能量环 + 上升全息投影光束
    this.tableAuraMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tableAura = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.78, 24), this.tableAuraMat);
    tableAura.rotation.x = -Math.PI / 2;
    tableAura.position.y = 0.97;
    this.group.add(tableAura);

    this.tableBeamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 0.55, 2.2, 16, 1, true), this.tableBeamMat);
    beam.position.y = 2.05;
    this.group.add(beam);

    // 2. 外圈 6 席超大间距星环雅座（半径 3.85m，相邻座位间隔 > 3.8m，绝不挤！）
    const stoolTopMat = new THREE.MeshStandardMaterial({ color: 0x8b2635, roughness: 0.42 });
    const stoolGeo = new THREE.CylinderGeometry(0.46, 0.38, 0.56, 8);
    const ringGeo = new THREE.TorusGeometry(0.5, 0.04, 6, 16);
    ringGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const sx = Math.cos(ang) * 3.85;
      const sz = Math.sin(ang) * 3.85;
      const stool = new THREE.Mesh(stoolGeo, stoolTopMat);
      stool.position.set(sx, 0.28, sz);
      const sRing = new THREE.Mesh(ringGeo, goldMat);
      sRing.position.set(sx, 0.56, sz);
      this.group.add(stool, sRing);
      const yawToCenter = Math.atan2(-sx, -sz);
      this.seats.push({
        seatIndex: i,
        x: HUXIN_ARENA_CENTER.x + sx,
        y: HUXIN_ARENA_CENTER.y + 0.54,
        z: HUXIN_ARENA_CENTER.z + sz,
        yaw: yawToCenter,
      });
    }

    // 3. 桌心悬浮旋转「3D 万象星核魔方」（6 个发光晶面分别绘有 6 大棋牌！）
    this.cubeGroup = new THREE.Group();
    this.cubeGroup.position.set(0, 2.38, 0);
    const faceMats = BOARD_GAME_CATALOG.map((g) => makeCubeFaceMaterial(g.icon, g.shortName, g.cssGlow));
    const cubeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.96, 0.96), faceMats);
    const wireMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.03, 1.03, 1.03),
      new THREE.MeshBasicMaterial({
        color: 0xfde68a,
        wireframe: true,
        transparent: true,
        opacity: 0.38,
        blending: THREE.AdditiveBlending,
      }),
    );
    const ringMatA = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringMatB = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.orbitRingA = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.025, 6, 32), ringMatA);
    this.orbitRingB = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.02, 6, 32), ringMatB);
    this.orbitRingA.rotation.x = Math.PI * 0.35;
    this.orbitRingB.rotation.y = Math.PI * 0.25;
    this.cubeGroup.add(cubeMesh, wireMesh, this.orbitRingA, this.orbitRingB);
    this.group.add(this.cubeGroup);

    // 4. 全岛 3D 流光扫过冲击波（r: 1.4m -> 28m 横扫整座湖心岛！）
    this.sweepGroup = new THREE.Group();
    this.sweepGroup.visible = false;
    this.sweepTorusMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sweepTorus = new THREE.Mesh(new THREE.TorusGeometry(1, 0.09, 10, 64), this.sweepTorusMat);
    this.sweepTorus.rotation.x = Math.PI / 2;
    this.sweepTorus.position.y = 0.45;

    this.sweepCurtainMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sweepCurtain = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 14, 48, 1, true), this.sweepCurtainMat);
    this.sweepCurtain.position.y = 5.5;

    this.sweepDomeMat = new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sweepDome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), this.sweepDomeMat);
    this.sweepDome.position.y = 0.1;
    this.sweepGroup.add(this.sweepTorus, this.sweepCurtain, this.sweepDome);
    this.group.add(this.sweepGroup);

    scene.add(this.group);
  }

  private ensureThemeGroup(kind: BoardGameKind): THREE.Group {
    const existing = this.themeGroups.get(kind);
    if (existing) return existing;
    const built = buildHuxinThemeGroup(kind);
    this.themeGroups.set(kind, built.group);
    this.themeOrbiters.set(kind, built.orbiter);
    this.group.add(built.group);
    return built.group;
  }

  /** 查询玩家是否靠近湖心亭星核玉台（用于触发 E 键 / 手机入座按钮） */
  public isPlayerNear(px: number, py: number, pz: number): boolean {
    if (Math.abs(py - HUXIN_ARENA_CENTER.y) > 4.2) return false;
    return Math.hypot(px - HUXIN_ARENA_CENTER.x, pz - HUXIN_ARENA_CENTER.z) <= HUXIN_ARENA_INTERACT_RADIUS;
  }

  /** 查询是否应激活辉光特效（仅在变身进行中，或玩家身处湖心岛 95m 观景圈内时开启，避免全图常驻 Bloom 损耗！） */
  public shouldEnableBloom(px: number, pz: number): boolean {
    if (this.transforming) return true;
    if (this.activeTheme === null) return false;
    return Math.hypot(px - HUXIN_ARENA_CENTER.x, pz - HUXIN_ARENA_CENTER.z) <= 95;
  }

  public getSeatPose(seatIndex: number): ArenaSeatPose {
    return this.seats[((seatIndex % this.seats.length) + this.seats.length) % this.seats.length];
  }

  /**
   * 触发「全岛流光扫过 · 魔法变身」特效！
   * - kind 为 6 大玩法之一时，按需构建并释放对应主色流光冲击波横扫整座湖心岛并逐层显现全息主题奇观
   * - kind 为 null 时，柔光回扫恢复湖心亭原貌
   */
  public triggerTransform(kind: BoardGameKind | null, playAudio = true) {
    this.sweepTargetTheme = kind;
    this.sweepAge = 0;
    this.transforming = true;

    if (kind) {
      this.ensureThemeGroup(kind);
    }

    const meta = kind ? BOARD_GAME_MAP[kind] : null;
    const primaryHex = meta ? meta.sweepColor : 0x38bdf8;
    const accentHex = meta ? meta.accentColor : 0xfde68a;

    this.sweepTorusMat.color.setHex(primaryHex);
    this.sweepCurtainMat.color.setHex(primaryHex);
    this.sweepDomeMat.color.setHex(accentHex);
    this.tableAuraMat.color.setHex(primaryHex);
    this.tableBeamMat.color.setHex(primaryHex);
    this.sweepGroup.visible = true;

    for (const [k, tg] of this.themeGroups.entries()) {
      if (k === kind) {
        tg.visible = true;
        for (const ch of tg.children) {
          ch.scale.setScalar(0.001);
        }
      } else {
        tg.visible = false;
      }
    }
    this.activeTheme = kind;

    if (playAudio) {
      this.playSweepSound(!!kind);
    }
  }

  private playSweepSound(entering: boolean) {
    const ctx = this.sound?.ctx;
    const dest = this.sound?.master || ctx?.destination;
    if (!ctx || !dest || this.sound?.enabled === false) return;
    try {
      const now = ctx.currentTime;
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(entering ? 110 : 280, now);
      sub.frequency.exponentialRampToValueAtTime(entering ? 330 : 95, now + 0.95);
      const subG = ctx.createGain();
      subG.gain.setValueAtTime(0.0001, now);
      subG.gain.exponentialRampToValueAtTime(0.16, now + 0.14);
      subG.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
      sub.connect(subG);
      subG.connect(dest);
      sub.start(now);
      sub.stop(now + 1.25);

      const notes = entering ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [783.99, 659.25, 523.25];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.085);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now + idx * 0.085);
        g.gain.exponentialRampToValueAtTime(0.075, now + idx * 0.085 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.085 + 0.52);
        osc.connect(g);
        g.connect(dest);
        osc.start(now + idx * 0.085);
        osc.stop(now + idx * 0.085 + 0.55);
      });
    } catch {
      // ignore WebAudio unlock issues
    }
  }

  public update(dt: number, elapsed: number) {
    const safeDt = Math.min(0.05, Math.max(0, dt));

    const spinBoost = this.transforming ? 5.2 : 1.0;
    this.cubeGroup.position.y = 2.38 + Math.sin(elapsed * 2.1) * 0.14;
    this.cubeGroup.rotation.y += safeDt * 0.72 * spinBoost;
    this.cubeGroup.rotation.x = Math.sin(elapsed * 0.9) * 0.28;
    this.orbitRingA.rotation.z += safeDt * 1.4 * spinBoost;
    this.orbitRingB.rotation.x += safeDt * 1.1 * spinBoost;
    this.tableAuraMat.opacity = 0.56 + Math.sin(elapsed * 3.2) * 0.18;

    if (this.transforming) {
      this.sweepAge += safeDt;
      const p = Math.min(1, this.sweepAge / this.sweepDuration);
      const easeOut = 1 - Math.pow(1 - p, 2.4);
      const waveR = 1.4 + easeOut * 26.5;

      this.sweepTorus.scale.set(waveR, waveR, 1);
      this.sweepCurtain.scale.set(waveR, 1, waveR);
      this.sweepDome.scale.setScalar(waveR * 0.95);

      const fade = p < 0.15 ? p / 0.15 : Math.max(0, 1 - (p - 0.15) / 0.85);
      this.sweepTorusMat.opacity = fade * 0.95;
      this.sweepCurtainMat.opacity = fade * 0.42;
      this.sweepDomeMat.opacity = fade * 0.22;

      if (this.sweepTargetTheme) {
        const tg = this.themeGroups.get(this.sweepTargetTheme);
        if (tg) {
          for (const ch of tg.children) {
            const dist = typeof ch.userData.radialDist === 'number' ? ch.userData.radialDist : 6;
            const localP = THREE.MathUtils.clamp((waveR - dist + 2.5) / 4.5, 0, 1);
            const pop = localP < 0.7 ? (localP / 0.7) * 1.08 : 1.08 - ((localP - 0.7) / 0.3) * 0.08;
            ch.scale.setScalar(Math.max(0.001, pop));
          }
        }
      }

      if (p >= 1) {
        this.transforming = false;
        this.sweepGroup.visible = false;
        if (this.sweepTargetTheme) {
          const tg = this.themeGroups.get(this.sweepTargetTheme);
          if (tg) {
            for (const ch of tg.children) ch.scale.setScalar(1);
          }
        }
      }
    }

    if (this.activeTheme) {
      const orb = this.themeOrbiters.get(this.activeTheme);
      if (orb) {
        orb.rotation.y = elapsed * 0.28;
      }
    }
  }

  public dispose() {
    this.group.parent?.remove(this.group);
    disposeObject3D(this.group, { disposeTextures: true });
    this.themeGroups.clear();
    this.themeOrbiters.clear();
  }
}
