import { measureClearance } from './town-clearance';
import type { TownNetwork } from './town-network';
import { keepOffKerb, roundTurn } from './town-arc';
import { APPROACH, junctionPairs, TURN_RADIUS } from './town-junctions';
import { DRIVE_SIDE } from '../../../models/road-profile';
import { MathUtils } from 'three';
import {
  CELL_M, cellKey, conflictZone, finish, hermite, type StreetJunctionInfo, type StreetLaneGraph, type StreetPath,
} from '../../traffic/street/lane-graph';
import type { TownSpan } from './town-pack';

export interface Point { x: number; y: number; z: number }
/** Lane centre offsets per segment of `points`, measured towards the driver's side. */
export interface Approach { points: Point[]; start: number; end: number; shift: number[] }

// A one-way road with an even lane count has a dashed line on its axis.
export function laneShift(span: TownSpan): number {
  return span.road.oneWay && span.road.lanes % 2 ? 0 : span.laneWidth / 2;
}

/** Wide enough for the longest vehicle to steer. */
const EASY_BEND_M = 13;

/** The tightest curvature a point and its two neighbours give the lane. */
function sharpest(xs: readonly number[], zs: readonly number[], at: number): number {
  let worst = 0;
  for (let i = Math.max(1, at-1); i <= Math.min(xs.length-2, at+1); i++) {
    const ax = xs[i]-xs[i-1], az = zs[i]-zs[i-1], bx = xs[i+1]-xs[i], bz = zs[i+1]-zs[i];
    worst = Math.max(worst, Math.atan2(Math.abs(ax*bz-az*bx),ax*bx+az*bz)/(Math.hypot(ax,az)+Math.hypot(bx,bz)));
  }
  return worst;
}

function trim(node: number, arms: readonly TownSpan[], length: number, tip: Point, net: TownNetwork): number {
  if (net.portals.has(node)) return 0;
  const TOP = net.origin;
  const radius = Math.max(...arms.map(a => a.a === node ? a.radius : a.endRadius));
  const reach = arms.some(a => a.road.junction === 'roundabout') ? radius + 3 : APPROACH;
  const access = Math.min(...net.services.map(spot => Math.hypot(spot.x-TOP.x-tip.x,spot.z-TOP.z-tip.z)));
  // Links of about 20 m need short lanes, or their turns are too tight to drive. One-way ramps keep long lanes, where highway and town meet.
  const shortest = net.grade && !arms.some(a => a.road.oneWay) ? 11 : 16;
  return Math.min(length * .42, Math.max(4,(length-shortest)/2), reach, Math.max(4,access-2));
}

