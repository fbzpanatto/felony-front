import { Vehicle } from '../../../models/vehicle';
import { PoliceYield } from '../police-yield';
import type { StreetPath } from './lane-graph';
import type { StreetTrafficDeps } from './street-traffic';

function scenario() {
  const civil = new Vehicle('traffic', 'sedan', 0);
  const cop = new Vehicle('police', 'interceptor', 0);
  civil.cruise = civil.speed = 12;
  civil.vel.set(12, 0);
  civil.temper = 0;
  cop.pursuing = true;
  cop.angle = Math.PI / 2;
  cop.vel.set(22, 0);
  cop.pos.set(-20, 0);
  const path = {
    kind: 'lane', level: 0, length: 100, ring: null,
    xs: Float64Array.of(-30, 70), zs: Float64Array.of(0, 0), cum: Float64Array.of(0, 100),
    fx: Float64Array.of(1), fz: Float64Array.of(0),
  } as StreetPath;
  const state = {
    seg: 0, s: 30, nextCurbScan: 0, curbTarget: 0, yieldGoal: 0, red: false,
    held: -1, claimed: -1, recovery: { active: false }, detourGoal: 0, passing: null as Vehicle | null,
  };
  const city: StreetTrafficDeps['city'] = { isOnRoad: () => true, collideBuildings: () => null };
  const cars = [civil, cop];
  const ctx = {
    heat: 5, time: 0,
    forEachVehicleInto: (_x: number, _z: number, out: Vehicle[]) => { out.push(...cars); },
  };
  const driver = new PoliceYield();
  function step(frames = 1): number {
    let limit = Infinity;
    for (let i = 0; i < frames; i++) {
      limit = driver.step(civil, state, path, ctx, city, 1 / 60);
      ctx.time += 1 / 60;
    }
    return limit;
  }
  return { civil, cop, cars, state, path, ctx, city, step };
}

describe('civilian response to a pursuit', () => {
  it('steers progressively to the right, then releases once the police car clears', () => {
    const { civil, cop, state, step } = scenario();
    expect(step()).toBeLessThan(civil.cruise);
    expect(state.yieldGoal).toBeGreaterThan(0);
    expect(state.yieldGoal).toBeLessThan(0.05);
    step(60);
    const shift = state.yieldGoal;
    expect(shift).toBeGreaterThan(0.5);
    civil.pos.y = shift;
    cop.pos.set(1, -1.3);
    step(20);
    expect(state.yieldGoal).toBeCloseTo(shift);
    cop.pos.set(12, 0);
    expect(step(80)).toBe(Infinity);
    expect(state.yieldGoal).toBe(0);
  });

  it('checks the outside edge ahead and does not brake into a blocked shoulder', () => {
    const { city, state, civil, step } = scenario();
    const edge = civil.spec.wid / 2 + 1;
    city.isOnRoad = (x, z) => x < 5 || z <= edge;
    step(60);
    expect(state.yieldGoal).toBeGreaterThan(0);
    expect(state.yieldGoal).toBeLessThanOrEqual(0.6);
    city.collideBuildings = (p, r, n) => p.y + r > edge - 0.6 ? n : null;
    expect(step(60)).toBe(Infinity);
    expect(state.yieldGoal).toBe(0);
  });

  it('leaves room for traffic or the player catching up on the right', () => {
    const { cars, state, step } = scenario();
    const player = new Vehicle('player', 'sedan', 0);
    player.pos.set(-9, 2.5);
    player.vel.set(26, 0);
    cars.push(player);
    expect(step(60)).toBe(Infinity);
    expect(state.yieldGoal).toBe(0);
  });

  it('ignores other levels, patrols, roadblocks, crossing and departing cars', () => {
    const { cop, state, step } = scenario();
    cop.roadY = 6;
    expect(step()).toBe(Infinity);
    cop.roadY = 0;
    cop.pursuing = false;
    expect(step(10)).toBe(Infinity);
    cop.pursuing = true;
    cop.isBlock = true;
    expect(step(10)).toBe(Infinity);
    cop.isBlock = false;
    cop.angle = 0;
    cop.vel.set(0, 15);
    expect(step(10)).toBe(Infinity);
    cop.angle = Math.PI / 2;
    cop.vel.set(20, 0);
    cop.pos.x = 10;
    expect(step(10)).toBe(Infinity);
    expect(state.yieldGoal).toBe(0);
  });

  it('responds to a queued pursuing car and to approaching oncoming police', () => {
    const { cop, step } = scenario();
    cop.pos.x = -7;
    cop.vel.set(0, 0);
    expect(step()).toBeLessThan(Infinity);
    cop.pos.set(18, -5);
    cop.angle = -Math.PI / 2;
    cop.vel.set(-18, 0);
    expect(step(15)).toBeLessThan(Infinity);
  });

  it('defers to junctions, detours, recovery and bulldozer impacts', () => {
    const { path, civil, state, step } = scenario();
    state.s = path.length - 6;
    expect(step()).toBe(Infinity);
    state.s = 30;
    state.held = 1;
    expect(step()).toBe(Infinity);
    state.held = -1;
    state.detourGoal = -2;
    expect(step()).toBe(Infinity);
    state.detourGoal = 0;
    state.recovery.active = true;
    expect(step()).toBe(Infinity);
    state.recovery.active = false;
    civil.receivingShove = true;
    expect(step()).toBe(Infinity);
    expect(state.yieldGoal).toBe(0);
  });

  it('skips idle traffic scans and caches measurements during a pursuit', () => {
    const { ctx, step } = scenario();
    const scan = spyOn(ctx, 'forEachVehicleInto').and.callThrough();
    ctx.heat = 0;
    step(60);
    expect(scan).not.toHaveBeenCalled();
    ctx.heat = 5;
    step(60);
    expect(scan.calls.count()).toBeLessThan(10);
    expect(scan.calls.count()).toBeGreaterThan(1);
  });
});
