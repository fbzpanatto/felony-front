import * as THREE from 'three';
import { MathUtils } from 'three';
import { pacer } from '../../city/street-pacer';
import { RAIL_OFFSET } from '../real-road/real-road';
import type { TownSpan } from '../campos-town/town-pack';
import { reach, streetEdge, WALL_PAD, type Floor } from './tunnel-cuttings';
import type { Rim, RimEdge, TunnelEdges, TunnelSite } from './tunnel-edges';
import { past, type Mouth } from './tunnel-mouths';

// Ground this far under the asphalt cannot show through it.
const BELOW = .3;
const LEAF_DEPTH = 5;
// Longer than any side of a ground triangle: further than this from every cutting the ground stays whole.
const FAR = 15;
const CAP = .02;
// Paved noses and rounded corners lie this far outside the plain width of the road. The wall line ends the hole there.
const SPREAD = 4;
// Where two carriageways join, the middle of the asphalt lies this far from every wall.
const CELL = 8, SEEN = 10, BACK_TO_BACK = 2;

/** Signed distance to the hole in the ground: negative inside it. */
export type Hole = (x: number, z: number) => number;

/** The ground taken away over the open cuttings of a tile, up to their wall lines. Streets alongside stay solid. */
export function cutHole(site: TunnelSite, { edges, mouths, fronts }: TunnelEdges): Hole | undefined {
  if (!site.cuts.length) return;
  const ends = new Map<number, TownSpan[]>();
  for (const s of site.cuts) for (const node of [s.a, s.b]) ends.set(node, [...ends.get(node) ?? [], s]);
  const rims: readonly RimEdge[] = [...edges, ...fronts], starts = corners(rims.map(e => e.a)), stops = corners(rims.map(e => e.b));
  const levels = [...new Set(site.cuts.map(s => s.road.level ?? 0))].map(level => ({
    spans: spanDistance(site.cuts.filter(s => (s.road.level ?? 0) === level), site.floor, mouths, ends),
    walls: wallDistance(rims.filter(e => e.level === level), starts, stops),
  }));
  return (x, z) => {
    let cut = Infinity;
    for (const { spans, walls } of levels) {
      const d = spans(x, z);
      // Out of sight of any wall only the road itself is open.
      cut = Math.min(cut, d > FAR ? d : Math.min(d + WALL_PAD - RAIL_OFFSET, Math.max(d - SPREAD, walls(x, z) ?? Infinity)));
    }
    return Math.max(cut, -streetEdge(site.ground, x, z));
  };
}

/** Signed distance to the walls' width around the spans, where the ground is high enough to cover them. */
function spanDistance(cuts: readonly TownSpan[], floor: Floor, mouths: ReadonlyMap<number, Mouth>, ends: ReadonlyMap<number, TownSpan[]>): Hole {
  return (x, z) => {
    let best = Infinity;
    for (const s of cuts) {
      const along = ((x - s.x) * s.dx + (z - s.z) * s.dz) * s.invLengthSq;
      const node = along < -CAP ? s.a : along > 1 + CAP ? s.b : undefined, end = node === undefined ? undefined : mouths.get(node);
      // Past its end a span only fills the wedge of a bend, or the ground up to the line of its mouth.
      if (node !== undefined && (end ? past(end, x, z) > CAP : !ends.get(node)!.some(o => {
        const t = ((x - o.x) * o.dx + (z - o.z) * o.dz) * o.invLengthSq;
        return o !== s && (o.b === node ? t >= 1 : t <= 0);
      }))) continue;
      const t = MathUtils.clamp(along, 0, 1);
      const d = Math.hypot(x - s.x - t * s.dx, z - s.z - t * s.dz) - reach(s, t);
      if (d >= best || d < SPREAD && [s.a, s.b].some(n => past(mouths.get(n) ?? NOWHERE, x, z) > CAP)) continue;
      if (d > SPREAD || floor(x, z) - s.y - t * s.dy > -BELOW) best = d;
    }
    return best;
  };
}

const NOWHERE = { x: 0, z: 0, tx: 0, tz: 0 } as Mouth;

