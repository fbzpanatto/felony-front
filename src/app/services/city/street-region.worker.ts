import { assembleStreetRegion, buildStreetStreamTile, buildStreetTile, type StreetRegionJob, type StreetTile } from '../../models/organic-street-region';
import { riverSpans } from '../../models/world-bridges';
import { buildStreetTileCity, loadStreetMemo, newStreetTileCityMemo, tileOwnsNode, warmStreetTileMemo, type StreetNets, type StreetTileCityResult } from '../../models/organic-street-tile-city';
import { buildStreetTileLanes, type StreetTileLanes } from '../traffic/street/lane-graph';
import { nativeReservations } from './organic-district-native';
import { measure } from './street-measure';
import { isStreamJob, type StreetStreamJob, type StreetStreamReply } from './street-stream-jobs';

const MEMO_CAP = 600;
let memo = newStreetTileCityMemo();

function lanesOf(city: StreetTileCityResult): StreetTileLanes | null {
  if ('status' in city) return null;
  return buildStreetTileLanes(city.network, city.geometry, { seam: city.seam, border: city.borderJunctions, owns: node => tileOwnsNode(city.i, city.j, node), spans: riverSpans(city.seed, city.network, city.geometry), flyover: city.flyover });
}

function transferOf(lanes: StreetTileLanes | null): ArrayBuffer[] {
  if (!lanes) return [];
  const buffers = new Set<ArrayBuffer>([lanes.flags.buffer as ArrayBuffer]);
  const take = (...arrays: (ArrayBufferView | undefined)[]): void => { for (const array of arrays) if (array) buffers.add(array.buffer as ArrayBuffer); };
  for (const path of lanes.graph.paths) take(path.xs, path.zs, path.cum, path.fx, path.fz, path.angle, path.ys, path.succ, path.prefer, path.conflicts, path.rightOf, path.zoneFrom, path.zoneTo, path.curv);
  for (const ids of lanes.graph.buckets.values()) take(ids);
  for (const junction of lanes.graph.junctions) take(junction.paths);
  return [...buffers];
}

function streamReply(job: StreetStreamJob): StreetStreamReply {
  if (job.kind === 'net') return { kind: 'net', id: job.id, net: buildStreetStreamTile(job.seed, job.i, job.j) };
  const known = new Map(job.nets.map((tile: StreetTile) => [`${tile.i},${tile.j}`, tile] as const));
  const nets: StreetNets = (i, j) => {
    const tile = known.get(`${i},${j}`);
    if (!tile) throw new Error(`tile ${job.i},${job.j} asked for missing net ${i},${j}`);
    return tile;
  };
  if (job.kind === 'patch') return { kind: 'patch', id: job.id, memo: warmStreetTileMemo(job.seed, job.i, job.j, nets) };
  if (memo.corners.size + memo.rows.size > MEMO_CAP) memo = newStreetTileCityMemo();
  loadStreetMemo(memo, job.memo);
  const city = buildStreetTileCity(job.seed, job.i, job.j, nets, measure, memo);
  const natives = 'status' in city ? [] : nativeReservations(city.parcels.placements);
  return { kind: 'city', id: job.id, city, lanes: lanesOf(city), natives };
}

addEventListener('message', ({ data }: MessageEvent<StreetRegionJob | StreetStreamJob>) => {
  if (isStreamJob(data)) {
    const reply = streamReply(data);
    postMessage(reply, { transfer: reply.kind === 'city' ? transferOf(reply.lanes) : [] });
    return;
  }
  if (data.kind === 'tile') {
    postMessage(buildStreetTile(data.seed, data.i, data.j));
    return;
  }
  const built = assembleStreetRegion(data.seed, data.tiles, measure);
  postMessage('status' in built ? built : built.city);
});
