import type { StreetGeometry, StreetJunction } from '../../../models/organic-street-geometry';
import { streetEdgeSamples, type StreetEdge, type StreetNetwork, type StreetNode, type StreetRoundabout } from '../../../models/organic-street-network';
import type { StreetTileSeam } from '../../../models/organic-street-tile-city';
import { deckAt, type DeckSample, type RiverSpan } from '../../../models/world-bridges';
import { flyoverAt, type FlyoverSample, type StreetFlyover } from '../../../models/world-overpasses';
import { VERT_GATE } from '../scan-passes';
import { DRIVE_SIDE, lateralRoadOffset, roadCrossSection, ROAD_PROFILES, type ProfileLane } from '../../../models/road-profile';

export type StreetPathKind = 'lane' | 'connector' | 'uturn';

export const RING_RANK = 9;
export const CELL_M = 20;

export const PLACE_EDGE_PREFIX = 'sp070|';

export interface StreetRing { readonly theta0: number; readonly sweep: number; readonly r: number }

export interface StreetPath {
  readonly id: number;
  readonly kind: StreetPathKind;
  readonly edgeId: string;
  readonly junction: number;
  readonly rank: number;
  readonly xs: Float64Array;
  readonly zs: Float64Array;
  readonly cum: Float64Array;
  readonly fx: Float64Array;
  readonly fz: Float64Array;
  readonly angle: Float64Array;
  readonly level: 0 | 1;
  readonly ys: Float64Array;
  readonly length: number;
  readonly speedLimit: number;
  readonly ring: StreetRing | null;
  terminal: boolean;
  deadBound: boolean;
  portalBound: boolean;
  succ: Int32Array;
  prefer: Int32Array;
  conflicts: Int32Array;
  rightOf: Int32Array;
  zoneFrom: Float64Array;
  zoneTo: Float64Array;
  merge: number;
  ringPrev: number;
  turnRadius?: number;
  /** Peak sideways shift of a long vehicle through this turn, in aim lateral units (positive = driver's right). */
  swing?: number;
  curv?: Float64Array;
  laneSlot?: { readonly fromLeft: number; readonly count: number };
}

export const placePath = (p: StreetPath): boolean => p.edgeId.startsWith(PLACE_EDGE_PREFIX);

export interface StreetJunctionInfo {
  readonly id: string;
  readonly kind: 'junction' | 'roundabout' | 'seam' | 'dead-end' | 'portal' | 'flyover';
  readonly paths: Int32Array;
}

export interface StreetLaneGraph {
  readonly paths: readonly StreetPath[];
  readonly buckets: ReadonlyMap<number, Int32Array>;
  readonly junctions: readonly StreetJunctionInfo[];
  readonly version?: number;
  readonly counters?: { droppedInView: number };
}

export const END_PORTAL = 1;
export const END_DEAD = 2;
export const END_FOREIGN = 4;
export const START_FOREIGN = 8;
export const GHOST = 16;
/** A foreign end toward a place that loads on demand: until it does, the end is no stitching gap. */
export const END_REMOTE = 32;

export interface StreetTileLaneInput {
  readonly seam: StreetTileSeam;
  readonly border: readonly StreetJunction[];
  readonly owns: (node: StreetNode) => boolean;
  readonly spans?: readonly RiverSpan[];
  readonly flyover?: StreetFlyover;
}

export interface StreetTileLanes {
  readonly coverPaths?: (i: number, j: number, radius: number, covered: Uint8Array, base: number) => void;
  readonly graph: StreetLaneGraph;
  readonly flags: Uint8Array;
  readonly keys: readonly string[];
}

export interface PathHit { path: number; s: number; dist: number; seg: number }

const STEP_M = 1.5;
const MERGE_EPS_M = 1e-3;
const A_LATERAL = 4.5;
const PEAK_SHARE = 0.5;
const MIN_TURN_SPEED = 3;
const MIN_LANE_M = 0.05;
const CURVE_WINDOW_M = 3;
const RING_POINT_EPS = 1e-3;
const RING_SHIFT_M = 6;
const ZONE_RADIUS_M = 3.2;
const ZONE_MARGIN_M = 1.5;
const CONFLICT_CLEAR_M = 2.8;
const TWO_PI = Math.PI * 2;

export interface Draft {
  kind: StreetPathKind;
  edgeId: string;
  junction: number;
  rank: number;
  speedCap: number;
  ring: StreetRing | null;
  level?: 0 | 1;
  xs: number[];
  zs: number[];
  tx: number[];
  tz: number[];
}

interface LaneRef { readonly path: number; readonly index: number }

interface Arm {
  readonly key: string;
  readonly edge: StreetEdge;
  readonly end: 'from' | 'to';
  readonly group: Group;
  readonly ins: LaneRef[];
  readonly outs: LaneRef[];
}

interface Group {
  readonly index: number;
  readonly id: string;
  readonly kind: StreetJunctionInfo['kind'];
  readonly nodeId: string;
  readonly arms: Arm[];
  readonly members: number[];
  foreign?: boolean;
}

interface Link { readonly path: number; readonly to: number; readonly inArm: string }

interface Centerline { readonly xs: number[]; readonly zs: number[]; readonly tx: number[]; readonly tz: number[]; readonly u: number[] }

