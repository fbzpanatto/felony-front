import type { NativeParcelMeasure } from './organic-district-parcels';
import type { StreetLandmark } from './organic-street-city';
import { cornerRng, cornerStreets, dist, landmarkRing, PIECE_SEPARATOR, rootedPiece, rootIdOf, samplesOf, streetDensityCulprits, workOf, type Rect, type Work } from './organic-street-density';
import type { BlockFace, StreetCurb, StreetGeometry, StreetJunction, StreetSurface } from './organic-street-geometry';
import { buildStreetGeometry, STREET_GEOMETRY_VERSION, validateStreetGeometry } from './organic-street-geometry';
import { planStreetLandmarks } from './organic-street-landmarks';
import { streetLandUse, type StreetLandUseAt } from './organic-street-landuse';
import { arcLengthCm, STREET_HALF_EXTENT_CM, STREET_NETWORK_VERSION, type StreetEdge, type StreetNetwork, type StreetNode, type StreetPointCm, type StreetRoundabout } from './organic-street-network';
import { buildStreetParcels, STREET_PARCELS_VERSION, validateStreetParcels, type StreetParcels } from './organic-street-parcels';
import { streamPerimeter } from './organic-street-perimeter';
import { planStreetPockets, reserveLocalStreets, type ReservedLocalStreet, type StreetPocket } from './organic-street-pockets';
import { streamTileRows } from './organic-street-rows';
import { arterialKeys, mergeTileGraph, moved, nodeKey, pruneLocalStubs, streetTileContract, streetTileOrigin, type StreetTile } from './organic-street-region';
import { CITY_TILE_RADIUS, tileKind } from './world-descriptor';
import { flyoverFootprintCm, type StreetFlyover } from './world-overpasses';
import { riverOnCornerRow, ringInRiverBed } from './world-rivers';

export const STREET_TILE_CITY_VERSION = 'organic-street-tile-city-v1';

const ATTEMPTS = 5;
const GEOMETRY_MARGINS_CM: readonly (number | null)[] = [30000, null];
const MIN_CLIPPED_CM = 4000;
const CLEARANCE_SEARCH_CM = 5500;
const CLEARANCE_STEP_CM = 250;
const FRINGE_CM = 3000;
const HALO_CM = 15000;
const YAW_QUANTUM = 1e-6;
const COVERAGE_STEP_CM = 500;
const WINDOW_RADIUS = 1;
const NET_RADIUS = 2;
const TILE_ROOT = /^t-?\d+_-?\d+\//;
const CURB_SUFFIX = /:(?:curb-[LR]|cap:(?:from|to)|curb:\d+|hole:\d+)$/;

export type StreetNets = (i: number, j: number) => StreetTile;

export interface StreetTileCity {
  readonly i: number;
  readonly j: number;
  readonly seed: string;
  readonly version: typeof STREET_TILE_CITY_VERSION;
  readonly fallback: boolean;
  readonly network: StreetNetwork;
  readonly geometry: StreetGeometry;
  readonly borderJunctions: readonly StreetJunction[];
  readonly seam: StreetTileSeam;
  readonly parcels: StreetParcels;
  readonly landmarks: readonly StreetLandmark[];
  readonly pockets: readonly StreetPocket[];
  readonly localStreets?: readonly ReservedLocalStreet[];
  readonly drops: readonly string[];
  readonly flyover?: StreetFlyover;
}

export interface StreetTileSeam {
  readonly edges: readonly StreetEdge[];
  readonly nodes: readonly StreetNode[];
}

export type StreetTileCityResult = StreetTileCity | { readonly status: 'no-fit'; readonly i: number; readonly j: number; readonly reason: string };

export interface Delta {
  readonly roots: readonly StreetEdge[];
  readonly nodes: readonly StreetNode[];
  readonly cuts: readonly (readonly [string, readonly string[]])[];
  readonly owners: ReadonlyMap<string, string>;
}

export interface StreetTileCityMemo {
  readonly corners: Map<string, Delta | null>;
  readonly rows: Map<string, Delta>;
  lap?: <V>(phase: string, run: () => V) => V;
}

export const newStreetTileCityMemo = (): StreetTileCityMemo => ({ corners: new Map(), rows: new Map() });

export interface StreetMemoEntries {
  readonly corners: readonly (readonly [string, Delta | null])[];
  readonly rows: readonly (readonly [string, Delta])[];
}

export function loadStreetMemo(memo: StreetTileCityMemo, entries: StreetMemoEntries): void {
  for (const [key, patch] of entries.corners) if (!memo.corners.has(key)) memo.corners.set(key, patch);
  for (const [key, patch] of entries.rows) if (!memo.rows.has(key)) memo.rows.set(key, patch);
}

function lapped<V>(memo: StreetTileCityMemo, phase: string, run: () => V): V {
  return memo.lap ? memo.lap(phase, run) : run();
}

type Pt = StreetPointCm;
type Tile = { readonly i: number; readonly j: number };

const SPAN = { x: STREET_HALF_EXTENT_CM.x * 2, z: STREET_HALF_EXTENT_CM.z * 2 };
const cornerKey = (ci: number, cj: number): string => `${ci},${cj}`;
const inBox = (i: number, j: number): boolean => tileKind(i, j) === 'street-city';
const sameTile = (a: Tile, b: Tile): boolean => a.i === b.i && a.j === b.j;

