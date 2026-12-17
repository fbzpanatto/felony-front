import * as THREE from 'three';
import { SIDEWALK_H } from '../../models/city-levels';
import type { DistrictBounds, DistrictPoint } from '../../models/organic-district-geometry';
import { blockFilletRadiusCm, type StreetGeometry } from '../../models/organic-street-geometry';
import { streetHalfWidthsCm, type StreetNetwork } from '../../models/organic-street-network';
import { hash2 } from '../../models/utils';
import { deckAt, riverNearEdges, riverSpans, strokeChains, type DeckSample, type RiverSpan } from '../../models/world-bridges';
import { RIVER_BANK_TOP_CM, RIVER_WATER_HALF_CM, riverCentreZ, worldRiver } from '../../models/world-rivers';
import { PILOT_TILE_M } from '../graphics/pilot-art';
import type { Buckets } from './buckets';
import { PILOT_REMAP } from './pilot-remap';

const WATER_Y = -2.5;
const BANK_TOP_M = RIVER_BANK_TOP_CM / 100;
const WATER_HALF_M = RIVER_WATER_HALF_CM / 100;
const BANK_PROFILE: readonly (readonly [number, number])[] = [[BANK_TOP_M + 0.3, -0.05], [24, -1], [WATER_HALF_M, WATER_Y]];
const WATER_EDGE_M = WATER_HALF_M + 0.5;
const WALL_OFFSET_M = BANK_TOP_M - 0.3;
export const WALL_HEIGHT = 0.46;
const WALL_CAP = 0.07;
const WALL_WIDTH = 0.28;
const WALL_FOOT = -0.3;
const MIN_WALL_M = 1;
const DECK_PIECE_M = 12;
const DECK_THICKNESS = 1;
export const PARAPET_HEIGHT = 0.95;
const PARAPET_WIDTH = 0.3;
const OVER_BED_CM = RIVER_BANK_TOP_CM + 100;
const BRIDGE_PIECE_M = 3;
const SLAB_TOP = -0.05;
const PLANT_SPACING_M = 15;
const PLANT_CLEAR_M = 4;
const WATER_TILE_M = 12;
const ARC_CHORD_M = 1;
const ARC_OVERLAP_M = 0.05;
const ON_WALL_M = 0.01;
const GRAZE_CM = 50;
const MARGINAL_WALK_CM = streetHalfWidthsCm('P3').b - streetHalfWidthsCm('P3').c;

interface Vertex { readonly x: number; readonly y: number; readonly z: number }

export type RiverMaterial = 'water' | 'pilotGrass' | 'parkRock';

export interface RiverPoly { readonly material: RiverMaterial; readonly points: readonly Vertex[] }
export interface RiverWall { readonly x: number; readonly z: number; readonly length: number; readonly yaw: number }
export interface RiverPlant { readonly x: number; readonly y: number; readonly z: number; readonly tree: boolean; readonly look: number }
export interface RiverDeck { readonly x: number; readonly y: number; readonly pitch: number; readonly z: number; readonly length: number; readonly halfWidth: number; readonly yaw: number; readonly kind: 'slab' | 'rail' | 'gap'; readonly top?: number }

export interface RiverBed {
  readonly at: DistrictPoint;
  readonly box: DistrictBounds;
  readonly polys: readonly RiverPoly[];
  readonly walls: readonly RiverWall[];
  readonly plants: readonly RiverPlant[];
}

export interface RiverTile { readonly beds: readonly RiverBed[]; readonly decks: readonly RiverDeck[]; readonly spans: readonly RiverSpan[] }

type Level = (x: number, z: number) => number;

const NO_RIVER: RiverTile = { beds: [], decks: [], spans: [] };
const FLAT: Level = () => 0;
const PROBE: DeckSample = { y: 0, dy: 0, tx: 0, tz: 0 };

function yawOf(dx: number, dz: number): number {
  return Math.atan2(-dz, dx);
}

