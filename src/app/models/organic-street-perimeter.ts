import { dist, samplesOf, splitAt, streetEdge, workOf, type Rect, type StreetDensity, type Work } from './organic-street-density';
import { arcLengthCm, sagittaFor, STREET_BORDER_STUB_CM, type StreetEdge, type StreetNetwork, type StreetNode, type StreetPointCm } from './organic-street-network';

export const STREET_PERIMETER_KEY = 'pm';
export const STREET_PERIMETER_STROKE = 'pm/s0';

const INSETS_CM: readonly number[] = [STREET_BORDER_STUB_CM, 1500];
const CLEAR_CM = 1540;
const CORNER_RADIUS_CM = 5000;
const MIN_GAP_CM = 4000;

type Pt = StreetPointCm;

interface Side { readonly from: Pt; readonly to: Pt }

const bendAt = (p: Pt): StreetNode => ({ id: `n:${p.x}:${p.z}`, x: p.x, z: p.z, kind: 'bend', degree: 2 });
const within = (v: number, a: number, b: number): boolean => v > Math.min(a, b) && v < Math.max(a, b);

function lies(p: Pt, { from, to }: Side): boolean {
  return from.z === to.z ? p.z === from.z && within(p.x, from.x, to.x) : p.x === from.x && within(p.z, from.z, to.z);
}

interface Stub { readonly edge: StreetEdge; readonly portal: StreetNode; readonly far: StreetNode }

function stubsOf(work: Work): readonly Stub[] {
  const { x: hx, z: hz } = work.network.halfExtentCm;
  return [...work.nodes.values()].filter(node => node.kind === 'portal' && (Math.abs(node.x) === hx || Math.abs(node.z) === hz)).flatMap(portal =>
    [...work.edges.values()].filter(edge => edge.from === portal.id || edge.to === portal.id)
      .map(edge => ({ edge, portal, far: work.nodes.get(edge.from === portal.id ? edge.to : edge.from)! })));
}

function frameGap(work: Work, stubs: readonly Stub[]): number {
  const { x: hx, z: hz } = work.network.halfExtentCm;
  const own = new Set(stubs.flatMap(({ portal, far }) => [portal.id, far.id]));
  let gap = Infinity;
  for (const edge of work.edges.values()) {
    if (own.has(edge.from) || own.has(edge.to)) continue;
    for (const p of samplesOf(work, edge)) gap = Math.min(gap, hx - Math.abs(p.x), hz - Math.abs(p.z));
  }
  return gap;
}

function crossingsAt(work: Work, stubs: readonly Stub[], inset: number): { readonly work: Work; readonly ends: readonly StreetNode[] } {
  let current = work;
  const ends: StreetNode[] = [];
  for (const { edge, portal, far } of stubs) {
    if (inset === STREET_BORDER_STUB_CM) { ends.push(far); continue; }
    const sign = Math.abs(portal.x) === work.network.halfExtentCm.x ? { x: Math.sign(portal.x), z: 0 } : { x: 0, z: Math.sign(portal.z) };
    const point = { x: portal.x - sign.x * inset, z: portal.z - sign.z * inset };
    const cut = splitAt(current, { edge, point, along: 0, total: 0, tangent: sign });
    current = cut.work;
    ends.push(cut.node);
  }
  return { work: current, ends };
}

function loopEdge(from: StreetNode, to: StreetNode, id: string, corner: Pt | undefined): StreetEdge {
  const flat = streetEdge(id, STREET_PERIMETER_STROKE, from, to);
  if (!corner) return flat;
  const left = { x: from.z - to.z, z: to.x - from.x };
  const side = Math.sign(left.x * (corner.x - (from.x + to.x) / 2) + left.z * (corner.z - (from.z + to.z) / 2));
  const sagittaCm = side * Math.floor(sagittaFor(from, to, CORNER_RADIUS_CM, 1));
  return { ...flat, sagittaCm, lengthCm: arcLengthCm({ a: from, b: to, s: sagittaCm }) };
}

