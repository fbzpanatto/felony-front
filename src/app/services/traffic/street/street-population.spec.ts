import { MountainCamera } from '../../graphics/mountain-camera';
import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { rushFactor } from '../../../models/daytime';
import { Vehicle } from '../../../models/vehicle';
import { STREET_STOP_MARGIN, type StreetSignals } from '../../city/street-signals';
import type { StreetPath, StreetPathKind } from './lane-graph';
import { type PopulationCar, StreetPopulation } from './street-population';
import { firstTrafficStation, trafficAppearance } from './traffic-identity';
import { TrafficDrivingService } from './traffic-driving.service';
import { StreetTyres } from '../../game/street-tyres';
import { civilBudget, StreetTraffic, type StreetTrafficContext, type StreetTrafficDeps } from './street-traffic';

function path(id: number, rank: number, x: number, length: number, kind: StreetPathKind = 'lane', ...next: number[]): StreetPath {
  return {
    id, rank, kind, length, edgeId: String(id), junction: -1, ring: null, merge: -1, ringPrev: -1,
    xs: Float64Array.of(x, x + length), zs: Float64Array.of(0, 0), cum: Float64Array.of(0, length),
    fx: Float64Array.of(1, 1), fz: Float64Array.of(0, 0), angle: Float64Array.of(Math.PI / 2, Math.PI / 2), level: 0, ys: new Float64Array(2),
    speedLimit: 25, terminal: false, deadBound: false, portalBound: false,
    succ: Int32Array.from(next), prefer: Int32Array.from(next), conflicts: new Int32Array(),
    rightOf: new Int32Array(), zoneFrom: new Float64Array(), zoneTo: new Float64Array(),
  };
}