function bankY(d: number): number {
  const [first] = BANK_PROFILE;
  if (d >= first![0]) return first![1];
  for (let k = 1; k < BANK_PROFILE.length; k++) {
    const [d0, y0] = BANK_PROFILE[k - 1]!, [d1, y1] = BANK_PROFILE[k]!;
    if (d >= d1) return y0 + (y1 - y0) * (d0 - d) / (d0 - d1);
  }
  return WATER_Y;
}

function clipZ(points: readonly Vertex[], minZ: number, maxZ: number): Vertex[] {
  let clipped = [...points];
  for (const [bound, keep] of [[minZ, (v: Vertex): boolean => v.z >= minZ], [maxZ, (v: Vertex): boolean => v.z <= maxZ]] as const) {
    const next: Vertex[] = [];
    clipped.forEach((a, k) => {
      const b = clipped[(k + 1) % clipped.length]!;
      if (keep(a)) next.push(a);
      if (keep(a) === keep(b)) return;
      const t = (bound - a.z) / (b.z - a.z);
      next.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: bound });
    });
    clipped = next;
  }
  return clipped;
}

function profileQuads(a: DistrictPoint, b: DistrictPoint): RiverPoly[] {
  const strip = (material: RiverMaterial, s: number, d0: number, y0: number, d1: number, y1: number): RiverPoly => ({
    material, points: [{ x: a.x, y: y0, z: a.z + s * d0 }, { x: b.x, y: y0, z: b.z + s * d0 }, { x: b.x, y: y1, z: b.z + s * d1 }, { x: a.x, y: y1, z: a.z + s * d1 }],
  });
  const polys = [strip('water', 1, -WATER_EDGE_M, WATER_Y, WATER_EDGE_M, WATER_Y)];
  for (const s of [-1, 1]) {
    BANK_PROFILE.slice(1).forEach(([d1, y1], k) => {
      const [d0, y0] = BANK_PROFILE[k]!;
      polys.push(strip(k === 0 ? 'pilotGrass' : 'parkRock', s, d0, y0, d1, y1));
    });
  }
  return polys;
}

interface Footprint { readonly x: number; readonly z: number; readonly length: number; readonly halfWidth: number; readonly yaw: number }

function localFrame(f: Footprint, p: DistrictPoint): DistrictPoint {
  const ux = Math.cos(f.yaw), uz = -Math.sin(f.yaw);
  const dx = p.x - f.x, dz = p.z - f.z;
  return { x: dx * ux + dz * uz, z: -dx * uz + dz * ux };
}

function blockedRange(p: DistrictPoint, q: DistrictPoint, f: Footprint, grow: number): readonly [number, number] | null {
  const a = localFrame(f, p), b = localFrame(f, q);
  let t0 = 0, t1 = 1;
  for (const [from, to, half] of [[a.x, b.x, f.length / 2 + grow], [a.z, b.z, f.halfWidth + grow]] as const) {
    const delta = to - from;
    if (Math.abs(delta) < 1e-9) {
      if (Math.abs(from) > half) return null;
      continue;
    }
    const lo = (-half - from) / delta, hi = (half - from) / delta;
    t0 = Math.max(t0, Math.min(lo, hi));
    t1 = Math.min(t1, Math.max(lo, hi));
  }
  return t0 < t1 ? [t0, t1] : null;
}

function nearDeck(p: DistrictPoint, decks: readonly RiverDeck[], grow: number): boolean {
  return decks.some(deck => {
    const local = localFrame(deck, p);
    return Math.abs(local.x) <= deck.length / 2 + grow && Math.abs(local.z) <= deck.halfWidth + grow;
  });
}

function discRange(p: DistrictPoint, q: DistrictPoint, centre: DistrictPoint, radius: number): readonly [number, number] | null {
  const dx = q.x - p.x, dz = q.z - p.z, fx = p.x - centre.x, fz = p.z - centre.z;
  const a = dx * dx + dz * dz, b = 2 * (fx * dx + fz * dz), discriminant = b * b - 4 * a * (fx * fx + fz * fz - radius * radius);
  if (a < 1e-12 || discriminant <= 0) return null;
  const root = Math.sqrt(discriminant);
  const t0 = Math.max(0, (-b - root) / (2 * a)), t1 = Math.min(1, (-b + root) / (2 * a));
  return t0 < t1 ? [t0, t1] : null;
}

