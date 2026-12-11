import { districtCellAt, freezeDistrict } from './organic-district-geometry';
import type { RegionCoord } from './regional-plan';
import { ROAD_PROFILES, roadCrossSection, type RoadProfileId } from './road-profile';
import { mulberry32 } from './utils';

export const STREET_NETWORK_VERSION = 'organic-street-network-v1';

export type StreetClass = 'P1' | 'P2' | 'P3' | 'P4';

export const STREET_CLASS_PROFILES: Readonly<Record<StreetClass, RoadProfileId>> = {
  P1: 'local-one-way-v3', P2: 'local-two-way-v3', P3: 'legacy-arterial-v1', P4: 'boulevard-v1',
};

export const STREET_SIDEWALK_OVERRIDE_CM: Readonly<Partial<Record<StreetClass, number>>> = { P3: 300 };

export interface StreetHalfWidths { readonly c: number; readonly b: number; readonly m: number }

const halfWidthCache = new Map<StreetClass, StreetHalfWidths>();

export function streetHalfWidthsCm(cls: StreetClass): StreetHalfWidths {
  const cached = halfWidthCache.get(cls);
  if (cached) return cached;
  const profile = STREET_CLASS_PROFILES[cls];
  const cross = roadCrossSection(profile);
  const c = Math.round(cross.carriagewayWidth * 50);
  const widths = {
    c,
    b: c + (STREET_SIDEWALK_OVERRIDE_CM[cls] ?? Math.round((cross.sidewalk?.width ?? 0) * 100)),
    m: Math.round((ROAD_PROFILES[profile].median?.width ?? 0) * 50),
  };
  halfWidthCache.set(cls, widths);
  return widths;
}

export type StreetRole = 'spine' | 'avenue' | 'marginal' | 'roundabout' | 'grid' | 'collector' | 'one-way-pair' | 'flyover';

export interface StreetPointCm { readonly x: number; readonly z: number }

export interface StreetNode extends StreetPointCm {
  readonly id: string;
  readonly kind: 'junction' | 'bend' | 'portal' | 'dead-end' | 'ring';
  readonly degree: number;
}

export interface StreetEdge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly class: StreetClass;
  readonly profile: RoadProfileId;
  readonly role: StreetRole;
  readonly strokeId: string;
  readonly sagittaCm: number;
  readonly oneWay: boolean;
  readonly lengthCm: number;
}

export interface StreetRoundabout { readonly center: StreetPointCm; readonly radiusCm: number; readonly nodeIds: readonly string[] }

export interface StreetNetwork {
  readonly version: typeof STREET_NETWORK_VERSION;
  readonly seed: string;
  readonly attempt: number;
  readonly halfExtentCm: StreetPointCm;
  readonly nodes: readonly StreetNode[];
  readonly edges: readonly StreetEdge[];
  readonly features: {
    readonly roundabout: StreetRoundabout;
    readonly roundabouts?: readonly StreetRoundabout[];
    readonly oneWayPair: readonly [string, string];
    readonly gridPatches: number;
    readonly collectors: number;
    readonly spineStrokeId: string;
    readonly avenueStrokeId: string;
  };
}

export type StreetNetworkResult =
  | { readonly status: 'ok'; readonly network: StreetNetwork }
  | { readonly status: 'malformed' }
  | { readonly status: 'no-fit'; readonly reason: string };

export interface StreetViolation {
  readonly kind: 'short-segment' | 'acute-angle' | 'crossing' | 'duplicate-node' | 'tight-radius' | 'kink'
    | 'disconnected' | 'one-way-dead-end' | 'non-integer' | 'corridor-clearance';
  readonly ids: readonly string[];
}

const MIN_SEGMENT_CM = 2000;
const MIN_ANGLE = 30 * Math.PI / 180;
const MAX_BEND = 20 * Math.PI / 180;
const MIN_RADIUS_CM: Readonly<Record<StreetClass, number>> = { P4: 12000, P3: 8000, P2: 4000, P1: 3000 };
const ROUNDABOUT_RADIUS_CM = 2400;
const HALF_X_CM = 24000;
const HALF_Z_CM = 18000;
export const STREET_HALF_EXTENT_CM: StreetPointCm = { x: HALF_X_CM, z: HALF_Z_CM };
export const STREET_BORDER_STUB_CM = 2000;
const MAX_ATTEMPTS = 8;
const COLLECTOR_VARIANTS = 4;
const MAX_RING_ARMS = 2;
const SHARED_NODE_RADIUS_CM = 50;
const FRAME_SNAP_CM = 400;
const ARM_NODE_MARGIN_CM = 100;
const MAX_REPAIR_PASSES = 40;
const SAMPLE_CHORD_CM = 200;
const TRIM_OVERSHOOT_CM = 300;
const STANDOFF_CM = 3500;
const MIN_CROSSING = 35 * Math.PI / 180;
const MARGINAL_MIN_CROSSING = 55 * Math.PI / 180;
const MARGINAL_BEND_CLEAR_CM = 3600;
const MAX_DESIGN_BEND = 17 * Math.PI / 180;
const COLLECTOR_EXTENSION = 25 * Math.PI / 180;
const DEG = Math.PI / 180;
const CLEARANCE_MARGIN_CM = 100;
const SEED_PATTERN = /^[0-9a-f]{32}$/;
const LOCAL_TILT = 4 * DEG;
const LOCAL_TILT_STEPS: readonly number[] = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8, 9, -9, 10, -10, 11, -11, 12, -12];
const LOCAL_TILT_STEP = 1.5 * DEG;
const LOCAL_TILT_LIMIT = 18 * DEG;
const LOCAL_MIN_CROSSING = 50 * DEG;
const LOCAL_NODE_GAP_CM = 2100;
const LOCAL_STUB_LENGTHS_CM: readonly number[] = [STREET_BORDER_STUB_CM, 3500, 5000];
const NO_ARMS: ArmBudget = { left: 0, nodes: [] };

const ROLE_CLASS: Readonly<Record<StreetRole, StreetClass>> = {
  spine: 'P4', avenue: 'P3', marginal: 'P3', roundabout: 'P2', grid: 'P2', collector: 'P2', 'one-way-pair': 'P1', flyover: 'P3',
};
const ROLE_RANK: Readonly<Record<StreetRole, number>> = {
  spine: 0, avenue: 1, marginal: 1, flyover: 1, roundabout: 2, 'one-way-pair': 3, collector: 4, grid: 5,
};
const ONE_WAY_ROLES: readonly StreetRole[] = ['roundabout', 'one-way-pair'];
const PROTECTED_RANK = ROLE_RANK['one-way-pair'];

type Point = StreetPointCm;
type Graph = Pick<StreetNetwork, 'nodes' | 'edges'>;
type Features = StreetNetwork['features'];

// Sagitta contract: s > 0 bulges to the LEFT of from->to, left = lateralRoadOffset(dir, -1) = (-dz, dx).
export interface Piece { readonly a: Point; readonly b: Point; readonly s: number }
interface Chain { readonly pieces: readonly Piece[]; readonly trimStartAt?: string; readonly trimEndAt?: string }
interface Stroke { readonly id: string; readonly role: StreetRole; readonly chains: readonly Chain[] }
interface RawEdge { readonly id: string; readonly strokeId: string; readonly role: StreetRole; readonly from: Point; readonly to: Point; readonly s: number; readonly radius: number; readonly sign: number }
interface PortalPlan { readonly contract: StreetBorderContract; readonly tilts: readonly number[] }
interface Layout { readonly strokes: readonly Stroke[]; readonly center: Point; readonly alternatives: ReadonlyMap<string, readonly Stroke[]>; readonly portals?: PortalPlan; readonly river?: StreetBorderRiver }
interface ArmBudget { left: number; nodes: Point[] }
interface Side { readonly angle: number; readonly trimAt?: string }
interface Arc { readonly center: Point; readonly radius: number; readonly start: number; readonly sweep: number }
interface Box { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }
interface Segment { readonly strokeId: string; readonly a: Point; readonly b: Point }
interface Hit { readonly param: number; readonly strokeId: string; readonly tangent: Point }
interface PortalState { readonly nodes: Point[]; readonly lines: Segment[] }
interface LocalPortal { readonly at: Point; readonly inward: Point }
interface Reach { readonly t: number; readonly trimAt?: string; readonly arm?: Point; readonly angle?: number }
interface Cone { readonly rs: Point; readonly ra: Point; readonly bisector: Point; readonly width: number }
interface Spine { readonly pieces: readonly Piece[]; readonly middle: number; readonly center: Point; readonly tangent: Point; readonly tCenter: number }
interface CrossEvent { readonly t: number; readonly point: Point; readonly other: string }
interface Item {
  readonly stroke: Stroke; readonly chain: Chain; readonly piece: Piece; readonly first: boolean; readonly last: boolean;
  readonly poly: readonly Point[]; readonly box: Box; readonly events: CrossEvent[];
}
interface Context {
  readonly nodes: ReadonlyMap<string, StreetNode>;
  readonly edges: readonly StreetEdge[];
  readonly pieces: ReadonlyMap<string, Piece>;
  readonly incident: ReadonlyMap<string, readonly StreetEdge[]>;
}

