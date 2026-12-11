import { SIDEWALK_H } from '../../models/city-levels';
import type { GroundSampler } from './street-ground';
import { CONFIG } from '../../models/constants';
import type { StreetEdge, StreetNetwork } from '../../models/organic-street-network';
import { DRIVE_SIDE, ROAD_PROFILES } from '../../models/road-profile';
import { POLE_BASE } from '../graphics/signal-lamp-geometry';
import { nearestOnPaths, type PathHit, type StreetLaneGraph, type StreetPath } from '../traffic/street/lane-graph';
import { advanceSignal, makeSignal, SIGNAL_PHASES, type LightColor, type SignalCtl } from './signal-controller';

export const STREET_STOP_MARGIN = 0.8;
export function signalApproachBrake(vehicleBrake: number): number {
  return vehicleBrake * 0.35;
}

const AXIS_TOLERANCE = Math.cos(Math.PI / 4);
export const RING_CLEARANCE_M = 40;
const POLE_CLEARANCE_M = POLE_BASE.rBot + 0.3;

interface JunctionArms {
  readonly edges: Set<StreetEdge>;
  readonly lanes: StreetPath[];
}

export interface StreetSignalApproach {
  readonly junction: number;
  readonly lanes: readonly number[];
  readonly axis: 0 | 1;
  readonly x: number;
  readonly z: number;
  readonly fx: number;
  readonly fz: number;
  readonly width: number;
  pole?: { x: number; z: number } | null;
}

export interface StreetSignalsApi {
  readonly approaches: readonly StreetSignalApproach[];
  readonly junctionCount: number;
  readonly version?: number;
  reset(): void;
  advance(time: number): void;
  controlsLane(lane: number): boolean;
  color(lane: number): LightColor;
  demand(lane: number, remaining: number): void;
  captureFront(x: number, z: number, angle: number, halfLength: number): void;
  crossedRed(x: number, z: number, angle: number, halfLength: number): boolean;
}

export function crossedLine(a: StreetSignalApproach, x0: number, z0: number, x1: number, z1: number): boolean {
  const before = (x0 - a.x) * a.fx + (z0 - a.z) * a.fz;
  const after = (x1 - a.x) * a.fx + (z1 - a.z) * a.fz;
  if (before >= 0 || after < 0) return false;
  const at = -before / (after - before);
  const lateral = (x0 + (x1 - x0) * at - a.x) * a.fz - (z0 + (z1 - z0) * at - a.z) * a.fx;
  return Math.abs(lateral) <= a.width / 2;
}

const major = (edge: StreetEdge): boolean => edge.class === 'P3' || edge.class === 'P4';
const pair = (edge: StreetEdge): boolean => edge.role === 'one-way-pair';

export function streetSignalPole(ground: GroundSampler, approach: StreetSignalApproach): { x: number; z: number } | null {
  const { x, z, fx, fz, width } = approach;
  for (let back = 0; back <= 9; back += 1.5) {
    for (let out = width / 2 + 0.5; out <= width / 2 + 4; out += 0.5) {
      const px = x - fx * back + DRIVE_SIDE * fz * out, pz = z - fz * back - DRIVE_SIDE * fx * out;
      if (sidewalkAt(ground, px, pz)) return { x: px, z: pz };
    }
  }
  return null;
}

function sidewalkAt(ground: GroundSampler, x: number, z: number): boolean {
  for (let i = -2; i <= 2; i++) {
    for (let j = -2; j <= 2; j++) {
      if (!ground.sample(x + i * POLE_CLEARANCE_M / 2, z + j * POLE_CLEARANCE_M / 2)
        || ground.isRoad || Math.abs(ground.y - SIDEWALK_H) > 0.001) return false;
    }
  }
  return true;
}

export class StreetSignals implements StreetSignalsApi {
  readonly approaches: readonly StreetSignalApproach[];
  readonly junctionCount: number;
  private readonly byLane: (StreetSignalApproach | undefined)[];
  private readonly controls: (SignalCtl | undefined)[];
  private readonly unique: readonly SignalCtl[];
  private readonly hit: PathHit = { path: -1, seg: 0, s: 0, dist: 0 };
  private frontX = 0;
  private frontZ = 0;
  private frontLane = -1;

