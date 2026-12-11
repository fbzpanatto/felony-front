import { cutOpenings, solid } from './stylized/kanjo/fascia';
import { capFaceMap } from './stylized/passenger/groove';
import * as THREE from 'three';
import type { StylizedWheelSlot } from './stylized/types';
import { getStylizedRigModule } from './stylized/registry';
import { roundedSlab } from './stylized/passenger/shell';
import { PartBin } from './stylized/kit';
import { addBumper } from './stylized/passenger/bumper';
import { flankOffset } from './stylized/passenger/carves';
import { dimsFor } from './stylized/kanjo/dims';
import { FRONT_BUMPER, REAR_BUMPER, capFrame, flankShape, frontCap, rearCap } from './stylized/kanjo/body';
import {
  STYLIZED_KANJO_TYPES,
  StylizedKanjoRig,
  buildStylizedKanjoRig,
  disposeStylizedKanjoAssets,
  kanjoArchLayout,
} from './stylized-kanjo-car';

const BODY = 0;
const TRIM = 1;
const GLASS = 2;
const TRIANGLE_CAP = 140000;

const mats = {
  head: new THREE.MeshBasicMaterial(),
  tail: new THREE.MeshBasicMaterial(),
  blinker: new THREE.MeshBasicMaterial(),
};

