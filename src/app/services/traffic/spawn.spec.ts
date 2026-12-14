import * as THREE from 'three';
import { DIRS } from '../../models/drive-math';
import { Vehicle } from '../../models/vehicle';
import type { VehicleFactoryService } from '../vehicle-factory.service';
import { TrafficSpawner } from './spawn';
import { VehiclePool } from './vehicle-pool';
import { FIXED_COLORS } from '../vehicles/factory/vehicle-mix';
import { registerRepaint } from '../vehicles/stylized/kaido/glb';

describe('TrafficSpawner', () => {
  const scene = new THREE.Scene();
  let cars: Vehicle[];
  let pool: VehiclePool;
  let spawner: TrafficSpawner;

  beforeEach(() => {
    cars = [];
    pool = new VehiclePool();
    const factory = jasmine.createSpyObj<VehicleFactoryService>('VehicleFactoryService', [
      'colorFor', 'variantFor', 'createMesh', 'createTrailerMesh', 'randomTrafficType',
    ]);
    factory.colorFor.and.returnValue(0);
    factory.randomTrafficType.and.returnValue('semi');
    factory.createTrailerMesh.and.callFake(trailer => { trailer.mesh = new THREE.Group(); });
    spawner = new TrafficSpawner(factory, pool, cars);
    spawner.setScene(scene);
  });

  for (const [type, missing] of [['hatch', 0xe80810], ['van', 0xf2f4f7], ['bus', 0xc6983b]] as const) {
    it(`repaints a pooled ${type} with the missing traffic colour`, () => {
      for (const hex of FIXED_COLORS[type]!) {
        if (hex !== missing) cars.push(new Vehicle('traffic', type, hex));
      }
      const vehicle = new Vehicle('traffic', type, 0x1f5fbf);
      vehicle.mesh = new THREE.Group();
      vehicle.body = new THREE.Group();
      const repaint = jasmine.createSpy('repaint');
      registerRepaint(vehicle.body, repaint);
      pool.push(vehicle);

      expect(spawner.makeCar(0, 0, DIRS[0], () => false, 0, type)).toBe(vehicle);
      expect(repaint).toHaveBeenCalledOnceWith(missing);
      expect(vehicle.color).toBe(missing);
    });
  }

});
