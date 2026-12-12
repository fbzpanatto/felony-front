import { buildStreetStreamTile, type StreetTile } from '../../../models/organic-street-region';
import { buildStreetTileCity, newStreetTileCityMemo, tileOwnsNode, type StreetTileCity } from '../../../models/organic-street-tile-city';
import { CITY_TILE_RADIUS } from '../../../models/world-descriptor';
import { StreetSignals } from '../../city/street-signals';
import { measure } from '../../city/street-measure';
import { DEFAULT_STREET_SEED } from '../../city/street-world';
import { LaneAtlas } from '../../traffic/street/lane-atlas';
import { buildStreetTileLanes, END_DEAD, END_FOREIGN, GHOST, nearestOnPaths, START_FOREIGN, type PathHit, type StreetTileLanes } from '../../traffic/street/lane-graph';
import { LANE_WIDTH } from '../real-road/real-road';
import { sp070LanesSteps, sp070Ports, type Sp070Lanes, type Sp070Port } from './sp070-lanes';
import { loadSp070, type Sp070Pack } from './sp070-pack';
import { assembleSp070, buildCarriageway, runToEnd, sp070ExitX, type Sp070Road } from './sp070-road';

const TIMEOUT = 300000;
const EXIT_Z = -1620;
const MAX_BLEND_SHIFT_M = 2;

function run(steps: Generator<void, void, void>): void {
  while (!steps.next().done);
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
