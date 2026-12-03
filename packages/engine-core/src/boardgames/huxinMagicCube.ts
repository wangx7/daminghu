import * as THREE from 'three';
import { BOARD_GAME_CATALOG, BOARD_GAME_MAP, type BoardGameKind } from '@daminghu/shared';

interface FaceSpec {
  kind: BoardGameKind;
  normal: THREE.Vector3;
  rotEuler: THREE.Euler;
  bgInner: string;
  bgOuter: string;
  trimHex: number;
  icon: string;
  label: string;
  sub: string;
}

const FACE_SPECS: FaceSpec[] = [
  {
    kind: 'jungle',
    normal: new THREE.Vector3(0, 0, 1),
    rotEuler: new THREE.Euler(0, 0, 0),
    bgInner: '#065f46',
    bgOuter: '#022c22',
    trimHex: 0x4ade80,
    icon: '🦁',
    label: '狮虎兽',
    sub: '斗兽棋',
  },
  {
    kind: 'xiangqi',
    normal: new THREE.Vector3(1, 0, 0),
    rotEuler: new THREE.Euler(0, Math.PI / 2, 0),
    bgInner: '#7f1d1d',
    bgOuter: '#3b0a0a',
    trimHex: 0xf87171,
    icon: '♟️',
    label: '象棋',
    sub: '楚河汉界',
  },
  {
    kind: 'gomoku',
    normal: new THREE.Vector3(0, 0, -1),
    rotEuler: new THREE.Euler(0, Math.PI, 0),
    bgInner: '#334155',
    bgOuter: '#0f172a',
    trimHex: 0xf8fafc,
    icon: '⚫',
    label: '五子棋',
    sub: '星夜水墨',
  },
  {
    kind: 'checkers',
    normal: new THREE.Vector3(-1, 0, 0),
    rotEuler: new THREE.Euler(0, -Math.PI / 2, 0),
    bgInner: '#581c87',
    bgOuter: '#1e1b4b',
    trimHex: 0xc084fc,
    icon: '⭐',
    label: '跳棋',
    sub: '六芒星阵',
  },
  {
    kind: 'doudizhu',
    normal: new THREE.Vector3(0, 1, 0),
    rotEuler: new THREE.Euler(-Math.PI / 2, 0, 0),
    bgInner: '#92400e',
    bgOuter: '#451a03',
    trimHex: 0xfbbf24,
    icon: '🃏',
    label: '斗地主',
    sub: '金殿狂欢',
  },
  {
    kind: 'mahjong',
    normal: new THREE.Vector3(0, -1, 0),
    rotEuler: new THREE.Euler(Math.PI / 2, 0, 0),
    bgInner: '#0f766e',
    bgOuter: '#042f2e',
    trimHex: 0x34d399,
    icon: '🀄',
    label: '麻将',
    sub: '国标136张',
  },
];

