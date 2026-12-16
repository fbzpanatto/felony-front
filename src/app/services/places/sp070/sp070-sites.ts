import { spanHeight } from '../real-road/road-strip';
import { RETURN_Z } from './sp070-closure';
import type { Vector2 } from 'three';
import { SIDEWALK_H } from '../../../models/city-levels';
import { EDGE_INSET, LANE_WIDTH, RAIL_OFFSET, type RealRoad, type RoadSection } from '../real-road/real-road';
import type { Sp070Carriageway, Sp070Pack, Sp070Poi } from './sp070-pack';

export const BOOTH_SLOW_HALF_M = 30;
export const BOOTH_CAP_MPS = 4;
export const STATION_LANE_CAP_MPS = 5;
export const TOLL_PAY_MAX_MPS = 6;
export const SIGN_BEFORE_M = 300;
export const SP070_FUEL_TARGET = Object.freeze({ x: 2369.06, z: -12251.335 });
export const SP070_TOLL_POIS = Object.freeze({
  e: Object.freeze({ x: 178.605, z: -4058.279 }),
  w: Object.freeze({ x: 145.907, z: -4060.109 }),
});

const STATION_HALF_M = 110;
const PAD_W = 34;
export const PAD_RAMP_M = 50;
export const PAD_DROP_M = 0.03;
export const PAD_OVERLAP_M = 0.5;
const SITE_SETBACK_M = 20;
const FORECOURT_LATERAL_M = 4;
const ISLAND_LENGTH_M = 24;
const ISLAND_EDGE_WIDTH_M = 1.3;
const ISLAND_WIDTH_M = 1.6;
const ISLAND_EDGE_SHIFT_M = 0.35;
const OUTLINE_EVERY = 2;
const SEPARATOR_EVERY = 6;
const SEPARATOR_HALF_W_M = 0.2;
export const SEPARATOR_REACH_M = RAIL_OFFSET + 0.14;
const PITCH_SPAN_M = 20;
const SETTLED_EPS_M = 1e-6;

type Sample = ReturnType<RealRoad['sample']>;
interface Plan { x: number; y: number }

/** Local axes: e1 = (cos, sin), e2 = (-sin, cos); hx runs along e1 and hz along e2. */
export interface Sp070Obb { readonly cx: number; readonly cz: number; readonly hx: number; readonly hz: number; readonly cos: number; readonly sin: number }

export interface Sp070Plaza {
  readonly id: 'sp070-e' | 'sp070-w' | 'cacapava-e' | 'cacapava-w';
  readonly c: Sp070Carriageway;
  readonly meters: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly tx: number;
  readonly tz: number;
  readonly lanes: number;
  readonly radius: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly islands: readonly Sp070Obb[];
  readonly sign: { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number };
}

export interface Sp070Station {
  readonly meters: number;
  readonly from: number;
  readonly to: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly radius: number;
  readonly lateral: number;
}

export interface OutlinePoint { readonly x: number; readonly z: number; readonly hx: number; readonly hz: number }

export interface Sp070Sites {
  readonly plazas: readonly Sp070Plaza[];
  readonly station: Sp070Station;
  readonly outline: readonly OutlinePoint[];
  readonly separator: { readonly from: number; readonly to: number };
  capAt(c: Sp070Carriageway, meters: number): number | null;
  padAt(meters: number): number;
  stationHeight(x: number, z: number): number;
  padHeight(x: number, z: number, meters: number): number | null;
  widen(sample: Sample, x: number, z: number, contact?: boolean): Sample;
  onPad(x: number, z: number): boolean;
  skipEdge(section: RoadSection, side: -1 | 1): boolean;
  pushOut(pos: Plan, radius: number, out: Vector2): boolean;
  addBoxes(boxes: readonly Sp070Obb[]): void;
}

export function sectionAt(sections: readonly RoadSection[], meters: number): RoadSection {
  return sections[sectionIndex(sections,meters)]!;
}

