import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { RUN_WORLD_SCHEMA_V1 } from '../../models/run-world';
import { PlayerApiService } from './player-api.service';
import { type ApiRunAdmissionIntent, type ApiRunAdmissionResponse, RunAdmissionError } from './run-admission';

const RUNS_URL = `${environment.apiUrl}/runs`;
const INTENT: ApiRunAdmissionIntent = {
  requestId: '3f39669a-e20c-4981-a77f-7ea782000053',
  expectedGeneration: 6,
  worldRecipe: RUN_WORLD_SCHEMA_V1.generator,
  vehicleInstanceId: '40a299b2-f22d-4ee6-8d05-c2c679b96111',
  mode: 'survival',
};
const ADMITTED: ApiRunAdmissionResponse = {
  runId: '83d379db-9aa0-442e-98f8-00198c4be5d5',
  generation: 7,
  state: 'active',
  worldSchema: 'legacy',
  originChunk: { x: 0, y: 0 },
  worldDescriptor: {
    ...RUN_WORLD_SCHEMA_V1,
    worldSeed: '00112233445566778899aabbccddeeff',
  },
};

describe('PlayerApiService run admission', () => {
  let api: PlayerApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
      provideExperimentalZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting(),
    ] });
    api = TestBed.inject(PlayerApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('preserves the versioned settlement body and requires a valid receipt', () => {
    const body = { settlementId: INTENT.requestId, reason: 'quit', x: 1, z: 2, vehicleInstanceId: null, onFoot: false };
    const url = `${RUNS_URL}/${ADMITTED.runId}/end`;
    const receipt = { state: 'ended', bail: 0, forfeited: 10, wallet: { cash: 0, banked: 20 } };
    for (const [response, valid] of [[receipt, true], [{ ...receipt, state: 'active' }, false],
      [{ ...receipt, wallet: { cash: -10, banked: 20 } }, false], [{ ...receipt, bail: '0' }, false]] as const) {
      const next = jasmine.createSpy('receipt');
      const error = jasmine.createSpy('error');
      api.endRun(ADMITTED.runId, body).subscribe({ next, error });
      const request = http.expectOne({ method: 'POST', url });
      expect(request.request.body).toBe(body);
      request.flush(response);
      if (valid) {
        expect(next).toHaveBeenCalledOnceWith(receipt);
        expect(error).not.toHaveBeenCalled();
      } else {
        expect(next).not.toHaveBeenCalled();
        expect(error).toHaveBeenCalledOnceWith(jasmine.any(Error));
      }
    }
    http.expectNone(url);
  });

  it('reuses the canonical intent on replay and returns the immutable server descriptor', () => {
    for (let delivery = 0; delivery < 2; delivery++) {
      const next = jasmine.createSpy('admission');
      api.startRunV1(INTENT).subscribe(next);
      const request = http.expectOne({ method: 'POST', url: RUNS_URL });
      expect(request.request.body).toEqual({ admissionVersion: 1, ...INTENT });
      request.flush(ADMITTED, { status: 201, statusText: 'Created' });
      expect(next).toHaveBeenCalledOnceWith(ADMITTED);
      expect(Object.isFrozen(next.calls.mostRecent().args[0].worldDescriptor)).toBeTrue();
    }
  });

  it('rejects incompatible payloads without emitting an admission or falling back', () => {
    const descriptor = ADMITTED.worldDescriptor;
    for (const body of [
      { runId: ADMITTED.runId },
      { ...ADMITTED, state: 'unknown' },
      { ...ADMITTED, runId: 'invalid-id' },
      { ...ADMITTED, generation: INTENT.expectedGeneration },
      { ...ADMITTED, generation: ADMITTED.generation + 1 },
      { ...ADMITTED, originChunk: { x: 0.5, y: 0 } },
      { ...ADMITTED, originChunk: { x: 0, y: 1001 } },
      { ...ADMITTED, worldSchema: 'organic' },
      { ...ADMITTED, worldDescriptor: { ...descriptor, worldSeed: 'BAD' } },
      { ...ADMITTED, worldDescriptor: { ...descriptor, worldSeed: undefined } },
      { ...ADMITTED, worldDescriptor: { ...descriptor, seedVersion: 1 } },
      ...Object.keys(RUN_WORLD_SCHEMA_V1).map(key => ({
        ...ADMITTED, worldDescriptor: { ...descriptor, [key]: 'unexpected' },
      })),
    ]) {
      const next = jasmine.createSpy('admission');
      const error = jasmine.createSpy('error');
      api.startRunV1(INTENT).subscribe({ next, error });
      http.expectOne(RUNS_URL).flush(body);
      expect(next).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalledOnceWith(jasmine.objectContaining({ code: 'invalid-response' }));
    }
  });

  it('identifies an ended or arrested replay without returning active state', () => {
    for (const state of ['ended', 'arrested']) {
      const next = jasmine.createSpy('admission');
      const error = jasmine.createSpy('error');
      api.startRunV1(INTENT).subscribe({ next, error });
      http.expectOne(RUNS_URL).flush({ ...ADMITTED, state });
      expect(next).not.toHaveBeenCalled();
      expect(error.calls.mostRecent().args[0]).toBeInstanceOf(RunAdmissionError);
      expect(error).toHaveBeenCalledOnceWith(jasmine.objectContaining({ code: 'inactive' }));
    }
  });

  it('surfaces a server generation conflict and sends no automatic retry', () => {
    const error = jasmine.createSpy('error');
    api.startRunV1(INTENT).subscribe({ error });
    const conflict = { codigo: 'RUN_GERACAO_DESATUALIZADA', runStartGeneration: 8 };
    http.expectOne(RUNS_URL).flush(conflict, { status: 409, statusText: 'Conflict' });
    expect(error).toHaveBeenCalledOnceWith(jasmine.objectContaining({ status: 409, error: conflict }));
    http.expectNone(RUNS_URL);
  });

  it('refuses an invalid client generation before sending the intent', () => {
    for (const expectedGeneration of [-1, 0.9999999999999999, Number.NaN, Number.MAX_SAFE_INTEGER]) {
      const error = jasmine.createSpy('error');
      api.startRunV1({ ...INTENT, expectedGeneration }).subscribe({ error });
      expect(error).toHaveBeenCalledOnceWith(jasmine.objectContaining({ code: 'invalid-generation' }));
    }
    http.expectNone(RUNS_URL);
  });

  it('leaves the old start transport available with its original body and response', () => {
    const next = jasmine.createSpy('legacy');
    const origin = { x: -2, y: 3 };
    api.startRun(INTENT.vehicleInstanceId!, 'normal', origin).subscribe(next);
    const request = http.expectOne({ method: 'POST', url: RUNS_URL });
    expect(request.request.body).toEqual({
      vehicleInstanceId: INTENT.vehicleInstanceId, mode: 'normal', originChunk: origin,
    });
    const response = { runId: ADMITTED.runId };
    request.flush(response);
    expect(next).toHaveBeenCalledOnceWith(response);
  });
});
