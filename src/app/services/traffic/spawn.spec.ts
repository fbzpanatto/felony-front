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

  it('repaints a pooled hatch with the missing traffic colour', () => {
    const red = 0xc02a2a;
    for (const hex of FIXED_COLORS.hatch!) {
      if (hex !== red) cars.push(new Vehicle('traffic', 'hatch', hex));
    }
    const hatch = new Vehicle('traffic', 'hatch', 0x1f5fbf);
    hatch.mesh = new THREE.Group();
    hatch.body = new THREE.Group();
    const repaint = jasmine.createSpy('repaint');
    registerRepaint(hatch.body, repaint);
    pool.push(hatch);

    expect(spawner.makeCar(0, 0, DIRS[0], () => false, 0, 'hatch')).toBe(hatch);
    expect(repaint).toHaveBeenCalledOnceWith(red);
    expect(hatch.color).toBe(red);
  });

});
