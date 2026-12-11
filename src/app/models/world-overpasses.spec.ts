import { targetOk, workOf } from './organic-street-density';
import { buildStreetGeometry, validateStreetGeometry } from './organic-street-geometry';
import { STREET_HALF_EXTENT_CM, streetEdgeSamples, streetHalfWidthsCm, validateStreetNetwork, type StreetNode, type StreetPointCm } from './organic-street-network';
import { buildStreetStreamTile, flyoverTile, portalsHonour, searchFlyover, streetTileOrigin } from './organic-street-region';
import { measure } from '../services/city/street-measure';
import { refineStreetService } from '../services/city/street-services';
import { buildStreetLaneGraph, buildStreetTileLanes, nearestOnPaths, type PathHit, type StreetPath, type StreetTileLanes } from '../services/traffic/street/lane-graph';
import { buildStreetTileCity, newStreetTileCityMemo, tileOwnsNode, type StreetTileCity } from './organic-street-tile-city';
import { BRIDGE_MAX_GRADE, riverSpans } from './world-bridges';
import { CITY_TILE_RADIUS } from './world-descriptor';
import {
  FLYOVER_CLEARANCE_M, FLYOVER_CREST_M, FLYOVER_DECK_DEPTH_M, FLYOVER_RAMP_M, FLYOVER_TILE_MARGIN_CM,
  FLYOVER_WALL_M, flyoverAt, flyoverProfile, flyoverReaches, flyoverToeM, flyoverZoneM, type FlyoverSample, type StreetFlyover,
} from './world-overpasses';
import { riverBankOfRow } from './world-rivers';

const SEEDS = ['deadbeefdeadbeefdeadbeefdeadbeef', '12345678901234567890123456789012', 'x1'];
const TIMEOUT = 300000;
const SAMPLE = (): FlyoverSample => ({ s: 0, lateral: 0, y: 0, dy: 0 });

function recordOf(seed: string): NonNullable<ReturnType<typeof flyoverTile>> {
  const record = flyoverTile(seed);
  if (!record) throw new Error(`no flyover on ${seed}`);
  return record;
}

describe('flyover profile', () => {
  it('keeps every grade under the bridge limit, reaches the crest and clears the deck by 4.5 m', () => {
    const halfM = 28.25;
    let last = FLYOVER_CREST_M;
    for (let d = 0; d <= halfM + FLYOVER_RAMP_M + 5; d += 0.25) {
      const { y, slope } = flyoverProfile(halfM, d);
      expect(Math.abs(slope)).toBeLessThanOrEqual(BRIDGE_MAX_GRADE);
      expect(Math.abs(y - last)).toBeLessThanOrEqual(BRIDGE_MAX_GRADE * 0.25 + 1e-9);
      last = y;
    }
    expect(flyoverProfile(halfM, 0).y).toBeCloseTo(FLYOVER_CREST_M, 9);
    expect(flyoverProfile(halfM, halfM + FLYOVER_RAMP_M).y).toBe(0);
    expect(FLYOVER_CREST_M - FLYOVER_DECK_DEPTH_M).toBeGreaterThanOrEqual(FLYOVER_CLEARANCE_M);
  });

  it('measures the height from the projection onto the centre line', () => {
    const f: StreetFlyover = { i: 0, j: 0, cx: 100, cz: 50, dx: 0, dz: 1, halfM: 28, curbM: 13.8 };
    const out = SAMPLE();
    flyoverAt(f, 100 + 6, 50 + 10, out);
    expect(out.y).toBeCloseTo(FLYOVER_CREST_M, 9);
    expect(Math.abs(out.lateral)).toBeCloseTo(6, 9);
    flyoverAt(f, 100, 50 - flyoverToeM(f) - 1, out);
    expect(out.y).toBe(0);
  });
});

