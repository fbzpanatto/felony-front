import { clamp } from '../../models/utils';
import type { Vehicle } from '../../models/vehicle';
import { terrainDrag, terrainGrip } from '../../models/vehicle-longitudinal';
import { AxleTraction } from '../../models/suspension/axle-traction';
import { headlessSuspension, type SuspensionPhysics } from '../suspension-physics';
import type { ChassisSuspension } from '../../models/suspension/chassis';
import { defaultTerrain, type TerrainPhysics } from '../terrain-physics';
import { Ground, TyreResidue } from './tyre-grip';
import { kerbProfile } from './circuit/circuit-kerbs';

export type TyreSample = (x: number, z: number, patch: number) => { height: number; relief?: boolean; support?: number; rise?: number; stripe?: number; finish?: Ground };
const PEAK = kerbProfile[2][1];

function tyres(rig: ChassisSuspension) {
  return rig.corners.map(({ wheel, x, z, front, axleShare, patch, bank, grade }) => ({
    wheel, x, z, front, axleShare, patch, bank, grade,
    rise: 0, stripe: -1, hit: 0, distance: 0, grip: 1, drag: 0, grassDrag: 0,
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
  w.wheel.joint = crossed ? impulse * .018 : 0;
}

function loseContact(w: Tyre): void {
  w.point.x = w.point.z = NaN;
  w.grip = w.drag = w.grassDrag = w.hit = 0;
  w.stripe = -1;
}

export class TyreContact extends AxleTraction {
  readonly wheels: Tyre[];
  readonly suspension: ChassisSuspension;
  private readonly terrain: TerrainPhysics;
  private readonly physics: SuspensionPhysics;
  grade = 0;
  get heave() { return this.suspension.vibration.heave; }
  get pitch() { return this.suspension.vibration.pitch; }
  get roll() { return this.suspension.vibration.roll; }
  gravel = 0;

  constructor(private readonly car: Vehicle, private readonly sample: TyreSample, private readonly options: { slope?: boolean; suspension?: SuspensionPhysics; terrain?: TerrainPhysics } = {}) {
    super();
    this.terrain = options.terrain ?? defaultTerrain;
    this.physics = options.suspension ?? headlessSuspension;
    this.suspension = this.physics.mount(car);
    this.suspension.reset();
    this.suspension.contactDriven = true;
    this.wheels = tyres(this.suspension);
  }

  lift(dt = 0): void {
    this.suspension.lift(dt);
    for (const w of this.wheels) loseContact(w);
    this.clearGrip();
    this.drag = this.gravel = this.lateral = this.yawRate = this.grade = 0;
  }

  step(dt: number, gravelScale = 0): void {
    if (!(dt > 0)) return;
    const { car, wheels, sample } = this;
    const sin = Math.sin(car.angle), cos = Math.cos(car.angle);
    const speed = Math.hypot(car.vel.x, car.vel.y);
    const response = 1 - Math.exp(-32 * dt);
    let bank = 0, grade = 0, torque = 0, grassDrag = 0;
    let frontGravel = 0, rearGravel = 0, gravelMoment = 0;
    this.clearGrip();
    this.drag = this.gravel = 0;
    for (const w of wheels) {
      const x = car.pos.x + cos * w.x + sin * w.z;
      const z = car.pos.y - sin * w.x + cos * w.z;
      const { height, relief, rise = 0, support = rise, stripe = -1, finish = Ground.Asphalt } = sample(x, z, w.patch);
      const { point, residue } = w;
      const surface = this.terrain.material(finish);
      w.distance = surface.loose || residue.grass || residue.soil ? Math.hypot(x - point.x, z - point.z) : 0;
      point.x = x;
      point.z = z;
      point.height = height;
      point.finish = finish;
      // Gravity follows the road under the kerb. Its raised edge acts on the suspension separately.
      const y = this.options.slope === false ? 0 : height - rise - car.roadY;
      grade += y * w.grade;
      bank += y * w.bank;
      excite(w, rise, stripe, speed, dt);
      const residual = height - support - car.roadY - w.z * car.roadGrade;
      w.wheel.road = support + (relief ? clamp(residual, -.12, .12) : 0);
      w.wheel.surface(speed, dt, surface.roughness);
    }
    this.physics.step(car, dt);
    for (const w of wheels) {
      const { wheel, rise, residue, point: { finish } } = w;
      const support = wheel.gripScale;
      if (!support) {
        loseContact(w);
        this.addWheel(w, 0, 0);
        continue;
      }
      const surface = this.terrain.material(finish);
      if (w.distance > 0) residue.roll(w.distance, finish);
      const load = w.axleShare * .5 * support;
      const shock = Math.max(w.hit, Math.min(1, Math.abs(wheel.hubSpeed) / 1.5));
      const kerbLoss = rise > 0 ? .12 * rise / PEAK + .22 * shock : 0;
      w.surfaceGrip += (surface.grip - w.surfaceGrip) * response;
      const tread = surface.loose && finish !== Ground.Gravel ? 1 : residue.grip;
      const friction = w.surfaceGrip * tread * (1 - kerbLoss);
      w.grip = this.addWheel(w, friction, support);
      if (finish === Ground.Gravel) {
        const grip = w.grip * w.axleShare;
        this.gravel += .5 * w.axleShare;
        if (w.front) frontGravel += grip;
        else rearGravel += grip;
        gravelMoment += w.x * .5 * w.axleShare;
      }
      w.drag += (surface.drag - w.drag) * response;
      w.grassDrag += ((finish === Ground.Grass ? surface.drag : 0) - w.grassDrag) * response;
      grassDrag += load * (w.grassDrag * Math.min(1, speed / 12));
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
    this.selectDrive(drivetrain);
    if (!this.frontGrip && !this.rearGrip) {
      this.lateral = this.grade = this.yawRate = 0;
      return;
    }
    if (this.gravel > 0 && this.gravel < 1) {
      // VehiclePhysics applies the mean gravel penalty once. Redistribute that grip to the affected axles.
      const mean = terrainGrip(gravelScale * this.gravel);
      const loss = 1 - terrainGrip(gravelScale);
      this.frontGrip = (this.frontGrip - loss * frontGravel) / mean;
      this.rearGrip = (this.rearGrip - loss * rearGravel) / mean;
      torque += gravelMoment * terrainDrag(gravelScale, car.spec.offroadMult ?? 1, speed);
    }
    this.drag += grassDrag * Math.min(.5, (speed / 19) ** 2);
    const inertia = (wid ** 2 + len ** 2) / 12;
    this.yawRate += (Math.sign(car.speed) * torque / inertia - this.yawRate * 11) * dt;
    this.grade = this.options.slope === false ? car.roadGrade : clamp(grade, -.35, .35);
    const cross = clamp(bank, -.25, .25);
    this.lateral = -9.81 * cross / Math.hypot(1, cross, this.grade);
  }
}
