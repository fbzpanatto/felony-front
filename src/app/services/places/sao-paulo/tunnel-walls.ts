import * as THREE from 'three';
import { MathUtils, ShapeUtils, Vector2, Vector3 } from 'three';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { openingRings } from '../campos-town/town-outline';
import type { TownPack, TownSpan } from '../campos-town/town-pack';
import type { TownBarriers } from '../campos-town/town-walls';
import { inLanes, MIN_DEPTH, MOUTH, ROOF_MIN, SLAB, STOREY, streetEdge } from './tunnel-cuttings';
import { crest, owner, type Edge, type Post, type TunnelEdges, type TunnelSite } from './tunnel-edges';
import { HEADROOM, headroom, links, past, reachOf, type Mouth } from './tunnel-mouths';

const FOOT = .4, THICK = .5;
const WALK_EDGE = 3;
const ACROSS_ROOF = [-.75, -.5, -.25, .25, .5, .75];
const HEADWALL_STEP = 2;
// The roof runs in from the walls this far, over the noses and corners that no span covers.
const EAVES = 3, LAP = .3;
// No roof hangs over the open road this far in front of a mouth.
const FRONT = 12;
const WALL_COLOR = 0x9a958c;
const LINER_COLOR = 0x4a4844;

const concrete = new Map<number, THREE.MeshStandardMaterial>();

/** Retaining walls, roofs and mouths of one tunnel level in a tile, along the kerbs of its road. */
export function tunnelWalls(layer: TownPack, site: TunnelSite, { edges, mouths }: TunnelEdges, barriers: TownBarriers, roofed?: WeakSet<TownSpan>): THREE.Mesh[] {
  const walls: number[] = [], liner: number[] = [], tile = layer.tile(site.i, site.j)!;
  const spans = layer.spans(tile), within = (x: number, z: number) => Math.round(x / W) === site.i && Math.round(z / D) === site.j;
  for (const s of spans) if (!site.open.has(s) && within(s.x + s.dx / 2, s.z + s.dz / 2) && roof(s, site, liner)) roofed?.add(s);
  for (const edge of edges) {
    if (!edge.own || edge.level !== layer.level) continue;
    if (edge.open) retaining(edge, walls, barriers);
    else lining(edge, site, liner);
  }
  for (const { ring, y } of openingRings(tile.outline?.[layer.level] ?? { kerbs: [], paving: [] })) {
    const s = owner(spans, ring[0], y, ring[1]);
    if (s && !site.open.has(s)) roofOver(ring, y, site, liner);
  }
  let roofs = liner;
  for (const mouth of mouths.values()) {
    if (mouth.front[0].road.level === layer.level && within(mouth.x, mouth.z)) headwall(mouth, mouths, site, walls);
    if (mouth.front.some(s => spans.has(s)) && headroom(mouth, site) >= HEADROOM) roofs = openFront(roofs, mouth, mouths);
  }
  return [concreteMesh(walls, WALL_COLOR), concreteMesh(roofs, LINER_COLOR)].filter(mesh => mesh !== null);
}

const at = (p: Post, y: number, out = 0) => new Vector3(p.x + p.nx * out, y, p.z + p.nz * out);

function retaining({ a, b }: Edge, out: number[], barriers: TownBarriers) {
  if (!a.stands && !b.stands) return;
  // A wall starts at the height of the walk before it.
  const top = (p: Post) => Math.max(p.top, p.road + .1);
  const [c, d] = [at(a, top(a)), at(b, top(b))];
  quad(out, at(a, a.road - FOOT), at(b, b.road - FOOT), d, c);
  // Under a street hanging over the edge the wall stops short of it, and that street has its own kerb.
  if (a.street || b.street) return;
  const [e, f] = [at(a, c.y, a.thick), at(b, d.y, b.thick)];
  quad(out, c, d, f, e);
  if (a.divider && b.divider) return;
  quad(out, e, f, at(b, Math.min(d.y, b.ground) - FOOT, b.thick), at(a, Math.min(c.y, a.ground) - FOOT, a.thick));
  if (Math.max(a.ground - a.road, b.ground - b.road) >= MIN_DEPTH) barriers.add(a.x, a.z, b.x, b.z, false, a.ground, b.ground);
}