function unit(x: number, z: number, fx: number, fz: number): [number, number] {
  const l = Math.hypot(x, z);
  return l > 1e-12 ? [x / l, z / l] : [fx, fz];
}

function centerlineOf(network: StreetNetwork, edge: StreetEdge): Centerline | null {
  const pts = streetEdgeSamples(network, edge);
  const n = pts.length;
  if (n < 2) return null;
  const xs = pts.map(p => p.x), zs = pts.map(p => p.z);
  const chord = (k: number): [number, number] => unit(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!, 1, 0);
  const tx: number[] = [], tz: number[] = [];
  for (let k = 0; k < n; k++) {
    let t: [number, number];
    if (k === 0 || k === n - 1) {
      const a = chord(k === 0 ? 0 : n - 2), b = n > 2 ? chord(k === 0 ? 1 : n - 3) : a;
      t = unit(1.5 * a[0] - 0.5 * b[0], 1.5 * a[1] - 0.5 * b[1], a[0], a[1]);
    } else t = unit(xs[k + 1]! - xs[k - 1]!, zs[k + 1]! - zs[k - 1]!, 1, 0);
    tx.push(t[0]);
    tz.push(t[1]);
  }
  const u = [0];
  for (let k = 1; k < n; k++) u.push(u[k - 1]! + Math.hypot(xs[k]! - xs[k - 1]!, zs[k]! - zs[k - 1]!));
  const scale = u[n - 1]! > 0 ? edge.lengthCm / u[n - 1]! : 1;
  return { xs, zs, tx, tz, u: u.map(v => v * scale) };
}

function laneDraft(line: Centerline, edge: StreetEdge, lane: ProfileLane, u0: number, u1: number): Draft {
  const xs: number[] = [], zs: number[] = [], tx: number[] = [], tz: number[] = [];
  const n = line.u.length;
  const push = (x: number, z: number, ax: number, az: number): void => {
    const [ux, uz] = unit(ax, az, 1, 0);
    const off = lateralRoadOffset({ x: ux, z: uz }, lane.offset * 100);
    xs.push((x + off.x) / 100);
    zs.push((z + off.z) / 100);
    tx.push(ux);
    tz.push(uz);
  };
  const at = (u: number): void => {
    let k = 0;
    while (k < n - 2 && line.u[k + 1]! < u) k++;
    const span = line.u[k + 1]! - line.u[k]!;
    const f = span > 0 ? Math.min(1, Math.max(0, (u - line.u[k]!) / span)) : 0;
    const mix = (a: readonly number[]): number => a[k]! + (a[k + 1]! - a[k]!) * f;
    push(mix(line.xs), mix(line.zs), mix(line.tx), mix(line.tz));
  };
  at(u0);
  for (let k = 0; k < n; k++) if (line.u[k]! > u0 + 1 && line.u[k]! < u1 - 1) push(line.xs[k]!, line.zs[k]!, line.tx[k]!, line.tz[k]!);
  at(u1);
  if (lane.direction === -1) {
    xs.reverse(); zs.reverse(); tx.reverse(); tz.reverse();
    for (let k = 0; k < tx.length; k++) { tx[k] = -tx[k]!; tz[k] = -tz[k]!; }
  }
  return { kind: 'lane', edgeId: edge.id, junction: -1, rank: classRank(edge), speedCap: ROAD_PROFILES[edge.profile].speedLimitMps, ring: null, xs, zs, tx, tz };
}

function clipFrame(draft: Draft, hx: number, hz: number): Draft {
  const inside = (x: number, z: number): boolean => Math.abs(x) <= hx + 1e-6 && Math.abs(z) <= hz + 1e-6;
  const clipped: Draft = { ...draft, xs: [], zs: [], tx: [], tz: [] };
  const n = draft.xs.length;
  for (let k = 0; k < n; k++) {
    const ok = inside(draft.xs[k]!, draft.zs[k]!);
    if (k > 0 && ok !== inside(draft.xs[k - 1]!, draft.zs[k - 1]!)) {
      const x0 = draft.xs[k - 1]!, z0 = draft.zs[k - 1]!, dx = draft.xs[k]! - x0, dz = draft.zs[k]! - z0;
      let t = ok ? 0 : 1;
      for (const [origin, delta, half] of [[x0, dx, hx], [z0, dz, hz]] as const) {
        if (delta === 0) continue;
        for (const edge of [-half, half]) {
          const c = (edge - origin) / delta;
          if (c < 0 || c > 1 || !inside(x0 + dx * c, z0 + dz * c)) continue;
          t = ok ? Math.max(t, c) : Math.min(t, c);
        }
      }
      const mix = (a: readonly number[]): number => a[k - 1]! + (a[k]! - a[k - 1]!) * t;
      clipped.xs.push(x0 + dx * t); clipped.zs.push(z0 + dz * t); clipped.tx.push(mix(draft.tx)); clipped.tz.push(mix(draft.tz));
    }
    if (!ok) continue;
    clipped.xs.push(draft.xs[k]!); clipped.zs.push(draft.zs[k]!); clipped.tx.push(draft.tx[k]!); clipped.tz.push(draft.tz[k]!);
  }
  return clipped;
}

function classRank(edge: StreetEdge): number { return Number(edge.class.slice(1)) - 1; }

