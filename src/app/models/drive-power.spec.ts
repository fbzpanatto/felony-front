import { factorySpec } from '../services/api/vehicle-spec';
import { CONFIG } from './constants';
import { driveAcceleration, specificPower } from './drive-power';
import { realTopSpeed, Vehicle } from './vehicle';
import type { VehicleSpec, VehicleType } from './types';

const dt = CONFIG.FIXED_DT;
const gas = { throttle: 1, brake: 0, steer: 0, handbrake: false };

function slide(type: VehicleType, kmh: number, angle: number, accel = 1, gearing = 1): Vehicle {
  const spec = factorySpec(type, CONFIG.VEHICLES[type]);
  const customSpec = { ...spec, accel: spec.accel * accel, maxSpeed: spec.maxSpeed * gearing };
  const car = new Vehicle('player', type, 0, { customSpec });
  car.speed = kmh / 3.6;
  car.vel.set(0, car.speed);
  car.angle = car.slipAngle = angle * Math.PI / 180;
  car.lateral = -car.speed * Math.sin(car.angle);
  car.driftSide = car.driftCarry = car.driftThrottle = 1;
  car.drifting = true;
  return car;
}

function launch(type: VehicleType, customSpec: VehicleSpec): number {
  const car = new Vehicle('player', type, 0, { customSpec });
  let ticks = 0;
  while (car.groundSpeed() < 100 / 3.6 && ticks * dt < 15) {
    car.step(dt, gas, true);
    ticks++;
  }
  return ticks * dt;
}

describe('Power-limited drive', () => {
  it('keeps launch traction and delivers constant wheel power at speed', () => {
    const spec = CONFIG.VEHICLES.fuoco;
    const power = specificPower(spec.accel, spec.maxSpeed, spec.cls);
    expect(driveAcceleration(spec.accel, power, 0)).toBe(spec.accel);
    for (const speed of [30, 40, 50]) {
      const car = slide('fuoco', speed * 3.6, 30);
      car.step(dt, gas, true);
      expect(car.driveForce * speed).toBeCloseTo(power * spec.mass, 8);
    }
  });

  it('uses the catalog launch and terminal speed in Organic City', () => {
    for (const type of ['sedan', 'tofu86', 'interceptor'] as const) {
      const stock = CONFIG.VEHICLES[type];
      const factory = factorySpec(type, stock);
      expect(launch(type, factory)).withContext(type).toBe(launch(type, stock));
      expect(realTopSpeed(factory)).withContext(type).toBe(realTopSpeed(stock));
    }
  });

  it('balances the catalog terminal speed under full throttle', () => {
    for (const type of Object.keys(CONFIG.VEHICLES) as VehicleType[]) {
      const spec = CONFIG.VEHICLES[type];
      for (const customSpec of [spec, factorySpec(type, spec)]) {
        const car = new Vehicle('player', type, 0, { customSpec });
        const speed = realTopSpeed(customSpec);
        car.speed = speed;
        car.vel.set(0, speed);
        car.step(dt, gas, true);
        expect(car.speed).withContext(type).toBeCloseTo(speed, 8);
      }
    }
  });

  it('holds an 80 km/h Esprit drift near 30 degrees for two seconds', () => {
    const car = slide('esprit', 80, 30);
    const control = { ...gas, throttle: 0.9, steer: -0.02 };
    for (let frame = 0; frame < 120; frame++) {
      car.step(dt, control, true);
      expect(car.drifting).toBeTrue();
      expect(Math.abs(car.speed * 3.6 - 80)).toBeLessThanOrEqual(5);
    }
    expect(Math.abs(car.slipAngle * 180 / Math.PI - 30)).toBeLessThan(2);
  });

  it('sheds about half a g in a deep stock slide under power', () => {
    for (const angle of [40, 45, 50]) {
      const car = slide('esprit', 80, angle);
      const start = car.speed;
      car.step(dt, gas, true);
      const loss = (start - car.speed) / (9.81 * dt);
      expect(loss).toBeGreaterThanOrEqual(0.4);
      expect(loss).toBeLessThanOrEqual(0.6);
    }
  });

  it('cannot accelerate sideways with 2.6 times the launch force and taller gearing', () => {
    for (const type of ['fuoco', 'esprit'] as const) {
      for (const kmh of [150, 175, 200]) {
        for (const angle of [-45, -30, 30, 45]) {
          const car = slide(type, kmh, angle, 2.6, 1.15);
          const start = car.speed;
          car.step(dt, gas, true);
          expect(car.speed).withContext(type).toBeLessThanOrEqual(start);
        }
      }
    }
  });
});
