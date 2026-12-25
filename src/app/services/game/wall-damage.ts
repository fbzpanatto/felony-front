import { scuffPaint } from '../../models/paint-scuffs';
import type { Vehicle } from '../../models/vehicle';

export function markWallImpact(car: Vehicle, impact: number) {
  const site = wallSite(car);
  scuffPaint(car, site.x, site.z, impact, site.nx, site.nz);
  return site;
}

export function wallSite(car: Vehicle) {
  const { x: nx, y: nz } = car.wallNormal;
  const fx = Math.sin(car.angle), fz = Math.cos(car.angle);
  const facing = fx * nx + fz * nz;
  const radius = car.spec.wid / 2;
  const along = -Math.sign(facing) * Math.min(1, Math.abs(facing) * 12) * Math.max(0, car.halfLen - radius);
  const x = car.pos.x + fx * along - nx * radius;
  const z = car.pos.y + fz * along - nz * radius;
  const floor = car.roadY + (along - facing * radius) * car.roadGrade;
  return { x, z, floor, nx, nz };
}
