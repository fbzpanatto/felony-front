import * as T from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Exhaust, Tip } from '../../car-rears';

export const fitment = {
  Street: { halfWidth: 959, tireWidth: 275 },
  Sport: { halfWidth: 979, tireWidth: 286 },
} as const;
export type Kit = keyof typeof fitment;
export type Point = [number, number, number];
export type Profile = [number, number][];
export const graphite = 0x232932, recess = 0x090d14, alloy = 0x9199a5, red = 0xed2437;

// Dimensions on the Gol buck are millimetres. Convert once when baking the two batches.
export class Surface {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly tint = new T.Color();

  private face(color: number, a: Point, b: Point, c: Point): void {
    if (a.every((n, i) => n === b[i]) || b.every((n, i) => n === c[i]) || c.every((n, i) => n === a[i])) return;
    this.tint.setHex(color);
    for (const p of [a, b, c]) {
      this.positions.push(...p);
      this.colors.push(this.tint.r, this.tint.g, this.tint.b);
    }
  }

  loft(color: number, rows: Point[][], closed = true): void {
    const n = rows[0].length;
    for (let r = 1; r < rows.length; r++) {
      const a = rows[r-1], b = rows[r];
      for (let i = 0; i < (closed ? n : n-1); i++) {
        const j = (i+1) % n;
        this.face(color, a[i], a[j], b[j]);
        this.face(color, a[i], b[j], b[i]);
      }
    }
    if (!closed) return;
    for (const end of [rows[0], rows[rows.length-1]]) {
      for (let i = 2; i < n; i++) this.face(color, end[0], end[i-1], end[i]);
    }
  }

  across(color: number, x0: number, x1: number, section: Profile): void {
    this.loft(color, [x0,x1].map(x => section.map(([y,z]) => [x,y,z])));
  }

  disc(color: number, center: Point, radius: number, depth: number, side = 0): void {
    const [x,y,z] = center;
    this.loft(color, [0,depth].map(d => Array.from({length: side ? 6 : 12}, (_, i): Point => {
      const angle = i * Math.PI / (side ? 3 : 6);
      const u = radius * Math.cos(angle), v = radius * Math.sin(angle);
      return side ? [x+side*d,y+v,z+u] : [x+u,y+v,z+d];
    })));
  }

  bake(creaseDegrees = 0): T.BufferGeometry {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    if (creaseDegrees) toCreasedNormals(geometry, T.MathUtils.degToRad(creaseDegrees));
    else geometry.computeVertexNormals();
    return geometry.scale(0.001,0.001,0.001);
  }
}

export class Panels {
  readonly paint = new Surface();
  readonly trim = new Surface();
  readonly exhaust: Exhaust & { tips: Tip[] } = { tips: [] };
  readonly street: boolean;
  readonly floor: number;
  readonly width: number;

  constructor(readonly kit: Kit) {
    this.street = kit === 'Street';
    this.floor = this.street ? 157 : 122;
    this.width = fitment[kit].halfWidth;
  }
}
