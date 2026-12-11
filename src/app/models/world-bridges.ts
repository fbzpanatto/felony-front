import type { DistrictPoint } from './organic-district-geometry';
import type { StreetGeometry } from './organic-street-geometry';
import { streetEdgeSamples, streetHalfWidthsCm, type StreetEdge, type StreetNetwork } from './organic-street-network';
import { RIVER_WATER_HALF_CM, riverCentreZ } from './world-rivers';

export const BRIDGE_MAX_GRADE = 0.075;
export const BRIDGE_CREST_M = 0.8;
const SAMPLE_CM = 400;
const NEAR_EDGE_CM = 8000;
const MIN_RAMP_M = 8;
const SEAM_REACH_M = 2;

export interface ChainLink { readonly edge: StreetEdge; readonly first: number; readonly last: number; readonly startsAtFrom: boolean }
export interface StrokeChain { readonly points: readonly DistrictPoint[]; readonly links: readonly ChainLink[] }

export interface RiverSpan {
  readonly chain: readonly DistrictPoint[];
  readonly cum: readonly number[];
  readonly s0: number;
  readonly s1: number;
  readonly halfWidthM: number;
  readonly crestM: number;
  readonly box: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
}

export interface DeckSample { y: number; dy: number; tx: number; tz: number }

export function strokeChains(network: StreetNetwork, edges: readonly StreetEdge[]): StrokeChain[] {
  const nodes = new Map(network.nodes.map(node => [node.id, node] as const));
  const groups = new Map<string, StreetEdge[]>();
  for (const edge of edges) groups.set(`${edge.strokeId}|${edge.class}`, [...(groups.get(`${edge.strokeId}|${edge.class}`) ?? []), edge]);
  const chains: StrokeChain[] = [];
  for (const group of groups.values()) {
    const degree = new Map<string, number>();
    for (const edge of group) for (const id of [edge.from, edge.to]) degree.set(id, (degree.get(id) ?? 0) + 1);
    const used = new Set<StreetEdge>();
    const starts = [...group.flatMap(edge => [edge.from, edge.to]).filter(id => degree.get(id) === 1), ...group.map(edge => edge.from)];
    for (const first of starts) {
      let at = first;
      const chain: DistrictPoint[] = [];
      const links: ChainLink[] = [];
      for (let next = group.find(edge => !used.has(edge) && (edge.from === at || edge.to === at)); next; next = group.find(edge => !used.has(edge) && (edge.from === at || edge.to === at))) {
        used.add(next);
        const node = nodes.get(at)!;
        const samples = streetEdgeSamples(network, next, SAMPLE_CM).map((p): DistrictPoint => ({ x: p.x / 100, z: p.z / 100 }));
        const head = samples[0]!, tail = samples[samples.length - 1]!;
        const forward = Math.hypot(head.x - node.x / 100, head.z - node.z / 100) <= Math.hypot(tail.x - node.x / 100, tail.z - node.z / 100);
        const from = chain.length ? chain.length - 1 : 0;
        chain.push(...(forward ? samples : [...samples].reverse()).slice(chain.length ? 1 : 0));
        links.push({ edge: next, first: from, last: chain.length - 1, startsAtFrom: next.from === at });
        at = next.from === at ? next.to : next.from;
      }
      if (chain.length > 1) chains.push({ points: chain, links });
    }
  }
  return chains;
}

export function riverNearEdges(seed: string, network: StreetNetwork): StreetEdge[] {
  const nodes = new Map(network.nodes.map(node => [node.id, node] as const));
  return network.edges.filter(edge => {
    const ends = [nodes.get(edge.from), nodes.get(edge.to)];
    return ends.every(node => node) && ends.some(node => Math.abs(node!.z - riverCentreZ(seed, node!.x)) < NEAR_EDGE_CM);
  });
}

function waterEndLast(chain: StrokeChain, wet: (p: DistrictPoint) => boolean): StrokeChain | null {
  const last = chain.points.length - 1;
  const first = wet(chain.points[0]!);
  if (first === wet(chain.points[last]!)) return null;
  if (!first) return chain;
  return {
    points: [...chain.points].reverse(),
    links: [...chain.links].reverse().map(link => ({ edge: link.edge, first: last - link.last, last: last - link.first, startsAtFrom: !link.startsAtFrom })),
  };
}

