import { signal } from '@angular/core';
import type { Vehicle } from '../../models/vehicle';
import type { GameStateService, GpsPoint } from '../game-state.service';
import { BUS_STOPS } from '../places/campos-town/bus-line';
import type { Boarding, Queue } from '../places/campos-town/town-passengers';
import type { RideReceipt, StreetWorldAuthority } from './street-world-authority';

const RADIUS_M = 9;
const SHELTER_M = 11;
const STOPPED_MPS = 1;
const DWELL_S = .8;
const CHARS_PER_S = 38;
const LINE_HOLD_S = 1.1;

export type RideWanted = 'calm' | 'clear' | 'hot';
export interface RideLine { readonly who: 'player' | 'rider'; readonly text: string }
export interface RideDialog { readonly lines: readonly RideLine[]; readonly rider: number; readonly index: number; readonly shown: string }

const ASK = ['Pra onde vai?', 'E aí, pra onde?', 'Bora? Pra onde vai?'];
const CALM = ['Vou na {street}. Sem pressa, viu?', 'Me deixa na {street}, por favor.', '{street}. Vou curtir a viagem.'];
const RUSH = ['{street}! Tenho {s} segundos, pisa!', 'Tô atrasado! {street} em {s} s!', 'Corre pra {street}, {s} segundos no máximo!'];
const ACCEPT = ['Entra aí.', 'Sobe aí, segura firme.', 'Fechou, entra.'];
const THANKS = ['Valeu pela carona!', 'Chegamos! Valeu, piloto.', 'Que viagem! Obrigado.'];
const LATE = ['Atrasei, mas valeu...', 'Chegou tarde, hein. Toma aí.'];
const REFUSE = ['Valeu, mas vou de ônibus.', 'Não, obrigado. Tô esperando a linha.'];

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

export class RideOffer implements Boarding {
  readonly hint = signal('');
  readonly dialog = signal<RideDialog | null>(null);
  readonly trip = signal<{ readonly street: string; readonly deadlineS: number | null } | null>(null);
  readonly timeLeft = signal<number | null>(null);
  readonly door = [0.2, 1.1] as const;
  readonly riders = 1;
  readonly lastServed = -1;
  readonly boardingStop = -1;
  private phase: 'idle' | 'hailing' | 'boarding' | 'riding' | 'arriving' | 'confirming' = 'idle';
  private run: string | null = null;
  private car: Vehicle | null = null;
  private here: Queue | null = null;
  private from: Queue | null = null;
  private to = -1;
  private wait = 0;
  private boardT = 0;
  private rideT = 0;
  private scan = 0;
  private lines: RideLine[] = [];
  private rider = 0;
  private talkT = 0;
  private target: GpsPoint | null = null;
  private generation = 0;

  get queue(): Queue | null { return this.phase === 'boarding' ? this.from : null; }
  get taken(): Queue | null { return this.phase === 'boarding' ? null : this.from; }
  get boardingSeconds(): number { return this.boardT; }
  get active(): boolean { return this.phase !== 'idle'; }

  constructor(private readonly state: GameStateService,
    private readonly authority: Pick<StreetWorldAuthority, 'serveRide'>,
    private readonly wanted: () => RideWanted,
    private readonly shelters: (x: number, z: number, radius: number) => Queue | null) {}

  owns(target: GpsPoint): boolean { return this.target === target; }

  honk(): void {
    if (this.phase !== 'idle' || !this.here || !this.car || this.car.groundSpeed() > STOPPED_MPS) return;
    if (!this.run) {
      this.state.toast('ENTRE NA SUA CONTA PARA DAR CARONA');
      return;
    }
    this.phase = 'hailing';
    this.wait = 0;
    this.talk([{ who: 'player', text: pick(ASK) }], Math.floor(Math.random() * 6));
  }

  /** Retorna true enquanto o servidor precisa de amostras paradas no ponto. */
  update(run: string | null, car: Vehicle | null, active: boolean, dt: number): boolean {
    if (this.run !== run || (this.phase !== 'idle' && car !== this.car)) {
      if (this.phase !== 'idle' && this.phase !== 'hailing') this.state.toast('CARONA CANCELADA', '#ffc23d');
      this.reset();
      this.run = run;
    }
    this.car = car;
    this.tickTalk(dt);
    if (!car || !active) {
      if (this.phase === 'idle') this.hint.set('');
      return false;
    }
    if (this.phase === 'idle') {
      if ((this.scan -= dt) > 0) return false;
      this.scan = .25;
      this.here = this.shelters(car.pos.x, car.pos.y, SHELTER_M);
      this.hint.set(this.here && car.groundSpeed() <= STOPPED_MPS ? 'H buzina · oferecer carona' : '');
      return false;
    }
    if (this.phase === 'hailing') return this.dwell(car, dt, () => this.pickup());
    if (this.phase === 'boarding') {
      this.boardT += dt;
      if (this.boardT > 3.2) this.phase = 'riding';
    }
    this.rideT += dt;
    const deadline = this.trip()?.deadlineS ?? null;
    if (deadline !== null) this.timeLeft.set(Math.max(0, Math.ceil(deadline - this.rideT)));
    if (this.phase === 'riding' || this.phase === 'arriving') {
      const stop = BUS_STOPS[this.to];
      const near = Math.hypot(stop.x - car.pos.x, stop.z - car.pos.y) < RADIUS_M && Math.abs(stop.y - car.roadY) < 2.5;
      if (!near) {
        this.phase = 'riding';
        this.wait = 0;
        this.hint.set(`Leve o passageiro · ${stop.street ?? stop.name}`);
        return false;
      }
      this.phase = 'arriving';
      return this.dwell(car, dt, () => this.dropoff());
    }
    return this.phase === 'confirming';
  }

