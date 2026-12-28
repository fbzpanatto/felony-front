import type { Vehicle } from '../../../models/vehicle';
import type { RealRoad } from '../../places/real-road/real-road';
import { TyrePhysics } from '../tyre-physics';
import { defaultTerrain } from '../../terrain-physics';
import type { TyreContact } from '../tyre-contact';
import { Ground } from '../tyre-grip';
import type { RoadRelief } from '../../places/real-road/rally-relief';

export const FAFE_VERGE = 2.5;
export const FAFE_TAPE = 1.5;
export const PANEL_LENGTH = 4;

export function panelId(meters: number, side: number) {
  return Math.floor(meters / PANEL_LENGTH) * 2 + Number(side > 0);
}

type Surface = Pick<RealRoad, 'surfaceSample'> & { tarmac?: (meters: number) => boolean; relief?: RoadRelief };

export function rallySurface(route: Surface, x: number, z: number, patch = 0, terrain = defaultTerrain) {
  const { offset, side = 0, radius, along, height } = route.surfaceSample(x, z);
  const finish = terrain.road(offset, radius, !!route.tarmac?.(along), patch);
  return { finish, height: height + (route.relief?.(along, side * offset) ?? 0), relief: true };
}

export class FafeContact {
  readonly forces: TyreContact;
  readonly broken = new Map<number, number>();
  snap = 0;
  snapSide = 0;
  private cooldown = 0;

  constructor(private readonly car: Vehicle, private readonly road: RealRoad, { tarmac, relief }: Pick<Surface, 'tarmac' | 'relief'>, private readonly tyres = new TyrePhysics()) {
    const surface = { surfaceSample: road.surfaceSample, tarmac, relief };
    this.forces = tyres.contact(car, (x, z, patch) => rallySurface(surface, x, z, patch, tyres.terrain));
  }

  step(dt: number, tick: number, airborne: boolean, gravelScale?: number): void {
    this.snap = 0;
    this.cooldown -= dt;
    this.tyres.sample(this.forces, dt, airborne, gravelScale);
    if (airborne) return;
    const { car, forces, broken } = this;
    const speed = car.groundSpeed();
    if (speed < .1 || !forces.wheels.some(w => w.grip > 0 && w.point.finish === Ground.Grass)) return;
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
