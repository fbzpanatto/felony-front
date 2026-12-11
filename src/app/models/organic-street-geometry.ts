import { freezeDistrict } from './organic-district-geometry';
import { streetHalfWidthsCm, type StreetClass, type StreetEdge, type StreetNetwork, type StreetNode, type StreetPointCm } from './organic-street-network';

export const STREET_GEOMETRY_VERSION = 'organic-street-geometry-v1';

export type StreetSurfaceKind = 'carriageway' | 'median' | 'sidewalk' | 'junction' | 'corner' | 'island' | 'cap';

export interface StreetSurface {
  readonly id: string;
  readonly kind: StreetSurfaceKind;
  readonly ownerId: string;
  readonly outer: readonly StreetPointCm[];
  readonly holes: readonly (readonly StreetPointCm[])[];
}

export interface StreetMouth {
  readonly edgeId: string;
  readonly end: 'from' | 'to';
  readonly trimCm: number;
  readonly points: readonly StreetPointCm[];
}

export interface StreetJunction {
  readonly id: string;
  readonly nodeIds: readonly string[];
  readonly internalEdgeIds: readonly string[];
  readonly kind: 'single' | 'bend' | 'roundabout' | 'cluster';
  readonly mouths: readonly StreetMouth[];
}

export interface FaceSource {
  readonly kind: 'edge' | 'corner' | 'frame' | 'cap';
  readonly edgeId?: string;
  readonly side?: 'left' | 'right';
  readonly junctionId?: string;
}

export interface FaceRun {
  readonly from: number;
  readonly to: number;
  readonly source: FaceSource;
}

export interface BlockFace {
  readonly id: string;
  readonly outer: readonly StreetPointCm[];
  readonly area2: number;
  readonly runs: readonly FaceRun[];
}

export interface StreetCurb {
  readonly ownerId: string;
  readonly points: readonly StreetPointCm[];
}

export interface StreetGeometry {
  readonly version: typeof STREET_GEOMETRY_VERSION;
  readonly seed: string;
  readonly surfaces: readonly StreetSurface[];
  readonly curbs: readonly StreetCurb[];
  readonly junctions: readonly StreetJunction[];
  readonly faces: readonly BlockFace[];
}

export type StreetGeometryResult = StreetGeometry | { readonly status: 'no-fit'; readonly reason: string };

export interface GeometryViolation {
  readonly kind: 'strip-overlap' | 'mouth-gap' | 'offset-self-intersect' | 'face-not-simple' | 'face-overlap'
    | 'area-mismatch' | 'non-integer' | 'unresolvable-junction';
  readonly ids: readonly string[];
}

type Pt = StreetPointCm;
type Level = 'curb' | 'back';
type End = 'from' | 'to';

interface Section { readonly c: number; readonly b: number; readonly m: number; readonly offsets: readonly number[] }
interface LineCurve { readonly kind: 'line'; readonly p0: Pt; readonly dir: Pt; readonly length: number }
interface CircleCurve { readonly kind: 'circle'; readonly center: Pt; readonly rho: number; readonly tau: number; readonly theta0: number; readonly length: number }
type Curve = LineCurve | CircleCurve;
type Geo = { readonly kind: 'line'; readonly p: Pt; readonly dir: Pt } | { readonly kind: 'circle'; readonly c: Pt; readonly r: number };
interface EdgeInfo { readonly edge: StreetEdge; readonly section: Section; readonly curve: Curve }

interface Half {
  readonly info: EdgeInfo;
  readonly end: End;
  readonly node: string;
  readonly other: string;
  readonly sigma: 1 | -1;
  readonly angle: number;
  readonly key: string;
  readonly external: boolean;
}

interface Item {
  readonly info: EdgeInfo;
  readonly reversed: boolean;
  readonly side: 1 | -1;
  readonly start: string;
  readonly end: string;
  readonly arm: End | null;
}

interface Joint { readonly pts: Pt[]; readonly uA: number; readonly uB: number }
interface Solved { readonly items: readonly Item[]; readonly joints: readonly Joint[] }
interface Gap { readonly from: Half; readonly to: Half; readonly curb: Solved; readonly back: Solved }
interface Hole { readonly curb: Solved; readonly back: Solved | null }

interface Solution {
  readonly id: string;
  readonly kind: StreetJunction['kind'];
  readonly nodeIds: readonly string[];
  readonly internalEdgeIds: readonly string[];
  readonly gaps: readonly Gap[];
  readonly holes: readonly Hole[];
  readonly trims: ReadonlyMap<string, number>;
  readonly arms: ReadonlyMap<string, Half>;
}

interface Context {
  readonly network: StreetNetwork;
  readonly nodes: ReadonlyMap<string, StreetNode>;
  readonly infos: ReadonlyMap<string, EdgeInfo>;
  readonly incident: ReadonlyMap<string, readonly StreetEdge[]>;
  readonly allRings: boolean;
}

export interface StreetGeometryOptions {
  readonly centreCm?: StreetPointCm;
  readonly allRings?: boolean;
}

const ORIGIN: StreetPointCm = { x: 0, z: 0 };

interface Cut { readonly us: readonly number[]; readonly points: readonly Pt[] }

interface Seg { readonly a: Pt; readonly b: Pt; readonly source: FaceSource }

const CURB_FILLET_CM = 600;
const FILLET_REFERENCE_WALK_CM = 220;
const MIN_FILLET_CM = 100;
const CHORD_CM = 100;
const GRID_CHORD_CM = 200;
// A flyover dead end sits 2 m beyond the spine sidewalk plus the cap radius; a deeper square corner would reach back into the spine strip.
const SQUARE_CAP_CM = 700;
const MERGE_MARGIN_CM = 100;
const MIN_ARC_MARGIN_CM = 100;
const MAX_REACH_CM = 15000;
const SIN_TOL = Math.sin(0.5 * Math.PI / 180);
const COS_STRAIGHT = Math.cos(0.5 * Math.PI / 180);
const TWO_PI = Math.PI * 2;
const GRID_CELL_CM = 1000;
const NEAR_CM = 3;

const sectionCache = new Map<StreetClass, Section>();

function sectionOf(cls: StreetClass): Section {
  const cached = sectionCache.get(cls);
  if (cached) return cached;
  const { c, b, m } = streetHalfWidthsCm(cls);
  const section: Section = { c, b, m, offsets: m > 0 ? [b, c, m, -m, -c, -b] : [b, c, -c, -b] };
  sectionCache.set(cls, section);
  return section;
}

