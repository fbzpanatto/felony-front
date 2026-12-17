import type { TownGrade } from './town-grade';
import { measureClearance } from './town-clearance';
import { CAMPOS_SERVICES } from './town-services';
import { roundTurn } from './town-arc';
import { APPROACH, junctionPairs, TURN_RADIUS } from './town-junctions';
import { DRIVE_SIDE } from '../../../models/road-profile';
import { CAMPOS_TOP as TOP } from '../../../models/world-descriptor';
import {
  CELL_M, cellKey, conflictZone, finish, hermite, type StreetJunctionInfo, type StreetLaneGraph, type StreetPath,
} from '../../traffic/street/lane-graph';
import type { TownPack, TownSpan } from './town-pack';

export interface Point { x: number; y: number; z: number }
export interface Approach { points: Point[]; start: number; end: number; shift: number }

function trim(node: number, arms: readonly TownSpan[], length: number, tip: Point): number {
  if (node === 0) return 0;
  const radius = Math.max(...arms.map(a => a.a === node ? a.radius : a.endRadius));
  const reach = arms.some(a => a.road.junction === 'roundabout') ? radius + 3 : APPROACH;
  const access = Math.min(...CAMPOS_SERVICES.map(spot => Math.hypot(spot.x-TOP.x-tip.x,spot.z-TOP.z-tip.z)));
  return Math.min(length * .42, Math.max(4,(length-16)/2), reach, Math.max(4,access-2));
}

function lane(road: Approach, id: number, pack: TownPack): StreetPath {
  const streets = pack.connections;
  const { points, start, end, shift } = road;
  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i-1], b = points[i];
    distances.push(distances[i-1] + Math.hypot(b.x-a.x, b.z-a.z));
  }
  const length = distances.at(-1)!;
  const from = trim(start, streets.get(start)!, length, points[0]);
  const to = length - trim(end, streets.get(end)!, length, points.at(-1)!);
  const samples: Point[] = [];
  // Survey points can be closer together than the lateral offset of a lane.
  const steps = Math.max(1, Math.round((to-from)/4));
  let segment = 1;
  for (let i = 0; i <= steps; i++) {
    const distance = from + (to-from)*i/steps;
    while (segment < points.length-1 && distances[segment] < distance) segment++;
    const a = points[segment-1], b = points[segment];
    const u = (distance-distances[segment-1])/(distances[segment]-distances[segment-1]);
    samples.push({ x: a.x+(b.x-a.x)*u, y: a.y+(b.y-a.y)*u, z: a.z+(b.z-a.z)*u });
  }

  const xs: number[] = [], zs: number[] = [], tx: number[] = [], tz: number[] = [];
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i], a = samples[i-1] ?? p, b = samples[i+1] ?? p;
    const dx = b.x-a.x, dz = b.z-a.z, norm = Math.hypot(dx,dz);
    const offset = DRIVE_SIDE * shift;
    xs.push(TOP.x+p.x+offset*dz/norm);
    zs.push(TOP.z+p.z-offset*dx/norm);
    tx.push(dx/norm);
    tz.push(dz/norm);
  }
  // Inside tight bends the offset can fold back across the preceding sample.
  for (let i = xs.length-2; i > 0; i--) {
    const dx = xs[i+1]-xs[i], dz = zs[i+1]-zs[i];
    if (dx*tx[i] + dz*tz[i] > 1.5) continue;
    for (const values of [xs, zs, tx, tz, samples]) values.splice(i,1);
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
      if (Math.hypot(x-originalX[i],z-originalZ[i]) > Math.max(1,shift*.55) || pack.clearance(x-TOP.x,z-TOP.z) > -1.65) continue;
      xs[i] = x;
      zs[i] = z;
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
  const path = finish({ kind: 'lane', edgeId: 'campos|' + id, junction: -1, rank: 1,
    speedCap: 16, ring: null, xs, zs, tx, tz }, id, []);
  if (!path) throw new Error('Degenerate Campos traffic lane ' + id);
  return path;
}

function connect(a: StreetPath, b: StreetPath, id: number, junction: number): StreetPath | null {
  const angle = a.angle.at(-1)!, exit = b.angle[0];
  const draft = hermite('connector', a.edgeId, junction, a.rank, Math.min(a.speedLimit,b.speedLimit),
    a.xs.at(-1)!, a.zs.at(-1)!, Math.sin(angle), Math.cos(angle),
    b.xs[0], b.zs[0], Math.sin(exit), Math.cos(exit));
  roundTurn(draft);
  const path = finish(draft, id, []);
  if (!path) return null;
  path.succ = path.prefer = Int32Array.of(b.id);
  return path;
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

export function* townTrafficSteps(roads: Approach[], routes: StreetPath[],
  pack: TownPack, grade: TownGrade): Generator<void, StreetLaneGraph> {
  const streets = pack.connections;
  const paths: StreetPath[] = [], junctions: StreetJunctionInfo[] = [];
  const { group, internal, exits } = junctionPairs(roads, routes, streets);
  const arrivals = new Map<number, number[]>();
  for (const road of roads) {
    if (internal.has(paths.length)) {
      const path = lane(road, paths.length, pack);
      path.terminal = true;
      paths.push(path);
      continue;
    }
    const node = group.get(road.end) ?? road.end;
    const ids = arrivals.get(node) ?? [];
    ids.push(paths.length);
    arrivals.set(node, ids);
    paths.push(lane(road, paths.length, pack));
    if (paths.length % 128 === 0) yield;
  }
  for (const [node, ids] of arrivals) {
    const turns: StreetPath[] = [];
    for (const id of ids) {
      const next: number[] = [];
      for (const target of exits(id)) {
        if (target >= roads.length) continue;
        const turn = connect(paths[id], paths[target], paths.length, junctions.length);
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
    junctions.push({ id: 'campos|' + node, kind: 'junction', paths: Int32Array.from(turns, t => t.id) });
    if (junctions.length % 16 === 0) yield;
  }

  yield* measureClearance(paths,pack);
  const cells = new Map<number, number[]>(), buckets = new Map<number, Int32Array>();
  for (const path of paths) {
    for (let k = 0; k < path.xs.length; k++) {
      path.ys[k] = TOP.y + grade.at(path.xs[k]-TOP.x, path.zs[k]-TOP.z);
    }
    if (internal.has(path.id)) continue;
    for (let k = 0; k < path.xs.length; k++) {
      const key = cellKey(Math.floor(path.xs[k]/CELL_M), Math.floor(path.zs[k]/CELL_M));
      const ids = cells.get(key) ?? [];
      if (ids.at(-1) !== path.id) ids.push(path.id);
      cells.set(key, ids);
    }
    if (path.id % 256 === 0) yield;
  }
  for (const [key, ids] of cells) buckets.set(key, Int32Array.from(ids));
  return { paths, buckets, junctions };
}