  constructor(private readonly graph: StreetLaneGraph, network: StreetNetwork) {
    const edges = new Map(network.edges.map(e => [e.id, e]));
    const rings = network.features.roundabouts ?? [network.features.roundabout];
    const ringNodes = new Set(rings.flatMap(ring => ring.nodeIds));
    for (const node of network.nodes) if (node.kind === 'ring') ringNodes.add(node.id);
    const nearRing = (x: number, z: number): boolean => rings.some(ring =>
      Math.hypot(x - ring.center.x / 100, z - ring.center.z / 100) < ring.radiusCm / 100 + RING_CLEARANCE_M);
    const arms: JunctionArms[] = graph.junctions.map(() => ({ edges: new Set(), lanes: [] }));
    for (const path of graph.paths) {
      const edge = edges.get(path.edgeId);
      if (!edge || path.kind !== 'lane') continue;
      const next = graph.paths[path.succ[0]!];
      if (next?.kind === 'connector' && graph.junctions[next.junction]?.kind === 'junction') {
        const entry = arms[next.junction]!;
        entry.edges.add(edge);
        entry.lanes.push(path);
      }
    }
    for (let j = 0; j < arms.length; j++) {
      if (graph.junctions[j]!.kind !== 'junction') continue;
      for (const id of graph.junctions[j]!.paths) {
        for (const next of graph.paths[id]!.succ) {
          const edge = edges.get(graph.paths[next]!.edgeId);
          if (edge && graph.paths[next]!.kind === 'lane') arms[j]!.edges.add(edge);
        }
      }
    }
    const mainCounts = arms.map(a => Array.from(a.edges).filter(major).length);
    const strict = mainCounts.some(n => n >= 3);
    const focused = arms.some((a, j) => mainCounts[j] === 2 && (a.edges.size >= 4 || Array.from(a.edges).some(pair)));
    const approaches: StreetSignalApproach[] = [];
    const byLane = this.byLane = new Array(graph.paths.length);
    const controls = this.controls = new Array(arms.length);
    const pairStrokes = new Set(network.features.oneWayPair);
    let pairControl: SignalCtl | undefined;
    for (let j = 0; j < arms.length; j++) {
      const entry = arms[j]!;
      const members = Array.from(entry.edges);
      const pairEdge = members.find(pair);
      const main = mainCounts[j]!;
      if (strict ? main < 3 : main < 2 || members.length < 3 || (focused && members.length < 4 && !pairEdge)) continue;
      if (members.some(edge => ringNodes.has(edge.from) || ringNodes.has(edge.to))) continue;
      if (graph.junctions[j]!.paths.some(id => {
        const path = graph.paths[id]!;
        return path.xs.some((x, i) => nearRing(x, path.zs[i]!));
      })) continue;
      const ref = entry.lanes.find(p => major(edges.get(p.edgeId)!)) ?? entry.lanes[0];
      if (!ref) continue;
      const fx = ref.fx[ref.fx.length - 1]!, fz = ref.fz[ref.fz.length - 1]!;
      const mainStrokes = new Set(members.filter(major).map(e => e.strokeId));
      const byEdge = new Map<StreetEdge, StreetPath[]>();
      for (const lane of entry.lanes) {
        const edge = edges.get(lane.edgeId)!;
        const list = byEdge.get(edge) ?? [];
        list.push(lane);
        byEdge.set(edge, list);
      }
      const selected: StreetSignalApproach[] = [];
      for (const [edge, lanes] of byEdge) {
        const p = lanes[0]!, k = p.fx.length - 1;
        const dx = p.fx[k]!, dz = p.fz[k]!;
        const axis = pairEdge && (pair(edge) || mainStrokes.size === 1)
          ? (major(edge) ? 0 : 1)
          : Math.abs(dx * fx + dz * fz) >= AXIS_TOLERANCE ? 0 : 1;
        const x = lanes.reduce((n, lane) => n + lane.xs[lane.xs.length - 1]!, 0) / lanes.length;
        const z = lanes.reduce((n, lane) => n + lane.zs[lane.zs.length - 1]!, 0) / lanes.length;
        selected.push({ junction: j, axis, lanes: lanes.map(l => l.id), x: x - dx * STREET_STOP_MARGIN, z: z - dz * STREET_STOP_MARGIN,
          fx: dx, fz: dz, width: ROAD_PROFILES[edge.profile].laneWidth * lanes.length });
      }
      if (selected.some(a => nearRing(a.x, a.z))) continue;
      if (!selected.some(a => a.axis === 0) || !selected.some(a => a.axis === 1)) continue;
      const shared = pairEdge && pairStrokes.has(pairEdge.strokeId) && mainStrokes.size === 1;
      const control = (shared ? pairControl : undefined) ?? makeSignal(0, 0);
      controls[j] = control;
      if (shared) pairControl = control;
      for (const a of selected) {
        approaches.push(a);
        for (const lane of a.lanes) byLane[lane] = a;
      }
    }
    this.approaches = approaches;
    this.junctionCount = controls.filter(Boolean).length;
    this.unique = Array.from(new Set(controls.filter((c): c is SignalCtl => c !== undefined)));
  }

  reset(): void {
    for (const c of this.unique) Object.assign(c, makeSignal(0, 0));
  }

  advance(time: number): void {
    for (let i = 0; i < this.unique.length; i++) advanceSignal(this.unique[i]!, time, true);
  }

  controlsLane(lane: number): boolean { return this.byLane[lane] !== undefined; }

  color(lane: number): LightColor {
    const approach = this.byLane[lane];
    if (!approach) return 'green';
    const phase = SIGNAL_PHASES[this.controls[approach.junction]!.phase]!;
    return approach.axis === 0 ? phase.ns : phase.ew;
  }

  demand(lane: number, remaining: number): void {
    const approach = this.byLane[lane];
    if (!approach || remaining > CONFIG.LIGHT_DEMAND_DIST + STREET_STOP_MARGIN) return;
    const state = this.controls[approach.junction]!;
    if (approach.axis === 0) state.nsAcc++;
    else state.ewAcc++;
  }

  captureFront(x: number, z: number, angle: number, halfLength: number): void {
    const fx = Math.sin(angle), fz = Math.cos(angle);
    this.frontX = x + fx * halfLength;
    this.frontZ = z + fz * halfLength;
    this.frontLane = -1;
    if (nearestOnPaths(this.graph, this.frontX, this.frontZ, true, 6, fx, fz, this.hit)) {
      this.frontLane = this.hit.path;
      this.demand(this.hit.path, this.graph.paths[this.hit.path]!.length - this.hit.s);
    }
  }

  crossedRed(x: number, z: number, angle: number, halfLength: number): boolean {
    const fx = Math.sin(angle), fz = Math.cos(angle);
    const x0 = this.frontX, z0 = this.frontZ;
    const x1 = x + fx * halfLength, z1 = z + fz * halfLength;
    const a = this.byLane[this.frontLane];
    if (!a || this.color(this.frontLane) !== 'red') return false;
    return crossedLine(a, x0, z0, x1, z1);
  }

  approachOf(lane: number): StreetSignalApproach | undefined { return this.byLane[lane]; }
}