function dist(a: Point, b: Point): number { return Math.hypot(b.x - a.x, b.z - a.z); }
function along(origin: Point, direction: Point, t: number): Point { return { x: origin.x + direction.x * t, z: origin.z + direction.z * t }; }
function rounded(p: Point): Point { return { x: Math.round(p.x) || 0, z: Math.round(p.z) || 0 }; }
function sameCm(a: Point, b: Point): boolean { return a.x === b.x && a.z === b.z; }
function pointId(p: Point): string { return `n:${p.x}:${p.z}`; }
function unitOf(v: Point): Point { const n = Math.hypot(v.x, v.z); return { x: v.x / n, z: v.z / n }; }
function negated(v: Point): Point { return { x: -v.x || 0, z: -v.z || 0 }; }
function perpendicular(v: Point): Point { return { x: -v.z, z: v.x }; }
function rotated(v: Point, angle: number): Point {
  const c = Math.cos(angle), s = Math.sin(angle);
  return { x: v.x * c - v.z * s, z: v.x * s + v.z * c };
}
function angleBetween(a: Point, b: Point): number { return Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.z * b.z))); }
function uniform(rng: () => number, lo: number, hi: number): number { return lo + (hi - lo) * rng(); }

export function hashSeed(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

function frameLimit(origin: Point, direction: Point): number {
  const axis = (p: number, v: number, half: number): number =>
    v > 1e-12 ? (half - p) / v : v < -1e-12 ? (-half - p) / v : Infinity;
  return Math.min(axis(origin.x, direction.x, HALF_X_CM), axis(origin.z, direction.z, HALF_Z_CM));
}

function clampToFrame(p: Point): Point {
  return { x: Math.min(HALF_X_CM, Math.max(-HALF_X_CM, Math.round(p.x))) || 0, z: Math.min(HALF_Z_CM, Math.max(-HALF_Z_CM, Math.round(p.z))) || 0 };
}

function nearFrame(p: Point): boolean { return HALF_X_CM - Math.abs(p.x) < FRAME_SNAP_CM || HALF_Z_CM - Math.abs(p.z) < FRAME_SNAP_CM; }

function insideFrame(p: Point): boolean { return Math.abs(p.x) <= HALF_X_CM && Math.abs(p.z) <= HALF_Z_CM; }

export function pieceRadius({ a, b, s }: Piece): number {
  if (s === 0) return Infinity;
  const half = dist(a, b) / 2;
  return (half * half + s * s) / (2 * Math.abs(s));
}

export function sagittaFor(a: Point, b: Point, radius: number, sign: number): number {
  if (sign === 0) return 0;
  const half = dist(a, b) / 2;
  return sign * (radius - Math.sqrt(Math.max(0, radius * radius - half * half)));
}

function restitched(piece: Piece, a: Point, b: Point): Piece {
  return { a, b, s: Math.round(sagittaFor(a, b, pieceRadius(piece), Math.sign(piece.s))) || 0 };
}

function arcOf({ a, b, s }: Piece): Arc {
  const chord = dist(a, b);
  const half = chord / 2;
  const radius = (half * half + s * s) / (2 * Math.abs(s));
  const offset = s - Math.sign(s) * radius;
  const center = { x: (a.x + b.x) / 2 - (b.z - a.z) / chord * offset, z: (a.z + b.z) / 2 + (b.x - a.x) / chord * offset };
  return { center, radius, start: Math.atan2(a.z - center.z, a.x - center.x), sweep: -4 * Math.atan(s / half) };
}

function arcPoint(arc: Arc, t: number): Point {
  const angle = arc.start + arc.sweep * t;
  return { x: arc.center.x + arc.radius * Math.cos(angle), z: arc.center.z + arc.radius * Math.sin(angle) };
}

export function pointAt(piece: Piece, t: number): Point {
  if (piece.s === 0) return { x: piece.a.x + (piece.b.x - piece.a.x) * t, z: piece.a.z + (piece.b.z - piece.a.z) * t };
  return arcPoint(arcOf(piece), t);
}

export function travelAt(piece: Piece, t: number): Point {
  if (piece.s === 0) return unitOf({ x: piece.b.x - piece.a.x, z: piece.b.z - piece.a.z });
  const arc = arcOf(piece);
  const angle = arc.start + arc.sweep * t;
  const turn = Math.sign(arc.sweep);
  return { x: -Math.sin(angle) * turn, z: Math.cos(angle) * turn };
}

function sampleOf(piece: Piece, maxChord: number): readonly Point[] {
  if (piece.s === 0) return [piece.a, piece.b];
  const arc = arcOf(piece);
  const count = Math.max(2, Math.ceil(arc.radius * Math.abs(arc.sweep) / maxChord));
  return Array.from({ length: count + 1 }, (_, i) => i === 0 ? piece.a : i === count ? piece.b : arcPoint(arc, i / count));
}

function edgeSampleOf(piece: Piece, maxChord: number): readonly Point[] {
  if (piece.s !== 0) return sampleOf(piece, maxChord);
  const count = Math.max(1, Math.ceil(dist(piece.a, piece.b) / maxChord));
  return Array.from({ length: count + 1 }, (_, i) => i === 0 ? piece.a : i === count ? piece.b : pointAt(piece, i / count));
}

export function arcLengthCm(piece: Piece): number {
  const chord = dist(piece.a, piece.b);
  if (piece.s === 0) return Math.round(chord);
  return Math.round(pieceRadius(piece) * 4 * Math.atan(Math.abs(piece.s) / (chord / 2)));
}

function boxOf(points: readonly Point[]): Box {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return { minX, maxX, minZ, maxZ };
}

function boxesOverlap(a: Box, b: Box): boolean {
  return a.minX <= b.maxX + 1 && b.minX <= a.maxX + 1 && a.minZ <= b.maxZ + 1 && b.minZ <= a.maxZ + 1;
}

function segmentHit(p1: Point, p2: Point, q1: Point, q2: Point, inset: number): { readonly u: number; readonly v: number } | null {
  const rx = p2.x - p1.x, rz = p2.z - p1.z, sx = q2.x - q1.x, sz = q2.z - q1.z;
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const qx = q1.x - p1.x, qz = q1.z - p1.z;
  const u = (qx * sz - qz * sx) / den;
  const v = (qx * rz - qz * rx) / den;
  return u >= inset && u <= 1 - inset && v >= inset && v <= 1 - inset ? { u, v } : null;
}

const HIT_BOX_PAD_CM = 1;

interface Crossing { readonly ta: number; readonly tb: number; readonly point: Point }

function polylineCrossings(a: readonly Point[], b: readonly Point[], inset: number): Crossing[] {
  const found: Crossing[] = [];
  const low = { x: Math.min(...b.map(p => p.x)) - HIT_BOX_PAD_CM, z: Math.min(...b.map(p => p.z)) - HIT_BOX_PAD_CM };
  const high = { x: Math.max(...b.map(p => p.x)) + HIT_BOX_PAD_CM, z: Math.max(...b.map(p => p.z)) + HIT_BOX_PAD_CM };
  for (let i = 0; i < a.length - 1; i++) {
    const p = a[i]!, q = a[i + 1]!;
    if (Math.max(p.x, q.x) < low.x || Math.min(p.x, q.x) > high.x || Math.max(p.z, q.z) < low.z || Math.min(p.z, q.z) > high.z) continue;
    for (let j = 0; j < b.length - 1; j++) {
      const hit = segmentHit(a[i]!, a[i + 1]!, b[j]!, b[j + 1]!, inset);
      if (!hit) continue;
      found.push({ ta: (i + hit.u) / (a.length - 1), tb: (j + hit.v) / (b.length - 1), point: along(a[i]!, { x: a[i + 1]!.x - a[i]!.x, z: a[i + 1]!.z - a[i]!.z }, hit.u) });
    }
  }
  return found;
}

function sharedPoints(p: Piece, q: Piece): Point[] {
  return [p.a, p.b].filter(end => sameCm(end, q.a) || sameCm(end, q.b));
}

function crossingsAwayFrom(a: readonly Point[], b: readonly Point[], inset: number, shared: readonly Point[]): Crossing[] {
  return polylineCrossings(a, b, inset).filter(crossing => shared.every(node => dist(crossing.point, node) > SHARED_NODE_RADIUS_CM));
}

function planarize(strokes: readonly Stroke[]): RawEdge[] {
  const items: Item[] = strokes.flatMap(stroke => stroke.chains.flatMap(chain => chain.pieces.map((piece, index) => {
    const poly = sampleOf(piece, SAMPLE_CHORD_CM);
    return { stroke, chain, piece, first: index === 0, last: index === chain.pieces.length - 1, poly, box: boxOf(poly), events: [] };
  })));
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const p = items[i]!, q = items[j]!;
      if (p.stroke.id === q.stroke.id || !boxesOverlap(p.box, q.box)) continue;
      for (const crossing of crossingsAwayFrom(p.poly, q.poly, 0, sharedPoints(p.piece, q.piece))) {
        const point = rounded(crossing.point);
        p.events.push({ t: crossing.ta, point, other: q.stroke.id });
        q.events.push({ t: crossing.tb, point, other: p.stroke.id });
      }
    }
  }
  const counters = new Map<string, number>();
  return items.flatMap(item => splitItem(item, counters));
}

