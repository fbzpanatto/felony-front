import { GameStateService } from '../game-state.service';
import { cellKey, type StreetLaneGraph, type StreetPath } from '../traffic/street/lane-graph';
import { StreetGps, streetGpsAhead, streetServiceGpsArrived } from './street-gps';
import { streetRoadLayer } from './street-minimap';
import { fitStreetMap, streetMapContains, streetMapTarget } from './street-map';

function path(id: number, kind: StreetPath['kind'], x: number, z: number, endX: number, endZ: number, next: number[]): StreetPath {
  const length = Math.hypot(endX - x, endZ - z);
  const succ = Int32Array.from(next), none = new Int32Array(0);
  return {
    id, kind, edgeId: String(id), junction: -1, rank: 0, xs: Float64Array.of(x, endX), zs: Float64Array.of(z, endZ),
    cum: Float64Array.of(0, length), fx: Float64Array.of((endX - x) / length), fz: Float64Array.of((endZ - z) / length),
    angle: Float64Array.of(Math.atan2(endX - x, endZ - z)), level: 0, ys: new Float64Array(2), length, speedLimit: 15, ring: null, succ, prefer: succ,
    terminal: !next.length, deadBound: false, portalBound: false, conflicts: none, rightOf: none,
    zoneFrom: new Float64Array(0), zoneTo: new Float64Array(0), merge: -1, ringPrev: -1,
  };
}

const paths = [
  path(0, 'lane', 0, 0, 0, 100, [1]),
  path(1, 'connector', 0, 100, 10, 110, [2]),
  path(2, 'lane', 10, 110, 10, 180, []),
  path(3, 'lane', -40, 0, -40, 70, []),
  path(4, 'lane', 13, 180, 13, 110, []),
];
const buckets = new Map<number, Int32Array>();
for (let x = -2; x <= 0; x++) for (let z = 0; z <= 9; z++) buckets.set(cellKey(x, z), Int32Array.of(0, 1, 2, 3, 4));
const graph: StreetLaneGraph = { paths, buckets, junctions: [] };
const goal = { x: 10, z: 150 };

function trace(gps: StreetGps): number[][] {
  const points: number[][] = [];
  gps.trace({ moveTo: (x, z) => points.push([x, z]), lineTo: (x, z) => points.push([x, z]) });
  return points;
}

describe('street GPS', () => {
  it('follows the directed lane and turn, trimming the route to both projections', () => {
    const gps = new StreetGps(graph);
    gps.update(0.06, goal, 2, 25, 0);
    expect(trace(gps)[0]).toEqual([0, 25]);
    expect(trace(gps)).toContain([10, 110]);
    expect(trace(gps).at(-1)).toEqual([10, 150]);

    gps.update(0.06, goal, 5, 105, Math.PI / 4);
    expect(trace(gps)[0]).toEqual([5, 105]);
    expect(trace(gps)).not.toContain([0, 100]);
  });

  it('drops an unreachable route, reacquires it immediately and clears the target', () => {
    const gps = new StreetGps(graph);
    gps.update(0.06, goal, 0, 25, 0);
    gps.update(0.06, goal, -40, 25, 0);
    expect(trace(gps)).toEqual([]);
    gps.update(0.06, goal, 0, 26, 0);
    expect(trace(gps)[0]).toEqual([0, 26]);
    gps.update(0.06, null, 0, 26, 0);
    expect(trace(gps)).toEqual([]);
  });

  it('honors player heading and never reverses a one-way lane to reach a target', () => {
    const gps = new StreetGps(graph);
    gps.update(0.06, { x: 0, z: 20 }, 0, 25, 0);
    expect(trace(gps)).toEqual([]);
    gps.update(0.06, goal, 0, 25, Math.PI);
    expect(trace(gps)).toEqual([]);
    expect(streetGpsAhead(graph, 0, 25, 0)).toEqual({ x: 10, z: 180 });
  });

  it('sets and clears the existing HUD destination through the street API', () => {
    const state = new GameStateService();
    state.playerX.set(10);
    state.playerZ.set(100);
    state.setStreetGpsTarget(goal);
    expect(state.gpsTarget()).toEqual(jasmine.objectContaining({ ...goal, kind: 'destino', dist: 50, rumo: 180 }));
    state.setStreetGpsTarget(null);
    expect(state.gpsTarget()).toBeNull();
  });

  it('requires the service radius and access lane even when the opposite lane is nearby', () => {
    const access = { ...goal, accessYaw: 0 };
    expect(streetServiceGpsArrived(graph, access, 10, 130)).toBeFalse();
    expect(streetServiceGpsArrived(graph, access, 13, 150)).toBeFalse();
    expect(streetServiceGpsArrived(graph, access, 10, 148)).toBeTrue();
  });
});

describe('street minimap', () => {
  it('paints streets and the frame once per seed', () => {
    const bounds = { minX: -50, minZ: -10, maxX: 50, maxZ: 190 };
    const layer = streetRoadLayer('street-navigation-spec', graph, bounds, document)!;
    expect(streetRoadLayer('street-navigation-spec', graph, bounds, document)).toBe(layer);
    const g = layer.canvas.getContext('2d')!;
    expect(Array.from(g.getImageData(22, 20, 1, 1).data)).toEqual([60, 69, 84, 255]);
    expect(Array.from(g.getImageData(13, 20, 1, 1).data)).toEqual([22, 30, 41, 255]);
    expect(g.getImageData(0, 20, 1, 1).data[3]).toBe(0);
    expect(g.getImageData(4, 20, 1, 1).data[0]).toBeGreaterThan(22);
  });
});

describe('street city map', () => {
  it('fits the generated city up to a circular kilometer from the player', () => {
    const bounds = { minX: -2000, maxX: 2000, minZ: -2000, maxZ: 2000 };
    const player = { x: 1800, z: 250 };
    expect(fitStreetMap(bounds, player)).toEqual({ x: 1400, z: 250, scale: 0.27 });
    expect(streetMapContains(player, 1200, 1050)).toBeTrue();
    expect(streetMapContains(player, 1200, 1051)).toBeFalse();
  });

  it('snaps map selections to a nearby lane within the displayed area', () => {
    const from = { x: 0, z: 25 };
    expect(streetMapTarget(graph, from, 14, 150)).toEqual({ x: 13, z: 150 });
    expect(streetMapTarget(graph, from, 40, 150)).toBeNull();
    expect(streetMapTarget(graph, { x: 1014, z: 150 }, 14, 150)).toBeNull();
  });
});
