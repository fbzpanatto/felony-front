import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { wheelSlotsFor } from './factory/wheels';
import { getStylizedRigModule } from './stylized/registry';
import { RONIN_DEMO_RIG } from './stylized-ronin-demo-car';

const TRIANGLE_CAP = 16000;
const mats = { head: new THREE.MeshBasicMaterial(), tail: new THREE.MeshBasicMaterial(), blinker: new THREE.MeshBasicMaterial() };

describe('stylized ronin demo rig', () => {
  const spec = CONFIG.VEHICLES.ronin;
  const slots = wheelSlotsFor('ronin', spec);
  const rigSpec = { len: spec.len, wid: spec.wid, hgt: spec.hgt };

  afterAll(() => {
    RONIN_DEMO_RIG.dispose();
    Object.values(mats).forEach((m) => m.dispose());
  });

  it('is the live ronin module', () => {
    const rig = getStylizedRigModule('ronin')!.build({ spec: rigSpec, slots, lamps: mats, sirens: { sirenR: mats.tail, sirenB: mats.head }, bodyColor: 0xf07a10 });
    expect(rig.root.name).toBe('stylized_ronin-demo_rig');
  });

  it('stays inside the spec envelope and triangle cap', () => {
    const rig = RONIN_DEMO_RIG.build(rigSpec, slots, mats);
    const box = new THREE.Box3().setFromObject(rig.root);
    expect(box.max.z).toBeLessThanOrEqual(spec.len / 2 + 1e-3);
    expect(box.min.z).toBeGreaterThanOrEqual(-spec.len / 2 - 1e-3);
    expect(box.max.y).toBeLessThanOrEqual(spec.hgt + 1e-3);
    let tris = 0;
    rig.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;
    });
    expect(tris).toBeLessThan(TRIANGLE_CAP);
  });
});
