import { capivariGateMargin, squareSiteAt } from './square-sites';
import { openCorners, THROUGH_COS } from './town-junctions';
import { STREET_REACH, StreetBlend } from './street-blend';
import { alignSplits, smoothAlignment } from './town-alignment';
import { easeFrom, easeWidths, taperSplits, widenTurns } from './town-turns';
import { BANK_REACH, bankHeight, TERRACE_REACH, terraceHeight, type Terrace } from './town-earthworks';
import { entranceLane, entranceFlare } from './town-entrance';
import { avenueSections, type AvenueSection } from './town-avenues';
import { MathUtils } from 'three';
import type { TileOutline } from './town-outline';
import { EDGE_INSET, LANE_WIDTH } from '../real-road/real-road';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';

export const ENTRANCE_SPLIT = 2376435182;
export const TOWN_PLACES: readonly string[] = ['campos-town', 'sao-paulo'];

export const TOWN_WIDTHS = {
  boulevardLane: LANE_WIDTH,
  avenueLane: LANE_WIDTH,
  avenueEdge: EDGE_INSET,
  residentialLane: LANE_WIDTH,
  oneWayLane: LANE_WIDTH,
  narrowLane: LANE_WIDTH,
  narrowMainLane: LANE_WIDTH,
};

export interface TownFeature {
  readonly kind: string;
  readonly name?: string | null;
  readonly p: readonly number[];
}

interface Street {
  readonly name?: string;
  readonly highway: string;
  readonly oneWay: boolean;
  readonly lanes: number;
  readonly bridge?: string;
  readonly junction?: string;
  readonly level?: number;
}

export interface TownManifest {
  readonly place: string;
  readonly version: number;
  readonly transform: { readonly altitudeOffsetM: number };
  readonly roads: Readonly<Record<number, Street>>;
  readonly capivariAxis?: readonly number[];
  readonly features: readonly TownFeature[];
  readonly tiles: readonly { i: number; j: number }[];
}

type Row = readonly [way: number, from: number, to: number, x: number, y: number, z: number, u: number, v: number, w: number];

export interface TownTile {
  readonly i: number;
  readonly j: number;
  readonly minX: number;
  readonly minZ: number;
  readonly h: readonly number[];
  readonly roads: readonly Row[];
  readonly terraces?: readonly Terrace[];
  /** By level. A place without it gets its kerbs from its street edges. */
  readonly outline?: Readonly<Record<number, TileOutline>>;
}

export interface TownSpan {
  readonly a: number;
  readonly b: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
  readonly invLengthSq: number;
  readonly radius: number;
  readonly endRadius: number;
  readonly corridor?: number;
  readonly station: number;
  readonly laneWidth: number;
  readonly main: boolean;
  readonly road: Street;
  /** Manifest road key: the OSM way id, negative for generated connectors. */
  readonly way: number;
}

export interface NearestSpan { span: TownSpan | null; score: number }

const CELL = 20;
const BLEND = 16;
const STEP = 10;
const COLS = W / STEP + 1;
const key = (i: number, j: number) => (i + 2048) * 4096 + j;

export class TownPack {
  private readonly sites = new Map<number, Terrace[]>();
  private readonly bridges = new Map<number, TownSpan[]>();
  private readonly cells = new Map<number, TownSpan[]>();
  /** The spans of a cell whose own pavement can reach into it, listed on first use. */
  private readonly paved = new Map<number, TownSpan[]>();
  private readonly tiles = new Map<number, TownTile>();
  private readonly circles = new Set<number>();
  private readonly flatEnds = new Map<TownSpan, number>();
  private readonly blend: StreetBlend;
  readonly connections = new Map<number, TownSpan[]>();
  /** Spans of other levels that meet this one at a node; filled by `joinLevels`. */
  readonly joints = new Map<number, TownSpan[]>();
  /** The other levels of the same place. */
  siblings: readonly TownPack[] = [];
  readonly seams = new Set<string>();
  readonly degree = new Map<number, number>();
  readonly anchors = new Map<number, { x: number; y: number; z: number }>();
  readonly campos: boolean;

