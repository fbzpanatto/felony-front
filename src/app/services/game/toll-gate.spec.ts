import { signal } from '@angular/core';
import { CONFIG } from '../../models/constants';
import type { Vehicle } from '../../models/vehicle';
import { LANE_WIDTH } from '../places/real-road/real-road';
import type { Sp070Plaza } from '../places/sp070/sp070-sites';
import type { StreetToll } from './street-world-authority';
import { laneAt, TollGate, tollCrossing, type TollDeps } from './toll-gate';

const plaza = { id: 'sp070-e', c: 'e', lanes: 4, x: 100, z: -200, tx: 0, tz: -1, islands: [{}, {}, {}, {}] } as unknown as Sp070Plaza;

describe('toll crossing', () => {
  it('maps lateral offsets to booth lanes, lane 0 on the left', () => {
    expect(laneAt(1.5 * LANE_WIDTH, 4)).toBe(0);
    expect(laneAt(-1.5 * LANE_WIDTH, 4)).toBe(3);
    expect(laneAt(0.4, 4)).toBe(1);
    expect(laneAt(-0.4, 4)).toBe(2);
    expect(laneAt(2.2 * LANE_WIDTH, 4)).toBeNull();
    expect(laneAt(-2.2 * LANE_WIDTH, 4)).toBeNull();
  });

  it('reports the lane only when the booth line is crossed forward inside the road', () => {
    expect(tollCrossing(-0.2, 0.1, 0.4, plaza)).toBe(1);
    expect(tollCrossing(-3, -1, 0, plaza)).toBeNull();
    expect(tollCrossing(0.5, 1, 0, plaza)).toBeNull();
    expect(tollCrossing(0.1, -0.2, 0, plaza)).toBeNull();
    expect(tollCrossing(null, 0.1, 0, plaza)).toBeNull();
    expect(tollCrossing(-0.2, 0.1, 5 * LANE_WIDTH, plaza)).toBeNull();
  });
});

const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

describe('toll gate', () => {
  interface Rig { gate: TollGate; calls: string[]; heat: number[]; player: Vehicle; cash: ReturnType<typeof signal<number>>; toasts: string[]; wallet: { cash: number; banked: number }; runId: { value: string | null } }

  function rig(answer: StreetToll | null): Rig {
    const calls: string[] = [], heat: number[] = [], toasts: string[] = [];
    const player = { speed: 5, pos: { x: 100, y: -190 } } as unknown as Vehicle;
    const cash = signal(0), wallet = { cash: 100, banked: 0 }, runId = { value: 'run-1' as string | null };
    const sites = { plazas: [plaza] };
    const deps = {
      host: { get player() { return player; }, onFoot: false, state: 'PLAYING' },
      wallet,
      gameState: { hintText: signal(''), hintOpacity: signal(0), cash, toast: (text: string) => { toasts.push(text); } },
      waves: { runToll: () => { heat.push(1); } },
      city: { placeSites: sites, placeTollArms: () => undefined },
      authority: { toll: async (_plaza: string, _pass: string, intent: string) => { calls.push(intent); return answer; } },
      runId: () => runId.value,
      others: () => [],
    } as unknown as TollDeps;
    return { gate: new TollGate(deps), calls, heat, player, cash, toasts, wallet, runId };
  }

  const drive = (r: Rig, speed: number): void => {
    r.player.speed = speed;
    r.gate.update(0.016, 100, -190);
    r.gate.update(0.016, 100, -200.5);
  };

  it('pays slowly, leaves cash to the server reconcile and never raises heat', async () => {
    const r = rig({ outcome: 'paid', cashCents: 7000, priceCents: 3000 });
    drive(r, 4);
    await flush();
    expect(r.calls).toEqual(['pay']);
    expect(r.wallet.cash).toBe(100);
    expect(r.cash()).toBe(0);
    expect(r.heat.length).toBe(0);
  });

  it('runs the barrier fast: heat, a speed penalty and a fire-and-forget run report', async () => {
    const r = rig({ outcome: 'ran', cashCents: 10000, priceCents: 3000 });
    drive(r, 20);
    await flush();
    expect(r.calls).toEqual(['run']);
    expect(r.heat.length).toBe(1);
    expect(r.player.speed).toBeCloseTo(20 * CONFIG.PROP_BREAK_SLOWDOWN, 6);
    expect(r.wallet.cash).toBe(100);
  });

  it('does not charge or heat when the server does not confirm a slow pass', async () => {
    const r = rig(null);
    drive(r, 3);
    await flush();
    expect(r.calls).toEqual(['pay', 'pay']);
    expect(r.wallet.cash).toBe(100);
    expect(r.heat.length).toBe(0);
    expect(r.toasts).toEqual(['Pedágio não confirmado']);
  });

  it('lets guests pass slowly for free and only heats a fast pass', () => {
    const slow = rig(null);
    slow.runId.value = null;
    drive(slow, 3);
    expect(slow.calls).toEqual([]);
    expect(slow.heat.length).toBe(0);
    const fast = rig(null);
    fast.runId.value = null;
    drive(fast, 25);
    expect(fast.calls).toEqual([]);
    expect(fast.heat.length).toBe(1);
  });

  it('re-arms only after leaving the plaza', () => {
    const r = rig({ outcome: 'paid', cashCents: 7000, priceCents: 3000 });
    drive(r, 3);
    r.gate.update(0.016, 100, -195);
    r.gate.update(0.016, 100, -200.5);
    expect(r.calls.length).toBe(1);
    r.gate.update(0.016, 100, -100);
    r.gate.update(0.016, 100, -199);
    r.gate.update(0.016, 100, -201);
    expect(r.calls.length).toBe(2);
  });
});
