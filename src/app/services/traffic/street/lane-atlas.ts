import { boundSteps, END_DEAD, END_FOREIGN, END_PORTAL, END_REMOTE, GHOST, START_FOREIGN, type StreetJunctionInfo, type StreetLaneGraph, type StreetPath, type StreetTileLanes } from './lane-graph';

const STITCH_EPS_M = 1e-3;
const CHUNK = 64;
const EMPTY = new Int32Array(0);
const NO_ZONE = new Float64Array(0);

export interface LaneAtlasStats {
  stitchMisses: number;
  unstitchedPorts: number;
  readonly maxMs: Record<string, number>;
  readonly avgMs: Record<string, number>;
}

export interface LaneSlab {
  readonly key: string;
  readonly i: number;
  readonly j: number;
  readonly index: number;
  readonly base: number;
  readonly count: number;
  readonly jBase: number;
  readonly jCount: number;
  lanes: StreetTileLanes | null;
  cells: number[];
}

interface Link { readonly ghost: number; readonly real: number; readonly ends: boolean }

const dead = (p: StreetPath, id: number): StreetPath => ({
  ...p, id, junction: -1, succ: EMPTY, prefer: EMPTY, conflicts: EMPTY, rightOf: EMPTY, zoneFrom: NO_ZONE, zoneTo: NO_ZONE,
  merge: -1, ringPrev: -1, terminal: true, deadBound: true, portalBound: true,
});

const remap = (ids: Int32Array, base: number): Int32Array => {
  if (!ids.length) return EMPTY;
  const out = new Int32Array(ids.length);
  for (let i = 0; i < ids.length; i++) out[i] = ids[i]! + base;
  return out;
};

export class LaneAtlas implements StreetLaneGraph {
  readonly paths: StreetPath[] = [];
  readonly junctions: StreetJunctionInfo[] = [];
  readonly buckets = new Map<number, Int32Array>();
  readonly counters = { droppedInView: 0 };
  readonly stats: LaneAtlasStats = { stitchMisses: 0, unstitchedPorts: 0, maxMs: {}, avgMs: {} };
  private readonly samples = new Map<string, number>();
  readonly slabs: LaneSlab[] = [];
  version = 0;

  flags = new Uint8Array(0);
  owner = new Int32Array(0);
  alias = new Int32Array(0);

  private readonly byKey = new Map<string, LaneSlab>();
  private readonly baseSucc: Int32Array[] = [];
  private readonly extra = new Map<number, number[]>();
  private readonly realByKey = new Map<string, number>();
  private readonly ghostsByKey = new Map<string, number[]>();
  private readonly ghostPreds = new Map<number, number[]>();
  private readonly ghostSucc = new Map<number, Int32Array>();
  private readonly links: Link[] = [];

  has(key: string): boolean {
    return this.byKey.get(key)?.lanes != null;
  }

  slabOf(path: number): LaneSlab | undefined {
    return this.slabs[this.owner[path] ?? -1];
  }

  isTomb(path: number): boolean {
    const slab = this.slabOf(path);
    return !slab || slab.lanes === null;
  }

  *add(key: string, lanes: StreetTileLanes): Generator<void, void, void> {
    if (this.byKey.get(key)?.lanes) yield* this.remove(key);
    const slab = this.claim(key, lanes);
    yield* this.timed('remap', this.install(slab, lanes));
    yield;
    const stitched = this.now();
    this.stitchIn(slab, lanes);
    this.record('stitch', stitched);
    yield;
    yield* this.refreshBounds();
    yield* this.timed('buckets', this.merge(slab, lanes));
    this.version++;
    this.countPorts();
  }

  *remove(key: string): Generator<void, void, void> {
    const slab = this.byKey.get(key);
    if (!slab || !slab.lanes) return;
    const started = this.now();
    this.unstitch(slab);
    slab.lanes = null;
    this.record('unstitch', started);
    yield* this.timed('remove', this.tombstones(slab));
    yield;
    yield* this.timed('unbuckets', this.unmerge(slab));
    yield* this.refreshBounds();
    this.version++;
    this.countPorts();
  }

