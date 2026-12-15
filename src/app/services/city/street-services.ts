import { streetEdgeSamples, type StreetNetwork } from '../../models/organic-street-network';
import { flyoverReaches, type StreetFlyover } from '../../models/world-overpasses';
import type { ServiceZone } from '../city.service';
import { StreetRouteField } from '../police/street/street-route';
import { nearestOnPaths, type PathHit, type StreetLaneGraph, type StreetPath } from '../traffic/street/lane-graph';
import { SERVICE_ZONE_R } from './service-markers';

export interface StreetServiceSpot {
  readonly type: ServiceZone['type'];
  readonly y?: number;
  x: number;
  z: number;
  yaw: number;
  readonly chunk?: { readonly cx: number; readonly cy: number };
}

export function streetServiceAt(spots: readonly StreetServiceSpot[], x: number, z: number, height: number) {
  return spots.find(s => Math.abs((s.y ?? 0) - height) <= 1.5 && Math.hypot(s.x - x, s.z - z) < SERVICE_ZONE_R);
}

export const STREET_SERVICE_MIN_LANE_M = 30;
export const STREET_SERVICE_SPACING_M = 400;

interface Candidate { readonly x: number; readonly z: number; readonly yaw: number; readonly edgeId: string; readonly path: number; readonly s: number }

function midpoint(path: StreetPath): Candidate {
  const half = path.length / 2;
  let k = 0;
  while (k < path.cum.length - 2 && path.cum[k + 1]! < half) k++;
  const span = path.cum[k + 1]! - path.cum[k]!;
  const t = span > 0 ? (half - path.cum[k]!) / span : 0;
  return {
    x: path.xs[k]! + (path.xs[k + 1]! - path.xs[k]!) * t,
    z: path.zs[k]! + (path.zs[k + 1]! - path.zs[k]!) * t,
    yaw: path.angle[k]!,
    edgeId: path.edgeId,
    path: path.id,
    s: half,
  };
}

function curbCandidates(network: StreetNetwork, lanes: StreetLaneGraph, allowCurves: boolean, minLaneM = STREET_SERVICE_MIN_LANE_M): Candidate[] {
  const byEdge = new Map<string, Candidate[]>();
  for (const path of lanes.paths) {
    if (path.kind !== 'lane' || path.ring || path.deadBound || path.portalBound) continue;
    if (path.length < minLaneM) continue;
    const point = midpoint(path);
    if (path.level !== 0 || path.ys.some(y => y !== 0)) continue;
    const last = path.xs.length - 1;
    if (Math.hypot(point.x - path.xs[0]!, point.z - path.zs[0]!) <= SERVICE_ZONE_R
      || Math.hypot(point.x - path.xs[last]!, point.z - path.zs[last]!) <= SERVICE_ZONE_R) continue;
    const list = byEdge.get(path.edgeId) ?? [];
    list.push(point);
    byEdge.set(path.edgeId, list);
  }
  const out: Candidate[] = [];
  for (const edge of network.edges) {
    const list = byEdge.get(edge.id);
    if (!list || !allowCurves && edge.sagittaCm !== 0) continue;
    const samples = streetEdgeSamples(network, edge);
    for (const sign of [1, -1]) {
      let best: Candidate | null = null, bestOff = -1;
      for (const c of list) {
        if ((Math.cos(c.yaw) * Math.cos(list[0]!.yaw) + Math.sin(c.yaw) * Math.sin(list[0]!.yaw)) * sign <= 0) continue;
        let off = Infinity;
        for (let i = 1; i < samples.length; i++) {
          const a = samples[i - 1]!, b = samples[i]!;
          const dx = b.x - a.x, dz = b.z - a.z;
          const x = c.x * 100 - a.x, z = c.z * 100 - a.z;
          const t = Math.max(0, Math.min(1, (x * dx + z * dz) / (dx * dx + dz * dz || 1)));
          off = Math.min(off, Math.hypot(x - dx * t, z - dz * t));
        }
        if (off > bestOff) { best = c; bestOff = off; }
      }
      if (best) out.push(best);
    }
  }
  return out;
}

function farthest(candidates: readonly Candidate[], from: readonly { x: number; z: number }[]): { readonly at: Candidate; readonly gap: number } | null {
  let best: Candidate | null = null, bestD = -1;
  for (const c of candidates) {
    let d = Infinity;
    for (const p of from) d = Math.min(d, Math.hypot(c.x - p.x, c.z - p.z));
    if (d > bestD) { best = c; bestD = d; }
  }
  return best && { at: best, gap: bestD };
}

