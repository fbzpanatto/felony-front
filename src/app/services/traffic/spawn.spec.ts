import * as THREE from 'three';
import { DIRS } from '../../models/drive-math';
import { Vehicle } from '../../models/vehicle';
import { PAINT, SPECIAL_PAINTS, SpecialPaintType, SUPERBIKE_RACE_PAINTS, SUPERBIKE_SOLID_PAINTS, VEHICLE_PAINTS } from '../../models/vehicle-paints';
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
    factory.createMesh.and.callFake(vehicle => { vehicle.mesh = new THREE.Group(); });
    factory.colorFor.and.returnValue(0);
    factory.randomTrafficType.and.returnValue('semi');
    factory.createTrailerMesh.and.callFake(trailer => { trailer.mesh = new THREE.Group(); });
    spawner = new TrafficSpawner(factory, pool, cars);
    spawner.setScene(scene);
  });

  for (const type of Object.keys(SPECIAL_PAINTS) as SpecialPaintType[]) {
    it(`reuses a pooled ${type} across all street paints without a separate livery mesh`, () => {
      const spawn = (slot: number) => spawner.makeCar(0, 0, DIRS[0], () => false, 0, type, slot)!;
      const car = spawn(4);
      expect(car.color).toBe(SPECIAL_PAINTS[type]);
      expect(car.geoOpt.liveryId).toBeUndefined();
      car.body = new THREE.Group();
      const repaint = jasmine.createSpy('repaint');
      registerRepaint(car.body, repaint);
      for (const [index, hex] of [...VEHICLE_PAINTS[type], SPECIAL_PAINTS[type]].entries()) {
        cars.pop();
        pool.push(car);
        expect(spawn(index)).toBe(car);
        expect(car.color).toBe(hex);
        expect(repaint.calls.mostRecent().args).toEqual([hex]);
      }
    });
  }

  it('rolls the paint group again for traffic without a street identity', () => {
    const random = spyOn(Math, 'random').and.returnValue(0.099);
    const spawn = () => spawner.makeCar(0, 0, DIRS[0], () => false, 0, 'superbike')!;
    const bike = spawn();
    expect(SUPERBIKE_RACE_PAINTS.some(hex => hex === bike.color)).toBeTrue();
    bike.body = new THREE.Group();
    const repaint = jasmine.createSpy('repaint');
    registerRepaint(bike.body, repaint);

    cars.pop();
    pool.push(bike);
    random.and.returnValue(0.10);
    expect(spawn()).toBe(bike);
    expect(SUPERBIKE_SOLID_PAINTS.some(hex => hex === bike.color)).toBeTrue();
    expect(repaint).toHaveBeenCalledOnceWith(bike.color);

    cars.pop();
    pool.push(bike);
    random.and.returnValue(0);
    expect(spawn()).toBe(bike);
    expect(SUPERBIKE_RACE_PAINTS.some(hex => hex === bike.color)).toBeTrue();
    expect(repaint).toHaveBeenCalledTimes(2);
  });

  it('reuses the same mesh but restores the street identity’s design on every admission', () => {
    const spawn = (livery: number) => spawner.makeCar(0, 0, DIRS[0], () => false, 0, 'superbike', livery)!;
    const bike = spawn(3);
    expect(bike.color).toBe(SUPERBIKE_RACE_PAINTS[3]);
    bike.body = new THREE.Group();
    registerRepaint(bike.body, () => {});
    for (const index of [0, -1, 3]) {
      cars.pop();
      pool.push(bike);
      expect(spawn(index)).toBe(bike);
      if (index === -1) expect(SUPERBIKE_SOLID_PAINTS.some(hex => hex === bike.color)).toBeTrue();
      else expect(bike.color).toBe(SUPERBIKE_RACE_PAINTS[index]);
    }
  });

  for (const [type, missing] of [['hatch', PAINT.red], ['van', PAINT.white], ['bus', PAINT.gold]] as const) {
    it(`repaints a pooled ${type} with the missing traffic colour`, () => {
      for (const hex of FIXED_COLORS[type]!) {
        if (hex !== missing) cars.push(new Vehicle('traffic', type, hex));
      }
      const vehicle = new Vehicle('traffic', type, PAINT.blue);
      vehicle.mesh = new THREE.Group();
      vehicle.body = new THREE.Group();
      const repaint = jasmine.createSpy('repaint');
      registerRepaint(vehicle.body, repaint);
      pool.push(vehicle);

      const livery = type === 'van' ? -1 : undefined;
      expect(spawner.makeCar(0, 0, DIRS[0], () => false, 0, type, livery)).toBe(vehicle);
      expect(repaint).toHaveBeenCalledOnceWith(missing);
      expect(vehicle.color).toBe(missing);
    });
  }

});
