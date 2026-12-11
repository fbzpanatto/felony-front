import {
  arcLengthCm, hashSeed, pieceRadius, sagittaFor, STREET_CLASS_PROFILES, STREET_HALF_EXTENT_CM, streetEdgeSamples, streetHalfWidthsCm,
  type StreetEdge, type StreetNetwork, type StreetNode, type StreetPointCm,
} from './organic-street-network';
import type { StreetLandmark } from './organic-street-city';
import { mulberry32 } from './utils';
import { riverOnCornerRow } from './world-rivers';

export const STREET_DENSITY_VERSION = 'organic-street-density-v1';
export const LANDMARK_SIZE_CM = 7800;

const LANDMARK_STREET_CLEAR_CM = 300;
const CENTRE_OFFSET_CM = 6000;
const CENTRE_SPAN_CM = 6000;
const NO_RECTS: readonly Rect[] = [];
const CROSS_TILT = 20 * Math.PI / 180;
const DIAGONAL_TILT = 15 * Math.PI / 180;
const VARIANTS = 24;
const ANGLE_STEP = 5 * Math.PI / 180;
const THROUGH_SWING = 85 * Math.PI / 180;
const BRANCH_SWING = 40 * Math.PI / 180;
const RAY_LIMIT_CM = 30000;
const MIN_ARM_CM = 5000;
const MIN_HALF_CM = 2500;
const MIN_NODE_CM = 4000;
export const SNAP_CM = 3000;
const TRUNK_GAP_CM = 10000;
const RING_CLEAR_CM = 4000;
const MIN_T_SIN = Math.sin(55 * Math.PI / 180);
const CLEARANCE_MARGIN_CM = 100;
const SAMPLE_CM = 200;
const ATTRIBUTION_CM = 10000;
const NODE_ID = /n:(-?\d+):(-?\d+)/g;

type Pt = StreetPointCm;

export interface Rect { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }
export interface Work { readonly nodes: ReadonlyMap<string, StreetNode>; readonly edges: ReadonlyMap<string, StreetEdge>; readonly network: StreetNetwork; readonly roots?: ReadonlyMap<string, StreetEdge> }
export interface RayHit { readonly edge: StreetEdge; readonly point: Pt; readonly along: number; readonly total: number; readonly tangent: Pt }
export interface Cut { readonly work: Work; readonly node: StreetNode }
export interface Through { readonly work: Work; readonly ends: readonly [StreetNode, StreetNode]; readonly dir: Pt }

export interface StreetDensity {
  readonly network: StreetNetwork;
  readonly owners: ReadonlyMap<string, string>;
}

const trunkCache = new WeakMap<Work, readonly StreetNode[]>();
const sampleCache = new WeakMap<StreetEdge, readonly Pt[]>();
const boxCache = new WeakMap<StreetEdge, Rect>();

export const dist = (a: Pt, b: Pt): number => Math.hypot(b.x - a.x, b.z - a.z);
export const nodeId = (p: Pt): string => `n:${p.x}:${p.z}`;
export const rounded = (p: Pt): Pt => ({ x: Math.round(p.x) || 0, z: Math.round(p.z) || 0 });
const cornerKey = (ci: number, cj: number): string => `${ci},${cj}`;

function rectAround(centre: Pt, size: number): Rect {
  const half = size / 2;
  return { minX: centre.x - half, maxX: centre.x + half, minZ: centre.z - half, maxZ: centre.z + half };
}

export function landmarkRect(landmark: StreetLandmark): Rect {
  return rectAround({ x: landmark.xCm, z: landmark.zCm }, landmark.sizeCm);
}

export function landmarkRing(landmark: StreetLandmark): readonly StreetPointCm[] {
  const { minX, maxX, minZ, maxZ } = landmarkRect(landmark);
  return [{ x: minX, z: minZ }, { x: maxX, z: minZ }, { x: maxX, z: maxZ }, { x: minX, z: maxZ }];
}

export function rectDistance(p: Pt, rect: Rect): number {
  return Math.hypot(Math.max(rect.minX - p.x, 0, p.x - rect.maxX), Math.max(rect.minZ - p.z, 0, p.z - rect.maxZ));
}

