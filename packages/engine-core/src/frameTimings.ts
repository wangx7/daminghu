export class FrameTimings {
  private intervals = new Float32Array(60);
  private sortedIntervals = new Float32Array(this.intervals.length);
  private cursor = 0;
  private previousAt: number | null = null;
  private sum = 0;
  private count = 0;

  get sampleCount() {
    return this.count;
  }

  get averageMs() {
    return this.count > 0 ? this.sum / this.count : 1000 / 60;
  }

  record(now: number) {
    const previousAt = this.previousAt;
    this.previousAt = now;
    if (previousAt === null) return;
    const duration = now - previousAt;
    if (duration <= 0.5 || duration >= 500) return;

    this.sum -= this.intervals[this.cursor];
    this.intervals[this.cursor] = duration;
    this.sum += this.intervals[this.cursor];
    this.cursor = (this.cursor + 1) % this.intervals.length;
    this.count = Math.min(this.count + 1, this.intervals.length);
  }

  resetSampleClock() {
    this.previousAt = null;
  }

  getP95Ms() {
    if (this.count === 0) return this.averageMs;
    const sorted = this.sortedIntervals.subarray(0, this.count);
    sorted.set(this.intervals.subarray(0, this.count));
    sorted.sort();
    return sorted[Math.ceil(this.count * 0.95) - 1];
  }
}