describe('StreetPopulation', () => {
  it('seeds traffic on both Campos streets and the highway', () => {
    const town = { ...path(0, 1, 0, 500), edgeId: 'campos|0' };
    const highway = { ...path(1, 1, 500, 500), edgeId: 'sp070|e|sp123|s0' };
    const population = new StreetPopulation([town, highway], { seed: 'demo', laneKey: id => '13:-133:' + id });
    population.seed(() => 'sedan');
    expect(population.cars.some(car => car.path === 0)).toBeTrue();
    expect(population.cars.some(car => car.path === 1)).toBeTrue();
  });

  it('brings cars that drove away back to the road a camera cut opens, except those just hidden', () => {
    const population = new StreetPopulation([path(0, 0, 0, 1000)], { seed: 'demo', laneKey: () => '0:0:0' });
    const open = (x: number) => x >= 100 && x < 300;
    population.seed(() => 'sedan', 200, 0, 200, 0, x => !open(x));
    const total = population.cars.length;
    expect(total).toBeGreaterThan(1);
    population.time = 100;
    for (const car of population.cars) car.x = 900;
    const hidden = population.cars[0]!;
    hidden.switchedAt = 99;
    population.refill(() => 'sedan', 200, 0, x => !open(x));
    expect(population.cars).toContain(hidden);
    expect(population.cars.filter(car => open(car.x)).length).toBe(total - 1);
  });

  it('seeds each road class by weighted lane length', () => {
    spyOn(Math, 'random').and.returnValue(0.5);
    const population = new StreetPopulation(Array.from({ length: 4 }, (_, id) => path(id, id, id * 4500, 4500)));
    population.seed(() => 'sedan');
    expect([0, 1, 2, 3].map(rank => population.cars.filter(c => c.path === rank).length)).toEqual([25, 45, 90, 150]);
  });

  it('assigns the same roadside fleet to each simulation and retires stolen cars', () => {
    const lane = path(0, 1, 0, 310, 'lane', 0);
    const roster = { seed: 'city', laneKey: () => '0:0:0' };
    const population = new StreetPopulation([lane], roster);
    population.seed(() => 'bus');
    const first = population.cars[0]!;
    expect(first.s).toBeCloseTo(firstTrafficStation(roster.seed, roster.laneKey(), lane.rank));
    expect(first.type).toBe(trafficAppearance(roster.seed, '0:0:0:0').type);
    const other = new StreetPopulation([lane], roster);
    other.seed(() => 'sedan');
    expect(other.cars.map(c => c.identity)).toEqual(population.cars.map(c => c.identity));
    population.retire(first);
    population.advance(0.2, undefined);
    expect(population.cars).not.toContain(first);
  });

  it('caps nearby ghosts at fifty while keeping active vehicles across a change of focus', () => {
    const lane = path(0, 3, 0, 12000, 'lane', 0);
    const population = new StreetPopulation([lane], { seed: 'city', laneKey: () => '0:0:0' });
    population.seed(() => 'sedan', 100, 0);
    expect(population.cars.length).toBe(50);
    const active = population.cars[0]!;
    const vehicle = new Vehicle('traffic', active.type, 0);
    population.promote(active, vehicle);
    population.seed(() => 'sedan', 9000, 0);
    const ghosts = population.cars.filter(c => !c.car);
    expect(ghosts.length).toBe(50);
    expect(ghosts.every(c => Math.abs(c.x - 9000) < 800)).toBeTrue();
    expect(active.car).toBe(vehicle);
    expect(population.cars).toContain(active);
    population.demote(active, 0, 100, 0, 0, 0);
    expect(population.cars.length).toBe(50);
    expect(population.cars).not.toContain(active);
  });

  it('keeps ghosts by the player and past the screen edge, never on screen', () => {
    const population = new StreetPopulation([path(0, 3, 0, 12000)], { seed: 'city', laneKey: () => '0:0:0' });
    population.seed(() => 'sedan', 5000, 0);
    population.seed(() => 'sedan', 5000, 0, 5212, 0, x => x > 5000 && x < 5212);
    const xs = population.cars.map(c => c.x);
    expect(xs.some(x => x > 5000 && x < 5212)).toBeFalse();
    expect(xs.some(x => x >= 5212 && x < 5250)).toBeTrue();
    expect(xs.some(x => x > 4950 && x <= 5000)).toBeTrue();
    expect(xs.length).toBe(50);
  });

  it('holds red traffic at the stop line then moves on green', () => {
    spyOn(Math, 'random').and.returnValue(0.5);
    const population = new StreetPopulation([path(0, 3, 0, 45, 'lane', 1), path(1, 3, 45, 15, 'connector', 0)]);
    const car = new Vehicle('traffic', 'sedan', 0);
    let green = false;
    const demand = jasmine.createSpy('demand');
    const signals = { demand, color: () => green ? 'green' : 'red' } as unknown as StreetSignals;
    population.seed(() => 'sedan');
    const ghost = population.cars[0]!;
    const cruise = ghost.speed;
    population.advance(0.2, signals);
    expect(ghost.speed).toBeGreaterThan(0);
    expect(ghost.speed).toBeLessThan(cruise);
    const approachSpeed = ghost.speed;
    population.advance(0.2, signals);
    expect(ghost.speed).toBeGreaterThan(0);
    expect(ghost.speed).toBeLessThan(approachSpeed);
    for (let i = 0; i < 40; i++) population.advance(0.2, signals);
    expect(ghost.s).toBeCloseTo(45 - car.halfLen - STREET_STOP_MARGIN);
    expect(ghost.speed).toBe(0);
    expect(demand).toHaveBeenCalled();
    green = true;
    population.advance(0.2, signals);
    expect(ghost.speed).toBeGreaterThan(0);
  });

  it('still honors red after entering a short approach in the same step', () => {
    spyOn(Math, 'random').and.returnValue(0.5);
    const population = new StreetPopulation([
      path(0, 3, 0, 45, 'lane', 1), path(1, 3, 45, 1, 'lane', 2), path(2, 3, 46, 20, 'connector', 0),
    ]);
    const car = new Vehicle('traffic', 'sedan', 0);
    const signals = { demand: () => undefined, color: (id: number) => id === 1 ? 'red' : 'green' } as unknown as StreetSignals;
    population.seed(() => 'sedan');
    const ghost = population.cars[0]!;
    population.promote(ghost, car);
    population.demote(ghost, 0, 44, 0, 1, 25);
    population.advance(0.2, signals);
    expect(ghost.path).toBe(1);
    expect(ghost.s).toBe(0);
    expect(ghost.speed).toBe(0);
  });

  it('keeps the logical car and requires five seconds after both switches', () => {
    spyOn(Math, 'random').and.returnValue(0.5);
    const population = new StreetPopulation([path(0, 3, 0, 450, 'lane', 0)]);
    const car = new Vehicle('traffic', 'semi', 0);
    population.seed(() => 'semi');
    const ghost = population.cars[0]!;
    const id = ghost.id;
    population.promote(ghost, car);
    population.advance(4.9, undefined);
    expect(population.switchable(ghost)).toBeFalse();
    population.advance(0.1, undefined);
    expect(population.switchable(ghost)).toBeTrue();
    population.demote(ghost, 0, 120, 0, 0, 8);
    expect(ghost).toEqual(jasmine.objectContaining<Partial<PopulationCar>>({ id, type: 'semi', car: null, x: 120, speed: 8 }));
    population.advance(4.9, undefined);
    expect(population.switchable(ghost)).toBeFalse();
    population.advance(0.11, undefined);
    expect(population.switchable(ghost)).toBeTrue();
  });
});

