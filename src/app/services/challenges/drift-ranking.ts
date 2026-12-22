import { Injectable, inject, signal } from '@angular/core';
import { DriftApiService, type BoardTrack, type DriftBoard, type DriftBody, type DriftResult } from '../api/drift-api.service';
import { AuthService } from '../auth.service';
import { RANK_LIMIT_MS } from './course';
import type { Allocation } from './drift-build';
import type { DriftRun } from './drift-run';
import { rallyTracks } from './mountain/mountain-tracks';

export function raceTime(ms: number): string {
  const min = Math.floor(ms / 60000);
  return min + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0') + ',' + String(ms % 1000).padStart(3, '0');
}

@Injectable({ providedIn: 'root' })
export class DriftRanking {
  private readonly auth = inject(AuthService);
  private readonly api = inject(DriftApiService);
  readonly loggedIn = this.auth.autenticado;
  readonly message = signal('');
  readonly retry = signal(false);
  readonly revision = signal(0);
  private owner?: string;
  private body?: DriftBody;

  start(board: DriftBoard<BoardTrack>, levels: Allocation, run: DriftRun): void {
    this.owner = this.auth.usuario()?.id;
    this.body = this.owner ? { ...board, levels, throttle: run.throttle, inputs: '' } : undefined;
    this.message.set('');
    this.retry.set(false);
  }

  record(key: string, run: DriftRun): void {
    this.append(key, run);
    if (!run.attempt.result || run.attempt.result.reason) return;
    this.finish(run);
  }

  append(key: string, run: DriftRun): void {
    if (run.timeMs >= RANK_LIMIT_MS) this.body = undefined;
    if (this.body) this.body.inputs += key;
  }

  finish(run: DriftRun): void {
    if (run.timeMs >= RANK_LIMIT_MS) {
      this.message.set('Fora do ranking. Termine em menos de 10 minutos.');
      return;
    }
    this.submit();
  }

  submit(): void {
    const body = this.body;
    this.retry.set(false);
    if (!body || this.owner !== this.auth.usuario()?.id) {
      this.message.set('Sem registro. Entre na sua conta antes de iniciar a prova.');
      return;
    }
    this.message.set('Validando corrida…');
    this.api.submit(body).subscribe({
      next: ({ best, result }) => {
        this.revision.update(n => n + 1);
        if (this.body !== body) return;
        const mark = (r: DriftResult) => (body.track === 'interlagos' || rallyTracks.has(body.track) ? '' : r.score + ' pts em ') + raceTime(r.timeMs);
        this.message.set('Validado · ' + mark(result) + (best ? ' · Melhor no ranking · ' + mark(best) : ' · Fora do top 100'));
      },
      error: (error: { status: number }) => {
        if (this.body !== body) return;
        this.retry.set(!error.status || error.status >= 500 || error.status === 429);
        this.message.set(this.retry() ? 'Falha ao salvar o resultado.' : 'Corrida não validada pelo servidor.');
      },
    });
  }
}