function splitItem(item: Item, counters: Map<string, number>): RawEdge[] {
  const { piece, chain, stroke } = item;
  let events = [...item.events].sort((p, q) => p.t - q.t);
  let start = piece.a;
  let end = piece.b;
  if (item.first && chain.trimStartAt !== undefined) {
    const cut = events.find(event => event.other === chain.trimStartAt);
    if (cut) { start = cut.point; events = events.filter(event => event.t > cut.t); }
  }
  if (item.last && chain.trimEndAt !== undefined) {
    const cut = [...events].reverse().find(event => event.other === chain.trimEndAt);
    if (cut) { end = cut.point; events = events.filter(event => event.t < cut.t); }
  }
  const points = [start];
  for (const event of events) if (!sameCm(points[points.length - 1]!, event.point) && !sameCm(event.point, end)) points.push(event.point);
  if (!sameCm(points[points.length - 1]!, end)) points.push(end);
  const radius = pieceRadius(piece);
  const sign = Math.sign(piece.s);
  return points.slice(1).map((to, i) => {
    const from = points[i]!;
    const index = counters.get(stroke.id) ?? 0;
    counters.set(stroke.id, index + 1);
    return { id: `${stroke.id}:${index}`, strokeId: stroke.id, role: stroke.role, from, to, s: Math.round(sagittaFor(from, to, radius, sign)) || 0, radius, sign };
  });
}

function degreeOf(edges: readonly RawEdge[]): Map<string, number> {
  const degree = new Map<string, number>();
  for (const edge of edges) for (const p of [edge.from, edge.to]) degree.set(pointId(p), (degree.get(pointId(p)) ?? 0) + 1);
  return degree;
}

function onFrame(p: Point): boolean { return Math.abs(p.x) === HALF_X_CM || Math.abs(p.z) === HALF_Z_CM; }

function isStub(edge: RawEdge, degree: ReadonlyMap<string, number>, sealed: boolean): boolean {
  if (ONE_WAY_ROLES.includes(edge.role)) return false;
  if (sealed) return [edge.from, edge.to].some(p => degree.get(pointId(p)) === 1 && !onFrame(p));
  if (dist(edge.from, edge.to) >= MIN_SEGMENT_CM) return false;
  return degree.get(pointId(edge.from)) === 1 || degree.get(pointId(edge.to)) === 1;
}

function exactPiece(edge: RawEdge): Piece {
  return { a: edge.from, b: edge.to, s: edge.sign === 0 ? 0 : edge.sign * sagittaFor(edge.from, edge.to, edge.radius, 1) };
}

function continues(a: RawEdge, b: RawEdge): boolean {
  if (a.strokeId !== b.strokeId || a.role === 'roundabout' || a.sign !== b.sign || onFrame(a.from) || onFrame(b.to)) return false;
  if (a.radius !== b.radius && Math.abs(a.radius - b.radius) > 0.01 * Math.min(a.radius, b.radius)) return false;
  return angleBetween(travelAt(exactPiece(a), 1), travelAt(exactPiece(b), 0)) < 0.5 * DEG;
}

function mergeSplits(edges: readonly RawEdge[]): RawEdge[] {
  const list = [...edges];
  for (let merged = true; merged;) {
    merged = false;
    const degree = degreeOf(list);
    for (let i = 0; i < list.length && !merged; i++) {
      const a = list[i]!, joint = pointId(a.to);
      if (degree.get(joint) !== 2) continue;
      const j = list.findIndex((b, k) => k !== i && pointId(b.from) === joint && continues(a, b));
      if (j < 0) continue;
      const b = list[j]!;
      const s = a.sign === 0 ? 0 : Math.round(sagittaFor(a.from, b.to, a.radius, a.sign)) || 0;
      list[i] = { ...a, to: b.to, s };
      list.splice(j, 1);
      merged = true;
    }
  }
  return list;
}

function spineComponent(edges: readonly RawEdge[]): RawEdge[] {
  const seed = edges.find(edge => edge.strokeId === 'spine');
  if (!seed) return [];
  const reached = new Set<string>([pointId(seed.from)]);
  for (let grown = true; grown;) {
    grown = false;
    for (const edge of edges) {
      const from = pointId(edge.from), to = pointId(edge.to);
      if (reached.has(from) === reached.has(to)) continue;
      reached.add(from).add(to);
      grown = true;
    }
  }
  return edges.filter(edge => reached.has(pointId(edge.from)));
}

function clean(edges: readonly RawEdge[], sealed: boolean): RawEdge[] {
  let kept = [...edges];
  for (;;) {
    const degree = degreeOf(kept);
    const next = kept.filter(edge => !isStub(edge, degree, sealed));
    if (next.length === kept.length) return spineComponent(sealed ? mergeSplits(next) : next);
    kept = next;
  }
}

function toGraph(edges: readonly RawEdge[]): Graph {
  const degree = degreeOf(edges);
  const points = new Map<string, Point>();
  const ring = new Set<string>();
  for (const edge of edges) for (const p of [edge.from, edge.to]) {
    points.set(pointId(p), p);
    if (edge.role === 'roundabout') ring.add(pointId(p));
  }
  const nodes: StreetNode[] = [...points].map(([id, p]) => {
    const count = degree.get(id) ?? 0;
    const border = Math.abs(p.x) === HALF_X_CM || Math.abs(p.z) === HALF_Z_CM;
    const kind: StreetNode['kind'] = ring.has(id) ? 'ring' : count >= 3 ? 'junction' : count === 1 ? (border ? 'portal' : 'dead-end') : 'bend';
    return { id, x: p.x, z: p.z, kind, degree: count };
  }).sort(byId);
  const out: StreetEdge[] = edges.map(edge => {
    const cls = ROLE_CLASS[edge.role];
    return {
      id: edge.id, from: pointId(edge.from), to: pointId(edge.to), class: cls, profile: STREET_CLASS_PROFILES[cls], role: edge.role,
      strokeId: edge.strokeId, sagittaCm: edge.s, oneWay: ONE_WAY_ROLES.includes(edge.role), lengthCm: arcLengthCm({ a: edge.from, b: edge.to, s: edge.s }),
    };
  }).sort(byId);
  return { nodes, edges: out };
}

function byId(a: { readonly id: string }, b: { readonly id: string }): number { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; }

function contextOf(graph: Graph): Context {
  const nodes = new Map(graph.nodes.map(node => [node.id, node] as const));
  const edges = graph.edges.filter(edge => nodes.has(edge.from) && nodes.has(edge.to));
  const pieces = new Map(edges.map(edge => [edge.id, { a: nodes.get(edge.from)!, b: nodes.get(edge.to)!, s: edge.sagittaCm }] as const));
  const incident = new Map<string, StreetEdge[]>();
  for (const edge of edges) for (const id of [edge.from, edge.to]) incident.set(id, [...(incident.get(id) ?? []), edge]);
  return { nodes, edges, pieces, incident };
}

function leavingTangent(piece: Piece, atStart: boolean): Point {
  return atStart ? travelAt(piece, 0) : negated(travelAt(piece, 1));
}

function nonIntegerViolations({ nodes, edges }: Graph): StreetViolation[] {
  const ids = [
    ...nodes.filter(node => !Number.isInteger(node.x) || !Number.isInteger(node.z)).map(node => node.id),
    ...edges.filter(edge => !Number.isInteger(edge.sagittaCm) || !Number.isInteger(edge.lengthCm)).map(edge => edge.id),
  ];
  return ids.length ? [{ kind: 'non-integer', ids }] : [];
}

function segmentViolations(ctx: Context): StreetViolation[] {
  return ctx.edges.filter(edge => dist(ctx.pieces.get(edge.id)!.a, ctx.pieces.get(edge.id)!.b) < MIN_SEGMENT_CM)
    .map(edge => ({ kind: 'short-segment', ids: [edge.id, edge.from, edge.to] }));
}

function duplicateViolations({ nodes }: Context): StreetViolation[] {
  const list = [...nodes.values()];
  const found: StreetViolation[] = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    if (dist(list[i]!, list[j]!) < MIN_SEGMENT_CM) found.push({ kind: 'duplicate-node', ids: [list[i]!.id, list[j]!.id] });
  }
  return found;
}

function angleViolations(ctx: Context): StreetViolation[] {
  const found: StreetViolation[] = [];
  for (const [nodeId, edges] of ctx.incident) {
    const tangents = edges.map(edge => leavingTangent(ctx.pieces.get(edge.id)!, edge.from === nodeId));
    for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
      if (angleBetween(tangents[i]!, tangents[j]!) < MIN_ANGLE) found.push({ kind: 'acute-angle', ids: [edges[i]!.id, edges[j]!.id] });
    }
  }
  return found;
}