function tileAt(p: Pt): Tile {
  return { i: Math.floor((p.x + STREET_HALF_EXTENT_CM.x) / SPAN.x), j: Math.floor((p.z + STREET_HALF_EXTENT_CM.z) / SPAN.z) };
}

export const tileOwnsNode = (i: number, j: number, node: Pt): boolean => sameTile(tileAt(node), { i, j });

function tileRect(i: number, j: number): Rect {
  const { x, z } = streetTileOrigin(i, j);
  return { minX: x - STREET_HALF_EXTENT_CM.x, maxX: x + STREET_HALF_EXTENT_CM.x, minZ: z - STREET_HALF_EXTENT_CM.z, maxZ: z + STREET_HALF_EXTENT_CM.z };
}

function around(i: number, j: number, radius: number, nets: StreetNets): StreetTile[] {
  const found: StreetTile[] = [];
  for (let tj = j - radius; tj <= j + radius; tj++) for (let ti = i - radius; ti <= i + radius; ti++) if (inBox(ti, tj)) found.push(nets(ti, tj));
  return found;
}

function baseWork(worldSeed: string, tiles: readonly StreetTile[], centre: Tile): Work {
  const { nodes, edges, roundabouts } = mergeTileGraph(tiles);
  const own = tiles.find(tile => sameTile(tile, centre)) ?? tiles[0]!;
  const prefix = `t${own.i}_${own.j}/`;
  const { features } = own.network;
  const edgeMap = new Map(edges.map(edge => [edge.id, edge] as const));
  const network: StreetNetwork = {
    version: STREET_NETWORK_VERSION, seed: worldSeed, attempt: 0,
    halfExtentCm: { x: STREET_HALF_EXTENT_CM.x * (2 * WINDOW_RADIUS + 1), z: STREET_HALF_EXTENT_CM.z * (2 * WINDOW_RADIUS + 1) },
    nodes: [...nodes.values()], edges,
    features: { ...features, roundabout: roundabouts[tiles.indexOf(own)]!, roundabouts, oneWayPair: [prefix + features.oneWayPair[0], prefix + features.oneWayPair[1]], spineStrokeId: prefix + features.spineStrokeId, avenueStrokeId: prefix + features.avenueStrokeId },
  };
  return workOf(network, nodes, edgeMap, edgeMap);
}

const insideRect = (p: Pt, rect: Rect): boolean => p.x >= rect.minX && p.x <= rect.maxX && p.z >= rect.minZ && p.z <= rect.maxZ;

function clippedRoot(root: StreetEdge, a: StreetNode, b: StreetNode, rect: Rect): { readonly edge: StreetEdge; readonly portal: StreetNode | null } | null {
  const aIn = insideRect(a, rect), bIn = insideRect(b, rect);
  if (aIn && bIn) return { edge: root, portal: null };
  if (!aIn && !bIn) return null;
  const [near, far] = aIn ? [a, b] : [b, a];
  const dx = far.x - near.x, dz = far.z - near.z;
  const hits = [
    dx > 0 ? { t: (rect.maxX - near.x) / dx, axis: 'x' as const, at: rect.maxX } : dx < 0 ? { t: (rect.minX - near.x) / dx, axis: 'x' as const, at: rect.minX } : null,
    dz > 0 ? { t: (rect.maxZ - near.z) / dz, axis: 'z' as const, at: rect.maxZ } : dz < 0 ? { t: (rect.minZ - near.z) / dz, axis: 'z' as const, at: rect.minZ } : null,
  ].flatMap(hit => hit && hit.t < 1 ? [hit] : []).sort((p, q) => p.t - q.t);
  const first = hits[0];
  if (!first) return null;
  const point = first.axis === 'x' ? { x: first.at, z: Math.round(near.z + dz * first.t) || 0 } : { x: Math.round(near.x + dx * first.t) || 0, z: first.at };
  if (Math.hypot(point.x - near.x, point.z - near.z) < 1) return null;
  const portal: StreetNode = { id: nodeKey(point), x: point.x, z: point.z, kind: 'portal', degree: 1 };
  const s = 0;
  const edge: StreetEdge = aIn ? { ...root, to: portal.id, sagittaCm: s, lengthCm: arcLengthCm({ a, b: portal, s }) } : { ...root, from: portal.id, sagittaCm: s, lengthCm: arcLengthCm({ a: portal, b, s }) };
  return { edge, portal };
}

