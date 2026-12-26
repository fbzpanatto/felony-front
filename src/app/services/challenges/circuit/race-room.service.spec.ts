import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../auth.service';
import { RaceRoom, type RaceView, type RoomView } from './race-room.service';

const LOOP = { track: 'interlagos', direction: 'down' } as const;

class FakeSocket {
  static readonly OPEN = 1;
  static last: FakeSocket;
  readyState = 1;
  readonly sent: { type: string }[] = [];
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  onclose?: (event: { code: number }) => void;
  constructor(readonly url: string) { FakeSocket.last = this; }
  send(data: string): void { this.sent.push(JSON.parse(data)); }
  close(): void { this.readyState = 3; }
  say(message: object): void { this.onmessage!({ data: JSON.stringify(message) }); }
  said(type: string) { return this.sent.filter(message => message.type === type); }
}

describe('Race room connection', () => {
  const real = window.WebSocket;
  beforeEach(() => { window.WebSocket = FakeSocket as never; });
  afterEach(() => {
    TestBed.inject(RaceRoom).leave();
    window.WebSocket = real;
  });

  function setup(accessToken: string | null = 'token') {
    const auth = { accessToken, tentarRefresh: jasmine.createSpy('refresh').and.resolveTo(true) };
    TestBed.configureTestingModule({ providers: [provideExperimentalZonelessChangeDetection(), { provide: AuthService, useValue: auth }] });
    const online = TestBed.inject(RaceRoom), started: RaceView[] = [];
    online.started.subscribe(race => started.push(race));
    return { online, auth, started };
  }
  const room = (race: Partial<RaceView> | null = null): RoomView & { type: 'room' } => ({
    type: 'room', you: 1, host: 0, code: 'ABCDE', ...LOOP, laps: 3, listed: true,
    players: [0, 1].map(seat => ({ seat, name: 'P' + seat, carId: 'bavarian', ready: false, away: false })),
    race: race && { greenAt: 9000, total: 3, over: false, racers: [0, 1].map(seat => (
      { seat, name: 'P' + seat, carId: 'bavarian', slot: seat, laps: 0, time: 0, best: null, invalid: 0, done: false, out: false })), ...race },
  });
  function enter(online: RaceRoom) {
    online.join('ABCDE', LOOP, 'bavarian');
    const socket = FakeSocket.last;
    socket.onopen!();
    socket.say({ type: 'welcome', back: false });
    socket.say(room());
    return socket;
  }

  it('greets with the token, joins after the welcome and starts each race once', () => {
    const { online, started } = setup();
    const socket = enter(online);
    expect(socket.url).toMatch(/^ws.*\/race$/);
    expect(socket.sent.slice(0, 2)).toEqual([{ type: 'hello', token: 'token' }, { type: 'join', code: 'ABCDE', carId: 'bavarian', ...LOOP }] as never);
    expect([online.hosting(), online.waiting(), online.player()?.seat]).toEqual([false, 1, 1]);
    socket.say(room({}));
    socket.say(room({}));
    socket.say(room({ over: true }));
    socket.say(room({ greenAt: 9999, racers: [] }));
    expect(started.map(race => race.greenAt)).toEqual([9000]);
    online.choose({ track: 'haruna', direction: 'up' });
    expect(socket.said('course')).toEqual([{ type: 'course', track: 'haruna', direction: 'up' }] as never);
    online.car('bavarian');
    online.car('muscle');
    expect(socket.said('car').length).toBe(1);
  });

  it('times the green light by the quickest answer of the server clock', () => {
    const { online } = setup(), now = spyOn(performance, 'now').and.returnValue(1000);
    const socket = enter(online);
    now.and.returnValue(1200);
    socket.say({ type: 'pong', t: 1000, now: 51_100 });
    now.and.returnValue(2900);
    socket.say({ type: 'pong', t: 1900, now: 52_100 });
    expect(online.green({ greenAt: 60_000 } as RaceView)).toBe(10_000);
  });

  it('reports a refused code, a lost room and an expired token', async () => {
    const { online, auth } = setup();
    const lost = jasmine.createSpy('lost');
    online.lost.subscribe(lost);
    online.join('ZZZZZ', LOOP, 'bavarian');
    FakeSocket.last.say({ type: 'welcome' });
    FakeSocket.last.say({ type: 'error', message: 'Sala não encontrada.' });
    expect([online.message(), online.connecting(), online.room()]).toEqual(['Sala não encontrada.', false, null]);
    expect(FakeSocket.last.readyState).toBe(3);
    enter(online).say({ type: 'kicked' });
    expect(lost).toHaveBeenCalledTimes(1);
    expect(online.message()).toBe('O dono expulsou você da sala.');
    online.create(LOOP, 'bavarian');
    const refused = FakeSocket.last;
    refused.onclose!({ code: 4001 });
    await Promise.resolve();
    expect(auth.tentarRefresh).toHaveBeenCalledTimes(1);
    expect(FakeSocket.last).not.toBe(refused);
    FakeSocket.last.onclose!({ code: 4001 });
    await Promise.resolve();
    expect(auth.tentarRefresh).toHaveBeenCalledTimes(1);
    expect(online.message()).toBe('Entre de novo na sua conta.');
    expect(lost).toHaveBeenCalledTimes(1);
  });

  describe('after a lost connection', () => {
    beforeEach(() => { jasmine.clock().install().mockDate(); });
    afterEach(() => { jasmine.clock().uninstall(); });

    it('claims the seat back and goes on with the same race', () => {
      const { online, started } = setup(), socket = enter(online), pose = { clock: 0, distance: 0, x: 0, z: 0, vx: 0, vz: 0, angle: 0, steer: 0 };
      socket.say(room({}));
      socket.onclose!({ code: 1006 });
      expect([online.reconnecting(), !!online.room()]).toEqual([true, true]);
      jasmine.clock().tick(1);
      const next = FakeSocket.last;
      expect(next).not.toBe(socket);
      next.onopen!();
      online.pose(pose);
      online.ready(true);
      expect(next.sent).toEqual([{ type: 'hello', token: 'token', race: 9000 }] as never);
      next.say(room({}));
      next.say({ type: 'welcome', back: true });
      expect([online.reconnecting(), online.connecting(), started.length]).toEqual([false, false, 1]);
      online.ready(true);
      expect(next.said('ready').length).toBe(1);
    });

    it('notices a silent network and gives up after a minute', () => {
      const { online } = setup(), socket = enter(online), lost = jasmine.createSpy('lost');
      let now = 0;
      spyOn(performance, 'now').and.callFake(() => now);
      const wait = (ms: number) => { for (let t = 0; t < ms; t += 500) { now += 500; jasmine.clock().tick(500); } };
      online.lost.subscribe(lost);
      wait(5000);
      socket.say({ type: 'pong', t: 0, now: 0 });
      wait(5000);
      expect(online.reconnecting()).toBeFalse();
      wait(5000);
      expect(online.reconnecting()).toBeTrue();
      wait(55_000);
      expect(lost).not.toHaveBeenCalled();
      wait(15_000);
      expect(lost).toHaveBeenCalledTimes(1);
      expect([online.room(), online.message()]).toEqual([null, 'Conexão com a sala perdida.']);
    });

    it('does not name an abandoned race, and leaves when the seat is gone', () => {
      const { online } = setup(), socket = enter(online);
      socket.say(room({}));
      socket.onclose!({ code: 1006 });
      online.out();
      jasmine.clock().tick(1);
      const next = FakeSocket.last;
      next.onopen!();
      expect(next.sent).toEqual([{ type: 'hello', token: 'token' }] as never);
      next.say({ type: 'welcome', back: false });
      expect([online.room(), online.message()]).toEqual([null, 'Você não está mais na sala.']);
    });
  });
});