const DECK_PROBE: DeckSample = { y: 0, dy: 0, tx: 0, tz: 0 };
const FLYOVER_PROBE: FlyoverSample = { s: 0, lateral: 0, y: 0, dy: 0 };

export function finish(draft: Draft, id: number, spans: readonly RiverSpan[], flyover?: StreetFlyover): StreetPath | null {
  const xs: number[] = [], zs: number[] = [], tx: number[] = [], tz: number[] = [];
  for (let k = 0; k < draft.xs.length; k++) {
    const n = xs.length;
    if (n > 0 && Math.hypot(draft.xs[k]! - xs[n - 1]!, draft.zs[k]! - zs[n - 1]!) < 1e-4) {
      if (k === draft.xs.length - 1) { tx[n - 1] = draft.tx[k]!; tz[n - 1] = draft.tz[k]!; }
      continue;
    }
    xs.push(draft.xs[k]!); zs.push(draft.zs[k]!); tx.push(draft.tx[k]!); tz.push(draft.tz[k]!);
  }
  const n = xs.length;
  if (n < 2) return null;
  const cum = new Float64Array(n), fx = new Float64Array(n - 1), fz = new Float64Array(n - 1), angle = new Float64Array(n);
  for (let k = 1; k < n; k++) {
    const dx = xs[k]! - xs[k - 1]!, dz = zs[k]! - zs[k - 1]!, l = Math.hypot(dx, dz);
    cum[k] = cum[k - 1]! + l;
    fx[k - 1] = dx / l;
    fz[k - 1] = dz / l;
  }
  for (let k = 0; k < n; k++) {
    let a = Math.atan2(tx[k]!, tz[k]!);
    if (k > 0) a += Math.round((angle[k - 1]! - a) / TWO_PI) * TWO_PI;
    angle[k] = a;
  }
  const speedLimit = Math.min(draft.speedCap, curveLimit(cum, angle));
  const ys = new Float64Array(n);
  const level = draft.level === 1 && flyover ? 1 : 0;
  if (level === 1) for (let k = 0; k < n; k++) { flyoverAt(flyover!, xs[k]!, zs[k]!, FLYOVER_PROBE); ys[k] = FLYOVER_PROBE.y; }
  else if (spans.length > 0) for (let k = 0; k < n; k++) ys[k] = deckAt(spans, xs[k]!, zs[k]!, DECK_PROBE) ? DECK_PROBE.y : 0;
  return {
    id, kind: draft.kind, edgeId: draft.edgeId, junction: draft.junction, rank: draft.rank,
    xs: Float64Array.from(xs), zs: Float64Array.from(zs), cum, fx, fz, angle, level, ys, length: cum[n - 1]!, speedLimit,
    ring: draft.ring, terminal: false, deadBound: false, portalBound: false,
    succ: new Int32Array(0), prefer: new Int32Array(0), conflicts: new Int32Array(0), rightOf: new Int32Array(0),
    zoneFrom: new Float64Array(0), zoneTo: new Float64Array(0), merge: -1, ringPrev: -1,
  };
}

function curveLimit(cum: Float64Array, angle: Float64Array): number {
  const n = cum.length;
  const length = cum[n - 1]!;
  let worst = 0;
  for (let i = 0, j = 1; i < n - 1; i++) {
    if (j <= i) j = i + 1;
    while (j < n - 1 && cum[j]! - cum[i]! < CURVE_WINDOW_M) j++;
    const span = cum[j]! - cum[i]!;
    if (span < CURVE_WINDOW_M * 0.5) continue;
    worst = Math.max(worst, Math.abs(angle[j]! - angle[i]!) / span);
  }
  const mean = length > 0 ? Math.abs(angle[n - 1]! - angle[0]!) / length : 0;
  const curvature = Math.max(mean, worst * PEAK_SHARE);
  return curvature > 0 ? Math.max(MIN_TURN_SPEED, Math.sqrt(A_LATERAL / curvature)) : Infinity;
}

export function hermite(
  kind: StreetPathKind, edgeId: string, junction: number, rank: number, speedCap: number,
  p0x: number, p0z: number, t0x: number, t0z: number, p1x: number, p1z: number, t1x: number, t1z: number,
): Draft {
  const chord = Math.hypot(p1x - p0x, p1z - p0z);
  const n = Math.min(24, Math.max(4, Math.ceil(chord / STEP_M)));
  const draft: Draft = { kind, edgeId, junction, rank, speedCap, ring: null, xs: [], zs: [], tx: [], tz: [] };
  for (let i = 0; i <= n; i++) {
    const u = i / n, u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    const d00 = 6 * u2 - 6 * u, d10 = 3 * u2 - 4 * u + 1, d01 = -6 * u2 + 6 * u, d11 = 3 * u2 - 2 * u;
    draft.xs.push(h00 * p0x + h10 * chord * t0x + h01 * p1x + h11 * chord * t1x);
    draft.zs.push(h00 * p0z + h10 * chord * t0z + h01 * p1z + h11 * chord * t1z);
    const [dx, dz] = unit(d00 * p0x + d10 * chord * t0x + d01 * p1x + d11 * chord * t1x, d00 * p0z + d10 * chord * t0z + d01 * p1z + d11 * chord * t1z, t0x, t0z);
    draft.tx.push(dx);
    draft.tz.push(dz);
  }
  return draft;
}

