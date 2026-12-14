import { markingGaps } from './town-markings';
import { entranceLane } from './town-entrance';
import { avenueSections, type AvenueSection } from './town-avenues';
import { MathUtils } from 'three';
import { EDGE_INSET, LANE_WIDTH } from '../real-road/real-road';
import { ROAD_PROFILES } from '../../../models/road-profile';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';

export const ENTRANCE_SPLIT = 2376435182;

export const TOWN_WIDTHS = {
  boulevardLane: ROAD_PROFILES['boulevard-v1'].laneWidth,
  avenueLane: LANE_WIDTH,
  avenueEdge: EDGE_INSET,
  residentialLane: LANE_WIDTH,
  oneWayLane: LANE_WIDTH,
  narrowLane: ROAD_PROFILES['local-two-way-v1'].laneWidth,
  narrowMainLane: ROAD_PROFILES['local-two-way-v3'].laneWidth,
};

export interface TownFeature {
  readonly kind: string;
  readonly name: string | null;
  readonly p: readonly number[];
}

interface Street {
  readonly name?: string;
  readonly highway: string;
  readonly oneWay: boolean;
  readonly lanes: number;
  readonly bridge?: string;
}

export interface TownManifest {
  readonly place: string;
  readonly version: number;
  readonly transform: { readonly altitudeOffsetM: number };
  readonly roads: Readonly<Record<number, Street>>;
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
  readonly station: number;
  readonly laneWidth: number;
  readonly main: boolean;
  readonly road: Street;
}

const CELL = 20;
const BLEND = 16;
const STEP = 10;
const COLS = W / STEP + 1;
const key = (i: number, j: number) => (i + 2048) * 4096 + j;

export class TownPack {
  private readonly cells = new Map<number, TownSpan[]>();
  private readonly tiles = new Map<number, TownTile>();
  readonly connections = new Map<number, TownSpan[]>();
  readonly markingGaps: ReadonlyMap<number, number>;
  readonly degree = new Map<number, number>();

  constructor(readonly manifest: TownManifest, tiles: readonly TownTile[], readonly widths: Readonly<typeof TOWN_WIDTHS> = TOWN_WIDTHS) {
    if (manifest.place !== 'campos-town' || manifest.version !== 1) throw new Error('Unsupported Campos pack');
    const avenues = widths.boulevardLane ? avenueSections(tiles) : undefined;
    for (const tile of tiles) {
      if (tile.h.length !== COLS * (D / STEP + 1) || tile.minX !== tile.i * W - W / 2 || tile.minZ !== tile.j * D - D / 2) {
        throw new Error('Invalid Campos terrain grid');
      }
      this.tiles.set(key(tile.i, tile.j), tile);
      for (const row of tile.roads) this.index(row, avenues?.get(row));
    }
    this.markingGaps = markingGaps(this.connections, ENTRANCE_SPLIT);
    if (this.tiles.size !== manifest.tiles.length || manifest.tiles.some(t => !this.tile(t.i, t.j))) {
      throw new Error('Incomplete Campos pack');
    }
  }

  tile(i: number, j: number) { return this.tiles.get(key(i, j)); }

  private index([way, a, b, x, y, z, u, v, w]: Row, section?: AvenueSection): void {
    const source = this.manifest.roads[way];
    const wide = section && section.start === 1 && section.end === 1;
    const road = wide ? { ...source, lanes: 4 } : source;
    const main = /^(primary|secondary|tertiary)/.test(road.highway);
    const twoWay = !road.oneWay && road.lanes > 1;
    const laneWidth = wide ? this.widths.boulevardLane
      : road.oneWay ? this.widths.oneWayLane
      : main && twoWay ? this.widths.avenueLane
      : main ? this.widths.narrowMainLane
      : road.lanes === 1 ? this.widths.narrowLane
      : this.widths.residentialLane;
    const base = this.widths.avenueLane + this.widths.avenueEdge;
    const full = this.widths.boulevardLane * 2 + this.widths.avenueEdge;
    const start = entranceLane(way, -z / 100, base, laneWidth);
    const end = entranceLane(way, -w / 100, base, laneWidth);
    if (start) x = start.x * 100;
    if (end) u = end.x * 100;
    const normal = laneWidth * road.lanes / 2 + (twoWay ? this.widths.avenueEdge : 0);
    const radius = start?.radius ?? (section ? MathUtils.lerp(base, full, section.start) : normal);
    const endRadius = end?.radius ?? (section ? MathUtils.lerp(base, full, section.end) : normal);
    const dx = (u - x) / 100, dz = (w - z) / 100;
    const span = { a, b, x: x / 100, y: y / 100, z: z / 100, dx, dy: (v - y) / 100, dz,
      invLengthSq: 1 / (dx * dx + dz * dz), radius, endRadius, station: section?.station ?? 0, laneWidth, main, road };
    for (const node of [a, b]) {
      const links = this.connections.get(node) ?? [];
      links.push(span);
      this.connections.set(node, links);
      this.degree.set(node, links.length);
    }
    const pad = Math.max(radius, endRadius) + BLEND;
    for (let i = Math.floor((Math.min(x, u) / 100 - pad) / CELL); i <= (Math.max(x, u) / 100 + pad) / CELL; i++) {
      for (let j = Math.floor((Math.min(z, w) / 100 - pad) / CELL); j <= (Math.max(z, w) / 100 + pad) / CELL; j++) {
        const id = key(i, j);
        let bucket = this.cells.get(id);
        if (!bucket) this.cells.set(id, bucket = []);
        bucket.push(span);
      }
    }
  }

