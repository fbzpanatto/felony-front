import type { Vehicle } from '../../../models/vehicle';
import type { AimPoint } from '../../traffic/car-step-motion';
import { recordFrontGap, VERT_GATE, type FrontScan } from '../../traffic/scan-passes';
import type { StreetCop } from './street-cop';
import type { StreetPath } from '../../traffic/street/lane-graph';
import { FORECAST_HORIZON, FORECAST_STEP, type TrafficForecast } from '../../traffic/street/traffic-forecast';
import { clearVehiclePath } from '../clear-vehicle-path';
import type { PoliceContext } from '../model';

export function releaseDepartingCar(sc: StreetCop, lane: StreetPath, aim: AimPoint, scan: FrontScan, neighbors: readonly Vehicle[], ctx: PoliceContext): void {
  const c = sc.car, other = scan.blocker;
  if (other?.role !== 'traffic' || other.speed < 1) return;
  const route = ctx.traffic?.forecast?.(other, ctx.time);
  if (!route || (!separateOncomingLane(sc, lane, other, route) && !movingAside(c, other, aim, route))) return;
  if (!clearVehiclePath(c, neighbors, aim.x, aim.z, false)) return;

  // A second vehicle can still require braking after the first one leaves our line.
  const fx = Math.sin(c.angle), fz = Math.cos(c.angle);
  scan.gap = Infinity;
  scan.blocker = null;
  for (const v of neighbors) {
    if (v === other || v === c || !v.alive || Math.abs(v.roadY - c.roadY) > VERT_GATE) continue;
    const rx = v.pos.x - c.pos.x, rz = v.pos.y - c.pos.y;
    recordFrontGap(scan, c, v, rx * fx + rz * fz, Math.abs(rx * fz - rz * fx));
  }
}

function movingAside(c: Vehicle, other: Vehicle, aim: AimPoint, route: TrafficForecast): boolean {
  if (Math.cos(other.angle - c.angle) < 0.7) return false;
  const x = other.pos.x - c.pos.x, z = other.pos.y - c.pos.y;
  const fx = Math.sin(c.angle), fz = Math.cos(c.angle);
  const side = x * fz - z * fx;
  const width = (c.spec.wid + other.spec.wid) / 2 + 0.2;
  if (Math.abs(side) < width || side * (other.vel.x * fz - other.vel.y * fx) <= 0) return false;
  const dx = aim.x - c.pos.x, dz = aim.z - c.pos.y;
  const length = Math.hypot(dx, dz);
  if (length < c.halfLen || dx * fx + dz * fz < 0.9 * length) return false;
  const sign = Math.sign(side);
  let previous = (x * dz - z * dx) * sign / length;
  if (previous < width) return false;
  for (let t = FORECAST_STEP; t <= 1; t += FORECAST_STEP) {
    const lateral = ((x + route.dx(t)) * dz - (z + route.dz(t)) * dx) * sign / length;
    if (lateral < previous) return false;
    previous = lateral;
  }

  return true;
}

// The tangent can point across the opposite carriageway while both vehicles follow the bend.
function separateOncomingLane(sc: StreetCop, lane: StreetPath, other: Vehicle, route: TrafficForecast): boolean {
  const c = sc.car;
  if (!sc.onRail || sc.direct || sc.passing || sc.offset || sc.turnSide || sc.queueRecovery || c.onViaduct ||
      lane.kind !== 'lane' || lane.ring || Math.cos(other.angle - c.angle) > -0.7) return false;
  const k = sc.seg, fx = lane.fx[k]!, fz = lane.fz[k]!;
  const error = (c.pos.y - lane.zs[k]!) * fx - (c.pos.x - lane.xs[k]!) * fz;
  if (Math.abs(error) > 1.5 || Math.cos(c.angle - lane.angle[k]!) < 0.9) return false;
  const margin = Math.abs(error) + (c.spec.wid + other.spec.wid) / 2 + 0.65;
  let sign = 0;
  for (let t = 0; t <= FORECAST_HORIZON; t += FORECAST_STEP) {
    const x = other.pos.x + route.dx(t), z = other.pos.y + route.dz(t);
    let i = k;
    while (i + 1 < lane.fx.length && (x - lane.xs[i + 1]!) * lane.fx[i]! + (z - lane.zs[i + 1]!) * lane.fz[i]! > 0) i++;
    const dx = x - lane.xs[i]!, dz = z - lane.zs[i]!;
    const ahead = lane.cum[i]! + dx * lane.fx[i]! + dz * lane.fz[i]!;
    if (ahead > lane.length || ahead < sc.s - c.halfLen - other.halfLen) return false;
    const lateral = dz * lane.fx[i]! - dx * lane.fz[i]!;
    if (!t) sign = Math.sign(lateral);
    if (lateral * sign < margin + other.halfLen * Math.abs(Math.sin(other.angle - lane.angle[i]!))) return false;
  }
  return true;
}