export function riverSpans(seed: string, network: StreetNetwork, geometry: StreetGeometry): readonly RiverSpan[] {
  const near = riverNearEdges(seed, network);
  if (near.length === 0) return [];
  const wet = (p: DistrictPoint): boolean => Math.abs(p.z * 100 - riverCentreZ(seed, p.x * 100)) < RIVER_WATER_HALF_CM;
  const roles = new Map(network.edges.map(edge => [edge.id, edge.role] as const));
  const mouths = new Map<string, { readonly bank: boolean; readonly trimCm: number }>();
  for (const junction of geometry.junctions) {
    const bank = junction.mouths.some(mouth => roles.get(mouth.edgeId) === 'marginal');
    for (const mouth of junction.mouths) mouths.set(`${mouth.edgeId}:${mouth.end}`, { bank, trimCm: mouth.trimCm });
  }
  const spans: RiverSpan[] = [];
  for (const cls of new Set(near.map(edge => edge.class))) {
    for (const found of strokeChains(network, near.filter(edge => edge.class === cls))) {
      const chain = waterEndLast(found, wet);
      if (!chain) continue;
      const mouthOf = (link: ChainLink): { readonly bank: boolean; readonly trimCm: number } | undefined => mouths.get(`${link.edge.id}:${link.startsAtFrom ? 'from' : 'to'}`);
      const head = [...chain.links].reverse().find(link => mouthOf(link)?.bank);
      if (!head) continue;
      const points = chain.points.slice(head.first);
      const cum: number[] = [0];
      for (let k = 1; k < points.length; k++) cum.push(cum[k - 1]! + Math.hypot(points[k]!.x - points[k - 1]!.x, points[k]!.z - points[k - 1]!.z));
      const s0 = mouthOf(head)!.trimCm / 100, s1 = cum[cum.length - 1]!;
      if (s1 - s0 < MIN_RAMP_M) continue;
      const halfWidthM = streetHalfWidthsCm(cls).b / 100;
      spans.push({
        chain: points, cum, s0, s1, halfWidthM, crestM: BRIDGE_CREST_M,
        box: {
          minX: Math.min(...points.map(p => p.x)) - halfWidthM, maxX: Math.max(...points.map(p => p.x)) + halfWidthM,
          minZ: Math.min(...points.map(p => p.z)) - halfWidthM, maxZ: Math.max(...points.map(p => p.z)) + halfWidthM,
        },
      });
    }
  }
  return spans;
}

export function spanHeight(span: RiverSpan, x: number, z: number, out: DeckSample): boolean {
  const { chain, cum } = span;
  const last = chain.length - 2;
  let best = Infinity, at = 0, tx = 0, tz = 0;
  for (let k = 0; k <= last; k++) {
    const a = chain[k]!, b = chain[k + 1]!;
    const dx = b.x - a.x, dz = b.z - a.z, length = cum[k + 1]! - cum[k]!;
    if (length < 1e-9) continue;
    const t = ((x - a.x) * dx + (z - a.z) * dz) / (length * length);
    if (k === last && t * length > length + SEAM_REACH_M) {
      const gap = Math.hypot(x - b.x, z - b.z);
      if (gap < best) { best = gap; at = -1; }
      continue;
    }
    const c = k === last ? Math.max(0, t) : Math.min(1, Math.max(0, t));
    const d = Math.hypot(x - a.x - dx * c, z - a.z - dz * c);
    if (d >= best) continue;
    best = d;
    at = cum[k]! + length * Math.min(1, c);
    tx = dx / length;
    tz = dz / length;
  }
  if (best > span.halfWidthM || at < span.s0) return false;
  const u = (at - span.s0) / (span.s1 - span.s0), run = span.s1 - span.s0;
  out.y = span.crestM * (1 - Math.cos(Math.PI * u)) / 2;
  out.dy = span.crestM * Math.PI * Math.sin(Math.PI * u) / (2 * run);
  out.tx = tx;
  out.tz = tz;
  return true;
}

const SCRATCH: DeckSample = { y: 0, dy: 0, tx: 0, tz: 0 };

export function deckAt(spans: readonly RiverSpan[], x: number, z: number, out: DeckSample): boolean {
  let found = false;
  for (const span of spans) {
    const { box } = span;
    if (x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ || !spanHeight(span, x, z, SCRATCH)) continue;
    if (found && SCRATCH.y >= out.y) continue;
    found = true;
    out.y = SCRATCH.y;
    out.dy = SCRATCH.dy;
    out.tx = SCRATCH.tx;
    out.tz = SCRATCH.tz;
  }
  return found;
}
