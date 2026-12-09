export class RenderCadence {
  private nextFrameAt = -Infinity;
  private intervalMs = 0;

  shouldRender(now: number, intervalMs: number): boolean {
    this.nextFrameAt += intervalMs - this.intervalMs;
    this.intervalMs = intervalMs;
    if (now + 0.5 < this.nextFrameAt) return false;

    // 保留刷新节奏的余量，兼容与目标帧率不整除的高刷屏；掉帧后从当前帧重新计时。
    const scheduledAt = now - this.nextFrameAt >= intervalMs ? now : this.nextFrameAt;
    this.nextFrameAt = scheduledAt + intervalMs;
    return true;
  }
}