function segmentDistance(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return dist(p, { x: a.x + dx * t, z: a.z + dz * t });
}

export function polylineGap(a: readonly Pt[], b: readonly Pt[]): number {
  let best = Infinity;
  for (const [from, to] of [[a, b], [b, a]] as const) {
    for (const p of from) for (let j = 0; j < to.length - 1; j++) best = Math.min(best, segmentDistance(p, to[j]!, to[j + 1]!));
  }
  return best;
}

export function workOf(base: StreetNetwork, nodes: ReadonlyMap<string, StreetNode>, edges: ReadonlyMap<string, StreetEdge>, roots?: ReadonlyMap<string, StreetEdge>): Work {
  return { nodes, edges, network: { ...base, nodes: [...nodes.values()], edges: [...edges.values()] }, ...(roots ? { roots } : {}) };
}

export const PIECE_SEPARATOR = '|';

export const rootIdOf = (edgeId: string): string => edgeId.split(PIECE_SEPARATOR, 1)[0]!;

export function rootedPiece(root: StreetEdge, rootEnds: readonly [Pt, Pt], from: StreetNode, to: StreetNode): StreetEdge {
  const s = Math.round(sagittaFor(from, to, pieceRadius({ a: rootEnds[0], b: rootEnds[1], s: root.sagittaCm }), Math.sign(root.sagittaCm))) || 0;
  return { ...root, id: `${root.id}${PIECE_SEPARATOR}${from.id}${PIECE_SEPARATOR}${to.id}`, from: from.id, to: to.id, sagittaCm: s, lengthCm: arcLengthCm({ a: from, b: to, s }) };
}

function splitRooted(work: Work, host: StreetEdge, node: StreetNode): Cut {
  const root = work.roots!.get(rootIdOf(host.id))!;
  const ends: readonly [Pt, Pt] = [work.nodes.get(root.from)!, work.nodes.get(root.to)!];
  const a = work.nodes.get(host.from)!, b = work.nodes.get(host.to)!;
  const nodes = new Map(work.nodes).set(node.id, node);
  const edges = new Map(work.edges);
  edges.delete(host.id);
  const first = rootedPiece(root, ends, a, node), second = rootedPiece(root, ends, node, b);
  edges.set(first.id, first);
  edges.set(second.id, second);
  return { work: workOf(work.network, nodes, edges, work.roots), node };
}

export function samplesOf(work: Work, edge: StreetEdge): readonly Pt[] {
  const cached = sampleCache.get(edge);
  if (cached) return cached;
  const samples = streetEdgeSamples(work.network, edge, SAMPLE_CM);
  sampleCache.set(edge, samples);
  boxCache.set(edge, {
    minX: Math.min(...samples.map(p => p.x)), maxX: Math.max(...samples.map(p => p.x)),
    minZ: Math.min(...samples.map(p => p.z)), maxZ: Math.max(...samples.map(p => p.z)),
  });
  return samples;
}

export function cornerRng(worldSeed: string, ci: number, cj: number): () => number {
  const rng = mulberry32(hashSeed(`${STREET_DENSITY_VERSION}/${worldSeed}/${ci}/${cj}`));
  for (let i = 0; i < 5; i++) rng();
  return rng;
}