function kinkViolations(ctx: Context): StreetViolation[] {
  const found: StreetViolation[] = [];
  for (const [nodeId, edges] of ctx.incident) {
    const [first, second] = edges;
    if (ctx.nodes.get(nodeId)?.kind !== 'bend' || edges.length !== 2 || first!.strokeId !== second!.strokeId) continue;
    const turn = Math.PI - angleBetween(leavingTangent(ctx.pieces.get(first!.id)!, first!.from === nodeId), leavingTangent(ctx.pieces.get(second!.id)!, second!.from === nodeId));
    if (turn > MAX_BEND) found.push({ kind: 'kink', ids: [nodeId] });
  }
  return found;
}

function radiusViolations(ctx: Context): StreetViolation[] {
  return ctx.edges.filter(edge => edge.role !== 'roundabout' && edge.sagittaCm !== 0 && pieceRadius(ctx.pieces.get(edge.id)!) < MIN_RADIUS_CM[edge.class])
    .map(edge => ({ kind: 'tight-radius', ids: [edge.id] }));
}

function crossingViolations(ctx: Context): StreetViolation[] {
  const shapes = ctx.edges.map(edge => { const poly = sampleOf(ctx.pieces.get(edge.id)!, SAMPLE_CHORD_CM); return { edge, poly, box: boxOf(poly) }; });
  const found: StreetViolation[] = [];
  for (let i = 0; i < shapes.length; i++) for (let j = i + 1; j < shapes.length; j++) {
    const p = shapes[i]!, q = shapes[j]!;
    if (!boxesOverlap(p.box, q.box)) continue;
    const shared = sharedPoints(ctx.pieces.get(p.edge.id)!, ctx.pieces.get(q.edge.id)!);
    if (crossingsAwayFrom(p.poly, q.poly, 1e-9, shared).length === 0) continue;
    found.push({ kind: 'crossing', ids: [p.edge.id, q.edge.id] });
  }
  return found;
}

function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return dist(p, { x: a.x + dx * t, z: a.z + dz * t });
}

function polylineDistance(a: readonly Point[], b: readonly Point[]): number {
  let best = Infinity;
  for (const [from, to] of [[a, b], [b, a]] as const) {
    for (const p of from) for (let j = 0; j < to.length - 1; j++) best = Math.min(best, segmentDistance(p, to[j]!, to[j + 1]!));
  }
  return best;
}

function clearanceViolations(ctx: Context): StreetViolation[] {
  const neighbours = new Map<string, Set<string>>();
  for (const edge of ctx.edges) {
    neighbours.set(edge.from, (neighbours.get(edge.from) ?? new Set<string>()).add(edge.to));
    neighbours.set(edge.to, (neighbours.get(edge.to) ?? new Set<string>()).add(edge.from));
  }
  const zone = new Set<string>();
  for (const node of ctx.nodes.values()) if (node.kind === 'ring') for (const id of [node.id, ...(neighbours.get(node.id) ?? [])]) zone.add(id);
  const ring = [...ctx.nodes.values()].filter(node => node.kind === 'ring');
  const center = { x: ring.reduce((sum, node) => sum + node.x, 0) / (ring.length || 1), z: ring.reduce((sum, node) => sum + node.z, 0) / (ring.length || 1) };
  const zoneRadius = Math.max(0, ...[...zone].map(id => dist(ctx.nodes.get(id)!, center)));
  const inZone = (edge: StreetEdge): boolean => zone.has(edge.from) || zone.has(edge.to);
  const outsideZone = (poly: readonly Point[]): readonly Point[] => poly.filter(point => dist(point, center) > zoneRadius);
  const adjacent = (p: StreetEdge, q: StreetEdge): boolean =>
    [p.from, p.to].some(a => [q.from, q.to].some(b => a === b || neighbours.get(a)?.has(b)));
  const shapes = ctx.edges.map(edge => {
    const poly = withFrameExtension(sampleOf(ctx.pieces.get(edge.id)!, SAMPLE_CHORD_CM), edge, ctx);
    return { edge, poly, box: boxOf(poly), reach: streetHalfWidthsCm(edge.class).b };
  });
  const found: StreetViolation[] = [];
  for (let i = 0; i < shapes.length; i++) for (let j = i + 1; j < shapes.length; j++) {
    const p = shapes[i]!, q = shapes[j]!;
    const need = p.reach + q.reach + CLEARANCE_MARGIN_CM;
    if (adjacent(p.edge, q.edge) || !boxesOverlap(inflated(p.box, need), q.box)) continue;
    const pair = inZone(p.edge) && inZone(q.edge);
    const a = pair ? outsideZone(p.poly) : p.poly, b = pair ? outsideZone(q.poly) : q.poly;
    if (a.length < 2 || b.length < 2) continue;
    if (polylineDistance(a, b) < need) found.push({ kind: 'corridor-clearance', ids: [p.edge.id, q.edge.id] });
  }
  for (const shape of shapes) for (const id of [shape.edge.from, shape.edge.to]) {
    const node = ctx.nodes.get(id)!;
    if (node.kind !== 'portal') continue;
    const first = id === shape.edge.from;
    const dir = unitOf(first ? { x: shape.poly[0]!.x - shape.poly[1]!.x, z: shape.poly[0]!.z - shape.poly[1]!.z } : { x: shape.poly[shape.poly.length - 1]!.x - shape.poly[shape.poly.length - 2]!.x, z: shape.poly[shape.poly.length - 1]!.z - shape.poly[shape.poly.length - 2]!.z });
    const normalIsX = Math.abs(node.x) === HALF_X_CM;
    const spread = shape.reach / Math.max(0.2, Math.abs(normalIsX ? dir.x : dir.z));
    const toCorner = normalIsX ? HALF_Z_CM - Math.abs(node.z) : HALF_X_CM - Math.abs(node.x);
    if (toCorner < spread + CLEARANCE_MARGIN_CM) found.push({ kind: 'corridor-clearance', ids: [id, shape.edge.id] });
  }
  for (const [id, edges] of ctx.incident) {
    const node = ctx.nodes.get(id)!;
    const need = Math.max(...edges.map(edge => streetHalfWidthsCm(edge.class).b)) + CLEARANCE_MARGIN_CM;
    if (node.kind !== 'portal' && Math.min(HALF_X_CM - Math.abs(node.x), HALF_Z_CM - Math.abs(node.z)) < need) found.push({ kind: 'corridor-clearance', ids: [id, ...edges.map(edge => edge.id)] });
  }
  return found;
}

function withFrameExtension(poly: readonly Point[], edge: StreetEdge, ctx: Context): readonly Point[] {
  const reach = streetHalfWidthsCm(edge.class).b;
  const extend = (end: Point, prev: Point, id: string): Point[] => {
    const node = ctx.nodes.get(id);
    if (node?.kind !== 'portal') return [];
    const dir = unitOf({ x: end.x - prev.x, z: end.z - prev.z });
    const normalIsX = Math.abs(node.x) === HALF_X_CM;
    const cosine = Math.max(0.2, Math.abs(normalIsX ? dir.x : dir.z));
    return [along(end, dir, reach * Math.sqrt(1 - cosine * cosine) / cosine)];
  };
  const head = extend(poly[0]!, poly[1]!, edge.from);
  const tail = extend(poly[poly.length - 1]!, poly[poly.length - 2]!, edge.to);
  return [...head.reverse(), ...poly, ...tail];
}

function inflated(box: Box, by: number): Box {
  return { minX: box.minX - by, maxX: box.maxX + by, minZ: box.minZ - by, maxZ: box.maxZ + by };
}

function flyoverEnds(ctx: Context): readonly string[] {
  return [...ctx.incident].filter(([, edges]) => edges.length === 1 && edges[0]!.role === 'flyover').map(([id]) => id);
}

function reachableFrom(start: string, ctx: Context, forward: boolean | null): Set<string> {
  const seen = new Set<string>([start]);
  const queue = [start];
  const ends = flyoverEnds(ctx);
  const visit = (next: string): void => {
    if (seen.has(next)) return;
    seen.add(next);
    queue.push(next);
  };
  while (queue.length) {
    const id = queue.pop()!;
    if (ends.includes(id)) ends.forEach(visit);
    for (const edge of ctx.incident.get(id) ?? []) {
      const usable = forward === null || !edge.oneWay || (forward ? edge.from === id : edge.to === id);
      if (usable) visit(edge.from === id ? edge.to : edge.from);
    }
  }
  return seen;
}

function connectivityViolations(ctx: Context): StreetViolation[] {
  const first = [...ctx.nodes.keys()][0];
  if (first === undefined) return [];
  const undirected = reachableFrom(first, ctx, null);
  const lost = (reached: ReadonlySet<string>): string[] => [...ctx.nodes.keys()].filter(id => !reached.has(id));
  const unreached = undirected.size < ctx.nodes.size ? lost(undirected)
    : lost(reachableFrom(first, ctx, true)).concat(lost(reachableFrom(first, ctx, false)));
  return unreached.length ? [{ kind: 'disconnected', ids: [...new Set(unreached)] }] : [];
}

