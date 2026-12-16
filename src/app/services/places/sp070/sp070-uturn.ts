import { MathUtils } from 'three';
import { RAIL_OFFSET, type RealRoad } from '../real-road/real-road';
import type { OutlinePoint } from './sp070-sites';

type Sample = ReturnType<RealRoad['sample']>;

const MIN_RAMP_M = 12;
const RAMP_GRADE = 0.14;
const MIN_NOSE_M = 1;
const REACH_M = 60;
const ENTRY_M = 3;
const STEP_M = 1.5;
const RAIL_STEP_M = 2;
const NOSE_STEP_M = 0.9;
const END_EPS_M = 0.3;

export interface UTurnRow { readonly x: number; readonly y: number; readonly z: number; readonly tx: number; readonly tz: number; readonly hw: number }
export interface UTurnEnd { readonly x: number; readonly y: number; readonly z: number }
export interface UTurnPath { readonly xs: number[]; readonly zs: number[]; readonly ys: number[] }

export interface Sp070UTurn {
  readonly d: number;
  readonly noseRadius: number;
  readonly ramp: number;
  readonly length: number;
  readonly mouthAngle: number;
  readonly centre: readonly UTurnRow[];
  readonly inner: readonly OutlinePoint[];
  readonly outer: readonly OutlinePoint[];
  sample(x: number, z: number): Sample;
  onBulb(x: number, z: number): boolean;
  lanePath(from: UTurnEnd, to: UTurnEnd): UTurnPath;
}

const NONE: Sample = { cut: 0, along: 0, grade: 0, gate: 0, height: 0, offset: Infinity, radius: 0, structure: 'road' };