function lane(road: Approach, id: number, net: TownNetwork): StreetPath {
  const streets = net.streets, TOP = net.origin;
  const { points, start, end, shift } = road;
  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i-1], b = points[i];
    distances.push(distances[i-1] + Math.hypot(b.x-a.x, b.z-a.z));
  }
  const length = distances.at(-1)!;
  const from = trim(start, streets.get(start)!, length, points[0], net);
  const to = length - trim(end, streets.get(end)!, length, points.at(-1)!, net);
  // SP-070 lanes meet a one-way portal at its centre.
  const pin = (node: number) => net.portals.has(node) && streets.get(node)!.every(span => span.road.oneWay);
  const pinStart = pin(start), pinEnd = pin(end);
  const samples: Point[] = [], raw: number[] = [];
  // Survey points can be closer together than the lateral offset of a lane.
  const steps = Math.max(1, Math.round((to-from)/4));
  let segment = 1;
  for (let i = 0; i <= steps; i++) {
    const distance = from + (to-from)*i/steps;
    while (segment < points.length-1 && distances[segment] < distance) segment++;
    const a = points[segment-1], b = points[segment];
    const u = (distance-distances[segment-1])/(distances[segment]-distances[segment-1]);
    samples.push({ x: a.x+(b.x-a.x)*u, y: a.y+(b.y-a.y)*u, z: a.z+(b.z-a.z)*u });
    raw.push(shift[segment-1]);
  }
  const offsets = raw.map((_, i) => {
    const near = raw.slice(Math.max(0,i-3), i+4);
    const step = (to-from)/steps;
    const reach = Math.min(pinStart ? i*step : Infinity, pinEnd ? (steps-i)*step : Infinity);
    return DRIVE_SIDE * near.reduce((sum, value) => sum+value, 0) / near.length * MathUtils.smoothstep(reach, 6, 28);
  });

  const xs: number[] = [], zs: number[] = [], tx: number[] = [], tz: number[] = [];
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i], a = samples[i-1] ?? p, b = samples[i+1] ?? p;
    const dx = b.x-a.x, dz = b.z-a.z, norm = Math.hypot(dx,dz);
    const offset = offsets[i];
    xs.push(TOP.x+p.x+offset*dz/norm);
    zs.push(TOP.z+p.z-offset*dx/norm);
    tx.push(dx/norm);
    tz.push(dz/norm);
  }
  // Inside tight bends the offset can fold back across the preceding sample.
  for (let i = xs.length-2; i > 0; i--) {
    const dx = xs[i+1]-xs[i], dz = zs[i+1]-zs[i];
    if (dx*tx[i] + dz*tz[i] > 1.5) continue;
    for (const values of [xs, zs, tx, tz, samples, offsets]) values.splice(i,1);
  }
  const originalX = xs.slice(), originalZ = zs.slice();
  for (let pass = 0; pass < 12; pass++) {
    let changed = false;
    for (let i = 1; i < xs.length-1; i++) {
      const ax = xs[i]-xs[i-1], az = zs[i]-zs[i-1], a = Math.hypot(ax,az);
      const bx = xs[i+1]-xs[i], bz = zs[i+1]-zs[i], b = Math.hypot(bx,bz);
      const bend = Math.atan2(Math.abs(ax*bz-az*bx),ax*bx+az*bz);
      if (bend*TURN_RADIUS <= (a+b)*.5) continue;
      const x = xs[i]+(bx-ax)*.28, z = zs[i]+(bz-az)*.28;
      if (Math.hypot(x-originalX[i],z-originalZ[i]) > Math.max(1,Math.abs(offsets[i])*.55) || net.clearance(x-TOP.x,z-TOP.z) > -1.65) continue;
      const tight = net.grade ? Math.max(sharpest(xs, zs, i), 1/EASY_BEND_M) : Infinity, [oldX, oldZ] = [xs[i], zs[i]];
      xs[i] = x;
      zs[i] = z;
      // A point held by the kerb keeps its place while its neighbours cut in, and the bend ends in a kink.
      if (sharpest(xs, zs, i) > tight) {
        xs[i] = oldX;
        zs[i] = oldZ;
        continue;
      }
      changed = true;
    }
    if (!changed) break;
  }
  for (const i of [0,xs.length-1]) {
    const a = Math.max(0,i-1), b = Math.min(xs.length-1,i+1);
    const d = Math.hypot(xs[b]-xs[a],zs[b]-zs[a]);
    tx[i] = (xs[b]-xs[a])/d;
    tz[i] = (zs[b]-zs[a])/d;
  }
  for (let i = 1; i < xs.length-1; i++) {
    const ax = xs[i]-xs[i-1], az = zs[i]-zs[i-1], a = Math.hypot(ax,az);
    const bx = xs[i+1]-xs[i], bz = zs[i+1]-zs[i], b = Math.hypot(bx,bz);
    tx[i] = ax/a + bx/b;
    tz[i] = az/a + bz/b;
  }
  const path = finish({ kind: 'lane', edgeId: net.prefix + id, junction: -1, rank: 1,
    speedCap: 16, ring: null, xs, zs, tx, tz }, id, []);
  if (!path) throw new Error('Degenerate town traffic lane ' + id);
  if (!net.grade) samples.forEach((p, k) => path.ys[k] = TOP.y + p.y);
  return path;
}

function connect(a: StreetPath, b: StreetPath, id: number, junction: number, net: TownNetwork): StreetPath | null {
  const angle = a.angle.at(-1)!, exit = b.angle[0];
  const draft = hermite('connector', a.edgeId, junction, a.rank, Math.min(a.speedLimit,b.speedLimit),
    a.xs.at(-1)!, a.zs.at(-1)!, Math.sin(angle), Math.cos(angle),
    b.xs[0], b.zs[0], Math.sin(exit), Math.cos(exit));
  roundTurn(draft);
  if (net.grade) keepOffKerb(draft, (x, z) => net.clearance(x-net.origin.x, z-net.origin.z));
  const path = finish(draft, id, []);
  if (!path) return null;
  path.succ = path.prefer = Int32Array.of(b.id);
  return path;
}

