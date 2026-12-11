import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { wheelSlotsFor } from './factory/wheels';
import { getStylizedRigModule } from './stylized/registry';
import {
  STYLIZED_BAVARIAN_TYPES,
  StylizedBavarianRig,
  buildStylizedBavarianRig,
  disposeStylizedBavarianAssets,
  bavarianArchLayout,
} from './stylized-bavarian-car';

const BODY = 0;
const TRIM = 1;
const GLASS = 2;
const TRIANGLE_CAP = 130000;

const mats = {
  head: new THREE.MeshBasicMaterial(),
  tail: new THREE.MeshBasicMaterial(),
  blinker: new THREE.MeshBasicMaterial(),
};

function partAt(rig: StylizedBavarianRig, index: number): THREE.Mesh {
  return rig.root.children[index] as THREE.Mesh;
}

function triangleCount(root: THREE.Object3D): number {
  let total = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geo = mesh.geometry;
    total += (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
  });
  return total;
}

describe('stylized bavarian rig', () => {
  const spec = CONFIG.VEHICLES.bavarian;
  const slots = wheelSlotsFor('bavarian', spec);
  const rigSpec = { len: spec.len, wid: spec.wid, hgt: spec.hgt };

  afterAll(() => {
    disposeStylizedBavarianAssets();
    mats.head.dispose();
    mats.tail.dispose();
    mats.blinker.dispose();
  });

  it('registers the bavarian module', () => {
    expect(getStylizedRigModule('bavarian')).not.toBeNull();
    expect(STYLIZED_BAVARIAN_TYPES).toEqual(['bavarian']);
  });

  it('builds four wheels with two steering pivots', () => {
    const rig = buildStylizedBavarianRig(rigSpec, slots, mats);
    expect(slots.length).toBe(4);
    expect(rig.wheels.length).toBe(4);
    expect(rig.frontWheelPivots.length).toBe(2);
    expect(rig.blinkerL.visible).toBeFalse();
  });

  it('reuses cached geometries across builds', () => {
    const a = buildStylizedBavarianRig(rigSpec, slots, mats);
    const b = buildStylizedBavarianRig(rigSpec, slots, mats);
    expect(a.root).not.toBe(b.root);
    expect(partAt(a, BODY).geometry).toBe(partAt(b, BODY).geometry);
    expect(partAt(a, TRIM).geometry).toBe(partAt(b, TRIM).geometry);
    expect(partAt(a, GLASS).geometry).toBe(partAt(b, GLASS).geometry);
    expect(a.wheels[0].geometry).toBe(b.wheels[0].geometry);
  });

  it('stays under the triangle budget and inside the envelope', () => {
    const rig = buildStylizedBavarianRig(rigSpec, slots, mats);
    const triangles = triangleCount(rig.root);
    console.log(`stylized bavarian triangles: ${triangles}`);
    expect(triangles).toBeLessThan(TRIANGLE_CAP);
    const box = new THREE.Box3().setFromObject(rig.root);
    expect(box.max.z).toBeLessThanOrEqual(spec.len / 2 + 1e-6);
    expect(box.min.z).toBeGreaterThanOrEqual(-spec.len / 2 - 1e-6);
    expect(box.max.y).toBeLessThanOrEqual(spec.hgt + 1e-6);
    expect(box.max.y).toBeGreaterThan(spec.hgt - 0.12);
  });

  it('fills every part bin', () => {
    const rig = buildStylizedBavarianRig(rigSpec, slots, mats);
    for (const index of [BODY, TRIM, GLASS]) {
      expect(partAt(rig, index).geometry.getAttribute('position').count).toBeGreaterThan(0);
    }
    const glass = partAt(rig, GLASS).geometry.getAttribute('color');
    const tints = new Set<string>();
    for (let i = 0; i < glass.count; i++) tints.add(`${glass.getX(i).toFixed(3)},${glass.getY(i).toFixed(3)}`);
    expect(tints.size).toBeGreaterThanOrEqual(2);
  });

  it('keeps one arch centred on every wheel slot', () => {
    const arches = bavarianArchLayout(rigSpec, slots);
    expect(arches.length).toBe(slots.length);
    for (const slot of slots) {
      const match = arches.find((a) => Math.abs(a.z - slot.z) < 1e-6 && a.side === (slot.x < 0 ? -1 : 1));
      expect(match).toBeDefined();
      expect(match!.cy).toBeCloseTo(slot.y, 9);
      expect(match!.rx).toBeGreaterThan(slot.r);
    }
  });
});
