import * as THREE from 'three';
import { MathUtils } from 'three';
import { pacer } from '../../city/street-pacer';
import { RAIL_OFFSET } from '../real-road/real-road';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import type { TownPack, TownSpan, TownTile } from '../campos-town/town-pack';
import type { TownBarriers } from '../campos-town/town-walls';

/** Ground over a tunnel row below this leaves it as an open cutting with retaining walls. */
export const PORTAL_COVER = 5;
const WALL_PAD = RAIL_OFFSET + 1.7;
const MIN_DEPTH = .8;
const PARAPET = .9;
const COPING = 1;
const MOUTH = 4.8;
const LEAF_DEPTH = 5;
const MARGIN = 40;
const CAP = .02;
const ROOF_MIN = 2.6;
const LANE_INSIDE = .5;
const WALL_COLOR = 0x9a958c;
const LINER_COLOR = 0x4a4844;

type Floor = (x: number, z: number) => number;

const concrete = new Map<number, THREE.MeshStandardMaterial>();

/** Open spans of the tunnel layers near a tile: their terrain is cut away and walled in. */
export function openCuttings(ground: TownPack, layers: readonly TownPack[], i: number, j: number, margin = MARGIN): TownSpan[] {
  const natural = (x: number, z: number) => {
    const owner = ground.tile(Math.round(x/W), Math.round(z/D));
    return owner ? ground.naturalHeight(owner, MathUtils.clamp(x, owner.minX, owner.minX + W), MathUtils.clamp(z, owner.minZ, owner.minZ + D)) : -Infinity;
  };
  // A street on the ground passing over the tunnel keeps it covered, however shallow.
  const underStreet = (s: TownSpan) => {
    const length = Math.hypot(s.dx, s.dz), steps = Math.ceil(length / 2), nx = s.dz / length, nz = -s.dx / length;
    for (let k = 0; k <= steps; k++) for (const side of [-1, 0, 1]) {
      const t = k / steps, r = side * MathUtils.lerp(s.radius, s.endRadius, t);
      if (ground.clearance(s.x + s.dx * t + nx * r, s.z + s.dz * t + nz * r, 1) < 0) return true;
    }
    return false;
  };
  const open = (s: TownSpan) => Math.min(natural(s.x, s.z) - s.y, natural(s.x + s.dx, s.z + s.dz) - s.y - s.dy) < PORTAL_COVER
    && !underStreet(s);
  return layers.filter(layer => layer.level < 0).flatMap(layer => {
    const tile = layer.tile(i, j);
    return tile ? [...(margin ? layer.spans(tile, margin) : layer.spans(tile))].filter(open) : [];
  });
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

/** Signed distance to the cut: negative inside the walls of a cutting deeper than MIN_DEPTH. Streets alongside stay solid. */
function clearance(cuts: readonly TownSpan[], ground: TownPack, floor: Floor, x: number, z: number) {
  const street = ground.clearance(x, z, 1);
  if (street < 0) return -street;
  return cutDistance(cuts, floor, x, z);
}

function cutDistance(cuts: readonly TownSpan[], floor: Floor, x: number, z: number) {
  let best = Infinity;
  for (const s of cuts) {
    const along = ((x - s.x) * s.dx + (z - s.z) * s.dz) * s.invLengthSq;
    // No round caps: past a span end the next span or the headwall takes over.
    if (along < -CAP || along > 1 + CAP) continue;
    const t = MathUtils.clamp(along, 0, 1);
    const d = Math.hypot(x - s.x - t * s.dx, z - s.z - t * s.dz) - reach(s, t);
    if (d < best && (d > 0 || floor(x, z) - s.y - t * s.dy > MIN_DEPTH)) best = d;
  }
  return best;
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
export function* carveTerrain(geometry: THREE.BufferGeometry, cuts: readonly TownSpan[], ground: TownPack, floor: Floor): Generator<void, void, void> {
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
  const distance = (k: number) => clearance(cuts, ground, floor, position.get(k*3), position.get(k*3+2));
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
      if (cutDistance(cuts, floor, x, z) > 0 || ground.clearance(x, z, 1) < 0) keep(a, b, c);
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
  ceiling: (x: number, z: number) => number = () => Infinity): THREE.Mesh | null {
  const out: number[] = [];
  const surface = (x: number, z: number) => {
    const owner = ground.tile(Math.round(x/W), Math.round(z/D));
    return owner ? Math.min(ceiling(x, z), ground.height(owner, MathUtils.clamp(x, owner.minX, owner.minX + W), MathUtils.clamp(z, owner.minZ, owner.minZ + D))) : -Infinity;
  };
  for (const s of spans) {
    if (opened.has(s)) continue;
    const length = Math.hypot(s.dx, s.dz), nx = s.dz / length, nz = -s.dx / length;
    const above = (t: number) => {
      const x = s.x + t * s.dx, z = s.z + t * s.dz, y = s.y + t * s.dy, r = reach(s, t);
      // The roof stays under the ground and the streets above it, or the liner would show through.
      return Math.min(surface(x, z), surface(x - nx * r, z - nz * r), surface(x + nx * r, z + nz * r)) - y - .4;
    };
    const middle = above(.5);
    const ends = [0, 1].map(t => {
      const x = s.x + t * s.dx, z = s.z + t * s.dz, y = s.y + t * s.dy, r = reach(s, t);
      const left = [x - nx * r, z - nz * r], right = [x + nx * r, z + nz * r];
      const cover = Math.min(above(t), middle);
      return { left, right, y, roof: y + Math.min(cover, MOUTH), shallow: cover < ROOF_MIN };
    });
    const v = (p: readonly number[], y: number) => new THREE.Vector3(p[0], y, p[1]);
    const [a, b] = ends;
    if (a.shallow || b.shallow) continue;
    for (const side of ['left', 'right'] as const) quad(out, v(a[side], a.y - .4), v(b[side], b.y - .4), v(b[side], b.roof), v(a[side], a.roof));
    quad(out, v(a.left, a.roof), v(b.left, b.roof), v(b.right, b.roof), v(a.right, a.roof));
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
  floor: Floor, barriers: TownBarriers, ceiling: Floor = () => Infinity): THREE.Mesh | null {
  const out: number[] = [];
  const opened = new Set(nearby);
  const packs = [ground, ...layers];
  for (const s of cuts) {
    const length = Math.hypot(s.dx, s.dz), tx = s.dx / length, tz = s.dz / length;
    // Pulled in to the kerb of a street running alongside, where the hole also stops.
    const offset = (t: number, side: number) => {
      const x = s.x + t * s.dx, z = s.z + t * s.dz;
      let r = reach(s, t);
      while (r > reach(s, t) - WALL_PAD && ground.clearance(x + tz * side * r, z - tx * side * r, 1) < 0) r -= .25;
      return r;
    };
    const at = (t: number, side: number, extra = 0) => {
      const r = side * (offset(t, side) + extra);
      return [s.x + t * s.dx + tz * r, s.z + t * s.dz - tx * r] as const;
    };
    const depth = (t: number) => { const [x, z] = at(t, 1); const [u, w] = at(t, -1); return Math.min(floor(x, z), floor(u, w)) - s.y - t * s.dy; };
    if (Math.max(depth(0), depth(1)) < MIN_DEPTH) continue;
    for (const side of [-1, 1]) {
      const ends = [0, 1].map(t => {
        const [x, z] = at(t, side), [u, w] = at(t, side, COPING);
        const bottom = s.y + t * s.dy - .4, top = Math.max(bottom + .6, Math.min(floor(x, z) + PARAPET, ceiling(x, z)));
        return { low: new THREE.Vector3(x, bottom, z), high: new THREE.Vector3(x, top, z), lip: new THREE.Vector3(u, top, w), ground: floor(x, z) };
      });
      if (blocks(packs, ends[0].high, ends[1].high, Math.min(ends[0].low.y, ends[1].low.y), Math.max(ends[0].high.y, ends[1].high.y))) continue;
      quad(out, ends[0].low, ends[1].low, ends[1].high, ends[0].high);
      quad(out, ends[0].high, ends[1].high, ends[1].lip, ends[0].lip);
      barriers.add(ends[0].high.x, ends[0].high.z, ends[1].high.x, ends[1].high.z, false, ends[0].ground, ends[1].ground);
    }
    for (const [node, t, dir] of [[s.a, 0, -1], [s.b, 1, 1]] as const) {
      const covered = layers.some(layer => layer.connections.get(node)?.some(o => o !== s && !opened.has(o) && o.road.level));
      if (!covered) continue;
      const y = s.y + t * s.dy;
      const [lx, lz] = at(t, -1), [rx, rz] = at(t, 1);
      const low = Math.min(floor(lx, lz), floor(rx, rz), ceiling(lx, lz), ceiling(rx, rz));
      const top = Math.min(Math.max(floor(lx, lz), floor(rx, rz)) + PARAPET, ceiling(lx, lz), ceiling(rx, rz));
      const mouth = y + Math.min(MOUTH, low - y - .4);
      if (mouth - y < ROOF_MIN) continue;
      if (blocks(packs, new THREE.Vector3(lx, 0, lz), new THREE.Vector3(rx, 0, rz), mouth, top)) continue;
      const lo = (x: number, z: number) => new THREE.Vector3(x, mouth, z);
      const hi = (x: number, z: number) => new THREE.Vector3(x, top, z);
      const back = (x: number, z: number) => new THREE.Vector3(x + tx * dir * COPING, top, z + tz * dir * COPING);
      quad(out, lo(lx, lz), lo(rx, rz), hi(rx, rz), hi(lx, lz));
      quad(out, hi(lx, lz), hi(rx, rz), back(rx, rz), back(lx, lz));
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
