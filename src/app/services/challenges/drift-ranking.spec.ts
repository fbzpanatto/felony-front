import { TestBed } from '@angular/core/testing';
import { provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { AuthService } from '../auth.service';
import { DriftApiService } from '../api/drift-api.service';
import { DriftRanking } from './drift-ranking';
import { empty } from './drift-build';
import { DriftRun } from './drift-run';
import { camposRoute } from './mountain/campos-route';
import { VEHICLE_SPECS } from '../../models/constants';
import { playerBrake } from '../../models/player-brake';
import './mountain/campos-fixture';

describe('Rank admission', () => {
  it('sends a race run up to fifteen minutes, tries again after a dropped answer and reports a refusal', () => {
    jasmine.clock().install();
    try {
      const result = { score: 1, timeMs: 700_000 };
      const submit = jasmine.createSpy().and.returnValues(throwError(() => ({ status: 503 })), of({ result, best: null }), throwError(() => ({ status: 409 })));
      TestBed.configureTestingModule({ providers: [provideExperimentalZonelessChangeDetection(),
        { provide: AuthService, useValue: { usuario: signal({ id: 'me' }), autenticado: signal(true) } },
        { provide: DriftApiService, useValue: { submit, leaders: () => of([]) } },
      ] });
      const ranking = TestBed.inject(DriftRanking), refused = jasmine.createSpy('refused');
      const board = { carId: 'kanjo', track: 'sp123', direction: 'down' } as const;
      const run = new DriftRun(camposRoute(), 'kanjo', VEHICLE_SPECS.kanjo, { linearity: 0, saturation: 100 });
      run.attempt.result = { value: 1, stars: 0, reason: '' };
      const finish = (ticks: number) => {
        ranking.start(board, empty, run, 77, refused);
        run.ticks = ticks;
        ranking.record('B', run);
      };
      finish(54_000);
      expect(submit).not.toHaveBeenCalled();
      finish(53_999);
      jasmine.clock().tick(2000);
      expect(submit.calls.allArgs().map(([body]) => body.race)).toEqual([77, 77]);
      expect(ranking.message()).toContain('Fora do ranking');
      expect(refused).not.toHaveBeenCalled();
      finish(30_000);
      jasmine.clock().tick(5000);
      expect(refused).toHaveBeenCalledTimes(1);
      expect(submit).toHaveBeenCalledTimes(3);
      playerBrake.share = .7;
      finish(30_000);
      expect(submit).toHaveBeenCalledTimes(3);
      expect(ranking.message()).toContain('freio');
    } finally {
      playerBrake.share = 1;
      jasmine.clock().uninstall();
    }
  });

  it('only sends authenticated finishes strictly below ten minutes, without claimed scores or IDs', () => {
    const usuario = signal<{ id: string } | null>(null);
    const result = { score: 1, timeMs: 599983 };
    const submit = jasmine.createSpy().and.returnValue(of({ result, best: result }));
    TestBed.configureTestingModule({ providers: [provideExperimentalZonelessChangeDetection(),
      { provide: AuthService, useValue: { usuario, autenticado: signal(false) } },
      { provide: DriftApiService, useValue: { submit } },
    ] });
    const ranking = TestBed.inject(DriftRanking);
    const board = { carId: 'kanjo', track: 'sp123', direction: 'down' } as const;
    const run = new DriftRun(camposRoute(), 'kanjo', VEHICLE_SPECS.kanjo, { linearity: 0, saturation: 100 });
    run.attempt.result = { value: 1, stars: 0, reason: '' };
    for (const [id, ticks] of [[null, 35999], ['me', 36000], ['me', 35999]] as const) {
      usuario.set(id ? { id } : null);
      ranking.start(board, empty, run);
      run.ticks = ticks;
      ranking.record('B', run);
    }
    expect(submit).toHaveBeenCalledOnceWith({ ...board, levels: empty, throttle: run.throttle, inputs: 'B', race: undefined });
  });
});