describe('flyover selection', () => {
  it('picks one tile per city, off the river rows and inside the city box, the same on every search', () => {
    for (const seed of SEEDS) {
      const record = recordOf(seed);
      const { i, j } = record.tile;
      expect(Math.abs(i)).toBeLessThanOrEqual(CITY_TILE_RADIUS);
      expect(Math.abs(j)).toBeLessThanOrEqual(CITY_TILE_RADIUS);
      expect(riverBankOfRow(seed, j)).toBe(0);
      const again = searchFlyover(seed);
      expect(again?.tile.i).toBe(i);
      expect(again?.tile.j).toBe(j);
      expect(again?.flyover).toEqual(record.flyover);
      expect(buildStreetStreamTile(seed, i, j)).toBe(record.tile);
    }
  }, TIMEOUT);

  it('leaves every other tile without a flyover and its network untouched', () => {
    const seed = SEEDS[0]!;
    const record = recordOf(seed);
    for (const [i, j] of [[0, 0], [1, 1], [-1, 2]] as const) {
      if (i === record.tile.i && j === record.tile.j) continue;
      const tile = buildStreetStreamTile(seed, i, j);
      if ('status' in tile) continue;
      expect(tile.flyover).toBeUndefined();
      expect(tile.network.edges.some(edge => edge.role === 'flyover')).toBeFalse();
    }
  }, TIMEOUT);
});

