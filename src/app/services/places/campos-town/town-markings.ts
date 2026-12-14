import type { TownSpan } from './town-pack';

// A junction can span several short survey segments or a tile boundary.
export function markingGaps(connections: ReadonlyMap<number, TownSpan[]>, split: number) {
  const gaps = new Map<number, number>();
  for (const [node, links] of connections) {
    if (links.length < 3 || node === split) continue;
    const radius = Math.max(...links.map(s => s.a === node ? s.radius : s.endRadius));
    gaps.set(node, radius);
    for (const leg of links) {
      let current = leg, from = node, remaining = radius;
      while (remaining > 0) {
        remaining -= 1 / Math.sqrt(current.invLengthSq);
        if (remaining <= 0) break;
        const next = current.a === from ? current.b : current.a;
        const adjacent = connections.get(next);
        if (adjacent?.length !== 2 || next === split) break;
        gaps.set(next, Math.max(gaps.get(next) ?? 0, remaining));
        current = adjacent[0] === current ? adjacent[1] : adjacent[0];
        from = next;
      }
    }
  }
  return gaps;
}
