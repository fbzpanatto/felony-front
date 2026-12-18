import { Vehicle } from '../../models/vehicle';
import { CONFIG } from '../../models/constants';
import { shakeDriver } from './crash-react';

describe('traffic driver reaction', () => {
  it('only shakes a traffic driver after a significant hit', () => {
    const driver = new Vehicle('traffic', 'sedan', 0);
    shakeDriver(driver, CONFIG.TRAFFIC_SHAKEN_SPEED - 1);
    expect(driver.shakenT).toBe(0);
    shakeDriver(driver, CONFIG.TRAFFIC_SHAKEN_SPEED);
    expect(driver.shakenT).toBeGreaterThan(0);
    const player = new Vehicle('player', 'sedan', 0);
    shakeDriver(player, 20);
    expect(player.shakenT).toBe(0);
  });
});
