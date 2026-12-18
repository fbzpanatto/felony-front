import { factorySpec } from '../services/api/vehicle-spec';
import { PART_BY_ID } from '../services/garage/parts-catalog';
import { desbloqueiosDoAvancado, setupPadrao } from './car-setup';
import { CONFIG } from './constants';
import { differentialLock } from './differential';
import { rearWheelspin } from './drift-wheelspin';
import { applyPartMods } from './part';
import type { VehicleDriveAdapter } from './vehicle-physics';
import { Vehicle } from './vehicle';

type Car = 'tofu86' | 'kaido' | 'sedan' | 'muscle';

function vehicle(type: Car, lock: number, speed: number, drift = false): Vehicle {
  const customSpec = { ...factorySpec(type, CONFIG.VEHICLES[type]), differentialLock: lock || undefined };
  if (drift) applyPartMods(customSpec, [PART_BY_ID.get('drift')!.mods]);
  const car = new Vehicle('player', type, 0xffffff, { customSpec });
  car.speed = speed;
  car.vel.set(0, speed);
  return car;
}

function driftHeld(type: Car, lock: number, pedal: (frame: number) => number, adapter: VehicleDriveAdapter = {}): number {
  const car = vehicle(type, lock, 16, true);
  car.driftThrottle = 1;
  let held = 0;
  for (let i = 0; i < 150; i++) {
    car.step(CONFIG.FIXED_DT, { steer: i < 20 ? 1 : -0.35, throttle: i < 24 ? 1 : pedal(i), brake: 0, handbrake: i < 12 }, true, 0, adapter);
    if (i >= 24 && car.drifting) held++;
  }
  return held;
}

function corner(type: Car, lock: number, speed: number, steer: number, throttle: number): { yaw: number; lateral: number } {
  const car = vehicle(type, lock, speed);
  const start = car.angle;
  let lateral = 0;
  for (let i = 0; i < 90; i++) {
    car.step(CONFIG.FIXED_DT, { steer, throttle, brake: 0, handbrake: false }, true, 0, {});
    lateral = Math.max(lateral, Math.abs(car.lateral));
  }
  return { yaw: car.angle - start, lateral };
}

describe('Workshop differential', () => {
  it('maps diffLock only with the unlocking part and keeps 50 neutral', () => {
    const unlocked = desbloqueiosDoAvancado({ suspension: 0, tire: 3, gearbox: 0, brake: 0 });
    const locked = desbloqueiosDoAvancado({ suspension: 0, tire: 0, gearbox: 0, brake: 0 });
    const setup = (diffLock: number) => ({ ...setupPadrao(), advanced: { diffLock } });
    expect(differentialLock(setupPadrao(), unlocked)).toBeUndefined();
    expect(differentialLock(setup(50), unlocked)).toBeUndefined();
    expect(differentialLock(setup(100), locked)).toBeUndefined();
    expect(differentialLock(setup(100), unlocked)).toBe(1);
    expect(differentialLock(setup(0), unlocked)).toBe(-1);
  });

  it('leaves recorded serra physics untouched', () => {
    const half = () => 0.5;
    expect(driftHeld('tofu86', 1, half, { differential: false })).toBe(driftHeld('tofu86', 0, half, { differential: false }));
  });

  it('holds a part-throttle drift longer as the differential locks', () => {
    const half = () => 0.5;
    const open = driftHeld('tofu86', -1, half);
    const neutral = driftHeld('tofu86', 0, half);
    const locked = driftHeld('tofu86', 1, half);
    expect(open).toBeLessThan(neutral);
    expect(neutral).toBeLessThan(locked);
    const taps = (frame: number) => frame % 18 < 10 ? 1 : 0;
    expect(driftHeld('tofu86', 1, taps)).toBeGreaterThanOrEqual(driftHeld('tofu86', -1, taps));
  });

  it('gives all-wheel drive a smaller open-differential drift penalty than rear drive', () => {
    const half = () => 0.5;
    const rear = driftHeld('tofu86', 0, half) - driftHeld('tofu86', -1, half);
    const all = driftHeld('kaido', 0, half) - driftHeld('kaido', -1, half);
    expect(all).toBeLessThan(rear);
  });

  it('resists tight turns when locked without turning tighter when open', () => {
    const neutral = corner('tofu86', 0, 6, 1, 1).yaw;
    expect(corner('tofu86', 1, 6, 1, 1).yaw).toBeLessThan(neutral * 0.95);
    expect(corner('tofu86', -1, 6, 1, 1).yaw).toBe(neutral);
  });

  it('scales rear-drive power oversteer and front-drive power understeer with lock', () => {
    expect(corner('muscle', -1, 14, 0.7, 1).lateral).toBeLessThan(corner('muscle', 0, 14, 0.7, 1).lateral);
    expect(corner('muscle', 1, 14, 0.7, 1).lateral).toBeGreaterThan(corner('muscle', 0, 14, 0.7, 1).lateral);
    expect(corner('sedan', -1, 16, 0.3, 1).yaw).toBeLessThan(corner('sedan', 0, 16, 0.3, 1).yaw);
  });

  it('never spins the rear wheels past the existing ceiling', () => {
    expect(rearWheelspin(1, 20, 8, 0, false, 1.5)).toBeCloseTo(rearWheelspin(1, 20, 8, 0, false), 10);
    expect(rearWheelspin(1, 2, 8, 0, false, 0.5)).toBeLessThan(rearWheelspin(1, 2, 8, 0, false));
  });
});
