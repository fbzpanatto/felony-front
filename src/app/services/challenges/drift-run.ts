import { CONFIG } from '../../models/constants';
import { WRECK } from '../../models/engine-wear';
import { Vehicle } from '../../models/vehicle';
import type { VehicleSpec, VehicleType } from '../../models/types';
import { DriveControls } from '../game/drive-controls';
import { Attempt } from './attempt';
import type { TyreContact } from './tyre-contact';
import { TyrePhysics } from './tyre-physics';
import type { FafeContact } from './mountain/fafe-contact';
import type { JumpFlight } from './jump-flight';
import type { RunSurface } from './mountain/mountain-tracks';
import { segment } from './course';
import type { MountainRoute } from './mountain/campos-route';
import type { PadDrive } from '../game/gamepad';

// One character per tick: base64 for the pedals, U+0100 to U+01BF once the shifter bits are set.
export const buttons = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  + String.fromCharCode(...Array.from({ length: 192 }, (_, i) => 0x100 + i));
export type RunRoute = Pick<MountainRoute, 'course' | 'collide'> & {
  support(car: Vehicle): void;
  breaksRail?(car: Vehicle, impact: number): boolean;
  createContact?(car: Vehicle, tyres?: TyrePhysics): TyreContact;
  createRallyContact?(car: Vehicle, tyres?: TyrePhysics): FafeContact;
};
export type Throttle = { linearity: number; saturation: number; steer?: number; manual?: boolean };

// Analog tick: U+0200 plus the same button bits, then base64 steer (12 bits), throttle and brake (6 bits each).
const PAD_BASE = 0x200;

export function encodeKeys(keys: Record<string, boolean>, manual = false, pad?: PadDrive): string {
  const mask = keyMask(keys, manual);
  if (!pad) return buttons[mask];
  const steer = Math.round(pad.steer * 2047) + 2048;
  return String.fromCharCode(PAD_BASE + mask) + buttons[steer >> 6] + buttons[steer & 63]
    + buttons[Math.round(pad.throttle * 63)] + buttons[Math.round(pad.brake * 63)];
}

function decodePad(input: string): PadDrive | undefined {
  if (input.length === 1) return undefined;
  const [high, low, throttle, brake] = Array.from(input.slice(1), c => buttons.indexOf(c));
  return { steer: Math.max(-1, (high * 64 + low - 2048) / 2047), throttle: throttle / 63, brake: brake / 63 };
}

/** One entry per tick, keyboard or analog. */
export function splitInputs(inputs: string): string[] {
  return inputs.match(/[\u0200-\u02FF].{4}|[^\u0200-\u02FF]/g) ?? [];
}

function keyMask(keys: Record<string, boolean>, manual: boolean): number {
  return (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) |
    (keys['KeyS'] || keys['ArrowDown'] ? 2 : 0) |
    (keys['KeyA'] || keys['ArrowLeft'] ? 4 : 0) |
    (keys['KeyD'] || keys['ArrowRight'] ? 8 : 0) |
    (keys['Space'] ? 16 : 0) | (keys['ShiftLeft'] || keys['ShiftRight'] ? 32 : 0) |
    (manual && keys['KeyX'] ? 64 : 0) | (manual && keys['KeyZ'] ? 128 : 0);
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
  /** Velocity the car carried through a broken rail; the run is over. */
  fall?: { x: number; z: number };
  readonly flight: JumpFlight;
  readonly contact?: TyreContact;
  readonly rally?: FafeContact;
  private readonly gravelScale: number | undefined;

  constructor(private readonly route: RunRoute, type: VehicleType, spec: VehicleSpec,
    readonly throttle: Throttle, color = 0xeeeeee, { offroad }: RunSurface = {},
    private readonly tyres: TyrePhysics = new TyrePhysics()) {
    this.flight = tyres.flight.create();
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
    const pad = decodePad(input);
    const mask = pad ? input.charCodeAt(0) - PAD_BASE : buttons.indexOf(input);
    keys['KeyW'] = !!(mask & 1);
    keys['KeyS'] = !!(mask & 2);
    keys['KeyA'] = !!(mask & 4);
    keys['KeyD'] = !!(mask & 8);
    keys['Space'] = !!(mask & 16);
    keys['ShiftLeft'] = !!(mask & 32);
    keys['KeyX'] = !!(mask & 64);
    keys['KeyZ'] = !!(mask & 128);
    const dt = CONFIG.FIXED_DT;
    this.ticks++;
    controls.read(dt, keys, false, this.settings, car, pad);
    car.speedMult = controls.speedMultiplier(car);
    const oldX = car.pos.x, oldZ = car.pos.y, oldAngle = car.angle;
    const flight = this.flight;
    this.tyres.step(this, dt, this.gravelScale);
    controls.engage(dt, car);
    if (controls.powertrain.broken > WRECK) this.attempt.abort('O motor quebrou.');
    const distance = car.step(dt, flight.controls(controls.input), true, flight.airborne ? 0 : this.contact?.grade ?? car.roadGrade, this.adapter);
    const x = car.vel.x, z = car.vel.y;
    this.impact = route.collide(car, oldX, oldZ, oldAngle);
    if (route.breaksRail?.(car, this.impact)) {
      this.fall = { x, z };
      this.attempt.abort('Você caiu no vale.');
    }
    car.pos.set(replayPrecision(car.pos.x), replayPrecision(car.pos.y));
    car.angle = replayPrecision(car.angle);
    car.vel.set(replayPrecision(car.vel.x), replayPrecision(car.vel.y));
    car.speed = replayPrecision(car.speed);
    car.lateral = replayPrecision(car.lateral);
    controls.advanceBoost(dt, car);
    route.support(car);
    this.tyres.flight.settle(car, dt, flight, this.tyres.forces(this));
    this.attempt.tick(dt, car);
    return distance;
  }
}
