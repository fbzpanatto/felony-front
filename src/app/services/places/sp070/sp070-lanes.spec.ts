import { buildStreetStreamTile, type StreetTile } from '../../../models/organic-street-region';
import { buildStreetTileCity, newStreetTileCityMemo, tileOwnsNode, type StreetTileCity } from '../../../models/organic-street-tile-city';
import { CITY_TILE_RADIUS } from '../../../models/world-descriptor';
import { StreetSignals } from '../../city/street-signals';
import { measure } from '../../city/street-measure';
import { DEFAULT_STREET_SEED } from '../../city/street-world';
import { LaneAtlas } from '../../traffic/street/lane-atlas';
import { buildStreetTileLanes, END_DEAD, END_FOREIGN, GHOST, nearestOnPaths, placePath, START_FOREIGN, type PathHit, type StreetPath, type StreetTileLanes } from '../../traffic/street/lane-graph';
import { heavyBarred, laneBand, laneCruise, StreetPopulation } from '../../traffic/street/street-population';
import { LANE_WIDTH } from '../real-road/real-road';
import { SP070_LANE_IDENTITY } from './sp070-lane-identity.fixture';
import { sp070LanesSteps, sp070Ports, type Sp070Lanes, type Sp070Port } from './sp070-lanes';
import { loadSp070, type Sp070Pack } from './sp070-pack';
import { assembleSp070, buildCarriageway, runToEnd, sp070ExitX, type Sp070Road } from './sp070-road';
import { BOOTH_CAP_MPS, STATION_LANE_CAP_MPS } from './sp070-sites';

const TIMEOUT = 300000;
const EXIT_Z = -1620;
const MAX_BLEND_SHIFT_M = 2;

function run(steps: Generator<void, void, void>): void {
  while (!steps.next().done);
}

const WINDOW_PAD_M = 140;
const STATION_PIECE_REACH_M = 520;

