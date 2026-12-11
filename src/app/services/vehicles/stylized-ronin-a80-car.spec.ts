import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { wheelSlotsFor } from './factory/wheels';
import { RONIN_A80_RIG, RONIN_A80_TUCK } from './stylized-ronin-a80-car';

const TRIANGLE_CAP = 16500;
const mats = { head: new THREE.MeshBasicMaterial(), tail: new THREE.MeshBasicMaterial(), blinker: new THREE.MeshBasicMaterial() };

describe('stylized ronin a80 rig', () => {
  const spec = CONFIG.VEHICLES.ronin;
  const slots = wheelSlotsFor('ronin', spec);
  const rigSpec = { len: spec.len, wid: spec.wid, hgt: spec.hgt };

  afterAll(() => {
    RONIN_A80_RIG.dispose();
    Object.values(mats).forEach((m) => m.dispose());
  });

  it('stays inside the spec envelope and triangle cap', () => {
    const rig = RONIN_A80_RIG.build(rigSpec, slots, mats);
    const box = new THREE.Box3().setFromObject(rig.root);
    expect(box.max.z).toBeLessThanOrEqual(spec.len / 2 + 1e-3);
    expect(box.min.z).toBeGreaterThanOrEqual(-spec.len / 2 - 1e-3);
    expect(box.max.y).toBeLessThanOrEqual(spec.hgt + 1e-3);
    expect(box.max.x).toBeLessThanOrEqual(spec.wid / 2 + 1e-3);
    let tris = 0;
    rig.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;
    });
    expect(tris).toBeLessThan(TRIANGLE_CAP);
  });

  it('has finite positions and unit normals on the body and glass', () => {
    const rig = RONIN_A80_RIG.build(rigSpec, slots, mats);
    const glass = rig.root.children.find((o) => ((o as THREE.Mesh).material as THREE.Material)?.name.endsWith('_glass')) as THREE.Mesh;
    for (const geo of [rig.bodyMesh.geometry, glass.geometry]) {
      const pos = geo.getAttribute('position');
      const nor = geo.getAttribute('normal');
      expect(pos.count).toBeGreaterThan(0);
      for (let i = 0; i < pos.count; i++) {
        expect(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))).toBeTrue();
        expect(Math.abs(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i)) - 1)).toBeLessThan(0.02);
      }
    }
  });

  it('keeps the body clear of the tires over the arches', () => {
    const rig = RONIN_A80_RIG.build(rigSpec, slots, mats);
    const pos = rig.bodyMesh.geometry.getAttribute('position');
    for (const slot of slots) {
      const tireOuter = Math.abs(slot.x) - RONIN_A80_TUCK + slot.w / 2;
      for (let i = 0; i < pos.count; i++) {
        const dz = pos.getZ(i) - slot.z;
        const dy = pos.getY(i) - slot.y;
        const insideTire = Math.hypot(dz, dy) < slot.r * 0.97 && Math.abs(pos.getX(i)) > tireOuter - slot.w && Math.abs(pos.getX(i)) < tireOuter;
        expect(insideTire).toBeFalse();
      }
    }
  });
});