function rnd(p: Pt): Pt { return { x: Math.round(p.x) || 0, z: Math.round(p.z) || 0 }; }
function sameCm(a: Pt, b: Pt): boolean { return a.x === b.x && a.z === b.z; }
function dist(a: Pt, b: Pt): number { return Math.hypot(b.x - a.x, b.z - a.z); }
function wrapPi(a: number): number {
  const w = ((a + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
  return w === -Math.PI ? Math.PI : w;
}
function wrap2Pi(a: number): number { return ((a % TWO_PI) + TWO_PI) % TWO_PI; }
function keyOf(p: Pt): string { return `${p.x},${p.z}`; }

function dedupe(points: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of points) if (out.length === 0 || !sameCm(out[out.length - 1]!, p)) out.push(p);
  while (out.length > 1 && sameCm(out[0]!, out[out.length - 1]!)) out.pop();
  return out;
}

function curveOf(a: Pt, b: Pt, s: number): Curve {
  const chord = dist(a, b);
  if (s === 0) return { kind: 'line', p0: a, dir: { x: (b.x - a.x) / chord, z: (b.z - a.z) / chord }, length: chord };
  const half = chord / 2;
  const rho = (half * half + s * s) / (2 * Math.abs(s));
  const offset = s - Math.sign(s) * rho;
  const center = { x: (a.x + b.x) / 2 - (b.z - a.z) / chord * offset, z: (a.z + b.z) / 2 + (b.x - a.x) / chord * offset };
  const sweep = -4 * Math.atan(s / half);
  return { kind: 'circle', center, rho, tau: Math.sign(sweep), theta0: Math.atan2(a.z - center.z, a.x - center.x), length: rho * Math.abs(sweep) };
}

function pointAt(curve: Curve, d: number, u: number): Pt {
  if (curve.kind === 'line') return { x: curve.p0.x + curve.dir.x * u - curve.dir.z * d, z: curve.p0.z + curve.dir.z * u + curve.dir.x * d };
  const angle = curve.theta0 + curve.tau * u / curve.rho;
  const r = curve.rho - curve.tau * d;
  return { x: curve.center.x + r * Math.cos(angle), z: curve.center.z + r * Math.sin(angle) };
}

export function streetEdgeFrame(from: StreetPointCm, to: StreetPointCm, sagittaCm: number) {
  const curve = curveOf(from, to, sagittaCm);
  return { lengthCm: curve.length, at: (alongCm: number, rightCm: number): StreetPointCm => pointAt(curve, -rightCm, alongCm) };
}

function tangentAt(curve: Curve, u: number): Pt {
  if (curve.kind === 'line') return curve.dir;
  const angle = curve.theta0 + curve.tau * u / curve.rho;
  return { x: -curve.tau * Math.sin(angle), z: curve.tau * Math.cos(angle) };
}

function footU(curve: Curve, q: Pt): number {
  if (curve.kind === 'line') return (q.x - curve.p0.x) * curve.dir.x + (q.z - curve.p0.z) * curve.dir.z;
  return wrapPi(curve.tau * (Math.atan2(q.z - curve.center.z, q.x - curve.center.x) - curve.theta0)) * curve.rho;
}

function geoOf(curve: Curve, d: number): Geo | null {
  if (curve.kind === 'line') return { kind: 'line', p: { x: curve.p0.x - curve.dir.z * d, z: curve.p0.z + curve.dir.x * d }, dir: curve.dir };
  const r = curve.rho - curve.tau * d;
  return r > 1e-6 ? { kind: 'circle', c: curve.center, r } : null;
}

function intersect(a: Geo, b: Geo): Pt[] {
  if (a.kind === 'line' && b.kind === 'line') {
    const det = a.dir.x * b.dir.z - a.dir.z * b.dir.x;
    if (Math.abs(det) < 1e-9) return [];
    const t = ((b.p.x - a.p.x) * b.dir.z - (b.p.z - a.p.z) * b.dir.x) / det;
    return [{ x: a.p.x + a.dir.x * t, z: a.p.z + a.dir.z * t }];
  }
  if (a.kind === 'circle' && b.kind === 'line') return intersect(b, a);
  if (a.kind === 'line' && b.kind === 'circle') {
    const wx = a.p.x - b.c.x, wz = a.p.z - b.c.z;
    const half = wx * a.dir.x + wz * a.dir.z;
    const disc = half * half - (wx * wx + wz * wz - b.r * b.r);
    if (disc < 0) return [];
    const root = Math.sqrt(disc);
    return [-half - root, -half + root].map(t => ({ x: a.p.x + a.dir.x * t, z: a.p.z + a.dir.z * t }));
  }
  if (a.kind !== 'circle' || b.kind !== 'circle') return [];
  const d = dist(a.c, b.c);
  if (d < 1e-9 || d > a.r + b.r || d < Math.abs(a.r - b.r)) return [];
  const along = (a.r * a.r - b.r * b.r + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a.r * a.r - along * along));
  const ux = (b.c.x - a.c.x) / d, uz = (b.c.z - a.c.z) / d;
  const base = { x: a.c.x + ux * along, z: a.c.z + uz * along };
  return [{ x: base.x - uz * h, z: base.z + ux * h }, { x: base.x + uz * h, z: base.z - ux * h }];
}

function offsetOf(item: Item, level: Level): number {
  const { c, b } = item.info.section;
  return item.side * (level === 'curb' ? c : b);
}

function itemPoint(item: Item, level: Level, u: number): Pt { return pointAt(item.info.curve, offsetOf(item, level), u); }
function itemStartU(item: Item): number { return item.reversed ? item.info.curve.length : 0; }
function itemEndU(item: Item): number { return item.reversed ? 0 : item.info.curve.length; }
function travelAt(item: Item, u: number): Pt {
  const t = tangentAt(item.info.curve, u);
  return item.reversed ? { x: -t.x, z: -t.z } : t;
}

export function blockFilletRadiusCm(walkA: number, walkB: number): number {
  return Math.max(MIN_FILLET_CM, CURB_FILLET_CM - Math.max(FILLET_REFERENCE_WALK_CM, walkA, walkB));
}

function filletRadius(level: Level, a: Item, b: Item, factor: number): number {
  const base = CURB_FILLET_CM / factor;
  const walkA = a.info.section.b - a.info.section.c, walkB = b.info.section.b - b.info.section.c;
  // Keep the block corner fixed as a narrower sidewalk moves the curb outward.
  const curbInset = Math.max(0, FILLET_REFERENCE_WALK_CM - Math.min(walkA, walkB));
  const inset = level === 'curb' ? curbInset : Math.max(FILLET_REFERENCE_WALK_CM, walkA, walkB);
  return Math.max(MIN_FILLET_CM, base - inset);
}

function arcPoints(center: Pt, r: number, from: number, sweep: number, chord: number): Pt[] {
  const count = Math.max(1, Math.ceil(r * Math.abs(sweep) / chord));
  return Array.from({ length: count - 1 }, (_, i) => {
    const angle = from + sweep * (i + 1) / count;
    return rnd({ x: center.x + r * Math.cos(angle), z: center.z + r * Math.sin(angle) });
  });
}

function chordJoint(a: Item, b: Item, node: Pt, level: Level, turn: number): Joint | null {
  if (a.end !== b.start) return null;
  const uA = itemEndU(a), uB = itemStartU(b);
  const pa = itemPoint(a, level, uA), pb = itemPoint(b, level, uB);
  const ra = rnd(pa), rb = rnd(pb);
  const joint = (pts: Pt[]): Joint => ({ pts, uA, uB });
  if (dist(pa, pb) < 0.5 || sameCm(ra, rb)) return joint([ra]);
  const radius = dist(pa, node);
  if (turn < SIN_TOL || Math.abs(radius - dist(pb, node)) > 1) return joint([ra, rb]);
  const from = Math.atan2(pa.z - node.z, pa.x - node.x);
  const sweep = wrapPi(Math.atan2(pb.z - node.z, pb.x - node.x) - from);
  if (sweep <= 0) return joint([ra, rb]);
  return joint([ra, ...arcPoints(node, radius, from, sweep, CHORD_CM), rb]);
}