export function castRay(work: Work, origin: Pt, dir: Pt): RayHit | null {
  let best: { edge: StreetEdge; poly: readonly Pt[]; index: number; v: number; t: number } | null = null;
  const end = { x: origin.x + dir.x * RAY_LIMIT_CM, z: origin.z + dir.z * RAY_LIMIT_CM };
  for (const edge of work.edges.values()) {
    const poly = samplesOf(work, edge);
    const box = boxCache.get(edge)!;
    if (box.maxX < Math.min(origin.x, end.x) || box.minX > Math.max(origin.x, end.x) || box.maxZ < Math.min(origin.z, end.z) || box.minZ > Math.max(origin.z, end.z)) continue;
    for (let i = 0; i < poly.length - 1; i++) {
      const a = poly[i]!, b = poly[i + 1]!;
      const ex = b.x - a.x, ez = b.z - a.z;
      const den = dir.x * ez - dir.z * ex;
      if (Math.abs(den) < 1e-9) continue;
      const wx = a.x - origin.x, wz = a.z - origin.z;
      const t = (wx * ez - wz * ex) / den, v = (wx * dir.z - wz * dir.x) / den;
      if (t < 1 || t > RAY_LIMIT_CM || v < 0 || v > 1) continue;
      if (!best || t < best.t) best = { edge, poly, index: i, v, t };
    }
  }
  if (!best) return null;
  const { poly, index, v, t, edge } = best;
  let along = 0, total = 0;
  for (let i = 0; i < poly.length - 1; i++) {
    const length = dist(poly[i]!, poly[i + 1]!);
    if (i < index) along += length;
    if (i === index) along += v * length;
    total += length;
  }
  const a = poly[index]!, b = poly[index + 1]!, length = dist(a, b);
  return {
    edge, along, total, tangent: { x: (b.x - a.x) / length, z: (b.z - a.z) / length },
    point: rounded({ x: origin.x + dir.x * t, z: origin.z + dir.z * t }),
  };
}

export function linesCross(a: Pt, b: Pt): boolean {
  return Math.abs(a.x * b.z - a.z * b.x) >= MIN_T_SIN;
}

function farFromJunctions(work: Work, point: Pt, except: string | null): boolean {
  for (const node of work.nodes.values()) {
    if (node.id !== except && (node.degree >= 3 || node.kind === 'ring') && dist(node, point) < MIN_NODE_CM) return false;
  }
  const { roundabout, roundabouts } = work.network.features;
  return (roundabouts ?? [roundabout]).every(ring => dist(ring.center, point) >= ring.radiusCm + RING_CLEAR_CM);
}

const isTrunk = (edge: StreetEdge): boolean => edge.class === 'P3' || edge.class === 'P4';
const isTileEdge = (edge: StreetEdge): boolean => edge.id.startsWith('t');

function trunkJunctions(work: Work): readonly StreetNode[] {
  const cached = trunkCache.get(work);
  if (cached) return cached;
  const onTrunk = new Set<string>(), fresh = new Set<string>();
  for (const edge of work.edges.values()) {
    if (isTrunk(edge)) { onTrunk.add(edge.from); onTrunk.add(edge.to); }
    if (!isTileEdge(edge)) { fresh.add(edge.from); fresh.add(edge.to); }
  }
  const found = [...work.nodes.values()].filter(node => onTrunk.has(node.id) && fresh.has(node.id) && node.degree >= 3);
  trunkCache.set(work, found);
  return found;
}

function trunkGapOk(work: Work, point: Pt, except: string | null): boolean {
  return trunkJunctions(work).every(node => node.id === except || dist(node, point) >= TRUNK_GAP_CM);
}

export function targetOk(work: Work, hit: RayHit, dir: Pt): boolean {
  const { edge, point, tangent } = hit;
  if (edge.oneWay || edge.role === 'roundabout' || edge.role === 'flyover' || !linesCross(dir, tangent)) return false;
  if (hit.along < MIN_HALF_CM || hit.total - hit.along < MIN_HALF_CM) return false;
  if (isTrunk(edge) && !trunkGapOk(work, point, null)) return false;
  return farFromJunctions(work, point, null);
}

