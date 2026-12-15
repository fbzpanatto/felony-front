import * as THREE from 'three';
import { railCellKey } from '../real-road/road-rails';

const CELL = 16;
interface Edge { x: number; z: number; dx: number; dz: number; inv: number; walkable: boolean }

export class TownBarriers {
  private readonly grid = new Map<number, Edge[]>();

  add(x: number, z: number, u: number, w: number, walkable = false) {
    const dx = u - x, dz = w - z;
    if (dx * dx + dz * dz < 1e-10) return;
    const edge = { x, z, dx, dz, walkable, inv: 1 / (dx * dx + dz * dz) };
    for (let i = Math.floor((Math.min(x, u) - 3) / CELL); i <= (Math.max(x, u) + 3) / CELL; i++) {
      for (let j = Math.floor((Math.min(z, w) - 3) / CELL); j <= (Math.max(z, w) + 3) / CELL; j++) {
        const k = railCellKey(i, j);
        let bucket = this.grid.get(k);
        if (!bucket) this.grid.set(k, bucket = []);
        bucket.push(edge);
      }
    }
  }

  push(x: number, z: number, radius: number, out: THREE.Vector2, solidOnly = false): number {
    const bucket = this.grid.get(railCellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!bucket) return 0;
    let best = radius * radius;
    for (const e of bucket) {
      if (solidOnly && e.walkable) continue;
      const rx = x - e.x, rz = z - e.z;
      const t = THREE.MathUtils.clamp((rx * e.dx + rz * e.dz) * e.inv, 0, 1);
      const dx = rx - t * e.dx, dz = rz - t * e.dz;
      const d = dx * dx + dz * dz;
      if (d >= best) continue;
      best = d;
      if (d < 1e-12) out.set(-e.dz, e.dx);
      else out.set(dx, dz);
    }
    if (best === radius * radius) return 0;
    out.normalize();
    return radius - Math.sqrt(best);
  }
}