function reachablePaths(graph: StreetLaneGraph, start: number): Set<number> {
  const visited = new Set([start]);
  for (const id of visited) for (const next of graph.paths[id]!.succ) visited.add(next);
  return visited;
}

function connectedCandidates(graph: StreetLaneGraph, candidates: readonly Candidate[], spawn: { x: number; z: number; angle: number }): Candidate[] {
  const origin: PathHit = { path: -1, s: 0, seg: 0, dist: 0 };
  if (!nearestOnPaths(graph, spawn.x, spawn.z, false, 18, Math.sin(spawn.angle), Math.cos(spawn.angle), origin)) return [];
  const fromSpawn = reachablePaths(graph, origin.path);
  const available = candidates.filter(c => fromSpawn.has(c.path));
  const field = new StreetRouteField(graph);
  const checked = new Set<number>();
  let best: Candidate[] = [], bestCount = 0, bestDistance = Infinity;
  for (const candidate of available) {
    if (checked.has(candidate.path)) continue;
    field.build(candidate.path, candidate.s);
    const forward = reachablePaths(graph, candidate.path);
    const group = available.filter(c => forward.has(c.path) && Number.isFinite(field.cost[c.path]));
    for (const c of group) checked.add(c.path);
    const usable = group.filter(c => c.path !== origin.path || c.s >= origin.s
      || graph.paths[origin.path]!.succ.some(next => Number.isFinite(field.cost[next])));
    if (!usable.length) continue;
    const count = Math.min(3, new Set(usable.map(c => c.edgeId)).size);
    if (count < bestCount) continue;
    const distance = Math.min(...usable.map(c => Math.hypot(c.x - spawn.x, c.z - spawn.z)));
    if (count === bestCount && distance >= bestDistance) continue;
    best = usable;
    bestCount = count;
    bestDistance = distance;
  }
  return best;
}

export function streetServices(network: StreetNetwork, lanes: StreetLaneGraph, spawn: { x: number; z: number; angle: number }): readonly StreetServiceSpot[] {
  let candidates = connectedCandidates(lanes, curbCandidates(network, lanes, false), spawn);
  if (new Set(candidates.map(c => c.edgeId)).size < 3) candidates = connectedCandidates(lanes, curbCandidates(network, lanes, true), spawn);
  if (new Set(candidates.map(c => c.edgeId)).size < 3) {
    candidates = connectedCandidates(lanes, curbCandidates(network, lanes, true, SERVICE_ZONE_R * 2), spawn);
  }
  let home: Candidate = { x: spawn.x, z: spawn.z, yaw: spawn.angle, edgeId: '', path: -1, s: 0 };
  let homeD = Infinity;
  for (const c of candidates) {
    const d = Math.hypot(c.x - spawn.x, c.z - spawn.z);
    if (d < homeD) { home = c; homeD = d; }
  }
  const spots: StreetServiceSpot[] = [{ type: 'home', x: home.x, z: home.z, yaw: home.yaw }];
  const used = new Set([home.edgeId]);
  for (let k = 0; ; k++) {
    const type = k % 2 === 0 ? 'repair' : 'safe';
    const pick = farthest(candidates.filter(c => !used.has(c.edgeId)), spots);
    if (!pick || (k >= 2 && pick.gap < STREET_SERVICE_SPACING_M)) return spots;
    used.add(pick.at.edgeId);
    spots.push({ type, x: pick.at.x, z: pick.at.z, yaw: pick.at.yaw });
  }
}

export function refineStreetService(network: StreetNetwork, lanes: StreetLaneGraph, x: number, z: number, flyover?: StreetFlyover): Candidate | null {
  for (const [curves, minLane] of [[false, STREET_SERVICE_MIN_LANE_M], [true, STREET_SERVICE_MIN_LANE_M], [true, SERVICE_ZONE_R * 2]] as const) {
    let best: Candidate | null = null, bestD = Infinity;
    for (const c of curbCandidates(network, lanes, curves, minLane)) {
      const d = Math.hypot(c.x - x, c.z - z);
      if (flyover && flyoverReaches(flyover, c.x, c.z)) continue;
      if (d < bestD) { best = c; bestD = d; }
    }
    if (best) return best;
  }
  return null;
}