describe('carved flyover tile', () => {
  for (const seed of SEEDS) {
    describe(seed, () => {
      const { tile, flyover } = recordOf(seed);
      const origin = streetTileOrigin(tile.i, tile.j);
      const centre = { x: Math.round(flyover.cx * 100) - origin.x, z: Math.round(flyover.cz * 100) - origin.z };
      const along = (p: StreetPointCm): number => Math.abs((p.x - centre.x) * flyover.dx + (p.z - centre.z) * flyover.dz) / 100;
      const across = (p: StreetPointCm): number => Math.abs(-(p.x - centre.x) * flyover.dz + (p.z - centre.z) * flyover.dx) / 100;

      it('passes the network, portal and geometry checks', () => {
        expect(validateStreetNetwork(tile.network)).toEqual([]);
        expect(portalsHonour(tile.network, tile.contract)).toBeTrue();
        const geometry = buildStreetGeometry(tile.network);
        expect('status' in geometry).toBeFalse();
      });

      it('has two flyover edges and no ring, roundabout junction or branching node on the approaches', () => {
        expect(tile.network.edges.filter(edge => edge.role === 'flyover').length).toBe(2);
        expect(tile.network.nodes.filter(node => node.kind === 'ring')).toEqual([]);
        expect(tile.network.edges.filter(edge => edge.role === 'roundabout')).toEqual([]);
        expect(tile.network.features.roundabout.nodeIds).toEqual([]);
        const geometry = buildStreetGeometry(tile.network);
        if ('status' in geometry) throw new Error(geometry.reason);
        expect(geometry.junctions.filter(junction => junction.kind === 'roundabout')).toEqual([]);
        const zone = flyoverZoneM(flyover);
        const onAxis = (node: StreetNode): boolean => along(node) <= zone && across(node) < flyover.curbM;
        expect(tile.network.nodes.filter(node => onAxis(node) && node.degree >= 3).map(node => node.id)).toEqual([]);
        const byId = new Map(tile.network.nodes.map(node => [node.id, node] as const));
        const mouthed = geometry.junctions.filter(junction => junction.nodeIds.some(id => onAxis(byId.get(id)!)));
        expect(mouthed.map(junction => junction.id)).toEqual([]);
      });

      it('runs the spine straight under the deck: no branching node in the reach and one spine edge across the span', () => {
        const absolute = (node: StreetNode): readonly [number, number] => [(node.x + origin.x) / 100, (node.z + origin.z) / 100];
        expect(tile.network.nodes.filter(node => node.degree >= 3 && flyoverReaches(flyover, ...absolute(node))).map(node => node.id)).toEqual([]);
        const deck = (x: number, z: number): boolean => Math.abs((x - centre.x) * flyover.dx + (z - centre.z) * flyover.dz) / 100 < flyover.halfM && across({ x, z }) <= flyover.curbM + FLYOVER_WALL_M;
        const crossing = tile.network.edges.filter(edge => edge.role === 'spine' && streetEdgeSamples(tile.network, edge, 50).some(p => deck(p.x, p.z)));
        expect(crossing.length).toBe(1);
        const ends = tile.network.nodes.filter(node => node.id === crossing[0]!.from || node.id === crossing[0]!.to);
        for (const node of ends) expect(along(node) >= flyover.halfM || across(node) > flyover.curbM + FLYOVER_WALL_M).withContext(node.id).toBeTrue();
      });

      it('keeps 4.5 m under the deck over the whole spine band', () => {
        const band = streetHalfWidthsCm('P4').b;
        const out = SAMPLE();
        const local = { ...flyover, cx: flyover.cx - origin.x / 100, cz: flyover.cz - origin.z / 100 };
        let checked = 0;
        for (const edge of tile.network.edges.filter(candidate => candidate.role === 'spine')) {
          const samples = streetEdgeSamples(tile.network, edge, 50);
          samples.slice(1).forEach((q, k) => {
            const p = samples[k]!, length = Math.hypot(q.x - p.x, q.z - p.z);
            if (length === 0) return;
            for (let offset = -band; offset <= band; offset += 100) {
              const x = (p.x - (q.z - p.z) / length * offset) / 100, z = (p.z + (q.x - p.x) / length * offset) / 100;
              flyoverAt(local, x, z, out);
              if (Math.abs(out.lateral) > flyover.curbM + FLYOVER_WALL_M || Math.abs(out.s) > flyoverToeM(flyover)) continue;
              checked++;
              if (Math.abs(out.s) <= flyover.halfM) expect(out.y - FLYOVER_DECK_DEPTH_M).toBeGreaterThanOrEqual(FLYOVER_CLEARANCE_M - 1e-9);
              else expect(out.y).withContext(`ramp body on the spine band at ${x},${z}`).toBeLessThanOrEqual(0.3);
            }
          });
        }
        expect(checked).toBeGreaterThan(0);
      });

      it('keeps the footprint ten metres inside the tile', () => {
        const reach = flyoverToeM(flyover) + 0.5, wide = flyover.curbM + 0.5;
        const inside = (x: number, z: number): boolean => Math.abs(x) <= STREET_HALF_EXTENT_CM.x - FLYOVER_TILE_MARGIN_CM && Math.abs(z) <= STREET_HALF_EXTENT_CM.z - FLYOVER_TILE_MARGIN_CM;
        for (const end of [-1, 1]) for (const side of [-1, 1]) {
          const x = centre.x + 100 * (flyover.dx * reach * end - flyover.dz * wide * side), z = centre.z + 100 * (flyover.dz * reach * end + flyover.dx * wide * side);
          expect(inside(x, z)).withContext(`${x},${z}`).toBeTrue();
        }
      });

      it('ends each flyover edge in a square cap, never in the circular dead-end piece', () => {
        const geometry = buildStreetGeometry(tile.network);
        if ('status' in geometry) throw new Error(geometry.reason);
        expect(validateStreetGeometry(tile.network, geometry).filter(issue => issue.kind !== 'area-mismatch')).toEqual([]);
        const flyoverIds = new Set(tile.network.edges.filter(edge => edge.role === 'flyover').map(edge => edge.id));
        const caps = geometry.surfaces.filter(surface => surface.kind === 'cap' && flyoverIds.has(surface.ownerId));
        expect(caps.length).toBeGreaterThan(0);
        for (const surface of caps) surface.outer.forEach((p, k) => {
          const q = surface.outer[(k + 1) % surface.outer.length]!, length = Math.hypot(q.x - p.x, q.z - p.z);
          const parallel = Math.abs((q.x - p.x) * flyover.dz - (q.z - p.z) * flyover.dx) / length, square = Math.abs((q.x - p.x) * flyover.dx + (q.z - p.z) * flyover.dz) / length;
          expect(Math.min(parallel, square)).withContext(`${surface.id} ${k}`).toBeLessThan(0.02);
        });
      });

      it('never lets density attach a street to a flyover edge', () => {
        const edge = tile.network.edges.find(candidate => candidate.role === 'flyover')!;
        const work = workOf(tile.network, new Map(tile.network.nodes.map(node => [node.id, node] as const)), new Map(tile.network.edges.map(candidate => [candidate.id, candidate] as const)));
        const hit = { edge, point: { x: centre.x, z: centre.z }, along: edge.lengthCm / 2, total: edge.lengthCm, tangent: { x: flyover.dx, z: flyover.dz } };
        expect(targetOk(work, hit, { x: -flyover.dz, z: flyover.dx })).toBeFalse();
      });
    });
  }
});