function crosses(a: StreetPath, b: StreetPath): boolean {
  for (let i = 0; i < a.xs.length - 1; i++) {
    for (let j = 0; j < b.xs.length - 1; j++) {
      const ax = a.xs[i]!, az = a.zs[i]!, bx = a.xs[i + 1]!, bz = a.zs[i + 1]!;
      const cx = b.xs[j]!, cz = b.zs[j]!, dx = b.xs[j + 1]!, dz = b.zs[j + 1]!;
      const o1 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax), o2 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax);
      const o3 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx), o4 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
      if (o1 * o2 < 0 && o3 * o4 < 0) return true;
    }
  }
  return false;
}

function distanceTo(x: number, z: number, b: StreetPath): number {
  let best = Infinity;
  for (let j = 0; j < b.xs.length - 1; j++) {
    const sx = b.xs[j + 1]! - b.xs[j]!, sz = b.zs[j + 1]! - b.zs[j]!, len2 = sx * sx + sz * sz;
    const f = len2 > 0 ? Math.min(1, Math.max(0, ((x - b.xs[j]!) * sx + (z - b.zs[j]!) * sz) / len2)) : 0;
    const px = b.xs[j]! + sx * f - x, pz = b.zs[j]! + sz * f - z;
    best = Math.min(best, px * px + pz * pz);
  }
  return Math.sqrt(best);
}

function near(a: StreetPath, b: StreetPath): boolean {
  for (let k = 0; k < a.xs.length; k++) if (distanceTo(a.xs[k]!, a.zs[k]!, b) < CONFLICT_CLEAR_M) return true;
  return false;
}

export function conflictZone(a: StreetPath, b: StreetPath, joins: boolean): [number, number] | null {
  if (!joins && !crosses(a, b) && !near(a, b)) return null;
  let from = Infinity, to = -Infinity;
  for (let k = 0; k < a.xs.length; k++) {
    if (distanceTo(a.xs[k]!, a.zs[k]!, b) > ZONE_RADIUS_M) continue;
    from = Math.min(from, a.cum[k]!);
    to = Math.max(to, a.cum[k]!);
  }
  if (from > to) return null;
  return [Math.max(0, from - ZONE_MARGIN_M), joins ? a.length : Math.min(a.length, to + ZONE_MARGIN_M)];
}

class Builder {
  readonly paths: StreetPath[] = [];
  readonly succ: number[][] = [];
  readonly groups: Group[] = [];
  readonly links: Link[][] = [];
  private readonly armsByKey = new Map<string, Arm>();
  private readonly groupByKey = new Map<string, Group>();
  private readonly mouthGroup = new Map<string, { group: Group; trimCm: number }>();
  private readonly internal = new Set<string>();
  private readonly endKind = new Map<number, string>();
  private readonly nodes: ReadonlyMap<string, StreetNetwork['nodes'][number]>;
  private readonly network: StreetNetwork;
  private readonly ghostEdges = new Set<string>();
  private readonly flags: number[] = [];
  private readonly keys: string[] = [];

  constructor(network: StreetNetwork, geometry: StreetGeometry, private readonly tile?: StreetTileLaneInput, private readonly spans: readonly RiverSpan[] = tile?.spans ?? [], private readonly flyover: StreetFlyover | undefined = tile?.flyover) {
    this.network = tile ? this.withSeam(network, tile) : network;
    this.nodes = new Map(this.network.nodes.map(node => [node.id, node] as const));
    geometry.junctions.forEach(junction => this.registerJunction(junction));
    tile?.border.forEach(junction => this.registerJunction(junction, true));
  }

  private withSeam(network: StreetNetwork, tile: StreetTileLaneInput): StreetNetwork {
    const have = new Set(network.nodes.map(node => node.id));
    const owned = new Set(network.edges.map(edge => edge.id));
    const edges = tile.seam.edges.filter(edge => !owned.has(edge.id));
    edges.forEach(edge => this.ghostEdges.add(edge.id));
    return { ...network, nodes: [...network.nodes, ...tile.seam.nodes.filter(node => !have.has(node.id))], edges: [...network.edges, ...edges] };
  }

  private registerJunction(junction: StreetJunction, foreign = false): void {
    const group = this.group(junction.id, foreign ? 'portal' : junction.kind === 'roundabout' ? 'roundabout' : 'junction', junction.nodeIds[0]!);
    if (foreign) group.foreign = true;
    junction.internalEdgeIds.forEach(id => this.internal.add(id));
    for (const mouth of junction.mouths) {
      this.mouthGroup.set(`${mouth.edgeId}:${mouth.end}`, { group, trimCm: mouth.trimCm });
    }
  }

  private group(id: string, kind: Group['kind'], nodeId: string): Group {
    const cached = this.groupByKey.get(id);
    if (cached) return cached;
    const group: Group = { index: this.groups.length, id, kind, nodeId, arms: [], members: [] };
    this.groups.push(group);
    this.links.push([]);
    this.groupByKey.set(id, group);
    return group;
  }

