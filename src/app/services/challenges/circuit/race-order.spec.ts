import { RaceOrder } from './race-order';
import type { RacerView } from './race-room.service';
import { RivalMotion, decodePose, encodePose, type RacePose } from './rival-motion';

const racer = (seat: number, patch: Partial<RacerView> = {}): RacerView =>
  ({ seat, name: 'P' + seat, carId: 'bavarian', slot: seat, laps: 0, time: 0, best: null, invalid: 0, done: false, out: false, ...patch });

describe('Race order', () => {
  const seats = (order: RaceOrder, racers: RacerView[], clock = 0) => order.rank(racers, clock).map(({ racer, gap, lapped }) => [racer.seat, gap, lapped]);

  it('lines cars up by grid slot, then by metres, without gaps to marks passed on the grid', () => {
    const order = new RaceOrder(1000), racers = [racer(1), racer(0), racer(2)];
    expect(seats(order, racers).map(([seat]) => seat)).toEqual([0, 1, 2]);
    order.progress(0, 52, 0);
    order.progress(2, -4, 0);
    order.progress(2, 1, 1000);
    expect(seats(order, racers)).toEqual([[0, null, 0], [2, null, 0], [1, null, 0]]);
  });

  it('measures each gap at the last mark both cars passed', () => {
    const order = new RaceOrder(1000), racers = [racer(1), racer(0), racer(2)];
    for (const seat of [0, 1, 2]) order.progress(seat, -1, 0);
    for (let m = 0; m <= 600; m += 10) order.progress(2, m, m * 20);
    for (let m = 0; m <= 420; m += 10) order.progress(0, m, 1500 + m * 20);
    for (let m = 0; m <= 300; m += 10) order.progress(1, m, m * 40);
    expect(seats(order, racers)).toEqual([[2, null, 0], [0, 1500, 0], [1, 6000, 0]]);
    expect(seats(order, racers, 17_000)).withContext('stopped short of 350 m').toEqual([[2, null, 0], [0, 8000, 0], [1, 10_000, 0]]);
  });

  it('counts whole laps down, keeps finished cars by time and leaves quitters last', () => {
    const order = new RaceOrder(1000);
    order.progress(0, 2500, 50_000);
    order.progress(1, 1400, 50_000);
    order.progress(2, 2900, 50_000);
    expect(seats(order, [racer(0), racer(1), racer(2, { out: true })])).toEqual([[0, null, 0], [1, null, 1], [2, null, 0]]);
    const done = [racer(1, { laps: 3, time: 61_000, done: true }), racer(0, { laps: 3, time: 60_000, done: true })];
    expect(seats(order, done)).toEqual([[0, null, 0], [1, 1000, 0]]);
  });
});

describe('Rival motion', () => {
  const pose = (clock: number, patch: Partial<RacePose> = {}): RacePose =>
    ({ clock, distance: clock / 25, x: 1800 + clock / 25, z: 900, vx: 40, vz: 0, angle: Math.PI / 2, steer: .2, ...patch });

  it('survives the trip through the server and refuses foreign frames', () => {
    const sent = pose(123_456, { angle: -3.1, distance: -6.5, vz: -3 });
    const frame = new Uint8Array(29);
    frame[0] = 5;
    frame.set(new Uint8Array(encodePose(sent)), 1);
    const { seat, pose: got } = decodePose(frame.buffer)!;
    expect(seat).toBe(5);
    for (const key of Object.keys(sent) as (keyof RacePose)[]) expect(got[key]).withContext(key).toBeCloseTo(sent[key], 2);
    expect(decodePose(frame.slice(1).buffer)).toBeNull();
    new DataView(frame.buffer).setFloat32(9, NaN, true);
    expect(decodePose(frame.buffer)).toBeNull();
  });

  it('carries a late car to the present, without jumps when poses arrive', () => {
    const rival = new RivalMotion({ x: 1800, z: 900, angle: Math.PI / 2 });
    expect(rival.step(-500, 1 / 60)).toBeTrue();
    expect(rival.x).toBe(1800);
    let worst = 0, last = 0;
    for (let clock = 0; clock <= 4000; clock += 1000 / 60) {
      const sent = Math.floor((clock - 200) / 66) * 66;
      if (sent >= 0) rival.receive(pose(sent));
      rival.step(clock, 1 / 60);
      if (clock > 1000) {
        worst = Math.max(worst, Math.abs(rival.x - (1800 + clock / 25)));
        expect(rival.x - last).toBeLessThan(1);
      }
      last = rival.x;
    }
    expect(worst).toBeLessThan(.1);
    expect(rival.step(5000, 1 / 60)).toBeTrue();
    expect(rival.x).toBeLessThan(1800 + 5000 / 25);
    expect(rival.step(7000, 1 / 60)).toBeFalse();
  });

  it('follows a bend instead of leaving on the tangent', () => {
    const turn = .5, radius = 40 / turn, at = (clock: number): RacePose => {
      const angle = turn * clock / 1000;
      return pose(clock, { x: radius * (1 - Math.cos(angle)), z: radius * Math.sin(angle), vx: 40 * Math.sin(angle), vz: 40 * Math.cos(angle), angle });
    };
    const rival = new RivalMotion(at(0));
    for (let clock = 0; clock <= 2000; clock += 66) rival.receive(at(clock));
    rival.step(2280, 1);
    const real = at(2280);
    expect(Math.hypot(rival.x - real.x, rival.z - real.z)).toBeLessThan(.3);
  });
});
