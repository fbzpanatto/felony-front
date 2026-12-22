import { CONFIG } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import type { VehicleSpec, VehicleType } from '../../models/types';
import { DriveControls } from '../game/drive-controls';
import { Attempt } from './attempt';
import type { SuspensionPhysics } from '../suspension-physics';
import type { TyreContact } from './tyre-contact';
import { TyrePhysics } from './tyre-physics';
import type { FafeContact } from './mountain/fafe-contact';
import { JumpFlight } from './jump-flight';
import type { RunSurface } from './mountain/mountain-tracks';
import { segment } from './course';
import type { MountainRoute } from './mountain/campos-route';

export const buttons = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export type RunRoute = Pick<MountainRoute, 'course' | 'collide'> & {
  support(car: Vehicle): void;
  createContact?(car: Vehicle, suspension?: SuspensionPhysics): TyreContact;
  createRallyContact?(car: Vehicle, suspension?: SuspensionPhysics): FafeContact;
};
export type Throttle = { linearity: number; saturation: number; steer?: number };

export function encodeKeys(keys: Record<string, boolean>): string {
  return buttons[(keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) |
    (keys['KeyS'] || keys['ArrowDown'] ? 2 : 0) |
    (keys['KeyA'] || keys['ArrowLeft'] ? 4 : 0) |
    (keys['KeyD'] || keys['ArrowRight'] ? 8 : 0) |
    (keys['Space'] ? 16 : 0) | (keys['ShiftLeft'] || keys['ShiftRight'] ? 32 : 0)];
}

// Keep sub-micrometre differences between browser and worker from accumulating over long replays.
function replayPrecision(value: number): number {
  return Math.round(value * 1e7) / 1e7;
}

export class DriftRun {
  readonly car: Vehicle;
  readonly attempt: Attempt;
  readonly controls = new DriveControls();
  private readonly keys: Record<string, boolean> = {};
  private readonly adapter;
  private readonly settings = { keyboardThrottle: () => this.throttle };
  ticks = 0;
  impact = 0;
  readonly flight?: JumpFlight;
  readonly contact?: TyreContact;
  readonly rally?: FafeContact;
  private readonly gravelScale: number | undefined;

  constructor(private readonly route: RunRoute, type: VehicleType, spec: VehicleSpec,
    readonly throttle: Throttle, color = 0xeeeeee, { offroad, jumps }: RunSurface = {},
    private readonly tyres: TyrePhysics = new TyrePhysics()) {
    this.flight = jumps ? new JumpFlight() : undefined;
    this.gravelScale = offroad;
    const car = this.car = new Vehicle('player', type, color, { variant: 0, customSpec: { ...spec } });
    const leg = segment(route.course, 0);
    car.pos.set(...route.course.start);
    car.angle = Math.atan2(leg.sin, leg.cos);
    route.support(car);
    this.attempt = new Attempt(route.course);
    // Headless replay has no mesh. Both sides use identical axle contacts and misfires.
    let seed = 123;
    const { contact, rally } = tyres.mount(route, car);
    this.contact = contact;
    this.rally = rally;
    const run = this;
    this.adapter = {
      get road() { return tyres.forces(run); },
      wheels: car.suspension?.corners,
      random: () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296,
      get offroad() { return tyres.offroad(run, offroad); },
    };
  }

  get timeMs(): number { return Math.round(this.ticks * CONFIG.FIXED_DT * 1000); }

  tick(input: string): number {
    const { car, controls, route, keys } = this;
    const mask = buttons.indexOf(input);
    keys['KeyW'] = !!(mask & 1);
    keys['KeyS'] = !!(mask & 2);
    keys['KeyA'] = !!(mask & 4);
    keys['KeyD'] = !!(mask & 8);
    keys['Space'] = !!(mask & 16);
    keys['ShiftLeft'] = !!(mask & 32);
    const dt = CONFIG.FIXED_DT;
    this.ticks++;
    controls.read(dt, keys, false, this.settings, car);
    car.speedMult = controls.speedMultiplier(car);
    const oldX = car.pos.x, oldZ = car.pos.y, oldAngle = car.angle;
    const flight = this.flight;
    this.tyres.step(this, dt, this.gravelScale);
    const distance = flight ? car.step(dt, flight.controls(controls.input), true, flight.grade(car), this.adapter)
      : car.step(dt, controls.input, true, this.contact?.grade ?? car.roadGrade, this.adapter);
    this.impact = route.collide(car, oldX, oldZ, oldAngle);
    car.pos.set(replayPrecision(car.pos.x), replayPrecision(car.pos.y));
    car.angle = replayPrecision(car.angle);
    car.vel.set(replayPrecision(car.vel.x), replayPrecision(car.vel.y));
    car.speed = replayPrecision(car.speed);
    car.lateral = replayPrecision(car.lateral);
    controls.advanceBoost(dt, car);
    route.support(car);
    const wasFlying = flight?.airborne;
    flight?.settle(car, dt);
    if (flight?.airborne && !wasFlying) this.rally?.forces.lift();
    if (flight?.landing) car.suspension?.touchDown(flight.landing);
    this.attempt.tick(dt, car);
    return distance;
  }
}