  coverage(i: number, j: number, radius: number): Uint8Array {
    const covered = new Uint8Array(this.paths.length);
    for (const slab of this.slabs) {
      if (!slab.lanes) continue;
      if (slab.lanes.coverPaths) {
        slab.lanes.coverPaths(i, j, radius, covered, slab.base);
        continue;
      }
      if (Math.abs(slab.i - i) > radius || Math.abs(slab.j - j) > radius) continue;
      covered.fill(1, slab.base, slab.base + slab.count);
    }
    return covered;
  }

  private now(): number { return performance.now(); }

  record(label: string, since: number): void {
    const ms = this.now() - since;
    if (ms > (this.stats.maxMs[label] ?? 0)) this.stats.maxMs[label] = ms;
    const n = (this.samples.get(label) ?? 0) + 1;
    this.samples.set(label, n);
    this.stats.avgMs[label] = (this.stats.avgMs[label] ?? 0) + (ms - (this.stats.avgMs[label] ?? 0)) / n;
  }

  private claim(key: string, lanes: StreetTileLanes): LaneSlab {
    const count = lanes.graph.paths.length, jCount = lanes.graph.junctions.length;
    const known = this.byKey.get(key);
    if (known && known.count === count && known.jCount === jCount) {
      known.lanes = lanes;
      known.cells = [];
      return known;
    }
    const [i = 0, j = 0] = key.split(',').map(Number);
    const slab: LaneSlab = { key, i, j, index: this.slabs.length, base: this.paths.length, count, jBase: this.junctions.length, jCount, lanes, cells: [] };
    this.slabs.push(slab);
    this.byKey.set(key, slab);
    this.grow(this.paths.length + count);
    for (let i = 0; i < count; i++) {
      this.paths.push(dead(lanes.graph.paths[i]!, this.paths.length));
      this.baseSucc.push(EMPTY);
    }
    for (const junction of lanes.graph.junctions) this.junctions.push({ id: `${key}|${junction.id}`, kind: junction.kind, paths: EMPTY });
    return slab;
  }

  private grow(size: number): void {
    if (size <= this.flags.length) return;
    const capacity = Math.max(size, this.flags.length * 2);
    const flags = new Uint8Array(capacity), owner = new Int32Array(capacity).fill(-1), alias = new Int32Array(capacity).fill(-1);
    flags.set(this.flags);
    owner.set(this.owner);
    alias.set(this.alias);
    this.flags = flags;
    this.owner = owner;
    this.alias = alias;
  }

  private *install(slab: LaneSlab, lanes: StreetTileLanes): Generator<void, void, void> {
    const { base, jBase } = slab;
    const local = lanes.graph.paths;
    for (let i = 0; i < slab.count; i++) {
      const p = local[i]!;
      const id = base + i;
      const flags = lanes.flags[i]!;
      this.flags[id] = flags;
      this.owner[id] = slab.index;
      this.alias[id] = -1;
      const ghost = (flags & GHOST) !== 0;
      const succ = ghost ? EMPTY : this.strip(p.succ, lanes.flags, base);
      this.baseSucc[id] = succ;
      this.paths[id] = {
        ...p, id, junction: p.junction < 0 ? -1 : p.junction + jBase,
        succ, prefer: succ, conflicts: remap(p.conflicts, base), rightOf: remap(p.rightOf, base),
        merge: p.merge < 0 ? -1 : p.merge + base, ringPrev: p.ringPrev < 0 ? -1 : p.ringPrev + base,
        terminal: succ.length === 0, deadBound: false, portalBound: false,
      };
      if (ghost) this.registerGhost(slab, i, p, lanes);
      else if (lanes.flags[i]! & (START_FOREIGN | END_FOREIGN)) this.realByKey.set(lanes.keys[i]!, id);
      if (i % CHUNK === CHUNK - 1) yield;
    }
    lanes.graph.junctions.forEach((junction, j) => {
      this.junctions[jBase + j] = { id: this.junctions[jBase + j]!.id, kind: junction.kind, paths: remap(junction.paths, base) };
    });
    for (let i = 0; i < slab.count; i++) {
      const p = local[i]!;
      for (const q of p.succ) if (lanes.flags[q]! & GHOST) (this.ghostPreds.get(base + q) ?? this.ghostPreds.set(base + q, []).get(base + q)!).push(base + i);
    }
  }

