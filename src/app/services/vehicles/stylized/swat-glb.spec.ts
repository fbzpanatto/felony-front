import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { Vehicle } from '../../../models/vehicle';
import { wheelSlotsFor } from '../factory/wheels';
import { prepareTrafficLod, updateTrafficLod } from '../traffic-lod';
import { proceduralWheel } from './kaido/glb-wheel';
import { getStylizedRigModule } from './registry';

describe('Armored patrol', () => {
  it('keeps the new wheels within the original triangle budget and restores them after LOD', async () => {
    const car = new Vehicle('police', 'swat', 0x111318);
    car.mesh = new THREE.Group();
    car.body = new THREE.Group();
    car.mesh.add(car.body);
    const triangles = (g: THREE.BufferGeometry): number => (g.index?.count ?? g.getAttribute('position').count) / 3;
    const near = proceduralWheel('bolo', 1, 1);
    const previous = proceduralWheel('five', 1, 1);
    expect(triangles(near)).toBeLessThanOrEqual(triangles(previous));
    expect(near.groups.length).toBe(previous.groups.length);
    const wheel = new THREE.Mesh(near);
    car.wheels = [wheel];
    car.body.add(wheel);
    await prepareTrafficLod(car);
    updateTrafficLod(car, 43 ** 2);
    expect(triangles(wheel.geometry)).toBeLessThan(triangles(near));
    expect(wheel.geometry.groups.length).toBe(near.groups.length);
    updateTrafficLod(car, 35 ** 2);
    expect(wheel.geometry).toBe(near);
  });

  it('shares the Patrol model and keeps its own fixed paint and working light bar', async () => {
    const build = (type: 'swat' | 'interceptor') => {
      const spec = CONFIG.VEHICLES[type];
      const lamp = new THREE.MeshStandardMaterial();
      return getStylizedRigModule(type)!.build({
        spec, slots: wheelSlotsFor(type, spec), bodyColor: 0xffffff,
        lamps: { head: lamp, tail: lamp, blinker: lamp },
        sirens: { sirenR: lamp, sirenB: lamp },
      });
    };
    const first = build('swat');
    const patrol = build('interceptor');
    const second = build('swat');
    await Promise.all([getStylizedRigModule('swat')!.ready!(), getStylizedRigModule('interceptor')!.ready!()]);
    const part = (rig: typeof first, name: string) =>
      rig.root.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const body = part(first, 'body');
    expect(body.geometry).toBe(part(patrol, 'body').geometry);
    expect(body.material).toBe(part(second, 'body').material);
    expect(body.material.map).not.toBe(part(patrol, 'body').material.map);
    expect((body.material.map!.image as HTMLImageElement).width).toBe(1024);
    expect(part(first, 'glb_glass').material).toBe(part(patrol, 'glb_glass').material);
    const patrolBody = part(patrol, 'body');
    expect(body.getWorldPosition(new THREE.Vector3()).y - patrolBody.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(0.04, 4);
    expect(first.refs.wheels[0].geometry).not.toBe(patrol.refs.wheels[0].geometry);
    expect(first.refs.wheels[0].scale).toEqual(patrol.refs.wheels[0].scale);
    expect(first.refs.wheels.length).toBe(4);
    expect(first.refs.frontWheelPivots.length).toBe(2);
    for (const lens of [first.refs.sirenR, first.refs.sirenB]) {
      expect(lens!.geometry.getAttribute('position').count).toBeGreaterThan(0);
    }
  });
});
