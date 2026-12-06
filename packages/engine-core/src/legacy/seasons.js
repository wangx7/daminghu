// 四季天气粒子系统（复用 vox.js 的 Bits 方块粒子池）
// 春：粉色花瓣与轻舞柳絮 | 夏：夜色流萤 | 秋：金黄银杏与红枫落叶 | 冬：漫天体素飘雪
import { Bits, hash } from './voxel/vox.js';

export function detectCurrentSeason(date = new Date()) {
  const month = date.getMonth() + 1;
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  if (month >= 9 && month <= 11) return 'autumn';
  return 'winter';
}

export class SeasonWeather {
  /**
   * @param {any} scene
   * @param {string} [initialSeason]
   */
  constructor(scene, initialSeason = detectCurrentSeason()) {
    this.scene = scene;
    this.count = 420;
    this.bits = new Bits(this.count);
    scene.add(this.bits.mesh);
    this.season = initialSeason || detectCurrentSeason();

    // 预生成粒子局部种子偏移（始终跟随团团周边 75m×36m 空间循环）
    this.particles = [];
    for (let i = 0; i < this.count; i++) {
      this.particles.push({
        ox: (hash(i, 1, 7) - 0.5) * 90,
        oy: hash(i, 2, 7) * 34,
        oz: (hash(i, 3, 7) - 0.5) * 90,
        spd: 0.7 + hash(i, 4, 7) * 1.4,
        ph: hash(i, 5, 7) * Math.PI * 2,
        cIdx: Math.floor(hash(i, 6, 7) * 3),
      });
    }
  }

  setSeason(season) {
    this.season = season;
  }

  update(t, playerPos, nightFactor) {
    this.bits.begin();
    const s = this.season;
    const px = playerPos.x, py = playerPos.y || 0, pz = playerPos.z;

    if (s === 'summer' && nightFactor < 0.35) {
      // 盛夏白天保持通透，不放过多粒子
      this.bits.end();
      return;
    }

    // 高空飞行时平滑淡出低空萤火虫与林间花瓣/落叶，避免高空俯瞰出现脚下局部粒子团
    let altFade = 1.0;
    if (s === 'summer') {
      if (py >= 26) {
        this.bits.end();
        return;
      }
      if (py > 14) altFade = 1.0 - (py - 14) / 12;
    } else if (s === 'spring' || s === 'autumn') {
      if (py >= 38) {
        this.bits.end();
        return;
      }
      if (py > 24) altFade = 1.0 - (py - 24) / 14;
    }

    // 世界坐标取模环绕：粒子锚定在真实世界空间中，飞机高速掠过时自然向后划过，绝不跟着飞机在脚下跑
    const wrapAxis = (worldCoord, center, span) => {
      const half = span * 0.5;
      return center + ((((worldCoord - center + half) % span) + span) % span) - half;
    };

    for (let i = 0; i < this.count; i++) {
      const p = this.particles[i];
      if (s === 'spring') {
        if (i > 220) break;
        const y = ((p.oy - t * 1.4 * p.spd) % 30 + 30) % 30 + 1;
        const x = wrapAxis(p.ox + Math.sin(t * 0.9 + p.ph) * 4.5 + t * 0.45, px, 90);
        const z = wrapAxis(p.oz + Math.cos(t * 0.7 + p.ph) * 4.5, pz, 90);
        const col = p.cIdx === 0 ? 0xffb7cc : (p.cIdx === 1 ? 0xffe0ea : 0xffffff);
        this.bits.add(x, y, z, 0.24 * altFade, col, 1.0, t * 2 + p.ph, 0.1);
      } else if (s === 'summer') {
        // 夏夜萤火虫（在荷塘与垂柳低空闪烁，世界坐标锚定）
        if (i > 140) break;
        const y = 1.5 + (p.oy % 9) + Math.sin(t * 2.1 + p.ph) * 0.9;
        const x = wrapAxis(p.ox * 0.8 + Math.sin(t * 0.6 + p.ph) * 3, px, 72);
        const z = wrapAxis(p.oz * 0.8 + Math.cos(t * 0.5 + p.ph) * 3, pz, 72);
        const pulse = 0.7 + 0.6 * Math.sin(t * 4.2 + p.ph);
        this.bits.add(x, y, z, 0.22 * altFade, 0xd8ff66, 1.6 * pulse, t + p.ph);
      } else if (s === 'autumn') {
        if (i > 240) break;
        const y = ((p.oy - t * 2.1 * p.spd) % 30 + 30) % 30 + 1;
        const x = wrapAxis(p.ox + Math.sin(t * 1.1 + p.ph) * 5 + t * 0.6, px, 90);
        const z = wrapAxis(p.oz + Math.cos(t * 0.8 + p.ph) * 3, pz, 90);
        const col = p.cIdx === 0 ? 0xf5b82e : (p.cIdx === 1 ? 0xe05a2b : 0xffd24d);
        this.bits.add(x, y, z, 0.3 * altFade, col, 1.0, t * 2.6 + p.ph, 0.08);
      } else if (s === 'winter') {
        const yCenter = Math.max(17.5, py);
        const y = Math.max(0.5, wrapAxis(p.oy - t * 3.4 * p.spd, yCenter, 34));
        const x = wrapAxis(p.ox + Math.sin(t * 0.8 + p.ph) * 3.2 + t * 0.5, px, 90);
        const z = wrapAxis(p.oz + Math.cos(t * 0.6 + p.ph) * 2.5, pz, 90);
        this.bits.add(x, y, z, 0.26, 0xf2f8ff, 1.1, t + p.ph);
      }
    }
    this.bits.end();
  }

  dispose() {
    this.scene.remove(this.bits.mesh);
    this.bits.mesh.geometry.dispose();
    this.bits.mesh.material.dispose();
    this.particles.length = 0;
  }
}
