import { pacer } from '../../city/street-pacer';
import { markingGapSteps, TownEdgePaint } from './town-markings';
import { TownGrade } from './town-grade';
import { tip, TownCorners } from './town-corners';
import { drawOutline, type Paving } from './town-outline';
import { roundInnerKerbs } from './town-cross-sections';
import { TILE_WIDTH_M as W, TILE_DEPTH_M as D } from '../../../models/world-descriptor';
import { MathUtils, Vector2, Vector3 } from 'three';
import { EDGE_INSET, LANE_WIDTH, RAIL_OFFSET, type RoadSection } from '../real-road/real-road';
import { ENTRANCE_SPLIT as SPLIT, type TownPack, type TownSpan, type TownTile } from './town-pack';
import type { EdgePaint } from '../real-road/road-border';
import type { TownDeck } from './town-deck';
import type { TownBarriers } from './town-walls';

const sides = [-1, 1] as const;
const CONTEXT = 40;
const KERB_STEP = 4 * Math.PI / 180;

function continuation(links: TownSpan[], span: TownSpan, node: number) {
  if (links.length === 2) return links[0] === span ? links[1] : links[0];
  if (links.length < 3 || node === SPLIT) return;
  if (span.road.junction === 'roundabout') {
    return links.find(s => s !== span && s.road.junction === 'roundabout');
  }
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

export function endpoint(pack: TownPack, span: TownSpan, end: boolean, gaps: ReadonlyMap<number, number>, summit?: RoadSection) {
  const node = end ? span.b : span.a;
  const own = pack.connections.get(node)!, joint = pack.joints.get(node);
  const links = joint ? [...own, ...joint] : own;
  const scale = Math.sqrt(span.invLengthSq);
  const tangent = new Vector3(span.dx * scale, 0, span.dz * scale);
  let slope = span.dy * scale;
  let radius = end ? span.endRadius : span.radius;
  let widthSlope = 0;
  const other = continuation(links, span, node);
  if (other) {
    const factor = Math.sqrt(other.invLengthSq) * (end === (node === other.a) ? 1 : -1);
    tangent.add(new Vector3(other.dx * factor, 0, other.dz * factor)).normalize();
    slope = (slope + other.dy * factor) / 2;
    if (links.length === 2) {
      radius = Math.max(radius, node === other.a ? other.radius : other.endRadius);
      const before = (span.endRadius-span.radius)*scale;
      const after = (other.endRadius-other.radius)*factor;
      if (before*after > 0) widthSlope = 2*before*after/(before+after);
    }
  }
  const junction = own.length > 2 && node !== SPLIT;
  if (junction) slope = 0;
  if (node === 0 && summit) tangent.set(-summit.tx, 0, -summit.tz);
  if (node === SPLIT) tangent.set(0, 0, Math.sign(span.dz));
  tangent.y = slope;
  const p = new Vector3(span.x, span.y, span.z);
  if (end) p.add(new Vector3(span.dx, span.dy, span.dz));
  const cap = junction && (span.road.junction === 'roundabout' || !own.some(s => s.road.junction === 'roundabout'));
  return { p, tangent, radius, widthSlope, junction: cap, gap: gaps.get(node) ?? 0 };
}

function pavementBands(p: Vector3, tx: number, tz: number, radius: number, grade: TownGrade) {
  if (radius <= LANE_WIDTH + EDGE_INSET) return 6;
  const dx = tz*radius, dz = -tx*radius;
  const center = grade.at(p.x,p.z,p.y);
  const crown = (grade.at(p.x+dx,p.z+dz,p.y) + grade.at(p.x-dx,p.z-dz,p.y))/2 - center;
  if (Math.abs(crown) < .03) return 6;
  return radius > 8 ? 24 : 12;
}

export function section(a: ReturnType<typeof endpoint>, b: ReturnType<typeof endpoint>, span: TownSpan, length: number, index: number, count: number, grade: TownGrade): RoadSection {
  const t = index / count;
  const p = a.p.clone().lerp(b.p, t * t * (3 - 2 * t))
    .addScaledVector(a.tangent, length * t * (1 - t) ** 2)
    .addScaledVector(b.tangent, -length * t * t * (1 - t));
  const tangent = a.tangent.clone().lerp(b.tangent, t);
  tangent.y = 0;
  tangent.normalize();
  const radius = span.corridor || span.road.oneWay || a.radius === b.radius
    ? MathUtils.lerp(a.radius, b.radius, t)
    : MathUtils.lerp(a.radius, b.radius, t*t*(3-2*t)) +
      length*t*(1-t)*((1-t)*a.widthSlope - t*b.widthSlope);
  const portal = (index === 0 && span.a === 0) || (index === count && span.b === 0);
  const bands = portal ? 1 : pavementBands(p,tangent.x,tangent.z,radius,grade);
  const meters = span.station + length * t;
  const crossing = t * length < a.gap || Math.max(0, count - index - 1) * length / count < b.gap;
  const trackWeight = Math.min(
    a.gap ? MathUtils.smoothstep(t * length - a.gap, 0, 2) : 1,
    b.gap ? MathUtils.smoothstep((1-t) * length - b.gap, 0, 2) : 1,
  );
  const lanes = crossing ? 1 : span.road.lanes;
  const divider = span.road.oneWay && span.road.lanes >= 2 ? span.laneWidth * span.road.lanes / 2 : 0;
  const layout = { radius, lanes, travelLanes: span.road.oneWay ? lanes : lanes / 2, divider, structure: span.road.bridge && span.road.bridge !== 'no' ? 'bridge' : 'road' };
  return { p, tx: tangent.x, tz: tangent.z, radius, meters, layout, divider, trackWeight, pavementBands: bands, leftCut: 0, rightCut: 0 };
}

export function sectionCount(span: TownSpan, a: ReturnType<typeof endpoint>, b: ReturnType<typeof endpoint>): number {
  const length = 1 / Math.sqrt(span.invLengthSq);
  // A short survey span can turn tens of degrees; the outer kerb would fan out in coarse steps.
  const turn = Math.acos(MathUtils.clamp((a.tangent.x*b.tangent.x + a.tangent.z*b.tangent.z) /
    Math.hypot(a.tangent.x, a.tangent.z) / Math.hypot(b.tangent.x, b.tangent.z), -1, 1));
  // Only a fan tighter than the road half width: a gentler span pivots its inner kerb on a shared point.
  const fan = length < turn * Math.min(a.radius, b.radius) ? Math.ceil(turn / KERB_STEP) : 0;
  return Math.max(Math.ceil(length / (span.road.junction === 'roundabout' ? .7 : 1.25)), fan);
}

export interface TownRoad {
  level: (x: number, z: number, near?: number) => number;
  flatWalk: boolean;
  sections: RoadSection[];
  spans: number[];
  caps: Map<number, RoadSection>;
  forks: RoadSection[][];
  /** Asphalt that no street strip covers. */
  paving?: Readonly<Paving>;
  parapet: (x: number, z: number) => number;
  edgeLine: (s: RoadSection, side: -1 | 1) => EdgePaint;
  walkWidth: (s: RoadSection, side: -1 | 1) => number;
  /** Sections whose own height is final. */
  settled?: (s: RoadSection) => boolean;
  lines?: boolean;
  laneCount: (s: RoadSection) => number;
  stripe: (s: RoadSection, offset: number) => boolean;
  paved: (x: number, z: number) => boolean;
  laneWidth: (s: RoadSection) => number;
  skipEdge: (s: RoadSection, side: -1 | 1) => boolean;
}

export function* townRoad(pack: TownPack, tile: TownTile, barriers: TownBarriers, summit?: RoadSection, grade = new TownGrade(pack)): Generator<void, TownRoad> {
  const sections: RoadSection[] = [], spans: number[] = [];
  const forks: RoadSection[][] = [[], []];
  const widths = new Map<RoadSection, TownSpan>();
  const rings = new Set<RoadSection>();
  const blocked = new Map<RoadSection, number>();
  const paint = new TownEdgePaint();
  const corners = new TownCorners(pack, blocked, paint);
  const caps = new Map<number, RoadSection>();
  const skipEdge = (s: RoadSection, side: -1 | 1) => !!((blocked.get(s) ?? 0) & (side < 0 ? 1 : 2));
  const halo = 64;
  const runs: RoadSection[][] = [];
  const pending: [RoadSection, RoadSection, boolean, boolean, boolean][] = [];
  let work = 0;
  const gaps = yield* markingGapSteps(pack);
  const near = pack.spans(tile);
  const outline = tile.outline && (tile.outline[pack.level] ?? { kerbs: [], paving: [] });
  for (const span of pack.spans(tile, CONTEXT)) {
    const x = span.x + span.dx / 2, z = span.z + span.dz / 2;
    const local = x >= tile.minX && x < tile.minX + W && z >= tile.minZ && z < tile.minZ + D;
    const outside = (reach: number) => x < tile.minX - reach || x > tile.minX + W + reach || z < tile.minZ - reach || z > tile.minZ + D + reach;
    // Kerb rounding reads its neighbours, so both tiles of a seam must see the same street around it.
    const context = !near.has(span) || outside(halo);
    if (outside(halo + CONTEXT) || outline && !local) continue;
    if (++work % 8 === 0) yield;
    const a = endpoint(pack, span, false, gaps, summit), b = endpoint(pack, span, true, gaps, summit);
    const fork = span.road === pack.manifest.roads[229002366] ? forks[0]
      : span.road === pack.manifest.roads[258848034] ? forks[1] : undefined;
    const length = 1 / Math.sqrt(span.invLengthSq);
    const count = sectionCount(span, a, b);
    let prev = section(a, b, span, length, 0, count, grade);
    const run = [prev];
    if (span.road.junction !== 'roundabout') runs.push(run);
    if (context) {
      for (let i = 1; i <= count; i++) run.push(section(a, b, span, length, i, count, grade));
      continue;
    }
    if (local) sections.push(prev);
    if (!outline && local && a.junction && prev.radius > (caps.get(span.a)?.radius ?? 0)) caps.set(span.a, prev);
    for (let i = 1; i <= count; i++) {
      const next = section(a, b, span, length, i, count, grade);
      if (local) {
        spans.push(sections.length - 1);
        sections.push(next);
        widths.set(prev, span);
        if (fork) fork.push(span.dz < 0 ? prev : next);
      }
      if (span.road.junction === 'roundabout') rings.add(prev).add(next);
      run.push(next);
      pending.push([prev, next, local, !!fork && prev.p.z > -73, span.road.lanes === 4]);
      prev = next;
    }
    if (!outline && local && b.junction && prev.radius > (caps.get(span.b)?.radius ?? 0)) caps.set(span.b, prev);
  }
  const drawn = {
    sections, spans, caps, forks, parapet: (x: number, z: number) => pack.parapet(x,z),
    laneCount: (s: RoadSection) => widths.get(s)!.road.lanes, laneWidth: (s: RoadSection) => widths.get(s)?.laneWidth ?? 0,
    paved: (x: number, z: number) => pack.clearance(x, z) <= 0,
    // Streets laid over each other (an avenue merged onto its midline beside its own carriageways) paint once.
    stripe: (s: RoadSection, offset: number) => {
      const span = widths.get(s);
      return !span || !pack.paintedOver(s.p.x + s.tz*offset, s.p.z - s.tx*offset, span);
    },
  };
  if (outline) return { ...drawn, level: grade.at, flatWalk: true, ...yield* drawOutline(outline, sections, spans, barriers, grade.at) };
  yield* roundInnerKerbs(runs);
  const pause = pacer();
  for (const [a, b, local, median, boulevard] of pending) {
    if (pause()) yield;
    for (const side of sides) corners.add(a, b, side, local, median && side === 1, boulevard);
  }
  const approaches = spans.length;
  const normal = new Vector2();
  yield* corners.finish(sections, spans, barriers);
  yield* paint.finish(pack, rings);
  // A removed median still needs asphalt and wheel support between the two axes.
  for (let j = 0; j < approaches; j++) {
    if (j && j % 128 === 0) yield;
    const i = spans[j];
    const start = sections[i];
    if (start.layout.structure === 'road' && !rings.has(start)) {
      start.gutters = 3 & ~(blocked.get(start) ?? 0);
    }
    if (!blocked.has(start)) continue;
    const a = sections[i], b = sections[i+1];
    a.trackWeight = b.trackWeight = 0;
    for (const side of sides) {
      if (!skipEdge(a,side)) continue;
      const narrow = a.layout.travelLanes === 1 && Math.abs(a.p.y - b.p.y) < .035 ? .87 : .51;
      // City avenues run closer together than a kerbed median needs: the strip widens until it reaches the other side.
      // A deck has nothing under a median that a wall cuts short: there the strip narrows until it fits.
      let walled = false;
      for (const radius of pack.campos ? [narrow] : pack.level > 0 ? [narrow, 1.4, 2.1, 1.1, .8, .51] : [narrow, 1.4, 2.1]) {
        const fill = (s: RoadSection) => {
          const r = side * (s.radius + radius - .18);
          const p = new Vector3(s.p.x + s.tz*r, s.p.y - .035, s.p.z - s.tx*r);
          return { ...s, gutters: 0, p, tx: s.tx*side, tz: s.tz*side, radius, layout: { ...s.layout, radius, lanes: 1 } };
        };
        const u = fill(side > 0 ? a : b), v = fill(side > 0 ? b : a);
        if ([u, v].some(({ p }) => corners.blocks(p.x, p.y, p.z))) break;
        if (pack.clearance(u.p.x,u.p.z) < -.5 && pack.clearance(v.p.x,v.p.z) < -.5) break;
        const far = (s: RoadSection) => pack.clearance(s.p.x + s.tz*radius,s.p.z - s.tx*radius);
        if (!walled && Math.min(far(u),far(v)) > .78) continue;
        if (barriers.push(u.p.x,u.p.z,radius,normal) || barriers.push(v.p.x,v.p.z,radius,normal)) {
          if (!(pack.level > 0)) break;
          walled = true;
          continue;
        }
        blocked.set(u,3);
        spans.push(sections.length);
        sections.push(u,v);
        break;
      }
    }
  }
  function edgeLine(s: RoadSection, side: -1 | 1) {
    return paint.at(tip(s, side).key);
  }
  function walkWidth(s: RoadSection, side: -1 | 1) {
    const reach = side * (s.radius + RAIL_OFFSET);
    if (!pack.campos) {
      const x = s.p.x + s.tz*reach, z = s.p.z - s.tx*reach, nx = side*s.tz, nz = -side*s.tx;
      const free = paint.room(x, z, nx, nz, 1.4);
      return Math.max(.2, Math.min(free, free - RAIL_OFFSET + pack.clearance(x + nx*free, z + nz*free)));
    }
    const outer = reach + side * 1.4;
    const room = pack.clearance(s.p.x + s.tz*outer, s.p.z - s.tx*outer);
    return MathUtils.lerp(.25, 1.4, MathUtils.smoothstep(room,.1,1.9));
  }
  const level = summit && tile.i === 0 && tile.j === 0 ? (x: number, z: number) => {
    const y = grade.at(x,z);
    if (Math.abs(z) > 8 || Math.abs(x) > summit.radius + RAIL_OFFSET + 1.5) return y;
    return MathUtils.lerp(summit.p.y,y,MathUtils.smoothstep(Math.abs(x*summit.tx+z*summit.tz),0,6));
  } : grade.at;
  return { ...drawn, level, flatWalk: !pack.campos, skipEdge, walkWidth, edgeLine };
}

/** Wheel support along every strip of a road. */
export function carry(deck: TownDeck, road: TownRoad) {
  for (const k of road.spans) {
    const a = road.sections[k];
    deck.add(a, road.sections[k + 1], road.paving && road.skipEdge(a, 1) ? 0 : undefined);
  }
}
