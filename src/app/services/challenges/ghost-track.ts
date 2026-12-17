export const ghostStride = 10;
export const ghostHeader = 16;
export const ghostStep = 3;

export class GhostTrack {
  private readonly frames: Float32Array;
  readonly ticks: number;

  constructor(buffer: ArrayBuffer, timeMs: number) {
    const view = new DataView(buffer);
    this.ticks = view.getUint32(0, true);
    const count = Math.ceil(this.ticks / ghostStep) + 1;
    if (!this.ticks || this.ticks >= 36000 || Math.round(this.ticks * 1000 / 60) !== timeMs ||
        buffer.byteLength !== ghostHeader + count * ghostStride) throw Error('Invalid ghost');
    const frames = this.frames = new Float32Array(count * 6);
    let x = view.getInt32(4, true), y = view.getInt32(8, true), z = view.getInt32(12, true);
    for (let i = 0, p = ghostHeader; i < frames.length; i += 6, p += ghostStride) {
      x += view.getInt16(p, true);
      y += view.getInt16(p + 2, true);
      z += view.getInt16(p + 4, true);
      frames[i] = x / 100;
      frames[i + 1] = y / 100;
      frames[i + 2] = z / 100;
      frames[i + 3] = view.getInt16(p + 6, true) * Math.PI / 32768;
      frames[i + 4] = view.getInt8(p + 8) / 100;
      frames[i + 5] = view.getInt8(p + 9) / 256;
    }
  }

  sample(tick: number, pose: Float32Array): void {
    const a = this.frames;
    const index = Math.min(Math.floor(tick / ghostStep), a.length / 6 - 2);
    const start = index * ghostStep;
    const t = Math.min(1, (tick - start) / Math.min(ghostStep, this.ticks - start));
    for (let n = 0; n < 6; n++) {
      const i = index * 6 + n;
      let delta = a[i + 6] - a[i];
      if (n === 3 && Math.abs(delta) > Math.PI) delta -= Math.sign(delta) * 2 * Math.PI;
      pose[n] = a[i] + t * delta;
    }
  }
}
