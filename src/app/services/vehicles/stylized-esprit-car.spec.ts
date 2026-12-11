import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { wheelSlotsFor } from './factory/wheels';
import { getStylizedRigModule } from './stylized/registry';
import {
  StylizedEspritRig,
  buildStylizedEspritRig,
  disposeStylizedEspritAssets,
  espritArchLayout,
} from './stylized-esprit-car';
import { hullFor, hullRow, hullTop, hullX, lowerEdge, stationsFor } from './stylized/loft/hull';
import { ESPRIT_HULL } from './stylized/esprit/shape';

const BODY = 0;
const TRIM = 1;
const GLASS = 2;
const TRIANGLE_CAP = 130000;
const ARCH_STYLE = ESPRIT_HULL.archStyle;

function partAt(rig: StylizedEspritRig, index: number): THREE.Mesh {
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

describe('stylized esprit rig', () => {
  const spec = CONFIG.VEHICLES.esprit;
  const slots = wheelSlotsFor('esprit', spec);
  const rigSpec = { len: spec.len, wid: spec.wid, hgt: spec.hgt };
  const hull = hullFor(rigSpec, slots, ESPRIT_HULL);
  const mats = {
    head: new THREE.MeshBasicMaterial(),
    tail: new THREE.MeshBasicMaterial(),
    blinker: new THREE.MeshBasicMaterial(),
  };

  afterAll(() => {
    disposeStylizedEspritAssets();
    mats.head.dispose();
    mats.tail.dispose();
    mats.blinker.dispose();
  });

  it('registers the esprit module with integrated blinkers', () => {
    const module = getStylizedRigModule('esprit');
    expect(module).not.toBeNull();
    expect(module!.hideOriginalBlinkers).toBeTrue();
  });

  it('builds four wheels, two pivots, pop-ups and hidden blinkers', () => {
    const rig = buildStylizedEspritRig(rigSpec, slots, mats);
    expect(rig.wheels.length).toBe(4);
    expect(rig.frontWheelPivots.length).toBe(2);
    expect(rig.blinkerL.visible).toBeFalse();
    expect(rig.blinkerR.visible).toBeFalse();
    expect(rig.root.children.length).toBe(14);
  });

  it('reuses cached geometries across builds', () => {
    const a = buildStylizedEspritRig(rigSpec, slots, mats);
    const b = buildStylizedEspritRig(rigSpec, slots, mats);
    expect(partAt(a, BODY).geometry).toBe(partAt(b, BODY).geometry);
    expect(partAt(a, TRIM).geometry).toBe(partAt(b, TRIM).geometry);
    expect(partAt(a, GLASS).geometry).toBe(partAt(b, GLASS).geometry);
    expect(partAt(a, BODY).material).toBe(partAt(b, BODY).material);
  });

  it('stays under the triangle budget, inside the envelope and at spec height', () => {
    const rig = buildStylizedEspritRig(rigSpec, slots, mats);
    console.log(`stylized esprit triangles: ${triangleCount(rig.root)}`);
    expect(triangleCount(rig.root)).toBeLessThan(TRIANGLE_CAP);
    const box = new THREE.Box3().setFromObject(rig.root);
    expect(box.max.z).toBeLessThanOrEqual(spec.len / 2 + 1e-6);
    expect(box.min.z).toBeGreaterThanOrEqual(-spec.len / 2 - 1e-6);
    expect(box.max.x).toBeLessThanOrEqual(spec.wid / 2 + 0.16);
    expect(box.max.y).toBeCloseTo(spec.hgt, 2);
  });

  it('produces finite hull vertices at every station', () => {
    for (const z of stationsFor(hull)) {
      for (const p of hullRow(hull, z)) {
        expect(Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2])).toBeTrue();
      }
    }
  });

  it('raises the skin edge along every arch and keeps the crown under the fender', () => {
    for (const arch of espritArchLayout(rigSpec, slots)) {
      expect(lowerEdge(hull, arch.z)).toBeCloseTo(arch.crownY, 2);
      expect(arch.crownY + ARCH_STYLE.crownLip).toBeLessThan(hullTop(hull, arch.z, 0));
    }
  });

  it('keeps every tire face inside the fender skin', () => {
    for (const arch of espritArchLayout(rigSpec, slots)) {
      const face = Math.abs(arch.slot.x) - ARCH_STYLE.tuck + arch.slot.w / 2;
      expect(face).toBeLessThan(hullX(hull, arch.z, arch.slot.y));
    }
  });

  it('keeps the steered front tire clear of the inner wall', () => {
    const half = slots[0].w / 2;
    for (const arch of espritArchLayout(rigSpec, slots)) {
      const center = Math.abs(arch.slot.x) - ARCH_STYLE.tuck;
      const reach = half * Math.cos(ARCH_STYLE.steerMax) + arch.slot.r * Math.sin(ARCH_STYLE.steerMax);
      expect(center - reach).toBeGreaterThanOrEqual(arch.innerWallX + ARCH_STYLE.clearance - 1e-6);
    }
  });
});