function sectionIndex(sections: readonly RoadSection[], meters: number): number {
  let lo = 0, hi = sections.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (sections[mid]!.meters <= meters) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function settledAt(section: RoadSection): boolean {
  return Math.abs(section.radius - (section.layout.lanes * LANE_WIDTH / 2 + EDGE_INSET)) < SETTLED_EPS_M;
}

function islandsOf(section: RoadSection, lanes: number): Sp070Obb[] {
  return Array.from({ length: lanes }, (_, k): Sp070Obb => {
    const edge = k === 0;
    const offset = edge ? lanes * LANE_WIDTH / 2 + ISLAND_EDGE_SHIFT_M : (lanes / 2 - k) * LANE_WIDTH;
    return {
      cx: section.p.x + section.tz * offset, cz: section.p.z - section.tx * offset,
      hx: (edge ? ISLAND_EDGE_WIDTH_M : ISLAND_WIDTH_M) / 2, hz: ISLAND_LENGTH_M / 2, cos: section.tz, sin: -section.tx,
    };
  });
}

function pitchAt(road: RealRoad, meters: number): number {
  const a = sectionAt(road.sections, meters - PITCH_SPAN_M), b = sectionAt(road.sections, meters + PITCH_SPAN_M);
  return b.meters > a.meters ? Math.atan2(b.p.y - a.p.y, b.meters - a.meters) : 0;
}

function plazaOf(poi: Sp070Poi, road: RealRoad): Sp070Plaza {
  const meters = road.sample(poi.x, poi.z).along;
  const s = sectionAt(road.sections, meters);
  if (!settledAt(s)) throw new Error(`SP-070 toll ${poi.c} is not on a settled lane count`);
  const before = sectionAt(road.sections, meters - SIGN_BEFORE_M);
  const reach = before.radius + 2;
  return {
    id: poi.plaza ?? (poi.c === 'e' ? 'sp070-e' : 'sp070-w'), c: poi.c, meters, x: s.p.x, y: s.p.y, z: s.p.z, tx: s.tx, tz: s.tz,
    lanes: s.layout.lanes, radius: s.radius, yaw: Math.atan2(s.tx, s.tz), pitch: pitchAt(road, meters), islands: islandsOf(s, s.layout.lanes),
    sign: { x: before.p.x - before.tz * reach, y: before.p.y, z: before.p.z + before.tx * reach, yaw: Math.atan2(before.tx, before.tz) + Math.PI },
  };
}

function stationOf(poi: Sp070Poi, road: RealRoad): Sp070Station {
  const meters = road.sample(poi.x, poi.z).along;
  const s = sectionAt(road.sections, meters);
  const reach = s.radius + SITE_SETBACK_M;
  return {
    meters, from: meters - STATION_HALF_M, to: meters + STATION_HALF_M,
    x: s.p.x - s.tz * reach, y: s.p.y - PAD_DROP_M - SIDEWALK_H, z: s.p.z + s.tx * reach, yaw: Math.atan2(s.tx, s.tz), pitch: pitchAt(road, meters),
    radius: s.radius, lateral: s.radius + FORECOURT_LATERAL_M,
  };
}

function pushObb(pos: Plan, radius: number, box: Sp070Obb): { nx: number; nz: number } | null {
  const dx = pos.x - box.cx, dz = pos.y - box.cz;
  const u = dx * box.cos + dz * box.sin, w = -dx * box.sin + dz * box.cos;
  const eu = u - Math.max(-box.hx, Math.min(box.hx, u)), ew = w - Math.max(-box.hz, Math.min(box.hz, w));
  const gap = Math.hypot(eu, ew);
  if (gap >= radius) return null;
  let nu: number, nw: number, push: number;
  if (gap > 1e-9) {
    nu = eu / gap;
    nw = ew / gap;
    push = radius - gap;
  } else if (box.hx - Math.abs(u) < box.hz - Math.abs(w)) {
    nu = u < 0 ? -1 : 1;
    nw = 0;
    push = radius + box.hx - Math.abs(u);
  } else {
    nu = 0;
    nw = w < 0 ? -1 : 1;
    push = radius + box.hz - Math.abs(w);
  }
  const nx = nu * box.cos - nw * box.sin, nz = nu * box.sin + nw * box.cos;
  pos.x += nx * push;
  pos.y += nz * push;
  return { nx, nz };
}

export function sp070Sites(pack: Sp070Pack, e: RealRoad, w: RealRoad): Sp070Sites {
  const roads: Record<Sp070Carriageway, RealRoad> = { e, w };
  const plazas = pack.pois.filter(poi => poi.kind === 'toll').map(poi => plazaOf(poi, roads[poi.c]));
  const fuel = pack.pois.find(poi => poi.kind === 'fuel' && poi.c === 'e');
  if (!fuel || plazas.length !== (pack.townLoopCm ? 4 : 2)) throw new Error('SP-070 pack lacks its toll or fuel points');
  const station = stationOf(fuel, e);
  const boxes: Sp070Obb[] = plazas.flatMap(plaza => [...plaza.islands]);
  const padAt = (meters: number): number => Math.max(0, Math.min(PAD_W, PAD_W * (meters - station.from) / PAD_RAMP_M, PAD_W * (station.to - meters) / PAD_RAMP_M));
  const inWindow = e.sections.filter(s => s.meters > station.from && s.meters < station.to);
  const windowSet = new Set<RoadSection>(inWindow);
  const outline = inWindow.filter((_, k) => k % OUTLINE_EVERY === 0 || k === inWindow.length - 1).map((s): OutlinePoint => {
    const reach = s.radius + RAIL_OFFSET + padAt(s.meters);
    return { x: s.p.x - s.tz * reach, z: s.p.z + s.tx * reach, hx: s.tz, hz: -s.tx };
  });
  const separator = { from: station.from + PAD_RAMP_M, to: station.to - PAD_RAMP_M };
  const picks = inWindow.filter(s => s.meters >= separator.from && s.meters <= separator.to)
    .filter((_, k, list) => k % SEPARATOR_EVERY === 0 || k === list.length - 1);
  const reachOf = (s: RoadSection): { x: number; z: number } => ({ x: s.p.x - s.tz * (s.radius + SEPARATOR_REACH_M), z: s.p.z + s.tx * (s.radius + SEPARATOR_REACH_M) });
  picks.slice(1).forEach((s, k) => {
    const a = reachOf(picks[k]!), b = reachOf(s);
    const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
    if (length < 1e-6) return;
    boxes.push({ cx: (a.x + b.x) / 2, cz: (a.z + b.z) / 2, hx: SEPARATOR_HALF_W_M, hz: length / 2 + 0.05, cos: dz / length, sin: -dx / length });
  });
  const rightOf = (sample: Sample, x: number, z: number): boolean => {
    const s = sectionAt(e.sections, sample.along);
    return (x - s.p.x) * s.tz - (z - s.p.z) * s.tx < 0;
  };
  const padHeight = (x: number, z: number, meters: number): number | null => {
    const index = sectionIndex(e.sections, meters);
    for (let i = index-1; i <= index+1; i++) {
      const a = e.sections[i], b = e.sections[i+1];
      if (!a || !b || a.meters < station.from || b.meters > station.to) continue;
      const y = spanHeight(a,b,x,z, PAD_OVERLAP_M-a.radius, PAD_OVERLAP_M-b.radius,
        -a.radius-padAt(a.meters), -b.radius-padAt(b.meters), -PAD_DROP_M);
      if (y !== -Infinity) return y;
    }
    return null;
  };
  const widen = (sample: Sample, x: number, z: number, contact = false): Sample => {
    const pad = padAt(sample.along);
    if (!pad || !rightOf(sample,x,z)) return sample;
    const height = contact && sample.offset > sample.radius + RAIL_OFFSET
      ? padHeight(x,z,sample.along) ?? sample.height : sample.height;
    return { ...sample, radius: sample.radius + pad, height };
  };
  return {
    plazas, station, outline, separator, padAt, padHeight, widen,
    stationHeight: (x,z) => widen(e.surfaceSample(x,z),x,z,true).height,
    capAt: (c, meters) => plazas.some(plaza => plaza.c === c && Math.abs(meters - plaza.meters) <= BOOTH_SLOW_HALF_M) ? BOOTH_CAP_MPS : null,
    onPad: (x, z) => {
      const sample = e.sample(x, z), pad = padAt(sample.along);
      return pad > 0 && sample.offset <= sample.radius + pad && rightOf(sample, x, z);
    },
    skipEdge: (section, side) => side < 0 ? windowSet.has(section) : !!pack.townLoopCm &&
      (Math.abs(section.p.z - RETURN_Z) < 29 || Math.abs(section.p.z + 25920) < 43 || section.p.z < -31400),
    pushOut: (pos, radius, out) => {
      let nx = 0, nz = 0;
      for (const box of boxes) {
        const hit = pushObb(pos, radius, box);
        if (!hit) continue;
        nx += hit.nx;
        nz += hit.nz;
      }
      if (!nx && !nz) return false;
      out.set(nx, nz).normalize();
      return true;
    },
    addBoxes: list => { boxes.push(...list); },
  };
}
