import { gridServiceAt } from '../../../models/service-grid';
import { STREET_SERVICE_SPACING_M } from '../../city/street-services';
import { CAMPOS_HOME, CAMPOS_SERVICES, camposRespawn } from './town-services';

describe('Campos services', () => {
  it('uses home for the default and retired respawns', () => {
    expect(camposRespawn(null) ?? CAMPOS_HOME).toBe(CAMPOS_HOME);
    expect(camposRespawn({ cx: 25, cy: 0 }) ?? CAMPOS_HOME).toBe(CAMPOS_HOME);
  });

  it('keeps distinct, spaced service sites on the workshop and vault grids', () => {
    for (const spot of CAMPOS_SERVICES) {
      for (const other of CAMPOS_SERVICES) {
        if (other === spot) continue;
        expect(Math.hypot(spot.x - other.x, spot.z - other.z)).toBeGreaterThan(STREET_SERVICE_SPACING_M);
      }
      if (!spot.chunk || spot.type === 'home') continue;
      expect(gridServiceAt(spot.chunk.cx, spot.chunk.cy, 0, 0)).toBe(spot.type);
      expect(camposRespawn(spot.chunk)).toBe(spot);
    }
  });
});