function unionWork(base: Work, deltas: readonly Delta[], clip?: Rect): { readonly work: Work; readonly frame: ReadonlySet<string> } {
  const roots = new Map(base.roots);
  const nodes = new Map(base.nodes);
  const frame = new Set<string>();
  const cuts = new Map<string, Set<string>>();
  for (const delta of deltas) for (const node of delta.nodes) if (!nodes.has(node.id)) nodes.set(node.id, node);
  for (const delta of deltas) {
    for (const edge of delta.roots) {
      if (roots.has(edge.id)) continue;
      const cut = clip ? clippedRoot(edge, nodes.get(edge.from)!, nodes.get(edge.to)!, clip) : { edge, portal: null };
      if (!cut) continue;
      roots.set(edge.id, cut.edge);
      if (cut.portal) { nodes.set(cut.portal.id, cut.portal); frame.add(cut.portal.id); }
    }
    for (const [rootId, ids] of delta.cuts) {
      const found = cuts.get(rootId) ?? new Set<string>();
      for (const id of ids) found.add(id);
      cuts.set(rootId, found);
    }
  }
  const edges = new Map<string, StreetEdge>();
  for (const [id, root] of roots) {
    const from = nodes.get(root.from)!, to = nodes.get(root.to)!;
    const inner = [...(cuts.get(id) ?? [])].filter(nodeId => nodeId !== root.from && nodeId !== root.to).map(nodeId => nodes.get(nodeId)!)
      .sort((p, q) => dist(from, p) - dist(from, q) || (p.id < q.id ? -1 : 1));
    if (!inner.length) { edges.set(id, root); continue; }
    const chain = [from, ...inner, to];
    chain.slice(1).forEach((end, k) => {
      const piece = rootedPiece(root, [from, to], chain[k]!, end);
      edges.set(piece.id, piece);
    });
  }
  return { work: workOf(base.network, nodes, edges, roots), frame };
}

function deltaOf(start: Work, built: Work, owners: ReadonlyMap<string, string>): Delta {
  const cuts = new Map<string, Set<string>>();
  for (const edge of built.edges.values()) {
    if (!edge.id.includes(PIECE_SEPARATOR) || start.edges.has(edge.id)) continue;
    const found = cuts.get(rootIdOf(edge.id)) ?? new Set<string>();
    found.add(edge.from).add(edge.to);
    cuts.set(rootIdOf(edge.id), found);
  }
  return {
    roots: [...built.roots!].filter(([id]) => !start.roots!.has(id)).map(([, edge]) => edge),
    nodes: [...built.nodes.values()].filter(node => start.nodes.get(node.id) !== node),
    cuts: [...cuts].map(([id, ids]) => [id, [...ids]] as const),
    owners,
  };
}

function ownersOf(start: Work, built: Work, key: string): Map<string, string> {
  const owners = new Map<string, string>();
  for (const id of built.edges.keys()) if (!start.edges.has(id)) owners.set(id, key);
  for (const [id, node] of built.nodes) if (start.nodes.get(id) !== node) owners.set(id, key);
  return owners;
}

function cornerPatch(worldSeed: string, ci: number, cj: number, nets: StreetNets, memo: StreetTileCityMemo): Delta | null {

  const key = `${worldSeed}/${cornerKey(ci, cj)}`;
  if (memo.corners.has(key)) return memo.corners.get(key)!;
  const cells = [[ci, cj], [ci + 1, cj], [ci, cj + 1], [ci + 1, cj + 1]] as const;
  let patch: Delta | null = null;
  if (cells.every(([ti, tj]) => inBox(ti, tj)) && !riverOnCornerRow(worldSeed, cj)) {
    patch = lapped(memo, 'corners', () => {
      const start = baseWork(worldSeed, cells.map(([ti, tj]) => nets(ti, tj)), { i: ci, j: cj });
      const built = cornerStreets(start, ci, cj, cornerRng(worldSeed, ci, cj));
      return built && deltaOf(start, built, ownersOf(start, built, cornerKey(ci, cj)));
    });
  }
  memo.corners.set(key, patch);
  return patch;
}

function vertexKeys(t: Tile): readonly string[] {
  return [cornerKey(t.i - 1, t.j - 1), cornerKey(t.i, t.j - 1), cornerKey(t.i - 1, t.j), cornerKey(t.i, t.j)];
}

function rowsPatch(worldSeed: string, t: StreetTile, nets: StreetNets, landUse: StreetLandUseAt, skip: ReadonlySet<string>, memo: StreetTileCityMemo): Delta {
  const memoKey = `${worldSeed}/${t.i},${t.j}`;
  const touched = vertexKeys(t).some(key => skip.has(key)) || [...skip].some(key => key.startsWith(`rw${t.i}_${t.j}/`));
  const cached = touched ? undefined : memo.rows.get(memoKey);
  if (cached) return cached;
  const corners = [[t.i - 1, t.j - 1], [t.i, t.j - 1], [t.i - 1, t.j], [t.i, t.j]] as const;
  const patches = corners.filter(([ci, cj]) => !skip.has(cornerKey(ci, cj))).flatMap(([ci, cj]) => cornerPatch(worldSeed, ci, cj, nets, memo) ?? []);
  const { work: start } = lapped(memo, 'rowsBase', () => unionWork(baseWork(worldSeed, around(t.i, t.j, WINDOW_RADIUS, nets), t), patches));
  const rows = lapped(memo, 'rows', () => streamTileRows(worldSeed, t.i, t.j, start, landUse, skip));
  const built = deltaOf(start, rows.work, rows.owners);
  if (!touched) memo.rows.set(memoKey, built);
  return built;
}

function aliveFramePortals(window: readonly StreetTile[], nets: StreetNets): ReadonlySet<string> {
  const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
  const inside = new Set(window.map(tile => `${tile.i},${tile.j}`));
  const alive = new Set<string>();
  for (const tile of window) {
    const origin = streetTileOrigin(tile.i, tile.j);
    for (const node of tile.network.nodes) {
      if (node.kind !== 'portal') continue;
      const step = node.x === -hx ? { i: -1, j: 0 } : node.x === hx ? { i: 1, j: 0 } : node.z === -hz ? { i: 0, j: -1 } : { i: 0, j: 1 };
      const ni = tile.i + step.i, nj = tile.j + step.j;
      if (inside.has(`${ni},${nj}`) || !inBox(ni, nj)) continue;
      const key = nodeKey(moved(node, origin));
      const other = nets(ni, nj), otherOrigin = streetTileOrigin(ni, nj);
      if (other.network.nodes.some(candidate => candidate.kind === 'portal' && nodeKey(moved(candidate, otherOrigin)) === key)) alive.add(key);
    }
  }
  return alive;
}

