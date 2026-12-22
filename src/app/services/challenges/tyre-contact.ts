import { clamp } from '../../models/utils';
import type { Vehicle } from '../../models/vehicle';
import { terrainDrag, terrainGrip } from '../../models/vehicle-longitudinal';
import type { RoadForces } from '../../models/vehicle-physics';
import { wheelSlotsFor } from '../vehicles/factory/wheels';
import { Ground, TyreResidue, tyreSurface } from './tyre-grip';
import { kerbProfile } from './circuit/circuit-kerbs';

type Sample = (x: number, z: number, patch: number) => { height: number; rise?: number; stripe?: number; finish?: Ground };
const PEAK = kerbProfile[2][1];

export function tyres(car: Vehicle) {
  const slots = wheelSlotsFor(car.type, car.spec);
  const mid = slots.reduce((sum, s) => sum + s.z, 0) / slots.length;
  const span = slots.reduce((sum, s) => sum + (s.z - mid) ** 2, 0);
  const width = slots.reduce((sum, s) => sum + s.x ** 2, 0);
  return slots.map(({ x, z, front, w }) => ({
    x, z, front, patch: w * .39, bank: width ? x / width : 0, grade: (z - mid) / span,
    rise: 0, stripe: -1, hit: 0, velocity: 0, bounce: 0, grip: 1, drag: 0,
    residue: new TyreResidue(), surfaceGrip: 1,
    point: { x: NaN, z: NaN, height: 0, finish: Ground.Asphalt },
  }));
}

type Tyre = ReturnType<typeof tyres>[number];

function excite(w: Tyre, rise: number, stripe: number, speed: number, dt: number): void {
  const joint = Math.floor(stripe);
  const crossed = joint >= 0 && w.stripe >= 0 && joint !== w.stripe;
  const edge = clamp((rise - w.rise) / (dt * 1.9), -1, 1);
  const rib = crossed ? rise / PEAK * Math.min(.65, speed / 40) : 0;
  const impulse = clamp(edge + rib, -1, 1) * Math.min(1, speed / 5);
  w.hit = Math.abs(impulse);
  w.rise = rise;
  w.stripe = joint;
  // Damped response of this corner to the step and each joint, integrated at the replay tick.
  w.velocity = (w.velocity - 2600 * w.bounce * dt) * Math.exp(-25 * dt) + impulse * .96;
  w.bounce += w.velocity * dt;
}

export class TyreContact implements RoadForces {
  readonly wheels: Tyre[];
  frontGrip = 1;
  rearGrip = 1;
  driveGrip = 1;
  drag = 0;
  lateral = 0;
  yawRate = 0;
  grade = 0;
  heave = 0;
  pitch = 0;
  roll = 0;
  gravel = 0;

  constructor(private readonly car: Vehicle, private readonly sample: Sample, private readonly options: { slope?: boolean } = {}) {
    this.wheels = tyres(car);
  }

  lift(): void {
    for (const w of this.wheels) w.point.x = w.point.z = NaN;
    this.gravel = 0;
  }

  step(dt: number, gravelScale = 0): void {
    const { car, wheels, sample } = this;
    const sin = Math.sin(car.angle), cos = Math.cos(car.angle);
    const speed = Math.hypot(car.vel.x, car.vel.y);
    const count = wheels.length;
    const response = 1 - Math.exp(-32 * dt);
    const transfer = clamp(car.speed ** 2 * Math.tan(car.steer) / (9.81 * car.wheelbase), -1, 1) * .35;
    let bank = 0, grade = 0, torque = 0;
    let frontGravel = 0, rearGravel = 0, gravelMoment = 0;
    this.frontGrip = this.rearGrip = 1;
    this.drag = this.heave = this.pitch = this.roll = this.gravel = 0;
    for (const w of wheels) {
      const x = car.pos.x + cos * w.x + sin * w.z;
      const z = car.pos.y - sin * w.x + cos * w.z;
      const { height, rise = 0, stripe = -1, finish = Ground.Asphalt } = sample(x, z, w.patch);
      const { point, residue } = w;
      const surface = tyreSurface(finish);
      if (surface.loose || residue.grass || residue.soil) {
        residue.roll(Math.hypot(x - point.x, z - point.z), finish);
      }
      point.x = x;
      point.z = z;
      point.height = height;
      point.finish = finish;
      // Gravity follows the road under the kerb. Its raised edge acts on the suspension separately.
      const y = this.options.slope === false ? 0 : height - rise - car.roadY;
      grade += y * w.grade;
      bank += y * w.bank;
      excite(w, rise, stripe, speed, dt);
      this.heave += w.bounce / count;
      this.pitch -= w.bounce * w.grade;
      this.roll += w.bounce * w.bank;

      const load = (1 - Math.sign(w.x) * transfer) / count;
      w.surfaceGrip += (surface.grip - w.surfaceGrip) * response;
      w.grip = surface.loose && finish !== Ground.Gravel ? w.surfaceGrip : w.surfaceGrip * residue.grip;
      if (finish === Ground.Gravel) {
        this.gravel += 1 / count;
        if (w.front) frontGravel += 2 * load * w.grip;
        else rearGravel += 2 * load * w.grip;
        gravelMoment += w.x / count;
      }
      w.drag += (surface.drag - w.drag) * response;
      const unload = Math.min(1, Math.abs(w.velocity) + Math.abs(w.bounce) * 16);
      const kerbLoss = .12 * rise / PEAK + .22 * unload;
      const loss = 2 * load * (1 - w.grip * (1 - kerbLoss));
      if (w.front) this.frontGrip -= loss;
      else this.rearGrip -= loss;
      const drag = load * ((.38 * rise / PEAK + 1.9 * w.hit) * Math.min(1, speed / 5)
        + w.drag * Math.min(1, speed / 12));
      this.drag += drag;
      torque += w.x * drag;
    }
    if (car.spec.cls === 'bike' && this.options.slope !== false) {
      const left = sample(car.pos.x + cos * .25, car.pos.y - sin * .25, 0);
      const right = sample(car.pos.x - cos * .25, car.pos.y + sin * .25, 0);
      bank = (left.height - (left.rise ?? 0) - right.height + (right.rise ?? 0)) / .5;
    }
    const { drivetrain, wid, len } = car.spec;
    this.driveGrip = drivetrain === 'awd' ? (this.frontGrip + this.rearGrip) / 2
      : drivetrain === 'fwd' ? this.frontGrip : this.rearGrip;
    if (this.gravel > 0 && this.gravel < 1) {
      // VehiclePhysics applies the mean gravel penalty once. Redistribute that grip to the affected axles.
      const mean = terrainGrip(gravelScale * this.gravel);
      const loss = 1 - terrainGrip(gravelScale);
      this.frontGrip = (this.frontGrip - loss * frontGravel) / mean;
      this.rearGrip = (this.rearGrip - loss * rearGravel) / mean;
      torque += gravelMoment * terrainDrag(gravelScale, car.spec.offroadMult ?? 1, speed);
    }
    const inertia = (wid ** 2 + len ** 2) / 12;
    this.yawRate += (Math.sign(car.speed) * torque / inertia - this.yawRate * 11) * dt;
    this.grade = clamp(grade, -.35, .35);
    const cross = clamp(bank, -.25, .25);
    this.lateral = -9.81 * cross / Math.hypot(1, cross, this.grade);
  }
}
