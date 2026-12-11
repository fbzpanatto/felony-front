import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { wheelSlotsFor } from './factory/wheels';
import { getStylizedRigModule } from './stylized/registry';
import {
  StylizedShogunRig,
  buildStylizedShogunRig,
  disposeStylizedShogunAssets,
  shogunArchLayout,
  shogunLiveryGeometry,
} from './stylized-shogun-car';
import { hullFor, hullRow, hullTop, lowerEdge, stationsFor } from './stylized/loft/hull';
import { SHOGUN_HULL } from './stylized/shogun/shape';

const BODY = 0;
const TRIM = 1;
const GLASS = 2;
const TRIANGLE_CAP = 135000;
const ARCH_STYLE = SHOGUN_HULL.archStyle;

function partAt(rig: StylizedShogunRig, index: number): THREE.Mesh {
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

describe('stylized shogun rig', () => {
  const spec = CONFIG.VEHICLES.shogun;
  const slots = wheelSlotsFor('shogun', spec);
  const rigSpec = { len: spec.len, wid: spec.wid, hgt: spec.hgt };
  const hull = hullFor(rigSpec, slots, SHOGUN_HULL);
  const mats = {
    head: new THREE.MeshBasicMaterial(),
    tail: new THREE.MeshBasicMaterial(),
    blinker: new THREE.MeshBasicMaterial(),
  };

  afterAll(() => {
    disposeStylizedShogunAssets();
    mats.head.dispose();
    mats.tail.dispose();
    mats.blinker.dispose();
  });

  it('registers the shogun module with integrated blinkers', () => {
    const module = getStylizedRigModule('shogun');
    expect(module).not.toBeNull();
    expect(module!.hideOriginalBlinkers).toBeTrue();
  });

  it('wraps the rally livery around both sides of the body', () => {
    const geo = shogunLiveryGeometry(rigSpec, slots);
    const pos = geo.getAttribute('position');
    let left = 0;
    let right = 0;
    for (let i = 0; i < pos.count; i++) {
      expect(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))).toBeTrue();
      if (pos.getX(i) > 0.6) left++;
      else if (pos.getX(i) < -0.6) right++;
    }
    expect(left).toBeGreaterThan(0);
    expect(left).toBe(right);
    geo.dispose();
  });

  it('builds four wheels, two pivots and hidden blinkers', () => {
    const rig = buildStylizedShogunRig(rigSpec, slots, mats);
    expect(rig.wheels.length).toBe(4);
    expect(rig.frontWheelPivots.length).toBe(2);
    expect(rig.blinkerL.visible).toBeFalse();
    expect(rig.blinkerR.visible).toBeFalse();
  });

  it('reuses cached geometries across builds', () => {
    const a = buildStylizedShogunRig(rigSpec, slots, mats);
    const b = buildStylizedShogunRig(rigSpec, slots, mats);
    expect(partAt(a, BODY).geometry).toBe(partAt(b, BODY).geometry);
    expect(partAt(a, TRIM).geometry).toBe(partAt(b, TRIM).geometry);
    expect(partAt(a, GLASS).geometry).toBe(partAt(b, GLASS).geometry);
    expect(partAt(a, BODY).material).toBe(partAt(b, BODY).material);
  });

  it('stays under the triangle budget, inside the envelope and at spec height', () => {
    const rig = buildStylizedShogunRig(rigSpec, slots, mats);
    console.log(`stylized shogun triangles: ${triangleCount(rig.root)}`);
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
    for (const arch of shogunArchLayout(rigSpec, slots)) {
      expect(lowerEdge(hull, arch.z)).toBeCloseTo(arch.crownY, 2);
      expect(arch.crownY + ARCH_STYLE.crownLip).toBeLessThan(hullTop(hull, arch.z, 0));
    }
  });

  it('keeps the steered front tire clear of the inner wall', () => {
    const half = slots[0].w / 2;
    for (const arch of shogunArchLayout(rigSpec, slots)) {
      const center = Math.abs(arch.slot.x) - ARCH_STYLE.tuck;
      const reach = half * Math.cos(ARCH_STYLE.steerMax) + arch.slot.r * Math.sin(ARCH_STYLE.steerMax);
      expect(center - reach).toBeGreaterThanOrEqual(arch.innerWallX + ARCH_STYLE.clearance - 1e-6);
    }
  });
});
