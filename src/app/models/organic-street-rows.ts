import {
  castRay, dist, polylineGap, rounded, samplesOf, SNAP_CM, streetEdge, swings, through, turned, workOf,
  type RayHit, type Rect, type StreetDensity, type Through, type Work,
} from './organic-street-density';
import type { StreetLandUseAt } from './organic-street-landuse';
import { hashSeed, STREET_HALF_EXTENT_CM, type StreetEdge, type StreetNode, type StreetPointCm } from './organic-street-network';
import { mulberry32 } from './utils';

export const STREET_ROWS_VERSION = 'organic-street-rows-v1';

const ROW_SPACING_CM = { lo: 5400, hi: 6000 };
const ROW_MIN_GAP_CM = 4800;
const ROW_CROSS_CM = { lo: 15000, hi: 25000 };
const ROW_CROSS_MIN_LENGTH_CM = 25000;
const ROW_SEED_CM = 4000;
const TRUNK_T_GAP_CM = 10000;
export const TRUNK_T_BUDGET = 2;
const ROW_EMPTY_CM = 3000;
const ROW_NODE_CM = 4000;
const ROW_SWING = 10 * Math.PI / 180;
const SEED_RAYS = 8;
const SWEEP_STEPS = 12;
const SAMPLE_CM = 200;
const NO_RECTS: readonly Rect[] = [];

type Pt = StreetPointCm;

interface Budget { left: number; readonly bounds?: Rect }

interface Crossings { readonly work: Work; readonly hubs: readonly StreetNode[]; readonly paths: readonly (readonly StreetNode[])[] }

const boxCache = new WeakMap<StreetEdge, Rect>();

const livable = (landUse: StreetLandUseAt, p: Pt): boolean => {
  const { zone, water } = landUse(p);
  return !water && (zone === 'residential' || zone === 'suburb');
};