function filletJoint(a: Item, b: Item, node: Pt, level: Level, factor: number): Joint | null {
  const r = filletRadius(level, a, b, factor);
  const geoA = geoOf(a.info.curve, offsetOf(a, level) + (a.reversed ? r : -r));
  const geoB = geoOf(b.info.curve, offsetOf(b, level) + (b.reversed ? r : -r));
  if (!geoA || !geoB) return null;
  const centers = intersect(geoA, geoB).sort((p, q) => dist(p, node) - dist(q, node));
  for (const center of centers) {
    const ua = footU(a.info.curve, center), ub = footU(b.info.curve, center);
    const ta = pointAt(a.info.curve, offsetOf(a, level), ua), tb = pointAt(b.info.curve, offsetOf(b, level), ub);
    if (dist(ta, node) > MAX_REACH_CM || dist(tb, node) > MAX_REACH_CM) continue;
    const angA = Math.atan2(ta.z - center.z, ta.x - center.x), angB = Math.atan2(tb.z - center.z, tb.x - center.x);
    const sweep = wrap2Pi(angA - angB);
    if (sweep <= 1e-9 || sweep >= Math.PI) continue;
    const pts = dedupe([rnd(ta), ...arcPoints(center, r, angA, -sweep, CHORD_CM), rnd(tb)]);
    return { pts, uA: ua, uB: ub };
  }
  return null;
}

function joinItems(a: Item, b: Item, nodes: ReadonlyMap<string, Pt>, level: Level, factor: number): Joint | null {
  const node = nodes.get(a.end)!;
  const ta = travelAt(a, itemEndU(a)), tb = travelAt(b, itemStartU(b));
  const turn = ta.x * tb.z - ta.z * tb.x;
  if (turn >= -SIN_TOL) return chordJoint(a, b, node, level, turn);
  return filletJoint(a, b, node, level, factor);
}

function jointsOf(items: readonly Item[], nodes: ReadonlyMap<string, Pt>, level: Level, factor: number, cyclic: boolean): Joint[] | null {
  const count = cyclic ? items.length : items.length - 1;
  const joints: Joint[] = [];
  for (let i = 0; i < count; i++) {
    const joint = joinItems(items[i]!, items[(i + 1) % items.length]!, nodes, level, factor);
    if (!joint) return null;
    joints.push(joint);
  }
  return joints;
}

function invertedAt(items: readonly Item[], joints: readonly Joint[], index: number, cyclic: boolean): boolean {
  const before = cyclic ? joints[(index - 1 + joints.length) % joints.length]! : joints[index - 1]!;
  const after = joints[index]!;
  const sign = items[index]!.reversed ? -1 : 1;
  return (after.uA - before.uB) * sign < -1;
}

function trySolve(start: readonly Item[], nodes: ReadonlyMap<string, Pt>, level: Level, factor: number, cyclic: boolean, drop: boolean): Solved | null {
  let items = [...start];
  for (;;) {
    const joints = jointsOf(items, nodes, level, factor, cyclic);
    if (!joints) return null;
    const first = cyclic ? 0 : 1, last = cyclic ? items.length : items.length - 1;
    let bad = -1;
    for (let i = first; i < last && bad < 0; i++) if (invertedAt(items, joints, i, cyclic)) bad = i;
    if (bad < 0) return { items, joints };
    if (!drop || cyclic || items.length <= 2) return null;
    items = items.filter((_, i) => i !== bad);
  }
}

function solveItems(start: readonly Item[], nodes: ReadonlyMap<string, Pt>, level: Level, cyclic: boolean): Solved | null {
  for (const drop of [false, true]) {
    for (let factor = 1; factor <= 8; factor *= 2) {
      const solved = trySolve(start, nodes, level, factor, cyclic, drop);
      if (solved) return solved;
    }
  }
  return null;
}

function armDistance(half: Half, u: number): number {
  return half.end === 'from' ? u : half.info.curve.length - u;
}

function armIn(h: Half): Item {
  return { info: h.info, reversed: h.end === 'from', side: h.sigma, start: h.other, end: h.node, arm: h.end };
}

function armOut(h: Half, arm: End | null): Item {
  return { info: h.info, reversed: h.end === 'to', side: h.sigma === 1 ? -1 : 1, start: h.node, end: h.other, arm };
}

function otherEnd(end: End): End { return end === 'from' ? 'to' : 'from'; }

function halvesOf(group: ReadonlySet<string>, ctx: Context): Map<string, Half[]> {
  const byNode = new Map<string, Half[]>();
  for (const nodeId of group) {
    const halves: Half[] = (ctx.incident.get(nodeId) ?? []).map(edge => {
      const info = ctx.infos.get(edge.id)!;
      const end: End = edge.from === nodeId ? 'from' : 'to';
      const t = end === 'from' ? tangentAt(info.curve, 0) : tangentAt(info.curve, info.curve.length);
      const leave = end === 'from' ? t : { x: -t.x, z: -t.z };
      const other = end === 'from' ? edge.to : edge.from;
      const sigma: 1 | -1 = end === 'from' ? 1 : -1;
      return { info, end, node: nodeId, other, sigma, angle: Math.atan2(leave.z, leave.x), key: `${edge.id}:${end}`, external: !group.has(other) };
    }).sort((p, q) => p.angle - q.angle);
    byNode.set(nodeId, halves);
  }
  return byNode;
}

function trimOf(solved: Solved, trims: Map<string, number>, first: Half, last: Half): void {
  const lead = solved.joints[0]!, tail = solved.joints[solved.joints.length - 1]!;
  const reach = (half: Half, u: number): void => {
    trims.set(half.key, Math.max(trims.get(half.key) ?? 0, armDistance(half, u)));
  };
  reach(first, lead.uA);
  reach(last, tail.uB);
}

function solveJunction(group: ReadonlySet<string>, ctx: Context): Solution | null {
  const nodePts = new Map<string, Pt>([...ctx.nodes].map(([id, node]) => [id, { x: node.x, z: node.z }]));
  const byNode = halvesOf(group, ctx);
  const nextOf = (h: Half): Half => {
    const list = byNode.get(h.node)!;
    return list[(list.indexOf(h) + 1) % list.length]!;
  };
  const twinOf = (h: Half): Half => byNode.get(h.other)!.find(t => t.info === h.info && t.end === otherEnd(h.end))!;
  const all = [...byNode.values()].flat();
  const arms = new Map(all.filter(h => h.external).map(h => [h.key, h] as const));
  const visited = new Set<Half>();
  const gaps: Gap[] = [];
  const holes: Hole[] = [];
  const trims = new Map<string, number>();
  for (const h0 of all.filter(h => h.external)) {
    const items: Item[] = [armIn(h0)];
    let cur = h0;
    let end: Half | null = null;
    for (let guard = 0; guard <= all.length && !end; guard++) {
      visited.add(cur);
      const nxt = nextOf(cur);
      if (nxt.external) { items.push(armOut(nxt, nxt.end)); end = nxt; } else { items.push(armOut(nxt, null)); cur = twinOf(nxt); }
    }
    if (!end) return null;
    const curb = solveItems(items, nodePts, 'curb', false), back = solveItems(items, nodePts, 'back', false);
    if (!curb || !back) return null;
    trimOf(curb, trims, h0, end);
    trimOf(back, trims, h0, end);
    gaps.push({ from: h0, to: end, curb, back });
  }
  for (const h of all.filter(candidate => !candidate.external && !visited.has(candidate))) {
    if (visited.has(h)) continue;
    const items: Item[] = [];
    let cur = h;
    do {
      visited.add(cur);
      const nxt = nextOf(cur);
      items.push(armOut(nxt, null));
      cur = twinOf(nxt);
    } while (cur !== h && !visited.has(cur));
    const curb = solveItems(items, nodePts, 'curb', true);
    if (curb) holes.push({ curb, back: solveItems(items, nodePts, 'back', true) });
  }
  const ordered = orderGaps(gaps);
  if (!ordered) return null;
  const nodeIds = [...group].sort();
  const internalEdgeIds = [...new Set(all.filter(h => !h.external).map(h => h.info.edge.id))].sort();
  const ring = nodeIds.some(id => ctx.nodes.get(id)?.kind === 'ring');
  const kind: StreetJunction['kind'] = ring ? 'roundabout' : nodeIds.length > 1 ? 'cluster' : arms.size === 2 ? 'bend' : 'single';
  return { id: `J:${nodeIds[0]}`, kind, nodeIds, internalEdgeIds, gaps: ordered, holes, trims, arms };
}

