import type { StreetWorld } from '../city/street-world';
import type { StreetPath } from '../traffic/street/lane-graph';
import { Challenge, Course, Point } from './course';

const distance = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const angleError = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
type Pavement = (x: number, z: number) => boolean;

function sampleRoute(def: Challenge, line: Point[], paved: Pavement): Course | null {
  const gates: Point[] = [], cones = new Map<number, Point>();
  const bends: Point[] = [];
  function followBends(a: Point, b: Point, first: number, last: number): void {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    let far = -1, deviation = 0.7;
    for (let i = first; i < last; i++) {
      const p = bends[i];
      const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (len * len))) : 0;
      const gap = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
      if (gap > deviation) { far = i; deviation = gap; }
    }
    if (far < 0) return;
    followBends(a, bends[far], first, far);
    gates.push(bends[far]);
    followBends(bends[far], b, far + 1, last);
  }
  let walked = 0, next = 16;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], len = distance(a, b);
    if (len < 0.001) continue;
    bends.push(a);
    const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
    while (walked + len >= next - 0.00001) {
      const x = a[0] + dx * (next - walked), z = a[1] + dz * (next - walked);
      let point: Point = [x, z];
      if (def.slalom && next >= 32 && next <= 80) {
        const side = cones.size % 2 ? 1 : -1;
        let left = 0, right = 0;
        while (left < 6 && paved(x - (left + 0.5) * dz, z + (left + 0.5) * dx)) left += 0.5;
        while (right < 6 && paved(x + (right + 0.5) * dz, z - (right + 0.5) * dx)) right += 0.5;
        const center = (right - left) / 2;
        const clearance = Math.min(2.8, (right + left) / 2 - 1.1);
        if (clearance < 1.65) return null;
        const offset = center + side * clearance;
        point = [x + offset * dz, z - offset * dx];
        cones.set(gates.length, [x + center * dz, z - center * dx]);
      }
      const prev = gates[gates.length - 1] ?? line[0];
      if (!def.slalom || next > 96) followBends(prev, point, 0, bends.length);
      bends.length = 0;
      if (!paved(...point)) return null;
      gates.push(point);
      if (next === def.length) {
        let from = line[0];
        for (const to of gates) {
          const span = distance(from, to);
          if (span < 0.001) return null;
          for (let m = 0; m < span; m += 1) {
            if (!paved(from[0] + (to[0] - from[0]) * m / span, from[1] + (to[1] - from[1]) * m / span)) return null;
          }
          from = to;
        }
        return { ...def, start: line[0], gates, cones };
      }
      next = Math.min(next + 16, def.length);
      if (def.length - next < 8) next = def.length;
    }
    walked += len;
  }
  return null;
}

function organicRoute(def: Challenge, street: StreetWorld, paved: Pavement): Course | null {
  const paths = street.lanes.paths;
  const approach = def.slalom ? 95 : def.drift ? 85 : 45;
  const lanes = paths.filter(p => p.kind === 'lane' && p.length >= approach);
  const proximity = (p: StreetPath) => Math.hypot(p.xs[0] - street.spawn.x, p.zs[0] - street.spawn.z);
  lanes.sort((a, b) => proximity(a) - proximity(b));
  let best: Course | null = null, bestCost = Infinity;
  for (const lane of lanes) {
    let path = lane, length = 0, cost = 0, turn = 0;
    const line: Point[] = [];
    let skip = def.turns.length ? lane.length - approach : 0;
    for (let steps = 0; steps < 80; steps++) {
      for (let k = 1; k < path.cum.length; k++) {
        if (path.cum[k] <= skip) continue;
        if (!line.length) {
          const t = Math.max(0, (skip - path.cum[k - 1]) / (path.cum[k] - path.cum[k - 1]));
          line.push([path.xs[k - 1] + t * (path.xs[k] - path.xs[k - 1]), path.zs[k - 1] + t * (path.zs[k] - path.zs[k - 1])]);
        }
        const p: Point = [path.xs[k], path.zs[k]];
        length += distance(line[line.length - 1], p);
        line.push(p);
        if (length >= def.length) break;
      }
      if (length >= def.length) break;
      skip = 0;
      const desired = (def.turns[turn] ?? 0) * Math.PI / 180;
      let choice: StreetPath | undefined, error = Infinity;
      for (const id of path.succ) {
        const candidate = paths[id];
        const delta = candidate.angle[candidate.angle.length - 1] - path.angle[path.angle.length - 1];
        const diff = angleError(delta, desired);
        if (diff < error) { error = diff; choice = candidate; }
      }
      if (!choice) break;
      if (path.kind === 'lane') { turn++; cost += error; }
      path = choice;
    }
    cost += Math.max(0, def.turns.length - turn) * Math.PI;
    if (length < def.length || cost >= bestCost) continue;
    const course = sampleRoute(def, line, paved);
    if (course) { best = course; bestCost = cost; }
    if (bestCost < 0.05) break;
  }
  return best;
}

export function cityCourse(def: Challenge, street: StreetWorld | null, paved: Pavement): Course | null {
  return street ? organicRoute(def, street, paved) : null;
}
