import { ROAD_BED_M, type RealRoad } from '../../places/real-road/real-road';
import { TERRAIN_STEP as STEP } from '../../places/real-road/road-mesh';
import { railCellKey } from '../../places/real-road/road-rails';

export function switchbackTerrain(road: RealRoad): RealRoad {
  const { sections, vergeWidth } = road;
  const ceiling = new Map<number, number>();
  // A terrain triangle can touch both legs of a hairpin. The lower road must clear it.
  for (let k = 1; k < sections.length - 1; k++) {
    const { p, tx, tz, radius } = sections[k];
    const a = sections[k - 1].p, b = sections[k + 1].p;
    const grade = (b.y - a.y) / Math.hypot(b.x - a.x, b.z - a.z);
    const edge = radius + vergeWidth;
    for (const d of [-edge, edge]) {
      const i = Math.floor((p.x + tz*d) / STEP), j = Math.floor((p.z - tx*d) / STEP);
      for (let x = i; x <= i+1; x++) for (let z = j; z <= j+1; z++) {
        const height = p.y + grade * ((x*STEP - p.x)*tx + (z*STEP - p.z)*tz);
        const key = railCellKey(x,z);
        if (height < (ceiling.get(key) ?? Infinity)) ceiling.set(key, height);
      }
    }
  }
  return { ...road, terrainHeight(x, z, near) {
    const y = road.terrainHeight(x, z, near);
    if (x % STEP || z % STEP) return y;
    const limit = ceiling.get(railCellKey(x/STEP, z/STEP));
    return limit !== undefined && y > limit ? limit - ROAD_BED_M : y;
  } };
}
