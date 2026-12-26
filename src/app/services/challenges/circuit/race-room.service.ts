import { Injectable, computed, inject, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { environment } from '../../../../environments/environment';
import type { RoomCourse } from '../../api/drift-api.service';
import { AuthService } from '../../auth.service';
import { decodePose, encodePose, type RacePose } from './rival-motion';

export const RACE_LAPS = [3, 5, 10, 15] as const;
const PING_MS = 5000;
const FIRST_PINGS = 5;
const RETRY_MS = 2000;
/** The server keeps an absent driver's seat for a minute. */
const GIVE_UP_MS = 60_000;
/** Close codes of the server: a refused token and the same account in another window. */
const CLOSED = { auth: 4001, replaced: 4002 };

/** `time` is the race clock at the end of the last lap. `done` cars took the flag; `out` cars left the race. */
export interface RacerView {
  seat: number; name: string; carId: string; slot: number;
  laps: number; time: number; best: number | null; invalid: number; done: boolean; out: boolean;
}
/** Racers come in finishing order. `greenAt` is the server clock at the start and names the race. */
export interface RaceView { greenAt: number; total: number; over: boolean; racers: RacerView[] }
export interface RoomPlayer { seat: number; name: string; carId: string; ready: boolean; away: boolean }
export interface RoomView extends RoomCourse { you: number; host: number; code: string; laps: number; listed: boolean; players: RoomPlayer[]; race: RaceView | null }

type Message = ({ type: 'room' } & RoomView) | { type: 'welcome'; back: boolean } | { type: 'kicked' } | { type: 'pong'; t: number; now: number } | { type: 'error'; message: string };

/** Live connection to a race room. The server owns the room; this only mirrors it and relays car poses. */
@Injectable({ providedIn: 'root' })
export class RaceRoom {
  private readonly auth = inject(AuthService);
  readonly room = signal<RoomView | null>(null);
  readonly connecting = signal(false);
  /** The connection fell with a seat still kept: the race goes on while it comes back. */
  readonly reconnecting = signal(false);
  readonly message = signal('');
  readonly player = computed(() => this.room()?.players.find(({ seat }) => seat === this.room()!.you));
  readonly hosting = computed(() => !!this.room() && this.room()!.host === this.room()!.you);
  readonly racer = computed(() => this.room()?.race?.racers.find(({ seat }) => seat === this.room()!.you));
  readonly waiting = computed(() => this.room()?.players.filter(({ seat, ready }) => !ready && seat !== this.room()!.host).length ?? 0);
  readonly underway = computed(() => this.room()?.race?.over === false);
  readonly started = new Subject<RaceView>();
  readonly lost = new Subject<void>();
  readonly poses = new Subject<{ seat: number; pose: RacePose }>();
  private socket?: WebSocket;
  private watch?: ReturnType<typeof setInterval>;
  private retry?: ReturnType<typeof setTimeout>;
  private heard = true;
  private brokenAt = 0;
  private readonly clocks: { delay: number; offset: number }[] = [];
  private raceId = 0;
  private driving = false;

  create(course: RoomCourse, carId: string): void { this.enter({ type: 'create', carId, ...course }); }
  /** `course` tells the server which challenge the player is in. */
  join(code: string, course: RoomCourse, carId: string): void { this.enter({ type: 'join', code, carId, ...course }); }
  choose(course: RoomCourse): void { this.say({ type: 'course', ...course }); }
  ready(ready: boolean): void { this.say({ type: 'ready', ready }); }
  laps(laps: number): void { this.say({ type: 'laps', laps }); }
  listed(listed: boolean): void { this.say({ type: 'listed', listed }); }
  kick(seat: number): void { this.say({ type: 'kick', seat }); }
  start(): void { this.say({ type: 'start' }); }

  /** Offline the server learns it on the way back: this page no longer names the race as its own. */
  out(): void {
    this.driving = false;
    this.say({ type: 'out' });
  }

  car(carId: string): void {
    const player = this.player();
    if (player && player.carId !== carId) this.say({ type: 'car', carId });
  }

  pose(pose: RacePose): void {
    if (this.welcomed) this.socket!.send(encodePose(pose));
  }

  leave(): void {
    this.say({ type: 'leave' });
    this.drop('');
  }

  /** `performance.now()` at the green light, by the best estimate of the server clock. */
  green({ greenAt }: RaceView): number {
    const { offset } = this.clocks.reduce((best, clock) => clock.delay < best.delay ? clock : best);
    return greenAt - offset;
  }

  private enter(first: object): void {
    if (this.connecting()) return;
    if (!this.auth.accessToken) return this.message.set('Entre na sua conta para correr online.');
    this.drop('');
    this.connecting.set(true);
    this.open(first);
  }

  /** Without `first` it claims the seat back. */
  private open(first?: object, refresh = true): void {
    const socket = this.socket = new WebSocket(environment.apiUrl.replace(/^http/, 'ws') + '/race');
    socket.binaryType = 'arraybuffer';
    this.heard = !this.reconnecting();
    clearInterval(this.watch);
    this.watch = setInterval(() => this.check(), PING_MS);
    socket.onopen = () => socket.send(JSON.stringify({ type: 'hello', token: this.auth.accessToken, race: this.driving ? this.raceId : undefined }));
    socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      if (socket !== this.socket) return;
      this.heard = true;
      if (data instanceof ArrayBuffer) {
        const pose = decodePose(data);
        if (pose) this.poses.next(pose);
        return;
      }
      this.receive(JSON.parse(data) as Message, first);
    };
    socket.onclose = ({ code }) => { if (socket === this.socket) void this.closed(code, first, refresh); };
  }

  private async closed(code: number, first: object | undefined, refresh: boolean): Promise<void> {
    const { socket } = this;
    if (code === CLOSED.replaced) return this.end('Sala aberta em outra janela.');
    if (code === CLOSED.auth) {
      // The access token may have expired during the race or while the computer slept.
      const renewed = refresh && await this.auth.tentarRefresh();
      if (socket !== this.socket) return;
      return renewed ? this.open(first, false) : this.end('Entre de novo na sua conta.');
    }
    if (this.room()) this.recover();
    else this.end('Servidor de corridas indisponível.');
  }

  /** A dead network closes nothing: silence since the last ping means the connection is gone. */
  private check(): void {
    if (!this.heard && this.room()) return this.recover();
    this.heard = false;
    this.ping();
  }

  private recover(): void {
    const again = this.reconnecting();
    this.detach();
    if (!again) this.brokenAt = performance.now();
    if (performance.now() - this.brokenAt > GIVE_UP_MS) return this.end('Conexão com a sala perdida.');
    this.reconnecting.set(true);
    this.retry = setTimeout(() => this.open(), again ? RETRY_MS : 0);
  }

  private receive(message: Message, first?: object): void {
    switch (message.type) {
      case 'welcome':
        this.connecting.set(false);
        this.reconnecting.set(false);
        if (first) this.say(first);
        else if (!message.back) return this.end('Você não está mais na sala.');
        this.ping();
        return;
      case 'kicked': return this.end('O dono expulsou você da sala.');
      case 'pong': {
        const now = performance.now(), delay = now - message.t;
        this.clocks.push({ delay, offset: message.now + delay / 2 - now });
        if (this.clocks.length > 12) this.clocks.shift();
        else if (this.clocks.length < FIRST_PINGS) this.ping();
        return;
      }
      case 'error':
        this.message.set(message.message);
        if (!this.room()) this.drop(message.message);
        return;
      case 'room': {
        const { type, ...room } = message, { race } = room, racer = race?.racers.find(({ seat }) => seat === room.you);
        this.message.set('');
        this.room.set(room);
        if (!race || race.over || race.greenAt === this.raceId || !racer || racer.out || racer.done) return;
        this.raceId = race.greenAt;
        this.driving = true;
        this.started.next(race);
      }
    }
  }

  private ping(): void { this.say({ type: 'ping', t: performance.now() }); }

  /** The server drops a page that speaks between its greeting and the welcome. */
  private get welcomed(): boolean {
    return this.socket?.readyState === WebSocket.OPEN && !this.connecting() && !this.reconnecting();
  }

  private say(message: object): void {
    if (this.welcomed) this.socket!.send(JSON.stringify(message));
  }

  private end(message: string): void {
    const inside = !!this.room();
    this.drop(message);
    if (inside) this.lost.next();
  }

  private drop(message: string): void {
    this.detach();
    this.clocks.length = 0;
    this.driving = false;
    this.connecting.set(false);
    this.reconnecting.set(false);
    this.room.set(null);
    this.message.set(message);
  }

  private detach(): void {
    clearInterval(this.watch);
    clearTimeout(this.retry);
    const { socket } = this;
    this.socket = undefined;
    socket?.close();
  }
}
