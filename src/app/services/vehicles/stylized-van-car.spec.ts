import * as THREE from 'three';
import { Vehicle } from '../../models/vehicle';
import { CONFIG } from '../../models/constants';
import { wheelSlotsFor } from './factory/wheels';
import { getStylizedRigModule } from './stylized/registry';
import { VAN_ORANGE, VAN_PALETTE } from '../../models/vehicle-liveries';
import { proceduralWheel } from './stylized/kaido/glb-wheel';
import { VAN_GLB } from './stylized/van-glb';
import {
  STYLIZED_VAN_TYPES,
  StylizedVanRig,
  buildStylizedVanRig,
  disposeStylizedVanAssets,
  vanDims,
  vanFlankPanel,
  vanLayering,
} from './stylized-van-car';
import { archLayoutFor } from './stylized/van/arches';

const BODY = 0;
const TRIM = 1;
const GLASS = 2;
const TRIANGLE_CAP = 30000;

const mats = {
  head: new THREE.MeshBasicMaterial(),
  tail: new THREE.MeshBasicMaterial(),
  blinker: new THREE.MeshBasicMaterial(),
};

function partAt(rig: StylizedVanRig, index: number): THREE.Mesh {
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

describe('stylized van family', () => {
  const spec = CONFIG.VEHICLES.van;
  const slots = wheelSlotsFor('van', spec);
  const rigSpec = { len: spec.len, wid: spec.wid, hgt: spec.hgt };

  afterAll(() => {
    disposeStylizedVanAssets();
    mats.head.dispose();
    mats.tail.dispose();
    mats.blinker.dispose();
  });

  it('registers the van rig', () => {
    expect(getStylizedRigModule('van')?.ready).toBeDefined();
    expect(STYLIZED_VAN_TYPES).toEqual(['van']);
  });

  it('keeps the selected van paint for players and traffic', () => {
    for (const role of ['player', 'traffic'] as const) {
      for (const color of VAN_PALETTE) expect(new Vehicle(role, 'van', color).color).toBe(color);
    }
  });

  it('uses the orange van for player and traffic even with an old fleet livery', () => {
    for (const role of ['player', 'traffic'] as const) {
      const van = new Vehicle(role, 'van', 0xffffff, { liveryId: 2 });
      expect(van.color).toBe(VAN_ORANGE);
      expect(van.geoOpt.liveryId).toBeUndefined();
    }
  });

  it('centres the silver hubcaps on the outer face of both wheels', () => {
    expect(VAN_GLB.rim).toBe('hubcap');
    for (const side of [1, -1]) {
      const wheel = proceduralWheel('hubcap', side, 1, VAN_GLB.rimRatio);
      const positions = wheel.getAttribute('position');
      const cap = wheel.groups[2];
      let radius = 0;
      let minDepth = Infinity;
      for (let i = cap.start; i < cap.start + cap.count; i++) {
        minDepth = Math.min(minDepth, positions.getX(i) * side);
        radius = Math.max(radius, Math.hypot(positions.getY(i), positions.getZ(i)));
      }
      expect(minDepth).toBeCloseTo(0.37, 3);
      expect(radius).toBeCloseTo(0.20, 2);
    }
  });

  it('derives four wheel slots with two steering pivots', () => {
    expect(slots.length).toBe(4);
    const rig = buildStylizedVanRig(rigSpec, slots, mats);
    expect(rig.wheels.length).toBe(slots.length);
    expect(rig.frontWheelPivots.length).toBe(2);
    expect(rig.blinkerL.visible).toBeFalse();
  });

  it('reuses cached geometries across van builds', () => {
    const a = buildStylizedVanRig(rigSpec, slots, mats);
    const b = buildStylizedVanRig(rigSpec, slots, mats);
    expect(a.root).not.toBe(b.root);
    expect(partAt(a, BODY).geometry).toBe(partAt(b, BODY).geometry);
    expect(partAt(a, TRIM).geometry).toBe(partAt(b, TRIM).geometry);
    expect(partAt(a, GLASS).geometry).toBe(partAt(b, GLASS).geometry);
    expect(a.wheels[0].geometry).toBe(b.wheels[0].geometry);
  });

  it('keeps the van under the triangle budget and inside the envelope', () => {
    const rig = buildStylizedVanRig(rigSpec, slots, mats);
    const triangles = triangleCount(rig.root);
    console.log(`stylized van triangles: ${triangles}`);
    expect(triangles).toBeLessThan(TRIANGLE_CAP);
    const box = new THREE.Box3().setFromObject(rig.root);
    expect(box.max.z).toBeLessThanOrEqual(spec.len / 2 + 1e-6);
    expect(box.min.z).toBeGreaterThanOrEqual(-spec.len / 2 - 1e-6);
    expect(box.max.y).toBeLessThanOrEqual(spec.hgt + 1e-6);
    expect(box.max.y).toBeGreaterThan(spec.hgt - 0.05);
  });

  it('fills every part bin and tints the glass by part', () => {
    const rig = buildStylizedVanRig(rigSpec, slots, mats);
    for (const index of [BODY, TRIM, GLASS]) {
      expect(partAt(rig, index).geometry.getAttribute('position').count).toBeGreaterThan(0);
    }
    const glass = partAt(rig, GLASS);
    const colors = glass.geometry.getAttribute('color');
    const tints = new Set<string>();
    for (let i = 0; i < colors.count; i++) tints.add(`${colors.getX(i).toFixed(4)},${colors.getY(i).toFixed(4)},${colors.getZ(i).toFixed(4)}`);
    expect(tints.size).toBeGreaterThanOrEqual(2);
  });

  it('caps body material channels per instance colour', () => {
    for (const color of [VAN_ORANGE, 0xffffff]) {
      const rig = buildStylizedVanRig(rigSpec, slots, mats, color);
      const hex = (partAt(rig, BODY).material as THREE.MeshStandardMaterial).color.getHex();
      expect((hex >> 16) & 0xff).toBeLessThanOrEqual(0xcc);
      expect((hex >> 8) & 0xff).toBeLessThanOrEqual(0xcc);
      expect(hex & 0xff).toBeLessThanOrEqual(0xcc);
    }
  });

  it('never paints the instance colour on the trim bin', () => {
    const rig = buildStylizedVanRig(rigSpec, slots, mats, 0x1b8be0);
    const colors = partAt(rig, TRIM).geometry.getAttribute('color');
    const paintTint = new THREE.Color(0xffffff);
    let white = 0;
    for (let i = 0; i < colors.count; i++) {
      if (Math.abs(colors.getX(i) - paintTint.r) < 1e-3 && Math.abs(colors.getY(i) - paintTint.g) < 1e-3 && Math.abs(colors.getZ(i) - paintTint.b) < 1e-3) white++;
    }
    expect(white).toBe(0);
  });

  describe('flank panel', () => {
    const panel = vanFlankPanel(rigSpec);
    const layering = vanLayering(rigSpec);
    const dims = vanDims(rigSpec);

    it('keeps the decal plane in front of the shell and behind the cover parts', () => {
      expect(panel.x).toBeCloseTo(dims.shellX + 0.012, 9);
      expect(panel.x).toBeLessThan(layering.archRimOuterX);
      expect(panel.x).toBeLessThan(layering.doorFrameOuterX);
    });

    it('is a 2:1 panel that clears the wheel arches and stays on the flank', () => {
      expect(panel.width).toBeCloseTo(panel.height * 2, 6);
      const arches = archLayoutFor(dims, slots, spec.steerMax);
      const yBottom = panel.y - panel.height / 2;
      const yTop = panel.y + panel.height / 2;
      for (const arch of arches) {
        expect(yBottom).toBeGreaterThan(arch.crownY);
      }
      expect(yTop).toBeLessThan(dims.roofY);
      expect(panel.z - panel.width / 2).toBeGreaterThan(-spec.len / 2);
      expect(panel.z + panel.width / 2).toBeLessThan(spec.len / 2);
    });
  });

  describe('wheel wells', () => {
    const dims = vanDims(rigSpec);
    const arches = archLayoutFor(dims, slots, spec.steerMax);
    const rig = buildStylizedVanRig(rigSpec, slots, mats);

    it('centres one arch on every slot with clearance over the tyre', () => {
      expect(arches.length).toBe(slots.length);
      for (const slot of slots) {
        const match = arches.find((a) => Math.abs(a.z - slot.z) < 1e-6 && a.side === (slot.x < 0 ? -1 : 1));
        expect(match).toBeDefined();
        expect(match!.cy).toBeCloseTo(slot.y, 9);
        expect(match!.rx).toBeGreaterThan(slot.r);
        expect(match!.ry).toBeGreaterThan(slot.r);
      }
    });

    it('keeps the tyre inside the skin and under the arch crown', () => {
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        const arch = arches[i];
        const centre = slot.front
          ? (rig.wheels[i].parent as THREE.Object3D).position
          : rig.wheels[i].position;
        const outerFace = Math.abs(centre.x) + slot.w / 2;
        expect(outerFace).toBeLessThan(dims.shellX);
        expect(slot.r).toBeLessThan(arch.crownY - slot.y);
      }
    });

    it('raycasts inward from every wheel centre with clearance', () => {
      const solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
      const meshes = [partAt(rig, BODY), partAt(rig, TRIM)].map((m) => new THREE.Mesh(m.geometry, solid));
      const caster = new THREE.Raycaster();
      slots.forEach((slot, index) => {
        const centre = slot.front ? (rig.wheels[index].parent as THREE.Object3D).position : rig.wheels[index].position;
        caster.set(centre, new THREE.Vector3(-Math.sign(centre.x), 0, 0));
        const hit = caster.intersectObjects(meshes, false)[0];
        expect(hit).toBeDefined();
        expect(hit.distance).toBeGreaterThan(slot.w / 2 + 0.05);
        caster.set(centre, new THREE.Vector3(0, 1, 0));
        const up = caster.intersectObjects(meshes, false)[0];
        expect(up).toBeDefined();
        expect(up.distance).toBeGreaterThan(slot.r + 0.05);
      });
      solid.dispose();
    });
  });

});
