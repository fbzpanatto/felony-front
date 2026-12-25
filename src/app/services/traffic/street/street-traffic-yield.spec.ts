import { buildStreetGeometry } from '../../../models/organic-street-geometry';
import { generateStreetNetwork } from '../../../models/organic-street-network';
import { Vehicle } from '../../../models/vehicle';
import { buildStreetLaneGraph, RING_RANK, type StreetLaneGraph, type StreetPath } from './lane-graph';
import { MedianRecovery } from './median-recovery';
import { TrafficDrivingService } from './traffic-driving.service';
import { StreetTyres } from '../../game/street-tyres';
import { StreetPopulation } from './street-population';
import { StreetTraffic, YIELD_SIDE, type StreetTrafficDeps } from './street-traffic';

const MAIN_SEEDS = ['00000000000000000000000000000000', '12345678901234567890123456789012', 'deadbeefdeadbeefdeadbeefdeadbeef'];

function graphOf(seed: string): StreetLaneGraph {
  const generated = generateStreetNetwork(seed);
  if (generated.status !== 'ok') throw new Error(`${seed}: ${generated.status}`);
  const geometry = buildStreetGeometry(generated.network);
  if ('status' in geometry) throw new Error(`${seed}: ${geometry.reason}`);
  return buildStreetLaneGraph(generated.network, geometry);
}

describe('street traffic yield side', () => {
  for (const seed of MAIN_SEEDS) {
    it(`shifts away from the opposite lane of the same edge on ${seed}`, () => {
      const { paths } = graphOf(seed);
      const byEdge = new Map<string, number[]>();
      for (const path of paths) if (path.kind === 'lane') (byEdge.get(path.edgeId) ?? byEdge.set(path.edgeId, []).get(path.edgeId)!).push(path.id);
      let pairs = 0;
      for (const ids of byEdge.values()) {
        for (const a of ids) {
          const pa = paths[a]!, k = Math.floor((pa.xs.length - 1) / 2);
          const fx = pa.fx[k]!, fz = pa.fz[k]!;
          for (const b of ids) {
            const pb = paths[b]!;
            if (a === b || pb.fx[0]! * fx + pb.fz[0]! * fz >= 0) continue;
            let near = Infinity, dx = 0, dz = 0;
            for (let j = 0; j < pb.xs.length; j++) {
              const d = Math.hypot(pb.xs[j]! - pa.xs[k]!, pb.zs[j]! - pa.zs[k]!);
              if (d >= near) continue;
              near = d; dx = pb.xs[j]! - pa.xs[k]!; dz = pb.zs[j]! - pa.zs[k]!;
            }
            expect(YIELD_SIDE * (-fz * dx + fx * dz)).withContext(`lane ${a} vs ${b}`).toBeLessThan(0);
            pairs++;
          }
        }
      }
      expect(pairs).toBeGreaterThan(0);
    });
  }
});

