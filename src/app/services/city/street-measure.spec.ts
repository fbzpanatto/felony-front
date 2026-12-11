import { streetUse } from '../../models/organic-street-landuse';
import { measure } from './street-measure';
import { CITY_STYLES } from './styles/catalog';

describe('street measure cache', () => {
  it('shares one entry between style slots that wrap to the same style', () => {
    for (const slot of [0, 1]) {
      const wrapped = slot + CITY_STYLES.length * 3;
      expect(measure(streetUse(wrapped, 'residential', 'low'), 5)).toBe(measure(streetUse(slot, 'residential', 'low'), 5));
    }
  });
});
