import { RoadSurfaceIndex } from '../real-road/road-surface-index';
import type { BufferGeometry, Color } from 'three';
import { RAIL_OFFSET, type RoadSection } from '../real-road/real-road';
import { railCellKey } from '../real-road/road-rails';
import type { GutterHit } from '../../../models/gutter';

const CELL = 16;

interface Strip {
  a: RoadSection;
  b: RoadSection;
  verge: number;
}

export class TownDeck {
  private readonly cells = new Map<number, Strip[]>();

  /** Without a `verge` the strip ends at its asphalt, and the kerb beside it brings its own gutter. */
  add(a: RoadSection, b: RoadSection, verge = RAIL_OFFSET) {
    const pad = Math.max(a.radius, b.radius) + RAIL_OFFSET;
    const strip = { a, b, verge };
    for (let i = Math.floor((Math.min(a.p.x,b.p.x)-pad)/CELL); i <= (Math.max(a.p.x,b.p.x)+pad)/CELL; i++) {
      for (let j = Math.floor((Math.min(a.p.z,b.p.z)-pad)/CELL); j <= (Math.max(a.p.z,b.p.z)+pad)/CELL; j++) {
        const key = railCellKey(i, j);
        let bucket = this.cells.get(key);
        if (!bucket) this.cells.set(key, bucket = []);
        bucket.push(strip);
      }
    }
  }

  private readonly surfaces: RoadSurfaceIndex[] = [];
  private readonly walks: RoadSurfaceIndex[] = [];

  *addSurface(geometry: BufferGeometry, asphalt: Color) {
    const colors = geometry.getAttribute('color');
    const r = Math.fround(asphalt.r), g = Math.fround(asphalt.g), b = Math.fround(asphalt.b);
    const surface = new RoadSurfaceIndex(geometry.getAttribute('position'), geometry.index!);
    yield* surface.build(i => colors.getX(i) === r && colors.getY(i) === g && colors.getZ(i) === b);
    this.surfaces.push(surface);
    const uv = geometry.getAttribute('uv');
    if (!uv) return;
    // Road mesh UV bands 5–6 and 7–8 are the kerb top and the sidewalk, including driveway slopes.
    const walk = new RoadSurfaceIndex(geometry.getAttribute('position'), geometry.index!);
    yield* walk.build(i => uv.getY(i) >= 5 && uv.getY(i) <= 8);
    this.walks.push(walk);
  }

  pavementY(x: number, z: number, ceiling = Infinity, walk = false): number {
    let y = -Infinity;
    for (const surface of walk ? this.walks : this.surfaces) y = Math.max(y, surface.localHeight(x,z,undefined,ceiling));
    return y;
  }

  height(x: number, z: number, shoulder = RAIL_OFFSET, hit?: GutterHit, contact?: { asphalt: boolean }, ceiling = Infinity) {
    const bucket = this.cells.get(railCellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    let y = -Infinity;
    if (!bucket) return y;
    for (const { a, b, verge } of bucket) {
      const start = (x - a.p.x) * a.tx + (z - a.p.z) * a.tz;
      const end = (x - b.p.x) * b.tx + (z - b.p.z) * b.tz;
      if (start < 0 || end > 0 || start === end) continue;
      const t = start / (start - end);
      const dx = x - a.p.x - (b.p.x - a.p.x) * t;
      const dz = z - a.p.z - (b.p.z - a.p.z) * t;
      const beyond = Math.min(shoulder, verge), radius = a.radius + (b.radius - a.radius) * t + beyond;
      if (dx * dx + dz * dz > radius * radius) continue;
      const level = a.p.y + (b.p.y - a.p.y) * t;
      if (level > ceiling) continue;
      y = Math.max(level, y);
      if (!hit) continue;
      const nx = a.tz + (b.tz-a.tz)*t, nz = -a.tx - (b.tx-a.tx)*t;
      const side = Math.sign(dx*nx + dz*nz);
      const scale = Math.sqrt(nx*nx + nz*nz);
      if (!scale) continue;
      const offset = Math.abs(dx*nx + dz*nz) / (scale * scale) - radius + beyond;
      if (offset <= 0) {
        if (contact) contact.asphalt = true;
        hit.offset = -Infinity;
        return y;
      }
      if (level < y) continue;
      if ((a.gutters ?? 0) & (side < 0 ? 1 : 2)) {
        hit.nx = nx*side / scale;
        hit.nz = nz*side / scale;
        hit.offset = offset;
      } else hit.offset = -Infinity;
    }
    return y;
  }
}
