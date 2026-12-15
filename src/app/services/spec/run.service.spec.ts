import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { RUN_WORLD_SCHEMA_V1 } from '../../models/run-world';
import { ApiRunEndResponse, ApiRunStartResponse, ApiRunTickResponse } from '../api/api.types';
import { PlayerApiService } from '../api/player-api.service';
import { AuthService } from '../auth.service';
import { GameStateService } from '../game-state.service';
import { encerrarRunAtual } from '../game/server-sync';
import { RunService } from '../run.service';
import { ApiRunAdmissionResponse, RunAdmissionError } from '../api/run-admission';

const TICK_RESULT: ApiRunTickResponse = {
  credited: true, distKm: 1, pfEarned: 0, frontierPoints: null,
  missionsCompleted: [], eventsRejected: 0, wallet: { cash: 20, banked: 0 },
};
const END_RESULT: ApiRunEndResponse = {
  state: 'ended', bail: 0, forfeited: 20, wallet: { cash: 0, banked: 0 },
};
const WORLD: ApiRunAdmissionResponse = {
  runId: '25831e75-5013-4f2a-9f54-be2847197f68',
  generation: 4, state: 'active', worldSchema: 'legacy', originChunk: { x: 0, y: 0 },
  worldDescriptor: { ...RUN_WORLD_SCHEMA_V1, worldSeed: '0123456789abcdef0123456789abcdef' },
};

