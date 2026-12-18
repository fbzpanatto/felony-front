import { factorySpec } from '../../src/app/services/api/vehicle-spec';
import { PART_BY_ID } from '../../src/app/services/garage/parts-catalog';
import { CONFIG } from '../../src/app/models/constants';
import { applyPartMods } from '../../src/app/models/part';
import type { VehicleSpec, VehicleType } from '../../src/app/models/types';
import type { VehicleControls } from '../../src/app/models/vehicle-physics';
import { Vehicle } from '../../src/app/models/vehicle';

type Build = 'original' | 'preparado' | 'drift';
type Spec = { -readonly [K in keyof VehicleSpec]: VehicleSpec[K] };

const DT = CONFIG.FIXED_DT;
const KMH = CONFIG.MS_TO_KMH;
const PARTS = ['engine-forged', 'turbo-twin', 'brake-sixpot', 'susp-bars', 'chassis-cage', 'gearbox-close'];

function spec(type: VehicleType, build: Build): VehicleSpec {
  const out: Spec = { ...factorySpec(type, CONFIG.VEHICLES[type]) };
  if (build === 'original') return out;
  const tire = PART_BY_ID.get(build === 'drift' ? 'drift' : 'semi-slick')!;
  applyPartMods(out, [...PARTS.map(id => PART_BY_ID.get(id)!.mods), tire.mods], tire.mods.grip);
  return out;
}

function car(type: VehicleType, build: Build, speed: number): Vehicle {
  const vehicle = new Vehicle('player', type, 0xffffff, { customSpec: spec(type, build) });
  vehicle.speed = speed;
  vehicle.vel.set(0, speed);
  return vehicle;
}

function drive(vehicle: Vehicle, frames: number, control: (frame: number) => Partial<VehicleControls>, each?: (frame: number) => void): void {
  for (let i = 0; i < frames; i++) {
    vehicle.step(DT, { steer: 0, throttle: 0, brake: 0, handbrake: false, ...control(i) }, true, 0, {});
    each?.(i);
  }
}

function launch(type: VehicleType, build: Build): number {
  const vehicle = car(type, build, 0);
  for (let i = 0; i < 60 * 30; i++) {
    drive(vehicle, 1, () => ({ throttle: 1 }));
    if (vehicle.speed * KMH >= 100) return (i + 1) * DT;
  }
  return NaN;
}

function braking(type: VehicleType, build: Build): number {
  const vehicle = car(type, build, 100 / KMH);
  let distance = 0;
  for (let i = 0; i < 60 * 10 && vehicle.speed > 0.1; i++) drive(vehicle, 1, () => ({ brake: 1 }), () => distance += vehicle.speed * DT);
  return distance;
}

function corner(type: VehicleType, build: Build, speed: number, steer: number, throttle: number, frames = 60): { yaw: number; slip: number } {
  const vehicle = car(type, build, speed);
  const start = vehicle.angle;
  let slip = 0;
  drive(vehicle, frames, () => ({ steer, throttle }), () => slip = Math.max(slip, Math.abs(vehicle.slipAngle)));
  return { yaw: Math.abs(vehicle.angle - start) * 180 / Math.PI, slip: slip * 180 / Math.PI };
}

function sCurve(type: VehicleType, build: Build): number {
  const vehicle = car(type, build, 70 / KMH);
  const start = vehicle.angle;
  let low = 0;
  let high = 0;
  drive(vehicle, 180, i => ({ steer: Math.floor(i / 36) % 2 ? -0.7 : 0.7, throttle: 0.6 }), i => {
    if (i < 36) return;
    low = Math.min(low, vehicle.angle - start);
    high = Math.max(high, vehicle.angle - start);
  });
  return (high - low) * 180 / Math.PI;
}

function liftOff(type: VehicleType, build: Build): number {
  const steady = car(type, build, 80 / KMH);
  const lifted = car(type, build, 80 / KMH);
  const a = steady.angle;
  const b = lifted.angle;
  drive(steady, 60, () => ({ steer: 0.5, throttle: 0.5 }));
  drive(lifted, 60, i => ({ steer: 0.5, throttle: i < 30 ? 0.5 : 0, brake: i < 30 ? 0 : 0.4 }));
  return Math.abs(lifted.angle - b) * 180 / Math.PI - Math.abs(steady.angle - a) * 180 / Math.PI;
}

function drift(type: VehicleType, build: Build, pedal: (frame: number) => number): { held: number; angle: number; recover: number } {
  const vehicle = car(type, build, 16);
  vehicle.driftThrottle = 1;
  let held = 0;
  let angle = 0;
  let ended = -1;
  let recover = NaN;
  drive(vehicle, 240, i => ({ steer: i < 20 ? 1 : -0.35, throttle: i < 24 ? 1 : pedal(i), handbrake: i < 12 }), i => {
    if (i < 24) return;
    if (vehicle.drifting) {
      held++;
      angle = Math.max(angle, Math.abs(vehicle.slipAngle));
    } else if (ended < 0) {
      ended = i;
    }
    if (ended >= 0 && Number.isNaN(recover) && Math.abs(vehicle.lateral) < 0.5) recover = (i - ended) * DT;
  });
  return { held: held * DT, angle: angle * 180 / Math.PI, recover };
}

const fixed = (value: number, digits = 1) => Number.isFinite(value) ? value.toFixed(digits) : '—';

function measure(type: VehicleType, build: Build): Record<string, string> {
  const top = car(type, build, 0);
  drive(top, 60 * 40, () => ({ throttle: 1 }));
  const tight = corner(type, build, 6, 1, 1);
  const fast = corner(type, build, 90 / KMH, 0.4, 1, 90);
  const half = drift(type, build, () => 0.5);
  const full = drift(type, build, () => 1);
  const taps = drift(type, build, i => i % 18 < 10 ? 1 : 0);
  return {
    '0-100 s': fixed(launch(type, build), 2),
    'final km/h': fixed(top.speed * KMH, 0),
    'freio 100-0 m': fixed(braking(type, build)),
    'curva fechada °/s': fixed(tight.yaw),
    'curva 90 km/h °': fixed(fast.yaw),
    'curva 90 slip °': fixed(fast.slip),
    'S amplitude °': fixed(sCurve(type, build)),
    'alívio giro °': fixed(liftOff(type, build)),
    'drift 50% s': fixed(half.held, 2),
    'drift 100% s': fixed(full.held, 2),
    'drift 100% ang °': fixed(full.angle),
    'drift toques s': fixed(taps.held, 2),
    'recupera s': fixed(half.recover, 2),
  };
}

const types = (process.argv.slice(2).length ? process.argv.slice(2) : ['sedan']) as VehicleType[];
for (const type of types) {
  if (!CONFIG.VEHICLES[type]) throw new Error(`Unknown vehicle type: ${type}`);
  const rows = (['original', 'preparado', 'drift'] as const).map(build => [build, measure(type, build)] as const);
  console.log(`\n${type}`);
  console.table(Object.fromEntries(rows));
}