describe('flyover lane levels', () => {
  const seed = SEEDS[1]!;
  const { tile, flyover } = recordOf(seed);
  const origin = streetTileOrigin(tile.i, tile.j);
  const geometry = buildStreetGeometry(tile.network);
  if ('status' in geometry) throw new Error(geometry.reason);
  const graph = buildStreetLaneGraph(tile.network, geometry, [], { ...flyover, cx: flyover.cx - origin.x / 100, cz: flyover.cz - origin.z / 100 });
  const paths: readonly StreetPath[] = graph.paths;

  it('keeps level 1 on the flyover edges and its through connectors only', () => {
    const lifted = paths.filter(path => path.level === 1);
    expect(lifted.length).toBeGreaterThan(0);
    for (const path of lifted) expect(path.kind === 'lane' ? tile.network.edges.find(edge => edge.id === path.edgeId)?.role : 'flyover').toBe('flyover');
  });

  it('never links a lifted path to the ground', () => {
    for (const path of paths) for (const id of path.succ) {
      const next = paths[id]!;
      if (path.level === next.level) continue;
      expect(Math.max(path.ys[path.ys.length - 1]!, next.ys[0]!)).toBeLessThanOrEqual(0.05);
    }
  });

  it('runs through connectors both ways over the spine', () => {
    const through = paths.filter(path => path.kind === 'connector' && path.level === 1);
    const heading = (path: StreetPath): number => path.fx[0]! * flyover.dx + path.fz[0]! * flyover.dz;
    expect(through.some(path => heading(path) > 0.9)).toBeTrue();
    expect(through.some(path => heading(path) < -0.9)).toBeTrue();
    const local = { ...flyover, cx: flyover.cx - origin.x / 100, cz: flyover.cz - origin.z / 100 };
    const out = SAMPLE();
    for (const path of through) for (let k = 0; k < path.xs.length; k++) {
      flyoverAt(local, path.xs[k]!, path.zs[k]!, out);
      if (Math.abs(out.s) <= flyover.halfM) expect(path.ys[k]! - FLYOVER_DECK_DEPTH_M).toBeGreaterThanOrEqual(FLYOVER_CLEARANCE_M - 1e-9);
    }
  });

  it('leaves no level 1 lane without successors and no level 1 u-turn', () => {
    expect(paths.filter(path => path.level === 1 && path.kind === 'lane' && path.succ.length === 0).map(path => path.id)).toEqual([]);
    expect(paths.filter(path => path.level === 1 && path.kind === 'uturn').map(path => path.id)).toEqual([]);
    expect(graph.junctions.filter(junction => junction.kind === 'roundabout')).toEqual([]);
  });

  it('never rebinds across levels: ground points stay on level 0 and deck points on level 1', () => {
    const hit: PathHit = { path: 0, s: 0, dist: 0, seg: 0 };
    const deckPoints: { x: number; z: number; y: number; hx: number; hz: number }[] = [];
    for (const path of paths) if (path.level === 1) for (let k = 0; k < path.xs.length; k++) if (path.ys[k]! > FLYOVER_CLEARANCE_M) deckPoints.push({ x: path.xs[k]!, z: path.zs[k]!, y: path.ys[k]!, hx: path.fx[Math.min(k, path.fx.length - 1)]!, hz: path.fz[Math.min(k, path.fz.length - 1)]! });
    expect(deckPoints.length).toBeGreaterThan(0);
    let under = 0;
    for (const point of deckPoints) {
      expect(nearestOnPaths(graph, point.x, point.z, false, 6, point.hx, point.hz, hit, point.y)).toBeTrue();
      expect(paths[hit.path]!.level).toBe(1);
      for (const heading of [1, -1]) {
        if (!nearestOnPaths(graph, point.x, point.z, false, 6, heading * point.hx, heading * point.hz, hit, 0)) continue;
        under++;
        expect(paths[hit.path]!.level).toBe(0);
      }
    }
    expect(under).toBeGreaterThan(0);
  });

  it('stays under the bridge grade on every path', () => {
    for (const path of paths) for (let k = 1; k < path.ys.length; k++) {
      const run = path.cum[k]! - path.cum[k - 1]!;
      expect(Math.abs(path.ys[k]! - path.ys[k - 1]!)).toBeLessThanOrEqual(BRIDGE_MAX_GRADE * run + 1e-6);
    }
  });
});