// Straight slab pieces leave a wedge on the outer side of every bend of the crossing, so the road is also blocked by a disc at each piece end.
function slabJoints(deck: RiverDeck): DistrictPoint[] {
  const dx = Math.cos(deck.yaw) * deck.length / 2, dz = -Math.sin(deck.yaw) * deck.length / 2;
  return [{ x: deck.x - dx, z: deck.z - dz }, { x: deck.x + dx, z: deck.z + dz }];
}

function wallsOf(p: DistrictPoint, q: DistrictPoint, decks: readonly RiverDeck[], rect: DistrictBounds): RiverWall[] {
  if ((p.z + q.z) / 2 < rect.minZ || (p.z + q.z) / 2 > rect.maxZ) return [];
  const blocked = decks.filter(deck => deck.kind !== 'rail').flatMap(deck => {
    const ranges = [blockedRange(p, q, deck, 0), ...(deck.kind === 'slab' ? slabJoints(deck).map(joint => discRange(p, q, joint, deck.halfWidth)) : [])];
    return ranges.filter((range): range is readonly [number, number] => range !== null);
  }).sort((u, v) => u[0] - v[0]);
  const length = Math.hypot(q.x - p.x, q.z - p.z);
  const free: [number, number][] = [];
  let cursor = 0;
  for (const [t0, t1] of blocked) {
    if (t0 > cursor) free.push([cursor, t0]);
    cursor = Math.max(cursor, t1);
  }
  if (cursor < 1) free.push([cursor, 1]);
  return free.filter(([t0, t1]) => (t1 - t0) * length >= MIN_WALL_M).map(([t0, t1]) => {
    const a = { x: p.x + (q.x - p.x) * t0, z: p.z + (q.z - p.z) * t0 }, b = { x: p.x + (q.x - p.x) * t1, z: p.z + (q.z - p.z) * t1 };
    return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, length: (t1 - t0) * length, yaw: yawOf(q.x - p.x, q.z - p.z) };
  });
}

function plantsOf(a: DistrictPoint, b: DistrictPoint, decks: readonly RiverDeck[], rect: DistrictBounds, index: number): RiverPlant[] {
  const count = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / PLANT_SPACING_M));
  const found: RiverPlant[] = [];
  for (const s of [-1, 1]) for (let k = 0; k < count; k++) {
    const t = (k + 0.5) / count;
    const look = hash2(index * 7 + k, s + 3);
    const d = 26 + 2 * look;
    const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t + s * d;
    if (z < rect.minZ || z > rect.maxZ || nearDeck({ x, z }, decks, PLANT_CLEAR_M)) continue;
    found.push({ x, y: bankY(d), z, tree: (index + k + (s > 0 ? 1 : 0)) % 3 === 0, look });
  }
  return found;
}

function boxOfPoints(points: readonly DistrictPoint[]): DistrictBounds {
  return {
    minX: Math.min(...points.map(p => p.x)), maxX: Math.max(...points.map(p => p.x)),
    minZ: Math.min(...points.map(p => p.z)), maxZ: Math.max(...points.map(p => p.z)),
  };
}

function bandRuns(line: readonly DistrictPoint[], margin: (p: DistrictPoint) => number): DistrictPoint[][] {
  const runs: DistrictPoint[][] = [];
  let run: DistrictPoint[] = [];
  line.forEach((p, k) => {
    const m = margin(p);
    if (k > 0) {
      const prev = line[k - 1]!, m0 = margin(prev);
      if ((m0 > 0) !== (m > 0)) {
        const t = m0 / (m0 - m);
        run.push({ x: prev.x + (p.x - prev.x) * t, z: prev.z + (p.z - prev.z) * t });
        if (m0 > 0) { runs.push(run); run = []; }
      }
    }
    if (m > 0) run.push(p);
  });
  if (run.length > 1) runs.push(run);
  return runs.filter(found => found.length > 1);
}

