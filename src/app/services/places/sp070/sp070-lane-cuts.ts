import { TILE_DEPTH_M, TILE_WIDTH_M } from '../../../models/world-descriptor';

const MIN_PIECE_M = 0.5;
const DUPLICATE_M = 1e-4;
const SEGMENT_BATCH = 512;
const PART_BATCH = 16;

export interface Line { xs: number[]; zs: number[]; ys: number[]; tx: number[]; tz: number[] }
interface Point { x: number; z: number; y: number; tx: number; tz: number }
interface Part { readonly i: number; readonly j: number; readonly cap: number; readonly line: Line }

export const emptyLine = (): Line => ({ xs: [], zs: [], ys: [], tx: [], tz: [] });

function crossings(line: Line, k: number): Point[] {
  const a = { x: line.xs[k]!, z: line.zs[k]!, y: line.ys[k]!, tx: line.tx[k]!, tz: line.tz[k]! };
  const b = { x: line.xs[k + 1]!, z: line.zs[k + 1]!, y: line.ys[k + 1]!, tx: line.tx[k + 1]!, tz: line.tz[k + 1]! };
  const hits: { t: number; axis: 'x' | 'z'; at: number }[] = [];
  for (const [axis, size] of [['x', TILE_WIDTH_M], ['z', TILE_DEPTH_M]] as const) {
    const ua = a[axis] / size + 0.5, ub = b[axis] / size + 0.5;
    const lo = Math.min(ua, ub), hi = Math.max(ua, ub);
    for (let m = Math.floor(lo) + 1; m < hi; m++) hits.push({ t: (m - ua) / (ub - ua), axis, at: (m - 0.5) * size });
  }
  hits.sort((p, q) => p.t - q.t);
  const points: Point[] = [];
  for (const hit of hits) {
    const previous = points[points.length - 1];
    const mix = (u: number, v: number): number => u + (v - u) * hit.t;
    const tx = mix(a.tx, b.tx), tz = mix(a.tz, b.tz), l = Math.hypot(tx, tz) || 1;
    const point: Point = { x: mix(a.x, b.x), z: mix(a.z, b.z), y: mix(a.y, b.y), tx: tx / l, tz: tz / l };
    point[hit.axis] = hit.at;
    if (previous && Math.abs(previous.x - point.x) < 1e-9 && Math.abs(previous.z - point.z) < 1e-9) {
      previous[hit.axis] = hit.at;
      continue;
    }
    points.push(point);
  }
  return points;
}

function addPoint(line: Line, p: Point): void {
  line.xs.push(p.x); line.zs.push(p.z); line.ys.push(p.y); line.tx.push(p.tx); line.tz.push(p.tz);
}

function* cutLine(line: Line, caps: readonly number[]): Generator<void, Part[], void> {
  const parts: Part[] = [];
  let current: Part | null = null;
  const n = line.xs.length;
  let from: Point = { x: line.xs[0]!, z: line.zs[0]!, y: line.ys[0]!, tx: line.tx[0]!, tz: line.tz[0]! };
  for (let k = 0; k + 1 < n; k++) {
    if (k && k % SEGMENT_BATCH === 0) yield;
    const end: Point = { x: line.xs[k + 1]!, z: line.zs[k + 1]!, y: line.ys[k + 1]!, tx: line.tx[k + 1]!, tz: line.tz[k + 1]! };
    for (const to of [...crossings(line, k), end]) {
      const i = Math.round((from.x + to.x) / 2 / TILE_WIDTH_M), j = Math.round((from.z + to.z) / 2 / TILE_DEPTH_M);
      if (!current || current.i !== i || current.j !== j || current.cap !== caps[k]) {
        current = { i, j, cap: caps[k]!, line: emptyLine() };
        parts.push(current);
        addPoint(current.line, from);
      }
      addPoint(current.line, to);
      from = to;
    }
  }
  return parts;
}

function lengthOf(line: Line): number {
  let total = 0;
  for (let k = 1; k < line.xs.length; k++) total += Math.hypot(line.xs[k]! - line.xs[k - 1]!, line.zs[k]! - line.zs[k - 1]!);
  return total;
}

function dedupe(line: Line): Line {
  const out = emptyLine();
  const n = line.xs.length;
  for (let k = 0; k < n; k++) {
    const m = out.xs.length;
    const p: Point = { x: line.xs[k]!, z: line.zs[k]!, y: line.ys[k]!, tx: line.tx[k]!, tz: line.tz[k]! };
    if (m > 0 && Math.hypot(p.x - out.xs[m - 1]!, p.z - out.zs[m - 1]!) < DUPLICATE_M) {
      if (k < n - 1) continue;
      if (m > 1) { for (const list of [out.xs, out.zs, out.ys, out.tx, out.tz]) list.pop(); } else continue;
    }
    addPoint(out, p);
  }
  return out;
}

function joined(a: Line, b: Line): Line {
  const out = emptyLine();
  for (const line of [a, b]) {
    for (let k = line === b ? 1 : 0; k < line.xs.length; k++) addPoint(out, { x: line.xs[k]!, z: line.zs[k]!, y: line.ys[k]!, tx: line.tx[k]!, tz: line.tz[k]! });
  }
  return out;
}

function* absorbShort(parts: readonly Part[]): Generator<void, Part[], void> {
  const out: Part[] = [];
  let carry: Part | null = null;
  for (let i = 0; i < parts.length; i++) {
    if (i && i % PART_BATCH === 0) yield;
    const part = parts[i]!;
    const whole: Part = carry ? { ...part, line: joined(carry.line, part.line) } : part;
    carry = null;
    if (lengthOf(whole.line) >= MIN_PIECE_M) {
      out.push(whole);
      continue;
    }
    const previous = out[out.length - 1];
    if (previous) out[out.length - 1] = { ...previous, line: joined(previous.line, whole.line) };
    else carry = whole;
  }
  if (carry) out.push(carry);
  return out;
}

export function splitAt(parts: Part[], names: string[], at: readonly [number, number], suffix: string): number {
  let hit = { part: 0, vertex: 0, gap: Infinity };
  parts.forEach((part, k) => part.line.xs.forEach((x, v) => {
    const gap = Math.hypot(x - at[0], part.line.zs[v]! - at[1]);
    if (gap < hit.gap) hit = { part: k, vertex: v, gap };
  }));
  const { part: k, vertex: v } = hit, line = parts[k]!.line, last = line.xs.length - 1;
  if (v === 0 && k > 0) return k - 1;
  if (v === last && k < parts.length - 1) return k;
  if (v === 0 || v === last) throw new Error('SP-070 station split falls on a chain end');
  const cut = (from: number, to: number): Line => ({
    xs: line.xs.slice(from, to), zs: line.zs.slice(from, to), ys: line.ys.slice(from, to), tx: line.tx.slice(from, to), tz: line.tz.slice(from, to),
  });
  const head: Part = { ...parts[k]!, line: cut(0, v + 1) }, tail: Part = { ...parts[k]!, line: cut(v, last + 1) };
  parts.splice(k, 1, head, tail);
  names.splice(k + 1, 0, names[k]! + suffix);
  return k;
}

export function* laneParts(line: Line, caps: readonly number[]): Generator<void, Part[], void> {
  const raw = yield* cutLine(line, caps);
  const parts = yield* absorbShort(raw);
  for (let i = 0; i < parts.length; i++) {
    if (i && i % PART_BATCH === 0) yield;
    const part = parts[i]!;
    parts[i] = { ...part, line: dedupe(part.line) };
  }
  return parts;
}
