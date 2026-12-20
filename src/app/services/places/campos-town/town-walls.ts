import type { RealRoad } from '../real-road/real-road';
import * as THREE from 'three';
import { railCellKey } from '../real-road/road-rails';

const CELL = 16;
const LEVEL_BAND = 3;
interface Edge { x: number; z: number; dx: number; dz: number; inv: number; walkable: boolean | 'crossing'; top: number; endTop: number }

export class TownBarriers {
  private readonly grid = new Map<number, Edge[]>();

  static fromRoad(route: RealRoad, start = 0): TownBarriers {
    const rails = new TownBarriers();
    for (let i = start; i < route.rails.length; i++) {
      const beam = route.sections[i].layout.structure === 'road';
      for (const r of route.rails[i]) rails.add(r.x, r.z, r.x + r.dx, r.z + r.dz, beam);
    }
    return rails;
  }

  collide(pos: { x: number; y: number }, radius: number, out: THREE.Vector2): boolean {
    return resolveBarrier(this, pos, radius, out);
  }

  add(x: number, z: number, u: number, w: number, walkable: Edge['walkable'] = false, top = NaN, endTop = top) {
    const dx = u - x, dz = w - z;
    if (dx * dx + dz * dz < 1e-10) return;
    const edge = { x, z, dx, dz, walkable, top, endTop, inv: 1 / (dx * dx + dz * dz) };
    for (let i = Math.floor((Math.min(x, u) - 3) / CELL); i <= (Math.max(x, u) + 3) / CELL; i++) {
      for (let j = Math.floor((Math.min(z, w) - 3) / CELL); j <= (Math.max(z, w) + 3) / CELL; j++) {
        const k = railCellKey(i, j);
        let bucket = this.grid.get(k);
        if (!bucket) this.grid.set(k, bucket = []);
        bucket.push(edge);
      }
    }
  }

  /** With a finite `level`, kerbs more than LEVEL_BAND above or below it belong to another deck and are skipped. */
  push(x: number, z: number, radius: number, out: THREE.Vector2, filter: boolean | 'foot' = false, hit?: { top: number }, level = NaN): number {
    const bucket = this.grid.get(railCellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!bucket) return 0;
    let best = radius * radius;
    for (const e of bucket) {
      if (filter === true && e.walkable) continue;
      if (filter === 'foot' && e.walkable === 'crossing') continue;
      if (Math.abs(THREE.MathUtils.lerp(e.top, e.endTop, .5) - level) > LEVEL_BAND) continue;
      const rx = x - e.x, rz = z - e.z;
      const t = THREE.MathUtils.clamp((rx * e.dx + rz * e.dz) * e.inv, 0, 1);
      const dx = rx - t * e.dx, dz = rz - t * e.dz;
      const d = dx * dx + dz * dz;
      if (d >= best) continue;
      best = d;
      if (hit) hit.top = THREE.MathUtils.lerp(e.top,e.endTop,t);
      if (d < 1e-12) out.set(-e.dz, e.dx);
      else out.set(dx, dz);
    }
    if (best === radius * radius) return 0;
    out.normalize();
    return radius - Math.sqrt(best);
  }
}

interface BarrierField {
  push(x: number, z: number, radius: number, out: THREE.Vector2): number;
}

export function resolveBarrier(field: BarrierField, pos: { x: number; y: number }, radius: number, out: THREE.Vector2): boolean {
  const x = pos.x, z = pos.y;
  // At an inside bend the first correction can still overlap the next face.
  for (let pass = 0; pass < 4; pass++) {
    const depth = field.push(pos.x, pos.y, radius, out);
    if (depth <= 1e-7) break;
    pos.x += out.x * depth;
    pos.y += out.y * depth;
  }
  if (pos.x === x && pos.y === z) return false;
  out.set(pos.x - x, pos.y - z).normalize();
  return true;
}