interface Line {
  ax: number; az: number; dx: number; dz: number; inverse: number; nx: number; nz: number; mx: number; mz: number;
  open?: boolean; front?: boolean; starts: boolean; stops: boolean;
}

/** Signed distance to the nearest wall line: negative on the road side of an open cutting. Nothing further than a few metres from all of them. */
function wallDistance(edges: readonly RimEdge[], starts: ReadonlySet<string>, stops: ReadonlySet<string>): (x: number, z: number) => number | undefined {
  const cells = new Map<string, Line[]>();
  for (const { a, b, open, front } of edges) {
    const ax = a.x + a.nx * a.cut, az = a.z + a.nz * a.cut, dx = b.x + b.nx * b.cut - ax, dz = b.z + b.nz * b.cut - az;
    const line = {
      ax, az, dx, dz, inverse: 1 / (dx * dx + dz * dz || 1), nx: a.nx, nz: a.nz, mx: b.nx - a.nx, mz: b.nz - a.nz,
      open, front, starts: !stops.has(corner(a)), stops: !starts.has(corner(b)),
    };
    for (let u = Math.floor((Math.min(ax, ax + dx) - SEEN) / CELL); u <= (Math.max(ax, ax + dx) + SEEN) / CELL; u++) {
      for (let v = Math.floor((Math.min(az, az + dz) - SEEN) / CELL); v <= (Math.max(az, az + dz) + SEEN) / CELL; v++) {
        const id = `${u},${v}`, cell = cells.get(id);
        if (cell) cell.push(line); else cells.set(id, [line]);
      }
    }
  }
  return (x, z) => {
    let inside = SEEN * SEEN, roofed = inside, outside = inside, own: Line | undefined, other: Line | undefined;
    for (const l of cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
      const t = MathUtils.clamp(((x - l.ax) * l.dx + (z - l.az) * l.dz) * l.inverse, 0, 1);
      const u = x - l.ax - t * l.dx, v = z - l.az - t * l.dz, d = u * u + v * v;
      if (d >= Math.max(inside, roofed, outside)) continue;
      const out = u * (l.nx + t * l.mx) + v * (l.nz + t * l.mz);
      // Past the end of a wall, or straight ahead of a sharp corner, there is no telling its sides apart.
      if (t === 0 && l.starts || t === 1 && l.stops || (t === 0 || t === 1) && out * out < d / 2) continue;
      if (out >= 0) outside = Math.min(outside, d);
      // Only the kerbs tell the road before a mouth from the land beside it.
      else if (l.front) continue;
      else if (l.open && d < inside) [inside, own] = [d, l];
      else if (!l.open && d < roofed) [roofed, other] = [d, l];
    }
    if (Math.min(inside, roofed, outside) === SEEN * SEEN) return;
    const near = Math.sqrt(Math.min(inside, roofed)), far = Math.sqrt(outside);
    // The walls of two bores back to back run past each other: a point stays inside the one whose road it is on.
    if (near >= SEEN || near >= far + BACK_TO_BACK) return far;
    // Along one wall the nearest stretch tells whether the road is roofed here. The wall of a roofed bore next to it does not.
    return own && (inside <= roofed || own.nx * other!.nx + own.nz * other!.nz < 0) ? -near : near;
  };
}

const TOUCH = 10;
const corner = (p: Rim) => `${Math.round(p.x * TOUCH)},${Math.round(p.z * TOUCH)}`;

/** Where walls start or stop, with room for the rounding between two tiles. */
function corners(posts: readonly Rim[]): Set<string> {
  const found = new Set<string>();
  for (const { x, z } of posts) for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
    found.add(`${Math.round(x * TOUCH) + u},${Math.round(z * TOUCH) + v}`);
  }
  return found;
}

const PAGE = 16384;

// Keep midpoint precision until upload, without growing and copying a tile-sized array.
class CutBuffer {
  private readonly pages: Float64Array[] = [];
  length = 0;

  push(value: number) {
    const offset = this.length % PAGE;
    if (!offset) this.pages.push(new Float64Array(PAGE));
    this.pages[this.pages.length - 1][offset] = value;
    this.length++;
  }

  get(k: number) {
    return this.pages[Math.floor(k / PAGE)][k % PAGE];
  }