function orderGaps(gaps: readonly Gap[]): Gap[] | null {
  if (gaps.length === 0) return null;
  const byArm = new Map(gaps.map(gap => [gap.from.key, gap] as const));
  const first = [...gaps].sort((p, q) => (p.from.key < q.from.key ? -1 : 1))[0]!;
  const ordered: Gap[] = [];
  let cur: Gap | undefined = first;
  while (cur && !ordered.includes(cur)) { ordered.push(cur); cur = byArm.get(cur.to.key); }
  return ordered.length === gaps.length && cur === first ? ordered : null;
}


function buildContext(network: StreetNetwork, allRings: boolean): Context | string {
  const nodes = new Map(network.nodes.map(node => [node.id, node] as const));
  const infos = new Map<string, EdgeInfo>();
  const incident = new Map<string, StreetEdge[]>();
  for (const edge of network.edges) {
    const a = nodes.get(edge.from), b = nodes.get(edge.to);
    if (!a || !b) return `edge ${edge.id} references unknown nodes`;
    const section = sectionOf(edge.class);
    const curve = curveOf(a, b, edge.sagittaCm);
    if (curve.kind === 'circle' && curve.rho - section.b < MIN_ARC_MARGIN_CM) return `edge ${edge.id} radius below its corridor`;
    infos.set(edge.id, { edge, section, curve });
    for (const id of [edge.from, edge.to]) incident.set(id, [...(incident.get(id) ?? []), edge]);
  }
  return { network, nodes, infos, incident, allRings };
}

function leavingAt(info: EdgeInfo, end: End): Pt {
  const t = end === 'from' ? tangentAt(info.curve, 0) : tangentAt(info.curve, info.curve.length);
  return end === 'from' ? t : { x: -t.x, z: -t.z };
}

function isSeam(nodeId: string, ctx: Context): boolean {
  const edges = ctx.incident.get(nodeId) ?? [];
  if (edges.length !== 2 || ctx.nodes.get(nodeId)?.kind === 'ring' || edges[0]!.class !== edges[1]!.class) return false;
  const [a, b] = edges.map(edge => leavingAt(ctx.infos.get(edge.id)!, edge.from === nodeId ? 'from' : 'to'));
  return a!.x * b!.x + a!.z * b!.z < -COS_STRAIGHT;
}

interface Resolved { readonly solutions: readonly Solution[]; readonly seams: ReadonlySet<string>; readonly groupOf: ReadonlyMap<string, Solution> }

function unionFind(): { find: (x: string) => string; union: (a: string, b: string) => void } {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let root = x;
    while ((parent.get(root) ?? root) !== root) root = parent.get(root)!;
    parent.set(x, root);
    return root;
  };
  return { find, union: (a, b) => { parent.set(find(a), find(b)); } };
}

function resolveJunctions(ctx: Context): Resolved | string {
  const members = new Set<string>();
  const seams = new Set<string>();
  for (const node of ctx.network.nodes) {
    const degree = ctx.incident.get(node.id)?.length ?? 0;
    if (degree >= 3 || node.kind === 'ring') members.add(node.id);
    else if (degree === 2) (isSeam(node.id, ctx) ? seams : members).add(node.id);
  }
  const uf = unionFind();
  const features = ctx.network.features;
  for (const { nodeIds } of ctx.allRings ? features.roundabouts ?? [features.roundabout] : [features.roundabout]) for (const id of nodeIds) uf.union(id, nodeIds[0]!);
  for (let pass = 0; pass <= ctx.network.edges.length; pass++) {
    const groups = new Map<string, Set<string>>();
    for (const id of [...members].sort()) groups.set(uf.find(id), (groups.get(uf.find(id)) ?? new Set<string>()).add(id));
    const solutions: Solution[] = [];
    for (const group of groups.values()) {
      const solution = solveJunction(group, ctx);
      if (!solution) return `fillet-unfit near ${[...group].sort()[0]}`;
      solutions.push(solution);
    }
    const trims = new Map(solutions.flatMap(solution => [...solution.trims]));
    const groupOf = new Map(solutions.flatMap(solution => solution.nodeIds.map(id => [id, solution] as const)));
    let worst: StreetEdge | null = null;
    let excess = 0;
    for (const edge of ctx.network.edges) {
      const reach = (trims.get(`${edge.id}:from`) ?? 0) + (trims.get(`${edge.id}:to`) ?? 0);
      const over = reach - (ctx.infos.get(edge.id)!.curve.length - MERGE_MARGIN_CM);
      const mergeable = [edge.from, edge.to].every(id => members.has(id) || seams.has(id));
      if (over > excess && mergeable && groupOf.get(edge.from) !== groupOf.get(edge.to)) { worst = edge; excess = over; }
    }
    if (!worst) return { solutions, seams, groupOf };
    for (const id of [worst.from, worst.to]) if (seams.delete(id)) members.add(id);
    uf.union(worst.from, worst.to);
  }
  return 'merge passes exhausted';
}

function armU(half: Half, trim: number): number {
  return half.end === 'from' ? trim : half.info.curve.length - trim;
}

function mouthPoints(half: Half, trim: number): Pt[] {
  const u = armU(half, trim);
  return half.info.section.offsets.map(d => rnd(pointAt(half.info.curve, d, u)));
}

function leavingIndex(half: Half, level: Level, leaving: 'left' | 'right', length: number): number {
  const edgeLeft = (leaving === 'left') === (half.sigma === 1);
  if (level === 'curb') return edgeLeft ? 1 : length - 2;
  return edgeLeft ? 0 : length - 1;
}

function crossingOf(half: Half, points: readonly Pt[]): Pt[] {
  const inner = points.slice(1, points.length - 1);
  return half.sigma === 1 ? inner.reverse() : inner;
}

function interiorOf(item: Item, level: Level, from: number, to: number): Pt[] {
  const curve = item.info.curve;
  if (curve.kind === 'line') return [];
  const d = offsetOf(item, level);
  const sweep = (to - from) / curve.rho;
  const count = Math.max(1, Math.ceil((curve.rho - curve.tau * d) * Math.abs(sweep) / CHORD_CM));
  return Array.from({ length: count - 1 }, (_, i) => rnd(pointAt(curve, d, from + (to - from) * (i + 1) / count)));
}

function gapPath(solved: Solved, level: Level, start: { pt: Pt; u: number }, end: { pt: Pt; u: number }): Pt[] {
  const { items, joints } = solved;
  const out: Pt[] = [start.pt];
  items.forEach((item, i) => {
    const from = i === 0 ? start.u : joints[i - 1]!.uB;
    const to = i === items.length - 1 ? end.u : joints[i]!.uA;
    out.push(...interiorOf(item, level, from, to));
    if (i < joints.length) out.push(...joints[i]!.pts);
  });
  out.push(end.pt);
  return thinRun(out);
}

function cyclePath(solved: Solved, level: Level): Pt[] {
  const { items, joints } = solved;
  const out: Pt[] = [];
  items.forEach((item, i) => {
    out.push(...interiorOf(item, level, joints[(i - 1 + joints.length) % joints.length]!.uB, joints[i]!.uA));
    out.push(...joints[i]!.pts);
  });
  return dedupe(out);
}

