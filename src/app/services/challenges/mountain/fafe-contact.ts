import type { Vehicle } from '../../../models/vehicle';
import type { RealRoad } from '../../places/real-road/real-road';
import { TyreContact } from '../tyre-contact';
import { Ground } from '../tyre-grip';

export const FAFE_VERGE = 2.5;
export const FAFE_TAPE = 1.5;
export const PANEL_LENGTH = 4;

export function panelId(meters: number, side: number) {
  return Math.floor(meters / PANEL_LENGTH) * 2 + Number(side > 0);
}

type Surface = Pick<RealRoad, 'surfaceSample'> & { tarmac?: (meters: number) => boolean };

export function rallySurface(route: Surface, x: number, z: number, patch = 0) {
  const { offset, radius, along, height } = route.surfaceSample(x, z);
  const finish = offset + patch > radius ? Ground.Grass : route.tarmac?.(along) ? Ground.Asphalt : Ground.Gravel;
  return { finish, height };
}

export class FafeContact {
  readonly forces: TyreContact;
  readonly broken = new Map<number, number>();
  snap = 0;
  snapSide = 0;
  private cooldown = 0;

  constructor(private readonly car: Vehicle, private readonly road: RealRoad, tarmac: Surface['tarmac']) {
    const surface = { surfaceSample: road.surfaceSample, tarmac };
    this.forces = new TyreContact(car, (x, z, patch) => rallySurface(surface, x, z, patch), { slope: false });
  }

  step(dt: number, tick: number, airborne: boolean, gravelScale?: number): void {
    this.snap = 0;
    this.cooldown -= dt;
    if (airborne) return this.forces.lift();
    this.forces.step(dt, gravelScale);
    const { car, forces, broken } = this;
    const speed = car.groundSpeed();
    forces.drag *= 1 + Math.min(3, (speed / 19) ** 2);
    if (speed < .1 || !forces.wheels.some(w => w.point.finish === Ground.Grass)) return;
    const before = broken.size;
    const half = car.spec.wid / 2, reach = car.halfLen - half;
    const sin = Math.sin(car.angle), cos = Math.cos(car.angle);
    for (let i = -1; i <= 1; i++) {
      const x = car.pos.x + i * reach * sin, z = car.pos.y + i * reach * cos;
      const near = this.road.sample(x,z);
      if (near.offset + half < near.radius + FAFE_TAPE) continue;
      const index = Math.min(near.gate, this.road.points.length - 2);
      const a = this.road.points[index], b = this.road.points[index+1];
      const side = (x-a[0]) * (b[1]-a[1]) - (z-a[1]) * (b[0]-a[0]);
      const id = panelId(near.along, side);
      if (broken.has(id)) continue;
      broken.set(id, tick);
      this.snapSide = Math.sign(side);
    }
    if (broken.size === before) return;
    forces.drag += Math.min(.12, speed * .012) / dt;
    if (this.cooldown > 0) return;
    this.snap = Math.min(1, speed / 22);
    this.cooldown = .12;
  }
}
