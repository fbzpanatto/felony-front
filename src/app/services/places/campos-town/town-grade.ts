import { railCellKey } from '../real-road/road-rails';
import type { TownPack } from './town-pack';

const STEP = 2;

// A world-aligned quadratic spline keeps the grade continuous across tile boundaries.
export class TownGrade {
  private readonly levels = new Map<number, number>();

  constructor(private readonly pack: TownPack) {}

  private row(i: number, j: number, t: number) {
    const a = this.node(i-1,j), b = this.node(i,j), c = this.node(i+1,j);
    return b + .5 * ((a-b)*(.5-t)**2 + (c-b)*(.5+t)**2);
  }

  private node(i: number, j: number) {
    const key = railCellKey(i,j);
    let y = this.levels.get(key);
    if (y === undefined) {
      y = this.pack.streetLevel(i*STEP,j*STEP);
      if (this.levels.size >= 65536) this.levels.clear();
      this.levels.set(key,y);
    }
    return y;
  }

  readonly at = (x: number, z: number): number => {
    const i = Math.round(x/STEP), j = Math.round(z/STEP);
    const u = x/STEP-i, v = z/STEP-j;
    const a = this.row(i,j-1,u), b = this.row(i,j,u), c = this.row(i,j+1,u);
    return b + .5 * ((a-b)*(.5-v)**2 + (c-b)*(.5+v)**2);
  };
}