function partAt(rig: StylizedKanjoRig, index: number): THREE.Mesh {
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

const legacyDimensions = { len: 4.45, wid: 2.02, hgt: 1.44 };

describe('legacy procedural kanjo rig', () => {
  const spec = legacyDimensions;
  const rigSpec = legacyDimensions;
  const slots: StylizedWheelSlot[] = [true, false].flatMap(front => [1, -1].map(side => ({
    front, x: side * 1.047, y: 0.3198, z: front ? 1.2371 : -1.3986, r: 0.3198, w: 0.2392,
  })));

  afterAll(() => {
    disposeStylizedKanjoAssets();
    mats.head.dispose();
    mats.tail.dispose();
    mats.blinker.dispose();
  });

  it('registers the kanjo module', () => {
    expect(getStylizedRigModule('kanjo')).not.toBeNull();
    expect(STYLIZED_KANJO_TYPES).toEqual(['kanjo']);
  });

  it('builds four wheels with two steering pivots', () => {
    const rig = buildStylizedKanjoRig(rigSpec, slots, mats);
    expect(slots.length).toBe(4);
    expect(rig.wheels.length).toBe(4);
    expect(rig.frontWheelPivots.length).toBe(2);
    expect(rig.blinkerL.visible).toBeFalse();
  });

  it('reuses cached geometries across builds', () => {
    const a = buildStylizedKanjoRig(rigSpec, slots, mats);
    const b = buildStylizedKanjoRig(rigSpec, slots, mats);
    expect(a.root).not.toBe(b.root);
    expect(partAt(a, BODY).geometry).toBe(partAt(b, BODY).geometry);
    expect(partAt(a, TRIM).geometry).toBe(partAt(b, TRIM).geometry);
    expect(partAt(a, GLASS).geometry).toBe(partAt(b, GLASS).geometry);
    expect(a.wheels[0].geometry).toBe(b.wheels[0].geometry);
  });

  it('stays under the triangle budget and inside the envelope', () => {
    const rig = buildStylizedKanjoRig(rigSpec, slots, mats);
    const triangles = triangleCount(rig.root);
    console.log(`stylized kanjo triangles: ${triangles}`);
    expect(triangles).toBeLessThan(TRIANGLE_CAP);
    const box = new THREE.Box3().setFromObject(rig.root);
    expect(box.max.x).toBeLessThanOrEqual(spec.wid / 2 + 1e-6);
    expect(box.min.x).toBeGreaterThanOrEqual(-spec.wid / 2 - 1e-6);
    expect(box.max.z).toBeLessThanOrEqual(spec.len / 2 + 1e-6);
    expect(box.min.z).toBeGreaterThanOrEqual(-spec.len / 2 - 1e-6);
    expect(box.max.y).toBeLessThanOrEqual(spec.hgt + 1e-6);
    expect(box.max.y).toBeGreaterThan(spec.hgt - 0.12);
  });

  it('fills every part bin', () => {
    const rig = buildStylizedKanjoRig(rigSpec, slots, mats);
    for (const index of [BODY, TRIM, GLASS]) {
      expect(partAt(rig, index).geometry.getAttribute('position').count).toBeGreaterThan(0);
    }
    const glass = partAt(rig, GLASS).geometry.getAttribute('color');
    const tints = new Set<string>();
    for (let i = 0; i < glass.count; i++) tints.add(`${glass.getX(i).toFixed(3)},${glass.getY(i).toFixed(3)}`);
    expect(tints.size).toBeGreaterThanOrEqual(2);
  });

  it('keeps one arch centred on every wheel slot', () => {
    const arches = kanjoArchLayout(rigSpec, slots);
    expect(arches.length).toBe(slots.length);
    for (const slot of slots) {
      const match = arches.find((a) => Math.abs(a.z - slot.z) < 1e-6 && a.side === (slot.x < 0 ? -1 : 1));
      expect(match).toBeDefined();
      expect(match!.cy).toBeCloseTo(slot.y, 9);
      expect(match!.rx).toBeGreaterThan(slot.r);
    }
  });

  it('keeps the tyre inside the skin and under the arch crown', () => {
    const rig = buildStylizedKanjoRig(rigSpec, slots, mats);
    const arches = kanjoArchLayout(rigSpec, slots);
    const d = dimsFor(rigSpec);
    const shape = flankShape(d, arches);
    slots.forEach((slot, i) => {
      const centre = slot.front ? (rig.wheels[i].parent as THREE.Object3D).position : rig.wheels[i].position;
      expect(Math.abs(centre.x) + slot.w / 2).toBeLessThan(d.shellX + flankOffset(shape, slot.y, slot.z));
      expect(slot.r).toBeLessThan(arches[i].crownY - slot.y);
    });
  });

  it('starts the end caps beyond the arch reach', () => {
    const arches = kanjoArchLayout(rigSpec, slots);
    const { frontStart, rearStart } = dimsFor(rigSpec);
    for (const a of arches) {
      const reach = Math.abs(a.z) + a.rx;
      expect(a.z > 0 ? frontStart : rearStart).toBeGreaterThan(reach);
    }
  });

  it('sculpts the flank instead of extruding it flat', () => {
    const rig = buildStylizedKanjoRig(rigSpec, slots, mats);
    const pos = partAt(rig, BODY).geometry.getAttribute('position');
    const { shellX } = dimsFor(rigSpec);
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const x = Math.abs(pos.getX(i));
      if (x <= shellX - 0.06 || Math.abs(pos.getZ(i)) >= 0.3) continue;
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    expect(hi - lo).toBeGreaterThanOrEqual(0.015);
  });

  it('wraps both bumpers to the shell and ends them clear of the arches', () => {
    const arches = kanjoArchLayout(rigSpec, slots);
    const d = dimsFor(rigSpec);
    for (const [cap, opts] of [[frontCap(d), FRONT_BUMPER], [rearCap(d), REAR_BUMPER]] as const) {
      const bin = new PartBin();
      addBumper(bin, capFrame(d), cap, arches, opts);
      const pos = bin.build().getAttribute('position');
      const arch = arches.find((a) => a.side === 1 && a.z * cap.dir > 0)!;
      let maxX = 0;
      let nearest = Infinity;
      for (let i = 0; i < pos.count; i++) {
        maxX = Math.max(maxX, Math.abs(pos.getX(i)));
        if (pos.getX(i) > 0.9) nearest = Math.min(nearest, Math.abs(pos.getZ(i) - arch.z) - arch.rx);
      }
      expect(maxX).toBeGreaterThanOrEqual(d.shellX);
      expect(nearest).toBeGreaterThanOrEqual(opts.gap - 0.01);
    }
  });

  it('caches the body material per colour', () => {
    const a = buildStylizedKanjoRig(rigSpec, slots, mats, 0x336699);
    const b = buildStylizedKanjoRig(rigSpec, slots, mats, 0x336699);
    const c = buildStylizedKanjoRig(rigSpec, slots, mats, 0x993333);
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


describe('Kanjo fascia construction', () => {
  it('cuts a real aperture while retaining the surrounding panel', () => {
    const plane = new THREE.PlaneGeometry(2,2);
    const cut = cutOpenings(plane, [[[-0.3,-0.4],[-0.3,0.4],[0.3,0.4],[0.3,-0.4]]]);
    const material = new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
    const mesh = new THREE.Mesh(cut,material);
    mesh.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(0,0,1),new THREE.Vector3(0,0,-1));
    expect(ray.intersectObject(mesh).length).toBe(0);
    ray.set(new THREE.Vector3(0.7,0,1),new THREE.Vector3(0,0,-1));
    expect(ray.intersectObject(mesh).length).toBeGreaterThan(0);
    cut.dispose(); material.dispose();
  });

  it('keeps curved solid faces visible from the nose and tail with real thickness', () => {
    const d=dimsFor(legacyDimensions);
    for(const cap of [frontCap(d),rearCap(d)]) {
      const map=capFaceMap(capFrame(d),cap), bin=new PartBin();
      solid(bin,map,[[0.4,-0.8],[0.5,-0.8],[0.5,0.8],[0.4,0.8]],-0.05,0.015,0xffffff);
      const geo=bin.build(),mat=new THREE.MeshBasicMaterial(),mesh=new THREE.Mesh(geo,mat);
      mesh.updateMatrixWorld(true);
      const p=map.at(0.45,0,0);
      const ray=new THREE.Raycaster(new THREE.Vector3(p[0],p[1],p[2]+cap.dir),new THREE.Vector3(0,0,-cap.dir));
      const hits=ray.intersectObject(mesh);
      expect(hits.length).toBeGreaterThan(0);
      expect(hits[0].distance).toBeCloseTo(0.985,2);
      ray.set(new THREE.Vector3(p[0],p[1],p[2]-cap.dir),new THREE.Vector3(0,0,cap.dir));
      expect(ray.intersectObject(mesh)[0].distance).toBeCloseTo(0.95,2);
      geo.dispose();mat.dispose();
    }
  });
});
