import { factorySpec } from '../services/api/vehicle-spec';
import { setDriftFeel } from '../services/game/drift-feel-trial';
import { CONFIG } from './constants';
import type { VehicleType } from './types';
import { Vehicle } from './vehicle';

const dt = CONFIG.FIXED_DT;
const roads: { type: VehicleType; kmh: number; offroad: number }[] = [
  { type: 'bavarian', kmh: 75, offroad: 0 },
  { type: 'tofu86', kmh: 75, offroad: 0 },
  { type: 'delta', kmh: 75, offroad: CONFIG.OFFROAD_GRAVEL },
];

/** Slide angle after holding the stick for three seconds, negative stick being countersteer; NaN once the slide is over. */
function hold(type: VehicleType, kmh: number, offroad: number, stick: number): number {
  const car = new Vehicle('player', type, 0, { customSpec: factorySpec(type, CONFIG.VEHICLES[type]) });
  car.speed = kmh / 3.6;
  car.vel.set(0, car.speed);
  for (let i = 0; i < 196; i++) {
    const entry = i < 16;
    car.step(dt, { steer: entry ? 1 : stick, throttle: 1, brake: 0, handbrake: entry }, !offroad, 0, { offroad });
    if (!entry && !car.drifting) return NaN;
  }
  return car.slipAngle * 180 / Math.PI;
}

describe('drift held by countersteer', () => {
  afterEach(() => setDriftFeel('now'));

  for (const { type, kmh, offroad } of roads) {
    it(`needs the wheel turned out to hold the slide with ${type}`, () => {
      setDriftFeel('counter');
      const held = hold(type, kmh, offroad, -0.5);
      expect(held).toBeGreaterThan(20);
      expect(held).toBeLessThan(50);
      expect(hold(type, kmh, offroad, 0)).toBeGreaterThan(held + 8);
    });

    it(`swings to the other side at full countersteer with ${type}`, () => {
      setDriftFeel('counter');
      expect(hold(type, kmh, offroad, -1)).toBeLessThan(-20);
    });
  }

  it('leaves the released drift as it was once switched back', () => {
    const before = hold('bavarian', 75, 0, 0.2);
    setDriftFeel('counter');
    expect(hold('bavarian', 75, 0, 0.2)).not.toBe(before);
    setDriftFeel('now');
    expect(hold('bavarian', 75, 0, 0.2)).toBe(before);
  });
});
