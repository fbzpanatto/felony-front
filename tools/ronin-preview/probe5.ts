import * as THREE from 'three';
import { CONFIG } from '../../src/app/models/constants';
import { wheelSlotsFor } from '../../src/app/services/vehicles/factory/wheels';
import { buildStylizedRoninRig, disposeStylizedRoninAssets } from '../../src/app/services/vehicles/stylized-ronin-mk4-car';

const spec = CONFIG.VEHICLES.ronin;
const slots = wheelSlotsFor('ronin', spec);
const mats = { head: new THREE.MeshBasicMaterial(), tail: new THREE.MeshBasicMaterial(), blinker: new THREE.MeshBasicMaterial() };
const rig = buildStylizedRoninRig({ len: spec.len, wid: spec.wid, hgt: spec.hgt }, slots, mats, 0xf07a10);

let tris = 0;
rig.root.traverse((o) => {
  const m = o as THREE.Mesh;
  if (!m.isMesh) return;
  const g = m.geometry;
  tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
});
const box = new THREE.Box3().setFromObject(rig.root);
console.log('triangles', tris);
console.log('envelope x', box.min.x.toFixed(3), box.max.x.toFixed(3), '(limite', spec.wid / 2 + 0.16, ')');
console.log('envelope y', box.min.y.toFixed(3), box.max.y.toFixed(3), '(spec', spec.hgt, ')');
console.log('envelope z', box.min.z.toFixed(3), box.max.z.toFixed(3), '(limite', spec.len / 2, ')');
let bad = 0;
for (const child of rig.root.children) {
  const m = child as THREE.Mesh;
  if (!m.isMesh) continue;
  const n = m.geometry.getAttribute('normal');
  for (let i = 0; i < n.count; i++) {
    if (!Number.isFinite(n.getX(i)) || !Number.isFinite(n.getY(i)) || !Number.isFinite(n.getZ(i))) bad++;
  }
}
console.log('normais invalidas', bad);
disposeStylizedRoninAssets();
