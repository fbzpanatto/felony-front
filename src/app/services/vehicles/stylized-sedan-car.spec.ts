import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { wheelSlotsFor } from './factory/wheels';
import { getStylizedRigModule } from './stylized/registry';
import { roundedSlab } from './stylized/passenger/shell';
import { dimsFor } from './stylized/sedan/dims';
import {
  STYLIZED_SEDAN_TYPES,
  StylizedSedanRig,
  buildStylizedSedanRig,
  disposeStylizedSedanAssets,
  sedanArchLayout,
} from './stylized-sedan-car';

const BODY = 0;
const TRIM = 1;
const GLASS = 2;
const TRIANGLE_CAP = 30000;

const mats = {
  head: new THREE.MeshBasicMaterial(),
  tail: new THREE.MeshBasicMaterial(),
  blinker: new THREE.MeshBasicMaterial(),
};

function partAt(rig: StylizedSedanRig, index: number): THREE.Mesh {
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

describe('stylized sedan rig', () => {
  const spec = CONFIG.VEHICLES.sedan;
  const slots = wheelSlotsFor('sedan', spec);
  const rigSpec = { len: spec.len, wid: spec.wid, hgt: spec.hgt };

  afterAll(() => {
    disposeStylizedSedanAssets();
    mats.head.dispose();
    mats.tail.dispose();
    mats.blinker.dispose();
  });

  it('registers the sedan module', () => {
    expect(getStylizedRigModule('sedan')).not.toBeNull();
    expect(STYLIZED_SEDAN_TYPES).toEqual(['sedan']);
  });

  it('builds four wheels with two steering pivots', () => {
    const rig = buildStylizedSedanRig(rigSpec, slots, mats);
    expect(slots.length).toBe(4);
    expect(rig.wheels.length).toBe(4);
    expect(rig.frontWheelPivots.length).toBe(2);
    expect(rig.blinkerL.visible).toBeFalse();
  });

  it('reuses cached geometries across builds', () => {
    const a = buildStylizedSedanRig(rigSpec, slots, mats);
    const b = buildStylizedSedanRig(rigSpec, slots, mats);
    expect(a.root).not.toBe(b.root);
    expect(partAt(a, BODY).geometry).toBe(partAt(b, BODY).geometry);
    expect(partAt(a, TRIM).geometry).toBe(partAt(b, TRIM).geometry);
    expect(partAt(a, GLASS).geometry).toBe(partAt(b, GLASS).geometry);
    expect(a.wheels[0].geometry).toBe(b.wheels[0].geometry);
  });

  it('stays under the triangle budget and inside the envelope', () => {
    const rig = buildStylizedSedanRig(rigSpec, slots, mats);
    const triangles = triangleCount(rig.root);
    console.log(`stylized sedan triangles: ${triangles}`);
    expect(triangles).toBeLessThan(TRIANGLE_CAP);
    const box = new THREE.Box3().setFromObject(rig.root);
    expect(box.max.z).toBeLessThanOrEqual(spec.len / 2 + 1e-6);
    expect(box.min.z).toBeGreaterThanOrEqual(-spec.len / 2 - 1e-6);
    expect(box.max.y).toBeLessThanOrEqual(spec.hgt + 1e-6);
    expect(box.max.y).toBeGreaterThan(spec.hgt - 0.12);
  });

  it('fills every part bin', () => {
    const rig = buildStylizedSedanRig(rigSpec, slots, mats);
    for (const index of [BODY, TRIM, GLASS]) {
      expect(partAt(rig, index).geometry.getAttribute('position').count).toBeGreaterThan(0);
    }
    const glass = partAt(rig, GLASS).geometry.getAttribute('color');
    const tints = new Set<string>();
    for (let i = 0; i < glass.count; i++) tints.add(`${glass.getX(i).toFixed(3)},${glass.getY(i).toFixed(3)}`);
    expect(tints.size).toBeGreaterThanOrEqual(2);
  });

  it('keeps one arch centred on every wheel slot', () => {
    const arches = sedanArchLayout(rigSpec, slots);
    expect(arches.length).toBe(slots.length);
    for (const slot of slots) {
      const match = arches.find((a) => Math.abs(a.z - slot.z) < 1e-6 && a.side === (slot.x < 0 ? -1 : 1));
      expect(match).toBeDefined();
      expect(match!.cy).toBeCloseTo(slot.y, 9);
      expect(match!.rx).toBeGreaterThan(slot.r);
    }
  });

  it('keeps the tyre inside the skin and under the arch crown', () => {
    const rig = buildStylizedSedanRig(rigSpec, slots, mats);
    const arches = sedanArchLayout(rigSpec, slots);
    const { shellX } = dimsFor(rigSpec);
    slots.forEach((slot, i) => {
      const centre = slot.front ? (rig.wheels[i].parent as THREE.Object3D).position : rig.wheels[i].position;
      expect(Math.abs(centre.x) + slot.w / 2).toBeLessThan(shellX);
      expect(slot.r).toBeLessThan(arches[i].crownY - slot.y);
    });
  });

  it('caches the body material per colour', () => {
    const a = buildStylizedSedanRig(rigSpec, slots, mats, 0x336699);
    const b = buildStylizedSedanRig(rigSpec, slots, mats, 0x336699);
    const c = buildStylizedSedanRig(rigSpec, slots, mats, 0x993333);
    expect(partAt(a, BODY).material).toBe(partAt(b, BODY).material);
    expect(partAt(a, BODY).material).not.toBe(partAt(c, BODY).material);
  });

  it('keeps roundedSlab flank normals exactly sideways', () => {
    const profile: [number, number][] = [[-1, 0], [1, 0], [1, 1], [0.2, 1.2], [-1, 1]];
    for (const steps of [1, 3]) {
      const geo = roundedSlab(profile, 1, 0.05, steps);
      const pos = geo.getAttribute('position');
      const nor = geo.getAttribute('normal');
      let flank = 0;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        if (Math.abs(x) < 0.5 - 1e-6) continue;
        flank++;
        expect(nor.getX(i)).toBe(Math.sign(x));
        expect(nor.getY(i)).toBe(0);
        expect(nor.getZ(i)).toBe(0);
      }
      expect(flank).toBeGreaterThan(0);
    }
  });
});