  private strip(succ: Int32Array, flags: Uint8Array, base: number): Int32Array {
    let kept = 0;
    for (let i = 0; i < succ.length; i++) if (!(flags[succ[i]!]! & GHOST)) kept++;
    if (kept === succ.length) return remap(succ, base);
    const out = new Int32Array(kept);
    for (let i = 0, n = 0; i < succ.length; i++) if (!(flags[succ[i]!]! & GHOST)) out[n++] = succ[i]! + base;
    return out;
  }

  private registerGhost(slab: LaneSlab, local: number, p: StreetPath, lanes: StreetTileLanes): void {
    const id = slab.base + local, key = lanes.keys[local]!;
    (this.ghostsByKey.get(key) ?? this.ghostsByKey.set(key, []).get(key)!).push(id);
    const connectors = p.succ.filter(q => !(lanes.flags[q]! & GHOST));
    if (connectors.length) this.ghostSucc.set(id, remap(Int32Array.from(connectors), slab.base));
  }

  private stitchIn(slab: LaneSlab, lanes: StreetTileLanes): void {
    for (let i = 0; i < slab.count; i++) {
      const id = slab.base + i, key = lanes.keys[i]!;
      if (!key) continue;
      if (lanes.flags[i]! & GHOST) {
        const real = this.realByKey.get(key);
        if (real !== undefined && this.slabOf(real) !== slab) this.link(id, real);
      } else if (lanes.flags[i]! & (START_FOREIGN | END_FOREIGN)) {
        for (const ghost of this.ghostsByKey.get(key) ?? []) if (this.slabOf(ghost) !== slab) this.link(ghost, id);
      }
    }
  }

  private link(ghost: number, real: number): void {
    const ends = this.ghostSucc.has(ghost);
    const starts = this.ghostPreds.has(ghost);
    if (this.links.some(link => link.ghost === ghost && link.real === real)) return;
    const g = this.paths[ghost]!, r = this.paths[real]!;
    const flagsOf = this.flags[real]!;
    if (ends && !(flagsOf & END_FOREIGN) || starts && !(flagsOf & START_FOREIGN)) {
      this.stats.stitchMisses++;
      return;
    }
    if (ends) {
      this.measureEnd(g.xs[g.xs.length - 1]!, g.zs[g.zs.length - 1]!, r.xs[r.xs.length - 1]!, r.zs[r.zs.length - 1]!);
      for (const connector of this.ghostSucc.get(ghost)!) this.push(real, connector);
      this.alias[real] = ghost;
    }
    if (starts) {
      this.measureEnd(g.xs[0]!, g.zs[0]!, r.xs[0]!, r.zs[0]!);
      for (const connector of this.ghostPreds.get(ghost)!) this.push(connector, real);
    }
    if (ends || starts) this.links.push({ ghost, real, ends });
  }

  private measureEnd(ax: number, az: number, bx: number, bz: number): void {
    if (Math.hypot(ax - bx, az - bz) > STITCH_EPS_M) this.stats.stitchMisses++;
  }

  private push(path: number, to: number): void {
    (this.extra.get(path) ?? this.extra.set(path, []).get(path)!).push(to);
    this.rewrite(path);
  }

  private pull(path: number, to: number): void {
    const list = this.extra.get(path);
    if (!list) return;
    const at = list.indexOf(to);
    if (at >= 0) list.splice(at, 1);
    if (!list.length) this.extra.delete(path);
    this.rewrite(path);
  }

  private rewrite(path: number): void {
    const p = this.paths[path]!;
    const base = this.baseSucc[path]!, add = this.extra.get(path);
    const succ = add ? Int32Array.from([...base, ...add]) : base;
    p.succ = succ;
    p.terminal = succ.length === 0;
  }

  private unstitch(slab: LaneSlab): void {
    const range = (id: number): boolean => id >= slab.base && id < slab.base + slab.count;
    for (let i = this.links.length - 1; i >= 0; i--) {
      const { ghost, real } = this.links[i]!;
      if (!range(ghost) && !range(real)) continue;
      this.links.splice(i, 1);
      if (this.alias[real] === ghost) this.alias[real] = -1;
      for (const connector of this.ghostSucc.get(ghost) ?? EMPTY) this.pull(real, connector);
      for (const connector of this.ghostPreds.get(ghost) ?? []) this.pull(connector, real);
    }
  }

