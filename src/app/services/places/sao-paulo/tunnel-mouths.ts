import type { TownSpan } from '../campos-town/town-pack';
import { MOUTH, reach, SLAB, STOREY, WALL_PAD } from './tunnel-cuttings';
import type { TunnelSite } from './tunnel-edges';

// A mouth this low still takes a car, and without its wall the hillside would run down onto the road.
export const HEADROOM = 1.5;
// Bores side by side can open at different points. A wall joins their mouths up to this far apart.
const STAGGER = 24;
// Where two of them cross, a wall reaching this little past the other ends at the corner.
const STUB = 4, MEET = .5;

/** The line across the road where an open cutting becomes a roofed tunnel. */
export interface Mouth {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Direction into the tunnel. */
  readonly tx: number;
  readonly tz: number;
  readonly front: readonly TownSpan[];
  readonly behind: readonly TownSpan[];
  readonly half: number;
  /** Where kerbs cross the line, and on which side of each the land is. */
  readonly kerbs: { at: number; land: number }[];
}

export function findMouths({ layers, open }: TunnelSite): Map<number, Mouth> {
  const mouths = new Map<number, Mouth>();
  for (const s of open) for (const node of [s.a, s.b]) {
    if (mouths.has(node)) continue;
    const meeting = layers.flatMap(layer => layer.connections.get(node) ?? []);
    const front = meeting.filter(o => open.has(o)), behind = meeting.filter(o => !open.has(o) && (o.road.level ?? 0) < 0);
    if (!behind.length) continue;
    // One tunnel behind several cuttings gives the line its direction. Otherwise the cutting does.
    const lead = behind.length === 1 ? behind[0] : s, end = lead.a === node ? 0 : 1, length = Math.hypot(lead.dx, lead.dz);
    const into = (end === 0) === (lead === behind[0]) ? 1 : -1;
    mouths.set(node, {
      x: lead.x + end * lead.dx, y: lead.y + end * lead.dy, z: lead.z + end * lead.dz, tx: into * lead.dx / length, tz: into * lead.dz / length,
      front, behind, half: Math.max(...meeting.map(o => reach(o, o.a === node ? 0 : 1))) - WALL_PAD, kerbs: [],
    });
  }
  return mouths;
}

/** Distance of a point past the line of a mouth. */
export const past = (m: Mouth, x: number, z: number) => (x - m.x) * m.tx + (z - m.z) * m.tz;

/** Where the wall over a mouth starts and ends, and at which ends it meets another wall. */
export function reachOf(m: Mouth, mouths: ReadonlyMap<number, Mouth>) {
  const kerbs = [...m.kerbs].sort((a, b) => a.at - b.at), last = kerbs[kerbs.length - 1];
  const closed = [kerbs.length > 0 && kerbs[0].land < 0, last?.land > 0];
  // Where the asphalt runs on into the next bore the wall ends at the edge of this one.
  const ends = [closed[0] ? kerbs[0].at : -m.half, closed[1] ? last.at : m.half];
  for (const side of [0, 1]) {
    if (closed[side]) continue;
    const corner = crossing(m, ends[side], mouths.values());
    if (corner === undefined) continue;
    ends[side] = corner;
    closed[side] = true;
  }
  return { kerbs, closed, from: ends[0], to: ends[1] };
}

/** Where the wall of another mouth crosses the open end of this one. */
function crossing(m: Mouth, end: number, mouths: Iterable<Mouth>): number | undefined {
  for (const n of mouths) {
    const turn = m.tz * n.tx - m.tx * n.tz;
    if (n === m || Math.abs(n.y - m.y) > STOREY || Math.abs(turn) < .05) continue;
    const r = -past(n, m.x, m.z) / turn, x = m.x + m.tz * r, z = m.z - m.tx * r;
    if (Math.abs(r - end) < STUB && r * end > 0 && Math.abs(r) < Math.abs(end) && Math.abs((x - n.x) * n.tz - (z - n.z) * n.tx) < n.half + MEET) return r;
  }
  return undefined;
}

export const headroom = (m: Mouth, { floor, ceiling }: TunnelSite) => Math.min(MOUTH, Math.min(floor(m.x, m.z), ceiling(m.x, m.z)) - m.y - SLAB);

/** A wall from the end of a mouth to the nearest mouth beside it. */
export interface Link { x: number; z: number; ux: number; uz: number; length: number; turn: number }

export function* links(m: Mouth, mouths: ReadonlyMap<number, Mouth>): Generator<Link> {
  const { closed, from, to } = reachOf(m, mouths);
  for (const [side, r] of [from, to].entries()) {
    if (closed[side]) continue;
    const x = m.x + m.tz * r, z = m.z - m.tx * r;
    let length = STAGGER, u = NaN, v = NaN;
    for (const n of mouths.values()) {
      if (n === m || Math.abs(n.y - m.y) > STOREY || n.tx * m.tx + n.tz * m.tz < .5) continue;
      for (const h of [-n.half, n.half]) {
        const dx = n.x + n.tz * h - x, dz = n.z - n.tx * h - z, away = Math.hypot(dx, dz);
        if (away < length) [length, u, v] = [away, dx, dz];
      }
    }
    if (Number.isNaN(u) || length < .05) continue;
    const ux = u / length, uz = v / length;
    yield { x, z, ux, uz, length, turn: Math.sign(uz * m.tx - ux * m.tz) || 1 };
  }
}
