import { of, Subject } from 'rxjs';
import type { Vehicle } from '../../models/vehicle';
import type { PlayerApiService } from '../api/player-api.service';
import { StreetWorldAuthority, type StreetResponse } from './street-world-authority';

describe('StreetWorldAuthority', () => {
  const ok: StreetResponse = { receipt: null, collected: null };
  const settle = () => new Promise<void>(resolve => setTimeout(resolve));

  it('starts at zero despite fractional clock skew and stays silent while stationary', async () => {
    let now = 100;
    spyOn(performance, 'now').and.callFake(() => now);
    const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
    api.playStreet.and.returnValue(of(ok));
    const position = { x: 1, y: 0, z: 2 };
    const authority = new StreetWorldAuthority(api, () => ({ position, onFoot: true }), () => [], () => {});
    authority.start('run', now + 0.8);
    await settle();
    expect(api.playStreet.calls.first().args[1].trail).toEqual([[1, 0, 2, 0, true]]);
    now += 3000;
    authority.update();
    await settle();
    expect(api.playStreet).toHaveBeenCalledTimes(1);
    position.x++;
    authority.update();
    await settle();
    expect(api.playStreet.calls.mostRecent().args[1].trail[0]![0]).toBe(2);
  });

  it('keeps on-foot samples out of the driving trail while entry awaits confirmation', async () => {
    let now = 100;
    spyOn(performance, 'now').and.callFake(() => now);
    const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
    const pending = new Subject<StreetResponse>();
    api.playStreet.and.returnValues(of(ok), pending, of(ok));
    const pose = { position: { x: 0, y: 0, z: 0 }, onFoot: true };
    const authority = new StreetWorldAuthority(api, () => pose, () => [], () => {});
    authority.start('run', now);
    await settle();
    const entry = authority.enter({ streetId: '0:0:1:0' } as Vehicle);
    await settle();
    now += 2200;
    pose.position.x = 0.2;
    authority.update();
    pending.next(ok);
    expect(await entry).toBeTrue();
    pose.onFoot = false;
    authority.update();
    await settle();
    expect(api.playStreet.calls.mostRecent().args[1].trail.every(sample => !sample[4])).toBeTrue();
  });
});
