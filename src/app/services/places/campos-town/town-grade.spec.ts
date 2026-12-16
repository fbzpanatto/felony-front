import { TownGrade } from './town-grade';
import type { TownPack } from './town-pack';

describe('Campos road grade', () => {
  it('keeps the exact elevation when distant streets share a cache slot', () => {
    const streetLevel = jasmine.createSpy('streetLevel').and.callFake((x: number, z: number) => x / 4 + z / 2);
    const grade = new TownGrade({ streetLevel } as unknown as TownPack);
    for (const shift of [0, 512, -512, 0]) {
      const x = 123.25 + shift, z = -227.5 - shift;
      expect(grade.at(x,z)).toBe(x / 4 + z / 2);
      const calls = streetLevel.calls.count();
      expect(grade.at(x,z)).toBe(x / 4 + z / 2);
      expect(streetLevel.calls.count()).toBe(calls);
    }
  });
});
