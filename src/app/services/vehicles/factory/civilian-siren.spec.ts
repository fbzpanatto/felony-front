import * as THREE from 'three';
import { Vehicle } from '../../../models/vehicle';
import { VehicleFactoryService } from '../../vehicle-factory.service';
import { flashSiren } from '../../police/siren';
import { getStylizedRigModule } from '../stylized/registry';
import { wheelSlotsFor } from './wheels';

describe('commandeered civilian roof lights', () => {
  for (const type of ['sedan', 'hatch'] as const) {
    it(`mounts one flashing bar on the roof of the ${type}`, () => {
      const car = new Vehicle('traffic', type, 0);
      const mat = new THREE.MeshBasicMaterial();
      const rig = getStylizedRigModule(type)!.build({ spec: car.spec, slots: wheelSlotsFor(type, car.spec),
        lamps: { head: mat, tail: mat, blinker: mat }, bodyColor: car.color });
      car.body = rig.root;
      car.body.position.set(104, 0.25, -46);
      car.body.rotation.set(0.08, 1.1, -0.05);
      const factory = Object.create(VehicleFactoryService.prototype) as VehicleFactoryService;
      Object.assign(factory, { sirenBMat: mat, graphics: { geo: { box: new THREE.BoxGeometry() },
        mat: { neonRed: mat, dark: mat }, matSprite: { glow: new THREE.SpriteMaterial() } } });
      factory.attachCivilianSiren(car);
      expect(car.sirenR).toBeUndefined();
      car.role = 'police';
      const originalCount = car.body.children.length;
      factory.attachCivilianSiren(car);
      factory.attachCivilianSiren(car);
      expect(car.body.children.length).toBe(originalCount + 4);
      expect(car.sirenR!.position.y).toBeGreaterThan(car.spec.hgt * 0.7);
      const bar = car.body.children[originalCount + 2];
      const localBase = new THREE.Vector3(0, bar.position.y - bar.scale.y / 2, bar.position.z);
      const worldBase = car.body.localToWorld(localBase.clone());
      const down = new THREE.Vector3(0, -1, 0).transformDirection(car.body.matrixWorld);
      const ray = new THREE.Raycaster(worldBase.clone().addScaledVector(down, -0.03), down);
      const hit = ray.intersectObjects(car.body.children.slice(0, originalCount))[0];
      expect(hit.distance).toBeCloseTo(0.03, 4);
      flashSiren(car, 0.15, true);
      expect(car.sirenR!.visible).toBeTrue();
      expect(car.sirenB!.visible).toBeFalse();
      flashSiren(car, 0.21, true);
      expect(car.sirenR!.visible).toBeFalse();
      expect(car.sirenB!.visible).toBeTrue();
    });
  }
});
