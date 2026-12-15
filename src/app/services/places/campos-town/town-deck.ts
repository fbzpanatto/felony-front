import { RAIL_OFFSET, type RoadSection } from '../real-road/real-road';
import { railCellKey } from '../real-road/road-rails';

const CELL = 16;

interface Strip {
  a: RoadSection;
  b: RoadSection;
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

  height(x: number, z: number, shoulder = RAIL_OFFSET) {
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
      if (dx * dx + dz * dz <= radius * radius) y = Math.max(y, a.p.y + (b.p.y - a.p.y) * t);
    }
    return y;
  }
}