function piecesOf(run: readonly DistrictPoint[], halfWidth: number, kind: RiverDeck['kind'], grow: number, pieceM = DECK_PIECE_M, level: Level = FLAT): RiverDeck[] {
  const pieces: RiverDeck[] = [];
  const lifted = run.some(p => level(p.x, p.z) > 0);
  const push = (p: DistrictPoint, q: DistrictPoint): void => {
    const chord = Math.hypot(q.x - p.x, q.z - p.z), x = (p.x + q.x) / 2, z = (p.z + q.z) / 2;
    pieces.push({ x, y: level(x, z), pitch: Math.atan2(level(q.x, q.z) - level(p.x, p.z), chord), z, length: chord + grow, halfWidth, yaw: yawOf(q.x - p.x, q.z - p.z), kind });
  };
  for (let i = 0; i < run.length - 1;) {
    let j = i + 1;
    while (j < run.length - 1 && Math.hypot(run[j]!.x - run[i]!.x, run[j]!.z - run[i]!.z) < pieceM) j++;
    const p = run[i]!, q = run[j]!;
    i = j;
    if (!lifted) {
      push(p, q);
      continue;
    }
    const count = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / BRIDGE_PIECE_M);
    const at = (k: number): DistrictPoint => ({ x: p.x + (q.x - p.x) * k / count, z: p.z + (q.z - p.z) * k / count });
    for (let k = 0; k < count; k++) push(at(k), at(k + 1));
  }
  return pieces;
}

function sideLine(samples: readonly DistrictPoint[], lateral: number): DistrictPoint[] {
  return samples.map((p, k) => {
    const a = samples[Math.max(0, k - 1)]!, b = samples[Math.min(samples.length - 1, k + 1)]!;
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: p.x - lateral * (b.z - a.z) / length, z: p.z + lateral * (b.x - a.x) / length };
  });
}

const unit = (x: number, z: number): DistrictPoint => {
  const length = Math.hypot(x, z) || 1;
  return { x: x / length, z: z / length };
};

interface Corner { readonly rail: DistrictPoint[]; readonly arc: DistrictPoint[]; readonly gap: readonly [DistrictPoint, DistrictPoint] }

function roundEnd(run: readonly DistrictPoint[], side: number, along: (p: DistrictPoint) => DistrictPoint, radius: number): Corner | null {
  const c = run[run.length - 1]!;
  const inner = [...run].reverse().find(p => Math.hypot(p.x - c.x, p.z - c.z) >= 2);
  if (!inner) return null;
  const u = unit(inner.x - c.x, inner.z - c.z);
  const outward = { x: side * u.z, z: -side * u.x };
  const t = along(c);
  const w = t.x * outward.x + t.z * outward.z >= 0 ? t : { x: -t.x, z: -t.z };
  const theta = Math.acos(Math.max(-1, Math.min(1, u.x * w.x + u.z * w.z)));
  if (theta < 0.2 || theta > Math.PI - 0.2) return null;
  const reach = radius / Math.tan(theta / 2);
  const depth = (p: DistrictPoint): number => (p.x - c.x) * u.x + (p.z - c.z) * u.z;
  if (reach >= Math.max(...run.map(depth)) - 0.5) return null;
  const tu = { x: c.x + u.x * reach, z: c.z + u.z * reach }, tw = { x: c.x + w.x * reach, z: c.z + w.z * reach };
  const bisector = unit(u.x + w.x, u.z + w.z), far = radius / Math.sin(theta / 2);
  const o = { x: c.x + bisector.x * far, z: c.z + bisector.z * far };
  const a0 = Math.atan2(tu.z - o.z, tu.x - o.x);
  let sweep = Math.atan2(tw.z - o.z, tw.x - o.x) - a0;
  sweep = Math.atan2(Math.sin(sweep), Math.cos(sweep));
  const count = Math.max(2, Math.ceil(radius * Math.abs(sweep) / ARC_CHORD_M));
  const arc = Array.from({ length: count + 1 }, (_, k) => ({ x: o.x + radius * Math.cos(a0 + sweep * k / count), z: o.z + radius * Math.sin(a0 + sweep * k / count) }));
  return { rail: [...run.filter(p => depth(p) > reach + 1e-6), tu], arc, gap: [c, tw] };
}

