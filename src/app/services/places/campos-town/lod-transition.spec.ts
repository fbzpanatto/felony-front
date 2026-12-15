import { Color, Vector3 } from 'three';
import type { Plant } from './lod-batch';
import { transitionPlanner } from './lod-transition';

describe('Campos tree detail', () => {
  function tree(key: string, distance: number): Plant {
    return { key, distance, level: 2, size: 6, yaw: 0, model: 0, origin: new Vector3(), tone: new Color() };
  }

  it('keeps visible crowns stable as the orthographic focus crosses distance bands', () => {
    const plan = transitionPlanner();
    const frame = (plants: Plant[]) => plan(plants, [[100, 50, 10]], 120, true, () => [], true);
    const first = tree('a', 12);
    frame([first]);
    expect(first.level).toBe(0);
    for (const distance of [50, 90, 20, 85]) {
      const crown = tree('a', distance);
      const result = frame([tree('b', 5), crown]);
      expect(crown.level).toBe(first.level);
      expect(result.transitions.length).toBe(0);
      expect(result.budget).toBeGreaterThanOrEqual(0);
    }
  });
});
