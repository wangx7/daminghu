import * as THREE from 'three';

interface BubbleEntry {
  text: string;
  age: number;
  duration: number;
}

/**
 * 角色头顶 3D 冒泡聊天气泡（本地主角与任意角色均可复用）：
 * - 发送瞬间弹性缩放冒出 + 微微上浮，支持最多 2 条连发上推堆叠
 * - 5.5s 后平滑淡出消失，无文本时自动隐藏零渲染开销
 */
export class OverheadChatBubble {
  public readonly sprite: THREE.Sprite;
  private entries: BubbleEntry[] = [];
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private tex: THREE.CanvasTexture | null = null;
  private mat: THREE.SpriteMaterial;
  private dirty = false;
  private baseY = 2.95;

  constructor() {
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 192;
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
      depthTest: true,
      depthWrite: false,
      opacity: 1,
    });
    this.sprite = new THREE.Sprite(this.mat);
    this.sprite.scale.set(4.8, 1.8, 1);
    this.sprite.position.set(0, this.baseY, 0);
    this.sprite.visible = false;
    this.sprite.userData.noStaticBatch = true;
  }

  public getActiveMessages(): readonly string[] {
    return this.entries.map((e) => e.text);
  }

  public push(text: string, duration = 5.5) {
    const clean = text.trim().slice(0, 36);
    if (!clean) return;
    this.entries.unshift({ text: clean, age: 0, duration });
    if (this.entries.length > 2) {
      this.entries.length = 2;
    }
    this.dirty = true;
    this.sprite.visible = true;
    this.redraw();
  }

  public clear() {
    this.entries.length = 0;
    this.sprite.visible = false;
  }

  public setBaseHeight(y: number) {
    this.baseY = y;
  }

  public update(dt: number) {
    if (this.entries.length === 0) {
      if (this.sprite.visible) this.sprite.visible = false;
      return;
    }
    const safeDt = Math.min(0.05, Math.max(0, dt));
    let removed = false;
    for (let i = this.entries.length - 1; i >= 0; i--) {
      this.entries[i].age += safeDt;
      if (this.entries[i].age >= this.entries[i].duration) {
        this.entries.splice(i, 1);
        removed = true;
      }
    }
    if (this.entries.length === 0) {
      this.sprite.visible = false;
      return;
    }
    if (removed || this.dirty) {
      this.redraw();
    }

    const newest = this.entries[0];
    // 前 0.24s 弹性缩放冒出（0.4 -> 1.09 -> 1.0）
    let scalePop = 1.0;
    if (newest.age < 0.24) {
      const p = newest.age / 0.24;
      scalePop = p < 0.65 ? 0.4 + (p / 0.65) * 0.69 : 1.09 - ((p - 0.65) / 0.35) * 0.09;
    }
    // 随生命周期柔和上浮 0.45m，最后 0.75s 优雅淡出
    const lift = Math.min(0.45, newest.age * 0.14);
    const remain = newest.duration - newest.age;
    const opacity = remain < 0.75 ? Math.max(0, remain / 0.75) : 1.0;

    this.sprite.visible = true;
    this.sprite.position.y = this.baseY + lift;
    this.sprite.scale.set(4.8 * scalePop, 1.8 * scalePop, 1);
    this.mat.opacity = opacity;
  }

  private drawRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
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
    this.dirty = false;
    if (!this.ctx || !this.canvas || !this.tex) return;
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);

    // 底部主气泡（最新消息，居中带朝下小三角尾标）
    const primary = this.entries[0];
    if (primary) {
      ctx.font = 'bold 26px "PingFang SC", "Microsoft YaHei", sans-serif';
      const padX = 36;
      const bw = Math.min(w - 20, Math.max(126, ctx.measureText(primary.text).width + padX));
      const bh = 54;
      const bx = (w - bw) / 2;
      const by = h - bh - 24;

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = 'rgba(255, 250, 238, 0.96)';
      ctx.strokeStyle = '#d4a24c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      this.drawRoundRect(ctx, bx, by, bw, bh, 22);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // 朝下指向角色头顶的对话尾标
      ctx.fillStyle = 'rgba(255, 250, 238, 0.96)';
      ctx.beginPath();
      ctx.moveTo(w / 2 - 10, by + bh - 1);
      ctx.lineTo(w / 2 + 10, by + bh - 1);
      ctx.lineTo(w / 2, by + bh + 13);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#d4a24c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(w / 2 - 10, by + bh);
      ctx.lineTo(w / 2, by + bh + 13);
      ctx.lineTo(w / 2 + 10, by + bh);
      ctx.stroke();

      ctx.fillStyle = '#251a10';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(primary.text, w / 2, by + bh / 2 + 1, bw - 24);
    }

    // 上方次气泡（连发时旧消息轻淡上推一层）
    const secondary = this.entries[1];
    if (secondary) {
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.font = 'bold 21px "PingFang SC", "Microsoft YaHei", sans-serif';
      const bw = Math.min(w - 44, Math.max(108, ctx.measureText(secondary.text).width + 30));
      const bh = 42;
      const bx = (w - bw) / 2;
      const by = 44;
      ctx.fillStyle = 'rgba(255, 249, 236, 0.92)';
      ctx.strokeStyle = 'rgba(212, 162, 76, 0.78)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      this.drawRoundRect(ctx, bx, by, bw, bh, 18);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#3b2c1d';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(secondary.text, w / 2, by + bh / 2 + 1, bw - 20);
      ctx.restore();
    }

    this.tex.needsUpdate = true;
  }

  public dispose() {
    this.sprite.parent?.remove(this.sprite);
    this.tex?.dispose();
    this.mat.dispose();
  }
}
