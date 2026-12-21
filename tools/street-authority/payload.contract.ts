import '@angular/compiler';
import { HttpClient } from '@angular/common/http';
import { Injector, runInInjectionContext } from '@angular/core';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
import { solidPaints, racePaints, stolenSuperbikePaint } from '../../../felony-backend/src/services/superbike-paint';
import { solidPaintsFor, specialPaints, stolenPaint } from '../../../felony-backend/src/services/special-paint';
import { specialTrafficPaint } from '../../src/app/services/traffic/traffic-paint';
import { hasSpecialPaint, SPECIAL_PAINTS, VEHICLE_PAINTS, SUPERBIKE_RACE_PAINTS, SUPERBIKE_SOLID_PAINTS } from '../../src/app/models/vehicle-paints';
import { DEFAULT_STREET_SEED } from '../../src/app/services/city/world-seed';
import { trafficAppearance } from '../../src/app/services/traffic/street/traffic-identity';
import { of } from 'rxjs';
import { streetPlaySchema } from '../../../felony-backend/src/interfaces/street-play';
import { environment } from '../../src/environments/environment';
import type { Vehicle } from '../../src/app/models/vehicle';
import { PlayerApiService } from '../../src/app/services/api/player-api.service';
import { STREET_VERSION } from '../../src/app/services/game/street-version';
import { StreetWorldAuthority, type StreetRequest, type StreetResponse } from '../../src/app/services/game/street-world-authority';

test('street HTTP payloads survive the backend schema unchanged', async () => {
  const runId = randomUUID(), instanceId = randomUUID(), pass = randomUUID();
  const position = { x: 6056.818, y: 979.602, z: -47719.633 };
  const direction = { x: 1, y: 0, z: 0 };
  const car = { id: '13:-133:929:6', ...position, angle: 2.591841, speed: 0 };
  const calls: { url: string; body: StreetRequest }[] = [];
  const http = {
    post(url: string, request: StreetRequest) {
      calls.push({ url, body: JSON.parse(JSON.stringify(request)) });
      const trafficIds = request.action.kind === 'progress' ? request.traffic?.map(c => c.id) : undefined;
      return of<StreetResponse>({ receipt: null, collected: null, trafficIds });
    },
  };
  const injector = Injector.create({ providers: [{ provide: HttpClient, useValue: http }] });
  const api = runInInjectionContext(injector, () => new PlayerApiService());
  const authority = new StreetWorldAuthority(api, () => ({ position, onFoot: false }), () => [car], () => {}, {
    pending: () => false, take: () => [{ type: 'drift', amount: 10 }], settle: () => {}, apply: () => {},
  });
  authority.start(runId, performance.now());
  await authority.deposit();
  await authority.withdraw(instanceId);
  await authority.enter({ streetId: car.id } as Vehicle);
  await authority.collect(position, direction);
  await authority.toll('sp070-e', pass, 'pay');
  await authority.toll('cacapava-w', pass, 'run');
  await authority.serveBusStop(0);
  authority.stop();

  assert.deepEqual(calls.map(({ body }) => body.action), [
    { kind: 'progress' }, { kind: 'deposit' }, { kind: 'withdraw', instanceId },
    { kind: 'progress' }, { kind: 'enter', source: car.id }, { kind: 'pick', origin: position, direction },
    { kind: 'toll', plaza: 'sp070-e', pass, intent: 'pay' },
    { kind: 'toll', plaza: 'cacapava-w', pass, intent: 'run' },
    { kind: 'busStop', index: 0 },
  ]);
  for (const { url, body } of calls) {
    assert.equal(url, environment.apiUrl + '/runs/' + runId + '/street');
    assert.equal(body.streetVersion, STREET_VERSION);
    assert.deepEqual(streetPlaySchema.parse(body), body);
    assert.deepEqual(body.traffic, [car]);
    assert.deepEqual(body.events, ['pick', 'enter'].includes(body.action.kind) ? undefined : [{ type: 'drift', amount: 10 }]);
    for (const [x, y, z, , onFoot] of body.trail) {
      assert.deepEqual([x, y, z, onFoot], [6056.82, 979.6, -47719.63, false]);
    }
  }
  assert.equal(streetPlaySchema.safeParse({ ...calls[0].body, cashCents: 100 }).success, false);
});

test('the garage reproduces each Superbike paint from its confirmed street source', async t => {
  assert.deepEqual(solidPaints, SUPERBIKE_SOLID_PAINTS);
  assert.deepEqual(racePaints, SUPERBIKE_RACE_PAINTS);
  const worker = new Worker(process.env['STREET_WORLD']!);
  t.after(() => worker.terminate());
  const slots = new Set<number>();
  for (let i = 0; i < 200000 && slots.size < 6; i++) {
    const source = '13:-133:' + Math.floor(i / 8) + ':' + i % 8;
    const { type, livery } = trafficAppearance(DEFAULT_STREET_SEED, source);
    if (type !== 'superbike' || livery === undefined || slots.has(livery)) continue;
    worker.postMessage({ id: i, method: 'superbikeLivery', args: [source] });
    const [reply] = await once(worker, 'message');
    assert.ifError(reply.error);
    assert.equal(reply.result, livery);
    assert.equal(stolenSuperbikePaint(reply.result), SUPERBIKE_RACE_PAINTS[livery] ?? SUPERBIKE_SOLID_PAINTS[0]);
    slots.add(livery);
  }
  assert.equal(slots.size, 6);
});

test('the garage and traffic agree on every solid and special paint', async t => {
  assert.deepEqual(specialPaints, SPECIAL_PAINTS);
  const worker = new Worker(process.env['STREET_WORLD']!);
  t.after(() => worker.terminate());
  const slots = new Set<string>();
  const expected = Object.keys(specialPaints).length * 5;
  for (let i = 0; i < 20000 && slots.size < expected; i++) {
    const source = '13:-133:' + Math.floor(i / 8) + ':' + i % 8;
    const { type, livery } = trafficAppearance(DEFAULT_STREET_SEED, source);
    const key = type + '/' + livery;
    if (!hasSpecialPaint(type) || livery === undefined || slots.has(key)) continue;
    assert.deepEqual(solidPaintsFor(type), VEHICLE_PAINTS[type]);
    worker.postMessage({ id: i, method: 'specialLivery', args: [type, source] });
    const [reply] = await once(worker, 'message');
    assert.ifError(reply.error);
    assert.equal(reply.result, livery);
    assert.equal(stolenPaint(type, reply.result), specialTrafficPaint(type, livery));
    slots.add(key);
  }
  assert.equal(slots.size, expected);
});
