import { perfBegin, perfEnd } from '../../../models/perf-probe';
import { turnSpeedFor } from '../../../models/drive-math';
import type { VehicleSpec } from '../../../models/types';
import { pathCurvature, type StreetLaneGraph, type StreetPath } from '../../traffic/street/lane-graph';

interface Links {
  readonly version: number;
  readonly start: Int32Array;
  readonly from: Int32Array;
  readonly segStart: Int32Array;
  readonly segCurv: Float64Array;
}

const cache = new WeakMap<StreetLaneGraph, Links>();
const pendingCurves = new WeakMap<StreetPath, Float64Array>();
const LINK_SLICE = 128;
const POP_SLICE = 128;

export function linksOf(graph: StreetLaneGraph): Links {
  const steps = linkSteps(graph);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

function* linkSteps(graph: StreetLaneGraph): Generator<void, Links, void> {
  const cached = cache.get(graph);
  if (cached && cached.version === (graph.version ?? 0)) return cached;
  const { paths } = graph;
  const n = paths.length;
  const start = new Int32Array(n + 1);
  const segStart = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) {
    const path = paths[i]!;
    const succ = path.succ;
    for (let k = 0; k < succ.length; k++) start[succ[k]! + 1]++;
    segStart[path.id + 1] = path.xs.length - 1;
    if (i % LINK_SLICE === LINK_SLICE - 1) yield;
  }
  for (let i = 0; i < n; i++) {
    start[i + 1] += start[i];
    segStart[i + 1] += segStart[i];
  }
  const from = new Int32Array(start[n]!);
  const fill = start.slice(0, n);
  for (let i = 0; i < n; i++) {
    const path = paths[i]!;
    const succ = path.succ;
    for (let k = 0; k < succ.length; k++) from[fill[succ[k]!]++] = path.id;
    if (i % LINK_SLICE === LINK_SLICE - 1) yield;
  }
  const segCurv = new Float64Array(segStart[n]!);
  for (let i = 0; i < n; i++) {
    const path = paths[i]!;
    segCurv.set(path.curv ?? pendingCurves.get(path) ?? pathCurvature(path), segStart[path.id]!);
    if (i % LINK_SLICE === LINK_SLICE - 1) yield;
  }
  const built: Links = { version: graph.version ?? 0, start, from, segStart, segCurv };
  cache.set(graph, built);
  return built;
}

export class StreetRouteField {
  cost: Float64Array;
  seq = 0;
  valid = false;
  target = -1;
  targetS = 0;
  /** The other direction of the same street, when either one reaches the target. */
  facing = -1;
  private version: number;
  private work = new Float64Array(0);
  private keys = new Float64Array(0);
  private ids = new Int32Array(0);
  private size = 0;
  private job: Generator<void, void, void> | null = null;
  private jobTarget = -1;
  private jobFacing = -1;
  private jobS = 0;
  private jobVersion = -1;

  private readonly indexedPaths: StreetPath[] = [];
  private indexedSeconds = new Float64Array(0);
  private readonly travelTime = new WeakMap<StreetPath, number>();

  constructor(private readonly graph: StreetLaneGraph, private readonly pursuitSpec?: VehicleSpec,
    private readonly minimumTurnRadius = 0) {
    this.version = graph.version ?? 0;
    this.cost = new Float64Array(graph.paths.length);
  }

  get pending(): boolean {
    return this.job !== null;
  }

  curvature(path: number, seg: number): number {
    const curv = this.graph.paths[path]!.curv;
    if (curv) return curv[seg]!;
    const links = cache.get(this.graph);
    if (links && links.version === (this.graph.version ?? 0)) return links.segCurv[links.segStart[path]! + seg]!;
    const lane = this.graph.paths[path]!;
    let pending = pendingCurves.get(lane);
    if (!pending) {
      pending = pathCurvature(lane);
      pendingCurves.set(lane, pending);
    }
    return pending[seg]!;
  }

  pursuitCurvature(path: StreetPath, k: number): number {
    const span = path.cum[k + 1]! - path.cum[k]!;
    const bend = this.curvature(path.id, k);
    if (span <= 0) return bend;
    if (path.kind !== 'lane') {
      if (path.kind !== 'connector' || path.ring || path.cum[k]! < path.length * 0.7) return bend;
      const remaining = path.length - path.cum[k]!;
      const heading = Math.abs(path.angle[path.angle.length - 1]! - path.angle[k]!);
      if (heading > 0.12 || remaining > 7) return bend;
      const local = Math.abs(path.angle[k + 1]! - path.angle[k]!) / span;
      return Math.min(bend, Math.max(local, heading / remaining, bend * 0.8));
    }
    // A bend elsewhere on a long lane must not cap an already straight exit.
    const local = Math.abs(path.angle[k + 1]! - path.angle[k]!) / span;
    return Math.min(bend, local);
  }