function oneWayViolations(ctx: Context): StreetViolation[] {
  const dead = (id: string): boolean => (ctx.incident.get(id)?.length ?? 0) === 1;
  return ctx.edges.filter(edge => edge.oneWay && (dead(edge.from) || dead(edge.to))).map(edge => ({ kind: 'one-way-dead-end', ids: [edge.id] }));
}

function validateGraph(graph: Graph): StreetViolation[] {
  const ctx = contextOf(graph);
  return [
    ...nonIntegerViolations(graph), ...segmentViolations(ctx), ...duplicateViolations(ctx), ...angleViolations(ctx),
    ...kinkViolations(ctx), ...radiusViolations(ctx), ...crossingViolations(ctx), ...connectivityViolations(ctx), ...oneWayViolations(ctx),
    ...clearanceViolations(ctx),
  ];
}

export function validateStreetNetwork(network: StreetNetwork): readonly StreetViolation[] {
  return validateGraph(network);
}

function pieceFor(network: StreetNetwork, edge: StreetEdge): Piece | null {
  const a = network.nodes.find(node => node.id === edge.from);
  const b = network.nodes.find(node => node.id === edge.to);
  return a && b ? { a: { x: a.x, z: a.z }, b: { x: b.x, z: b.z }, s: edge.sagittaCm } : null;
}

export function streetEdgeSamples(network: StreetNetwork, edge: StreetEdge, maxChordCm = SAMPLE_CHORD_CM): readonly StreetPointCm[] {
  const piece = pieceFor(network, edge);
  return piece ? edgeSampleOf(piece, maxChordCm) : [];
}

export function streetEdgeOwnerCell(network: StreetNetwork, edge: StreetEdge): RegionCoord {
  const piece = pieceFor(network, edge);
  if (!piece) throw new Error(`street edge ${edge.id} references unknown nodes`);
  const middle = pointAt(piece, 0.5);
  return districtCellAt({ x: middle.x / 100, z: middle.z / 100 });
}

function crossingAngle(a: Point, b: Point): number { return Math.acos(Math.min(1, Math.abs(a.x * b.x + a.z * b.z))); }

function segmentsOf(strokes: readonly Stroke[]): Segment[] {
  return strokes.flatMap(stroke => stroke.chains.flatMap(chain => chain.pieces.flatMap(piece => {
    const poly = sampleOf(piece, SAMPLE_CHORD_CM);
    return poly.slice(1).map((b, i) => ({ strokeId: stroke.id, a: poly[i]!, b }));
  })));
}

function firstHit(samples: readonly Point[], allMajors: readonly Segment[]): Hit | null {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of samples) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  const majors = allMajors.filter(({ a, b }) => Math.max(a.x, b.x) + HIT_BOX_PAD_CM >= minX && Math.min(a.x, b.x) - HIT_BOX_PAD_CM <= maxX
    && Math.max(a.z, b.z) + HIT_BOX_PAD_CM >= minZ && Math.min(a.z, b.z) - HIT_BOX_PAD_CM <= maxZ);
  let best: Hit | null = null;
  for (let i = 0; i < samples.length - 1; i++) {
    const p = samples[i]!, q = samples[i + 1]!;
    const lowX = Math.min(p.x, q.x) - HIT_BOX_PAD_CM, highX = Math.max(p.x, q.x) + HIT_BOX_PAD_CM;
    const lowZ = Math.min(p.z, q.z) - HIT_BOX_PAD_CM, highZ = Math.max(p.z, q.z) + HIT_BOX_PAD_CM;
    for (const major of majors) {
      const { a, b } = major;
      if (Math.max(a.x, b.x) < lowX || Math.min(a.x, b.x) > highX || Math.max(a.z, b.z) < lowZ || Math.min(a.z, b.z) > highZ) continue;
      const hit = segmentHit(p, q, a, b, 0);
      if (!hit || (best && i + hit.u >= best.param)) continue;
      best = { param: i + hit.u, strokeId: major.strokeId, tangent: unitOf({ x: b.x - a.x, z: b.z - a.z }) };
    }
  }
  return best;
}

function minCrossing(strokeId: string): number { return strokeId === 'marginal' ? MARGINAL_MIN_CROSSING : MIN_CROSSING; }

function ringArm(origin: Point, direction: Point, distance: number, hit: Hit, arms: ArmBudget | undefined): Point | null {
  if (!arms || arms.left <= 0 || crossingAngle(direction, hit.tangent) < MIN_CROSSING) return null;
  const point = rounded(along(origin, direction, distance));
  return arms.nodes.every(node => dist(node, point) >= MIN_SEGMENT_CM + ARM_NODE_MARGIN_CM) ? point : null;
}

function reach(origin: Point, direction: Point, limit: number, majors: readonly Segment[], standoff: boolean, arms?: ArmBudget, sealed = false): Reach | null {
  const frame = frameLimit(origin, direction);
  const span = limit >= frame || nearFrame(along(origin, direction, limit)) ? frame : limit;
  const hit = firstHit([origin, along(origin, direction, span)], majors);
  if (!hit) return sealed && span === frame ? { t: Math.max(0, frame - STANDOFF_CM) } : { t: span };
  const distance = hit.param * span;
  const arm = hit.strokeId === 'ring' ? ringArm(origin, direction, distance, hit, arms) : null;
  if (arm) return { t: distance + TRIM_OVERSHOOT_CM, trimAt: 'ring', arm };
  const angle = crossingAngle(direction, hit.tangent);
  if (hit.strokeId !== 'ring' && angle >= minCrossing(hit.strokeId)) return { t: distance + TRIM_OVERSHOOT_CM, trimAt: hit.strokeId, angle };
  return standoff ? { t: Math.max(0, distance - STANDOFF_CM) } : null;
}

function straightStroke(id: string, role: StreetRole, mid: Point, direction: Point, back: Reach, ahead: Reach): Stroke {
  const a = clampToFrame(along(mid, direction, -back.t));
  const b = clampToFrame(along(mid, direction, ahead.t));
  return { id, role, chains: [{ pieces: [{ a, b, s: 0 }], trimStartAt: back.trimAt, trimEndAt: ahead.trimAt }] };
}

function inCone(v: Point, cone: Cone): boolean {
  const det = cone.rs.x * cone.ra.z - cone.rs.z * cone.ra.x;
  return (v.x * cone.ra.z - v.z * cone.ra.x) / det > 0 && (cone.rs.x * v.z - cone.rs.z * v.x) / det > 0;
}

function conesOf(tangent: Point, avenue: Point): Cone[] {
  return [1, -1].flatMap(s1 => [1, -1].map(s2 => {
    const rs = { x: tangent.x * s1, z: tangent.z * s1 }, ra = { x: avenue.x * s2, z: avenue.z * s2 };
    return { rs, ra, bisector: unitOf({ x: rs.x + ra.x, z: rs.z + ra.z }), width: angleBetween(rs, ra) };
  })).sort((p, q) => p.width - q.width);
}