function pruned(work: Work, exempt: ReadonlySet<string>): Work {
  const result = pruneLocalStubs(work.nodes, [...work.edges.values()], exempt);
  return workOf(work.network, new Map(result.nodes.map(node => [node.id, node] as const)), new Map(result.edges.map(edge => [edge.id, edge] as const)), work.roots);
}

function boxRect(): Rect {
  const low = tileRect(-CITY_TILE_RADIUS, -CITY_TILE_RADIUS), high = tileRect(CITY_TILE_RADIUS, CITY_TILE_RADIUS);
  return { minX: low.minX, maxX: high.maxX, minZ: low.minZ, maxZ: high.maxZ };
}

function windowRect(t: Tile): Rect {
  const low = tileRect(t.i - WINDOW_RADIUS, t.j - WINDOW_RADIUS), high = tileRect(t.i + WINDOW_RADIUS, t.j + WINDOW_RADIUS);
  return { minX: low.minX, maxX: high.maxX, minZ: low.minZ, maxZ: high.maxZ };
}

function borderLines(): { readonly x: readonly number[]; readonly z: readonly number[] } {
  const range = Array.from({ length: 2 * CITY_TILE_RADIUS }, (_, k) => k - CITY_TILE_RADIUS);
  return { x: range.map(i => tileRect(i, 0).maxX), z: range.map(j => tileRect(0, j).maxZ) };
}

interface SegmentClip { readonly t0: number; readonly t1: number; readonly enter: 'x' | 'z' | null; readonly exit: 'x' | 'z' | null }

function clipSegment(a: Pt, b: Pt, rect: Rect): SegmentClip | null {
  const dx = b.x - a.x, dz = b.z - a.z;
  let t0 = 0, t1 = 1;
  let enter: 'x' | 'z' | null = null, exit: 'x' | 'z' | null = null;
  const bounds: readonly (readonly [number, number, 'x' | 'z'])[] = [[-dx, a.x - rect.minX, 'x'], [dx, rect.maxX - a.x, 'x'], [-dz, a.z - rect.minZ, 'z'], [dz, rect.maxZ - a.z, 'z']];
  for (const [p, q, axis] of bounds) {
    if (p === 0) { if (q < 0) return null; continue; }
    const at = q / p;
    if (p < 0) {
      if (at > t1) return null;
      if (at > t0) { t0 = at; enter = axis; }
    } else {
      if (at < t0) return null;
      if (at < t1) { t1 = at; exit = axis; }
    }
  }
  return { t0, t1, enter, exit };
}

function framePoint(a: Pt, b: Pt, at: number, axis: 'x' | 'z', rect: Rect, entering: boolean): Pt {
  const rising = axis === 'x' ? b.x > a.x : b.z > a.z;
  const bound = axis === 'x' ? (rising === entering ? rect.minX : rect.maxX) : (rising === entering ? rect.minZ : rect.maxZ);
  const x = Math.round(a.x + (b.x - a.x) * at) || 0, z = Math.round(a.z + (b.z - a.z) * at) || 0;
  return axis === 'x' ? { x: bound, z } : { x, z: bound };
}

const depthIn = (p: Pt, rect: Rect): number => Math.min(p.x - rect.minX, rect.maxX - p.x, p.z - rect.minZ, rect.maxZ - p.z);

function clipToRect(work: Work, rect: Rect): { readonly nodes: StreetNode[]; readonly edges: StreetEdge[] } | null {
  const nodes = new Map<string, StreetNode>();
  const edges: StreetEdge[] = [];
  const fresh = new Map<string, StreetNode>();
  const portal = (p: Pt): StreetNode => {
    const id = nodeKey(p);
    const known = work.nodes.get(id) ?? fresh.get(id);
    if (known) return known;
    const made: StreetNode = { id, x: p.x, z: p.z, kind: 'portal', degree: 0 };
    fresh.set(id, made);
    return made;
  };
  for (const edge of work.edges.values()) {
    const poly = samplesOf(work, edge);
    let from: StreetNode | null = null, to: StreetNode | null = null;
    let deepest = 0;
    for (let k = 0; k + 1 < poly.length && !to; k++) {
      const hit = clipSegment(poly[k]!, poly[k + 1]!, rect);
      if (!hit) { if (from) break; continue; }
      deepest = Math.max(deepest, depthIn(poly[k]!, rect), depthIn(poly[k + 1]!, rect));
      if (!from) from = k === 0 && hit.t0 === 0 ? work.nodes.get(edge.from)! : portal(framePoint(poly[k]!, poly[k + 1]!, hit.t0, hit.enter!, rect, true));
      if (hit.t1 < 1) to = portal(framePoint(poly[k]!, poly[k + 1]!, hit.t1, hit.exit!, rect, false));
      else if (k + 2 === poly.length) to = work.nodes.get(edge.to)!;
    }
    if (!from || !to || from.id === to.id) continue;
    if (from.id === edge.from && to.id === edge.to) { edges.push(edge); continue; }
    const root = work.roots?.get(rootIdOf(edge.id)) ?? edge;
    const piece = rootedPiece(root, [work.nodes.get(root.from)!, work.nodes.get(root.to)!], from, to);
    if (piece.lengthCm < MIN_CLIPPED_CM || deepest < FRINGE_CM) return null;
    edges.push(piece);
  }
  for (const edge of edges) for (const id of [edge.from, edge.to]) nodes.set(id, work.nodes.get(id) ?? fresh.get(id)!);
  return { nodes: [...nodes.values()], edges };
}

