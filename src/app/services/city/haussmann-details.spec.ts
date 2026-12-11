import { buildUnit, ShopSink } from './shophouse';
import { EUROPEAN } from './styles/european';

describe('Haussmann architectural geometry', () => {
  it('uses the accepted surfaces by default even with the former flag disabled', () => {
    const previous = localStorage.getItem('haussmannPilot');
    localStorage.setItem('haussmannPilot', '0');
    try {
      const keys: string[] = [];
      const sink: ShopSink = { box: key => keys.push(key), geo: key => keys.push(key) };
      const plan = { type: 'haussmann' as const, rect: { x: 0, z: 0, sx: 20, sz: 18 }, floors: 6 };
      buildUnit(sink, plan, true, 1, 28, true, true, true, EUROPEAN);
      expect(keys).toContain('haussmann_window');
      expect(keys).toContain('haussmann_euZinc');
      keys.length = 0;
      buildUnit(sink, { ...plan, type: 'palazzo' }, true, 1, 28, true, true, true, EUROPEAN);
      expect(keys.some(key => key.startsWith('haussmann_'))).toBeFalse();
    } finally {
      if (previous === null) localStorage.removeItem('haussmannPilot');
      else localStorage.setItem('haussmannPilot', previous);
    }
  });
});
