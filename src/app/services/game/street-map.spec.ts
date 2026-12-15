import { finish } from '../traffic/street/lane-graph';
import { streetMapRoads } from './street-map';

it('reuses visible road geometry until the map moves or the atlas changes', () => {
  const lane = finish({ kind: 'lane', edgeId: 'road', junction: -1, rank: 1, speedCap: 16, ring: null,
    xs: [-10, 10, 1000, 1010], zs: [0, 0, 0, 0], tx: [1, 1, 1, 1], tz: [0, 0, 0, 0] }, 0, [])!;
  const graph = { version: 1, paths: [lane], buckets: new Map<number, Int32Array>(), junctions: [] };
  const view = { x: 0, z: 0, scale: 1 };
  const roads = streetMapRoads(graph, view);
  const g = document.createElement('canvas').getContext('2d')!;
  expect(g.isPointInStroke(roads, 0, 0)).toBeTrue();
  expect(g.isPointInStroke(roads, 1005, 0)).toBeFalse();
  expect(streetMapRoads(graph, view)).toBe(roads);
  graph.version++;
  expect(streetMapRoads(graph, view)).not.toBe(roads);
  expect(g.isPointInStroke(streetMapRoads(graph, { ...view, x: 1000 }), 1005, 0)).toBeTrue();
});
