import { factorySpec } from '../services/api/vehicle-spec';
import { steering } from '../services/game/gamepad';
import { Powertrain } from '../services/powertrain-physics';
import { CONFIG } from './constants';
import { useBaseDrift } from './drift-modes/base-drift.fixture';
import type { VehicleType } from './types';
import { wrapAngle } from './utils';
import { Vehicle } from './vehicle';

const dt = CONFIG.FIXED_DT;
const degrees = 180 / Math.PI;
const roads: { type: VehicleType; surface: string; offroad: number }[] = [
  { type: 'bavarian', surface: 'asphalt', offroad: 0 },
  { type: 'tofu86', surface: 'asphalt', offroad: 0 },
  { type: 'delta', surface: 'gravel', offroad: CONFIG.OFFROAD_GRAVEL },
];

class Slide {
  readonly car: Vehicle;
  private readonly powertrain = new Powertrain();
  spun = false;

  constructor(type: VehicleType, kmh: number, private readonly offroad: number) {
    this.car = new Vehicle('player', type, 0, { customSpec: factorySpec(type, CONFIG.VEHICLES[type]) });
    this.car.speed = kmh / 3.6;
    this.car.vel.set(0, this.car.speed);
    for (let i = 0; i < 16; i++) this.tick(1, 1, true);
  }

  get angle(): number { return this.car.slipAngle * degrees; }
  get kmh(): number { return this.car.groundSpeed() * 3.6; }

  tick(steer: number, throttle: number, handbrake = false): void {
    const input = { steer, throttle, brake: 0, handbrake };
    this.powertrain.step(dt, this.car, input);
    this.car.step(dt, input, !this.offroad, 0, { offroad: this.offroad });
    this.spun ||= this.car.driftSpinT > 0;
  }

  /** Holds the stick, positive into the corner, and reads the settled second. */
  hold(stick: number, seconds = 3.4, throttle = 1): { angle: number; radius: number } {
    const steer = steering(-stick), frames = Math.round(seconds / dt), last = Math.round(1 / dt);
    let angle = 0, distance = 0, turned = 0;
    for (let i = 0; i < frames; i++) {
      const before = Math.atan2(this.car.vel.x, this.car.vel.y);
      this.tick(steer, throttle);
      if (i < frames - last) continue;
      angle += Math.abs(this.angle) / last;
      distance += this.car.groundSpeed() * dt;
      turned += wrapAngle(Math.atan2(this.car.vel.x, this.car.vel.y) - before);
    }
    return { angle, radius: distance / Math.abs(turned) };
  }
}

describe('drift stick window', () => {
  useBaseDrift();
  for (const { type, surface, offroad } of roads) {
    it(`holds a readable angle across the middle of the stick with ${type} on ${surface}`, () => {
      let previous = 0;
      for (const stick of [-0.2, -0.1, 0, 0.1, 0.2, 0.3]) {
        const slide = new Slide(type, 79, offroad);
        const { angle } = slide.hold(stick);
        expect(slide.spun).withContext(`spin at ${stick}`).toBeFalse();
        expect(angle).withContext(`angle at ${stick}`).toBeGreaterThan(25);
        expect(angle).withContext(`angle at ${stick}`).toBeLessThan(50);
        expect(previous - slide.kmh).withContext(`speed step at ${stick}`).toBeLessThan(22);
        previous = slide.kmh;
      }
    });

    it(`straightens within a second and keeps its speed with ${type} on ${surface}`, () => {
      const slide = new Slide(type, 60, offroad);
      slide.hold(0.4, 1.3);
      const side = Math.sign(slide.angle), entry = slide.kmh;
      let time = 0, swing = 0;
      for (let i = 0; i < 120; i++) {
        const angle = slide.angle * side;
        slide.tick(slide.car.drifting && angle > 15 ? -side : 0, 0.4);
        if (angle > 7) time = (i + 1) * dt;
        swing = Math.max(swing, -angle);
      }
      expect(time).toBeLessThan(0.8);
      expect(swing).toBeLessThan(12);
      expect(slide.kmh).toBeGreaterThan(entry * 0.95);
    });
  }

  it('grips again once nearly straight, even with the pedal down', () => {
    for (const { type, offroad } of roads) for (const kmh of [60, 105]) {
      const slide = new Slide(type, kmh, offroad);
      slide.hold(0.4, 1.3);
      const side = Math.sign(slide.angle);
      let time = 0;
      for (let i = 0; i < 120; i++) {
        const angle = slide.angle * side;
        slide.tick(slide.car.drifting && angle > 15 ? -side : 0, 1);
        if (Math.abs(angle) > 7) time = (i + 1) * dt;
      }
      expect(time).withContext(`${type} at ${kmh}`).toBeLessThan(1.1);
    }
  });

  it('needs time to swing the body to the other side, and more of it at speed', () => {
    const swing = (type: VehicleType, kmh: number, offroad: number): number => {
      const slide = new Slide(type, kmh, offroad);
      slide.hold(0, 0.9);
      const side = Math.sign(slide.angle);
      let start = 0;
      for (let i = 1; i < 180; i++) {
        slide.tick(-side, 1);
        const angle = slide.angle * side;
        if (!start && angle < 20) start = i * dt;
        if (angle < -20) return i * dt - start;
      }
      return Infinity;
    };
    for (const { type, offroad } of roads) {
      const slow = swing(type, 60, offroad), fast = swing(type, 105, offroad);
      expect(slow).withContext(type).toBeGreaterThan(0.55);
      expect(slow).withContext(type).toBeLessThan(0.95);
      expect(fast).withContext(type).toBeGreaterThan(slow + 0.05);
      expect(fast).withContext(type).toBeLessThan(1.3);
    }
  });

  it('carries most of the entry speed through an open corner', () => {
    const slide = new Slide('bavarian', 79, 0);
    slide.hold(0);
    expect(slide.car.drifting).toBeTrue();
    expect(slide.kmh).toBeGreaterThan(65);
  });

  it('still wraps a hairpin when the stick goes in and the pedal eases', () => {
    for (const { type, offroad } of roads) {
      const slide = new Slide(type, 50, offroad);
      expect(slide.hold(0.6, 2.4, 0.7).radius).withContext(type).toBeLessThan(13);
      expect(slide.spun).withContext(type).toBeFalse();
    }
  });

  it('spins when the light car is overdriven', () => {
    const slide = new Slide('tofu86', 79, 0);
    slide.hold(1);
    expect(slide.spun).toBeTrue();
  });
});