  private forget(slab: LaneSlab): void {
    for (let id = slab.base; id < slab.base + slab.count; id++) {
      this.extra.delete(id);
      this.ghostPreds.delete(id);
      this.ghostSucc.delete(id);
      this.alias[id] = -1;
    }
    for (const [key, id] of this.realByKey) if (id >= slab.base && id < slab.base + slab.count) this.realByKey.delete(key);
    for (const [key, list] of this.ghostsByKey) {
      const rest = list.filter(id => id < slab.base || id >= slab.base + slab.count);
      if (rest.length) this.ghostsByKey.set(key, rest);
      else this.ghostsByKey.delete(key);
    }
  }

  private *tombstones(slab: LaneSlab): Generator<void, void, void> {
    for (let id = slab.base; id < slab.base + slab.count; id++) {
      this.tombstone(id);
      if ((id - slab.base) % CHUNK === CHUNK - 1) yield;
    }
    for (let j = slab.jBase; j < slab.jBase + slab.jCount; j++) this.junctions[j] = { ...this.junctions[j]!, paths: EMPTY };
    this.forget(slab);
  }

  private tombstone(id: number): void {
    const p = this.paths[id]!;
    this.baseSucc[id] = EMPTY;
    this.paths[id] = { ...dead(p, id), junction: p.junction };
  }

  private *refreshBounds(): Generator<void, void, void> {
    const flags = this.flags;
    const marks = yield* this.timed('bounds', boundSteps(this.paths, [
      path => path.succ.length === 0 || (flags[path.id]! & (END_PORTAL | END_DEAD)) !== 0,
      path => path.succ.length === 0 || (flags[path.id]! & END_PORTAL) !== 0,
    ]));
    const [bound, leaving] = marks;
    yield* this.timed('assign', this.assign(bound!, leaving!));
  }

  private *assign(bound: Uint8Array, leaving: Uint8Array): Generator<void, void, void> {
    for (let n = 0; n < this.paths.length; n++) {
      const path = this.paths[n]!;
      path.terminal = path.succ.length === 0;
      path.deadBound = bound[n] === 1;
      path.portalBound = leaving[n] === 1;
      path.prefer = this.open(path, bound);
      if (n % CHUNK === CHUNK - 1) yield;
    }
  }

  private open(path: StreetPath, bound: Uint8Array): Int32Array {
    const { succ } = path;
    let open = 0;
    for (let i = 0; i < succ.length; i++) if (!bound[succ[i]!]) open++;
    if (open === succ.length || open === 0) return succ;
    const prefer = new Int32Array(open);
    for (let i = 0, n = 0; i < succ.length; i++) if (!bound[succ[i]!]) prefer[n++] = succ[i]!;
    return prefer;
  }

  private *timed<T>(label: string, steps: Generator<void, T, void>): Generator<void, T, void> {
    for (;;) {
      const started = this.now();
      const next = steps.next();
      this.record(label, started);
      if (next.done) return next.value;
      yield;
    }
  }

  private *merge(slab: LaneSlab, lanes: StreetTileLanes): Generator<void, void, void> {
    let n = 0;
    for (const [cell, ids] of lanes.graph.buckets) {
      const joined = remap(ids, slab.base), prior = this.buckets.get(cell);
      if (!prior) this.buckets.set(cell, joined);
      else {
        const both = new Int32Array(prior.length + joined.length);
        both.set(prior);
        both.set(joined, prior.length);
        this.buckets.set(cell, both);
      }
      slab.cells.push(cell);
      if (++n % CHUNK === 0) yield;
    }
  }

  private *unmerge(slab: LaneSlab): Generator<void, void, void> {
    let n = 0;
    for (const cell of slab.cells) {
      const prior = this.buckets.get(cell);
      if (!prior) continue;
      const rest = prior.filter(id => id < slab.base || id >= slab.base + slab.count);
      if (rest.length) this.buckets.set(cell, rest);
      else this.buckets.delete(cell);
      if (++n % CHUNK === 0) yield;
    }
    slab.cells = [];
  }

  private countPorts(): void {
    const linked = new Set(this.links.filter(link => link.ends).map(link => link.real));
    let open = 0;
    for (const slab of this.slabs) {
      if (!slab.lanes) continue;
      for (let i = 0; i < slab.count; i++) if ((this.flags[slab.base + i]! & (END_FOREIGN | END_REMOTE)) === END_FOREIGN && !linked.has(slab.base + i)) open++;
    }
    this.stats.unstitchedPorts = open;
  }
}