function thinRun(points: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  points.forEach((p, i) => {
    if (i === points.length - 1) while (out.length > 1 && dist(out[out.length - 1]!, p) <= NEAR_CM) out.pop();
    if (out.length === 0 || dist(out[out.length - 1]!, p) > NEAR_CM || i === points.length - 1) out.push(p);
  });
  return out;
}

function polygonArea2(points: readonly Pt[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!, b = points[(i + 1) % points.length]!;
    sum += a.x * b.z - b.x * a.z;
  }
  return sum;
}

function polySegs(points: readonly Pt[], source: FaceSource, closed: boolean): Seg[] {
  const count = closed ? points.length : points.length - 1;
  return Array.from({ length: count }, (_, i) => ({ a: points[i]!, b: points[(i + 1) % points.length]!, source }));
}

interface Assembly {
  readonly surfaces: StreetSurface[];
  readonly curbs: StreetCurb[];
  readonly junctions: StreetJunction[];
  readonly backs: Seg[];
}

function assembleJunction(sol: Solution, mouths: ReadonlyMap<string, Pt[]>, out: Assembly): void {
  const source: FaceSource = { kind: 'corner', junctionId: sol.id };
  const outer: Pt[] = [];
  sol.gaps.forEach((gap, index) => {
    const fm = mouths.get(gap.from.key)!, tm = mouths.get(gap.to.key)!;
    const tf = sol.trims.get(gap.from.key) ?? 0, tt = sol.trims.get(gap.to.key) ?? 0;
    const ends = (level: Level): { start: { pt: Pt; u: number }; end: { pt: Pt; u: number } } => ({
      start: { pt: fm[leavingIndex(gap.from, level, 'left', fm.length)]!, u: armU(gap.from, tf) },
      end: { pt: tm[leavingIndex(gap.to, level, 'right', tm.length)]!, u: armU(gap.to, tt) },
    });
    const curbEnds = ends('curb'), backEnds = ends('back');
    const curbPath = gapPath(gap.curb, 'curb', curbEnds.start, curbEnds.end);
    const backPath = gapPath(gap.back, 'back', backEnds.start, backEnds.end);
    outer.push(...crossingOf(gap.from, fm), ...curbPath);
    out.surfaces.push({ id: `${sol.id}:corner:${index}`, kind: 'corner', ownerId: sol.id, outer: dedupe([...backPath, ...[...curbPath].reverse()]), holes: [] });
    out.curbs.push({ ownerId: `${sol.id}:curb:${index}`, points: curbPath });
    out.backs.push(...polySegs(backPath, source, false));
  });
  const holes = sol.holes.map(hole => ({ curb: cyclePath(hole.curb, 'curb'), back: hole.back ? cyclePath(hole.back, 'back') : null }));
  out.surfaces.push({ id: sol.id, kind: 'junction', ownerId: sol.id, outer: dedupe(outer), holes: holes.map(hole => hole.curb) });
  holes.forEach((hole, index) => {
    out.surfaces.push({ id: `${sol.id}:ring:${index}`, kind: 'corner', ownerId: sol.id, outer: [...hole.curb].reverse(), holes: hole.back ? [hole.back] : [] });
    out.curbs.push({ ownerId: `${sol.id}:hole:${index}`, points: hole.curb });
    if (!hole.back) return;
    if (sol.kind === 'roundabout' && index === 0) out.surfaces.push({ id: `${sol.id}:island:${index}`, kind: 'island', ownerId: sol.id, outer: [...hole.back].reverse(), holes: [] });
    else out.backs.push(...polySegs(hole.back, source, true));
  });
  out.junctions.push({
    id: sol.id, nodeIds: sol.nodeIds, internalEdgeIds: sol.internalEdgeIds, kind: sol.kind,
    mouths: sol.gaps.map(gap => {
      const half = gap.from;
      return { edgeId: half.info.edge.id, end: half.end, trimCm: Math.round(sol.trims.get(half.key) ?? 0), points: mouths.get(half.key)! };
    }),
  });
}

function frameCut(info: EdgeInfo, end: End, node: StreetNode, half: Pt, centre: Pt): Cut {
  const u0 = end === 'from' ? 0 : info.curve.length;
  const onX = Math.abs(node.x - centre.x) === half.x;
  const edgeX = centre.x + Math.sign(node.x - centre.x) * half.x, edgeZ = centre.z + Math.sign(node.z - centre.z) * half.z;
  const line: Geo = onX ? { kind: 'line', p: { x: edgeX, z: centre.z }, dir: { x: 0, z: 1 } } : { kind: 'line', p: { x: centre.x, z: edgeZ }, dir: { x: 1, z: 0 } };
  const us: number[] = [];
  const points: Pt[] = [];
  for (const d of info.section.offsets) {
    const geo = geoOf(info.curve, d);
    const hits = geo ? intersect(geo, line) : [];
    if (hits.length === 0) { us.push(u0); points.push(rnd(pointAt(info.curve, d, u0))); continue; }
    const best = hits.map(p => ({ p, u: footU(info.curve, p) })).sort((p, q) => Math.abs(p.u - u0) - Math.abs(q.u - u0))[0]!;
    us.push(best.u);
    const snapped = rnd(best.p);
    points.push(onX ? { x: edgeX, z: snapped.z } : { x: snapped.x, z: edgeZ });
  }
  return { us, points };
}

function nodeCut(info: EdgeInfo, end: End): Cut {
  const u = end === 'from' ? 0 : info.curve.length;
  return { us: info.section.offsets.map(() => u), points: info.section.offsets.map(d => rnd(pointAt(info.curve, d, u))) };
}

function stripPaths(info: EdgeInfo, start: Cut, end: Cut): Pt[][] | null {
  const offsets = info.section.offsets;
  if (offsets.some((_, k) => end.us[k]! - start.us[k]! < 1)) return null;
  const g0 = Math.max(...start.us), g1 = Math.min(...end.us);
  const curve = info.curve;
  const count = curve.kind === 'circle' ? Math.max(1, Math.ceil((curve.rho + info.section.b) * (g1 - g0) / curve.rho / GRID_CHORD_CM)) : 1;
  const grid = g1 - g0 < 1 ? [] : Array.from({ length: count + 1 }, (_, i) => i === count ? g1 : g0 + (g1 - g0) * i / count);
  return offsets.map((d, k) => [
    start.points[k]!,
    ...grid.filter(v => v > start.us[k]! + 1e-6 && v < end.us[k]! - 1e-6).map(v => rnd(pointAt(curve, d, v))),
    end.points[k]!,
  ]);
}

function bandsOf(section: Section): { lo: number; hi: number; kind: StreetSurfaceKind; tag: string }[] {
  if (section.m === 0) return [{ lo: 0, hi: 1, kind: 'sidewalk', tag: 'sw-L' }, { lo: 1, hi: 2, kind: 'carriageway', tag: 'cw' }, { lo: 2, hi: 3, kind: 'sidewalk', tag: 'sw-R' }];
  return [
    { lo: 0, hi: 1, kind: 'sidewalk', tag: 'sw-L' }, { lo: 1, hi: 2, kind: 'carriageway', tag: 'cw-L' }, { lo: 2, hi: 3, kind: 'median', tag: 'med' },
    { lo: 3, hi: 4, kind: 'carriageway', tag: 'cw-R' }, { lo: 4, hi: 5, kind: 'sidewalk', tag: 'sw-R' },
  ];
}