  private pathCost(id: number, path: StreetPath): number {
    const spec = this.pursuitSpec;
    if (!spec) return path.length;
    if (this.indexedPaths[id] === path) return this.indexedSeconds[id]!;
    const seconds = this.travelTime.get(path) ?? this.computeTravelTime(path, spec);
    this.indexedPaths[id] = path;
    this.indexedSeconds[id] = seconds;
    return seconds;
  }

  private computeTravelTime(path: StreetPath, spec: VehicleSpec): number {
    let seconds = 0;
    for (let k = 0; k < path.xs.length - 1; k++) {
      const curvature = this.pursuitCurvature(path, k);
      const speed = curvature > 0 ? Math.min(spec.maxSpeed, turnSpeedFor(1 / curvature, spec.maxLateralG)) : spec.maxSpeed;
      seconds += (path.cum[k + 1]! - path.cum[k]!) / Math.max(1, speed);
    }
    this.travelTime.set(path, seconds);
    return seconds;
  }

  invalidate(): void {
    this.valid = false;
    this.target = -1;
    this.job = null;
    if (this.indexedPaths.length) this.indexedPaths.length = 0;
  }

  build(target: number, targetS: number, budgetMs = Infinity, facing = -1): void {
    const version = this.graph.version ?? 0;
    if (!(this.job && this.jobTarget === target && this.jobFacing === facing && this.jobVersion === version)) {
      this.jobTarget = target;
      this.jobFacing = facing;
      this.jobS = targetS;
      this.jobVersion = version;
      this.job = this.solve(target, targetS, version, facing);
    }
    this.pump(budgetMs);
  }

  pump(budgetMs: number): void {
    const version = this.graph.version ?? 0;
    if (version !== this.version) {
      this.version = version;
      if (this.indexedPaths.length) this.indexedPaths.length = 0;
      this.valid = false;
      this.target = -1;
    }
    if (!this.job) return;
    if (this.jobVersion !== version) {
      this.jobVersion = version;
      this.job = this.solve(this.jobTarget, this.jobS, version, this.jobFacing);
    }
    const t0 = perfBegin();
    const until = performance.now() + budgetMs;
    do {
      if (this.job.next().done) {
        this.job = null;
        break;
      }
    } while (performance.now() < until);
    perfEnd('police.route', t0);
  }

  private *solve(target: number, targetS: number, version: number, facing: number): Generator<void, void, void> {
    const links = yield* linkSteps(this.graph);
    const n = this.graph.paths.length;
    if (this.pursuitSpec && !this.indexedPaths.length) {
      this.indexedPaths.length = n;
      if (this.indexedSeconds.length !== n) this.indexedSeconds = new Float64Array(n);
    }
    if (this.work.length !== n) this.work = new Float64Array(n);
    if (this.keys.length !== links.from.length + 1) {
      this.keys = new Float64Array(links.from.length + 1);
      this.ids = new Int32Array(links.from.length + 1);
    }
    const { paths } = this.graph;
    const { start, from } = links;
    const cost = this.work;
    cost.fill(Infinity);
    this.size = 0;
    cost[target] = this.pursuitSpec ? 0 : targetS;
    this.push(cost[target]!, target);
    if (facing >= 0) this.push(cost[facing] = cost[target]!, facing);
    let pops = 0;
    while (this.size > 0) {
      const id = this.ids[0]!, key = this.keys[0]!;
      this.pop();
      if (++pops % POP_SLICE === 0) yield;
      if (key > cost[id]!) continue;
      for (let k = start[id]!; k < start[id + 1]!; k++) {
        const q = from[k]!;
        if ((paths[q]!.turnRadius ?? Infinity) < this.minimumTurnRadius) continue;
        const c = key + this.pathCost(q, paths[q]!);
        if (c >= cost[q]!) continue;
        cost[q] = c;
        this.push(c, q);
      }
    }
    this.work = this.cost;
    this.cost = cost;
    this.version = version;
    this.target = target;
    this.targetS = targetS;
    this.facing = facing;
    this.valid = true;
    this.seq++;
  }

  next(path: number): number {
    if (!this.valid || (this.graph.version ?? 0) !== this.version) return -1;
    const succ = this.graph.paths[path]!.succ;
    let best = -1, bestCost = Infinity;
    for (let i = 0; i < succ.length; i++) {
      const c = this.cost[succ[i]!]!;
      if (c < bestCost) { bestCost = c; best = succ[i]!; }
    }
    return best;
  }

  private push(key: number, id: number): void {
    const { keys, ids } = this;
    let i = this.size++;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (keys[parent]! <= key) break;
      keys[i] = keys[parent]!;
      ids[i] = ids[parent]!;
      i = parent;
    }
    keys[i] = key;
    ids[i] = id;
  }

  private pop(): void {
    const { keys, ids } = this;
    const n = --this.size;
    if (n === 0) return;
    const key = keys[n]!, id = ids[n]!;
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= n) break;
      if (child + 1 < n && keys[child + 1]! < keys[child]!) child++;
      if (keys[child]! >= key) break;
      keys[i] = keys[child]!;
      ids[i] = ids[child]!;
      i = child;
    }
    keys[i] = key;
    ids[i] = id;
  }
}