  private armOf(edge: StreetEdge, end: 'from' | 'to'): Arm {
    const key = `${edge.id}:${end}`;
    const cached = this.armsByKey.get(key);
    if (cached) return cached;
    const mouth = this.mouthGroup.get(key);
    const nodeId = end === 'from' ? edge.from : edge.to;
    const node = this.nodes.get(nodeId)!;
    const foreign = !mouth && node.kind !== 'portal' && this.tile !== undefined && !this.tile.owns(node);
    const lifted = !mouth && !foreign && node.kind !== 'portal' && node.degree === 1 && edge.role === 'flyover';
    const kind: Group['kind'] = lifted ? 'flyover' : foreign || node.kind === 'portal' ? 'portal' : node.kind === 'dead-end' ? 'dead-end' : 'seam';
    const group = mouth ? mouth.group : this.group(lifted ? 'flyover' : `${foreign ? 'foreign' : kind}:${nodeId}`, kind, nodeId);
    if (foreign) group.foreign = true;
    const arm: Arm = { key, edge, end, group, ins: [], outs: [] };
    group.arms.push(arm);
    this.armsByKey.set(key, arm);
    return arm;
  }

  private add(draft: Draft | null): number {
    const path = draft && finish(draft, this.paths.length, this.spans, this.flyover);
    if (!path) return -1;
    this.paths.push(path);
    this.succ.push([]);
    this.flags.push(0);
    this.keys.push('');
    return path.id;
  }

  private connect(from: number, to: number, group: Group, rank: number, inArm: string, track = true): number {
    const a = this.paths[from]!, b = this.paths[to]!;
    const an = a.xs.length - 1;
    const p0x = a.xs[an]!, p0z = a.zs[an]!, p1x = b.xs[0]!, p1z = b.zs[0]!;
    if (Math.hypot(p1x - p0x, p1z - p0z) < MERGE_EPS_M) {
      this.succ[from]!.push(to);
      return -1;
    }
    const draft = hermite('connector', a.edgeId, group.index, rank, Math.min(a.speedLimit, b.speedLimit),
      p0x, p0z, Math.sin(a.angle[an]!), Math.cos(a.angle[an]!), p1x, p1z, Math.sin(b.angle[0]!), Math.cos(b.angle[0]!));
    draft.level = a.level === 1 && b.level === 1 ? 1 : 0;
    const id = this.add(draft);
    if (id < 0) return -1;
    this.succ[from]!.push(id);
    this.succ[id]!.push(to);
    group.members.push(id);
    if (track) this.links[group.index]!.push({ path: id, to, inArm });
    return id;
  }

  build(): StreetLaneGraph {
    for (const edge of this.network.edges) this.buildLanes(edge);
    for (const group of this.groups) this.linkGroup(group);
    this.finalize();
    return {
      paths: this.paths,
      buckets: this.bucketize(),
      junctions: this.groups.map(group => ({ id: group.id, kind: group.kind, paths: Int32Array.from(group.members) })),
    };
  }

  buildTile(): StreetTileLanes {
    const graph = this.build();
    for (const path of this.paths) path.curv = pathCurvature(path);
    return { graph, flags: Uint8Array.from(this.flags), keys: this.keys };
  }

  private buildLanes(edge: StreetEdge): void {
    if (this.internal.has(edge.id)) return;
    const line = centerlineOf(this.network, edge);
    if (!line) return;
    const fromArm = this.armOf(edge, 'from'), toArm = this.armOf(edge, 'to');
    const u0 = this.mouthGroup.get(fromArm.key)?.trimCm ?? 0;
    const u1 = edge.lengthCm - (this.mouthGroup.get(toArm.key)?.trimCm ?? 0);
    if (u1 - u0 < MIN_LANE_M * 100) return;
    const half = this.network.halfExtentCm;
    const lanes: readonly ProfileLane[] = edge.oneWay
      ? [{ direction: 1, index: 0, width: ROAD_PROFILES[edge.profile].laneWidth, offset: 0 }]
      : roadCrossSection(edge.profile).lanes;
    for (const lane of lanes) {
      const draft: Draft = { ...laneDraft(line, edge, lane, u0, u1), level: edge.role === 'flyover' ? 1 : 0 };
      const id = this.add(this.tile ? draft : clipFrame(draft, half.x / 100, half.z / 100));
      if (id < 0) continue;
      const start = lane.direction === 1 ? fromArm : toArm, end = lane.direction === 1 ? toArm : fromArm;
      start.outs.push({ path: id, index: lane.index });
      end.ins.push({ path: id, index: lane.index });
      this.endKind.set(id, end.group.kind);
      if (this.tile) this.markLane(id, edge, lane, start.group, end.group);
    }
  }

  private markLane(id: number, edge: StreetEdge, lane: ProfileLane, start: Group, end: Group): void {
    this.keys[id] = `${edge.id}:${lane.direction}:${lane.index}`;
    this.flags[id] = (this.ghostEdges.has(edge.id) ? GHOST : 0) | (end.foreign ? END_FOREIGN : end.kind === 'portal' ? END_PORTAL : end.kind === 'dead-end' ? END_DEAD : 0)
      | (start.foreign ? START_FOREIGN : 0);
  }

  private linkGroup(group: Group): void {
    if (group.kind === 'flyover') this.linkFlyover(group);
    else if (group.kind === 'dead-end') this.linkDeadEnd(group);
    else if (group.kind !== 'portal' && !(group.kind === 'roundabout' && this.linkRoundabout(group))) this.linkMouths(group);
    this.markConflicts(group);
  }