  /** `level` keeps one structure layer: 0 is the ground network, others are bridges (> 0) or tunnels (< 0). */
  constructor(readonly manifest: TownManifest, tiles: readonly TownTile[], readonly widths: Readonly<typeof TOWN_WIDTHS> = TOWN_WIDTHS,
              readonly level = 0) {
    if (!TOWN_PLACES.includes(manifest.place) || manifest.version !== 1) throw new Error('Unsupported town pack ' + manifest.place);
    this.campos = manifest.place === 'campos-town';
    // Where kerbs are laid out offline, a wall between two roads leaves each just room for its own kerb.
    this.blend = new StreetBlend(this.campos ? 1 : .45);
    const avenues = widths.boulevardLane ? avenueSections(tiles, manifest.capivariAxis) : undefined;
    const spans: TownSpan[] = [];
    for (const tile of tiles) {
      if (tile.h.length !== COLS * (D / STEP + 1) || tile.minX !== tile.i * W - W / 2 || tile.minZ !== tile.j * D - D / 2) {
        throw new Error('Invalid Campos terrain grid');
      }
      const square = this.campos ? squareSiteAt(tile) : undefined;
      const terraces = tile.terraces ?? [];
      for (const site of square ? [...terraces,square] : terraces) {
        const x = site[0] / 100, z = site[2] / 100;
        const reach = site[6] ?? TERRACE_REACH;
        for (let i = Math.floor((x-reach)/CELL); i <= (x+reach)/CELL; i++) {
          for (let j = Math.floor((z-reach)/CELL); j <= (z+reach)/CELL; j++) {
            const id = key(i,j);
            const bucket = this.sites.get(id) ?? [];
            bucket.push(site);
            this.sites.set(id,bucket);
          }
        }
      }
      this.tiles.set(key(tile.i, tile.j), tile);
      for (const row of tile.roads) {
        if ((manifest.roads[row[0]].level ?? 0) !== level) continue;
        spans.push(this.index(row, avenues?.get(row)));
      }
    }
    smoothAlignment(this.connections, ENTRANCE_SPLIT);
    alignSplits(this.connections, this.anchors, ENTRANCE_SPLIT);
    openCorners(this.connections, this.campos);
    widenTurns(this.connections, widths.avenueEdge);
    taperSplits(this.connections,manifest.roads);
    if (!this.campos) easeWidths(this.connections);
    for (const [node, arms] of this.connections) {
      if (arms.length === 2 && !this.campos) this.flattenTaper(node, arms);
      if (arms.length < 3 || this.circles.has(node)) continue;
      const cap = this.capRadius(node);
      const away = (s: TownSpan) => (s.a === node ? 1 : -1) * Math.sqrt(s.invLengthSq);
      for (const s of arms) {
        // A street that runs on through the node only changes width there; squaring it off would step its kerb.
        if (arms.some(o => o !== s && (o.dx*s.dx + o.dz*s.dz) * away(o) * away(s) < -THROUGH_COS)) continue;
        if ((s.a === node ? s.radius : s.endRadius) > cap) this.flatEnds.set(s, (this.flatEnds.get(s) ?? 0) | (s.a === node ? 1 : 2));
      }
    }
    for (const span of spans) this.indexCells(span);
    if (this.tiles.size !== manifest.tiles.length || manifest.tiles.some(t => !this.tile(t.i, t.j))) {
      throw new Error('Incomplete Campos pack');
    }
  }

  tile(i: number, j: number) { return this.tiles.get(key(i, j)); }

  /** Where a street narrows away from a node, the round cap of the span before it would bulge the kerb there. */
  private flattenTaper(node: number, arms: readonly TownSpan[]) {
    for (const s of arms) {
      const next = arms[0] === s ? arms[1] : arms[0], from = next.a === node ? next.radius : next.endRadius;
      if (from - (next.a === node ? next.endRadius : next.radius) > .05) this.flatEnds.set(s, (this.flatEnds.get(s) ?? 0) | (s.a === node ? 1 : 2));
    }
  }

