import type { RealRoad, RoadSection, roadChunks } from './real-road';

type Chunks = ReturnType<typeof roadChunks>;
type Signs = Map<string, { section: RoadSection; km: number }[]>;
const cache = new WeakMap<Chunks, Signs>();

export function kilometerSigns(chunks: Chunks): ReadonlyMap<string, readonly { section: RoadSection; km: number }[]> {
  const cached = cache.get(chunks);
  if (cached) return cached;
  const signs: Signs = new Map();
  for (const road of chunks.roads) indexSigns(road, chunks.keyOf, signs);
  cache.set(chunks, signs);
  return signs;
}

function indexSigns(road: RealRoad, keyOf: Chunks['keyOf'], signs: Signs): void {
  const marks = road.kilometerMarks;
  let sectionIndex = 0;
  for (let i = 1; i < marks.length; i++) {
    const [start, a] = marks[i - 1], [end, b] = marks[i], sign = Math.sign(b - a);
    if (!sign || Math.abs(b - a) > 100 && end - start < 20) continue;
    for (let km = sign > 0 ? Math.floor(a) + 1 : Math.ceil(a) - 1; (b - km) * sign >= 0; km += sign) {
      const meters = start + (end - start) * (km - a) / (b - a);
      while (sectionIndex + 1 < road.sections.length && road.sections[sectionIndex].meters < meters) sectionIndex++;
      const section = road.sections[sectionIndex];
      if (section.layout.structure !== 'road') continue;
      const key = keyOf(section.p.x, section.p.z);
      const list = signs.get(key) ?? [];
      list.push({ section, km });
      signs.set(key, list);
    }
  }
}
