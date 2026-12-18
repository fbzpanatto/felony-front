import * as THREE from 'three';
import type { DistrictBounds } from '../../src/app/models/organic-district-geometry';
import type { DistrictSurface } from '../../src/app/models/organic-district-surfaces';
import { buildStreetStreamTile, streetTileOrigin, type StreetTile } from '../../src/app/models/organic-street-region';
import { buildStreetTileCity, newStreetTileCityMemo, type StreetNets, type StreetTileCity } from '../../src/app/models/organic-street-tile-city';
import { CONFIG } from '../../src/app/models/constants';
import { Vehicle } from '../../src/app/models/vehicle';
import { CITY_TILE_RADIUS, TILE_DEPTH_M, TILE_WIDTH_M } from '../../src/app/models/world-descriptor';
import { deckAt, type DeckSample, type RiverSpan } from '../../src/app/models/world-bridges';
import { riverBankOfRow } from '../../src/app/models/world-rivers';
import { organicSurfaceGeometry, type SurfaceLift } from '../../src/app/services/city/organic-district-surfaces';
import { measure } from '../../src/app/services/city/street-measure';
import { drawRiverDeck, riverTile, type RiverTile } from '../../src/app/services/city/street-river';
import type { Buckets } from '../../src/app/services/city/buckets';
import { rideStreetDeck, setStreetDeck } from '../../src/app/services/game/vehicle-support';

export const DEFAULT_SEEDS = ['deadbeefdeadbeefdeadbeefdeadbeef', '12345678901234567890123456789012', 'x1'];
const STEP_M = 0.25;
const SEAM_BAND_M = 5;
const MARGIN_M = 6;
const CELL_M = 4;
const TRACK_RATIO = 0.84;

interface Point { readonly x: number; readonly z: number }
interface Frame { readonly x: number; readonly z: number; readonly tx: number; readonly tz: number }
interface Shape { readonly name: string; readonly wheelbase: number; readonly track: number }
interface Stats { poses: number; centre: number; rendered: number; renderedEdge: number; wheel: number; sink: number; miss: number; where: string; whereEdge: string; whereWheel: string }
interface Surface { height(x: number, z: number): number | null }

const SHAPES: readonly Shape[] = (['sedan', 'bus'] as const).map(name => {
  const car = new Vehicle('traffic', name, 0);
  return { name, wheelbase: car.wheelbase, track: car.spec.wid * TRACK_RATIO };
});

const PROBE: DeckSample = { y: 0, dy: 0, tx: 0, tz: 0 };

export function frameAt(span: RiverSpan, s: number): Frame {
  const { chain, cum } = span;
  const last = chain.length - 2;
  const k = s >= cum[last + 1]! ? last : Math.max(0, cum.findIndex(c => c >= s) - 1);
  const a = chain[k]!, b = chain[k + 1]!, len = cum[k + 1]! - cum[k]!;
  const tx = (b.x - a.x) / len, tz = (b.z - a.z) / len, t = s - cum[k]!;
  return { x: a.x + tx * t, z: a.z + tz * t, tx, tz };
}

const surfaces = new WeakMap<readonly RiverSpan[], Surface>();