function blockers(work: Work, axis: 'x' | 'z'): number[] {
  const other = axis === 'x' ? 'z' : 'x';
  const box = boxRect();
  const within = (p: StreetPointCm): boolean => p.x > box.minX && p.x < box.maxX && p.z > box.minZ && p.z < box.maxZ;
  const found = [...work.nodes.values()].filter(within).map(node => node[axis]);
  for (const edge of work.edges.values()) {
    const poly = samplesOf(work, edge);
    for (let k = 0; k + 1 < poly.length; k++) {
      if (!within(poly[k]!) || !within(poly[k + 1]!)) continue;
      const across = Math.abs(poly[k + 1]![axis] - poly[k]![axis]), along = Math.abs(poly[k + 1]![other] - poly[k]![other]);
      if (across <= along) found.push(poly[k]![axis], poly[k + 1]![axis]);
    }
  }
  return found;
}

function clearestLine(at: number, coords: readonly number[]): number {
  const near = coords.filter(c => Math.abs(c - at) <= 2 * CLEARANCE_SEARCH_CM);
  let best = at, bestGap = -1;
  for (let step = 0; step <= CLEARANCE_SEARCH_CM / CLEARANCE_STEP_CM; step++) {
    for (const line of step === 0 ? [at] : [at - step * CLEARANCE_STEP_CM, at + step * CLEARANCE_STEP_CM]) {
      const gap = near.reduce((least, c) => Math.min(least, Math.abs(c - line)), Infinity);
      if (gap > bestGap) { best = line; bestGap = gap; }
    }
  }
  return best;
}

function geometryRect(work: Work, t: Tile, margin: number): Rect {
  const own = tileRect(t.i, t.j);
  const xs = blockers(work, 'x'), zs = blockers(work, 'z');
  return { minX: clearestLine(own.minX - margin, xs), maxX: clearestLine(own.maxX + margin, xs), minZ: clearestLine(own.minZ - margin, zs), maxZ: clearestLine(own.maxZ + margin, zs) };
}

interface GeometryWindow { readonly network: StreetNetwork; readonly centre: StreetPointCm }

function geometryNetwork(walled: Work, t: Tile, margin: number | null, memo: StreetTileCityMemo): GeometryWindow | null {
  const whole = streetTileOrigin(t.i, t.j);
  if (margin === null) return { network: { ...walled.network, nodes: [...walled.nodes.values()].sort(byId), edges: [...walled.edges.values()].sort(byId) }, centre: whole };
  const reach = geometryRect(walled, t, margin);
  const kept = lapped(memo, 'clip', () => clipToRect(walled, reach));
  if (!kept) return null;
  const network: StreetNetwork = { ...walled.network, halfExtentCm: { x: (reach.maxX - reach.minX) / 2, z: (reach.maxZ - reach.minZ) / 2 }, nodes: kept.nodes.sort(byId), edges: kept.edges.sort(byId) };
  return { network, centre: { x: (reach.minX + reach.maxX) / 2, z: (reach.minZ + reach.maxZ) / 2 } };
}

/** streamPerimeter turns every degree 1 node into a bend, and the geometry only closes a spur's faces with a dead-end cap. */
function capFlyoverEnds(work: Work): Work {
  if (![...work.edges.values()].some(edge => edge.role === 'flyover')) return work;
  const nodes = new Map(work.nodes);
  for (const edge of work.edges.values()) {
    if (edge.role !== 'flyover') continue;
    for (const id of [edge.from, edge.to]) {
      const node = nodes.get(id)!;
      if (node.degree === 1 && node.kind === 'bend') nodes.set(id, { ...node, kind: 'dead-end' });
    }
  }
  return workOf(work.network, nodes, work.edges, work.roots);
}

function assembleWindow(worldSeed: string, t: StreetTile, nets: StreetNets, landUse: StreetLandUseAt, skip: ReadonlySet<string>, memo: StreetTileCityMemo): { readonly walled: Work; readonly owners: ReadonlyMap<string, string> } {
  const window = around(t.i, t.j, WINDOW_RADIUS, nets);
  const patches: Delta[] = [];
  for (let cj = t.j - 2; cj <= t.j + 1; cj++) for (let ci = t.i - 2; ci <= t.i + 1; ci++) {
    const patch = skip.has(cornerKey(ci, cj)) ? null : cornerPatch(worldSeed, ci, cj, nets, memo);
    if (patch) patches.push(patch);
  }
  for (const tile of window) patches.push(rowsPatch(worldSeed, tile, nets, landUse, skip, memo));
  const frame = windowRect(t), box = boxRect(), borders = borderLines();
  const exits = [{ x: streetTileContract(worldSeed, 0, -CITY_TILE_RADIUS).north, z: box.minZ }];
  const united = unionWork(baseWork(worldSeed, window, t), patches, frame);
  const exempt = new Set([...arterialKeys(window), ...aliveFramePortals(window, nets), ...united.frame]);
  const walled = capFlyoverEnds(streamPerimeter(pruned(united.work, exempt), { box, window: frame, xBorders: borders.x, zBorders: borders.z, exits }));
  return { walled, owners: new Map(patches.flatMap(patch => [...patch.owners])) };
}

