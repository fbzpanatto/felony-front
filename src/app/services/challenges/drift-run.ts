import { CONFIG } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import type { VehicleSpec, VehicleType } from '../../models/types';
import { DriveControls } from '../game/drive-controls';
import { Attempt } from './attempt';
import { segment } from './course';
import type { MountainRoute } from './mountain/campos-route';

export const buttons = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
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

  constructor(private readonly route: MountainRoute, type: VehicleType, spec: VehicleSpec,
    readonly throttle: Throttle, color = 0xeeeeee) {
    const car = this.car = new Vehicle('player', type, color, { variant: 0, customSpec: { ...spec } });
    const leg = segment(route.course, 0);
    car.pos.set(...route.course.start);
    car.angle = Math.atan2(leg.sin, leg.cos);
    route.support(car);
    this.attempt = new Attempt(route.course);
    // Headless replay has no mesh. Both sides use identical axle contacts and misfires.
    let seed = 123;
    this.adapter = {
      wheels: [-1, 1].flatMap(axle => [-1, 1].map(side => ({
        x: side * spec.wid * .42, z: axle * car.wheelbase / 2, r: .33,
      }))),
      random: () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296,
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
    const distance = car.step(dt, controls.input, true, car.roadGrade, this.adapter);
    this.impact = route.collide(car, oldX, oldZ, oldAngle);
    car.pos.set(replayPrecision(car.pos.x), replayPrecision(car.pos.y));
    car.angle = replayPrecision(car.angle);
    car.vel.set(replayPrecision(car.vel.x), replayPrecision(car.vel.y));
    car.speed = replayPrecision(car.speed);
    car.lateral = replayPrecision(car.lateral);
    controls.advanceBoost(dt, car);
    route.support(car);
    this.attempt.tick(dt, car);
    return distance;
  }
}
