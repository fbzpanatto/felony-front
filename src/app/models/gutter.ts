import type { Vehicle } from './vehicle';
import type { WheelContact } from './vehicle-physics';

export const GUTTER = { width: .7, ramp: .22, depth: .08 } as const;
const G = 9.81;
const SLIDE = 2;

export interface GutterHit {
  offset: number;
  nx: number;
  nz: number;
}

export type GutterProbe = (x: number, z: number, hit: GutterHit) => void;

export class GutterContact {
  readonly drops: number[] = [];
  private readonly rates: number[] = [];
  private readonly hit: GutterHit = { offset: 0, nx: 0, nz: 0 };
  private cooldown = 0;
  impact = 0;
  grip = 1;
  lateral = 0;
  longitudinal = 0;

  step(car: Vehicle, wheels: readonly WheelContact[], probe: GutterProbe, dt: number) {
    this.grip = 1;
    this.lateral = this.longitudinal = this.impact = 0;
    this.cooldown = Math.max(0, this.cooldown - dt);
    const sin = Math.sin(car.angle), cos = Math.cos(car.angle);
    const count = wheels.length;
    // The nose leads a slide into the bend; a gripping car bends where the front wheels point.
    const bend = Math.abs(car.lateral) > SLIDE ? -car.lateral : car.steer * Math.sign(car.speed);
    for (let i = 0; i < count; i++) {
      const {x,z,r} = wheels[i];
      const hit = this.hit;
      hit.offset = -Infinity;
      probe(car.pos.x + cos*x + sin*z, car.pos.y - sin*x + cos*z, hit);
      const across = hit.nx*cos - hit.nz*sin;
      const along = hit.nx*sin + hit.nz*cos;
      const steer = z > 0 ? car.steer : 0;
      const alignment = Math.abs(across*Math.cos(steer) - along*Math.sin(steer));
      const patch = Math.min(.125, r*.28)*alignment + .055*Math.sqrt(Math.max(0,1-alignment*alignment));
      const run = Math.min(hit.offset, GUTTER.width-hit.offset) - patch;
      const depth = GUTTER.depth * Math.min(1, Math.max(0, run/GUTTER.ramp));
      const last = this.drops[i] ?? 0;
      if (!depth && !last) continue;

      // A tire can leave the falling surface. Only a loaded contact transmits cornering force.
      const rate = (this.rates[i] ?? 0) + G*dt;
      const drop = Math.min(depth, last + (rate - .5*G*dt)*dt);
      this.drops[i] = drop;
      this.rates[i] = drop < depth ? rate : 0;
      const spring = car.suspension?.corners[i]?.wheel;
      const outer = bend * across < 0;
      if (spring) spring.steady = outer;
      if (car.suspension?.contactDriven && spring && !spring.normalForce) continue;
      const transfer = Math.min(.65, Math.abs(car.speed*car.speed*Math.tan(car.steer)/car.wheelbase)/G*.38);
      const load = (1 - Math.sign(x*car.steer)*transfer)/count;
      if (drop < depth) {
        if (!outer && !car.suspension?.contactDriven) this.grip -= load;
        continue;
      }
      const slope = run > 0 && run < GUTTER.ramp ? Math.sign(GUTTER.width/2-hit.offset)*GUTTER.depth/GUTTER.ramp : 0;
      const crossSpeed = car.vel.x*hit.nx + car.vel.y*hit.nz;
      const impact = Math.max(0, rate - (depth-last)/dt - G*dt);
      if (!this.cooldown && impact > .22) this.impact = Math.max(this.impact, Math.min(1, impact/2.5));
      if (outer) continue;
      const damping = Math.min(Math.abs(crossSpeed)/dt, impact/dt*Math.abs(slope), 2*G);
      const reaction = load * (G*slope - Math.sign(crossSpeed)*damping);
      this.lateral += reaction*across;
      this.longitudinal += reaction*along;
      if (!car.suspension?.contactDriven) this.grip -= load * (.06 + .24*Math.min(1,impact/3));
    }
    this.grip = Math.max(0, this.grip);
    if (this.impact) this.cooldown = .09;
  }
}