/** A 10 m inset fails junction resolution on the arterial stubs; 15 m is the closest that resolves. */
export function perimeterRoad(merged: StreetNetwork): StreetDensity | null {
  const base = workOf(merged, new Map(merged.nodes.map(node => [node.id, node] as const)), new Map(merged.edges.map(edge => [edge.id, edge] as const)));
  const stubs = stubsOf(base);
  const gap = frameGap(base, stubs);
  const inset = INSETS_CM.find(candidate => gap - candidate >= CLEAR_CM);
  if (inset === undefined) return null;
  const { work, ends } = crossingsAt(base, stubs, inset);
  const network = work.network;
  const { x: hx, z: hz } = network.halfExtentCm;
  const x = hx - inset, z = hz - inset, r = CORNER_RADIUS_CM;
  const corners: readonly Pt[] = [{ x, z: -z }, { x, z }, { x: -x, z }, { x: -x, z: -z }];
  const sides: readonly Side[] = [
    { from: { x: r - x, z: -z }, to: { x: x - r, z: -z } }, { from: { x, z: r - z }, to: { x, z: z - r } },
    { from: { x: x - r, z }, to: { x: r - x, z } }, { from: { x: -x, z: z - r }, to: { x: -x, z: r - z } },
  ];
  const crossed = new Map<string, StreetNode>();
  const bulge = new Map<string, Pt>();
  const chain: StreetNode[] = [];
  sides.forEach((side, k) => {
    const hits = ends.filter(end => lies(end, side)).sort((p, q) => dist(side.from, p) - dist(side.from, q))
      .map((end): StreetNode => ({ ...end, kind: 'junction', degree: 4 }));
    for (const hit of hits) crossed.set(hit.id, hit);
    const path = [bendAt(side.from), ...hits, bendAt(side.to)];
    bulge.set(path[path.length - 1]!.id, corners[k]!);
    chain.push(...path);
  });
  if (!crossed.size) return null;
  if (chain.some((node, k) => !bulge.has(node.id) && dist(node, chain[(k + 1) % chain.length]!) < MIN_GAP_CM)) return null;
  const edges = chain.map((from, k) => loopEdge(from, chain[(k + 1) % chain.length]!, `${STREET_PERIMETER_STROKE}:${k}`, bulge.get(from.id)));
  const nodes = new Map(network.nodes.map(node => [node.id, node] as const));
  for (const node of chain) nodes.set(node.id, crossed.get(node.id) ?? node);
  const owners = new Map<string, string>([...edges.map(edge => edge.id), ...chain.map(node => node.id)].map(id => [id, STREET_PERIMETER_KEY] as const));
  return { network: { ...network, nodes: [...nodes.values()], edges: [...network.edges, ...edges] }, owners };
}

export const STREAM_PERIMETER_INSET_CM = 1500;

export interface StreamPerimeterFrame {
  readonly box: Rect;
  readonly window: Rect;
  readonly xBorders: readonly number[];
  readonly zBorders: readonly number[];
  readonly exits?: readonly StreetPointCm[];
}

const onRect = (p: Pt, rect: Rect): boolean => p.x >= rect.minX && p.x <= rect.maxX && p.z >= rect.minZ && p.z <= rect.maxZ;
const onFrame = (p: Pt, rect: Rect): boolean => p.x === rect.minX || p.x === rect.maxX || p.z === rect.minZ || p.z === rect.maxZ;

function cutBoundaryStubs(work: Work, box: Rect, exits: readonly Pt[]): { readonly work: Work; readonly crossings: StreetNode[]; readonly open: StreetNode[] } {
  const portals = [...work.nodes.values()].filter(node => node.kind === 'portal' && (node.x === box.minX || node.x === box.maxX || node.z === box.minZ || node.z === box.maxZ))
    .sort((p, q) => (p.id < q.id ? -1 : 1));
  let current = work;
  const crossings: StreetNode[] = [];
  const open: StreetNode[] = [];
  for (const portal of portals) {
    const edge = [...current.edges.values()].find(candidate => candidate.from === portal.id || candidate.to === portal.id);
    if (!edge) continue;
    const sign = portal.x === box.minX || portal.x === box.maxX ? { x: Math.sign(portal.x - (box.minX + box.maxX) / 2), z: 0 } : { x: 0, z: Math.sign(portal.z - (box.minZ + box.maxZ) / 2) };
    const point = { x: portal.x - sign.x * STREAM_PERIMETER_INSET_CM, z: portal.z - sign.z * STREAM_PERIMETER_INSET_CM };
    const cut = splitAt(current, { edge, point, along: 0, total: 0, tangent: sign });
    crossings.push(cut.node);
    if (exits.some(exit => exit.x === portal.x && exit.z === portal.z)) {
      current = cut.work;
      open.push(portal);
      continue;
    }
    const edges = new Map(cut.work.edges);
    for (const [id, piece] of edges) if (piece.from === portal.id || piece.to === portal.id) edges.delete(id);
    const nodes = new Map(cut.work.nodes);
    nodes.delete(portal.id);
    current = workOf(cut.work.network, nodes, edges, cut.work.roots);
  }
  return { work: current, crossings, open };
}

