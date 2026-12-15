import type { Tree } from './forest-planting';

export function selectForestSlot(
  trees: Tree[],
  count: number,
  triangles: number,
  costs: number[],
  near: number,
  low: number,
  stableView: boolean,
  frame: number
) {
  const previous = frame - 1;
  let shared = -1;
  let mixed = false;
  let hasPrints = false;
  let locked = -1;

  // Preserve visible foliage before allocating detail to newly visible plants.
  if (stableView) {
    for (let i = 0; i < count; i++) {
      const t = trees[i];
      if (t.lastView !== previous) continue;
      if (!t.close) {
        hasPrints = true;
        continue;
      }
      triangles -= costs[t.model] - 2;
      if (t.species === 2) locked = t.model;
    }
  }

  for (let i = 0; i < count; i++) {
    const t = trees[i];
    if (stableView && t.lastView === previous) continue;
    const extra = costs[t.species] - 2;
    const threshold = t.low ? low : near;
    t.close = t.distance < threshold + (!stableView && t.close ? 3 : -2) && triangles >= extra;
    if (!t.close) {
      hasPrints = true;
      continue;
    }
    triangles -= extra;
    if (t.species !== 2) continue;
    if (shared !== -1 && shared !== t.model) mixed = true;
    if (shared === -1 || t.model === 2 || (shared !== 2 && t.model === 4)) shared = t.model;
  }

  // Ground cover and broadleaf trees share one near draw call.
  if (locked !== -1) return locked;
  return mixed && !hasPrints ? -1 : shared;
}