function crossingParam(f: (t: number) => number, positiveAt: number, negativeAt: number): number {
  let lo = positiveAt, hi = negativeAt;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

function spinePiece(a: Point, b: Point, rho: number, sign: number): Piece {
  const radius = Math.max(25000, rho * dist(a, b));
  return { a, b, s: Math.round(sagittaFor(a, b, radius, sign)) || 0 };
}

function maxDeflection(pieces: readonly Piece[]): number {
  return Math.max(...pieces.slice(1).map((piece, i) => angleBetween(travelAt(pieces[i]!, 1), travelAt(piece, 0))));
}

function buildSpine(rng: () => number, contract?: StreetBorderContract): Spine | null {
  const drawn = uniform(rng, -20, 20) * DEG;
  const theta = contract ? Math.atan2(contract.east - contract.west, 2 * HALF_X_CM) : drawn;
  const base = contract ? { x: 0, z: (contract.west + contract.east) / 2 } : { x: 0, z: 0 };
  const axis = { x: Math.cos(theta), z: Math.sin(theta) };
  const offsetAxis = perpendicular(axis);
  const reachU = HALF_X_CM / Math.cos(theta);
  const uCenter = uniform(rng, -3000, 3000);
  const uWest = uCenter - uniform(rng, 17000, 18000);
  const uEast = uCenter + uniform(rng, 17000, 18000);
  const fourSegments = rng() < 0.5;
  const westFirst = rng() < 0.5;
  const laterals = Array.from({ length: 3 }, () => uniform(rng, -3000, 3000));
  const rhos = Array.from({ length: 5 }, () => uniform(rng, 4, 8));
  const signs = Array.from({ length: 5 }, () => rng() < 0.5 ? 1 : -1);
  const westSpan = uWest + reachU, eastSpan = reachU - uEast;
  const sides = westFirst ? ['west', 'east'] : ['east', 'west'];
  const far = fourSegments ? sides.find(side => (side === 'west' ? westSpan : eastSpan) >= 11000) : undefined;
  const stations = [
    { u: -reachU, w: 0 },
    ...(far === 'west' ? [{ u: (uWest - reachU) / 2, w: laterals[2]! }] : []),
    { u: uWest, w: laterals[0]! }, { u: uEast, w: laterals[1]! },
    ...(far === 'east' ? [{ u: (uEast + reachU) / 2, w: laterals[2]! }] : []),
    { u: reachU, w: 0 },
  ];
  const middle = far === 'west' ? 2 : 1;
  for (const scale of [1, 0.6, 0.36, 0.2, 0]) {
    const points = stations.map((station, i) => i === 0 || i === stations.length - 1
      ? contractEnd(contract, Math.sign(station.u), theta)
      : rounded(along(along(base, axis, station.u), offsetAxis, station.w * scale)));
    const last = points.length - 1;
    const stubs = contract ? [{ x: -HALF_X_CM + STREET_BORDER_STUB_CM, z: contract.west }, { x: HALF_X_CM - STREET_BORDER_STUB_CM, z: contract.east }] : null;
    const interior = stubs ? [stubs[0]!, ...points.slice(1, last), stubs[1]!] : points;
    const curved = interior.slice(1).map((b, i) => spinePiece(interior[i]!, b, i === middle ? rhos[i]! * 1.5 : rhos[i]!, signs[i]!));
    const pieces = stubs ? [{ a: points[0]!, b: stubs[0]!, s: 0 }, ...curved, { a: stubs[1]!, b: points[last]!, s: 0 }] : curved;
    const at = stubs ? middle + 1 : middle;
    if (maxDeflection(pieces) > MAX_DESIGN_BEND) continue;
    const tCenter = contract ? avenueCrossing(pieces[at]!, contract) : (uCenter - uWest) / (uEast - uWest);
    if (tCenter === null) continue;
    return { pieces, middle: at, center: rounded(pointAt(pieces[at]!, tCenter)), tangent: travelAt(pieces[at]!, tCenter), tCenter };
  }
  return null;
}

function contractEnd(contract: StreetBorderContract | undefined, side: number, theta: number): Point {
  if (!contract) return { x: side * HALF_X_CM, z: Math.round(side * HALF_X_CM * Math.tan(theta)) || 0 };
  return { x: side * HALF_X_CM, z: side < 0 ? contract.west : contract.east };
}

function avenueStubs(contract: StreetBorderContract): readonly [Point, Point] {
  return [{ x: contract.north, z: -HALF_Z_CM + STREET_BORDER_STUB_CM }, { x: contract.south, z: HALF_Z_CM - STREET_BORDER_STUB_CM }];
}

function avenueCrossing(piece: Piece, contract: StreetBorderContract): number | null {
  const [n, s] = avenueStubs(contract);
  const side = (t: number): number => {
    const p = pointAt(piece, t);
    return (s.x - n.x) * (p.z - n.z) - (s.z - n.z) * (p.x - n.x);
  };
  const start = side(0), end = side(1);
  if (start === 0 || end === 0 || Math.sign(start) === Math.sign(end)) return null;
  return start > 0 ? crossingParam(side, 0, 1) : crossingParam(side, 1, 0);
}

function buildAxisStrokes(rng: () => number, spine: Spine, contract?: StreetBorderContract): { readonly strokes: readonly Stroke[]; readonly avenue: Point; readonly ringNodes: readonly Point[] } | string {
  const { center, tangent, pieces, middle, tCenter } = spine;
  const alpha = (rng() < 0.5 ? uniform(rng, 55, 75) : uniform(rng, 105, 125)) * DEG;
  const stubs = contract ? avenueStubs(contract) : null;
  const avenue = stubs ? unitOf({ x: stubs[1].x - stubs[0].x, z: stubs[1].z - stubs[0].z }) : rotated(tangent, alpha);
  const mid = pieces[middle]!;
  const circle = (t: number): number => dist(pointAt(mid, t), center) - ROUNDABOUT_RADIUS_CM;
  const west = rounded(pointAt(mid, crossingParam(circle, 0, tCenter)));
  const east = rounded(pointAt(mid, crossingParam(circle, 1, tCenter)));
  const ringNeg = rounded(along(center, avenue, -ROUNDABOUT_RADIUS_CM)), ringPos = rounded(along(center, avenue, ROUNDABOUT_RADIUS_CM));
  const ringPoints = [west, east, ringNeg, ringPos].sort((p, q) => Math.atan2(p.z - center.z, p.x - center.x) - Math.atan2(q.z - center.z, q.x - center.x));
  const ringPieces = ringPoints.map((a, i) => {
    const b = ringPoints[(i + 1) % 4]!;
    return { a, b, s: Math.round(sagittaFor(a, b, ROUNDABOUT_RADIUS_CM, -1)) || 0 };
  });
  if (ringPieces.some(piece => dist(piece.a, piece.b) < MIN_SEGMENT_CM)) return 'ring-arc-too-short';
  const farNeg = clampToFrame(along(center, avenue, -frameLimit(center, negated(avenue))));
  const farPos = clampToFrame(along(center, avenue, frameLimit(center, avenue)));
  const strokes: Stroke[] = [
    { id: 'spine', role: 'spine', chains: [
      { pieces: [...pieces.slice(0, middle), restitched(mid, mid.a, west)] },
      { pieces: [restitched(mid, east, mid.b), ...pieces.slice(middle + 1)] },
    ] },
    { id: 'avenue', role: 'avenue', chains: stubs && contract ? [
      { pieces: [{ a: { x: contract.north, z: -HALF_Z_CM }, b: stubs[0], s: 0 }, { a: stubs[0], b: ringNeg, s: 0 }] },
      { pieces: [{ a: ringPos, b: stubs[1], s: 0 }, { a: stubs[1], b: { x: contract.south, z: HALF_Z_CM }, s: 0 }] },
    ] : [{ pieces: [{ a: farNeg, b: ringNeg, s: 0 }] }, { pieces: [{ a: ringPos, b: farPos, s: 0 }] }] },
    { id: 'ring', role: 'roundabout', chains: [{ pieces: ringPieces }] },
  ];
  return { strokes, avenue, ringNodes: ringPoints };
}

function collectorSide(origin: Point, radius: number, base: number, sign: number, nominal: number, majors: readonly Segment[], sealed: boolean): Side {
  const step = SAMPLE_CHORD_CM / radius;
  const limit = nominal + COLLECTOR_EXTENSION;
  const pointAtAngle = (angle: number): Point => ({ x: origin.x + radius * Math.cos(base + sign * angle), z: origin.z + radius * Math.sin(base + sign * angle) });
  const samples: Point[] = [];
  let framed = false;
  for (let k = 0; k * step <= limit; k++) {
    const p = pointAtAngle(k * step);
    if (!insideFrame(p)) { framed = true; break; }
    samples.push(p);
  }
  const hit = firstHit(samples, majors);
  if (hit && hit.param * step <= limit) {
    const at = Math.floor(hit.param);
    const direction = unitOf({ x: samples[at + 1]!.x - samples[at]!.x, z: samples[at + 1]!.z - samples[at]!.z });
    if (hit.strokeId === 'marginal' && crossingAngle(direction, hit.tangent) < MARGINAL_MIN_CROSSING) return { angle: Math.max(0, hit.param * step - STANDOFF_CM / radius) };
    return { angle: hit.param * step + TRIM_OVERSHOOT_CM / radius, trimAt: hit.strokeId };
  }
  const open = (samples.length - 1) * step;
  if (!framed) return { angle: Math.min(nominal, open) };
  if (sealed) return { angle: Math.max(0, Math.min(nominal, open - STANDOFF_CM / radius)) };
  let lo = open, hi = open + step;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    if (insideFrame(pointAtAngle(mid))) lo = mid; else hi = mid;
  }
  return hi <= nominal + FRAME_SNAP_CM / radius ? { angle: hi + 0.5 / radius } : { angle: Math.min(nominal, open) };
}

function buildCollector(rng: () => number, center: Point, cone: Cone, majors: readonly Segment[], index: number, variant: boolean, sealed: boolean): Stroke {
  const origin = { x: center.x + uniform(rng, -600, 600), z: center.z + uniform(rng, -600, 600) };
  const wanted = variant ? uniform(rng, 9000, 19000) : uniform(rng, 13400, 13900);
  const nominal = uniform(rng, 30, 55) * DEG;
  const base = Math.atan2(cone.bisector.z, cone.bisector.x) + (variant ? uniform(rng, -12, 12) * DEG : 0);
  const radius = Math.min(wanted, frameLimit(origin, { x: Math.cos(base), z: Math.sin(base) }) - 2 * SAMPLE_CHORD_CM);
  const sides = [-1, 1].map(sign => collectorSide(origin, radius, base, sign, nominal, majors, sealed));
  const at = (angle: number): Point => clampToFrame({ x: origin.x + radius * Math.cos(angle), z: origin.z + radius * Math.sin(angle) });
  const a = at(base - sides[0]!.angle), b = at(base + sides[1]!.angle);
  const piece = { a, b, s: Math.round(sagittaFor(a, b, radius, -1)) || 0 };
  return { id: `collector${index}`, role: 'collector', chains: [{ pieces: [piece], trimStartAt: sides[0]!.trimAt, trimEndAt: sides[1]!.trimAt }] };
}

