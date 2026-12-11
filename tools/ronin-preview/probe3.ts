import * as THREE from 'three';
import { CONFIG } from '../../src/app/models/constants';
import { wheelSlotsFor } from '../../src/app/services/vehicles/factory/wheels';
import { buildStylizedRoninRig } from '../../src/app/services/vehicles/stylized-ronin-mk4-car';

const spec = CONFIG.VEHICLES.ronin;
const slots = wheelSlotsFor('ronin', spec);
const mats = { head: new THREE.MeshBasicMaterial(), tail: new THREE.MeshBasicMaterial(), blinker: new THREE.MeshBasicMaterial() };
const rig = buildStylizedRoninRig({ len: spec.len, wid: spec.wid, hgt: spec.hgt }, slots, mats);

function report(label: string, geo: THREE.BufferGeometry) {
  const pos = geo.getAttribute('position');
  const buckets = new Map<string, { n: number; nx: number; ny: number; nz: number }>();
  for (let i = 0; i < pos.count; i += 3) {
    const ax = pos.getX(i), ay = pos.getY(i), az = pos.getZ(i);
    const bx = pos.getX(i + 1) - ax, by = pos.getY(i + 1) - ay, bz = pos.getZ(i + 1) - az;
    const cx = pos.getX(i + 2) - ax, cy = pos.getY(i + 2) - ay, cz = pos.getZ(i + 2) - az;
    const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
    const l = Math.hypot(nx, ny, nz) || 1;
    const mx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    const key = mx >= 0 ? 'right' : 'left';
    const b = buckets.get(key) ?? { n: 0, nx: 0, ny: 0, nz: 0 };
    b.n++; b.nx += nx / l; b.ny += ny / l; b.nz += nz / l;
    buckets.set(key, b);
  }
  for (const [k, b] of buckets) console.log(label, k, 'tris', b.n, 'avgN', (b.nx / b.n).toFixed(2), (b.ny / b.n).toFixed(2), (b.nz / b.n).toFixed(2));
}

report('glass', (rig.root.children[2] as THREE.Mesh).geometry);
report('body', (rig.root.children[0] as THREE.Mesh).geometry);
report('trim', (rig.root.children[1] as THREE.Mesh).geometry);
