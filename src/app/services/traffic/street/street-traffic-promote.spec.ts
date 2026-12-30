import * as THREE from 'three';
import { Vehicle } from '../../../models/vehicle';
import { TownBarriers } from '../../places/campos-town/town-walls';
import { setPlaceRoad } from '../../game/place-support';
import type { StreetPath } from './lane-graph';
import { StreetPopulation } from './street-population';
import { StreetTraffic, type StreetTrafficContext, type StreetTrafficDeps } from './street-traffic';

const ROAD_Y = 37;

function lane(): StreetPath {
  return {
    id: 0, rank: 3, kind: 'lane', length: 450, edgeId: '0', junction: -1, ring: null, merge: -1, ringPrev: -1,
    xs: Float64Array.of(0, 450), zs: Float64Array.of(0, 0), cum: Float64Array.of(0, 450),
    fx: Float64Array.of(1, 1), fz: Float64Array.of(0, 0), angle: Float64Array.of(Math.PI / 2, Math.PI / 2), level: 0, ys: new Float64Array(2),
    speedLimit: 25, terminal: false, deadBound: false, portalBound: false,
    succ: new Int32Array(), prefer: new Int32Array(), conflicts: new Int32Array(),
    rightOf: new Int32Array(), zoneFrom: new Float64Array(), zoneTo: new Float64Array(),
  };
}