describe('street traffic roundabout exits', () => {
  it('reaches its chosen exit before revisiting any ring segment', () => {
    const { paths } = graphOf(MAIN_SEEDS[2]!);
    const population = new StreetPopulation(paths);
    const entries = paths.filter(path => path.merge >= 0);
    expect(entries.length).toBeGreaterThan(0);
    const random = spyOn(Math, 'random');
    const chosen = new Set<number>();
    for (const entry of entries) {
      for (const roll of [0, 0.5, 0.999]) {
        random.and.returnValue(roll);
        const route = { ringExit: -1 };
        const visited = new Set<number>();
        let id = entry.merge;
        while (paths[id]!.ring && !visited.has(id)) {
          visited.add(id);
          id = population.next(id, route);
        }
        expect(paths[id]!.ring).toBeNull();
        expect(id).toBe(route.ringExit);
        expect(paths[paths[id]!.succ[0]!]!.kind).toBe('lane');
        chosen.add(id);
      }
    }
    expect(chosen.size).toBeGreaterThan(1);
  });

  it('waits for space at the chosen exit and claims it when the street clears', () => {
    const graph = graphOf(MAIN_SEEDS[2]!);
    const ring = graph.paths.find(path => path.ring && path.succ.length > 1)!;
    const exit = graph.paths[ring.succ[1]!]!;
    const car = new Vehicle('traffic', 'sedan', 0);
    const state = { path: ring.id, next: exit.id, held: -1, claimed: -1, waitT: 0, forceT: 5, rear: car.halfLen, seq: 0 };
    const traffic = new StreetTraffic({ graph } as StreetTrafficDeps) as unknown as {
      minS: Float64Array;
      gate(t: Vehicle, carState: typeof state, next: StreetPath, remaining: number, brake: number, dt: number): number;
    };
    traffic.minS.fill(Infinity);
    traffic.minS[exit.succ[0]!] = 0;
    expect(traffic.gate(car, state, exit, 1, 4, 1 / 60)).toBeLessThan(Infinity);
    expect(state.next).toBe(exit.id);
    expect(state.claimed).toBe(-1);
    traffic.minS[exit.succ[0]!] = Infinity;
    expect(traffic.gate(car, state, exit, 1, 4, 1 / 60)).toBe(Infinity);
    expect(state.claimed).toBe(exit.id);
  });

  it('resumes the ring path after a detour and smoothly closes the lateral gap', () => {
    const graph = graphOf(MAIN_SEEDS[2]!);
    const ring = graph.paths.find(path => path.ring && path.length > 2)!;
    const car = new Vehicle('traffic', 'sedan', 0x888888);
    car.pos.set(ring.xs[0]! + 3 * ring.fz[0]!, ring.zs[0]! - 3 * ring.fx[0]!);
    car.angle = ring.angle[0]!;
    car.speed = 5;
    const state = {
      path: ring.id, next: ring.succ[0]!, seg: 0, s: 0,
      detour: -3, detourGoal: 0, yieldGoal: 0, passing: null, px: car.pos.x, pz: car.pos.y,
    };
    const driving = new TrafficDrivingService(), tyres = new StreetTyres();
    car.vel.set(5 * ring.fx[0]!, 5 * ring.fz[0]!);
    const gap = () => Math.hypot(car.pos.x - state.px, car.pos.y - state.pz);
    const lateral = () => Math.abs((car.pos.y-ring.zs[0]!) * ring.fx[0]! - (car.pos.x-ring.xs[0]!) * ring.fz[0]!);
    const dt = 1 / 60;
    for (let i = 0; i < 20; i++) {
      state.px = car.pos.x;
      state.pz = car.pos.y;
      const terrain = tyres.step({}, car, dt);
      state.s += driving.step(car, graph.paths, state, 5, dt, terrain);
      expect(gap()).toBeLessThan(.11);
    }
    expect(lateral()).toBeGreaterThan(2);
    expect(lateral()).toBeLessThan(3);
  });

  it('clears a short exit with a legal continuation that has room for the trailer', () => {
    const graph = graphOf(MAIN_SEEDS[2]!);
    const { paths } = graph;
    const truck = new Vehicle('traffic', 'semi', 0x888888);
    const rear = 12.7;
    const length = truck.halfLen + rear;
    const exitLength = (id: number) => paths[paths[id]!.succ[0]!]!.length;
    const departure = paths.find(p => {
      if (p.rank !== RING_RANK || p.ring || p.succ.length !== 1) return false;
      const lane = paths[p.succ[0]!]!;
      return lane.kind === 'lane' && lane.length < 2
        && lane.prefer.some(id => exitLength(id) < length) && lane.prefer.some(id => exitLength(id) >= length);
    })!;
    const lane = paths[departure.succ[0]!]!;
    const blocked = lane.prefer.find(id => exitLength(id) < length)!;
    const clear = lane.prefer.find(id => exitLength(id) >= length)!;
    const initial = { path: lane.id, next: blocked, held: departure.id, claimed: -1, waitT: 0, forceT: 0, seq: 0, rear };
    const traffic = new StreetTraffic({ graph } as StreetTrafficDeps) as unknown as {
      minS: Float64Array;
      gate(t: Vehicle, state: typeof initial, next: StreetPath, remaining: number, brake: number, dt: number): number;
    };
    traffic.minS.fill(Infinity);
    traffic.minS[paths[blocked]!.succ[0]!] = 0;

    const rerouted = { ...initial };
    expect(traffic.gate(truck, rerouted, paths[blocked]!, 0.5, 4, 1 / 60)).toBe(Infinity);
    expect(rerouted.claimed).toBe(clear);

    traffic.minS[paths[clear]!.succ[0]!] = 0;
    const waiting = { ...initial };
    expect(traffic.gate(truck, waiting, paths[blocked]!, 0.5, 4, 1 / 60)).toBeLessThan(Infinity);
    expect(waiting.claimed).toBe(-1);
  });
});