  private index([way, a, b, x, y, z, u, v, w]: Row, section?: AvenueSection): TownSpan {
    const source = this.manifest.roads[way];
    const wide = section && section.start === 1 && section.end === 1;
    const road = wide ? { ...source, lanes: source.oneWay ? 2 : 4 } : source;
    const main = /^(primary|secondary|tertiary)/.test(road.highway);
    const twoWay = !road.oneWay && road.lanes > 1;
    const laneWidth = wide ? this.widths.boulevardLane
      : road.oneWay ? this.widths.oneWayLane
      : main && twoWay ? this.widths.avenueLane
      : main ? this.widths.narrowMainLane
      : road.lanes === 1 ? this.widths.narrowLane
      : this.widths.residentialLane;
    const avenue = this.widths.avenueLane + this.widths.avenueEdge;
    const base = !source.oneWay ? avenue
      : source.lanes > 1 ? this.widths.oneWayLane * source.lanes / 2 + this.widths.avenueEdge
      : this.widths.oneWayLane * .75 + this.widths.avenueEdge;
    const full = this.widths.boulevardLane * (source.oneWay ? 1 : 2) + this.widths.avenueEdge;
    const start = entranceLane(way, -z / 100, avenue, base * 2);
    const end = entranceLane(way, -w / 100, avenue, base * 2);
    if (start) x = start.x * 100;
    if (end) u = end.x * 100;
    const normal = road.oneWay ? base : laneWidth * Math.max(2,road.lanes) / 2 + this.widths.avenueEdge;
    const radius = entranceFlare(way, x / 100) + (start?.radius ?? (section ? MathUtils.lerp(base, full, section.start) : normal));
    const endRadius = entranceFlare(way, u / 100) + (end?.radius ?? (section ? MathUtils.lerp(base, full, section.end) : normal));
    const dx = (u - x) / 100, dz = (w - z) / 100;
    const span = { a, b, x: x / 100, y: y / 100, z: z / 100, dx, dy: (v - y) / 100, dz,
      invLengthSq: 1 / (dx * dx + dz * dz), radius, endRadius, corridor: section?.corridor,
      station: section?.station ?? 0, laneWidth, main, road, way };
    for (const node of [a, b]) {
      if (road.junction === 'roundabout') this.circles.add(node);
      const links = this.connections.get(node) ?? [];
      links.push(span);
      this.connections.set(node, links);
      this.degree.set(node, links.length);
    }
    return span;
  }

  private indexCells(span: TownSpan): void {
    const { x, z, dx, dz, radius, endRadius } = span;
    const pad = Math.max(radius, endRadius) + BANK_REACH;
    for (let i = Math.floor((Math.min(x, x + dx) - pad) / CELL); i <= (Math.max(x, x + dx) + pad) / CELL; i++) {
      for (let j = Math.floor((Math.min(z, z + dz) - pad) / CELL); j <= (Math.max(z, z + dz) + pad) / CELL; j++) {
        const id = key(i, j);
        let bucket = this.cells.get(id);
        if (!bucket) this.cells.set(id, bucket = []);
        bucket.push(span);
        if (!span.road.bridge || span.road.bridge === 'no') continue;
        let bridges = this.bridges.get(id);
        if (!bridges) this.bridges.set(id, bridges = []);
        bridges.push(span);
      }
    }
  }

