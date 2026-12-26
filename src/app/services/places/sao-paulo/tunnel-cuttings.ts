import * as THREE from 'three';
import { MathUtils } from 'three';
import { pacer } from '../../city/street-pacer';
import { RAIL_OFFSET, ROAD_BED_M } from '../real-road/real-road';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import type { TownPack, TownSpan, TownTile } from '../campos-town/town-pack';
import type { TownBarriers } from '../campos-town/town-walls';

/** Ground over a tunnel row below this leaves it as an open cutting with retaining walls. */
export const PORTAL_COVER = 5;
const WALL_PAD = RAIL_OFFSET + 1.7;
const MIN_DEPTH = .8;
// Ground this far under the asphalt cannot show through it.
const BELOW = .3;
const PARAPET = .9;
const COPING = 1;
const MOUTH = 4.8;
const LEAF_DEPTH = 5;
// Longer than any side of a ground triangle: further than this from every cutting the ground stays whole.
const FAR = 15;
const MARGIN = 40;
const CAP = .02;
const ROOF_MIN = 2.6;
// A mouth this low still takes a car, and without its wall the hillside would run down onto the road.
const HEADROOM = 1.5;
const SLAB = .4;
const WALK_EDGE = 3;
const ACROSS_ROOF = [-.75, -.5, -.25, .25, .5, .75];
const LANE_INSIDE = .5;
const HEADWALL_STEP = 2;
const UNDER_STREET = ROAD_BED_M + .3;
// Spans on each side of a street's middle that it still roofs when it crosses at a slant, where a roof has room.
const SKEW = 2;
// Tunnels side by side within this height share one trench and one mouth.
const STOREY = 3;
const BUNDLE = 60;
const WALL_COLOR = 0x9a958c;
const LINER_COLOR = 0x4a4844;

type Floor = (x: number, z: number) => number;

// A street running on into the tunnel ends square, or its round cap would hold the ground over the mouth.
const streetEdge = (ground: TownPack, x: number, z: number) => ground.clearance(x, z, 1, false, 'lower');

const concrete = new Map<number, THREE.MeshStandardMaterial>();

/** Open spans of the tunnel layers near a tile: their terrain is cut away and walled in. */
export function openCuttings(ground: TownPack, layers: readonly TownPack[], i: number, j: number, margin = MARGIN): TownSpan[] {
  const surface = (x: number, z: number) => {
    const owner = ground.tile(Math.round(x/W), Math.round(z/D));
    return owner ? ground.height(owner, MathUtils.clamp(x, owner.minX, owner.minX + W), MathUtils.clamp(z, owner.minZ, owner.minZ + D)) : -Infinity;
  };
  // 2 where a street on the ground passes over the middle of the tunnel, 1 where it only runs over an edge.
  const streetOver = (s: TownSpan) => {
    const length = Math.hypot(s.dx, s.dz), steps = Math.ceil(length / 2), nx = s.dz / length, nz = -s.dx / length;
    let over = 0;
    for (let k = 0; k <= steps; k++) for (const side of [0, -1, 1]) {
      const t = k / steps, r = side * MathUtils.lerp(s.radius, s.endRadius, t);
      const x = s.x + s.dx * t + nx * r, z = s.z + s.dz * t + nz * r;
      if (streetEdge(ground, x, z) >= 0 || ground.streetLevel(x, z) - s.y - s.dy * t < ROOF_MIN) continue;
      if (!side) return 2;
      over = 1;
    }
    return over;
  };
  // Ground over the middle of the tunnel, or none where an edge leaves no room for a roof.
  const cover = (s: TownSpan) => {
    const length = Math.hypot(s.dx, s.dz);
    const above = (t: number, side: number) => {
      const r = side * reach(s, t) / length;
      return surface(s.x + t * s.dx + s.dz * r, s.z + t * s.dz - s.dx * r) - s.y - t * s.dy;
    };
    return [0, 1].some(t => [-1, 1].some(side => above(t, side) < ROOF_MIN + SLAB)) ? 0 : Math.min(above(0, 0), above(1, 0));
  };
  const near = (reach: number) => layers.filter(layer => layer.level < 0).flatMap(layer => {
    const tile = layer.tile(i, j);
    return tile ? [...(reach ? layer.spans(tile, reach) : layer.spans(tile))] : [];
  });
  const spans = near(margin + BUNDLE), over = new Map(spans.map(s => [s, streetOver(s)]));
  const roofed = new Set(spans.filter(s => over.get(s) === 2));
  for (let k = 0; k < SKEW; k++) for (const s of [...roofed]) for (const layer of layers) for (const node of [s.a, s.b]) {
    for (const o of layer.connections.get(node) ?? []) if (over.get(o) && cover(o)) roofed.add(o);
  }
  const free = spans.filter(s => cover(s) < PORTAL_COVER + STOREY && !roofed.has(s));
  const open = new Set(free.filter(s => cover(s) < PORTAL_COVER));
  for (const s of open) for (const other of free) if (!open.has(other) && (beside(s, other) || beside(other, s))) open.add(other);
  return near(margin).filter(s => open.has(s));
}

