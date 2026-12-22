import { squareEntrance } from './neighborhood-squares';
import { pacer } from '../../city/street-pacer';
import { capivariGateMargin } from './square-sites';
import { TILE_WIDTH_M as W, TILE_DEPTH_M as D } from '../../../models/world-descriptor';
import { MathUtils, Vector3 } from 'three';
import { railCellKey } from '../real-road/road-rails';
import { RAIL_OFFSET, ROAD_BED_M, type RoadSection } from '../real-road/real-road';
import type { TownEdgePaint } from './town-markings';
import { seamKey, type TownPack } from './town-pack';
import type { TownBarriers } from './town-walls';

const JOIN_LIMIT = 21;
// Between narrow arms the paved lanes meet far beyond the kerb tip; a rounder nose must pave out to them.
const NOSE_REACH = 7;
const NOSE_WIDTH = 2.4;
const NOSE_TRIM = 12;
// A hairpin island tapers for tens of metres; its nose recedes this far and paves out to the far apex.
const HAIRPIN_TRIM = 40;
const HAIRPIN_WIDTH = 6;
const HAIRPIN_REACH = 20;
// Decks further apart in height than this keep their own walls, and a plain wall closes the nose between them.
const DECK_STEP = 1;
const PLAIN_NOSE = 4.5;
const LANE_INSET = .5;
const HEADROOM = 2.6;
const FIT = [0, 0, .82, .48, .3, .18] as const;
const TRIMS = [[6,6], [4.8,4.8], [3.2,3.2], [2,2], [1,1], [7,7], [0,0],
  [2,4.8], [4.8,2], [1,3.2], [3.2,1], [0,1], [1,0], [6,3.2], [3.2,6],
  [8,8], [10,10], [12,12], [9,10], [10,9], [14,14], [16,16], [3,7], [7,3], [4,9], [9,4], [5,12], [12,5],
  [18,18], [20,20], [24,24], [28,28], [18,17], [17,18], [24,23], [23,24],
  [0,9], [9,0], [0,11], [11,0], [1,12], [12,1], [0,13], [13,0], [2,14], [14,2], [27,27], [26,26], [22,22]] as const;

const AVENUE_TRIMS = [[9,9], [8,8], [7,7], [6,6], [3.2,3.2], ...TRIMS] as const;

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
  boulevard: boolean;
}

export function tip(section: RoadSection, side: Side): End {
  const reach = side * (section.radius + RAIL_OFFSET);
  const x = section.p.x + section.tz * reach, z = section.p.z - section.tx * reach;
  return { x, z, section, key: Math.round(x * 1000) * 2 ** 25 + Math.round(z * 1000) };
}

function tangent(end: End, segment: Segment) {
  const { side, start, end: last } = segment;
  if (Math.abs(last.section.radius - start.section.radius) > .001) {
    return new Vector3(last.x-start.x,0,last.z-start.z).normalize();
  }
  return new Vector3(end.section.tx * side, 0, end.section.tz * side);
}

function sharpest(arc: RoadSection[]) {
  let turn = 0;
  for (let i = 1; i < arc.length; i++) {
    const a = arc[i - 1], b = arc[i], run = b.meters - a.meters;
    if (run > 1e-6) turn = Math.max(turn, Math.acos(MathUtils.clamp(a.tx * b.tx + a.tz * b.tz, -1, 1)) / run);
  }
  return turn;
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
  return { trim, point: reverse ? current.end : current.start, segment: current };
}

