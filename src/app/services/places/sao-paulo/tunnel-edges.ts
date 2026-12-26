import { MathUtils } from 'three';
import { pacer } from '../../city/street-pacer';
import { RAIL_OFFSET, ROAD_BED_M } from '../real-road/real-road';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { kerbPoints, type KerbPoint } from '../campos-town/town-outline';
import type { TownPack, TownSpan } from '../campos-town/town-pack';
import { BANK_REACH, deckCeiling, pavedCeiling } from './deck-ground';
import { MARGIN, MIN_DEPTH, MOUTH, openCuttings, STOREY, streetEdge, sunken, type Floor } from './tunnel-cuttings';
import { findMouths, HEADROOM, headroom, links, past, reachOf, type Mouth } from './tunnel-mouths';

const DECK_REACH = 20;
/** Kerbs of the neighbouring tiles this near a tile shape its ground too. */
const NEAR = 12;
/** A kerb further than this from every road of its level is nobody's. */
const OWNED = 9;
// Walls back to back lean apart where their roads bend differently.
const LAP = .15;
const PARAPET = .9, RIM = .06, THICK = .5, PAST = .1;
const WALK_TOP = .15, UNDER_WALK = .35;
const UNDER_STREET = ROAD_BED_M + .3;
// Between two bores the wall starts as a low divider and grows to the ground above as the island widens.
const DIVIDER = .3, BLOCK = .9;
// The ground beside a ramp rises faster than a straight line between two far corners of its kerb.
const WALL_STEP = 2;

/** The tunnels of a tile and what stands around them. */
export interface TunnelSite {
  readonly ground: TownPack;
  readonly layers: readonly TownPack[];
  readonly i: number;
  readonly j: number;
  /** Open spans of the tile and its surroundings, and those of them that lie deep enough for walls. */
  readonly open: ReadonlySet<TownSpan>;
  readonly cuts: readonly TownSpan[];
  /** Highest the ground may reach under the decks and beside the shallow stretches, and anywhere at all. */
  readonly ceiling: Floor;
  readonly limit: Floor;
  /** Ground height, kept below that limit. */
  readonly floor: Floor;
}

export function tunnelSite(ground: TownPack, layers: readonly TownPack[], i: number, j: number, floor: Floor): TunnelSite {
  const near = openCuttings(ground, layers, i, j);
  const decks = layers.filter(l => l.level > 0).flatMap(l => [...l.spans(l.tile(i, j)!, DECK_REACH)]);
  const roofs = layers.filter(l => l.level < 0).flatMap(l => [...l.spans(l.tile(i, j)!, MARGIN)]).filter(s => !near.includes(s));
  // The bank beside a shallow stretch would take the ground off a roof this near: there it gets walls instead.
  const shallow = near.filter(s => !sunken(s, floor) && !roofs.some(r => ends(r).some(([x, z]) => away(s, x, z) < BANK_REACH)));
  const ceiling = deckCeiling([...decks, ...shallow]), paved = pavedCeiling([ground, ...layers.filter(l => l.level > 0)], i, j);
  const limit: Floor = (x, z) => Math.min(ceiling(x, z), paved(x, z));
  return {
    ground, layers, i, j, ceiling, limit, open: new Set(near), cuts: near.filter(s => !shallow.includes(s)),
    // The ground of the tile itself is lowered already, on its triangles.
    floor: (x, z) => Math.round(x / W) === i && Math.round(z / D) === j ? floor(x, z) : Math.min(floor(x, z), limit(x, z)),
  };
}

const ends = (s: TownSpan) => [[s.x, s.z], [s.x + s.dx, s.z + s.dz]] as const;
/** From a point to the edge of a stretch of road. */
const away = (s: TownSpan, x: number, z: number) => {
  const t = MathUtils.clamp(((x - s.x) * s.dx + (z - s.z) * s.dz) * s.invLengthSq, 0, 1);
  return Math.hypot(x - s.x - t * s.dx, z - s.z - t * s.dz) - MathUtils.lerp(s.radius, s.endRadius, t);
};

/** A point on the wall line of an open cutting: the outer edge of the walk. */
export interface Post {
  x: number; z: number; nx: number; nz: number;
  road: number; top: number; ground: number;
  /** Width of the wall's top, and how far the ground is cut away beyond the wall line. */
  thick: number; cut: number;
  /** The ground or a parapet rises over the walk here. */
  stands: boolean; street: boolean; divider: boolean;
}

export interface Edge { a: Post; b: Post; level: number; open: boolean; own: boolean }

/** What the edge of the hole in the ground needs to know about a wall. */
export type Rim = Pick<Post, 'x' | 'z' | 'nx' | 'nz' | 'cut'>;
export interface RimEdge { a: Rim; b: Rim; level: number; open?: boolean; front?: boolean }

