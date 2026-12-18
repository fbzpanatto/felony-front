import { signal } from '@angular/core';
import { minimumRadius } from '../places/campos-town/town-clearance';
import type { Vehicle } from '../../models/vehicle';
import type { GameStateService, GpsPoint } from '../game-state.service';
import { BUS_DWELL_MS, BUS_RADIUS, BUS_STOPS } from '../places/campos-town/bus-line';
import type { StreetWorldAuthority } from './street-world-authority';

const WAIT_MS = BUS_DWELL_MS + 500;

function nearest(bus: Vehicle): number {
  let index = 0, best = Infinity;
  for (const [i, stop] of BUS_STOPS.entries()) {
    const d = (stop.x - bus.pos.x) ** 2 + (stop.z - bus.pos.y) ** 2;
    if (d < best) { best = d; index = i; }
  }
  return index;
}

export class BusDriver {
  private run: string | null = null;
  private index = 0;
  private target: GpsPoint | null = null;
  private waiting = 0;
  private pending = false;
  private paused = false;
  private generation = 0;
  private scan = 0;
  private otherStop = false;
  readonly stop = signal<typeof BUS_STOPS[number] | null>(null);
  readonly onBoard = signal(0);
  readonly leg = signal(0);
  readonly hint = signal('');
  readonly progress = signal(0);
  lastServed = -1;
  get boardingStop(): number { return this.waiting || this.pending ? this.index : -1; }
  get boardingSeconds(): number { return this.pending ? WAIT_MS / 1000 : this.waiting / 1000; }

  constructor(private readonly state: GameStateService,
    private readonly authority: Pick<StreetWorldAuthority, 'serveBusStop'>) {}

  owns(target: GpsPoint): boolean { return this.target === target; }

  select(index: number): void {
    if (!this.run || this.pending || this.onBoard() || !BUS_STOPS[index]) return;
    this.index = index;
    this.paused = false;
    this.guide();
  }

  toggle(): void {
    if (!this.run || this.pending) return;
    const gps = this.state.gpsTarget();
    if (this.paused || !gps || !this.owns(gps)) {
      this.paused = false;
      this.guide();
      return;
    }
    this.paused = true;
    this.interrupt('Linha pausada · J para retomar');
    this.state.setStreetGpsTarget(null);
  }

  private interrupt(hint: string): false {
    this.hint.set(hint);
    this.waiting = 0;
    this.progress.set(0);
    return false;
  }

  update(run: string | null, bus: Vehicle | null, active: boolean, dt: number): boolean {
    if (this.run !== run || !bus) {
      if (this.run !== null) this.reset();
      if (!bus || !run) return false;
      this.run = run;
      this.index = nearest(bus);
      this.stop.set(BUS_STOPS[this.index]);
    }
    if (!run || this.pending || this.paused) return false;
    if (!active) return this.interrupt('');
    const gps = this.state.gpsTarget();
    if (this.target && !gps) this.paused = true;
    if (this.paused || (gps && !this.owns(gps))) return this.interrupt('J para retomar a linha');
    if (!gps) this.guide();
    if (!this.waiting && (this.scan -= dt) <= 0) {
      this.scan = .25;
      const i = nearest(bus), near = BUS_STOPS[i];
      this.otherStop = i !== this.index && i !== this.lastServed && Math.hypot(near.x - bus.pos.x, near.z - bus.pos.y) < 16;
      if (this.otherStop && !this.onBoard() && bus.groundSpeed() < 2) this.select(i);
    }
    const stop = BUS_STOPS[this.index];
    const distance = Math.hypot(stop.x - bus.pos.x, stop.z - bus.pos.y);
    if (distance > BUS_RADIUS || Math.abs(stop.y - bus.roadY) > 2.5) {
      if (this.otherStop && this.onBoard()) return this.interrupt('Outro ponto · siga o GPS');
      return this.interrupt(distance < 25 ? 'Encoste na marca do GPS' :
        this.onBoard() ? 'Leve os passageiros ao destino' : 'Pare em qualquer ponto · M mapa');
    }
    if (Math.cos(bus.angle - stop.heading) < .78) return this.interrupt('Vire o ônibus · porta para a calçada');
    if (bus.groundSpeed() > .2) return this.interrupt('Pare o ônibus');
    this.hint.set(this.onBoard() ? 'Desembarque e embarque' : 'Embarcando passageiros');
    this.waiting += dt * 1000;
    this.progress.set(Math.min(100, Math.floor(this.waiting * 100 / WAIT_MS)));
    if (this.waiting >= WAIT_MS) {
      this.pending = true;
      this.waiting = 0;
      this.hint.set('Confirmando parada…');
      void this.confirm(this.generation);
    }
    return true;
  }

  private reset(): void {
    if (this.target && this.state.gpsTarget() === this.target) this.state.setStreetGpsTarget(null);
    this.generation++;
    this.lastServed = -1;
    this.run = null;
    this.target = null;
    this.paused = this.pending = false;
    this.scan = 0;
    this.otherStop = false;
    this.stop.set(null);
    this.onBoard.set(0);
    this.leg.set(0);
    this.interrupt('');
  }

  private guide(): void {
    const stop = BUS_STOPS[this.index];
    this.interrupt('');
    this.stop.set(stop);
    this.state.setStreetGpsTarget({ ...stop, minimumTurnRadius: this.onBoard() && stop.wide ? minimumRadius('bus') : undefined });
    this.target = this.state.gpsTarget();
    this.state.toast(`LINHA ${stop.line.toUpperCase()} · ${stop.name.toUpperCase()}`);
  }

  private async confirm(generation: number): Promise<void> {
    const receipt = await this.authority.serveBusStop(this.index);
    if (this.generation !== generation) return;
    this.pending = false;
    this.interrupt('');
    if (!receipt || !BUS_STOPS[receipt.next] || (!receipt.accepted && receipt.next === this.index)) {
      this.state.toast('PARADA NÃO CONFIRMADA · AGUARDE NO PONTO', '#ffc23d');
      return;
    }
    this.lastServed = receipt.accepted ? this.index : -1;
    this.otherStop = false;
    this.index = receipt.next;
    this.onBoard.set(receipt.onBoard);
    this.leg.set(receipt.leg);
    this.stop.set(BUS_STOPS[this.index]);
    if (receipt.accepted && receipt.passengers) {
      const label = receipt.completed ? 'VOLTA COMPLETA' : `${receipt.passengers} DESEMBARCARAM`;
      this.state.pushGain(label, `+$${(receipt.paidCents / 100).toFixed(2)} NO COFRE`, 'speed');
    }
    if (this.state.gpsTarget() === this.target) this.guide();
  }
}