const midpoint = (a: Pt, b: Pt): Pt => rounded({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
const opposite = (dir: Pt): Pt => ({ x: -dir.x, z: -dir.z });

function boxOf(work: Work, edge: StreetEdge): Rect {
  const cached = boxCache.get(edge);
  if (cached) return cached;
  const samples = samplesOf(work, edge);
  const box = {
    minX: Math.min(...samples.map(p => p.x)), maxX: Math.max(...samples.map(p => p.x)),
    minZ: Math.min(...samples.map(p => p.z)), maxZ: Math.max(...samples.map(p => p.z)),
  };
  boxCache.set(edge, box);
  return box;
}

const isTrunk = (edge: StreetEdge): boolean => edge.class === 'P3' || edge.class === 'P4';

function spacedOnStroke(work: Work, { edge, point, along, total }: RayHit): boolean {
  const ids = new Set<string>();
  for (const other of work.edges.values()) if (other.strokeId === edge.strokeId) { ids.add(other.from); ids.add(other.to); }
  const near = work.nodes.get(along < total - along ? edge.from : edge.to)!;
  const ends = near.kind === 'bend' && near.degree === 2 && dist(near, point) <= SNAP_CM ? [point, near] : [point];
  return [...ids].every(id => {
    const node = work.nodes.get(id)!;
    return node.degree < 3 || ends.every(end => dist(node, end) >= TRUNK_T_GAP_CM);
  });
}

function acceptFor(work: Work, budget: Budget): (hit: RayHit) => boolean {
  return hit => hit.edge.role !== 'flyover' && (!isTrunk(hit.edge) || (budget.left > 0 && spacedOnStroke(work, hit)));
}

function trunkEnds(found: Through): number {
  return found.ends.filter(end => [...found.work.edges.values()].some(edge => isTrunk(edge) && (edge.from === end.id || edge.to === end.id))).length;
}

function commit(found: Through, budget: Budget): boolean {
  const used = trunkEnds(found);
  if (used > budget.left) return false;
  budget.left -= used;
  return true;
}

function lineSamples(from: Pt, to: Pt): readonly Pt[] {
  const count = Math.max(1, Math.ceil(dist(from, to) / SAMPLE_CM));
  return Array.from({ length: count + 1 }, (_, k) => ({ x: from.x + (to.x - from.x) * k / count, z: from.z + (to.z - from.z) * k / count }));
}

function roomy(work: Work, found: Through): boolean {
  const [a, b] = found.ends;
  const length = dist(a, b);
  if (length <= 2 * ROW_MIN_GAP_CM) return true;
  const trim = ROW_MIN_GAP_CM / length;
  const line = lineSamples({ x: a.x + (b.x - a.x) * trim, z: a.z + (b.z - a.z) * trim }, { x: b.x + (a.x - b.x) * trim, z: b.z + (a.z - b.z) * trim });
  const lo = { x: Math.min(a.x, b.x) - ROW_MIN_GAP_CM, z: Math.min(a.z, b.z) - ROW_MIN_GAP_CM };
  const hi = { x: Math.max(a.x, b.x) + ROW_MIN_GAP_CM, z: Math.max(a.z, b.z) + ROW_MIN_GAP_CM };
  for (const edge of work.edges.values()) {
    if (edge.from === a.id || edge.to === a.id || edge.from === b.id || edge.to === b.id) continue;
    const box = boxOf(work, edge);
    if (box.minX > hi.x || box.maxX < lo.x || box.minZ > hi.z || box.maxZ < lo.z) continue;
    if (polylineGap(line, samplesOf(work, edge)) < ROW_MIN_GAP_CM) return false;
  }
  return true;
}

function recentred(work: Work, centre: Pt, dir: Pt, budget: Budget): Through | null {
  const accept = acceptFor(work, budget);
  const ahead = castRay(work, centre, dir), behind = castRay(work, centre, opposite(dir));
  if (!ahead || !behind || !accept(ahead) || !accept(behind)) return null;
  return through(work, midpoint(ahead.point, behind.point), dir, NO_RECTS, accept);
}

function within(found: Through, bounds: Rect | undefined): boolean {
  return !bounds || found.ends.every(({ x, z }) => x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ);
}

function rowAt(work: Work, centre: Pt, dir: Pt, landUse: StreetLandUseAt, budget: Budget): Through | null {
  const found = recentred(work, centre, dir, budget);
  return found && within(found, budget.bounds) && livable(landUse, midpoint(found.ends[0], found.ends[1])) && roomy(found.work, found) && commit(found, budget) ? found : null;
}

function rowThrough(work: Work, centre: Pt, tangent: Pt, landUse: StreetLandUseAt, budget: Budget): Through | null {
  for (const swing of swings(ROW_SWING)) {
    const found = rowAt(work, centre, turned(tangent, swing), landUse, budget);
    if (found) return found;
  }
  return null;
}

function sweepThrough(work: Work, seed: Pt, landUse: StreetLandUseAt, budget: Budget): Through | null {
  for (let step = 0; step < SWEEP_STEPS; step++) {
    const angle = step * Math.PI / SWEEP_STEPS;
    const found = rowAt(work, seed, { x: Math.cos(angle), z: Math.sin(angle) }, landUse, budget);
    if (found) return found;
  }
  return null;
}

function crossThrough(work: Work, centre: Pt, normal: Pt, landUse: StreetLandUseAt, budget: Budget): Through | null {
  const accept = acceptFor(work, budget);
  for (const swing of swings(ROW_SWING)) {
    const found = through(work, centre, turned(normal, swing), NO_RECTS, accept);
    if (found && within(found, budget.bounds) && livable(landUse, midpoint(found.ends[0], found.ends[1])) && commit(found, budget)) return found;
  }
  return null;
}

function crossings(work: Work, row: Through, landUse: StreetLandUseAt, rng: () => number, budget: Budget): Crossings {
  const [a, b] = row.ends;
  const length = dist(a, b);
  const draw = (): number => ROW_CROSS_CM.lo + (ROW_CROSS_CM.hi - ROW_CROSS_CM.lo) * rng();
  const along = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
  const normal = { x: -along.z, z: along.x };
  const hubs: StreetNode[] = [], paths: StreetNode[][] = [];
  let current = work;
  if (length <= ROW_CROSS_MIN_LENGTH_CM) return { work, hubs, paths };
  for (let at = draw() / 2; at <= length - ROW_NODE_CM; at += draw()) {
    const centre = rounded({ x: a.x + along.x * at, z: a.z + along.z * at });
    const found = crossThrough(current, centre, normal, landUse, budget);
    if (!found) continue;
    const hub: StreetNode = { id: `n:${centre.x}:${centre.z}`, x: centre.x, z: centre.z, kind: 'junction', degree: 4 };
    hubs.push(hub);
    paths.push([found.ends[0], hub, found.ends[1]]);
    current = found.work;
  }
  return { work: current, hubs, paths };
}

function layRow(work: Work, prefix: string, row: Through, cross: Crossings): Work {
  const nodes = new Map(work.nodes);
  const edges = new Map(work.edges);
  const roots = work.roots && new Map(work.roots);
  const [a, b] = row.ends;
  const ordered = [...cross.hubs].sort((p, q) => dist(a, p) - dist(a, q));
  for (const hub of cross.hubs) nodes.set(hub.id, hub);
  [[a, ...ordered, b], ...cross.paths].forEach((path, s) => path.slice(1).forEach((to, k) => {
    const id = `${prefix}s${s}:${k}`;
    const laid = streetEdge(id, `${prefix}s${s}`, path[k]!, to);
    edges.set(id, laid);
    roots?.set(id, laid);
  }));
  return workOf(work.network, nodes, edges, roots);
}

function hostsOf(work: Work, seed: Pt): readonly RayHit[] | null {
  const hosts = new Map<string, RayHit>();
  for (let ray = 0; ray < SEED_RAYS; ray++) {
    const angle = ray * 2 * Math.PI / SEED_RAYS;
    const hit = castRay(work, seed, { x: Math.cos(angle), z: Math.sin(angle) });
    if (!hit) continue;
    if (dist(seed, hit.point) < ROW_EMPTY_CM) return null;
    const seen = hosts.get(hit.edge.id);
    if (hit.edge.sagittaCm === 0 && (!seen || dist(seed, hit.point) < dist(seed, seen.point))) hosts.set(hit.edge.id, hit);
  }
  return [...hosts.values()].sort((p, q) => dist(seed, p.point) - dist(seed, q.point));
}

function planLine(work: Work, seed: Pt, spacing: number, landUse: StreetLandUseAt, key: string, worldSeed: string, budget: Budget): Work | null {
  const hosts = hostsOf(work, seed);
  if (!hosts) return null;
  const laid = (row: Through): Work => {
    const rng = mulberry32(hashSeed(`${STREET_ROWS_VERSION}/${worldSeed}/${key}`));
    const cross = crossings(row.work, row, landUse, rng, budget);
    return layRow(cross.work, `${key}/`, row, cross);
  };
  for (const host of hosts) {
    const side = Math.sign((seed.x - host.point.x) * -host.tangent.z + (seed.z - host.point.z) * host.tangent.x) || 1;
    const normal = { x: -host.tangent.z * side, z: host.tangent.x * side };
    const far = castRay(work, host.point, normal);
    const half = far ? dist(host.point, far.point) / 2 : Infinity;
    const gaps = [spacing, ROW_SPACING_CM.lo + ROW_SPACING_CM.hi - spacing, ...(half >= ROW_MIN_GAP_CM && half < ROW_SPACING_CM.lo ? [half] : [])];
    const tries = [
      ...gaps.map(gap => ({ centre: rounded({ x: host.point.x + normal.x * gap, z: host.point.z + normal.z * gap }), dir: host.tangent })),
      { centre: seed, dir: normal },
    ];
    for (const { centre, dir } of tries) {
      const row = rowThrough(work, centre, dir, landUse, budget);
      if (row) return laid(row);
    }
  }
  const swept = sweepThrough(work, seed, landUse, budget);
  return swept ? laid(swept) : null;
}

export const STREAM_ROW_MARGIN_CM = 5000;

function tileRows(worldSeed: string, i: number, j: number, landUse: StreetLandUseAt, skip: ReadonlySet<string>, current: () => Work, adopt: (built: Work, key: string) => void, bounds?: Rect): void {
  const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
  const origin = { x: i * 2 * hx, z: j * 2 * hz };
  const rng = mulberry32(hashSeed(`rows/${worldSeed}/${i}/${j}`));
  const budget: Budget = { left: TRUNK_T_BUDGET, bounds };
  const phase = { x: rng() * ROW_SEED_CM, z: rng() * ROW_SEED_CM };
  let k = 0;
  for (let z = origin.z - hz + phase.z; z < origin.z + hz; z += ROW_SEED_CM) for (let x = origin.x - hx + phase.x; x < origin.x + hx; x += ROW_SEED_CM, k++) {
    const spacing = ROW_SPACING_CM.lo + (ROW_SPACING_CM.hi - ROW_SPACING_CM.lo) * rng();
    const key = `rw${i}_${j}/${k}`;
    const seed = rounded({ x, z });
    if (skip.has(key) || !livable(landUse, seed)) continue;
    const built = planLine(current(), seed, spacing, landUse, key, worldSeed, budget);
    if (built) adopt(built, key);
  }
}

export function rowStreets(worldSeed: string, density: StreetDensity, landUse: StreetLandUseAt, radius: number, skip: ReadonlySet<string> | 'all'): StreetDensity {
  if (skip === 'all') return density;
  let work = workOf(density.network, new Map(density.network.nodes.map(node => [node.id, node] as const)), new Map(density.network.edges.map(edge => [edge.id, edge] as const)));
  const owners = new Map(density.owners);
  const adopt = (built: Work, key: string): void => {
    for (const id of built.edges.keys()) if (!work.edges.has(id)) owners.set(id, key);
    for (const [id, node] of built.nodes) if (work.nodes.get(id) !== node) owners.set(id, key);
    work = built;
  };
  for (let j = -radius; j <= radius; j++) for (let i = -radius; i <= radius; i++) tileRows(worldSeed, i, j, landUse, skip, () => work, adopt);
  return { network: work.network, owners };
}

export function streamTileRows(worldSeed: string, i: number, j: number, start: Work, landUse: StreetLandUseAt, skip: ReadonlySet<string>): StreetTileRows {
  const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
  const bounds: Rect = { minX: i * 2 * hx - hx + STREAM_ROW_MARGIN_CM, maxX: i * 2 * hx + hx - STREAM_ROW_MARGIN_CM, minZ: j * 2 * hz - hz + STREAM_ROW_MARGIN_CM, maxZ: j * 2 * hz + hz - STREAM_ROW_MARGIN_CM };
  let work = start;
  const owners = new Map<string, string>();
  const adopt = (built: Work, key: string): void => {
    for (const id of built.edges.keys()) if (!work.edges.has(id)) owners.set(id, key);
    for (const [id, node] of built.nodes) if (work.nodes.get(id) !== node) owners.set(id, key);
    work = built;
  };
  tileRows(worldSeed, i, j, landUse, skip, () => work, adopt, bounds);
  return { work, owners };
}

export interface StreetTileRows { readonly work: Work; readonly owners: ReadonlyMap<string, string> }
