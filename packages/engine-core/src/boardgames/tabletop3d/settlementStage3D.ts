import * as THREE from 'three';
import { disposeObject3D } from '../../threeDispose';
import { createSettlementPlaqueTexture } from './tableStatusTextures';
import type { TabletopSettlementSummary } from './types';

const CONFETTI_COLORS = [0xfacc15, 0x22d3ee, 0xf43f5e, 0xa3e635, 0xc084fc, 0xfb923c];

/**
 * 3D 结算舞台：悬浮厚板战报（带金属边框与霓虹描边）+ 旋转水晶奖杯 + 3D 彩纸 + 倒计时能量条。
 * 始终水平朝向镜头，一局结束后展示数秒，由棋桌总控自动结束并返回选局。
 */
export class SettlementStage3D {
  public readonly group = new THREE.Group();
  private plaque: THREE.Mesh | null = null;
  private plaqueMat: THREE.MeshBasicMaterial | null = null;
  private tex: THREE.CanvasTexture | null = null;
  private trophy = new THREE.Group();
  private trophyBody: THREE.Mesh;
  private trophyMat: THREE.MeshStandardMaterial;
  private ringA: THREE.Mesh;
  private bar: THREE.Mesh;
  private barMat: THREE.MeshBasicMaterial;
  private frameMat: THREE.LineBasicMaterial;
  private confetti: Array<{ m: THREE.Mesh; vy: number; spin: THREE.Vector3; baseX: number; baseZ: number }> = [];
  private confettiGroup = new THREE.Group();
  private age = 0;
  private total = 6;
  private win = true;
  private _look = new THREE.Vector3();
  private _wp = new THREE.Vector3();

