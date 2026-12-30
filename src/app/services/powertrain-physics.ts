import { vehicleAudio } from '../../../public/pvae/vehicle-audio.js';
import { CONFIG, VEHICLE_SPECS } from '../models/constants';
import { specificPower } from '../models/drive-power';
import { BURST, enginePull, engineWear, overrunDrag, wearRate } from '../models/engine-wear';
import { clamp } from '../models/utils';
import type { VehicleSpec } from '../models/types';
import type { Vehicle } from '../models/vehicle';
import type { VehicleControls } from '../models/vehicle-physics';
import { factorySpec } from './api/vehicle-spec';
import { VirtualTransmission, type VirtualTransmissionProfile } from './audio/virtual-transmission';

/** Closed-throttle engine drag as a share of rated torque: bearing friction, plus ring and pumping losses that grow with revs. */
const FRICTION = 0.10;
const PUMPING = 0.16;
/** Boost raises rated torque without raising displacement, so a turbo engine holds back less for its power. */
const TURBO_RELIEF = 0.5;
/** ROLLING_RESIST already stands for the engine drag of a tall gear; tyres alone roll at about this much. */
const TYRE_ROLL = 0.15;
/** Share of the car's weight left on the driven axle when the driver lifts: the tyre limit of engine braking. */
const LIFT_LOAD = { fwd: 0.6, rwd: 0.4, awd: 1 } as const;

/** Wheelspin lifts the revs up to this share of the redline, short of the dial's shift warning at 90%. */
const SPIN_CEILING = 0.88;
const SPIN_SLIP = 0.45;
const SPIN_RISE = 0.12;
const SPIN_FALL = 0.25;

/** Share of the engine's peak power a hand-picked gear delivers: full at the shift point, less below it, none at the limiter. */
export function manualDrive(profile: VirtualTransmissionProfile, gear: number, gearSpeed: number): number {
  if (gear < 0) return 1;
  const speeds = profile.gearRedlineSpeedsMps;
  const revs = gearSpeed / speeds[gear];
  if (gear < speeds.length - 1 && revs >= 1) return 0;
  if (gear === 0) return 1;
  const x = Math.min(1, revs * profile.redlineRpm / profile.upshiftRpm[1]);
  return x * (1 + x - x * x);
}

/**
 * Deceleration (m/s²) of the engine turned by the wheels. Rated power over the gear's redline speed is the pull of
 * rated torque in that gear, so a shorter gear multiplies the same engine drag, as the real ratio does.
 */
export function engineBrake(profile: VirtualTransmissionProfile, power: number, gear: number, gearSpeed: number): number {
  const top = gear < 0 ? profile.reverseRedlineSpeedMps : profile.gearRedlineSpeedsMps[gear];
  const revs = gearSpeed / top;
  // The idle control and the clutch let go before the engine stalls.
  const coupled = clamp(revs * profile.redlineRpm / profile.idleRpm - 1, 0, 1);
  return coupled * (FRICTION + PUMPING * revs) * power / top;
}

/** One car's engine and gearbox, stepped with the simulation: the physics, the dial and the engine voice all read it. */
export class Powertrain {
  private car?: Vehicle;
  private transmission!: VirtualTransmission;
  private stock!: VehicleSpec;
  private power = 0;
  private lever = 0;
  private spin = 0;
  /** Seconds since the engine broke, 0 while it runs. */
  broken = 0;
  /** The driver picks the gears and the engine wears. */
  wears = false;

  mount(car: Vehicle): VirtualTransmission {
    const audio = vehicleAudio[car.type];
    const profile = audio.transmission;
    if (this.car === car && this.transmission.profile === profile) return this.transmission;
    const stock = this.stock = factorySpec(car.type, VEHICLE_SPECS[car.type]);
    this.car = car;
    this.spin = this.broken = 0;
    this.power = specificPower(stock.accel, stock.maxSpeed, stock.cls) / (1 + TURBO_RELIEF * ('turbo' in audio ? audio.turbo : 0));
    this.transmission = new VirtualTransmission(profile);
    this.transmission.update(car.speed, 0, 0, false, 0, this.gearing(car));
    return this.transmission;
  }

