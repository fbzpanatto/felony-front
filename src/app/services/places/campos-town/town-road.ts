import { TownCorners } from './town-corners';
import { TILE_WIDTH_M as W, TILE_DEPTH_M as D } from '../../../models/world-descriptor';
import { MathUtils, Vector3 } from 'three';
import type { RoadSection } from '../real-road/real-road';
import { ENTRANCE_SPLIT as SPLIT, type TownPack, type TownSpan, type TownTile } from './town-pack';
import type { TownBarriers } from './town-walls';

const sides = [-1, 1] as const;

function continuation(links: TownSpan[], span: TownSpan, node: number) {
  if (links.length === 2) return links[0] === span ? links[1] : links[0];
  if (links.length < 3 || node === SPLIT) return;
  function straightest(from: TownSpan) {
    let best = .5;
    let match: TownSpan | undefined;
    for (const candidate of links) {
      if (candidate === from) continue;
      const sign = (from.a === node) === (candidate.a === node) ? -1 : 1;
      const dot = sign * (from.dx * candidate.dx + from.dz * candidate.dz)
        * Math.sqrt(from.invLengthSq * candidate.invLengthSq);
      if (dot <= best || from.road.oneWay && candidate.road.oneWay && sign < 0) continue;
      best = dot;
      match = candidate;
    }
    return match;
  }
  const other = straightest(span);
  return other && straightest(other) === span ? other : undefined;
}

function endpoint(pack: TownPack, span: TownSpan, end: boolean, summit?: RoadSection) {
  const node = end ? span.b : span.a;
  const links = pack.connections.get(node)!;
  const scale = Math.sqrt(span.invLengthSq);
  const tangent = new Vector3(span.dx * scale, 0, span.dz * scale);
  let slope = span.dy * scale;
  let radius = end ? span.endRadius : span.radius;
  const other = continuation(links, span, node);
  if (other) {
    const factor = Math.sqrt(other.invLengthSq) * (end === (node === other.a) ? 1 : -1);
    tangent.add(new Vector3(other.dx * factor, 0, other.dz * factor)).normalize();
    slope = (slope + other.dy * factor) / 2;
    radius = (radius + (node === other.a ? other.radius : other.endRadius)) / 2;
  }
  const junction = links.length > 2 && node !== SPLIT;
  if (junction) slope = 0;
  if (node === 0 && summit) tangent.set(-summit.tx, 0, -summit.tz);
  if (node === SPLIT) tangent.set(0, 0, Math.sign(span.dz));
  tangent.y = slope;
  const p = new Vector3(span.x, span.y, span.z);
  if (end) p.add(new Vector3(span.dx, span.dy, span.dz));
  return { p, tangent, radius, junction, gap: pack.markingGaps.get(node) ?? 0 };
}

function section(a: ReturnType<typeof endpoint>, b: ReturnType<typeof endpoint>, span: TownSpan, length: number, t: number): RoadSection {
  const p = a.p.clone().lerp(b.p, t * t * (3 - 2 * t))
    .addScaledVector(a.tangent, length * t * (1 - t) ** 2)
    .addScaledVector(b.tangent, -length * t * t * (1 - t));
  const tangent = a.tangent.clone().lerp(b.tangent, t);
  tangent.y = 0;
  tangent.normalize();
  const radius = MathUtils.lerp(a.radius, b.radius, t);
  const meters = span.station + length * t;
  const crossing = t * length < a.gap || (1 - t) * length < b.gap;
  const lanes = crossing || span.road.oneWay ? 1 : span.road.lanes;
  const layout = { radius, lanes, travelLanes: lanes / 2, divider: 0, structure: 'road' };
  return { p, tx: tangent.x, tz: tangent.z, radius, meters, layout, divider: 0, leftCut: 0, rightCut: 0 };
}

export interface TownRoad {
  sections: RoadSection[];
  spans: number[];
  caps: Map<number, RoadSection>;
  forks: RoadSection[][];
  laneWidth: (s: RoadSection) => number;
  skipEdge: (s: RoadSection, side: -1 | 1) => boolean;
}

export function* townRoad(pack: TownPack, tile: TownTile, barriers: TownBarriers, summit?: RoadSection): Generator<void, TownRoad> {
  const sections: RoadSection[] = [], spans: number[] = [];
  const forks: RoadSection[][] = [[], []];
  const widths = new Map<RoadSection, number>();
  const blocked = new Map<RoadSection, number>();
  const corners = new TownCorners(pack, blocked);
  const caps = new Map<number, RoadSection>();
  const skipEdge = (s: RoadSection, side: -1 | 1) => !!((blocked.get(s) ?? 0) & (side < 0 ? 1 : 2));
  let work = 0;
  for (const span of pack.spans(tile)) {
    const x = span.x + span.dx / 2, z = span.z + span.dz / 2;
    const local = x >= tile.minX && x < tile.minX + W && z >= tile.minZ && z < tile.minZ + D;
    if (x < tile.minX - 19 || x > tile.minX + W + 19 || z < tile.minZ - 19 || z > tile.minZ + D + 19) continue;
    if (++work % 40 === 0) yield;
    const a = endpoint(pack, span, false, summit), b = endpoint(pack, span, true, summit);
    const fork = span.road === pack.manifest.roads[229002366] ? forks[0]
      : span.road === pack.manifest.roads[258848034] ? forks[1] : undefined;
    const length = 1 / Math.sqrt(span.invLengthSq);
    const count = Math.ceil(length / 1.25);
    let prev = section(a, b, span, length, 0);
    if (local) sections.push(prev);
    if (local && a.junction && prev.radius > (caps.get(span.a)?.radius ?? 0)) caps.set(span.a, prev);
    for (let i = 1; i <= count; i++) {
      const next = section(a, b, span, length, i / count);
      if (local) {
        spans.push(sections.length - 1);
        sections.push(next);
        widths.set(prev, span.laneWidth);
        if (fork) fork.push(span.dz < 0 ? prev : next);
      }
      for (const side of sides) corners.add(prev, next, side, local, !!fork && side === 1 && prev.p.z > -73);
      prev = next;
    }
    if (local && b.junction && prev.radius > (caps.get(span.b)?.radius ?? 0)) caps.set(span.b, prev);
  }
  yield* corners.finish(sections, spans, barriers);
  return { sections, spans, skipEdge, caps, forks, laneWidth: (s: RoadSection) => widths.get(s)! };
}
