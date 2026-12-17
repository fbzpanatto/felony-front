import { ENTRANCE_SPLIT, type TownPack, type TownSpan } from './town-pack';

function alignment(a: TownSpan, b: TownSpan, node: number): number {
  const sign = (a.a === node) === (b.a === node) ? 1 : -1;
  return sign*(a.dx*b.dx + a.dz*b.dz)*Math.sqrt(a.invLengthSq*b.invLengthSq);
}

const cache = new WeakMap<TownPack, ReadonlyMap<number, number>>();

export function markingGaps(pack: TownPack): ReadonlyMap<number, number> {
  const previous = cache.get(pack);
  if (previous) return previous;
  const gaps = computeGaps(pack.connections, ENTRANCE_SPLIT);
  cache.set(pack, gaps);
  return gaps;
}

function computeGaps(connections: ReadonlyMap<number, TownSpan[]>, split: number) {
  const gaps = new Map<number, number>();
  for (const [node, links] of connections) {
    if (links.length < 3 || node === split) continue;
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
