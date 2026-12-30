import { MathUtils } from 'three';
import { clamp } from './utils';
import { drivenAxle } from './drift-wheelspin';
import type { Vehicle } from './vehicle';

/** Levels of the speed effects, 1 for 100%. While `on` is false the wheels turn only with the road. */
export const wheelShow = { on: false, spin: 0, blur: 0 };

/** Tyre speed a full slide adds to the driven wheels: a fixed part, m/s, and a share of the road speed. */
const RUSH = 6, RUSH_SHARE = .6;
/** Slide angles where the driven tyres break loose and where they are fully lit, rad. */
const LOOSE = [.06, .55] as const;
/** Part of the rush that stays when the driver lifts. */
const COASTING = .3;
/** Extra turn of a fully lit launch, rad/s. */
const LAUNCH = 40;
/** Share of the gap between two spokes a wheel may turn from one picture to the next. Past half of it, it seems to run backwards. */
const TRUE_STEP = .2, MOST_STEP = .43;

/** How far a wheel moves on screen for a real turn of `real` rad, so that a faster wheel never looks slower. */
export function shownTurn(real: number, spokes: number): number {
  const gap = 2 * Math.PI / Math.max(1, spokes), share = Math.abs(real) / gap;
  if (share <= TRUE_STEP) return real;
  return Math.sign(real) * gap * (TRUE_STEP + (MOST_STEP - TRUE_STEP) * (1 - Math.exp(-(share - TRUE_STEP) / .6)));
}

type Car = Pick<Vehicle, 'spec' | 'drifting' | 'slipAngle' | 'steer' | 'speed' | 'driftThrottle' | 'wheelspin' | 'rearLocked'> & { groundSpeed(): number };

/** Turns each axle of the driven car on its own: free wheels roll with the road, driven ones run away in a slide. Only drawn. */
export class WheelTurn {
  /** Real turning speed of each axle, rad/s. */
  front = 0;
  rear = 0;
  frontAngle = 0;
  rearAngle = 0;
  private lit = 0;

  step(car: Car, radius: number, spokes: number, dt: number): void {
    const { spec, drifting, slipAngle, steer } = car, ground = car.groundSpeed();
    const target = drifting ? MathUtils.smoothstep(Math.abs(slipAngle), ...LOOSE) * (COASTING + (1 - COASTING) * clamp(car.driftThrottle, 0, 1)) : 0;
    // Lets go slowly: `drifting` drops for a moment at every change of side.
    this.lit += (target - this.lit) * (1 - Math.exp(-(target > this.lit ? 12 : 3) * dt));
    const rush = wheelShow.spin * this.lit * (RUSH + RUSH_SHARE * ground) / radius + car.wheelspin * LAUNCH;
    const rate = (heading: number, front: boolean) => (drifting ? ground * Math.cos(heading) : car.speed) / radius
      + (drivenAxle(spec.drivetrain, front) ? rush : 0);
    this.front = rate(slipAngle + steer, true);
    this.rear = car.rearLocked ? 0 : rate(slipAngle, false);
    this.frontAngle += shownTurn(this.front * dt, spokes);
    this.rearAngle += shownTurn(this.rear * dt, spokes);
  }
}
