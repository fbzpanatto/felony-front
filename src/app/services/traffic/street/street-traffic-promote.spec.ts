import * as THREE from 'three';
import { Vehicle } from '../../../models/vehicle';
import { setPlaceRoad } from '../../game/place-support';
import type { StreetPath } from './lane-graph';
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

  it('puts the promoted car on the road before its first rendered frame', () => {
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
      graph: { paths: [lane()], buckets: new Map(), junctions: [] }, cars, scene: new THREE.Scene(), inView: (x: number, z: number): boolean => inView(x, z, 12),
      graphics: { spawnCamera: true, inView }, vehicleFactory: factory,
      sensors: { neighbors: [], fillNeighbors: () => undefined },
      spawner: {
        makeCar: (x: number, z: number, _dir: number[], _visible: unknown, angle: number) => {
          const car = new Vehicle('traffic', 'sedan', 0);
          car.mesh = new THREE.Group();
          car.pos.set(x, z);
          car.angle = angle;
          car.cruise = 20;
          car.roadY = 0;
          cars.push(car);
          return car;
        },
      },
    } as unknown as StreetTrafficDeps);
    traffic.update(0.01, ctx, 1, 20);
    expect(cars.length).toBe(1);
    expect(cars[0]!.roadY).toBe(ROAD_Y);
    expect(cars[0]!.mesh!.position.y).toBeGreaterThan(ROAD_Y - 1);
  });
});
