import { factorySpec } from '../services/api/vehicle-spec';
import { realTopSpeed } from './vehicle-physics';
import { CONFIG } from './constants';
import { useBaseDrift } from './drift-modes/base-drift.fixture';
import { applyPartMods } from './part';
import type { VehicleSpec, VehicleType } from './types';
import { Vehicle } from './vehicle';

const DT = CONFIG.FIXED_DT;
const coast = { throttle: 0, brake: 0, steer: 0, handbrake: false };

function atSpeed(type: VehicleType, speed: number, customSpec?: VehicleSpec): Vehicle {
  const car = new Vehicle('player', type, 0xffffff, { customSpec });
  car.speed = speed;
  car.vel.set(0, speed);
  return car;
}

function turn(car: Vehicle, steer: number, throttle: number, frames: number): number {
  let peakSlip = 0;
  for (let i = 0; i < frames; i++) {
    car.step(DT, { ...coast, steer, throttle }, true);
    peakSlip = Math.max(peakSlip, Math.abs(car.slipAngle));
  }
  return peakSlip;
}

function drift(car: Vehicle): number {
  let peakSlip = 0;
  for (let i = 0; i < 120; i++) {
    const handbrake = i < 22;
    const throttle = i < 69 ? 1 : 0;
    const steer = handbrake ? 1 : throttle ? -0.8 : 0;
    car.step(DT, { ...coast, steer, throttle, handbrake }, true);
    peakSlip = Math.max(peakSlip, Math.abs(car.slipAngle));
  }
  return peakSlip;
}