function byId<T extends { readonly id: string }>(a: T, b: T): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function canonicalFaces(faces: readonly BlockFace[]): BlockFace[] {
  const anchors = new Map<string, number>();
  const anchorOf = (face: BlockFace): string => `${face.outer[0]!.x}:${face.outer[0]!.z}`;
  for (const face of faces) anchors.set(anchorOf(face), (anchors.get(anchorOf(face)) ?? 0) + 1);
  return faces.map(face => ({ ...face, id: anchors.get(anchorOf(face)) === 1 ? `F${anchorOf(face)}` : `F${anchorOf(face)}~${face.outer[1]!.x}:${face.outer[1]!.z}` })).sort(byId);
}

const isFrameFace = (face: BlockFace): boolean => face.runs.some(run => run.source.kind === 'frame');

interface Owned {
  readonly edges: ReadonlySet<string>;
  readonly surfaces: StreetSurface[];
  readonly curbs: StreetCurb[];
  readonly junctions: StreetJunction[];
  readonly border: StreetJunction[];
}

function ownedGeometry(network: StreetNetwork, geometry: StreetGeometry, t: Tile): Owned {
  const nodes = new Map(network.nodes.map(node => [node.id, node] as const));
  const edgeOwned = new Set<string>();
  for (const edge of network.edges) {
    const a = nodes.get(edge.from)!, b = nodes.get(edge.to)!;
    if (sameTile(tileAt({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }), t)) edgeOwned.add(edge.id);
  }
  const junctionOwned = new Set<string>();
  for (const junction of geometry.junctions) if (sameTile(tileAt(nodes.get(junction.nodeIds[0]!)!), t)) junctionOwned.add(junction.id);
  const owns = (id: string): boolean => edgeOwned.has(id) || junctionOwned.has(id);
  return {
    edges: edgeOwned,
    surfaces: geometry.surfaces.filter(surface => owns(surface.ownerId)),
    curbs: geometry.curbs.filter(curb => owns(curb.ownerId.replace(CURB_SUFFIX, ''))),
    junctions: geometry.junctions.filter(junction => junctionOwned.has(junction.id)),
    border: geometry.junctions.filter(junction => !junctionOwned.has(junction.id)
      && (junction.mouths.some(mouth => edgeOwned.has(mouth.edgeId)) || junction.internalEdgeIds.some(id => edgeOwned.has(id)))),
  };
}

function seamOf(network: StreetNetwork, geometry: StreetGeometry, owned: Owned, t: Tile): StreetTileSeam {
  const nodes = new Map(network.nodes.map(node => [node.id, node] as const));
  const inJunction = new Set(geometry.junctions.flatMap(junction => junction.nodeIds));
  const wanted = new Set<string>();
  for (const junction of geometry.junctions) {
    if (!owned.junctions.includes(junction)) continue;
    for (const mouth of junction.mouths) wanted.add(mouth.edgeId);
  }
  const plain = new Set([...nodes.values()].filter(node => sameTile(tileAt(node), t) && !inJunction.has(node.id)).map(node => node.id));
  const edges = network.edges.filter(edge => !owned.edges.has(edge.id) && (wanted.has(edge.id) || plain.has(edge.from) || plain.has(edge.to)));
  const have = new Set(network.nodes.filter(node => sameTile(tileAt(node), t)).map(node => node.id));
  for (const edge of network.edges) if (owned.edges.has(edge.id)) { have.add(edge.from); have.add(edge.to); }
  const far = new Map<string, StreetNode>();
  for (const edge of edges) for (const id of [edge.from, edge.to]) if (!have.has(id)) far.set(id, nodes.get(id)!);
  return { edges: [...edges].sort(byId), nodes: [...far.values()].sort(byId) };
}

function haloFocus(network: StreetNetwork, geometry: StreetGeometry, t: Tile): string[] {
  const own = tileRect(t.i, t.j);
  const reach: Rect = { minX: own.minX - HALO_CM, maxX: own.maxX + HALO_CM, minZ: own.minZ - HALO_CM, maxZ: own.maxZ + HALO_CM };
  const nodes = new Map(network.nodes.map(node => [node.id, node] as const));
  const near = (p: Pt): boolean => insideRect(p, reach);
  const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
  return [
    ...network.edges.filter(edge => near(mid(nodes.get(edge.from)!, nodes.get(edge.to)!))).map(edge => edge.id),
    ...geometry.junctions.filter(junction => near(nodes.get(junction.nodeIds[0]!)!)).map(junction => junction.id),
    ...geometry.faces.filter(face => !isFrameFace(face) && near(face.outer[0]!)).map(face => face.id),
  ];
}

const insideRing = (p: Pt, ring: readonly Pt[]): boolean => {
  let hit = false;
  for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
    const u = ring[a]!, v = ring[b]!;
    if ((u.z > p.z) !== (v.z > p.z) && p.x < (v.x - u.x) * (p.z - u.z) / (v.z - u.z) + u.x) hit = !hit;
  }
  return hit;
};

