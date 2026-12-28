import { hash2 } from '../../../models/utils';
import type { RoadSection } from './real-road';

/** Height of the worn ground above the graded road, at a distance along it and a signed offset from its axis. */
export type RoadRelief = (meters: number, side: number) => number;

export interface ReliefStage { jump: number; vila: number[]; confurco: number[] }

const RUT = .85, PIT_CELL = 8, BUMP_LENGTH = 2.4;

const ramp = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mound = (d: number, width: number) => {
  const t = 1 - (d / width) ** 2;
  return t > 0 ? t * t : 0;
};

/** Smooth value noise in [-1, 1]. */
export function groundNoise(x: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(z), u = ramp(0, 1, x - i), v = ramp(0, 1, z - j);
  const near = hash2(i, j) * (1 - u) + hash2(i + 1, j) * u;
  const far = hash2(i, j + 1) * (1 - u) + hash2(i + 1, j + 1) * u;
  return 2 * (near * (1 - v) + far * v) - 1;
}

/** Braking zones and bends, 0 to 1, one value per metre. */
function wear(sections: readonly RoadSection[]): Float64Array {
  const last = sections.length - 1;
  const turn = (i: number, j: number) => {
    const a = sections[Math.min(last, Math.max(0, i))], b = sections[Math.min(last, j)];
    return Math.abs(Math.atan2(a.tz * b.tx - a.tx * b.tz, a.tx * b.tx + a.tz * b.tz));
  };
  const worn = new Float64Array(Math.ceil(sections[last].meters) + 2);
  for (let i = 0; i <= last; i++) {
    const m = Math.floor(sections[i].meters);
    worn[m] = Math.max(worn[m], ramp(.3, .85, turn(i + 10, i + 34)), .8 * ramp(.2, .6, turn(i - 7, i + 7)));
  }
  for (let k = 1; k < worn.length; k++) worn[k] = Math.max(worn[k], worn[k - 1] - .1);
  for (let k = worn.length - 2; k >= 0; k--) worn[k] = Math.max(worn[k], worn[k + 1] - .1);
  return worn;
}

export function rallyRelief(sections: readonly RoadSection[], stage: ReliefStage, vergeWidth: number): RoadRelief {
  const worn = wear(sections), finish = sections[sections.length - 1].meters, radius = sections[0].radius;
  const outside = (m: number, from: number, to: number, fade: number) => 1 - ramp(from - fade, from, m) * (1 - ramp(to, to + fade, m));
  // The start, the finish, the tarmac and the jump keep their graded surface.
  const graded = (m: number) => ramp(4, 24, m) * (1 - ramp(finish - 24, finish - 4, m))
    * outside(m, stage.vila[0] - 1, stage.vila[1] + 1, 8) * outside(m, stage.confurco[0] - 1, stage.confurco[1] + 1, 8)
    * outside(m, stage.jump - 45, stage.jump + 45, 15);

  function pits(m: number, side: number, stress: number): number {
    let depth = 0;
    const cell = Math.floor(m / PIT_CELL);
    for (let k = cell - 1; k <= cell + 1; k++) {
      if (hash2(k, 911) > .22 + .4 * stress) continue;
      const reach = .65 + .45 * hash2(k, 77);
      const along = m - (k + hash2(k, 313)) * PIT_CELL, across = side - 4.4 * (hash2(k, 151) - .5);
      depth = Math.max(depth, (.03 + .035 * hash2(k, 29)) * mound(Math.hypot(along, across), reach));
    }
    return depth;
  }

  return (m, side) => {
    const across = Math.abs(side), edge = radius + vergeWidth;
    if (across >= edge) return 0;
    const calm = graded(m);
    if (!calm) return 0;
    if (across > radius) {
      const ditch = .1 * ramp(-.35, .25, groundNoise(m / 23, 40 + Math.sign(side))) * mound(across - radius - 1.25, .8);
      const tussock = .05 * groundNoise(m / 1.9, side / .8) + .035 * groundNoise(m / 6, side / 2 + 60);
      return calm * (tussock - ditch) * ramp(0, .4, across - radius) * ramp(0, .4, edge - across);
    }
    const index = Math.max(0, Math.min(worn.length - 2, Math.floor(m))), t = m - index;
    const stress = worn[index] * (1 - t) + worn[index + 1] * t;
    const wander = .24 * groundNoise(m / 26, 7);
    const rut = (.018 + .024 * stress + .01 * groundNoise(m / 17, 19))
      * Math.max(mound(side - RUT - wander, .52), mound(side + RUT - wander, .52));
    const swell = .024 * groundNoise(m / 6.5, side / 2.4) + .012 * groundNoise(m / 2.3, side / 1.2 + 90);
    const bumps = .018 * stress * Math.sin(2 * Math.PI * m / BUMP_LENGTH + .5 * side) * ramp(.1, .6, stress);
    const berm = .04 * (.6 + .4 * groundNoise(m / 4, Math.sign(side) * 30)) * mound(across - radius + .6, .55);
    return calm * (swell + bumps + berm - rut - pits(m, side, stress)) * (1 - ramp(radius - .35, radius, across));
  };
}
