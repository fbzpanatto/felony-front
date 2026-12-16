import { ForestPlanting } from './forest-planting';
import { highwayTrees } from './mountain-forest';

describe('SP-070 roadside trees', () => {
  it('keeps one tree and one contact per position, including the pine threshold', () => {
    const planting = new ForestPlanting();
    const place = highwayTrees(planting);
    const flora = { geo: jasmine.createSpy(), quad: jasmine.createSpy(), in: jasmine.createSpy() };
    place(flora, 10, -3, -4000, 1, 7, 6, .7, .199);
    place(flora, 12, -2, -4020, 1, 7, 6, 1.2, .2);
    expect(planting.trees.map(t => [t.species, ...t.base.toArray(), t.yaw])).toEqual([
      [1, 10, -3, -4000, .7], [2, 12, -2, -4020, 1.2],
    ]);
    expect(flora.quad).toHaveBeenCalledTimes(2);
    expect(flora.geo).not.toHaveBeenCalled();
  });
});
