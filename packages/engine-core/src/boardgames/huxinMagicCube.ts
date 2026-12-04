import * as THREE from 'three';
import { BOARD_GAME_CATALOG, BOARD_GAME_MAP, type BoardGameKind } from '@daminghu/shared';

interface GemVisual {
  kind: BoardGameKind;
  holder: THREE.Group;
  body: THREE.Mesh;
  halo: THREE.Mesh;
  label: THREE.Sprite | null;
  baseAngle: number;
}

function makeGemLabelTexture(kind: BoardGameKind): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const meta = BOARD_GAME_MAP[kind];
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const hex = `#${meta.sweepColor.toString(16).padStart(6, '0')}`;

  // 科技全息胶囊
  const r = 46;
  ctx.beginPath();
  ctx.moveTo(18 + r, 14);
  ctx.lineTo(302 - r, 14);
  ctx.arc(302 - r, 64, 50, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(18 + r, 114);
  ctx.arc(18 + r, 64, 50, Math.PI / 2, (Math.PI * 3) / 2);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, 0, 320, 0);
  g.addColorStop(0, 'rgba(8, 15, 32, 0.88)');
  g.addColorStop(1, 'rgba(15, 30, 56, 0.88)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = hex;
  ctx.shadowColor = hex;
  ctx.shadowBlur = 14;
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = '58px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  ctx.fillText(meta.icon, 44, 68);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 46px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(meta.shortName, 124, 68, 170);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 「万象晶核」选局中枢（致敬王者荣耀水晶的科幻 3D 造型）：
 * - 中央悬浮高耸的双锥棱面能量水晶 + 内核光心 + 垂直光柱 + 三道符文星环 + 浮游碎晶
 * - 每款游戏化作一颗发光晶石，沿倾斜光环环绕水晶旋转；拖拽拨动光环、转到正前方即选中，点击晶石直接开局
 * - API 与旧魔方保持一致（alignToGame / dragRotate / getFrontFacingGame / update / interactiveMeshes）
 */
export class HuxinMagicCube {
  public readonly root = new THREE.Group();
  public readonly interactiveMeshes: THREE.Object3D[] = [];

  private crystalRig = new THREE.Group();
  private crystalBody: THREE.Mesh;
  private crystalMat: THREE.MeshStandardMaterial;
  private coreMesh: THREE.Mesh;
  private coreMat: THREE.MeshBasicMaterial;
  private edgeMat: THREE.LineBasicMaterial;
  private beamMat: THREE.MeshBasicMaterial;
  private runeRings: THREE.Mesh[] = [];
  private runeMats: THREE.MeshBasicMaterial[] = [];
  private floorRingMat: THREE.MeshBasicMaterial;
  private shards = new THREE.Group();
  private gemRing = new THREE.Group();
  private gems: GemVisual[] = [];
  private tint = new THREE.Color(0x38bdf8);

  private ringYaw = 0;
  private targetYaw = 0;
  private velYaw = 0;
  private autoAligning = true;
  private manualSpinCooldown = 0;
  private lastFront: BoardGameKind = 'jungle';

  private static readonly RING_R = 1.12;

  constructor() {
    this.root.name = 'huxin_magic_cube_root';

    // ===== 1. 中央能量水晶（棱面双锥） =====
    this.crystalMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: new THREE.Color(0x0ea5e9),
      emissiveIntensity: 0.9,
      roughness: 0.06,
      metalness: 0.25,
      transparent: true,
      opacity: 0.82,
      flatShading: true,
    });
    const bodyGeo = new THREE.OctahedronGeometry(0.46, 0);
    bodyGeo.scale(0.78, 1.55, 0.78);
    this.crystalBody = new THREE.Mesh(bodyGeo, this.crystalMat);
    this.crystalRig.add(this.crystalBody);

    this.edgeMat = new THREE.LineBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.85 });
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo), this.edgeMat);
    edges.scale.setScalar(1.002);
    this.crystalRig.add(edges);

    // 外层稍大的半透明辉壳（制造晶体“厚度”）
    const shellMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide,
    });
    const shell = new THREE.Mesh(bodyGeo, shellMat);
    shell.scale.setScalar(1.14);
    this.crystalRig.add(shell);
    this.runeMats.push(shellMat);

    this.coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
    });
    const coreGeo = new THREE.OctahedronGeometry(0.17, 0);
    coreGeo.scale(0.9, 1.4, 0.9);
    this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
    this.crystalRig.add(this.coreMesh);

    // 水晶托座：悬浮金属三爪 + 底盘
    const metal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.85 });
    const gold = new THREE.MeshStandardMaterial({
      color: 0xf4c44e,
      emissive: new THREE.Color(0x92400e),
      emissiveIntensity: 0.25,
      roughness: 0.22,
      metalness: 0.88,
    });
    const claw = new THREE.ConeGeometry(0.06, 0.34, 4);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const c = new THREE.Mesh(claw, gold);
      c.position.set(Math.cos(a) * 0.24, -0.78, Math.sin(a) * 0.24);
      c.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
      this.crystalRig.add(c);
    }
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.38, 0.06, 6), metal);
    plate.position.y = -0.98;
    const plateRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.018, 6, 24).rotateX(Math.PI / 2), gold);
    plateRing.position.y = -0.95;
    this.crystalRig.add(plate, plateRing);
    this.crystalRig.position.y = 0.12;
    this.root.add(this.crystalRig);

    // ===== 2. 垂直光柱 + 地面法阵环 =====
    this.beamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.34, 2.2, 16, 1, true), this.beamMat);
    beam.position.y = -0.1;
    this.root.add(beam);

    this.floorRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const floor = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.42, 64).rotateX(-Math.PI / 2), this.floorRingMat);
    floor.position.y = -1.14;
    const floorInner = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.46, 48).rotateX(-Math.PI / 2), this.floorRingMat);
    floorInner.position.y = -1.13;
    this.root.add(floor, floorInner);

    // ===== 3. 三道符文星环（不同倾角） =====
    const ringSpecs: Array<[number, number, number]> = [
      [0.78, Math.PI * 0.5, 0],
      [0.94, Math.PI * 0.32, 0.6],
      [0.62, Math.PI * 0.68, -0.5],
    ];
    ringSpecs.forEach(([rad, rx, rz], idx) => {
      const mat = new THREE.MeshBasicMaterial({
        color: idx === 1 ? 0xfde68a : 0x7dd3fc,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.012, 6, 72), mat);
      ring.rotation.set(rx, 0, rz);
      this.crystalRig.add(ring);
      this.runeRings.push(ring);
      this.runeMats.push(mat);
    });

    // ===== 4. 浮游碎晶 =====
    const shardGeo = new THREE.TetrahedronGeometry(0.06, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const m = new THREE.Mesh(
        shardGeo,
        new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending }),
      );
      m.position.set(Math.cos(a) * 0.62, Math.sin(a * 3) * 0.55, Math.sin(a) * 0.62);
      m.rotation.set(a, a * 2, 0);
      this.shards.add(m);
    }
    this.crystalRig.add(this.shards);

    // ===== 5. 游戏晶石光环（倾斜环绕，转到正前方即选中） =====
    this.gemRing.position.y = -0.28;
    this.gemRing.rotation.x = 0.26;
    this.root.add(this.gemRing);

    const bodyGemGeo = new THREE.OctahedronGeometry(0.1, 0);
    bodyGemGeo.scale(0.82, 1.5, 0.82);
    const haloGeo = new THREE.RingGeometry(0.15, 0.185, 28);
    const hitGeo = new THREE.SphereGeometry(0.22, 8, 6);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const games = BOARD_GAME_CATALOG;
    games.forEach((g, i) => {
      const angle = (i / games.length) * Math.PI * 2;
      const holder = new THREE.Group();
      holder.position.set(Math.sin(angle) * HuxinMagicCube.RING_R, 0, Math.cos(angle) * HuxinMagicCube.RING_R);
      const mat = new THREE.MeshStandardMaterial({
        color: g.sweepColor,
        emissive: new THREE.Color(g.sweepColor),
        emissiveIntensity: 0.65,
        roughness: 0.1,
        metalness: 0.3,
        transparent: true,
        opacity: 0.93,
        flatShading: true,
      });
      const body = new THREE.Mesh(bodyGemGeo, mat);
      body.userData.cubeGameKind = g.id;
      holder.add(body);
      this.interactiveMeshes.push(body);

      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.userData.cubeGameKind = g.id;
      holder.add(hit);
      this.interactiveMeshes.push(hit);

      const halo = new THREE.Mesh(
        haloGeo,
        new THREE.MeshBasicMaterial({
          color: g.sweepColor,
          transparent: true,
          opacity: 0.6,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = -0.17;
      holder.add(halo);

      let label: THREE.Sprite | null = null;
      const tex = makeGemLabelTexture(g.id);
      if (tex) {
        label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
        label.scale.set(0.5, 0.2, 1);
        label.position.y = 0.3;
        label.userData.cubeGameKind = g.id;
        holder.add(label);
        this.interactiveMeshes.push(label);
      }
      this.gemRing.add(holder);
      this.gems.push({ kind: g.id, holder, body, halo, label, baseAngle: angle });
    });

    this.alignToGame('jungle', true);
  }

  private applyTint(hex: number) {
    this.tint.setHex(hex);
    this.crystalMat.color.copy(this.tint).lerp(new THREE.Color(0xffffff), 0.35);
    this.crystalMat.emissive.copy(this.tint);
    this.beamMat.color.copy(this.tint);
    this.floorRingMat.color.copy(this.tint);
    this.runeMats[0].color.copy(this.tint);
    this.runeMats[1].color.copy(this.tint).lerp(new THREE.Color(0xffffff), 0.4);
    this.runeMats[3]?.color.copy(this.tint).lerp(new THREE.Color(0xffffff), 0.4);
  }

  private gemAngleFor(kind: BoardGameKind): number {
    const g = this.gems.find((x) => x.kind === kind) ?? this.gems[0];
    return g.baseAngle;
  }

  /** 将指定玩法的晶石转到正前方 */
  public alignToGame(kind: BoardGameKind, immediate = false) {
    // 晶石 holder 位置 (sin(a), cos(a))，ringYaw 使其转到 +Z：a + ringYaw = 0 (mod 2π)
    const a = this.gemAngleFor(kind);
    let target = -a;
    // 取离当前最近的等价角，避免来回绕圈
    const twoPi = Math.PI * 2;
    target += Math.round((this.ringYaw - target) / twoPi) * twoPi;
    this.targetYaw = target;
    this.autoAligning = true;
    this.velYaw = 0;
    this.manualSpinCooldown = 0;
    if (immediate) {
      this.ringYaw = target;
      this.gemRing.rotation.y = this.ringYaw;
    }
    this.lastFront = kind;
    this.applyTint(BOARD_GAME_MAP[kind].sweepColor);
  }

  /** 拖拽拨动光环（带惯性），返回当前正前方晶石对应游戏 */
  public dragRotate(deltaX: number, _deltaY: number): BoardGameKind {
    this.autoAligning = false;
    this.manualSpinCooldown = 0.28;
    const d = deltaX * 0.012;
    this.ringYaw += d;
    this.velYaw = THREE.MathUtils.clamp(d * 50, -9, 9);
    this.gemRing.rotation.y = this.ringYaw;
    return this.getFrontFacingGame();
  }

  public getFrontFacingGame(): BoardGameKind {
    let best = this.gems[0];
    let bestZ = -Infinity;
    for (const g of this.gems) {
      const z = Math.cos(g.baseAngle + this.ringYaw);
      if (z > bestZ) {
        bestZ = z;
        best = g;
      }
    }
    return best.kind;
  }

  public update(
    dt: number,
    elapsed: number,
    mode: 'idle' | 'cube' | 'transforming',
    onAutoFocusChanged?: (kind: BoardGameKind) => void,
    currentSelected?: BoardGameKind,
  ) {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    const boost = mode === 'transforming' ? 6 : 1;

    // 悬浮呼吸 + 水晶自转
    this.root.position.y = 1.5 + Math.sin(elapsed * 1.7) * 0.07;
    this.crystalBody.rotation.y += safeDt * 0.7 * boost;
    this.coreMesh.rotation.y -= safeDt * 1.8 * boost;
    this.coreMat.opacity = 0.75 + Math.sin(elapsed * 3.2) * 0.2;
    this.edgeMat.opacity = 0.65 + Math.sin(elapsed * 2.4) * 0.25;
    this.beamMat.opacity = (0.16 + Math.sin(elapsed * 2.6) * 0.06) * (mode === 'transforming' ? 2.2 : 1);
    this.floorRingMat.opacity = 0.45 + Math.sin(elapsed * 3.0) * 0.15;
    this.runeRings[0].rotation.z += safeDt * 0.9 * boost;
    this.runeRings[1].rotation.y += safeDt * 0.6 * boost;
    this.runeRings[2].rotation.x -= safeDt * 0.8 * boost;
    this.shards.rotation.y += safeDt * 0.9 * boost;
    this.shards.rotation.x = Math.sin(elapsed * 0.8) * 0.25;
    // 水晶本身随选中游戏微微“呼吸变大”
    const pulse = 1 + Math.sin(elapsed * 2.2) * 0.025;
    this.crystalBody.scale.setScalar(pulse);

    if (mode === 'transforming') {
      this.ringYaw += safeDt * 6.0;
      this.gemRing.rotation.y = this.ringYaw;
      this.autoAligning = false;
    } else if (mode === 'idle') {
      this.ringYaw += safeDt * 0.45;
      this.gemRing.rotation.y = this.ringYaw;
    } else if (this.autoAligning) {
      const k = 1 - Math.exp(-8 * safeDt);
      this.ringYaw += (this.targetYaw - this.ringYaw) * k;
      this.gemRing.rotation.y = this.ringYaw;
    } else if (this.manualSpinCooldown > 0) {
      this.manualSpinCooldown = Math.max(0, this.manualSpinCooldown - safeDt);
      if (this.manualSpinCooldown === 0 && Math.abs(this.velYaw) < 1.0) {
        this.velYaw = 0;
        this.snapToNearest(onAutoFocusChanged);
      }
    } else if (Math.abs(this.velYaw) > 0.05) {
      this.ringYaw += this.velYaw * safeDt;
      this.velYaw *= Math.exp(-3.6 * safeDt);
      this.gemRing.rotation.y = this.ringYaw;
      const front = this.getFrontFacingGame();
      if (currentSelected && front !== currentSelected) {
        this.applyTint(BOARD_GAME_MAP[front].sweepColor);
        this.lastFront = front;
        onAutoFocusChanged?.(front);
      }
      if (Math.abs(this.velYaw) <= 0.9) {
        this.velYaw = 0;
        this.snapToNearest(onAutoFocusChanged);
      }
    } else {
      this.snapToNearest(onAutoFocusChanged);
    }

    // 晶石：选中放大并加亮，背面平滑淡隐避免标签重叠遮挡
    for (const g of this.gems) {
      const front = Math.cos(g.baseAngle + this.ringYaw);
      const isSel = g.kind === currentSelected;
      const targetScale = isSel ? 1.42 : 0.76 + Math.max(0, front) * 0.28;
      const s = g.holder.scale.x + (targetScale - g.holder.scale.x) * Math.min(1, safeDt * 10);
      g.holder.scale.setScalar(s);
      g.body.rotation.y += safeDt * (isSel ? 2.6 : 1.2);
      g.body.position.y = Math.sin(elapsed * 2.2 + g.baseAngle * 3) * 0.025;
      const mat = g.body.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = isSel ? 1.08 + Math.sin(elapsed * 5) * 0.2 : 0.32 + Math.max(0, front) * 0.25;
      mat.opacity = isSel ? 0.96 : THREE.MathUtils.clamp(0.42 + (front + 1) * 0.26, 0.35, 0.9);
      (g.halo.material as THREE.MeshBasicMaterial).opacity = isSel ? 0.92 : Math.max(0.12, (front + 0.4) * 0.36);
      if (g.label) {
        const labelAlpha = isSel ? 1 : THREE.MathUtils.clamp((front + 0.15) * 0.8, 0, 0.68);
        g.label.material.opacity = labelAlpha;
        g.label.visible = labelAlpha > 0.06;
      }
    }
  }

  private snapToNearest(onAutoFocusChanged?: (kind: BoardGameKind) => void) {
    const front = this.getFrontFacingGame();
    this.alignToGame(front, false);
    onAutoFocusChanged?.(front);
  }
}
