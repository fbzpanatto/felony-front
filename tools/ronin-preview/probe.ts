import * as THREE from 'three';
import { CONFIG } from '../../src/app/models/constants';
import { wheelSlotsFor } from '../../src/app/services/vehicles/factory/wheels';
import { buildStylizedRoninRig } from '../../src/app/services/vehicles/stylized-ronin-mk4-car';
import { dimsFor, bodyHalfAt } from '../../src/app/services/vehicles/stylized/ronin-mk4/dims';
import { sideGlassProfile, cabinProfile, tubProfile } from '../../src/app/services/vehicles/stylized/ronin-mk4/profile';

const spec = CONFIG.VEHICLES.ronin;
const slots = wheelSlotsFor('ronin', spec);
const rigSpec = { len: spec.len, wid: spec.wid, hgt: spec.hgt };
const mats = {
  head: new THREE.MeshBasicMaterial(),
  tail: new THREE.MeshBasicMaterial(),
  blinker: new THREE.MeshBasicMaterial(),
};
const rig = buildStylizedRoninRig(rigSpec, slots, mats, 0xf07a10);
const d = dimsFor(rigSpec, slots);
console.log('DIMS', JSON.stringify({ belt: d.belt, roof: d.roof, cowl: d.cowlY, deck: d.deckY, bottom: d.bottom, cabinHalf: d.cabinHalf, wallX: d.wallX, shellX: d.shellX }, null, 1));
console.log('cabin profile', cabinProfile(d).map(p => [p[0].toFixed(3), p[1].toFixed(3)]));
console.log('side glass', sideGlassProfile(d));
console.log('halves', [-2.4,-1.37,-0.5,0,0.8,1.34,2.0,2.38].map(z => [z, bodyHalfAt(d, z).toFixed(3)]));
for (const child of rig.root.children) {
  const mesh = child as THREE.Mesh;
  if (!mesh.isMesh) { console.log(child.type, child.name); continue; }
  const geo = mesh.geometry;
  geo.computeBoundingBox();
  const b = geo.boundingBox!;
  const pos = geo.getAttribute('position');
  console.log(
    (mesh.name || mesh.type).padEnd(22),
    'tris', (pos.count / 3).toFixed(0).padStart(6),
    'x', b.min.x.toFixed(3), b.max.x.toFixed(3),
    'y', b.min.y.toFixed(3), b.max.y.toFixed(3),
    'z', b.min.z.toFixed(3), b.max.z.toFixed(3),
  );
}
const glassMesh = rig.root.children[2] as THREE.Mesh;
const gp = glassMesh.geometry.getAttribute('position');
const xs = new Set<string>();
for (let i = 0; i < gp.count; i++) xs.add(gp.getX(i).toFixed(3));
console.log('glass x values', [...xs].slice(0, 12));
