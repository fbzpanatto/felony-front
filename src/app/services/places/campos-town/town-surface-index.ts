import type { BufferGeometry, Color } from 'three';
import { railCellKey } from '../real-road/road-rails';

const CELL = 4;

export class TownSurfaceIndex {
  private readonly cells = new Map<number, number[]>();

  constructor(private readonly geometry: BufferGeometry) {}

  *build(asphalt: Color) {
    const geometry = this.geometry;
    const positions = geometry.getAttribute('position');
    const colors = geometry.getAttribute('color');
    const index = geometry.index!;
    const r = Math.fround(asphalt.r), g = Math.fround(asphalt.g), b = Math.fround(asphalt.b);
    for (let k = 0; k < index.count; k += 3) {
      if (k && k % 12288 === 0) yield;
      const i = index.getX(k);
      if (colors.getX(i) !== r || colors.getY(i) !== g || colors.getZ(i) !== b) continue;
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

  height(x: number, z: number): number {
    const cell = this.cells.get(railCellKey(Math.floor(x/CELL), Math.floor(z/CELL)));
    if (!cell) return -Infinity;
    const p = this.geometry.getAttribute('position'), index = this.geometry.index!;
    let height = -Infinity;
    for (const k of cell) {
      const a = index.getX(k), b = index.getX(k+1), c = index.getX(k+2);
      const ax = p.getX(a), az = p.getZ(a);
      const bx = p.getX(b)-ax, bz = p.getZ(b)-az, cx = p.getX(c)-ax, cz = p.getZ(c)-az;
      const det = bz*cx - bx*cz;
      const u = (z-az)*cx - (x-ax)*cz;
      const v = (x-ax)*bz - (z-az)*bx;
      if (u < -1e-8 || v < -1e-8 || u+v > det+1e-8) continue;
      const y = p.getY(a);
      height = Math.max(height, y + (u*(p.getY(b)-y) + v*(p.getY(c)-y))/det);
    }
    return height;
  }
}