describe('Vehicle handling balance', () => {
  useBaseDrift();
  it('turns in faster with the stock Tofu mass than with a heavier identical chassis', () => {
    const tofu = atSpeed('tofu86', 12);
    const heavier = atSpeed('tofu86', 12, { ...tofu.spec, mass: 1.35 });
    for (const car of [tofu, heavier]) car.step(DT, { ...coast, steer: 1 }, true);
    expect(tofu.angle).toBeGreaterThan(heavier.angle);
    expect(tofu.spec.maxLateralG).toBe(heavier.spec.maxLateralG);
  });

  it('keeps the Chevette a light rear-drive street car with recoverable slip', () => {
    const spec = factorySpec('chevette', CONFIG.VEHICLES.chevette);
    const car = atSpeed('chevette', 18, spec);
    expect(spec.drivetrain).toBe('rwd');
    expect(spec.mass).toBeLessThan(CONFIG.VEHICLES.gol.mass);
    expect(realTopSpeed(spec) * 3.6).toBeCloseTo(125.4, 1);
    expect(drift(car)).toBeGreaterThan(0.35);
    turn(car, 0, 0, 120);
    expect(Math.abs(car.slipAngle)).toBeLessThan(0.05);
  });

  it('keeps the stock Strong Rage at its Organic City targets', () => {
    const spec = factorySpec('powerrage', CONFIG.VEHICLES.powerrage);
    expect(spec.mass).toBe(1.28);
    expect(spec.maxLateralG).toBe(1.02);
    expect(realTopSpeed(spec) * 3.6).toBeCloseTo(178, 1);
  });

  it('matches the stock 0–100 km/h targets on level asphalt', () => {
    const targets = [
      ['kaido', 5], ['kanjo', 5.9], ['esprit', 6], ['tofu86', 6.7],
      ['fuoco', 4.1], ['countach', 4.5], ['sedan', 8], ['apex', 5.3], ['powerrage', 4.8], ['ttrscup', 3.55],
      ['ronin', 4.6], ['kansainx', 6.7], ['moto', 3.5], ['superbike', 3.0], ['muscle', 4.6], ['pickup', 6.2],
      ['charger69', 6.5], ['bavarian', 4.7], ['escort', 5.7], ['gol', 10.3], ['chevette', 13.15], ['delta', 5.85], ['dmc', 10.5],
      ['shogun', 4.9], ['interceptor', 5.5]
    ] as const;
    for (const [type, seconds] of targets) {
      const car = atSpeed(type, 0);
      let frames = 0;
      while (car.groundSpeed() < 100 / 3.6 && frames * DT < seconds + 1) {
        car.step(DT, { ...coast, throttle: 1 }, true);
        frames++;
      }
      expect(frames * DT).withContext(type).toBeCloseTo(seconds, 1);
    }
  });

  it('matches stock service-brake stopping distances on level asphalt', () => {
    const mph70 = 70 * 0.44704, mph60 = 60 * 0.44704, kmh100 = 100 / 3.6;
    const targets = [
      ['kaido', mph70, 48.46], ['kanjo', mph70, 49.99], ['esprit', mph70, 52.12],
      ['tofu86', kmh100, 41.5], ['fuoco', mph70, 66.45], ['countach', mph70, 59.74],
      ['sedan', mph70, 58.83], ['apex', mph70, 47.55], ['powerrage', kmh100, 36], ['ttrscup', kmh100, 31], ['ronin', mph70, 48.77],
      ['kansainx', mph70, 49.99], ['moto', kmh100, 40.1], ['superbike', kmh100, 37.6], ['muscle', mph60, 49.07],
      ['charger69', mph60, 43.59], ['bavarian', kmh100, 34], ['escort', mph70, 49.38], ['gol', kmh100, 44.6], ['chevette', kmh100, 49], ['delta', kmh100, 40.67],
      ['dmc', mph70, 62.79], ['shogun', mph70, 49.99], ['interceptor', mph70, 49.68],
    ] as const;
    for (const [type, speed, metres] of targets) {
      const car = atSpeed(type, speed);
      for (let frame = 0; frame < 600 && car.vel.y > 0; frame++) {
        car.step(DT, { ...coast, brake: 1 }, true);
      }
      expect(car.vel.y).withContext(type).toBeLessThanOrEqual(0);
      expect(Math.abs(car.pos.y - metres)).withContext(type).toBeLessThan(0.2);
    }
  });

  it('lets Ronin drift deliberately with less slip than the previous setup and recover cleanly', () => {
    const stock = atSpeed('ronin', 21);
    const previous = atSpeed('ronin', 21, { ...stock.spec, driftGrip: 0.9, steerMax: 0.65 });
    const tunedSpec = { ...stock.spec };
    applyPartMods(tunedSpec, [{ grip: 15, driftGrip: -30 }]);
    const tuned = atSpeed('ronin', 21, tunedSpec);
    const stockSlip = drift(stock);

    expect(stockSlip).toBeGreaterThan(0.35);
    expect(stockSlip).toBeLessThan(drift(previous));
    expect(drift(tuned)).toBeGreaterThan(stockSlip);
    for (const car of [stock, tuned]) {
      expect(car.drifting).toBeFalse();
      expect(Math.abs(car.slipAngle)).toBeLessThan(0.04);
      expect(car.speed).toBeGreaterThan(CONFIG.DRIFT_MIN_SPEED);
    }
    expect(turn(atSpeed('ronin', 21), 1, 1, 60)).toBeLessThan(0.1);
  });

  it('builds Muscle rear slip under power and recovers when the driver lifts', () => {
    const stock = atSpeed('muscle', 16);
    const withoutPowerSlip = atSpeed('muscle', 16, { ...stock.spec, powerOversteer: 0 });
    const initialSlip = turn(stock, 1, 1, 5);
    const peakSlip = turn(stock, 1, 1, 55);

    expect(initialSlip).toBeLessThan(0.07);
    expect(peakSlip).toBeGreaterThan(turn(withoutPowerSlip, 1, 1, 60) * 1.45);
    expect(peakSlip).toBeLessThan(0.25);
    expect(turn(atSpeed('muscle', 44), 1, 1, 60)).toBeLessThan(0.08);
    expect(stock.drifting).toBeFalse();
    turn(stock, 0, 0, 30);
    expect(Math.abs(stock.slipAngle)).toBeLessThan(0.03);
  });

  it('improves Charger steering at parking speeds in both directions', () => {
    for (const speed of [4, -4]) {
      const stock = atSpeed('charger69', speed);
      const previous = atSpeed('charger69', speed, { ...stock.spec, steerRate: 2.8, steerMax: 0.45 });
      const modern = atSpeed('muscle', speed);
      for (const car of [stock, previous, modern]) turn(car, 1, 0, 20);

      expect(Math.abs(stock.angle)).toBeGreaterThan(Math.abs(previous.angle));
      expect(Math.abs(stock.angle)).toBeLessThan(Math.abs(modern.angle));
    }
  });

  it('gives Charger a smaller power slide than Muscle under the same inputs', () => {
    const charger = atSpeed('charger69', 16);
    const legacy = atSpeed('charger69', 16, { ...charger.spec, powerOversteer: 0 });
    const slip = turn(charger, 1, 1, 60);

    expect(slip).toBeGreaterThan(turn(legacy, 1, 1, 60) * 1.45);
    expect(slip).toBeLessThan(turn(atSpeed('muscle', 16), 1, 1, 60));
    expect(charger.drifting).toBeFalse();
    turn(charger, 0, 0, 30);
    expect(Math.abs(charger.slipAngle)).toBeLessThan(0.04);
  });

  it('makes front-wheel drive run wider under power and preserves coasting steering', () => {
    const frontSpec = CONFIG.VEHICLES.hatch;
    const legacySpec = { ...frontSpec, drivetrain: undefined };
    const front = atSpeed('hatch', 12, frontSpec);
    const legacy = atSpeed('hatch', 12, legacySpec);
    const frontSlip = turn(front, 1, 1, 60);

    expect(frontSlip).toBeLessThan(0.10);
    turn(legacy, 1, 1, 60);
    expect(front.angle).toBeLessThan(legacy.angle - 0.012);
    const rolling = atSpeed('hatch', 12, frontSpec);
    const rollingLegacy = atSpeed('hatch', 12, legacySpec);
    turn(rolling, 1, 0, 60);
    turn(rollingLegacy, 1, 0, 60);
    expect(rolling.angle).toBeCloseTo(rollingLegacy.angle, 8);
  });

  it('starts drifting at 25 km/h and sustains it down to 20 km/h', () => {
    const car = atSpeed('bavarian', 25 / 3.6);
    const slide = { ...coast, steer: 1, handbrake: true };
    car.step(DT, slide, true);
    expect(car.drifting).toBeTrue();
    expect(car.driftKickT).toBeGreaterThan(0);
    for (const [kmh, expected] of [[22, true], [20, true], [19.9, false], [24.9, false], [25, true]] as const) {
      car.speed = kmh / 3.6;
      car.vel.set(0, car.speed);
      car.step(DT, slide, true);
      expect(car.drifting).withContext(String(kmh)).toBe(expected);
    }
  });

  it('holds full drift carry under power across drivetrain types after releasing the handbrake', () => {
    const spec = CONFIG.VEHICLES.shogun;
    for (const drivetrain of ['fwd', 'awd', 'rwd'] as const) {
      const car = atSpeed('shogun', 21, { ...spec, drivetrain });
      for (let frame = 0; frame < 18; frame++) {
        car.step(DT, { ...coast, steer: 0.85, throttle: 1, handbrake: true }, true);
      }
      turn(car, -0.55, 1, 48);

      expect(car.drifting).withContext(drivetrain).toBeTrue();
      expect(car.driftCarry).withContext(drivetrain).toBe(1);

      turn(car, 0, 0, 72);
      expect(car.drifting).withContext(drivetrain).toBeFalse();
      expect(Math.abs(car.slipAngle)).withContext(drivetrain).toBeLessThan(0.03);
    }
  });
});