function surfaceOf(spans: readonly RiverSpan[]): Surface {
  const existing = surfaces.get(spans);
  if (existing) return existing;
  const box: DistrictBounds = {
    minX: Math.min(...spans.map(s => s.box.minX)) - MARGIN_M, maxX: Math.max(...spans.map(s => s.box.maxX)) + MARGIN_M,
    minZ: Math.min(...spans.map(s => s.box.minZ)) - MARGIN_M, maxZ: Math.max(...spans.map(s => s.box.maxZ)) + MARGIN_M,
  };
  const quad = [{ x: box.minX, z: box.minZ }, { x: box.minX, z: box.maxZ }, { x: box.maxX, z: box.maxZ }, { x: box.maxX, z: box.minZ }];
  const slab = (id: string, points: readonly Point[]): DistrictSurface => ({ id, kind: 'road', finish: 'asphalt', y: 0, points, bounds: box });
  const lift: SurfaceLift = { box: { minX: box.minX + MARGIN_M, maxX: box.maxX - MARGIN_M, minZ: box.minZ + MARGIN_M, maxZ: box.maxZ - MARGIN_M }, at: (x, z) => (deckAt(spans, x, z, PROBE) ? PROBE.y : 0) };
  const geometry = organicSurfaceGeometry([slab('a', [quad[0]!, quad[1]!, quad[2]!]), slab('b', [quad[0]!, quad[2]!, quad[3]!])], [], [], box, { x: 0, z: 0 }, lift).get('pilotAsphaltTile')!;
  const pos = geometry.getAttribute('position').array, index = geometry.getIndex()!.array;
  const cells = new Map<string, number[]>();
  const key = (cx: number, cz: number): string => `${cx},${cz}`;
  for (let t = 0; t < index.length; t += 3) {
    const xs = [0, 1, 2].map(n => pos[index[t + n]! * 3]!), zs = [0, 1, 2].map(n => pos[index[t + n]! * 3 + 2]!);
    for (let cx = Math.floor(Math.min(...xs) / CELL_M); cx <= Math.floor(Math.max(...xs) / CELL_M); cx++) {
      for (let cz = Math.floor(Math.min(...zs) / CELL_M); cz <= Math.floor(Math.max(...zs) / CELL_M); cz++) {
        const list = cells.get(key(cx, cz)) ?? [];
        list.push(t);
        cells.set(key(cx, cz), list);
      }
    }
  }
  const surface: Surface = {
    height(x, z) {
      for (const t of cells.get(key(Math.floor(x / CELL_M), Math.floor(z / CELL_M))) ?? []) {
        const [i0, i1, i2] = [index[t]!, index[t + 1]!, index[t + 2]!];
        const ax = pos[i0 * 3]!, az = pos[i0 * 3 + 2]!, bx = pos[i1 * 3]!, bz = pos[i1 * 3 + 2]!, cx = pos[i2 * 3]!, cz = pos[i2 * 3 + 2]!;
        const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(den) < 1e-12) continue;
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den, w = 1 - u - v;
        if (u < -1e-9 || v < -1e-9 || w < -1e-9) continue;
        return u * pos[i0 * 3 + 1]! + v * pos[i1 * 3 + 1]! + w * pos[i2 * 3 + 1]!;
      }
      return null;
    },
  };
  surfaces.set(spans, surface);
  return surface;
}

const empty = (): Stats => ({ poses: 0, centre: 0, rendered: 0, renderedEdge: 0, wheel: 0, sink: 0, miss: 0, where: '', whereEdge: '', whereWheel: '' });
const deckY = (spans: readonly RiverSpan[], x: number, z: number): number => (deckAt(spans, x, z, PROBE) ? PROBE.y : 0);