describe('StreetTraffic signal gate', () => {
  it('scans an open lane once per second and tracks braking between scans', () => {
    const car = new Vehicle('traffic', 'sedan', 0);
    const leader = new Vehicle('traffic', 'sedan', 0);
    const player = new Vehicle('player', 'sedan', 0);
    player.pos.x = 150;
    car.speed = leader.speed = 15;
    leader.pos.x = 30;
    const fillNeighbors = jasmine.createSpy('fillNeighbors');
    const state = { path: 0, s: 0, next: -1, nextRoadScan: 0 };
    const ctx = { time: 0, player, isActiveVehicle: (v: Vehicle) => v === leader };
    leader.mesh = new THREE.Group();
    leader.mesh.visible = false;
    const traffic = new StreetTraffic({
      graph: { paths: [path(0, 3, 0, 300)], junctions: [] },
      sensors: { fillNeighbors, neighbors: [leader] },
    } as unknown as StreetTrafficDeps) as unknown as {
      sensorLimit(t: Vehicle, s: typeof state, ctx: { time: number; player: Vehicle }, fx: number, fz: number, brake: number, tau: number): number;
    };
    const read = () => traffic.sensorLimit(car, state, ctx, 1, 0, 5, 0.6);
    const before = read();
    leader.speed = 0;
    for (let tick = 1; tick < 60; tick++) {
      ctx.time = tick / 60;
      expect(read()).toBeLessThan(before);
    }
    expect(fillNeighbors).toHaveBeenCalledTimes(1);
    ctx.time = 1;
    read();
    expect(fillNeighbors).toHaveBeenCalledTimes(2);
    player.pos.x = 10;
    ctx.time += 1 / 60;
    read();
    expect(fillNeighbors).toHaveBeenCalledTimes(3);
  });

  it('tracks only occupied route sections and reacts to oncoming traffic that enters its corridor', () => {
    const car = new Vehicle('traffic', 'sedan', 0);
    const other = new Vehicle('traffic', 'sedan', 0);
    other.angle = -Math.PI / 2;
    other.pos.set(15, car.spec.wid + 0.4);
    car.speed = 12;
    const paths = [path(0, 3, 0, 100, 'lane', 1), path(1, 3, 100, 10, 'connector', 2),
      path(2, 3, 110, 100), path(3, 3, 0, 100)];
    const traffic = new StreetTraffic({
      graph: { paths, junctions: [] }, sensors: { fillNeighbors: () => undefined, neighbors: [other] },
    } as unknown as StreetTrafficDeps);
    type State = { s: number };
    const sim = traffic as unknown as {
      register(v: Vehicle): State;
      bind(v: Vehicle, state: State, path: number, s: number, seg: number, next: number): void;
      enter(v: Vehicle, state: State, from: StreetPath): void;
      leaderLimit(v: Vehicle, state: State, remaining: number, brake: number, tau: number): number;
      sensorLimit(v: Vehicle, state: State, ctx: StreetTrafficContext, fx: number, fz: number, brake: number, tau: number): number;
    };
    const follower = sim.register(car), rival = sim.register(other);
    sim.bind(car, follower, 0, 90, 0, 1);
    sim.bind(other, rival, 3, 95, 0, -1);
    const ctx = { player: car, time: 0 } as StreetTrafficContext;
    const sense = () => sim.sensorLimit(car, follower, ctx, 1, 0, 5, 0.6);
    const follow = () => sim.leaderLimit(car, follower, 10, 5, 0.6);
    expect(follow()).toBe(Infinity);
    expect(sense()).toBe(Infinity);
    other.pos.y = 0;
    expect(sense()).toBeLessThan(Infinity);
    sim.bind(other, rival, 1, 4, 0, 2);
    expect(follow()).toBeLessThan(Infinity);
    rival.s = 11;
    sim.enter(other, rival, paths[1]!);
    expect(follow()).toBeLessThan(Infinity);
    traffic.drop(other);
    expect(follow()).toBe(Infinity);
  });

  it('brakes with the lamps on and holds a visible sedan at a red light', () => {
    const car = new Vehicle('traffic', 'sedan', 0);
    car.cruise = car.speed = 12;
    car.angle = Math.PI / 2;
    car.pos.set(0,0);
    car.vel.set(12,0);
    car.reaction = 0.6;
    const state = { path: 0, next: 1, s: 0, seg: 0, claimed: -1, held: -1, detourGoal: 0, yieldGoal: 0, passing: null };
    const approach = path(0, 3, 0, 45, 'lane', 1);
    const paths = [approach, path(1, 3, 45, 15, 'connector')];
    const driver = new TrafficDrivingService(), street = new StreetTyres(), city = {};
    const traffic = new StreetTraffic({
      graph: { paths, junctions: [] },
      signals: { demand: () => undefined, color: () => 'red' },
      sensors: { fillNeighbors: () => undefined, neighbors: [] },
    } as unknown as StreetTrafficDeps) as unknown as {
      targetSpeed(t: Vehicle, s: typeof state, dt: number, ctx: StreetTrafficContext): number;
    };
    const ctx = { heat: 0, player: car, time: 0, isActiveVehicle: () => true, forEachVehicle: () => undefined, forEachVehicleInto: () => 0 };
    const stop = approach.length - car.halfLen - STREET_STOP_MARGIN;
    let firstBrake = Infinity;
    let maxDrop = 0;
    for (let i = 0; i < 720; i++) {
      const before = car.speed;
      const target = traffic.targetSpeed(car, state, CONFIG.FIXED_DT, ctx);
      state.s += driver.step(car, paths, state, target, CONFIG.FIXED_DT, street.step(city,car,CONFIG.FIXED_DT));
      street.settle(car,CONFIG.FIXED_DT);
      if (car.braking) firstBrake = Math.min(firstBrake, state.s);
      maxDrop = Math.max(maxDrop, before - car.speed);
    }
    expect(stop - firstBrake).toBeGreaterThan(15);
    expect(maxDrop).toBeLessThanOrEqual(car.spec.brake / 60);
    expect(state.s).toBeCloseTo(stop);
    expect(car.pos.x).toBeCloseTo(stop);
    expect(car.speed).toBeLessThan(0.01);
  });

  it('stops a 31 m/s highway car behind a stopped leader within the braking cap', () => {
    const car = new Vehicle('traffic', 'sedan', 0);
    const leader = new Vehicle('traffic', 'sedan', 0);
    car.cruise = car.speed = 31;
    car.reaction = 0.6;
    const lane = { ...path(0, 3, 0, 400, 'lane', 0), speedLimit: 31 };
    const traffic = new StreetTraffic({
      graph: { paths: [lane], junctions: [] }, inView: () => false,
      sensors: { fillNeighbors: () => undefined, neighbors: [] },
    } as unknown as StreetTrafficDeps) as unknown as {
      register(v: Vehicle): { s: number };
      bind(v: Vehicle, state: { s: number }, path: number, s: number, seg: number, next: number): void;
      targetSpeed(t: Vehicle, s: { s: number }, dt: number, ctx: StreetTrafficContext): number;
    };
    const state = traffic.register(car), rival = traffic.register(leader);
    traffic.bind(car, state, 0, 0, 0, -1);
    traffic.bind(leader, rival, 0, 250, 0, -1);
    const ctx = { heat: 0, player: car, time: 0, isActiveVehicle: () => true, forEachVehicle: () => undefined, forEachVehicleInto: () => 0 } as unknown as StreetTrafficContext;
    const cap = car.spec.brake * 0.75, dt = 1 / 60;
    for (let i = 0; i < 1800; i++) {
      const before = car.speed;
      car.speed = traffic.targetSpeed(car, state, dt, ctx);
      expect(before - car.speed).withContext(`frame ${i}`).toBeLessThanOrEqual(cap * dt + 1e-9);
      state.s += car.speed * dt;
    }
    expect(car.speed).toBeLessThan(0.01);
    expect(250 - leader.halfLen - (state.s + car.halfLen)).toBeGreaterThanOrEqual(0.99);
  });

  for (const approachSpeed of [17, 25]) {
    it(`brakes within the cap for a red light met at ${approachSpeed} m/s`, () => {
      const car = new Vehicle('traffic', 'sedan', 0);
      car.cruise = car.speed = approachSpeed;
      car.reaction = 0.6;
      const state = { path: 0, next: 1, s: 0, seg: 0, claimed: -1, held: -1 };
      const approach = path(0, 3, 0, 150 + car.halfLen + STREET_STOP_MARGIN, 'lane', 1);
      const traffic = new StreetTraffic({
        graph: { paths: [approach, path(1, 3, approach.length, 15, 'connector')], junctions: [] },
        signals: { demand: () => undefined, color: () => 'red' },
        sensors: { fillNeighbors: () => undefined, neighbors: [] },
      } as unknown as StreetTrafficDeps) as unknown as {
        targetSpeed(t: Vehicle, s: typeof state, dt: number, ctx: StreetTrafficContext): number;
      };
      const ctx = { heat: 0, player: car, time: 0, isActiveVehicle: () => true, forEachVehicle: () => undefined, forEachVehicleInto: () => 0 };
      const cap = car.spec.brake * 0.75, dt = 1 / 60, stop = approach.length - car.halfLen - STREET_STOP_MARGIN;
      for (let i = 0; i < 2400; i++) {
        const before = car.speed;
        car.speed = traffic.targetSpeed(car, state, dt, ctx);
        expect(before - car.speed).withContext(`frame ${i}`).toBeLessThanOrEqual(cap * dt + 1e-9);
        state.s += car.speed * dt;
      }
      expect(car.speed).toBeLessThan(0.01);
      expect(state.s).toBeLessThanOrEqual(stop + 0.01);
    });
  }

  it('holds an unclaimed car on a short red approach and lets a committed car clear', () => {
    const approach = path(0, 3, 0, 1, 'lane', 1);
    const connector = path(1, 3, 1, 20, 'connector');
    const car = new Vehicle('traffic', 'sedan', 0);
    let color: 'red' | 'yellow' | 'green' = 'red';
    const signals = { demand: () => undefined, controlsLane: () => true, color: () => color } as unknown as StreetSignals;
    const state = { path: 0, next: 1, claimed: -1, held: -1, waitT: 0, forceT: 0, rear: car.halfLen, red: false, seq: 0 };
    const traffic = new StreetTraffic({
      graph: { paths: [approach, connector], buckets: new Map(), junctions: [] }, signals,
    } as unknown as StreetTrafficDeps) as unknown as {
      gate(t: Vehicle, gateState: typeof state, next: StreetPath, remaining: number, brake: number, dt: number): number;
    };

    expect(traffic.gate(car, state, connector, 0.5, 4, 1 / 60)).toBe(0);
    expect(state.claimed).toBe(-1);
    color = 'green';
    expect(traffic.gate(car, state, connector, 0.5, 4, 1 / 60)).toBe(Infinity);
    expect(state.claimed).toBe(1);
    color = 'yellow';
    car.speed = 8;
    expect(traffic.gate(car, state, connector, car.halfLen + STREET_STOP_MARGIN + 2, 4, 1 / 60)).toBe(Infinity);
    expect(state.claimed).toBe(1);
    color = 'red';
    expect(traffic.gate(car, state, connector, 0.25, 4, 1 / 60)).toBe(Infinity);
    expect(state.claimed).toBe(1);
    car.speed = 1;
    expect(traffic.gate(car, state, connector, car.halfLen + STREET_STOP_MARGIN + 1, 4, 1 / 60)).toBeCloseTo(1);
    expect(state.claimed).toBe(-1);
  });
});

