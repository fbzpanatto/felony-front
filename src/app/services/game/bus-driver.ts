import { minimumRadius } from '../places/campos-town/town-clearance';
import type { Vehicle } from '../../models/vehicle';
import type { GameStateService, GpsPoint } from '../game-state.service';
import { BUS_DWELL_MS, BUS_RADIUS, CAPIVARI_LINE } from '../places/campos-town/bus-line';
import type { StreetWorldAuthority } from './street-world-authority';

export class BusDriver {
  private run: string | null = null;
  private index = 0;
  private target: GpsPoint | null = null;
  private waiting = 0;
  private pending = false;
  private paused = false;
  private approaching = false;
  private generation = 0;
  lastServed = -1;
  get boardingStop(): number { return this.waiting || this.pending ? this.index : -1; }
  get boardingSeconds(): number { return this.pending ? (BUS_DWELL_MS + 500) / 1000 : this.waiting / 1000; }

  constructor(private readonly state: GameStateService,
    private readonly authority: Pick<StreetWorldAuthority, 'serveBusStop'>) {}

  owns(target: GpsPoint): boolean { return this.target === target; }

  toggle(): void {
    if (!this.run || this.pending) return;
    const gps = this.state.gpsTarget();
    if (this.paused || !gps || !this.owns(gps)) {
      this.paused = false;
      this.guide();
      return;
    }
    this.paused = true;
    this.waiting = 0;
    this.state.setStreetGpsTarget(null);
    this.state.toast('LINHA PAUSADA · J PARA RETOMAR');
  }

  update(run: string | null, bus: Vehicle | null, active: boolean, dt: number): boolean {
    if (this.run !== run || !bus) {
      if (this.run !== null) this.reset();
      if (!bus || !run) return false;
      this.run = run;
    }
    if (!run || !active || this.pending || this.paused) {
      this.waiting = 0;
      return false;
    }
    const gps = this.state.gpsTarget();
    if (this.target && !gps) {
      this.paused = true;
      this.waiting = 0;
      this.state.toast('LINHA PAUSADA · J PARA RETOMAR');
      return false;
    }
    if (gps && !this.owns(gps)) {
      this.waiting = 0;
      return false;
    }
    if (!gps) this.guide();
    const stop = CAPIVARI_LINE[this.index];
    const distance = Math.hypot(stop.x - bus.pos.x, stop.z - bus.pos.y);
    if (distance > 60) this.approaching = false;
    if (distance < 40 && !this.approaching) {
      this.approaching = true;
      this.state.toast('PARE NO PONTO DO GPS POR 3 SEGUNDOS');
    }
    if (distance > BUS_RADIUS || Math.abs(stop.y - bus.roadY) > 2.5 || bus.groundSpeed() > 0.2) {
      this.waiting = 0;
      return false;
    }
    if (!this.waiting) this.state.toast('EMBARQUE · MANTENHA O ÔNIBUS PARADO');
    this.waiting += dt * 1000;
    if (this.waiting >= BUS_DWELL_MS + 500) {
      this.pending = true;
      this.waiting = 0;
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
    this.paused = false;
    this.pending = this.approaching = false;
    this.index = this.waiting = 0;
  }

  private guide(): void {
    const stop = CAPIVARI_LINE[this.index];
    const first = !this.target;
    this.state.setStreetGpsTarget({ ...stop, minimumTurnRadius: minimumRadius('bus') });
    this.target = this.state.gpsTarget();
    if (first) this.state.pushMessage('J PARA PAUSAR', '#2ff3ff', 4, 'LINHA CAPIVARI');
    this.state.toast(`LINHA CAPIVARI · ${this.index + 1}/${CAPIVARI_LINE.length} · ${stop.name.toUpperCase()}`);
  }

  private async confirm(generation: number): Promise<void> {
    const receipt = await this.authority.serveBusStop(this.index);
    if (this.generation !== generation) return;
    this.pending = false;
    if (!receipt || !CAPIVARI_LINE[receipt.next] || (!receipt.accepted && receipt.next === this.index)) {
      this.state.toast('PARADA NÃO CONFIRMADA · AGUARDE NO PONTO', '#ffc23d');
      return;
    }
    if (receipt.accepted) this.lastServed = this.index;
    this.index = receipt.next;
    this.approaching = false;
    if (receipt.accepted && receipt.passengers) {
      const label = receipt.completed ? 'VOLTA COMPLETA' : `${receipt.passengers} PASSAGEIROS`;
      this.state.pushGain(label, `+$${(receipt.paidCents / 100).toFixed(2)} NO COFRE`, 'speed');
    }
    if (this.state.gpsTarget() === this.target) this.guide();
  }
}
