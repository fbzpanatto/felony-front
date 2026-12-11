import { CONFIG } from '../../../models/constants';
import type { VehicleType } from '../../../models/types';
import { VERT_GATE } from '../scan-passes';

export const TRAFFIC_TICK = 0.5;
export const TRAFFIC_CYCLE_TICKS = 180;
const CELL_SIZE = 24;

interface RoadPose { x: number; y: number; z: number; angle: number }
interface Footprint extends RoadPose { fx: number; fz: number; halfLength: number; halfWidth: number }

export function trafficFootprint(pose: RoadPose, type: VehicleType, speed: number): Footprint {
  const spec = CONFIG.VEHICLES[type];
  return {
    ...pose, fx: Math.sin(pose.angle), fz: Math.cos(pose.angle),
    halfLength: spec.len / 2 + 0.4 + speed * TRAFFIC_TICK / 2,
    halfWidth: spec.wid / 2 + 0.25,
  };
}

function separates(a: Footprint, b: Footprint, fx: number, fz: number): boolean {
  const extent = (p: Footprint) =>
    p.halfLength * Math.abs(p.fx * fx + p.fz * fz) + p.halfWidth * Math.abs(p.fz * fx - p.fx * fz);
  return Math.abs((a.x - b.x) * fx + (a.z - b.z) * fz) >= extent(a) + extent(b);
}

function overlaps(a: Footprint, b: Footprint): boolean {
  return Math.abs(a.y - b.y) <= VERT_GATE
    && !separates(a, b, a.fx, a.fz) && !separates(a, b, a.fz, -a.fx)
    && !separates(a, b, b.fx, b.fz) && !separates(a, b, b.fz, -b.fx);
}

const cellKey = (x: number, z: number) => x * 65536 + z;

export class TrafficReservations {
  private readonly ticks = Array.from({ length: TRAFFIC_CYCLE_TICKS }, () => new Map<number, Footprint[]>());

  reserve(path: readonly (Footprint | null)[], phase: number): boolean {
    for (const [offset, pose] of path.entries()) {
      if (!pose) continue;
      const cells = this.ticks[(phase + offset) % TRAFFIC_CYCLE_TICKS]!;
      const x = Math.floor(pose.x / CELL_SIZE), z = Math.floor(pose.z / CELL_SIZE);
      for (let i = x - 1; i <= x + 1; i++) {
        for (let j = z - 1; j <= z + 1; j++) {
          if (cells.get(cellKey(i, j))?.some(other => overlaps(pose, other))) return false;
        }
      }
    }
    for (const [offset, pose] of path.entries()) {
      if (!pose) continue;
      const cells = this.ticks[(phase + offset) % TRAFFIC_CYCLE_TICKS]!;
      const key = cellKey(Math.floor(pose.x / CELL_SIZE), Math.floor(pose.z / CELL_SIZE));
      const cell = cells.get(key);
      if (cell) cell.push(pose);
      else cells.set(key, [pose]);
    }
    return true;
  }
}