function assembleStrip(info: EdgeInfo, paths: readonly Pt[][], out: Assembly): void {
  const id = info.edge.id;
  const last = paths.length - 1;
  for (const band of bandsOf(info.section)) {
    out.surfaces.push({ id: `${id}:${band.tag}`, kind: band.kind, ownerId: id, outer: dedupe([...paths[band.hi]!, ...[...paths[band.lo]!].reverse()]), holes: [] });
  }
  out.curbs.push({ ownerId: `${id}:curb-L`, points: paths[1]! }, { ownerId: `${id}:curb-R`, points: paths[last - 1]! });
  out.backs.push(...polySegs(paths[0]!, { kind: 'edge', edgeId: id, side: 'left' }, false), ...polySegs(paths[last]!, { kind: 'edge', edgeId: id, side: 'right' }, false));
}

function arcAround(center: Pt, r: number, outward: Pt, first: Pt, last: Pt): Pt[] {
  const base = Math.atan2(outward.z, outward.x);
  return [first, ...arcPoints(center, r, base - Math.PI / 2, Math.PI, CHORD_CM), last];
}

function squareAround(depth: number, outward: Pt, first: Pt, last: Pt): Pt[] {
  const push = (p: Pt): Pt => ({ x: Math.round(p.x + outward.x * depth), z: Math.round(p.z + outward.z * depth) });
  return [first, push(first), push(last), last];
}

function assembleCap(info: EdgeInfo, end: End, node: StreetNode, cut: Cut, out: Assembly): void {
  const lead = leavingAt(info, end);
  const outward = { x: -lead.x, z: -lead.z };
  const n = cut.points.length;
  const edgeLeftIsRight = end === 'from';
  const rightIdx = edgeLeftIsRight ? 1 : n - 2, leftIdx = edgeLeftIsRight ? n - 2 : 1;
  const rightBack = edgeLeftIsRight ? 0 : n - 1, leftBack = edgeLeftIsRight ? n - 1 : 0;
  const center = { x: node.x, z: node.z };
  const around = (r: number, first: Pt, last: Pt): Pt[] => info.edge.role === 'flyover' ? squareAround(SQUARE_CAP_CM - (info.section.b - r), outward, first, last) : arcAround(center, r, outward, first, last);
  const curbArc = around(info.section.c, cut.points[rightIdx]!, cut.points[leftIdx]!);
  const backArc = around(info.section.b, cut.points[rightBack]!, cut.points[leftBack]!);
  const chain = rightIdx < leftIdx ? cut.points.slice(rightIdx + 1, leftIdx).reverse() : cut.points.slice(leftIdx + 1, rightIdx);
  const id = info.edge.id;
  out.surfaces.push(
    { id: `${id}:cap:${end}`, kind: 'cap', ownerId: id, outer: dedupe([...curbArc, ...chain]), holes: [] },
    { id: `${id}:cap-sw:${end}`, kind: 'cap', ownerId: id, outer: dedupe([...backArc, ...[...curbArc].reverse()]), holes: [] },
  );
  out.curbs.push({ ownerId: `${id}:cap:${end}`, points: curbArc });
  out.backs.push(...polySegs(backArc, { kind: 'cap', edgeId: id }, false));
}