export interface TunnelEdges {
  readonly edges: readonly Edge[];
  readonly mouths: ReadonlyMap<number, Mouth>;
  /** The walls over the mouths, with the ground on their far side. */
  readonly fronts: readonly RimEdge[];
}

/** Top of a wall beside a road at height y: a low edge that grows into a parapet, or the underside of a street over it. */
export function crest(site: TunnelSite, x: number, z: number, y: number): number {
  const ground = site.floor(x, z);
  if (streetEdge(site.ground, x, z) < 0) return ground - UNDER_STREET;
  // The ground between two lowered corners can still stand above its limit: the wall covers it all the same.
  return Math.max(ground + RIM, Math.min(ground + RIM + PARAPET * MathUtils.smoothstep(ground - y, MIN_DEPTH, MIN_DEPTH + 1), site.ceiling(x, z)));
}

/** Kerbs of the tunnel levels in and around a tile, each with the wall that belongs behind its walk. */
export function* tunnelEdges(site: TunnelSite): Generator<void, TunnelEdges, void> {
  const { layers, i, j } = site, edges: Edge[] = [], mouths = findMouths(site);
  const pause = pacer();
  const minX = (i - .5) * W - NEAR, minZ = (j - .5) * D - NEAR;
  for (const layer of layers) {
    if (layer.level >= 0) continue;
    const spans = [...layer.spans(layer.tile(i, j)!, MARGIN)], posts = new Map<KerbPoint, Post>();
    if (!spans.length) continue;
    const post = (p: KerbPoint) => {
      let found = posts.get(p);
      if (!found) posts.set(p, found = wallPost(p, layer, site));
      return found;
    };
    for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) {
      for (const kerb of layer.tile(u, v)?.outline?.[layer.level]?.kerbs ?? []) {
        if (pause()) yield;
        const points = kerbPoints(kerb);
        for (let k = 1; k < points.length; k++) {
          const a = points[k - 1], b = points[k], x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
          if (x < minX || z < minZ || x > minX + W + 2 * NEAR || z > minZ + D + 2 * NEAR) continue;
          const span = owner(spans, x, (a.near + b.near) / 2, z);
          if (!span) continue;
          for (const [p, q, open] of cutAtMouths(a, b, span, site.open.has(span), mouths)) {
            const stops = open ? steps(p, q) : [p, q];
            for (let n = 1; n < stops.length; n++) edges.push({ a: post(stops[n - 1]), b: post(stops[n]), level: layer.level, open, own: u === i && v === j });
          }
        }
      }
    }
  }
  return { edges, mouths, fronts: [...mouths.values()].flatMap(m => front(m, site, mouths)) };
}

function front(m: Mouth, site: TunnelSite, mouths: ReadonlyMap<number, Mouth>): RimEdge[] {
  if (headroom(m, site) < HEADROOM) return [];
  const { from, to } = reachOf(m, mouths), level = m.front[0].road.level ?? 0;
  const wall = (x: number, z: number, u: number, w: number, nx: number, nz: number): RimEdge => {
    const [a, b] = [{ x, z, nx, nz, cut: THICK / 2 }, { x: u, z: w, nx, nz, cut: THICK / 2 }];
    return { a, b, level, front: true };
  };
  return [
    wall(m.x + m.tz * from, m.z - m.tx * from, m.x + m.tz * to, m.z - m.tx * to, m.tx, m.tz),
    ...[...links(m, mouths)].map(l => wall(l.x, l.z, l.x + l.ux * l.length, l.z + l.uz * l.length, l.turn * l.uz, -l.turn * l.ux)),
  ];
}

/** The span whose pavement a kerb belongs to. */
export function owner(spans: Iterable<TownSpan>, x: number, y: number, z: number): TownSpan | undefined {
  let best = OWNED, found: TownSpan | undefined;
  for (const s of spans) {
    const rx = x - s.x, rz = z - s.z, t = MathUtils.clamp((rx * s.dx + rz * s.dz) * s.invLengthSq, 0, 1);
    const edge = Math.hypot(rx - t * s.dx, rz - t * s.dz) - MathUtils.lerp(s.radius, s.endRadius, t);
    if (edge >= best || Math.abs(s.y + t * s.dy - y) > STOREY) continue;
    best = edge;
    found = s;
  }
  return found;
}

