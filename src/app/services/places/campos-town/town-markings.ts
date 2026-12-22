import { drain, pacer } from '../../city/street-pacer';
import { MathUtils } from 'three';
import type { EdgePaint } from '../real-road/road-border';
import { railCellKey } from '../real-road/road-rails';
import { EDGE_INSET, RAIL_OFFSET, type RoadSection } from '../real-road/real-road';
import { ENTRANCE_SPLIT, type TownPack, type TownSpan } from './town-pack';

const SETBACK = RAIL_OFFSET + EDGE_INSET - .13;
const TANGENT_REACH = 1.25;

interface KerbPoint {
  key: number;
  x: number;
  z: number;
  section: RoadSection;
}

interface PaintJoint extends KerbPoint {
  previous?: PaintJoint;
  next?: PaintJoint;
  shift: number;
  nx: number;
  nz: number;
}

export class TownEdgePaint {
  private readonly joints = new Map<number, PaintJoint>();
  private readonly cells = new Map<number, PaintJoint[]>();

  private joint(tip: KerbPoint): PaintJoint {
    const known = this.joints.get(tip.key);
    if (known) return known;
    const joint = { ...tip, shift: 0, nx: 0, nz: 0 };
    this.joints.set(tip.key, joint);
    return joint;
  }

  add(start: KerbPoint, end: KerbPoint) {
    const a = this.joint(start), b = this.joint(end);
    if (a === b) return;
    a.next = b;
    b.previous = a;
  }

  *finish(pack: TownPack, rings: ReadonlySet<RoadSection>) {
    const pause = pacer();
    // Spread lane clearance along the same kerb, including returns owned by adjacent tiles.
    for (const joint of this.joints.values()) {
      if (pause()) yield;
      const room = pack.clearance(joint.x, joint.z, RAIL_OFFSET, !rings.has(joint.section));
      const bend = this.normal(joint);
      const shift = Math.max(bend, Math.min(.68, RAIL_OFFSET - room - .02));
      if (shift <= 0) continue;
      joint.shift = Math.max(joint.shift, shift);
      const reach = Math.max(5, 20 * shift);
      for (const dir of ['previous', 'next'] as const) {
        let distance = 0, last = joint;
        for (let p = joint[dir]; p && p !== joint; p = p[dir]) {
          distance += Math.hypot(p.x - last.x, p.z - last.z);
          if (distance >= reach) break;
          p.shift = Math.max(p.shift, shift * (1 - MathUtils.smoothstep(distance, 0, reach)));
          last = p;
        }
      }
    }
  }

  /** How far a walk can reach from the kerb before it is nearer to another kerb, up to `limit`. */
  room(x: number, z: number, nx: number, nz: number, limit: number): number {
    if (!this.cells.size) for (const joint of this.joints.values()) {
      const id = railCellKey(Math.floor(joint.x / 3), Math.floor(joint.z / 3)), cell = this.cells.get(id);
      if (cell) cell.push(joint); else this.cells.set(id, [joint]);
    }
    let free = limit;
    for (let i = Math.floor((x - 2*limit) / 3); i <= (x + 2*limit) / 3; i++) for (let j = Math.floor((z - 2*limit) / 3); j <= (z + 2*limit) / 3; j++) {
      for (const p of this.cells.get(railCellKey(i, j)) ?? []) {
        const dx = p.x - x, dz = p.z - z, apart = dx*dx + dz*dz, ahead = dx*nx + dz*nz;
        // The next samples of this kerb say more about the noise in its normal than about its shape.
        if (ahead > .01 && apart > .25) free = Math.min(free, apart / (2*ahead));
      }
    }
    return free;
  }

  private along(start: PaintJoint, dir: 'previous' | 'next') {
    let a = start, left = TANGENT_REACH;
    for (let b = a[dir]; b && b !== start; b = b[dir]) {
      const distance = Math.hypot(b.x - a.x, b.z - a.z);
      if (distance >= left) {
        const t = left / distance;
        return { x: MathUtils.lerp(a.x, b.x, t), z: MathUtils.lerp(a.z, b.z, t) };
      }
      left -= distance;
      a = b;
    }
    return a;
  }

  private normal(p: PaintJoint) {
    // Sample by distance because the nose of an island can have millimetre segments.
    const a = this.along(p, 'previous'), b = this.along(p, 'next');
    const inner = (p.x - a.x) * (b.z - p.z) > (p.z - a.z) * (b.x - p.x);
    const length = Math.hypot(b.z - a.z, a.x - b.x) || 1;
    p.nx = (b.z - a.z) / length;
    p.nz = (a.x - b.x) / length;
    // On the inside, shorten the offset before the normals intersect.
    return inner && a !== p && b !== p ? SETBACK - .43 * length : 0;
  }

  at(key: number): EdgePaint {
    const { x, z, nx, nz, shift } = this.joints.get(key)!;
    const gap = SETBACK - shift;
    return { x: x - nx * gap, z: z - nz * gap, nx, nz };
  }
}

function alignment(a: TownSpan, b: TownSpan, node: number): number {
  const sign = (a.a === node) === (b.a === node) ? 1 : -1;
  return sign*(a.dx*b.dx + a.dz*b.dz)*Math.sqrt(a.invLengthSq*b.invLengthSq);
}

const cache = new WeakMap<TownPack, ReadonlyMap<number, number>>();

export function markingGaps(pack: TownPack): ReadonlyMap<number, number> {
  const previous = cache.get(pack);
  if (previous) return previous;
  return drain(markingGapSteps(pack));
}

export function* markingGapSteps(pack: TownPack) {
  const previous = cache.get(pack);
  if (previous) return previous;
  const gaps = yield* computeGaps(pack.connections, ENTRANCE_SPLIT);
  cache.set(pack, gaps);
  return gaps;
}

function* computeGaps(connections: ReadonlyMap<number, TownSpan[]>, split: number) {
  const pause = pacer();
  const gaps = new Map<number, number>();
  for (const [node, links] of connections) {
    if (links.length < 3 || node === split) continue;
    if (pause()) yield;
    const radius = Math.max(...links.map(s => s.a === node ? s.radius : s.endRadius));
    const setback = radius + Math.min(4, radius*.36);
    gaps.set(node, setback);
    for (const leg of links) {
      const angles = links.filter(s => s !== leg).map(s => alignment(leg,s,node));
      const skew = Math.min(...angles) < -.94 ? 0 : Math.max(0, Math.max(...angles)-.1);
      const limit = setback + Math.min(6, radius*.6);
      let current = leg, from = node, distance = 0;
      let stop = Math.min(limit, setback + skew*radius);
      while (distance < stop) {
        distance += 1 / Math.sqrt(current.invLengthSq);
        const next = current.a === from ? current.b : current.a;
        const adjacent = connections.get(next);
        if (adjacent?.length !== 2 || next === split) break;
        const following = adjacent[0] === current ? adjacent[1] : adjacent[0];
        // Keep the double line out of a curved mouth, even across survey and tile seams.
        if (distance < stop && alignment(current,following,next) > -.995) {
          stop = Math.min(limit, Math.max(stop, distance + 4));
        }
        if (distance >= stop) break;
        gaps.set(next, Math.max(gaps.get(next) ?? 0, stop-distance));
        current = following;
        from = next;
      }
    }
  }
  return gaps;
}
