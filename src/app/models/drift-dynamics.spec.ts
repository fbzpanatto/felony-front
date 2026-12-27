import { factorySpec } from '../services/api/vehicle-spec';
import { CONFIG } from './constants';
import { useBaseDrift } from './drift-modes/base-drift.fixture';
import { DriftDynamics } from './drift-dynamics';
import { Vehicle } from './vehicle';

const dt = CONFIG.FIXED_DT;
const gas = { throttle: 1, steer: 0, brake: 0, handbrake: false };

function stock(type: 'sedan' | 'apex', degrees = 0): Vehicle {
  const customSpec = factorySpec(type, CONFIG.VEHICLES[type]);
  const car = new Vehicle('player', type, 0xffffff, { customSpec });
  car.speed = 28 / 3.6;
  car.vel.set(0, car.speed);
  car.driftThrottle = 1;
  if (degrees) {
    car.angle = car.slipAngle = degrees * Math.PI / 180;
    car.lateral = -car.speed * Math.sin(car.angle);
    car.drifting = true;
    car.driftCarry = car.driftSide = 1;
  }
  return car;
}

/** Seconds to throw a slide held at `kmh` from one side to 20 degrees on the other. */
function sideChange(type: 'bavarian' | 'tofu86', kmh: number): number {
  const car = new Vehicle('player', type, 0, { customSpec: factorySpec(type, CONFIG.VEHICLES[type]) });
  car.speed = kmh / 3.6;
  car.vel.set(0, car.speed);
  for (let i = 0; i < 240; i++) {
    const steer = i < 14 ? 1 : i < 75 ? 0.15 : -1;
    car.step(dt, { throttle: i < 14 ? 1 : 0.7, brake: 0, steer, handbrake: i < 14 }, true);
    const pace = kmh / 3.6 / car.groundSpeed();
    car.speed *= pace;
    car.lateral *= pace;
    car.vel.multiplyScalar(pace);
    if (i >= 75 && car.slipAngle < -20 * Math.PI / 180) return (i - 75) * dt;
  }
  return Infinity;
}

describe('Organic City stock drift', () => {
  useBaseDrift();
  for (const type of ['bavarian', 'tofu86'] as const) {
    it(`does not flick the ${type} across quicker as it slows`, () => {
      const fast = sideChange(type, 80);
      expect(fast).toBeLessThan(1.4);
      for (const kmh of [30, 40, 50, 60]) {
        const slow = sideChange(type, kmh);
        expect(slow).withContext(String(kmh)).toBeGreaterThan(0.9 * fast);
        expect(slow).withContext(String(kmh)).toBeLessThan(1.4 * fast);
      }
    });
  }

  for (const type of ['sedan', 'apex'] as const) {
    for (const side of [-1, 1]) {
      it(`links a low-speed S in the ${type} starting on side ${side}`, () => {
        const car = stock(type);
        for (let i = 0; i <= 115; i++) {
          const steer = i < 20 ? side : i < 78 ? -side : 0;
          car.step(dt, { ...gas, steer, handbrake: i < 12 }, true);
          expect(car.drifting).withContext(String(i)).toBeTrue();
          if (i === 20) expect(side * car.slipAngle).toBeGreaterThan(0.35);
        }
        expect(side * car.slipAngle).toBeLessThan(-0.2);
        expect(car.speed * 3.6).toBeGreaterThan(32);
      });
    }
  }

  it('preserves angular velocity when the apex spins', () => {
    const car = stock('apex', 24);
    const lock = { ...gas, steer: 1 };
    let delta = 0;
    for (let i = 0; i < 120 && !car.driftSpinT; i++) {
      const start = car.angle;
      car.step(dt, lock, true);
      delta = car.angle - start;
    }
    expect(car.driftSpinT).toBeGreaterThan(0);
    expect(car.slipAngle).toBeGreaterThan(1);
    const before = car.angle;
    car.step(dt, lock, true);
    expect(car.angle - before).toBeCloseTo(delta, 6);
    for (let i = 0; i < 65; i++) car.step(dt, { ...gas, throttle: 0 }, true);
    expect(car.driftSpinT).toBe(0);
    expect(car.speed).toBeGreaterThanOrEqual(0);
  });

  it('lets the sedan pull out of full-lock power oversteer inside the edge grace', () => {
    const car = stock('sedan', 24);
    let peak = 0;
    for (let i = 0; i < 120; i++) {
      car.step(dt, { ...gas, steer: 1 }, true);
      peak = Math.max(peak, car.slipAngle);
      expect(car.driftSpinT).withContext(String(i)).toBe(0);
    }
    expect(peak).toBeGreaterThan(CONFIG.DRIFT_SPIN_SLIP - CONFIG.DRIFT_SPIN_MARGIN);
  });

  it('recovers speed under power without giving the sedan free speed on lift', () => {
    const sedan = stock('sedan', 24);
    const apex = stock('apex', 24);
    const coast = stock('sedan', 24);
    for (let i = 0; i < 180; i++) {
      sedan.step(dt, gas, true);
      apex.step(dt, gas, true);
      coast.step(dt, { ...gas, throttle: 0 }, true);
    }
    expect(sedan.drifting && apex.drifting).toBeTrue();
    expect(sedan.speed * 3.6).toBeGreaterThan(35);
    expect(apex.speed).toBeGreaterThan(sedan.speed);
    expect(coast.speed * 3.6).toBeLessThan(28);
  });

  it('spins only after the edge grace, drains it on recovery and spins at once past the hard limit', () => {
    const dynamics = new DriftDynamics();
    const limit = CONFIG.DRIFT_SPIN_SLIP;
    const slip = limit - 0.1;
    expect(dynamics.losesGrip(slip, limit, slip + 0.03, dt)).toBeFalse();
    let frames = 1;
    while (!dynamics.losesGrip(slip, limit, slip - 0.03, dt)) frames++;
    expect(frames * dt).toBeCloseTo(CONFIG.DRIFT_EDGE_GRACE, 1);
    dynamics.reset();
    for (let i = 0; i < frames - 2; i++) expect(dynamics.losesGrip(slip, limit, slip - 0.03, dt)).toBeFalse();
    for (let i = 0; i < frames; i++) expect(dynamics.losesGrip(limit - 0.3, limit, limit - 0.29, dt)).toBeFalse();
    expect(dynamics.losesGrip(slip, limit, slip - 0.03, dt)).toBeFalse();
    expect(dynamics.losesGrip(limit + CONFIG.DRIFT_SPIN_HARD, limit, limit + CONFIG.DRIFT_SPIN_HARD, dt)).toBeTrue();
  });
});
