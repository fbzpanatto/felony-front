import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { VehicleType } from '../../models/types';
import { wheelSlotsFor } from './factory/wheels';
import { getStylizedRigModule } from './stylized/registry';
import { StylizedRigModule } from './stylized/types';

interface ClassicCarCase {
  type: VehicleType;
  cap: number;
  roofSlack?: number;
}

const CARS: readonly ClassicCarCase[] = [
  { type: 'dmc', cap: 115000 },
];

const mats = {
  head: new THREE.MeshBasicMaterial(),
  tail: new THREE.MeshBasicMaterial(),
  blinker: new THREE.MeshBasicMaterial(),
};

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

function build(type: VehicleType, module: StylizedRigModule) {
  const spec = CONFIG.VEHICLES[type];
  return {
    spec,
    slots: wheelSlotsFor(type, spec),
    rig: module.build({
      spec: { len: spec.len, wid: spec.wid, hgt: spec.hgt },
      slots: wheelSlotsFor(type, spec),
      lamps: mats,
      sirens: { sirenR: mats.head, sirenB: mats.tail },
      bodyColor: 0x8a8f96,
    }),
  };
}

describe('classic car rigs', () => {
  afterAll(() => {
    for (const m of [mats.head, mats.tail, mats.blinker]) m.dispose();
  });

  it('fits the installed Kansai coupe to its four procedural wheels', async () => {
    const module = getStylizedRigModule('kansainx')!;
    await module.ready!();
    const { rig, spec } = build('kansainx', module);
    await module.ready!();
    rig.root.updateMatrixWorld(true);

    expect(rig.refs.headLamp.material).toBe(mats.head);
    const { wheels, frontWheelPivots } = rig.refs;
    expect(wheels.length).toBe(4);
    expect(frontWheelPivots.length).toBe(2);
    expect(wheels.filter(wheel => frontWheelPivots.includes(wheel.parent as THREE.Group)).length).toBe(2);
    for (const wheel of wheels) {
      expect(wheel.geometry.groups.length).toBe(3);
      expect(Array.isArray(wheel.material)).toBeTrue();
    }
    const body = rig.root.getObjectByName('body') as THREE.Mesh;
    const bounds = new THREE.Box3().setFromObject(body, true);
    for (const wheel of wheels) bounds.expandByObject(wheel, true);
    const size = bounds.getSize(new THREE.Vector3());
    expect(Math.abs(size.x - spec.wid)).toBeLessThan(0.02);
    expect(Math.abs(size.y - spec.hgt)).toBeLessThan(0.02);
    expect(Math.abs(size.z - spec.len)).toBeLessThan(0.02);
    expect(triangleCount(body) + wheels.reduce((n, wheel) => n + triangleCount(wheel), 0)).toBeLessThan(100000);
    rig.root.traverseVisible(part => expect(part.name.startsWith('tire_')).toBeFalse());
  });

  for (const { type, cap, roofSlack = 0.16 } of CARS) {
    const module = getStylizedRigModule(type);

    it(`${type} is registered as a stylized rig`, () => {
      expect(module).not.toBeNull();
    });

    it(`${type} builds four wheels and two steering pivots`, () => {
      const built = build(type, module!);
      expect(built.rig.refs.wheels.length).toBe(4);
      expect(built.rig.refs.frontWheelPivots.length).toBe(2);
      expect(built.rig.refs.blinkerL!.visible).toBeFalse();
      module!.disposeAssets();
    });

    it(`${type} reuses cached geometry across builds`, () => {
      const a = build(type, module!).rig;
      const b = build(type, module!).rig;
      expect(a.root).not.toBe(b.root);
      const bodyA = a.root.children[0] as THREE.Mesh;
      const bodyB = b.root.children[0] as THREE.Mesh;
      expect(bodyA.geometry).toBe(bodyB.geometry);
      expect((a.root.children[1] as THREE.Mesh).geometry).toBe((b.root.children[1] as THREE.Mesh).geometry);
      expect(a.refs.wheels[0].geometry).toBe(b.refs.wheels[0].geometry);
      module!.disposeAssets();
    });

    it(`${type} stays inside the envelope and under the triangle budget`, () => {
      const { rig, spec } = build(type, module!);
      const triangles = triangleCount(rig.root);
      console.log(`classic ${type} triangles: ${triangles}`);
      expect(triangles).toBeLessThan(cap);
      const box = new THREE.Box3().setFromObject(rig.root);
      expect(box.max.z).toBeLessThanOrEqual(spec.len / 2 + 1e-6);
      expect(box.min.z).toBeGreaterThanOrEqual(-spec.len / 2 - 1e-6);
      expect(box.max.y).toBeLessThanOrEqual(spec.hgt + 1e-6);
      expect(box.max.y).toBeGreaterThan(spec.hgt - roofSlack);
      module!.disposeAssets();
    });

    it(`${type} fills body, trim and glass with finite normals`, () => {
      const { rig } = build(type, module!);
      for (const index of [0, 1, 2]) {
        const mesh = rig.root.children[index] as THREE.Mesh;
        const pos = mesh.geometry.getAttribute('position');
        expect(pos.count).toBeGreaterThan(0);
        const nor = mesh.geometry.getAttribute('normal');
        for (let i = 0; i < pos.count; i += 97) {
          expect(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i))).toBeTrue();
          expect(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i))).toBeGreaterThan(0.5);
        }
      }
      module!.disposeAssets();
    });
  }
});
