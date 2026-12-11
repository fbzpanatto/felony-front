import * as THREE from 'three';
import { extrudeProfile } from '../../src/app/services/vehicles/stylized/kit';

const shape: [number, number][] = [[0, 0], [2, 0], [2, 1], [0, 1]];
const geo = extrudeProfile(shape, 1.0, 0.1, 2);
const pos = geo.getAttribute('position');
const rings = new Map<string, { n: number; y0: number; y1: number; z0: number; z1: number }>();
for (let i = 0; i < pos.count; i++) {
  const k = pos.getX(i).toFixed(3);
  const r = rings.get(k) ?? { n: 0, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
  r.n++;
  r.y0 = Math.min(r.y0, pos.getY(i)); r.y1 = Math.max(r.y1, pos.getY(i));
  r.z0 = Math.min(r.z0, pos.getZ(i)); r.z1 = Math.max(r.z1, pos.getZ(i));
  rings.set(k, r);
}
for (const [x, r] of [...rings.entries()].sort((a, b) => Number(a[0]) - Number(b[0]))) {
  console.log('x', x, 'verts', r.n, 'y', r.y0.toFixed(3), r.y1.toFixed(3), 'z', r.z0.toFixed(3), r.z1.toFixed(3));
}