function bend(pack: TownPack, a: End, b: End, incoming: Segment, outgoing: Segment, fallback: boolean, wrap: number, reach = NOSE_REACH) {
  const u = tangent(a, incoming), v = tangent(b, outgoing);
  const dx = b.x - a.x, dz = b.z - a.z;
  const cross = u.x * v.z - u.z * v.x;
  const length = Math.hypot(dx,dz);
  if (length < 1e-6) return;
  const straight = wrap > 0 || u.dot(v) > (fallback ? -.25 : .94);
  const forward = Math.min(dx*u.x + dz*u.z, dx*v.x + dz*v.z);
  if (straight && !wrap && forward < length * (fallback ? .25 : .8)) return;
  const nose = !wrap && u.dot(v) < (fallback ? -.25 : -.78) && (fallback || cross < .48) && dx * u.z - dz * u.x > (fallback ? .08 : .65);
  if (!straight && !nose && cross > -.26) return;
  const cubic = straight || nose;
  const left = wrap ? length * wrap : nose ? length : straight ? length / 2 : (dx * v.z - dz * v.x) / cross;
  const right = wrap ? length * wrap : nose ? length : straight ? length / 2 : (u.x * dz - u.z * dx) / cross;
  if (Math.min(left, right) < (straight ? .01 : .35) || Math.max(left, right) > (fallback ? 21 : straight ? 14 : 10)) return;
  const grade = fallback ? .27 : .14;
  const rise = b.section.p.y - a.section.p.y;
  if (Math.abs(rise) > (left + right) * grade) return;
  const count = Math.max(straight ? 2 : 5, Math.ceil(length / .62), Math.ceil(u.angleTo(v) / (u.dot(v) < -.72 ? .09 : .14)));
  const arc: RoadSection[] = [];
  const yamaguchi = a.x > 450 && a.x < 490 && a.z > -501 && a.z < -495 && u.x < -.9 && v.x < -.9;
  const crown = straight && wrap !== .82 && length > 3
    ? Math.max(0, (yamaguchi ? .35 : RAIL_OFFSET) - pack.clearance(a.x + dx / 2, a.z + dz / 2)) : 0;
  if (crown > (wrap ? 5 : 3)) return;

  const points: [number, number, Vector3][] = [];
  // Unequal legs squeeze a parabola into a hook at the short end; run straight first and fillet with equal legs.
  const legs = Math.min(left, right);
  const lead = cubic ? 0 : left - legs, tail = cubic ? 0 : right - legs;
  const fromX = a.x + lead * u.x, fromZ = a.z + lead * u.z, toX = b.x - tail * v.x, toZ = b.z - tail * v.z;
  for (let i = 0, n = Math.ceil((lead - 1e-3) / .62); i < n; i++) points.push([a.x + u.x * lead * i / n, a.z + u.z * lead * i / n, u.clone()]);
  for (let i = 0; i <= count; i++) {
    const t = i / count, q = 1 - t;
    if (!cubic) {
      points.push([fromX + t*t*(toX - fromX) + 2*q*t*legs*u.x, fromZ + t*t*(toZ - fromZ) + 2*q*t*legs*u.z,
        u.clone().multiplyScalar(q).addScaledVector(v, t).normalize()]);
      continue;
    }
    const along = t*t*(3 - 2*t);
    const start = 2*q*t * left * q;
    const end = 2*q*t*t * right;
    const lift = 16 * t*t*q*q * crown / length;
    const dir = new Vector3(dx,0,dz).multiplyScalar(6*q*t).addScaledVector(u,2*left*q*(1-3*t)).addScaledVector(v,2*right*t*(3*t-2)).normalize();
    if (crown) {
      const slope = 32 * t*q*(1-2*t) * crown / (length * length);
      dir.set(dir.x + slope*dz, 0, dir.z - slope*dx).normalize();
    }
    points.push([a.x + along*dx + start*u.x - end*v.x + lift*dz, a.z + along*dz + start*u.z - end*v.z - lift*dx, dir]);
  }
  for (let i = 1, n = Math.ceil((tail - 1e-3) / .62); i <= n; i++) points.push([toX + v.x * tail * i / n, toZ + v.z * tail * i / n, v.clone()]);

  let meters = 0, lastX = a.x, lastZ = a.z;
  for (let i = 0; i < points.length; i++) {
    const [x, z, dir] = points[i];
    const clearance = pack.clearance(x,z);
    if (clearance < .049 || clearance > (fallback ? 4.5 : 3.2)) return;

    // On acute corners the inner edge must reach the approach diagonally.
    let radius = .72;
    while (pack.clearance(x - dir.z * (2 * radius + RAIL_OFFSET), z + dir.x * (2 * radius + RAIL_OFFSET)) > -.32) {
      if (radius >= (fallback ? 5 : nose ? reach : 2.8)) return;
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
  if (!meters || Math.abs(rise) > meters * grade) return;
  let crest = 0, raise = 0;
  for (const s of arc) {
    const t = s.meters / meters;
    s.p.y += rise * t;
    if ((meters < 4 && s.radius <= 1.2) || t === 0 || t === 1) continue;
    const { x, z } = s.p;
    const tile = pack.tile(Math.round(x / W), Math.round(z / D));
    if (!tile) continue;
    // The terrain knows nothing of a deck or a tunnel: a kerb there follows its own street.
    const ground = (u: number, v: number) => pack.level ? pack.streetLevel(u,v) : pack.height(tile,u,v);
    const level = ground(x,z);
    if (meters >= 4) s.p.y += (level - s.p.y) * (16*t*t*(1-t)*(1-t));
    if (s.radius <= 1.2) continue;
    const inside = ground(x - s.tz*s.radius,z + s.tx*s.radius);
    const lift = inside - ROAD_BED_M - s.p.y;
    if (lift <= raise) continue;
    crest = s.meters;
    raise = lift;
  }
  // A long diagonal at a splitter can reach the uphill arm before the kerb does.
  if (raise > 0) {
    const reach = Math.min(crest, meters - crest, 6);
    if (raise > reach * .22) return;
    for (const s of arc) {
      s.p.y += raise * (1 - MathUtils.smoothstep(Math.abs(s.meters - crest), 0, reach));
    }
  }
  return arc;
}

function plainWall(a: End, b: End): RoadSection[] {
  const meters = Math.hypot(b.x - a.x, b.z - a.z), tx = (b.x - a.x) / meters, tz = (b.z - a.z) / meters, radius = .1;
  return [a, b].map(({ x, z, section }, i) => ({ ...section, radius, meters: i * meters, tx, tz,
    p: new Vector3(x - tz * (radius + RAIL_OFFSET), section.p.y, z + tx * (radius + RAIL_OFFSET)), layout: { ...section.layout, lanes: 1, radius } }));
}

export class TownCorners {
  private readonly starts = new Map<number, Segment>();
  private readonly ends = new Map<number, Segment>();

  constructor(private readonly pack: TownPack, private readonly blocked: Map<RoadSection, number>,
      private readonly paint: TownEdgePaint) {}

  add(a: RoadSection, b: RoadSection, side: Side, local: boolean, median: boolean, boulevard: boolean) {
    // Orient both edges with the pavement on the same side.
    const start = tip(side === 1 ? a : b, side), end = tip(side === 1 ? b : a, side);
    if (a.layout.structure === 'bridge' && this.shared(start.x + side*a.tz*1.4, start.z - side*a.tx*1.4, a.p.y)) median = true;
    if (median || (b.p.x - a.p.x) ** 2 + (b.p.z - a.p.z) ** 2 < 1e-12 ||
        ((end.x - start.x) * a.tx + (end.z - start.z) * a.tz) * side <= 0 ||
        this.pack.clearance(start.x,start.z) < .05 || this.pack.clearance(end.x,end.z) < .05 ||
        this.pack.clearance((start.x+end.x)/2,(start.z+end.z)/2) < .25 ||
        this.starts.has(start.key) || this.ends.has(end.key)) {
      if (local) this.hide(a,side);
      return;
    }
    const segment = { start, end, owner: a, side, local, boulevard };
    this.starts.set(start.key, segment);
    this.ends.set(end.key, segment);
  }

  /** Another deck runs right beside this one, near its height: a paved median joins them. */
  private shared(x: number, z: number, y: number) {
    return this.pack.clearance(x,z) < .85 && Math.abs(this.pack.lowestStreet(x,z,.85) - y) < DECK_STEP;
  }

  private join(incoming: Segment, outgoing: Segment, arc: RoadSection[], trim: Segment[], joined: Set<Segment>,
      removed: Set<Segment>, sections: RoadSection[], spans: number[], barriers: TownBarriers) {
    joined.add(outgoing);
    joined.add(incoming);
    for (const s of trim) {
      if (s.local) this.hide(s.owner,s.side);
      removed.add(s);
    }
    for (let i = 1; i < arc.length; i++) this.paint.add(tip(arc[i-1], 1), tip(arc[i], 1));
    if (!incoming.local) return;
    for (let i = 0; i < arc.length - 1; i++) {
      this.hide(arc[i], -1);
      spans.push(sections.length + i);
      const u = arc[i], v = arc[i+1], reach = u.radius + RAIL_OFFSET, next = v.radius + RAIL_OFFSET;
      barriers.add(u.p.x + u.tz * reach, u.p.z - u.tx * reach, v.p.x + v.tz * next, v.p.z - v.tx * next,
        true, u.p.y + .16, v.p.y + .16);
    }
    sections.push(...arc);
  }

  private seam({ section: { p } }: End) {
    return this.pack.seams.has(seamKey(p.x, p.z));
  }

  /** A road of another level runs here with no room for a car under this height: a kerb or a strip would close it off. */
  blocks(x: number, y: number, z: number) {
    return this.pack.siblings.some(other => {
      if (other.clearance(x, z, 1, false, 'any') > -LANE_INSET) return false;
      const drop = y - other.drawnLevel(x, z, y);
      return drop > -LANE_INSET && drop < HEADROOM;
    });
  }

  private crosses(arc: RoadSection[]) {
    return arc.some(s => {
      const { x, z } = tip(s, 1);
      return this.blocks(x, s.p.y, z);
    });
  }

  private hide(s: RoadSection, side: Side) {
    this.blocked.set(s, (this.blocked.get(s) ?? 0) | (side < 0 ? 1 : 2));
  }

  *finish(sections: RoadSection[], spans: number[], barriers: TownBarriers) {
    const pause = pacer();
    const fragments: Segment[][] = [];
    for (const s of this.starts.values()) {
      if (pause()) yield;
      if (this.ends.has(s.start.key)) continue;
      const chain: Segment[] = [];
      let length = 0;
      let part: Segment | undefined = s;
      while (part && length < 7) {
        chain.push(part);
        length += Math.hypot(part.start.x - part.end.x, part.start.z - part.end.z);
        part = this.starts.get(part.end.key);
      }
      // Short only because the street runs on in another level: a corner may still need this kerb.
      if (length >= 5 || this.seam(s.start) || this.seam(chain[chain.length - 1].end)) {
        if (!part) fragments.push(chain);
        continue;
      }
      for (const edge of chain) {
        if (edge.local) this.hide(edge.owner, edge.side);
        this.starts.delete(edge.start.key);
        this.ends.delete(edge.end.key);
      }
    }
    const openings = new Map<number, Segment[]>();
    for (const s of this.starts.values()) {
      if (pause()) yield;
      if (this.ends.has(s.start.key)) continue;
      const id = railCellKey(Math.floor(s.start.x / 4), Math.floor(s.start.z / 4));
      const cell = openings.get(id) ?? [];
      cell.push(s);
      openings.set(id, cell);
    }
    const removed = new Set<Segment>();
    const joined = new Set<Segment>();
    // Both tiles must trim the same segments. Only the incoming tile emits the arc.
    const tips = [...this.ends.values()].filter(s => !this.starts.has(s.end.key));
    // A kerb that ends at a seam runs on in another level: it only closes a gap that no other kerb takes.
    const late = new Set([...tips.filter(s => this.seam(s.end)), ...[...openings.values()].flat().filter(s => this.seam(s.start))]);
    tips.sort((a,b) => Number(late.has(a)) - Number(late.has(b)) || a.end.key - b.end.key);
    for (const incoming of tips) {
      const tip = incoming.end;
      if (removed.has(incoming)) continue;
      if (pause()) yield;
      const options: { outgoing: Segment; distance: number }[] = [];
      for (let x = Math.floor((tip.x - JOIN_LIMIT) / 4); x <= Math.floor((tip.x + JOIN_LIMIT) / 4); x++) {
        for (let z = Math.floor((tip.z - JOIN_LIMIT) / 4); z <= Math.floor((tip.z + JOIN_LIMIT) / 4); z++) {
          const cell = openings.get(railCellKey(x,z));
          if (!cell) continue;
          for (const candidate of cell) {
            const d = (candidate.start.x - tip.x) ** 2 + (candidate.start.z - tip.z) ** 2;
            if (candidate === incoming || d >= JOIN_LIMIT ** 2 || joined.has(candidate) || removed.has(candidate)) continue;
            options.push({ outgoing: candidate, distance: d });
          }
        }
      }
      if (tip.section.p.x === 0 && tip.section.p.z === 0) continue;
      options.sort((a,b) => Number(late.has(a.outgoing)) - Number(late.has(b.outgoing)) || a.distance - b.distance);
      candidates: for (const { outgoing } of options) {
        const trims = incoming.boulevard !== outgoing.boulevard ? AVENUE_TRIMS : TRIMS;
        let narrow: { arc: RoadSection[]; trim: Segment[]; turn: number } | undefined;
        const incomingTrims = new Map<number, ReturnType<typeof retreat>>();
        const outgoingTrims = new Map<number, ReturnType<typeof retreat>>();
        for (let attempt = 0; attempt < trims.length * FIT.length; attempt++) {
          if (attempt % 4 === 0 && pause()) yield;
          if (narrow && attempt >= trims.length) break;
          const [before,after] = trims[attempt % trims.length];
          if (!incomingTrims.has(before)) incomingTrims.set(before, retreat(incoming, this.ends, true, before));
          if (!outgoingTrims.has(after)) outgoingTrims.set(after, retreat(outgoing, this.starts, false, after));
          const a = incomingTrims.get(before), b = outgoingTrims.get(after);
          if (!a || !b) continue;
          if (a.trim.some(s => b.trim.includes(s))) continue;
          if (a.trim.some(s => removed.has(s)) || b.trim.some(s => removed.has(s))) continue;
          const pointed = tangent(a.point, a.segment).dot(tangent(b.point, b.segment)) < -.78;
          if (attempt < trims.length && before > 3.2 && !incoming.boulevard && !outgoing.boulevard &&
              (!retreat(incoming, this.ends, true, before * 1.8) || !retreat(outgoing, this.starts, false, after * 1.8))) continue;
          const arc = bend(this.pack, a.point, b.point, a.segment, b.segment, attempt >= trims.length, FIT[Math.floor(attempt / trims.length)]);
          if (!arc || this.crosses(arc)) continue;
          const trim = [...a.trim, ...b.trim];
          // A nose on a narrow fork comes out as a needle; keep looking for a cut where the island is wide enough to round.
          if (pointed && attempt < trims.length) {
            const turn = sharpest(arc);
            if (narrow && (turn >= narrow.turn || Math.max(before, after) > NOSE_TRIM)) continue;
            if (Math.hypot(b.point.x - a.point.x, b.point.z - a.point.z) < NOSE_WIDTH) {
              narrow = { arc, trim, turn };
              continue;
            }
          }
          this.join(incoming, outgoing, arc, trim, joined, removed, sections, spans, barriers);
          narrow = undefined;
          break candidates;
        }
        for (let cut = NOSE_TRIM + 2; narrow && cut <= HAIRPIN_TRIM; cut += 2) {
          const a = retreat(incoming, this.ends, true, cut), b = retreat(outgoing, this.starts, false, cut);
          if (!a || !b || a.trim.some(s => b.trim.includes(s) || removed.has(s)) || b.trim.some(s => removed.has(s))) continue;
          if (tangent(a.point, a.segment).dot(tangent(b.point, b.segment)) >= -.78) continue;
          const arc = bend(this.pack, a.point, b.point, a.segment, b.segment, false, 0, HAIRPIN_REACH);
          const turn = arc ? sharpest(arc) : Infinity;
          if (!arc || turn >= narrow.turn || this.crosses(arc)) continue;
          narrow = { arc, trim: [...a.trim, ...b.trim], turn };
          if (Math.hypot(b.point.x - a.point.x, b.point.z - a.point.z) >= HAIRPIN_WIDTH) break;
        }
        if (narrow) {
          this.join(incoming, outgoing, narrow.arc, narrow.trim, joined, removed, sections, spans, barriers);
          break;
        }
      }
    }
    if (this.pack.level > 0) for (const incoming of tips) {
      if (joined.has(incoming) || removed.has(incoming)) continue;
      const far = (s: Segment) => Math.hypot(s.start.x - incoming.end.x, s.start.z - incoming.end.z);
      const outgoing = [...openings.values()].flat().filter(s => !joined.has(s) && !removed.has(s) && far(s) < PLAIN_NOSE)
        .sort((a,b) => far(a) - far(b)).find(s => !this.crosses(plainWall(incoming.end, s.start)));
      if (outgoing) this.join(incoming, outgoing, plainWall(incoming.end, outgoing.start), [], joined, removed, sections, spans, barriers);
    }
    for (const chain of fragments) {
      if (chain.some(s => joined.has(s) || removed.has(s))) continue;
      for (const s of chain) {
        if (s.local) this.hide(s.owner,s.side);
        removed.add(s);
      }
    }
    for (const s of this.starts.values()) {
      if (pause()) yield;
      if (removed.has(s)) continue;
      this.paint.add(s.start, s.end);
      if (!s.local) continue;
      const x = (s.start.x+s.end.x)/2, z = (s.start.z+s.end.z)/2;
      const crossing = capivariGateMargin(x,z) > 0 || squareEntrance(x,z) > 0;
      barriers.add(s.start.x,s.start.z,s.end.x,s.end.z,
        crossing ? 'crossing' : true, s.start.section.p.y + .16, s.end.section.p.y + .16);
    }
  }
}