function easedTop(from: number, t: number): number {
  return from + (WALL_HEIGHT - from) * t * t * (3 - 2 * t);
}

function dropPieces(arc: readonly DistrictPoint[], from: number): RiverDeck[] {
  const count = arc.length - 1;
  return piecesOf(arc, PARAPET_WIDTH / 2, 'rail', ARC_OVERLAP_M, 0).map((piece, k) => {
    const a = easedTop(from, k / count), b = easedTop(from, (k + 1) / count);
    return { ...piece, top: (a + b) / 2, pitch: Math.atan2(b - a, piece.length - ARC_OVERLAP_M) };
  });
}

function railPieces(run: readonly DistrictPoint[], side: number, onWall: (p: DistrictPoint) => boolean, along: (p: DistrictPoint) => DistrictPoint, radius: number, level: Level): RiverDeck[] {
  let rail = [...run];
  const extras: RiverDeck[] = [];
  for (const end of ['last', 'first'] as const) {
    const ordered = end === 'last' ? rail : [...rail].reverse();
    if (!onWall(ordered[ordered.length - 1]!)) continue;
    const corner = roundEnd(ordered, end === 'last' ? side : -side, along, radius);
    if (!corner) continue;
    rail = end === 'last' ? corner.rail : [...corner.rail].reverse();
    extras.push(...dropPieces(corner.arc, PARAPET_HEIGHT + level(corner.arc[0]!.x, corner.arc[0]!.z)));
    const [c, tw] = corner.gap;
    extras.push({ x: (c.x + tw.x) / 2, y: 0, pitch: 0, z: (c.z + tw.z) / 2, length: Math.hypot(tw.x - c.x, tw.z - c.z), halfWidth: 0.5, yaw: yawOf(tw.x - c.x, tw.z - c.z), kind: 'gap' });
  }
  return [...piecesOf(rail, PARAPET_WIDTH / 2, 'rail', 0, DECK_PIECE_M, level), ...extras];
}

function decksOf(seed: string, network: StreetNetwork, level: Level): RiverDeck[] {
  const offset = (p: DistrictPoint): number => p.z * 100 - riverCentreZ(seed, p.x * 100);
  const riverAlong = (p: DistrictPoint): DistrictPoint => unit(2, (riverCentreZ(seed, p.x * 100 + 100) - riverCentreZ(seed, p.x * 100 - 100)) / 100);
  const wallMargin = (p: DistrictPoint): number => WALL_OFFSET_M * 100 - Math.abs(offset(p));
  const onWall = (p: DistrictPoint): boolean => Math.abs(wallMargin(p)) < ON_WALL_M * 100;
  const near = riverNearEdges(seed, network);
  const decks: RiverDeck[] = [];
  for (const cls of new Set(near.map(edge => edge.class))) {
    const { b, c } = streetHalfWidthsCm(cls);
    const halfWidth = b / 100, reach = halfWidth - PARAPET_WIDTH / 2;
    const radius = blockFilletRadiusCm(b - c, MARGINAL_WALK_CM) / 100;
    for (const { points: samples } of strokeChains(network, near.filter(edge => edge.class === cls))) {
      // the crossing is oblique (down to 55°), so the slab runs past the bank by a half width to cover the whole road at the wall line
      for (const run of bandRuns(samples, p => OVER_BED_CM + halfWidth * 100 - Math.abs(offset(p)))) decks.push(...piecesOf(run, halfWidth, 'slab', 0.4, DECK_PIECE_M, level));
      for (const s of [-1, 1]) {
        for (const run of bandRuns(sideLine(samples, s * reach), wallMargin).filter(found => Math.max(...found.map(wallMargin)) >= GRAZE_CM)) decks.push(...railPieces(run, s, onWall, riverAlong, radius, level));
      }
    }
  }
  return decks;
}

