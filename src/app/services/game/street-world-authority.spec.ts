import { HttpErrorResponse } from '@angular/common/http';
import { of, Subject, throwError } from 'rxjs';
import { BAVARIAN_SPECIAL, SUPERBIKE_RACE_PAINTS, SUPERBIKE_SOLID_PAINTS, VEHICLE_PAINTS } from '../../models/vehicle-paints';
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

  it('keeps stationary samples together for the bus stop and settles the actual wallet', async () => {
    let now = 100;
    spyOn(performance, 'now').and.callFake(() => now);
    const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
    const apply = jasmine.createSpy('wallet');
    const position = { x: 7919, y: 967.8, z: -48399.3 };
    const authority = new StreetWorldAuthority(api, () => ({ position, onFoot: false }), () => [], () => {}, { ...idle, apply });
    const bus = { accepted: true, next: 2, passengers: 14, onBoard: 25, leg: 1, completed: false, paidCents: 6160 };
    const wallet = { cash: 0, banked: 61.6 };
    api.playStreet.and.returnValues(of(ok), of({ ...ok, bus, wallet }));
    authority.start('run', 0);
    await settle();
    for (now = 200; now <= 3700; now += 100) authority.update(false, true);
    expect(await authority.serveBusStop(1)).toEqual(bus);
    expect(api.playStreet).toHaveBeenCalledTimes(2);
    const { trail, action } = api.playStreet.calls.mostRecent().args[1];
    expect(action).toEqual({ kind: 'busStop', index: 1 });
    expect(trail[trail.length - 1][3] - trail[0][3]).toBeGreaterThanOrEqual(3000);
    expect(apply).toHaveBeenCalledOnceWith(wallet);
  });

  it('enters a cruiser without a civilian id or garage receipt and resumes civil entry', async () => {
    const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
    api.playStreet.and.returnValue(of(ok));
    const position = { x: 1, y: 0, z: 2 };
    const authority = new StreetWorldAuthority(api, () => ({ position, onFoot: true }), () => [], () => {}, idle);
    authority.start('run', performance.now());
    const car = { role: 'police', pos: { x: 1, y: 2 }, roadY: 0 } as Vehicle;
    expect(await authority.enter(car)).toBeTrue();
    expect(api.playStreet.calls.mostRecent().args[1].action).toEqual({ kind: 'temporaryPolice', position });
    expect(authority.garageReceipt('run', car)).toBeNull();
    expect(await authority.enter({ streetId: '1:1:1:1' } as Vehicle)).toBeTrue();
    expect(api.playStreet.calls.mostRecent().args[1].action).toEqual({ kind: 'enter', source: '1:1:1:1' });
  });

  for (const [type, streetId, color, solids] of [
    ['superbike', '13:-133:1015:0', SUPERBIKE_RACE_PAINTS[3], SUPERBIKE_SOLID_PAINTS],
    ['bavarian', '13:-133:287:1', BAVARIAN_SPECIAL, VEHICLE_PAINTS.bavarian],
  ] as const) {
    it(`leaves special designs to the server and sends only solid paints for ${type}`, async () => {
      const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
      api.playStreet.and.returnValue(of({ ...ok, receipt: { runId: 'run', eventId: 'theft' } }));
      const position = { x: 1, y: 0, z: 2 };
      const authority = new StreetWorldAuthority(api, () => ({ position, onFoot: true }), () => [], () => {}, idle);
      authority.start('run', performance.now());
      const vehicle = { type, streetId, color } as Vehicle;
      expect(await authority.enter(vehicle)).toBeTrue();
      const receipt = authority.garageReceipt('run', vehicle);
      expect(receipt?.eventId).toBe('theft');
      expect(receipt?.solidPaint).toBeUndefined();
      for (const paint of solids) {
        vehicle.color = paint;
        expect(authority.garageReceipt('run', vehicle)?.solidPaint).toBe(paint);
      }
      authority.stop();
    });
  }

  it('syncs a fresh position and excludes the player and coupled trailer from collection', async () => {
    const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
    api.playStreet.and.returnValue(of(ok));
    const position = { x: 1, y: 0, z: 2 };
    const authority = new StreetWorldAuthority(api, () => ({ position, onFoot: true }), () => [], () => {}, idle);
    expect(await authority.syncRespawn()).toBeFalse();
    authority.start('run', performance.now());
    await settle();
    position.x = 2;
    await new Promise<void>(resolve => setTimeout(resolve, 5));
    expect(await authority.syncRespawn()).toBeTrue();
    expect(api.playStreet.calls.mostRecent().args[1].trail.at(-1)?.[0]).toBe(2);
    const player = { streetId: '0:0:1:0' } as Vehicle;
    const trailer = { tractor: player } as Vehicle;
    expect(authority.canPickSticker(player, player)).toBeFalse();
    expect(authority.canPickSticker(trailer, player)).toBeFalse();
    expect(authority.canPickSticker({ streetId: '0:0:2:0' } as Vehicle, player)).toBeTrue();
  });

  it('samples the stopped car twice and cancels a respawn when the run ends', async () => {
    const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
    api.playStreet.and.returnValue(of(ok));
    const position = { x: 1, y: 0, z: 2 };
    const authority = new StreetWorldAuthority(api, () => ({ position, onFoot: false }), () => [], () => {}, idle);
    authority.start('run', performance.now());
    await settle();
    expect(await authority.syncRespawn()).toBeTrue();
    const samples = api.playStreet.calls.allArgs().flatMap(([, request]) => request.trail);
    expect(samples.at(-1)![3] - samples.at(-2)![3]).toBeGreaterThanOrEqual(100);
    const pending = authority.syncRespawn();
    authority.stop();
    expect(await pending).toBeFalse();
  });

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

  const target = { id: '13:-133:929:6', x: 6056.818, y: 979.602, z: -47719.633, angle: 2.591841, speed: 0 };
  const car = { streetId: target.id } as Vehicle;

  it('observes the target during the animation without granting entry early', async () => {
    let now = 1000;
    spyOn(performance, 'now').and.callFake(() => now);
    const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
    api.playStreet.and.returnValue(of({ ...ok, trafficIds: [target.id] }));
    const authority = new StreetWorldAuthority(api, () => ({ position: target, onFoot: true }), () => [target], () => {}, idle);
    authority.start('run', now);
    await settle();
    now += 50;
    authority.observeEntry(car);
    await settle();
    const actions = () => api.playStreet.calls.allArgs().map(([, request]) => request.action.kind);
    expect(actions()).toEqual(['progress', 'progress']);
    now += 1200;
    expect(await authority.enter(car)).toBeTrue();
    expect(actions()).toEqual(['progress', 'progress', 'enter']);
  });

  for (const code of ['RUA_CARRO_EM_CONFIRMACAO', 'RUA_ATRASO', 'HTTP_0', 'RUA_CARRO_JA_ROUBADO', 'RUA_MAPA_INCOMPATIVEL']) {
    it('limits entry recovery for ' + code, async () => {
      const retry = ['RUA_CARRO_EM_CONFIRMACAO', 'RUA_ATRASO', 'HTTP_0'].includes(code);
      const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
      const failure = new HttpErrorResponse(code === 'HTTP_0' ? { status: 0 } : { status: 409, error: { codigo: code } });
      const seen = { ...ok, trafficIds: [target.id] };
      api.playStreet.and.returnValues(of(seen), throwError(() => failure), of(seen), of(ok));
      const authority = new StreetWorldAuthority(api, () => ({ position: target, onFoot: true }), () => [target], () => {}, idle);
      authority.start('run', performance.now());
      const refused = jasmine.createSpy('refused');
      expect(await authority.enter(car, refused)).toBe(retry);
      const actions = api.playStreet.calls.allArgs().map(([, request]) => request.action.kind);
      expect(actions).toEqual(retry ? ['progress', 'enter', 'progress', 'enter'] : ['progress', 'enter']);
      if (retry) {
        const times = api.playStreet.calls.allArgs().map(([, request]) => request.trail.at(-1)![3]);
        expect(times[3] - times[2]).toBeGreaterThanOrEqual(300);
        expect(refused).not.toHaveBeenCalled();
      }
      else expect(refused).toHaveBeenCalledOnceWith(code);
    });
  }

  it('requests confirmation when the server omits the submitted traffic IDs', async () => {
    const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
    api.playStreet.and.returnValues(of(ok), of({ ...ok, trafficIds: [target.id] }), of(ok));
    const authority = new StreetWorldAuthority(api, () => ({ position: target, onFoot: true }), () => [target], () => {}, idle);
    authority.start('run', performance.now());
    await settle();
    expect(await authority.enter(car)).toBeTrue();
    const requests = api.playStreet.calls.allArgs().map(([, request]) => request);
    expect(requests[0].traffic).toEqual([target]);
    expect(requests.map(request => request.action.kind)).toEqual(['progress', 'progress', 'enter']);
  });

  it('recovers a delayed start using the server clock without rewriting pending samples', async () => {
    let now = 1000;
    spyOn(performance, 'now').and.callFake(() => now);
    const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
    const late = new HttpErrorResponse({ status: 409, error: { codigo: 'RUA_ATRASO', streetElapsedMs: 3200 } });
    api.playStreet.and.returnValues(throwError(() => late), of({ ...ok, trafficIds: [target.id] }), of(ok));
    const authority = new StreetWorldAuthority(api, () => ({ position: target, onFoot: true }), () => [target], () => {}, idle);
    authority.start('run', now);
    await settle();
    now += 200;
    authority.observeEntry(car);
    await settle();
    now += 1200;
    expect(await authority.enter(car)).toBeTrue();
    const requests = api.playStreet.calls.allArgs().map(([, request]) => request);
    expect(requests[1].trail.map(sample => sample[3])).toEqual([0, 3400]);
    expect(requests[2].trail.at(-1)![3]).toBe(4600);
  });

  it('keeps observing moving traffic while the player stands still in sticker mode', async () => {
    let now = 1000;
    spyOn(performance, 'now').and.callFake(() => now);
    const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
    api.playStreet.and.returnValue(of({ ...ok, trafficIds: [target.id] }));
    const authority = new StreetWorldAuthority(api, () => ({ position: target, onFoot: true }),
      () => [target], () => {}, idle);
    authority.start('run', now);
    await settle();
    now += 2100;
    authority.update(true);
    await settle();
    expect(api.playStreet).toHaveBeenCalledTimes(2);
    now += 10;
    const pick = authority.collect(target, { x: 0, y: -1, z: 0 }, target.id);
    await settle();
    expect(api.playStreet.calls.mostRecent().args[1].action.kind).toBe('pick');
    await pick;
  });

  it('confirms a newly arrived truck before testing the sticker ray', async () => {
    const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
    const truck = { ...target, id: '13:-133:48:2' };
    api.playStreet.and.returnValues(of({ ...ok, trafficIds: [] }), of({ ...ok, trafficIds: [truck.id], trafficMs: 1000 }), of(ok));
    const authority = new StreetWorldAuthority(api, () => ({ position: target, onFoot: true }),
      () => [{ ...truck }], () => {}, idle);
    authority.start('run', performance.now());
    await settle();
    const pending = authority.collect(target, { x: 0, y: -1, z: 0 }, truck.id);
    truck.z += 4.8;
    await pending;
    const requests = api.playStreet.calls.allArgs().map(([, request]) => request);
    expect(requests.map(request => request.action.kind)).toEqual(['progress', 'progress', 'pick']);
    expect(requests[1].traffic?.[0].z).toBe(target.z);
    expect(requests[2].traffic?.[0].z).toBe(truck.z);
    expect(requests[2].action).toEqual(jasmine.objectContaining({ clickMs: 1000 }));
    expect(requests[2].trail.at(-1)![3] - requests[1].trail.at(-1)![3]).toBeGreaterThanOrEqual(300);
  });

  it('reports a newly arrived highway car before requesting entry', async () => {
    const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
    api.playStreet.and.returnValue(of(ok));
    const car = { id: '10:-90:0:0', x: 4068.92, z: -32748.82, y: 27.86, angle: -1.87, speed: 0 };
    let present = false;
    const authority = new StreetWorldAuthority(api, () => ({ position: car, onFoot: true }),
      () => present ? [car] : [], () => {}, idle);
    authority.start('run', performance.now());
    await settle();
    present = true;
    const truck = { streetId: car.id } as Vehicle;
    api.playStreet.and.returnValues(of({ ...ok, trafficIds: [car.id] }), of({ ...ok, receipt: { runId: 'run', eventId: 'event' } }));
    expect(await authority.enter(truck)).toBeTrue();
    expect(authority.canPickSticker(truck, {} as Vehicle)).toBeFalse();
    const requests = api.playStreet.calls.allArgs().map(([, request]) => request);
    expect(requests.map(request => request.action.kind)).toEqual(['progress', 'progress', 'enter']);
    expect(requests[1].traffic).toEqual([car]);
    expect(requests[2].trail.at(-1)![3] - requests[1].trail.at(-1)![3]).toBeGreaterThanOrEqual(300);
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
      await authority.collect({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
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

    it('keeps the deposit at the vault while a progress request is pending', async () => {
      let now = 100;
      spyOn(performance, 'now').and.callFake(() => now);
      const api = jasmine.createSpyObj<PlayerApiService>('api', ['playStreet']);
      const progress = new Subject<StreetResponse>();
      api.playStreet.and.returnValues(progress, of(ok));
      const position = { x: 0, y: 0, z: 0 };
      const authority = new StreetWorldAuthority(api, () => ({ position, onFoot: false }), () => [], () => {}, idle);
      authority.start('run', now);
      await settle();
      now += 500;
      position.x = 10;
      const deposit = authority.deposit();
      now += 500;
      position.x = 20;
      authority.update();
      progress.next(ok);
      expect(await deposit).toBeTrue();
      expect(api.playStreet.calls.mostRecent().args[1].trail.at(-1)?.[0]).toBe(10);
      expect(authority.finalTrail('run')?.at(-1)?.[0]).toBe(20);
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
