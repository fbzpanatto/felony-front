import { CONFIG } from './constants';
import { Vehicle } from './vehicle';
import { WeightTransfer } from './weight-transfer';

describe('Dynamic weight transfer', () => {
  it('loads the front under braking and settles progressively onto the rear', () => {
    const load = new WeightTransfer();
    const step = (a: number) => load.step(CONFIG.FIXED_DT, a, 0, 1.5, 2.6, 1.8);
    for (let i = 0; i < 30; i++) step(-8);
    expect(load.frontShift).toBeGreaterThan(0.1);
    expect(load.frontShift).toBeLessThanOrEqual(0.14);
    step(6);
    expect(load.frontShift).toBeGreaterThan(0);
    for (let i = 0; i < 30; i++) step(6);
    expect(load.frontShift).toBeLessThan(0);
    load.reset();
    expect(load.frontShift).toBe(0);
  });

  it('unloads the outside wheels before loading the opposite side', () => {
    const load = new WeightTransfer();
    for (let i = 0; i < 60; i++) load.step(1 / 60, 0, 9, 1.5, 2.6, 1.8);
    const corner = load.cornerGrip;
    expect(corner).toBeLessThan(1);
    for (let i = 0; i < 8; i++) load.step(1 / 60, 0, -9, 1.5, 2.6, 1.8);
    expect(load.cornerGrip).toBeGreaterThan(corner);
    expect(load.cornerGrip).toBeLessThanOrEqual(1);
    load.reset();
    expect(load.cornerGrip).toBe(1);
  });

  it('makes trail braking tighten a partial turn while preserving straight-line braking', () => {
    let travelled = 0;
    function run(brake: number, steer: number): Vehicle {
      travelled = 0;
      const car = new Vehicle('player', 'tofu86', 0xffffff);
      car.speed = 19;
      car.vel.set(0, 19);
      for (let i = 0; i < 36; i++) {
        const input = { throttle: 0, brake, steer: i < 20 ? 0 : steer, handbrake: false };
        car.step(CONFIG.FIXED_DT, input, true, 0, {});
        if (i >= 20) travelled += car.speed * CONFIG.FIXED_DT;
      }
      return car;
    }
    const car = run(1, .1);
    const braked = car.angle / travelled;
    expect(braked).toBeGreaterThan(run(0, .1).angle / travelled);
    expect(run(1, 0).angle).toBe(0);
    expect(car.drifting).toBeFalse();
  });
});
