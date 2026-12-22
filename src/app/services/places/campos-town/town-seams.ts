import { MathUtils } from 'three';

type Level = (x: number, z: number, near: number) => number;
/** A road that comes from another pack: `host` draws it up to this line at height `y`, and it climbs `slope` per metre from there. */
export interface Seam { x: number; y: number; z: number; tx: number; tz: number; slope: number; radius: number; host: Level }

const CELL = 20;
const EASE = 16;
const key = (i: number, j: number) => (i + 2048) * 4096 + j;

/** Where a road changes level its asphalt starts at the height the other pack drew there, and eases to its own. */
export class TownSeams {
  private readonly cells = new Map<number, Seam[]>();

  add(seam: Seam): void {
    const u = Math.floor(seam.x/CELL), v = Math.floor(seam.z/CELL);
    for (let i = u-2; i <= u+2; i++) for (let j = v-2; j <= v+2; j++) this.cells.set(key(i,j), [...this.cells.get(key(i,j)) ?? [], seam]);
  }

  /** What to add at a point to the `own` height of a road that runs at about height `near`. */
  rise(x: number, z: number, near: number, own: Level): number {
    const seams = this.cells.get(key(Math.floor(x/CELL), Math.floor(z/CELL)));
    if (!seams) return 0;
    let sum = 0, weight = 0, most = 0;
    for (const s of seams) {
      const u = x - s.x, v = z - s.z, along = u*s.tx + v*s.tz, level = near - s.slope*along;
      const share = (1 - MathUtils.smoothstep(Math.abs(along),0,EASE)) * (1 - MathUtils.smoothstep(Math.abs(u*s.tz - v*s.tx) - s.radius,2,6))
        * (1 - MathUtils.smoothstep(Math.abs(level - s.y),1,2.5));
      if (!share) continue;
      const px = x - along*s.tx, pz = z - along*s.tz, w = share / (.05 + along*along);
      sum += w * (s.host(px,pz,level) - own(px,pz,level));
      weight += w;
      most = Math.max(most,share);
    }
    return weight && most * sum/weight;
  }
}
