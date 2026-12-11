import { Pt, Pt3, Vec3 } from '../types';
import { Carve, PartBin, loftSurface, quadSamples } from '../kit';
import { C } from './materials';
import { CapFrame, EndCap, capPlanZ } from './cap';

const SLOPE_STEP = 0.01;
const CORE_LIFT = 0.002;
const EDGE_LIFT = -0.001;
const SAMPLE_STEP = 0.06;

/** `a` and `b` are the two surface coordinates in metres; `outside` points away from the car. */
export interface SurfaceMap {
  at(a: number, b: number, lift: number): Pt3;
  outside: Vec3;
}

/** (a, b) = (z, y) on the flank at |x| = x. */
export function sideMap(side: number, x: number): SurfaceMap {
  return { at: (z, y, lift) => [side * (x + lift), y, z], outside: [side, 0, 0] };
}

/** (a, b) = (z, x) on a top surface given by its height at z. */
export function topMap(topAt: (z: number) => number): SurfaceMap {
  return { at: (z, x, lift) => [x, topAt(z) + lift, z], outside: [0, 1, 0] };
}

/** (a, b) = (y, x) on the nose or tail face, lifted along the plan normal. */
export function capFaceMap(frame: CapFrame, cap: EndCap): SurfaceMap {
  return {
    at: (y, x, lift) => {
      const sign = Math.sign(x) || 1;
      const ax = Math.abs(x);
      const z = capPlanZ(frame, cap, ax);
      const slope = cap.dir * (capPlanZ(frame, cap, ax + SLOPE_STEP) - capPlanZ(frame, cap, Math.max(0, ax - SLOPE_STEP))) / (2 * SLOPE_STEP);
      const nx = -sign * slope;
      const norm = Math.hypot(nx, 1);
      return [x + (nx / norm) * lift, y, z + (cap.dir * lift) / norm];
    },
    outside: [0, 0.3, cap.dir],
  };
}

export interface GrooveOptions {
  closed?: boolean;
  width: number;
  rise: number;
  lip?: number;
  paint?: number;
  seam?: number;
}

function resample(path: readonly Pt[], closed: boolean): Pt[] {
  const out: Pt[] = [];
  const last = closed ? path.length : path.length - 1;
  for (let i = 0; i < last; i++) {
    const a = path[i];
    const b = path[(i + 1) % path.length];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / SAMPLE_STEP));
    for (let k = 0; k < steps; k++) out.push([a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]);
  }
  if (!closed) out.push(path[path.length - 1]);
  return out;
}

/** Offsets to the left of the travel direction; ends of an open path use their single edge. */
function offsetPath(path: readonly Pt[], amount: number, closed: boolean): Pt[] {
  const n = path.length;
  const normal = (a: Pt, b: Pt): Pt => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
  };
  return path.map((cur, i): Pt => {
    const prev = closed ? path[(i - 1 + n) % n] : path[Math.max(0, i - 1)];
    const next = closed ? path[(i + 1) % n] : path[Math.min(n - 1, i + 1)];
    const n0 = prev === cur ? normal(cur, next) : normal(prev, cur);
    const n1 = next === cur ? n0 : normal(cur, next);
    const k = 1 + n0[0] * n1[0] + n0[1] * n1[1];
    if (k < 1e-6) return [cur[0] + n0[0] * amount, cur[1] + n0[1] * amount];
    return [cur[0] + ((n0[0] + n1[0]) / k) * amount, cur[1] + ((n0[1] + n1[1]) / k) * amount];
  });
}

function grooveFlips(map: SurfaceMap, path: readonly Pt[]): boolean {
  const [a0, b0] = path[0];
  const [a1, b1] = path[1];
  const p0 = map.at(a0, b0, 0);
  const t = map.at(a1, b1, 0).map((v, k) => v - p0[k]);
  const left = offsetPath(path.slice(0, 2), 0.01, false)[0];
  const across = map.at(left[0], left[1], 0).map((v, k) => v - p0[k]);
  const cross = [t[1] * across[2] - t[2] * across[1], t[2] * across[0] - t[0] * across[2], t[0] * across[1] - t[1] * across[0]];
  return cross[0] * map.outside[0] + cross[1] * map.outside[1] + cross[2] * map.outside[2] < 0;
}

/**
 * A shut line: two raised paint lips around a dark core, all riding the surface. Add it to the same bin as the panel
 * so the bin's carves bend it with the skin (pass the panel's owner carve when the panel skips one).
 */
export function addGroove(bin: PartBin, map: SurfaceMap, path: readonly Pt[], o: GrooveOptions, owner?: Carve): void {
  const closed = o.closed ?? false;
  const lip = o.lip ?? 0.006;
  const paint = o.paint ?? C.paint;
  const seam = o.seam ?? C.seam;
  const h = o.width / 2;
  const samples = resample(path, closed);
  const section: { off: number; lift: number }[] = [
    { off: -(h + lip), lift: EDGE_LIFT },
    { off: -h, lift: o.rise },
    { off: -h + 0.002, lift: CORE_LIFT },
    { off: h - 0.002, lift: CORE_LIFT },
    { off: h, lift: o.rise },
    { off: h + lip, lift: EDGE_LIFT },
  ];
  const offsets = new Map<number, Pt[]>();
  for (const s of section) if (!offsets.has(s.off)) offsets.set(s.off, offsetPath(samples, s.off, closed));
  const flip = grooveFlips(map, samples);
  const colors = [paint, seam, seam, seam, paint];
  for (let k = 0; k < section.length - 1; k++) {
    const pair = flip ? [section[k + 1], section[k]] : [section[k], section[k + 1]];
    const rows: Pt3[][] = samples.map((_, i) => pair.map((s) => map.at(offsets.get(s.off)![i][0], offsets.get(s.off)![i][1], s.lift)));
    if (closed) rows.push(rows[0]);
    bin.add(loftSurface(rows), colors[k], owner);
  }
}

/** Fillets the interior corners of an open path (roundCorners treats its input as a closed polygon). */
export function roundPath(points: readonly Pt[], radius: number, divisions: number): Pt[] {
  const out: Pt[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const cur = points[i];
    const next = points[i + 1];
    const d1 = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]) || 1;
    const d2 = Math.hypot(next[0] - cur[0], next[1] - cur[1]) || 1;
    const r1 = Math.min(radius, d1 * 0.45) / d1;
    const r2 = Math.min(radius, d2 * 0.45) / d2;
    const a: Pt = [cur[0] + (prev[0] - cur[0]) * r1, cur[1] + (prev[1] - cur[1]) * r1];
    const b: Pt = [cur[0] + (next[0] - cur[0]) * r2, cur[1] + (next[1] - cur[1]) * r2];
    out.push(a, ...quadSamples(a, cur, b, divisions));
  }
  out.push(points[points.length - 1]);
  return out;
}

export function grooveRect(a0: number, a1: number, b0: number, b1: number): Pt[] {
  return [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];
}
