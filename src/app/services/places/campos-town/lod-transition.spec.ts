import { keepsVisibleDetail, MountainCamera } from '../../graphics/mountain-camera';
import { Color, PerspectiveCamera, Vector3 } from 'three';
import type { Plant } from './lod-batch';
import { transitionPlanner } from './lod-transition';

describe('Campos tree detail', () => {
  function tree(key: string, distance: number): Plant {
    return { key, distance, level: 2, size: 6, yaw: 0, model: 0, origin: new Vector3(), tone: new Color() };
  }

  it('keeps the Y camera stable across repeated distance changes without locking third person', () => {
    const camera = new MountainCamera();
    const plan = transitionPlanner();
    const frame = (distance: number, view: PerspectiveCamera) => {
      const crown = tree('a', distance);
      const result = plan([crown], [[100, 50, 10]], 200, true, () => [], keepsVisibleDetail(view));
      return { level: crown.level, changes: result.transitions.length };
    };
    for (const distance of [10, 48, 86, 52, 12, 84]) {
      expect(frame(distance, camera)).toEqual({ level: 0, changes: 0 });
    }
    expect(frame(84, new PerspectiveCamera())).toEqual({ level: 2, changes: 1 });
  });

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

  it('restores a 3D crown as a distant tree approaches the Y camera', () => {
    const plan = transitionPlanner();
    const frame = (distance: number) => {
      const plant = tree('pine', distance);
      const result = plan([plant], [[100, 50, 2]], 250, true, () => [], true, true);
      return [plant.level, ...result.transitions.map(t => t.level)];
    };
    expect(frame(150)).toEqual([2]);
    expect(frame(55)).toEqual([1, 2]);
    for (let i = 0; i < 3; i++) frame(45);
    expect(frame(15)).toEqual([0, 1]);
  });
});
