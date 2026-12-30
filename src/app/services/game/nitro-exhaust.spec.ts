import * as THREE from 'three';
import { popsExhaust } from '../../../../public/pvae/vehicle-audio.js';
import { VEHICLE_SPECS } from '../../models/street-config';
import type { VehicleType } from '../../models/types';
import { Vehicle } from '../../models/vehicle';
import type { GraphicsService } from '../graphics.service';
import { renderOrigin } from '../graphics/render-origin';
import { CAR_REARS } from '../vehicles/car-rears';
import { mountExhaust, PIPES } from '../vehicles/exhaust-pipes';
import { realNitro, realRears } from './dev-trials';
import { fireNitroExhaust } from './nitro-exhaust';

const types = Object.keys(CAR_REARS) as VehicleType[];

describe('exhaust of each car', () => {
  beforeEach(() => realRears.set(true));
  afterEach(() => realNitro.set(true));
  afterAll(() => realRears.set(true));

  const park = (type: VehicleType) => {
    const car = new Vehicle('player', type, 0);
    car.mesh = new THREE.Group();
    car.body = new THREE.Group();
    car.mesh.add(car.body);
    return car;
  };
  const graphics = () => jasmine.createSpyObj<GraphicsService>('graphics', ['nitroJet', 'nitroSmoke']);

  it('keeps every pipe and red lamp on the back of its own car', () => {
    for (const type of types) {
      const { len, wid, hgt, cls } = VEHICLE_SPECS[type], { exhaust, tail } = CAR_REARS[type];
      expect(exhaust.tips.length > 0).withContext(type).toBe(cls !== 'bike' || popsExhaust(type));
      for (const [x, y, z, r] of exhaust.tips) {
        expect(Math.abs(x) + r).withContext(`${type} pipe x`).toBeLessThan(wid / 2 + 0.05);
        expect(y - r).withContext(`${type} pipe above the road`).toBeGreaterThan(0.12);
        if (!exhaust.aim) expect(z).withContext(`${type} pipe z`).toBeLessThan(-0.4 * len);
      }
      expect(tail.length).withContext(type).toBeLessThanOrEqual(4);
      for (const { x, y, z, w, h } of tail) {
        expect(Math.abs(x) + w).withContext(`${type} lamp x`).toBeLessThan(wid / 2 + 0.05);
        expect(y + h).withContext(`${type} lamp y`).toBeLessThan(hgt + 0.1);
        expect(z).withContext(`${type} lamp z`).toBeLessThan(-0.35 * len);
      }
    }
  });

  it('builds one shared pipe only for cars whose model came without it', () => {
    for (const type of types) {
      const first = new THREE.Group(), second = new THREE.Group();
      mountExhaust(type, first);
      mountExhaust(type, second);
      const { made, aim, tips } = CAR_REARS[type].exhaust;
      expect(first.children.length).withContext(type).toBe(made ? 1 : 0);
      if (!made) continue;
      const pipe = first.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      expect(pipe.geometry).toBe((second.children[0] as THREE.Mesh).geometry);
      expect(pipe.castShadow).toBeFalse();
      if (!aim) expect(new THREE.Box3().setFromObject(pipe, true).min.z).withContext(type).toBeCloseTo(tips[0][2], 3);
      expect(pipe.material.visible).toBeTrue();
      realRears.set(false);
      expect(pipe.material.visible).toBeFalse();
      expect(first.getObjectByName(PIPES)).toBe(pipe);
      realRears.set(true);
    }
    realRears.set(false);
    const plain = new THREE.Group();
    mountExhaust('muscle', plain);
    expect(plain.children).toEqual([]);
  });

  it('fires from every mouth, follows a leaning body and keeps the old spot outside the trial', () => {
    const hot = graphics();
    fireNitroExhaust(park('apex'), hot);
    expect(hot.nitroJet).toHaveBeenCalled();
    expect(hot.nitroSmoke).withContext('real fire leaves no smoke').not.toHaveBeenCalled();
    realNitro.set(false);
    const car = park('apex'), g = graphics();
    car.body.position.y = 0.1;
    fireNitroExhaust(car, g);
    expect(g.nitroJet.calls.allArgs().map(([anchor, x, , , slot]) => [anchor === car.body, x, slot]))
      .toEqual(CAR_REARS.apex.exhaust.tips.map(([x], slot) => [true, x, slot]));
    const [x, y, z, direction] = g.nitroSmoke.calls.argsFor(0);
    expect(x - renderOrigin.x).toBeCloseTo(0.68);
    expect(y).toBeCloseTo(0.365);
    expect(z - renderOrigin.z).toBeCloseTo(-2.12);
    expect(direction.z).toBeCloseTo(-1);

    const truck = graphics(), up = graphics();
    fireNitroExhaust(park('semi'), up);
    expect(up.nitroJet.calls.argsFor(0)[5]!.y).toBeCloseTo(1);
    fireNitroExhaust(park('truck'), truck);
    expect(truck.nitroJet.calls.argsFor(0)[5]!.x).withContext('away from the side of the truck').toBeGreaterThan(0.7);

    realRears.set(false);
    const old = graphics(), hatch = park('hatch');
    fireNitroExhaust(hatch, old);
    expect(old.nitroJet.calls.allArgs()).toEqual([[hatch.mesh, 0, 0.45, -(hatch.halfLen + 0.25), 0]]);
  });
});
