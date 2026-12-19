import { Vehicle } from '../../../models/vehicle';
import { StreetCop } from './street-cop';
import type { StreetNavigation } from './street-navigation';
import type { StreetSense } from './street-sense';
import { PoliceRecorder, preview } from './police-recorder';

describe('DEV police recording', () => {
  const nav = {
    paths: [{ length: 90, succ: Int32Array.of(1) }, { length: 30, succ: Int32Array.of(0) }],
    graph: {}, field: { valid: true, target: 1, targetS: 10, next: () => 0 },
    flank: { next: () => undefined }
  } as unknown as StreetNavigation;

  it('follows the selected exit and rejects disconnected or direct shortcuts', () => {
    const sc = new StreetCop();
    sc.car = new Vehicle('traffic', 'sedan', 0);
    sc.car.speed = 10;
    sc.onRail = true;
    sc.s = 20;
    sc.next = 1;
    expect(preview(sc, nav)).toEqual({ meters: 80, eta: 8, status: 'alvo', ids: [0, 1] });
    sc.next = 0;
    expect(preview(sc, nav).meters).toBeNull();
    sc.direct = true;
    expect(preview(sc, nav).status).toBe('direta');
  });

  it('automatically records all cruisers and their reasons, including nearby traffic once', () => {
    const rec = new PoliceRecorder();
    const player = new Vehicle('player', 'sedan', 0);
    const civilian = new Vehicle('traffic', 'sedan', 0);
    civilian.alive = true;
    const units = ['barreira', 'curva'].map(reason => {
      const sc = new StreetCop();
      sc.car = new Vehicle('police', 'interceptor', 0);
      sc.trace = rec.create();
      sc.trace.cancel(reason);
      sc.trace.decision('pit', reason);
      return sc;
    });
    const ctx = { time: 10, player, heat: 5, playerBaseTop: 38,
      forEachVehicleInto: (_x: number, _z: number, out: Vehicle[]) => out.push(civilian, player) };
    const sense = { anchor: player.pos, anchorAge: 0 } as StreetSense;
    rec.capture(0.01, ctx, units, nav, sense, true, false);
    const first = rec.snapshot().frames[0]!;
    expect(first.units.map(u => u.events)).toEqual([['barreira'], ['curva']]);
    expect(first.units.map(u => u.decisions.pit)).toEqual(['barreira', 'curva']);
    expect(units[0]!.trace!.takeDecisions()).toEqual({});
    expect(first.traffic.map(v => v.id)).toEqual([civilian.id]);
    expect(first.pursuit).toBe(1);
    ctx.heat = 0;
    rec.capture(0.01, ctx, units, nav, sense, false, false);
    for (let i = 0; i < 2500; i++) rec.capture(0.25, ctx, [], nav, sense, false, false);
    ctx.heat = 3;
    rec.capture(0.01, ctx, units, nav, sense, false, false);
    expect(rec.snapshot().frames.map(f => f.pursuit)).toEqual([1,1,2]);
    expect(rec.snapshot().truncated).toBeFalse();
  });

  it('retains independent snapshots across reuse and wraps in time order', () => {
    const rec = new PoliceRecorder();
    const sc = new StreetCop();
    sc.car = new Vehicle('traffic', 'sedan', 0);
    const ctx = { time: 0, player: sc.car, heat: 5, playerBaseTop: 30 };
    const sense = { anchor: sc.car.pos, anchorAge: 0 } as StreetSense;
    sc.trace = rec.create();
    sc.trace.speed(25, 'via');
    sc.trace.finish(5, 5, { brake: 1, steer: 0, throttle: 0 });
    rec.capture(0.01, ctx, [sc], nav, sense, false, false);
    sc.trace.begin();
    sc.trace = rec.create();
    expect(rec.latest!.units[0]!.limits.map(l => l.mps)).toEqual([25, 5]);
    expect(rec.latest!.units[0]!.id).not.toBe(sc.trace.id);
    for (ctx.time = 1; ctx.time <= 2401; ctx.time++) rec.capture(0.25, ctx, [], nav, sense, false, false);
    rec.clearLive();
    const frames = rec.snapshot().frames;
    expect(rec.snapshot().truncated).toBeTrue();
    expect(frames[0]!.time).toBe(2);
    expect(frames.at(-1)!.time).toBe(2401);
    expect(rec.latest).toBeUndefined();
  });
});