describe('street traffic boxed in behind a stopped car', () => {
  const graph = graphOf(MAIN_SEEDS[2]!);
  const connector = graph.paths.find(p => {
    const next = p.kind === 'connector' && !p.ring ? graph.paths[p.succ[0]!] : undefined;
    return next?.kind === 'lane' && next.length > 60 && p.fx.at(-1)! * next.fx[0]! + p.fz.at(-1)! * next.fz[0]! > 0.98;
  })!;
  const lane = graph.paths[connector.succ[0]!]!;

  function setup(gap: number, follower: boolean) {
    const place = (car: Vehicle, s: number) => {
      car.pos.set(lane.xs[0]! + lane.fx[0]! * s, lane.zs[0]! + lane.fz[0]! * s);
      car.angle = lane.angle[0]!;
      return car;
    };
    const car = place(new Vehicle('traffic', 'sedan', 0), 20);
    const parked = place(new Vehicle('player', 'sedan', 0), 20 + car.halfLen * 2 + gap);
    const behind = place(new Vehicle('traffic', 'sedan', 0), 20 - car.halfLen * 2 - 0.8);
    const neighbors = follower ? [behind] : [];
    const sensors = { neighbors, fillNeighbors: () => undefined };
    const recovery = new MedianRecovery();
    const state = { path: lane.id, next: -1, seg: 0, px: car.pos.x, pz: car.pos.y, rear: car.halfLen, blockedT: 9, passing: null, detourGoal: 0, recovery };
    const traffic = new StreetTraffic({ graph, cars: [], sensors } as unknown as StreetTrafficDeps) as unknown as {
      detourRoom(state: { seg: number; next: number }, path: StreetPath, remaining: number): number;
      planDetour(t: Vehicle, s: typeof state, blocker: Vehicle, fx: number, fz: number, remaining: number, ctx: object): void;
    };
    traffic.planDetour(car, state, parked, lane.fx[0]!, lane.fz[0]!, lane.length - 20, {});
    return { car, traffic, state, neighbors, behind, sensors };
  }

  it('backs up to make room, and stays put while another car is behind it', () => {
    expect(setup(2, false).state.recovery.active).toBeTrue();
    expect(setup(2, true).state.recovery.active).toBeFalse();
    const roomy = setup(12, false).state;
    expect(roomy.recovery.active).toBeFalse();
    expect(roomy.passing).not.toBeNull();
  });

  it('gives up the reverse when a car arrives behind instead of freezing', () => {
    const { car, state, neighbors, behind, sensors } = setup(2, false);
    neighbors.push(behind);
    expect(state.recovery.step(car, lane.fx[0]!, lane.fz[0]!, 1 / 60, sensors as never, {} as never, {} as never)).toBeFalse();
    expect(state.recovery.active).toBeFalse();
  });

  it('may start going around before it has left the junction', () => {
    const { traffic } = setup(12, false);
    expect(traffic.detourRoom({ seg: connector.fx.length - 1, next: lane.id }, connector, 3)).toBe(3 + lane.length);
    expect(traffic.detourRoom({ seg: connector.fx.length - 1, next: -1 }, connector, 3)).toBe(0);
  });
});