/** Ground or street over a point of a tunnel. */
function surface({ ground, ceiling, floor }: TunnelSite, x: number, z: number, y: number) {
  const street = ground.clearance(x, z, WALK_EDGE) < WALK_EDGE ? ground.drawnLevel(x, z, y) : Infinity;
  return Math.min(ceiling(x, z), street, floor(x, z));
}

function lining({ a, b }: Edge, site: TunnelSite, out: number[]) {
  // The wall runs up behind the roof, never through the ground above.
  const room = (p: Post, inwards: number, gap: number, most: number) =>
    p.road + MathUtils.clamp(surface(site, p.x - p.nx * inwards, p.z - p.nz * inwards, p.road) - p.road - gap, .1, most);
  const [c, d] = [at(a, room(a, 0, .1, MOUTH + .2)), at(b, room(b, 0, .1, MOUTH + .2))];
  quad(out, at(a, a.road - FOOT), at(b, b.road - FOOT), d, c);
  const eaves = (p: Post, inwards: number) => at(p, room(p, inwards, SLAB, MOUTH), -inwards);
  quad(out, eaves(a, 0), eaves(b, 0), eaves(b, EAVES), eaves(a, EAVES));
}

/** The roof over a covered span, or nothing where the ground leaves no room for one. */
function roof(s: TownSpan, site: TunnelSite, out: number[]): boolean {
  const length = Math.hypot(s.dx, s.dz), nx = s.dz / length, nz = -s.dx / length;
  // Beside the lanes the eaves of the walls take over.
  const wide = (t: number) => MathUtils.lerp(s.radius, s.endRadius, t) + LAP;
  const above = (t: number, side: number) => {
    const r = side * wide(t), y = s.y + t * s.dy;
    return surface(site, s.x + t * s.dx + nx * r, s.z + t * s.dz + nz * r, y) - y - SLAB;
  };
  if (Math.min(above(0, 0), above(.5, 0), above(1, 0)) < ROOF_MIN) return false;
  // On a hillside the roof comes down to the ground on the low side.
  const top = (t: number, side: number) => Math.min(above(t, side), above(.5, side), above(t, 0), MOUTH);
  const lower = [0, 1].map(t => Math.max(0, ...ACROSS_ROOF.map(f => MathUtils.lerp(top(t, -1), top(t, 1), (f + 1) / 2) - above(t, f))));
  const corner = (t: number, side: number) => {
    const r = side * wide(t);
    return new Vector3(s.x + t * s.dx + nx * r, s.y + t * s.dy + Math.max(.1, top(t, side) - lower[t]), s.z + t * s.dz + nz * r);
  };
  quad(out, corner(0, -1), corner(1, -1), corner(1, 1), corner(0, 1));
  return true;
}

/** The roof over asphalt between the spans, such as the nose where two tunnels part. */
function roofOver(ring: readonly number[], y: number, site: TunnelSite, out: number[]) {
  const corners: Vector2[] = [];
  for (let k = 0; k < ring.length; k += 2) corners.push(new Vector2(ring[k], ring[k + 1]));
  const top = Math.min(MOUTH, ...corners.map(p => surface(site, p.x, p.y, y) - y - SLAB));
  if (top < HEADROOM) return;
  for (const face of ShapeUtils.triangulateShape(corners, [])) for (const k of face) out.push(corners[k].x, y + top, corners[k].y);
}

type Place = (r: number, y: number, back?: number) => Vector3;

/** The wall over a mouth, square to the tunnel, from one wall of the cutting to the other. Islands in between reach down to the road. */
function headwall(m: Mouth, mouths: ReadonlyMap<number, Mouth>, site: TunnelSite, out: number[]) {
  const head = headroom(m, site);
  if (head < HEADROOM) return;
  const { kerbs, from, to } = reachOf(m, mouths);
  const place: Place = (r, y, back = 0) => new Vector3(m.x + m.tz * r + m.tx * back, y, m.z - m.tx * r + m.tz * back);
  const stops = [from, ...kerbs.map(k => k.at).filter(r => r > from + .01 && r < to - .01), to];
  for (let k = 1; k < stops.length; k++) {
    const land = kerbs.some(e => e.land > 0 && Math.abs(e.at - stops[k - 1]) < .01);
    wallOver(place, stops[k - 1], stops[k], land ? m.y - FOOT : m.y + head, m.y, site, out);
  }
  for (const { x, z, ux, uz, length, turn } of links(m, mouths)) {
    wallOver((d, y, back = 0) => new Vector3(x + ux * d + turn * uz * back, y, z + uz * d - turn * ux * back), 0, length, m.y + head, m.y, site, out);
  }
}