// A turn between two decks keeps the heights of the lanes it joins.
function deckTurn(path: StreetPath, from: StreetPath, paths: readonly StreetPath[]): void {
  const to = paths[path.succ[0]!]!;
  const a = from.ys[from.ys.length-1]!, b = to.ys[0]!, length = path.cum[path.cum.length-1] || 1;
  for (let k = 0; k < path.ys.length; k++) path.ys[k] = a + (b-a)*path.cum[k]!/length;
}

function conflicts(turns: StreetPath[]): void {
  for (const a of turns) {
    const ids: number[] = [], right: number[] = [], from: number[] = [], to: number[] = [];
    const fx = Math.sin(a.angle[0]), fz = Math.cos(a.angle[0]);
    for (const b of turns) {
      if (a === b) continue;
      const zone = conflictZone(a,b,a.succ[0] === b.succ[0]);
      if (!zone) continue;
      ids.push(b.id);
      from.push(zone[0]);
      to.push(zone[1]);
      if (DRIVE_SIDE * (fx*(b.zs[0]-a.zs[0])-fz*(b.xs[0]-a.xs[0])) < 0) right.push(b.id);
    }
    a.conflicts = Int32Array.from(ids);
    a.rightOf = Int32Array.from(right);
    a.zoneFrom = Float64Array.from(from);
    a.zoneTo = Float64Array.from(to);
  }
}

export function* townTrafficSteps(roads: Approach[], routes: StreetPath[], net: TownNetwork): Generator<void, StreetLaneGraph> {
  const streets = net.streets, TOP = net.origin, grade = net.grade;
  const paths: StreetPath[] = [], junctions: StreetJunctionInfo[] = [];
  const { group, internal, exits } = junctionPairs(roads, routes, streets);
  const arrivals = new Map<number, number[]>();
  for (const road of roads) {
    if (internal.has(paths.length)) {
      const path = lane(road, paths.length, net);
      path.terminal = true;
      paths.push(path);
      continue;
    }
    const node = group.get(road.end) ?? road.end;
    const ids = arrivals.get(node) ?? [];
    ids.push(paths.length);
    arrivals.set(node, ids);
    paths.push(lane(road, paths.length, net));
    if (paths.length % 16 === 0) yield;
  }
  for (const [node, ids] of arrivals) {
    const turns: StreetPath[] = [];
    for (const id of ids) {
      const next: number[] = [];
      for (const target of exits(id)) {
        if (target >= roads.length) continue;
        const turn = connect(paths[id], paths[target], paths.length, junctions.length, net);
        // Coincident one-way endpoints cannot carry a zero-length reversal.
        if (!turn && Math.cos(paths[id].angle.at(-1)! - paths[target].angle[0]) < 0) continue;
        if (turn) {
          turns.push(turn);
          paths.push(turn);
        }
        next.push(turn?.id ?? target);
      }
      paths[id].succ = paths[id].prefer = Int32Array.from(next);
      paths[id].terminal = !next.length;
    }
    conflicts(turns);
    junctions.push({ id: net.prefix + node, kind: 'junction', paths: Int32Array.from(turns, t => t.id) });
    yield;
  }

  yield* measureClearance(paths,net);
  const entry = new Int32Array(paths.length);
  if (!grade) for (const path of paths) for (const id of path.succ) if (paths[id]!.kind === 'connector') entry[id] = path.id;
  const cells = new Map<number, number[]>(), buckets = new Map<number, Int32Array>();
  for (const path of paths) {
    if (grade) for (let k = 0; k < path.xs.length; k++) path.ys[k] = TOP.y + grade.at(path.xs[k]-TOP.x, path.zs[k]-TOP.z);
    else if (path.kind === 'connector') deckTurn(path, paths[entry[path.id]!]!, paths);
    if (internal.has(path.id)) continue;
    for (let k = 0; k < path.xs.length; k++) {
      const key = cellKey(Math.floor(path.xs[k]/CELL_M), Math.floor(path.zs[k]/CELL_M));
      const ids = cells.get(key) ?? [];
      if (ids.at(-1) !== path.id) ids.push(path.id);
      cells.set(key, ids);
    }
    if (path.id % 32 === 0) yield;
  }
  for (const [key, ids] of cells) {
    buckets.set(key, Int32Array.from(ids));
    if (buckets.size % 1024 === 0) yield;
  }
  return { paths, buckets, junctions };
}
