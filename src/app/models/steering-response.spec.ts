import { factorySpec } from '../services/api/vehicle-spec';
import { steering } from '../services/game/gamepad';
import { CONFIG } from './constants';
import type { VehicleType } from './types';
import { wrapAngle } from './utils';
import { Vehicle } from './vehicle';
import { terrainGrip } from './vehicle-physics';

const dt = CONFIG.FIXED_DT;

class Track {
  readonly car: Vehicle;
  yaw = 0;
  bend = 0;

  constructor(type: VehicleType, private readonly kmh: number) {
    this.car = new Vehicle('player', type, 0, { customSpec: factorySpec(type, CONFIG.VEHICLES[type]) });
    this.car.speed = kmh / 3.6;
    this.car.vel.set(0, this.car.speed);
  }

  /** One tick at a held speed. `yaw` is the body's turn rate and `bend` the path's cornering force in g. */
  tick(steer: number, throttle = 0.25, handbrake = false, offroad = 0): void {
    const { car } = this, angle = car.angle, path = Math.atan2(car.vel.x, car.vel.y);
    car.step(dt, { steer, throttle, brake: 0, handbrake }, !offroad, 0, { offroad });
    this.yaw = wrapAngle(car.angle - angle) / dt;
    this.bend = Math.abs(wrapAngle(Math.atan2(car.vel.x, car.vel.y) - path)) / dt * car.groundSpeed() / 9.81;
    const pace = this.kmh / 3.6 / car.groundSpeed();
    if (!car.drifting) {
      car.speed *= pace;
      car.vel.multiplyScalar(pace);
    }
  }

  settle(stick: number): number {
    for (let i = 0; i < 120; i++) this.tick(steering(-stick));
    return this.bend;
  }
}

describe('steering response', () => {
  for (const type of ['bavarian', 'tofu86', 'delta'] as const) for (const kmh of [40, 60, 105, 130]) {
    it(`spreads the corner over the whole stick in the ${type} at ${kmh} km/h`, () => {
      const full = new Track(type, kmh).settle(1);
      expect(full).toBeCloseTo(factorySpec(type, CONFIG.VEHICLES[type]).maxLateralG!, 1);
      const share = [0.3, 0.5, 0.7].map(stick => new Track(type, kmh).settle(stick) / full);
      expect(share[0]).toBeLessThan(0.25);
      expect(share[1]).toBeGreaterThan(0.3);
      expect(share[1]).toBeLessThan(0.5);
      expect(share[2]).toBeGreaterThan(0.6);
      expect(share[2]).toBeLessThan(0.85);
    });

    it(`gives the ${type} a body to turn at ${kmh} km/h`, () => {
      const track = new Track(type, kmh), rates: number[] = [];
      for (let i = 0; i < 120; i++) {
        track.tick(1);
        rates.push(track.yaw);
      }
      const time = (rates.findIndex(rate => rate >= 0.9 * rates[119]) + 1) * dt;
      expect(time).toBeGreaterThan(0.12);
      expect(time).toBeLessThan(0.3);
    });
  }

  it('keeps the full lock for parking', () => {
    const track = new Track('bavarian', 6);
    track.settle(1);
    expect(6 / 3.6 / track.yaw).toBeLessThan(4.5);
  });

  for (const { type, offroad } of [{ type: 'bavarian', offroad: 0 }, { type: 'delta', offroad: CONFIG.OFFROAD_GRAVEL }] as const) {
    it(`bends a ${type} slide no harder than its tyres allow`, () => {
      const track = new Track(type, 80);
      let peak = 0;
      for (let i = 0; i < 90; i++) {
        track.tick(1, 1, i < 16, offroad);
        if (track.car.drifting) peak = Math.max(peak, track.bend);
      }
      const hold = track.car.spec.maxLateralG! * terrainGrip(offroad);
      expect(peak).toBeGreaterThan(hold);
      expect(peak).toBeLessThan(hold * CONFIG.DRIFT_PATH_GRIP * 1.02);
    });
  }
});