function fnv(values: readonly number[]): string {
  let hash = 0x811c9dc5;
  for (const value of values) {
    const cm = Math.round(value * 100);
    for (let byte = 0; byte < 4; byte++) hash = Math.imul(hash ^ ((cm >>> (byte * 8)) & 255), 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

describe('SP-070 lanes', () => {
  const exitX = sp070ExitX(DEFAULT_STREET_SEED);
  const bases = new Map<string, StreetTile>();
  const nets = (i: number, j: number): StreetTile => {
    const key = `${i},${j}`;
    if (!bases.has(key)) bases.set(key, buildStreetStreamTile(DEFAULT_STREET_SEED, i, j) as StreetTile);
    return bases.get(key)!;
  };
  let pack: Sp070Pack, road: Sp070Road, city: StreetTileCity, cityLanes: StreetTileLanes, ports: Sp070Port[], lanes: Sp070Lanes;
  const sp: { key: string; lanes: StreetTileLanes }[] = [];

  beforeAll(async () => {
    const built = buildStreetTileCity(DEFAULT_STREET_SEED, 0, -CITY_TILE_RADIUS, nets, measure, newStreetTileCityMemo());
    if ('status' in built) throw new Error(built.reason);
    city = built;
    cityLanes = buildStreetTileLanes(city.network, city.geometry, { seam: city.seam, border: city.borderJunctions, owns: node => tileOwnsNode(0, -CITY_TILE_RADIUS, node) });
    ports = sp070Ports(cityLanes);
    pack = await loadSp070();
    const west = runToEnd(buildCarriageway(pack, 'w', exitX, pack.heightAt));
    const east = runToEnd(buildCarriageway(pack, 'e', exitX, (x, z) => west.terrainHeight(x, z)));
    road = runToEnd(assembleSp070(pack, east, west, exitX));
    lanes = runToEnd(sp070LanesSteps(road, ports));
    for (let j = -50; j <= -5; j++) for (let i = -3; i <= 10; i++) {
      if (!lanes.has(i, j)) continue;
      const built = runToEnd(lanes.tile(i, j));
      if (built) sp.push({ key: `${i},${j}`, lanes: built });
    }
  }, TIMEOUT);

  it('opens a four-arm junction on the exit stub at the SP-070 exit X', () => {
    const node = city.network.nodes.find(candidate => candidate.x === Math.round(exitX * 100) && candidate.z === EXIT_Z * 100 + 1500);
    expect(node?.kind).toBe('junction');
    expect(node?.degree).toBe(4);
    expect(ports.length).toBe(4);
    for (const port of ports) {
      expect(port.z).toBeCloseTo(EXIT_Z, 6);
      expect(Math.abs(port.x - exitX)).toBeLessThan(13);
    }
  });

  it('signals the exit junction with an approach on the exit stub', () => {
    const network = { ...city.network, nodes: [...city.network.nodes, ...city.seam.nodes], edges: [...city.network.edges, ...city.seam.edges] };
    const signals = new StreetSignals(cityLanes.graph, network);
    const onStub = signals.approaches.filter(a => Math.abs(a.x - exitX) < 20 && a.z < EXIT_Z + 15 && a.z > EXIT_Z && a.fz > 0.9);
    expect(onStub.length).withContext('approach on the exit stub').toBeGreaterThan(0);
  });

  it('builds every piece with a key, a speed cap, and heights from the road', () => {
    expect(sp.length).toBeGreaterThan(10);
    let slowest = Infinity;
    for (const { lanes: tile } of sp) {
      tile.graph.paths.forEach((path, n) => {
        expect(tile.keys[n]).toBeTruthy();
        expect(path.speedLimit).toBeLessThanOrEqual(120 / 3.6 + 1e-9);
        if (!(tile.flags[n]! & GHOST) && path.kind === 'lane') slowest = Math.min(slowest, path.speedLimit);
        expect(path.ys.every(Number.isFinite)).toBeTrue();
      });
    }
    expect(slowest).toBeLessThanOrEqual(40 / 3.6 + 1e-9);
  });

  it('stitches the city exit and every SP tile with no miss and no open end', () => {
    const atlas = new LaneAtlas();
    run(atlas.add(`0,${-CITY_TILE_RADIUS}`, cityLanes));
    for (const { key, lanes: tile } of sp) run(atlas.add(key, tile));
    expect(atlas.stats.stitchMisses).toBe(0);
    const open: string[] = [];
    for (const slab of atlas.slabs) {
      if (!slab.lanes || slab.key === `0,${-CITY_TILE_RADIUS}`) continue;
      slab.lanes.keys.forEach((key, n) => {
        const flags = slab.lanes!.flags[n]!, path = atlas.paths[slab.base + n]!;
        if ((flags & END_FOREIGN) && path.succ.length === 0) open.push(key);
      });
    }
    expect(open).withContext('SP ends left open').toEqual([]);
    const portKeys = new Set(ports.map(port => port.key));
    for (const slab of atlas.slabs) {
      if (!slab.lanes) continue;
      slab.lanes.keys.forEach((key, n) => {
        if (!portKeys.has(key) || (slab.lanes!.flags[n]! & GHOST)) return;
        const id = slab.base + n;
        if (slab.lanes!.flags[n]! & START_FOREIGN) expect(atlas.paths.some(p => p.succ.includes(id))).withContext(key).toBeTrue();
      });
    }
  }, TIMEOUT);

  it('turns the outbound end into the inbound start and leaves no lane dead bound', () => {
    const atlas = new LaneAtlas();
    run(atlas.add(`0,${-CITY_TILE_RADIUS}`, cityLanes));
    for (const { key, lanes: tile } of sp) run(atlas.add(key, tile));
    expect(atlas.stats.stitchMisses).toBe(0);
    const city = atlas.slabs.find(slab => slab.key === `0,${-CITY_TILE_RADIUS}`)!;
    const live = atlas.paths.filter(path => !atlas.isTomb(path.id) && !(atlas.flags[path.id]! & GHOST) && (path.id < city.base || path.id >= city.base + city.count));
    expect(live.filter(path => atlas.flags[path.id]! & END_DEAD).length).toBe(0);
    expect(live.filter(path => path.deadBound || path.portalBound).map(path => path.edgeId)).toEqual([]);
    const outbound = live.filter(path => path.edgeId.startsWith('sp070|e') && path.kind === 'lane');
    expect(outbound.length).toBeGreaterThan(0);
    expect(outbound.filter(path => path.deadBound || path.portalBound).length).toBe(0);
    const turns = live.filter(path => /^sp070\|e\|u\d+$/.test(path.edgeId));
    expect(turns.length).toBeGreaterThan(0);
    for (const turn of turns) {
      turn.xs.forEach((x, k) => expect(road.onRoad(x, turn.zs[k]!)).withContext(`${turn.edgeId} vertex ${k}`).toBeTrue());
      console.info(`SP-070 turn ${turn.edgeId} length ${turn.length.toFixed(1)} m limit ${(turn.speedLimit * 3.6).toFixed(0)} km/h`);
      const seen = new Set<number>(), queue = [turn.id];
      let reached = false;
      while (queue.length && !reached && seen.size < 200) {
        const id = queue.shift()!;
        if (seen.has(id)) continue;
        seen.add(id);
        reached = atlas.paths[id]!.edgeId.startsWith('sp070|w|r0.');
        queue.push(...atlas.paths[id]!.succ);
      }
      expect(reached).withContext(turn.edgeId).toBeTrue();
    }
  }, TIMEOUT);

  it('keeps cars on the highway lanes after the city exit tile is evicted', () => {
    const atlas = new LaneAtlas();
    for (const { key, lanes: tile } of sp) run(atlas.add(key, tile));
    const middle = sp[Math.floor(sp.length / 2)]!.key.split(',').map(Number) as [number, number];
    const population = new StreetPopulation(atlas.paths, { seed: 'sp070', laneKey: id => `${id}:0:0` });
    population.sync(atlas.coverage(middle[0], middle[1], 1));
    const anchor = atlas.paths.find(path => placePath(path) && path.edgeId.startsWith('sp070|e|r') && path.kind === 'lane' && atlas.coverage(middle[0], middle[1], 1)[path.id])!;
    population.seed(() => 'sedan', anchor.xs[0]!, anchor.zs[0]!);
    const edges = new Set(population.cars.map(c => atlas.paths[c.path]!.edgeId.slice(0, 7)));
    expect(edges.has('sp070|e')).withContext('eastbound ghosts').toBeTrue();
    expect(edges.has('sp070|w')).withContext('westbound ghosts').toBeTrue();
  }, TIMEOUT);

  it('paces lanes from right to left and keeps heavies off the left half', () => {
    const slotted = sp.flatMap(({ lanes: tile }) => tile.graph.paths.filter(path => path.laneSlot));
    expect(slotted.length).toBeGreaterThan(0);
    const probe = (fromLeft: number, count: number): StreetPath => ({ speedLimit: 30, laneSlot: { fromLeft, count } } as StreetPath);
    for (const count of new Set(slotted.map(path => path.laneSlot!.count))) {
      for (let lane = 1; lane < count; lane++) {
        expect(laneCruise(probe(lane - 1, count), 1, 100)).withContext(`${count} lanes, lane ${lane - 1}`).toBeGreaterThan(laneCruise(probe(lane, count), 1, 100));
      }
      expect(heavyBarred(probe(count - 1, count), 'truck')).toBeFalse();
      expect(heavyBarred(probe(0, count), 'truck')).toBe(count >= 2);
      expect(heavyBarred(probe(0, count), 'sedan')).toBeFalse();
    }
    expect(laneBand({ laneSlot: undefined } as StreetPath)).toBe(1);
    expect(laneCruise(probe(0, 2), 1, 20)).toBeCloseTo(18);
  });

  it('keeps the port lane within a lane of the natural highway lane', () => {
    const { e, w } = road.frames;
    for (const port of ports) {
      const frame = port.direction === 1 ? e : w;
      const s = frame.road.sections[port.direction === 1 ? 0 : frame.road.sections.length - 1]!;
      const n = 2, offset = (n / 2 - port.index - 0.5) * LANE_WIDTH;
      const shift = Math.hypot(s.p.x + s.tz * offset - port.x, s.p.z - s.tx * offset - port.z);
      console.info(`SP-070 port ${port.key} lead-in lane offset ${shift.toFixed(2)} m`);
      expect(shift).toBeLessThan(MAX_BLEND_SHIFT_M);
    }
  });

  const atlasOf = (): LaneAtlas => {
    const atlas = new LaneAtlas();
    run(atlas.add(`0,${-CITY_TILE_RADIUS}`, cityLanes));
    for (const { key, lanes: tile } of sp) run(atlas.add(key, tile));
    return atlas;
  };

  const idsByKey = (atlas: LaneAtlas): Map<string, number> => {
    const ids = new Map<string, number>();
    for (const slab of atlas.slabs) {
      if (!slab.lanes) continue;
      slab.lanes.keys.forEach((key, n) => {
        if (!(slab.lanes!.flags[n]! & GHOST)) ids.set(key, slab.base + n);
      });
    }
    return ids;
  };

  it('fans every booth lane of both plazas out of the rightmost incoming lane and leaves no lane without a feeder', () => {
    const atlas = atlasOf();
    expect(atlas.stats.stitchMisses).toBe(0);
    const fans = new Set(atlas.paths.map(path => path.edgeId).filter(id => /^sp070\|[ew]\|b\d+\.f\d$/.test(id)));
    expect([...fans].filter(id => id.startsWith('sp070|e|')).length).toBe(2);
    expect([...fans].filter(id => id.startsWith('sp070|w|')).length).toBe(3);
    const fed = new Set(atlas.paths.flatMap(path => [...path.succ]));
    const ids = idsByKey(atlas);
    const orphans: string[] = [];
    for (const fan of fans) {
      const [, c, band, lane] = /^sp070\|([ew])\|b(\d+)\.f(\d)$/.exec(fan)!;
      const key = `sp070|${c}|r${Number(band) + 1}.${lane}|s0`;
      if (!fed.has(ids.get(key)!)) orphans.push(key);
    }
    expect(orphans).toEqual([]);
  }, TIMEOUT);

  it('slows the booth lanes and the forecourt lane', () => {
    const atlas = atlasOf();
    const booth = atlas.paths.filter(path => /^sp070\|e\|r\d+\.\d$/.test(path.edgeId) && path.kind === 'lane' && path.speedLimit <= BOOTH_CAP_MPS + 1e-9);
    expect(new Set(booth.map(path => path.edgeId)).size).toBeGreaterThanOrEqual(4);
    const forecourt = atlas.paths.filter(path => path.edgeId === 'sp070|e|st.lane');
    expect(forecourt.length).toBeGreaterThan(0);
    for (const path of forecourt) expect(path.speedLimit).toBeLessThanOrEqual(STATION_LANE_CAP_MPS + 1e-9);
  }, TIMEOUT);

  it('splits the station lane at D and M and links the access lane both ways', () => {
    const atlas = atlasOf();
    const ids = idsByKey(atlas);
    const keys = [...ids.keys()];
    const tails = keys.filter(key => key.endsWith('~d')), merges = keys.filter(key => key.endsWith('~m'));
    expect(tails.length).toBe(1);
    expect(merges.length).toBe(1);
    const head = (tail: string): string => tail.replace(/~[dm]$/, '');
    const entry = ids.get('sp070|e|st.in|s0')!;
    expect(entry).toBeDefined();
    const dHead = atlas.paths[ids.get(head(tails[0]!))!]!;
    expect(dHead.succ).toContain(ids.get(tails[0]!)!);
    expect(dHead.succ).toContain(entry);
    const outPieces = keys.filter(key => key.startsWith('sp070|e|st.out|'));
    const lastOut = outPieces.map(key => ({ key, n: Number(/\|s(\d+)$/.exec(key)![1]) })).sort((a, b) => b.n - a.n)[0]!.key;
    const mTail = ids.get(merges[0]!)!;
    expect(atlas.paths[ids.get(lastOut)!]!.succ).toContain(mTail);
    expect(atlas.paths[ids.get(head(merges[0]!))!]!.succ).toContain(mTail);
    const lane = atlas.paths.filter(path => path.edgeId === 'sp070|e|st.lane');
    expect(lane.some(path => path.succ.length > 0)).toBeTrue();
    expect(atlas.paths.filter(path => path.edgeId.startsWith('sp070|e|st.')).every(path => !path.deadBound && !path.portalBound)).toBeTrue();
  }, TIMEOUT);

  it('keeps every lane piece outside the plaza and station windows identical to HEAD', () => {
    const now = new Map<string, string>();
    for (const [i, j] of lanes.tiles()) {
      const tile = runToEnd(lanes.tile(i, j));
      if (!tile) continue;
      tile.graph.paths.forEach((path, n) => {
        if (tile.flags[n]! & GHOST) return;
        now.set(tile.keys[n]!, fnv([...path.xs, ...path.zs, ...path.ys]));
      });
    }
    const { sites } = road;
    const windows = (c: 'e' | 'w'): [number, number][] => {
      const { stations, sections } = road.frames[c], plaza = sites.plazas.find(candidate => candidate.c === c)!;
      const at = stations.findIndex(meters => meters > plaza.meters) - 1;
      let here = 0;
      while (here + 1 < sections.length && sections[here + 1]!.fromIndex <= at) here++;
      const lanes = sections[here]!.lanes;
      let lo = here, hi = here;
      while (lo > 0 && sections[lo - 1]!.lanes === lanes) lo--;
      while (hi + 1 < sections.length && sections[hi + 1]!.lanes === lanes) hi++;
      const end = hi + 1 < sections.length ? stations[sections[hi + 1]!.fromIndex]! : stations[stations.length - 1]!;
      const list: [number, number][] = [[stations[sections[lo]!.fromIndex]! - WINDOW_PAD_M, end + WINDOW_PAD_M]];
      if (c === 'e') list.push([sites.station.from - STATION_PIECE_REACH_M, sites.station.to + STATION_PIECE_REACH_M]);
      return list;
    };
    const frames = { e: windows('e'), w: windows('w') };
    const outside: string[] = [], inStation: string[] = [];
    for (const [key, [hash, x, z]] of Object.entries(SP070_LANE_IDENTITY)) {
      if (now.get(key) === hash || /^sp070\|e\|u\d+\|/.test(key)) continue;
      const c = /^sp070\|([ew])\|/.exec(key)?.[1] as 'e' | 'w' | undefined;
      if (!c) {
        outside.push(key);
        continue;
      }
      const along = road.frames[c].road.sample(x / 100, z / 100).along;
      const hit = frames[c].findIndex(([lo, hi]) => along >= lo && along <= hi);
      if (hit < 0) outside.push(key);
      else if (c === 'e' && hit === 1) inStation.push(key);
    }
    expect(outside).withContext('changed outside the windows').toEqual([]);
    expect(inStation.length).withContext('station pieces cut at D and M').toBeLessThanOrEqual(2);
  }, TIMEOUT);

  it('answers the nearest-lane query on the highway and joins dropped lanes with conflicts', () => {
    const atlas = new LaneAtlas();
    for (const { key, lanes: tile } of sp) run(atlas.add(key, tile));
    const hit: PathHit = { path: -1, s: 0, dist: 0, seg: 0 };
    const sections = road.frames.e.road.sections;
    const mid = sections[Math.floor(sections.length / 3)]!;
    expect(nearestOnPaths(atlas, mid.p.x, mid.p.z, true, 12, mid.tx, mid.tz, hit)).toBeTrue();
    expect(atlas.paths[hit.path]!.edgeId.startsWith('sp070|e')).toBeTrue();
    expect(atlas.paths.some(path => path.kind === 'connector' && path.conflicts.length > 0)).toBeTrue();
  }, TIMEOUT);
});
