import { playerBrake } from '../../../models/player-brake';
import type { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DriftApiService, type LapBody } from '../../api/drift-api.service';
import { AuthService } from '../../auth.service';
import { RANK_LIMIT_MS } from '../course';
import type { Allocation } from '../drift-build';
import { raceTime } from '../drift-ranking';
import type { Throttle } from '../drift-run';

const RETRY_MS = 5000;

/** Sends every finished lap in order, valid or not: the server drives the same car on from the lap before. */
@Injectable({ providedIn: 'root' })
export class LapRanking {
  private readonly auth = inject(AuthService);
  private readonly api = inject(DriftApiService);
  readonly loggedIn = this.auth.autenticado;
  readonly message = signal('');
  readonly revision = signal(0);
  /** True once the server can no longer follow this session. */
  readonly stopped = signal(false);
  private readonly queue: { owner: string; body: LapBody }[] = [];
  private owner?: string;
  private lap?: LapBody;
  private ticks = 0;
  private sending = false;

  start(carId: string, levels: Allocation, throttle: Throttle, race?: number): void {
    this.owner = this.auth.usuario()?.id;
    this.ticks = 0;
    this.stopped.set(false);
    this.lap = this.owner ? { track: 'interlagos', direction: 'down', carId, levels, throttle, race, session: crypto.randomUUID(), lap: 1, inputs: '' } : undefined;
    this.message.set(this.owner ? '' : 'Sem ranking · entre na sua conta');
  }

  append(key: string, finished: boolean): void {
    const { lap, owner } = this;
    if (!lap || !owner) return;
    if (playerBrake.share !== 1) return this.stop(lap, 'Sem ranking · freio alterado no painel DEV');
    if (++this.ticks * 1000 / 60 >= RANK_LIMIT_MS) return this.stop(lap, lap.race ? 'Volta com mais de 10 minutos' : 'Mais de 10 minutos · reinicie');
    lap.inputs += key;
    if (!finished) return;
    this.queue.push({ owner, body: lap });
    this.lap = { ...lap, lap: lap.lap + 1, inputs: '' };
    this.ticks = 0;
    void this.send();
  }

  private async send(): Promise<void> {
    if (this.sending) return;
    this.sending = true;
    for (let next = this.queue[0]; next; next = this.queue[0]) {
      const { owner, body } = next;
      if (owner === this.auth.usuario()?.id && !await this.deliver(body)) {
        await new Promise(resolve => setTimeout(resolve, RETRY_MS));
        continue;
      }
      this.queue.shift();
    }
    this.sending = false;
  }

  /** False when the same lap must be sent again. */
  private async deliver(body: LapBody): Promise<boolean> {
    try {
      const { result, best } = await firstValueFrom(this.api.lap(body));
      if (!result) {
        this.say(body, '');
        return true;
      }
      this.revision.update(n => n + 1);
      this.say(body, !best ? 'Fora do top 100'
        : best.timeMs === result.timeMs ? 'Melhor volta salva' : 'Seu recorde ' + raceTime(best.timeMs));
    } catch (error) {
      const { status } = error as HttpErrorResponse;
      if (status === 0 || status === 429 || status >= 500) {
        this.say(body, 'Sem conexão · tentando de novo');
        return false;
      }
      this.stop(body, body.race ? 'Volta recusada pelo servidor' : 'Ranking parado · reinicie');
    }
    return true;
  }

  private say({ session }: LapBody, text: string): void {
    if (this.lap?.session === session) this.message.set(text);
  }

  private stop(body: LapBody, text: string): void {
    if (this.lap?.session !== body.session) return;
    this.message.set(text);
    this.stopped.set(true);
    this.lap = undefined;
  }
}