export function riverTile(seed: string, rect: DistrictBounds, network: StreetNetwork, geometry: StreetGeometry): RiverTile {
  const { points, seamZCm } = worldRiver(seed);
  const seam = seamZCm / 100;
  if (seam < rect.minZ || seam > rect.maxZ || !network.edges.some(edge => edge.role === 'marginal')) return NO_RIVER;
  const spans = riverSpans(seed, network, geometry);
  const decks = decksOf(seed, network, (x, z) => (deckAt(spans, x, z, PROBE) ? PROBE.y : 0));
  const beds: RiverBed[] = [];
  for (let k = 0; k + 1 < points.length; k++) {
    const a = { x: points[k]!.x / 100, z: points[k]!.z / 100 }, b = { x: points[k + 1]!.x / 100, z: points[k + 1]!.z / 100 };
    if (a.x < rect.minX - 1e-6 || b.x > rect.maxX + 1e-6) continue;
    const polys = profileQuads(a, b)
      .map(({ material, points: ring }) => ({ material, points: clipZ(ring, rect.minZ, rect.maxZ) }))
      .filter(poly => poly.points.length >= 3);
    const walls = [-1, 1].flatMap(s => wallsOf({ x: a.x, z: a.z + s * WALL_OFFSET_M }, { x: b.x, z: b.z + s * WALL_OFFSET_M }, decks, rect));
    const plants = plantsOf(a, b, decks, rect, k);
    if (polys.length === 0 && walls.length === 0) continue;
    const box = boxOfPoints([...polys.flatMap(poly => poly.points), ...walls.map(wall => ({ x: wall.x, z: wall.z }))]);
    beds.push({ at: { x: (box.minX + box.maxX) / 2, z: (box.minZ + box.maxZ) / 2 }, box, polys, walls, plants });
  }
  return { beds, decks, spans };
}

export function riverGeometry(beds: readonly RiverBed[], origin: DistrictPoint, seed: string): ReadonlyMap<RiverMaterial, THREE.BufferGeometry> {
  const flow: number[] = [];
  const batches = new Map<RiverMaterial, { vertices: number[]; normals: number[]; uv: number[]; indices: number[] }>();
  for (const { polys } of beds) for (const { material, points } of polys) {
    const batch = batches.get(material) ?? { vertices: [], normals: [], uv: [], indices: [] };
    batches.set(material, batch);
    const a = new THREE.Vector3(points[0]!.x, points[0]!.y, points[0]!.z);
    const normal = new THREE.Vector3(points[1]!.x, points[1]!.y, points[1]!.z).sub(a).cross(new THREE.Vector3(points[2]!.x, points[2]!.y, points[2]!.z).sub(a));
    if (normal.lengthSq() < 1e-12) continue;
    normal.normalize();
    const flip = normal.y < 0;
    if (flip) normal.negate();
    const tile = material === 'water' ? WATER_TILE_M : PILOT_TILE_M[material] ?? 1;
    const start = batch.vertices.length / 3;
    for (const { x, y, z } of points) {
      batch.vertices.push(x - origin.x, y, z - origin.z);
      batch.normals.push(normal.x, normal.y, normal.z);
      batch.uv.push(x / tile, z / tile);
      if (material === 'water') {
        const dz = (riverCentreZ(seed,x*100+300)-riverCentreZ(seed,x*100-300))/600;
        const speed = .72/Math.hypot(1,dz);
        flow.push(speed,dz*speed);
      }
    }
    for (let i = 1; i < points.length - 1; i++) batch.indices.push(start, start + (flip ? i + 1 : i), start + (flip ? i : i + 1));
  }
  return new Map([...batches].filter(([, batch]) => batch.indices.length > 0).map(([material, batch]) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.vertices, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(batch.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(batch.uv, 2));
    if (material === 'water') geometry.setAttribute('waterFlow',new THREE.Float32BufferAttribute(flow,2));
    geometry.setIndex(batch.indices);
    return [material, geometry];
  }));
}