describe('RunService response ownership', () => {
  let runs: RunService;
  let api: jasmine.SpyObj<Pick<PlayerApiService, 'startRun' | 'startRunV1' | 'tickRun' | 'endRun'>>;
  let auth: { usuario: () => { id: string } | null; sessaoAtual: number };

  beforeEach(() => {
    api = jasmine.createSpyObj('PlayerApiService', ['startRun', 'startRunV1', 'tickRun', 'endRun']);
    auth = { usuario: () => ({ id: 'account' }), sessaoAtual: 1 };
    TestBed.configureTestingModule({ providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: PlayerApiService, useValue: api },
      { provide: AuthService, useValue: auth },
      { provide: GameStateService, useValue: { homeChunkX: () => 7, homeChunkY: () => 8 } },
    ] });
    runs = TestBed.inject(RunService);
  });

  function iniciar(runId: string): void {
    api.startRun.and.returnValue(of({ runId }));
    runs.iniciar(null, 'normal');
  }

  it('opens and closes Organic City without sending legacy positions or rewards', async () => {
    api.startRun.and.returnValue(of({ runId: 'street-run' }));
    const frontier = { creditedVehicleId: 'stored-car', frontierPoints: 1, totalEarnedPF: 2,
      maxDistanceIndex: 2, pfEarned: 1, paidKms: [1, 2] };
    api.endRun.and.returnValue(of({ ...END_RESULT, frontier }));
    const trail = [[510, 0, 750, 5000, false]] as const;
    runs.finalStreetTrail = () => trail;
    runs.onFinalFrontier = jasmine.createSpy('apply confirmed balance');
    expect(await runs.iniciar(null, 'street')).toBeTrue();
    expect(api.startRun).toHaveBeenCalledOnceWith(null, 'street', undefined);
    runs.enfileirar({ type: 'drift', amount: 50 });
    expect(runs.pendenteCash).toBe(50);
    expect(runs.temEventosDeRua).toBeTrue();
    runs.tick(5, 70, 80, null, null, true, () => undefined);
    expect(api.tickRun).not.toHaveBeenCalled();
    const batch = runs.retirarLoteDeRua();
    expect(batch).toEqual([{ type: 'drift', amount: 50 }]);
    expect(runs.temEventosDeRua).toBeFalse();
    expect(runs.pendenteCash).toBe(50);
    runs.confirmarLoteDeRua(batch);
    expect(runs.pendenteCash).toBe(0);
    await runs.encerrar('quit', 70, 80, null, null, true);
    expect(api.endRun).toHaveBeenCalledOnceWith('street-run', { reason: 'quit', streetTrail: trail });
    expect(runs.onFinalFrontier).toHaveBeenCalledOnceWith(frontier);
  });

  it('caps a street batch at 50 events and hands nothing out without a street run', async () => {
    expect(runs.retirarLoteDeRua()).toEqual([]);
    iniciar('normal-run');
    runs.enfileirar({ type: 'drift', amount: 1 });
    expect(runs.temEventosDeRua).toBeFalse();
    expect(runs.retirarLoteDeRua()).toEqual([]);
    api.startRun.and.returnValue(of({ runId: 'street-run' }));
    await runs.iniciar(null, 'street');
    for (let i = 0; i < 60; i++) runs.enfileirar({ type: 'near_miss', amount: 1 });
    expect(runs.retirarLoteDeRua().length).toBe(50);
    expect(runs.temEventosDeRua).toBeTrue();
    expect(runs.retirarLoteDeRua().length).toBe(10);
  });

  it('reuses the original admission payload after an ambiguous failure and waits for activation', async () => {
    const ambiguous = new HttpErrorResponse({ status: 0 });
    api.startRunV1.and.returnValues(throwError(() => ambiguous), of(WORLD));
    await expectAsync(runs.prepararV1('car', 3)).toBeRejectedWith(ambiguous);
    await expectAsync(runs.prepararV1('different-car', 4)).toBeRejected();
    const result = await runs.prepararV1('car', 4);
    const original = api.startRunV1.calls.first().args[0];
    expect(api.startRunV1.calls.mostRecent().args[0]).toBe(original);
    expect(original.expectedGeneration).toBe(3);
    expect(original.requestId).toMatch(/^[\da-f-]{36}$/);
    expect(runs.idAtual).toBeNull();
    runs.tick(5, 0, 0, null, null, false, () => undefined);
    expect(api.tickRun).not.toHaveBeenCalled();
    expect(runs.ativarV1(result)).toBeTrue();
    expect(runs.idAtual).toBe(WORLD.runId);
    expect(api.startRun).not.toHaveBeenCalled();
  });

  it('drops a rejected admission and requires a later intentional request', async () => {
    const stale = new HttpErrorResponse({ status: 409, error: { codigo: 'RUN_GERACAO_DESATUALIZADA' } });
    api.startRunV1.and.returnValues(throwError(() => stale),
      throwError(() => new RunAdmissionError('inactive')), of(WORLD));
    await expectAsync(runs.prepararV1(undefined, 1)).toBeRejectedWith(stale);
    expect(api.startRunV1).toHaveBeenCalledTimes(1);
    await expectAsync(runs.prepararV1(undefined, 2)).toBeRejected();
    await runs.prepararV1(undefined, 3);
    const requests = api.startRunV1.calls.allArgs().map(([request]) => request);
    expect(new Set(requests.map(request => request.requestId)).size).toBe(3);
    expect(requests.map(request => request.expectedGeneration)).toEqual([1, 2, 3]);
    expect(runs.idAtual).toBeNull();
  });

  it('does not stage an admission that completed after a relogin to the same account', async () => {
    const response = new Subject<ApiRunAdmissionResponse>();
    api.startRunV1.and.returnValue(response);
    const pending = runs.prepararV1(undefined, 3);
    auth.sessaoAtual++;
    response.next(WORLD);
    await expectAsync(pending).toBeRejected();
    expect(runs.ativarV1(WORLD)).toBeFalse();
    expect(runs.idAtual).toBeNull();
  });

  it('replays the frozen final request after an ambiguous close before admitting a successor', async () => {
    api.startRunV1.and.returnValue(of(WORLD));
    expect(runs.ativarV1(await runs.prepararV1(undefined, 3))).toBeTrue();
    const response = new Subject<ApiRunEndResponse>();
    const apply = jasmine.createSpy('apply wallet');
    api.endRun.and.returnValues(response, of(END_RESULT));
    const event = { type: 'drift' as const, amount: 20 };
    runs.enfileirar(event);
    const closing = runs.encerrar('PRESO', 10, 20, null, null, false, false);
    expect(runs.encerrar('quit')).toBe(closing);
    expect(runs.idAtual).toBeNull();
    await expectAsync(runs.prepararV1(undefined, 4)).toBeRejected();
    expect(api.startRunV1).toHaveBeenCalledTimes(1);
    response.error(new HttpErrorResponse({ status: 0 }));
    expect(await closing).toBeNull();
    expect(runs.temAdmissaoV1).toBeTrue();
    event.amount = 50;
    const replay = runs.encerrar('quit', 70, 80, undefined, 'sedan', true, true, apply);
    expect(runs.encerrar('quit')).toBe(replay);
    expect(await replay).toEqual(END_RESULT);
    expect(await runs.encerrar('quit', undefined, undefined, undefined, undefined, false, false, apply)).toEqual(END_RESULT);
    expect(apply).toHaveBeenCalledOnceWith(END_RESULT);
    expect(runs.pendenteCash).toBe(0);
    const [first, second] = api.endRun.calls.allArgs();
    expect(api.endRun).toHaveBeenCalledTimes(2);
    expect(second[0]).toBe(WORLD.runId);
    expect(second[1]).toBe(first[1]);
    expect(first[1]).toEqual({
      settlementId: jasmine.stringMatching(/^[\da-f-]{36}$/), reason: 'PRESO', x: 10, z: 20,
      vehicleInstanceId: null, vehicleType: null, onFoot: false, temporaryPolice: false,
      events: [{ type: 'drift', amount: 20 }],
    });
    await runs.prepararV1(undefined, 4);
    expect(api.startRunV1).toHaveBeenCalledTimes(2);
  });

  it('blocks a successor and sends no further settlement after a terminal server rejection', async () => {
    api.startRunV1.and.returnValue(of(WORLD));
    expect(runs.ativarV1(await runs.prepararV1(undefined, 3))).toBeTrue();
    const conflict = new HttpErrorResponse({ status: 409, error: { codigo: 'RUN_ENCERRAMENTO_CONFLITO' } });
    api.endRun.and.returnValue(throwError(() => conflict));
    expect(await runs.encerrar('quit')).toBeNull();
    expect(runs.encerramentoV1Recusado).toBeTrue();
    expect(await runs.encerrar('quit')).toBeNull();
    await expectAsync(runs.prepararV1(undefined, 4)).toBeRejected();
    expect(api.endRun).toHaveBeenCalledTimes(1);
    expect(api.startRunV1).toHaveBeenCalledTimes(1);
  });

  it('ignores a retried settlement response after a relogin to the same account', async () => {
    api.startRunV1.and.returnValue(of(WORLD));
    expect(runs.ativarV1(await runs.prepararV1(undefined, 3))).toBeTrue();
    const response = new Subject<ApiRunEndResponse>();
    const apply = jasmine.createSpy('apply historical wallet');
    api.endRun.and.returnValues(throwError(() => new HttpErrorResponse({ status: 503 })), response);
    expect(await runs.encerrar('quit')).toBeNull();
    const replay = runs.encerrar('quit', undefined, undefined, undefined, undefined, false, false, apply);
    auth.sessaoAtual++;
    iniciar('new-session-run');
    runs.enfileirar({ type: 'drift', amount: 7 });
    response.next(END_RESULT);
    response.complete();
    expect(await replay).toBeNull();
    expect(apply).not.toHaveBeenCalled();
    expect(runs.idAtual).toBe('new-session-run');
    expect(runs.pendenteCash).toBe(7);
  });

  it('keeps the latest start when responses arrive in reverse order', () => {
    const antiga = new Subject<ApiRunStartResponse>();
    api.startRun.and.returnValue(antiga);
    runs.iniciar(null, 'normal');
    expect(api.startRun).toHaveBeenCalledOnceWith(null, 'normal', { x: 7, y: 8 });
    iniciar('nova');
    antiga.next({ runId: 'antiga' });
    expect(runs.idAtual).toBe('nova');
  });

  it('invalidates a pending start when leaving gameplay before the server returns an ID', async () => {
    const abertura = new Subject<ApiRunStartResponse>();
    api.startRun.and.returnValue(abertura);
    runs.iniciar(null, 'normal');
    await encerrarRunAtual(runs, 0);
    abertura.next({ runId: 'antiga' });
    expect(runs.idAtual).toBeNull();
    expect(api.endRun).not.toHaveBeenCalled();
  });

  it('drops a start response from a previous login to the same account', () => {
    const abertura = new Subject<ApiRunStartResponse>();
    api.startRun.and.returnValue(abertura);
    runs.iniciar(null, 'normal');
    auth.sessaoAtual++;
    abertura.next({ runId: 'antiga' });
    expect(runs.idAtual).toBeNull();
  });

  it('ignores stale tick success and inactive errors without changing the current queue or HUD', () => {
    const antigo = new Subject<ApiRunTickResponse>();

    const aplicar = jasmine.createSpy('aplicar');
    api.tickRun.and.returnValues(antigo, of(TICK_RESULT));
    iniciar('antiga');
    runs.enfileirar({ type: 'drift', amount: 20 });
    runs.tick(5, 0, 0, null, null, false, aplicar);
    runs.tick(5, 0, 0, null, null, false, aplicar);
    expect(api.tickRun).toHaveBeenCalledTimes(1);
    iniciar('nova');
    runs.enfileirar({ type: 'drift', amount: 5 });
    antigo.next(TICK_RESULT);
    antigo.error({ error: { codigo: 'RUN_INATIVA' } });
    expect(runs.idAtual).toBe('nova');
    expect(runs.pendenteCash).toBe(5);
    expect(aplicar).not.toHaveBeenCalled();

    runs.tick(5, 0, 0, null, null, false, aplicar);
    expect(api.tickRun.calls.mostRecent().args[0]).toBe('nova');
    expect(api.tickRun.calls.mostRecent().args[1].events).toEqual([{ type: 'drift', amount: 5 }]);
    expect(runs.pendenteCash).toBe(0);
    expect(aplicar).toHaveBeenCalledOnceWith(TICK_RESULT);
  });

  it('hides the previous account run and prevents its queued events from being sent', async () => {
    iniciar('run');
    runs.enfileirar({ type: 'drift', amount: 6 });
    auth.usuario = () => ({ id: 'another-account' });
    expect(runs.idAtual).toBeNull();
    expect(runs.pendenteCash).toBe(0);
    runs.tick(5, 0, 0, null, null, false, () => undefined);
    expect(await runs.encerrar('quit')).toBeNull();
    expect(api.tickRun).not.toHaveBeenCalled();
    expect(api.endRun).not.toHaveBeenCalled();
  });

  it('clears the current queue when the server closes the current run', () => {
    const tick = new Subject<ApiRunTickResponse>();
    api.tickRun.and.returnValue(tick);
    iniciar('run');
    runs.enfileirar({ type: 'drift', amount: 6 });
    runs.tick(5, 0, 0, null, null, false, () => undefined);
    tick.error({ error: { codigo: 'RUN_INATIVA' } });
    expect(runs.idAtual).toBeNull();
    expect(runs.pendenteCash).toBe(0);
  });

  it('drops old settlement results after a new run accumulates pending events', async () => {
    const encerramento = new Subject<ApiRunEndResponse>();
    const aplicar = jasmine.createSpy('aplicar encerramento');
    api.endRun.and.returnValue(encerramento);
    iniciar('antiga');
    const resultado = runs.encerrar('quit', undefined, undefined, null, null, false, false, aplicar);
    iniciar('nova');
    runs.enfileirar({ type: 'drift', amount: 12 });
    encerramento.next(END_RESULT);
    encerramento.complete();
    expect(await resultado).toBeNull();
    expect(aplicar).not.toHaveBeenCalled();
    expect(runs.idAtual).toBe('nova');
    expect(runs.pendenteCash).toBe(12);
  });

  it('ignores a tick after closing starts but still returns the current settlement', async () => {
    const tick = new Subject<ApiRunTickResponse>();
    const encerramento = new Subject<ApiRunEndResponse>();
    const aplicar = jasmine.createSpy('aplicar');
    const aplicarEncerramento = jasmine.createSpy('aplicar encerramento');
    api.tickRun.and.returnValue(tick);
    api.endRun.and.returnValue(encerramento);
    iniciar('run');
    runs.tick(5, 0, 0, null, null, false, aplicar);
    const resultado = runs.encerrar('quit', undefined, undefined, null, null, false, false, aplicarEncerramento);
    expect(await runs.encerrar('quit')).toBeNull();
    tick.next(TICK_RESULT);
    encerramento.next(END_RESULT);
    encerramento.complete();
    expect(aplicar).not.toHaveBeenCalled();
    expect(await resultado).toEqual(END_RESULT);
    expect(aplicarEncerramento).toHaveBeenCalledOnceWith(END_RESULT);
    expect(api.endRun.calls.count()).toBe(1);
  });

  it('sends police transitions immediately and includes the flag in the final tick', async () => {
    api.tickRun.and.returnValue(of(TICK_RESULT));
    api.endRun.and.returnValue(of(END_RESULT));
    iniciar('run');
    runs.tick(0.01, 0, 0, null, null, false, () => undefined, true);
    expect(api.tickRun.calls.mostRecent().args[1].temporaryPolice).toBeTrue();
    runs.tick(0.01, 0, 0, null, 'sedan', false, () => undefined, false);
    expect(api.tickRun.calls.count()).toBe(2);
    expect(api.tickRun.calls.mostRecent().args[1].temporaryPolice).toBeUndefined();
    expect(await runs.encerrar('PRESO', 10, 20, null, null, false, true)).toEqual(END_RESULT);
    expect(api.endRun.calls.mostRecent().args[1].temporaryPolice).toBeTrue();
  });
});
