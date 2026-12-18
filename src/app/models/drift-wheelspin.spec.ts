import { factorySpec } from '../services/api/vehicle-spec';
import { PART_BY_ID } from '../services/garage/parts-catalog';
import { CONFIG } from './constants';
import { rearWheelspin } from './drift-wheelspin';
import { applyPartMods } from './part';
import { Vehicle } from './vehicle';

function drift(pedal: (frame: number) => number, type: 'tofu86' | 'sedan' = 'tofu86', throttleSlip = true): Vehicle {
  const customSpec = factorySpec(type, CONFIG.VEHICLES[type]);
  applyPartMods(customSpec, [PART_BY_ID.get('drift')!.mods]);
  const car = new Vehicle('player', type, 0xffffff, { customSpec });
  car.speed = 16;
  car.vel.set(0, 16);
  car.driftThrottle = 1;
  for (let i = 0; i < 84; i++) {
    const steer = i < 20 ? 1 : -0.35;
    const throttle = i < 24 ? 1 : pedal(i);
    car.step(CONFIG.FIXED_DT, { steer, throttle, brake: 0, handbrake: i < 12 }, true, 0, { throttleSlip });
  }
  return car;
}

describe('Throttle control in a drift', () => {
  it('recovers on lift and sustains progressively more angle with power', () => {
    expect(drift(() => 0).drifting).toBeFalse();
    let previous = 0;
    for (const pedal of [0.5, 0.75, 1]) {
      const car = drift(() => pedal);
      expect(car.drifting).toBeTrue();
      expect(car.slipAngle).toBeGreaterThan(previous);
      previous = car.slipAngle;
    }
  });

  it('keeps keyboard taps controllable and leaves front drive unchanged', () => {
    const taps = (frame: number) => frame % 18 < 10 ? 1 : 0;
    const car = drift(taps);
    expect(car.drifting).toBeTrue();
    expect(car.slipAngle).toBeLessThan(drift(() => 1).slipAngle);
    expect(drift(taps, 'sedan').slipAngle).toBe(drift(taps, 'sedan', false).slipAngle);
  });

  it('accounts for rear load and driven axles and bounds slip on loose ground', () => {
    const base = rearWheelspin(1, 5, 10, 0, false);
    expect(rearWheelspin(1, 5, 10, -0.1, false)).toBeLessThan(base);
    expect(rearWheelspin(1, 5, 10, 0, true)).toBeLessThan(base);
    expect(rearWheelspin(1, 10, 0, 0, false) * CONFIG.DRIFT_SPIN_GRIP).toBeLessThan(1);
  });
});
