import { factorySpec } from '../services/api/vehicle-spec';
import { CONFIG } from './constants';
import { Vehicle } from './vehicle';

const dt = CONFIG.FIXED_DT;

describe('Drift exit', () => {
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

  it('opens the slide briefly when the rear unloads on a throttle lift before it settles', () => {
    const car = new Vehicle('player', 'bavarian', 0xffffff, { customSpec: factorySpec('bavarian', CONFIG.VEHICLES.bavarian) });
    car.speed = 20;
    car.vel.set(0, car.speed);
    let atLift = 0;
    let peak = 0;
    for (let i = 0; i < 210; i++) {
      car.step(dt, { throttle: i < 120 ? 0.8 : 0, brake: 0, steer: i < 20 ? 1 : 0, handbrake: i < 15 }, true, 0, {});
      if (i === 119) atLift = Math.abs(car.slipAngle);
      if (i >= 120 && i < 140) peak = Math.max(peak, Math.abs(car.slipAngle));
    }
    expect(peak - atLift).toBeGreaterThan(0.015);
    expect(Math.abs(car.slipAngle)).toBeLessThan(CONFIG.DRIFT_EXIT_SLIP);
  });
});