  parapet(x: number, z: number): number {
    const bridges = this.bridges.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!bridges) return 0;
    const gate = this.campos ? capivariGateMargin(x,z) : -Infinity;
    if (gate >= -.3) return 0;
    let edge = Infinity;
    for (const s of bridges) {
      const u = x - s.x, v = z - s.z;
      const t = MathUtils.clamp((u*s.dx + v*s.dz)*s.invLengthSq, 0, 1);
      edge = Math.min(edge, Math.hypot(u-t*s.dx, v-t*s.dz) - MathUtils.lerp(s.radius,s.endRadius,t));
    }
    return .84 * (1 - MathUtils.smoothstep(edge, 1.1, 4.8)) * MathUtils.smoothstep(-gate,.3,1.65);
  }

  spans(tile: TownTile, margin = 0): Set<TownSpan> {
    const spans = new Set<TownSpan>();
    for (let x = tile.minX - margin; x <= tile.minX + W + margin; x += CELL) {
      for (let z = tile.minZ - margin; z <= tile.minZ + D + margin; z += CELL) {
        this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)))?.forEach(span => spans.add(span));
      }
    }
    return spans;
  }

  /** Keeps in `best` the span nearest to a local point, a height gap counting double. */
  nearestSpan(x: number, y: number, z: number, best: NearestSpan): void {
    const nearby = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!nearby) return;
    for (const s of nearby) {
      const rx = x - s.x, rz = z - s.z;
      const t = MathUtils.clamp((rx * s.dx + rz * s.dz) * s.invLengthSq, 0, 1);
      const score = (rx - t * s.dx) ** 2 + (rz - t * s.dz) ** 2 + 4 * (y - s.y - t * s.dy) ** 2;
      if (score >= best.score) continue;
      best.score = score;
      best.span = s;
    }
  }

  /** Within the lanes of a wider street that `own` does not meet: that street's lane paint wins there. */
  paintedOver(x: number, z: number, own: TownSpan): boolean {
    const nearby = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!nearby) return false;
    const width = Math.max(own.radius, own.endRadius);
    for (const s of nearby) {
      if (s.way === own.way || s.a === own.a || s.a === own.b || s.b === own.a || s.b === own.b) continue;
      const wider = Math.max(s.radius, s.endRadius);
      if (wider < width || wider === width && s.way > own.way) continue;
      const rx = x - s.x, rz = z - s.z;
      const at = (rx * s.dx + rz * s.dz) * s.invLengthSq, t = MathUtils.clamp(at, 0, 1);
      // The same street goes on under another way ID: a stretch ahead of the point lies after it, not over it.
      if (wider === width && at !== t) continue;
      if (Math.hypot(rx - t * s.dx, rz - t * s.dz) < MathUtils.lerp(s.radius, s.endRadius, t) - s.laneWidth / 2) return true;
    }
    return false;
  }

  /** The asphalt a junction can fill around its node: an arm wider than every other ends square there. */
  capRadius(node: number): number {
    const radii = this.connections.get(node)!.map(s => s.a === node ? s.radius : s.endRadius).sort((a, b) => b - a);
    return radii[1] ?? radii[0];
  }

  clearance(x: number, z: number, limit = BLEND, includeCaps = false, seams: false | 'lower' | 'any' = false): number {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), nearby = this.cells.get(key(i, j));
    if (!nearby) return limit;
    // Inside the pavement only the spans that hold the point can be nearest, and they are few.
    const inside = this.edge(this.pavedSpans(i, j, nearby), x, z, limit, includeCaps, seams);
    return inside < 0 ? inside : this.edge(nearby, x, z, inside, includeCaps, seams);
  }

  private pavedSpans(i: number, j: number, nearby: readonly TownSpan[]): readonly TownSpan[] {
    const id = key(i, j);
    let paved = this.paved.get(id);
    if (!paved) {
      paved = nearby.filter(({ x, z, dx, dz, radius, endRadius }) => {
        const pad = Math.max(radius, endRadius) + .01;
        return Math.min(x, x + dx) - pad <= (i + 1) * CELL && Math.max(x, x + dx) + pad >= i * CELL
          && Math.min(z, z + dz) - pad <= (j + 1) * CELL && Math.max(z, z + dz) + pad >= j * CELL;
      });
      this.paved.set(id, paved);
    }
    return paved;
  }

  private edge(spans: readonly TownSpan[], x: number, z: number, edge: number, includeCaps: boolean, seams: false | 'lower' | 'any'): number {
    for (const s of spans) {
      const rx = x - s.x, rz = z - s.z;
      const t = MathUtils.clamp((rx * s.dx + rz * s.dz) * s.invLengthSq, 0, 1);
      const d2 = (rx - t * s.dx) ** 2 + (rz - t * s.dz) ** 2;
      let gap = Math.sqrt(d2) - MathUtils.lerp(s.radius, s.endRadius, t);
      if (gap >= edge) continue;
      // A side road ends at the ring. Its round cap must not cut the inner island.
      // An arm wider than the street it meets would bulge that street's far kerb with its round cap.
      const ring = s.road.junction !== 'roundabout' && this.circles.has(t === 0 ? s.a : s.b);
      if (!includeCaps && (t === 0 || t === 1) && (ring || seams && this.endsSquare(s, t === 0 ? s.a : s.b, x, z, seams) || (this.flatEnds.get(s) ?? 0) & (t === 0 ? 1 : 2))) {
        const beyond = (rx*s.dx + rz*s.dz)*s.invLengthSq - t;
        gap = Math.max(gap, Math.abs(beyond)/Math.sqrt(s.invLengthSq));
      }
      edge = Math.min(edge,gap);
    }
    return edge;
  }

  /** Where another level takes over, the street ends on a line, and the round caps behind it only fill the wedge of a bend. */
  private endsSquare(s: TownSpan, node: number, x: number, z: number, seams: 'lower' | 'any') {
    if (this.joints.get(node)?.some(o => seams === 'any' || (o.road.level ?? 0) < this.level)) return true;
    const arms = this.connections.get(node)!;
    return arms.length > 1 && !arms.some(o => {
      const t = ((x - o.x) * o.dx + (z - o.z) * o.dz) * o.invLengthSq;
      return o !== s && (o.b === node ? t >= 1 : t <= 0);
    });
  }

  bankFloor(x: number, z: number) {
    const nearby = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    let floor = -Infinity;
    for (const s of nearby ?? []) {
      const rx = x - s.x, rz = z - s.z;
      const t = MathUtils.clamp((rx*s.dx + rz*s.dz)*s.invLengthSq, 0, 1);
      const gap = Math.hypot(rx-t*s.dx, rz-t*s.dz) - MathUtils.lerp(s.radius,s.endRadius,t);
      floor = Math.max(floor, s.y + t*s.dy - 1.62*(gap-4));
    }
    return floor;
  }

  /** Height of the lowest street whose edge comes within `reach` of the point. */
  lowestStreet(x: number, z: number, reach: number) {
    const nearby = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    let low = Infinity;
    for (const s of nearby ?? []) {
      const rx = x - s.x, rz = z - s.z;
      const t = MathUtils.clamp((rx*s.dx + rz*s.dz)*s.invLengthSq, 0, 1);
      if (Math.hypot(rx-t*s.dx, rz-t*s.dz) - MathUtils.lerp(s.radius,s.endRadius,t) < reach) low = Math.min(low, s.y + t*s.dy);
    }
    return low;
  }

  onTerrace(x: number, z: number) {
    const sites = this.sites.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    return sites?.some(s => (x - s[0]/100)**2 + (z - s[2]/100)**2 < 10**2) ?? false;
  }

  naturalHeight(tile: TownTile, x: number, z: number): number {
    const u = (x - tile.minX) / STEP, v = (z - tile.minZ) / STEP;
    const i = Math.min(COLS - 2, Math.floor(u)), j = Math.min(D / STEP - 1, Math.floor(v));
    const n = j * COLS + i, h = tile.h;
    return MathUtils.lerp(MathUtils.lerp(h[n], h[n + 1], u - i),
      MathUtils.lerp(h[n + COLS], h[n + COLS + 1], u - i), v - j) / 10;
  }

  /** Height of the pavement at a point. For a street at height `near`, one beside it at another height does not bend it. */
  streetLevel(x: number, z: number, near = NaN): number {
    return this.levels(x,z,near)[0];
  }

  /** That height, the plain blend of all the streets of this level around the point, and how much other levels have a say in the first. */
  levels(x: number, z: number, near: number): [own: number, all: number, guests: number] {
    this.blend.clear();
    this.gather(x,z,this);
    const all = this.blended(x,z);
    if (Number.isNaN(near)) return [all, all, 0];
    // Where a road changes level both packs draw a part of the asphalt, so both must ask the same streets.
    let more = false;
    for (const other of this.siblings) more = this.gather(x,z,other) || more;
    return this.blend.letGo(near,this.level) || more ? [this.blended(x,z), all, this.blend.guests(this.level)] : [all, all, 0];
  }

  private gather(x: number, z: number, from: TownPack): boolean {
    let found = false;
    for (const s of from.cells.get(key(Math.floor(x/CELL), Math.floor(z/CELL))) ?? []) {
      const rx = x - s.x, rz = z - s.z;
      const projection = (rx*s.dx + rz*s.dz) * s.invLengthSq;
      const t = MathUtils.clamp(projection,0,1);
      const d2 = (rx-t*s.dx)**2 + (rz-t*s.dz)**2;
      const radius = MathUtils.lerp(s.radius,s.endRadius,t);
      const w = Math.max(0, 1 - d2 / (radius+STREET_REACH)**2)**3 / (4+d2);
      if (!w) continue;
      const extension = projection !== t && from.arms(t === 0 ? s.a : s.b) === 2 ? projection-t : 0;
      this.blend.add(w, Math.sqrt(d2)-radius, s.y + (t+extension)*s.dy, from.level);
      found = true;
    }
    return found;
  }

  /** How many streets of all levels meet at a node. */
  private arms(node: number): number {
    return (this.degree.get(node) ?? 0) + (this.joints.get(node)?.length ?? 0);
  }

  private blended(x: number, z: number): number {
    const y = this.blend.mean();
    if (!Number.isNaN(y)) return y;
    const tile = this.tile(Math.round(x/W),Math.round(z/D));
    return tile ? this.height(tile,x,z) : 0;
  }

  /** Height drawn at a point by the street whose pavement covers it, the nearest to height y of them, or else by the closest one. */
  drawnLevel(x: number, z: number, y: number): number {
    let best = Infinity, near = NaN;
    this.cells.get(key(Math.floor(x/CELL), Math.floor(z/CELL)))?.forEach(s => {
      const rx = x - s.x, rz = z - s.z, t = MathUtils.clamp((rx*s.dx + rz*s.dz) * s.invLengthSq,0,1);
      const edge = Math.hypot(rx-t*s.dx, rz-t*s.dz) - MathUtils.lerp(s.radius,s.endRadius,t), level = s.y + t*s.dy;
      const score = edge > 0 ? 1e3 + edge : Math.abs(level-y);
      if (score >= best) return;
      best = score;
      near = level;
    });
    return this.streetLevel(x,z,near);
  }

  height(tile: TownTile, x: number, z: number, bed = 0): number {
    if (x === 0 && z === 0) return -bed;
    const raw = this.naturalHeight(tile, x, z);
    const id = key(Math.floor(x / CELL), Math.floor(z / CELL));
    const nearby = this.cells.get(id);
    const sites = this.sites.get(id);
    if (!nearby) return terraceHeight(sites,x,z,raw);
    const reach = bed ? BANK_REACH : BLEND;
    let sum = 0, weight = 0, clearance = reach, ceiling = Infinity;
    for (const s of nearby) {
      if (s.road.level) continue;
      const rx = x - s.x, rz = z - s.z;
      const projection = (rx * s.dx + rz * s.dz) * s.invLengthSq;
      const t = MathUtils.clamp(projection, 0, 1);
      const d2 = (rx - t * s.dx) ** 2 + (rz - t * s.dz) ** 2;
      const radius = MathUtils.lerp(s.radius, s.endRadius, t);
      if (d2 >= (radius + reach) ** 2) continue;
      const edge = Math.sqrt(d2) - radius;
      clearance = Math.min(clearance, edge);
      const influence = (1 - MathUtils.smoothstep(edge, 0, reach)) / (.75 + d2) ** 2;
      // Carry the grade across sample boundaries instead of flattening every segment end.
      const beyond = projection - t;
      const extension = beyond && this.degree.get(t === 0 ? s.a : s.b) === 2
        ? beyond * (1 - MathUtils.smoothstep(beyond * beyond / s.invLengthSq, 9, 64)) : 0;
      const level = s.y + (t + extension) * s.dy;
      // A terrain triangle can span both sides of a cutting or two roads at different heights.
      if (bed && edge < 8) ceiling = Math.min(ceiling, level - bed + Math.max(0, edge - 3) ** 2 * .24 + (beyond * beyond / s.invLengthSq) * .018);
      sum += level * influence;
      weight += influence;
    }
    if (!weight) return terraceHeight(sites,x,z,raw);
    const ground = bed ? bankHeight(raw, sum / weight, clearance, bed)
      : MathUtils.lerp(sum / weight, raw, MathUtils.smoothstep(clearance, 1.5, BLEND));
    return Math.min(ceiling, clearance < 5 ? ground : terraceHeight(sites,x,z,ground));
  }
}

export const seamKey = (x: number, z: number) => Math.round(x * 20) + ',' + Math.round(z * 20);

/** A road that changes level keeps its direction and width across the seam. */
export function joinLevels(packs: readonly TownPack[]) {
  for (const pack of packs) pack.siblings = packs.filter(p => p !== pack);
  for (const pack of packs) for (const node of pack.connections.keys()) {
    const others = pack.siblings.flatMap(other => other.connections.get(node) ?? []);
    if (!others.length) continue;
    pack.joints.set(node, others);
    const s = pack.connections.get(node)![0], t = s.a === node ? 0 : 1;
    const x = s.x + t * s.dx, z = s.z + t * s.dz;
    pack.seams.add(seamKey(x, z));
    if (others.length === 1 && pack.connections.get(node)!.length === 1) {
      easeFrom(pack.connections, node, s, others[0].a === node ? others[0].radius : others[0].endRadius);
    }
  }
}