function sweep(spans: readonly RiverSpan[], targets: readonly RiverSpan[], shape: Shape, band: boolean, alone: boolean, stats: Stats): void {
  const surface = surfaceOf(spans);
  setStreetDeck((x, z, out) => deckAt(spans, x, z, out));
  const car = new Vehicle('traffic', shape.name === 'bus' ? 'bus' : 'sedan', 0);
  for (const span of targets) {
    for (const dir of [1, -1]) {
      for (let s = band ? span.s1 - SEAM_BAND_M : span.s0 - 3; s <= (alone ? span.s1 - shape.wheelbase / 2 : span.s1 + 2); s += STEP_M) {
        const f = frameAt(span, s);
        const hx = f.tx * dir, hz = f.tz * dir;
        car.pos.set(f.x, f.z);
        car.angle = Math.atan2(hx, hz);
        stats.poses++;
        rideStreetDeck(car);
        const dk = deckY(spans, f.x, f.z);
        stats.centre = Math.max(stats.centre, Math.abs(car.roadY - dk));
        const hc = surface.height(f.x, f.z);
        if (hc === null) stats.miss++;
        else if (Math.abs(hc - dk) > stats.rendered) {
          stats.rendered = Math.abs(hc - dk);
          stats.where = `s-s1 ${(s - span.s1).toFixed(2)} dir ${dir} rendered ${hc.toFixed(3)} deck ${dk.toFixed(3)} spans ${spans.length} each ${spans.map(sp => deckY([sp], f.x, f.z).toFixed(3)).join('/')} run ${(span.s1 - span.s0).toFixed(1)}`;
        }
        for (const side of [-0.9, 0.9]) {
          const ex = f.x + f.tz * side * span.halfWidthM, ez = f.z - f.tx * side * span.halfWidthM;
          const he = surface.height(ex, ez);
          if (he !== null && Math.abs(he - deckY(spans, ex, ez)) > stats.renderedEdge) {
            stats.renderedEdge = Math.abs(he - deckY(spans, ex, ez));
            stats.whereEdge = `s-s1 ${(s - span.s1).toFixed(2)} s-s0 ${(s - span.s0).toFixed(2)} side ${side} rendered ${he.toFixed(3)} deck ${deckY(spans, ex, ez).toFixed(3)} xz ${ex.toFixed(2)},${ez.toFixed(2)}`;
          }
        }
        const pitch = Math.sin(Math.atan(car.roadGrade));
        for (const end of [-1, 1]) for (const side of [-1, 1]) {
          const wx = f.x + hx * end * shape.wheelbase / 2 + hz * side * shape.track / 2, wz = f.z + hz * end * shape.wheelbase / 2 - hx * side * shape.track / 2;
          const wheel = car.roadY + pitch * end * shape.wheelbase / 2, ground = surface.height(wx, wz);
          if (ground === null) { stats.miss++; continue; }
          if (Math.abs(wheel - ground) > stats.wheel) {
            stats.wheel = Math.abs(wheel - ground);
            stats.whereWheel = `xz ${wx.toFixed(2)},${wz.toFixed(2)} s-s1 ${(s - span.s1).toFixed(2)} s-s0 ${(s - span.s0).toFixed(2)} dir ${dir} end ${end} side ${side} wheel ${wheel.toFixed(3)} ground ${ground.toFixed(3)} roadY ${car.roadY.toFixed(3)} grade ${car.roadGrade.toFixed(4)}`;
          }
          stats.sink = Math.max(stats.sink, ground - wheel);
        }
      }
    }
  }
  setStreetDeck(null);
}

function seamDiff(a: readonly RiverSpan[], both: readonly RiverSpan[], sides: readonly number[]): number {
  const alone = surfaceOf(a), together = surfaceOf(both);
  let worst = 0;
  for (const span of a) for (let s = span.s1 - SEAM_BAND_M; s <= span.s1 + 2; s += STEP_M) {
    const f = frameAt(span, s);
    for (const side of sides) {
      const x = f.x + f.tz * side * span.halfWidthM, z = f.z - f.tx * side * span.halfWidthM;
      const h0 = alone.height(x, z), h1 = together.height(x, z);
      if (h0 === null || h1 === null) throw Error('Missing seam at '+x+','+z);
      if (Math.abs(h0 - h1) <= worst) continue;
      worst = Math.abs(h0 - h1);
      if (process.env['PROBE_WHERE']) console.log('seam', side, worst, x, z);
    }
  }
  return worst;
}

function trianglesOf(river: RiverTile): { slab: number; rail: number; pieces: number } {
  const found = { slab: 0, rail: 0, pieces: 0 };
  for (const deck of river.decks) {
    let tris = 0;
    const bk = { tiltedBox: (): void => { tris += 12; }, box: (): void => { tris += 12; }, solids: [] } as unknown as Buckets;
    drawRiverDeck(bk, deck, { x: 0, z: 0 });
    if (deck.kind === 'slab') found.slab += tris;
    if (deck.kind === 'rail') { found.rail += tris; found.pieces++; }
  }
  return found;
}

const cm = (m: number): string => (m * 100).toFixed(2).padStart(6);
const row = (label: string, s: Stats): string => `  ${label.padEnd(22)} centre ${cm(s.centre)} rendered ${cm(s.rendered)} edge ${cm(s.renderedEdge)} wheel ${cm(s.wheel)} sink ${cm(s.sink)} cm poses ${s.poses} miss ${s.miss}${s.where ? `  [${s.where}]` : ''}${process.env['PROBE_WHERE'] ? `\n      edge [${s.whereEdge}]\n      wheel [${s.whereWheel}]` : ''}`;

