import { DRIVE_SIDE } from '../../../models/road-profile';
import { CELL_M, cellKey, finish, type StreetLaneGraph, type StreetPath } from '../../traffic/street/lane-graph';
import { ENTRANCE_SPLIT, type TownSpan } from './town-pack';
import type { TownOrigin, TownWorld } from './town-world';
import { townNetwork, type TownNetwork } from './town-network';
import { laneShift, townTrafficSteps, type Approach, type Point } from './town-traffic';

export type TownGraph = StreetLaneGraph & { traffic: StreetLaneGraph };
interface Link { start: number; end: number; first: number; last: number }

function lane(points: Point[], shift: readonly number[], id: number, TOP: TownOrigin, prefix: string): StreetPath {
  const xs: number[] = [], zs: number[] = [], tx: number[] = [], tz: number[] = [];
  const start = points[0], end = points[points.length-1];
  for (let i = 0; i < points.length; i++) {
    const p = points[i], a = points[i-1] ?? p, b = points[i+1] ?? p;
    const dx = b.x-a.x, dz = b.z-a.z, scale = 1 / Math.hypot(dx,dz);
    const taper = Math.min(1, Math.hypot(p.x-start.x,p.z-start.z)/12, Math.hypot(p.x-end.x,p.z-end.z)/12);
    const offset = DRIVE_SIDE * shift[i] * taper;
    xs.push(TOP.x + p.x + dz*scale*offset);
    zs.push(TOP.z + p.z - dx*scale*offset);
    tx.push(dx*scale);
    tz.push(dz*scale);
  }
  const path = finish({ kind: 'lane', edgeId: prefix + id, junction: -1, rank: 1,
    speedCap: 16, ring: null, xs, zs, tx, tz }, id, []);
  if (!path || path.ys.length !== points.length) throw new Error('Degenerate Campos lane ' + id);
  points.forEach((p,i) => path.ys[i] = TOP.y+p.y);
  return path;
}

export function* pursuitSteps(world: TownWorld, net: TownNetwork = townNetwork(world)): Generator<void, TownGraph> {
  const paths: StreetPath[] = [], links: Link[] = [];
  const exits = new Map<number, number[]>(), cells = new Map<number, number[]>();
  function add(points: Point[], shift: readonly number[], link: Link) {
    const id = paths.length, path = lane(points, shift, id, net.origin, net.prefix);
    paths.push(path);
    links.push(link);
    const out = exits.get(link.start) ?? [];
    out.push(id);
    exits.set(link.start, out);
    for (let k = 0; k < path.xs.length; k++) {
      const key = cellKey(Math.floor(path.xs[k]/CELL_M), Math.floor(path.zs[k]/CELL_M));
      const ids = cells.get(key) ?? [];
      if (ids.at(-1) !== id) ids.push(id);
      cells.set(key, ids);
    }
  }

  const approaches: Approach[] = [];
  const streets = net.streets;
  function junction(node: number) {
    const arms = streets.get(node)!;
    return arms.length !== 2 || arms[0].road.oneWay !== arms[1].road.oneWay;
  }
  function trace(start: number, edge: TownSpan) {
    if (edge.road.oneWay && edge.a !== start) return;
    const points: Point[] = [], shifts: number[] = [];
    const first = edge.a === start ? edge.b : edge.a;
    const shift = !edge.road.oneWay;
    let node = start;
    for (;;) {
      const forward = edge.a === node;
      const end = forward ? edge.b : edge.a;
      const a = edge, b = { x: edge.x+edge.dx, y: edge.y+edge.dy, z: edge.z+edge.dz };
      points.push(forward ? a : b);
      shifts.push(laneShift(edge));
      if (junction(end)) {
        points.push(forward ? b : a);
        // The shared OSM node splits into two physical lane centres.
        if (start === ENTRANCE_SPLIT && shift) points[0] = { ...points[0], x: points[0].x-edge.radius/2 };
        if (end === ENTRANCE_SPLIT && shift) {
          const tip = points.at(-1)!;
          points[points.length-1] = { ...tip, x: tip.x+edge.endRadius/2 };
        }
        approaches.push({ points, start, end, shift: shifts });
        // Police routes link every arm at a node, so an arm eased off the node must still reach its centre.
        const head = net.anchors.get(start), tail = net.anchors.get(end);
        const lead = head && Math.hypot(head.x-points[0].x,head.z-points[0].z) > .01 ? [head] : [];
        const trail = tail && Math.hypot(tail.x-points.at(-1)!.x,tail.z-points.at(-1)!.z) > .01 ? [tail] : [];
        const offsets = [...lead.map(() => shifts[0]), ...shifts, ...[points[0], ...trail].map(() => shifts.at(-1)!)];
        add([...lead, ...points, ...trail], offsets.map(o => o * .8), { start, end, first, last: node });
        return;
      }
      const arms = streets.get(end)!;
      edge = arms[0] === edge ? arms[1] : arms[0];
      node = end;
    }
  }

  let n = 0;
  for (const [start, arms] of streets) {
    if (junction(start)) for (const arm of arms) trace(start, arm);
    if (++n % 32 === 0) yield;
  }

  // Node zero joins the summit. Negative survey sample IDs are already in use.
  const sections = world.route?.sections ?? [];
  let start = 0, points: Point[] = sections.length ? [sections[1].p] : [];
  for (let k = 2; k < sections.length; k++) {
    const s = sections[k];
    if (k < sections.length-1 && Math.hypot(s.p.x-points.at(-1)!.x,s.p.z-points.at(-1)!.z) < 5) continue;
    points.push(s.p);
    if (points.length < 26 && k < sections.length-1) continue;
    const end = Number.MAX_SAFE_INTEGER-k;
    const summit = points.map(() => 2.4);
    add(points, summit, { start, end, first: end, last: start });
    add(points.reverse(), summit, { start: end, end: start, first: start, last: end });
    points = [s.p];
    start = end;
    if (paths.length % 32 < 2) yield;
  }
  for (const path of paths) {
    const link = links[path.id];
    const choices = exits.get(link.end) ?? [];
    // At a one-way split only the arriving arm can feed its own reverse lane.
    const arms = streets.get(link.end);
    const soleArrival = arms && !net.portals.has(link.end) &&
      arms.filter(arm => !arm.road.oneWay || arm.b === link.end).length === 1;
    const next = choices.filter(id => {
      if (link.end === ENTRANCE_SPLIT && Math.abs(paths[id].xs[0]-path.xs.at(-1)!) > .01) return false;
      return links[id].first !== link.last || choices.length === 1 || soleArrival;
    });
    path.succ = path.prefer = Int32Array.from(next);
    path.terminal = next.length === 0;
    if (path.id % 256 === 0) yield;
  }
  const buckets = new Map<number, Int32Array>();
  for (const [key, ids] of cells) {
    buckets.set(key, Int32Array.from(ids));
    if (buckets.size % 1024 === 0) yield;
  }
  const traffic = yield* townTrafficSteps(approaches, paths, net);
  return { paths, buckets, junctions: [], traffic };
}
