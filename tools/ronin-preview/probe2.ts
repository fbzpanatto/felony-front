import * as THREE from 'three';
import { extrudeProfile } from '../../src/app/services/vehicles/stylized/kit';
import { CONFIG } from '../../src/app/models/constants';
import { wheelSlotsFor } from '../../src/app/services/vehicles/factory/wheels';
import { dimsFor, bodyHalfAt } from '../../src/app/services/vehicles/stylized/ronin-mk4/dims';
import { cabinProfile, shellProfile } from '../../src/app/services/vehicles/stylized/ronin-mk4/profile';
import { sweptProfile } from '../../src/app/services/vehicles/stylized/ronin-mk4/swept';

const spec = CONFIG.VEHICLES.ronin;
const slots = wheelSlotsFor('ronin', spec);
const d = dimsFor({ len: spec.len, wid: spec.wid, hgt: spec.hgt }, slots);

const cabin = extrudeProfile(cabinProfile(d), 2 * d.cabinHalf, 0.05, 2);
cabin.computeBoundingBox();
const xs = new Map<string, number>();
const p = cabin.getAttribute('position');
for (let i = 0; i < p.count; i++) { const k = p.getX(i).toFixed(3); xs.set(k, (xs.get(k) ?? 0) + 1); }
console.log('cabin bbox x', cabin.boundingBox!.min.x.toFixed(3), cabin.boundingBox!.max.x.toFixed(3));
console.log('cabin x hist', [...xs.entries()].sort((a, b) => Number(a[0]) - Number(b[0])).slice(0, 6), '...', [...xs.entries()].sort((a, b) => Number(a[0]) - Number(b[0])).slice(-4));

const prof = shellProfile(d, slots);
const swept = sweptProfile(prof.points, { halfAt: (z) => bodyHalfAt(d, z), edgeKind: (e) => prof.kinds[e] });
for (const [name, g] of Object.entries(swept)) {
  const pos = g.getAttribute('position');
  g.computeBoundingBox();
  let sx = 0, sy = 0, sz = 0, n = 0;
  for (let i = 0; i < pos.count; i += 3) {
    const ax = pos.getX(i), ay = pos.getY(i), az = pos.getZ(i);
    const b0 = [pos.getX(i + 1) - ax, pos.getY(i + 1) - ay, pos.getZ(i + 1) - az];
    const c0 = [pos.getX(i + 2) - ax, pos.getY(i + 2) - ay, pos.getZ(i + 2) - az];
    const nx = b0[1] * c0[2] - b0[2] * c0[1];
    const ny = b0[2] * c0[0] - b0[0] * c0[2];
    const nz = b0[0] * c0[1] - b0[1] * c0[0];
    const l = Math.hypot(nx, ny, nz) || 1;
    sx += nx / l; sy += ny / l; sz += nz / l; n++;
  }
  console.log(name, 'tris', pos.count / 3, 'bbox', g.boundingBox!.min.toArray().map((v) => v.toFixed(2)), g.boundingBox!.max.toArray().map((v) => v.toFixed(2)), 'avg normal', (sx / n).toFixed(2), (sy / n).toFixed(2), (sz / n).toFixed(2));
}
