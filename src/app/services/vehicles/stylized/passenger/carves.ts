import * as THREE from 'three';
import { Carve } from '../kit';
import { Pt, Vec3 } from '../types';

export interface CrownShape {
  shellX: number;
  crown: number;
  yFrom: number;
  yTo: number;
  frontFrom: number;
  frontTo: number;
  rearFrom: number;
  rearTo: number;
}

export interface TumblehomeShape {
  beltY: number;
  roofSpan: number;
  inward: number;
}

function smooth(from: number, to: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function smoothSlope(from: number, to: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return (6 * t * (1 - t)) / (to - from);
}

export function crownCarve(c: CrownShape): Carve {
  return (geo) => {
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const wy = smooth(c.yFrom, c.yTo, y);
      const hood = smooth(c.frontFrom, c.frontTo, z);
      const deck = smooth(c.rearFrom, c.rearTo, z);
      const wz = Math.max(hood, deck);
      if (wy === 0 || wz === 0) continue;
      const dwz = hood >= deck ? smoothSlope(c.frontFrom, c.frontTo, z) : smoothSlope(c.rearFrom, c.rearTo, z);
      const u = x / c.shellX;
      const shape = 1 - u * u;
      pos.setY(i, y + c.crown * wy * wz * shape);
      const gx = (-2 * c.crown * wy * wz * u) / c.shellX;
      const gy = c.crown * smoothSlope(c.yFrom, c.yTo, y) * wz * shape;
      const gz = c.crown * wy * dwz * shape;
      const k = nor.getY(i) / (1 + gy);
      const nx = nor.getX(i) - gx * k;
      const ny = nor.getY(i) - gy * k;
      const nz = nor.getZ(i) - gz * k;
      const norm = Math.hypot(nx, ny, nz) || 1;
      nor.setXYZ(i, nx / norm, ny / norm, nz / norm);
    }
    return geo;
  };
}

export function tumblehomeCarve(t: TumblehomeShape): Carve {
  const slope = -t.inward / t.roofSpan;
  return (geo) => {
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y <= t.beltY) continue;
      const k = 1 + slope * (y - t.beltY);
      const x = pos.getX(i);
      const nx = nor.getX(i);
      const ny = nor.getY(i) - (x * slope * nx) / k;
      const nxs = nx / k;
      const norm = Math.hypot(nxs, ny, nor.getZ(i)) || 1;
      nor.setXYZ(i, nxs / norm, ny / norm, nor.getZ(i) / norm);
      pos.setX(i, x * k);
    }
    return geo;
  };
}

/** `region` limits where an edge is cut, judged on the cut point alone so both triangles sharing the edge agree. */
export interface SlicePlane {
  n: Vec3;
  d: number;
  region?: { x?: number; y?: Pt; z?: Pt };
}

export interface FlankRow {
  y: number;
  dx: number;
}

export interface FlankLine {
  z0: number;
  z1: number;
  y0: number;
  y1: number;
  depth: number;
  width: number;
  fade: number;
}

export interface FlankFlare {
  z: number;
  cy: number;
  rx: number;
  ry: number;
  swell: number;
  reach: number;
}

export interface FlankShape {
  shellX: number;
  rows: readonly FlankRow[];
  lines?: readonly FlankLine[];
  flares?: readonly FlankFlare[];
}

const SLICE_EPS = 1e-6;
const ROW_STEP = 0.1;
const FLANK_REGION_X = 0.6;
const NORMAL_EPS = 0.002;

type Vertex = number[];
type Triangle = [Vertex, Vertex, Vertex];

function precedes(a: Vertex, b: Vertex): boolean {
  for (let k = 0; k < 3; k++) if (a[k] !== b[k]) return a[k] < b[k];
  return false;
}

/** Canonical edge order: the two triangles sharing an edge get the identical cut vertex. */
function cutVertex(a: Vertex, b: Vertex, da: number, db: number, normalAt: number): Vertex {
  const [p, q, dp, dq] = precedes(a, b) ? [a, b, da, db] : [b, a, db, da];
  const t = dp / (dp - dq);
  const out = p.map((v, k) => v + (q[k] - v) * t);
  if (normalAt >= 0) {
    const len = Math.hypot(out[normalAt], out[normalAt + 1], out[normalAt + 2]) || 1;
    for (let k = 0; k < 3; k++) out[normalAt + k] /= len;
  }
  return out;
}

function inRegion(v: Vertex, region: SlicePlane['region']): boolean {
  if (!region) return true;
  if (region.x !== undefined && Math.abs(v[0]) < region.x) return false;
  if (region.y && (v[1] < region.y[0] || v[1] > region.y[1])) return false;
  if (region.z && (v[2] < region.z[0] || v[2] > region.z[1])) return false;
  return true;
}

