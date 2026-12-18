import { CONFIG } from './constants';
import { driftLateralSpeed } from './drift-axles';
import { Vehicle } from './vehicle';

const dt = CONFIG.FIXED_DT;

describe('Drift axle grip', () => {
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
    function run(side: number, driftAxles: boolean): number {
      const car = new Vehicle('player', 'tofu86', 0xffffff);
      car.speed = 15;
      car.vel.set(0, car.speed);
      car.driftThrottle = 1;
      for (let i = 0; i < 60; i++) {
        const steer = side * (i < 20 ? 1 : -0.5);
        car.step(dt, { throttle: 1, brake: 0, steer, handbrake: i < 12 }, true, 0, { driftAxles });
      }
      expect(car.drifting).toBeTrue();
      return Math.atan2(car.vel.x, car.vel.y);
    }

    const right = run(1, true);
    expect(right).toBeCloseTo(-run(-1, true), 6);
    expect(right).toBeGreaterThan(run(1, false));
  });
});