  spans(tile: TownTile): Set<TownSpan> {
    const spans = new Set<TownSpan>();
    for (let x = tile.minX; x <= tile.minX + W; x += CELL) {
      for (let z = tile.minZ; z <= tile.minZ + D; z += CELL) {
        this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)))?.forEach(span => spans.add(span));
      }
    }
    return spans;
  }

  clearance(x: number, z: number): number {
    const nearby = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!nearby) return BLEND;
    let edge = BLEND;
    for (const s of nearby) {
      const rx = x - s.x, rz = z - s.z;
      const t = MathUtils.clamp((rx * s.dx + rz * s.dz) * s.invLengthSq, 0, 1);
      const d2 = (rx - t * s.dx) ** 2 + (rz - t * s.dz) ** 2;
      edge = Math.min(edge, Math.sqrt(d2) - MathUtils.lerp(s.radius, s.endRadius, t));
    }
    return edge;
  }

  naturalHeight(tile: TownTile, x: number, z: number): number {
    const u = (x - tile.minX) / STEP, v = (z - tile.minZ) / STEP;
    const i = Math.min(COLS - 2, Math.floor(u)), j = Math.min(D / STEP - 1, Math.floor(v));
    const n = j * COLS + i, h = tile.h;
    return MathUtils.lerp(MathUtils.lerp(h[n], h[n + 1], u - i),
      MathUtils.lerp(h[n + COLS], h[n + COLS + 1], u - i), v - j) / 10;
  }

  height(tile: TownTile, x: number, z: number, bed = 0): number {
    if (x === 0 && z === 0) return -bed;
    const raw = this.naturalHeight(tile, x, z);
    const nearby = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!nearby) return raw;
    let sum = 0, weight = 0, clearance = BLEND, ceiling = Infinity;
    for (const s of nearby) {
      const rx = x - s.x, rz = z - s.z;
      const projection = (rx * s.dx + rz * s.dz) * s.invLengthSq;
      const t = MathUtils.clamp(projection, 0, 1);
      const d2 = (rx - t * s.dx) ** 2 + (rz - t * s.dz) ** 2;
      const radius = MathUtils.lerp(s.radius, s.endRadius, t);
      if (d2 >= (radius + BLEND) ** 2) continue;
      const edge = Math.sqrt(d2) - radius;
      clearance = Math.min(clearance, edge);
      const influence = (1 - MathUtils.smoothstep(edge, 0, BLEND)) / (.75 + d2) ** 2;
      // Carry the grade across sample boundaries instead of flattening every segment end.
      const beyond = projection - t;
      const extension = beyond && this.degree.get(t === 0 ? s.a : s.b) === 2
        ? beyond * (1 - MathUtils.smoothstep(beyond * beyond / s.invLengthSq, 9, 64)) : 0;
      const level = s.y + (t + extension) * s.dy;
      // A terrain triangle can span both sides of a cutting or two roads at different heights.
      if (bed && edge < 8) ceiling = Math.min(ceiling, level - bed + Math.max(0, edge - 3) ** 2 * .28);
      sum += level * influence;
      weight += influence;
    }
    if (!weight) return raw;
    const ground = MathUtils.lerp(sum / weight, raw, MathUtils.smoothstep(clearance, 1.5, BLEND));
    return Math.min(ceiling, ground - bed * (1 - MathUtils.smoothstep(clearance, 2, 9)));
  }
}