export function drawRiverBed(bk: Buckets, bed: RiverBed, origin: DistrictPoint): void {
  for (const wall of bed.walls) {
    const x = wall.x - origin.x, z = wall.z - origin.z;
    const body = WALL_HEIGHT - WALL_CAP - WALL_FOOT;
    bk.box('parkRock', x, WALL_FOOT + body / 2, z, wall.length, body, WALL_WIDTH, wall.yaw);
    bk.box('parkGravel', x, WALL_HEIGHT - WALL_CAP / 2, z, wall.length, WALL_CAP, WALL_WIDTH, wall.yaw);
    bk.solids.push({ x, z, hw: wall.length / 2, hd: WALL_WIDTH / 2, yaw: wall.yaw });
  }
  const remap = bk.remap;
  bk.remap = PILOT_REMAP;
  for (const plant of bed.plants) {
    const x = plant.x - origin.x, z = plant.z - origin.z, turn = plant.look * Math.PI * 2;
    if (plant.tree) {
      bk.tree(Math.floor(plant.look * 3), x, plant.y, z, 2.7, 3.3, 3.5, turn);
      bk.solid(x, z, 0.2, 0.2);
    } else {
      bk.bush(0, x, plant.y, z, 0.72, 1, 0.72, 0);
    }
  }
  bk.remap = remap;
}

function drawDroppingRail(bk: Buckets, deck: RiverDeck, top: number, x: number, z: number): void {
  const sin = Math.sin(deck.pitch), cos = Math.cos(deck.pitch), dx = Math.cos(deck.yaw), dz = -Math.sin(deck.yaw);
  const body = top - WALL_CAP - WALL_FOOT;
  const place = (depth: number): readonly [number, number, number] => [x + sin * depth * dx, top - cos * depth, z + sin * depth * dz];
  bk.tiltedBox('parkRock', ...place(WALL_CAP + body / 2), deck.length, body, PARAPET_WIDTH, deck.yaw, deck.pitch);
  bk.tiltedBox('parkGravel', ...place(WALL_CAP / 2), deck.length, WALL_CAP, PARAPET_WIDTH, deck.yaw, deck.pitch);
  bk.solids.push({ x, z, hw: deck.length / 2, hd: PARAPET_WIDTH / 2, yaw: deck.yaw });
}

export function drawRiverDeck(bk: Buckets, deck: RiverDeck, origin: DistrictPoint): void {
  const x = deck.x - origin.x, z = deck.z - origin.z;
  if (deck.kind === 'gap') return;
  if (deck.kind === 'slab') {
    bk.tiltedBox('parkRock', x, deck.y + SLAB_TOP - DECK_THICKNESS / 2, z, deck.length, DECK_THICKNESS, deck.halfWidth * 2, deck.yaw, deck.pitch);
    return;
  }
  if (deck.top !== undefined) {
    drawDroppingRail(bk, deck, deck.top, x, z);
    return;
  }
  const body = PARAPET_HEIGHT - WALL_CAP - SIDEWALK_H;
  bk.tiltedBox('parkRock', x, deck.y + SIDEWALK_H + body / 2, z, deck.length, body, PARAPET_WIDTH, deck.yaw, deck.pitch);
  bk.tiltedBox('parkGravel', x, deck.y + PARAPET_HEIGHT - WALL_CAP / 2, z, deck.length, WALL_CAP, PARAPET_WIDTH, deck.yaw, deck.pitch);
  bk.solids.push({ x, z, hw: deck.length / 2, hd: PARAPET_WIDTH / 2, yaw: deck.yaw });
}