function segKey(a: Pt, b: Pt): string {
  const ka = keyOf(a), kb = keyOf(b);
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

function onSegmentLine(p: Pt, a: Pt, b: Pt): boolean {
  const cross = (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);
  return cross === 0 && p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.z >= Math.min(a.z, b.z) && p.z <= Math.max(a.z, b.z);
}

function frameSegments(half: Pt, spans: readonly (readonly [Pt, Pt])[], centre: Pt): Seg[] {
  const corners: Pt[] = [{ x: centre.x - half.x, z: centre.z - half.z }, { x: centre.x + half.x, z: centre.z - half.z }, { x: centre.x + half.x, z: centre.z + half.z }, { x: centre.x - half.x, z: centre.z + half.z }];
  const skip = new Set(spans.map(([a, b]) => segKey(a, b)));
  const source: FaceSource = { kind: 'frame' };
  const found: Seg[] = [];
  corners.forEach((c0, i) => {
    const c1 = corners[(i + 1) % 4]!;
    const along = [c0, c1, ...spans.flatMap(span => span).filter(p => onSegmentLine(p, c0, c1))]
      .sort((p, q) => dist(c0, p) - dist(c0, q));
    const unique = along.filter((p, k) => k === 0 || !sameCm(p, along[k - 1]!));
    for (let k = 0; k + 1 < unique.length; k++) if (!skip.has(segKey(unique[k]!, unique[k + 1]!))) found.push({ a: unique[k]!, b: unique[k + 1]!, source });
  });
  return found;
}

function sourceKey(source: FaceSource): string {
  return `${source.kind}|${source.edgeId ?? ''}|${source.side ?? ''}|${source.junctionId ?? ''}`;
}

function facesOf(segments: readonly Seg[]): BlockFace[] {
  const sources = new Map<string, FaceSource>();
  const adjacency = new Map<string, { pt: Pt; out: { to: string; angle: number }[] }>();
  const vertex = (p: Pt): { pt: Pt; out: { to: string; angle: number }[] } => {
    const k = keyOf(p);
    if (!adjacency.has(k)) adjacency.set(k, { pt: p, out: [] });
    return adjacency.get(k)!;
  };
  for (const seg of segments) {
    const k = segKey(seg.a, seg.b);
    if (sameCm(seg.a, seg.b) || sources.has(k)) continue;
    sources.set(k, seg.source);
    vertex(seg.a).out.push({ to: keyOf(seg.b), angle: Math.atan2(seg.b.z - seg.a.z, seg.b.x - seg.a.x) });
    vertex(seg.b).out.push({ to: keyOf(seg.a), angle: Math.atan2(seg.a.z - seg.b.z, seg.a.x - seg.b.x) });
  }
  for (const entry of adjacency.values()) entry.out.sort((p, q) => p.angle - q.angle);
  const used = new Set<string>();
  const rings: Pt[][] = [];
  for (const [fromKey, entry] of adjacency) {
    for (const first of entry.out) {
      if (used.has(`${fromKey}>${first.to}`)) continue;
      const ring: Pt[] = [];
      let u = fromKey, v = first.to;
      while (!used.has(`${u}>${v}`)) {
        used.add(`${u}>${v}`);
        ring.push(adjacency.get(u)!.pt);
        const list = adjacency.get(v)!.out;
        const back = list.findIndex(e => e.to === u);
        const next = list[(back - 1 + list.length) % list.length]!;
        u = v;
        v = next.to;
      }
      if (polygonArea2(ring) > 0) rings.push(ring);
    }
  }
  return rings.map(ring => {
    const start = ring.reduce((best, p, i) => (p.x < ring[best]!.x || (p.x === ring[best]!.x && p.z < ring[best]!.z) ? i : best), 0);
    return [...ring.slice(start), ...ring.slice(0, start)];
  }).sort((p, q) => p[0]!.x - q[0]!.x || p[0]!.z - q[0]!.z).map((outer, index) => ({
    id: `F${index}`, outer, area2: polygonArea2(outer), runs: runsOf(outer, sources),
  }));
}

function runsOf(outer: readonly Pt[], sources: ReadonlyMap<string, FaceSource>): FaceRun[] {
  const n = outer.length;
  const at = (i: number): FaceSource => sources.get(segKey(outer[i % n]!, outer[(i + 1) % n]!)) ?? { kind: 'frame' };
  let start = 0;
  for (let i = 0; i < n; i++) if (sourceKey(at(i)) !== sourceKey(at((i - 1 + n) % n))) { start = i; break; }
  const runs: FaceRun[] = [];
  let from = start;
  for (let k = 1; k <= n; k++) {
    const i = start + k;
    if (k < n && sourceKey(at(i)) === sourceKey(at(i - 1))) continue;
    runs.push({ from: from % n, to: i % n, source: at(from) });
    from = i;
  }
  return runs;
}

function seamCutsOf(ctx: Context, seams: ReadonlySet<string>): Map<string, Cut> {
  const cuts = new Map<string, Cut>();
  for (const nodeId of seams) {
    const edges = [...(ctx.incident.get(nodeId) ?? [])].sort((p, q) => (p.id < q.id ? -1 : 1));
    const ends = edges.map(edge => (edge.from === nodeId ? 'from' : 'to') as End);
    const owner = nodeCut(ctx.infos.get(edges[0]!.id)!, ends[0]!);
    cuts.set(`${edges[0]!.id}:${ends[0]}`, owner);
    const other = ctx.infos.get(edges[1]!.id)!;
    const own = nodeCut(other, ends[1]!);
    cuts.set(`${edges[1]!.id}:${ends[1]}`, { us: own.us, points: ends[0] === ends[1] ? [...owner.points].reverse() : owner.points });
  }
  return cuts;
}

export function buildStreetGeometry(network: StreetNetwork, options: StreetGeometryOptions = {}): StreetGeometryResult {
  const fail = (reason: string): StreetGeometryResult => ({ status: 'no-fit', reason });
  const centre = options.centreCm ?? ORIGIN;
  const ctx = buildContext(network, options.allRings ?? false);
  if (typeof ctx === 'string') return fail(ctx);
  const resolved = resolveJunctions(ctx);
  if (typeof resolved === 'string') return fail(resolved);
  const out: Assembly = { surfaces: [], curbs: [], junctions: [], backs: [] };
  const mouths = new Map<string, Pt[]>();
  for (const sol of resolved.solutions) for (const half of sol.arms.values()) mouths.set(half.key, mouthPoints(half, sol.trims.get(half.key) ?? 0));
  for (const sol of resolved.solutions) assembleJunction(sol, mouths, out);
  const seamCuts = seamCutsOf(ctx, resolved.seams);
  const half = network.halfExtentCm;
  const spans: [Pt, Pt][] = [];
  for (const edge of network.edges) {
    const info = ctx.infos.get(edge.id)!;
    const ends: End[] = ['from', 'to'];
    const cuts = ends.map(end => {
      const node = ctx.nodes.get(end === 'from' ? edge.from : edge.to)!;
      const sol = resolved.groupOf.get(node.id);
      if (sol) {
        const arm = sol.arms.get(`${edge.id}:${end}`);
        if (!arm) return null;
        const u = armU(arm, sol.trims.get(arm.key) ?? 0);
        return { us: info.section.offsets.map(() => u), points: mouths.get(arm.key)! };
      }
      if (resolved.seams.has(node.id)) return seamCuts.get(`${edge.id}:${end}`)!;
      if (node.kind === 'portal') return frameCut(info, end, node, half, centre);
      return nodeCut(info, end);
    });
    const [start, end] = cuts;
    if (!start || !end) continue;
    const paths = stripPaths(info, start, end);
    if (!paths) continue;
    assembleStrip(info, paths, out);
    ends.forEach((side, i) => {
      const node = ctx.nodes.get(side === 'from' ? edge.from : edge.to)!;
      const cut = cuts[i]!;
      if (node.kind === 'portal') spans.push([cut.points[0]!, cut.points[cut.points.length - 1]!]);
      if (node.kind === 'dead-end') assembleCap(info, side, node, cut, out);
    });
  }
  const faces = facesOf([...out.backs, ...frameSegments(half, spans, centre)]);
  return freezeDistrict({
    version: STREET_GEOMETRY_VERSION, seed: network.seed, surfaces: out.surfaces, curbs: out.curbs,
    junctions: out.junctions.sort((p, q) => (p.id < q.id ? -1 : 1)), faces,
  });
}

interface Poly { readonly id: string; readonly owner: string; readonly face: boolean; readonly rings: readonly (readonly Pt[])[]; readonly box: { minX: number; maxX: number; minZ: number; maxZ: number } }
interface SegRef { readonly poly: number; readonly ring: number; readonly index: number; readonly count: number; readonly a: Pt; readonly b: Pt }

function polysOf(geometry: StreetGeometry): Poly[] {
  const make = (id: string, owner: string, face: boolean, rings: readonly (readonly Pt[])[]): Poly => {
    const all = rings.flat();
    return { id, owner, face, rings, box: {
      minX: Math.min(...all.map(p => p.x)), maxX: Math.max(...all.map(p => p.x)),
      minZ: Math.min(...all.map(p => p.z)), maxZ: Math.max(...all.map(p => p.z)),
    } };
  };
  return [
    ...geometry.surfaces.filter(s => s.outer.length > 0).map(s => make(s.id, s.ownerId, false, [s.outer, ...s.holes])),
    ...geometry.faces.filter(f => f.outer.length > 0).map(f => make(f.id, f.id, true, [f.outer])),
  ];
}

function orient(a: Pt, b: Pt, c: Pt): number { return Math.sign((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)); }
function inBox(p: Pt, a: Pt, b: Pt): boolean {
  return p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.z >= Math.min(a.z, b.z) && p.z <= Math.max(a.z, b.z);
}
function onSegment(p: Pt, a: Pt, b: Pt): boolean { return orient(a, b, p) === 0 && inBox(p, a, b); }

function properCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  return orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0;
}

function touchesInterior(s: SegRef, t: SegRef): boolean {
  return [t.a, t.b].some(p => onSegment(p, s.a, s.b)) || [s.a, s.b].some(p => onSegment(p, t.a, t.b));
}

function segmentsOf(polys: readonly Poly[]): SegRef[] {
  return polys.flatMap((poly, pi) => poly.rings.flatMap((ring, ri) => ring.map((a, index) => ({ poly: pi, ring: ri, index, count: ring.length, a, b: ring[(index + 1) % ring.length]! }))));
}

function crossingViolations(polys: readonly Poly[], focus?: ReadonlySet<string>): GeometryViolation[] {
  const segs = segmentsOf(polys);
  const cells = new Map<number, number[]>();
  const stride = 4096;
  segs.forEach((s, i) => {
    const x0 = Math.floor(Math.min(s.a.x, s.b.x) / GRID_CELL_CM), x1 = Math.floor(Math.max(s.a.x, s.b.x) / GRID_CELL_CM);
    const z0 = Math.floor(Math.min(s.a.z, s.b.z) / GRID_CELL_CM), z1 = Math.floor(Math.max(s.a.z, s.b.z) / GRID_CELL_CM);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const key = (x + 2048) * stride + (z + 2048);
      (cells.get(key) ?? cells.set(key, []).get(key)!).push(i);
    }
  });
  const seen = new Set<number>();
  const found = new Map<string, GeometryViolation>();
  const flag = (kind: GeometryViolation['kind'], ids: string[]): void => { found.set(`${kind}|${ids.join('|')}`, { kind, ids }); };
  for (const list of cells.values()) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const pairKey = list[i]! * segs.length + list[j]!;
      if (seen.has(pairKey)) continue;
      seen.add(pairKey);
      const s = segs[list[i]!]!, t = segs[list[j]!]!;
      if (focus && !focus.has(polys[s.poly]!.owner) && !focus.has(polys[t.poly]!.owner)) continue;
      if (s.poly === t.poly) {
        const adjacent = s.ring === t.ring && (Math.abs(s.index - t.index) === 1 || Math.abs(s.index - t.index) === s.count - 1);
        if (adjacent && s.count > 2) continue;
        const shared = [s.a, s.b].some(p => sameCm(p, t.a) || sameCm(p, t.b));
        if (shared && s.ring === t.ring && !adjacent) { flag(polys[s.poly]!.face ? 'face-not-simple' : 'offset-self-intersect', [polys[s.poly]!.id]); continue; }
        if (properCross(s.a, s.b, t.a, t.b) || (!shared && touchesInterior(s, t) && !collinearOverlap(s, t))) flag(polys[s.poly]!.face ? 'face-not-simple' : 'offset-self-intersect', [polys[s.poly]!.id]);
        continue;
      }
      if (!properCross(s.a, s.b, t.a, t.b)) continue;
      const a = polys[s.poly]!, b = polys[t.poly]!;
      flag(a.face || b.face ? 'face-overlap' : 'strip-overlap', [a.id, b.id].sort());
    }
  }
  return [...found.values()];
}