export function probe(seeds: readonly string[]): void {
  void THREE;
  void CONFIG;
  for (const seed of seeds) {
    const bases = new Map<string, StreetTile>();
    const nets: StreetNets = (i, j) => {
      const key = `${i},${j}`;
      if (!bases.has(key)) {
        const built = buildStreetStreamTile(seed, i, j);
        if ('status' in built) throw new Error(`tile ${key}: ${built.reason}`);
        bases.set(key, built);
      }
      return bases.get(key)!;
    };
    const memo = newStreetTileCityMemo();
    const cityOf = (i: number, j: number): StreetTileCity => {
      const built = buildStreetTileCity(seed, i, j, nets, measure, memo);
      if ('status' in built) throw new Error(`city ${i},${j}: ${built.reason}`);
      return built;
    };
    const rect = (i: number, j: number): DistrictBounds => {
      const o = streetTileOrigin(i, j);
      return { minX: o.x / 100 - TILE_WIDTH_M / 2, maxX: o.x / 100 + TILE_WIDTH_M / 2, minZ: o.z / 100 - TILE_DEPTH_M / 2, maxZ: o.z / 100 + TILE_DEPTH_M / 2 };
    };
    const rows = [-1, 0, 1].filter(j => riverBankOfRow(seed, j) !== 0);
    console.log(`seed ${seed.slice(0, 8)} rows ${rows.join(',')}`);
    const totals = new Map<string, Stats>();
    const add = (label: string, run: (stats: Stats) => void): void => {
      const stats = totals.get(label) ?? empty();
      run(stats);
      totals.set(label, stats);
    };
    let seam = 0, seamEdge = 0, crossings = 0;
    const tris = { slab: 0, rail: 0, pieces: 0 };
    const radius = process.env['PROBE_ALL'] ? CITY_TILE_RADIUS : 1;
    for (let i = -radius; i <= radius; i++) {
      const tiles = rows.map(j => riverTile(seed, rect(i, j), cityOf(i, j).network, cityOf(i, j).geometry));
      const [a, b] = [tiles[0]!.spans, tiles[1]!.spans];
      const both = [...a, ...b];
      if (process.env['PROBE_SPANS']) for (const [tag, list] of [['A', a], ['B', b]] as const) for (const sp of list) {
        const end = sp.chain[sp.chain.length - 1]!, prev = sp.chain[sp.chain.length - 2]!;
        console.log(`  i ${i} ${tag} run ${(sp.s1 - sp.s0).toFixed(2)} s0 ${sp.s0.toFixed(2)} s1 ${sp.s1.toFixed(2)} hw ${sp.halfWidthM} end ${end.x.toFixed(2)},${end.z.toFixed(2)} last seg ${(end.x - prev.x).toFixed(2)},${(end.z - prev.z).toFixed(2)} pts ${sp.chain.length}`);
      }
      for (const tile of tiles) {
        const t = trianglesOf(tile);
        tris.slab += t.slab; tris.rail += t.rail; tris.pieces += t.pieces;
        crossings += tile.spans.length;
      }
      seam = Math.max(seam, seamDiff(a, both, [0]), seamDiff(b, both, [0]));
      seamEdge = Math.max(seamEdge, seamDiff(a, both, [-0.9, 0.9]), seamDiff(b, both, [-0.9, 0.9]));
      for (const shape of SHAPES) {
        add(`${shape.name} A alone`, st => { sweep(a, a, shape, false, true, st); sweep(b, b, shape, false, true, st); });
        add(`${shape.name} A+B`, st => sweep(both, both, shape, false, false, st));
        add(`${shape.name} A alone seam`, st => { sweep(a, a, shape, true, true, st); sweep(b, b, shape, true, true, st); });
        add(`${shape.name} A+B seam`, st => sweep(both, both, shape, true, false, st));
      }
    }
    for (const [label, stats] of totals) console.log(row(label, stats));
    console.log(`  seam band rendered A-alone vs A+B max: centre line ${cm(seam)} cm, outer edges ${cm(seamEdge)} cm`);
    console.log(`  per crossing (${crossings} total): rail pieces ${(tris.pieces / crossings).toFixed(1)}, rail tris ${(tris.rail / crossings).toFixed(0)}, slab tris ${(tris.slab / crossings).toFixed(0)}`);
  }
}
