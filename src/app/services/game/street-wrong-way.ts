import { nearestOnPaths, type PathHit, type StreetLaneGraph } from '../traffic/street/lane-graph';

const LANE_REACH_M = 8;
const ALONG_MARGIN_M = 1;

const any: PathHit = { path: -1, s: 0, dist: 0, seg: 0 };
const along: PathHit = { path: -1, s: 0, dist: 0, seg: 0 };

export function streetWrongWay(graph: StreetLaneGraph, x: number, z: number, vx: number, vz: number, y?: number): boolean {
  const speed = Math.hypot(vx, vz);
  if (speed < 1e-3) return false;
  if (!nearestOnPaths(graph, x, z, true, LANE_REACH_M, 0, 0, any, y)) return false;
  if (!nearestOnPaths(graph, x, z, true, LANE_REACH_M, vx / speed, vz / speed, along, y)) return true;
  return along.dist - any.dist > ALONG_MARGIN_M;
}