  /** `lever` is the sequential shifter: 1 up, -1 down, 0 at rest. Without one the gearbox is automatic. */
  step(dt: number, car: Vehicle, input: VehicleControls, lever?: number): void {
    const transmission = this.mount(car);
    const { profile } = transmission;
    const gearing = this.gearing(car);
    const gearSpeed = Math.abs(car.speed) / gearing;
    this.wears = engineWear.on && lever !== undefined && car.role === 'player';
    transmission.ceiling = this.wears ? BURST : 1;
    transmission.manualGear = lever === undefined ? null : this.select(transmission, lever, gearSpeed);
    const throttle = clamp(input.throttle, 0, 1);
    const brake = clamp(input.brake, 0, 1);
    const reverse = car.braking ? 0 : brake;
    transmission.update(car.speed, throttle, Math.max(throttle, reverse), reverse > 0, dt, gearing);
    const gear = transmission.gear!;
    input.gearDrive = lever === undefined ? 1 : manualDrive(profile, gear, gearSpeed);
    this.spinWheels(dt, car, throttle * input.gearDrive);
    input.engineBrake = 0;
    if (this.wear(dt, car, input, throttle, gear, gearSpeed)) return;
    // The handbrake goes with the clutch pedal; a full brake pedal already asks for everything the tyres have.
    if (input.handbrake) return;
    const strain = this.wears && gear >= 0 ? overrunDrag(gearSpeed / profile.gearRedlineSpeedsMps[gear]) : 1;
    const { mass, maxLateralG, drivetrain = 'rwd' } = car.spec;
    const wheel = strain * engineBrake(profile, this.power, gear, gearSpeed) / gearing * this.stock.mass / mass;
    const held = Math.min(wheel, LIFT_LOAD[drivetrain] * maxLateralG * 9.81);
    const applied = held * transmission.engagement * (1 - throttle) * (1 - brake);
    input.engineBrake = Math.max(0, applied - (CONFIG.ROLLING_RESIST - TYRE_ROLL));
  }

  /** Ages the engine and takes its drive as it weakens. Returns true once it is dead: the car only coasts. */
  private wear(dt: number, car: Vehicle, input: VehicleControls, throttle: number, gear: number, gearSpeed: number): boolean {
    const { transmission } = this;
    if (this.wears && car.engineLife > 0 && gear >= 0 && !input.handbrake) {
      car.engineLife = Math.max(0, car.engineLife - wearRate(gearSpeed / transmission.profile.gearRedlineSpeedsMps[gear], throttle) * transmission.engagement * dt);
    }
    if (car.engineLife >= 1) return false;
    const pull = enginePull(car.engineLife);
    input.gearDrive! *= pull;
    this.broken = pull ? 0 : this.broken + dt;
    if (pull) return false;
    transmission.rpm = transmission.load = 0;
    return true;
  }

  /** Driven wheels spinning in a slide or a launch outrun the road. Only the dial and the engine voice read this rpm; drive and shifts follow road speed. */
  private spinWheels(dt: number, car: Vehicle, pull: number): void {
    const { transmission } = this;
    const sliding = car.drifting && car.spec.drivetrain !== 'fwd' && transmission.gear !== -1;
    const slide = sliding ? pull * Math.min(1, Math.abs(car.slipAngle) / SPIN_SLIP) : 0;
    const target = transmission.engagement * Math.max(slide, car.wheelspin);
    this.spin += (target - this.spin) * (1 - Math.exp(-dt / (target > this.spin ? SPIN_RISE : SPIN_FALL)));
    transmission.rpm += Math.max(0, SPIN_CEILING * transmission.profile.redlineRpm - transmission.rpm) * this.spin;
  }

  private select(transmission: VirtualTransmission, lever: number, gearSpeed: number): number {
    const speeds = transmission.profile.gearRedlineSpeedsMps;
    const gear = transmission.gear === -1 ? 0 : transmission.manualGear ?? transmission.gear ?? 0;
    const next = gear + lever;
    const moved = lever !== this.lever;
    this.lever = lever;
    if (!moved || next < 0 || next >= speeds.length) return gear;
    if (lever > 0 || gearSpeed <= speeds[next]) return next;
    // A sequential box refuses the downshift that would throw the engine past its redline. An older one lets the driver break it.
    return this.wears ? next : gear;
  }

  /** Tuned top speed stretches or shortens every ratio. */
  private gearing(car: Vehicle): number {
    return car.spec.maxSpeed / this.stock.maxSpeed;
  }
}
