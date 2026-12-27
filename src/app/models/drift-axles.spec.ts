import { CONFIG } from './constants';
import { useBaseDrift } from './drift-modes/base-drift.fixture';
import { factorySpec } from '../services/api/vehicle-spec';
import { driftLateralSpeed } from './drift-axles';
import { Vehicle } from './vehicle';

const dt = CONFIG.FIXED_DT;

describe('Drift axle grip', () => {
  useBaseDrift();
  function corner(kmh: number, pedal: number, counter: number, side: number, frames: number) {
    const customSpec = factorySpec('tofu86', CONFIG.VEHICLES.tofu86);
    const car = new Vehicle('player', 'tofu86', 0, { customSpec });
    car.speed = kmh / 3.6;
    car.vel.set(0, car.speed);
    car.driftThrottle = 1;
    let heading = 0;
    let distance = 0;
    for (let i = 0; i < frames; i++) {
      const steer = side * (i < 18 ? 1 : -counter);
      const throttle = i < 24 ? 1 : pedal;
      car.step(dt, { steer, throttle, brake: 0, handbrake: i < 12 }, true);
      if (i === 29) heading = Math.atan2(car.vel.x, car.vel.y);
      if (i >= 30) distance += car.groundSpeed() * dt;
    }
    const turn = side * (Math.atan2(car.vel.x, car.vel.y) - heading);
    return { car, radius: distance / turn };
  }

  for (const side of [-1, 1]) {
    it(`tightens the path under power with light countersteer on side ${side}`, () => {
      for (const kmh of [60, 70, 75, 90, 110]) {
        const half = corner(kmh, 0.5, 0.2, side, 90);
        const full = corner(kmh, 1, 0.2, side, 90);
        expect(full.car.drifting).toBeTrue();
        expect(full.car.slipAngle * side).toBeGreaterThan(0.3);
        expect(full.car.groundSpeed()).toBeGreaterThan(half.car.groundSpeed());
        expect(full.radius).toBeGreaterThan(0);
        expect(full.radius).withContext(kmh + ' km/h').toBeLessThan(half.radius);
      }
    });

    it(`links into the next slide with full countersteer on side ${side}`, () => {
      const { car } = corner(90, 1, 1, side, 75);
      expect(car.drifting).toBeTrue();
      expect(car.driftSide).toBe(-side);
      expect(car.slipAngle * side).toBeLessThan(0);
    });
  }

  it('lets steering change the front force without changing rear slip', () => {
    const speed = (steer: number, grip: number) => driftLateralSpeed(18, -1, steer, 0, grip, 1, 10, dt);
    expect(speed(.1, 8)).toBeGreaterThan(speed(-.1, 8));
    expect(speed(.1, 0)).toEqual(speed(-.1, 0));
  });

  it('applies opposite yaw velocities at the axles', () => {
    expect(driftLateralSpeed(18, 0, 0, 1, 8, 0, 10, dt)).toBeLessThan(0);
    expect(driftLateralSpeed(18, 0, 0, 1, 0, 2, 10, dt)).toBeGreaterThan(0);
  });

  it('mirrors the trajectory and preserves a drift under partial countersteer', () => {
    function run(side: number): number {
      const car = new Vehicle('player', 'tofu86', 0xffffff);
      car.speed = 15;
      car.vel.set(0, car.speed);
      car.driftThrottle = 1;
      for (let i = 0; i < 60; i++) {
        const steer = side * (i < 20 ? 1 : -0.5);
        car.step(dt, { throttle: 1, brake: 0, steer, handbrake: i < 12 }, true, 0, {});
      }
      expect(car.drifting).toBeTrue();
      return Math.atan2(car.vel.x, car.vel.y);
    }

    expect(run(1)).toBeCloseTo(-run(-1), 6);
  });
});
