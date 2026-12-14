import { Vector3 } from 'three';
import { railCellKey } from '../real-road/road-rails';
import { RAIL_OFFSET, type RoadSection } from '../real-road/real-road';
import type { TownPack } from './town-pack';
import type { TownBarriers } from './town-walls';

const JOIN_LIMIT = 3.6;
const TRIMS = [[3.2,3.2], [4.8,4.8], [2,2], [1,1], [6,6], [0,0],
  [2,4.8], [4.8,2], [1,3.2], [3.2,1], [0,1], [1,0], [6,3.2], [3.2,6]] as const;

type Side = -1 | 1;
interface End {
  x: number;
  z: number;
  section: RoadSection;
  key: number;
}

interface Segment {
  start: End;
  end: End;
  side: Side;
  owner: RoadSection;
  local: boolean;
}

function tip(section: RoadSection, side: Side): End {
  const reach = side * (section.radius + RAIL_OFFSET);
  const x = section.p.x + section.tz * reach, z = section.p.z - section.tx * reach;
  return { x, z, section, key: Math.round(x * 1000) * 2 ** 25 + Math.round(z * 1000) };
}

function tangent(end: End, side: Side) {
  return new Vector3(end.section.tx * side, 0, end.section.tz * side);
}

function retreat(first: Segment, chain: Map<number, Segment>, reverse: boolean, distance: number) {
  const trim: Segment[] = [];
  let current: Segment | undefined = first;
  while (current && distance > 0) {
    if (trim.includes(current)) return;
    const { start, end } = current;
    distance -= Math.hypot(start.x - end.x, start.z - end.z);
    trim.push(current);
    current = chain.get(reverse ? start.key : end.key);
  }
  if (!current) return;
  return { trim, point: reverse ? current.end : current.start, side: current.side };
}

function bend(pack: TownPack, a: End, b: End, incoming: Side, outgoing: Side) {
  const u = tangent(a, incoming), v = tangent(b, outgoing);
  const dx = b.x - a.x, dz = b.z - a.z;
  const cross = u.x * v.z - u.z * v.x;
  const length = Math.hypot(dx,dz);
  const straight = u.dot(v) > .94;
  if (straight && Math.min(dx*u.x + dz*u.z, dx*v.x + dz*v.z) < length * .9) return;
  const nose = u.dot(v) < -.96 && cross < 0 && dx * u.z - dz * u.x > .65;
  if (!straight && !nose && cross > -.26) return;
  const cubic = straight || nose;
  const left = nose ? length : straight ? length / 2 : (dx * v.z - dz * v.x) / cross;
  const right = nose ? length : straight ? length / 2 : (u.x * dz - u.z * dx) / cross;
  if (Math.min(left, right) < (straight ? .03 : .65) || Math.max(left, right) > 8) return;
  const rise = b.section.p.y - a.section.p.y;
  if (Math.abs(rise) > (left + right) * .14) return;
  const count = Math.max(straight ? 2 : 5, Math.ceil(length / .72), Math.ceil(u.angleTo(v) / (u.dot(v) < -.72 ? .10 : .18)));
  const arc: RoadSection[] = [];

  let meters = 0, lastX = a.x, lastZ = a.z;
  for (let i = 0; i <= count; i++) {
    const t = i / count, q = 1 - t;
    const along = cubic ? t*t*(3 - 2*t) : t*t;
    const start = 2*q*t * left * (cubic ? q : 1);
    const end = cubic ? 2*q*t*t * right : 0;
    const x = a.x + along*dx + start*u.x - end*v.x;
    const z = a.z + along*dz + start*u.z - end*v.z;
    const clearance = pack.clearance(x,z);
    if (clearance < .049 || clearance > 3.2) return;
    const dir = cubic
      ? new Vector3(dx,0,dz).multiplyScalar(6*q*t).addScaledVector(u,2*left*q*(1-3*t)).addScaledVector(v,2*right*t*(3*t-2)).normalize()
      : u.clone().multiplyScalar(q * left).addScaledVector(v, t * right).normalize();

    // On acute corners the inner edge must reach the approach diagonally.
    let radius = .72;
    while (pack.clearance(x - dir.z * (2 * radius + RAIL_OFFSET), z + dir.x * (2 * radius + RAIL_OFFSET)) > -.32) {
      if (radius >= 2.8) return;
      radius += .2;
    }
    const p = new Vector3(x - dir.z * (radius + RAIL_OFFSET), a.section.p.y, z + dir.x * (radius + RAIL_OFFSET));
    if (i) {
      const prev = arc[i - 1];
      const midX = (x + lastX) / 2;
      const midZ = (z + lastZ) / 2;
      if (pack.clearance(midX,midZ) < .25 || prev.tx * dir.x + prev.tz * dir.z < .9) return;
      meters += Math.hypot(x - lastX, z - lastZ);
      lastX = x;
      lastZ = z;
    }
    arc.push({ ...a.section, p, radius, meters, tx: dir.x, tz: dir.z,
      layout: { ...a.section.layout, lanes: 1, radius } });
  }
  if (!meters || Math.abs(rise) > meters * .14) return;
  for (const s of arc) s.p.y += rise * (s.meters / meters);
  return arc;
}

