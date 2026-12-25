import type { StreetCop } from './street-cop';
import type { StreetNavigation } from './street-navigation';
import { ROUTE_HEADING_SPEED } from './street-driving-limits';
import { clamp } from '../../../models/utils';
import { nearestOnPaths, type PathHit, type StreetLaneGraph, type StreetPath } from '../../traffic/street/lane-graph';
import type { StreetSense } from './street-sense';

export function likelyExit(paths: readonly StreetPath[], lane: StreetPath, sense: StreetSense, at: number): number {
  const { x: vx, y: vz } = sense.observedVelocity;
  const speed = Math.hypot(vx, vz);
  const last = lane.fx.length - 1;
  const fx = lane.fx[last]!, fz = lane.fz[last]!;
  let angle = Math.atan2(vx, vz);
  const left = Math.max(lane.length - at, (lane.xs[last + 1]! - sense.anchor.x) * fx + (lane.zs[last + 1]! - sense.anchor.y) * fz);
  if (sense.anchorAge === 0 && lane.kind === 'lane' && lane.succ.length > 1 && speed > 4 &&
    left < Math.min(22, speed * 1.1 + 3) && vx * fx + vz * fz > 0.5 * speed) {
    const side = (sense.anchor.x - lane.xs[last + 1]!) * fz - (sense.anchor.y - lane.zs[last + 1]!) * fx;
    const yaw = sense.turnRate;
    if (Math.abs(yaw) > 0.24) {
      angle += clamp(yaw * 1.25 + clamp(side * 0.09, -0.2, 0.2), -1.46, 1.46);
    }
  }
  const hx = Math.sin(angle), hz = Math.cos(angle);
  let best = -Infinity, next = -1;
  for (const id of lane.succ) {
    const exit = paths[id]!, k = exit.fx.length - 1;
    const score = exit.fx[k]! * hx + exit.fz[k]! * hz;
    if (score > best) { best = score; next = id; }
  }
  return next;
}

export function driftRate(vx: number, vz: number, previousX: number, previousZ: number, dt: number): number {
  if (dt <= 0 || previousX * previousX + previousZ * previousZ < 9) return 0;
  const dot = vx * previousX + vz * previousZ;
  if (dot <= 0) return 0;
  return clamp(Math.atan2(vx * previousZ - vz * previousX, dot) / dt, -1.2, 1.2);
}

export function preparingTurn(lane: StreetPath, exit: StreetPath | undefined, remaining: number, rate: number): boolean {
  if (!exit || exit.kind !== 'connector' || remaining > 16 || Math.abs(rate) < 0.35) return false;
  const k = lane.fx.length - 1, end = exit.fx.length - 1;
  return (exit.fx[end]! * lane.fz[k]! - exit.fz[end]! * lane.fx[k]!) * Math.sign(rate) > 0.45;
}

// A ramp can overlap the through lane for several metres before diverging.
export function preferThroughLane(graph: StreetLaneGraph, hit: PathHit, sense: StreetSense, hx: number, hz: number): void {
  const ramp = graph.paths[hit.path]!;
  if (ramp.kind !== 'connector' || hit.s > 14 || ramp.length < 30 || sense.anchorAge || Math.abs(sense.turnRate) > 0.15) return;
  const lane: PathHit = { path: -1, s: 0, dist: 0, seg: 0 };
  if (!nearestOnPaths(graph, sense.anchor.x, sense.anchor.y, true, 1.2, hx, hz, lane, sense.observedY)) return;
  const path = graph.paths[lane.path]!;
  if (Math.hypot(path.xs[0]! - ramp.xs[0]!, path.zs[0]! - ramp.zs[0]!) > 0.5) return;
  if (lane.s >= path.length || hx * path.fx[lane.seg]! + hz * path.fz[lane.seg]! < 0.995) return;
  Object.assign(hit, lane);
}