/** A stretch of kerb split where it runs through the mouth of its road, each part open or roofed. */
function* cutAtMouths(a: KerbPoint, b: KerbPoint, span: TownSpan, open: boolean, mouths: Map<number, Mouth>): Generator<[KerbPoint, KerbPoint, boolean]> {
  const lines = [mouths.get(span.a), mouths.get(span.b)].filter(m => m !== undefined);
  const cuts: { t: number; p: KerbPoint }[] = [];
  for (const m of lines) {
    const d = past(m, a.x, a.z), e = past(m, b.x, b.z);
    if (d < 0 === e < 0) continue;
    const t = d / (d - e), p = between(a, b, t), at = (p.x - m.x) * m.tz - (p.z - m.z) * m.tx;
    if (Math.abs(at) > m.half + OWNED) continue;
    m.kerbs.push({ at: at + (p.tz * m.tz + p.tx * m.tx) * p.walk, land: Math.sign(p.tz * m.tz + p.tx * m.tx) });
    cuts.push({ t, p });
  }
  cuts.sort((p, q) => p.t - q.t);
  const points = [a, ...cuts.map(c => c.p), b];
  for (let k = 1; k < points.length; k++) {
    const p = points[k - 1], q = points[k], x = (p.x + q.x) / 2, z = (p.z + q.z) / 2;
    const inside = lines.some(m => m.front.includes(span) && past(m, x, z) >= 0);
    yield [p, q, open ? !inside : lines.some(m => m.behind.includes(span) && past(m, x, z) < 0)];
  }
}

function steps(a: KerbPoint, b: KerbPoint): KerbPoint[] {
  const parts = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / WALL_STEP), points = [a];
  for (let k = 1; k < parts; k++) points.push(between(a, b, k / parts));
  return [...points, b];
}

function between(a: KerbPoint, b: KerbPoint, t: number): KerbPoint {
  const at = (p: number, q: number) => p + (q - p) * t, tx = at(a.tx, b.tx), tz = at(a.tz, b.tz), size = Math.hypot(tx, tz) || 1;
  return { ...a, x: at(a.x, b.x), z: at(a.z, b.z), near: at(a.near, b.near), walk: at(a.walk, b.walk), tx: tx / size, tz: tz / size };
}

function wallPost(p: KerbPoint, layer: TownPack, site: TunnelSite): Post {
  const nx = p.tz, nz = -p.tx, road = p.kept ? p.near : layer.streetLevel(p.x, p.z, p.near);
  const other = across(p, road, site.open), beyond = other ? Math.max(0, other.middle - p.walk) : Infinity;
  // Two walls back to back meet halfway across the land between their roads, and leave no ground there.
  const divider = beyond < THICK + LAP, back = divider ? Math.min(Math.max(0, THICK / 2 - beyond), p.walk / 2) : 0;
  const x = p.x + nx * (p.walk - back), z = p.z + nz * (p.walk - back), ground = site.floor(x, z);
  const edge = site.ground.clearance(x, z, RAIL_OFFSET + THICK, false, 'lower'), line = crest(site, x, z, road);
  // The ground is cut in the middle of the wall's top, where a bank already stands higher.
  const full = edge < 0 ? line : Math.max(line, crest(site, x + nx * THICK / 2, z + nz * THICK / 2, road));
  const low = divider ? Math.min(full, Math.max(road, other!.height) + PARAPET) : full;
  const top = divider ? MathUtils.lerp(low, full, MathUtils.smoothstep(p.walk, DIVIDER, BLOCK)) : full;
  const thick = divider ? beyond + back + LAP : MathUtils.clamp(edge - RAIL_OFFSET, .15, THICK), stands = top > road + WALK_TOP;
  return { x, z, nx, nz, road, top, ground, thick, stands, cut: !stands ? -UNDER_WALK : divider ? thick + PAST : thick / 2, street: edge < 0, divider };
}

/** Another open bore behind the narrow land beyond a kerb: its height, and the way to the middle of that land. */
function across(p: KerbPoint, road: number, open: ReadonlySet<TownSpan>): { height: number; middle: number } | undefined {
  let height = NaN, near = 2 * (p.walk + THICK) + RAIL_OFFSET;
  for (const o of open) {
    const t = ((p.x - o.x) * o.dx + (p.z - o.z) * o.dz) * o.invLengthSq;
    if (t < 0 || t > 1) continue;
    const u = o.x + t * o.dx - p.x, v = o.z + t * o.dz - p.z, y = o.y + t * o.dy;
    if (u * p.tz - v * p.tx <= 0 || Math.abs(y - road) > MOUTH) continue;
    const gap = Math.hypot(u, v) - MathUtils.lerp(o.radius, o.endRadius, t);
    if (gap >= near) continue;
    near = gap;
    height = y;
  }
  return Number.isNaN(height) ? undefined : { height, middle: Math.max(0, near - RAIL_OFFSET) / 2 };
}
