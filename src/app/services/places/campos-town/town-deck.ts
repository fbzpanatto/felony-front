import { RAIL_OFFSET, type RoadSection } from '../real-road/real-road';
import { railCellKey } from '../real-road/road-rails';
import type { GutterHit } from '../../../models/gutter';

const CELL = 16;

interface Strip {
  a: RoadSection;
  b: RoadSection;
}

function triangleHeight(x: number, z: number, base: RoadSection, tip: RoadSection, side: number) {
  const dx = tip.p.x + side * tip.tz * tip.radius - base.p.x;
  const dz = tip.p.z - side * tip.tx * tip.radius - base.p.z;
  const distance = dx * base.tx + dz * base.tz;
  if (Math.abs(distance) < 1e-8) return -Infinity;
  const t = ((x - base.p.x) * base.tx + (z - base.p.z) * base.tz) / distance;
  if (t < 0 || t > 1) return -Infinity;
  const lateral = (x - base.p.x - dx*t) * base.tz - (z - base.p.z - dz*t) * base.tx;
  if (Math.abs(lateral) > base.radius * (1-t) + 1e-6) return -Infinity;
  return base.p.y + (tip.p.y - base.p.y) * t;
}

export class DeckContact {
  sum = 0;
  weight = 0;
  top = -Infinity;
  asphalt = false;

  reset() {
    this.sum = this.weight = 0;
    this.top = -Infinity;
    this.asphalt = false;
  }

  get height() { return this.weight > 0 ? this.sum / this.weight : this.top; }
}

export class TownDeck {
  private readonly cells = new Map<number, Strip[]>();

  add(a: RoadSection, b: RoadSection) {
    const pad = Math.max(a.radius, b.radius) + RAIL_OFFSET;
    const strip = { a, b };
    for (let i = Math.floor((Math.min(a.p.x,b.p.x)-pad)/CELL); i <= (Math.max(a.p.x,b.p.x)+pad)/CELL; i++) {
      for (let j = Math.floor((Math.min(a.p.z,b.p.z)-pad)/CELL); j <= (Math.max(a.p.z,b.p.z)+pad)/CELL; j++) {
        const key = railCellKey(i, j);
        let bucket = this.cells.get(key);
        if (!bucket) this.cells.set(key, bucket = []);
        bucket.push(strip);
      }
    }
  }

  pavementY(x: number, z: number): number {
    const bucket = this.cells.get(railCellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!bucket) return -Infinity;
    let y = -Infinity;
    // Match the asphalt diagonal in road-mesh, even on a banked junction.
    for (const { a, b } of bucket) {
      y = Math.max(y, triangleHeight(x,z,a,b,-1), triangleHeight(x,z,b,a,1));
    }
    return y;
  }

  height(x: number, z: number, shoulder = RAIL_OFFSET, hit?: GutterHit, contact?: DeckContact) {
    const bucket = this.cells.get(railCellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    let y = -Infinity;
    if (!bucket) return y;
    for (const { a, b } of bucket) {
      const start = (x - a.p.x) * a.tx + (z - a.p.z) * a.tz;
      const end = (x - b.p.x) * b.tx + (z - b.p.z) * b.tz;
      if (start < 0 || end > 0 || start === end) continue;
      const t = start / (start - end);
      const dx = x - a.p.x - (b.p.x - a.p.x) * t;
      const dz = z - a.p.z - (b.p.z - a.p.z) * t;
      const radius = a.radius + (b.radius - a.radius) * t + shoulder;
      if (dx * dx + dz * dz > radius * radius) continue;
      const level = a.p.y + (b.p.y - a.p.y) * t;
      if (contact && !hit) {
        // Fade each overlapping strip before its edge leaves the tire footprint.
        const margin = 1 - (dx*dx + dz*dz) / (radius*radius);
        const weight = margin * margin;
        contact.sum += level * weight;
        contact.weight += weight;
        contact.top = Math.max(contact.top, level);
      }
      y = Math.max(level, y);
      if (!hit) continue;
      const nx = a.tz + (b.tz-a.tz)*t, nz = -a.tx - (b.tx-a.tx)*t;
      const side = Math.sign(dx*nx + dz*nz);
      const offset = Math.hypot(dx,dz) - radius + shoulder;
      if (offset <= 0) {
        if (contact) contact.asphalt = true;
        hit.offset = -Infinity;
        return y;
      }
      if (level < y) continue;
      if ((a.gutters ?? 0) & (side < 0 ? 1 : 2)) {
        hit.nx = nx*side;
        hit.nz = nz*side;
        hit.offset = offset;
      } else hit.offset = -Infinity;
    }
    return y;
  }
}
