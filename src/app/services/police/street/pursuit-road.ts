import { VERT_GATE } from '../../traffic/scan-passes';
import type { StreetCop } from './street-cop';
import type { StreetNavigation } from './street-navigation';
import type { StreetWallSight } from './street-wall-sight';
import type { Vehicle } from '../../../models/vehicle';
import { nearestOnPaths, type PathHit, type StreetLaneGraph, type StreetPath } from '../../traffic/street/lane-graph';

export function pursuitExit(car: Vehicle, paths: readonly StreetPath[], lane: StreetPath, next: number, cost: Float64Array): number {
  if (!car.onPlaceRoad || next < 0 || lane.succ.length < 2) return next;
  const radius = car.wheelbase / Math.tan(car.spec.steerMax);
  // Zero also propagates from civilian dead ends, including the summit exit.
  const fits = (p: StreetPath) => p.kind !== 'connector' || !p.turnRadius || p.turnRadius >= radius;
  if (fits(paths[next]!)) return next;
  let best = -1;
  for (const id of lane.succ) {
    if (cost[id]! >= cost[lane.id]!) continue;
    if (fits(paths[id]!) && (best < 0 || cost[id]! < cost[best]!)) best = id;
  }
  return best < 0 ? next : best;
}

export function blockAhead(graph: StreetLaneGraph, car: Vehicle, distance: number, hit: PathHit): boolean {
  const fx = Math.sin(car.angle), fz = Math.cos(car.angle);
  if (!nearestOnPaths(graph, car.pos.x, car.pos.y, true, 5, fx, fz, hit, car.roadY)) return false;
  let lane = graph.paths[hit.path]!;
  hit.s += distance;
  while (hit.s >= lane.length) {
    if (lane.succ.length !== 1 || lane.length <= 0) return false;
    hit.s -= lane.length;
    lane = graph.paths[lane.succ[0]!]!;
    if (lane.kind !== 'lane') return false;
    hit.seg = 0;
  }
  hit.path = lane.id;
  while (hit.seg + 1 < lane.fx.length && lane.cum[hit.seg + 1]! < hit.s) hit.seg++;
  return true;
}

export function recoverExit(sc: StreetCop, nav: StreetNavigation, hit: PathHit, walls: StreetWallSight): void {
  const c = sc.car, { field, paths } = nav;
  if (nav.solo || !c.onPlaceRoad || c.onViaduct || sc.mode !== 'chase' || sc.turnSide || sc.escapeT > 0 ||
      sc.rearTime > 0 || sc.next < 0 || hit.path === sc.next || !field.valid || field.pending) return;
  const lane = paths[sc.path], exit = paths[sc.next];
  if (lane?.kind !== 'lane' || exit?.kind !== 'connector' || exit.ring || !lane.succ.includes(hit.path) ||
      !lane.succ.includes(sc.next) || paths[hit.path]?.kind !== 'connector' || field.next(lane.id) !== exit.id ||
      (exit.turnRadius && exit.turnRadius < c.wheelbase / Math.tan(c.spec.steerMax))) return;

  // Sibling connectors overlap at the mouth. Keep the reachable planned turn until they diverge.
  let best = Math.min(3, hit.dist + c.spec.wid), seg = -1, station = 0;
  const hx = Math.sin(c.angle), hz = Math.cos(c.angle);
  for (let k = 0; k < exit.fx.length && exit.cum[k]! < 10; k++) {
    const dx = c.pos.x - exit.xs[k]!, dz = c.pos.y - exit.zs[k]!;
    const fx = exit.fx[k]!, fz = exit.fz[k]!;
    if (hx * fx + hz * fz < 0.65) continue;
    const length = exit.cum[k + 1]! - exit.cum[k]!;
    if (length <= 0) continue;
    const along = Math.max(0, Math.min(length, dx * fx + dz * fz));
    const distance = Math.hypot(dx - along * fx, dz - along * fz);
    const y = exit.ys[k]! + (exit.ys[k + 1]! - exit.ys[k]!) * along / length;
    if (distance >= best || Math.abs(c.roadY - y) > VERT_GATE) continue;
    seg = k;
    station = exit.cum[k]! + along;
    best = distance;
  }
  if (seg < 0 || !walls.clearPath(c, exit.xs[seg]! + (station - exit.cum[seg]!) * exit.fx[seg]!,
    exit.zs[seg]! + (station - exit.cum[seg]!) * exit.fz[seg]!, c.spec.wid / 2, true, 3)) return;
  hit.path = exit.id;
  hit.seg = seg;
  hit.s = station;
  hit.dist = best;
}
