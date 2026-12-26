import { MathUtils } from 'three';
import { RAIL_OFFSET, ROAD_BED_M } from '../real-road/real-road';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import type { TownPack, TownSpan } from '../campos-town/town-pack';

/** Ground over a tunnel row below this leaves it as an open cutting with retaining walls. */
export const PORTAL_COVER = 5;
export const WALL_PAD = RAIL_OFFSET + 1.7;
export const MIN_DEPTH = .8;
export const MOUTH = 4.8;
export const MARGIN = 40;
export const ROOF_MIN = 2.6;
export const SLAB = .4;
const LANE_INSIDE = .5;
// Spans on each side of a street's middle that it still roofs when it crosses at a slant, where a roof has room.
const SKEW = 2;
// Tunnels side by side within this height share one trench and one mouth.
export const STOREY = 3;
const BUNDLE = 60;
// A gap no longer than this between two roofed stretches gets a roof too, where one has room.
const GAP = 25, EAVES_MIN = 2.2;

export type Floor = (x: number, z: number) => number;

// A street running on into the tunnel ends square, or its round cap would hold the ground over the mouth.
export const streetEdge = (ground: TownPack, x: number, z: number) => ground.clearance(x, z, 1, false, 'lower');

/** Open spans of the tunnel layers near a tile: their terrain is cut away and walled in. */
export function openCuttings(ground: TownPack, layers: readonly TownPack[], i: number, j: number, margin = MARGIN): TownSpan[] {
  const surface = (x: number, z: number) => {
    const owner = ground.tile(Math.round(x/W), Math.round(z/D));
    return owner ? ground.height(owner, MathUtils.clamp(x, owner.minX, owner.minX + W), MathUtils.clamp(z, owner.minZ, owner.minZ + D), ROAD_BED_M) : -Infinity;
  };
  // 2 where a street on the ground passes over the middle of the tunnel, 1 where it only runs over an edge.
  const streetOver = (s: TownSpan) => {
    const length = Math.hypot(s.dx, s.dz), steps = Math.ceil(length / 2), nx = s.dz / length, nz = -s.dx / length;
    let over = 0;
    for (let k = 0; k < steps; k++) for (const side of [0, -1, 1]) {
      const t = (k + .5) / steps, r = side * MathUtils.lerp(s.radius, s.endRadius, t);
      const x = s.x + s.dx * t + nx * r, z = s.z + s.dz * t + nz * r;
      if (streetEdge(ground, x, z) >= 0 || ground.streetLevel(x, z) - s.y - s.dy * t < ROOF_MIN) continue;
      if (!side) return 2;
      over = 1;
    }
    return over;
  };
  // Ground over the middle of the tunnel, or none where an edge leaves no room for a roof.
  const cover = (s: TownSpan, eaves = ROOF_MIN + SLAB) => {
    const length = Math.hypot(s.dx, s.dz) || 1;
    const above = (t: number, side: number) => {
      const r = side * reach(s, t) / length;
      return surface(s.x + t * s.dx + s.dz * r, s.z + t * s.dz - s.dx * r) - s.y - t * s.dy;
    };
    return [0, 1].some(t => [-1, 1].some(side => above(t, side) < eaves)) ? 0 : Math.min(above(0, 0), above(1, 0));
  };
  // Ground too low between two streets leaves a stretch open, even where one of them passes over part of it.
  const fits = (s: TownSpan) => [0, .5, 1].every(t => {
    const x = s.x + t * s.dx, z = s.z + t * s.dz;
    return (streetEdge(ground, x, z) < 0 ? ground.streetLevel(x, z) : surface(x, z)) - s.y - t * s.dy >= ROOF_MIN + SLAB;
  });
  const near = (reach: number) => layers.filter(layer => layer.level < 0).flatMap(layer => {
    const tile = layer.tile(i, j);
    return tile ? [...(reach ? layer.spans(tile, reach) : layer.spans(tile))] : [];
  });
  const spans = near(margin + BUNDLE), over = new Map(spans.map(s => [s, streetOver(s)]));
  const roofed = new Set(spans.filter(s => over.get(s) === 2 && fits(s)));
  for (let k = 0; k < SKEW; k++) for (const s of [...roofed]) for (const layer of layers) for (const node of [s.a, s.b]) {
    for (const o of layer.connections.get(node) ?? []) if (over.get(o) && cover(o)) roofed.add(o);
  }
  const free = spans.filter(s => cover(s) < PORTAL_COVER + STOREY && !roofed.has(s));
  const open = new Set(free.filter(s => cover(s) < PORTAL_COVER));
  for (const s of open) for (const other of free) if (!open.has(other) && (beside(s, other) || beside(other, s))) open.add(other);
  for (const s of gaps(layers, open, s => cover(s, EAVES_MIN) >= ROOF_MIN + SLAB)) open.delete(s);
  return near(margin).filter(s => open.has(s));
}

/** Open stretches too short to show the sky, with a roofed tunnel at every end. */
function gaps(layers: readonly TownPack[], open: ReadonlySet<TownSpan>, room: (s: TownSpan) => boolean): TownSpan[] {
  const seen = new Set<TownSpan>(), found: TownSpan[] = [];
  for (const start of open) {
    if (seen.has(start)) continue;
    const run = new Set([start]);
    let closed = true, length = 0;
    for (const s of run) {
      seen.add(s);
      length += Math.hypot(s.dx, s.dz);
      for (const node of [s.a, s.b]) {
        const meeting = layers.flatMap(layer => layer.connections.get(node) ?? []).filter(o => o !== s);
        closed &&= meeting.length > 0 && meeting.every(o => (o.road.level ?? 0) < 0);
        for (const o of meeting) if (open.has(o)) run.add(o);
      }
    }
    if (!closed || length > GAP || ![...run].every(room)) continue;
    // A bore beside it that stays open would look into the roofed one.
    if ([...open].some(o => !run.has(o) && [...run].some(s => beside(s, o) || beside(o, s)))) continue;
    found.push(...run);
  }
  return found;
}

/** The middle of `b` lies on the pavement of `a`, on the same storey. */
function beside(a: TownSpan, b: TownSpan) {
  const x = b.x + b.dx / 2 - a.x, z = b.z + b.dz / 2 - a.z, t = (x * a.dx + z * a.dz) * a.invLengthSq;
  return t >= 0 && t <= 1 && Math.abs(b.y + b.dy / 2 - a.y - t * a.dy) < STOREY
    && Math.hypot(x - t * a.dx, z - t * a.dz) < MathUtils.lerp(a.radius, a.endRadius, t) + b.radius;
}

/** A stretch dug deep enough for walls. A shallower one lies in a dip of the ground instead. */
export function sunken(s: TownSpan, floor: Floor): boolean {
  const length = Math.hypot(s.dx, s.dz);
  return [0, 1].some(t => [-1, 0, 1].some(side => {
    const r = side * reach(s, t) / length;
    return floor(s.x + t * s.dx + s.dz * r, s.z + t * s.dz - s.dx * r) - s.y - t * s.dy >= MIN_DEPTH;
  }));
}

/** Another road's lanes cross (x, z) at a height between low and high, where a wall would stand across them. */
export function inLanes(packs: readonly TownPack[], x: number, z: number, low: number, high: number): boolean {
  return packs.some(p => {
    if (p.clearance(x, z, 1) >= -LANE_INSIDE) return false;
    const y = p.streetLevel(x, z);
    return y > low - 1 && y < high + .5;
  });
}

export function reach(s: TownSpan, t: number) {
  return MathUtils.lerp(s.radius, s.endRadius, t) + WALL_PAD;
}
