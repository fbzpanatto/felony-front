import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { wheelSlotsFor } from './factory/wheels';
import { getStylizedRigModule } from './stylized/registry';
import {
  StylizedRoninRig,
  buildStylizedRoninRig,
  disposeStylizedRoninAssets,
} from './stylized-ronin-mk4-car';
import { bodyHalfAt, dimsFor } from './stylized/ronin-mk4/dims';
import { archRx, archRy, cabinProfile, shellProfile, sideGlassProfile, tubProfile } from './stylized/ronin-mk4/profile';
import { signedArea } from './stylized/ronin-mk4/swept';

const BODY = 0;
const TRIM = 1;
const GLASS = 2;
const TRIANGLE_CAP = 45000;

function partAt(rig: StylizedRoninRig, index: number): THREE.Mesh {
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

describe('stylized ronin mk4 rig', () => {
  const spec = CONFIG.VEHICLES.ronin;
  const slots = wheelSlotsFor('ronin', spec);
  const rigSpec = { len: spec.len, wid: spec.wid, hgt: spec.hgt };
  const dims = dimsFor(rigSpec, slots);
  const mats = {
    head: new THREE.MeshBasicMaterial(),
    tail: new THREE.MeshBasicMaterial(),
    blinker: new THREE.MeshBasicMaterial(),
  };

  afterAll(() => {
    disposeStylizedRoninAssets();
    mats.head.dispose();
    mats.tail.dispose();
    mats.blinker.dispose();
  });

  it('registers the ronin module with integrated blinkers', () => {
    const module = getStylizedRigModule('ronin');
    expect(module).not.toBeNull();
    expect(module!.hideOriginalBlinkers).toBeTrue();
  });

  it('builds four wheels, two pivots and hidden blinkers', () => {
    const rig = buildStylizedRoninRig(rigSpec, slots, mats);
    expect(rig.wheels.length).toBe(4);
    expect(rig.frontWheelPivots.length).toBe(2);
    expect(rig.blinkerL.visible).toBeFalse();
    expect(rig.blinkerR.visible).toBeFalse();
  });

  it('reuses cached geometries across builds', () => {
    const a = buildStylizedRoninRig(rigSpec, slots, mats);
    const b = buildStylizedRoninRig(rigSpec, slots, mats);
    expect(partAt(a, BODY).geometry).toBe(partAt(b, BODY).geometry);
    expect(partAt(a, TRIM).geometry).toBe(partAt(b, TRIM).geometry);
    expect(partAt(a, GLASS).geometry).toBe(partAt(b, GLASS).geometry);
    expect(partAt(a, BODY).material).toBe(partAt(b, BODY).material);
  });

  it('stays under the triangle budget, inside the envelope and at spec height', () => {
    const rig = buildStylizedRoninRig(rigSpec, slots, mats);
    console.log(`stylized ronin mk4 triangles: ${triangleCount(rig.root)}`);
    expect(triangleCount(rig.root)).toBeLessThan(TRIANGLE_CAP);
    const box = new THREE.Box3().setFromObject(rig.root);
    expect(box.max.z).toBeLessThanOrEqual(spec.len / 2 + 0.01);
    expect(box.min.z).toBeGreaterThanOrEqual(-spec.len / 2 - 0.01);
    expect(box.max.x).toBeLessThanOrEqual(spec.wid / 2 + 0.16);
    expect(box.max.y).toBeLessThanOrEqual(spec.hgt);
    expect(box.max.y).toBeGreaterThan(spec.hgt * 0.95);
  });

  it('keeps the greenhouse low and the beltline above the arch crowns', () => {
    const roof = dims.roof;
    const belt = dims.belt;
    expect(belt / roof).toBeGreaterThan(0.55);
    expect(belt / roof).toBeLessThan(0.72);
    for (const slot of slots) {
      expect(slot.y + archRy(slot)).toBeLessThan(belt - 0.08);
      expect(slot.r * 2).toBeGreaterThan((belt - dims.bottom) * 0.7);
    }
  });

  it('tapers in plan: nose and tail narrower than the rear haunch', () => {
    const haunch = bodyHalfAt(dims, slots[1].z);
    expect(bodyHalfAt(dims, dims.frontZ)).toBeLessThan(haunch * 0.93);
    expect(bodyHalfAt(dims, dims.rearZ)).toBeLessThan(haunch * 0.99);
    expect(bodyHalfAt(dims, 0)).toBeLessThan(haunch * 0.985);
  });

  it('keeps every contour counter-clockwise and every profile inside the length', () => {
    for (const contour of [tubProfile(dims), cabinProfile(dims), sideGlassProfile(dims), shellProfile(dims, slots).points]) {
      expect(signedArea(contour)).toBeGreaterThan(0);
      for (const [z] of contour) expect(Math.abs(z)).toBeLessThanOrEqual(spec.len / 2);
    }
  });

  it('cuts one arch notch per wheel into the shell profile', () => {
    const outline = shellProfile(dims, slots).points;
    for (const slot of slots.filter((s) => s.x > 0)) {
      const crown = slot.y + archRy(slot);
      const hit = outline.some(([z, y]) => Math.abs(z - slot.z) < 0.02 && Math.abs(y - crown) < 0.01);
      expect(hit).toBeTrue();
      expect(archRx(slot)).toBeGreaterThan(slot.r);
    }
  });
});
