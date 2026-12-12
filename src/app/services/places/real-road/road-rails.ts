import type { Vehicle } from '../../../models/vehicle';

interface Rail {
  x: number; z: number; dx: number; dz: number; lengthSq: number;
}

export const railCellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + cz + 32768;

export function resolveRailContact(car: Vehicle, oldX: number, oldZ: number, oldAngle: number,
  rails: Rail[][], cells: Map<number, number[]>, cellSize: number): void {
  const radius = car.radius, reach = Math.max(0, car.halfLen - radius);
  const dx = car.pos.x - oldX, dz = car.pos.y - oldZ;
  const turn = Math.atan2(Math.sin(car.angle - oldAngle), Math.cos(car.angle - oldAngle));
  const steps = Math.max(1, Math.ceil((Math.hypot(dx, dz) + Math.abs(turn) * reach) / (radius * 0.45)));
  let x = oldX, z = oldZ;
  for (let step = 1; step <= steps; step++) {
    x += dx / steps;
    z += dz / steps;
    const candidates = cells.get(railCellKey(Math.floor(x / cellSize), Math.floor(z / cellSize)));
    if (!candidates) continue;
    const heading = oldAngle + turn * step / steps;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    for (const arm of [-reach, 0, reach]) {
      let depth = 0, nx = 0, nz = 0;
      const cx = x + arm * fx, cz = z + arm * fz;
      for (const index of candidates) for (const rail of rails[index]) {
        const t = Math.max(0, Math.min(1, ((cx - rail.x) * rail.dx + (cz - rail.z) * rail.dz) / (rail.lengthSq || 1)));
        const rx = cx - rail.x - t * rail.dx, rz = cz - rail.z - t * rail.dz;
        const distSq = rx * rx + rz * rz;
        if (distSq >= (radius - depth) ** 2 || distSq < 1e-16) continue;
        const distance = Math.sqrt(distSq);
        depth = radius - distance;
        nx = rx / distance;
        nz = rz / distance;
      }
      if (!depth) continue;
      x += nx * depth;
      z += nz * depth;
      const inward = Math.min(0, car.vel.x * nx + car.vel.y * nz);
      car.vel.x -= nx * inward;
      car.vel.y -= nz * inward;
      car.speed = car.vel.x * Math.sin(car.angle) + car.vel.y * Math.cos(car.angle);
      car.lateral = car.vel.x * Math.cos(car.angle) - car.vel.y * Math.sin(car.angle);
    }
  }
  car.pos.set(x, z);
}
