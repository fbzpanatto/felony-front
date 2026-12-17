import type { DriftRun } from '../../src/app/services/challenges/drift-run';
import { ghostHeader, ghostStep, ghostStride } from '../../src/app/services/challenges/ghost-track';

export function trajectory(run: DriftRun, inputs: string): Uint8Array | null {
  const size = ghostHeader + (1 + Math.ceil(inputs.length / ghostStep)) * ghostStride;
  const data = new DataView(new ArrayBuffer(size));
  const car = run.car;
  const position = () => [car.pos.x, car.roadY, car.pos.y].map(v => Math.round(v * 100));
  const last = position();
  data.setUint32(0, inputs.length, true);
  last.forEach((v, i) => data.setInt32(4 + i * 4, v, true));
  let p = ghostHeader;
  const capture = () => {
    position().forEach((v, i) => {
      data.setInt16(p + i * 2, v - last[i], true);
      last[i] = v;
    });
    data.setInt16(p + 6, Math.round(car.angle * 32768 / Math.PI), true);
    data.setInt8(p + 8, Math.round(car.steer * 100));
    data.setInt8(p + 9, Math.round(Math.atan(car.roadGrade) * 256));
    p += ghostStride;
  };
  capture();
  for (const input of inputs) {
    if (run.attempt.result) return null;
    run.tick(input);
    if (run.ticks % ghostStep === 0 || run.ticks === inputs.length) capture();
  }
  return new Uint8Array(data.buffer);
}