/** Faces cut by the window frame can be lost far from the tile; only a hole in the tile and its halo makes the area mismatch real. */
function coversTile(geometry: StreetGeometry, t: Tile): boolean {
  const own = tileRect(t.i, t.j);
  const reach: Rect = { minX: own.minX - HALO_CM, maxX: own.maxX + HALO_CM, minZ: own.minZ - HALO_CM, maxZ: own.maxZ + HALO_CM };
  const shapes = [...geometry.surfaces.map(surface => ({ rings: [surface.outer, ...surface.holes], box: boxOf(surface.outer) })), ...geometry.faces.map(face => ({ rings: [face.outer], box: boxOf(face.outer) }))]
    .filter(shape => shape.box.maxX >= reach.minX && shape.box.minX <= reach.maxX && shape.box.maxZ >= reach.minZ && shape.box.minZ <= reach.maxZ);
  for (let x = reach.minX + COVERAGE_STEP_CM / 2; x < reach.maxX; x += COVERAGE_STEP_CM) {
    for (let z = reach.minZ + COVERAGE_STEP_CM / 2; z < reach.maxZ; z += COVERAGE_STEP_CM) {
      const p = { x, z };
      const covered = shapes.some(({ rings, box }) => p.x >= box.minX && p.x <= box.maxX && p.z >= box.minZ && p.z <= box.maxZ
        && insideRing(p, rings[0]!) && !rings.slice(1).some(ring => insideRing(p, ring)));
      if (!covered) return false;
    }
  }
  return true;
}

const boxOf = (ring: readonly Pt[]): Rect => ({
  minX: Math.min(...ring.map(p => p.x)), maxX: Math.max(...ring.map(p => p.x)),
  minZ: Math.min(...ring.map(p => p.z)), maxZ: Math.max(...ring.map(p => p.z)),
});

function ownedNetwork(window: StreetNetwork, own: StreetTile, owned: Owned, t: Tile): StreetNetwork {
  const edges = window.edges.filter(edge => owned.edges.has(edge.id));
  const needed = new Set(edges.flatMap(edge => [edge.from, edge.to]));
  const nodes = window.nodes.filter(node => needed.has(node.id) || sameTile(tileAt(node), t));
  const centre = moved(own.network.features.roundabout.center, streetTileOrigin(t.i, t.j));
  const ring: StreetRoundabout = window.features.roundabouts!.find(candidate => candidate.center.x === centre.x && candidate.center.z === centre.z)!;
  return { ...window, nodes, edges, features: { ...window.features, roundabout: ring, roundabouts: [ring] } };
}

export function plainStreetTileCity(worldSeed: string, i: number, j: number, network: StreetNetwork): StreetTileCity {
  const { minX, maxX, minZ, maxZ } = tileRect(i, j);
  const id = `plain/${i}_${j}`;
  return {
    i, j, seed: worldSeed, version: STREET_TILE_CITY_VERSION, fallback: true,
    network: { ...network, nodes: [], edges: [] },
    geometry: { version: STREET_GEOMETRY_VERSION, seed: network.seed, surfaces: [], curbs: [], junctions: [], faces: [] },
    borderJunctions: [],
    seam: { edges: [], nodes: [] },
    parcels: { version: STREET_PARCELS_VERSION, seed: worldSeed, lots: [], placements: [], colliders: [],
      openSpaces: [{ id, faceId: id, kind: 'lawn', outer: [{ x: minX, z: minZ }, { x: maxX, z: minZ }, { x: maxX, z: maxZ }, { x: minX, z: maxZ }], holes: [] }] },
    landmarks: [], pockets: [], drops: [id],
  };
}

function failure(t: Tile, reason: string): StreetTileCityResult {
  return { status: 'no-fit', i: t.i, j: t.j, reason };
}

const ownsKey = (key: string, t: Tile): boolean => key === cornerKey(t.i, t.j) || key.startsWith(`rw${t.i}_${t.j}/`);

export function buildStreetTileCity(worldSeed: string, i: number, j: number, nets: StreetNets, measure: NativeParcelMeasure, memo: StreetTileCityMemo = newStreetTileCityMemo()): StreetTileCityResult {
  const t: Tile = { i, j };
  if (!inBox(i, j)) return failure(t, 'tile outside the city box');
  const own = nets(i, j);
  const window = around(i, j, WINDOW_RADIUS, nets);
  around(i, j, NET_RADIUS, nets);
  const landUse = streetLandUse(worldSeed, window);
  const drops: string[] = [];
  let skip: ReadonlySet<string> = new Set();
  let reason = 'no attempt';
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const { walled, owners } = assembleWindow(worldSeed, own, nets, landUse, skip, memo);
    const tried = attemptWindow(worldSeed, own, window, walled, t, landUse, measure, drops, memo);
    if ('city' in tried) return tried.city;
    reason = tried.reason;
    const found = [...streetDensityCulprits(owners, tried.ids)].filter(key => !skip.has(key));
    const everything = [...new Set(owners.values())].filter(key => ownsKey(key, t) && !skip.has(key));
    const next = found.length ? found : attempt === ATTEMPTS - 2 ? everything : [];
    if (!next.length) break;
    drops.push(...next);
    skip = new Set([...skip, ...next]);
  }
  return failure(t, reason);
}

