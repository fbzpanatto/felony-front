import { railCellKey } from './road-rails';

const CELL = 4;

interface Positions {
  getX(i: number): number;
  getY(i: number): number;
  getZ(i: number): number;
}

interface Indices {
  readonly count: number;
  getX(i: number): number;
}

export interface SurfaceHit {
  face: number;
  gradeX: number;
  gradeZ: number;
}

// Keep stacked levels in separate indices. Only overlapping patches of the same layer compete here.
export class RoadSurfaceIndex {
  private readonly cells = new Map<number, number[]>();

  constructor(private readonly positions: Positions, private readonly index: Indices) {}

  *build(accept: (vertex: number) => boolean) {
    const { positions, index } = this;
    for (let k = 0; k < index.count; k += 3) {
      if (k && k % 12288 === 0) yield;
      const i = index.getX(k);
      if (!accept(i)) continue;
      const j = index.getX(k+1), l = index.getX(k+2);
      const ax = positions.getX(i), az = positions.getZ(i);
      const bx = positions.getX(j), bz = positions.getZ(j);
      const cx = positions.getX(l), cz = positions.getZ(l);
      if ((bz-az)*(cx-ax) <= (bx-ax)*(cz-az)) continue;
      for (let x = Math.floor(Math.min(ax,bx,cx)/CELL); x <= Math.max(ax,bx,cx)/CELL; x++) {
        for (let z = Math.floor(Math.min(az,bz,cz)/CELL); z <= Math.max(az,bz,cz)/CELL; z++) {
          const key = railCellKey(x,z);
          let cell = this.cells.get(key);
          if (!cell) this.cells.set(key,cell = []);
          cell.push(k);
        }
      }
    }
  }

  /** Highest face under (x, z); with a `ceiling`, the highest one at or below it. */
  localHeight(x: number, z: number, out?: SurfaceHit, ceiling = Infinity): number {
    if (out) {
      out.face = -1;
      out.gradeX = out.gradeZ = 0;
    }
    const cell = this.cells.get(railCellKey(Math.floor(x/CELL), Math.floor(z/CELL)));
    if (!cell) return -Infinity;
    const p = this.positions, index = this.index;
    let height = -Infinity;
    for (const k of cell) {
      const a = index.getX(k), b = index.getX(k+1), c = index.getX(k+2);
      if (ceiling === Infinity) {
        height = triangleHeight(x,z, p.getX(a),p.getY(a),p.getZ(a),
          p.getX(b),p.getY(b),p.getZ(b), p.getX(c),p.getY(c),p.getZ(c), height, out, k/3);
        continue;
      }
      const face = triangleHeight(x,z, p.getX(a),p.getY(a),p.getZ(a),
        p.getX(b),p.getY(b),p.getZ(b), p.getX(c),p.getY(c),p.getZ(c));
      if (face <= height || face > ceiling) continue;
      height = triangleHeight(x,z, p.getX(a),p.getY(a),p.getZ(a),
        p.getX(b),p.getY(b),p.getZ(b), p.getX(c),p.getY(c),p.getZ(c), height, out, k/3);
    }
    return height;
  }
}

export function triangleHeight(x: number, z: number,
  ax: number, ay: number, az: number, bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number, floor = -Infinity, out?: SurfaceHit, face = -1): number {
  bx -= ax; by -= ay; bz -= az;
  cx -= ax; cy -= ay; cz -= az;
  const det = bz*cx - bx*cz;
  if (det <= 0) return floor;
  const u = (z-az)*cx - (x-ax)*cz;
  const v = (x-ax)*bz - (z-az)*bx;
  if (u < -1e-8 || v < -1e-8 || u+v > det+1e-8) return floor;
  const level = ay + (u*by + v*cy)/det;
  if (level <= floor) return floor;
  if (out) {
    out.face = face;
    out.gradeX = (bz*cy - cz*by)/det;
    out.gradeZ = (cx*by - bx*cy)/det;
  }
  return level;
}
