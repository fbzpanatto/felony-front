import { splitInputs, type DriftRun } from '../../src/app/services/challenges/drift-run';
import { ghostHeader, ghostStep, ghostStride } from '../../src/app/services/challenges/ghost-track';

type Pose = readonly number[];

const attemptStep = (run: DriftRun) => (input: string) => {
  if (run.attempt.result) return false;
  run.tick(input);
  return true;
};

function pose({ car }: DriftRun): Pose {
  return [car.pos.x, car.roadY, car.pos.y].map(v => Math.round(v * 100)).concat(Math.round(car.angle * 32768 / Math.PI),
    Math.round(car.steer * 100), Math.round(Math.atan(car.roadGrade) * 256));
}

/** The car pose before the first input and after each one; null when `step` refuses an input. */
export function replayPoses(run: DriftRun, inputs: string, step = attemptStep(run)): Pose[] | null {
  const poses = [pose(run)];
  for (const input of splitInputs(inputs)) {
    if (!step(input)) return null;
    poses.push(pose(run));
  }
  return poses;
}

/** Ghost of ticks `from`..`to`: an absolute start, then one delta frame every `ghostStep` ticks and at the end. */
export function encodeGhost(poses: readonly Pose[], from: number, to: number): Uint8Array {
  const ticks = to - from;
  const data = new DataView(new ArrayBuffer(ghostHeader + (1 + Math.ceil(ticks / ghostStep)) * ghostStride));
  const last = poses[from].slice(0, 3);
  data.setUint32(0, ticks, true);
  last.forEach((v, i) => data.setInt32(4 + i * 4, v, true));
  let p = ghostHeader;
  for (let t = 0; t <= ticks; t++) {
    if (t && t % ghostStep && t !== ticks) continue;
    const [x, y, z, angle, steer, grade] = poses[from + t];
    [x, y, z].forEach((v, i) => {
      data.setInt16(p + i * 2, v - last[i], true);
      last[i] = v;
    });
    data.setInt16(p + 6, angle, true);
    data.setInt8(p + 8, steer);
    data.setInt8(p + 9, grade);
    p += ghostStride;
  }
  return new Uint8Array(data.buffer);
}

export function trajectory(run: DriftRun, inputs: string): Uint8Array | null {
  const poses = replayPoses(run, inputs);
  return poses && encodeGhost(poses, 0, poses.length - 1);
}
