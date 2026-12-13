import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { wheelSlotsFor } from './factory/wheels';
import { getStylizedRigModule } from './stylized/registry';
import { roundedSlab } from './stylized/passenger/shell';
import { TAXI_SIGN_H, dimsFor } from './stylized/taxi/dims';
import { TAXI_YELLOW } from './stylized/taxi/cabin';
import {
  STYLIZED_TAXI_TYPES,
  StylizedTaxiRig,
  buildStylizedTaxiRig,
  disposeStylizedTaxiAssets,
  taxiArchLayout,
} from './stylized-taxi-car';

const BODY = 0;
const TRIM = 1;
const GLASS = 2;
const TRIANGLE_CAP = 30000;

const mats = {
  head: new THREE.MeshBasicMaterial(),
  tail: new THREE.MeshBasicMaterial(),
  blinker: new THREE.MeshBasicMaterial(),
};

function partAt(rig: StylizedTaxiRig, index: number): THREE.Mesh {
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

describe('stylized taxi rig', () => {
  const spec = CONFIG.VEHICLES.taxi;
  const slots = wheelSlotsFor('taxi', spec);
  const rigSpec = { len: spec.len, wid: spec.wid, hgt: spec.hgt };

  afterAll(() => {
    disposeStylizedTaxiAssets();
    mats.head.dispose();
    mats.tail.dispose();
    mats.blinker.dispose();
  });

  it('registers the taxi module', () => {
    expect(getStylizedRigModule('taxi')).not.toBeNull();
    expect(STYLIZED_TAXI_TYPES).toEqual(['taxi']);
  });

  it('uses the sedan axles with a separate 1K taxi body and roof sign', async () => {
    const taxi = getStylizedRigModule('taxi')!;
    const rig = taxi.build({ spec: rigSpec, slots, lamps: mats, bodyColor: TAXI_YELLOW });
    await taxi.ready!();
    const body = rig.root.getObjectByName('body') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const image = body.material.map!.image as ImageBitmap;
    expect([image.width, image.height]).toEqual([1024, 1024]);
    expect(rig.root.getObjectByName('taxi_sign')).toBeInstanceOf(THREE.Mesh);
    expect(rig.root.getObjectByName('glb_glass')).toBeInstanceOf(THREE.Mesh);
    expect(slots).toEqual(wheelSlotsFor('sedan', CONFIG.VEHICLES.sedan));
  });

  it('builds four wheels with two steering pivots', () => {
    const rig = buildStylizedTaxiRig(rigSpec, slots, mats);
    expect(slots.length).toBe(4);
    expect(rig.wheels.length).toBe(4);
    expect(rig.frontWheelPivots.length).toBe(2);
    expect(rig.blinkerL.visible).toBeFalse();
  });

  it('reuses cached geometries across builds', () => {
    const a = buildStylizedTaxiRig(rigSpec, slots, mats);
    const b = buildStylizedTaxiRig(rigSpec, slots, mats);
    expect(a.root).not.toBe(b.root);
    expect(partAt(a, BODY).geometry).toBe(partAt(b, BODY).geometry);
    expect(partAt(a, TRIM).geometry).toBe(partAt(b, TRIM).geometry);
    expect(partAt(a, GLASS).geometry).toBe(partAt(b, GLASS).geometry);
    expect(a.wheels[0].geometry).toBe(b.wheels[0].geometry);
  });

  it('stays under the triangle budget and inside the envelope', () => {
    const rig = buildStylizedTaxiRig(rigSpec, slots, mats);
    const triangles = triangleCount(rig.root);
    console.log(`stylized taxi triangles: ${triangles}`);
    expect(triangles).toBeLessThan(TRIANGLE_CAP);
    const box = new THREE.Box3().setFromObject(rig.root);
    expect(box.max.z).toBeLessThanOrEqual(spec.len / 2 + 1e-6);
    expect(box.min.z).toBeGreaterThanOrEqual(-spec.len / 2 - 1e-6);
    expect(box.max.y).toBeLessThanOrEqual(spec.hgt + TAXI_SIGN_H + 1e-6);
    expect(box.max.y).toBeGreaterThan(spec.hgt);
  });

  it('fills every part bin', () => {
    const rig = buildStylizedTaxiRig(rigSpec, slots, mats);
    for (const index of [BODY, TRIM, GLASS]) {
      expect(partAt(rig, index).geometry.getAttribute('position').count).toBeGreaterThan(0);
    }
    const glass = partAt(rig, GLASS).geometry.getAttribute('color');
    const tints = new Set<string>();
    for (let i = 0; i < glass.count; i++) tints.add(`${glass.getX(i).toFixed(3)},${glass.getY(i).toFixed(3)}`);
    expect(tints.size).toBeGreaterThanOrEqual(2);
  });

  it('keeps one arch centred on every wheel slot', () => {
    const arches = taxiArchLayout(rigSpec, slots);
    expect(arches.length).toBe(slots.length);
    for (const slot of slots) {
      const match = arches.find((a) => Math.abs(a.z - slot.z) < 1e-6 && a.side === (slot.x < 0 ? -1 : 1));
      expect(match).toBeDefined();
      expect(match!.cy).toBeCloseTo(slot.y, 9);
      expect(match!.rx).toBeGreaterThan(slot.r);
    }
  });

  it('keeps the tyre inside the skin and under the arch crown', () => {
    const rig = buildStylizedTaxiRig(rigSpec, slots, mats);
    const arches = taxiArchLayout(rigSpec, slots);
    const { shellX } = dimsFor(rigSpec);
    slots.forEach((slot, i) => {
      const centre = slot.front ? (rig.wheels[i].parent as THREE.Object3D).position : rig.wheels[i].position;
      expect(Math.abs(centre.x) + slot.w / 2).toBeLessThan(shellX);
      expect(slot.r).toBeLessThan(arches[i].crownY - slot.y);
    });
  });

  it('keeps the livery yellow whatever body colour is asked', () => {
    const a = buildStylizedTaxiRig(rigSpec, slots, mats, 0x336699);
    const b = buildStylizedTaxiRig(rigSpec, slots, mats, 0x993333);
    const c = buildStylizedTaxiRig(rigSpec, slots, mats);
    expect(partAt(a, BODY).material).toBe(partAt(b, BODY).material);
    expect(partAt(a, BODY).material).toBe(partAt(c, BODY).material);
    const paint = (partAt(a, BODY).material as THREE.MeshStandardMaterial).color;
    expect(paint.getHex()).toBe(TAXI_YELLOW);
  });

  it('starts the end caps beyond the arch reach', () => {
    const arches = taxiArchLayout(rigSpec, slots);
    const { frontStart, rearStart } = dimsFor(rigSpec);
    for (const a of arches) {
      const reach = Math.abs(a.z) + a.rx;
      expect(a.z > 0 ? frontStart : rearStart).toBeGreaterThan(reach);
    }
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