function exitEdge(cut: Work, portal: StreetNode, frameZ: number): { readonly node: StreetNode; readonly edge: StreetEdge } | null {
  const stub = [...cut.edges.values()].find(edge => edge.from === portal.id || edge.to === portal.id);
  if (!stub || frameZ >= portal.z) return null;
  const node: StreetNode = { id: `n:${portal.x}:${frameZ}`, x: portal.x, z: frameZ, kind: 'portal', degree: 1 };
  return { node, edge: { ...stub, id: `pm/exit/${portal.id}`, from: portal.id, to: node.id, sagittaCm: 0, lengthCm: arcLengthCm({ a: portal, b: node, s: 0 }) } };
}

export function streamPerimeter(work: Work, frame: StreamPerimeterFrame): Work {
  const { box, window } = frame;
  const { work: cut, crossings, open } = cutBoundaryStubs(work, box, frame.exits ?? []);
  if (!crossings.length) return work;
  const inset = STREAM_PERIMETER_INSET_CM, r = CORNER_RADIUS_CM;
  const x0 = box.minX + inset, x1 = box.maxX - inset, z0 = box.minZ + inset, z1 = box.maxZ - inset;
  const corners: readonly Pt[] = [{ x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }, { x: x0, z: z0 }];
  const sides: readonly (Side & { readonly along: 'x' | 'z'; readonly through: readonly number[] })[] = [
    { from: { x: x0 + r, z: z0 }, to: { x: x1 - r, z: z0 }, along: 'x', through: frame.xBorders }, { from: { x: x1, z: z0 + r }, to: { x: x1, z: z1 - r }, along: 'z', through: frame.zBorders },
    { from: { x: x1 - r, z: z1 }, to: { x: x0 + r, z: z1 }, along: 'x', through: frame.xBorders }, { from: { x: x0, z: z1 - r }, to: { x: x0, z: z0 + r }, along: 'z', through: frame.zBorders },
  ];
  const chain: StreetNode[] = [];
  const bulge = new Map<string, Pt>();
  sides.forEach((side, k) => {
    const fixed = side.along === 'x' ? 'z' : 'x';
    const span = [side.from[side.along], side.to[side.along]];
    const lo = Math.min(...span), hi = Math.max(...span);
    const borders = side.through.filter(at => at > lo && at < hi).map((at): StreetNode => bendAt(side.along === 'x' ? { x: at, z: side.from.z } : { x: side.from.x, z: at }));
    const hits = crossings.filter(node => node[fixed] === side.from[fixed] && node[side.along] > lo && node[side.along] < hi)
      .map((node): StreetNode => ({ ...node, kind: 'junction', degree: 3 }));
    const path = [bendAt(side.from), ...borders, ...hits, bendAt(side.to)].sort((p, q) => dist(side.from, p) - dist(side.from, q));
    bulge.set(path[path.length - 1]!.id, corners[k]!);
    chain.push(...path);
  });
  const nodes = new Map(cut.nodes);
  const edges = new Map(cut.edges);
  for (const portal of open) {
    const outer = exitEdge(cut, portal, window.minZ);
    if (!outer) continue;
    nodes.set(outer.node.id, outer.node);
    edges.set(outer.edge.id, outer.edge);
  }
  chain.forEach((from, k) => {
    const to = chain[(k + 1) % chain.length]!;
    if (!onRect(from, window) || !onRect(to, window)) return;
    const loop = loopEdge(from, to, `pm/${from.id}/${to.id}`, bulge.get(from.id));
    edges.set(loop.id, loop);
    nodes.set(from.id, nodes.get(from.id) ?? from);
    nodes.set(to.id, nodes.get(to.id) ?? to);
  });
  const degree = new Map<string, number>();
  for (const edge of edges.values()) for (const id of [edge.from, edge.to]) degree.set(id, (degree.get(id) ?? 0) + 1);
  for (const [id, node] of nodes) {
    const count = degree.get(id) ?? 0;
    if (count === 0) { nodes.delete(id); continue; }
    const kind = node.kind === 'ring' ? node.kind : count === 1 && onFrame(node, window) ? 'portal' : count >= 3 ? 'junction' : 'bend';
    nodes.set(id, { ...node, kind, degree: count });
  }
  return workOf(cut.network, nodes, edges, cut.roots);
}