describe('StreetTraffic promotion on a raised road', () => {
  afterEach(() => setPlaceRoad(null));

  function promote(pickup = false) {
    const path = lane();
    if (pickup) path.turnRadius = Infinity;
    const neighbors: Vehicle[] = [];
    spyOn(Math, 'random').and.returnValue(0.5);
    setPlaceRoad({ covers: () => true, support: (v: Vehicle) => { v.roadY = ROAD_Y; }, collide: () => false, groundY: () => ROAD_Y } as never);
    const cars: Vehicle[] = [];
    const player = new Vehicle('player', 'sedan', 0);
    player.pos.x = 205;
    player.angle = Math.PI / 2;
    const inView = (x: number, _z: number, margin: number): boolean => Math.abs(x - 175) < 27 + margin;
    const ctx: StreetTrafficContext = {
      player, time: 0, heat: 0, isActiveVehicle: () => true, forEachVehicle: () => undefined, forEachVehicleInto: () => undefined,
    };
    const factory = { randomTrafficType: () => 'sedan', createMesh: (t: Vehicle) => { t.mesh = new THREE.Group(); }, lampMatTail: null, lampMatBrake: null };
    const traffic = new StreetTraffic({
      graph: { paths: [path], buckets: new Map(), junctions: [] }, cars, scene: new THREE.Scene(), inView: (x: number, z: number): boolean => inView(x, z, 12),
      graphics: { spawnCamera: true, inView, sparks: () => undefined }, vehicleFactory: factory,
      city: { collideBuildings: () => null },
      sensors: { neighbors, fillNeighbors: () => undefined },
      spawner: {
        makeCar: (x: number, z: number, _dir: number[], _visible: unknown, angle: number) => {
          const car = new Vehicle('traffic', pickup ? 'pickup' : 'sedan', 0);
          car.mesh = new THREE.Group();
          car.pos.set(x, z);
          car.angle = angle;
          car.cruise = 20;
          car.accelCap = 3;
          car.roadY = 0;
          cars.push(car);
          return car;
        },
      },
    } as unknown as StreetTrafficDeps);
    traffic.update(0.01, ctx, 1, 20);
    expect(cars.length).toBe(1);
    return { traffic, cars, ctx, neighbors };
  }

  it('backs a pickup off a median and resumes the lane once the rear clears', () => {
    const { traffic, cars, ctx, neighbors } = promote(true);
    const car = cars[0]!;
    const rails = new TownBarriers();
    rails.add(0, 2.6, 450, 2.6);
    setPlaceRoad({
      covers: () => true, support: v => { v.roadY = ROAD_Y; }, groundY: () => ROAD_Y,
      collide: (p,r,n) => rails.collide(p,r,n),
    });
    car.angle = .45;
    car.speed = 0;
    car.vel.set(0, 0);
    const start = car.pos.x;
    const behind = new Vehicle('traffic', 'sedan', 0);
    behind.pos.set(start - 2.5, -4.8);
    behind.angle = car.angle;
    behind.roadY = ROAD_Y;
    neighbors.push(behind);
    let minSpeed = 0;
    let front = 0;
    for (let i = 0; i < 480; i++) {
      if (i === 90) neighbors.pop();
      traffic.update(1/60, ctx, 1, 20);
      const half = car.spec.wid / 2;
      front = Math.max(front, car.pos.y + Math.abs(Math.cos(car.angle)) * (car.halfLen - half) + half);
      minSpeed = Math.min(minSpeed, car.speed);
      if (i === 89) expect(minSpeed).toBeGreaterThan(-.5);
    }
    expect(front).toBeCloseTo(2.6, 5);
    expect(minSpeed).toBeLessThan(-.5);
    expect(car.pos.x).toBeGreaterThan(start + 12);
    expect(Math.abs(car.pos.y)).toBeLessThan(.6);
    expect(traffic.stats.evicted).toBe(0);
  });

  it('keeps a spinning car on the road after a lateral impact', () => {
    const { traffic, cars, ctx } = promote();
    const car = cars[0]!;
    const rails = new TownBarriers();
    rails.add(0, 0, 450, 0);
    setPlaceRoad({
      covers: () => true, support: v => { v.roadY = ROAD_Y; }, groundY: () => ROAD_Y,
      collide: (p,r,n) => rails.collide(p,r,n),
    });
    car.angle = Math.PI / 2;
    car.pos.y = -1.2;
    car.speed = 0;
    car.spinRate = 2;
    car.impactRollingSpeed = 0;
    car.vel.set(5, 34);
    for (let i = 0; i < 8; i++) {
      traffic.update(.05, ctx, 1, 20);
      const radius = car.spec.wid / 2;
      const end = Math.abs(Math.cos(car.angle)) * (car.halfLen - radius);
      expect(car.pos.y + end + radius).toBeLessThanOrEqual(.00001);
    }
  });

  it('keeps cars coming on a climb when the chase camera sees 212 m of road', () => {
    const path = lane(), cars: Vehicle[] = [], player = new Vehicle('player', 'sedan', 0);
    Object.assign(path, { length: 4000, xs: Float64Array.of(0, 4000), cum: Float64Array.of(0, 4000), ys: Float64Array.of(0, 400) });
    player.pos.x = 300;
    player.angle = Math.PI / 2;
    player.vel.set(55, 0);
    // The far plane leans forward with the camera, so a higher road leaves the screen later.
    const inView = (x: number, _z: number, margin: number, y = player.pos.x * 0.1): boolean => {
      const ahead = x - player.pos.x;
      return ahead > -8 - margin && ahead - 0.28 * (y - player.pos.x * 0.1) < 212 + margin;
    };
    const traffic = new StreetTraffic({
      graph: { paths: [path], buckets: new Map(), junctions: [] }, seed: 'city', cars, scene: new THREE.Scene(), inView: () => false,
      graphics: { spawnCamera: true, inView, sparks: () => undefined }, city: { collideBuildings: () => null }, pool: { recycle: () => undefined },
      vehicleFactory: { randomTrafficType: () => 'sedan', lampMatTail: null, lampMatBrake: null },
      sensors: { neighbors: [], fillNeighbors: () => undefined },
      spawner: {
        makeCar: (x: number, z: number, _dir: number[], _visible: unknown, angle: number) => {
          const car = new Vehicle('traffic', 'sedan', 0);
          car.mesh = new THREE.Group();
          car.pos.set(x, z);
          car.angle = angle;
          car.cruise = 20;
          expect(inView(x, z, 0, x * 0.1)).toBeFalse();
          cars.push(car);
          return car;
        },
      },
    } as unknown as StreetTrafficDeps);
    setPlaceRoad({ covers: () => true, support: (v: Vehicle) => { v.roadY = v.pos.x * 0.1; }, collide: () => false, groundY: (x: number) => x * 0.1 } as never);
    const ctx: StreetTrafficContext = {
      player, time: 0, heat: 0, isActiveVehicle: () => true, forEachVehicle: () => undefined, forEachVehicleInto: () => undefined,
    };
    let empty = 0;
    for (let tick = 0; tick < 1200; tick++) {
      player.pos.x += 55 / 60;
      traffic.update(1 / 60, ctx, 24, 20);
      if (tick > 480 && !cars.some(car => car.pos.x > player.pos.x && car.pos.x < player.pos.x + 212)) empty++;
    }
    expect(empty).toBe(0);
  });

  function cutSetup(hour = 14) {
    const path = lane(), cars: Vehicle[] = [], player = new Vehicle('player', 'sedan', 0);
    Object.assign(path, { length: 4000, xs: Float64Array.of(0, 4000), cum: Float64Array.of(0, 4000) });
    spyOn(Math, 'random').and.returnValue(0.5);
    player.pos.x = 1000;
    player.angle = Math.PI / 2;
    const near = {}, far = {};
    const reach = new Map<object, readonly [number, number]>([[near, [-50, 50]], [far, [-8, 212]]]);
    const view = { spawnCamera: near as object, before: near as object };
    const shows = (camera: object, x: number, margin: number) => {
      const [back, front] = reach.get(camera)!, ahead = x - player.pos.x;
      return ahead > back - margin && ahead < front + margin;
    };
    const graphics = {
      get spawnCamera() { return view.spawnCamera; },
      inView: (x: number, _z: number, margin: number, _y?: number, beforeCut = false) => shows(beforeCut ? view.before : view.spawnCamera, x, margin),
      sparks: () => undefined,
    };
    const traffic = new StreetTraffic({
      graph: { paths: [path], buckets: new Map(), junctions: [] }, seed: 'city', cars, scene: new THREE.Scene(), inView: () => false,
      graphics, city: { collideBuildings: () => null }, pool: { recycle: () => undefined },
      vehicleFactory: { randomTrafficType: () => 'sedan', lampMatTail: null, lampMatBrake: null },
      sensors: { neighbors: [], fillNeighbors: () => undefined },
      spawner: {
        makeCar: (x: number, z: number, _dir: number[], _visible: unknown, angle: number) => {
          const car = new Vehicle('traffic', 'sedan', 0);
          car.mesh = new THREE.Group();
          car.pos.set(x, z);
          car.angle = angle;
          car.cruise = 20;
          cars.push(car);
          return car;
        },
      },
    } as unknown as StreetTrafficDeps);
    Object.assign(traffic, { population: new StreetPopulation([path], { seed: 'city', laneKey: () => '0:0:0' }) });
    traffic.hour = hour;
    const ctx: StreetTrafficContext = {
      player, time: 0, heat: 0, isActiveVehicle: () => true, forEachVehicle: () => undefined, forEachVehicleInto: () => undefined,
    };
    const cut = (to: object) => { view.before = view.spawnCamera; view.spawnCamera = to; };
    return { traffic, cars, player, ctx, cut, near, far, shows };
  }

  it('fills the road at once at a camera cut, only where the last view did not reach', () => {
    const { traffic, cars, ctx, cut, near, far, shows } = cutSetup();
    for (let tick = 0; tick < 30; tick++) traffic.update(1 / 60, ctx, 12, 20);
    const before = new Set(cars);
    cut(far);
    traffic.update(1 / 60, ctx, 12, 20);
    const born = cars.filter(car => !before.has(car));
    expect(born.filter(car => shows(far, car.pos.x, 0)).length).toBeGreaterThan(2);
    expect(born.some(car => shows(near, car.pos.x, 0))).toBeFalse();
    expect(cars.length).toBeLessThanOrEqual(12);
  });

  it('gives the slots of cars left out of the new picture to the road it shows', () => {
    const { traffic, cars, ctx, player, cut, near, far } = cutSetup();
    cut(far);
    traffic.initialSpawn(player, () => true);
    const ahead = cars.filter(car => car.pos.x > player.pos.x + 90).length;
    expect(ahead).toBeGreaterThan(0);
    cut(near);
    traffic.update(1 / 60, ctx, 12, 20);
    expect(cars.filter(car => car.pos.x > player.pos.x + 90).length).toBe(0);
    cut(far);
    traffic.update(1 / 60, ctx, 12, 20);
    expect(cars.filter(car => car.pos.x > player.pos.x + 90).length).toBe(ahead);
  });

  it('starts with the cars of the hour over the whole view', () => {
    const { traffic, cars, player, cut, far } = cutSetup(18);
    cut(far);
    traffic.initialSpawn(player, () => true);
    expect(cars.some(car => car.pos.x > player.pos.x + 150)).toBeTrue();
  });

  it('puts the promoted car on the road before its first rendered frame', () => {
    const { cars } = promote();
    expect(cars[0]!.roadY).toBe(ROAD_Y);
    expect(cars[0]!.mesh!.position.y).toBeGreaterThan(ROAD_Y - 1);
  });
});