function makeSculptedFaceTexture(spec: FaceSpec): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 深邃宝石渐变底板 + 魔方 3×3 机械凹槽纹理
  const grad = ctx.createRadialGradient(112, 102, 16, 128, 128, 152);
  grad.addColorStop(0, spec.bgInner);
  grad.addColorStop(1, spec.bgOuter);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // 3×3 机械魔方切线暗纹
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.lineWidth = 4;
  for (const p of [86, 170]) {
    ctx.beginPath();
    ctx.moveTo(p, 14);
    ctx.lineTo(p, 242);
    ctx.moveTo(14, p);
    ctx.lineTo(242, p);
    ctx.stroke();
  }

  // 外圈精细发光内框
  const hexStr = `#${spec.trimHex.toString(16).padStart(6, '0')}`;
  ctx.strokeStyle = hexStr;
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, 232, 232);

  // 内圆浮雕徽章底盘
  const medGrad = ctx.createRadialGradient(118, 96, 10, 128, 114, 78);
  medGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  medGrad.addColorStop(1, 'rgba(10, 15, 28, 0.62)');
  ctx.fillStyle = medGrad;
  ctx.beginPath();
  ctx.arc(128, 114, 76, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 4;
  ctx.stroke();

  // 图标 + 烫金大字 + 副标
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '76px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  ctx.fillText(spec.icon, 128, 106);

  ctx.fillStyle = '#fffbeb';
  ctx.font = '900 38px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(spec.label, 128, 212, 206);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 精雕立体国风科幻「3D 万象星核魔方」：
 * - 多层真实 3D 机械结构：核心悬浮发光星核 + 12 根深曜石倒角骨架梁 + 8 颗凸起鎏金角甲 + 6 块内凹宝石晶面 + 凸起圆环徽章 + 3×3 机械刻槽 + 双星轨金属仪环与 6 颗浮游晶簇！
 * - 支持全向 360° 丝滑手指/鼠标自由拖拽旋球 + 惯性甩转 + 实时朝向自动高亮正对晶面！
 */
export class HuxinMagicCube {
  public readonly root = new THREE.Group();
  public readonly interactiveMeshes: THREE.Object3D[] = [];

  private bodyRig = new THREE.Group();
  private coreCrystal: THREE.Mesh;
  private coreMat: THREE.MeshStandardMaterial;
  private orbitRingA: THREE.Mesh;
  private orbitRingB: THREE.Mesh;
  private ringMatA: THREE.MeshStandardMaterial;
  private ringMatB: THREE.MeshStandardMaterial;
  private shardOrbit = new THREE.Group();
  private faceGlowMats = new Map<BoardGameKind, THREE.MeshBasicMaterial>();

  // 360° 自由拖拽四元数 + 甩转角速度惯性
  private currentQuat = new THREE.Quaternion();
  private targetQuat = new THREE.Quaternion();
  private autoAligning = true;
  private velYaw = 0;
  private velPitch = 0;
  private manualSpinCooldown = 0;

  private _tmpAxisY = new THREE.Vector3(0, 1, 0);
  private _tmpAxisX = new THREE.Vector3(1, 0, 0);
  private _tmpDeltaQ = new THREE.Quaternion();
  private _tmpN = new THREE.Vector3();
  private _frontDir = new THREE.Vector3(0, 0.22, 1).normalize();

  constructor() {
    this.root.name = 'huxin_magic_cube_root';
    this.root.add(this.bodyRig);

    const obsidianMat = new THREE.MeshStandardMaterial({
      color: 0x161d2e,
      roughness: 0.28,
      metalness: 0.72,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf4c44e,
      emissive: new THREE.Color(0x92400e),
      emissiveIntensity: 0.22,
      roughness: 0.22,
      metalness: 0.85,
    });

    // 1. 中心悬浮发光能量星核（透过魔方缝隙隐约透出科幻纵深！）
    this.coreMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 1.4,
      roughness: 0.15,
      metalness: 0.3,
    });
    this.coreCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), this.coreMat);
    this.bodyRig.add(this.coreCrystal);

    // 内部深色核壳（防止从缝隙直接看到背面晶面穿帮，同时留出立体阴影凹槽）
    const innerCoreBox = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.84, 0.84), obsidianMat);
    this.bodyRig.add(innerCoreBox);

    // 2. 12 根真实立体倒角金属棱梁（彻底告别简陋三角线框！）
    const beamLen = 1.06;
    const beamThick = 0.085;
    const beamGeoX = new THREE.BoxGeometry(beamLen, beamThick, beamThick);
    const beamGeoY = new THREE.BoxGeometry(beamThick, beamLen, beamThick);
    const beamGeoZ = new THREE.BoxGeometry(beamThick, beamThick, beamLen);
    const edgeOff = 0.51;
    for (const a of [-edgeOff, edgeOff]) {
      for (const b of [-edgeOff, edgeOff]) {
        const bx = new THREE.Mesh(beamGeoX, obsidianMat);
        bx.position.set(0, a, b);
        const by = new THREE.Mesh(beamGeoY, obsidianMat);
        by.position.set(a, 0, b);
        const bz = new THREE.Mesh(beamGeoZ, obsidianMat);
        bz.position.set(a, b, 0);
        this.bodyRig.add(bx, by, bz);
      }
    }

    // 3. 8 颗凸起雕金角甲 + 微光星钻铆钉（强烈 3D 高光轮廓！）
    const cornerGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    const capOff = 0.52;
    for (const sx of [-capOff, capOff]) {
      for (const sy of [-capOff, capOff]) {
        for (const sz of [-capOff, capOff]) {
          const cap = new THREE.Mesh(cornerGeo, goldMat);
          cap.position.set(sx, sy, sz);
          this.bodyRig.add(cap);
        }
      }
    }

    // 4. 6 个多层立体凸雕宝石晶面（内凹金属框 + 宝石主面 + 外凸金边浮雕徽章 + 4 颗发亮能量钉）
    const plateGeo = new THREE.BoxGeometry(0.84, 0.84, 0.07);
    const rimRingGeo = new THREE.TorusGeometry(0.32, 0.022, 8, 28);
    const rivetGeo = new THREE.BoxGeometry(0.055, 0.055, 0.045);

    for (const spec of FACE_SPECS) {
      const faceHolder = new THREE.Group();
      faceHolder.position.copy(spec.normal).multiplyScalar(0.5);
      faceHolder.rotation.copy(spec.rotEuler);

      const tex = makeSculptedFaceTexture(spec);
      const faceFrontMat = new THREE.MeshStandardMaterial({
        ...(tex ? { map: tex } : { color: spec.trimHex }),
        emissive: new THREE.Color(spec.trimHex),
        emissiveIntensity: 0.14,
        roughness: 0.24,
        metalness: 0.28,
      });

      const plate = new THREE.Mesh(plateGeo, [
        obsidianMat,
        obsidianMat,
        obsidianMat,
        obsidianMat,
        faceFrontMat,
        obsidianMat,
      ]);
      plate.userData.cubeGameKind = spec.kind;
      faceHolder.add(plate);
      this.interactiveMeshes.push(plate);

      // 外凸 3D 鎏金圆环徽章框（转圈时产生真实视差立体感！）
      const medallionRim = new THREE.Mesh(rimRingGeo, goldMat);
      medallionRim.position.set(0, 0.04, 0.042);
      medallionRim.userData.cubeGameKind = spec.kind;
      faceHolder.add(medallionRim);
      this.interactiveMeshes.push(medallionRim);

      // 每面 4 颗凸起发光能量钉
      const glowMat = new THREE.MeshBasicMaterial({
        color: spec.trimHex,
        transparent: true,
        opacity: 0.72,
      });
      this.faceGlowMats.set(spec.kind, glowMat);
      for (const [rx, ry] of [[-0.34, -0.34], [0.34, -0.34], [-0.34, 0.34], [0.34, 0.34]]) {
        const rivet = new THREE.Mesh(rivetGeo, glowMat);
        rivet.position.set(rx, ry, 0.044);
        faceHolder.add(rivet);
      }

      this.bodyRig.add(faceHolder);
    }

    // 5. 精致金属星轨双仪环 + 6 颗环绕浮游晶簇（彻底升级金属质感与层次感！）
    this.ringMatA = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.55,
      roughness: 0.2,
      metalness: 0.82,
    });
    this.ringMatB = new THREE.MeshStandardMaterial({
      color: 0xf4c44e,
      emissive: new THREE.Color(0xb45309),
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.88,
    });
    this.orbitRingA = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.022, 8, 48), this.ringMatA);
    this.orbitRingB = new THREE.Mesh(new THREE.TorusGeometry(1.24, 0.018, 8, 48), this.ringMatB);
    this.orbitRingA.rotation.set(Math.PI * 0.36, 0.2, 0);
    this.orbitRingB.rotation.set(-Math.PI * 0.28, Math.PI * 0.32, 0);
    this.root.add(this.orbitRingA, this.orbitRingB);

    const shardGeo = new THREE.OctahedronGeometry(0.065, 0);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const g = BOARD_GAME_CATALOG[i];
      const sm = new THREE.MeshBasicMaterial({ color: g.sweepColor });
      const sh = new THREE.Mesh(shardGeo, sm);
      sh.position.set(Math.cos(ang) * 1.15, Math.sin(ang * 2) * 0.26, Math.sin(ang) * 1.15);
      this.shardOrbit.add(sh);
    }
    this.root.add(this.shardOrbit);

    // 初始展示英雄 3/4 立体倾角（同时露出正/右/顶三面，第一眼就立体感拉满！）
    this.alignToGame('jungle', true);
  }

  /** 将指定玩法对应的晶面丝滑旋正至略带 3/4 立体倾角的英雄展示朝向 */
  public alignToGame(kind: BoardGameKind, immediate = false) {
    const spec = FACE_SPECS.find((f) => f.kind === kind) ?? FACE_SPECS[0];
    // 基础朝向：把 spec.normal 旋转到 +Z，再叠加优雅 3/4 立体微倾（露出邻面与金角！）
    const baseQ = new THREE.Quaternion().setFromUnitVectors(spec.normal, new THREE.Vector3(0, 0, 1));
    const heroTilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.24, -0.34, 0, 'YXZ'));
    this.targetQuat.copy(heroTilt).multiply(baseQ);
    this.autoAligning = true;
    this.velYaw = 0;
    this.velPitch = 0;
    this.manualSpinCooldown = 0;

    if (immediate) {
      this.currentQuat.copy(this.targetQuat);
      this.bodyRig.quaternion.copy(this.currentQuat);
    }

    const meta = BOARD_GAME_MAP[kind];
    this.coreMat.color.setHex(meta.sweepColor);
    this.coreMat.emissive.setHex(meta.sweepColor);
    this.ringMatA.color.setHex(meta.sweepColor);
    this.ringMatA.emissive.setHex(meta.sweepColor);
  }

  /** 鼠标/手指拖拽直接 360° 自由旋转 3D 魔方（并记录甩转角速度惯性！） */
  public dragRotate(deltaX: number, deltaY: number): BoardGameKind {
    this.autoAligning = false;
    this.manualSpinCooldown = 1.6;
    const rotY = deltaX * 0.0115;
    const rotX = deltaY * 0.0115;

    this._tmpDeltaQ.setFromAxisAngle(this._tmpAxisY, rotY);
    this.currentQuat.premultiply(this._tmpDeltaQ);
    this._tmpDeltaQ.setFromAxisAngle(this._tmpAxisX, rotX);
    this.currentQuat.premultiply(this._tmpDeltaQ);
    this.currentQuat.normalize();
    this.bodyRig.quaternion.copy(this.currentQuat);

    // 赋予丝滑甩转惯性
    this.velYaw = THREE.MathUtils.clamp(rotY * 45, -10, 10);
    this.velPitch = THREE.MathUtils.clamp(rotX * 45, -10, 10);

    return this.getFrontFacingGame();
  }

  /** 计算当前最朝向玩家的魔方晶面对应的游戏 */
  public getFrontFacingGame(): BoardGameKind {
    let bestKind: BoardGameKind = 'jungle';
    let bestDot = -Infinity;
    for (const spec of FACE_SPECS) {
      this._tmpN.copy(spec.normal).applyQuaternion(this.currentQuat);
      const d = this._tmpN.dot(this._frontDir);
      if (d > bestDot) {
        bestDot = d;
        bestKind = spec.kind;
      }
    }
    return bestKind;
  }

  public update(
    dt: number,
    elapsed: number,
    mode: 'idle' | 'cube' | 'transforming',
    onAutoFocusChanged?: (kind: BoardGameKind) => void,
    currentSelected?: BoardGameKind,
  ) {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    const spinBoost = mode === 'transforming' ? 6.5 : 1.0;

    // 柔和悬浮上下呼吸
    this.root.position.y = 1.18 + Math.sin(elapsed * 2.1) * 0.1;
    this.coreCrystal.rotation.y += safeDt * 1.9 * spinBoost;
    this.coreCrystal.rotation.x += safeDt * 1.2 * spinBoost;

    this.orbitRingA.rotation.z += safeDt * 1.15 * spinBoost;
    this.orbitRingB.rotation.x += safeDt * 0.92 * spinBoost;
    this.shardOrbit.rotation.y -= safeDt * 0.85 * spinBoost;

    if (mode === 'transforming') {
      // 变身期间高速炫目旋转
      this._tmpDeltaQ.setFromAxisAngle(this._tmpAxisY, safeDt * 5.8);
      this.currentQuat.premultiply(this._tmpDeltaQ);
      this._tmpDeltaQ.setFromAxisAngle(this._tmpAxisX, safeDt * 3.1);
      this.currentQuat.premultiply(this._tmpDeltaQ);
      this.currentQuat.normalize();
      this.bodyRig.quaternion.copy(this.currentQuat);
    } else if (mode === 'idle') {
      // 未入座时在湖心亭优雅立体自转
      this._tmpDeltaQ.setFromAxisAngle(this._tmpAxisY, safeDt * 0.62);
      this.currentQuat.premultiply(this._tmpDeltaQ);
      this._tmpDeltaQ.setFromAxisAngle(this._tmpAxisX, Math.sin(elapsed * 0.7) * safeDt * 0.22);
      this.currentQuat.premultiply(this._tmpDeltaQ);
      this.currentQuat.normalize();
      this.bodyRig.quaternion.copy(this.currentQuat);
    } else {
      // 入座选局态：支持 360° 惯性甩转，或点选芯片后丝滑对准英雄 3/4 立体面
      if (this.autoAligning) {
        const k = 1 - Math.exp(-8.5 * safeDt);
        this.currentQuat.slerp(this.targetQuat, k);
        this.bodyRig.quaternion.copy(this.currentQuat);
      } else {
        const speed = Math.hypot(this.velYaw, this.velPitch);
        if (speed > 0.02) {
          this._tmpDeltaQ.setFromAxisAngle(this._tmpAxisY, this.velYaw * safeDt);
          this.currentQuat.premultiply(this._tmpDeltaQ);
          this._tmpDeltaQ.setFromAxisAngle(this._tmpAxisX, this.velPitch * safeDt);
          this.currentQuat.premultiply(this._tmpDeltaQ);
          this.currentQuat.normalize();
          this.bodyRig.quaternion.copy(this.currentQuat);

          const damp = Math.exp(-4.2 * safeDt);
          this.velYaw *= damp;
          this.velPitch *= damp;

          const front = this.getFrontFacingGame();
          if (currentSelected && front !== currentSelected) {
            const meta = BOARD_GAME_MAP[front];
            this.coreMat.color.setHex(meta.sweepColor);
            this.coreMat.emissive.setHex(meta.sweepColor);
            this.ringMatA.color.setHex(meta.sweepColor);
            this.ringMatA.emissive.setHex(meta.sweepColor);
            onAutoFocusChanged?.(front);
          }
        } else if (this.manualSpinCooldown > 0) {
          this.manualSpinCooldown = Math.max(0, this.manualSpinCooldown - safeDt);
        }
      }
    }

    // 当前高亮晶面铆钉呼吸闪烁
    for (const [k, m] of this.faceGlowMats.entries()) {
      m.opacity = k === currentSelected ? 0.85 + Math.sin(elapsed * 5.2) * 0.15 : 0.42;
    }
  }
}