describe('flyover across tile windows', () => {
  const seed = SEEDS[1]!;
  const { tile, flyover } = recordOf(seed);
  const memo = newStreetTileCityMemo();
  const built = new Map<string, typeof tile>();
  const nets = (i: number, j: number): typeof tile => {
    const key = `${i},${j}`;
    if (built.has(key)) return built.get(key)!;
    const result = buildStreetStreamTile(seed, i, j);
    if ('status' in result) throw new Error(`tile ${i},${j}: ${result.reason}`);
    built.set(key, result);
    return result;
  };
  const lanesOf = (i: number, j: number): { readonly flyover?: StreetFlyover; readonly lanes: StreetTileLanes } => {
    const city = buildStreetTileCity(seed, i, j, nets, measure, memo);
    if ('status' in city) throw new Error(city.reason);
    return { ...(city.flyover ? { flyover: city.flyover } : {}), lanes: buildStreetTileLanes(city.network, city.geometry, { seam: city.seam, border: city.borderJunctions, owns: node => tileOwnsNode(city.i, city.j, node), spans: riverSpans(city.seed, city.network, city.geometry), flyover: city.flyover }) };
  };
  const lifted = (lanes: StreetTileLanes): Map<string, Float64Array> => new Map(lanes.graph.paths.filter(path => path.level === 1 && lanes.keys[path.id]).map(path => [lanes.keys[path.id]!, path.ys] as const));

  it('gives the neighbour no level 1 lane of its own and the same keys and heights wherever it sees one', () => {
    const own = lanesOf(tile.i, tile.j);
    expect(own.flyover).toEqual(flyover);
    const ownLifted = lifted(own.lanes);
    expect(ownLifted.size).toBeGreaterThan(0);
    const neighbour = lanesOf(tile.i, tile.j > -CITY_TILE_RADIUS ? tile.j - 1 : tile.j + 1);
    expect(neighbour.flyover).toBeUndefined();
    for (const [key, ys] of lifted(neighbour.lanes)) expect(Array.from(ownLifted.get(key) ?? [])).withContext(key).toEqual(Array.from(ys));
  }, TIMEOUT);

  it('lets density and parcels place nothing inside the flyover reach but the spine and the flyover edges', () => {
    const city = buildStreetTileCity(seed, tile.i, tile.j, nets, measure, memo);
    if ('status' in city) throw new Error(city.reason);
    const inside = (x: number, z: number): boolean => flyoverReaches(flyover, x / 100, z / 100);
    const stray = city.network.edges.filter(edge => edge.role !== 'spine' && edge.role !== 'flyover' && streetEdgeSamples(city.network, edge, 50).some(p => inside(p.x, p.z)));
    expect(stray.map(edge => edge.id)).toEqual([]);
    expect(city.network.nodes.filter(node => node.degree >= 3 && inside(node.x, node.z)).map(node => node.id)).toEqual([]);
    const placed = city.parcels.placements.filter(placement => {
      const { xCm: x, zCm: z, halfWidthCm: hx, halfDepthCm: hz, yaw } = placement;
      const u = { x: Math.cos(yaw), z: -Math.sin(yaw) }, v = { x: Math.sin(yaw), z: Math.cos(yaw) };
      const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => ({ x: x + a! * hx * u.x + b! * hz * v.x, z: z + a! * hx * u.z + b! * hz * v.z }));
      return [{ x, z }, ...corners].some(p => inside(p.x, p.z));
    });
    expect(placed.map(placement => placement.id)).toEqual([]);
  }, TIMEOUT);
});