function circularDistance(x: number, y: number): number {
  const d = (((x - y) % 90) + 90) % 90;
  return Math.min(d, 90 - d);
}

function pickPhi(rng: () => number, taken: readonly number[], axes: readonly number[]): number {
  let phi = uniform(rng, 0, 90);
  for (let tries = 0; tries < 24; tries++) {
    const fine = axes.every(axis => circularDistance(phi, axis) >= 14) && taken.every(other => circularDistance(phi, other) >= 10);
    if (fine) break;
    phi = uniform(rng, 0, 90);
  }
  return phi;
}

function buildPatch(rng: () => number, index: number, cone: Cone, center: Point, majors: readonly Segment[], taken: number[], axes: readonly number[], arms: ArmBudget, sealed: boolean): Stroke[] {
  const spacing = uniform(rng, 5500, 8000);
  const lineCounts = [2 + Math.floor(rng() * 3), 2 + Math.floor(rng() * 3)] as const;
  const distance = uniform(rng, 11000, 16000);
  const phi = pickPhi(rng, taken, axes);
  taken.push(phi);
  let origin = along(center, cone.bisector, distance);
  for (let i = 1; i < 10 && (Math.abs(origin.x) > HALF_X_CM - 3000 || Math.abs(origin.z) > HALF_Z_CM - 3000); i++) origin = along(center, cone.bisector, distance * Math.pow(0.9, i));
  const radius = (Math.max(...lineCounts) - 1) / 2 * spacing + 0.9 * spacing;
  const dirU = { x: Math.cos(phi * DEG), z: Math.sin(phi * DEG) };
  const lattice = [{ tag: 'u', dir: dirU, count: lineCounts[0] }, { tag: 'v', dir: perpendicular(dirU), count: lineCounts[1] }];
  return lattice.flatMap(({ tag, dir, count }) => Array.from({ length: count }, (_, i) => {
    const offset = (i - (count - 1) / 2) * spacing;
    const mid = along(origin, perpendicular(dir), offset);
    if (!inCone({ x: mid.x - center.x, z: mid.z - center.z }, cone)) return null;
    const limit = Math.sqrt(Math.max(0, radius * radius - offset * offset));
    const back = reach(mid, negated(dir), limit, majors, true, arms, sealed);
    const ahead = reach(mid, dir, limit, majors, true, back?.arm ? { left: arms.left - 1, nodes: [...arms.nodes, back.arm] } : arms, sealed);
    if (!back || !ahead || back.t + ahead.t < MIN_SEGMENT_CM) return null;
    for (const arm of [back.arm, ahead.arm]) if (arm) { arms.left--; arms.nodes.push(arm); }
    return straightStroke(`grid${index}-${tag}${i}`, 'grid', mid, dir, back, ahead);
  }).filter((stroke): stroke is Stroke => stroke !== null));
}

function localPortals(contract: StreetBorderContract): LocalPortal[] {
  const { west, east, north, south } = contract.locals ?? { west: [], east: [], north: [], south: [] };
  return [
    ...west.map(z => ({ at: { x: -HALF_X_CM, z }, inward: { x: 1, z: 0 } })),
    ...east.map(z => ({ at: { x: HALF_X_CM, z }, inward: { x: -1, z: 0 } })),
    ...north.map(x => ({ at: { x, z: -HALF_Z_CM }, inward: { x: 0, z: 1 } })),
    ...south.map(x => ({ at: { x, z: HALF_Z_CM }, inward: { x: 0, z: -1 } })),
  ];
}

function crossingNodes(start: Point, end: Point, placed: readonly Segment[]): Point[] {
  const crossings = placed.map(line => segmentHit(start, end, line.a, line.b, 0)).map(hit => hit ? along(start, { x: end.x - start.x, z: end.z - start.z }, hit.u) : null);
  return crossings.filter((point): point is Point => point !== null);
}

function spaced(points: readonly Point[], taken: readonly Point[]): boolean {
  return points.every((p, i) => taken.every(t => dist(p, t) >= LOCAL_NODE_GAP_CM) && points.every((q, j) => j <= i || dist(p, q) >= LOCAL_NODE_GAP_CM));
}

function portalLine(index: number, tilt: number, portal: LocalPortal, majors: readonly Segment[], state: PortalState): Stroke | null {
  for (const length of LOCAL_STUB_LENGTHS_CM) {
    const stub = rounded(along(portal.at, portal.inward, length));
    if (majors.some(segment => segmentHit(portal.at, stub, segment.a, segment.b, 0))) return null;
    for (const step of LOCAL_TILT_STEPS) {
      const angle = tilt + step * LOCAL_TILT_STEP;
      if (Math.abs(angle) > LOCAL_TILT_LIMIT) continue;
      const dir = rotated(portal.inward, angle);
      const ahead = reach(stub, dir, Infinity, majors, false, NO_ARMS, true);
      if (!ahead?.trimAt || ahead.angle! < LOCAL_MIN_CROSSING) continue;
      const end = rounded(along(stub, dir, ahead.t));
      const nodes = [stub, along(stub, dir, ahead.t - TRIM_OVERSHOOT_CM), ...crossingNodes(stub, end, state.lines)];
      if (!spaced(nodes, state.nodes)) continue;
      const id = `lp${index}`;
      state.nodes.push(...nodes);
      state.lines.push({ strokeId: id, a: stub, b: end });
      return { id, role: 'grid', chains: [{ pieces: [{ a: portal.at, b: stub, s: 0 }, { a: stub, b: end, s: 0 }], trimEndAt: ahead.trimAt }] };
    }
  }
  return null;
}

function stubBlockers(contract: StreetBorderContract, base: readonly Stroke[]): ReadonlySet<string> {
  const segments = segmentsOf(base.filter(stroke => stroke.id.startsWith('grid')));
  const found = new Set<string>();
  for (const portal of localPortals(contract)) {
    const stub = rounded(along(portal.at, portal.inward, LOCAL_STUB_LENGTHS_CM[LOCAL_STUB_LENGTHS_CM.length - 1]!));
    for (const segment of segments) if (segmentHit(portal.at, stub, segment.a, segment.b, 0)) found.add(segment.strokeId);
  }
  return found;
}

function withPortalLines(plan: PortalPlan, all: readonly Stroke[], banned: ReadonlySet<string>): Stroke[] {
  const blocked = stubBlockers(plan.contract, all);
  const open = all.filter(stroke => !blocked.has(stroke.id));
  const raw = clean(planarize(open), true);
  const alive = new Set(raw.map(edge => edge.strokeId));
  const base = open.filter(stroke => alive.has(stroke.id));
  const degree = degreeOf(raw);
  const state: PortalState = { nodes: raw.flatMap(edge => [edge.from, edge.to]).filter(p => degree.get(pointId(p))! > 1 || onFrame(p)), lines: [] };
  const majors = segmentsOf(base);
  const lines = localPortals(plan.contract).flatMap((portal, index) => banned.has(`lp${index}`) ? [] : portalLine(index, plan.tilts[index]!, portal, majors, state) ?? []);
  return [...base, ...lines];
}

function buildPair(rng: () => number, cone: Cone, center: Point, majors: readonly Segment[]): Stroke[] | null {
  const base = uniform(rng, 5800, 6400), gap = uniform(rng, 3000, 3600);
  const direction = perpendicular(cone.bisector);
  const reaches = [base - gap / 2, base + gap / 2].map(distance => {
    const mid = along(center, cone.bisector, distance);
    return { mid, back: reach(mid, negated(direction), Infinity, majors, false), ahead: reach(mid, direction, Infinity, majors, false) };
  });
  if (reaches.some(({ back, ahead }) => !back?.trimAt || !ahead?.trimAt)) return null;
  const [first, second] = reaches;
  const forward = straightStroke('pair0', 'one-way-pair', first!.mid, direction, first!.back!, first!.ahead!);
  const reverse = straightStroke('pair1', 'one-way-pair', second!.mid, negated(direction), second!.ahead!, second!.back!);
  return [forward, reverse];
}

function marginalStroke({ marginal }: StreetBorderRiver): Stroke {
  return { id: 'marginal', role: 'marginal', chains: [{ pieces: marginal.slice(1).map((b, i) => ({ a: marginal[i]!, b, s: 0 })) }] };
}

function riverCentreAt({ centre }: StreetBorderRiver, x: number): number {
  const next = centre.findIndex(p => p.x > x);
  const k = next < 0 ? centre.length - 2 : Math.max(0, next - 1);
  const a = centre[k]!, b = centre[k + 1]!;
  return a.z + (b.z - a.z) * (x - a.x) / (b.x - a.x);
}

