import type { StreetCop } from './street-cop';
import type { StreetNavigation } from './street-navigation';

type Tactic = 'pit' | 'intercept' | 'box' | 'cover' | 'flank';

export class CopTrace {
  private decisions: Partial<Record<Tactic, string>> = {};

  decision(tactic: Tactic, reason: string): undefined {
    this.decisions[tactic] = reason;
    return undefined;
  }

  takeDecisions(): Partial<Record<Tactic, string>> {
    const snapshot = this.decisions;
    this.decisions = {};
    return snapshot;
  }

  readonly limits: { cause: string; mps: number }[] = [];
  railOffset?: number;
  leader?: { id: string; role: string; gap: number };
  brake = 0;
  steer = 0;
  throttle = 0;
  lastBrake = '';
  route = '';
  cancellation = '';
  private braking = '';
  private previous = '';
  private events: string[] = [];

  constructor(readonly id: number) {}

  begin(): void {
    this.leader = undefined;
    this.railOffset = undefined;
    this.limits.length = 0;
    this.brake = this.steer = this.throttle = 0;
  }

  speed(mps: number, cause: string): void {
    if (this.limits.at(-1)?.mps !== mps) this.limits.push({ cause, mps });
  }

  finish(target: number, wall: number, controls: { brake: number; steer: number; throttle: number }): void {
    this.speed(target, target === wall ? 'barreira' : 'terreno');
    this.brake = controls.brake;
    this.throttle = controls.throttle;
    this.steer = controls.steer;
    if (this.brake > 0) {
      this.lastBrake = this.limits.at(-1)!.cause;
      if (!this.braking || this.braking !== this.lastBrake) this.log('freio · ' + this.lastBrake);
      this.braking = this.lastBrake;
    } else this.braking = '';
  }

  reassess(): void {
    this.log('rota crescente · reavaliar saída');
  }

  cancel(reason: string): void {
    this.cancellation = reason;
    this.log(reason);
  }

  exit(sc: StreetCop, nav: StreetNavigation, proposed: number): void {
    const path = nav.paths[sc.path]!;
    const key = [sc.path, sc.next, nav.field.target, sc.fieldSeq, proposed].join('/');
    if (key === this.previous) return;
    this.previous = key;
    this.route = proposed !== sc.next ? 'saída corrigida' :
      nav.solo && sc.next < 0 && path.succ.length > 1 ? 'aguardando saída' :
      sc.next >= 0 && nav.pilot?.exit(path) === sc.next ? 'trajetória' :
      nav.solo && path.id === nav.field.target && path.succ.length > 1 ? 'manter direção' :
      nav.flank.next(sc, path) === sc.next ? 'flanco' :
      nav.searchSplit?.unit === sc && nav.searchSplit.approach === sc.path ? 'busca dividida' :
      sc.fieldSeq < 0 ? 'preferência local' : sc.path === nav.field.target ? 'previsão' :
      nav.field.next(sc.path) !== sc.next ? 'alternativa de comboio' : 'campo de rota';
    this.log(this.route + ' ' + sc.path + ' → ' + proposed + (proposed === sc.next ? '' : ' → ' + sc.next));
  }

  drain(): string[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  private log(reason: string): void {
    if (this.events.length < 32) this.events.push(reason);
  }
}