function tileSource(seed: string): (i: number, j: number) => StreetTileCity {
  const memo = newStreetTileCityMemo();
  const built = new Map<string, NonNullable<ReturnType<typeof flyoverTile>>['tile']>();
  const nets = (i: number, j: number): NonNullable<ReturnType<typeof flyoverTile>>['tile'] => {
    const key = `${i},${j}`;
    if (built.has(key)) return built.get(key)!;
    const result = buildStreetStreamTile(seed, i, j);
    if ('status' in result) throw new Error(`tile ${i},${j}: ${result.reason}`);
    built.set(key, result);
    return result;
  };
  return (i, j) => {
    const city = buildStreetTileCity(seed, i, j, nets, measure, memo);
    if ('status' in city) throw new Error(city.reason);
    return city;
  };
}

function lanesOfCity(city: StreetTileCity): StreetTileLanes {
  return buildStreetTileLanes(city.network, city.geometry, { seam: city.seam, border: city.borderJunctions, owns: node => tileOwnsNode(city.i, city.j, node), spans: riverSpans(city.seed, city.network, city.geometry), flyover: city.flyover });
}

describe('flyover clearance of buildings and services', () => {
  for (const seed of SEEDS) {
    describe(seed, () => {
      const { tile, flyover } = recordOf(seed);
      const cityAt = tileSource(seed);

      for (const [di, dj] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        it(`puts no building outline inside the ramp footprint on tile ${di},${dj} around the flyover`, () => {
          const i = tile.i + di, j = tile.j + dj;
          if (Math.abs(i) > CITY_TILE_RADIUS || Math.abs(j) > CITY_TILE_RADIUS) return;
          const out = SAMPLE(), toe = flyoverToeM(flyover) + 0.5, wide = flyover.curbM + 0.6, slack = 0.02;
          for (const { id, xCm, zCm, halfWidthCm, halfDepthCm, yaw } of cityAt(i, j).parcels.placements) {
            const u = { x: Math.cos(yaw), z: -Math.sin(yaw) }, v = { x: Math.sin(yaw), z: Math.cos(yaw) };
            const corners = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => ({ x: xCm + a * halfWidthCm * u.x + b * halfDepthCm * v.x, z: zCm + a * halfWidthCm * u.z + b * halfDepthCm * v.z }));
            corners.forEach((a, k) => {
              const b = corners[(k + 1) % 4]!, steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 25));
              for (let q = 0; q <= steps; q++) {
                flyoverAt(flyover, (a.x + (b.x - a.x) * q / steps) / 100, (a.z + (b.z - a.z) * q / steps) / 100, out);
                expect(Math.abs(out.s) < toe - slack && Math.abs(out.lateral) < wide - slack).withContext(`${id} at s ${out.s} lateral ${out.lateral}`).toBeFalse();
              }
            });
          }
        }, TIMEOUT);
      }

      it('keeps a refined service off the ramp and the deck', () => {
        const city = cityAt(tile.i, tile.j);
        const lanes = lanesOfCity(city);
        for (const s of [flyover.halfM + 20, 0]) {
          const found = refineStreetService(city.network, lanes.graph, flyover.cx + flyover.dx * s, flyover.cz + flyover.dz * s, flyover);
          if (!found) throw new Error(`no spot near s ${s}`);
          const path = lanes.graph.paths[found.path]!;
          expect(path.level).withContext(`s ${s}`).toBe(0);
          expect(path.ys.every(y => y === 0)).withContext(`s ${s}`).toBeTrue();
          expect(flyoverReaches(flyover, found.x, found.z)).withContext(`s ${s}`).toBeFalse();
        }
      }, TIMEOUT);
    });
  }

  it('keeps a refined service off a river bridge deck', () => {
    const city = tileSource(SEEDS[0]!)(0, -1);
    const lanes = lanesOfCity(city);
    const deck = lanes.graph.paths.filter(path => path.level === 0 && path.ys.some(y => y > 0.5));
    expect(deck.length).toBeGreaterThan(0);
    const top = deck[0]!, k = top.ys.indexOf(Math.max(...top.ys));
    const found = refineStreetService(city.network, lanes.graph, top.xs[k]!, top.zs[k]!);
    if (!found) throw new Error('no spot near the deck');
    const path = lanes.graph.paths[found.path]!;
    expect(path.level).toBe(0);
    expect(path.ys.every(y => y === 0)).toBeTrue();
  }, TIMEOUT);
});
