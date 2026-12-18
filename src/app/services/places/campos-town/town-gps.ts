import { CAMPOS_TOP } from '../../../models/world-descriptor';
import type { StreetLaneGraph, StreetPath } from '../../traffic/street/lane-graph';

function summit(path: StreetPath, i: number): boolean {
  return Math.hypot(path.xs[i] - CAMPOS_TOP.x, path.zs[i] - CAMPOS_TOP.z) < 4;
}

// Keep civilian vehicles on the entrance loop. GPS and police can take the town branches.
export function townGpsGraph(graph: StreetLaneGraph): StreetLaneGraph {
  let up: StreetPath | undefined, down: StreetPath | undefined;
  let enter: StreetPath | undefined, leave: StreetPath | undefined;
  for (const path of graph.paths) {
    const last = path.xs.length - 1;
    if (path.edgeId.startsWith('campos|')) {
      if (summit(path, 0)) enter = path;
      if (summit(path, last)) leave = path;
    } else if (path.edgeId === 'sp070|e|sp123' && path.succ.length) {
      if (summit(path, last) && !summit(path, 0)) up = path;
      if (summit(path, 0) && !summit(path, last)) down = path;
    }
  }
  if (!up || !down || !enter || !leave) return graph;
  const paths = graph.paths.slice();
  paths[up.id] = { ...up, succ: Int32Array.of(...up.succ, enter.id) };
  paths[leave.id] = { ...leave, succ: Int32Array.of(down.id), terminal: false };
  // The civilian turnaround overlaps the city lanes but cannot take their exits.
  const loop = paths[up.succ[0]];
  const buckets = new Map(graph.buckets);
  if (loop && summit(loop, 0) && summit(loop, loop.xs.length - 1)) {
    for (const [key, ids] of buckets) {
      if (ids.includes(loop.id)) buckets.set(key, ids.filter(id => id !== loop.id));
    }
  }
  return { paths, buckets, junctions: graph.junctions, version: graph.version };
}