function sliceTriangle(tri: Triangle, plane: SlicePlane, normalAt: number, out: Triangle[]): void {
  const [nx, ny, nz] = plane.n;
  const dist = tri.map((v) => {
    const s = nx * v[0] + ny * v[1] + nz * v[2] - plane.d;
    return Math.abs(s) < SLICE_EPS ? 0 : s;
  });
  const cuts: (Vertex | null)[] = [0, 1, 2].map((i) => {
    const j = (i + 1) % 3;
    if (dist[i] * dist[j] >= 0) return null;
    const cut = cutVertex(tri[i], tri[j], dist[i], dist[j], normalAt);
    return inRegion(cut, plane.region) ? cut : null;
  });
  const accepted = cuts.filter((c) => c !== null).length;
  if (accepted === 0) {
    out.push(tri);
    return;
  }
  if (accepted === 1) {
    const i = cuts.findIndex((c) => c !== null);
    const [vi, vj, vk] = [tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]];
    out.push([vk, vi, cuts[i]!], [vk, cuts[i]!, vj]);
    return;
  }
  const above: Vertex[] = [];
  const below: Vertex[] = [];
  for (let i = 0; i < 3; i++) {
    if (dist[i] >= 0) above.push(tri[i]);
    if (dist[i] <= 0) below.push(tri[i]);
    const cut = cuts[i];
    if (!cut) continue;
    above.push(cut);
    below.push(cut);
  }
  for (const poly of [above, below]) {
    for (let i = 1; i + 1 < poly.length; i++) out.push([poly[0], poly[i], poly[i + 1]]);
  }
}

/** Splits triangles of a non-indexed part on each plane, interpolating every attribute. Run it before the carves that bend the part. */
export function sliceCarve(planes: readonly SlicePlane[]): Carve {
  return (geo) => {
    const names = Object.keys(geo.attributes);
    const sizes = names.map((n) => geo.getAttribute(n).itemSize);
    const offsets = sizes.map((_, i) => sizes.slice(0, i).reduce((a, b) => a + b, 0));
    const posAt = names.indexOf('position');
    const normalAt = names.includes('normal') ? offsets[names.indexOf('normal')] : -1;
    if (posAt !== 0) return geo;
    const count = geo.getAttribute('position').count;
    let tris: Triangle[] = [];
    for (let i = 0; i < count; i += 3) {
      const tri: Vertex[] = [];
      for (let k = 0; k < 3; k++) {
        const v: Vertex = [];
        names.forEach((n) => {
          const a = geo.getAttribute(n);
          for (let c = 0; c < a.itemSize; c++) v.push(a.array[(i + k) * a.itemSize + c]);
        });
        tri.push(v);
      }
      tris.push(tri as Triangle);
    }
    for (const plane of planes) {
      const next: Triangle[] = [];
      for (const tri of tris) {
        sliceTriangle(tri, plane, normalAt, next);
      }
      tris = next;
    }
    names.forEach((n, ai) => {
      const size = sizes[ai];
      const data = new Float32Array(tris.length * 3 * size);
      tris.forEach((tri, t) => {
        for (let k = 0; k < 3; k++) for (let c = 0; c < size; c++) data[(t * 3 + k) * size + c] = tri[k][offsets[ai] + c];
      });
      geo.setAttribute(n, new THREE.BufferAttribute(data, size));
    });
    return geo;
  };
}

type Field = (y: number, z: number) => number;

function rowsField(rows: readonly FlankRow[]): Field {
  const r = [...rows].sort((a, b) => a.y - b.y);
  const n = r.length;
  if (n === 0) return () => 0;
  const secant = (k: number): number => (r[k + 1].dx - r[k].dx) / (r[k + 1].y - r[k].y);
  const slope = r.map((_, k) => {
    if (k === 0 || k === n - 1) return 0;
    const a = secant(k - 1);
    const b = secant(k);
    if (a * b <= 0) return 0;
    const ha = r[k].y - r[k - 1].y;
    const hb = r[k + 1].y - r[k].y;
    const w1 = 2 * hb + ha;
    const w2 = hb + 2 * ha;
    return (w1 + w2) / (w1 / a + w2 / b);
  });
  return (y) => {
    if (y <= r[0].y) return r[0].dx;
    if (y >= r[n - 1].y) return r[n - 1].dx;
    let k = 0;
    while (r[k + 1].y < y) k++;
    const h = r[k + 1].y - r[k].y;
    const t = (y - r[k].y) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * r[k].dx +
      (t3 - 2 * t2 + t) * h * slope[k] +
      (-2 * t3 + 3 * t2) * r[k + 1].dx +
      (t3 - t2) * h * slope[k + 1]
    );
  };
}