function absorbMarginalBends(edges: readonly RawEdge[]): RawEdge[] {
  const list = [...edges];
  for (let merged = true; merged;) {
    merged = false;
    const degree = degreeOf(list);
    for (let i = 0; i < list.length && !merged; i++) {
      const a = list[i]!;
      if (a.role !== 'marginal' || dist(a.from, a.to) >= MARGINAL_BEND_CLEAR_CM || onFrame(a.from) || onFrame(a.to)) continue;
      const bend = (p: Point): boolean => degree.get(pointId(p)) === 2 && !onFrame(p);
      const before = bend(a.from) ? list.findIndex(b => b.role === 'marginal' && sameCm(b.to, a.from)) : -1;
      const after = bend(a.to) ? list.findIndex(b => b.role === 'marginal' && sameCm(b.from, a.to)) : -1;
      if (before >= 0) list[before] = { ...list[before]!, to: a.to };
      else if (after >= 0) list[after] = { ...list[after]!, from: a.from };
      else continue;
      list.splice(i, 1);
      merged = true;
    }
  }
  return list;
}

function outsideBand(edges: readonly RawEdge[], river: StreetBorderRiver | undefined): RawEdge[] {
  if (!river) return [...edges];
  const kept = edges.filter(edge => edge.role === 'avenue' || edge.role === 'marginal'
    || Math.abs((edge.from.z + edge.to.z) / 2 - riverCentreAt(river, (edge.from.x + edge.to.x) / 2)) >= river.bandHalfCm);
  return absorbMarginalBends(kept);
}

function buildLayout(rng: () => number, contract?: StreetBorderContract, fillRng?: () => number): Layout | string {
  const sealed = contract !== undefined;
  const spine = buildSpine(rng, contract);
  if (!spine) return 'spine-bend';
  const axis = buildAxisStrokes(rng, spine, contract);
  if (typeof axis === 'string') return axis;
  const cones = conesOf(spine.tangent, axis.avenue);
  const pairIndex = rng() < 0.5 ? 0 : 1;
  const pairCone = cones[pairIndex]!;
  const opposite = cones[1 - pairIndex]!;
  const rest = cones.filter(cone => cone !== pairCone).map(cone => ({ cone, key: rng() })).sort((p, q) => p.key - q.key).map(entry => entry.cone);
  const wantSecondCollector = rng() < 0.85;
  const patchCones = wantSecondCollector ? rest.filter(cone => cone !== opposite) : rest;
  const freeCones = wantSecondCollector ? [pairCone, opposite] : [pairCone];
  const marginal = contract?.river ? [marginalStroke(contract.river)] : [];
  const axisMajors = segmentsOf([...axis.strokes, ...marginal]);
  const collectors = freeCones.map((cone, index) => buildCollector(rng, spine.center, cone, axisMajors, index, false, sealed));
  const majors = [...axisMajors, ...segmentsOf(collectors)];
  const axes = [Math.atan2(spine.tangent.z, spine.tangent.x) / DEG, Math.atan2(axis.avenue.z, axis.avenue.x) / DEG];
  const taken: number[] = [];
  const arms: ArmBudget = { left: MAX_RING_ARMS, nodes: [...axis.ringNodes] };
  const grid = patchCones.flatMap((cone, index) => buildPatch(rng, index, cone, spine.center, majors, taken, axes, arms, sealed));
  const pair = buildPair(rng, pairCone, spine.center, majors);
  if (!pair) return 'pair-unbounded';
  const base = [...axis.strokes, ...marginal, ...grid, ...collectors, ...pair];
  const alternatives = new Map(collectors.map((collector, index) => [collector.id,
    Array.from({ length: COLLECTOR_VARIANTS }, () => buildCollector(rng, spine.center, freeCones[index]!, axisMajors, index, true, sealed))] as const));
  const portals = fillRng && contract ? { contract, tilts: localPortals(contract).map(() => uniform(fillRng, -LOCAL_TILT, LOCAL_TILT)) } : undefined;
  return { strokes: base, center: spine.center, alternatives, portals, river: contract?.river };
}

function involvedStrokes(graph: Graph, violation: StreetViolation): Set<string> {
  const ids = new Set(violation.ids);
  const found = new Set<string>();
  for (const edge of graph.edges) if (ids.has(edge.id) || ids.has(edge.from) || ids.has(edge.to)) found.add(edge.strokeId);
  return found;
}

function lowestPriority(strokes: readonly Stroke[], involved: ReadonlySet<string>): Stroke | null {
  let victim: Stroke | null = null;
  for (const stroke of strokes) {
    if (!involved.has(stroke.id) || (victim && ROLE_RANK[stroke.role] < ROLE_RANK[victim.role])) continue;
    victim = stroke;
  }
  return victim;
}

function featuresOf(graph: Graph, center: Point): Features | null {
  const ring = graph.nodes.filter(node => node.kind === 'ring');
  const gridEdges = new Map<string, number>();
  for (const edge of graph.edges) if (edge.role === 'grid' && edge.strokeId.startsWith('grid')) gridEdges.set(edge.strokeId.split('-')[0]!, (gridEdges.get(edge.strokeId.split('-')[0]!) ?? 0) + 1);
  const gridPatches = [...gridEdges.values()].filter(count => count >= 2).length;
  const collectors = new Set(graph.edges.filter(edge => edge.role === 'collector').map(edge => edge.strokeId)).size;
  const has = (id: string): boolean => graph.edges.some(edge => edge.strokeId === id);
  const ringEdges = graph.edges.filter(edge => edge.role === 'roundabout').length;
  const ringSound = ring.length >= 4 && ringEdges === ring.length && ring.every(node => node.degree >= 3);
  if (!has('spine') || !has('avenue') || !ringSound || !has('pair0') || !has('pair1') || gridPatches < 1 || collectors < 1) return null;
  return {
    roundabout: { center, radiusCm: ROUNDABOUT_RADIUS_CM, nodeIds: ring.map(node => node.id) },
    oneWayPair: ['pair0', 'pair1'], gridPatches, collectors, spineStrokeId: 'spine', avenueStrokeId: 'avenue',
  };
}

function resolveLayout(layout: Layout, seed: string, attempt: number, sealed = false): StreetNetwork | string {
  let core = layout.strokes;
  const banned = new Set<string>();
  const used = new Map<string, number>();
  for (let pass = 0; pass < MAX_REPAIR_PASSES; pass++) {
    const strokes = layout.portals ? withPortalLines(layout.portals, core, banned) : core;
    const graph = toGraph(clean(outsideBand(planarize(strokes), layout.river), sealed));
    const violations = validateGraph(graph);
    if (violations.length === 0) {
      const features = featuresOf(graph, layout.center);
      if (!features) return 'features-missing';
      return { version: STREET_NETWORK_VERSION, seed, attempt, halfExtentCm: { x: HALF_X_CM, z: HALF_Z_CM }, ...graph, features };
    }
    const dropped = new Set<string>();
    const swapped = new Map<string, Stroke>();
    for (const violation of violations) {
      const victim = lowestPriority(strokes, involvedStrokes(graph, violation));
      if (!victim || swapped.has(victim.id)) continue;
      if (ROLE_RANK[victim.role] <= PROTECTED_RANK) return `unfixable ${violation.kind} on ${victim.id}`;
      const variant = layout.alternatives.get(victim.id)?.[used.get(victim.id) ?? 0];
      if (!variant || dropped.has(victim.id)) { dropped.add(victim.id); continue; }
      used.set(victim.id, (used.get(victim.id) ?? 0) + 1);
      swapped.set(victim.id, variant);
    }
    if (dropped.size === 0 && swapped.size === 0) return 'repair-stalled';
    for (const id of dropped) banned.add(id);
    core = core.filter(stroke => !dropped.has(stroke.id)).map(stroke => swapped.get(stroke.id) ?? stroke);
  }
  return 'repair-limit';
}

export interface StreetBorderLocals { readonly west: readonly number[]; readonly east: readonly number[]; readonly north: readonly number[]; readonly south: readonly number[] }

export interface StreetBorderRiver { readonly marginal: readonly StreetPointCm[]; readonly centre: readonly StreetPointCm[]; readonly bandHalfCm: number }

export interface StreetBorderContract { readonly west: number; readonly east: number; readonly north: number; readonly south: number; readonly locals?: StreetBorderLocals; readonly river?: StreetBorderRiver }

export function generateStreetNetwork(seed: string, contract?: StreetBorderContract): StreetNetworkResult {
  if (typeof seed !== 'string' || !SEED_PATTERN.test(seed)) return { status: 'malformed' };
  let reason = 'no attempt';
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const fillRng = contract ? mulberry32(hashSeed(`${STREET_NETWORK_VERSION}/${seed}/${attempt}/fill`)) : undefined;
    const layout = buildLayout(mulberry32(hashSeed(`${STREET_NETWORK_VERSION}/${seed}/${attempt}`)), contract, fillRng);
    const outcome = typeof layout === 'string' ? layout : resolveLayout(layout, seed, attempt, contract !== undefined);
    if (typeof outcome !== 'string') return { status: 'ok', network: freezeDistrict(outcome) };
    reason = `attempt ${attempt}: ${outcome}`;
  }
  return { status: 'no-fit', reason };
}
