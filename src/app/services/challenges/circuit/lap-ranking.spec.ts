import { provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { DriftApiService, type LapBody } from '../../api/drift-api.service';
import { AuthService } from '../../auth.service';
import { empty } from '../drift-build';
import { playerBrake } from '../../../models/player-brake';
import { LapRanking } from './lap-ranking';

describe('Lap ranking', () => {
  beforeEach(() => jasmine.clock().install());
  afterEach(() => jasmine.clock().uninstall());

  async function settle(ms = 0) {
    jasmine.clock().tick(ms);
    for (let i = 0; i < 20; i++) await Promise.resolve();
  }

  function setup(id: string | null = 'me') {
    const usuario = signal(id ? { id } : null);
    const saved = { score: 0, timeMs: 90_000 };
    const lap = jasmine.createSpy<(body: LapBody) => unknown>('lap').and.returnValue(of({ result: saved, best: saved }));
    TestBed.configureTestingModule({ providers: [provideExperimentalZonelessChangeDetection(),
      { provide: AuthService, useValue: { usuario, autenticado: signal(!!id) } },
      { provide: DriftApiService, useValue: { lap } },
    ] });
    const ranking = TestBed.inject(LapRanking);
    ranking.start('bavarian', empty, { linearity: 0, saturation: 100 });
    const sent = () => lap.calls.allArgs().map(([body]) => [body.lap, body.inputs]);
    return { ranking, lap, usuario, sent };
  }

  it('sends each lap once it crosses the line, in one numbered session', async () => {
    const { ranking, lap, sent } = setup();
    for (const [key, finished] of [['A', false], ['B', true], ['C', true], ['D', false]] as const) ranking.append(key, finished);
    await settle();
    expect(sent()).toEqual([[1, 'AB'], [2, 'C']]);
    expect(new Set(lap.calls.allArgs().map(([body]) => body.session)).size).toBe(1);
    expect(ranking.message()).toBe('Melhor volta salva');
    expect(ranking.revision()).toBe(2);
  });

  it('repeats the same lap after a network failure and keeps the next one waiting', async () => {
    const { ranking, lap, sent } = setup();
    lap.and.returnValues(throwError(() => ({ status: 0 })), of({ result: null, best: null }), of({ result: null, best: null }));
    ranking.append('A', true);
    ranking.append('B', true);
    await settle();
    expect(sent()).toEqual([[1, 'A']]);
    await settle(5000);
    expect(sent()).toEqual([[1, 'A'], [1, 'A'], [2, 'B']]);
    expect(ranking.message()).toBe('');
  });

  it('sends nothing once the brake of the DEV panel was changed', async () => {
    const { ranking, lap } = setup();
    playerBrake.share = .7;
    try {
      ranking.append('A', true);
    } finally {
      playerBrake.share = 1;
    }
    ranking.append('B', true);
    await settle();
    expect(lap).not.toHaveBeenCalled();
    expect(ranking.message()).toContain('freio');
  });

  it('stops when the server lost the session, until a restart', async () => {
    const { ranking, lap } = setup();
    lap.and.returnValue(throwError(() => ({ status: 409 })));
    ranking.append('A', true);
    await settle();
    ranking.append('B', true);
    await settle();
    expect(lap).toHaveBeenCalledTimes(1);
    expect(ranking.message()).toBe('Ranking parado · reinicie');
    expect(ranking.stopped()).toBeTrue();
    ranking.start('bavarian', empty, { linearity: 0, saturation: 100 }, 9000);
    expect(ranking.stopped()).toBeFalse();
    ranking.append('C', true);
    await settle();
    expect(lap).toHaveBeenCalledTimes(2);
    expect(lap.calls.mostRecent().args[0].race).toBe(9000);
    expect(ranking.message()).toBe('Volta recusada pelo servidor');
  });

  it('never sends a lap of ten minutes, of a guest or of another account', async () => {
    const { ranking, lap, usuario } = setup();
    for (let i = 0; i < 36_000; i++) ranking.append('A', i === 35_999);
    ranking.start('bavarian', empty, { linearity: 0, saturation: 100 });
    lap.and.returnValue(throwError(() => ({ status: 503 })));
    ranking.append('A', true);
    await settle();
    expect(lap).toHaveBeenCalledTimes(1);
    usuario.set({ id: 'other' });
    await settle(5000);
    expect(lap).toHaveBeenCalledTimes(1);
    usuario.set(null);
    ranking.start('bavarian', empty, { linearity: 0, saturation: 100 });
    ranking.append('A', true);
    await settle();
    expect(lap).toHaveBeenCalledTimes(1);
  });
});
