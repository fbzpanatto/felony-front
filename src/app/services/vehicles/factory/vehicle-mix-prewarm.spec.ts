import { VAN_BRAND_PAINTS } from '../../../models/vehicle-liveries';
import { hasSpecialPaint, SPECIAL_PAINTS, PAINT, SUPERBIKE_RACE_PAINTS, VEHICLE_PAINTS } from '../../../models/vehicle-paints';
import { buildPrewarmTargets, CIVIL_MIX, POLICE_PREWARM } from './vehicle-mix';

describe('buildPrewarmTargets', () => {
  it('uses police rigs for the patrol fleet', () => {
    expect(buildPrewarmTargets().filter(t => t.police).map(t => t.type))
      .toEqual(POLICE_PREWARM.map(([type]) => type));
  });

  it('warms only the assigned paints for each repaintable model', () => {
    const targets = buildPrewarmTargets();
    const used = new Set<number>();
    for (const [type, palette] of Object.entries(VEHICLE_PAINTS)) {
      expect(new Set<number>(palette).size).withContext(type).toBe(type === 'superbike' ? 4 + SUPERBIKE_RACE_PAINTS.length : 4);
      const expected = type === 'van' ? [...palette, VAN_BRAND_PAINTS[0]]
        : hasSpecialPaint(type) ? [...palette, SPECIAL_PAINTS[type]] : [...palette];
      expect(targets.filter(target => target.type === type).map(target => target.color)).withContext(type).toEqual(expected);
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
