import { engineWear } from '../models/engine-wear';
import { CONFIG, VEHICLE_SPECS } from '../models/constants';
import type { VehicleType } from '../models/types';
import { Vehicle } from '../models/vehicle';
import type { VehicleControls } from '../models/vehicle-physics';
import { buttons, encodeKeys } from './challenges/drift-run';
import { VirtualTransmission } from './audio/virtual-transmission';
import { Powertrain, manualDrive } from './powertrain-physics';

const dt = CONFIG.FIXED_DT;
const pedals = (over: Partial<VehicleControls> = {}): VehicleControls => ({ throttle: 0, brake: 0, steer: 0, handbrake: false, ...over });

function rolling(type: VehicleType, speed: number): Vehicle {
  const car = new Vehicle('player', type, 0);
  car.angle = 0;
  car.speed = speed;
  car.vel.set(0, speed);
  return car;
}

/** Drives a manual car down to `gear` (0 is first) at a held speed. */
function manual(car: Vehicle, gear: number): Powertrain {
  const powertrain = new Powertrain();
  powertrain.step(dt, car, pedals(), 0);
  const tx: VirtualTransmission = powertrain.mount(car);
  for (let i = 0; i < 16 && tx.gear !== gear; i++) {
    powertrain.step(dt, car, pedals(), tx.gear! < gear ? 1 : -1);
    powertrain.step(dt, car, pedals(), 0);
  }
  expect(tx.gear).toBe(gear);
  for (let i = 0; i < 30; i++) powertrain.step(dt, car, pedals(), 0);
  return powertrain;
}

function hold(powertrain: Powertrain, car: Vehicle, over: Partial<VehicleControls> = {}): VehicleControls {
  const input = pedals(over);
  powertrain.step(dt, car, input, 0);
  return input;
}

describe('Engine braking', () => {
  for (const type of Object.keys(VEHICLE_SPECS) as VehicleType[]) {
    it(`holds the ${type} back harder in every lower gear, within what a road car does`, () => {
      const speeds = new Powertrain().mount(rolling(type, 0)).profile.gearRedlineSpeedsMps;
      const speed = speeds[1] * 0.95;
      const forces = [1, 2].map(gear => {
        const car = rolling(type, speed);
        return hold(manual(car, gear), car).engineBrake!;
      });
      expect(forces[0]).toBeGreaterThan(forces[1]);
      expect(forces[0]).toBeGreaterThan(0.1);
      expect(forces[0]).toBeLessThan(0.4 * 9.81);
    });
  }

  it('slows the car sooner after a downshift, on the flat and down a hill', () => {
    for (const grade of [0, -0.08]) {
      const [low, high] = [1, 3].map(gear => {
        const car = rolling('bavarian', 20);
        const powertrain = manual(car, gear);
        for (let i = 0; i < 120; i++) {
          const input = hold(powertrain, car);
          car.step(dt, input, true, grade);
        }
        return car.speed;
      });
      expect(high - low).toBeGreaterThan(1.5);
    }
  });

  it('gives way to the throttle, a full brake pedal, the clutch and an engine near idle', () => {
    const car = rolling('bavarian', 20);
    const powertrain = manual(car, 1);
    const lifted = hold(powertrain, car).engineBrake!;
    const half = hold(powertrain, car, { throttle: 0.5 }).engineBrake!;
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(lifted);
    expect(hold(powertrain, car, { throttle: 1 }).engineBrake).toBe(0);
    expect(hold(powertrain, car, { brake: 1 }).engineBrake).toBe(0);
    expect(hold(powertrain, car, { handbrake: true }).engineBrake).toBe(0);
    car.speed = 1;
    expect(hold(powertrain, car).engineBrake).toBe(0);
  });

  it('never pushes a stopped car and leaves an airborne one alone', () => {
    const car = rolling('bavarian', 0.2);
    for (let i = 0; i < 60; i++) car.step(dt, pedals({ engineBrake: 3 }), true, 0);
    expect(car.speed).toBe(0);
    const road = { driveGrip: 0, frontGrip: 0, rearGrip: 0, brakeGrip: 0, drag: 0, yawRate: 0, lateral: 0 };
    const [free, braked] = [0, 3].map(engineBrake => {
      const jumper = rolling('bavarian', 20);
      jumper.step(dt, pedals({ engineBrake }), true, 0, { road } as never);
      return jumper.speed;
    });
    expect(braked).toBe(free);
  });

  it('works through the automatic gearbox too, without costing drive', () => {
    const car = rolling('bavarian', 20);
    const powertrain = new Powertrain();
    for (let i = 0; i < 60; i++) powertrain.step(dt, car, pedals({ throttle: 1 }));
    const input = pedals();
    powertrain.step(dt, car, input);
    expect(input.engineBrake).toBeGreaterThan(0);
    expect(input.gearDrive).toBe(1);
  });
});

