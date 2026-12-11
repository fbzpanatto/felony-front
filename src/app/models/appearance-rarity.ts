type AppearancePools = readonly [
  common: readonly number[],
  uncommon: readonly number[],
  rare: readonly number[],
  legendary: readonly number[],
];

export function appearancePools(count: number, catalogKey: (id: number) => number = id => id): AppearancePools {
  const pools: [number[], number[], number[], number[]] = [[], [], [], []];
  for (let id = 0; id < count; id++) pools[catalogKey(id) % pools.length].push(id);
  return pools;
}

export function pickAppearance(pools: AppearancePools, roll: number): number {
  const percent = roll * 100;
  if (percent < 50) return pick(pools[0], percent / 50);
  if (percent < 75) return pick(pools[1], (percent - 50) / 25);
  if (percent < 90) return pick(pools[2], (percent - 75) / 15);
  return pick(pools[3], (percent - 90) / 10);
}

function pick(pool: readonly number[], fraction: number): number {
  return pool[Math.floor(fraction * pool.length)];
}