  private linkFlyover(group: Group): void {
    for (const arm of group.arms) {
      for (const lane of arm.ins) {
        for (const other of group.arms) {
          if (other === arm || other.outs.length === 0) continue;
          const target = other.outs[Math.min(lane.index, other.outs.length - 1)]!;
          this.connect(lane.path, target.path, group, this.paths[lane.path]!.rank, arm.key, false);
        }
      }
    }
  }

  private linkMouths(group: Group): void {
    for (const arm of group.arms) {
      for (const lane of arm.ins) {
        for (const other of group.arms) {
          if (other === arm || other.outs.length === 0) continue;
          const target = other.outs[Math.min(lane.index, other.outs.length - 1)]!;
          this.connect(lane.path, target.path, group, this.paths[lane.path]!.rank, arm.key);
        }
      }
    }
  }

  private linkDeadEnd(group: Group): void {
    const arm = group.arms[0];
    if (!arm) return;
    for (const lane of arm.ins) {
      const target = arm.outs.find(out => out.index === lane.index);
      if (!target) continue;
      const a = this.paths[lane.path]!, b = this.paths[target.path]!;
      const an = a.xs.length - 1;
      const tx = Math.sin(a.angle[an]!), tz = Math.cos(a.angle[an]!);
      const cx = (a.xs[an]! + b.xs[0]!) / 2, cz = (a.zs[an]! + b.zs[0]!) / 2;
      const r = Math.hypot(a.xs[an]! - cx, a.zs[an]! - cz);
      if (r < MIN_LANE_M) continue;
      const nx = (a.xs[an]! - cx) / r, nz = (a.zs[an]! - cz) / r;
      const draft: Draft = { kind: 'uturn', edgeId: a.edgeId, junction: group.index, rank: this.paths[lane.path]!.rank, speedCap: a.speedLimit, ring: null, xs: [], zs: [], tx: [], tz: [] };
      const n = Math.max(6, Math.ceil(Math.PI * r / STEP_M));
      for (let i = 0; i <= n; i++) {
        const phi = Math.PI * i / n, c = Math.cos(phi), s = Math.sin(phi);
        draft.xs.push(cx + r * (c * nx + s * tx));
        draft.zs.push(cz + r * (c * nz + s * tz));
        draft.tx.push(-s * nx + c * tx);
        draft.tz.push(-s * nz + c * tz);
      }
      draft.xs[0] = a.xs[an]!; draft.zs[0] = a.zs[an]!;
      draft.xs[n] = b.xs[0]!; draft.zs[n] = b.zs[0]!;
      const id = this.add(draft);
      if (id < 0) continue;
      this.succ[lane.path]!.push(id);
      this.succ[id]!.push(target.path);
      group.members.push(id);
    }
  }

  private roundaboutOf(group: Group): StreetRoundabout {
    const { roundabout, roundabouts } = this.network.features;
    const node = this.network.nodes.find(candidate => candidate.id === group.nodeId);
    if (!roundabouts || !node) return roundabout;
    let best = roundabout, bestD = Infinity;
    for (const ring of roundabouts) {
      const d = Math.hypot(ring.center.x - node.x, ring.center.z - node.z);
      if (d < bestD) { best = ring; bestD = d; }
    }
    return best;
  }

