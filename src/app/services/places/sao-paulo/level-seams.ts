import { Vector3 } from 'three';
import { RAIL_OFFSET, type RoadSection } from '../real-road/real-road';
import { seamKey, type TownPack, type TownSpan, type TownTile } from '../campos-town/town-pack';
import type { TownRoad } from '../campos-town/town-road';
import { LEVEL_BAND, TownBarriers } from '../campos-town/town-walls';

const INSIDE = .4;
const SAME_HEIGHT = .8;
const OVERLAP = 2;
const UNDER = .03;

export type OpenAt = (x: number, z: number, y: number) => boolean;

const crossing = (others: readonly TownPack[], x: number, z: number) => others.filter(o => o.clearance(x, z, 1, false, 'any') < -INSIDE);

/** Tells whether a point beside this level's street at height y lies on the lanes of a road drawn at the same height on another level. */
export function onOtherLanes(pack: TownPack, others: readonly TownPack[]): OpenAt {
  return (x, z, y) => crossing(others, x, z).some(o => Math.abs(o.drawnLevel(x, z, y) - pack.streetLevel(x, z, y)) < SAME_HEIGHT);
}

/**
 * Each level draws its own kerbs, so a road that changes level would find a kerb and a rail across its lanes.
 * A kerb over or under another level's lanes stops only the cars nearer its own height.
 */
export class SeamBarriers extends TownBarriers {
  constructor(private readonly pack: TownPack, private readonly others: readonly TownPack[]) { super(); }

  override add(...edge: Parameters<TownBarriers['add']>) {
    const [x, z, u, w, walkable, top = NaN, endTop = top] = edge, mx = (x + u) / 2, mz = (z + w) / 2;
    const own = (top + endTop) / 2;
    if (onOtherLanes(this.pack, this.others)(mx, mz, own)) return;
    const reach = crossing(this.others, mx, mz).map(o => (o.drawnLevel(mx, mz, own) + own) / 2);
    super.add(x, z, u, w, walkable, top, endTop,
      Math.max(own - LEVEL_BAND, ...reach.filter(y => y < own)), Math.min(own + LEVEL_BAND, ...reach.filter(y => y > own)));
  }
}

export function openSeams(pack: TownPack, tile: TownTile, road: TownRoad, open: OpenAt): TownRoad {
  const hidden = { '-1': new Set<RoadSection>(), '1': new Set<RoadSection>() };
  for (const i of road.spans) {
    const a = road.sections[i], b = road.sections[i + 1];
    for (const side of [-1, 1] as const) {
      const kerb = (s: RoadSection, axis: 'x' | 'z') => s.p[axis] + (axis === 'x' ? s.tz : -s.tx) * side * (s.radius + RAIL_OFFSET);
      if (!road.skipEdge(a, side) && open((kerb(a, 'x') + kerb(b, 'x')) / 2, (kerb(a, 'z') + kerb(b, 'z')) / 2, (a.p.y + b.p.y) / 2)) hidden[side].add(a);
    }
  }
  const strips = overlaps(pack, tile, road), sections = [...road.sections], spans = [...road.spans];
  for (const [a, b] of strips) {
    spans.push(sections.length);
    sections.push(a, b);
    for (const side of [-1, 1] as const) hidden[side].add(a);
  }
  return { ...road, sections, spans, skipEdge: (s, side) => hidden[side].has(s) || road.skipEdge(s, side) };
}

/** Two levels meet on a line, and their last sections can differ by a sliver: each runs on a little under the other. */
function overlaps(pack: TownPack, tile: TownTile, road: TownRoad) {
  const joints = new Map<string, TownSpan>();
  for (const s of pack.spans(tile)) for (const t of [0, 1]) {
    if (pack.joints.has(t ? s.b : s.a)) joints.set(seamKey(s.x + t * s.dx, s.z + t * s.dz) + t, s);
  }
  const strips: [RoadSection, RoadSection][] = [];
  if (!joints.size) return strips;
  for (const i of road.spans) for (const t of [0, 1]) {
    const end = road.sections[i + t], inner = road.sections[i + 1 - t], span = joints.get(seamKey(end.p.x, end.p.z) + t);
    if (!span || end.radius < .9 * (t ? span.endRadius : span.radius)) continue;
    const out = t ? 1 : -1, slope = (end.p.y - inner.p.y) / Math.max(.1, Math.hypot(end.p.x - inner.p.x, end.p.z - inner.p.z));
    const near = { ...end, p: end.p.clone().setY(end.p.y - UNDER), gutters: 0 };
    const far = { ...near, p: new Vector3(end.p.x + out * end.tx * OVERLAP, near.p.y + slope * OVERLAP, end.p.z + out * end.tz * OVERLAP) };
    strips.push(t ? [near, far] : [far, near]);
  }
  return strips;
}