  private dwell(car: Vehicle, dt: number, done: () => void): boolean {
    if (car.groundSpeed() > STOPPED_MPS) {
      this.wait = 0;
      if (this.phase === 'hailing') this.reset();
      else this.hint.set('Pare no ponto');
      return false;
    }
    this.hint.set(this.phase === 'hailing' ? 'Chamando passageiro…' : 'Desembarcando…');
    this.wait += dt;
    if (this.wait >= DWELL_S) done();
    return true;
  }

  private pickup(): void {
    this.phase = 'confirming';
    const generation = this.generation, from = this.here;
    void this.authority.serveRide(-1).then(receipt => {
      if (this.generation !== generation) return;
      if (!receipt?.accepted || receipt.phase !== 'pickup' || !BUS_STOPS[receipt.to]) {
        this.talk([...this.lines, { who: 'rider', text: pick(REFUSE) }], this.rider);
        this.phase = 'idle';
        this.hint.set('');
        return;
      }
      this.board(from, receipt);
    });
  }

  private board(from: Queue | null, receipt: RideReceipt): void {
    const stop = BUS_STOPS[receipt.to], street = stop.street ?? `ponto ${stop.name}`;
    const said = pick(receipt.deadlineS === null ? CALM : RUSH)
      .replace('{street}', street).replace('{s}', String(receipt.deadlineS));
    this.talk([...this.lines, { who: 'rider', text: said }, { who: 'player', text: pick(ACCEPT) }], this.rider);
    this.from = from;
    this.to = receipt.to;
    this.boardT = this.rideT = 0;
    this.phase = 'boarding';
    this.trip.set({ street, deadlineS: receipt.deadlineS });
    this.timeLeft.set(receipt.deadlineS);
    this.state.setStreetGpsTarget({ x: stop.x, z: stop.z });
    this.target = this.state.gpsTarget();
  }

  private dropoff(): void {
    this.phase = 'confirming';
    const generation = this.generation;
    void this.authority.serveRide(this.to).then(receipt => {
      if (this.generation !== generation) return;
      if (!receipt?.accepted || receipt.phase !== 'dropoff') {
        this.phase = 'riding';
        this.wait = 0;
        return;
      }
      this.talk([{ who: 'rider', text: pick(receipt.onTime ? THANKS : LATE) }], this.rider);
      this.state.pushGain(receipt.onTime ? 'CARONA ENTREGUE' : 'CARONA ATRASADA', `+$${(receipt.paidCents / 100).toFixed(2)} NO COFRE`, 'speed');
      const wanted = this.wanted();
      if (wanted === 'clear') this.state.toast('PASSAGEIRO TE ACOBERTOU · PROCURADO ZERADO', '#2ff3ff');
      else if (wanted === 'hot') this.state.toast('POLÍCIA NA COLA · DESPISTE PARA ZERAR', '#ff5a3d');
      this.reset(false);
    });
  }

  private talk(lines: RideLine[], rider: number): void {
    this.lines = lines;
    this.rider = rider;
    this.talkT = 0;
    this.tickTalk(0);
  }

  private tickTalk(dt: number): void {
    if (!this.lines.length) return;
    this.talkT += dt;
    let t = this.talkT;
    for (const [index, line] of this.lines.entries()) {
      const typing = line.text.length / CHARS_PER_S;
      if (t < typing + LINE_HOLD_S || index === this.lines.length - 1) {
        if (t > typing + LINE_HOLD_S * 1.6) break;
        const shown = line.text.slice(0, Math.floor(t * CHARS_PER_S));
        const current = this.dialog();
        if (current?.index !== index || current.shown !== shown || current.lines !== this.lines) {
          this.dialog.set({ lines: this.lines, rider: this.rider, index, shown });
        }
        return;
      }
      t -= typing + LINE_HOLD_S;
    }
    this.lines = [];
    this.dialog.set(null);
  }

  private reset(silence = true): void {
    if (this.target && this.state.gpsTarget() === this.target) this.state.setStreetGpsTarget(null);
    this.generation++;
    this.phase = 'idle';
    this.target = null;
    this.here = this.from = null;
    this.to = -1;
    this.wait = this.boardT = this.rideT = 0;
    this.trip.set(null);
    this.timeLeft.set(null);
    this.hint.set('');
    if (silence) {
      this.lines = [];
      this.dialog.set(null);
    }
  }
}
