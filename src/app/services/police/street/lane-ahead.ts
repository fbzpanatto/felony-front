import type { StreetPath } from '../../traffic/street/lane-graph';

const joined = new WeakMap<StreetPath, { next: StreetPath; lane: StreetPath }>();

function join(a: Float64Array, b: Float64Array, skip: number, shift = 0): Float64Array {
  const out = new Float64Array(a.length + b.length - skip);
  out.set(a);
  for (let i = skip; i < b.length; i++) out[a.length + i - skip] = b[i]! + shift;
  return out;
}

/** The lane with the next one attached where the road simply goes on: the map cuts a road in pieces, and a pass must not stop at each cut. */
export function laneAhead(path: StreetPath, next?: StreetPath): StreetPath {
  if (!next || next.ring || next.kind === 'uturn') return path;
  const known = joined.get(path);
  if (known?.next === next) return known.lane;
  const last = path.xs.length - 1, turn = path.angle[last]! - next.angle[0]!;
  const goesOn = Math.cos(turn) > 0.98 && Math.hypot(next.xs[0]! - path.xs[last]!, next.zs[0]! - path.zs[last]!) < 0.5 &&
    (next.kind === 'lane' || Math.abs(next.angle.at(-1)! - next.angle[0]!) < 0.2);
  const lane = !goesOn ? path : {
    ...path, length: path.length + next.length,
    xs: join(path.xs, next.xs, 1), zs: join(path.zs, next.zs, 1), ys: join(path.ys, next.ys, 1),
    fx: join(path.fx, next.fx, 0), fz: join(path.fz, next.fz, 0),
    cum: join(path.cum, next.cum, 1, path.length),
    angle: join(path.angle, next.angle, 1, Math.round(turn / (2 * Math.PI)) * 2 * Math.PI),
  };
  joined.set(path, { next, lane });
  return lane;
}

export function sameRoad(from: StreetPath | undefined, to: StreetPath): boolean {
  return !!from && (from.id === to.id || from.succ.includes(to.id));
}