export function sp070UTurn(e: RealRoad, w: RealRoad, junctionZ?: number): Sp070UTurn {
  const at = (road: RealRoad, z: number) => road.sections.reduce((a,b) => Math.abs(a.p.z-z) < Math.abs(b.p.z-z) ? a : b);
  const E = junctionZ === undefined ? e.sections.at(-1)! : at(e,junctionZ);
  const W = junctionZ === undefined ? w.sections[0]! : at(w,junctionZ);
  const fl = Math.hypot(E.tx - W.tx, E.tz - W.tz);
  const f = { x: (E.tx - W.tx) / fl, z: (E.tz - W.tz) / fl };
  const dx = W.p.x - E.p.x, dz = W.p.z - E.p.z;
  const l = dx * -f.z + dz * f.x > 0 ? { x: -f.z, z: f.x } : { x: f.z, z: -f.x };
  const d = dx * l.x + dz * l.z, aW = dx * f.x + dz * f.z;
  const rho = (d - E.radius - W.radius - 2 * RAIL_OFFSET) / 2;
  if (rho < MIN_NOSE_M) throw new Error('SP-070 carriageways are too close for a U-turn');
  const lc = E.radius + RAIL_OFFSET + rho, rw = d - lc;
  const dy = Math.abs(E.p.y - W.p.y), s0 = Math.max(MIN_RAMP_M, dy / RAMP_GRADE);
  const A = Math.max(0, aW) + s0, yMid = (E.p.y + W.p.y) / 2;
  const eSide = Math.sign(E.tz * l.x - E.tx * l.z), wSide = Math.sign(W.tz * l.x - W.tx * l.z);

  const world = (a: number, v: number): { x: number; z: number } => ({ x: E.p.x + a * f.x + v * l.x, z: E.p.z + a * f.z + v * l.z });
  const eY = (a: number): number => MathUtils.lerp(E.p.y, yMid, MathUtils.clamp(a / A, 0, 1));
  const wY = (a: number): number => MathUtils.lerp(W.p.y, yMid, MathUtils.clamp((a - aW) / (A - aW), 0, 1));
  const centreR = (t: number): number => MathUtils.lerp(lc, rw, t);
  const half = (t: number): number => MathUtils.lerp(E.radius, W.radius, t);
  const ringSteps = (radius: number, step: number): number => Math.max(2, Math.ceil(Math.PI * radius / step));
  const railEnd = (s: typeof E, side: number): { x: number; z: number } => ({
    x: s.p.x + side * s.tz * (s.radius + RAIL_OFFSET), z: s.p.z - side * s.tx * (s.radius + RAIL_OFFSET),
  });
  const zone = (offset: number, radius: number, height: number, grade: number): Sample =>
    ({ cut: 0, along: E.meters, grade, gate: 0, height, offset, radius, structure: 'road' });

  const sample = (x: number, z: number): Sample => {
    const rx = x - E.p.x, rz = z - E.p.z, a = rx * f.x + rz * f.z, v = rx * l.x + rz * l.z;
    let best = NONE;
    const consider = (c: Sample): void => {
      const gap = c.offset - c.radius;
      if (gap < REACH_M && gap < best.offset - best.radius) best = c;
    };
    if (junctionZ !== undefined && (a < 0 || a > A + d)) return NONE;
    if (a >= 0 && a <= A) consider(zone(Math.abs(v), E.radius, eY(a), (yMid - E.p.y) / A));
    if (a >= aW && a <= A) consider(zone(Math.abs(v - d), W.radius, wY(a), -(yMid - W.p.y) / (A - aW)));
    if (a > A) {
      const u = a - A, s = v - lc, t = Math.atan2(u, -s) / Math.PI;
      consider(zone(Math.abs(Math.hypot(u, s) - centreR(t)), half(t), yMid, 0));
    }
    return best === NONE ? { ...NONE } : best;
  };

  const onBulb = (x: number, z: number): boolean => {
    const rx = x - E.p.x, rz = z - E.p.z, a = rx * f.x + rz * f.z, v = rx * l.x + rz * l.z;
    if (a < -ENTRY_M) return false;
    if (a <= A) return v >= -(E.radius + RAIL_OFFSET) && v <= d + W.radius + RAIL_OFFSET;
    const u = a - A, s = v - lc, t = Math.atan2(u, -s) / Math.PI;
    return Math.hypot(u, s) <= centreR(t) + half(t) + RAIL_OFFSET;
  };

  const centre: UTurnRow[] = [];
  const row = (p: { x: number; z: number }, y: number, hw: number): void => { centre.push({ x: p.x, y, z: p.z, tx: 0, tz: 0, hw }); };
  row(E.p, E.p.y, E.radius);
  for (let a = STEP_M; a < A - END_EPS_M; a += STEP_M) row(world(a, 0), eY(a), E.radius);
  const turn = ringSteps(Math.max(lc, rw), STEP_M);
  for (let k = 0; k <= turn; k++) {
    const t = k / turn, r = centreR(t);
    row(world(A + r * Math.sin(Math.PI * t), lc - r * Math.cos(Math.PI * t)), yMid, half(t));
  }
  for (let a = A - STEP_M; a > aW + END_EPS_M; a -= STEP_M) row(world(a, d), wY(a), W.radius);
  row(W.p, W.p.y, W.radius);
  const rows = centre.map((r, k): UTurnRow => {
    if (k === 0) return { ...r, tx: E.tx, tz: E.tz };
    if (k === centre.length - 1) return { ...r, tx: W.tx, tz: W.tz };
    const p = centre[k - 1]!, n = centre[k + 1]!, length = Math.hypot(n.x - p.x, n.z - p.z);
    return { ...r, tx: (n.x - p.x) / length, tz: (n.z - p.z) / length };
  });

  const point = (a: number, v: number, hx: number, hz: number): OutlinePoint => ({ ...world(a, v), hx, hz });
  const inner: OutlinePoint[] = [{ ...railEnd(E, eSide), hx: -l.x, hz: -l.z }];
  for (let a = RAIL_STEP_M; a < A - END_EPS_M; a += RAIL_STEP_M) inner.push(point(a, E.radius + RAIL_OFFSET, -l.x, -l.z));
  const nose = ringSteps(rho, NOSE_STEP_M);
  for (let k = 0; k <= nose; k++) {
    const sin = Math.sin(Math.PI * k / nose), cos = Math.cos(Math.PI * k / nose);
    inner.push(point(A + rho * sin, lc - rho * cos, sin * f.x - cos * l.x, sin * f.z - cos * l.z));
  }
  for (let a = A - RAIL_STEP_M; a > aW + END_EPS_M; a -= RAIL_STEP_M) inner.push(point(a, d - W.radius - RAIL_OFFSET, l.x, l.z));
  inner.push({ ...railEnd(W, -wSide), hx: l.x, hz: l.z });

  const outer: OutlinePoint[] = [{ ...railEnd(E, -eSide), hx: l.x, hz: l.z }];
  for (let a = RAIL_STEP_M; a < A - END_EPS_M; a += RAIL_STEP_M) outer.push(point(a, -(E.radius + RAIL_OFFSET), l.x, l.z));
  const sweep = ringSteps(Math.max(lc + E.radius, rw + W.radius) + RAIL_OFFSET, STEP_M);
  for (let k = 0; k <= sweep; k++) {
    const t = k / sweep, sin = Math.sin(Math.PI * t), cos = Math.cos(Math.PI * t), r = centreR(t) + half(t) + RAIL_OFFSET;
    outer.push(point(A + r * sin, lc - r * cos, cos * l.x - sin * f.x, cos * l.z - sin * f.z));
  }
  for (let a = A - RAIL_STEP_M; a > aW + END_EPS_M; a -= RAIL_STEP_M) outer.push(point(a, d + W.radius + RAIL_OFFSET, -l.x, -l.z));
  outer.push({ ...railEnd(W, wSide), hx: -l.x, hz: -l.z });

  const lanePath = (from: UTurnEnd, to: UTurnEnd): UTurnPath => {
    const pa = (from.x - E.p.x) * f.x + (from.z - E.p.z) * f.z, pv = (from.x - E.p.x) * l.x + (from.z - E.p.z) * l.z;
    const qa = (to.x - E.p.x) * f.x + (to.z - E.p.z) * f.z, qv = (to.x - E.p.x) * l.x + (to.z - E.p.z) * l.z;
    const r0 = lc - pv, r1 = qv - lc;
    const path: UTurnPath = { xs: [from.x], zs: [from.z], ys: [from.y] };
    const add = (at: { x: number; z: number }, y: number): void => { path.xs.push(at.x); path.zs.push(at.z); path.ys.push(y); };
    for (let a = pa + STEP_M; a < A - STEP_M / 2; a += STEP_M) add(world(a, pv), eY(a));
    const arc = ringSteps(Math.max(r0, r1), STEP_M);
    for (let k = 0; k <= arc; k++) {
      const t = k / arc, r = MathUtils.lerp(r0, r1, t);
      add(world(A + r * Math.sin(Math.PI * t), lc - r * Math.cos(Math.PI * t)), yMid);
    }
    for (let a = A - STEP_M; a > qa + STEP_M / 2; a -= STEP_M) add(world(a, qv), wY(a));
    add(to, to.y);
    return path;
  };

  return {
    d, noseRadius: rho, ramp: s0, length: A, mouthAngle: Math.acos(Math.max(-1, Math.min(1, -(E.tx * W.tx + E.tz * W.tz)))),
    centre: rows, inner, outer: junctionZ === undefined ? outer : [], sample, onBulb, lanePath,
  };
}
