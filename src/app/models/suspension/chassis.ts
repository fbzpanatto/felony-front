import { SEMI_KINGPIN_Z } from '../trailer-dimensions';
import type { Vehicle } from '../vehicle';
import { clamp } from '../utils';
import { cornerSetup } from './calibration';
import type { WheelDynamics } from './wheel-dynamics';
import { AxleTraction } from './axle-traction';
import { WheelSuspension } from './wheel';

/** Share of the pitch load the springs carry; the anti-dive links take the rest straight to the tyres. */
const SPRUNG_PITCH = .55;

export interface MountPoint { x: number; z: number; r: number; front: boolean; w: number }

export class ChassisSuspension {
  readonly corners;
  readonly wheels;
  private standalone?: AxleTraction;
  private spec;
  private airborne = false;
  get inFlight(): boolean { return this.airborne; }
  private landing = 0;
  contactDriven = false;
  longitudinal = 0;
  lateral = 0;
  heave = 0;
  pitch = 0;
  roll = 0;
  readonly vibration = { heave: 0, pitch: 0, roll: 0 };

  constructor(private readonly car: Vehicle, points: readonly MountPoint[], private readonly dynamics: WheelDynamics) {
    this.spec = car.spec;
    const n = points.length;
    const fronts = points.filter(p => p.front).length;
    const mid = points.reduce((sum, p) => sum + p.z, 0) / n;
    const zz = points.reduce((sum, p) => sum + (p.z - mid) ** 2, 0);
    const xx = points.reduce((sum, p) => sum + p.x ** 2, 0);
    this.corners = points.map(({ x, z, r, front, w }, i) => {
      const count = front ? fronts : n - fronts;
      const grade = car.isTrailer ? 1 / (n * (mid - SEMI_KINGPIN_Z)) : zz ? (z - mid) / zz : 0;
      const wheel = new WheelSuspension(cornerSetup(car.type, car.spec, front, count), i * 2.39);
      return { wheel, x, z, r, front, count, axleShare: 1 / count, patch: w * .39, grade, bank: xx ? x / xx : 0, height: 1 / n - mid * grade };
    });
    this.wheels = this.corners.map(c => c.wheel);
  }

  roadForces(): AxleTraction {
    const road = this.standalone ??= new AxleTraction();
    road.clearGrip();
    for (const corner of this.corners) road.addWheel(corner, 1);
    road.selectDrive(this.car.spec.drivetrain);
    return road;
  }

  matchHubs(hubs: readonly { x: number; z: number }[]): WheelSuspension[] {
    const remaining = [...this.corners];
    return hubs.map(({ x, z }) => {
      const pool = remaining.length ? remaining : this.corners;
      let best = 0, distance = Infinity;
      for (let i = 0; i < pool.length; i++) {
        const d = (x - pool[i].x) ** 2 + (z - pool[i].z) ** 2;
        if (d < distance) { best = i; distance = d; }
      }
      const wheel = pool[best].wheel;
      if (remaining.length) remaining.splice(best, 1);
      return wheel;
    });
  }

  reset(): void {
    for (const wheel of this.wheels) wheel.reset();
    this.heave = this.pitch = this.roll = this.longitudinal = this.lateral = this.landing = 0;
    this.vibration.heave = this.vibration.pitch = this.vibration.roll = 0;
    this.airborne = false;
    this.orient();
  }

  lift(dt: number): void {
    this.airborne = true;
    for (const wheel of this.wheels) wheel.lift(dt);
    this.vibration.heave = this.vibration.pitch = this.vibration.roll = 0;
    this.heave *= Math.exp(-12 * dt);
    this.pitch *= Math.exp(-12 * dt);
    this.roll *= Math.exp(-12 * dt);
    this.longitudinal = this.lateral = 0;
    this.orient();
  }

  private orient(): void {
    this.car.pitch = this.pitch;
    if (this.car.spec.cls !== 'bike') this.car.roll = this.roll;
  }

  touchDown(speed: number): void {
    this.landing = Math.max(0, speed);
  }

  step(dt: number): void {
    if (!(dt > 0)) return;
    const { car, corners, vibration } = this;
    const spec = car.spec;
    const duration = Math.min(.1, dt);
    const steps = Math.ceil(duration * 480);
    const h = duration / steps;
    const height = spec.hgt * .38 * (spec.suspensionTuning?.heightScale ?? 1);
    const pitchLoad = clamp(this.longitudinal, -17, 17) * height * spec.mass * 1000 / car.wheelbase;
    const lateral = spec.cls === 'bike' ? 0 : clamp(this.lateral, -17, 17);
    const links = car.role === 'player' && !car.drifting ? 1 - SPRUNG_PITCH : 0;
    let heave = 0, pitch = 0, roll = 0;
    vibration.heave = vibration.pitch = vibration.roll = 0;
    for (const c of corners) {
      const { wheel, front, count } = c;
      if (this.spec !== spec) wheel.setup = cornerSetup(car.type, spec, front, count);
      if (this.airborne || this.landing) wheel.land(this.landing);
      const sideLoad = lateral * height * wheel.setup.sprung / Math.max(.8, 2 * Math.abs(c.x));
      const pitching = (front ? -1 : 1) * pitchLoad / count;
      const limit = .8 * wheel.setup.staticLoad;
      const load = clamp(SPRUNG_PITCH * pitching - Math.sign(c.x) * sideLoad, -limit, limit);
      const linked = clamp(links * pitching, -limit - load, limit - load);
      this.dynamics.advance(wheel, steps, h, load, linked);
      heave += wheel.body * c.height;
      pitch -= wheel.body * c.grade;
      roll += wheel.body * c.bank;
      const shock = .008 * wheel.hubSpeed + .004 * wheel.bodySpeed;
      vibration.heave += shock * c.height;
      vibration.pitch -= shock * c.grade;
      vibration.roll += shock * c.bank;
    }
    this.heave = heave;
    this.pitch = Math.atan(pitch);
    this.roll = Math.atan(roll);
    this.orient();
    this.spec = spec;
    this.airborne = false;
    this.landing = 0;
  }
}
