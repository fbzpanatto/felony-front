import type { StreetLaneGraph, StreetPath } from '../../src/app/services/traffic/street/lane-graph';

export function reachableTownLane(graph: StreetLaneGraph, start: StreetPath, station: number,
  target: StreetPath, offset: number, budget: number, radius: number): boolean {
  if (start.id === target.id) return true;

  // A car can cross several junctions before entering the player's observation range.
  const remaining = new Map<number, number>([[start.id, budget - (start.length - station)]]);
  const queue = [start];
  for (const path of queue) {
    const left = remaining.get(path.id)!;
    if (left < 0) continue;
    for (const id of path.succ) {
      const next = graph.paths[id]!;
      if ((next.turnRadius ?? Infinity) < radius) continue;
      if (id === target.id && offset <= left) return true;
      const after = left - next.length;
      if (after < 0 || after <= (remaining.get(id) ?? -1)) continue;
      remaining.set(id, after);
      queue.push(next);
    }
  }
  return false;
}
