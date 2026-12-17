import { LANE_WIDTH } from '../places/real-road/real-road';
import { townGpsGraph } from '../places/campos-town/town-gps';
import { StreetRouteField } from '../police/street/street-route';
import { SERVICE_ZONE_R } from '../city/service-markers';
import type { StreetServiceSpot } from '../city/street-services';
import type { GpsPoint } from '../game-state.service';
import { nearestOnPaths, type PathHit, type StreetLaneGraph, type StreetPath } from '../traffic/street/lane-graph';
import type { WorldPointLike } from './hud';

const SNAP_M = 18;
const RETRY_S = 0.5;
const SERVICE_KINDS = { home: 'casa', repair: 'oficina', safe: 'cofre' } as const;
type StreetGpsTarget = WorldPointLike & Pick<GpsPoint, 'accessYaw' | 'minimumTurnRadius'>;
const arrivalLane: PathHit = { path: -1, s: 0, dist: 0, seg: 0 };
const arrivalAccess: PathHit = { path: -1, s: 0, dist: 0, seg: 0 };

export function streetServiceGpsTarget(spot: StreetServiceSpot): StreetGpsTarget & Pick<GpsPoint, 'kind'> {
  return { kind: SERVICE_KINDS[spot.type], x: spot.x, z: spot.z, accessYaw: spot.yaw };
}

function targetLane(graph: StreetLaneGraph, target: StreetGpsTarget, out: PathHit): boolean {
  const yaw = target.accessYaw;
  if (yaw === undefined) return nearestOnPaths(graph, target.x, target.z, true, SNAP_M, 0, 0, out, undefined, target.minimumTurnRadius);
  if (!nearestOnPaths(graph, target.x, target.z, true, LANE_WIDTH / 2, Math.sin(yaw), Math.cos(yaw), out)) return false;
  return out.dist < 1 || graph.paths[out.path]!.edgeId.startsWith('campos|');
}

export function streetServiceGpsArrived(graph: StreetLaneGraph, target: StreetGpsTarget, x: number, z: number): boolean {
  return Math.hypot(target.x - x, target.z - z) < SERVICE_ZONE_R
    && targetLane(graph, target, arrivalAccess)
    && nearestOnPaths(graph, x, z, true, SERVICE_ZONE_R, 0, 0, arrivalLane)
    && arrivalLane.path === arrivalAccess.path;
}

export class StreetGps {
  private field?: StreetRouteField;
  private paths: Int32Array;
  private version = 0;
  private readonly start: PathHit = { path: -1, s: 0, dist: 0, seg: 0 };
  private readonly end: PathHit = { path: -1, s: 0, dist: 0, seg: 0 };
  private target: StreetGpsTarget | null = null;
  private count = 0;
  private cursor = 0;
  private lastStart = -1;
  private retry = 0;

  get hasRoute(): boolean { return this.count > 0; }

  constructor(private readonly graph: StreetLaneGraph) {
    this.paths = new Int32Array(graph.paths.length + 1);
  }

  update(dt: number, target: StreetGpsTarget | null, x: number, z: number, angle: number): void {
    if ((this.graph.version ?? 0) !== this.version) {
      this.version = this.graph.version ?? 0;
      this.paths = new Int32Array(this.graph.paths.length + 1);
      this.field = undefined;
      this.target = null;
      this.count = 0;
      this.lastStart = -1;
    }
    if (target?.minimumTurnRadius !== this.target?.minimumTurnRadius) {
      this.field = undefined;
      this.target = null;
      this.count = 0;
    }
    if (target?.x !== this.target?.x || target?.z !== this.target?.z || target?.accessYaw !== this.target?.accessYaw) {
      this.target = target;
      this.count = 0;
      this.lastStart = -1;
      this.field?.invalidate();
      if (target && targetLane(this.graph, target, this.end)) {
        this.field ??= new StreetRouteField(townGpsGraph(this.graph), undefined, target.minimumTurnRadius);
        this.field.build(this.end.path, this.end.s);
      }
    }
    if (!this.field?.valid) return;
    if (!nearestOnPaths(this.graph, x, z, false, SNAP_M, Math.sin(angle), Math.cos(angle), this.start)) {
      this.count = 0;
      this.lastStart = -1;
      return;
    }

    const here = this.start.path;
    const index = this.count ? this.paths.indexOf(here, this.cursor) : -1;
    if (index >= 0 && index < this.count && (index < this.count - 1 || this.start.s <= this.end.s)) {
      this.cursor = index;
      return;
    }
    this.retry -= dt;
    if (!this.count && here === this.lastStart && this.retry > 0) return;
    this.retry = RETRY_S;
    this.lastStart = here;
    this.rebuild();
  }

  private rebuild(): void {
    this.count = 0;
    this.cursor = 0;
    const { path, s } = this.start;
    let at = path;
    for (let i = 0; i < this.paths.length && at >= 0; i++) {
      this.paths[i] = at;
      if (at === this.end.path && (i > 0 || s <= this.end.s)) {
        this.count = i + 1;
        return;
      }
      at = this.field!.next(at);
    }
  }

  trace(g: Pick<CanvasRenderingContext2D, 'moveTo' | 'lineTo'>): void {
    if (!this.count) return;
    const paths = this.graph.paths;
    const first = paths[this.start.path]!;
    const startT = segmentFraction(first, this.start);
    const k = this.start.seg;
    g.moveTo(lerp(first.xs[k]!, first.xs[k + 1]!, startT), lerp(first.zs[k]!, first.zs[k + 1]!, startT));
    for (let i = this.cursor; i < this.count; i++) {
      const path = paths[this.paths[i]!]!;
      const from = i === this.cursor ? k + 1 : 0;
      const to = i === this.count - 1 ? this.end.seg + 1 : path.xs.length;
      for (let j = from; j < to; j++) g.lineTo(path.xs[j]!, path.zs[j]!);
    }
    const last = paths[this.end.path]!;
    const j = this.end.seg, endT = segmentFraction(last, this.end);
    g.lineTo(lerp(last.xs[j]!, last.xs[j + 1]!, endT), lerp(last.zs[j]!, last.zs[j + 1]!, endT));
  }
}

function segmentFraction(path: StreetPath, hit: PathHit): number {
  const from = path.cum[hit.seg]!, span = path.cum[hit.seg + 1]! - from;
  return span > 0 ? Math.min(1, Math.max(0, (hit.s - from) / span)) : 0;
}

function lerp(a: number, b: number, t: number): number { return a + (b - a) * t; }

export function streetGpsAhead(graph: StreetLaneGraph, x: number, z: number, angle: number): WorldPointLike | null {
  const hit: PathHit = { path: -1, s: 0, dist: 0, seg: 0 };
  if (!nearestOnPaths(graph, x, z, false, SNAP_M, Math.sin(angle), Math.cos(angle), hit)) return null;
  let at = hit.path, traveled = -hit.s, best = 50, point: WorldPointLike | null = null;
  for (let i = 0; i < graph.paths.length && at >= 0 && traveled < 150; i++) {
    const path = graph.paths[at]!;
    if (path.kind === 'lane') {
      for (let j = i === 0 ? hit.seg + 1 : 0; j < path.xs.length; j++) {
        const px = path.xs[j]!, pz = path.zs[j]!;
        const distance = Math.hypot(px - x, pz - z);
        if (distance <= 50) continue;
        if (traveled + path.cum[j]! >= 120) return { x: px, z: pz };
        if (distance > best) {
          best = distance;
          point = { x: px, z: pz };
        }
      }
    }
    traveled += path.length;
    at = path.prefer[0] ?? path.succ[0] ?? -1;
  }
  return point;
}
