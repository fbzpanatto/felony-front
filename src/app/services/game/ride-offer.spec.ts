import { Vehicle } from '../../models/vehicle';
import { GameStateService } from '../game-state.service';
import { BUS_STOPS } from '../places/campos-town/bus-line';
import { RideOffer, type RideWanted } from './ride-offer';
import type { StreetWorldAuthority } from './street-world-authority';

describe('Ride offer', () => {
  function fixture(wanted: RideWanted = 'calm') {
    const state = new GameStateService();
    const car = new Vehicle('player', 'bavarian', 0);
    const park = (i: number) => {
      car.pos.set(BUS_STOPS[i].x, BUS_STOPS[i].z);
      car.roadY = BUS_STOPS[i].y;
    };
    park(0);
    const api = jasmine.createSpyObj<StreetWorldAuthority>('street', ['serveRide']);
    api.serveRide.and.resolveTo({ accepted: true, phase: 'pickup', to: 2, deadlineS: 60, paidCents: 0, onTime: true });
    const clearWanted = jasmine.createSpy('wanted').and.returnValue(wanted);
    const queue = { x: BUS_STOPS[0].x, z: BUS_STOPS[0].z, yaw: 0, stop: -1, first: 0, people: [] };
    const ride = new RideOffer(state, api, clearWanted, (x, z) => Math.hypot(x - queue.x, z - queue.z) < 11 ? queue : null);
    const wait = (frames: number) => {
      for (let i = 0; i < frames; i++) ride.update('run', car, true, 0.1);
    };
    return { state, car, api, ride, wait, park, clearWanted };
  }

  it('offers a ride only when stopped at a shelter and honked', async () => {
    const { ride, api, wait, state } = fixture();
    wait(3);
    expect(ride.hint()).toContain('H buzina');
    ride.honk();
    expect(ride.dialog()?.lines[0].who).toBe('player');
    wait(10);
    expect(api.serveRide).toHaveBeenCalledOnceWith(-1);
    await Promise.resolve();
    expect(ride.trip()?.street).toBe(BUS_STOPS[2].street!);
    expect(ride.timeLeft()).toBe(60);
    expect(state.gpsTarget()?.x).toBe(BUS_STOPS[2].x);
    expect(ride.queue).toBeTruthy();
  });

  it('pays at the destination and asks to clear the wanted level', async () => {
    const { ride, api, wait, park, state, clearWanted } = fixture('clear');
    wait(3);
    ride.honk();
    wait(10);
    await Promise.resolve();
    wait(40);
    expect(ride.taken).toBeTruthy();
    api.serveRide.and.resolveTo({ accepted: true, phase: 'dropoff', to: 2, deadlineS: 60, paidCents: 4200, onTime: true });
    const gain = spyOn(state, 'pushGain');
    park(2);
    wait(10);
    expect(api.serveRide).toHaveBeenCalledWith(2);
    await Promise.resolve();
    expect(gain).toHaveBeenCalledWith('CARONA ENTREGUE', '+$42.00 NO COFRE', 'speed');
    expect(clearWanted).toHaveBeenCalled();
    expect(ride.trip()).toBeNull();
    expect(state.gpsTarget()).toBeNull();
  });

  it('cancels the ride when the player leaves the car', async () => {
    const { ride, wait, state } = fixture();
    wait(3);
    ride.honk();
    wait(10);
    await Promise.resolve();
    ride.update('run', null, true, 0.1);
    expect(ride.active).toBeFalse();
    expect(state.gpsTarget()).toBeNull();
  });
});