export class TownCorners {
  private readonly starts = new Map<number, Segment>();
  private readonly ends = new Map<number, Segment>();

  constructor(private readonly pack: TownPack, private readonly blocked: Map<RoadSection, number>) {}

  add(a: RoadSection, b: RoadSection, side: Side, local: boolean, median: boolean) {
    // Orient both edges with the pavement on the same side.
    const start = tip(side === 1 ? a : b, side), end = tip(side === 1 ? b : a, side);
    if (median || (b.p.x - a.p.x) ** 2 + (b.p.z - a.p.z) ** 2 < 1e-12 ||
        ((end.x - start.x) * a.tx + (end.z - start.z) * a.tz) * side <= 0 ||
        this.pack.clearance(start.x,start.z) < .05 || this.pack.clearance(end.x,end.z) < .05 ||
        this.pack.clearance((start.x+end.x)/2,(start.z+end.z)/2) < .25) {
      if (local) this.hide(a,side);
      return;
    }
    const segment = { start, end, owner: a, side, local };
    this.starts.set(start.key, segment);
    this.ends.set(end.key, segment);
  }

  private hide(s: RoadSection, side: Side) {
    this.blocked.set(s, (this.blocked.get(s) ?? 0) | (side < 0 ? 1 : 2));
  }

  *finish(sections: RoadSection[], spans: number[], barriers: TownBarriers) {
    for (const s of this.starts.values()) {
      if (this.ends.has(s.start.key) || this.starts.has(s.end.key)) continue;
      if (Math.hypot(s.start.x-s.end.x, s.start.z-s.end.z) > 1.3) continue;
      if (s.local) this.hide(s.owner, s.side);
      this.starts.delete(s.start.key);
      this.ends.delete(s.end.key);
    }
    const openings = new Map<number, Segment[]>();
    for (const s of this.starts.values()) {
      if (this.ends.has(s.start.key)) continue;
      const id = railCellKey(Math.floor(s.start.x / 4), Math.floor(s.start.z / 4));
      const cell = openings.get(id) ?? [];
      cell.push(s);
      openings.set(id, cell);
    }
    const removed = new Set<Segment>();
    const joined = new Set<Segment>();
    let work = 0;
    // Both tiles must trim the same segments. Only the incoming tile emits the arc.
    const tips = [...this.ends.values()].filter(s => !this.starts.has(s.end.key));
    tips.sort((a,b) => a.end.key - b.end.key);
    for (const incoming of tips) {
      const tip = incoming.end;
      if (removed.has(incoming)) continue;
      if (++work % 32 === 0) yield;
      let nearest = JOIN_LIMIT ** 2, outgoing: Segment | undefined;
      for (let x = Math.floor((tip.x - JOIN_LIMIT) / 4); x <= Math.floor((tip.x + JOIN_LIMIT) / 4); x++) {
        for (let z = Math.floor((tip.z - JOIN_LIMIT) / 4); z <= Math.floor((tip.z + JOIN_LIMIT) / 4); z++) {
          const cell = openings.get(railCellKey(x,z));
          if (!cell) continue;
          for (const candidate of cell) {
            const d = (candidate.start.x - tip.x) ** 2 + (candidate.start.z - tip.z) ** 2;
            if (candidate === incoming || d >= nearest || joined.has(candidate) || removed.has(candidate)) continue;
            nearest = d;
            outgoing = candidate;
          }
        }
      }
      if (!outgoing) continue;
      for (const [before,after] of TRIMS) {
        const a = retreat(incoming, this.ends, true, before);
        const b = retreat(outgoing, this.starts, false, after);
        if (!a || !b) continue;
        const trim = [...a.trim, ...b.trim];
        if (a.trim.some(s => b.trim.includes(s))) continue;
        if (trim.some(s => removed.has(s))) continue;
        const arc = bend(this.pack, a.point, b.point, a.side, b.side);
        if (!arc) continue;
        joined.add(outgoing);
        for (const s of trim) {
          if (s.local) this.hide(s.owner,s.side);
          removed.add(s);
        }
        if (!incoming.local) break;
        for (let i = 0; i < arc.length - 1; i++) {
          this.hide(arc[i], -1);
          spans.push(sections.length + i);
          const u = arc[i], v = arc[i+1], reach = u.radius + RAIL_OFFSET, next = v.radius + RAIL_OFFSET;
          barriers.add(u.p.x + u.tz * reach, u.p.z - u.tx * reach, v.p.x + v.tz * next, v.p.z - v.tx * next);
        }
        sections.push(...arc);
        break;
      }
    }
    for (const s of this.starts.values()) {
      if (s.local && !removed.has(s)) barriers.add(s.start.x,s.start.z,s.end.x,s.end.z);
    }
  }
}
