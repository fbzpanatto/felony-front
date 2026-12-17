import { CONFIG } from '../../models/constants';
import { supportHeight } from './person-ground';

describe('character ground height', () => {
  it('transitions between the road and sidewalk at the curb', () => {
    const world = { isOnRoad: (x: number, _z: number, margin = 0) => x + margin < 0 };
    expect(supportHeight(world, -1, 0)).toBe(0);
    expect(supportHeight(world, -0.5, 0)).toBeGreaterThan(0);
    expect(supportHeight(world, 1, 0)).toBe(CONFIG.SIDEWALK_H);
  });
});
