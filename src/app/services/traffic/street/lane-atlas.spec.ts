import { buildStreetStreamTile, type StreetTile } from '../../../models/organic-street-region';
import { buildStreetTileCity, newStreetTileCityMemo, tileOwnsNode } from '../../../models/organic-street-tile-city';
import { measure } from '../../city/street-measure';
import { LaneAtlas } from './lane-atlas';
import { buildStreetTileLanes, GHOST, nearestOnPaths, type PathHit, type StreetTileLanes } from './lane-graph';

const SEED = '12345678901234567890123456789012';
const TIMEOUT = 300000;

const bases = new Map<string, StreetTile>();
const memo = newStreetTileCityMemo();
const lanes = new Map<string, StreetTileLanes>();

function nets(i: number, j: number): StreetTile {
  const key = `${i},${j}`;
  if (!bases.has(key)) bases.set(key, buildStreetStreamTile(SEED, i, j) as StreetTile);
  return bases.get(key)!;
}

function lanesOf(i: number, j: number): StreetTileLanes {
  const key = `${i},${j}`;
  if (!lanes.has(key)) {
    const city = buildStreetTileCity(SEED, i, j, nets, measure, memo);
    if ('status' in city) throw new Error(`city ${key}: ${city.reason}`);
    lanes.set(key, buildStreetTileLanes(city.network, city.geometry, { seam: city.seam, border: city.borderJunctions, owns: node => tileOwnsNode(i, j, node) }));
  }
  return lanes.get(key)!;
}

function run(steps: Generator<void, void, void>): void {
  while (!steps.next().done);
}

describe('lane atlas', () => {
  it('stitches the seam between two tiles, unstitches on removal and reuses the slab on reload', () => {
    const a = lanesOf(0, -1), b = lanesOf(1, -1);
    const atlas = new LaneAtlas();
    run(atlas.add('0,-1', a));
    const alone = atlas.paths.slice(0, a.graph.paths.length).filter(p => p.succ.length === 0 && p.kind === 'lane').length;
    run(atlas.add('1,-1', b));
    expect(atlas.stats.stitchMisses).toBe(0);
    const joined = atlas.paths.slice(0, a.graph.paths.length).filter(p => p.succ.length === 0 && p.kind === 'lane').length;
    expect(joined).withContext('lanes of tile A with a stitched end').toBeLessThan(alone);
    const versionBefore = atlas.version;
    const baseB = atlas.slabs.find(slab => slab.key === '1,-1')!.base;

    run(atlas.remove('1,-1'));
    expect(atlas.version).toBeGreaterThan(versionBefore);
    expect(atlas.paths.slice(0, a.graph.paths.length).filter(p => p.succ.length === 0 && p.kind === 'lane').length).toBe(alone);
    const tomb = atlas.paths[baseB + 1]!;
    expect(tomb.succ.length).toBe(0);
    expect(tomb.xs.length).toBeGreaterThan(1);
    expect(atlas.isTomb(baseB + 1)).toBeTrue();
    for (const ids of atlas.buckets.values()) for (const id of ids) expect(atlas.isTomb(id)).withContext(`bucket holds tombstone ${id}`).toBeFalse();

    run(atlas.add('1,-1', b));
    expect(atlas.slabs.find(slab => slab.key === '1,-1')!.base).toBe(baseB);
    expect(atlas.stats.stitchMisses).toBe(0);
    expect(atlas.paths.slice(0, a.graph.paths.length).filter(p => p.succ.length === 0 && p.kind === 'lane').length).toBe(joined);
  }, TIMEOUT);

  it('keeps ghost lanes out of the buckets and the nearest query', () => {
    const a = lanesOf(0, -1);
    const atlas = new LaneAtlas();
    run(atlas.add('0,-1', a));
    const ghosts = new Set(a.graph.paths.filter(p => a.flags[p.id]! & GHOST).map(p => p.id));
    expect(ghosts.size).toBeGreaterThan(0);
    for (const ids of atlas.buckets.values()) for (const id of ids) expect(ghosts.has(id)).toBeFalse();
    const hit: PathHit = { path: -1, s: 0, dist: 0, seg: 0 };
    for (const id of ghosts) {
      const p = atlas.paths[id]!;
      if (nearestOnPaths(atlas, p.xs[0]!, p.zs[0]!, false, 0.01, 0, 0, hit)) expect(hit.path).not.toBe(id);
    }
  }, TIMEOUT);

  it('marks unstitched ends as bound and frees them once the neighbour is there', () => {
    const a = lanesOf(0, -1), b = lanesOf(1, -1);
    const atlas = new LaneAtlas();
    run(atlas.add('0,-1', a));
    const open = atlas.paths.filter(p => p.kind === 'lane' && (atlas.flags[p.id]! & 4) !== 0 && p.succ.length === 0);
    expect(open.length).toBeGreaterThan(0);
    for (const p of open) expect(p.portalBound).toBeTrue();
    run(atlas.add('1,-1', b));
    expect(atlas.stats.unstitchedPorts).toBeGreaterThan(0);
    expect(open.some(p => atlas.paths[p.id]!.succ.length > 0 && !atlas.paths[p.id]!.portalBound)).toBeTrue();
  }, TIMEOUT);
});
