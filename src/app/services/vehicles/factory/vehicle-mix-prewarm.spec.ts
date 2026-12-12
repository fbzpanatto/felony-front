import { buildPrewarmTargets, CIVIL_MIX } from './vehicle-mix';

describe('buildPrewarmTargets', () => {
  it('warms every traffic type, including types without liveries', () => {
    const warmed = new Set(buildPrewarmTargets().map(target => target.type));
    for (const [type] of CIVIL_MIX) expect(warmed.has(type)).withContext(type).toBeTrue();
  });
});
