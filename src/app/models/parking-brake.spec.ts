import { factorySpec } from '../services/api/vehicle-spec';
import { CONFIG } from './constants';
import { sliding } from './drift-wheelspin';
import { playerBrake } from './player-brake';
import type { VehicleType } from './types';
import { Vehicle } from './vehicle';

const dt = CONFIG.FIXED_DT;

interface Pull { kmh?: number; throttle?: number; brake?: number; steer?: number; grade?: number; held?: number }

/** Drives for `seconds` with the handbrake pulled during the first `held` of them. */
function pull(type: VehicleType, seconds: number, { kmh = 0, throttle = 0, brake = 0, steer = 0, grade = 0, held = seconds }: Pull): Vehicle {
  const car = new Vehicle('player', type, 0, { customSpec: factorySpec(type, CONFIG.VEHICLES[type]) });
  car.speed = kmh / 3.6;
  car.vel.set(0, car.speed);
  for (let i = 0; i < seconds / dt; i++) car.step(dt, { steer, throttle, brake, handbrake: i * dt < held }, true, grade, {});
  return car;
}

describe('A held handbrake', () => {
  let before: boolean;
  beforeEach(() => {
    before = playerBrake.locks;
    playerBrake.locks = true;
  });
  afterEach(() => playerBrake.locks = before);

  for (const type of ['bavarian', 'hatch', 'delta'] as const) {
    it(`keeps a stopped ${type} in place on the throttle, in reverse and on a slope`, () => {
      for (const still of [{ throttle: 1 }, { brake: 1 }, { throttle: 1, grade: -.15 }, { grade: .15, steer: 1 }]) {
        const car = pull(type, 4, still);
        expect(car.speed).toBe(0);
        expect(Math.hypot(car.pos.x, car.pos.y)).toBeLessThan(.01);
      }
    });

    it(`stops a moving ${type} and does not let it drive off again`, () => {
      for (const kmh of [20, 60, 120]) for (const throttle of [0, 1]) expect(pull(type, 11, { kmh, throttle }).speed).withContext(`${kmh} ${throttle}`).toBe(0);
      expect(pull(type, 7, { kmh: 60, throttle: 1, steer: 1 }).speed).toBe(0);
      expect(pull(type, 3, { kmh: -12 }).speed).toBe(0);
    });
  }

  it('still brakes on the throttle while the car scrapes along a rail', () => {
    const car = new Vehicle('player', 'bavarian', 0, { customSpec: factorySpec('bavarian', CONFIG.VEHICLES.bavarian) });
    car.speed = 90 / 3.6;
    car.vel.set(0, car.speed);
    for (let i = 0; i < 7 / dt; i++) {
      if (i % 8 === 0) car.softContact(4);
      car.step(dt, { steer: 0, throttle: 1, brake: 0, handbrake: true }, true, 0, {});
    }
    expect(car.speed).toBe(0);
  });

  it('opens the same slide as before with a short pull', () => {
    const now = pull('bavarian', 2, { kmh: 80, throttle: .9, steer: 1, held: .5 });
    playerBrake.locks = false;
    const then = pull('bavarian', 2, { kmh: 80, throttle: .9, steer: 1, held: .5 });
    expect(now.drifting).toBeTrue();
    expect([now.pos.x, now.pos.y, now.angle, now.speed]).toEqual([then.pos.x, then.pos.y, then.angle, then.speed]);
  });

  it('drags the rear tyres while the car moves and lets it go afterwards', () => {
    expect(sliding(pull('bavarian', 1, { kmh: 60 }))).toBeTrue();
    expect(sliding(pull('bavarian', 4, { throttle: 1 }))).toBeFalse();
    const freed = pull('bavarian', 4, { throttle: 1, held: 2 });
    expect(freed.rearLocked).toBeFalse();
    expect(freed.speed).toBeGreaterThan(5);
  });
});