/** The middle of `b` lies on the pavement of `a`, on the same storey. */
function beside(a: TownSpan, b: TownSpan, gap = 0, storey = STOREY) {
  const x = b.x + b.dx / 2 - a.x, z = b.z + b.dz / 2 - a.z, t = (x * a.dx + z * a.dz) * a.invLengthSq;
  return t >= 0 && t <= 1 && Math.abs(b.y + b.dy / 2 - a.y - t * a.dy) < storey
    && Math.hypot(x - t * a.dx, z - t * a.dz) < MathUtils.lerp(a.radius, a.endRadius, t) + b.radius + gap;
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

const blocks = (packs: readonly TownPack[], a: THREE.Vector3, b: THREE.Vector3, low: number, high: number) =>
  [0, .25, .5, .75, 1].some(k => inLanes(packs, MathUtils.lerp(a.x, b.x, k), MathUtils.lerp(a.z, b.z, k), low, high));

function reach(s: TownSpan, t: number) {
  return MathUtils.lerp(s.radius, s.endRadius, t) + WALL_PAD;
}

/** Roofed tunnels right beside an open cutting: their lining needs the ground that the cutting would take. */
export function linedBeside(cuts: readonly TownSpan[], layers: readonly TownPack[], i: number, j: number): TownSpan[] {
  const opened = new Set(cuts);
  return layers.filter(layer => layer.level < 0).flatMap(layer => {
    const tile = layer.tile(i, j);
    return tile ? [...layer.spans(tile, MARGIN)].filter(o => !opened.has(o) && cuts.some(s => beside(s, o, 2 * WALL_PAD, MOUTH) || beside(o, s, 2 * WALL_PAD, MOUTH))) : [];
  });
}

function lining(lined: readonly TownSpan[], x: number, z: number) {
  let edge = Infinity;
  for (const o of lined) {
    const t = ((x - o.x) * o.dx + (z - o.z) * o.dz) * o.invLengthSq;
    if (t >= 0 && t <= 1) edge = Math.min(edge, Math.hypot(x - o.x - t * o.dx, z - o.z - t * o.dz) - reach(o, t));
  }
  return edge;
}

/** Signed distance to the cut: negative inside the walls of a cutting. Streets alongside stay solid. */
function clearance(cuts: readonly TownSpan[], ground: TownPack, floor: Floor, lined: readonly TownSpan[], x: number, z: number) {
  const cut = cutDistance(cuts, floor, x, z);
  if (cut > FAR) return cut;
  const open = cut < 0 && lined.length ? Math.max(cut, Math.min(-lining(lined, x, z), cut + WALL_PAD)) : cut;
  return Math.max(open, -streetEdge(ground, x, z));
}

function cutDistance(cuts: readonly TownSpan[], floor: Floor, x: number, z: number) {
  const ends = cutEnds(cuts);
  let best = Infinity;
  for (const s of cuts) {
    const along = ((x - s.x) * s.dx + (z - s.z) * s.dz) * s.invLengthSq;
    // Past its end a span only fills the wedge of a bend; at the last one the headwall takes over.
    const node = along < -CAP ? s.a : along > 1 + CAP ? s.b : undefined;
    if (node !== undefined && !ends.get(node)!.some(o => {
      const t = ((x - o.x) * o.dx + (z - o.z) * o.dz) * o.invLengthSq;
      return o !== s && (o.b === node ? t >= 1 : t <= 0);
    })) continue;
    const t = MathUtils.clamp(along, 0, 1);
    const d = Math.hypot(x - s.x - t * s.dx, z - s.z - t * s.dz) - reach(s, t);
    if (d < best && (d > 0 || floor(x, z) - s.y - t * s.dy > -BELOW)) best = d;
  }
  return best;
}

const indexed = new WeakMap<readonly TownSpan[], Map<number, TownSpan[]>>();

function cutEnds(cuts: readonly TownSpan[]) {
  let ends = indexed.get(cuts);
  if (ends) return ends;
  indexed.set(cuts, ends = new Map());
  for (const s of cuts) for (const node of [s.a, s.b]) ends.set(node, [...ends.get(node) ?? [], s]);
  return ends;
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
export function* carveTerrain(geometry: THREE.BufferGeometry, cuts: readonly TownSpan[], ground: TownPack, floor: Floor,
  lined: readonly TownSpan[] = []): Generator<void, void, void> {
  if (!cuts.length || !geometry.index) return;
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
  const distance = (k: number) => clearance(cuts, ground, floor, lined, position.get(k*3), position.get(k*3+2));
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
      if (clearance(cuts, ground, floor, lined, x, z) > 0) keep(a, b, c);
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

/** Walls and roof along the covered tunnel spans of a tile, so the mouth and the inside read as a tunnel. */
export function tunnelLiner(spans: Iterable<TownSpan>, opened: ReadonlySet<TownSpan>, ground: TownPack,
  ceiling: (x: number, z: number) => number = () => Infinity, roofed?: WeakSet<TownSpan>): THREE.Mesh | null {
  const out: number[] = [];
  const surface = (x: number, z: number, y: number) => {
    const owner = ground.tile(Math.round(x/W), Math.round(z/D));
    if (!owner) return -Infinity;
    const street = ground.clearance(x, z, WALK_EDGE) < WALK_EDGE ? ground.drawnLevel(x, z, y) : Infinity;
    return Math.min(ceiling(x, z), street, ground.height(owner, MathUtils.clamp(x, owner.minX, owner.minX + W), MathUtils.clamp(z, owner.minZ, owner.minZ + D)));
  };
  for (const s of spans) {
    if (opened.has(s)) continue;
    const length = Math.hypot(s.dx, s.dz), nx = s.dz / length, nz = -s.dx / length;
    // The roof stays under the ground and the streets above it, or the liner would show through.
    const above = (t: number, side: number) => {
      const r = side * reach(s, t), y = s.y + t * s.dy;
      return surface(s.x + t * s.dx + nx * r, s.z + t * s.dz + nz * r, y) - y - SLAB;
    };
    if (Math.min(above(0, 0), above(.5, 0), above(1, 0)) < ROOF_MIN) continue;
    roofed?.add(s);
    // On a hillside the roof comes down to the ground on the low side.
    const top = (t: number, side: number) => Math.min(above(t, side), above(.5, side), above(t, 0), MOUTH);
    const lower = [0, 1].map(t => Math.max(0, ...ACROSS_ROOF.map(f => MathUtils.lerp(top(t, -1), top(t, 1), (f + 1) / 2) - above(t, f))));
    const corner = (t: number, side: number) => {
      const r = side * reach(s, t), y = s.y + t * s.dy;
      const roof = Math.max(.1, top(t, side) - lower[t]);
      return [y - .4, y + roof].map(h => new THREE.Vector3(s.x + t * s.dx + nx * r, h, s.z + t * s.dz + nz * r));
    };
    const [left, right] = [-1, 1].map(side => [corner(0, side), corner(1, side)]);
    for (const [a, b] of [left, right]) quad(out, a[0], b[0], b[1], a[1]);
    quad(out, left[0][1], left[1][1], right[1][1], right[0][1]);
  }
  return out.length ? concreteMesh(out, LINER_COLOR) : null;
}

function quad(out: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) {
  out.push(a.x,a.y,a.z, b.x,b.y,b.z, c.x,c.y,c.z, a.x,a.y,a.z, c.x,c.y,c.z, d.x,d.y,d.z);
}

/**
 * Retaining walls with a parapet along each open cutting owned by the tile, and a headwall where the tunnel goes under.
 * The parapets also stop cars driving on the ground above.
 */
export function cuttingWalls(cuts: readonly TownSpan[], nearby: readonly TownSpan[], ground: TownPack, layers: readonly TownPack[],
  floor: Floor, barriers: TownBarriers, ceiling: Floor = () => Infinity, lined: readonly TownSpan[] = []): THREE.Mesh | null {
  const out: number[] = [];
  const opened = new Set(nearby);
  const packs = [ground, ...layers];
  for (const s of cuts) {
    const length = Math.hypot(s.dx, s.dz), tx = s.dx / length, tz = s.dz / length;
    // Pulled in to the kerb of a street or the lining of a tunnel alongside, where the hole also stops.
    const offset = (t: number, side: number) => {
      const x = s.x + t * s.dx, z = s.z + t * s.dz;
      let r = reach(s, t);
      const taken = () => streetEdge(ground, x + tz * side * r, z - tx * side * r) < 0;
      while (r > reach(s, t) - WALL_PAD && (taken() || lining(lined, x + tz * side * r, z - tx * side * r) < 0)) r -= .25;
      return taken() ? reach(s, t) : r;
    };
    const [before, after] = [s.a, s.b].map(node => {
      const next = layers.flatMap(layer => layer.connections.get(node) ?? []).filter(o => o !== s && opened.has(o));
      return next.length === 1 ? next[0] : undefined;
    });
    // Walls of consecutive spans share the post at a bend.
    const axis = (t: number) => {
      const node = t === 0 ? s.a : s.b, o = t === 0 ? before : t === 1 ? after : undefined;
      if (!o) return [tx, tz];
      const sign = (o.a === node) === (t === 1) ? 1 : -1, k = sign * Math.sqrt(o.invLengthSq);
      const x = tx + o.dx * k, z = tz + o.dz * k, size = Math.hypot(x, z);
      return size < 1.4 ? [tx, tz] : [x / size, z / size];
    };
    const at = (t: number, side: number, extra = 0) => {
      const r = side * (offset(t, side) + extra), [ux, uz] = axis(t);
      return [s.x + t * s.dx + uz * r, s.z + t * s.dz - ux * r] as const;
    };
    if (!sunken(s, floor)) continue;
    // Between two cuttings side by side the wall only holds up the higher road.
    const roadAt = (x: number, z: number) => nearby.reduce<number | undefined>((best, o) => {
      const t = ((x - o.x) * o.dx + (z - o.z) * o.dz) * o.invLengthSq;
      if (o === s || o === before || o === after || t < 0 || t > 1 || Math.hypot(x - o.x - t * o.dx, z - o.z - t * o.dz) > reach(o, t) - LANE_INSIDE) return best;
      return Math.max(best ?? -Infinity, o.y + t * o.dy);
    }, undefined);
    for (const side of [-1, 1]) {
      const beside = (t: number) => {
        const r = side * reach(s, t), x = s.x + t * s.dx + tz * r, z = s.z + t * s.dz - tx * r;
        return Math.min(streetEdge(ground, x, z), lining(lined, x, z)) < 0;
      };
      // Beside a street the hole follows its kerb, so the wall needs more posts to follow it too.
      const steps = [0, .25, .5, .75, 1].some(beside) ? 4 : 1;
      const posts = Array.from({ length: steps + 1 }, (_, k) => {
        const t = k / steps, [x, z] = at(t, side), [u, w] = at(t, side, COPING);
        const y = s.y + t * s.dy, bottom = y - .4, beyond = roadAt(x, z), street = streetEdge(ground, x, z) < 0;
        const rim = street ? floor(x, z) - UNDER_STREET : Math.max(y, beyond ?? floor(x, z)) + PARAPET;
        const top = Math.max(bottom + .1, Math.min(rim, ceiling(x, z)));
        const kerb = side * (reach(s, t) - WALL_PAD - LANE_INSIDE);
        const inner = new THREE.Vector3(s.x + t * s.dx + tz * kerb, bottom, s.z + t * s.dz - tx * kerb);
        return { inner, beyond, low: new THREE.Vector3(x, bottom, z), high: new THREE.Vector3(x, top, z), lip: new THREE.Vector3(u, top, w), ground: floor(x, z), street };
      });
      for (let k = 0; k < steps; k++) {
        const a = posts[k], b = posts[k + 1];
        // The hole is wider than the asphalt: without a floor the sky shows between the kerb and the wall.
        if (a.beyond === undefined && b.beyond === undefined) quad(out, a.inner, b.inner, b.low, a.low);
        if (blocks(packs, a.high, b.high, Math.min(a.low.y, b.low.y), Math.max(a.high.y, b.high.y))) continue;
        quad(out, a.low, b.low, b.high, a.high);
        // Under a street hanging over the edge the wall stops short of it, and that street has its own kerb.
        if (a.street || b.street) continue;
        quad(out, a.high, b.high, b.lip, a.lip);
        barriers.add(a.high.x, a.high.z, b.high.x, b.high.z, false, a.ground, b.ground);
      }
    }
    for (const [node, t, dir] of [[s.a, 0, -1], [s.b, 1, 1]] as const) {
      const behind = layers.flatMap(layer => (layer.connections.get(node) ?? []).filter(o => o !== s && !opened.has(o) && o.road.level));
      if (!behind.length) continue;
      const y = s.y + t * s.dy;
      const [lx, lz] = at(t, -1), [rx, rz] = at(t, 1);
      const cx = s.x + t * s.dx, cz = s.z + t * s.dz;
      const mouth = y + Math.min(MOUTH, Math.min(floor(cx, cz), ceiling(cx, cz)) - y - SLAB);
      if (mouth - y < HEADROOM) continue;
      const parts = Math.ceil(Math.hypot(rx - lx, rz - lz) / HEADWALL_STEP);
      const point = (k: number) => new THREE.Vector3(MathUtils.lerp(lx, rx, k / parts), 0, MathUtils.lerp(lz, rz, k / parts));
      // The tunnel behind can be narrower than the cutting: beside its lining the headwall goes down to the road.
      const lined = (r: number) => behind.some(o => {
        const u = o.a === node ? 0 : 1, c = (o.x + u * o.dx - s.x - t * s.dx) * tz - (o.z + u * o.dz - s.z - t * s.dz) * tx;
        return Math.abs(r - c) < reach(o, u);
      });
      for (let k = 0; k < parts; k++) {
        const foot = lined(MathUtils.lerp(-offset(t, -1), offset(t, 1), (k + .5) / parts)) ? mouth : y - .4;
        const { x, z } = point(k + .5), street = streetEdge(ground, x, z) < 0;
        const low = [k, k + 1].map(e => point(e).setY(foot));
        const high = low.map(p => p.clone().setY(Math.max(foot, Math.min(floor(p.x, p.z) + (street ? -UNDER_STREET : PARAPET), ceiling(p.x, p.z)))));
        if (high[0].y + high[1].y <= 2 * foot || inLanes(packs, x, z, mouth, high[0].y)) continue;
        quad(out, low[0], low[1], high[1], high[0]);
        const back = high.map(p => p.clone().add(new THREE.Vector3(tx * dir * COPING, 0, tz * dir * COPING)));
        if (!street) quad(out, high[0], high[1], back[1], back[0]);
      }
    }
  }
  return out.length ? concreteMesh(out, WALL_COLOR) : null;
}

function concreteMesh(out: number[], color: number): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  geometry.computeVertexNormals();
  let material = concrete.get(color);
  if (!material) concrete.set(color, material = new THREE.MeshStandardMaterial({ color, roughness: .9, side: THREE.DoubleSide }));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
