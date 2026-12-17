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