describe('Manual gearbox', () => {
  const before = engineWear.on;
  beforeEach(() => engineWear.on = false);
  afterEach(() => engineWear.on = before);

  it('moves one gear per lever pull and refuses a downshift past the redline', () => {
    const car = rolling('bavarian', 20);
    const powertrain = manual(car, 3);
    const tx = powertrain.mount(car);
    for (let i = 0; i < 10; i++) powertrain.step(dt, car, pedals(), -1);
    expect(tx.gear).toBe(2);
    for (let i = 0; i < 4; i++) for (const lever of [0, -1]) powertrain.step(dt, car, pedals(), lever);
    expect(tx.gear).toBe(1);
    expect(tx.rpm).toBeLessThan(tx.profile.redlineRpm);
  });

  it('cuts drive at the limiter, weakens a tall gear and keeps first gear full', () => {
    const { profile } = new Powertrain().mount(rolling('charger69', 0));
    const speeds = profile.gearRedlineSpeedsMps;
    expect(manualDrive(profile, 0, 0)).toBe(1);
    expect(manualDrive(profile, 0, speeds[0])).toBe(0);
    expect(manualDrive(profile, 2, 1)).toBeLessThan(0.5);
    expect(manualDrive(profile, 1, speeds[1] * profile.upshiftRpm[1] / profile.redlineRpm)).toBeCloseTo(1, 6);
    expect(manualDrive(profile, speeds.length - 1, speeds.at(-1)! * 2)).toBe(1);
  });

  it('revs the engine above road speed in a powered slide, without touching drive or gears', () => {
    const slide = (drifting: boolean, throttle: number) => {
      const car = rolling('bavarian', 20);
      const powertrain = manual(car, 3);
      car.drifting = drifting;
      car.slipAngle = 0.6;
      let input = pedals();
      for (let i = 0; i < 60; i++) input = hold(powertrain, car, { throttle });
      const { rpm, gear, profile } = powertrain.mount(car);
      return { rpm, gear, drive: input.gearDrive, redline: profile.redlineRpm };
    };
    const grip = slide(false, 1), spin = slide(true, 1);
    expect(spin.rpm).toBeGreaterThan(grip.rpm + 800);
    expect(spin.rpm).toBeLessThan(0.9 * spin.redline);
    expect([spin.gear, spin.drive]).toEqual([grip.gear, grip.drive]);
    expect(slide(true, 0).rpm).toBeCloseTo(grip.rpm, 6);
  });

  it('holds a shallower drift in every taller gear', () => {
    const angles = [2, 3, 4, 5].map(gear => {
      const car = rolling('bavarian', 25);
      const powertrain = manual(car, gear);
      for (let i = 0; i < 600; i++) {
        const input = hold(powertrain, car, { throttle: 1, steer: i < 30 ? 1 : 0.35, handbrake: i < 20 });
        car.step(dt, input, true, 0);
      }
      return Math.abs(car.slipAngle);
    });
    for (let i = 1; i < angles.length; i++) expect(angles[i]).toBeLessThan(angles[i - 1] * 0.95);
  });

  it('records the shifter in the replay only when the gearbox is manual', () => {
    expect(new Set(buttons).size).toBe(256);
    const keys = { KeyW: true, KeyX: true };
    expect(encodeKeys(keys)).toBe('B');
    expect(buttons.indexOf(encodeKeys(keys, true))).toBe(65);
    expect(buttons.indexOf(encodeKeys({ KeyZ: true }, true))).toBe(128);
  });
});
