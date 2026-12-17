import { townGpsGraph } from '../../places/campos-town/town-gps';
import { LaneAtlas } from '../../traffic/street/lane-atlas';
import type { TownGraph } from '../../places/campos-town/town-pursuit';
import type { StreetLaneGraph, StreetPath } from '../../traffic/street/lane-graph';

const networks = new WeakMap<StreetLaneGraph, { version: number; graph: StreetLaneGraph }>();

export function pursuitNetwork(town: TownGraph, atlas: StreetLaneGraph): StreetLaneGraph {
  const cached = networks.get(atlas);
  const version = atlas.version ?? 0;
  if (cached?.version === version) return cached.graph;
  // Keep the mountain usable while the atlas stitches the highway tiles.
  const ready = atlas.paths.length > town.traffic.paths.length &&
    (!(atlas instanceof LaneAtlas) || atlas.stats.unstitchedPorts === 0);
  const joined = ready ? townGpsGraph(atlas) : atlas;
  const graph = joined === atlas ? cached?.graph ?? camposNavigation(town) : joined;
  networks.set(atlas, { version, graph });
  return graph;
}

const cache = new WeakMap<TownGraph, StreetLaneGraph>();

export function camposNavigation(town: TownGraph): StreetLaneGraph {
  const cached = cache.get(town);
  if (cached) return cached;
  const urban = town.traffic;
  // Both builders emit the same urban lane IDs before adding turns or mountain sections.
  const boundary = urban.paths.findIndex(p => p.kind === 'connector');
  if (boundary < 0 || boundary >= town.paths.length) return town;
  const shift = urban.paths.length - boundary;
  const paths = urban.paths.slice();
  const remap = (id: number) => id < boundary ? id : id + shift;
  const link = (path: StreetPath, exits: Int32Array): StreetPath => {
    const succ = exits.map(remap);
    return { ...path, id: remap(path.id), succ, prefer: succ, terminal: !succ.length };
  };
  for (let i = 0; i < boundary; i++) {
    const exits = town.paths[i]!.succ;
    if (exits.some(id => id >= boundary)) paths[i] = link(paths[i]!, exits);
  }
  for (let i = boundary; i < town.paths.length; i++) {
    const path = town.paths[i]!;
    paths.push(link(path, path.succ));
  }
  const buckets = new Map(urban.buckets);
  for (const [key, ids] of town.buckets) {
    if (ids[ids.length - 1]! < boundary) continue;
    const extra = ids.filter(id => id >= boundary).map(remap);
    const first = buckets.get(key);
    buckets.set(key, first ? Int32Array.from([...first, ...extra]) : extra);
  }
  const graph = { paths, buckets, junctions: urban.junctions };
  cache.set(town, graph);
  return graph;
}
