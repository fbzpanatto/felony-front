import { Group } from 'three';
import { frontages } from './town-frontages';
import type { Lot } from './town-lots';
import { TownBarriers } from './town-walls';

describe('Campos gardens', () => {
  const lots: Lot[] = [0,24,48].map(x => ({
    x, z: 0, fx: 0, fz: 1, yaw: 0, size: 11, base: 0, corners: [], type: 'casa-serrana'
  }));

  function garden(clearance: number) {
    const group = new Group();
    const cover = frontages(group,lots,() => 0,new TownBarriers(),{clearance: () => clearance});
    expect(group.children.length).toBe(1);
    return [...cover!.patches.values()].flatMap(patch => patch.plants);
  }

  it('keeps ferns behind fences and away from the gate and garage', () => {
    const plants = garden(3);
    expect(plants.length).toBeGreaterThan(0);
    for (const { base, height, model } of plants) {
      const u = base.x - 24*Math.round(base.x/24);
      expect(model).toBe(4);
      expect(base.z + height/2).toBeLessThan(10);
      expect(u < -6 || u > 3).toBeTrue();
    }
  });

  it('omits planting when pavement is too close without removing fences', () => {
    expect(garden(2)).toEqual([]);
  });
});
