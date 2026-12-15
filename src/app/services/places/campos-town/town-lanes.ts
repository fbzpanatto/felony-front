import { TILE_DEPTH_M, TILE_WIDTH_M } from '../../../models/world-descriptor';
import type { StreetLaneGraph, StreetTileLanes } from '../../traffic/street/lane-graph';

export const CAMPOS_TRAFFIC = true;
export const CAMPOS_LANE_KEY = '13,-133';

export function townLanes(graph: StreetLaneGraph): StreetTileLanes {
  const { paths } = graph;
  const coverPaths: StreetTileLanes['coverPaths'] = (i, j, radius, covered, base) => {
    if (!CAMPOS_TRAFFIC) return;
    for (const path of paths) {
      for (let k = 0; k < path.xs.length; k++) {
        if (Math.abs(Math.round(path.xs[k] / TILE_WIDTH_M) - i) > radius ||
            Math.abs(Math.round(path.zs[k] / TILE_DEPTH_M) - j) > radius) continue;
        covered[base + path.id] = 1;
        break;
      }
    }
  };
  return { coverPaths, graph, flags: new Uint8Array(paths.length), keys: paths.map(p => p.edgeId) };
}
