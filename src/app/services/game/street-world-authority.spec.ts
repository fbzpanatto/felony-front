import { of, Subject, throwError } from 'rxjs';
import type { Vehicle } from '../../models/vehicle';
import type { PlayerApiService } from '../api/player-api.service';
import type { ApiRunEvent } from '../api/api.types';
import { StreetWorldAuthority, type StreetEconomy, type StreetResponse } from './street-world-authority';

describe('StreetWorldAuthority', () => {
  const ok: StreetResponse = { receipt: null, collected: null };
  const settle = () => new Promise<void>(resolve => setTimeout(resolve));
  const idle: StreetEconomy = { take: () => [], settle: () => undefined, pending: () => false, apply: () => undefined };

  function ledger(events: ApiRunEvent[]): StreetEconomy & { settled: ApiRunEvent[][]; applied: { cash: number; banked: number }[] } {
    const settled: ApiRunEvent[][] = [], applied: { cash: number; banked: number }[] = [];
    return {
      settled, applied,
      take: () => events.splice(0),
      settle: batch => { settled.push([...batch]); },
      pending: () => events.length > 0,
      apply: wallet => { applied.push({ ...wallet }); },
    };
  }

  it('starts at zero despite fractional clock skew and stays silent while stationary', async () => {
    let now = 100;
    spyOn(performance, 'now').and.callFake(() => now);
    const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
    api.playStreet.and.returnValue(of(ok));
    const position = { x: 1, y: 0, z: 2 };
    const authority = new StreetWorldAuthority(api, () => ({ position, onFoot: true }), () => [], () => {}, idle);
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
    const authority = new StreetWorldAuthority(api, () => pose, () => [], () => {}, idle);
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

  it('samples by distance at speed so the server segments follow the curve', async () => {
    let now = 100;
    spyOn(performance, 'now').and.callFake(() => now);
    const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
    api.playStreet.and.returnValue(of(ok));
    const pose = { position: { x: 0, y: 0, z: 0 }, onFoot: false };
    const authority = new StreetWorldAuthority(api, () => pose, () => [], () => {}, idle);
    authority.start('run', now);
    await settle();
    for (const x of [6, 12]) {
      now += 120;
      pose.position.x = x;
      authority.update();
    }
    expect(authority.finalTrail('run')!.map(sample => sample[0]).slice(0, 2)).toEqual([6, 12]);
  });

  describe('economy', () => {
    const drift: ApiRunEvent = { type: 'drift', amount: 5 };
    const pose = { position: { x: 0, y: 0, z: 0 }, onFoot: false };

    it('sends events with progress and applies the settled wallet, but never with enter or pick', async () => {
      const now = 100;
      spyOn(performance, 'now').and.returnValue(now);
      const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
      api.playStreet.and.returnValue(of({ ...ok, wallet: { cash: 7, banked: 3 } }));
      const economy = ledger([drift]);
      const authority = new StreetWorldAuthority(api, () => pose, () => [], () => {}, economy);
      authority.start('run', now);
      await settle();
      expect(api.playStreet.calls.first().args[1].events).toEqual([drift]);
      expect(economy.settled).toEqual([[drift]]);
      expect(economy.applied).toEqual([{ cash: 7, banked: 3 }]);
      economy.pending = () => true;
      const events: ApiRunEvent[] = [drift, drift];
      economy.take = () => events;
      await authority.enter({ streetId: '0:0:1:0' } as Vehicle);
      await authority.collect({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, false);
      const sent = api.playStreet.calls.allArgs().filter(([, request]) => request.action.kind === 'enter' || request.action.kind === 'pick');
      expect(sent.length).toBe(2);
      expect(sent.every(([, request]) => request.events === undefined)).toBeTrue();
    });

    it('settles the batch when the request fails and never resends it', async () => {
      spyOn(performance, 'now').and.returnValue(100);
      const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
      api.playStreet.and.returnValue(throwError(() => new Error('offline')));
      const economy = ledger([drift]);
      const authority = new StreetWorldAuthority(api, () => pose, () => [], () => {}, economy);
      authority.start('run', 100);
      await settle();
      expect(economy.settled).toEqual([[drift]]);
      expect(economy.applied).toEqual([]);
      expect(api.playStreet).toHaveBeenCalledTimes(1);
    });

    it('reports progress while stationary as long as events are pending', async () => {
      let now = 100;
      spyOn(performance, 'now').and.callFake(() => now);
      const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
      api.playStreet.and.returnValue(of(ok));
      const events: ApiRunEvent[] = [];
      const economy = ledger(events);
      const authority = new StreetWorldAuthority(api, () => pose, () => [], () => {}, economy);
      authority.start('run', now);
      await settle();
      now += 3000;
      authority.update();
      await settle();
      expect(api.playStreet).toHaveBeenCalledTimes(1);
      events.push(drift);
      now += 3000;
      authority.update();
      await settle();
      expect(api.playStreet).toHaveBeenCalledTimes(2);
      expect(api.playStreet.calls.mostRecent().args[1].events).toEqual([drift]);
    });

    it('keeps a single deposit in flight', async () => {
      spyOn(performance, 'now').and.returnValue(100);
      const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
      const reply = new Subject<StreetResponse>();
      api.playStreet.and.returnValues(of(ok), reply);
      const authority = new StreetWorldAuthority(api, () => pose, () => [], () => {}, idle);
      authority.start('run', 100);
      await settle();
      const first = authority.deposit();
      expect(authority.depositing).toBeTrue();
      expect(await authority.deposit()).toBeFalse();
      await settle();
      reply.next(ok);
      expect(await first).toBeTrue();
      expect(authority.depositing).toBeFalse();
      expect(api.playStreet).toHaveBeenCalledTimes(2);
      expect(api.playStreet.calls.mostRecent().args[1].action).toEqual({ kind: 'deposit' });
    });
  });
});