function leaving(work: Work, edge: StreetEdge, nodeAt: string): Pt {
  const poly = samplesOf(work, edge);
  const [a, b] = edge.from === nodeAt ? [poly[0]!, poly[1]!] : [poly[poly.length - 1]!, poly[poly.length - 2]!];
  const length = dist(a, b);
  return { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
}

function onTileBorder(p: Pt): boolean {
  const { x, z } = STREET_HALF_EXTENT_CM;
  return (p.x % (2 * x) + 2 * x) % (2 * x) === x || (p.z % (2 * z) + 2 * z) % (2 * z) === z;
}

function bendTarget(work: Work, hit: RayHit, origin: Pt): StreetNode | null {
  const node = work.nodes.get(hit.along < hit.total - hit.along ? hit.edge.from : hit.edge.to)!;
  if (node.kind !== 'bend' || node.degree !== 2 || onTileBorder(node) || dist(node, hit.point) > SNAP_CM || !farFromJunctions(work, node, node.id)) return null;
  const roads = [...work.edges.values()].filter(edge => edge.from === node.id || edge.to === node.id);
  const toward = { x: (node.x - origin.x) / dist(node, origin), z: (node.z - origin.z) / dist(node, origin) };
  if (roads.some(isTrunk) && !trunkGapOk(work, node, node.id)) return null;
  const fits = roads.every(edge => !edge.oneWay && edge.role !== 'roundabout' && edge.role !== 'flyover' && linesCross(toward, leaving(work, edge, node.id)));
  return fits ? node : null;
}

export function splitAt(work: Work, hit: RayHit): Cut {
  const host = hit.edge;
  const a = work.nodes.get(host.from)!, b = work.nodes.get(host.to)!;
  const node: StreetNode = { id: nodeId(hit.point), x: hit.point.x, z: hit.point.z, kind: 'junction', degree: 3 };
  if (work.roots) return splitRooted(work, host, node);
  const radius = pieceRadius({ a, b, s: host.sagittaCm });
  const sign = Math.sign(host.sagittaCm);
  const half = (id: string, from: Pt, to: Pt, fromId: string, toId: string): StreetEdge => {
    const s = Math.round(sagittaFor(from, to, radius, sign)) || 0;
    return { ...host, id, from: fromId, to: toId, sagittaCm: s, lengthCm: arcLengthCm({ a: from, b: to, s }) };
  };
  const nodes = new Map(work.nodes).set(node.id, node);
  const edges = new Map(work.edges);
  edges.delete(host.id);
  edges.set(`${host.id}+0`, half(`${host.id}+0`, a, node, host.from, node.id));
  edges.set(`${host.id}+1`, half(`${host.id}+1`, node, b, node.id, host.to));
  return { work: workOf(work.network, nodes, edges), node };
}

function joinAt(work: Work, node: StreetNode): Cut {
  const joined: StreetNode = { ...node, kind: 'junction', degree: 3 };
  return { work: workOf(work.network, new Map(work.nodes).set(node.id, joined), work.edges, work.roots), node: joined };
}

export function cut(work: Work, origin: Pt, dir: Pt, accept?: (hit: RayHit) => boolean): Cut | null {
  const hit = castRay(work, origin, dir);
  if (!hit || (accept && !accept(hit))) return null;
  if (targetOk(work, hit, dir)) return splitAt(work, hit);
  const bend = bendTarget(work, hit, origin);
  return bend ? joinAt(work, bend) : null;
}

export function clearOf(work: Work, from: Pt, to: Pt, rects: readonly Rect[]): boolean {
  const own = streetHalfWidthsCm('P2').b;
  const count = Math.max(1, Math.ceil(dist(from, to) / SAMPLE_CM));
  const line = Array.from({ length: count + 1 }, (_, i) => ({ x: from.x + (to.x - from.x) * i / count, z: from.z + (to.z - from.z) * i / count }));
  if (rects.some(rect => line.some(p => rectDistance(p, rect) < own + LANDMARK_STREET_CLEAR_CM))) return false;
  const neighbours = new Map<string, Set<string>>();
  for (const edge of work.edges.values()) {
    neighbours.set(edge.from, (neighbours.get(edge.from) ?? new Set<string>()).add(edge.to));
    neighbours.set(edge.to, (neighbours.get(edge.to) ?? new Set<string>()).add(edge.from));
  }
  const near = new Set<string>();
  for (const id of [nodeId(from), nodeId(to)]) for (const next of [id, ...(neighbours.get(id) ?? [])]) near.add(next);
  const lo = { x: Math.min(from.x, to.x), z: Math.min(from.z, to.z) }, hi = { x: Math.max(from.x, to.x), z: Math.max(from.z, to.z) };
  for (const edge of work.edges.values()) {
    if (near.has(edge.from) || near.has(edge.to)) continue;
    const need = own + streetHalfWidthsCm(edge.class).b + CLEARANCE_MARGIN_CM;
    const poly = samplesOf(work, edge);
    const box = boxCache.get(edge)!;
    if (box.minX > hi.x + need || box.maxX < lo.x - need || box.minZ > hi.z + need || box.maxZ < lo.z - need) continue;
    if (polylineGap(line, poly) < need) return false;
  }
  return true;
}

export function through(work: Work, centre: Pt, dir: Pt, rects: readonly Rect[], accept?: (hit: RayHit) => boolean): Through | null {
  const first = cut(work, centre, dir, accept);
  const second = first && cut(first.work, centre, { x: -dir.x, z: -dir.z }, accept);
  if (!first || !second) return null;
  if (dist(centre, first.node) < MIN_ARM_CM || dist(centre, second.node) < MIN_ARM_CM) return null;
  if (!clearOf(second.work, first.node, second.node, rects)) return null;
  return { work: second.work, ends: [first.node, second.node], dir };
}

export function branch(work: Work, centre: Pt, dir: Pt, rects: readonly Rect[]): Cut | null {
  const found = cut(work, centre, dir);
  if (!found || dist(centre, found.node) < MIN_ARM_CM) return null;
  return clearOf(found.work, centre, found.node, rects) ? found : null;
}

export function streetEdge(id: string, strokeId: string, from: StreetNode, to: StreetNode): StreetEdge {
  return {
    id, from: from.id, to: to.id, class: 'P2', profile: STREET_CLASS_PROFILES.P2, role: 'grid', strokeId, sagittaCm: 0, oneWay: false,
    lengthCm: arcLengthCm({ a: from, b: to, s: 0 }),
  };
}

function lay(work: Work, prefix: string, paths: readonly (readonly StreetNode[])[], centre: StreetNode | null): Work {
  const nodes = new Map(work.nodes);
  const edges = new Map(work.edges);
  const roots = work.roots && new Map(work.roots);
  if (centre) nodes.set(centre.id, centre);
  paths.forEach((path, s) => path.slice(1).forEach((to, k) => {
    const id = `${prefix}s${s}:${k}`;
    const laid = streetEdge(id, `${prefix}s${s}`, path[k]!, to);
    edges.set(id, laid);
    roots?.set(id, laid);
  }));
  return workOf(work.network, nodes, edges, roots);
}

function centreNode(centre: Pt, degree: number): StreetNode {
  return { id: nodeId(centre), x: centre.x, z: centre.z, kind: 'junction', degree };
}

export function turned(dir: Pt, angle: number): Pt {
  return { x: dir.x * Math.cos(angle) - dir.z * Math.sin(angle), z: dir.x * Math.sin(angle) + dir.z * Math.cos(angle) };
}

export function swings(limit: number): readonly number[] {
  const out = [0];
  for (let step = 1; step * ANGLE_STEP <= limit; step++) out.push(step * ANGLE_STEP, -step * ANGLE_STEP);
  return out;
}

function scanThrough(work: Work, centre: Pt, nominal: Pt, rects: readonly Rect[], other: Pt | null): Through | null {
  for (const swing of swings(THROUGH_SWING)) {
    const dir = turned(nominal, swing);
    const found = other && !linesCross(dir, other) ? null : through(work, centre, dir, rects);
    if (found) return found;
  }
  return null;
}

function scanBranch(work: Work, centre: Pt, nominal: Pt, rects: readonly Rect[], line: Pt): Cut | null {
  for (const swing of swings(BRANCH_SWING)) {
    const dir = turned(nominal, swing);
    const found = linesCross(dir, line) ? branch(work, centre, dir, rects) : null;
    if (found) return found;
  }
  return null;
}

function crossStreets(work: Work, prefix: string, centre: Pt, tilt: number, rects: readonly Rect[]): Work | null {
  const first = scanThrough(work, centre, { x: Math.cos(tilt), z: Math.sin(tilt) }, rects, null);
  const second = scanThrough(first?.work ?? work, centre, { x: -Math.sin(tilt), z: Math.cos(tilt) }, rects, first?.dir ?? null);
  if (first && second) {
    const hub = centreNode(centre, 4);
    return lay(second.work, prefix, [[first.ends[0], hub, first.ends[1]], [second.ends[0], hub, second.ends[1]]], hub);
  }
  const only = first ?? second;
  return only ? lay(only.work, prefix, [only.ends], null) : null;
}

function diagonalStreets(work: Work, prefix: string, centre: Pt, lx: number, lz: number, tilt: number, rects: readonly Rect[]): Work | null {
  const line = scanThrough(work, centre, turned({ x: lx * Math.SQRT1_2, z: -lz * Math.SQRT1_2 }, tilt), rects, null);
  if (!line) return null;
  const spur = scanBranch(line.work, centre, turned({ x: -lx * Math.SQRT1_2, z: -lz * Math.SQRT1_2 }, tilt), rects, line.dir);
  if (!spur) return lay(line.work, prefix, [line.ends], null);
  const hub = centreNode(centre, 3);
  return lay(spur.work, prefix, [[line.ends[0], hub, line.ends[1]], [hub, spur.node]], hub);
}

export function cornerStreets(work: Work, ci: number, cj: number, rng: () => number): Work | null {
  const corner = { x: (ci + 0.5) * STREET_HALF_EXTENT_CM.x * 2, z: (cj + 0.5) * STREET_HALF_EXTENT_CM.z * 2 };
  const lx = rng() < 0.5 ? 1 : -1;
  const lz = rng() < 0.5 ? 1 : -1;
  const crossFirst = rng() < 0.5;
  const prefix = `sb${ci}_${cj}/`;
  let single: Work | null = null;
  for (let variant = 0; variant < VARIANTS; variant++) {
    const centre = rounded({ x: corner.x - lx * (CENTRE_OFFSET_CM + rng() * CENTRE_SPAN_CM), z: corner.z - lz * (CENTRE_OFFSET_CM + rng() * CENTRE_SPAN_CM) });
    const tilt = rng() * 2 - 1;
    const built = (variant % 2 === 0) === crossFirst
      ? crossStreets(work, prefix, centre, tilt * CROSS_TILT, NO_RECTS)
      : diagonalStreets(work, prefix, centre, lx, lz, tilt * DIAGONAL_TILT, NO_RECTS);
    if (built?.nodes.has(nodeId(centre))) return built;
    single ??= built;
  }
  return single;
}

export function densifyStreetRegion(worldSeed: string, merged: StreetNetwork, radius: number, skip: ReadonlySet<string> | 'all' = new Set()): StreetDensity {
  let work = workOf(merged, new Map(merged.nodes.map(node => [node.id, node] as const)), new Map(merged.edges.map(edge => [edge.id, edge] as const)));
  const owners = new Map<string, string>();
  const adopt = (built: Work | null, key: string): void => {
    if (!built) return;
    for (const id of built.edges.keys()) if (!work.edges.has(id)) owners.set(id, key);
    for (const [id, node] of built.nodes) if (work.nodes.get(id) !== node) owners.set(id, key);
    work = built;
  };
  if (skip === 'all') return { network: work.network, owners };
  const skipped = (key: string): boolean => skip.has(key);
  for (let cj = -radius; cj < radius; cj++) for (let ci = -radius; ci < radius; ci++) {
    const key = cornerKey(ci, cj);
    adopt(skipped(key) || riverOnCornerRow(worldSeed, cj) ? null : cornerStreets(work, ci, cj, cornerRng(worldSeed, ci, cj)), key);
  }
  return { network: work.network, owners };
}

export function streetDensityCulprits(owners: ReadonlyMap<string, string>, ids: readonly string[]): ReadonlySet<string> {
  const found = new Set<string>();
  const nodes = [...owners].filter(([id]) => id.startsWith('n:')).map(([id, key]) => ({ key, at: parsedNode(id)! }));
  for (const text of ids) {
    for (const [id, key] of owners) if (text.includes(id)) found.add(key);
    for (const match of text.matchAll(NODE_ID)) {
      const at = { x: Number(match[1]), z: Number(match[2]) };
      const nearest = nodes.reduce<{ key: string; gap: number } | null>((best, node) => {
        const gap = dist(at, node.at);
        return !best || gap < best.gap ? { key: node.key, gap } : best;
      }, null);
      if (nearest && nearest.gap <= ATTRIBUTION_CM) found.add(nearest.key);
    }
  }
  return found;
}

function parsedNode(id: string): Pt | null {
  const match = /^n:(-?\d+):(-?\d+)$/.exec(id);
  return match ? { x: Number(match[1]), z: Number(match[2]) } : null;
}
