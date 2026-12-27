import { factorySpec } from '../services/api/vehicle-spec';
import { CONFIG } from './constants';
import { useBaseDrift } from './drift-modes/base-drift.fixture';
import { Vehicle } from './vehicle';

const dt = CONFIG.FIXED_DT;

describe('Drift exit', () => {
  useBaseDrift();
  it('straightens the body no faster than the exit slip rate after a front-drive slide ends', () => {
    const car = new Vehicle('player', 'kansainx', 0xffffff);
    car.speed = 25;
    car.vel.set(0, car.speed);
    let ended = false;
    let fastest = 0;
    let previous = 0;
    for (let i = 0; i < 120; i++) {
      const sliding = i < 50;
      car.step(dt, sliding ? { throttle: 1, brake: 0, steer: 1, handbrake: i < 15 } : { throttle: 0, brake: 0, steer: 0, handbrake: false }, true, 0, {});
      const slip = Math.abs(car.slipAngle);
      if (ended) fastest = Math.max(fastest, (previous - slip) / dt);
      ended ||= !sliding && !car.drifting;
      previous = slip;
    }
    expect(ended).toBeTrue();
    expect(fastest).toBeLessThanOrEqual(CONFIG.DRIFT_EXIT_SLIP_RATE * 1.01);
    expect(previous).toBeLessThan(CONFIG.DRIFT_EXIT_SLIP);
  });

  it('opens the slide only a little on a full release and regrips within about a second', () => {
    const car = new Vehicle('player', 'bavarian', 0xffffff, { customSpec: factorySpec('bavarian', CONFIG.VEHICLES.bavarian) });
    car.speed = 130 / 3.6;
    car.vel.set(0, car.speed);
    for (let i = 0; i < 120; i++) {
      const steer = i < 10 ? 1 : Math.abs(car.slipAngle) > 0.52 ? -0.3 : 0.3;
      car.step(dt, { throttle: 1, brake: 0, steer, handbrake: i < 8 }, true, 0, {});
    }
    const atRelease = Math.abs(car.slipAngle);
    let peak = atRelease;
    let straight = -1;
    for (let i = 0; i < 120; i++) {
      car.step(dt, { throttle: 0, brake: 0, steer: 0, handbrake: false, selfAlign: true }, true, 0, {});
      peak = Math.max(peak, Math.abs(car.slipAngle));
      if (straight < 0 && Math.abs(car.slipAngle) < CONFIG.DRIFT_EXIT_SLIP) straight = i * dt;
    }
    expect(atRelease).toBeGreaterThan(0.35);
    expect(peak - atRelease).toBeLessThan(5 * Math.PI / 180);
    expect(straight).toBeGreaterThan(0);
    expect(straight).toBeLessThan(1.1);
  });
});
