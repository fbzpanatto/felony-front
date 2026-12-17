import { Vehicle } from '../../models/vehicle';
import { GameStateService } from '../game-state.service';
import { CAPIVARI_LINE } from '../places/campos-town/bus-line';
import { BusDriver } from './bus-driver';
import type { StreetWorldAuthority } from './street-world-authority';

describe('Capivari driver', () => {
  function fixture() {
    const state = new GameStateService();
    const bus = new Vehicle('player', 'bus', 0);
    const stop = CAPIVARI_LINE[0];
    bus.pos.set(stop.x, stop.z);
    bus.roadY = stop.y;
    const api = jasmine.createSpyObj<StreetWorldAuthority>('street', ['serveBusStop']);
    api.serveBusStop.and.resolveTo({ accepted: true, next: 1, passengers: 0, paidCents: 0, completed: false });
    const driver = new BusDriver(state, api);
    const wait = (frames: number) => {
      for (let i = 0; i < frames; i++) driver.update('run', bus, true, 0.1);
    };
    return { state, bus, api, driver, wait };
  }

  it('restarts a broken stop and advances only after confirmation', async () => {
    const { state, bus, api, driver, wait } = fixture();
    wait(20);
    bus.vel.x = 1;
    wait(1);
    bus.vel.x = 0;
    wait(20);
    expect(api.serveBusStop).not.toHaveBeenCalled();
    wait(40);
    expect(api.serveBusStop).toHaveBeenCalledOnceWith(0);
    expect(state.gpsTarget()?.x).toBe(CAPIVARI_LINE[0].x);
    await Promise.resolve();
    expect(state.gpsTarget()?.x).toBe(CAPIVARI_LINE[1].x);
    driver.update('run', null, true, 0.1);
    expect(state.gpsTarget()).toBeNull();
  });

  it('lets the driver pause and resume without serving a stop while paused', () => {
    const { state, driver, api, wait } = fixture();
    wait(15);
    driver.toggle();
    wait(40);
    expect(api.serveBusStop).not.toHaveBeenCalled();
    expect(state.gpsTarget()).toBeNull();
    driver.toggle();
    wait(36);
    expect(api.serveBusStop).toHaveBeenCalledOnceWith(0);
  });

  it('respects a manual GPS target and discards replies after leaving the bus', async () => {
    const { state, api, driver, wait } = fixture();
    state.setStreetGpsTarget({ x: 1, z: 2 });
    wait(40);
    expect(api.serveBusStop).not.toHaveBeenCalled();
    state.setStreetGpsTarget(null);
    wait(40);
    state.setStreetGpsTarget({ x: 3, z: 4 });
    driver.update('run', null, true, 0.1);
    await Promise.resolve();
    expect(state.gpsTarget()?.x).toBe(3);
  });
});
