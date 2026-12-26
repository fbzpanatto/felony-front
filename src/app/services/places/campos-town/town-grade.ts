import { MathUtils } from 'three';
import { railCellKey } from '../real-road/road-rails';
import type { TownPack } from './town-pack';

const STEP = 2;

// A world-aligned quadratic spline keeps the grade continuous across tile boundaries.
export class TownGrade {
  private readonly levels = new Float64Array(256 * 256);
  private readonly tags = new Float64Array(256 * 256).fill(NaN);
  private readonly recent = new Float64Array(4096 * 4).fill(NaN);

  constructor(private readonly pack: TownPack) {}

  private row(i: number, j: number, t: number) {
    const a = this.node(i-1,j), b = this.node(i,j), c = this.node(i+1,j);
    return b + .5 * ((a-b)*(.5-t)**2 + (c-b)*(.5+t)**2);
  }

  private node(i: number, j: number) {
    const key = railCellKey(i,j);
    const slot = ((i & 255) << 8) | (j & 255);
    if (this.tags[slot] !== key) {
      this.levels[slot] = this.pack.streetLevel(i*STEP,j*STEP);
      this.tags[slot] = key;
    }
    return this.levels[slot];
  }

  /** With `near`, the height of the street that runs at about that height: the grid cannot hold a step between two streets. */
  readonly at = (x: number, z: number, near = NaN): number => {
    if (Number.isNaN(near) || this.pack.campos) return this.blended(x,z);
    // Neighbouring strips and faces share their vertices, so most lookups repeat a recent one.
    const slot = (Math.imul(x*1024, 73856093) ^ Math.imul(z*1024, 19349663)) >>> 20 << 2, last = this.recent;
    if (last[slot] === x && last[slot+1] === z && last[slot+2] === near) return last[slot+3];
    const [own, all, guests] = this.pack.levels(x,z,near), bent = Math.max(Math.abs(own - all), guests);
    const y = bent > .1 ? own : MathUtils.lerp(this.blended(x,z), own, bent / .1);
    last[slot] = x;
    last[slot+1] = z;
    last[slot+2] = near;
    return last[slot+3] = y;
  };

  private readonly blended = (x: number, z: number): number => {
    const i = Math.round(x/STEP), j = Math.round(z/STEP);
    const u = x/STEP-i, v = z/STEP-j;
    const a = this.row(i,j-1,u), b = this.row(i,j,u), c = this.row(i,j+1,u);
    return b + .5 * ((a-b)*(.5-v)**2 + (c-b)*(.5+v)**2);
  };
}