export function pursuitTarget(graph: StreetLaneGraph, sense: StreetSense, hit: PathHit): number | undefined {
  sense.contraflow = false;
  const { anchor, observedVelocity, observedY } = sense;
  const speed = observedVelocity.length();
  const moving = speed > ROUTE_HEADING_SPEED;
  const hx = moving ? observedVelocity.x / speed : 0, hz = moving ? observedVelocity.y / speed : 0;
  if (!nearestOnPaths(graph, anchor.x, anchor.y, false, 18, 0, 0, hit, observedY)) return;
  if (!moving) return hit.s;
  const nearest = graph.paths[hit.path]!;
  const dot = hx * nearest.fx[hit.seg]! + hz * nearest.fz[hit.seg]!;
  const lead = sense.anchorAge === 0 ? Math.min(32, speed * 0.7) : 0;
  if (dot < 0) {
    const aligned = { ...hit };
    const found = nearestOnPaths(graph, anchor.x, anchor.y, false, 18, hx, hz, aligned, observedY);
    // A heading match across a median must not move the sighting to another carriageway.
    if (!found) return Math.max(0, hit.s - lead);
    if (dot < -0.65 && nearest.kind === 'lane' && hit.dist < 3 && aligned.dist > hit.dist + 5.5) {
      const lane = graph.paths[aligned.path]!, k = aligned.seg;
      const ds = aligned.s - lane.cum[k]!;
      if (lane.kind === 'lane' && hx * lane.fx[k]! + hz * lane.fz[k]! > 0.9 &&
        sense.sharedPavement(lane.xs[k]! + ds * lane.fx[k]!, lane.zs[k]! + ds * lane.fz[k]!)) {
        sense.contraflow = true;
        Object.assign(hit, aligned);
        return hit.s + lead;
      }
      return Math.max(0, hit.s - lead);
    }
    sense.contraflow = dot < -0.65;
    Object.assign(hit, aligned);
  }
  if (lead) preferThroughLane(graph, hit, sense, hx, hz);
  return hit.s + lead;
}

// Nobody drives a parked car's lane: whichever side it stopped on, both directions of its street arrive there.
export function facingLane(graph: StreetLaneGraph, sense: StreetSense, hit: PathHit): number {
  const { anchor, observedVelocity, observedY } = sense, lane = graph.paths[hit.path]!;
  if (lane.kind !== 'lane' || observedVelocity.length() > ROUTE_HEADING_SPEED) return -1;
  const other: PathHit = { path: -1, s: 0, dist: 0, seg: 0 };
  if (!nearestOnPaths(graph, anchor.x, anchor.y, true, 10, -lane.fx[hit.seg]!, -lane.fz[hit.seg]!, other, observedY)) return -1;
  const path = graph.paths[other.path]!, k = other.seg, ds = other.s - path.cum[k]!;
  return sense.sharedPavement(path.xs[k]! + ds * path.fx[k]!, path.zs[k]! + ds * path.fz[k]!) ? other.path : -1;
}

// The map may split one hairpin into several bends with short lanes between them.
const RETURN_M = 70;

// A free U-turn here can put the car on a parallel road behind a median.
export function followingReturn(sc: StreetCop, nav: StreetNavigation): boolean {
  if (!sc.onRail || sc.turnSide || sc.mode !== 'chase' || !sc.car.onPlaceRoad || sc.jamT > 0 ||
      sc.queueRecovery || sc.passing || sc.squeezing || sc.escapeT > 0 || !nav.field.valid) return false;
  const { field, paths } = nav, lane = paths[sc.path]!;
  const approach = lane.kind === 'lane';
  if (approach && lane.length - sc.s > 18 || sc.path === field.target || sc.path === field.facing) return false;
  const k = approach ? lane.fx.length - 1 : 0;
  let id = approach ? sc.next : sc.path, left = approach ? RETURN_M : RETURN_M + sc.s;
  while (id >= 0 && left > 0) {
    const step = paths[id]!;
    if (step.kind === 'uturn') return false;
    if (id === field.target || id === field.facing) return lane.fx[k]! * step.fx[0]! + lane.fz[k]! * step.fz[0]! < -0.5;
    left -= step.length;
    id = step.succ.length === 1 ? step.succ[0]! : field.next(id);
  }
  return false;
}

// The direct corridor has already passed the road and barrier sweep.
export function straightThrough(sc: StreetCop, lane: StreetPath, dx: number, dz: number, limit: number): boolean {
  const car = sc.car;
  if (!car.onPlaceRoad || lane.kind !== 'connector' || lane.ring || sc.bend || sc.seenAge ||
    sc.passing || sc.pitArmed || sc.boxing || sc.support === 3 || limit < car.speed + 2) return false;
  const end = lane.fx.length - 1;
  const fx = lane.fx[end]!, fz = lane.fz[end]!;
  return lane.fx[0]! * fx + lane.fz[0]! * fz > 0.995 &&
    dx * fx + dz * fz > Math.max(lane.length - sc.s, 0.99 * Math.hypot(dx, dz));
}