  constructor() {
    this.group.visible = false;
    this.group.userData.noStaticBatch = true;

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.46, 0.92, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x0b1224, metalness: 0.8, roughness: 0.3 }),
    );
    body.position.z = -0.03;
    this.group.add(body);

    this.frameMat = new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.95 });
    const frameBoxGeo = new THREE.BoxGeometry(1.48, 0.94, 0.07);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(frameBoxGeo), this.frameMat);
    frameBoxGeo.dispose();
    edges.position.z = -0.03;
    this.group.add(edges);

    this.trophyMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: new THREE.Color(0xb45309),
      emissiveIntensity: 0.8,
      roughness: 0.15,
      metalness: 0.9,
      flatShading: true,
    });
    const tg = new THREE.OctahedronGeometry(0.2, 0);
    tg.scale(0.85, 1.5, 0.85);
    this.trophyBody = new THREE.Mesh(tg, this.trophyMat);
    this.ringA = new THREE.Mesh(
      new THREE.TorusGeometry(0.34, 0.012, 6, 48),
      new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending }),
    );
    this.ringA.rotation.x = Math.PI * 0.42;
    this.trophy.add(this.trophyBody, this.ringA);
    this.trophy.position.set(0, 0.86, 0);
    this.group.add(this.trophy);

    this.barMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending });
    this.bar = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.022, 0.02), this.barMat);
    this.bar.position.set(0, -0.5, 0.03);
    this.group.add(this.bar);

    const cGeo = new THREE.BoxGeometry(0.035, 0.02, 0.006);
    const confettiMats = CONFETTI_COLORS.map(
      (color) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }),
    );
    for (let i = 0; i < 54; i++) {
      const m = new THREE.Mesh(cGeo, confettiMats[i % confettiMats.length]);
      this.confettiGroup.add(m);
      this.confetti.push({
        m,
        vy: 0.25 + Math.random() * 0.4,
        spin: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        baseX: (Math.random() - 0.5) * 1.9,
        baseZ: (Math.random() - 0.5) * 0.9,
      });
    }
    this.group.add(this.confettiGroup);
  }

  public get active(): boolean {
    return this.group.visible;
  }

  public show(summary: TabletopSettlementSummary, seconds: number) {
    this.total = seconds;
    this.age = 0;
    this.win = summary.outcome === 'win';
    const accentHex = summary.outcome === 'win' ? 0x22d3ee : summary.outcome === 'draw' ? 0xcbd5e1 : 0xfb7185;
    const accent = `#${accentHex.toString(16).padStart(6, '0')}`;
    this.frameMat.color.setHex(accentHex);
    this.barMat.color.setHex(accentHex);
    this.trophyMat.color.setHex(summary.outcome === 'win' ? 0xfacc15 : summary.outcome === 'draw' ? 0xcbd5e1 : 0x64748b);
    this.trophyMat.emissive.setHex(summary.outcome === 'win' ? 0xb45309 : summary.outcome === 'draw' ? 0x475569 : 0x1e293b);
    this.confettiGroup.visible = summary.outcome === 'win';

    if (this.plaque) {
      this.group.remove(this.plaque);
      this.plaque.geometry.dispose();
    }
    this.tex?.dispose();
    this.tex = createSettlementPlaqueTexture(summary, accent);
    this.plaqueMat?.dispose();
    this.plaqueMat = new THREE.MeshBasicMaterial({
      ...(this.tex ? { map: this.tex } : { color: 0x0b1224 }),
      transparent: true,
      side: THREE.DoubleSide,
    });
    this.plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.9), this.plaqueMat);
    this.plaque.position.z = 0.0;
    this.group.add(this.plaque);
    this.bar.visible = seconds > 0;
    this.group.visible = true;
    this.group.scale.setScalar(0.01);
    for (const c of this.confetti) {
      c.m.position.set(c.baseX, 1.3, c.baseZ);
    }
  }

  public hide() {
    this.group.visible = false;
    if (this.plaque) {
      this.group.remove(this.plaque);
      this.plaque.geometry.dispose();
      this.plaque = null;
    }
    this.tex?.dispose();
    this.tex = null;
    this.plaqueMat?.dispose();
    this.plaqueMat = null;
  }

  /** 返回剩余秒数 */
  public update(dt: number, elapsed: number, camWorld: THREE.Vector3 | null): number {
    if (!this.group.visible) return 0;
    this.age += dt;
    const p = Math.min(1, this.age / 0.55);
    const elastic = p < 0.7 ? (p / 0.7) * 1.1 : 1.1 - ((p - 0.7) / 0.3) * 0.1;
    this.group.scale.setScalar(Math.max(0.01, elastic));

    if (camWorld) {
      this.group.getWorldPosition(this._wp);
      this._look.set(camWorld.x, this._wp.y, camWorld.z);
      this.group.lookAt(this._look);
      this.group.rotateZ(Math.sin(elapsed * 1.3) * 0.015);
    }

    this.trophyBody.rotation.y += dt * 1.8;
    this.ringA.rotation.z += dt * 1.2;
    this.trophy.position.y = 0.86 + Math.sin(elapsed * 2.4) * 0.025;

    const left = this.total > 0 ? Math.max(0, this.total - this.age) : 1;
    if (this.total > 0) {
      const k = left / this.total;
      this.bar.scale.x = Math.max(0.001, k);
      this.bar.position.x = -0.65 * (1 - k);
    }

    if (this.win && this.confettiGroup.visible) {
      for (const c of this.confetti) {
        c.m.position.y -= c.vy * dt;
        c.m.position.x += Math.sin(elapsed * 2 + c.baseZ * 7) * dt * 0.08;
        if (c.m.position.y < -0.45) c.m.position.y = 1.35;
        c.m.rotation.x += c.spin.x * dt;
        c.m.rotation.y += c.spin.y * dt;
        c.m.rotation.z += c.spin.z * dt;
      }
    }
    return left;
  }

  public dispose() {
    this.hide();
    disposeObject3D(this.group, { disposeTextures: true });
    this.group.parent?.remove(this.group);
  }
}
