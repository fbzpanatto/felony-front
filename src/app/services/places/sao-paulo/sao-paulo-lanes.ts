import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { finish, GHOST, type StreetLaneGraph, type StreetPath, type StreetTileLanes } from '../../traffic/street/lane-graph';
import { saoPauloPorts, type PortalEnd, SAO_PAULO_PORTAL } from './sao-paulo-portal';

/** Atlas key of the whole São Paulo street graph; no SP-070 lane tile sits there. */
export const SAO_PAULO_LANE_KEY = '-9,9';
const GHOST_M = 2;
const PORTAL_SNAP_M = 1;

function portalLane(paths: readonly StreetPath[], portal: PortalEnd, last: boolean): StreetPath {
  const lane = paths.find(path => {
    const k = last ? path.xs.length - 1 : 0;
    return path.kind === 'lane' && Math.hypot(path.xs[k]! - portal.x, path.zs[k]! - portal.z) < PORTAL_SNAP_M;
  });
  if (!lane) throw new Error('São Paulo traffic has no lane at the SP-070 portal');
  return lane;
}

function ghost(key: string, id: number, portal: PortalEnd, outbound: boolean, y: number): StreetPath {
  const back = outbound ? 0 : GHOST_M;
  const xs = [portal.x - portal.tx * back, portal.x + portal.tx * (GHOST_M - back)];
  const zs = [portal.z - portal.tz * back, portal.z + portal.tz * (GHOST_M - back)];
  const path = finish({ kind: 'lane', edgeId: key, junction: -1, rank: 1, speedCap: 16, ring: null,
    xs, zs, tx: [portal.tx, portal.tx], tz: [portal.tz, portal.tz] }, id, [])!;
  path.ys.fill(y);
  return path;
}

/** The town traffic graph plus one ghost per SP-070 lane at the portal, so the atlas stitches both carriageways. */
export function saoPauloLanes(graph: StreetLaneGraph): StreetTileLanes {
  const paths = graph.paths.slice(), keys = paths.map(path => path.edgeId), ghosts: number[] = [];
  const out = portalLane(paths, SAO_PAULO_PORTAL.out, true), back = portalLane(paths, SAO_PAULO_PORTAL.in, false);
  const exits: number[] = [];
  for (const port of saoPauloPorts()) {
    const outbound = port.direction === 1, id = paths.length;
    const path = ghost(port.key, id, outbound ? SAO_PAULO_PORTAL.out : SAO_PAULO_PORTAL.in, outbound,
      outbound ? out.ys[out.ys.length - 1]! : back.ys[0]!);
    if (outbound) exits.push(id);
    else path.succ = path.prefer = Int32Array.of(back.id);
    paths.push(path);
    keys.push(port.key);
    ghosts.push(id);
  }
  const succ = Int32Array.from([...out.succ, ...exits]);
  paths[out.id] = { ...out, succ, prefer: succ, terminal: false };
  const flags = new Uint8Array(paths.length);
  for (const id of ghosts) flags[id] = GHOST;
  // Tile reach of every lane, so coverage stays one pass over the paths.
  const reach = new Int16Array(paths.length * 4);
  paths.forEach((path, n) => {
    let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity;
    for (let k = 0; k < path.xs.length; k++) {
      const i = Math.round(path.xs[k]! / W), j = Math.round(path.zs[k]! / D);
      i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
    }
    reach.set([i0, i1, j0, j1], n * 4);
  });
  const coverPaths: StreetTileLanes['coverPaths'] = (i, j, radius, covered, base) => {
    for (let n = 0; n < paths.length; n++) {
      if (reach[n * 4]! - radius > i || reach[n * 4 + 1]! + radius < i || reach[n * 4 + 2]! - radius > j || reach[n * 4 + 3]! + radius < j) continue;
      covered[base + n] = 1;
    }
  };
  return { coverPaths, graph: { paths, buckets: graph.buckets, junctions: graph.junctions }, flags, keys };
}