  *copyTo(array: Float32Array | Uint16Array | Uint32Array, pause: () => boolean) {
    for (let i = 0; i < this.length; i += PAGE) {
      array.set(this.pages[i / PAGE].subarray(0, this.length - i), i);
      if (pause()) yield;
    }
  }
}

/** Removes the terrain over open cuttings, subdividing edge triangles so the hole follows the walls. */
export function* carveTerrain(geometry: THREE.BufferGeometry, hole: Hole): Generator<void, void, void> {
  if (!geometry.index) return;
  const pause = pacer();
  const data: { name: string; size: number; values: CutBuffer; normalized: boolean }[] = [];
  for (const name of Object.keys(geometry.attributes)) {
    const attribute = geometry.attributes[name] as THREE.BufferAttribute;
    const values = new CutBuffer();
    for (let k = 0; k < attribute.array.length; k += PAGE) {
      const end = Math.min(k + PAGE, attribute.array.length);
      for (let i = k; i < end; i++) values.push(attribute.array[i]);
      if (pause()) yield;
    }
    data.push({ name, size: attribute.itemSize, values, normalized: attribute.normalized });
  }
  const position = data.find(d => d.name === 'position')!.values;
  const source = geometry.index.array;
  const index = new CutBuffer();
  let wide = false;
  const keep = (a: number, b: number, c: number) => {
    if (Math.max(a, b, c) >= 65535) wide = true;
    index.push(a);
    index.push(b);
    index.push(c);
  };
  const distances = new Float64Array(position.length / 3).fill(NaN);
  const distance = (k: number) => hole(position.get(k*3), position.get(k*3+2));
  const clear = (k: number) => {
    if (Number.isNaN(distances[k])) distances[k] = distance(k);
    return distances[k];
  };
  const midpoint = (a: number, b: number) => {
    const k = position.length / 3;
    for (const d of data) for (let c = 0; c < d.size; c++) d.values.push((d.values.get(a*d.size+c) + d.values.get(b*d.size+c)) / 2);
    return k;
  };
  const size = (a: number, b: number) => Math.hypot(position.get(a*3) - position.get(b*3), position.get(a*3+2) - position.get(b*3+2));
  let changed = false;
  function* split(a: number, b: number, c: number, da: number, db: number, dc: number, depth: number): Generator<void, void, void> {
    if (depth === 3 && pause()) yield;
    const span = Math.max(size(a,b), size(b,c), size(c,a));
    if (Math.min(da, db, dc) > span) {
      keep(a, b, c);
      return;
    }
    changed = true;
    if (Math.max(da, db, dc) < -span) return;
    if (!depth) {
      const x = (position.get(a*3) + position.get(b*3) + position.get(c*3)) / 3;
      const z = (position.get(a*3+2) + position.get(b*3+2) + position.get(c*3+2)) / 3;
      if (hole(x, z) > 0) keep(a, b, c);
      return;
    }
    const ab = midpoint(a,b), bc = midpoint(b,c), ca = midpoint(c,a);
    const dab = distance(ab), dbc = distance(bc), dca = distance(ca);
    yield* split(a, ab, ca, da, dab, dca, depth - 1);
    yield* split(ab, b, bc, dab, db, dbc, depth - 1);
    yield* split(ca, bc, c, dca, dbc, dc, depth - 1);
    yield* split(ab, bc, ca, dab, dbc, dca, depth - 1);
  }
  for (let k = 0; k < source.length; k += 3) {
    const a = source[k], b = source[k+1], c = source[k+2];
    yield* split(a, b, c, clear(a), clear(b), clear(c), LEAF_DEPTH);
    if (pause()) yield;
  }
  if (!changed) return;
  const attributes = new Map<string, THREE.BufferAttribute>();
  for (const d of data) {
    const array = new Float32Array(d.values.length);
    yield* d.values.copyTo(array, pause);
    attributes.set(d.name, new THREE.BufferAttribute(array, d.size, d.normalized));
  }
  const indices = wide ? new Uint32Array(index.length) : new Uint16Array(index.length);
  yield* index.copyTo(indices, pause);
  attributes.forEach((attribute, name) => geometry.setAttribute(name, attribute));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
}