/** Roof triangles without the part that hangs over the open road in front of a mouth. */
function openFront(roofs: readonly number[], m: Mouth, mouths: ReadonlyMap<number, Mouth>): number[] {
  const { from, to } = reachOf(m, mouths), out: number[] = [];
  const across = (p: Vector3) => (p.x - m.x) * m.tz - (p.z - m.z) * m.tx;
  // Positive outside each side of the open rectangle.
  const sides = [(p: Vector3) => past(m, p.x, p.z), (p: Vector3) => -FRONT - past(m, p.x, p.z), (p: Vector3) => from - across(p), (p: Vector3) => across(p) - to];
  for (let k = 0; k < roofs.length; k += 9) {
    let rest = [0, 3, 6].map(n => new Vector3(roofs[k + n], roofs[k + n + 1], roofs[k + n + 2]));
    const over = Math.abs(rest[0].y - m.y) < STOREY + MOUTH && !sides.some(side => rest.every(p => side(p) >= 0));
    if (!over) {
      for (let n = 0; n < 9; n++) out.push(roofs[k + n]);
      continue;
    }
    for (const side of sides) {
      fan(out, half(rest, side));
      rest = half(rest, p => -side(p));
    }
  }
  return out;
}

/** The part of a convex polygon where a linear distance is positive. */
function half(polygon: readonly Vector3[], side: (p: Vector3) => number): Vector3[] {
  const kept: Vector3[] = [];
  polygon.forEach((p, k) => {
    const q = polygon[(k + 1) % polygon.length], a = side(p), b = side(q);
    if (a >= 0) kept.push(p);
    if (a >= 0 !== b >= 0) kept.push(p.clone().lerp(q, a / (a - b)));
  });
  return kept;
}

function fan(out: number[], corners: readonly Vector3[]) {
  for (let k = 2; k < corners.length; k++) for (const p of [corners[0], corners[k - 1], corners[k]]) out.push(p.x, p.y, p.z);
}

/** A stretch of wall from `foot` up to the ground, stopping short under a street. */
function wallOver(place: Place, from: number, to: number, foot: number, road: number, site: TunnelSite, out: number[]) {
  const packs = [site.ground, ...site.layers], parts = Math.ceil((to - from) / HEADWALL_STEP);
  const under = (r: number) => {
    const p = place(r, 0);
    return streetEdge(site.ground, p.x, p.z) < 0;
  };
  for (let i = 0; i < parts; i++) for (const [r, s] of splitAt(MathUtils.lerp(from, to, i / parts), MathUtils.lerp(from, to, (i + 1) / parts), under)) {
    const mid = place((r + s) / 2, 0);
    const [c, d] = [r, s].map(n => place(n, Math.max(foot, crest(site, place(n, 0).x, place(n, 0).z, road))));
    if (c.y + d.y <= 2 * foot + .02 || inLanes(packs, mid.x, mid.z, foot, Math.min(c.y, d.y))) continue;
    quad(out, place(r, foot), place(s, foot), d, c);
    if (under((r + s) / 2)) continue;
    const [e, f] = [place(r, c.y, THICK), place(s, d.y, THICK)];
    quad(out, c, d, f, e);
    quad(out, e, f, place(s, Math.max(foot, site.floor(f.x, f.z) - FOOT), THICK), place(r, Math.max(foot, site.floor(e.x, e.z) - FOOT), THICK));
  }
}

/** A stretch split at the point where a condition changes between its ends. */
function splitAt(from: number, to: number, holds: (r: number) => boolean): [number, number][] {
  const start = holds(from);
  if (start === holds(to)) return [[from, to]];
  let low = from, high = to;
  for (let k = 0; k < 8; k++) {
    const mid = (low + high) / 2;
    if (holds(mid) === start) low = mid; else high = mid;
  }
  return [[from, low], [high, to]];
}

function quad(out: number[], a: Vector3, b: Vector3, c: Vector3, d: Vector3) {
  out.push(a.x,a.y,a.z, b.x,b.y,b.z, c.x,c.y,c.z, a.x,a.y,a.z, c.x,c.y,c.z, d.x,d.y,d.z);
}

function concreteMesh(out: number[], color: number): THREE.Mesh | null {
  if (!out.length) return null;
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