export function warmStreetTileMemo(worldSeed: string, i: number, j: number, nets: StreetNets): StreetMemoEntries {
  const memo = newStreetTileCityMemo();
  rowsPatch(worldSeed, nets(i, j), nets, streetLandUse(worldSeed, around(i, j, WINDOW_RADIUS, nets)), new Set(), memo);
  return { corners: [...memo.corners], rows: [...memo.rows] };
}

function attemptWindow(worldSeed: string, own: StreetTile, window: readonly StreetTile[], walled: Work, t: Tile, landUse: StreetLandUseAt, measure: NativeParcelMeasure, drops: readonly string[], memo: StreetTileCityMemo): Attempt {
  let last: Attempt = { reason: 'no geometry window', ids: [] };
  for (const margin of GEOMETRY_MARGINS_CM) {
    const clipped = geometryNetwork(walled, t, margin, memo);
    if (!clipped) continue;
    const { network, centre } = clipped;
    const built = lapped(memo, `geometry@${margin ?? 'full'}`, () => buildStreetGeometry(network, { centreCm: centre, allRings: true }));
    last = 'status' in built ? { reason: `window geometry: ${built.reason}`, ids: [built.reason] } : attemptTile(worldSeed, own, window, network, built, landUse, measure, drops, memo);
    if ('city' in last) return last;
  }
  return last;
}

type Attempt = { readonly city: StreetTileCity } | { readonly reason: string; readonly ids: readonly string[] };

function attemptTile(worldSeed: string, own: StreetTile, window: readonly StreetTile[], network: StreetNetwork, geometry: StreetGeometry, landUse: StreetLandUseAt, measure: NativeParcelMeasure, drops: readonly string[], memo: StreetTileCityMemo): Attempt {
  const t: Tile = { i: own.i, j: own.j };
  const owned = lapped(memo, 'ownership', () => ownedGeometry(network, geometry, t));
  const focus = new Set([...owned.edges, ...owned.junctions.map(junction => junction.id), ...geometry.faces.filter(face => sameTile(tileAt(face.outer[0]!), t)).map(face => face.id), ...haloFocus(network, geometry, t)]);
  const found = lapped(memo, 'validateGeometry', () => validateStreetGeometry(network, geometry, focus));
  const issues = found.filter(issue => issue.kind !== 'area-mismatch' || issue.ids.length !== 1 || !coversTile(geometry, t));
  if (issues.length) return { reason: `window geometry invalid: ${issues[0]!.kind}`, ids: issues.flatMap(issue => issue.ids) };
  const faces = canonicalFaces(geometry.faces);
  const complete = faces.filter(face => !isFrameFace(face) && !ringInRiverBed(worldSeed, face.outer));
  const stray = faces.find(face => isFrameFace(face) && sameTile(tileAt(face.outer[0]!), t));
  if (stray) return { reason: `owned face ${stray.id} touches the window frame`, ids: [stray.id] };
  const mine = complete.filter(face => sameTile(tileAt(face.outer[0]!), t));
  const landmarks = lapped(memo, 'landmarks', () => planStreetLandmarks(worldSeed, window, network, { ...geometry, faces: complete }, landUse));
  const ofTile: StreetGeometry = { ...geometry, faces: mine };
  const civic = landmarks.map(landmarkRing);
  const flyovers = window.flatMap(tile => tile.flyover ? [flyoverFootprintCm(tile.flyover)] : []);
  const localStreets = reserveLocalStreets(ofTile, [...civic, ...flyovers], landUse);
  const blocked = [...flyovers, ...localStreets.map(street => street.walk)];
  const parcels0 = lapped(memo, 'parcels', () => buildStreetParcels(network, ofTile, measure, civic, landUse, YAW_QUANTUM, blocked));
  const reservedFaces = new Set(localStreets.map(street => street.faceId));
  const pocketGeometry = { ...ofTile, faces: mine.filter(face => !reservedFaces.has(face.id)) };
  const planned = lapped(memo, 'pockets', () => planStreetPockets(worldSeed, [own], network, pocketGeometry, parcels0, landmarks, landUse));
  const parcelIssues = lapped(memo, 'validateParcels', () => validateStreetParcels(network, ofTile, planned.parcels));
  if (parcelIssues.length) return { reason: `tile parcels invalid: ${parcelIssues[0]!.kind}`, ids: parcelIssues.flatMap(issue => issue.ids) };
  return {
    city: {
      i: own.i, j: own.j, seed: worldSeed, version: STREET_TILE_CITY_VERSION, fallback: own.fallback === true,
      network: ownedNetwork(network, own, owned, t),
      geometry: { ...geometry, surfaces: [...owned.surfaces].sort(byId), curbs: [...owned.curbs].sort((a, b) => (a.ownerId < b.ownerId ? -1 : 1)), junctions: [...owned.junctions].sort(byId), faces: mine },
      borderJunctions: [...owned.border].sort(byId),
      seam: seamOf(network, geometry, owned, t),
      parcels: planned.parcels,
      landmarks: landmarks.filter(landmark => landmark.ci === own.i && landmark.cj === own.j),
      pockets: planned.pockets,
      localStreets,
      drops,
      ...(own.flyover ? { flyover: own.flyover } : {}),
    },
  };
}
