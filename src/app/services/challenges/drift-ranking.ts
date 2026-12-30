import { Injectable, inject, signal } from '@angular/core';
import { DriftApiService, type DriftBoard, type DriftBody, type DriftResult } from '../api/drift-api.service';
import { AuthService } from '../auth.service';
import { RACE_LIMIT_MS, RANK_LIMIT_MS } from './course';
import type { Allocation } from './drift-build';
import type { DriftRun } from './drift-run';
import { playerBrake } from '../../models/player-brake';
import { rallyTracks } from './mountain/mountain-tracks';

const RETRY_MS = 2000;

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
  private refused?: () => void;
  /** The server drives every run again with the real brake, so one with another brake can only be refused. */
  private tested = false;

  /** `race` is the green light of an online race; `refused` hears that the server did not accept its run. */
  start(board: DriftBoard, levels: Allocation, run: DriftRun, race?: number, refused?: () => void): void {
    this.owner = this.auth.usuario()?.id;
    this.body = this.owner ? { ...board, levels, throttle: run.throttle, inputs: '', race } : undefined;
    this.refused = refused;
    this.tested = false;
    this.message.set('');
    this.retry.set(false);
  }

  record(key: string, run: DriftRun): void {
    this.append(key, run);
    if (!run.attempt.result || run.attempt.result.reason) return;
    this.finish(run);
  }

  append(key: string, run: DriftRun): void {
    if (run.timeMs >= (this.body?.race ? RACE_LIMIT_MS : RANK_LIMIT_MS)) this.body = undefined;
    this.tested ||= playerBrake.share !== 1;
    if (this.body) this.body.inputs += key;
  }

  finish(run: DriftRun): void {
    if (this.tested) {
      this.message.set('Fora do ranking: freio alterado no painel DEV.');
      this.refused?.();
      return;
    }
    if (run.timeMs >= RANK_LIMIT_MS && !this.body?.race) {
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
        const mark = (r: DriftResult) => (rallyTracks.has(body.track) ? '' : r.score + ' pts em ') + raceTime(r.timeMs);
        this.message.set('Validado · ' + mark(result) + (best ? ' · Melhor no ranking · ' + mark(best) : result.timeMs < RANK_LIMIT_MS ? ' · Fora do top 100' : ' · Fora do ranking'));
      },
      error: (error: { status: number }) => {
        if (this.body !== body) return;
        const again = !error.status || error.status >= 500 || error.status === 429;
        if (body.race && again) {
          this.message.set('Sem conexão · tentando de novo');
          setTimeout(() => { if (this.body === body) this.submit(); }, RETRY_MS);
          return;
        }
        this.refused?.();
        this.retry.set(again);
        this.message.set(this.retry() ? 'Falha ao salvar o resultado.' : 'Corrida não validada pelo servidor.');
      },
    });
  }
}
