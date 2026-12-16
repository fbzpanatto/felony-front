import { TestBed } from '@angular/core/testing';
import { provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { of } from 'rxjs';
import { AuthService } from '../auth.service';
import { DriftApiService } from '../api/drift-api.service';
import { DriftRanking } from './drift-ranking';
import { empty } from './drift-build';
import { DriftRun } from './drift-run';
import { camposRoute } from './mountain/campos-route';
import { VEHICLE_SPECS } from '../../models/constants';
import './mountain/campos-fixture';

describe('Rank admission', () => {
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
    expect(submit).toHaveBeenCalledOnceWith({ ...board, levels: empty, throttle: run.throttle, inputs: 'B' });
  });
});