  private linkRoundabout(group: Group): boolean {
    const { center, radiusCm } = this.roundaboutOf(group);
    const cx = center.x / 100, cz = center.z / 100, r = radiusCm / 100;
    const shift = RING_SHIFT_M / r, spin = DRIVE_SIDE;
    const angleOf = (path: number, at: 'start' | 'end'): number => {
      const p = this.paths[path]!, k = at === 'end' ? p.xs.length - 1 : 0;
      const a = Math.atan2(p.zs[k]! - cz, p.xs[k]! - cx) + spin * (at === 'end' ? shift : -shift);
      return Math.atan2(Math.sin(a), Math.cos(a));
    };
    const arms = group.arms;
    const points: number[] = [];
    for (const arm of arms) {
      for (const lane of arm.ins) points.push(angleOf(lane.path, 'end'));
      for (const lane of arm.outs) points.push(angleOf(lane.path, 'start'));
    }
    points.sort((p, q) => p - q);
    const theta = points.filter((v, i) => i === 0 || v - points[i - 1]! > RING_POINT_EPS);
    if (theta.length < 2) return false;
    const slot = (angle: number): number => {
      let best = 0, bestD = Infinity;
      theta.forEach((v, i) => {
        const d = Math.abs(Math.atan2(Math.sin(angle - v), Math.cos(angle - v)));
        if (d < bestD) { bestD = d; best = i; }
      });
      return best;
    };
    const segs: number[] = [];
    theta.forEach((from, i) => {
      const to = spin > 0
        ? (i === theta.length - 1 ? theta[0]! + TWO_PI : theta[i + 1]!)
        : (i === 0 ? theta[theta.length - 1]! - TWO_PI : theta[i - 1]!);
      const sweep = to - from;
      const n = Math.max(2, Math.ceil(r * Math.abs(sweep) / STEP_M));
      const draft: Draft = { kind: 'connector', edgeId: group.id, junction: group.index, rank: RING_RANK, speedCap: Infinity, ring: { theta0: from, sweep, r }, xs: [], zs: [], tx: [], tz: [] };
      for (let k = 0; k <= n; k++) {
        const a = from + sweep * k / n;
        draft.xs.push(cx + r * Math.cos(a)); draft.zs.push(cz + r * Math.sin(a));
        draft.tx.push(-spin * Math.sin(a)); draft.tz.push(spin * Math.cos(a));
      }
      const id = this.add(draft);
      segs.push(id);
      group.members.push(id);
    });
    const step = (i: number, by: number): number => segs[(i + by + segs.length) % segs.length]!;
    segs.forEach((id, i) => {
      this.paths[id]!.ringPrev = step(i, -spin);
      this.succ[id]!.push(step(i, spin));
    });
    const ringPoint = (i: number): { x: number; z: number; tx: number; tz: number } => ({
      x: cx + r * Math.cos(theta[i]!), z: cz + r * Math.sin(theta[i]!), tx: -spin * Math.sin(theta[i]!), tz: spin * Math.cos(theta[i]!),
    });
    for (const arm of arms) {
      for (const lane of arm.ins) {
        const i = slot(angleOf(lane.path, 'end'));
        const a = this.paths[lane.path]!, an = a.xs.length - 1, p = ringPoint(i);
        const draft = hermite('connector', a.edgeId, group.index, a.rank, Math.min(a.speedLimit, 11),
          a.xs[an]!, a.zs[an]!, Math.sin(a.angle[an]!), Math.cos(a.angle[an]!), p.x, p.z, p.tx, p.tz);
        const id = this.add(draft);
        if (id < 0) continue;
        this.paths[id]!.merge = segs[i]!;
        this.succ[lane.path]!.push(id);
        this.succ[id]!.push(segs[i]!);
        group.members.push(id);
        this.links[group.index]!.push({ path: id, to: segs[i]!, inArm: arm.key });
      }
      for (const lane of arm.outs) {
        const i = slot(angleOf(lane.path, 'start'));
        const b = this.paths[lane.path]!, p = ringPoint(i);
        const draft = hermite('connector', b.edgeId, group.index, RING_RANK, Math.min(b.speedLimit, 11),
          p.x, p.z, p.tx, p.tz, b.xs[0]!, b.zs[0]!, Math.sin(b.angle[0]!), Math.cos(b.angle[0]!));
        const id = this.add(draft);
        if (id < 0) continue;
        this.succ[step(i, -spin)]!.push(id);
        this.succ[id]!.push(lane.path);
        group.members.push(id);
        this.links[group.index]!.push({ path: id, to: lane.path, inArm: `${arm.key}:out` });
      }
    }
    return true;
  }

  private markConflicts(group: Group): void {
    const entries = this.links[group.index]!;
    const found = new Map<number, { ids: number[]; from: number[]; to: number[]; right: number[] }>();
    for (const a of entries) {
      const pa = this.paths[a.path]!;
      for (const b of entries) {
        if (a === b) continue;
        const joins = a.to === b.to;
        const pb = this.paths[b.path]!;
        if (pa.level !== pb.level) continue;
        const zone = conflictZone(pa, pb, joins);
        if (!zone) continue;
        const list = found.get(a.path) ?? found.set(a.path, { ids: [], from: [], to: [], right: [] }).get(a.path)!;
        list.ids.push(b.path);
        list.from.push(zone[0]);
        list.to.push(zone[1]);
        const ax = Math.sin(pa.angle[0]!), az = Math.cos(pa.angle[0]!);
        if (DRIVE_SIDE * (ax * (pb.zs[0]! - pa.zs[0]!) - az * (pb.xs[0]! - pa.xs[0]!)) < 0) list.right.push(b.path);
      }
    }
    for (const [id, list] of found) {
      const path = this.paths[id]!;
      path.conflicts = Int32Array.from(list.ids);
      path.zoneFrom = Float64Array.from(list.from);
      path.zoneTo = Float64Array.from(list.to);
      path.rightOf = Int32Array.from(list.right);
    }
  }

  private finalize(): void {
    this.paths.forEach((path, i) => { path.succ = Int32Array.from(this.succ[i]!); path.terminal = path.succ.length === 0; });
    const bound = boundPaths(this.paths, path => path.terminal || this.endKind.get(path.id) === 'portal' || this.endKind.get(path.id) === 'dead-end');
    const leaving = boundPaths(this.paths, path => path.terminal || this.endKind.get(path.id) === 'portal');
    for (const path of this.paths) {
      path.deadBound = bound[path.id] === 1;
      path.portalBound = leaving[path.id] === 1;
      const open = path.succ.filter(id => !bound[id]);
      path.prefer = open.length ? Int32Array.from(open) : path.succ;
    }
  }

  private bucketize(): Map<number, Int32Array> {
    const cells = new Map<number, Set<number>>();
    for (const path of this.paths) {
      if (this.flags[path.id]! & GHOST) continue;
      for (let k = 0; k < path.xs.length; k++) {
        const key = cellKey(Math.floor(path.xs[k]! / CELL_M), Math.floor(path.zs[k]! / CELL_M));
        (cells.get(key) ?? cells.set(key, new Set()).get(key)!).add(path.id);
      }
    }
    return new Map([...cells].map(([key, ids]) => [key, Int32Array.from(ids)] as const));
  }
}

export function cellKey(ix: number, iz: number): number { return (ix + 2048) * 4096 + (iz + 2048); }