function collinearOverlap(s: SegRef, t: SegRef): boolean {
  return orient(s.a, s.b, t.a) === 0 && orient(s.a, s.b, t.b) === 0;
}

function ringClass(p: Pt, ring: readonly Pt[]): 'inside' | 'outside' | 'boundary' {
  let inside = false;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    if (onSegment(p, a, b)) return 'boundary';
    if ((a.z > p.z) !== (b.z > p.z) && p.x < a.x + (p.z - a.z) / (b.z - a.z) * (b.x - a.x)) inside = !inside;
  }
  return inside ? 'inside' : 'outside';
}

function polyClass(p: Pt, poly: Poly): 'inside' | 'outside' | 'boundary' {
  const outer = ringClass(p, poly.rings[0]!);
  if (outer !== 'inside') return outer;
  for (const hole of poly.rings.slice(1)) {
    const c = ringClass(p, hole);
    if (c === 'boundary') return 'boundary';
    if (c === 'inside') return 'outside';
  }
  return 'inside';
}

function containmentViolations(polys: readonly Poly[], focus?: ReadonlySet<string>): GeometryViolation[] {
  const found: GeometryViolation[] = [];
  for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++) {
    const a = polys[i]!, b = polys[j]!;
    if (focus && !focus.has(a.owner) && !focus.has(b.owner)) continue;
    if (a.box.minX > b.box.maxX || b.box.minX > a.box.maxX || a.box.minZ > b.box.maxZ || b.box.minZ > a.box.maxZ) continue;
    const nested = [[a, b], [b, a]].some(([outer, inner]) => {
      const ring = inner!.rings[0]!;
      const step = Math.max(1, Math.floor(ring.length / 8));
      for (let k = 0; k < ring.length; k += step) {
        const c = polyClass(ring[k]!, outer!);
        if (c !== 'boundary') return c === 'inside';
      }
      return false;
    });
    if (nested) found.push({ kind: a.face || b.face ? 'face-overlap' : 'strip-overlap', ids: [a.id, b.id].sort() });
  }
  return found;
}

function integerViolations(geometry: StreetGeometry): GeometryViolation[] {
  const bad = (ring: readonly Pt[]): boolean => ring.some(p => !Number.isInteger(p.x) || !Number.isInteger(p.z));
  const ids = [
    ...geometry.surfaces.filter(s => bad(s.outer) || s.holes.some(bad)).map(s => s.id),
    ...geometry.faces.filter(f => bad(f.outer)).map(f => f.id),
    ...geometry.curbs.filter(c => bad(c.points)).map(c => c.ownerId),
    ...geometry.junctions.filter(j => j.mouths.some(m => bad(m.points) || !Number.isInteger(m.trimCm))).map(j => j.id),
  ];
  return ids.length ? [{ kind: 'non-integer', ids }] : [];
}

function areaViolations(network: StreetNetwork, geometry: StreetGeometry): GeometryViolation[] {
  const surfaces = geometry.surfaces.reduce((sum, s) => sum + polygonArea2(s.outer) + s.holes.reduce((h, ring) => h + polygonArea2(ring), 0), 0);
  const faces = geometry.faces.reduce((sum, f) => sum + polygonArea2(f.outer), 0);
  const stale = geometry.faces.filter(f => polygonArea2(f.outer) !== f.area2).map(f => f.id);
  const expected = 8 * network.halfExtentCm.x * network.halfExtentCm.z;
  return surfaces + faces === expected && stale.length === 0 ? [] : [{ kind: 'area-mismatch', ids: ['frame', ...stale] }];
}

function mouthViolations(geometry: StreetGeometry, focus?: ReadonlySet<string>): GeometryViolation[] {
  const owned = new Map<string, Set<string>>();
  for (const s of geometry.surfaces) {
    const set = owned.get(s.ownerId) ?? new Set<string>();
    for (const p of [...s.outer, ...s.holes.flat()]) set.add(keyOf(p));
    owned.set(s.ownerId, set);
  }
  const found: GeometryViolation[] = [];
  for (const junction of geometry.junctions) for (const mouth of junction.mouths) {
    if (focus && !focus.has(junction.id)) continue;
    const strip = owned.get(mouth.edgeId), own = owned.get(junction.id);
    if (mouth.points.some(p => !strip?.has(keyOf(p)) || !own?.has(keyOf(p)))) found.push({ kind: 'mouth-gap', ids: [junction.id, mouth.edgeId] });
  }
  return found;
}

function networkViolations(network: StreetNetwork, geometry: StreetGeometry, focus?: ReadonlySet<string>): GeometryViolation[] {
  const nodes = new Map(network.nodes.map(node => [node.id, node] as const));
  const found: GeometryViolation[] = [];
  const owners = new Set(geometry.surfaces.map(s => s.ownerId));
  const internal = new Set(geometry.junctions.flatMap(j => j.internalEdgeIds));
  const trims = new Map<string, number>();
  for (const junction of geometry.junctions) for (const mouth of junction.mouths) trims.set(`${mouth.edgeId}:${mouth.end}`, mouth.trimCm);
  for (const edge of network.edges) {
    if (focus && !focus.has(edge.id)) continue;
    const a = nodes.get(edge.from), b = nodes.get(edge.to);
    if (!a || !b) continue;
    const curve = curveOf(a, b, edge.sagittaCm);
    if (curve.kind === 'circle' && curve.rho - sectionOf(edge.class).b < MIN_ARC_MARGIN_CM) found.push({ kind: 'offset-self-intersect', ids: [edge.id] });
    if (internal.has(edge.id)) continue;
    const reach = (trims.get(`${edge.id}:from`) ?? 0) + (trims.get(`${edge.id}:to`) ?? 0);
    if (!owners.has(edge.id) || reach > curve.length - 1) found.push({ kind: 'unresolvable-junction', ids: [edge.id] });
  }
  return found;
}

function polysNear(polys: readonly Poly[], focus: ReadonlySet<string>): Poly[] {
  const own = polys.filter(poly => focus.has(poly.owner));
  if (!own.length) return [];
  const reach = {
    minX: Math.min(...own.map(poly => poly.box.minX)), maxX: Math.max(...own.map(poly => poly.box.maxX)),
    minZ: Math.min(...own.map(poly => poly.box.minZ)), maxZ: Math.max(...own.map(poly => poly.box.maxZ)),
  };
  return polys.filter(poly => poly.box.maxX >= reach.minX && poly.box.minX <= reach.maxX && poly.box.maxZ >= reach.minZ && poly.box.minZ <= reach.maxZ);
}

export function validateStreetGeometry(network: StreetNetwork, geometry: StreetGeometry, focus?: ReadonlySet<string>): readonly GeometryViolation[] {
  const polys = polysOf(geometry);
  const near = focus ? polysNear(polys, focus) : polys;
  return [
    ...integerViolations(geometry), ...networkViolations(network, geometry, focus), ...areaViolations(network, geometry),
    ...mouthViolations(geometry, focus), ...crossingViolations(near, focus), ...containmentViolations(near, focus),
  ];
}