function lineField(l: FlankLine): Field {
  const rise = (l.y1 - l.y0) / (l.z1 - l.z0);
  return (y, z) => {
    const along = smooth(l.z0 - l.fade, l.z0, z) * (1 - smooth(l.z1, l.z1 + l.fade, z));
    if (along === 0) return 0;
    const lineY = l.y0 + rise * (Math.min(l.z1, Math.max(l.z0, z)) - l.z0);
    return l.depth * along * smooth(-l.width / 2, l.width / 2, y - lineY);
  };
}

function flareField(f: FlankFlare): Field {
  return (y, z) => {
    const dist = (Math.hypot((z - f.z) / f.rx, (y - f.cy) / f.ry) - 1) * 0.5 * (f.rx + f.ry);
    return f.swell * (dist <= 0 ? 1 : 1 - smooth(0, f.reach, dist));
  };
}

function flankField(s: FlankShape): Field {
  const fields = [rowsField(s.rows), ...(s.lines ?? []).map(lineField), ...(s.flares ?? []).map(flareField)];
  return (y, z) => fields.reduce((sum, f) => sum + f(y, z), 0);
}

/** How far the flank surface sits from the straight shell at height y and station z. */
export function flankOffset(s: FlankShape, y: number, z: number): number {
  return flankField(s)(y, z);
}

export function flankPlanes(s: FlankShape): SlicePlane[] {
  const planes: SlicePlane[] = [];
  const flank = { x: s.shellX * FLANK_REGION_X };
  const region = flank;
  const ys = [...new Set(s.rows.map((r) => r.y))].sort((a, b) => a - b);
  ys.forEach((y, i) => {
    planes.push({ n: [0, 1, 0], d: y, region });
    if (i === 0) return;
    const parts = Math.ceil((y - ys[i - 1]) / ROW_STEP);
    for (let k = 1; k < parts; k++) planes.push({ n: [0, 1, 0], d: ys[i - 1] + ((y - ys[i - 1]) * k) / parts, region });
  });
  for (const l of s.lines ?? []) {
    const band: Pt = [Math.min(l.y0, l.y1) - 2 * l.width, Math.max(l.y0, l.y1) + 2 * l.width];
    const len = Math.hypot(l.z1 - l.z0, l.y1 - l.y0);
    const tz = (l.z1 - l.z0) / len;
    const ty = (l.y1 - l.y0) / len;
    for (const k of [-2, -1, 0, 1, 2]) planes.push({ n: [0, tz, -ty], d: tz * (l.y0 + (k * l.width) / 2) - ty * l.z0, region: { ...flank, y: band } });
    for (const z of [l.z0 - l.fade, l.z0, l.z1, l.z1 + l.fade]) planes.push({ n: [0, 0, 1], d: z, region: { ...flank, y: band } });
  }
  for (const f of s.flares ?? []) {
    const band: Pt = [f.cy - f.ry - f.reach, f.cy + f.ry + f.reach];
    const offsets = [0.5 * f.rx, 0.8 * f.rx, ...[0, 0.25, 0.5, 0.75, 1].map((t) => f.rx + f.reach * t)];
    for (const o of offsets) for (const sign of [-1, 1]) planes.push({ n: [0, 0, 1], d: f.z + sign * o, region: { ...flank, y: band } });
  }
  return planes;
}

export function flankCarve(s: FlankShape): Carve {
  const field = flankField(s);
  return (geo) => {
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const delta = field(y, z);
      const dy = (field(y + NORMAL_EPS, z) - field(y - NORMAL_EPS, z)) / (2 * NORMAL_EPS);
      const dz = (field(y, z + NORMAL_EPS) - field(y, z - NORMAL_EPS)) / (2 * NORMAL_EPS);
      const k = 1 + delta / s.shellX;
      pos.setX(i, x * k);
      const nx = nor.getX(i);
      const gy = (x * dy) / (s.shellX * k);
      const gz = (x * dz) / (s.shellX * k);
      const ny = nor.getY(i) - gy * nx;
      const nz = nor.getZ(i) - gz * nx;
      const nxs = nx / k;
      const norm = Math.hypot(nxs, ny, nz) || 1;
      nor.setXYZ(i, nxs / norm, ny / norm, nz / norm);
    }
    return geo;
  };
}