export function buildStreetLaneGraph(network: StreetNetwork, geometry: StreetGeometry, spans: readonly RiverSpan[] = [], flyover?: StreetFlyover): StreetLaneGraph {
  return new Builder(network, geometry, undefined, spans, flyover).build();
}

export function buildStreetTileLanes(network: StreetNetwork, geometry: StreetGeometry, tile: StreetTileLaneInput): StreetTileLanes {
  return new Builder(network, geometry, tile).buildTile();
}

const BOUND_CHUNK = 2048;

export function* boundSteps(paths: readonly StreetPath[], seeds: readonly ((path: StreetPath) => boolean)[]): Generator<void, Uint8Array[], void> {
  const n = paths.length;
  const start = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) {
    for (const q of paths[i]!.succ) start[q + 1]++;
    if (i % BOUND_CHUNK === BOUND_CHUNK - 1) yield;
  }
  for (let i = 0; i < n; i++) start[i + 1] += start[i]!;
  const from = new Int32Array(start[n]!);
  const fill = start.slice(0, n);
  for (let i = 0; i < n; i++) {
    for (const q of paths[i]!.succ) from[fill[q]++] = i;
    if (i % BOUND_CHUNK === BOUND_CHUNK - 1) yield;
  }
  const queue = new Int32Array(n);
  const found: Uint8Array[] = [];
  for (const seed of seeds) {
    const bound = new Uint8Array(n);
    const pending = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      pending[i] = paths[i]!.succ.length;
      if (i % BOUND_CHUNK === BOUND_CHUNK - 1) yield;
    }
    let head = 0, tail = 0;
    for (let i = 0; i < n; i++) {
      const path = paths[i]!;
      if (path.kind !== 'uturn' && seed(path)) {
        bound[i] = 1;
        queue[tail++] = i;
      }
      if (i % BOUND_CHUNK === BOUND_CHUNK - 1) yield;
    }
    while (head < tail) {
      const id = queue[head++]!;
      for (let k = start[id]!; k < start[id + 1]!; k++) {
        const p = from[k]!;
        if (bound[p] || paths[p]!.kind === 'uturn') continue;
        if (--pending[p]! === 0) {
          bound[p] = 1;
          queue[tail++] = p;
        }
      }
      if (head % BOUND_CHUNK === 0) yield;
    }
    found.push(bound);
  }
  return found;
}

export function boundPaths(paths: readonly StreetPath[], seed: (path: StreetPath) => boolean): Uint8Array {
  const steps = boundSteps(paths, [seed]);
  for (let next = steps.next(); ; next = steps.next()) if (next.done) return next.value[0]!;
}

export function pathCurvature(path: StreetPath): Float64Array {
  const { cum, angle } = path;
  const n = cum.length;
  const out = new Float64Array(n - 1);
  const mean = path.length > 0 ? Math.abs(angle[n - 1]! - angle[0]!) / path.length : 0;
  let prev = 0;
  for (let i = 0, j = 1; i < n - 1; i++) {
    if (j <= i) j = i + 1;
    while (j < n - 1 && cum[j]! - cum[i]! < CURVE_WINDOW_M) j++;
    const span = cum[j]! - cum[i]!;
    const here = span < CURVE_WINDOW_M * 0.5 ? 0 : Math.abs(angle[j]! - angle[i]!) / span;
    out[i] = Math.max(mean, Math.max(here, prev) * PEAK_SHARE);
    prev = here;
  }
  return out;
}

export function nearestOnPaths(
  graph: StreetLaneGraph, x: number, z: number, laneOnly: boolean, maxDist: number, hx: number, hz: number, out: PathHit, y?: number,
  minimumTurnRadius?: number, skip?: ReadonlySet<number>,
): boolean {
  const ix = Math.floor(x / CELL_M), iz = Math.floor(z / CELL_M);
  let best = maxDist * maxDist;
  let found = false;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const ids = graph.buckets.get(cellKey(ix + dx, iz + dz));
      if (!ids) continue;
      for (let n = 0; n < ids.length; n++) {
        const path = graph.paths[ids[n]!]!;
        if (laneOnly && path.kind !== 'lane') continue;
        if (minimumTurnRadius !== undefined && (path.turnRadius ?? Infinity) < minimumTurnRadius) continue;
        if (skip?.has(path.id)) continue;
        for (let k = 0; k < path.xs.length - 1; k++) {
          if (hx * path.fx[k]! + hz * path.fz[k]! < 0) continue;
          const sx = path.xs[k + 1]! - path.xs[k]!, sz = path.zs[k + 1]! - path.zs[k]!;
          const len2 = sx * sx + sz * sz;
          const f = len2 > 0 ? Math.min(1, Math.max(0, ((x - path.xs[k]!) * sx + (z - path.zs[k]!) * sz) / len2)) : 0;
          if (y !== undefined && Math.abs(path.ys[k]! + (path.ys[k + 1]! - path.ys[k]!) * f - y) > VERT_GATE) continue;
          const px = path.xs[k]! + sx * f - x, pz = path.zs[k]! + sz * f - z;
          const d2 = px * px + pz * pz;
          if (d2 >= best) continue;
          best = d2;
          found = true;
          out.path = path.id; out.seg = k; out.dist = Math.sqrt(d2); out.s = path.cum[k]! + Math.sqrt(len2) * f;
        }
      }
    }
  }
  return found;
}
