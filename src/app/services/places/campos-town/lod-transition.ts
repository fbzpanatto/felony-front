import type { Plant } from './lod-batch';

interface State {
  level: number;
  from: number;
  step: number;
  desired: number;
}

export function transitionPlanner() {
  let last = new Map<string, State>();
  return (plants: Plant[], costs: number[][], budget: number, moving: boolean, facing: (t: Plant, level: number) => number[], orthographic = false) => {
    const current = new Map<string, State>();
    const transitions: Plant[] = [];
    let immediate = 0, starts = 0, rawChanges = 0, finished = 0;
    // Keep visible crowns at constant detail while the orthographic focus moves.
    if (orthographic) plants.sort((a, b) => Number(last.has(b.key)) - Number(last.has(a.key)));
    const reserve = moving ? Math.min(budget * .18, 5000) : 0;
    for (const t of plants) {
      if (t.level < 0) continue;
      const key = t.key;
      const old = moving ? last.get(key) : undefined;
      const a = Math.max(38, 5 * t.size), b = Math.max(68, 10 * t.size);
      const desired = t.distance < a ? 0 : t.distance < b ? 1 : 2;
      let level = desired;
      if (old) {
        if (desired !== old.desired) rawChanges++;
        const near = a + (old.level === 0 ? 5 : -5);
        const mid = b + (old.level < 2 ? 7 : -7);
        level = t.distance < near ? 0 : t.distance < mid ? 1 : 2;
        if (orthographic || old.step < 4) level = old.level;
      }
      if (t.facing && t.distance < Math.max(105, 15 * t.size)) {
        const first = Math.min(level, old?.level ?? 2, old?.from ?? 2);
        for (let i = first; i < 2; i++) t.facing[i] = facing(t, i);
      }
      const cost = t.facing ? costs[t.model].map((n, i) => t.facing?.[i] ? t.facing[i].length / 3 : n) : costs[t.model];
      const limit = old && level === old.level ? budget : budget - reserve;
      while (level < 2 && cost[level] - cost[2] > limit) level++;
      let step = 4, from = level;
      if (old && (level !== old.level || old.step < 4)) {
        from = old.level === level ? old.from : old.level;
        step = old.level === level ? old.step + 1 : 1;
        if (step < 4 && cost[level] - cost[2] + cost[from] > budget) {
          if (old.step === 4 && cost[old.level] - cost[2] <= budget) level = old.level;
          else immediate++;
          step = 4;
        } else if (step < 4) {
          if (step === 1) starts++;
          t.coverage = step / 4;
          transitions.push({ ...t, level: from, coverage: -t.coverage });
          budget -= cost[from];
        } else finished++;
      }
      t.level = level;
      budget -= cost[level] - cost[2];
      current.set(key, { level, from, step, desired });
    }
    last = current;
    return { transitions, budget, stats: { starts, finished, immediate, rawChanges, blending: transitions.length } };
  };
}
