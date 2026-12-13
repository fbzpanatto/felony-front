import { PAINT, VEHICLE_PAINTS } from '../../../models/vehicle-paints';
import { buildPrewarmTargets, CIVIL_MIX } from './vehicle-mix';

describe('buildPrewarmTargets', () => {
  it('warms only the four assigned colours for each repaintable model', () => {
    const targets = buildPrewarmTargets();
    const used = new Set<number>();
    for (const [type, palette] of Object.entries(VEHICLE_PAINTS)) {
      expect(new Set<number>(palette).size).withContext(type).toBe(4);
      expect(targets.filter(target => target.type === type).map(target => target.color)).withContext(type).toEqual([...palette]);
      palette.forEach(color => used.add(color));
    }
    expect(used.size).toBe(16);
    expect(used).toEqual(new Set<number>(Object.values(PAINT)));
  });

  it('warms every traffic type, including types without liveries', () => {
    const warmed = new Set(buildPrewarmTargets().map(target => target.type));
    for (const [type] of CIVIL_MIX) expect(warmed.has(type)).withContext(type).toBeTrue();
  });
});