describe('StreetTraffic population admission', () => {
  const scene = new THREE.Scene();

  function setup(type: Vehicle['type'], spawnCamera: THREE.Camera = new THREE.OrthographicCamera()): { traffic: StreetTraffic; ctx: StreetTrafficContext; cars: Vehicle[]; cops: Vehicle[] } {
    spyOn(Math, 'random').and.returnValue(0.5);
    const cars: Vehicle[] = [], cops: Vehicle[] = [];
    const player = new Vehicle('player', 'sedan', 0);
    player.pos.x = 205;
    player.angle = Math.PI / 2;
    const inView = (x: number, _z: number, margin: number): boolean => Math.abs(x - 175) < 27 + margin;
    const graph = { paths: [path(0, 3, 0, 450, 'lane', 0)], buckets: new Map(), junctions: [] };
    const ctx: StreetTrafficContext = {
      player, time: 0, heat: 0, isActiveVehicle: () => true, forEachVehicle: () => undefined, forEachVehicleInto: (_x, _z, out) => out.push(...cops),
    };
    const traffic = new StreetTraffic({
      graph, cars, scene, inView: (x: number, z: number): boolean => inView(x, z, 12),
      graphics: { spawnCamera, inView },
      city: { collideBuildings: () => null, isOnRoad: () => true },
      vehicleFactory: { randomTrafficType: () => type },
      sensors: { neighbors: cops, fillNeighbors: () => undefined },
      spawner: {
        makeCar: (x: number, z: number, _dir: number[], _visible: (x: number, z: number) => boolean, angle: number) => {
          const car = new Vehicle('traffic', type, 0);
          car.pos.set(x, z);
          car.angle = angle;
          car.cruise = 20;
          cars.push(car);
          return car;
        },
      },
    } as unknown as StreetTrafficDeps);
    return { traffic, ctx, cars, cops };
  }

  it('prepares only the nearby special Bavarian before promotion', () => {
    const { traffic, ctx } = setup('bavarian');
    const approach = jasmine.createSpy('approach');
    Object.assign(traffic['deps'].vehicleFactory, { bavarianPrewarm: { approach } });
    const population = traffic['population'];
    population.seed(() => 'bavarian');
    const car = population.cars[0];
    car.identity = { source: 'bavarian', availabilityRoll: 0, type: 'bavarian', livery: 4 };
    const check = () => traffic['promoteNearby'](ctx.player, () => false, 0, 0, traffic['bubble'](ctx.player), ctx);
    car.x = ctx.player.pos.x + 300;
    check();
    car.x = ctx.player.pos.x + 208;
    car.identity.livery = 0;
    check();
    expect(approach).not.toHaveBeenCalled();
    car.identity.livery = 4;
    check();
    expect(approach).toHaveBeenCalledTimes(1);
    expect(car.car).toBeNull();
  });

  it('uses the last slot for the incoming ghost at its own lane position', () => {
    const { traffic, ctx, cars } = setup('sedan');
    traffic.update(0.01, ctx, 1, 20);
    expect(cars.length).toBe(1);
    expect(cars[0]!.pos.x).toBeCloseTo(135);
  });

  it('retains the same visible vehicle beyond the distance cutoff even with no spare budget', () => {
    const { traffic, ctx, cars } = setup('sedan', new MountainCamera());
    const parked = new Vehicle('traffic', 'sedan', 0);
    parked.parked = true;
    parked.pos.x = 175;
    parked.mesh = new THREE.Group();
    spyOn(parked, 'syncMesh');
    spyOn(parked, 'drawEffects');
    cars.push(parked);
    ctx.player.pos.x = parked.pos.x + CONFIG.TRAFFIC_DESPAWN + 10;
    traffic.update(0.01, ctx, 0, 20);
    expect(cars[0]).toBe(parked);
    expect(parked.mesh.visible).toBeTrue();
    expect(parked.syncMesh).toHaveBeenCalled();
    expect(parked.suspension?.wheels.every(wheel => wheel.normalForce > 0)).toBeTrue();
  });

  it('prepares one extra offscreen car for a drive camera turn when slots are free', () => {
    const { traffic, ctx, cars } = setup('sedan', new MountainCamera());
    traffic.update(0.01, ctx, 12, 120);
    const reserve = cars.filter(car => car.pos.x > ctx.player.pos.x + 24);
    expect(reserve.length).toBe(1);
    expect(reserve[0]!.pos.x).toBeLessThan(ctx.player.pos.x + 55);
    expect(traffic.populationRecords.some(record => record.car === reserve[0])).toBeTrue();
  });

  it('keeps distant offscreen traffic on its ghost route at walking speed', () => {
    const { traffic, ctx, cars } = setup('sedan');
    traffic.update(0.01, ctx, 12, 120);
    expect(cars.every(car => car.pos.x <= ctx.player.pos.x + 24)).toBeTrue();
    expect(cars.some(car => car.pos.x === 135)).toBeTrue();
  });

  it('skips visible and police-occupied candidates after initial fill', () => {
    const { traffic, ctx, cars, cops } = setup('sedan');
    const cop = new Vehicle('police', 'sedan', 0);
    cop.pos.x = 140;
    cop.angle = Math.PI / 2;
    cops.push(cop);
    traffic.update(0.05, ctx, 1, 20);
    expect(cars.length).toBe(1);
    expect(cars[0]!.pos.x).toBeCloseTo(225);
  });

  it('keeps the player clear during the initial visible fill', () => {
    const { traffic, ctx, cars } = setup('sedan');
    traffic.initialSpawn(ctx.player, () => true);
    expect(cars.length).toBeGreaterThan(0);
    expect(cars.every(car => car.pos.distanceTo(ctx.player.pos) > car.halfLen + ctx.player.halfLen)).toBeTrue();
  });

  it('fills the new spawn when the last camera frame still shows another district', () => {
    const { traffic, ctx, cars } = setup('sedan');
    ctx.player.pos.x = 405;
    traffic.initialSpawn(ctx.player, () => false);
    expect(cars.some(car => car.pos.distanceTo(ctx.player.pos) < 60)).toBeTrue();
  });

  it('requires a budget slot for the trailer too', () => {
    const { traffic, ctx, cars } = setup('semi');
    traffic.update(0.05, ctx, 1, 20);
    expect(cars.length).toBe(0);
  });
});

describe('civilBudget', () => {
  it('keeps the civilian floor and bounds civilians plus police across hours and police counts', () => {
    for (let hour = 0; hour <= 24; hour += 0.25) {
      for (let police = 0; police <= 16; police++) {
        const civilians = civilBudget(rushFactor(hour), police);
        expect(civilians).toBeGreaterThanOrEqual(CONFIG.TRAFFIC_CIVIL_FLOOR);
        expect(civilians + police).toBeLessThanOrEqual(CONFIG.MAX_TRAFFIC + CONFIG.COP_PATROL_UNITS);
      }
    }
  });
});
