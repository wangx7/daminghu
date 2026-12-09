import * as THREE from 'three';
import type { TeamId } from '@daminghu/shared';
import { createPlatformCanvas } from './platformAdapter';

/**
 * 角色头顶 3D 昵称 + 血条名牌（本地主角与对战 AI 共用）：
 * - 对战模式下统一在角色头顶展示阵营昵称与实时血条
 * - 仅在昵称、阵营或血量发生变化时重绘画布，静止帧零 CPU/纹理开销
 */
export class OverheadNameplate {
  public readonly sprite: THREE.Sprite;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private tex: THREE.CanvasTexture | null = null;
  private mat: THREE.SpriteMaterial;
  private baseY = 2.85;
  private lastName = '';
  private lastTeam: TeamId = 'none';
  private lastHp = -1;
  private lastMaxHp = -1;

  constructor() {
    const canvas = createPlatformCanvas(384, 108);
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        this.canvas = canvas;
        this.ctx = ctx;
        this.tex = new THREE.CanvasTexture(canvas);
        this.tex.colorSpace = THREE.SRGBColorSpace;
      }
    }
    this.mat = new THREE.SpriteMaterial({
      ...(this.tex ? { map: this.tex } : {}),
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.sprite = new THREE.Sprite(this.mat);
    this.sprite.scale.set(4.1, 1.15, 1);
    this.sprite.position.set(0, this.baseY, 0);
    this.sprite.visible = false;
    this.sprite.renderOrder = 20;
    this.sprite.userData.noStaticBatch = true;
  }

  public setVisible(visible: boolean) {
    this.sprite.visible = visible;
  }

  public setBaseHeight(y: number) {
    this.baseY = y;
    this.sprite.position.y = y;
  }

  public updateState(name: string, team: TeamId, hp: number, maxHp: number) {
    const safeName = name.trim() || '团团';
    const safeMaxHp = Math.max(1, Math.round(maxHp));
    const safeHp = Math.max(0, Math.min(safeMaxHp, Math.round(hp)));
    if (
      safeName === this.lastName &&
      team === this.lastTeam &&
      safeHp === this.lastHp &&
      safeMaxHp === this.lastMaxHp
    ) {
      return;
    }
    this.lastName = safeName;
    this.lastTeam = team;
    this.lastHp = safeHp;
    this.lastMaxHp = safeMaxHp;
    this.redraw();
  }

  private drawRoundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ) {
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  private redraw() {
    if (!this.ctx || !this.canvas || !this.tex) return;
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);

    const hasTeamWord = this.lastName.includes('红队') || this.lastName.includes('蓝队');
    const prefix =
      hasTeamWord
        ? ''
        : this.lastTeam === 'red'
          ? '红 · '
          : this.lastTeam === 'blue'
            ? '蓝 · '
            : '';
    const displayName = `${prefix}${this.lastName}`;

    // 1. 阵营色昵称胶囊
    const badgeBg =
      this.lastTeam === 'red'
        ? 'rgba(220, 38, 38, 0.92)'
        : this.lastTeam === 'blue'
          ? 'rgba(37, 99, 235, 0.92)'
          : 'rgba(15, 23, 42, 0.86)';
    const badgeBorder =
      this.lastTeam === 'red'
        ? '#fecaca'
        : this.lastTeam === 'blue'
          ? '#bfdbfe'
          : '#fde68a';

    ctx.font = 'bold 24px "PingFang SC", "Microsoft YaHei", sans-serif';
    const nw = Math.min(w - 24, Math.max(132, ctx.measureText(displayName).width + 32));
    const nh = 40;
    const nx = (w - nw) / 2;
    const ny = 12;

    ctx.fillStyle = badgeBg;
    ctx.strokeStyle = badgeBorder;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    this.drawRoundRect(ctx, nx, ny, nw, nh, 13);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(displayName, w / 2, ny + nh / 2 + 1, nw - 18);

    // 2. 昵称下方高对比血条
    const barW = 190;
    const barH = 18;
    const barX = (w - barW) / 2;
    const barY = ny + nh + 12;
    const ratio = Math.max(0, Math.min(1, this.lastHp / Math.max(1, this.lastMaxHp)));

    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    this.drawRoundRect(ctx, barX, barY, barW, barH, 7);
    ctx.fill();
    ctx.stroke();

    const innerW = (barW - 6) * ratio;
    if (innerW > 0.5) {
      const fillColor = ratio > 0.5 ? '#22c55e' : ratio > 0.25 ? '#f59e0b' : '#ef4444';
      ctx.fillStyle = fillColor;
      ctx.beginPath();
      this.drawRoundRect(ctx, barX + 3, barY + 3, Math.max(4, innerW), barH - 6, 4);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fillRect(barX + 4, barY + 3.5, Math.max(2, innerW - 2), 3.5);
    }

    this.tex.needsUpdate = true;
  }

  public dispose() {
    this.sprite.parent?.remove(this.sprite);
    this.tex?.dispose();
    this.mat.dispose();
  }
}
