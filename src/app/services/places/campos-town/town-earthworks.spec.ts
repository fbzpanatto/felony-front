import { terraceHeight, type Terrace } from './town-earthworks';

describe('Campos infill', () => {
  it('keeps each foundation level where neighboring banks overlap in either tile order', () => {
    const west: Terrace = [0, 500, 0, 1, 0, 1000];
    const east: Terrace = [1900, 700, 0, 1, 0, 1000];
    for (const sites of [[west,east],[east,west]]) {
      expect(terraceHeight(sites, 7, 0, 6)).toBe(5);
      expect(terraceHeight(sites, 12, 0, 6)).toBe(7);
      expect(terraceHeight(sites, 36, 0, 6)).toBe(6);
    }
  });
});
